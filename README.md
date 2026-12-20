# Sub-Sistem Informasi Keluarga — PT. ABC (Modul HRIS)

Aplikasi HRIS *on-premise* untuk pengelolaan data keluarga pegawai (Kartu Keluarga, Istri, Anak), verifikasi dokumen legal berbasis MinIO, audit trail *append-only*, serta penyediaan dua dokumen data keluarga resmi untuk integrasi lintas subsistem (Kepegawaian & Penggajian).

Dokumentasi rujukan:
- [PRD.md](PRD.md) — Spesifikasi kebutuhan produk, aturan bisnis (`RB-01` s.d. `RB-05`), dan 6 *edge cases* (`EC-01` s.d. `EC-06`).
- [ARCHITECTURE.md](ARCHITECTURE.md) — Arsitektur *Modular Monolith*, skema PostgreSQL 3NF, alur verifikasi data keluarga, dan keamanan UU PDP.
- [api_contract.md](api_contract.md) — Kontrak REST API lintas subsistem dan *Read-Only SQL Views*.
- [AGENTS.md](AGENTS.md) — Konvensi pengembangan dan batasan ruang lingkup subsistem.

---

## Fitur Utama (Tahap 1)

- **Portal ESS Pegawai (`/`)**:
  - Profil induk kepegawaian (*read-only*) dan ringkasan data keluarga. Kepala keluarga otomatis menggunakan nama pegawai (tidak dapat diinput berbeda).
  - Formulir bertab responsif (*1. Kartu Keluarga*, *2. Data Istri* khusus pegawai laki-laki, *3. Data Anak*, *4. Dokumen Legal*) dengan validasi 16 digit NIK/No. KK dan golongan darah.
  - Pelaporan peristiwa perubahan status keluarga (`MENIKAH`, `LAHIR`, `CERAI`, `WAFAT`) beserta `tanggal_efektif` tanpa penghapusan data historis (*no hard delete*).
- **Portal Verifikasi & Dashboard HRD (`/hrd`)**:
  - KPI *real-time* data keluarga dan daftar pegawai baru berstatus `Pending`.
  - Tampilan verifikasi *side-by-side* (data input & cek format 16 digit vs. pratinjau dokumen terautentikasi dengan *zoom* dan unduh).
  - Dua output dokumen resmi berkop surat: **detail keluarga per pegawai** dan **data lengkap seluruh pegawai (1 baris per pegawai)**, tersedia dalam **PDF (utama), XLSX, CSV, dan JSON**.
- **Penyedia Data Keluarga (bukan mesin tunjangan)**:
  - Tidak menghitung nominal, kelayakan, prioritas, auto-promosi, atau batas usia tunjangan. Subsistem lain yang menentukan kelayakan berdasarkan data mentah yang disediakan.
  - Pegawai perempuan tidak memerlukan data suami dan otomatis menjadi kepala keluarga; pegawai laki-laki dapat memiliki data istri.
  - Peristiwa keluarga yang disetujui HRD diterapkan terjadwal pada `00:05 WIB`; audit trail mencatat perubahan status sebelum/sesudah.
- **Audit Trail, Notifikasi & Administrasi (`/admin`)**:
  - `riwayat_perubahan_keluarga` bersifat *append-only* (dijaga di aplikasi dan trigger database `trg_riwayat_append_only`).
  - Panel Admin RBAC 5 peran (`ADMIN`, `HRD`, `PEGAWAI`, `INTEGRATION`, `PIMPINAN`) dengan hashing Argon2id, pencabutan sesi (`token_version`), dan log aktivitas admin.
- **Keamanan & Kepatuhan UU PDP**:
  - Autentikasi web berbasis cookie `HttpOnly; SameSite=Strict` dengan proteksi CSRF (`X-CSRF-Token`) dan rate limiting login.
  - Bucket MinIO privat dengan *Server-Side Encryption* (`AES256`, fail-closed) dan validasi *magic bytes* (PDF/JPG/PNG maks. 5 MB).

---

## Tech Stack & Struktur Monorepo

- **Package Manager**: `pnpm` workspaces (`pnpm >= 10`, `Node.js >= 22`)
- **Frontend (`apps/web`)**: Next.js 15 (App Router, TypeScript strict), Tailwind CSS
- **Backend (`apps/api`)**: NestJS 11 (TypeScript strict), Prisma ORM, `@nestjs/schedule`, Swagger/OpenAPI
- **Shared (`packages/shared`)**: Enum domain, regex 16 digit, helper kalender WIB
- **Database & Storage**: PostgreSQL 16 (skema 3NF + *Read-Only Views* `v_master_detail_keluarga` & `v_data_keluarga_pegawai`), MinIO (S3-compatible)
- **Reverse Proxy & Ops (`infra/`)**: Nginx, skrip backup harian, dan skrip cleansing migrasi Excel

```text
subsistem-keluarga/
├── apps/
│   ├── api/                 # NestJS REST API, Prisma schema & migrations, Cron Jobs
│   └── web/                 # Next.js App Router UI (ESS, HRD/Pimpinan, Admin)
├── packages/
│   └── shared/              # Shared types, enums, constants, WIB date helpers
├── infra/
│   ├── nginx/               # Konfigurasi reverse proxy
│   └── scripts/             # backup-daily.sh & cleanse-excel-migration.ts
├── .github/workflows/ci.yml # CI quality gates
└── docker-compose.yml       # Full-stack compose (Postgres, MinIO, Migrate, API, Web, Nginx)
```

---

## Menjalankan Secara Lokal (Development)

### 1. Prasyarat
- Node.js `>= 22.0.0`
- pnpm `>= 10.0.0`
- PostgreSQL 16 dan MinIO (atau jalankan service `postgres` dan `minio` lewat Docker)

### 2. Instalasi & Konfigurasi Environment
```bash
pnpm install
cp .env.example .env
cp .env.example apps/api/.env
```

Pastikan variabel berikut terisi dengan minimal **32 karakter** pada `.env` dan `apps/api/.env`:
- `JWT_SECRET`
- `SERVICE_TOKEN_KEPEGAWAIAN`
- `SERVICE_TOKEN_PENGGAJIAN`

Upload dokumen memakai **SSE-S3 (`AES256`, fail-closed)** sehingga MinIO wajib memiliki KMS. Untuk development, `docker-compose.yml` menyediakan `MINIO_KMS_SECRET_KEY` statis (`nama:kunci-base64-32-byte`); di production ganti nilainya atau sambungkan MinIO ke KMS/KES eksternal. Jika MinIO dijalankan tanpa KMS, `putObject` ditolak dengan `NotImplemented: KMS is not configured` dan API mengembalikan 503 "Penyimpanan dokumen terenkripsi (SSE) gagal".

### 3. Build Shared, Migrasi Database & Seed Data Dummy
```bash
pnpm --filter @pt-abc/shared build
pnpm --filter @pt-abc/api prisma:generate
pnpm --filter @pt-abc/api exec prisma migrate deploy
pnpm --filter @pt-abc/api prisma:seed
```

### 4. Jalankan Server Development
```bash
pnpm dev
```
- Web App: `http://localhost:3000`
- API Server: `http://localhost:3001/api/v1`
- Swagger Docs (non-production): `http://localhost:3001/api/docs`

### Akun Demo Hasil Seed (`prisma/seed.ts`)
Seluruh akun demo menggunakan kata sandi default **`Ptabc@2026!`** *(khusus data dummy lokal, jangan gunakan di production)*:

| Username / NIP | Peran | Skenario Referensi |
| :--- | :--- | :--- |
| `admin` | `ADMIN` | Manajemen akun RBAC, kesehatan integrasi, audit sistem |
| `hrd.personalia` | `HRD` | Verifikasi *side-by-side*, data keluarga & ekspor dokumen |
| `pimpinan` | `PIMPINAN` | Dashboard eksekutif & audit (*read-only*) |
| `202104015` | `PEGAWAI` | Budi Santoso (L, 1 istri berhak, 3 anak: P1, P2, Cadangan) |
| `201902088` | `PEGAWAI` | Rina Kartika (P, Cerai Hidup, 2 anak berhak) |
| `201507102` | `PEGAWAI` | Hendra Wijaya (L, istri wafat, Anak 1 >20 th gugur, Anak 2 P1) |
| `202401009` | `PEGAWAI` | Dedi Pratama (L, Anak 1 menikah → Anak 3 Auto-Promosi ke P2) |
| `202610044` | `PEGAWAI` | Andi Saputra (L, pegawai baru `Belum Terdata` → `Pending`) |

---

## Menjalankan dengan Docker Compose

Pastikan environment variables (`JWT_SECRET`, `SERVICE_TOKEN_KEPEGAWAIAN`, `SERVICE_TOKEN_PENGGAJIAN`, kredensial Postgres & MinIO) telah diset pada file `.env`:

```bash
docker compose up -d --build
```

Urutan startup otomatis:
1. `postgres` (`5432`) & `minio` (`9000`, console `9001`)
2. `migrate` (menjalankan `prisma migrate deploy` hingga sukses)
3. `api` (`3001`), `web` (`3000`), dan `nginx` (`80`)

Untuk mengisi data dummy awal pada environment non-produksi:
```bash
docker compose exec api pnpm prisma:seed
```

---

## Quality Gates & Pengujian

```bash
# Typecheck seluruh workspace (otomatis build @pt-abc/shared)
pnpm typecheck

# Lint ESLint seluruh workspace
pnpm lint

# Unit & integration tests (tanpa membutuhkan DB aktif)
pnpm test

# Production build (shared, api, web)
pnpm build
```

### Pengujian Integrasi PostgreSQL Nyata
Untuk menjalankan skenario transaksi atomik, trigger *append-only*, dan *SQL Views* di `apps/api/test/postgres-workflow.spec.ts` terhadap PostgreSQL yang sudah dimigrasi:
```bash
RUN_PG_TESTS=true pnpm --filter @pt-abc/api test
```

### Pengujian E2E Playwright (`apps/web`)
```bash
pnpm --filter @pt-abc/web test:e2e
```

---

## Jadwal Cron Job (`Asia/Jakarta`) & Operasional

- **`00:05 WIB` setiap hari**: Menerapkan pengajuan peristiwa yang sudah disetujui HRD ketika `tanggal_efektif` tercapai.
- **`06:00 WIB` setiap hari**: Jendela jadwal sinkronisasi data induk pegawai (`pegawai_ref`).
- **Backup harian (`02:00 WIB`)**: Gunakan [infra/scripts/backup-daily.sh](infra/scripts/backup-daily.sh) untuk `pg_dump --format=custom` dan `mc mirror` bucket MinIO.
- **Migrasi Excel lama**: Gunakan [infra/scripts/cleanse-excel-migration.ts](infra/scripts/cleanse-excel-migration.ts) untuk *cleansing* Buku Induk Excel pra-produksi.
