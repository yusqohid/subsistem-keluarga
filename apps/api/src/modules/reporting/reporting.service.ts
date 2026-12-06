import { BadRequestException, Injectable } from '@nestjs/common';
import { Gender, StatusHidup } from '@pt-abc/shared';
import ExcelJS from 'exceljs';
import * as Minio from 'minio';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import {
  evaluateEmployeeEligibility,
  getTwentiethBirthdayUtc,
  isWithinH90Window,
} from '../eligibility/eligibility.pure';

export type ExportFormat = 'xlsx' | 'pdf' | 'csv' | 'json';

export interface ExportResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

@Injectable()
export class ReportingService {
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

  async getPayrollRecap(params: {
    periode?: string;
    divisi?: string;
    nip?: string;
    page?: number;
    limit?: number;
  }) {
    const page = params.page ?? 1;
    const limit = Math.min(params.limit ?? 100, 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const [total, employees] = await Promise.all([
      this.prisma.pegawaiRef.count({ where }),
      this.prisma.pegawaiRef.findMany({
        where,
        include: {
          kartuKeluarga: { where: { statusAktif: true } },
          dataPasangan: true,
          dataAnak: { orderBy: { anakKe: 'asc' } },
        },
        orderBy: { nip: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const evalDate = new Date();
    const data = employees.map((emp) => {
      const evaluation = evaluateEmployeeEligibility(
        {
          idPegawai: emp.idPegawai,
          nip: emp.nip,
          jenisKelamin: emp.jenisKelamin as Gender,
          statusNikahAwal: emp.statusNikahAwal,
          hasVerifiedKk: emp.kartuKeluarga.length > 0,
        },
        emp.dataPasangan.map((p) => ({
          idPasangan: p.idPasangan,
          statusHubungan: p.statusHubungan,
          statusPerkawinan: p.statusPerkawinan,
          statusHidup: p.statusHidup as StatusHidup,
          statusVerifikasi: p.statusVerifikasi,
          berhakTunjIstri: p.berhakTunjIstri,
        })),
        emp.dataAnak.map((a) => ({
          idAnak: a.idAnak,
          anakKe: a.anakKe,
          tanggalLahir: a.tanggalLahir,
          statusPernikahan: a.statusPernikahan,
          statusHidup: a.statusHidup as StatusHidup,
          statusVerifikasi: a.statusVerifikasi,
          berhakTunjAnak: a.berhakTunjAnak,
          urutanPrioritas: a.urutanPrioritas,
        })),
        evalDate,
      );

      const eligibleChildren = emp.dataAnak.filter((a) => a.berhakTunjAnak);
      const verifiedChildren = emp.dataAnak.filter((a) => a.statusVerifikasi === 'Terverifikasi');
      const bloodTypes = Array.from(
        new Set([
          ...emp.dataPasangan
            .filter((p) => p.statusVerifikasi === 'Terverifikasi')
            .map((p) => p.golonganDarah),
          ...verifiedChildren.map((a) => a.golonganDarah),
        ]),
      );

      return {
        nip: emp.nip,
        nama_pegawai: emp.namaPegawai,
        jenis_kelamin: emp.jenisKelamin,
        divisi: emp.divisi,
        status_tunj_istri: evaluation.statusTunjIstri,
        berhak_tunj_istri: evaluation.berhakTunjIstri,
        anak_total: verifiedChildren.length,
        anak_berhak: eligibleChildren.length,
        daftar_anak_berhak: eligibleChildren.map((a) => ({
          anak_ke: a.anakKe,
          urutan_prioritas: a.urutanPrioritas,
          nik_anak: a.nikAnak,
          nama: a.namaLengkap,
        })),
        anak_cadangan_count: evaluation.children.filter(
          (c) => !c.berhakTunjAnak && c.urutanPrioritas !== null,
        ).length,
        golongan_darah_keluarga: bloodTypes,
        catatan_kelayakan:
          evaluation.statusTunjIstri === 'Pending'
            ? 'Pegawai baru; hubungi Personalia'
            : 'Terevaluasi',
      };
    });

    return {
      status: 'success',
      periode: params.periode ?? new Date().toISOString().slice(0, 7),
      generated_at: new Date().toISOString(),
      pagination: {
        page,
        limit,
        total_records: total,
        total_pages: Math.ceil(total / limit),
      },
      data,
    };
  }

  async getFamilyMaster(params: {
    nip?: string;
    divisi?: string;
    include_inactive?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = params.page ?? 1;
    const limit = Math.min(params.limit ?? 100, 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const employees = await this.prisma.pegawaiRef.findMany({
      where,
      include: {
        kartuKeluarga: { where: { statusAktif: true } },
        dataPasangan: params.include_inactive
          ? true
          : { where: { statusVerifikasi: 'Terverifikasi' } },
        dataAnak: params.include_inactive
          ? { orderBy: { anakKe: 'asc' } }
          : { where: { statusVerifikasi: 'Terverifikasi' }, orderBy: { anakKe: 'asc' } },
      },
      orderBy: { nip: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      status: 'success',
      data: employees.map((emp) => {
        const kk = emp.kartuKeluarga[0] ?? null;
        return {
          nip: emp.nip,
          nama_pegawai: emp.namaPegawai,
          kartu_keluarga: kk
            ? {
                no_kk: kk.noKk,
                nama_kepala_keluarga: kk.namaKepalaKeluarga,
                alamat_kk: kk.alamatKk,
                kota_provinsi: kk.kotaProvinsi,
                tanggal_terbit_kk: kk.tanggalTerbitKk.toISOString().slice(0, 10),
              }
            : null,
          pasangan: emp.dataPasangan.map((p) => ({
            nik_pasangan: p.nikPasangan,
            nama_lengkap: p.namaLengkap,
            status_hubungan: p.statusHubungan,
            golongan_darah: p.golonganDarah,
            no_buku_nikah: p.noBukuNikah,
            status_perkawinan: p.statusPerkawinan,
            status_hidup: p.statusHidup,
            berhak_tunj_istri: p.berhakTunjIstri,
          })),
          anak: emp.dataAnak.map((a) => ({
            nik_anak: a.nikAnak,
            nama_lengkap: a.namaLengkap,
            anak_ke: a.anakKe,
            tanggal_lahir: a.tanggalLahir.toISOString().slice(0, 10),
            golongan_darah: a.golonganDarah,
            status_anak: a.statusAnak,
            no_akta_lahir: a.noAktaLahir,
            status_pernikahan: a.statusPernikahan,
            status_hidup: a.statusHidup,
            berhak_tunj_anak: a.berhakTunjAnak,
            urutan_prioritas: a.urutanPrioritas,
          })),
        };
      }),
    };
  }

  async exportReport(params: {
    format?: string;
    periode?: string;
    divisi?: string;
    nip?: string;
  }): Promise<ExportResult> {
    const format = (params.format ?? 'json').toLowerCase();
    if (format !== 'xlsx' && format !== 'pdf' && format !== 'csv' && format !== 'json') {
      throw new BadRequestException(
        "Format ekspor tidak valid. Gunakan 'xlsx', 'pdf', 'csv', atau 'json'.",
      );
    }

    const recap = await this.getPayrollRecap({
      periode: params.periode,
      divisi: params.divisi,
      nip: params.nip,
      page: 1,
      limit: 500,
    });
    const baseFilename = `rekap-kelayakan-keluarga-${recap.periode}`;

    if (format === 'json') {
      return {
        buffer: Buffer.from(JSON.stringify(recap, null, 2), 'utf8'),
        contentType: 'application/json; charset=utf-8',
        filename: `${baseFilename}.json`,
      };
    }

    if (format === 'pdf') {
      const pdfBuffer = await this.buildRecapPdfBuffer(recap);
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    const workbook = this.buildRecapWorkbook(recap.data);
    if (format === 'csv') {
      const csvRaw = await workbook.csv.writeBuffer();
      return {
        buffer: Buffer.from(csvRaw),
        contentType: 'text/csv; charset=utf-8',
        filename: `${baseFilename}.csv`,
      };
    }

    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${baseFilename}.xlsx`,
    };
  }

  async getH90Warnings(params?: { divisi?: string; nip?: string; evaluationDate?: Date }) {
    const evalDate = params?.evaluationDate ?? new Date();
    const children = await this.prisma.dataAnak.findMany({
      where: {
        statusVerifikasi: 'Terverifikasi',
        statusHidup: 'Hidup',
        statusPernikahan: 'Belum Menikah',
        ...(params?.divisi || params?.nip
          ? {
              pegawai: {
                ...(params.divisi ? { divisi: params.divisi } : {}),
                ...(params.nip ? { nip: params.nip } : {}),
              },
            }
          : {}),
      },
      include: {
        pegawai: {
          select: {
            nip: true,
            namaPegawai: true,
            divisi: true,
          },
        },
      },
      orderBy: [{ tanggalLahir: 'asc' }, { anakKe: 'asc' }],
    });

    const evalUtcMs = Date.UTC(
      evalDate.getUTCFullYear(),
      evalDate.getUTCMonth(),
      evalDate.getUTCDate(),
    );

    const data = children
      .filter((child) => isWithinH90Window(child.tanggalLahir, evalDate))
      .map((child) => {
        const twentiethBirthday = getTwentiethBirthdayUtc(child.tanggalLahir);
        const cutoffMs = Date.UTC(
          twentiethBirthday.getUTCFullYear(),
          twentiethBirthday.getUTCMonth(),
          twentiethBirthday.getUTCDate(),
        );
        const sisaHari = Math.round((cutoffMs - evalUtcMs) / (1000 * 60 * 60 * 24));
        return {
          id_anak: child.idAnak,
          nip: child.pegawai.nip,
          nama_pegawai: child.pegawai.namaPegawai,
          divisi: child.pegawai.divisi,
          nik_anak: child.nikAnak,
          nama_anak: child.namaLengkap,
          anak_ke: child.anakKe,
          tanggal_lahir: child.tanggalLahir.toISOString().slice(0, 10),
          tanggal_ulang_tahun_20: twentiethBirthday.toISOString().slice(0, 10),
          sisa_hari: sisaHari,
          berhak_tunj_anak: child.berhakTunjAnak,
          urutan_prioritas: child.urutanPrioritas,
        };
      })
      .sort((a, b) => a.sisa_hari - b.sisa_hari);

    return {
      status: 'success',
      generated_at: evalDate.toISOString(),
      total: data.length,
      data,
    };
  }

  async getIntegrationHealth() {
    let dbStatus: 'connected' | 'disconnected' = 'disconnected';
    let lastSyncAt: string | null = null;

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
      const latestSync = await this.prisma.pegawaiRef.aggregate({
        _max: { syncedAt: true },
      });
      lastSyncAt = latestSync._max.syncedAt ? latestSync._max.syncedAt.toISOString() : null;
    } catch {
      dbStatus = 'disconnected';
    }

    const storageStatus = await this.checkMinioConnectivity();

    return {
      status: dbStatus === 'connected' && storageStatus === 'connected' ? 'ok' : 'degraded',
      db: dbStatus,
      storage: storageStatus,
      last_sync_at: lastSyncAt,
      timestamp: new Date().toISOString(),
    };
  }

  private async checkMinioConnectivity(): Promise<'connected' | 'disconnected'> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeoutPromise = new Promise<boolean>((_, reject) => {
        timer = setTimeout(() => reject(new Error('MinIO health check timeout')), 2000);
      });
      await Promise.race([this.minioClient.bucketExists(this.bucketName), timeoutPromise]);
      return 'connected';
    } catch {
      return 'disconnected';
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private buildRecapWorkbook(
    rows: Awaited<ReturnType<ReportingService['getPayrollRecap']>>['data'],
  ): ExcelJS.Workbook {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Rekap Kelayakan');

    sheet.columns = [
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 28 },
      { header: 'JK', key: 'jenis_kelamin', width: 6 },
      { header: 'Divisi', key: 'divisi', width: 20 },
      { header: 'Status Tunj. Istri', key: 'status_tunj_istri', width: 18 },
      { header: 'Berhak Tunj. Istri', key: 'berhak_tunj_istri', width: 18 },
      { header: 'Anak Total', key: 'anak_total', width: 12 },
      { header: 'Anak Berhak', key: 'anak_berhak', width: 12 },
      { header: 'Anak Cadangan', key: 'anak_cadangan_count', width: 14 },
      { header: 'Gol. Darah Keluarga', key: 'golongan_darah_keluarga', width: 20 },
      { header: 'Catatan', key: 'catatan_kelayakan', width: 28 },
    ];

    for (const row of rows) {
      sheet.addRow({
        nip: row.nip,
        nama_pegawai: row.nama_pegawai,
        jenis_kelamin: row.jenis_kelamin,
        divisi: row.divisi,
        status_tunj_istri: row.status_tunj_istri,
        berhak_tunj_istri:
          row.berhak_tunj_istri === null ? 'Pending' : row.berhak_tunj_istri ? 'Ya' : 'Tidak',
        anak_total: row.anak_total,
        anak_berhak: row.anak_berhak,
        anak_cadangan_count: row.anak_cadangan_count,
        golongan_darah_keluarga: row.golongan_darah_keluarga.join(', '),
        catatan_kelayakan: row.catatan_kelayakan,
      });
    }

    return workbook;
  }

  private buildRecapPdfBuffer(
    recap: Awaited<ReturnType<ReportingService['getPayrollRecap']>>,
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));

      doc.fontSize(14).text('Rekap Kelayakan Tunjangan Keluarga PT. ABC', { align: 'left' });
      doc.moveDown(0.3);
      doc.fontSize(10).text(`Periode: ${recap.periode} | Dibuat: ${recap.generated_at}`);
      doc.text(`Total Pegawai: ${recap.data.length}`);
      doc.moveDown(0.8);

      if (recap.data.length === 0) {
        doc.fontSize(10).text('Tidak ada data kelayakan keluarga untuk filter yang dipilih.');
      } else {
        for (const [index, row] of recap.data.entries()) {
          doc
            .fontSize(9)
            .text(
              `${index + 1}. ${row.nip} - ${row.nama_pegawai} (${row.divisi}, ${row.jenis_kelamin}) | Tunj. Istri: ${row.status_tunj_istri} | Anak Berhak: ${row.anak_berhak}/${row.anak_total} (Cadangan: ${row.anak_cadangan_count}) | ${row.catatan_kelayakan}`,
            );
          doc.moveDown(0.25);
        }
      }

      doc.end();
    });
  }
}
