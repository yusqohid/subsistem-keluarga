import { PrismaClient, Gender, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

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

  for (const emp of sampleEmployees) {
    const pegawai = await prisma.pegawaiRef.upsert({
      where: { nip: emp.nip },
      update: emp,
      create: emp,
    });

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

  console.log('Seed data dummy PT. ABC berhasil dijalankan.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
