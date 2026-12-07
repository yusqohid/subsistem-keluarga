import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service';
import { ReportingService } from './reporting.service';

function createMockPrisma() {
  const sampleEmployees = [
    {
      idPegawai: 1,
      nip: '19900101001',
      namaPegawai: 'Budi Santoso',
      jenisKelamin: 'L',
      divisi: 'Engineering',
      statusNikahAwal: 'Menikah',
      kartuKeluarga: [
        {
          idKk: 1,
          statusAktif: true,
          statusVerifikasi: 'Terverifikasi',
          tanggalTerbitKk: new Date('2019-01-01T00:00:00.000Z'),
        },
      ],
      dataPasangan: [
        {
          idPasangan: 10,
          statusHubungan: 'Istri',
          statusPerkawinan: 'Menikah Aktif',
          statusHidup: 'Hidup',
          statusVerifikasi: 'Terverifikasi',
          berhakTunjIstri: true,
          golonganDarah: 'O',
          tanggalMenikah: new Date('2018-01-01T00:00:00.000Z'),
          tanggalBerakhir: null,
        },
      ],
      dataAnak: [
        {
          idAnak: 100,
          anakKe: 1,
          nikAnak: '3201010101100001',
          namaLengkap: 'Anak Pertama',
          tanggalLahir: new Date('2010-05-10T00:00:00.000Z'),
          statusPernikahan: 'Belum Menikah',
          statusHidup: 'Hidup',
          statusVerifikasi: 'Terverifikasi',
          berhakTunjAnak: true,
          urutanPrioritas: 1,
          golonganDarah: 'O',
        },
      ],
    },
  ];

  return {
    pegawaiRef: {
      count: vi.fn().mockResolvedValue(sampleEmployees.length),
      findMany: vi.fn().mockResolvedValue(sampleEmployees),
      aggregate: vi.fn().mockResolvedValue({
        _max: { syncedAt: new Date('2026-11-23T06:00:05.000Z') },
      }),
    },
    dataAnak: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
  } as unknown as PrismaService;
}

describe('ReportingService', () => {
  describe('getPayrollRecap & exportReport (P0-4)', () => {
    it('menghasilkan buffer non-empty untuk format json, csv, xlsx, dan pdf', async () => {
      const service = new ReportingService(createMockPrisma());

      const jsonResult = await service.exportReport({ format: 'json', periode: '2026-11' });
      expect(jsonResult.buffer.length).toBeGreaterThan(0);
      expect(jsonResult.contentType).toContain('application/json');
      expect(jsonResult.filename).toBe('rekap-kelayakan-keluarga-2026-11.json');
      const parsedJson = JSON.parse(jsonResult.buffer.toString('utf8')) as {
        status: string;
        data: unknown[];
      };
      expect(parsedJson.status).toBe('success');
      expect(parsedJson.data).toHaveLength(1);

      const csvResult = await service.exportReport({ format: 'csv', periode: '2026-11' });
      expect(csvResult.buffer.length).toBeGreaterThan(0);
      expect(csvResult.contentType).toContain('text/csv');
      expect(csvResult.filename).toBe('rekap-kelayakan-keluarga-2026-11.csv');
      expect(csvResult.buffer.toString('utf8')).toContain('19900101001');

      const xlsxResult = await service.exportReport({ format: 'xlsx', periode: '2026-11' });
      expect(xlsxResult.buffer.length).toBeGreaterThan(0);
      expect(xlsxResult.contentType).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(xlsxResult.filename).toBe('rekap-kelayakan-keluarga-2026-11.xlsx');

      const pdfResult = await service.exportReport({ format: 'pdf', periode: '2026-11' });
      expect(pdfResult.buffer.length).toBeGreaterThan(0);
      expect(pdfResult.contentType).toBe('application/pdf');
      expect(pdfResult.filename).toBe('rekap-kelayakan-keluarga-2026-11.pdf');
      expect(pdfResult.buffer.subarray(0, 4).toString('utf8')).toBe('%PDF');
    });

    it('P0-4: mengekspor seluruh 550 baris tanpa terpotong di 500 baris', async () => {
      const totalRows = 550;
      const allEmployees = Array.from({ length: totalRows }, (_, i) => ({
        idPegawai: i + 1,
        nip: `EMP${String(i + 1).padStart(5, '0')}`,
        namaPegawai: `Pegawai ${i + 1}`,
        jenisKelamin: 'L',
        divisi: 'Produksi',
        statusNikahAwal: 'Menikah',
        kartuKeluarga: [{ idKk: i + 1, statusAktif: true, statusVerifikasi: 'Terverifikasi' }],
        dataPasangan: [],
        dataAnak: [],
      }));

      const mockPrisma = {
        pegawaiRef: {
          count: vi.fn().mockResolvedValue(totalRows),
          findMany: vi.fn(async ({ skip = 0, take = 500 }: { skip?: number; take?: number }) =>
            allEmployees.slice(skip, skip + take),
          ),
        },
      } as unknown as PrismaService;

      const service = new ReportingService(mockPrisma);
      const jsonExport = await service.exportReport({ format: 'json', periode: '2026-11' });
      const parsed = JSON.parse(jsonExport.buffer.toString('utf8')) as {
        data: Array<{ nip: string }>;
        pagination: { total_records: number };
      };
      expect(parsed.data).toHaveLength(550);
      expect(parsed.data[549]?.nip).toBe('EMP00550');

      const csvExport = await service.exportReport({ format: 'csv', periode: '2026-11' });
      expect(csvExport.buffer.toString('utf8')).toContain('EMP00550');
    });

    it('P0-4: periode historis mengevaluasi kelayakan sesuai akhir bulan periode, bukan tanggal hari ini', async () => {
      // Anak lahir 2006-11-15: pada periode 2026-10 (evalDate 2026-10-31) belum 20 tahun -> masih Berhak
      // Pada periode 2026-12 (evalDate >= 2026-12-01) sudah lewat 20 tahun -> Gugur
      const mockPrisma = {
        pegawaiRef: {
          count: vi.fn().mockResolvedValue(1),
          findMany: vi.fn().mockResolvedValue([
            {
              idPegawai: 1,
              nip: '202001001',
              namaPegawai: 'Pegawai Historis',
              jenisKelamin: 'L',
              divisi: 'SDM',
              statusNikahAwal: 'Menikah',
              kartuKeluarga: [
                {
                  idKk: 1,
                  statusAktif: true,
                  statusVerifikasi: 'Terverifikasi',
                  tanggalTerbitKk: new Date('2019-01-01T00:00:00Z'),
                },
              ],
              dataPasangan: [],
              dataAnak: [
                {
                  idAnak: 1,
                  anakKe: 1,
                  nikAnak: '1371051511060001',
                  namaLengkap: 'Anak Batas Usia',
                  tanggalLahir: new Date('2006-11-15T00:00:00Z'),
                  statusPernikahan: 'Belum Menikah',
                  statusHidup: 'Hidup',
                  statusVerifikasi: 'Terverifikasi',
                  berhakTunjAnak: false,
                  urutanPrioritas: null,
                  golonganDarah: 'A',
                },
              ],
            },
          ]),
        },
      } as unknown as PrismaService;

      const service = new ReportingService(mockPrisma);

      const octRecap = await service.getPayrollRecap({ periode: '2026-10', requirePeriode: true });
      expect(octRecap.data[0]?.anak_berhak).toBe(1);

      const decRecap = await service.getPayrollRecap({ periode: '2026-12', requirePeriode: true });
      expect(decRecap.data[0]?.anak_berhak).toBe(0);
    });

    it('melempar BadRequestException jika requirePeriode=true tanpa periode atau format periode salah', async () => {
      const service = new ReportingService(createMockPrisma());
      await expect(service.getPayrollRecap({ requirePeriode: true })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.getPayrollRecap({ periode: '2026-13', requirePeriode: true }),
      ).rejects.toThrow(BadRequestException);
    });

    it('melempar BadRequestException untuk format ekspor tidak dikenal', async () => {
      const service = new ReportingService(createMockPrisma());
      await expect(service.exportReport({ format: 'xml' })).rejects.toThrow(BadRequestException);
    });
  });

  describe('getFamilyMaster (P1-12)', () => {
    it('mode default (include_inactive=false) memfilter pasangan Hidup & Menikah Aktif serta anak Belum Menikah & Hidup', async () => {
      const mockPrisma = createMockPrisma();
      const service = new ReportingService(mockPrisma);
      await service.getFamilyMaster({ include_inactive: false });

      expect(mockPrisma.pegawaiRef.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            dataPasangan: {
              where: {
                statusVerifikasi: 'Terverifikasi',
                statusHidup: 'Hidup',
                statusPerkawinan: 'Menikah Aktif',
              },
            },
            dataAnak: {
              where: {
                statusVerifikasi: 'Terverifikasi',
                statusHidup: 'Hidup',
                statusPernikahan: 'Belum Menikah',
              },
              orderBy: { anakKe: 'asc' },
            },
          }),
        }),
      );
    });
  });

  describe('getH90Warnings & exportH90Warnings (P2-12)', () => {
    it('hanya mengembalikan anak dalam jendela 1-90 hari sebelum ulang tahun ke-20 dan mendukung ekspor CSV', async () => {
      const evalDate = new Date('2026-11-01T00:00:00.000Z');
      const mockPrisma = createMockPrisma();
      (mockPrisma.dataAnak.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
        {
          idAnak: 1,
          nikAnak: '3201010101060001',
          namaLengkap: 'Tepat Hari Ini (0 hari - gugur dari H90)',
          anakKe: 1,
          tanggalLahir: new Date('2006-11-01T00:00:00.000Z'),
          berhakTunjAnak: true,
          urutanPrioritas: 1,
          pegawai: { nip: '1001', namaPegawai: 'Pegawai A', divisi: 'HR' },
        },
        {
          idAnak: 2,
          nikAnak: '3201010101060002',
          namaLengkap: 'Sisa 45 Hari',
          anakKe: 1,
          tanggalLahir: new Date('2006-12-16T00:00:00.000Z'),
          berhakTunjAnak: true,
          urutanPrioritas: 1,
          pegawai: { nip: '1002', namaPegawai: 'Pegawai B', divisi: 'IT' },
        },
        {
          idAnak: 3,
          nikAnak: '3201010101060003',
          namaLengkap: 'Sisa 1 Hari',
          anakKe: 2,
          tanggalLahir: new Date('2006-11-02T00:00:00.000Z'),
          berhakTunjAnak: true,
          urutanPrioritas: 2,
          pegawai: { nip: '1003', namaPegawai: 'Pegawai C', divisi: 'IT' },
        },
        {
          idAnak: 4,
          nikAnak: '3201010101070004',
          namaLengkap: 'Sisa 90 Hari',
          anakKe: 1,
          tanggalLahir: new Date('2007-01-30T00:00:00.000Z'),
          berhakTunjAnak: true,
          urutanPrioritas: 1,
          pegawai: { nip: '1004', namaPegawai: 'Pegawai D', divisi: 'Finance' },
        },
        {
          idAnak: 5,
          nikAnak: '3201010101070005',
          namaLengkap: 'Sisa 91 Hari (di luar jendela)',
          anakKe: 1,
          tanggalLahir: new Date('2007-01-31T00:00:00.000Z'),
          berhakTunjAnak: true,
          urutanPrioritas: 1,
          pegawai: { nip: '1005', namaPegawai: 'Pegawai E', divisi: 'Finance' },
        },
      ]);

      const service = new ReportingService(mockPrisma);
      const result = await service.getH90Warnings({ evaluationDate: evalDate });

      expect(result.status).toBe('success');
      expect(result.total).toBe(3);
      expect(result.data.map((item) => item.id_anak)).toEqual([3, 2, 4]);
      expect(result.data.map((item) => item.sisa_hari)).toEqual([1, 45, 90]);

      const h90Csv = await service.exportH90Warnings({ format: 'csv' });
      expect(h90Csv.contentType).toContain('text/csv');
      expect(h90Csv.buffer.length).toBeGreaterThan(0);
    });
  });

  describe('getIntegrationHealth', () => {
    it('mengembalikan status degraded secara aman jika MinIO offline sementara PostgreSQL terhubung', async () => {
      const mockPrisma = createMockPrisma();
      const service = new ReportingService(mockPrisma);

      const minioClient = (
        service as unknown as { minioClient: { bucketExists: () => Promise<boolean> } }
      ).minioClient;
      vi.spyOn(minioClient, 'bucketExists').mockRejectedValue(new Error('ECONNREFUSED'));

      const health = await service.getIntegrationHealth();
      expect(health.db).toBe('connected');
      expect(health.storage).toBe('disconnected');
      expect(health.status).toBe('degraded');
      expect(health.last_sync_at).toBe('2026-11-23T06:00:05.000Z');
    });
  });
});
