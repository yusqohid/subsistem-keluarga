import { BadRequestException, Injectable } from '@nestjs/common';
import { getWibPeriodeString } from '@pt-abc/shared';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
import { applyXlsxPresentation, toUtf8CsvBuffer } from '../reporting/excel-report.helper';
import {
  formatIndonesianDate,
  formatIndonesianDateTimeWib,
  renderStructuredTablePdf,
} from '../reporting/pdf-report.helper';

const DATE_FILTER_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const PERISTIWA_LABELS: Record<string, string> = {
  VERIFIKASI: 'Verifikasi HRD',
  VERIFIKASI_AWAL: 'Verifikasi Awal',
  AUTO_PROMOSI: 'Promosi Prioritas',
  LAHIR: 'Kelahiran Anak',
  MENIKAH: 'Pernikahan',
  ANAK_MENIKAH: 'Anak Menikah',
  AUTO_CUTOFF_20: 'Batas Usia > 20 Th',
  WAFAT: 'Meninggal Dunia',
  CERAI: 'Perceraian',
  CERAI_HIDUP: 'Perceraian',
  KOREKSI_HRD: 'Koreksi HRD',
};

const TUNJANGAN_LABELS: Record<string, string> = {
  BERHAK: 'Berhak',
  BERHAK_ISTRI: 'Berhak (Istri)',
  BERHAK_P1: 'Berhak · Prioritas 1',
  BERHAK_ANAK_1: 'Berhak · Prioritas 1',
  BERHAK_P2: 'Berhak · Prioritas 2',
  BERHAK_ANAK_2: 'Berhak · Prioritas 2',
  CADANGAN: 'Cadangan',
  PENDING: 'Menunggu Verifikasi',
  MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
  TIDAK_BERHAK: 'Tidak Berhak',
  GUGUR: 'Gugur',
};

const ENTITAS_LABELS: Record<string, string> = {
  ANAK: 'Data Anak',
  PASANGAN: 'Data Pasangan',
  KELUARGA: 'Data Keluarga',
  PEGAWAI: 'Data Pegawai',
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  private buildWhereClause(filters: {
    divisi?: string;
    nip?: string;
    jenisPeristiwa?: string;
    startDate?: string;
    endDate?: string;
  }) {
    if (filters.startDate && !DATE_FILTER_REGEX.test(filters.startDate)) {
      throw new BadRequestException('Format start_date tidak valid. Gunakan YYYY-MM-DD.');
    }
    if (filters.endDate && !DATE_FILTER_REGEX.test(filters.endDate)) {
      throw new BadRequestException('Format end_date tidak valid. Gunakan YYYY-MM-DD.');
    }

    const waktuCatat: { gte?: Date; lte?: Date } = {};
    if (filters.startDate) {
      waktuCatat.gte = new Date(`${filters.startDate}T00:00:00.000+07:00`);
    }
    if (filters.endDate) {
      waktuCatat.lte = new Date(`${filters.endDate}T23:59:59.999+07:00`);
    }

    return {
      ...(filters.jenisPeristiwa ? { jenisPeristiwa: filters.jenisPeristiwa } : {}),
      ...(waktuCatat.gte || waktuCatat.lte ? { waktuCatat } : {}),
      pegawai: {
        ...(filters.divisi ? { divisi: filters.divisi } : {}),
        ...(filters.nip ? { nip: filters.nip } : {}),
      },
    };
  }

  async findAuditLogs(filters: {
    divisi?: string;
    nip?: string;
    jenisPeristiwa?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page ?? 1;
    const limit = Math.min(filters.limit ?? 50, 200);
    const where = this.buildWhereClause(filters);

    const [total, data] = await Promise.all([
      this.prisma.riwayatPerubahanKeluarga.count({ where }),
      this.prisma.riwayatPerubahanKeluarga.findMany({
        where,
        include: {
          pegawai: { select: { nip: true, namaPegawai: true, divisi: true } },
        },
        orderBy: { waktuCatat: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      status: 'success',
      pagination: {
        page,
        limit,
        total_records: total,
        total_pages: Math.ceil(total / limit),
      },
      data,
    };
  }

  async exportAuditLogs(params: {
    format?: string;
    divisi?: string;
    nip?: string;
    jenisPeristiwa?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const format = (params.format ?? 'xlsx').toLowerCase();
    if (format !== 'xlsx' && format !== 'pdf' && format !== 'csv' && format !== 'json') {
      throw new BadRequestException(
        "Format ekspor tidak valid. Gunakan 'xlsx', 'pdf', 'csv', atau 'json'.",
      );
    }

    const where = this.buildWhereClause(params);
    const rows = await this.prisma.riwayatPerubahanKeluarga.findMany({
      where,
      include: {
        pegawai: { select: { nip: true, namaPegawai: true, divisi: true } },
      },
      orderBy: { waktuCatat: 'desc' },
      take: 2000,
    });

    const baseFilename = `audit-trail-keluarga-${getWibPeriodeString(new Date())}`;

    if (format === 'json') {
      return {
        buffer: Buffer.from(
          JSON.stringify(
            {
              status: 'success',
              generated_at: new Date().toISOString(),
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
      const autoPromosiCount = rows.filter((r) => r.jenisPeristiwa === 'AUTO_PROMOSI').length;
      const cutoffCount = rows.filter((r) => r.jenisPeristiwa === 'AUTO_CUTOFF_20').length;
      const verifikasiCount = rows.filter((r) =>
        r.jenisPeristiwa === 'VERIFIKASI' || r.jenisPeristiwa === 'VERIFIKASI_AWAL',
      ).length;

      const dateFilterLabel =
        params.startDate || params.endDate
          ? `${params.startDate ?? 'Awal'} s.d. ${params.endDate ?? 'Sekarang'}`
          : 'Semua Periode';

      const pdfBuffer = await renderStructuredTablePdf({
        title: 'Audit Trail Perubahan Keluarga (Append-Only)',
        subtitle: `Rentang Tanggal: ${dateFilterLabel}   ·   Dicetak: ${formatIndonesianDateTimeWib(new Date())}`,
        cards: [
          { label: 'Total Catatan', value: String(rows.length), accentColor: '#1E293B' },
          { label: 'Verifikasi HRD', value: String(verifikasiCount), accentColor: '#16A34A' },
          { label: 'Promosi Prioritas', value: String(autoPromosiCount), accentColor: '#2563EB' },
          { label: 'Batas Usia > 20 Th', value: String(cutoffCount), accentColor: '#DC2626' },
        ],
        columns: [
          {
            header: 'No',
            width: 28,
            align: 'center',
            render: (_row, idx) => ({ primary: String(idx + 1), color: '#4B5563' }),
          },
          {
            header: 'Waktu Catat',
            width: 105,
            render: (row) => ({
              primary: formatIndonesianDateTimeWib(row.waktuCatat),
              color: '#374151',
            }),
          },
          {
            header: 'Pegawai',
            width: 135,
            render: (row) => ({
              primary: row.pegawai?.namaPegawai ?? `Pegawai #${row.idPegawai}`,
              secondary: row.pegawai?.nip
                ? `NIP ${row.pegawai.nip}${row.pegawai.divisi ? ` · ${row.pegawai.divisi}` : ''}`
                : undefined,
              bold: true,
            }),
          },
          {
            header: 'Peristiwa',
            width: 112,
            render: (row) => ({
              primary: PERISTIWA_LABELS[row.jenisPeristiwa] ?? row.jenisPeristiwa,
              secondary: `${ENTITAS_LABELS[row.tipeEntitas] ?? row.tipeEntitas} · ID ${row.idEntitasTerkait}`,
              bold: true,
            }),
          },
          {
            header: 'Tgl Efektif',
            width: 72,
            render: (row) => ({
              primary: formatIndonesianDate(row.tanggalEfektif),
              color: '#374151',
            }),
          },
          {
            header: 'Perubahan Status',
            width: 145,
            render: (row) => ({
              primary: `${TUNJANGAN_LABELS[row.tunjanganSebelum] ?? row.tunjanganSebelum}  ->  ${TUNJANGAN_LABELS[row.tunjanganSesudah] ?? row.tunjanganSesudah}`,
              color: '#111827',
            }),
          },
          {
            header: 'Keterangan',
            width: 172,
            render: (row) => ({
              primary: row.keterangan || '-',
              color: '#374151',
            }),
          },
        ],
        rows,
        emptyMessage: 'Tidak ada catatan audit perubahan keluarga untuk filter yang dipilih.',
      });

      return {
        buffer: pdfBuffer,
        contentType: 'application/pdf',
        filename: `${baseFilename}.pdf`,
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Audit Trail Keluarga');
    sheet.columns = [
      { header: 'Waktu Catat (WIB)', key: 'waktu_catat', width: 22 },
      { header: 'NIP', key: 'nip', width: 16 },
      { header: 'Nama Pegawai', key: 'nama_pegawai', width: 24 },
      { header: 'Divisi', key: 'divisi', width: 16 },
      { header: 'Peristiwa', key: 'peristiwa', width: 20 },
      { header: 'Entitas', key: 'entitas', width: 18 },
      { header: 'Tanggal Efektif', key: 'tanggal_efektif', width: 16 },
      { header: 'Status Sebelum', key: 'status_sebelum', width: 22 },
      { header: 'Status Sesudah', key: 'status_sesudah', width: 22 },
      { header: 'Keterangan', key: 'keterangan', width: 36 },
    ];

    for (const row of rows) {
      sheet.addRow({
        waktu_catat: formatIndonesianDateTimeWib(row.waktuCatat),
        nip: row.pegawai?.nip ?? String(row.idPegawai),
        nama_pegawai: row.pegawai?.namaPegawai ?? `Pegawai #${row.idPegawai}`,
        divisi: row.pegawai?.divisi ?? '-',
        peristiwa: PERISTIWA_LABELS[row.jenisPeristiwa] ?? row.jenisPeristiwa,
        entitas: `${ENTITAS_LABELS[row.tipeEntitas] ?? row.tipeEntitas} (ID ${row.idEntitasTerkait})`,
        tanggal_efektif: formatIndonesianDate(row.tanggalEfektif),
        status_sebelum: TUNJANGAN_LABELS[row.tunjanganSebelum] ?? row.tunjanganSebelum,
        status_sesudah: TUNJANGAN_LABELS[row.tunjanganSesudah] ?? row.tunjanganSesudah,
        keterangan: row.keterangan || '-',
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
      title: 'Audit Trail Perubahan Keluarga (Append-Only) PT. ABC',
      subtitle: `Dicetak: ${formatIndonesianDateTimeWib(new Date())}   |   Total Catatan: ${rows.length}`,
      textKeys: ['nip'],
      centerKeys: ['tanggal_efektif'],
    });
    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${baseFilename}.xlsx`,
    };
  }
}
