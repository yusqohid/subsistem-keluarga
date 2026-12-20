import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Gender,
  StatusHidup,
  StatusPerkawinanPasangan,
  StatusVerifikasi,
  toWibCalendarDate,
} from '@pt-abc/shared';
import ExcelJS from 'exceljs';
import * as Minio from 'minio';
import { applyXlsxPresentation, toUtf8CsvBuffer } from './excel-report.helper';
import {
  buildOfficialLetterNumber,
  formatIndonesianDate,
  formatIndonesianDateTimeWib,
  renderFamilyDetailPdf,
  renderStructuredTablePdf,
} from './pdf-report.helper';
import { PrismaService } from '../../prisma/prisma.service';

export type ExportFormat = 'xlsx' | 'pdf' | 'csv' | 'json';

export interface ExportResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

export interface FamilyKkRow {
  no_kk: string;
  nama_kepala_keluarga: string;
  alamat_kk: string;
  kelurahan_kecamatan: string;
  kota_provinsi: string;
  tanggal_terbit_kk: string;
  status_verifikasi: string;
}

export interface FamilySpouseRow {
  id_pasangan: number;
  nik_pasangan: string;
  nama_lengkap: string;
  jenis_kelamin: string;
  tempat_tanggal_lahir: string;
  golongan_darah: string;
  pekerjaan: string | null;
  status_hubungan: string;
  no_buku_nikah: string;
  tanggal_menikah: string;
  status_perkawinan: string;
  tanggal_berakhir: string | null;
  status_hidup: string;
  status_verifikasi: string;
}

export interface FamilyChildRow {
  anak_ke: number;
  nik_anak: string;
  nama_lengkap: string;
  jenis_kelamin: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  golongan_darah: string;
  status_anak: string;
  no_akta_lahir: string;
  status_pendidikan: string | null;
  status_pernikahan: string;
  status_hidup: string;
  status_verifikasi: string;
}

export interface FamilyDetailData {
  nip: string;
  nama_pegawai: string;
  jenis_kelamin: string;
  divisi: string;
  jabatan: string;
  status_kepegawaian: string;
  tanggal_masuk: string;
  status_nikah_awal: string;
  nama_kepala_keluarga: string;
  kartu_keluarga: FamilyKkRow | null;
  istri: FamilySpouseRow[];
  anak: FamilyChildRow[];
}

export interface FamilyMasterRow {
  nip: string;
  nama_pegawai: string;
  jenis_kelamin: string;
  divisi: string;
  jabatan: string;
  kartu_keluarga: FamilyKkRow | null;
  nama_kepala_keluarga: string;
  istri: FamilySpouseRow | null;
  anak: FamilyChildRow[];
}

export interface FamilyListResponse {
  status: 'success';
  generated_at: string;
  pagination: {
    page: number;
    limit: number;
    total_records: number;
    total_pages: number;
  };
  data: FamilyMasterRow[];
}

interface EmployeeWithFamily {
  nip: string;
  namaPegawai: string;
  jenisKelamin: string;
  divisi: string;
  jabatan: string;
  statusKepegawaian: string;
  tanggalMasuk: Date;
  statusNikahAwal: string;
  kartuKeluarga: Array<{
    noKk: string;
    alamatKk: string;
    kelurahanKecamatan: string;
    kotaProvinsi: string;
    tanggalTerbitKk: Date;
    statusAktif: boolean;
    statusVerifikasi: string;
  }>;
  dataPasangan: Array<{
    idPasangan: number;
    nikPasangan: string;
    namaLengkap: string;
    jenisKelamin: string;
    tempatTanggalLahir: string;
    golonganDarah: string;
    pekerjaan: string | null;
    statusHubungan: string;
    noBukuNikah: string;
    tanggalMenikah: Date;
    statusPerkawinan: string;
    tanggalBerakhir: Date | null;
    statusHidup: string;
    statusVerifikasi: string;
  }>;
  dataAnak: Array<{
    anakKe: number;
    nikAnak: string;
    namaLengkap: string;
    jenisKelamin: string;
    tempatLahir: string;
    tanggalLahir: Date;
    golonganDarah: string;
    statusAnak: string;
    noAktaLahir: string;
    statusPendidikan: string | null;
    statusPernikahan: string;
    statusHidup: string;
    statusVerifikasi: string;
  }>;
}

const FAMILY_INCLUDE = {
  kartuKeluarga: {
    where: { statusAktif: true },
    orderBy: { tanggalTerbitKk: 'desc' as const },
  },
  dataPasangan: {
    where: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
    orderBy: { tanggalMenikah: 'desc' as const },
  },
  dataAnak: {
    where: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
    orderBy: { anakKe: 'asc' as const },
  },
};

function toIsoDate(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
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

  private resolveFormat(format: string | undefined, fallback: ExportFormat = 'pdf'): ExportFormat {
    const normalized = (format ?? fallback).toLowerCase();
    if (
      normalized !== 'xlsx' &&
      normalized !== 'pdf' &&
      normalized !== 'csv' &&
      normalized !== 'json'
    ) {
      throw new BadRequestException(
        "Format ekspor tidak valid. Gunakan 'xlsx', 'pdf', 'csv', atau 'json'.",
      );
    }
    return normalized;
  }

  private mapEmployee(emp: EmployeeWithFamily): FamilyDetailData {
    const kk = emp.kartuKeluarga[0] ?? null;
    const isMale = emp.jenisKelamin === Gender.L;
    return {
      nip: emp.nip,
      nama_pegawai: emp.namaPegawai,
      jenis_kelamin: emp.jenisKelamin,
      divisi: emp.divisi,
      jabatan: emp.jabatan,
      status_kepegawaian: emp.statusKepegawaian,
      tanggal_masuk: toIsoDate(emp.tanggalMasuk) ?? '',
      status_nikah_awal: emp.statusNikahAwal,
      nama_kepala_keluarga: emp.namaPegawai,
      kartu_keluarga: kk
        ? {
            no_kk: kk.noKk,
            nama_kepala_keluarga: emp.namaPegawai,
            alamat_kk: kk.alamatKk,
            kelurahan_kecamatan: kk.kelurahanKecamatan,
            kota_provinsi: kk.kotaProvinsi,
            tanggal_terbit_kk: toIsoDate(kk.tanggalTerbitKk) ?? '',
            status_verifikasi: kk.statusVerifikasi,
          }
        : null,
      istri: isMale
        ? emp.dataPasangan
            .filter((p) => p.statusHubungan === 'Istri')
            .map((p) => ({
              id_pasangan: p.idPasangan,
              nik_pasangan: p.nikPasangan,
              nama_lengkap: p.namaLengkap,
              jenis_kelamin: p.jenisKelamin,
              tempat_tanggal_lahir: p.tempatTanggalLahir,
              golongan_darah: p.golonganDarah,
              pekerjaan: p.pekerjaan,
              status_hubungan: p.statusHubungan,
              no_buku_nikah: p.noBukuNikah,
              tanggal_menikah: toIsoDate(p.tanggalMenikah) ?? '',
              status_perkawinan: p.statusPerkawinan,
              tanggal_berakhir: toIsoDate(p.tanggalBerakhir),
              status_hidup: p.statusHidup,
              status_verifikasi: p.statusVerifikasi,
            }))
        : [],
      anak: emp.dataAnak.map((a) => ({
        anak_ke: a.anakKe,
        nik_anak: a.nikAnak,
        nama_lengkap: a.namaLengkap,
        jenis_kelamin: a.jenisKelamin,
        tempat_lahir: a.tempatLahir,
        tanggal_lahir: toIsoDate(a.tanggalLahir) ?? '',
        golongan_darah: a.golonganDarah,
        status_anak: a.statusAnak,
        no_akta_lahir: a.noAktaLahir,
        status_pendidikan: a.statusPendidikan,
        status_pernikahan: a.statusPernikahan,
        status_hidup: a.statusHidup,
        status_verifikasi: a.statusVerifikasi,
      })),
    };
  }

  private toMasterRow(detail: FamilyDetailData): FamilyMasterRow {
    const activeWife =
      detail.istri.find(
        (s) =>
          s.status_perkawinan === StatusPerkawinanPasangan.MenikahAktif &&
          s.status_hidup === StatusHidup.Hidup,
      ) ?? null;
    return {
      nip: detail.nip,
      nama_pegawai: detail.nama_pegawai,
      jenis_kelamin: detail.jenis_kelamin,
      divisi: detail.divisi,
      jabatan: detail.jabatan,
      kartu_keluarga: detail.kartu_keluarga,
      nama_kepala_keluarga: detail.nama_kepala_keluarga,
      istri: activeWife,
      anak: detail.anak,
    };
  }

  async getFamilyDetail(nip: string): Promise<FamilyDetailData> {
    const emp = await this.prisma.pegawaiRef.findUnique({
      where: { nip },
      include: FAMILY_INCLUDE,
    });
    if (!emp) {
      throw new NotFoundException(`Data pegawai dengan NIP ${nip} tidak ditemukan.`);
    }
    return this.mapEmployee(emp as unknown as EmployeeWithFamily);
  }

  async getFamilyList(params: {
    nip?: string;
    divisi?: string;
    page?: number;
    limit?: number;
  }): Promise<FamilyListResponse> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(1, params.limit ?? 25), 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const [total, employees] = await Promise.all([
      this.prisma.pegawaiRef.count({ where }),
      this.prisma.pegawaiRef.findMany({
        where,
        include: FAMILY_INCLUDE,
        orderBy: { nip: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      status: 'success',
      generated_at: new Date().toISOString(),
      pagination: {
        page,
        limit,
        total_records: total,
        total_pages: Math.ceil(total / limit),
      },
      data: (employees as unknown as EmployeeWithFamily[]).map((emp) =>
        this.toMasterRow(this.mapEmployee(emp)),
      ),
    };
  }

  private async collectAllFamilyRows(params: {
    nip?: string;
    divisi?: string;
  }): Promise<FamilyMasterRow[]> {
    const allRows: FamilyMasterRow[] = [];
    let page = 1;
    const limit = 500;
    while (true) {
      const result = await this.getFamilyList({ ...params, page, limit });
      allRows.push(...result.data);
      if (result.data.length === 0 || page >= result.pagination.total_pages) {
        break;
      }
      page += 1;
    }
    return allRows;
  }

  async exportFamilyDetail(params: {
    nip: string;
    format?: string;
  }): Promise<ExportResult> {
    const format = this.resolveFormat(params.format, 'pdf');
    const detail = await this.getFamilyDetail(params.nip);
    const baseFilename = `data-keluarga-${detail.nip}`;
    const generatedAt = new Date();

    if (format === 'json') {
      return {
        buffer: Buffer.from(
          JSON.stringify(
            { status: 'success', generated_at: generatedAt.toISOString(), data: detail },
            null,
            2,
          ),
          'utf8',
        ),
        contentType: 'application/json; charset=utf-8',
        filename: `${baseFilename}.json`,
      };
    }

    if (format === 'pdf') {
      const pdfBuffer = await renderFamilyDetailPdf({
        detail,
        generatedAt,
        letter: {
          nomorSurat: buildOfficialLetterNumber('KEL', generatedAt),
          perihal: `Data Keluarga Pegawai a.n. ${detail.nama_pegawai} (${detail.nip})`,
          kepada: ['Sub-Sistem Penggajian / Sistem Utama', 'PT. ABC', 'Di Tempat'],
          pembuka: `Dengan hormat, bersama surat ini kami sampaikan data keluarga pegawai PT. ABC atas nama ${detail.nama_pegawai} (NIP ${detail.nip}) sebagai bahan pengolahan data lintas subsistem:`,
        },
      });
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    if (format === 'xlsx') {
      const workbook = this.buildFamilyDetailWorkbook(detail, generatedAt);
      const xlsxRaw = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(xlsxRaw),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `${baseFilename}.xlsx`,
      };
    }

    const workbook = this.buildFamilyDetailCsvWorkbook(detail);
    return {
      buffer: await toUtf8CsvBuffer(workbook),
      contentType: 'text/csv; charset=utf-8',
      filename: `${baseFilename}.csv`,
    };
  }

  async exportFamilyMaster(params: {
    nip?: string;
    divisi?: string;
    format?: string;
  }): Promise<ExportResult> {
    const format = this.resolveFormat(params.format, 'pdf');
    const rows = await this.collectAllFamilyRows({ nip: params.nip, divisi: params.divisi });
    const tanggalCetak = toWibCalendarDate(new Date()).toISOString().slice(0, 10);
    const baseFilename = `data-keluarga-pegawai-${tanggalCetak}`;
    const generatedAt = new Date();

    if (format === 'json') {
      return {
        buffer: Buffer.from(
          JSON.stringify(
            {
              status: 'success',
              generated_at: generatedAt.toISOString(),
              total: rows.length,
              data: rows,
            },
            null,
            2,
          ),
          'utf8',
        ),
        contentType: 'application/json; charset=utf-8',
        filename: `${baseFilename}.json`,
      };
    }

    if (format === 'pdf') {
      const pdfBuffer = await this.buildFamilyMasterPdf(rows, generatedAt);
      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    const workbook = this.buildFamilyMasterWorkbook(rows, generatedAt);
    if (format === 'csv') {
      const sheet = workbook.getWorksheet('Data Keluarga Pegawai');
      if (sheet) {
        workbook.removeWorksheet(sheet.id);
        const csvSheet = workbook.addWorksheet('Data Keluarga Pegawai');
        csvSheet.columns = [
          { header: 'No', key: 'no', width: 6 },
          { header: 'NIP', key: 'nip', width: 16 },
          { header: 'Nama Pegawai', key: 'nama_pegawai', width: 26 },
          { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 12 },
          { header: 'Divisi', key: 'divisi', width: 16 },
          { header: 'Jabatan', key: 'jabatan', width: 20 },
          { header: 'No KK', key: 'no_kk', width: 20 },
          { header: 'Nama Kepala Keluarga', key: 'kepala_keluarga', width: 26 },
          { header: 'Alamat KK', key: 'alamat_kk', width: 32 },
          { header: 'Nama Istri', key: 'nama_istri', width: 24 },
          { header: 'NIK Istri', key: 'nik_istri', width: 20 },
          { header: 'Jumlah Anak', key: 'jumlah_anak', width: 12 },
          { header: 'Daftar Anak', key: 'daftar_anak', width: 42 },
        ];
        rows.forEach((row, idx) => {
          csvSheet.addRow(this.toMasterExportRow(row, idx + 1));
        });
      }
      return {
        buffer: await toUtf8CsvBuffer(workbook),
        contentType: 'text/csv; charset=utf-8',
        filename: `${baseFilename}.csv`,
      };
    }

    applyXlsxPresentation(workbook.getWorksheet('Data Keluarga Pegawai')!, {
      title: 'Data Lengkap Keluarga Seluruh Pegawai PT. ABC',
      subtitle: `Dicetak: ${formatIndonesianDateTimeWib(generatedAt)}   |   Total Pegawai: ${rows.length}`,
      textKeys: ['nip', 'no_kk', 'nik_istri'],
      centerKeys: ['no', 'jenis_kelamin', 'jumlah_anak'],
    });
    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${baseFilename}.xlsx`,
    };
  }

  private buildFamilyDetailWorkbook(
    detail: FamilyDetailData,
    generatedAt: Date,
  ): ExcelJS.Workbook {
    const workbook = new ExcelJS.Workbook();

    const identitySheet = workbook.addWorksheet('Identitas & KK');
    identitySheet.columns = [
      { header: 'Field', key: 'field', width: 30 },
      { header: 'Nilai', key: 'value', width: 70 },
    ];
    const kk = detail.kartu_keluarga;
    const identityRows: Array<[string, string]> = [
      ['NIP', detail.nip],
      ['Nama Pegawai', detail.nama_pegawai],
      ['Jenis Kelamin', detail.jenis_kelamin === Gender.L ? 'Laki-laki (L)' : 'Perempuan (P)'],
      ['Divisi', detail.divisi],
      ['Jabatan', detail.jabatan],
      ['Status Kepegawaian', detail.status_kepegawaian],
      ['Tanggal Masuk', detail.tanggal_masuk],
      ['Status Nikah Awal', detail.status_nikah_awal],
      ['Nama Kepala Keluarga', detail.nama_kepala_keluarga],
      ['No. KK', kk?.no_kk ?? '-'],
      ['Alamat KK', kk?.alamat_kk ?? '-'],
      ['Kelurahan/Kecamatan', kk?.kelurahan_kecamatan ?? '-'],
      ['Kota/Provinsi', kk?.kota_provinsi ?? '-'],
      ['Tanggal Terbit KK', kk?.tanggal_terbit_kk ?? '-'],
      ['Status Verifikasi KK', kk?.status_verifikasi ?? '-'],
    ];
    for (const [field, value] of identityRows) {
      identitySheet.addRow({ field, value });
    }

    const memberSheet = workbook.addWorksheet('Anggota Keluarga');
    memberSheet.columns = [
      { header: 'Tipe Anggota', key: 'tipe', width: 14 },
      { header: 'NIK', key: 'nik', width: 20 },
      { header: 'Nama Lengkap', key: 'nama', width: 26 },
      { header: 'Jenis Kelamin', key: 'jk', width: 8 },
      { header: 'Tempat/Tanggal Lahir', key: 'ttl', width: 28 },
      { header: 'Gol. Darah', key: 'goldar', width: 10 },
      { header: 'Hubungan/Status Anak', key: 'hubungan', width: 18 },
      { header: 'No. Dokumen Legal', key: 'dok', width: 26 },
      { header: 'Status Pernikahan', key: 'nikah', width: 16 },
      { header: 'Status Hidup', key: 'hidup', width: 12 },
      { header: 'Status Verifikasi', key: 'verif', width: 16 },
    ];
    for (const spouse of detail.istri) {
      memberSheet.addRow({
        tipe: 'ISTRI',
        nik: spouse.nik_pasangan,
        nama: spouse.nama_lengkap,
        jk: spouse.jenis_kelamin,
        ttl: `${spouse.tempat_tanggal_lahir} · ${spouse.golongan_darah}`,
        goldar: spouse.golongan_darah,
        hubungan: spouse.status_hubungan,
        dok: spouse.no_buku_nikah,
        nikah: spouse.status_perkawinan,
        hidup: spouse.status_hidup,
        verif: spouse.status_verifikasi,
      });
    }
    for (const child of detail.anak) {
      memberSheet.addRow({
        tipe: `ANAK KE-${child.anak_ke}`,
        nik: child.nik_anak,
        nama: child.nama_lengkap,
        jk: child.jenis_kelamin,
        ttl: `${child.tempat_lahir}, ${child.tanggal_lahir} · ${child.golongan_darah}`,
        goldar: child.golongan_darah,
        hubungan: child.status_anak,
        dok: child.no_akta_lahir,
        nikah: child.status_pernikahan,
        hidup: child.status_hidup,
        verif: child.status_verifikasi,
      });
    }
    if (detail.istri.length === 0 && detail.anak.length === 0) {
      memberSheet.addRow({
        tipe: '-',
        nik: '-',
        nama: 'Belum ada data anggota keluarga terverifikasi',
        jk: '-',
        ttl: '-',
        goldar: '-',
        hubungan: '-',
        dok: '-',
        nikah: '-',
        hidup: '-',
        verif: '-',
      });
    }

    applyXlsxPresentation(identitySheet, {
      title: `Data Keluarga Pegawai — ${detail.nama_pegawai} (${detail.nip})`,
      subtitle: `Dicetak: ${formatIndonesianDateTimeWib(generatedAt)}`,
      textKeys: ['value'],
    });
    applyXlsxPresentation(memberSheet, {
      title: `Anggota Keluarga — ${detail.nama_pegawai} (${detail.nip})`,
      subtitle: `Dicetak: ${formatIndonesianDateTimeWib(generatedAt)}`,
      textKeys: ['nik', 'dok'],
      centerKeys: ['jk', 'goldar', 'hidup', 'verif'],
    });

    return workbook;
  }

  private buildFamilyDetailCsvWorkbook(detail: FamilyDetailData): ExcelJS.Workbook {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data Keluarga Pegawai');
    sheet.columns = [
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 24 },
      { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 12 },
      { header: 'Divisi', key: 'divisi', width: 16 },
      { header: 'Jabatan', key: 'jabatan', width: 20 },
      { header: 'No KK', key: 'no_kk', width: 20 },
      { header: 'Nama Kepala Keluarga', key: 'kepala_keluarga', width: 24 },
      { header: 'Alamat KK', key: 'alamat_kk', width: 30 },
      { header: 'Tipe Anggota', key: 'tipe', width: 14 },
      { header: 'Anak Ke', key: 'anak_ke', width: 8 },
      { header: 'NIK', key: 'nik', width: 20 },
      { header: 'Nama Lengkap', key: 'nama', width: 26 },
      { header: 'Hubungan', key: 'hubungan', width: 16 },
      { header: 'Tempat/Tanggal Lahir', key: 'ttl', width: 28 },
      { header: 'Gol. Darah', key: 'goldar', width: 10 },
      { header: 'No. Dokumen Legal', key: 'dok', width: 24 },
      { header: 'Status Pernikahan', key: 'nikah', width: 16 },
      { header: 'Status Hidup', key: 'hidup', width: 12 },
      { header: 'Status Verifikasi', key: 'verif', width: 16 },
    ];
    const base = {
      nip: detail.nip,
      nama_pegawai: detail.nama_pegawai,
      jenis_kelamin: detail.jenis_kelamin,
      divisi: detail.divisi,
      jabatan: detail.jabatan,
      no_kk: detail.kartu_keluarga?.no_kk ?? '-',
      kepala_keluarga: detail.nama_kepala_keluarga,
      alamat_kk: detail.kartu_keluarga?.alamat_kk ?? '-',
    };
    detail.istri.forEach((spouse, idx) => {
      sheet.addRow({
        ...base,
        tipe: 'ISTRI',
        anak_ke: idx + 1,
        nik: spouse.nik_pasangan,
        nama: spouse.nama_lengkap,
        hubungan: spouse.status_hubungan,
        ttl: `${spouse.tempat_tanggal_lahir} · ${spouse.golongan_darah}`,
        goldar: spouse.golongan_darah,
        dok: spouse.no_buku_nikah,
        nikah: spouse.status_perkawinan,
        hidup: spouse.status_hidup,
        verif: spouse.status_verifikasi,
      });
    });
    detail.anak.forEach((child) => {
      sheet.addRow({
        ...base,
        tipe: 'ANAK',
        anak_ke: child.anak_ke,
        nik: child.nik_anak,
        nama: child.nama_lengkap,
        hubungan: child.status_anak,
        ttl: `${child.tempat_lahir}, ${child.tanggal_lahir} · ${child.golongan_darah}`,
        goldar: child.golongan_darah,
        dok: child.no_akta_lahir,
        nikah: child.status_pernikahan,
        hidup: child.status_hidup,
        verif: child.status_verifikasi,
      });
    });
    if (detail.istri.length === 0 && detail.anak.length === 0) {
      sheet.addRow({
        ...base,
        tipe: '-',
        anak_ke: '-',
        nik: '-',
        nama: 'Belum ada data anggota keluarga terverifikasi',
        hubungan: '-',
        ttl: '-',
        goldar: '-',
        dok: '-',
        nikah: '-',
        hidup: '-',
        verif: '-',
      });
    }
    return workbook;
  }

  private toMasterExportRow(row: FamilyMasterRow, no: number): Record<string, string | number> {
    const daftarAnak =
      row.anak.length > 0
        ? row.anak
            .map(
              (c) =>
                `${c.anak_ke}. ${c.nama_lengkap} (${c.jenis_kelamin}, ${c.tanggal_lahir}, NIK ${c.nik_anak})`,
            )
            .join('\n')
        : '-';
    return {
      no,
      nip: row.nip,
      nama_pegawai: row.nama_pegawai,
      jenis_kelamin: row.jenis_kelamin,
      divisi: row.divisi,
      jabatan: row.jabatan,
      no_kk: row.kartu_keluarga?.no_kk ?? '-',
      kepala_keluarga: row.nama_kepala_keluarga,
      alamat_kk: row.kartu_keluarga?.alamat_kk ?? '-',
      nama_istri: row.istri?.nama_lengkap ?? '-',
      nik_istri: row.istri?.nik_pasangan ?? '-',
      jumlah_anak: row.anak.length,
      daftar_anak: daftarAnak,
    };
  }

  private buildFamilyMasterWorkbook(
    rows: FamilyMasterRow[],
    _generatedAt: Date,
  ): ExcelJS.Workbook {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data Keluarga Pegawai');
    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 26 },
      { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 12 },
      { header: 'Divisi', key: 'divisi', width: 16 },
      { header: 'Jabatan', key: 'jabatan', width: 20 },
      { header: 'No KK', key: 'no_kk', width: 20 },
      { header: 'Nama Kepala Keluarga', key: 'kepala_keluarga', width: 26 },
      { header: 'Alamat KK', key: 'alamat_kk', width: 32 },
      { header: 'Nama Istri', key: 'nama_istri', width: 24 },
      { header: 'NIK Istri', key: 'nik_istri', width: 20 },
      { header: 'Jumlah Anak', key: 'jumlah_anak', width: 12 },
      { header: 'Daftar Anak', key: 'daftar_anak', width: 42 },
    ];
    rows.forEach((row, idx) => {
      sheet.addRow(this.toMasterExportRow(row, idx + 1));
    });
    return workbook;
  }

  private buildFamilyMasterPdf(
    rows: FamilyMasterRow[],
    generatedAt: Date,
  ): Promise<Buffer> {
    return renderStructuredTablePdf({
      title: 'Data Lengkap Keluarga Seluruh Pegawai PT. ABC',
      subtitle: `Dicetak: ${formatIndonesianDateTimeWib(generatedAt)}   ·   Total Pegawai: ${rows.length}`,
      letter: {
        nomorSurat: buildOfficialLetterNumber('KEL', generatedAt),
        perihal: 'Laporan Data Lengkap Keluarga Pegawai',
        kepada: ['Sub-Sistem Penggajian / Sistem Utama', 'PT. ABC', 'Di Tempat'],
        pembuka:
          'Dengan hormat, bersama surat ini kami sampaikan data lengkap keluarga seluruh pegawai PT. ABC dalam satu daftar resmi (satu baris per pegawai) sebagai bahan pengolahan data lintas subsistem:',
      },
      columns: [
        {
          header: 'No',
          width: 24,
          align: 'center',
          render: (_row, index) => ({ primary: String(index + 1), color: '#4B5563' }),
        },
        {
          header: 'NIP',
          width: 62,
          render: (row) => ({ primary: row.nip, color: '#374151' }),
        },
        {
          header: 'Pegawai',
          width: 126,
          render: (row) => ({
            primary: row.nama_pegawai,
            secondary: `${row.jenis_kelamin === 'L' ? 'L' : 'P'} · ${row.divisi} · ${row.jabatan}`,
            bold: true,
          }),
        },
        {
          header: 'No. KK / Kepala Keluarga',
          width: 104,
          render: (row) => ({
            primary: row.kartu_keluarga?.no_kk ?? '-',
            secondary: `Kepala: ${row.nama_kepala_keluarga}`,
          }),
        },
        {
          header: 'Istri',
          width: 128,
          render: (row) => ({
            primary: row.istri?.nama_lengkap ?? '-',
            secondary: row.istri
              ? `NIK ${row.istri.nik_pasangan} · ${row.istri.status_perkawinan}`
              : row.jenis_kelamin === 'P'
                ? 'Pegawai perempuan (kepala keluarga)'
                : 'Tidak ada data istri',
            bold: Boolean(row.istri),
          }),
        },
        {
          header: 'Anak',
          width: 210,
          render: (row) => ({
            primary: `${row.anak.length} anak`,
            secondary:
              row.anak.length > 0
                ? row.anak
                    .map(
                      (c) =>
                        `${c.anak_ke}. ${c.nama_lengkap} (${c.jenis_kelamin}, ${formatIndonesianDate(c.tanggal_lahir)}, NIK ${c.nik_anak})`,
                    )
                    .join('\n')
                : 'Tidak ada data anak',
            bold: row.anak.length > 0,
          }),
        },
      ],
      rows,
      emptyMessage: 'Tidak ada data pegawai untuk filter yang dipilih.',
    });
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
}
