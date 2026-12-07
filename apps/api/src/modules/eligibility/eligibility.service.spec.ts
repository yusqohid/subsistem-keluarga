import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Gender,
  StatusAnak,
  StatusHidup,
  StatusNikahAwal,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusVerifikasi,
} from '@pt-abc/shared';
import type { PrismaService } from '../../prisma/prisma.service';
import { EligibilityService } from './eligibility.service';

interface MockSpouseRow {
  idPasangan: number;
  statusHubungan: 'Istri' | 'Suami';
  statusPerkawinan: string;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  berhakTunjIstri: boolean;
}

interface MockChildRow {
  idAnak: number;
  anakKe: number;
  statusAnak: StatusAnak;
  tanggalLahir: Date;
  statusPernikahan: string;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  berhakTunjAnak: boolean;
  urutanPrioritas: number | null;
}

describe('EligibilityService.runMonthlyEvaluation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T00:30:00+07:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('idempoten: menjalankan evaluasi bulanan 2x pada hari yang sama tidak menambah baris riwayatPerubahanKeluarga pada run kedua', async () => {
    const spouses: MockSpouseRow[] = [
      {
        idPasangan: 10,
        statusHubungan: 'Istri',
        statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjIstri: false,
      },
    ];

    const children: MockChildRow[] = [
      {
        idAnak: 100,
        anakKe: 1,
        statusAnak: StatusAnak.Kandung,
        tanggalLahir: new Date('2015-05-10T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: false,
        urutanPrioritas: null,
      },
      {
        idAnak: 101,
        anakKe: 2,
        statusAnak: StatusAnak.Angkat,
        tanggalLahir: new Date('2018-09-01T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: false,
        urutanPrioritas: null,
      },
    ];

    const pegawaiRecord = {
      idPegawai: 1,
      nip: '202104015',
      jenisKelamin: Gender.L,
      statusNikahAwal: StatusNikahAwal.Menikah,
      kartuKeluarga: [{ idKk: 1, statusAktif: true }],
      dataPasangan: spouses,
      dataAnak: children,
    };

    const auditCreateMany = vi.fn().mockResolvedValue({ count: 0 });
    const dataPasanganUpdate = vi.fn(
      async ({ where, data }: { where: { idPasangan: number }; data: { berhakTunjIstri: boolean } }) => {
        const target = spouses.find((s) => s.idPasangan === where.idPasangan);
        if (target) {
          target.berhakTunjIstri = data.berhakTunjIstri;
        }
        return target;
      },
    );
    const dataAnakUpdate = vi.fn(
      async ({
        where,
        data,
      }: {
        where: { idAnak: number };
        data: { berhakTunjAnak: boolean; urutanPrioritas: number | null };
      }) => {
        const target = children.find((c) => c.idAnak === where.idAnak);
        if (target) {
          target.berhakTunjAnak = data.berhakTunjAnak;
          target.urutanPrioritas = data.urutanPrioritas;
        }
        return target;
      },
    );

    const txClient = {
      pegawaiRef: {
        findUniqueOrThrow: vi.fn().mockResolvedValue(pegawaiRecord),
      },
      dataPasangan: {
        update: dataPasanganUpdate,
      },
      dataAnak: {
        update: dataAnakUpdate,
      },
      riwayatPerubahanKeluarga: {
        createMany: auditCreateMany,
      },
    };

    const mockPrisma = {
      pegawaiRef: {
        findMany: vi.fn().mockResolvedValue([{ idPegawai: 1 }]),
      },
      $transaction: vi.fn(async (callback: (tx: typeof txClient) => Promise<unknown>) =>
        callback(txClient),
      ),
    } as unknown as PrismaService;

    const service = new EligibilityService(mockPrisma);

    // Run 1: transisi status awal -> berhak, menyisipkan 3 baris audit (1 istri + 2 anak)
    await service.runMonthlyEvaluation();
    expect(auditCreateMany).toHaveBeenCalledTimes(1);
    expect(auditCreateMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ tipeEntitas: 'PASANGAN', idEntitasTerkait: 10 }),
        expect.objectContaining({ tipeEntitas: 'ANAK', idEntitasTerkait: 100 }),
        expect.objectContaining({ tipeEntitas: 'ANAK', idEntitasTerkait: 101 }),
      ]),
    });

    auditCreateMany.mockClear();

    // Run 2 di hari yang sama tanpa perubahan data: 0 baris baru di riwayatPerubahanKeluarga
    // P2-9: tidak ada update row ulang jika tidak ada diff
    dataPasanganUpdate.mockClear();
    dataAnakUpdate.mockClear();
    await service.runMonthlyEvaluation();
    expect(auditCreateMany).not.toHaveBeenCalled();
    expect(dataPasanganUpdate).not.toHaveBeenCalled();
    expect(dataAnakUpdate).not.toHaveBeenCalled();
  });

  it('P1-1: Cron 00:30 WIB tanggal 1 November memakai kalender WIB (bukan 31 Okt UTC) sehingga anak ulang tahun ke-20 pada 31 Okt langsung gugur', async () => {
    vi.setSystemTime(new Date('2026-11-01T00:30:00+07:00')); // = 2026-10-31T17:30:00Z

    const children: MockChildRow[] = [
      {
        idAnak: 201,
        anakKe: 1,
        statusAnak: StatusAnak.Kandung,
        tanggalLahir: new Date('2006-10-31T00:00:00Z'),
        statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        statusHidup: StatusHidup.Hidup,
        statusVerifikasi: StatusVerifikasi.Terverifikasi,
        berhakTunjAnak: true,
        urutanPrioritas: 1,
      },
    ];

    const pegawaiRecord = {
      idPegawai: 2,
      nip: '202104099',
      jenisKelamin: Gender.L,
      statusNikahAwal: StatusNikahAwal.BelumMenikah,
      kartuKeluarga: [{ idKk: 2, statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi }],
      dataPasangan: [],
      dataAnak: children,
      userAuth: null,
    };

    const auditCreateMany = vi.fn().mockResolvedValue({ count: 1 });
    const dataAnakUpdate = vi.fn().mockResolvedValue({});

    const txClient = {
      pegawaiRef: { findUniqueOrThrow: vi.fn().mockResolvedValue(pegawaiRecord) },
      dataPasangan: { update: vi.fn(), updateMany: vi.fn() },
      dataAnak: { update: dataAnakUpdate },
      riwayatPerubahanKeluarga: { createMany: auditCreateMany },
    };

    const mockPrisma = {
      pegawaiRef: { findMany: vi.fn().mockResolvedValue([{ idPegawai: 2 }]) },
      $transaction: vi.fn(async (cb: (tx: typeof txClient) => Promise<unknown>) => cb(txClient)),
    } as unknown as PrismaService;

    const service = new EligibilityService(mockPrisma);
    await service.runMonthlyEvaluation();

    expect(dataAnakUpdate).toHaveBeenCalledWith({
      where: { idAnak: 201 },
      data: { berhakTunjAnak: false, urutanPrioritas: null },
    });
    expect(auditCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          idEntitasTerkait: 201,
          jenisPeristiwa: 'AUTO_CUTOFF_20',
          tanggalEfektif: new Date('2026-11-01T00:00:00.000Z'),
        }),
      ],
    });
  });
});
