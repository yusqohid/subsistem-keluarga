import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as Minio from 'minio';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  JenisDokumen,
  MAX_DOCUMENT_SIZE_BYTES,
  StatusValidasiDokumen,
  TipeEntitasVerifikasi,
  UserRole,
  parseIsoDateOnlyUtc,
} from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../auth/jwt.strategy';

export interface UploadDocumentParams {
  idPegawai: number;
  jenisDokumen: JenisDokumen;
  nomorDokumen: string;
  tanggalDokumen?: string;
  tipeEntitas?: TipeEntitasVerifikasi;
  idEntitasTerkait?: number;
  fileBuffer: Buffer;
  size: number;
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly minioClient: Minio.Client;
  private readonly bucketName = process.env.MINIO_BUCKET_NAME || 'dokumen-keluarga';

  constructor(private readonly prisma: PrismaService) {
    this.minioClient = new Minio.Client({
      endPoint: process.env.MINIO_ENDPOINT || 'localhost',
      port: Number(process.env.MINIO_PORT || 9000),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ROOT_USER || 'minioadmin',
      secretKey: process.env.MINIO_ROOT_PASSWORD || 'changeme_minio_dev_only',
    });
  }

  private detectMimeFromMagicBytes(buffer: Buffer): string | null {
    if (buffer.length < 4) return null;
    if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return 'image/png';
    }
    return null;
  }

  private async resolveEntityLink(
    params: UploadDocumentParams,
  ): Promise<{ tipeEntitas: string | null; idEntitasTerkait: number | null }> {
    const { idPegawai, jenisDokumen, tipeEntitas, idEntitasTerkait } = params;

    if (idEntitasTerkait !== undefined && !tipeEntitas) {
      throw new BadRequestException(
        'tipe_entitas wajib diisi jika id_entitas_terkait disertakan.',
      );
    }

    if (tipeEntitas && idEntitasTerkait !== undefined) {
      if (tipeEntitas === TipeEntitasVerifikasi.KK) {
        const kk = await this.prisma.kartuKeluarga.findFirst({
          where: { idKk: idEntitasTerkait, idPegawai },
        });
        if (!kk) {
          throw new NotFoundException('Kartu Keluarga terkait tidak ditemukan.');
        }
      } else if (tipeEntitas === TipeEntitasVerifikasi.PASANGAN) {
        const spouse = await this.prisma.dataPasangan.findFirst({
          where: { idPasangan: idEntitasTerkait, idPegawai },
        });
        if (!spouse) {
          throw new NotFoundException('Data pasangan terkait tidak ditemukan.');
        }
      } else if (tipeEntitas === TipeEntitasVerifikasi.ANAK) {
        const child = await this.prisma.dataAnak.findFirst({
          where: { idAnak: idEntitasTerkait, idPegawai },
        });
        if (!child) {
          throw new NotFoundException('Data anak terkait tidak ditemukan.');
        }
      }
      return { tipeEntitas, idEntitasTerkait };
    }

    if (jenisDokumen === JenisDokumen.KK) {
      const activeKk = await this.prisma.kartuKeluarga.findFirst({
        where: { idPegawai, statusAktif: true },
        select: { idKk: true },
      });
      if (activeKk) {
        return {
          tipeEntitas: TipeEntitasVerifikasi.KK,
          idEntitasTerkait: activeKk.idKk,
        };
      }
    }

    return {
      tipeEntitas: tipeEntitas ?? null,
      idEntitasTerkait: idEntitasTerkait ?? null,
    };
  }

  async uploadDocument(params: UploadDocumentParams) {
    if (params.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new PayloadTooLargeException('Ukuran dokumen melebihi batas maksimal 5 MB.');
    }

    const pegawai = await this.prisma.pegawaiRef.findUnique({
      where: { idPegawai: params.idPegawai },
      select: { idPegawai: true },
    });
    if (!pegawai) {
      throw new NotFoundException(`Data pegawai dengan id ${params.idPegawai} tidak ditemukan.`);
    }

    const detectedMime = this.detectMimeFromMagicBytes(params.fileBuffer);
    if (
      !detectedMime ||
      !(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(detectedMime)
    ) {
      throw new BadRequestException(
        'Format file tidak valid. Hanya PDF, JPG, dan PNG yang diizinkan.',
      );
    }

    const { tipeEntitas, idEntitasTerkait } = await this.resolveEntityLink(params);

    const ext =
      detectedMime === 'application/pdf' ? 'pdf' : detectedMime === 'image/png' ? 'png' : 'jpg';
    const objectKey = `${params.idPegawai}/${randomUUID()}.${ext}`;

    try {
      const bucketExists = await this.minioClient.bucketExists(this.bucketName);
      if (!bucketExists) {
        await this.minioClient.makeBucket(this.bucketName);
      }

      // P1-7: Wajib Server-Side Encryption (SSE-S3 AES256), fail-closed tanpa fallback unencrypted
      await this.minioClient.putObject(
        this.bucketName,
        objectKey,
        params.fileBuffer,
        params.size,
        {
          'Content-Type': detectedMime,
          'x-amz-server-side-encryption': 'AES256',
        },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal mengunggah dokumen terenkripsi SSE-S3 ke MinIO: ${message}`);
      throw new ServiceUnavailableException(
        'Penyimpanan dokumen terenkripsi (SSE) gagal. Unggahan dibatalkan demi keamanan data.',
      );
    }

    return this.prisma.dokumenPendukung.create({
      data: {
        idPegawai: params.idPegawai,
        tipeEntitas,
        idEntitasTerkait,
        jenisDokumen: params.jenisDokumen,
        nomorDokumen: params.nomorDokumen,
        tanggalDokumen: params.tanggalDokumen ? parseIsoDateOnlyUtc(params.tanggalDokumen) : null,
        pathFile: objectKey,
        mimeType: detectedMime,
        statusValidasi: StatusValidasiDokumen.Menunggu,
      },
    });
  }

  async listMyDocuments(idPegawai: number) {
    return this.prisma.dokumenPendukung.findMany({
      where: { idPegawai },
      orderBy: { tanggalUnggah: 'desc' },
    });
  }

  async getDocumentStream(idDokumen: number, user: JwtPayload) {
    const doc = await this.prisma.dokumenPendukung.findUnique({ where: { idDokumen } });
    if (!doc) {
      throw new NotFoundException('Dokumen tidak ditemukan.');
    }

    if (user.role === UserRole.PEGAWAI && doc.idPegawai !== user.idPegawai) {
      throw new ForbiddenException('Anda tidak berhak mengakses dokumen pegawai lain.');
    }

    const stream = await this.minioClient.getObject(this.bucketName, doc.pathFile);
    return { doc, stream };
  }
}
