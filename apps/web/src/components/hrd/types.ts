import { Gender, UserRole } from '@pt-abc/shared';
import {
  EssAnak,
  EssKartuKeluarga,
  EssPasangan,
} from '@/components/ess/types';

export interface HrdDashboardKpi {
  total_pegawai: number;
  berhak_tunj_istri: number;
  anak_berhak: number;
  antrean_verifikasi: number;
}

export interface HrdPendingEmployee {
  idPegawai: number;
  nip: string;
  namaPegawai: string;
  divisi: string;
  jabatan: string;
  statusNikahAwal: string;
  tanggalMasuk: string;
}

export interface HrdDashboardResponse {
  kpi: HrdDashboardKpi;
  early_warning_h90: Array<
    EssAnak & {
      pegawai: {
        nip: string;
        namaPegawai: string;
        divisi: string;
      };
    }
  >;
  pending_new_employees_total?: number;
  pending_new_employees: HrdPendingEmployee[];
  recent_activities: AuditLogItem[];
}

export interface VerificationPegawai {
  idPegawai: number;
  nip: string;
  namaPegawai: string;
  jenisKelamin: Gender;
  divisi: string;
  jabatan: string;
  statusKepegawaian: string;
  tanggalMasuk: string;
  statusNikahAwal: string;
  kartuKeluarga: EssKartuKeluarga[];
  dataPasangan: EssPasangan[];
  dataAnak: EssAnak[];
}

export interface VerificationQueueItem {
  idPengajuan: number;
  idDokumen: number | null;
  idPegawai: number;
  jenisPengajuan: 'DATA_KELUARGA' | 'PERISTIWA';
  tipeEntitas: 'KK' | 'PASANGAN' | 'ANAK';
  idEntitasTerkait: number;
  jenisPeristiwa?: string | null;
  tanggalEfektif?: string | null;
  keterangan?: string | null;
  statusPengajuan: string;
  jenisDokumen: string;
  nomorDokumen: string;
  mimeType: string | null;
  statusValidasi: string;
  tanggalUnggah: string;
  createdAt?: string;
  pegawai: VerificationPegawai;
}

export interface H90WarningItem {
  id_anak: number;
  nip: string;
  nama_pegawai: string;
  divisi: string;
  nik_anak: string;
  nama_anak: string;
  anak_ke: number;
  tanggal_lahir: string;
  tanggal_ulang_tahun_20: string;
  sisa_hari: number;
  berhak_tunj_anak: boolean;
  urutan_prioritas: number | null;
}

export interface H90Response {
  status: string;
  generated_at: string;
  total: number;
  data: H90WarningItem[];
}

export interface RecapChildItem {
  anak_ke: number;
  urutan_prioritas: number | null;
  nik_anak: string;
  nama: string;
}

export interface RecapItem {
  nip: string;
  nama_pegawai: string;
  jenis_kelamin: string;
  divisi: string;
  status_tunj_istri: string;
  berhak_tunj_istri: boolean;
  anak_total: number;
  anak_berhak: number;
  daftar_anak_berhak: RecapChildItem[];
  anak_cadangan_count: number;
  golongan_darah_keluarga: string[];
  catatan_kelayakan: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total_records: number;
  total_pages: number;
}

export interface RecapResponse {
  status: string;
  periode: string;
  generated_at: string;
  pagination: PaginationMeta;
  data: RecapItem[];
}

export interface AuditLogItem {
  idRiwayat: number;
  idPegawai: number;
  tipeEntitas: string;
  idEntitasTerkait: number;
  jenisPeristiwa: string;
  tanggalEfektif: string;
  tunjanganSebelum: string;
  tunjanganSesudah: string;
  keterangan: string | null;
  waktuCatat: string;
  pegawai?: {
    nip: string;
    namaPegawai: string;
    divisi?: string;
  };
}

export interface AuditLogResponse {
  status: string;
  pagination: PaginationMeta;
  data: AuditLogItem[];
}

export interface AdminUserItem {
  idUser: number;
  idPegawai: number | null;
  username: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  pegawai?: {
    nip: string;
    namaPegawai: string;
    divisi: string;
  } | null;
}
