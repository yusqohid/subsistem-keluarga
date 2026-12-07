/**
 * Regex validasi 16 digit numerik untuk NIK dan Nomor KK (RB-05).
 */
export const NIK_KK_REGEX = /^[0-9]{16}$/;

/**
 * Regex format periode penggajian YYYY-MM.
 */
export const PERIODE_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export enum Gender {
  L = 'L',
  P = 'P',
}

export enum GolonganDarah {
  A = 'A',
  B = 'B',
  AB = 'AB',
  O = 'O',
}

export enum HubunganPasangan {
  Istri = 'Istri',
  Suami = 'Suami',
}

export enum StatusHidup {
  Hidup = 'Hidup',
  Wafat = 'Wafat',
}

export enum StatusAnak {
  Kandung = 'Kandung',
  Tiri = 'Tiri',
  Angkat = 'Angkat',
}

export enum UserRole {
  ADMIN = 'ADMIN',
  HRD = 'HRD',
  PEGAWAI = 'PEGAWAI',
  INTEGRATION = 'INTEGRATION',
  PIMPINAN = 'PIMPINAN',
}

export enum StatusVerifikasi {
  Draft = 'Draft',
  PerluRevisi = 'Perlu Revisi',
  Terverifikasi = 'Terverifikasi',
  Diarsipkan = 'Diarsipkan',
}

export enum StatusValidasiDokumen {
  Menunggu = 'Menunggu',
  Valid = 'Valid',
  Revisi = 'Revisi',
}

export enum StatusPerkawinanPasangan {
  MenikahAktif = 'Menikah Aktif',
  CeraiHidup = 'Cerai Hidup',
  CeraiMati = 'Cerai Mati',
}

export enum StatusPernikahanAnak {
  BelumMenikah = 'Belum Menikah',
  Menikah = 'Menikah',
}

export enum StatusNikahAwal {
  Menikah = 'Menikah',
  BelumMenikah = 'Belum Menikah',
  CeraiHidup = 'Cerai Hidup',
  CeraiMati = 'Cerai Mati',
  BelumTerdata = 'Belum Terdata',
}

export enum JenisDokumen {
  KK = 'KK',
  BUKU_NIKAH = 'BUKU_NIKAH',
  AKTA_LAHIR = 'AKTA_LAHIR',
  AKTA_CERAI = 'AKTA_CERAI',
  AKTA_KEMATIAN = 'AKTA_KEMATIAN',
  AKTA_ANGKAT = 'AKTA_ANGKAT',
}

export enum JenisPeristiwa {
  MENIKAH = 'MENIKAH',
  LAHIR = 'LAHIR',
  CERAI = 'CERAI',
  WAFAT = 'WAFAT',
  AUTO_CUTOFF_20 = 'AUTO_CUTOFF_20',
  AUTO_PROMOSI = 'AUTO_PROMOSI',
  VERIFIKASI = 'VERIFIKASI',
  KOREKSI_HRD = 'KOREKSI_HRD',
}

export enum TipeEntitasVerifikasi {
  KK = 'KK',
  PASANGAN = 'PASANGAN',
  ANAK = 'ANAK',
}

export enum JenisPengajuanVerifikasi {
  DATA_KELUARGA = 'DATA_KELUARGA',
  PERISTIWA = 'PERISTIWA',
}

export enum StatusPengajuanVerifikasi {
  MENUNGGU = 'MENUNGGU',
  DISETUJUI = 'DISETUJUI',
  DITOLAK = 'DITOLAK',
}

export type StatusTunjanganIstriLabel = 'Ya' | 'Tidak' | 'Pending';

export type StatusToneShared =
  | 'success'
  | 'warning'
  | 'info'
  | 'violet'
  | 'danger'
  | 'neutral';

export interface DisplayStatusBadge {
  label: string;
  tone: StatusToneShared;
  reason?: string;
}

export const DIVISI_LIST = [
  'SDM',
  'Produksi',
  'Logistik',
  'Keuangan',
  'Pemasaran',
  'Transportasi',
] as const;

export type Divisi = (typeof DIVISI_LIST)[number];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Mengonversi instant waktu menjadi tanggal kalender WIB (Asia/Jakarta, UTC+7)
 * yang direpresentasikan sebagai UTC midnight agar aman terhadap perbedaan timezone server.
 */
export function toWibCalendarDate(date: Date = new Date()): Date {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()),
  );
}

/**
 * Mengembalikan periode YYYY-MM saat ini menurut kalender WIB (Asia/Jakarta).
 */
export function getWibPeriodeString(date: Date = new Date()): string {
  const wibDate = toWibCalendarDate(date);
  const year = wibDate.getUTCFullYear();
  const month = String(wibDate.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Mem-parse string tanggal YYYY-MM-DD (atau ISO datetime) ke UTC midnight tanggal tersebut.
 */
export function parseIsoDateOnlyUtc(value: string): Date {
  const datePart = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return new Date(
      Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
    );
  }
  const parsed = new Date(value);
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()),
  );
}
