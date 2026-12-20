import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service';
import { ReportingService } from './reporting.service';

function createEmployee(overrides: Record<string, unknown> = {}) {
  return {
    idPegawai: 1,
    nip: '19900101001',
    namaPegawai: 'Budi Santoso',
    jenisKelamin: 'L',
    divisi: 'Produksi',
    jabatan: 'Operator',
    statusKepegawaian: 'Tetap',
    tanggalMasuk: new Date('2021-04-01T00:00:00.000Z'),
    statusNikahAwal: 'Menikah',
    kartuKeluarga: [
      {
        idKk: 1,
        noKk: '1371051203190004',
        alamatKk: 'Jl. Khatib Sulaiman No. 12',
        kelurahanKecamatan: 'Padang Utara',
        kotaProvinsi: 'Padang',
        tanggalTerbitKk: new Date('2019-01-01T00:00:00.000Z'),
        statusAktif: true,
        statusVerifikasi: 'Terverifikasi',
      },
    ],
    dataPasangan: [
      {
        idPasangan: 10,
        nikPasangan: '1371055408950002',
        namaLengkap: 'Siti Rahmawati',
        jenisKelamin: 'P',
        tempatTanggalLahir: 'Padang, 14-08-1995',
        golonganDarah: 'O',
        pekerjaan: 'Ibu Rumah Tangga',
        statusHubungan: 'Istri',
        noBukuNikah: '0241/032/VII/2019',
        tanggalMenikah: new Date('2019-07-15T00:00:00.000Z'),
        statusPerkawinan: 'Menikah Aktif',
        tanggalBerakhir: null,
        statusHidup: 'Hidup',
        statusVerifikasi: 'Terverifikasi',
      },
    ],
    dataAnak: [
      {
        idAnak: 100,
        anakKe: 1,
        nikAnak: '3201010101100001',
        namaLengkap: 'Anak Pertama',
        jenisKelamin: 'L',
        tempatLahir: 'Padang',
        tanggalLahir: new Date('2010-05-10T00:00:00.000Z'),
        golonganDarah: 'O',
        statusAnak: 'Kandung',
        noAktaLahir: 'AL-001',
        statusPendidikan: 'SD',
        statusPernikahan: 'Belum Menikah',
        statusHidup: 'Hidup',
        statusVerifikasi: 'Terverifikasi',
      },
    ],
    ...overrides,
  };
}

function createMockPrisma() {
  const sampleEmployees = [createEmployee()];
  return {
    pegawaiRef: {
      count: vi.fn().mockResolvedValue(sampleEmployees.length),
      findUnique: vi.fn(async ({ where }: { where: { nip: string } }) =>
        where.nip === '19900101001' ? sampleEmployees[0] : null,
      ),
      findMany: vi.fn().mockResolvedValue(sampleEmployees),
      aggregate: vi.fn().mockResolvedValue({
        _max: { syncedAt: new Date('2026-11-23T06:00:05.000Z') },
      }),
    },
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
  } as unknown as PrismaService;
}

describe('ReportingService', () => {
  describe('getFamilyList & getFamilyDetail', () => {
    it('menghasilkan satu baris per pegawai dengan kepala keluarga = nama pegawai', async () => {
      const service = new ReportingService(createMockPrisma());
      const result = await service.getFamilyList({});

      expect(result.status).toBe('success');
      expect(result.pagination.total_records).toBe(1);
      expect(result.data).toHaveLength(1);
      const row = result.data[0]!;
      expect(row.nama_kepala_keluarga).toBe('Budi Santoso');
      expect(row.kartu_keluarga?.nama_kepala_keluarga).toBe('Budi Santoso');
      expect(row.istri?.nama_lengkap).toBe('Siti Rahmawati');
      expect(row.anak).toHaveLength(1);
      expect(row).not.toHaveProperty('berhak_tunj_istri');
      expect(row).not.toHaveProperty('anak_berhak');
    });

    it('pegawai perempuan tidak memiliki data pasangan dan tetap menjadi kepala keluarga', async () => {
      const female = createEmployee({
        idPegawai: 2,
        nip: '201902088',
        namaPegawai: 'Rina Kartika',
        jenisKelamin: 'P',
        dataPasangan: [
          {
            ...createEmployee().dataPasangan[0],
            statusHubungan: 'Suami',
            jenisKelamin: 'L',
          },
        ],
      });
      const prisma = {
        pegawaiRef: {
          count: vi.fn().mockResolvedValue(1),
          findUnique: vi.fn().mockResolvedValue(female),
          findMany: vi.fn().mockResolvedValue([female]),
        },
      } as unknown as PrismaService;
      const service = new ReportingService(prisma);

      const detail = await service.getFamilyDetail('201902088');
      expect(detail.nama_kepala_keluarga).toBe('Rina Kartika');
      expect(detail.kartu_keluarga?.nama_kepala_keluarga).toBe('Rina Kartika');
      expect(detail.istri).toEqual([]);

      const list = await service.getFamilyList({});
      expect(list.data[0]?.istri).toBeNull();
    });

    it('melempar NotFoundException jika NIP tidak ditemukan', async () => {
      const service = new ReportingService(createMockPrisma());
      await expect(service.getFamilyDetail('000')).rejects.toThrow(NotFoundException);
    });
  });

  describe('exportFamilyDetail', () => {
    it('menghasilkan buffer non-empty untuk format json, csv, xlsx, dan pdf', async () => {
      const service = new ReportingService(createMockPrisma());

      const jsonResult = await service.exportFamilyDetail({
        nip: '19900101001',
        format: 'json',
      });
      expect(jsonResult.filename).toBe('data-keluarga-19900101001.json');
      const parsed = JSON.parse(jsonResult.buffer.toString('utf8')) as {
        data: { nama_pegawai: string };
      };
      expect(parsed.data.nama_pegawai).toBe('Budi Santoso');

      const csvResult = await service.exportFamilyDetail({
        nip: '19900101001',
        format: 'csv',
      });
      expect(csvResult.contentType).toContain('text/csv');
      expect(csvResult.buffer.toString('utf8')).toContain('Siti Rahmawati');

      const xlsxResult = await service.exportFamilyDetail({
        nip: '19900101001',
        format: 'xlsx',
      });
      expect(xlsxResult.buffer.length).toBeGreaterThan(0);
      expect(xlsxResult.contentType).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );

      const pdfResult = await service.exportFamilyDetail({
        nip: '19900101001',
        format: 'pdf',
      });
      expect(pdfResult.buffer.subarray(0, 4).toString('utf8')).toBe('%PDF');
      expect(pdfResult.filename).toBe('data-keluarga-19900101001.pdf');
    });
  });

  describe('exportFamilyMaster', () => {
    it('menghasilkan PDF/XLSX/CSV/JSON dan default PDF', async () => {
      const service = new ReportingService(createMockPrisma());

      const pdf = await service.exportFamilyMaster({ format: 'pdf' });
      expect(pdf.buffer.subarray(0, 4).toString('utf8')).toBe('%PDF');
      expect(pdf.contentType).toBe('application/pdf');

      const json = await service.exportFamilyMaster({ format: 'json' });
      const parsed = JSON.parse(json.buffer.toString('utf8')) as {
        total: number;
        data: Array<{ nip: string }>;
      };
      expect(parsed.total).toBe(1);
      expect(parsed.data[0]?.nip).toBe('19900101001');

      const csv = await service.exportFamilyMaster({ format: 'csv' });
      expect(csv.buffer.toString('utf8')).toContain('19900101001');

      const xlsx = await service.exportFamilyMaster({ format: 'xlsx' });
      expect(xlsx.buffer.length).toBeGreaterThan(0);
    });

    it('mengekspor seluruh 550 baris tanpa terpotong di 500 baris', async () => {
      const totalRows = 550;
      const allEmployees = Array.from({ length: totalRows }, (_, i) =>
        createEmployee({
          idPegawai: i + 1,
          nip: `EMP${String(i + 1).padStart(5, '0')}`,
          namaPegawai: `Pegawai ${i + 1}`,
          dataPasangan: [],
          dataAnak: [],
        }),
      );

      const prisma = {
        pegawaiRef: {
          count: vi.fn().mockResolvedValue(totalRows),
          findMany: vi.fn(async ({ skip = 0, take = 500 }: { skip?: number; take?: number }) =>
            allEmployees.slice(skip, skip + take),
          ),
        },
      } as unknown as PrismaService;

      const service = new ReportingService(prisma);
      const json = await service.exportFamilyMaster({ format: 'json' });
      const parsed = JSON.parse(json.buffer.toString('utf8')) as {
        data: Array<{ nip: string }>;
        total: number;
      };
      expect(parsed.total).toBe(550);
      expect(parsed.data).toHaveLength(550);
      expect(parsed.data[549]?.nip).toBe('EMP00550');

      const csv = await service.exportFamilyMaster({ format: 'csv' });
      expect(csv.buffer.toString('utf8')).toContain('EMP00550');
    });

    it('melempar BadRequestException untuk format ekspor tidak dikenal', async () => {
      const service = new ReportingService(createMockPrisma());
      await expect(service.exportFamilyMaster({ format: 'xml' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.exportFamilyDetail({ nip: '19900101001', format: 'xml' }),
      ).rejects.toThrow(BadRequestException);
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
