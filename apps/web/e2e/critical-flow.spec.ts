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
      noKk: '1371051203190004',
      namaKepalaKeluarga: 'Budi Santoso',
      alamatKk: 'Jl. Khatib Sulaiman No. 12',
      kelurahanKecamatan: 'Padang Utara',
      kotaProvinsi: 'Padang, Sumatera Barat',
      tanggalTerbitKk: '2020-05-10T00:00:00.000Z',
      statusAktif: true,
    },
  ],
  dataPasangan: [],
  dataAnak: [],
  dokumenPendukung: [],
};

const HRD_DASHBOARD_MOCK = {
  kpi: {
    total_pegawai: 25,
    berhak_tunj_istri: 14,
    anak_berhak: 28,
    antrean_verifikasi: 1,
  },
  early_warning_h90: [],
  pending_new_employees: [],
  recent_activities: [],
};

const HRD_VERIFICATIONS_MOCK = [
  {
    idDokumen: 101,
    jenisDokumen: 'KK',
    nomorDokumen: '1371051203190004',
    filePath: 'kk/101.png',
    mimeType: 'image/png',
    statusValidasi: 'Menunggu',
    catatanRevisi: null,
    diverifikasiOleh: null,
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
  test('Login page renders and unauthenticated access redirects to /login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sub-Sistem Informasi Keluarga' })).toBeVisible();
    await expect(page.getByLabel('NIP / Username')).toBeVisible();
    await expect(page.getByLabel('Kata Sandi')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible();

    await page.goto('/hrd');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('ESS 4-tab navigation and 16-digit validation feedback', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('ptabc_token', 'mock-pegawai-jwt');
    });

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

    await page.route('**/api/v1/ess/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(ESS_PROFILE_MOCK),
      });
    });

    await page.goto('/');

    const kkTab = page.getByRole('tab', { name: /1\. Kartu Keluarga/i });
    const spouseTab = page.getByRole('tab', { name: /2\. Data Pasangan/i });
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

    await spouseTab.click();
    await expect(page.getByRole('heading', { name: '2. Data Pasangan' })).toBeVisible();
    await page.getByRole('button', { name: 'Tambah Pasangan' }).click();
    await page.locator('#spouse-nik').fill('12345');
    await expect(page.getByText('NIK harus tepat 16 digit (5/16).')).toBeVisible();

    await childTab.click();
    await expect(page.getByRole('heading', { name: '3. Data Anak' })).toBeVisible();
    await page.getByRole('button', { name: 'Tambah Anak' }).click();
    await page.locator('#child-nik').fill('987654321');
    await expect(page.getByText('NIK harus tepat 16 digit (9/16).')).toBeVisible();

    await docsTab.click();
    await expect(page.getByRole('heading', { name: '4. Dokumen Legal (MinIO Vault)' })).toBeVisible();
  });

  test('HRD side-by-side verification and recap export tabs', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('ptabc_token', 'mock-hrd-jwt');
    });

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

    await page.route('**/api/v1/reports/recap**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          periode: '2026-01',
          data: [],
          pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
        }),
      });
    });

    await page.goto('/hrd');

    await expect(page.getByRole('tab', { name: /Antrean Verifikasi/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible();
    await expect(page.locator('dd').filter({ hasText: '1371051203190004' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Perbesar pratinjau|Zoom In/i }).or(page.locator('button[aria-label*="Zoom"], button[title*="Zoom"]')).first()).toBeVisible();

    const recapTab = page.getByRole('tab', { name: /Rekap & Ekspor/i });
    await recapTab.click();
    await expect(page.getByRole('button', { name: 'Unduh XLSX' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unduh PDF' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unduh CSV' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unduh JSON' })).toBeVisible();
  });
});
