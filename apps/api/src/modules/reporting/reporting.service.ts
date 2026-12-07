import { BadRequestException, Injectable } from '@nestjs/common';
import {
  Gender,
  PERIODE_REGEX,
  StatusHidup,
  StatusPerkawinanPasangan,
  StatusTunjanganIstriLabel,
  StatusVerifikasi,
  getWibPeriodeString,
  toWibCalendarDate,
} from '@pt-abc/shared';
import ExcelJS from 'exceljs';
import * as Minio from 'minio';
import { applyXlsxPresentation, toUtf8CsvBuffer } from './excel-report.helper';
import {
  formatIndonesianDate,
  formatIndonesianDateTimeWib,
  renderStructuredTablePdf,
} from './pdf-report.helper';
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

export interface PayrollRecapChildItem {
  anak_ke: number;
  urutan_prioritas: number | null;
  nik_anak: string;
  nama: string;
}

export interface PayrollRecapRow {
  nip: string;
  nama_pegawai: string;
  jenis_kelamin: string;
  divisi: string;
  status_tunj_istri: StatusTunjanganIstriLabel | string;
  berhak_tunj_istri: boolean | null;
  anak_total: number;
  anak_berhak: number;
  daftar_anak_berhak: PayrollRecapChildItem[];
  anak_cadangan_count: number;
  golongan_darah_keluarga: string[];
  catatan_kelayakan: string;
}

export interface PayrollRecapResponse {
  status: 'success';
  periode: string;
  generated_at: string;
  source: 'snapshot' | 'realtime_eval';
  pagination: {
    page: number;
    limit: number;
    total_records: number;
    total_pages: number;
  };
  data: PayrollRecapRow[];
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

  private resolvePeriode(periode: string | undefined, required: boolean): string {
    if (!periode || periode.trim().length === 0) {
      if (required) {
        throw new BadRequestException({
          message: "Parameter query 'periode' wajib diisi (format YYYY-MM).",
          details: [{ field: 'periode', issue: 'Wajib diisi dengan format YYYY-MM' }],
        });
      }
      return getWibPeriodeString(new Date());
    }

    const trimmed = periode.trim();
    if (!PERIODE_REGEX.test(trimmed)) {
      throw new BadRequestException({
        message: "Format parameter 'periode' tidak valid. Gunakan format YYYY-MM.",
        details: [{ field: 'periode', issue: 'Harus berformat YYYY-MM (misal 2026-11)' }],
      });
    }
    return trimmed;
  }

  private getEvaluationDateForPeriode(periode: string): {
    evalDate: Date;
    isHistorical: boolean;
  } {
    const currentPeriode = getWibPeriodeString(new Date());
    if (periode >= currentPeriode) {
      return {
        evalDate: toWibCalendarDate(new Date()),
        isHistorical: false,
      };
    }

    const [yearStr, monthStr] = periode.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    // Hari terakhir bulan periode dalam kalender UTC (mis. 2026-10-31)
    return {
      evalDate: new Date(Date.UTC(year, month, 0)),
      isHistorical: true,
    };
  }

  async getPayrollRecap(params: {
    periode?: string;
    requirePeriode?: boolean;
    divisi?: string;
    nip?: string;
    page?: number;
    limit?: number;
  }): Promise<PayrollRecapResponse> {
    const periode = this.resolvePeriode(params.periode, Boolean(params.requirePeriode));
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(1, params.limit ?? 100), 500);

    const { evalDate, isHistorical } = this.getEvaluationDateForPeriode(periode);

    // Jika periode historis memiliki snapshot bulanan tersimpan, gunakan snapshot tersebut (P0-4)
    const snapshotRepo = (this.prisma as unknown as {
      rekapKelayakanSnapshot?: {
        count?: (args: unknown) => Promise<number>;
        findMany?: (args: unknown) => Promise<
          Array<{
            nip: string;
            namaPegawai: string;
            jenisKelamin: Gender;
            divisi: string;
            statusTunjIstri: string;
            berhakTunjIstri: boolean | null;
            anakTotal: number;
            anakBerhak: number;
            daftarAnakBerhak: unknown;
            anakCadanganCount: number;
            golonganDarahKeluarga: unknown;
            catatanKelayakan: string;
            generatedAt: Date;
          }>
        >;
      };
    }).rekapKelayakanSnapshot;

    if (isHistorical && snapshotRepo?.count && snapshotRepo.findMany) {
      const snapshotWhere = {
        periode,
        ...(params.divisi ? { divisi: params.divisi } : {}),
        ...(params.nip ? { nip: params.nip } : {}),
      };
      const snapshotCount = await snapshotRepo.count({ where: snapshotWhere });
      if (snapshotCount > 0) {
        const snapshots = await snapshotRepo.findMany({
          where: snapshotWhere,
          orderBy: { nip: 'asc' },
          skip: (page - 1) * limit,
          take: limit,
        });

        return {
          status: 'success',
          periode,
          generated_at: snapshots[0]?.generatedAt?.toISOString() ?? new Date().toISOString(),
          source: 'snapshot',
          pagination: {
            page,
            limit,
            total_records: snapshotCount,
            total_pages: Math.ceil(snapshotCount / limit),
          },
          data: snapshots.map((s) => ({
            nip: s.nip,
            nama_pegawai: s.namaPegawai,
            jenis_kelamin: s.jenisKelamin,
            divisi: s.divisi,
            status_tunj_istri: s.statusTunjIstri,
            berhak_tunj_istri: s.berhakTunjIstri,
            anak_total: s.anakTotal,
            anak_berhak: s.anakBerhak,
            daftar_anak_berhak: Array.isArray(s.daftarAnakBerhak)
              ? (s.daftarAnakBerhak as PayrollRecapChildItem[])
              : [],
            anak_cadangan_count: s.anakCadanganCount,
            golongan_darah_keluarga: Array.isArray(s.golonganDarahKeluarga)
              ? (s.golonganDarahKeluarga as string[])
              : [],
            catatan_kelayakan: s.catatanKelayakan,
          })),
        };
      }
    }

    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const [total, employees] = await Promise.all([
      this.prisma.pegawaiRef.count({ where }),
      this.prisma.pegawaiRef.findMany({
        where,
        include: {
          kartuKeluarga: {
            where: { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
          },
          dataPasangan: true,
          dataAnak: { orderBy: { anakKe: 'asc' } },
        },
        orderBy: { nip: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const data = employees.map((emp) => {
      const kks = isHistorical
        ? emp.kartuKeluarga.filter(
            (kk) => !kk.tanggalTerbitKk || kk.tanggalTerbitKk.getTime() <= evalDate.getTime(),
          )
        : emp.kartuKeluarga;

      const relevantSpouses = emp.dataPasangan
        .filter((p) => {
          if (!isHistorical || !p.tanggalMenikah) return true;
          return p.tanggalMenikah.getTime() <= evalDate.getTime();
        })
        .map((p) => {
          const endedAfterPeriod =
            isHistorical &&
            p.tanggalBerakhir !== null &&
            p.tanggalBerakhir !== undefined &&
            p.tanggalBerakhir.getTime() > evalDate.getTime();

          return {
            idPasangan: p.idPasangan,
            statusHubungan: p.statusHubungan,
            statusPerkawinan: endedAfterPeriod
              ? StatusPerkawinanPasangan.MenikahAktif
              : p.statusPerkawinan,
            statusHidup: (endedAfterPeriod ? StatusHidup.Hidup : p.statusHidup) as StatusHidup,
            statusVerifikasi: p.statusVerifikasi,
            berhakTunjIstri: p.berhakTunjIstri,
            tanggalMenikah: p.tanggalMenikah,
            golonganDarah: p.golonganDarah,
          };
        });

      const relevantChildren = emp.dataAnak.filter((a) => {
        if (!isHistorical || !a.tanggalLahir) return true;
        return a.tanggalLahir.getTime() <= evalDate.getTime();
      });

      const evaluation = evaluateEmployeeEligibility(
        {
          idPegawai: emp.idPegawai,
          nip: emp.nip,
          jenisKelamin: emp.jenisKelamin as Gender,
          statusNikahAwal: emp.statusNikahAwal,
          hasVerifiedKk: kks.length > 0,
        },
        relevantSpouses,
        relevantChildren.map((a) => ({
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

      const childEvalById = new Map(evaluation.children.map((c) => [c.idAnak, c]));
      const eligibleChildren = relevantChildren
        .filter((a) => childEvalById.get(a.idAnak)?.berhakTunjAnak)
        .map((a) => ({
          anak_ke: a.anakKe,
          urutan_prioritas: childEvalById.get(a.idAnak)?.urutanPrioritas ?? null,
          nik_anak: a.nikAnak,
          nama: a.namaLengkap,
        }));

      const verifiedChildren = relevantChildren.filter(
        (a) => a.statusVerifikasi === StatusVerifikasi.Terverifikasi,
      );
      const bloodTypes = Array.from(
        new Set([
          ...relevantSpouses
            .filter((p) => p.statusVerifikasi === StatusVerifikasi.Terverifikasi)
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
        daftar_anak_berhak: eligibleChildren,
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
      periode,
      generated_at: new Date().toISOString(),
      source: 'realtime_eval',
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
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(1, params.limit ?? 100), 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const employees = await this.prisma.pegawaiRef.findMany({
      where,
      include: {
        kartuKeluarga: {
          where: params.include_inactive
            ? { statusAktif: true }
            : { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
        },
        dataPasangan: params.include_inactive
          ? true
          : {
              where: {
                statusVerifikasi: StatusVerifikasi.Terverifikasi,
                statusHidup: StatusHidup.Hidup,
                statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
              },
            },
        dataAnak: params.include_inactive
          ? { orderBy: { anakKe: 'asc' } }
          : {
              where: {
                statusVerifikasi: StatusVerifikasi.Terverifikasi,
                statusHidup: StatusHidup.Hidup,
                statusPernikahan: 'Belum Menikah',
              },
              orderBy: { anakKe: 'asc' },
            },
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

    const allData: PayrollRecapRow[] = [];
    let currentPage = 1;
    let firstPageMeta: PayrollRecapResponse | null = null;

    // P0-4: Tarik seluruh halaman sampai total_records (tidak terpotong di 500 baris)
    while (true) {
      const pageResult = await this.getPayrollRecap({
        periode: params.periode,
        divisi: params.divisi,
        nip: params.nip,
        page: currentPage,
        limit: 500,
      });

      if (!firstPageMeta) {
        firstPageMeta = pageResult;
      }

      allData.push(...pageResult.data);

      if (
        pageResult.data.length === 0 ||
        currentPage >= pageResult.pagination.total_pages ||
        allData.length >= pageResult.pagination.total_records
      ) {
        break;
      }
      currentPage += 1;
    }

    const fullRecap: PayrollRecapResponse = {
      ...(firstPageMeta as PayrollRecapResponse),
      pagination: {
        page: 1,
        limit: allData.length || 1,
        total_records: firstPageMeta?.pagination.total_records ?? allData.length,
        total_pages: 1,
      },
      data: allData,
    };

    const baseFilename = `rekap-kelayakan-keluarga-${fullRecap.periode}`;

    if (format === 'json') {
      return {
        buffer: Buffer.from(JSON.stringify(fullRecap, null, 2), 'utf8'),
        contentType: 'application/json; charset=utf-8',
        filename: `${baseFilename}.json`,
      };
    }

    if (format === 'pdf') {
      const pdfBuffer = await this.buildRecapPdfBuffer(fullRecap);
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    const { workbook, sheet } = this.buildRecapWorkbook(fullRecap.data);
    if (format === 'csv') {
      return {
        buffer: await toUtf8CsvBuffer(workbook),
        contentType: 'text/csv; charset=utf-8',
        filename: `${baseFilename}.csv`,
      };
    }

    applyXlsxPresentation(sheet, {
      title: 'Rekap Kelayakan Tunjangan Keluarga PT. ABC',
      subtitle: `Periode: ${fullRecap.periode}   |   Dicetak: ${formatIndonesianDateTimeWib(fullRecap.generated_at)}   |   Total Pegawai: ${fullRecap.data.length}`,
      textKeys: ['nip'],
      centerKeys: ['jenis_kelamin', 'berhak_tunj_istri', 'anak_total', 'anak_berhak', 'anak_cadangan_count'],
    });
    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${baseFilename}.xlsx`,
    };
  }

  async getH90Warnings(params?: { divisi?: string; nip?: string; evaluationDate?: Date }) {
    const evalDate = params?.evaluationDate
      ? toWibCalendarDate(params.evaluationDate)
      : toWibCalendarDate(new Date());

    const children = await this.prisma.dataAnak.findMany({
      where: {
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        statusHidup: StatusHidup.Hidup,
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

  async exportH90Warnings(params: {
    format?: string;
    divisi?: string;
    nip?: string;
  }): Promise<ExportResult> {
    const format = (params.format ?? 'csv').toLowerCase();
    if (format !== 'xlsx' && format !== 'pdf' && format !== 'csv' && format !== 'json') {
      throw new BadRequestException(
        "Format ekspor tidak valid. Gunakan 'xlsx', 'pdf', 'csv', atau 'json'.",
      );
    }

    const h90 = await this.getH90Warnings({ divisi: params.divisi, nip: params.nip });
    const baseFilename = `peringatan-dini-h90-${getWibPeriodeString(new Date())}`;

    if (format === 'json') {
      return {
        buffer: Buffer.from(JSON.stringify(h90, null, 2), 'utf8'),
        contentType: 'application/json; charset=utf-8',
        filename: `${baseFilename}.json`,
      };
    }

    if (format === 'pdf') {
      const pdfBuffer = await this.buildH90PdfBuffer(h90);
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Peringatan H-90');
    sheet.columns = [
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 24 },
      { header: 'Divisi', key: 'divisi', width: 16 },
      { header: 'Nama Anak', key: 'nama_anak', width: 24 },
      { header: 'Anak Ke', key: 'anak_ke', width: 10 },
      { header: 'NIK Anak', key: 'nik_anak', width: 20 },
      { header: 'Tanggal Lahir', key: 'tanggal_lahir', width: 14 },
      { header: 'Batas 20 Tahun', key: 'tanggal_ulang_tahun_20', width: 14 },
      { header: 'Sisa Hari', key: 'sisa_hari', width: 12 },
      { header: 'Status Tunjangan', key: 'status_tunjangan', width: 22 },
    ];
    for (const row of h90.data) {
      sheet.addRow({
        ...row,
        status_tunjangan: row.berhak_tunj_anak
          ? `Berhak · Prioritas ${row.urutan_prioritas ?? '-'}`
          : 'Cadangan',
      });
    }

    if (format === 'csv') {
      return {
        buffer: await toUtf8CsvBuffer(workbook),
        contentType: 'text/csv; charset=utf-8',
        filename: `${baseFilename}.csv`,
      };
    }

    applyXlsxPresentation(sheet, {
      title: 'Laporan Peringatan Dini H-90 Batas Usia 20 Tahun PT. ABC',
      subtitle: `Tanggal Evaluasi: ${formatIndonesianDateTimeWib(h90.generated_at)}   |   Total Anak: ${h90.total}`,
      textKeys: ['nip', 'nik_anak'],
      centerKeys: ['anak_ke', 'tanggal_lahir', 'tanggal_ulang_tahun_20', 'sisa_hari'],
    });
    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${baseFilename}.xlsx`,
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
  ): { workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet } {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Rekap Kelayakan');

    sheet.columns = [
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 26 },
      { header: 'JK', key: 'jenis_kelamin', width: 6 },
      { header: 'Divisi', key: 'divisi', width: 18 },
      { header: 'Status Tunj. Istri', key: 'status_tunj_istri', width: 18 },
      { header: 'Berhak Tunj. Istri', key: 'berhak_tunj_istri', width: 16 },
      { header: 'Anak Total', key: 'anak_total', width: 12 },
      { header: 'Anak Berhak', key: 'anak_berhak', width: 12 },
      { header: 'Daftar Anak Berhak', key: 'daftar_anak_berhak', width: 32 },
      { header: 'Anak Cadangan', key: 'anak_cadangan_count', width: 14 },
      { header: 'Gol. Darah Keluarga', key: 'golongan_darah_keluarga', width: 20 },
      { header: 'Catatan', key: 'catatan_kelayakan', width: 34 },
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
        daftar_anak_berhak:
          row.daftar_anak_berhak.length > 0
            ? row.daftar_anak_berhak
                .map((c) => `P${c.urutan_prioritas ?? c.anak_ke}: ${c.nama}`)
                .join(', ')
            : '-',
        anak_cadangan_count: row.anak_cadangan_count,
        golongan_darah_keluarga: row.golongan_darah_keluarga.join(', '),
        catatan_kelayakan: row.catatan_kelayakan,
      });
    }

    return { workbook, sheet };
  }

  private buildH90PdfBuffer(
    h90: Awaited<ReturnType<ReportingService['getH90Warnings']>>,
  ): Promise<Buffer> {
    const kritisCount = h90.data.filter((row) => row.sisa_hari <= 30).length;
    const berhakCount = h90.data.filter((row) => row.berhak_tunj_anak).length;
    const cadanganCount = h90.data.length - berhakCount;

    return renderStructuredTablePdf({
      title: 'Laporan Peringatan Dini H-90 Batas Usia 20 Tahun',
      subtitle: `Tanggal Evaluasi: ${formatIndonesianDateTimeWib(h90.generated_at)}   ·   Jendela Pemantauan: 90 Hari ke Depan`,
      cards: [
        { label: 'Total Anak H-90', value: String(h90.total), accentColor: '#1E293B' },
        { label: 'Kritis (<= 30 Hari)', value: String(kritisCount), accentColor: '#DC2626' },
        { label: 'Berhak Tunjangan', value: String(berhakCount), accentColor: '#16A34A' },
        { label: 'Cadangan', value: String(cadanganCount), accentColor: '#2563EB' },
      ],
      columns: [
        {
          header: 'No',
          width: 28,
          align: 'center',
          render: (_row, index) => ({ primary: String(index + 1), color: '#4B5563' }),
        },
        {
          header: 'Pegawai',
          width: 135,
          render: (row) => ({
            primary: row.nama_pegawai,
            secondary: `NIP ${row.nip} · ${row.divisi}`,
            bold: true,
          }),
        },
        {
          header: 'Nama Anak',
          width: 145,
          render: (row) => ({
            primary: row.nama_anak,
            secondary: `Anak ke-${row.anak_ke}`,
            bold: true,
          }),
        },
        {
          header: 'NIK Anak',
          width: 110,
          render: (row) => ({ primary: row.nik_anak, color: '#374151' }),
        },
        {
          header: 'Tgl Lahir',
          width: 75,
          render: (row) => ({ primary: formatIndonesianDate(row.tanggal_lahir), color: '#374151' }),
        },
        {
          header: 'Batas 20 Th',
          width: 75,
          render: (row) => ({
            primary: formatIndonesianDate(row.tanggal_ulang_tahun_20),
            color: '#374151',
          }),
        },
        {
          header: 'Sisa Hari',
          width: 76,
          align: 'center',
          render: (row) => ({
            badge:
              row.sisa_hari <= 30
                ? { text: `H-${row.sisa_hari} (${row.sisa_hari}h)`, bgColor: '#FEE2E2', textColor: '#991B1B' }
                : { text: `H-${row.sisa_hari} (${row.sisa_hari}h)`, bgColor: '#FEF3C7', textColor: '#92400E' },
          }),
        },
        {
          header: 'Status Tunjangan',
          width: 125,
          render: (row) => ({
            badge: row.berhak_tunj_anak
              ? {
                  text: `Berhak · Prioritas ${row.urutan_prioritas ?? '-'}`,
                  bgColor: '#DCFCE7',
                  textColor: '#166534',
                }
              : {
                  text: 'Cadangan',
                  bgColor: '#DBEAFE',
                  textColor: '#1E40AF',
                },
          }),
        },
      ],
      rows: h90.data,
      emptyMessage: 'Tidak ada anak dalam jendela peringatan H-90 pada tanggal evaluasi ini.',
    });
  }

  private buildRecapPdfBuffer(
    recap: Awaited<ReturnType<ReportingService['getPayrollRecap']>>,
  ): Promise<Buffer> {
    const berhakIstriCount = recap.data.filter((row) => row.status_tunj_istri === 'Ya').length;
    const totalAnakBerhak = recap.data.reduce((sum, row) => sum + row.anak_berhak, 0);
    const totalAnakCadangan = recap.data.reduce((sum, row) => sum + row.anak_cadangan_count, 0);

    return renderStructuredTablePdf({
      title: 'Rekap Kelayakan Tunjangan Keluarga PT. ABC',
      subtitle: `Periode Penggajian: ${recap.periode}   ·   Dicetak: ${formatIndonesianDateTimeWib(recap.generated_at)}`,
      cards: [
        { label: 'Total Pegawai', value: String(recap.data.length), accentColor: '#1E293B' },
        { label: 'Berhak Tunj. Istri', value: String(berhakIstriCount), accentColor: '#16A34A' },
        { label: 'Total Anak Berhak', value: String(totalAnakBerhak), accentColor: '#2563EB' },
        { label: 'Total Anak Cadangan', value: String(totalAnakCadangan), accentColor: '#D97706' },
      ],
      columns: [
        {
          header: 'No',
          width: 28,
          align: 'center',
          render: (_row, index) => ({ primary: String(index + 1), color: '#4B5563' }),
        },
        {
          header: 'NIP',
          width: 78,
          render: (row) => ({ primary: row.nip, color: '#374151' }),
        },
        {
          header: 'Pegawai & Divisi',
          width: 145,
          render: (row) => ({
            primary: row.nama_pegawai,
            secondary: `${row.divisi} · ${row.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}`,
            bold: true,
          }),
        },
        {
          header: 'Tunj. Istri',
          width: 68,
          align: 'center',
          render: (row) => ({
            badge:
              row.status_tunj_istri === 'Ya'
                ? { text: 'Ya', bgColor: '#DCFCE7', textColor: '#166534' }
                : row.status_tunj_istri === 'Pending'
                  ? { text: 'Pending', bgColor: '#FEF3C7', textColor: '#92400E' }
                  : { text: 'Tidak', bgColor: '#F3F4F6', textColor: '#4B5563' },
          }),
        },
        {
          header: 'Anak Berhak',
          width: 160,
          render: (row) => ({
            primary: `${row.anak_berhak} / ${row.anak_total} Anak Berhak`,
            secondary:
              row.daftar_anak_berhak.length > 0
                ? row.daftar_anak_berhak
                    .map((c) => `P${c.urutan_prioritas ?? c.anak_ke}: ${c.nama}`)
                    .join(', ')
                : undefined,
            bold: true,
          }),
        },
        {
          header: 'Cad.',
          width: 42,
          align: 'center',
          render: (row) => ({
            primary: String(row.anak_cadangan_count),
            color: row.anak_cadangan_count > 0 ? '#1E40AF' : '#6B7280',
          }),
        },
        {
          header: 'Gol. Darah',
          width: 66,
          align: 'center',
          render: (row) => ({
            primary:
              row.golongan_darah_keluarga.length > 0
                ? row.golongan_darah_keluarga.join(', ')
                : '-',
            color: '#374151',
          }),
        },
        {
          header: 'Catatan Kelayakan',
          width: 182,
          render: (row) => ({ primary: row.catatan_kelayakan, color: '#374151' }),
        },
      ],
      rows: recap.data,
      emptyMessage: 'Tidak ada data kelayakan keluarga untuk filter yang dipilih.',
    });
  }
}
