import { Gender, UserRole } from '@pt-abc/shared';
import {
  EssAnak,
  EssKartuKeluarga,
  EssPasangan,
} from '@/components/ess/types';

export interface HrdDashboardKpi {
  total_pegawai: number;
  kk_terverifikasi: number;
  pasangan_terverifikasi: number;
  anak_terverifikasi: number;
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

export interface PaginationMeta {
  page: number;
  limit: number;
  total_records: number;
  total_pages: number;
}

export interface AuditLogItem {
  idRiwayat: number;
  idPegawai: number;
  tipeEntitas: string;
  idEntitasTerkait: number;
  jenisPeristiwa: string;
  tanggalEfektif: string;
  statusSebelum: string;
  statusSesudah: string;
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

export interface FamilyKkSummary {
  no_kk: string;
  nama_kepala_keluarga: string;
  alamat_kk: string;
  kelurahan_kecamatan: string;
  kota_provinsi: string;
  tanggal_terbit_kk: string;
  status_verifikasi: string;
}

export interface FamilySpouseSummary {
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

export interface FamilyChildSummary {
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

export interface FamilyRow {
  nip: string;
  nama_pegawai: string;
  jenis_kelamin: string;
  divisi: string;
  jabatan: string;
  kartu_keluarga: FamilyKkSummary | null;
  nama_kepala_keluarga: string;
  istri: FamilySpouseSummary | null;
  anak: FamilyChildSummary[];
}

export interface FamilyListResponse {
  status: string;
  generated_at: string;
  pagination: PaginationMeta;
  data: FamilyRow[];
}
