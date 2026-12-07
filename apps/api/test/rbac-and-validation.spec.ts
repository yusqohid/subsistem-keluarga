import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { UserRole } from '@pt-abc/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import {
  HttpExceptionFilter,
  StandardErrorResponse,
} from '../src/common/filters/http-exception.filter';
import { validateSecurityEnv } from '../src/config/security-env';
import { csrfProtectionMiddleware } from '../src/modules/auth/cookie.util';
import { AuthService } from '../src/modules/auth/auth.service';
import { DocumentsService } from '../src/modules/documents/documents.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('RBAC, Security Hardening, ValidationPipe, and ServiceTokenGuard (Integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let authService: AuthService;
  let documentsService: DocumentsService;

  const STRONG_JWT_SECRET = 'test_jwt_secret_for_integration_min_32_chars!';
  const STRONG_KEPEGAWAIAN_TOKEN = 'test_service_token_kepegawaian_min_32_chars!';
  const STRONG_PENGGAJIAN_TOKEN = 'test_service_token_penggajian_min_32_chars!!';

  const pegawaiTokenPayload = {
    sub: 101,
    username: '19900101001',
    role: UserRole.PEGAWAI,
    idPegawai: 1,
    tokenVersion: 0,
  };

  const mockUsersById = new Map<
    number,
    {
      idUser: number;
      username: string;
      role: UserRole;
      idPegawai: number | null;
      isActive: boolean;
      tokenVersion: number;
    }
  >([
    [
      101,
      {
        idUser: 101,
        username: '19900101001',
        role: UserRole.PEGAWAI,
        idPegawai: 1,
        isActive: true,
        tokenVersion: 0,
      },
    ],
  ]);

  const mockPrismaService = {
    pegawaiRef: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({ idPegawai: 1 }),
      aggregate: vi.fn().mockResolvedValue({ _max: { syncedAt: null } }),
    },
    userAuth: {
      findUnique: vi.fn(async ({ where }: { where: { idUser?: number; username?: string } }) => {
        if (where.idUser !== undefined) {
          return mockUsersById.get(where.idUser) ?? null;
        }
        return null;
      }),
    },
    kartuKeluarga: {
      findFirst: vi.fn().mockResolvedValue({ idKk: 1, statusAktif: true }),
    },
    dataPasangan: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    dataAnak: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.JWT_SECRET = STRONG_JWT_SECRET;
    process.env.SERVICE_TOKEN_KEPEGAWAIAN = STRONG_KEPEGAWAIAN_TOKEN;
    process.env.SERVICE_TOKEN_PENGGAJIAN = STRONG_PENGGAJIAN_TOKEN;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(csrfProtectionMiddleware);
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
    authService = moduleRef.get(AuthService);
    documentsService = moduleRef.get(DocumentsService);
  });

  beforeEach(() => {
    mockUsersById.set(101, {
      idUser: 101,
      username: '19900101001',
      role: UserRole.PEGAWAI,
      idPegawai: 1,
      isActive: true,
      tokenVersion: 0,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('P1-6: validateSecurityEnv gagal jika JWT_SECRET hilang atau < 32 karakter', () => {
    const prev = process.env.JWT_SECRET;
    try {
      process.env.JWT_SECRET = 'short_secret';
      expect(() => validateSecurityEnv()).toThrow(/JWT_SECRET/);
    } finally {
      process.env.JWT_SECRET = prev;
    }
  });

  it('RolesGuard returns 403 Forbidden when PEGAWAI calls GET /api/v1/hrd/dashboard', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: STRONG_JWT_SECRET,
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

  it('P1-10: JwtStrategy menolak akun yang dinonaktifkan (isActive=false) dan token yang dicabut (tokenVersion)', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: STRONG_JWT_SECRET,
    });

    mockUsersById.set(101, {
      idUser: 101,
      username: '19900101001',
      role: UserRole.PEGAWAI,
      idPegawai: 1,
      isActive: false,
      tokenVersion: 0,
    });

    const deactivatedRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(deactivatedRes.status).toBe(401);

    mockUsersById.set(101, {
      idUser: 101,
      username: '19900101001',
      role: UserRole.PEGAWAI,
      idPegawai: 1,
      isActive: true,
      tokenVersion: 1,
    });

    const revokedRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(revokedRes.status).toBe(401);
  });

  it('P1-10: Login rate limiting mengembalikan 429 setelah percobaan gagal berulang', async () => {
    for (let i = 0; i < 5; i += 1) {
      await expect(authService.login('nonexistent.user', 'WrongPass!', '10.0.0.99')).rejects.toThrow();
    }

    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '10.0.0.99',
      },
      body: JSON.stringify({ username: 'nonexistent.user', password: 'WrongPass!' }),
    });
    expect(res.status).toBe(429);
  });

  it('ValidationPipe rejects invalid 16-digit no_kk on PUT /api/v1/ess/kk with 400 formatted by HttpExceptionFilter', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: STRONG_JWT_SECRET,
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
      secret: STRONG_JWT_SECRET,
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

  it('P1-8: Prisma P2002 unique constraint dipetakan menjadi 409 Conflict dengan details.field', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: STRONG_JWT_SECRET,
    });

    mockPrismaService.pegawaiRef.findUnique.mockResolvedValueOnce({
      idPegawai: 1,
      jenisKelamin: 'L',
    });
    mockPrismaService.dataPasangan.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: { target: ['nik_pasangan'] },
      }),
    );

    const response = await fetch(`${baseUrl}/api/v1/ess/spouse`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        nik_pasangan: '1371055408950002',
        nama_lengkap: 'Siti Rahmawati',
        jenis_kelamin: 'P',
        tempat_tanggal_lahir: 'Padang, 1995-08-14',
        golongan_darah: 'O',
        status_hubungan: 'Istri',
        no_buku_nikah: '0241/032/VII/2019',
        tanggal_menikah: '2019-07-10',
      }),
    });

    expect(response.status).toBe(409);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.error).toBe('CONFLICT');
    expect(body.details[0]?.field).toBe('nik_pasangan');
  });

  it('P1-7: Upload dokumen > 5MB mengembalikan 413 dan kegagalan SSE tidak fallback tanpa enkripsi', async () => {
    const token = await jwtService.signAsync(pegawaiTokenPayload, {
      secret: STRONG_JWT_SECRET,
    });

    const oversizedForm = new FormData();
    const bigBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 64)]);
    oversizedForm.append('file', new Blob([bigBuf], { type: 'application/pdf' }), 'big.pdf');
    oversizedForm.append('jenis_dokumen', 'KK');
    oversizedForm.append('nomor_dokumen', '1371051203190004');

    const res413 = await fetch(`${baseUrl}/api/v1/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: oversizedForm,
    });
    expect(res413.status).toBe(413);

    // Fail-closed saat SSE ditolak MinIO
    const minioClient = (
      documentsService as unknown as {
        minioClient: {
          bucketExists: ReturnType<typeof vi.fn>;
          putObject: ReturnType<typeof vi.fn>;
        };
      }
    ).minioClient;
    const bucketSpy = vi.spyOn(minioClient, 'bucketExists').mockResolvedValue(true);
    const putSpy = vi
      .spyOn(minioClient, 'putObject')
      .mockRejectedValue(new Error('KMS not configured for SSE'));

    const validPdf = Buffer.from('%PDF-1.4 test content');
    await expect(
      documentsService.uploadDocument({
        idPegawai: 1,
        jenisDokumen: 'KK' as never,
        nomorDokumen: '1371051203190004',
        fileBuffer: validPdf,
        size: validPdf.length,
      }),
    ).rejects.toThrow(/SSE/);
    // Pastikan putObject hanya dipanggil 1 kali (dengan AES256), tidak pernah retry tanpa enkripsi
    expect(putSpy).toHaveBeenCalledTimes(1);

    bucketSpy.mockRestore();
    putSpy.mockRestore();
  });

  it('ServiceTokenGuard returns 401 without token on GET /api/v1/integration/payroll-recap and /integration/health', async () => {
    const recapRes = await fetch(`${baseUrl}/api/v1/integration/payroll-recap?periode=2026-11`, {
      method: 'GET',
    });
    expect(recapRes.status).toBe(401);

    // P1-9: integration/health tidak lagi terbuka tanpa autentikasi
    const healthRes = await fetch(`${baseUrl}/api/v1/integration/health`, {
      method: 'GET',
    });
    expect(healthRes.status).toBe(401);
  });

  it('ServiceTokenGuard returns 403 when kepegawaian calls GET /api/v1/integration/payroll-recap', async () => {
    const response = await fetch(`${baseUrl}/api/v1/integration/payroll-recap?periode=2026-11`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${STRONG_KEPEGAWAIAN_TOKEN}`,
        'X-Subsystem-Client': 'kepegawaian',
      },
    });

    expect(response.status).toBe(403);
    const body = (await response.json()) as StandardErrorResponse;
    expect(body.status).toBe('error');
    expect(body.statusCode).toBe(403);
  });

  it('P0-4: GET /api/v1/integration/payroll-recap menolak request tanpa periode valid (400) dan mengembalikan 200 dengan periode valid', async () => {
    const missingPeriodeRes = await fetch(`${baseUrl}/api/v1/integration/payroll-recap`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${STRONG_PENGGAJIAN_TOKEN}`,
        'X-Subsystem-Client': 'penggajian',
      },
    });
    expect(missingPeriodeRes.status).toBe(400);

    const response = await fetch(`${baseUrl}/api/v1/integration/payroll-recap?periode=2026-11`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${STRONG_PENGGAJIAN_TOKEN}`,
        'X-Subsystem-Client': 'penggajian',
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      periode: string;
      data: unknown[];
      pagination: { total_records: number };
    };
    expect(body.status).toBe('success');
    expect(body.periode).toBe('2026-11');
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.pagination.total_records).toBe(0);
  });
});
