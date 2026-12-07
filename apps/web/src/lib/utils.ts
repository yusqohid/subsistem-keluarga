import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateId(value: string | null | undefined): string {
  if (!value) {
    return '-';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatDateTimeWib(value: string | null | undefined): string {
  if (!value) {
    return '-';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const formatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  })
    .format(date)
    .replace(/(\d{2})\.(\d{2})$/, '$1:$2');
  return `${formatted} WIB`;
}

export type UiBadgeTone = 'success' | 'warning' | 'info' | 'violet' | 'danger' | 'neutral';

function humanizeCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

const PERISTIWA_META: Record<string, { label: string; tone: UiBadgeTone }> = {
  VERIFIKASI: { label: 'Verifikasi HRD', tone: 'success' },
  VERIFIKASI_AWAL: { label: 'Verifikasi Awal', tone: 'success' },
  AUTO_PROMOSI: { label: 'Promosi Prioritas', tone: 'info' },
  LAHIR: { label: 'Kelahiran Anak', tone: 'info' },
  MENIKAH: { label: 'Pernikahan', tone: 'warning' },
  ANAK_MENIKAH: { label: 'Anak Menikah', tone: 'danger' },
  AUTO_CUTOFF_20: { label: 'Batas Usia > 20 Th', tone: 'danger' },
  WAFAT: { label: 'Meninggal Dunia', tone: 'danger' },
  CERAI: { label: 'Perceraian', tone: 'danger' },
  CERAI_HIDUP: { label: 'Perceraian', tone: 'danger' },
  KOREKSI_HRD: { label: 'Koreksi HRD', tone: 'violet' },
};

export function formatPeristiwaLabel(jenis: string | null | undefined): string {
  if (!jenis) return '-';
  const normalized = jenis.trim().toUpperCase();
  return PERISTIWA_META[normalized]?.label ?? humanizeCode(normalized);
}

export function getPeristiwaTone(jenis: string | null | undefined): UiBadgeTone {
  if (!jenis) return 'neutral';
  const normalized = jenis.trim().toUpperCase();
  return PERISTIWA_META[normalized]?.tone ?? 'neutral';
}

const TIPE_ENTITAS_LABELS: Record<string, string> = {
  ANAK: 'Data Anak',
  PASANGAN: 'Data Pasangan',
  KELUARGA: 'Data Keluarga',
  PEGAWAI: 'Data Pegawai',
};

export function formatTipeEntitasLabel(
  tipeEntitas: string | null | undefined,
  idEntitas?: number | null,
): string {
  if (!tipeEntitas) return '-';
  const normalized = tipeEntitas.trim().toUpperCase();
  const baseLabel = TIPE_ENTITAS_LABELS[normalized] ?? humanizeCode(normalized);
  return typeof idEntitas === 'number' && Number.isFinite(idEntitas)
    ? `${baseLabel} · ID ${idEntitas}`
    : baseLabel;
}

const TUNJANGAN_STATUS_META: Record<string, { label: string; tone: UiBadgeTone }> = {
  BERHAK: { label: 'Berhak', tone: 'success' },
  BERHAK_ISTRI: { label: 'Berhak (Istri)', tone: 'success' },
  BERHAK_P1: { label: 'Berhak · Prioritas 1', tone: 'success' },
  BERHAK_ANAK_1: { label: 'Berhak · Prioritas 1', tone: 'success' },
  BERHAK_P2: { label: 'Berhak · Prioritas 2', tone: 'success' },
  BERHAK_ANAK_2: { label: 'Berhak · Prioritas 2', tone: 'success' },
  CADANGAN: { label: 'Cadangan', tone: 'info' },
  PENDING: { label: 'Menunggu Verifikasi', tone: 'warning' },
  MENUNGGU_VERIFIKASI: { label: 'Menunggu Verifikasi', tone: 'warning' },
  TIDAK_BERHAK: { label: 'Tidak Berhak', tone: 'neutral' },
  GUGUR: { label: 'Gugur', tone: 'danger' },
};

export function formatTunjanganStatusLabel(status: string | null | undefined): string {
  if (!status) return '-';
  const normalized = status.trim().toUpperCase();
  return TUNJANGAN_STATUS_META[normalized]?.label ?? humanizeCode(normalized);
}

export function getTunjanganStatusTone(status: string | null | undefined): UiBadgeTone {
  if (!status) return 'neutral';
  const normalized = status.trim().toUpperCase();
  return TUNJANGAN_STATUS_META[normalized]?.tone ?? 'neutral';
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  KK: 'Kartu Keluarga (KK)',
  BUKU_NIKAH: 'Buku Nikah / Akta Perkawinan',
  AKTA_LAHIR: 'Akta Kelahiran Anak',
  AKTA_CERAI: 'Akta Perceraian',
  AKTA_KEMATIAN: 'Akta Kematian',
  AKTA_ANGKAT: 'Akta Pengangkatan Anak',
  SK_ADOPSI: 'SK Adopsi',
};

export function formatDocumentTypeLabel(jenis: string | null | undefined): string {
  if (!jenis) return '-';
  const normalized = jenis.trim().toUpperCase();
  return DOCUMENT_TYPE_LABELS[normalized] ?? humanizeCode(normalized);
}

const ADMIN_ACTION_META: Record<string, { label: string; tone: UiBadgeTone }> = {
  CREATE_USER: { label: 'Tambah Akun', tone: 'success' },
  UPDATE_USER: { label: 'Ubah Akun', tone: 'info' },
  RESET_PASSWORD: { label: 'Reset Password', tone: 'warning' },
  DEACTIVATE_USER: { label: 'Nonaktifkan Akun', tone: 'danger' },
  ACTIVATE_USER: { label: 'Aktifkan Akun', tone: 'success' },
  UPDATE_ROLE: { label: 'Ubah Peran', tone: 'violet' },
};

export function formatAdminActionLabel(aksi: string | null | undefined): string {
  if (!aksi) return '-';
  const normalized = aksi.trim().toUpperCase();
  return ADMIN_ACTION_META[normalized]?.label ?? humanizeCode(normalized);
}

export function getAdminActionTone(aksi: string | null | undefined): UiBadgeTone {
  if (!aksi) return 'neutral';
  const normalized = aksi.trim().toUpperCase();
  return ADMIN_ACTION_META[normalized]?.tone ?? 'neutral';
}

export function toDateInputValue(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return value.slice(0, 10);
}
