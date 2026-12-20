import { expect, test } from '@playwright/test';

const ESS_PROFILE_MOCK = {
  idPegawai: 1,
  nip: '202104015',
  namaPegawai: 'Budi Santoso',
  jenisKelamin: 'L',
  divisi: 'Operasional',
  jabatan: 'Supervisor',
  statusKepegawaian: 'Tetap',
  tanggalMasuk: '2021-04-01T00:00:00.000Z',
  statusNikahAwal: 'Menikah',
  kartuKeluarga: [
    {
      idKk: 10,
      idPegawai: 1,
      noKk: '1371051203190004',
      namaKepalaKeluarga: 'Budi Santoso',
      alamatKk: 'Jl. Khatib Sulaiman No. 12',
      kelurahanKecamatan: 'Padang Utara',
      kotaProvinsi: 'Padang, Sumatera Barat',
      tanggalTerbitKk: '2020-05-10T00:00:00.000Z',
      statusAktif: true,
      statusVerifikasi: 'Terverifikasi',
    },
  ],
  dataPasangan: [
    {
      idPasangan: 20,
      idPegawai: 1,
      idKk: 10,
      nikPasangan: '1371055408950002',
      namaLengkap: 'Siti Rahmawati',
      jenisKelamin: 'P',
      tempatTanggalLahir: 'Padang, 1995-08-14',
      golonganDarah: 'O',
      pekerjaan: 'Ibu Rumah Tangga',
      statusHubungan: 'Istri',
      noBukuNikah: '0241/032/VII/2019',
      tanggalMenikah: '2019-07-15T00:00:00.000Z',
      statusPerkawinan: 'Menikah Aktif',
      tanggalBerakhir: null,
      statusHidup: 'Hidup',
      statusVerifikasi: 'Draft',
      display_status: { label: 'Pending (Draft)', tone: 'warning' },
    },
  ],
  dataAnak: [
    {
      idAnak: 30,
      idPegawai: 1,
      idKk: 10,
      nikAnak: '1371051003200001',
      namaLengkap: 'Fajar Pratama',
      jenisKelamin: 'L',
      anakKe: 1,
      tempatLahir: 'Padang',
      tanggalLahir: '2020-03-10T00:00:00.000Z',
      golonganDarah: 'A',
      statusAnak: 'Kandung',
      noAktaLahir: '1371-LU-01032020-0012',
      statusPernikahan: 'Belum Menikah',
      statusPendidikan: 'SD',
      statusHidup: 'Hidup',
      statusVerifikasi: 'Draft',
      display_status: { label: 'Pending (Draft)', tone: 'warning' },
    },
  ],
  dokumenPendukung: [],
};

const HRD_DASHBOARD_MOCK = {
  kpi: {
    total_pegawai: 25,
    kk_terverifikasi: 20,
    pasangan_terverifikasi: 14,
    anak_terverifikasi: 28,
    antrean_verifikasi: 1,
  },
  pending_new_employees_total: 0,
  pending_new_employees: [],
  recent_activities: [],
};

const HRD_VERIFICATIONS_MOCK = [
  {
    idPengajuan: 501,
    idDokumen: 101,
    idPegawai: 1,
    jenisPengajuan: 'DATA_KELUARGA',
    tipeEntitas: 'KK',
    idEntitasTerkait: 10,
    statusPengajuan: 'MENUNGGU',
    jenisDokumen: 'KK',
    nomorDokumen: '1371051203190004',
    mimeType: 'image/png',
    statusValidasi: 'Menunggu',
    tanggalUnggah: '2026-01-15T08:00:00.000Z',
    pegawai: {
      idPegawai: 1,
      nip: '202104015',
      namaPegawai: 'Budi Santoso',
      jenisKelamin: 'L',
      divisi: 'Operasional',
      jabatan: 'Supervisor',
      statusKepegawaian: 'Tetap',
      tanggalMasuk: '2021-04-01T00:00:00.000Z',
      statusNikahAwal: 'Menikah',
      kartuKeluarga: ESS_PROFILE_MOCK.kartuKeluarga,
      dataPasangan: [],
      dataAnak: [],
    },
  },
];

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Critical Flows - Sub-Sistem Informasi Keluarga', () => {
  test('Login page renders and unauthenticated access redirects to /login without localStorage tokens', async ({
    page,
  }) => {
    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sub-Sistem Informasi Keluarga' })).toBeVisible();
    await expect(page.getByLabel('NIP / Username')).toBeVisible();
    await expect(page.getByLabel('Kata Sandi')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible();

    await page.goto('/hrd');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('ESS 4-tab navigation, 16-digit validation, and P0-1 PUT update on editing spouse/child', async ({
    page,
  }) => {
    const putSpouseCalls: string[] = [];
    const putChildCalls: string[] = [];

    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sub: 1,
          username: '202104015',
          role: 'PEGAWAI',
          idPegawai: 1,
        }),
      });
    });

    await page.route('**/api/v1/notifications', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'success', unread_count: 0, data: [] }),
      });
    });

    await page.route('**/api/v1/ess/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(ESS_PROFILE_MOCK),
      });
    });

    await page.route('**/api/v1/ess/spouse/20', async (route) => {
      if (route.request().method() === 'PUT') {
        putSpouseCalls.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(ESS_PROFILE_MOCK.dataPasangan[0]),
        });
      } else {
        await route.fulfill({ status: 405, body: '{}' });
      }
    });

    await page.route('**/api/v1/ess/children/30', async (route) => {
      if (route.request().method() === 'PUT') {
        putChildCalls.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(ESS_PROFILE_MOCK.dataAnak[0]),
        });
      } else {
        await route.fulfill({ status: 405, body: '{}' });
      }
    });

    await page.goto('/');

    const kkTab = page.getByRole('tab', { name: /1\. Kartu Keluarga/i });
    const spouseTab = page.getByRole('tab', { name: /2\. Data Istri/i });
    const childTab = page.getByRole('tab', { name: /3\. Data Anak/i });
    const docsTab = page.getByRole('tab', { name: /4\. Dokumen Legal/i });

    await expect(kkTab).toBeVisible();
    await expect(spouseTab).toBeVisible();
    await expect(childTab).toBeVisible();
    await expect(docsTab).toBeVisible();

    const noKkInput = page.locator('#kk-no-kk');
    await noKkInput.fill('123456');
    await expect(page.getByText('Nomor KK harus tepat 16 digit angka (6/16).')).toBeVisible();
    await noKkInput.fill('1371051203190004');
    await expect(page.getByText(/Nomor KK harus tepat 16 digit angka/)).toBeHidden();

    // P0-1: Edit pasangan memanggil PUT /ess/spouse/20
    await spouseTab.click();
    await expect(page.getByRole('heading', { name: '2. Data Istri' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.locator('#spouse-nama').fill('Siti Rahmawati Edit');
    await page.getByRole('button', { name: 'Simpan Pasangan' }).click();
    expect(putSpouseCalls).toHaveLength(1);

    // P0-1: Edit anak memanggil PUT /ess/children/30
    await childTab.click();
    await expect(page.getByRole('heading', { name: '3. Data Anak' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.locator('#child-nama').fill('Fajar Pratama Edit');
    await page.getByRole('button', { name: 'Simpan Anak' }).click();
    expect(putChildCalls).toHaveLength(1);

    await docsTab.click();
    await expect(page.getByRole('heading', { name: '4. Dokumen Legal (MinIO Vault)' })).toBeVisible();
  });

  test('HRD side-by-side verification and family data export tabs', async ({ page }) => {
    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sub: 2,
          username: 'hrd.admin',
          role: 'HRD',
          idPegawai: null,
        }),
      });
    });

    await page.route('**/api/v1/notifications', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'success', unread_count: 0, data: [] }),
      });
    });

    await page.route('**/api/v1/hrd/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(HRD_DASHBOARD_MOCK),
      });
    });

    await page.route('**/api/v1/hrd/verifications', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(HRD_VERIFICATIONS_MOCK),
      });
    });

    await page.route('**/api/v1/documents/*/preview', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: ONE_PIXEL_PNG,
      });
    });

    await page.route('**/api/v1/reports/family**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          generated_at: '2026-12-20T00:00:00.000Z',
          data: [],
          pagination: { page: 1, limit: 25, total_records: 0, total_pages: 1 },
        }),
      });
    });

    await page.goto('/hrd');

    await expect(page.getByRole('tab', { name: /Antrean Verifikasi/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
    await expect(page.locator('dd').filter({ hasText: '1371051203190004' }).first()).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: /Perbesar pratinjau|Zoom In/i })
        .or(page.locator('button[aria-label*="Zoom"], button[title*="Zoom"]'))
        .first(),
    ).toBeVisible();

    const dataTab = page.getByRole('tab', { name: /Data Keluarga & Ekspor/i });
    await dataTab.click();
    await expect(page.getByRole('heading', { name: /Output 2 · Data Lengkap Semua Pegawai/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Output 1 · Detail Keluarga Per Pegawai/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Unduh PDF/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'XLSX' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'CSV' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'JSON' }).first()).toBeVisible();
  });

  test('P2-17: Pimpinan accessing /hrd never calls /hrd/verifications', async ({ page }) => {
    let verificationCalled = false;

    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          sub: 3,
          username: 'pimpinan',
          role: 'PIMPINAN',
          idPegawai: null,
        }),
      });
    });

    await page.route('**/api/v1/notifications', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'success', unread_count: 0, data: [] }),
      });
    });

    await page.route('**/api/v1/hrd/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(HRD_DASHBOARD_MOCK),
      });
    });

    await page.route('**/api/v1/hrd/verifications', async (route) => {
      verificationCalled = true;
      await route.fulfill({ status: 403, body: '{}' });
    });

    await page.route('**/api/v1/reports/family**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          generated_at: '2026-12-20T00:00:00Z',
          data: [],
          pagination: { page: 1, limit: 25, total_records: 0, total_pages: 1 },
        }),
      });
    });

    await page.goto('/hrd');
    await expect(page.getByText(/Mode Pimpinan \(Baca Saja\)/i)).toBeVisible();
    expect(verificationCalled).toBe(false);
  });
});
