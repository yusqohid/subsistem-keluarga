/// <reference lib="es2022" />
/**
 * Legacy Excel Data-Cleansing Pipeline (PRD Section 7)
 *
 * Usage:
 *   pnpm --filter @pt-abc/api exec tsx ../../infra/scripts/cleanse-excel-migration.ts <input.xlsx|csv|json> [--out-dir <dir>]
 */

declare const require:
  | (((id: string) => unknown) & { main?: unknown })
  | undefined;
declare const module: unknown;
declare const process:
  | { argv: string[]; exit: (code?: number) => never; cwd: () => string }
  | undefined;

export type Gender = 'L' | 'P';
export type GolonganDarah = 'A' | 'B' | 'AB' | 'O';
export type HubunganPasangan = 'Istri' | 'Suami';
export type StatusHidup = 'Hidup' | 'Wafat';
export type StatusAnak = 'Kandung' | 'Tiri' | 'Angkat';

export interface LegacyExcelRow {
  rowNumber?: number;
  nip?: unknown;
  no_kk?: unknown;
  nama_kepala_keluarga?: unknown;
  alamat_kk?: unknown;
  kelurahan_kecamatan?: unknown;
  kota_provinsi?: unknown;
  tanggal_terbit_kk?: unknown;

  nik_pasangan?: unknown;
  nama_pasangan?: unknown;
  jenis_kelamin_pasangan?: unknown;
  tempat_lahir_pasangan?: unknown;
  tanggal_lahir_pasangan?: unknown;
  golongan_darah_pasangan?: unknown;
  pekerjaan_pasangan?: unknown;
  status_hubungan?: unknown;
  no_buku_nikah?: unknown;
  tanggal_menikah?: unknown;
  status_perkawinan?: unknown;
  status_hidup_pasangan?: unknown;

  nik_anak?: unknown;
  nama_anak?: unknown;
  jenis_kelamin_anak?: unknown;
  anak_ke?: unknown;
  tempat_lahir_anak?: unknown;
  tanggal_lahir_anak?: unknown;
  golongan_darah_anak?: unknown;
  status_anak?: unknown;
  no_akta_lahir?: unknown;
  status_pernikahan_anak?: unknown;
  status_pendidikan_anak?: unknown;
  status_hidup_anak?: unknown;
}

export interface KartuKeluargaRecord {
  nip: string;
  no_kk: string;
  nama_kepala_keluarga: string;
  alamat_kk: string;
  kelurahan_kecamatan: string;
  kota_provinsi: string;
  tanggal_terbit_kk: string;
  status_aktif: boolean;
}

export interface DataPasanganRecord {
  nip: string;
  no_kk: string;
  nik_pasangan: string;
  nama_lengkap: string;
  jenis_kelamin: Gender;
  tempat_tanggal_lahir: string;
  golongan_darah: GolonganDarah;
  pekerjaan: string | null;
  status_hubungan: HubunganPasangan;
  no_buku_nikah: string;
  tanggal_menikah: string;
  status_perkawinan: string;
  status_hidup: StatusHidup;
}

export interface DataAnakRecord {
  nip: string;
  no_kk: string;
  nik_anak: string;
  nama_lengkap: string;
  jenis_kelamin: Gender;
  anak_ke: number;
  tempat_lahir: string;
  tanggal_lahir: string;
  golongan_darah: GolonganDarah;
  status_anak: StatusAnak;
  no_akta_lahir: string;
  status_pernikahan: string;
  status_pendidikan: string | null;
  status_hidup: StatusHidup;
}

export interface AnomalyRecord {
  rowNumber: number;
  nip: string | null;
  entityType: 'kartu_keluarga' | 'data_pasangan' | 'data_anak';
  reasons: string[];
  raw: LegacyExcelRow;
}

export interface CleansedMigrationResult {
  summary: {
    totalRows: number;
    validKartuKeluarga: number;
    validDataPasangan: number;
    validDataAnak: number;
    totalAnomalies: number;
  };
  kartu_keluarga: KartuKeluargaRecord[];
  data_pasangan: DataPasanganRecord[];
  data_anak: DataAnakRecord[];
  anomalies: AnomalyRecord[];
}

const SIXTEEN_DIGIT_REGEX = /^[0-9]{16}$/;
const VALID_BLOOD_TYPES: ReadonlySet<string> = new Set(['A', 'B', 'AB', 'O']);

export function normalizeString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

export function isValid16DigitId(value: unknown): value is string {
  const normalized = normalizeString(value);
  return SIXTEEN_DIGIT_REGEX.test(normalized);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatYyyyMmDd(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Standardizes birth, marriage, or KK issue dates into strict `YYYY-MM-DD`.
 * Supports Date instances, Excel serial numbers, YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, and DD-MM-YYYY.
 */
export function standardizeDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const year = value.getUTCFullYear();
    const month = value.getUTCMonth() + 1;
    const day = value.getUTCDate();
    return isValidCalendarDate(year, month, day) ? formatYyyyMmDd(year, month, day) : null;
  }

  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    // Excel serial date epoch: 1899-12-30 UTC
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const ms = excelEpochMs + Math.round(value) * 86_400_000;
    const date = new Date(ms);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    return isValidCalendarDate(year, month, day) ? formatYyyyMmDd(year, month, day) : null;
  }

  const raw = normalizeString(value);
  if (!raw) return null;

  // ISO or YYYY-MM-DD / YYYY/MM/DD (optionally with time suffix)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(raw);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? formatYyyyMmDd(year, month, day) : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isValidCalendarDate(year, month, day) ? formatYyyyMmDd(year, month, day) : null;
  }

  return null;
}

function normalizeGender(value: unknown): Gender | null {
  const raw = normalizeString(value).toUpperCase();
  if (raw === 'L' || raw === 'LAKI-LAKI' || raw === 'PRIA' || raw === 'M') return 'L';
  if (raw === 'P' || raw === 'PEREMPUAN' || raw === 'WANITA' || raw === 'F') return 'P';
  return null;
}

function normalizeBloodType(value: unknown): GolonganDarah | null {
  const raw = normalizeString(value).toUpperCase();
  return VALID_BLOOD_TYPES.has(raw) ? (raw as GolonganDarah) : null;
}

function normalizeStatusHidup(value: unknown): StatusHidup {
  const raw = normalizeString(value).toLowerCase();
  if (raw === 'wafat' || raw === 'meninggal') return 'Wafat';
  return 'Hidup';
}

function normalizeHubunganPasangan(value: unknown, gender: Gender | null): HubunganPasangan | null {
  const raw = normalizeString(value).toLowerCase();
  if (raw === 'istri') return 'Istri';
  if (raw === 'suami') return 'Suami';
  if (gender === 'P') return 'Istri';
  if (gender === 'L') return 'Suami';
  return null;
}

function normalizeStatusAnak(value: unknown): StatusAnak | null {
  const raw = normalizeString(value).toLowerCase();
  if (!raw || raw === 'kandung') return 'Kandung';
  if (raw === 'tiri') return 'Tiri';
  if (raw === 'angkat') return 'Angkat';
  return null;
}

export function cleanseLegacyRows(rows: LegacyExcelRow[]): CleansedMigrationResult {
  const kartuKeluargaMap = new Map<string, KartuKeluargaRecord>();
  const nipToActiveKk = new Map<string, string>();
  const seenPasanganNik = new Set<string>();
  const seenAnakNik = new Set<string>();
  const activeSpousePerNip = new Set<string>();

  const dataPasangan: DataPasanganRecord[] = [];
  const dataAnak: DataAnakRecord[] = [];
  const anomalies: AnomalyRecord[] = [];

  rows.forEach((row, index) => {
    const rowNumber = row.rowNumber ?? index + 2;
    const nip = normalizeString(row.nip);
    const noKk = normalizeString(row.no_kk);

    // 1. Validate & deduplicate Kartu Keluarga
    const kkReasons: string[] = [];
    if (!nip) kkReasons.push('NIP pegawai kosong');
    if (!isValid16DigitId(noKk)) {
      kkReasons.push(`No. KK tidak valid (harus 16 digit numerik): "${noKk}"`);
    }

    const tanggalTerbitKk = standardizeDate(row.tanggal_terbit_kk);
    if (!tanggalTerbitKk) {
      kkReasons.push(
        `Tanggal terbit KK tidak valid: "${normalizeString(row.tanggal_terbit_kk)}"`,
      );
    }

    const namaKepala = normalizeString(row.nama_kepala_keluarga);
    if (!namaKepala) kkReasons.push('Nama kepala keluarga kosong');

    if (kkReasons.length > 0) {
      anomalies.push({
        rowNumber,
        nip: nip || null,
        entityType: 'kartu_keluarga',
        reasons: kkReasons,
        raw: row,
      });
    } else {
      const existingKk = kartuKeluargaMap.get(noKk);
      const existingNipKk = nipToActiveKk.get(nip);

      if (existingKk && existingKk.nip !== nip) {
        anomalies.push({
          rowNumber,
          nip,
          entityType: 'kartu_keluarga',
          reasons: [`Duplikat No. KK "${noKk}" terdaftar pada NIP berbeda (${existingKk.nip})`],
          raw: row,
        });
      } else if (existingNipKk && existingNipKk !== noKk) {
        anomalies.push({
          rowNumber,
          nip,
          entityType: 'kartu_keluarga',
          reasons: [`Pegawai NIP "${nip}" memiliki lebih dari 1 No. KK aktif (${existingNipKk} vs ${noKk})`],
          raw: row,
        });
      } else if (!existingKk) {
        kartuKeluargaMap.set(noKk, {
          nip,
          no_kk: noKk,
          nama_kepala_keluarga: namaKepala,
          alamat_kk: normalizeString(row.alamat_kk),
          kelurahan_kecamatan: normalizeString(row.kelurahan_kecamatan),
          kota_provinsi: normalizeString(row.kota_provinsi),
          tanggal_terbit_kk: tanggalTerbitKk!,
          status_aktif: true,
        });
        nipToActiveKk.set(nip, noKk);
      }
    }

    // 2. Validate & deduplicate Data Pasangan (if spouse fields are present)
    const nikPasangan = normalizeString(row.nik_pasangan);
    const namaPasangan = normalizeString(row.nama_pasangan);
    if (nikPasangan || namaPasangan) {
      const spouseReasons: string[] = [];
      if (!nip) spouseReasons.push('NIP pegawai kosong');
      if (!isValid16DigitId(noKk)) spouseReasons.push('No. KK referensi tidak valid (16 digit)');
      if (!isValid16DigitId(nikPasangan)) {
        spouseReasons.push(`NIK pasangan tidak valid (harus 16 digit numerik): "${nikPasangan}"`);
      } else if (seenPasanganNik.has(nikPasangan)) {
        spouseReasons.push(`Duplikat NIK pasangan "${nikPasangan}"`);
      }
      if (!namaPasangan) spouseReasons.push('Nama pasangan kosong');

      const jkPasangan = normalizeGender(row.jenis_kelamin_pasangan);
      if (!jkPasangan) {
        spouseReasons.push(`Jenis kelamin pasangan tidak valid: "${normalizeString(row.jenis_kelamin_pasangan)}"`);
      }

      const tglLahirPasangan = standardizeDate(row.tanggal_lahir_pasangan);
      if (!tglLahirPasangan) {
        spouseReasons.push(
          `Tanggal lahir pasangan tidak valid: "${normalizeString(row.tanggal_lahir_pasangan)}"`,
        );
      }

      const tglMenikah = standardizeDate(row.tanggal_menikah);
      if (!tglMenikah) {
        spouseReasons.push(
          `Tanggal menikah tidak valid: "${normalizeString(row.tanggal_menikah)}"`,
        );
      }

      const golDarahPasangan = normalizeBloodType(row.golongan_darah_pasangan);
      if (!golDarahPasangan) {
        spouseReasons.push(
          `Golongan darah pasangan tidak valid (A/B/AB/O): "${normalizeString(row.golongan_darah_pasangan)}"`,
        );
      }

      const hubungan = normalizeHubunganPasangan(row.status_hubungan, jkPasangan);
      if (!hubungan) spouseReasons.push('Status hubungan pasangan tidak valid');

      const statusPerkawinan = normalizeString(row.status_perkawinan) || 'Menikah Aktif';
      const statusHidup = normalizeStatusHidup(row.status_hidup_pasangan);

      if (statusPerkawinan === 'Menikah Aktif' && statusHidup === 'Hidup' && nip) {
        if (activeSpousePerNip.has(nip)) {
          spouseReasons.push(`Pegawai NIP "${nip}" memiliki lebih dari 1 pasangan aktif (EC-04)`);
        }
      }

      if (spouseReasons.length > 0) {
        anomalies.push({
          rowNumber,
          nip: nip || null,
          entityType: 'data_pasangan',
          reasons: spouseReasons,
          raw: row,
        });
      } else {
        seenPasanganNik.add(nikPasangan);
        if (statusPerkawinan === 'Menikah Aktif' && statusHidup === 'Hidup') {
          activeSpousePerNip.add(nip);
        }
        const tempatLahir = normalizeString(row.tempat_lahir_pasangan);
        const ttl = tempatLahir ? `${tempatLahir}, ${tglLahirPasangan}` : tglLahirPasangan!;
        dataPasangan.push({
          nip,
          no_kk: noKk,
          nik_pasangan: nikPasangan,
          nama_lengkap: namaPasangan,
          jenis_kelamin: jkPasangan!,
          tempat_tanggal_lahir: ttl,
          golongan_darah: golDarahPasangan!,
          pekerjaan: normalizeString(row.pekerjaan_pasangan) || null,
          status_hubungan: hubungan!,
          no_buku_nikah: normalizeString(row.no_buku_nikah) || '-',
          tanggal_menikah: tglMenikah!,
          status_perkawinan: statusPerkawinan,
          status_hidup: statusHidup,
        });
      }
    }

    // 3. Validate & deduplicate Data Anak (if child fields are present)
    const nikAnak = normalizeString(row.nik_anak);
    const namaAnak = normalizeString(row.nama_anak);
    if (nikAnak || namaAnak) {
      const childReasons: string[] = [];
      if (!nip) childReasons.push('NIP pegawai kosong');
      if (!isValid16DigitId(noKk)) childReasons.push('No. KK referensi tidak valid (16 digit)');
      if (!isValid16DigitId(nikAnak)) {
        childReasons.push(`NIK anak tidak valid (harus 16 digit numerik): "${nikAnak}"`);
      } else if (seenAnakNik.has(nikAnak)) {
        childReasons.push(`Duplikat NIK anak "${nikAnak}"`);
      }
      if (!namaAnak) childReasons.push('Nama anak kosong');

      const jkAnak = normalizeGender(row.jenis_kelamin_anak);
      if (!jkAnak) {
        childReasons.push(`Jenis kelamin anak tidak valid: "${normalizeString(row.jenis_kelamin_anak)}"`);
      }

      const tglLahirAnak = standardizeDate(row.tanggal_lahir_anak);
      if (!tglLahirAnak) {
        childReasons.push(
          `Tanggal lahir anak tidak valid: "${normalizeString(row.tanggal_lahir_anak)}"`,
        );
      }

      const golDarahAnak = normalizeBloodType(row.golongan_darah_anak);
      if (!golDarahAnak) {
        childReasons.push(
          `Golongan darah anak tidak valid (A/B/AB/O): "${normalizeString(row.golongan_darah_anak)}"`,
        );
      }

      const statusAnak = normalizeStatusAnak(row.status_anak);
      if (!statusAnak) {
        childReasons.push(`Status anak tidak valid (Kandung/Tiri/Angkat): "${normalizeString(row.status_anak)}"`);
      }

      const anakKeNum = Number(row.anak_ke);
      if (!Number.isInteger(anakKeNum) || anakKeNum < 1) {
        childReasons.push(`Urutan anak_ke tidak valid: "${normalizeString(row.anak_ke)}"`);
      }

      if (childReasons.length > 0) {
        anomalies.push({
          rowNumber,
          nip: nip || null,
          entityType: 'data_anak',
          reasons: childReasons,
          raw: row,
        });
      } else {
        seenAnakNik.add(nikAnak);
        dataAnak.push({
          nip,
          no_kk: noKk,
          nik_anak: nikAnak,
          nama_lengkap: namaAnak,
          jenis_kelamin: jkAnak!,
          anak_ke: anakKeNum,
          tempat_lahir: normalizeString(row.tempat_lahir_anak) || '-',
          tanggal_lahir: tglLahirAnak!,
          golongan_darah: golDarahAnak!,
          status_anak: statusAnak!,
          no_akta_lahir: normalizeString(row.no_akta_lahir) || '-',
          status_pernikahan: normalizeString(row.status_pernikahan_anak) || 'Belum Menikah',
          status_pendidikan: normalizeString(row.status_pendidikan_anak) || null,
          status_hidup: normalizeStatusHidup(row.status_hidup_anak),
        });
      }
    }
  });

  const kartuKeluarga = Array.from(kartuKeluargaMap.values());
  return {
    summary: {
      totalRows: rows.length,
      validKartuKeluarga: kartuKeluarga.length,
      validDataPasangan: dataPasangan.length,
      validDataAnak: dataAnak.length,
      totalAnomalies: anomalies.length,
    },
    kartu_keluarga: kartuKeluarga,
    data_pasangan: dataPasangan,
    data_anak: dataAnak,
    anomalies,
  };
}

interface MinimalFs {
  readFileSync: (path: string, encoding: string) => string;
  writeFileSync: (path: string, data: string, encoding: string) => void;
  mkdirSync: (path: string, options: { recursive: boolean }) => void;
}

interface MinimalPath {
  resolve: (...parts: string[]) => string;
  dirname: (p: string) => string;
  extname: (p: string) => string;
  join: (...parts: string[]) => string;
}

interface ExcelWorksheet {
  eachRow: (cb: (row: { values: unknown[] }, rowNumber: number) => void) => void;
}

interface ExcelWorkbook {
  xlsx: { readFile: (path: string) => Promise<void> };
  worksheets: ExcelWorksheet[];
}

async function readRowsFromFile(filePath: string, req: (id: string) => unknown): Promise<LegacyExcelRow[]> {
  const path = req('node:path') as MinimalPath;
  const fs = req('node:fs') as MinimalFs;
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.json') {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) {
      throw new Error('Input JSON harus berupa array objek baris Excel.');
    }
    return parsed as LegacyExcelRow[];
  }

  if (ext === '.xlsx') {
    const ExcelJS = req('exceljs') as { Workbook: new () => ExcelWorkbook };
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];

    const headers: string[] = [];
    const rows: LegacyExcelRow[] = [];

    sheet.eachRow((row, rowNumber) => {
      const values = row.values;
      if (rowNumber === 1) {
        for (let i = 1; i < values.length; i++) {
          headers[i] = normalizeString(values[i]).toLowerCase().replace(/\s+/g, '_');
        }
        return;
      }

      const record: Record<string, unknown> = { rowNumber };
      for (let i = 1; i < headers.length; i++) {
        const key = headers[i];
        if (key) {
          record[key] = values[i];
        }
      }
      rows.push(record as LegacyExcelRow);
    });

    return rows;
  }

  throw new Error(`Format file tidak didukung: ${ext}. Gunakan .xlsx atau .json`);
}

async function runCli(): Promise<void> {
  if (typeof require === 'undefined' || typeof process === 'undefined') return;
  const req = require;
  const fs = req('node:fs') as MinimalFs;
  const path = req('node:path') as MinimalPath;

  const args = process.argv.slice(2);
  const inputArg = args[0];
  if (!inputArg) {
    console.error('Usage: cleanse-excel-migration.ts <input.xlsx|json> [--out-dir <dir>]');
    process.exit(1);
  }

  const outDirFlagIdx = args.indexOf('--out-dir');
  const outDir =
    outDirFlagIdx !== -1 && args[outDirFlagIdx + 1]
      ? path.resolve(args[outDirFlagIdx + 1])
      : path.join(path.dirname(path.resolve(inputArg)), 'migration-output');

  const rows = await readRowsFromFile(path.resolve(inputArg), req);
  const result = cleanseLegacyRows(rows);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'kartu_keluarga.json'),
    JSON.stringify(result.kartu_keluarga, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(outDir, 'data_pasangan.json'),
    JSON.stringify(result.data_pasangan, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(outDir, 'data_anak.json'),
    JSON.stringify(result.data_anak, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(outDir, 'anomalies.json'),
    JSON.stringify(result.anomalies, null, 2),
    'utf8',
  );

  console.log('Data cleansing selesai:', JSON.stringify(result.summary));
  console.log(`Output ditulis ke: ${outDir}`);
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  runCli().catch((err) => {
    console.error('Gagal menjalankan pipeline cleansing:', err);
    if (typeof process !== 'undefined') process.exit(1);
  });
}
