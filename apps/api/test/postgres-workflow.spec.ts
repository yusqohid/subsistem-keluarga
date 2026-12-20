import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  Gender,
  GolonganDarah,
  HubunganPasangan,
  JenisPeristiwa,
  StatusAnak,
  StatusHidup,
  StatusNikahAwal,
  StatusPerkawinanPasangan,
  StatusValidasiDokumen,
  StatusVerifikasi,
  TipeEntitasVerifikasi,
} from '@pt-abc/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FamilyService } from '../src/modules/family/family.service';
import { ReportingService } from '../src/modules/reporting/reporting.service';
import { PrismaService } from '../src/prisma/prisma.service';

const RUN_PG_TESTS = process.env.RUN_PG_TESTS === 'true';

describe.skipIf(!RUN_PG_TESTS)('PostgreSQL Real Integration Tests (Family Data Provider)', () => {
  let prisma: PrismaService;
  let familyService: FamilyService;
  let reportingService: ReportingService;

  beforeAll(async () => {
    delete process.env.SKIP_DB_CONNECT;
    prisma = new PrismaService();
    await prisma.$connect();
    familyService = new FamilyService(prisma);
    reportingService = new ReportingService(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  async function cleanupEmployee(nip: string) {
    const existing = await prisma.pegawaiRef.findUnique({
      where: { nip },
      select: { idPegawai: true },
    });
    if (!existing) {
      return;
    }
    const idPegawai = existing.idPegawai;
    await prisma.$transaction(async (tx) => {
      // Hapus audit lewat bypass trigger hanya untuk data uji (bukan data produksi).
      await tx.$executeRawUnsafe(
        `ALTER TABLE riwayat_perubahan_keluarga DISABLE TRIGGER trg_riwayat_append_only`,
      );
      await tx.riwayatPerubahanKeluarga.deleteMany({ where: { idPegawai } });
      await tx.$executeRawUnsafe(
        `ALTER TABLE riwayat_perubahan_keluarga ENABLE TRIGGER trg_riwayat_append_only`,
      );
      await tx.pengajuanVerifikasi.deleteMany({ where: { idPegawai } });
      await tx.dokumenPendukung.deleteMany({ where: { idPegawai } });
      await tx.dataAnak.deleteMany({ where: { idPegawai } });
      await tx.dataPasangan.deleteMany({ where: { idPegawai } });
      await tx.kartuKeluarga.deleteMany({ where: { idPegawai } });
      await tx.userAuth.deleteMany({ where: { idPegawai } });
      await tx.pegawaiRef.delete({ where: { idPegawai } });
    });
  }

  async function createTestEmployee(
    nip: string,
    statusNikahAwal = StatusNikahAwal.Menikah,
    jenisKelamin: Gender = Gender.L,
  ) {
    await cleanupEmployee(nip);
    return prisma.pegawaiRef.create({
      data: {
        nip,
        namaPegawai: `Pegawai ${nip}`,
        jenisKelamin,
        divisi: 'Produksi',
        jabatan: 'Operator',
        statusKepegawaian: 'Tetap',
        tanggalMasuk: new Date('2024-01-01'),
        statusNikahAwal,
      },
    });
  }

  it('approve verifikasi memperbarui entitas, dokumen, dan mencatat audit trail', async () => {
    const emp = await createTestEmployee('PG_TEST_001');
    const kk = await prisma.kartuKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        noKk: '1371051203199001',
        alamatKk: 'Jl. Test No. 1',
        kelurahanKecamatan: 'Padang Utara',
        kotaProvinsi: 'Padang',
        tanggalTerbitKk: new Date('2020-01-01'),
        statusAktif: true,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });
    const spouse = await prisma.dataPasangan.create({
      data: {
        idPegawai: emp.idPegawai,
        idKk: kk.idKk,
        nikPasangan: '1371055408959001',
        namaLengkap: 'Istri Verifikasi',
        jenisKelamin: Gender.P,
        tempatTanggalLahir: 'Padang, 1995-01-01',
        golonganDarah: GolonganDarah.O,
        statusHubungan: HubunganPasangan.Istri,
        noBukuNikah: 'BN-PG-001',
        tanggalMenikah: new Date('2020-02-01'),
        statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
    const doc = await prisma.dokumenPendukung.create({
      data: {
        idPegawai: emp.idPegawai,
        tipeEntitas: TipeEntitasVerifikasi.PASANGAN,
        idEntitasTerkait: spouse.idPasangan,
        jenisDokumen: 'BUKU_NIKAH',
        nomorDokumen: 'BN-PG-001',
        pathFile: 'test/bn-pg-001.pdf',
        mimeType: 'application/pdf',
        statusValidasi: StatusValidasiDokumen.Menunggu,
      },
    });
    const pengajuan = await prisma.pengajuanVerifikasi.create({
      data: {
        idPegawai: emp.idPegawai,
        jenisPengajuan: 'DATA_KELUARGA',
        tipeEntitas: TipeEntitasVerifikasi.PASANGAN,
        idEntitasTerkait: spouse.idPasangan,
        idDokumen: doc.idDokumen,
        statusPengajuan: 'MENUNGGU',
      },
    });

    const res = await familyService.approveVerification(pengajuan.idPengajuan, 'hrd.tester');
    expect(res.status).toBe('approved');

    const [docAfter, spouseAfter, pengajuanAfter] = await Promise.all([
      prisma.dokumenPendukung.findUniqueOrThrow({ where: { idDokumen: doc.idDokumen } }),
      prisma.dataPasangan.findUniqueOrThrow({ where: { idPasangan: spouse.idPasangan } }),
      prisma.pengajuanVerifikasi.findUniqueOrThrow({
        where: { idPengajuan: pengajuan.idPengajuan },
      }),
    ]);
    expect(docAfter.statusValidasi).toBe(StatusValidasiDokumen.Valid);
    expect(spouseAfter.statusVerifikasi).toBe(StatusVerifikasi.Terverifikasi);
    expect(pengajuanAfter.statusPengajuan).toBe('DISETUJUI');

    const auditRows = await prisma.riwayatPerubahanKeluarga.findMany({
      where: { idPegawai: emp.idPegawai },
    });
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      jenisPeristiwa: 'VERIFIKASI',
      statusSebelum: 'Draft',
      statusSesudah: 'Terverifikasi',
    });

    await expect(
      familyService.approveVerification(pengajuan.idPengajuan, 'hrd.tester'),
    ).rejects.toThrow(BadRequestException);
  });

  it('submit tanpa dokumen ditolak; approve hanya memverifikasi entitas terkait; event ditolak tidak diterapkan', async () => {
    const emp = await createTestEmployee('PG_TEST_002');
    const kk = await familyService.upsertKk(emp.idPegawai, {
      no_kk: '1371051203199002',
      alamat_kk: 'Jl. Test No. 2',
      kelurahan_kecamatan: 'Padang Timur',
      kota_provinsi: 'Padang',
      tanggal_terbit_kk: '2020-01-01',
    });
    expect(kk.namaKepalaKeluarga).toBe(emp.namaPegawai);
    await prisma.kartuKeluarga.update({
      where: { idKk: kk.idKk },
      data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
    });

    const spouse = await familyService.addSpouse(emp.idPegawai, {
      nik_pasangan: '1371055408959002',
      nama_lengkap: 'Istri Targeted',
      jenis_kelamin: Gender.P,
      tempat_tanggal_lahir: 'Padang, 1995-02-02',
      golongan_darah: GolonganDarah.A,
      status_hubungan: HubunganPasangan.Istri,
      no_buku_nikah: 'BN-PG-002',
      tanggal_menikah: '2020-03-01',
    });

    await expect(familyService.submitEss(emp.idPegawai)).rejects.toThrow(BadRequestException);

    const child = await familyService.addChild(emp.idPegawai, {
      nik_anak: '1371051003209002',
      nama_lengkap: 'Anak Draft Terpisah',
      jenis_kelamin: Gender.L,
      anak_ke: 1,
      tempat_lahir: 'Padang',
      tanggal_lahir: '2021-01-01',
      golongan_darah: GolonganDarah.O,
      status_anak: StatusAnak.Kandung,
      no_akta_lahir: 'AL-PG-002',
    });

    const docSpouse = await prisma.dokumenPendukung.create({
      data: {
        idPegawai: emp.idPegawai,
        tipeEntitas: TipeEntitasVerifikasi.PASANGAN,
        idEntitasTerkait: spouse.idPasangan,
        jenisDokumen: 'BUKU_NIKAH',
        nomorDokumen: 'BN-PG-002',
        pathFile: 'test/bn-pg-002.pdf',
        mimeType: 'application/pdf',
      },
    });
    const docChild = await prisma.dokumenPendukung.create({
      data: {
        idPegawai: emp.idPegawai,
        tipeEntitas: TipeEntitasVerifikasi.ANAK,
        idEntitasTerkait: child.idAnak,
        jenisDokumen: 'AKTA_LAHIR',
        nomorDokumen: 'AL-PG-002',
        pathFile: 'test/al-pg-002.pdf',
        mimeType: 'application/pdf',
      },
    });

    const submitRes = await familyService.submitEss(emp.idPegawai);
    expect(submitRes.submitted_count).toBe(2);

    const queue = await prisma.pengajuanVerifikasi.findMany({
      where: { idPegawai: emp.idPegawai, statusPengajuan: 'MENUNGGU' },
      orderBy: { idPengajuan: 'asc' },
    });
    const spouseSub = queue.find((q) => q.idDokumen === docSpouse.idDokumen)!;
    const childSub = queue.find((q) => q.idDokumen === docChild.idDokumen)!;

    await familyService.approveVerification(spouseSub.idPengajuan, 'hrd.tester');

    const [spouseVerified, childStillDraft] = await Promise.all([
      prisma.dataPasangan.findUniqueOrThrow({ where: { idPasangan: spouse.idPasangan } }),
      prisma.dataAnak.findUniqueOrThrow({ where: { idAnak: child.idAnak } }),
    ]);
    expect(spouseVerified.statusVerifikasi).toBe(StatusVerifikasi.Terverifikasi);
    expect(childStillDraft.statusVerifikasi).toBe(StatusVerifikasi.Draft);

    const ceraiEvent = await familyService.reportEvent(emp.idPegawai, {
      tipe_entitas: 'PASANGAN',
      id_entitas: spouse.idPasangan,
      jenis_peristiwa: JenisPeristiwa.CERAI,
      tanggal_efektif: '2026-11-15',
      keterangan: 'Salah input cerai',
    });
    await familyService.rejectVerification(
      ceraiEvent.idPengajuan,
      'hrd.tester',
      'Akta cerai tidak valid',
    );

    await familyService.approveVerification(childSub.idPengajuan, 'hrd.tester');

    const spouseAfter = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseAfter.statusPerkawinan).toBe(StatusPerkawinanPasangan.MenikahAktif);
  });

  it('peristiwa dengan tanggal efektif masa depan baru diterapkan saat tanggalnya tercapai', async () => {
    const emp = await createTestEmployee('PG_TEST_004');
    const kk = await prisma.kartuKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        noKk: '1371051203199004',
        alamatKk: 'Jl. Test No. 4',
        kelurahanKecamatan: 'Padang Barat',
        kotaProvinsi: 'Padang',
        tanggalTerbitKk: new Date('2020-01-01'),
        statusAktif: true,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });
    const spouse = await prisma.dataPasangan.create({
      data: {
        idPegawai: emp.idPegawai,
        idKk: kk.idKk,
        nikPasangan: '1371055408959004',
        namaLengkap: 'Istri Future Event',
        jenisKelamin: Gender.P,
        tempatTanggalLahir: 'Padang, 1995-04-04',
        golonganDarah: GolonganDarah.AB,
        statusHubungan: HubunganPasangan.Istri,
        noBukuNikah: 'BN-PG-004',
        tanggalMenikah: new Date('2020-04-04'),
        statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });

    const futureDateStr = '2099-01-15';
    const pengajuan = await familyService.reportEvent(emp.idPegawai, {
      tipe_entitas: 'PASANGAN',
      id_entitas: spouse.idPasangan,
      jenis_peristiwa: JenisPeristiwa.WAFAT,
      tanggal_efektif: futureDateStr,
    });
    const approveRes = await familyService.approveVerification(
      pengajuan.idPengajuan,
      'hrd.tester',
    );
    expect(approveRes.scheduled_effective_date).toBe(futureDateStr);

    const spouseToday = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseToday.statusHidup).toBe(StatusHidup.Hidup);
    expect(spouseToday.statusPerkawinan).toBe(StatusPerkawinanPasangan.MenikahAktif);

    const serviceInternals = familyService as unknown as {
      applyDueApprovedEventsTx: (
        tx: Prisma.TransactionClient,
        idPegawai: number,
        evalDate: Date,
      ) => Promise<void>;
    };
    await prisma.$transaction((tx) =>
      serviceInternals.applyDueApprovedEventsTx(tx, emp.idPegawai, new Date('2099-01-15T00:00:00Z')),
    );

    const spouseAfter = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseAfter.statusHidup).toBe(StatusHidup.Wafat);
    expect(spouseAfter.statusPerkawinan).toBe(StatusPerkawinanPasangan.CeraiMati);
  });

  it('pegawai perempuan tidak dapat menambah data suami dan selalu menjadi kepala keluarga', async () => {
    const emp = await createTestEmployee('PG_TEST_006', StatusNikahAwal.CeraiHidup, Gender.P);
    await familyService.upsertKk(emp.idPegawai, {
      no_kk: '1371051203199006',
      alamat_kk: 'Jl. Test No. 6',
      kelurahan_kecamatan: 'Padang Timur',
      kota_provinsi: 'Padang',
      tanggal_terbit_kk: '2023-01-01',
    });

    await expect(
      familyService.addSpouse(emp.idPegawai, {
        nik_pasangan: '1371055408959006',
        nama_lengkap: 'Suami Tidak Diperlukan',
        jenis_kelamin: Gender.L,
        tempat_tanggal_lahir: 'Padang, 1990-01-01',
        golongan_darah: GolonganDarah.O,
        status_hubungan: HubunganPasangan.Suami,
        no_buku_nikah: 'BN-PG-006',
        tanggal_menikah: '2018-01-01',
      }),
    ).rejects.toThrow(BadRequestException);

    const profile = await familyService.getEssProfile(emp.idPegawai);
    expect(profile.dataPasangan).toEqual([]);
    expect(profile.kartuKeluarga[0]?.namaKepalaKeluarga).toBe(emp.namaPegawai);
    expect(profile).not.toHaveProperty('eligibility_summary');

    const detail = await reportingService.getFamilyDetail(emp.nip);
    expect(detail.nama_kepala_keluarga).toBe(emp.namaPegawai);
    expect(detail.istri).toEqual([]);
  });

  it('NIK lintas tabel ditolak 409; append-only menolak UPDATE/DELETE; view & skema bebas kolom kelayakan', async () => {
    const emp = await createTestEmployee('PG_TEST_005', StatusNikahAwal.BelumTerdata);
    const kk = await familyService.upsertKk(emp.idPegawai, {
      no_kk: '1371051203199005',
      alamat_kk: 'Jl. Test No. 5',
      kelurahan_kecamatan: 'Lubuk Begalung',
      kota_provinsi: 'Padang',
      tanggal_terbit_kk: '2025-01-01',
    });
    await prisma.kartuKeluarga.update({
      where: { idKk: kk.idKk },
      data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
    });

    await familyService.addSpouse(emp.idPegawai, {
      nik_pasangan: '1371055408959005',
      nama_lengkap: 'Istri Unik',
      jenis_kelamin: Gender.P,
      tempat_tanggal_lahir: 'Padang, 1995-05-05',
      golongan_darah: GolonganDarah.O,
      status_hubungan: HubunganPasangan.Istri,
      no_buku_nikah: 'BN-PG-005',
      tanggal_menikah: '2025-02-01',
    });

    await expect(
      familyService.addChild(emp.idPegawai, {
        nik_anak: '1371055408959005',
        nama_lengkap: 'Anak Duplikat NIK',
        jenis_kelamin: Gender.L,
        anak_ke: 1,
        tempat_lahir: 'Padang',
        tanggal_lahir: '2025-03-01',
        golongan_darah: GolonganDarah.O,
        status_anak: StatusAnak.Kandung,
        no_akta_lahir: 'AL-PG-005',
      }),
    ).rejects.toThrow(ConflictException);

    const auditRow = await prisma.riwayatPerubahanKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        tipeEntitas: 'PEGAWAI',
        idEntitasTerkait: emp.idPegawai,
        jenisPeristiwa: 'VERIFIKASI',
        tanggalEfektif: new Date('2026-12-07'),
        statusSebelum: 'DRAFT',
        statusSesudah: 'TERVERIFIKASI',
      },
    });

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE riwayat_perubahan_keluarga SET keterangan = 'tampered' WHERE id_riwayat = ${auditRow.idRiwayat}`,
      ),
    ).rejects.toThrow(/append-only/i);
    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM riwayat_perubahan_keluarga WHERE id_riwayat = ${auditRow.idRiwayat}`,
      ),
    ).rejects.toThrow(/append-only/i);

    const viewRows = await prisma.$queryRaw<Array<{ nama_kepala_keluarga: string }>>`
      SELECT nama_kepala_keluarga FROM v_master_detail_keluarga WHERE nip = 'PG_TEST_005'
    `;
    for (const row of viewRows) {
      expect(row.nama_kepala_keluarga).toBe(emp.namaPegawai);
    }

    const summaryRows = await prisma.$queryRaw<
      Array<{ nip: string; nama_kepala_keluarga: string }>
    >`SELECT nip, nama_kepala_keluarga FROM v_data_keluarga_pegawai WHERE nip = 'PG_TEST_005'`;
    expect(summaryRows).toHaveLength(1);
    expect(summaryRows[0]?.nama_kepala_keluarga).toBe(emp.namaPegawai);

    const droppedColumns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND c.column_name IN ('nama_kepala_keluarga', 'berhak_tunj_istri', 'berhak_tunj_anak', 'urutan_prioritas')
    `;
    expect(droppedColumns).toHaveLength(0);
  });
});
