import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserRole } from '@pt-abc/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter, StandardErrorResponse } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('RBAC, ValidationPipe, and ServiceTokenGuard (Integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;

  const pegawaiTokenPayload = {
    sub: 101,
    username: '19900101001',
    role: UserRole.PEGAWAI,
    idPegawai: 1,
  };

  const mockPrismaService = {
    pegawaiRef: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.JWT_SECRET = 'test_jwt_secret_for_integration';
    process.env.SERVICE_TOKEN_KEPEGAWAIAN = 'test_token_kepegawaian';
    process.env.SERVICE_TOKEN_PENGGAJIAN = 'test_token_penggajian';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0);
    baseUrl = await app.getUrl();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('RolesGuard returns 403 Forbidden when PEGAWAI calls GET /api/v1/hrd/dashboard', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: process.env.JWT_SECRET,
    });

    const response = await fetch(`${baseUrl}/api/v1/hrd/dashboard`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.status).toBe(403);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(403);
  });

  it('ValidationPipe rejects invalid 16-digit no_kk on PUT /api/v1/ess/kk with 400 formatted by HttpExceptionFilter', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: process.env.JWT_SECRET,
    });

    const response = await fetch(`${baseUrl}/api/v1/ess/kk`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        no_kk: '123',
        nama_kepala_keluarga: 'Budi Santoso',
        alamat_kk: 'Jl. Khatib Sulaiman No. 12',
        kelurahan_kecamatan: 'Padang Utara',
        kota_provinsi: 'Padang, Sumatera Barat',
        tanggal_terbit_kk: '2019-07-20',
      }),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(400);
    expect(Array.isArray(body.details)).toBe(true);
    expect(body.details.length).toBeGreaterThan(0);
    expect(body.details.some((detail) => detail.field === 'no_kk')).toBe(true);
  });

  it('ValidationPipe (forbidNonWhitelisted) rejects unknown fields on PUT /api/v1/ess/kk with 400', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: process.env.JWT_SECRET,
    });

    const response = await fetch(`${baseUrl}/api/v1/ess/kk`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        no_kk: '1371051203190004',
        nama_kepala_keluarga: 'Budi Santoso',
        alamat_kk: 'Jl. Khatib Sulaiman No. 12',
        kelurahan_kecamatan: 'Padang Utara',
        kota_provinsi: 'Padang, Sumatera Barat',
        tanggal_terbit_kk: '2019-07-20',
        extra_field: 'not_allowed',
      }),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(400);
    expect(Array.isArray(body.details)).toBe(true);
    expect(body.details.some((detail) => detail.field === 'extra_field')).toBe(true);
  });

  it('ServiceTokenGuard returns 401 without token on GET /api/v1/integration/payroll-recap', async () => {
    const response = await fetch(`${baseUrl}/api/v1/integration/payroll-recap`, {
      method: 'GET',
    });

    expect(response.status).toBe(401);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(401);
  });

  it('ServiceTokenGuard returns 403 when kepegawaian calls GET /api/v1/integration/payroll-recap', async () => {
    const response = await fetch(`${baseUrl}/api/v1/integration/payroll-recap`, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer test_token_kepegawaian',
        'X-Subsystem-Client': 'kepegawaian',
      },
    });

    expect(response.status).toBe(403);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(403);
  });

  it('ServiceTokenGuard returns 200 with valid SERVICE_TOKEN_PENGGAJIAN + X-Subsystem-Client: penggajian', async () => {
    const response = await fetch(`${baseUrl}/api/v1/integration/payroll-recap`, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer test_token_penggajian',
        'X-Subsystem-Client': 'penggajian',
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      data: unknown[];
      pagination: { total_records: number };
    };
    expect(body.status).toBe('success');
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.pagination.total_records).toBe(0);
  });
});
