import { existsSync } from 'fs';
import {
  PrismaClient,
  Gender,
  GolonganDarah,
  HubunganPasangan,
  StatusHidup,
  StatusAnak,
  Role,
} from '@prisma/client';
import * as argon2 from 'argon2';

for (const envPath of ['.env', '../../.env']) {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

const prisma = new PrismaClient();

async function ensureKartuKeluarga(data: {
  idPegawai: number;
  noKk: string;
  namaKepalaKeluarga: string;
  alamatKk: string;
  kelurahanKecamatan: string;
  kotaProvinsi: string;
  tanggalTerbitKk: Date;
  statusAktif: boolean;
  statusVerifikasi?: string;
}) {
  const existing = await prisma.kartuKeluarga.findFirst({
    where: { idPegawai: data.idPegawai, noKk: data.noKk },
  });
  if (existing) {
    return existing;
  }
  return prisma.kartuKeluarga.create({
    data: {
      ...data,
      statusVerifikasi: data.statusVerifikasi ?? 'Terverifikasi',
    },
  });
}

async function ensureDokumenPendukung(data: {
  idPegawai: number;
  jenisDokumen: string;
  nomorDokumen: string;
  tanggalDokumen?: Date;
  pathFile: string;
  mimeType: string;
  statusValidasi: string;
  diverifikasiOleh?: string;
  tanggalVerifikasi?: Date;
}) {
  const existing = await prisma.dokumenPendukung.findFirst({
    where: {
      idPegawai: data.idPegawai,
      jenisDokumen: data.jenisDokumen,
      nomorDokumen: data.nomorDokumen,
    },
  });
  if (existing) {
    return existing;
  }
  return prisma.dokumenPendukung.create({ data });
}

async function ensureRiwayat(data: {
  idPegawai: number;
  tipeEntitas: string;
  idEntitasTerkait: number;
  jenisPeristiwa: string;
  tanggalEfektif: Date;
  tunjanganSebelum: string;
  tunjanganSesudah: string;
  keterangan?: string;
  waktuCatat?: Date;
}) {
  const existing = await prisma.riwayatPerubahanKeluarga.findFirst({
    where: {
      idPegawai: data.idPegawai,
      tipeEntitas: data.tipeEntitas,
      idEntitasTerkait: data.idEntitasTerkait,
      jenisPeristiwa: data.jenisPeristiwa,
      tanggalEfektif: data.tanggalEfektif,
    },
  });
  if (existing) {
    return existing;
  }
  const ef = data.tanggalEfektif;
  const waktuCatat =
    data.waktuCatat ??
    new Date(Date.UTC(ef.getUTCFullYear(), ef.getUTCMonth(), ef.getUTCDate(), 2, 0, 0));
  return prisma.riwayatPerubahanKeluarga.create({
    data: {
      idPegawai: data.idPegawai,
      tipeEntitas: data.tipeEntitas,
      idEntitasTerkait: data.idEntitasTerkait,
      jenisPeristiwa: data.jenisPeristiwa,
      tanggalEfektif: data.tanggalEfektif,
      tunjanganSebelum: data.tunjanganSebelum,
      tunjanganSesudah: data.tunjanganSesudah,
      keterangan: data.keterangan,
      waktuCatat,
    },
  });
}

async function main(): Promise<void> {
  const defaultPassword = await argon2.hash('Ptabc@2026!');

  // Akun operasional default (Admin, HRD, Pimpinan)
  await prisma.userAuth.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: defaultPassword,
      role: Role.ADMIN,
    },
  });

  await prisma.userAuth.upsert({
    where: { username: 'hrd.personalia' },
    update: {},
    create: {
      username: 'hrd.personalia',
      passwordHash: defaultPassword,
      role: Role.HRD,
    },
  });

  await prisma.userAuth.upsert({
    where: { username: 'pimpinan' },
    update: {},
    create: {
      username: 'pimpinan',
      passwordHash: defaultPassword,
      role: Role.PIMPINAN,
    },
  });

  // Data dummy 5 skenario referensi PT. ABC (api_contract.md Section 3.1)
  const sampleEmployees = [
    {
      nip: '202104015',
      namaPegawai: 'Budi Santoso',
      jenisKelamin: Gender.L,
      divisi: 'Produksi',
      jabatan: 'Operator Senior',
      statusKepegawaian: 'Tetap',
      tanggalMasuk: new Date('2021-04-01'),
      statusNikahAwal: 'Menikah',
    },
    {
      nip: '201902088',
      namaPegawai: 'Rina Kartika',
      jenisKelamin: Gender.P,
      divisi: 'Keuangan',
      jabatan: 'Staf Akuntansi',
      statusKepegawaian: 'Tetap',
      tanggalMasuk: new Date('2019-02-01'),
      statusNikahAwal: 'Cerai Hidup',
    },
    {
      nip: '201507102',
      namaPegawai: 'Hendra Wijaya',
      jenisKelamin: Gender.L,
      divisi: 'Logistik',
      jabatan: 'Supervisor Gudang',
      statusKepegawaian: 'Tetap',
      tanggalMasuk: new Date('2015-07-01'),
      statusNikahAwal: 'Cerai Mati',
    },
    {
      nip: '202401009',
      namaPegawai: 'Dedi Pratama',
      jenisKelamin: Gender.L,
      divisi: 'Transportasi',
      jabatan: 'Pengemudi Armada',
      statusKepegawaian: 'Tetap',
      tanggalMasuk: new Date('2024-01-10'),
      statusNikahAwal: 'Menikah',
    },
    {
      nip: '202610044',
      namaPegawai: 'Andi Saputra',
      jenisKelamin: Gender.L,
      divisi: 'Produksi',
      jabatan: 'Operator Baru',
      statusKepegawaian: 'Kontrak',
      tanggalMasuk: new Date('2026-10-01'),
      statusNikahAwal: 'Belum Terdata',
    },
  ];

  const pegawaiByNip: Record<string, { idPegawai: number }> = {};

  for (const emp of sampleEmployees) {
    const pegawai = await prisma.pegawaiRef.upsert({
      where: { nip: emp.nip },
      update: emp,
      create: emp,
    });
    pegawaiByNip[emp.nip] = pegawai;

    await prisma.userAuth.upsert({
      where: { username: emp.nip },
      update: {},
      create: {
        idPegawai: pegawai.idPegawai,
        username: emp.nip,
        passwordHash: defaultPassword,
        role: Role.PEGAWAI,
      },
    });
  }

  const verifiedAt = new Date('2026-11-01T09:00:00+07:00');

  // -------------------------------------------------------------------------
  // Skenario 1: Budi Santoso (202104015) — L, 1 Istri aktif, 3 anak (P1, P2, Cadangan)
  // -------------------------------------------------------------------------
  const budiId = pegawaiByNip['202104015'].idPegawai;
  const kkBudi = await ensureKartuKeluarga({
    idPegawai: budiId,
    noKk: '1371051203190004',
    namaKepalaKeluarga: 'Budi Santoso',
    alamatKk: 'Jl. Khatib Sulaiman No. 12',
    kelurahanKecamatan: 'Lolong Belanti, Padang Utara',
    kotaProvinsi: 'Padang, Sumatera Barat',
    tanggalTerbitKk: new Date('2019-07-20'),
    statusAktif: true,
  });

  const istriBudi = await prisma.dataPasangan.upsert({
    where: { nikPasangan: '1371055408950002' },
    update: {},
    create: {
      idPegawai: budiId,
      idKk: kkBudi.idKk,
      nikPasangan: '1371055408950002',
      namaLengkap: 'Siti Rahmawati',
      jenisKelamin: Gender.P,
      tempatTanggalLahir: 'Padang, 14-08-1995',
      golonganDarah: GolonganDarah.O,
      pekerjaan: 'Ibu Rumah Tangga',
      statusHubungan: HubunganPasangan.Istri,
      noBukuNikah: '0241/032/VII/2019',
      tanggalMenikah: new Date('2019-07-15'),
      statusPerkawinan: 'Menikah Aktif',
      statusHidup: StatusHidup.Hidup,
      berhakTunjIstri: true,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak1Budi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371051003200001' },
    update: {},
    create: {
      idPegawai: budiId,
      idKk: kkBudi.idKk,
      nikAnak: '1371051003200001',
      namaLengkap: 'Fajar Pratama',
      jenisKelamin: Gender.L,
      anakKe: 1,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2020-03-10'),
      golonganDarah: GolonganDarah.A,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-01032020-0012',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 1,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak2Budi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371052207220003' },
    update: {},
    create: {
      idPegawai: budiId,
      idKk: kkBudi.idKk,
      nikAnak: '1371052207220003',
      namaLengkap: 'Nadia Putri',
      jenisKelamin: Gender.P,
      anakKe: 2,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2022-07-22'),
      golonganDarah: GolonganDarah.B,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-22072022-0034',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'TK',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 2,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak3Budi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371051509240004' },
    update: {},
    create: {
      idPegawai: budiId,
      idKk: kkBudi.idKk,
      nikAnak: '1371051509240004',
      namaLengkap: 'Rizky Aditya',
      jenisKelamin: Gender.L,
      anakKe: 3,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2024-09-15'),
      golonganDarah: GolonganDarah.O,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-15092024-0056',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'Belum Sekolah',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: false,
      urutanPrioritas: 3,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  await ensureDokumenPendukung({
    idPegawai: budiId,
    jenisDokumen: 'KK',
    nomorDokumen: '1371051203190004',
    tanggalDokumen: new Date('2019-07-20'),
    pathFile: 'pegawai/202104015/kk-202104015.pdf',
    mimeType: 'application/pdf',
    statusValidasi: 'Valid',
    diverifikasiOleh: 'hrd.personalia',
    tanggalVerifikasi: verifiedAt,
  });
  await ensureDokumenPendukung({
    idPegawai: budiId,
    jenisDokumen: 'BUKU_NIKAH',
    nomorDokumen: '0241/032/VII/2019',
    tanggalDokumen: new Date('2019-07-15'),
    pathFile: 'pegawai/202104015/buku-nikah-202104015.pdf',
    mimeType: 'application/pdf',
    statusValidasi: 'Valid',
    diverifikasiOleh: 'hrd.personalia',
    tanggalVerifikasi: verifiedAt,
  });
  await ensureRiwayat({
    idPegawai: budiId,
    tipeEntitas: 'PASANGAN',
    idEntitasTerkait: istriBudi.idPasangan,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2021-04-01'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ISTRI',
    keterangan: 'Verifikasi awal istri aktif Budi Santoso',
    waktuCatat: new Date('2021-04-01T02:15:00Z'),
  });
  await ensureRiwayat({
    idPegawai: budiId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak1Budi.idAnak,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2021-04-01'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ANAK_1',
    keterangan: 'Anak ke-1 mendapat prioritas 1',
    waktuCatat: new Date('2021-04-01T02:16:00Z'),
  });
  await ensureRiwayat({
    idPegawai: budiId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak2Budi.idAnak,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2022-07-22'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ANAK_2',
    keterangan: 'Anak ke-2 mendapat prioritas 2',
    waktuCatat: new Date('2022-07-22T02:30:00Z'),
  });
  await ensureRiwayat({
    idPegawai: budiId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak3Budi.idAnak,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2024-09-15'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'CADANGAN',
    keterangan: 'Anak ke-3 berstatus Cadangan karena kuota 2 anak penuh',
  });

  // -------------------------------------------------------------------------
  // Skenario 2: Rina Kartika (201902088) — P, Cerai Hidup, 2 anak berhak
  // -------------------------------------------------------------------------
  const rinaId = pegawaiByNip['201902088'].idPegawai;
  const kkRina = await ensureKartuKeluarga({
    idPegawai: rinaId,
    noKk: '1371052104190008',
    namaKepalaKeluarga: 'Rina Kartika',
    alamatKk: 'Jl. Sudirman No. 45',
    kelurahanKecamatan: 'Jati Baru, Padang Timur',
    kotaProvinsi: 'Padang, Sumatera Barat',
    tanggalTerbitKk: new Date('2023-02-15'),
    statusAktif: true,
  });

  const mantanRina = await prisma.dataPasangan.upsert({
    where: { nikPasangan: '1371051206890001' },
    update: {},
    create: {
      idPegawai: rinaId,
      idKk: kkRina.idKk,
      nikPasangan: '1371051206890001',
      namaLengkap: 'Andri Gunawan',
      jenisKelamin: Gender.L,
      tempatTanggalLahir: 'Padang, 12-06-1989',
      golonganDarah: GolonganDarah.A,
      pekerjaan: 'Wiraswasta',
      statusHubungan: HubunganPasangan.Suami,
      noBukuNikah: '0118/019/V/2017',
      tanggalMenikah: new Date('2017-05-14'),
      statusPerkawinan: 'Cerai Hidup',
      tanggalBerakhir: new Date('2023-01-20'),
      statusHidup: StatusHidup.Hidup,
      berhakTunjIstri: false,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak1Rina = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371050101180001' },
    update: {},
    create: {
      idPegawai: rinaId,
      idKk: kkRina.idKk,
      nikAnak: '1371050101180001',
      namaLengkap: 'Anak 1 Rina',
      jenisKelamin: Gender.P,
      anakKe: 1,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2018-01-01'),
      golonganDarah: GolonganDarah.A,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-01012018-0009',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 1,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak2Rina = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371050505200002' },
    update: {},
    create: {
      idPegawai: rinaId,
      idKk: kkRina.idKk,
      nikAnak: '1371050505200002',
      namaLengkap: 'Anak 2 Rina',
      jenisKelamin: Gender.L,
      anakKe: 2,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2020-05-05'),
      golonganDarah: GolonganDarah.AB,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-05052020-0018',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 2,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  await ensureDokumenPendukung({
    idPegawai: rinaId,
    jenisDokumen: 'AKTA_CERAI',
    nomorDokumen: '0042/AC/PA.PDG/2023',
    tanggalDokumen: new Date('2023-01-20'),
    pathFile: 'pegawai/201902088/akta-cerai-201902088.pdf',
    mimeType: 'application/pdf',
    statusValidasi: 'Valid',
    diverifikasiOleh: 'hrd.personalia',
    tanggalVerifikasi: verifiedAt,
  });
  await ensureRiwayat({
    idPegawai: rinaId,
    tipeEntitas: 'PASANGAN',
    idEntitasTerkait: mantanRina.idPasangan,
    jenisPeristiwa: 'CERAI',
    tanggalEfektif: new Date('2023-01-20'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'TIDAK_BERHAK',
    keterangan: 'Pegawai wanita; status perkawinan diperbarui menjadi Cerai Hidup',
    waktuCatat: new Date('2023-01-20T03:00:00Z'),
  });
  await ensureRiwayat({
    idPegawai: rinaId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak1Rina.idAnak,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2023-02-15'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ANAK_1',
    keterangan: 'Hak asuh sah tercatat; anak ke-1 berhak prioritas 1',
    waktuCatat: new Date('2023-02-15T02:10:00Z'),
  });
  await ensureRiwayat({
    idPegawai: rinaId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak2Rina.idAnak,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2023-02-15'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ANAK_2',
    keterangan: 'Hak asuh sah tercatat; anak ke-2 berhak prioritas 2',
    waktuCatat: new Date('2023-02-15T02:11:00Z'),
  });

  // -------------------------------------------------------------------------
  // Skenario 3: Hendra Wijaya (201507102) — L, Cerai Mati/Wafat, Anak 1 >20th Gugur, Anak 2 P1
  // -------------------------------------------------------------------------
  const hendraId = pegawaiByNip['201507102'].idPegawai;
  const kkHendra = await ensureKartuKeluarga({
    idPegawai: hendraId,
    noKk: '1371050809150002',
    namaKepalaKeluarga: 'Hendra Wijaya',
    alamatKk: 'Jl. Bypass KM 10 No. 88',
    kelurahanKecamatan: 'Kalumbuk, Kuranji',
    kotaProvinsi: 'Padang, Sumatera Barat',
    tanggalTerbitKk: new Date('2022-06-10'),
    statusAktif: true,
  });

  const istriHendra = await prisma.dataPasangan.upsert({
    where: { nikPasangan: '1371054903860003' },
    update: {},
    create: {
      idPegawai: hendraId,
      idKk: kkHendra.idKk,
      nikPasangan: '1371054903860003',
      namaLengkap: 'Dewi Lestari',
      jenisKelamin: Gender.P,
      tempatTanggalLahir: 'Bukittinggi, 09-03-1986',
      golonganDarah: GolonganDarah.B,
      pekerjaan: 'Ibu Rumah Tangga',
      statusHubungan: HubunganPasangan.Istri,
      noBukuNikah: '0092/011/IV/2005',
      tanggalMenikah: new Date('2005-04-10'),
      statusPerkawinan: 'Cerai Mati',
      tanggalBerakhir: new Date('2022-05-01'),
      statusHidup: StatusHidup.Wafat,
      berhakTunjIstri: false,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak1Hendra = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371050302060001' },
    update: {},
    create: {
      idPegawai: hendraId,
      idKk: kkHendra.idKk,
      nikAnak: '1371050302060001',
      namaLengkap: 'Anak 1 Hendra',
      jenisKelamin: Gender.L,
      anakKe: 1,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2006-02-03'),
      golonganDarah: GolonganDarah.B,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-03022006-0004',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'Kuliah',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: false,
      urutanPrioritas: null,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak2Hendra = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371051109120002' },
    update: {},
    create: {
      idPegawai: hendraId,
      idKk: kkHendra.idKk,
      nikAnak: '1371051109120002',
      namaLengkap: 'Anak 2 Hendra',
      jenisKelamin: Gender.P,
      anakKe: 2,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2012-09-11'),
      golonganDarah: GolonganDarah.O,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-11092012-0019',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SMP',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 1,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  await ensureDokumenPendukung({
    idPegawai: hendraId,
    jenisDokumen: 'AKTA_KEMATIAN',
    nomorDokumen: '1371-KM-05052022-0011',
    tanggalDokumen: new Date('2022-05-05'),
    pathFile: 'pegawai/201507102/akta-kematian-201507102.pdf',
    mimeType: 'application/pdf',
    statusValidasi: 'Valid',
    diverifikasiOleh: 'hrd.personalia',
    tanggalVerifikasi: verifiedAt,
  });
  await ensureRiwayat({
    idPegawai: hendraId,
    tipeEntitas: 'PASANGAN',
    idEntitasTerkait: istriHendra.idPasangan,
    jenisPeristiwa: 'WAFAT',
    tanggalEfektif: new Date('2022-05-01'),
    tunjanganSebelum: 'BERHAK_ISTRI',
    tunjanganSesudah: 'TIDAK_BERHAK',
    keterangan: 'Istri wafat; data diarsipkan tanpa hard delete',
    waktuCatat: new Date('2022-05-05T03:00:00Z'),
  });
  await ensureRiwayat({
    idPegawai: hendraId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak1Hendra.idAnak,
    jenisPeristiwa: 'AUTO_CUTOFF_20',
    tanggalEfektif: new Date('2026-02-04'),
    tunjanganSebelum: 'BERHAK_ANAK_1',
    tunjanganSesudah: 'GUGUR',
    keterangan: 'Anak ke-1 melewati batas usia 20 tahun',
    waktuCatat: new Date('2026-02-04T17:01:00Z'),
  });
  await ensureRiwayat({
    idPegawai: hendraId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak2Hendra.idAnak,
    jenisPeristiwa: 'AUTO_PROMOSI',
    tanggalEfektif: new Date('2026-02-04'),
    tunjanganSebelum: 'BERHAK_ANAK_2',
    tunjanganSesudah: 'BERHAK_ANAK_1',
    keterangan: 'Anak ke-2 naik menjadi prioritas 1 setelah Anak ke-1 gugur usia',
    waktuCatat: new Date('2026-02-04T17:02:00Z'),
  });

  // -------------------------------------------------------------------------
  // Skenario 4: Dedi Pratama (202401009) — L, 1 Istri aktif, Anak 1 Menikah -> Anak 2 P1, Anak 3 P2 Auto-Promosi
  // -------------------------------------------------------------------------
  const dediId = pegawaiByNip['202401009'].idPegawai;
  const kkDedi = await ensureKartuKeluarga({
    idPegawai: dediId,
    noKk: '1371051708120009',
    namaKepalaKeluarga: 'Dedi Pratama',
    alamatKk: 'Jl. Adinegoro No. 33',
    kelurahanKecamatan: 'Lubuk Buaya, Koto Tangah',
    kotaProvinsi: 'Padang, Sumatera Barat',
    tanggalTerbitKk: new Date('2020-01-15'),
    statusAktif: true,
  });

  const istriDedi = await prisma.dataPasangan.upsert({
    where: { nikPasangan: '1371056111900005' },
    update: {},
    create: {
      idPegawai: dediId,
      idKk: kkDedi.idKk,
      nikPasangan: '1371056111900005',
      namaLengkap: 'Maya Sari',
      jenisKelamin: Gender.P,
      tempatTanggalLahir: 'Pariaman, 21-11-1990',
      golonganDarah: GolonganDarah.AB,
      pekerjaan: 'Pedagang',
      statusHubungan: HubunganPasangan.Istri,
      noBukuNikah: '0312/044/VI/2010',
      tanggalMenikah: new Date('2010-06-20'),
      statusPerkawinan: 'Menikah Aktif',
      statusHidup: StatusHidup.Hidup,
      berhakTunjIstri: true,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak1Dedi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371050805110001' },
    update: {},
    create: {
      idPegawai: dediId,
      idKk: kkDedi.idKk,
      nikAnak: '1371050805110001',
      namaLengkap: 'Anak 1 Dedi',
      jenisKelamin: Gender.P,
      anakKe: 1,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2011-05-08'),
      golonganDarah: GolonganDarah.AB,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-08052011-0007',
      statusPernikahan: 'Menikah',
      statusPendidikan: 'SMA',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: false,
      urutanPrioritas: null,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak2Dedi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371051404150002' },
    update: {},
    create: {
      idPegawai: dediId,
      idKk: kkDedi.idKk,
      nikAnak: '1371051404150002',
      namaLengkap: 'Anak 2 Dedi',
      jenisKelamin: Gender.L,
      anakKe: 2,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2015-04-14'),
      golonganDarah: GolonganDarah.O,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-14042015-0021',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 1,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  const anak3Dedi = await prisma.dataAnak.upsert({
    where: { nikAnak: '1371051908190003' },
    update: {},
    create: {
      idPegawai: dediId,
      idKk: kkDedi.idKk,
      nikAnak: '1371051908190003',
      namaLengkap: 'Anak 3 Dedi',
      jenisKelamin: Gender.L,
      anakKe: 3,
      tempatLahir: 'Padang',
      tanggalLahir: new Date('2019-08-19'),
      golonganDarah: GolonganDarah.A,
      statusAnak: StatusAnak.Kandung,
      noAktaLahir: '1371-LU-19082019-0045',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: StatusHidup.Hidup,
      berhakTunjAnak: true,
      urutanPrioritas: 2,
      statusVerifikasi: 'Terverifikasi',
    },
  });

  await ensureDokumenPendukung({
    idPegawai: dediId,
    jenisDokumen: 'KK',
    nomorDokumen: '1371051708120009',
    tanggalDokumen: new Date('2020-01-15'),
    pathFile: 'pegawai/202401009/kk-202401009.pdf',
    mimeType: 'application/pdf',
    statusValidasi: 'Valid',
    diverifikasiOleh: 'hrd.personalia',
    tanggalVerifikasi: verifiedAt,
  });
  await ensureRiwayat({
    idPegawai: dediId,
    tipeEntitas: 'PASANGAN',
    idEntitasTerkait: istriDedi.idPasangan,
    jenisPeristiwa: 'VERIFIKASI',
    tanggalEfektif: new Date('2024-01-10'),
    tunjanganSebelum: 'TIDAK_BERHAK',
    tunjanganSesudah: 'BERHAK_ISTRI',
    keterangan: 'Verifikasi awal istri aktif Dedi Pratama',
    waktuCatat: new Date('2024-01-10T02:20:00Z'),
  });
  await ensureRiwayat({
    idPegawai: dediId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak1Dedi.idAnak,
    jenisPeristiwa: 'MENIKAH',
    tanggalEfektif: new Date('2026-10-15'),
    tunjanganSebelum: 'BERHAK_ANAK_1',
    tunjanganSesudah: 'GUGUR',
    keterangan: 'Anak ke-1 menikah sehingga gugur dari tunjangan anak',
    waktuCatat: new Date('2026-10-15T02:00:00Z'),
  });
  await ensureRiwayat({
    idPegawai: dediId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak2Dedi.idAnak,
    jenisPeristiwa: 'AUTO_PROMOSI',
    tanggalEfektif: new Date('2026-10-15'),
    tunjanganSebelum: 'BERHAK_ANAK_2',
    tunjanganSesudah: 'BERHAK_ANAK_1',
    keterangan: 'Anak ke-2 naik menjadi prioritas 1',
    waktuCatat: new Date('2026-10-15T02:01:00Z'),
  });
  await ensureRiwayat({
    idPegawai: dediId,
    tipeEntitas: 'ANAK',
    idEntitasTerkait: anak3Dedi.idAnak,
    jenisPeristiwa: 'AUTO_PROMOSI',
    tanggalEfektif: new Date('2026-10-15'),
    tunjanganSebelum: 'CADANGAN',
    tunjanganSesudah: 'BERHAK_ANAK_2',
    keterangan: 'Anak ke-3 otomatis promosi dari Cadangan ke prioritas 2',
    waktuCatat: new Date('2026-10-15T02:02:00Z'),
  });

  // -------------------------------------------------------------------------
  // Skenario 5: Andi Saputra (202610044) — L, Belum Terdata -> Pending
  // Tidak memiliki KK, DataPasangan, maupun DataAnak agar status = Pending
  // -------------------------------------------------------------------------

  console.log('Seed data dummy 5 skenario PT. ABC berhasil dijalankan.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
