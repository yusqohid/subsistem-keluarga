import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as Minio from 'minio';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  UserRole,
} from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../auth/jwt.strategy';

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

  async uploadDocument(
    idPegawai: number,
    jenisDokumen: string,
    nomorDokumen: string,
    fileBuffer: Buffer,
    size: number,
  ) {
    if (size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException('Ukuran dokumen melebihi batas maksimal 5 MB.');
    }

    const detectedMime = this.detectMimeFromMagicBytes(fileBuffer);
    if (
      !detectedMime ||
      !(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(detectedMime)
    ) {
      throw new BadRequestException('Format file tidak valid. Hanya PDF, JPG, dan PNG yang diizinkan.');
    }

    const ext = detectedMime === 'application/pdf' ? 'pdf' : detectedMime === 'image/png' ? 'png' : 'jpg';
    const objectKey = `${idPegawai}/${randomUUID()}.${ext}`;

    const bucketExists = await this.minioClient.bucketExists(this.bucketName);
    if (!bucketExists) {
      await this.minioClient.makeBucket(this.bucketName);
    }

    try {
      await this.minioClient.putObject(this.bucketName, objectKey, fileBuffer, size, {
        'Content-Type': detectedMime,
        'x-amz-server-side-encryption': 'AES256',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes('kms') || message.toLowerCase().includes('encryption')) {
        this.logger.warn(
          `SSE-S3 AES256 tidak tersedia di MinIO dev server (${message}); mengunggah tanpa header KMS.`,
        );
        await this.minioClient.putObject(this.bucketName, objectKey, fileBuffer, size, {
          'Content-Type': detectedMime,
        });
      } else {
        throw error;
      }
    }

    return this.prisma.dokumenPendukung.create({
      data: {
        idPegawai,
        jenisDokumen,
        nomorDokumen,
        pathFile: objectKey,
        mimeType: detectedMime,
        statusValidasi: 'Menunggu',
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
