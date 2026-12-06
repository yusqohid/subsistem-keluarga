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
      kartuKeluarga: [{ idKk: 1, statusAktif: true }],
      dataPasangan: [
        {
          idPasangan: 10,
          statusHubungan: 'Istri',
          statusPerkawinan: 'Menikah Aktif',
          statusHidup: 'Hidup',
          statusVerifikasi: 'Terverifikasi',
          berhakTunjIstri: true,
          golonganDarah: 'O',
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
  describe('exportReport', () => {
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

    it('melempar BadRequestException untuk format ekspor tidak dikenal', async () => {
      const service = new ReportingService(createMockPrisma());
      await expect(service.exportReport({ format: 'xml' })).rejects.toThrow(BadRequestException);
    });
  });

  describe('getH90Warnings', () => {
    it('hanya mengembalikan anak dalam jendela 1-90 hari sebelum ulang tahun ke-20 dan terurut sisa_hari ASC', async () => {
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
