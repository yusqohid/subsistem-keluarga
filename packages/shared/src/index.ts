/**
 * Regex validasi 16 digit numerik untuk NIK dan Nomor KK (RB-05).
 */
export const NIK_KK_REGEX = /^[0-9]{16}$/;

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
}

export type StatusTunjanganIstriLabel = 'Ya' | 'Tidak' | 'Pending';

export const DIVISI_LIST = [
  'SDM',
  'Produksi',
  'Logistik',
  'Keuangan',
  'Pemasaran',
  'Transportasi',
] as const;

export type Divisi = (typeof DIVISI_LIST)[number];
