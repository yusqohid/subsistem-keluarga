import { describe, expect, it } from 'vitest';
import {
  Gender,
  StatusAnak,
  StatusHidup,
  StatusNikahAwal,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusVerifikasi,
} from '@pt-abc/shared';
import {
  evaluateEmployeeEligibility,
  isChildOver20,
  isWithinH90Window,
} from './eligibility.pure';

describe('Eligibility Engine Pure Domain Tests (RB-01..RB-05 & EC-01..EC-06)', () => {
  it('RB-01 & EC-02: Pegawai pria menikah aktif berhak tunj istri; pegawai wanita selalu false', () => {
    const maleResult = evaluateEmployeeEligibility(
      {
        idPegawai: 1,
        nip: '202104015',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [
        {
          idPasangan: 10,
          statusHubungan: 'Istri',
          statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: false,
        },
      ],
      [],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(maleResult.statusTunjIstri).toBe('Ya');
    expect(maleResult.berhakTunjIstri).toBe(true);
    expect(maleResult.spouses[0].berhakTunjIstri).toBe(true);

    const femaleResult = evaluateEmployeeEligibility(
      {
        idPegawai: 2,
        nip: '201902088',
        jenisKelamin: Gender.P,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [
        {
          idPasangan: 11,
          statusHubungan: 'Suami',
          statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: false,
        },
      ],
      [],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(femaleResult.statusTunjIstri).toBe('Tidak');
    expect(femaleResult.berhakTunjIstri).toBe(false);
    expect(femaleResult.spouses[0].berhakTunjIstri).toBe(false);
  });

  it('EC-01: Pegawai pria istri wafat -> berhak_tunj_istri false, anak tetap dievaluasi', () => {
    const res = evaluateEmployeeEligibility(
      {
        idPegawai: 3,
        nip: '201507102',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.CeraiMati,
        hasVerifiedKk: true,
      },
      [
        {
          idPasangan: 20,
          statusHubungan: 'Istri',
          statusPerkawinan: StatusPerkawinanPasangan.CeraiMati,
          statusHidup: StatusHidup.Wafat,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: true,
        },
      ],
      [
        {
          idAnak: 30,
          anakKe: 1,
          tanggalLahir: new Date('2005-01-01T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: true,
          urutanPrioritas: 1,
        },
        {
          idAnak: 31,
          anakKe: 2,
          tanggalLahir: new Date('2012-09-11T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: true,
          urutanPrioritas: 2,
        },
      ],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(res.berhakTunjIstri).toBe(false);
    expect(res.children[0].berhakTunjAnak).toBe(false);
    expect(res.children[0].cutoffReason).toBe('AUTO_CUTOFF_20');
    expect(res.children[1].berhakTunjAnak).toBe(true);
    expect(res.children[1].urutanPrioritas).toBe(1);
  });

  it('EC-04: Pegawai pria menikah kembali -> maksimal 1 istri aktif berhak tunjangan', () => {
    const res = evaluateEmployeeEligibility(
      {
        idPegawai: 4,
        nip: '202001001',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [
        {
          idPasangan: 40,
          statusHubungan: 'Istri',
          statusPerkawinan: StatusPerkawinanPasangan.CeraiHidup,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: true,
        },
        {
          idPasangan: 41,
          statusHubungan: 'Istri',
          statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: false,
        },
      ],
      [],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(res.spouses[0].berhakTunjIstri).toBe(false);
    expect(res.spouses[1].berhakTunjIstri).toBe(true);
    expect(res.auditDiffs.some((d) => d.jenisPeristiwa === 'CERAI')).toBe(true);
  });

  it('Batas usia tepat 20 tahun & tahun kabisat 29 Februari', () => {
    const birth = new Date('2004-02-29T00:00:00Z');
    expect(isChildOver20(birth, new Date('2024-02-28T00:00:00Z'))).toBe(false);
    expect(isChildOver20(birth, new Date('2024-02-29T00:00:00Z'))).toBe(false);
    expect(isChildOver20(birth, new Date('2024-03-01T00:00:00Z'))).toBe(true);
    expect(isWithinH90Window(birth, new Date('2024-01-01T00:00:00Z'))).toBe(true);
    expect(isWithinH90Window(birth, new Date('2024-02-29T00:00:00Z'))).toBe(false);

    // Evaluasi lengkap pada batas tahun kabisat: tepat 29 Feb masih berhak, 1 Mar otomatis cutoff
    const leapEmployee = {
      idPegawai: 8,
      nip: '201001001',
      jenisKelamin: Gender.L,
      statusNikahAwal: StatusNikahAwal.Menikah,
      hasVerifiedKk: true,
    };
    const leapChild = {
      idAnak: 80,
      anakKe: 1,
      statusAnak: StatusAnak.Kandung,
      tanggalLahir: birth,
      statusPernikahan: StatusPernikahanAnak.BelumMenikah,
      statusHidup: StatusHidup.Hidup,
      statusVerifikasi: StatusVerifikasi.Terverifikasi,
      berhakTunjAnak: true,
      urutanPrioritas: 1,
    };

    const onBirthday = evaluateEmployeeEligibility(
      leapEmployee,
      [],
      [leapChild],
      new Date('2024-02-29T00:00:00Z'),
    );
    expect(onBirthday.children[0].berhakTunjAnak).toBe(true);
    expect(onBirthday.children[0].cutoffReason).toBeNull();
    expect(onBirthday.auditDiffs).toHaveLength(0);

    const dayAfterBirthday = evaluateEmployeeEligibility(
      leapEmployee,
      [],
      [leapChild],
      new Date('2024-03-01T00:00:00Z'),
    );
    expect(dayAfterBirthday.children[0].berhakTunjAnak).toBe(false);
    expect(dayAfterBirthday.children[0].cutoffReason).toBe('AUTO_CUTOFF_20');
    expect(dayAfterBirthday.auditDiffs[0].jenisPeristiwa).toBe('AUTO_CUTOFF_20');
  });

  it('RB-02, RB-03 & EC-03: 3 anak -> Anak 1 & 2 Berhak, Anak 3 Cadangan; saat Anak 1 menikah, Anak 3 Auto-Promosi', () => {
    const baseChildren = [
      {
        idAnak: 101,
        anakKe: 1,
        tanggalLahir: new Date('2010-05-01T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: false,
        urutanPrioritas: null,
      },
      {
        idAnak: 102,
        anakKe: 2,
        tanggalLahir: new Date('2013-06-01T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: false,
        urutanPrioritas: null,
      },
      {
        idAnak: 103,
        anakKe: 3,
        tanggalLahir: new Date('2016-07-01T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: false,
        urutanPrioritas: null,
      },
    ];

    const initial = evaluateEmployeeEligibility(
      {
        idPegawai: 5,
        nip: '202401009',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [],
      baseChildren,
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(initial.children.map((c) => [c.berhakTunjAnak, c.urutanPrioritas])).toEqual([
      [true, 1],
      [true, 2],
      [false, 3],
    ]);

    // Simulasi Anak 1 menikah -> Anak 3 Auto-Promosi
    const afterMarriage = evaluateEmployeeEligibility(
      {
        idPegawai: 5,
        nip: '202401009',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [],
      [
        { ...baseChildren[0], statusPernikahan: StatusPernikahanAnak.Menikah, berhakTunjAnak: true, urutanPrioritas: 1 },
        { ...baseChildren[1], berhakTunjAnak: true, urutanPrioritas: 2 },
        { ...baseChildren[2], berhakTunjAnak: false, urutanPrioritas: 3 },
      ],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(afterMarriage.children.map((c) => [c.berhakTunjAnak, c.urutanPrioritas])).toEqual([
      [false, null],
      [true, 1],
      [true, 2],
    ]);
    expect(afterMarriage.auditDiffs.some((d) => d.idEntitasTerkait === 103 && d.jenisPeristiwa === 'AUTO_PROMOSI')).toBe(true);
  });

  it('EC-05: Pegawai baru dengan status Belum Terdata tampil berstatus Pending', () => {
    const res = evaluateEmployeeEligibility(
      {
        idPegawai: 6,
        nip: '202610044',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.BelumTerdata,
        hasVerifiedKk: false,
      },
      [],
      [],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(res.statusTunjIstri).toBe('Pending');
    expect(res.berhakTunjIstri).toBeNull();
  });

  it('Idempoten: Evaluasi ulang dengan state sama tidak menghasilkan auditDiffs duplikat', () => {
    const res = evaluateEmployeeEligibility(
      {
        idPegawai: 7,
        nip: '202104015',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [
        {
          idPasangan: 70,
          statusHubungan: 'Istri',
          statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjIstri: true,
        },
      ],
      [
        {
          idAnak: 71,
          anakKe: 1,
          tanggalLahir: new Date('2020-03-10T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: true,
          urutanPrioritas: 1,
        },
      ],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(res.auditDiffs).toHaveLength(0);
  });

  it('EC-06: Anak Kandung, Tiri, dan Angkat dievaluasi seragam hingga kuota maksimal 2 anak', () => {
    const res = evaluateEmployeeEligibility(
      {
        idPegawai: 9,
        nip: '202205011',
        jenisKelamin: Gender.L,
        statusNikahAwal: StatusNikahAwal.Menikah,
        hasVerifiedKk: true,
      },
      [],
      [
        {
          idAnak: 201,
          anakKe: 1,
          statusAnak: StatusAnak.Kandung,
          tanggalLahir: new Date('2012-01-15T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: false,
          urutanPrioritas: null,
        },
        {
          idAnak: 202,
          anakKe: 2,
          statusAnak: StatusAnak.Tiri,
          tanggalLahir: new Date('2014-04-20T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: false,
          urutanPrioritas: null,
        },
        {
          idAnak: 203,
          anakKe: 3,
          statusAnak: StatusAnak.Angkat,
          tanggalLahir: new Date('2017-08-10T00:00:00Z'),
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
          statusHidup: StatusHidup.Hidup,
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          berhakTunjAnak: false,
          urutanPrioritas: null,
        },
      ],
      new Date('2026-11-23T00:00:00Z'),
    );

    expect(res.children).toEqual([
      {
        idAnak: 201,
        statusAnak: StatusAnak.Kandung,
        berhakTunjAnak: true,
        urutanPrioritas: 1,
        cutoffReason: null,
      },
      {
        idAnak: 202,
        statusAnak: StatusAnak.Tiri,
        berhakTunjAnak: true,
        urutanPrioritas: 2,
        cutoffReason: null,
      },
      {
        idAnak: 203,
        statusAnak: StatusAnak.Angkat,
        berhakTunjAnak: false,
        urutanPrioritas: 3,
        cutoffReason: null,
      },
    ]);
    expect(res.auditDiffs).toHaveLength(2);
    expect(res.auditDiffs.every((d) => d.tipeEntitas === 'ANAK')).toBe(true);
  });
});
