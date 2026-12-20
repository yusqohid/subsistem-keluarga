import {
  Gender,
  GolonganDarah,
  HubunganPasangan,
  StatusAnak,
  StatusHidup,
  StatusToneShared,
} from '@pt-abc/shared';

export interface EssKartuKeluarga {
  idKk: number;
  idPegawai: number;
  noKk: string;
  namaKepalaKeluarga: string;
  alamatKk: string;
  kelurahanKecamatan: string;
  kotaProvinsi: string;
  tanggalTerbitKk: string;
  statusAktif: boolean;
  statusVerifikasi?: string;
}

export interface EssPasangan {
  idPasangan: number;
  idPegawai: number;
  idKk: number;
  nikPasangan: string;
  namaLengkap: string;
  jenisKelamin: Gender;
  tempatTanggalLahir: string;
  golonganDarah: GolonganDarah;
  pekerjaan: string | null;
  statusHubungan: HubunganPasangan;
  noBukuNikah: string;
  tanggalMenikah: string;
  statusPerkawinan: string;
  tanggalBerakhir: string | null;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  display_status?: {
    label: string;
    tone: StatusToneShared;
    reason?: string;
  };
}

export interface EssAnak {
  idAnak: number;
  idPegawai: number;
  idKk: number;
  nikAnak: string;
  namaLengkap: string;
  jenisKelamin: Gender;
  anakKe: number;
  tempatLahir: string;
  tanggalLahir: string;
  golonganDarah: GolonganDarah;
  statusAnak: StatusAnak;
  noAktaLahir: string;
  statusPernikahan: string;
  statusPendidikan: string | null;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  display_status?: {
    label: string;
    tone: StatusToneShared;
    reason?: string;
  };
}

export interface EssDokumen {
  idDokumen: number;
  idPegawai: number;
  tipeEntitas?: string | null;
  idEntitasTerkait?: number | null;
  jenisDokumen: string;
  nomorDokumen: string;
  tanggalDokumen: string | null;
  pathFile: string;
  mimeType: string;
  tanggalUnggah: string;
  statusValidasi: string;
  catatanRevisi: string | null;
  diverifikasiOleh: string | null;
  tanggalVerifikasi: string | null;
}

export interface EssProfile {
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
  dokumenPendukung: EssDokumen[];
}
