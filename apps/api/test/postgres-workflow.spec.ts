import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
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
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EligibilityService } from '../src/modules/eligibility/eligibility.service';
import { FamilyService } from '../src/modules/family/family.service';
import { PrismaService } from '../src/prisma/prisma.service';

const RUN_PG_TESTS = process.env.RUN_PG_TESTS === 'true';

describe.skipIf(!RUN_PG_TESTS)('PostgreSQL Real Integration Tests (P0-2, P0-3, P1-2, P1-3, P1-4, P2-4, P2-5, P2-16)', () => {
  let prisma: PrismaService;
  let eligibilityService: EligibilityService;
  let familyService: FamilyService;

  beforeAll(async () => {
    delete process.env.SKIP_DB_CONNECT;
    prisma = new PrismaService();
    await prisma.$connect();
    eligibilityService = new EligibilityService(prisma);
    familyService = new FamilyService(prisma, eligibilityService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  async function createTestEmployee(nip: string, statusNikahAwal = StatusNikahAwal.Menikah) {
    return prisma.pegawaiRef.create({
      data: {
        nip,
        namaPegawai: `Pegawai ${nip}`,
        jenisKelamin: Gender.L,
        divisi: 'Produksi',
        jabatan: 'Operator',
        statusKepegawaian: 'Tetap',
        tanggalMasuk: new Date('2024-01-01'),
        statusNikahAwal,
      },
    });
  }

  it('P0-2: Approve verifikasi bersifat atomik — jika evaluateEmployeeTx gagal, dokumen dan entitas ikut rollback', async () => {
    const emp = await createTestEmployee('PG_TEST_001');
    const kk = await prisma.kartuKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        noKk: '1371051203199001',
        namaKepalaKeluarga: emp.namaPegawai,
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
        namaLengkap: 'Istri Rollback',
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

    const spy = vi
      .spyOn(eligibilityService, 'evaluateEmployeeTx')
      .mockRejectedValueOnce(new Error('Simulated eligibility crash'));

    await expect(
      familyService.approveVerification(pengajuan.idPengajuan, 'hrd.tester'),
    ).rejects.toThrow('Simulated eligibility crash');
    spy.mockRestore();

    // Verifikasi seluruh status tetap rollback ke state awal
    const [docAfter, spouseAfter, pengajuanAfter] = await Promise.all([
      prisma.dokumenPendukung.findUniqueOrThrow({ where: { idDokumen: doc.idDokumen } }),
      prisma.dataPasangan.findUniqueOrThrow({ where: { idPasangan: spouse.idPasangan } }),
      prisma.pengajuanVerifikasi.findUniqueOrThrow({
        where: { idPengajuan: pengajuan.idPengajuan },
      }),
    ]);

    expect(docAfter.statusValidasi).toBe(StatusValidasiDokumen.Menunggu);
    expect(spouseAfter.statusVerifikasi).toBe(StatusVerifikasi.Draft);
    expect(pengajuanAfter.statusPengajuan).toBe('MENUNGGU');
  });

  it('P0-3 & P1-3: Submit tanpa dokumen ditolak; approve 1 pengajuan hanya memverifikasi entitas terkait; event yang ditolak tidak diterapkan saat dokumen lain di-approve', async () => {
    const emp = await createTestEmployee('PG_TEST_002');
    const kk = await familyService.upsertKk(emp.idPegawai, {
      no_kk: '1371051203199002',
      nama_kepala_keluarga: emp.namaPegawai,
      alamat_kk: 'Jl. Test No. 2',
      kelurahan_kecamatan: 'Padang Timur',
      kota_provinsi: 'Padang',
      tanggal_terbit_kk: '2020-01-01',
    });

    // Verifikasi KK dulu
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

    // P1-3: Submit tanpa dokumen harus ditolak
    await expect(familyService.submitEss(emp.idPegawai)).rejects.toThrow(BadRequestException);

    // Tambah child juga (Draft), lalu unggah dokumen masing-masing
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

    // Approve pengajuan spouse SAJA -> child harus tetap Draft
    await familyService.approveVerification(spouseSub.idPengajuan, 'hrd.tester');

    const spouseVerified = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    const childStillDraft = await prisma.dataAnak.findUniqueOrThrow({
      where: { idAnak: child.idAnak },
    });
    expect(spouseVerified.statusVerifikasi).toBe(StatusVerifikasi.Terverifikasi);
    expect(spouseVerified.berhakTunjIstri).toBe(true);
    expect(childStillDraft.statusVerifikasi).toBe(StatusVerifikasi.Draft);

    // State guard: approve ulang pengajuan yang sudah DISETUJUI harus gagal
    await expect(
      familyService.approveVerification(spouseSub.idPengajuan, 'hrd.tester'),
    ).rejects.toThrow(BadRequestException);

    // Pegawai lapor peristiwa CERAI lalu HRD TOLAK -> lalu HRD approve pengajuan child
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

    // Approve child -> tidak boleh menerapkan event CERAI yang sudah ditolak!
    await familyService.approveVerification(childSub.idPengajuan, 'hrd.tester');

    const spouseAfterChildApprove = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseAfterChildApprove.statusPerkawinan).toBe(StatusPerkawinanPasangan.MenikahAktif);
    expect(spouseAfterChildApprove.berhakTunjIstri).toBe(true);
  });

  it('P1-2: Two-phase update pada PostgreSQL mencegah pelanggaran partial unique index idx_one_eligible_wife_per_pegawai saat transisi EC-04', async () => {
    const emp = await createTestEmployee('PG_TEST_003');
    const kk = await prisma.kartuKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        noKk: '1371051203199003',
        namaKepalaKeluarga: emp.namaPegawai,
        alamatKk: 'Jl. Test No. 3',
        kelurahanKecamatan: 'Kuranji',
        kotaProvinsi: 'Padang',
        tanggalTerbitKk: new Date('2018-01-01'),
        statusAktif: true,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });

    // Wife 1 dibuat lebih akhir/berhak saat ini, Wife 2 dibuat lebih awal (untuk memicu urutan terbalik)
    const wife2New = await prisma.dataPasangan.create({
      data: {
        idPegawai: emp.idPegawai,
        idKk: kk.idKk,
        nikPasangan: '1371055408959032',
        namaLengkap: 'Istri Baru',
        jenisKelamin: Gender.P,
        tempatTanggalLahir: 'Padang, 1996-01-01',
        golonganDarah: GolonganDarah.B,
        statusHubungan: HubunganPasangan.Istri,
        noBukuNikah: 'BN-NEW-003',
        tanggalMenikah: new Date('2025-05-01'),
        statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
        statusHidup: StatusHidup.Hidup,
        berhakTunjIstri: false,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });

    const wife1Old = await prisma.dataPasangan.create({
      data: {
        idPegawai: emp.idPegawai,
        idKk: kk.idKk,
        nikPasangan: '1371055408959031',
        namaLengkap: 'Istri Lama',
        jenisKelamin: Gender.P,
        tempatTanggalLahir: 'Padang, 1990-01-01',
        golonganDarah: GolonganDarah.A,
        statusHubungan: HubunganPasangan.Istri,
        noBukuNikah: 'BN-OLD-003',
        tanggalMenikah: new Date('2018-05-01'),
        statusPerkawinan: StatusPerkawinanPasangan.CeraiHidup,
        statusHidup: StatusHidup.Hidup,
        berhakTunjIstri: true, // masih true sebelum evaluasi!
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });

    await eligibilityService.evaluateEmployee(emp.idPegawai, new Date('2026-12-07T00:00:00Z'));

    const [oldAfter, newAfter] = await Promise.all([
      prisma.dataPasangan.findUniqueOrThrow({ where: { idPasangan: wife1Old.idPasangan } }),
      prisma.dataPasangan.findUniqueOrThrow({ where: { idPasangan: wife2New.idPasangan } }),
    ]);

    expect(oldAfter.berhakTunjIstri).toBe(false);
    expect(newAfter.berhakTunjIstri).toBe(true);
  });

  it('P1-4: Peristiwa dengan tanggal_efektif di masa depan disetujui HRD tetapi baru diterapkan saat tanggal_efektif tercapai', async () => {
    const emp = await createTestEmployee('PG_TEST_004');
    const kk = await prisma.kartuKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        noKk: '1371051203199004',
        namaKepalaKeluarga: emp.namaPegawai,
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
        berhakTunjIstri: true,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
      },
    });

    const futureDateStr = '2099-01-15';
    const pengajuan = await familyService.reportEvent(emp.idPegawai, {
      tipe_entitas: 'PASANGAN',
      id_entitas: spouse.idPasangan,
      jenis_peristiwa: JenisPeristiwa.CERAI,
      tanggal_efektif: futureDateStr,
    });

    const approveRes = await familyService.approveVerification(pengajuan.idPengajuan, 'hrd.tester');
    expect(approveRes.scheduled_effective_date).toBe(futureDateStr);

    // Hari ini tunjangan istri masih aktif karena belum tanggal efektif
    const spouseToday = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseToday.berhakTunjIstri).toBe(true);
    expect(spouseToday.statusPerkawinan).toBe(StatusPerkawinanPasangan.MenikahAktif);

    // Simulasikan waktu evaluasi sudah memasuki 2099-01-15
    await eligibilityService.evaluateEmployee(emp.idPegawai, new Date('2099-01-15T00:00:00Z'));

    const spouseOnEffectiveDate = await prisma.dataPasangan.findUniqueOrThrow({
      where: { idPasangan: spouse.idPasangan },
    });
    expect(spouseOnEffectiveDate.berhakTunjIstri).toBe(false);
    expect(spouseOnEffectiveDate.statusPerkawinan).toBe(StatusPerkawinanPasangan.CeraiHidup);
  });

  it('P2-4, P2-5, P2-16, P1-12: Pending bertahan saat KK Draft; NIK lintas tabel ditolak 409; append-only trigger menolak UPDATE/DELETE; view v_master_detail_keluarga menyembunyikan pasangan cerai', async () => {
    const emp = await createTestEmployee('PG_TEST_005', StatusNikahAwal.BelumTerdata);
    await familyService.upsertKk(emp.idPegawai, {
      no_kk: '1371051203199005',
      nama_kepala_keluarga: emp.namaPegawai,
      alamat_kk: 'Jl. Test No. 5',
      kelurahan_kecamatan: 'Lubuk Begalung',
      kota_provinsi: 'Padang',
      tanggal_terbit_kk: '2025-01-01',
    });

    // P2-4: KK masih Draft -> status_kelayakan & v_rekap_kelayakan_tunjangan tetap Pending
    const profile = await familyService.getEssProfile(emp.idPegawai);
    expect(profile.status_kelayakan).toBe('Pending');
    const viewRows = await prisma.$queryRaw<Array<{ status_tunj_istri: string }>>`
      SELECT status_tunj_istri FROM v_rekap_kelayakan_tunjangan WHERE nip = 'PG_TEST_005'
    `;
    expect(viewRows[0]?.status_tunj_istri).toBe('Pending');

    // P2-5: NIK pasangan tidak boleh dipakai ulang di data_anak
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

    // P2-16: Trigger append-only menolak UPDATE/DELETE pada riwayat_perubahan_keluarga
    const auditRow = await prisma.riwayatPerubahanKeluarga.create({
      data: {
        idPegawai: emp.idPegawai,
        tipeEntitas: 'PEGAWAI',
        idEntitasTerkait: emp.idPegawai,
        jenisPeristiwa: 'VERIFIKASI',
        tanggalEfektif: new Date('2026-12-07'),
        tunjanganSebelum: 'Pending',
        tunjanganSesudah: 'Pending',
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

    // P1-12: v_master_detail_keluarga tidak menampilkan pasangan Cerai Hidup / Wafat
    const kkVerified = await prisma.kartuKeluarga.findFirstOrThrow({
      where: { idPegawai: emp.idPegawai, statusAktif: true },
    });
    await prisma.kartuKeluarga.update({
      where: { idKk: kkVerified.idKk },
      data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
    });
    await prisma.dataPasangan.updateMany({
      where: { idPegawai: emp.idPegawai },
      data: {
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        statusPerkawinan: StatusPerkawinanPasangan.CeraiHidup,
      },
    });
    const masterRows = await prisma.$queryRaw<Array<{ nik: string }>>`
      SELECT nik FROM v_master_detail_keluarga WHERE nip = 'PG_TEST_005'
    `;
    expect(masterRows).toHaveLength(0);
  });
});
