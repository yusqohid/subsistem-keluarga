# Technical Architecture Document (ARCHITECTURE.md)
## Sub-Sistem Informasi Keluarga — PT. ABC

Dokumen ini mendefinisikan arsitektur teknis, pemilihan *tech stack*, skema basis data fisik (3NF), desain modul backend, kontrak integrasi API, dan standar keamanan untuk pengembangan **Sub-Sistem Informasi Keluarga PT. ABC** pada infrastruktur internal (*on-premise*) perusahaan.

---

## 1. Gambaran Arsitektur & Tech Stack Terkunci

Sistem menggunakan pola **Modular Monolith di dalam Three-Tier Architecture** (mengacu pada Gambar 14 laporan rancangan). Seluruh komponen dijalankan secara *self-hosted* pada server internal PT. ABC untuk menjamin kedaulatan data kependudukan sesuai **UU PDP No. 27/2022**.

| Lapisan | Teknologi | Peran Utama |
| :--- | :--- | :--- |
| **Reverse Proxy / TLS** | Nginx | Terminasi HTTPS/TLS, routing `/api/*` ke NestJS dan `/*` ke Next.js, *rate limiting*. |
| **Presentation Layer** | **Next.js (App Router, TypeScript)** + Tailwind CSS + shadcn/ui | Portal ESS Pegawai (*mobile-responsive*), Dashboard & *Side-by-Side Review* HRD, Dashboard Pimpinan. |
| **Application Layer (API Server)** | **NestJS (Node.js, TypeScript)** | REST API Server, seluruh logika bisnis (`RB-01` s.d. `RB-05`), RBAC Guards, *Cron Job* (`@nestjs/schedule`), OpenAPI/Swagger, ekspor PDF/Excel/CSV. |
| **ORM & Data Access** | Prisma ORM + Raw SQL Migrations | Akses tabel 3NF secara *type-safe*, transaksi atomik (`$transaction`), serta pengelolaan *Read-Only SQL Views* & *partial indexes*. |
| **Database Layer** | **PostgreSQL 16** | Penyimpanan 6 tabel ternormalisasi 3NF + tabel autentikasi RBAC + *Read-Only Views* untuk integrasi lintas subsistem. |
| **Document Object Storage** | **MinIO** (S3-Compatible, On-Premise) | Penyimpanan terenkripsi (*encryption at rest*) untuk scan KK, Buku Nikah, Akta Lahir, Akta Cerai, Akta Kematian. |
| **Containerization & Backup** | Docker + Docker Compose + Cron Backup | Isolasi layanan dan pencadangan harian otomatis (`pg_dump` + `mc mirror` MinIO). |

### Diagram Arsitektur Three-Tier

```mermaid
flowchart TB
    subgraph Clients["Pengguna & Konsumen Data"]
        U1["Pegawai (ESS Web/Mobile)"]
        U2["Personalia / HRD (Web Desktop)"]
        U3["Sub-Sistem Penggajian & Subsistem Lain"]
        U4["Sub-Sistem Kepegawaian (Sumber Induk)"]
    end

    NGX["Nginx Reverse Proxy (HTTPS / TLS)"]

    subgraph L1["1. Presentation Layer"]
        WEB["Next.js Web App (ESS & Portal HRD)"]
        GW["NestJS REST API & OpenAPI Gateway"]
    end

    subgraph L2["2. Application Layer — NestJS Modular Monolith"]
        M1["auth-rbac (JWT & 5 Roles)"]
        M2["employee-sync (Sync pegawai_ref)"]
        M3["family-master (KK, Pasangan, Anak)"]
        M4["document-vault (Validasi & Stream Scan)"]
        M5["eligibility-engine (RB-01..05, 6 Edge Cases, Cron Job)"]
        M6["audit-notification (Audit Log & H-90)"]
        M7["reporting-integration (Export & Read-Only API)"]
    end

    subgraph L3["3. Database & Storage Layer (On-Premise PT. ABC)"]
        PG[("PostgreSQL 16 (6 Tabel 3NF + Read-Only Views)")]
        MINIO[("MinIO Object Storage (Encrypted Scan Docs)")]
        BKP["Automated Daily Backup (pg_dump + MinIO Sync)"]
    end

    U1 --> NGX
    U2 --> NGX
    U3 --> NGX
    U4 --> NGX
    NGX --> WEB
    NGX --> GW
    WEB -->|"HTTPS JSON (Auth Cookie/Bearer)"| GW

    GW --> M1
    GW --> M2
    GW --> M3
    GW --> M4
    GW --> M5
    GW --> M6
    GW --> M7

    M2 --> PG
    M3 --> PG
    M5 --> PG
    M6 --> PG
    M7 --> PG
    M4 --> MINIO
    M4 --> PG

    PG --> BKP
    MINIO --> BKP
```

---

## 2. Struktur Monorepo & Pemisahan Tanggung Jawab

Menggunakan **pnpm workspaces** agar tipe data dan skema validasi dapat dipakai bersama antara Next.js dan NestJS:

```text
subsistem-keluarga-pt-abc/
├── apps/
│   ├── web/                        # Next.js (Presentation Layer — UI saja)
│   │   ├── src/app/
│   │   │   ├── (auth)/login/       # Halaman Login RBAC
│   │   │   ├── (ess)/              # Portal ESS Pegawai (KK, Pasangan, Anak, Peristiwa)
│   │   │   ├── (hrd)/              # Dashboard HRD, Antrean Side-by-Side, H-90, Rekap
│   │   │   └── (admin)/            # Manajemen Akun RBAC & Konfigurasi Cron
│   │   └── src/components/         # Komponen UI (shadcn/ui, PDF/Image Viewer)
│   └── api/                        # NestJS (Application Layer — Server API & Cron)
│       ├── prisma/                 # schema.prisma, migrations/, views.sql, seed.ts
│       └── src/modules/
│           ├── auth/               # Login, JWT, Argon2id, RolesGuard
│           ├── employee-sync/      # Sinkronisasi pegawai_ref & deteksi Pending
│           ├── family/             # CRUD KK, Pasangan, Anak, Pelaporan Peristiwa
│           ├── documents/          # Upload MinIO, cek MIME/magic bytes, auth stream
│           ├── eligibility/        # Pure domain engine (RB-01..05) + Cron Job
│           ├── audit/              # Append-only riwayat_perubahan_keluarga + notifikasi
│           └── reporting/          # Export PDF/Excel/CSV/JSON + Integration API
├── packages/
│   └── shared/                     # Shared TypeScript types, enum status, regex 16 digit
├── infra/
│   ├── nginx/                      # Konfigurasi reverse proxy & TLS
│   └── scripts/                    # Skrip backup harian & migrasi cleansing Excel
├── docker-compose.yml
├── PRD.md
├── ARCHITECTURE.md
└── AGENTS.md
```

**Prinsip Pemisahan Next.js vs. NestJS:**
- **Next.js (`apps/web`)** hanya bertugas merender UI, mengelola state tampilan/formulir, dan memanggil API NestJS. Next.js **tidak mengakses PostgreSQL atau MinIO secara langsung** dan **tidak menghitung kelayakan tunjangan**.
- **NestJS (`apps/api`)** adalah satu-satunya *server API* yang terhubung ke PostgreSQL dan MinIO, menegakkan otorisasi RBAC, mengeksekusi aturan bisnis & *Cron Job*, serta melayani API lintas subsistem.

---

## 3. Desain Basis Data Fisik (PostgreSQL 16 — 3NF)

Skema mengimplementasikan 6 tabel utama dari Gambar 13 laporan rancangan ditambah 1 tabel `users_auth` untuk data store `D6` (Akun & Hak Akses RBAC).

### 3.1 Skrip DDL Inti (PostgreSQL)

```sql
-- Enum Types
CREATE TYPE gender_enum AS ENUM ('L', 'P');
CREATE TYPE gol_darah_enum AS ENUM ('A', 'B', 'AB', 'O');
CREATE TYPE hubungan_pasangan_enum AS ENUM ('Istri', 'Suami');
CREATE TYPE status_hidup_enum AS ENUM ('Hidup', 'Wafat');
CREATE TYPE status_anak_enum AS ENUM ('Kandung', 'Tiri', 'Angkat');
CREATE TYPE role_enum AS ENUM ('ADMIN', 'HRD', 'PEGAWAI', 'INTEGRATION', 'PIMPINAN');

-- 1. Referensi Induk Pegawai (Sinkronisasi dari Sub-Sistem Kepegawaian)
CREATE TABLE pegawai_ref (
    id_pegawai          SERIAL PRIMARY KEY,
    nip                 VARCHAR(20) NOT NULL UNIQUE,
    nama_pegawai        VARCHAR(100) NOT NULL,
    jenis_kelamin       gender_enum NOT NULL,
    divisi              VARCHAR(50) NOT NULL,
    jabatan             VARCHAR(50) NOT NULL,
    status_kepegawaian  VARCHAR(20) NOT NULL,
    tanggal_masuk       DATE NOT NULL,
    status_nikah_awal   VARCHAR(20) NOT NULL, -- 'Menikah' | 'Belum Menikah' | 'Cerai Hidup' | 'Cerai Mati' | 'Belum Terdata'
    synced_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Kartu Keluarga
CREATE TABLE kartu_keluarga (
    id_kk                SERIAL PRIMARY KEY,
    id_pegawai           INT NOT NULL REFERENCES pegawai_ref(id_pegawai) ON DELETE RESTRICT,
    no_kk                CHAR(16) NOT NULL CHECK (no_kk ~ '^[0-9]{16}$'),
    nama_kepala_keluarga VARCHAR(100) NOT NULL,
    alamat_kk            VARCHAR(180) NOT NULL,
    kelurahan_kecamatan  VARCHAR(100) NOT NULL,
    kota_provinsi        VARCHAR(100) NOT NULL,
    tanggal_terbit_kk    DATE NOT NULL,
    status_aktif         BOOLEAN NOT NULL DEFAULT TRUE
);
-- Maksimal 1 KK aktif per pegawai
CREATE UNIQUE INDEX idx_one_active_kk_per_pegawai
    ON kartu_keluarga (id_pegawai) WHERE status_aktif = TRUE;

-- 3. Data Pasangan (Aktif & Historis — dilarang hard delete)
CREATE TABLE data_pasangan (
    id_pasangan          SERIAL PRIMARY KEY,
    id_pegawai           INT NOT NULL REFERENCES pegawai_ref(id_pegawai) ON DELETE RESTRICT,
    id_kk                INT NOT NULL REFERENCES kartu_keluarga(id_kk) ON DELETE RESTRICT,
    nik_pasangan         CHAR(16) NOT NULL UNIQUE CHECK (nik_pasangan ~ '^[0-9]{16}$'),
    nama_lengkap         VARCHAR(100) NOT NULL,
    jenis_kelamin        gender_enum NOT NULL,
    tempat_tanggal_lahir VARCHAR(80) NOT NULL,
    golongan_darah       gol_darah_enum NOT NULL,
    pekerjaan            VARCHAR(60),
    status_hubungan      hubungan_pasangan_enum NOT NULL,
    no_buku_nikah        VARCHAR(40) NOT NULL,
    tanggal_menikah      DATE NOT NULL,
    status_perkawinan    VARCHAR(20) NOT NULL, -- 'Menikah Aktif' | 'Cerai Hidup' | 'Cerai Mati'
    tanggal_berakhir     DATE,
    status_hidup         status_hidup_enum NOT NULL DEFAULT 'Hidup',
    berhak_tunj_istri    BOOLEAN NOT NULL DEFAULT FALSE,
    status_verifikasi    VARCHAR(20) NOT NULL DEFAULT 'Draft' -- 'Draft' | 'Perlu Revisi' | 'Terverifikasi' | 'Diarsipkan'
);
-- Kunci EC-04: Maksimal hanya 1 istri aktif berhak tunjangan per pegawai
CREATE UNIQUE INDEX idx_one_eligible_wife_per_pegawai
    ON data_pasangan (id_pegawai) WHERE berhak_tunj_istri = TRUE;

-- 4. Data Anak (Aktif, Cadangan & Historis — dilarang hard delete)
CREATE TABLE data_anak (
    id_anak              SERIAL PRIMARY KEY,
    id_pegawai           INT NOT NULL REFERENCES pegawai_ref(id_pegawai) ON DELETE RESTRICT,
    id_kk                INT NOT NULL REFERENCES kartu_keluarga(id_kk) ON DELETE RESTRICT,
    nik_anak             CHAR(16) NOT NULL UNIQUE CHECK (nik_anak ~ '^[0-9]{16}$'),
    nama_lengkap         VARCHAR(100) NOT NULL,
    jenis_kelamin        gender_enum NOT NULL,
    anak_ke              SMALLINT NOT NULL CHECK (anak_ke > 0),
    tempat_lahir         VARCHAR(60) NOT NULL,
    tanggal_lahir        DATE NOT NULL, -- dipisah agar perhitungan usia presisi di SQL & Engine
    golongan_darah       gol_darah_enum NOT NULL,
    status_anak          status_anak_enum NOT NULL,
    no_akta_lahir        VARCHAR(40) NOT NULL,
    status_pernikahan    VARCHAR(20) NOT NULL DEFAULT 'Belum Menikah', -- 'Belum Menikah' | 'Menikah'
    status_pendidikan    VARCHAR(40),
    status_hidup         status_hidup_enum NOT NULL DEFAULT 'Hidup',
    berhak_tunj_anak     BOOLEAN NOT NULL DEFAULT FALSE,
    urutan_prioritas     SMALLINT, -- 1, 2 (Berhak); 3+ (Cadangan); NULL (Gugur/Draft)
    status_verifikasi    VARCHAR(20) NOT NULL DEFAULT 'Draft'
);
CREATE INDEX idx_data_anak_eval ON data_anak (id_pegawai, status_verifikasi, status_hidup, status_pernikahan, tanggal_lahir);

-- 5. Dokumen Pendukung (Metadata ke MinIO)
CREATE TABLE dokumen_pendukung (
    id_dokumen        SERIAL PRIMARY KEY,
    id_pegawai        INT NOT NULL REFERENCES pegawai_ref(id_pegawai) ON DELETE RESTRICT,
    jenis_dokumen     VARCHAR(30) NOT NULL, -- 'KK' | 'BUKU_NIKAH' | 'AKTA_LAHIR' | 'AKTA_CERAI' | 'AKTA_KEMATIAN' | 'AKTA_ANGKAT'
    nomor_dokumen     VARCHAR(50) NOT NULL,
    tanggal_dokumen   DATE,
    path_file         VARCHAR(255) NOT NULL, -- object key di MinIO (bukan URL publik)
    mime_type         VARCHAR(50) NOT NULL,
    tanggal_unggah    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status_validasi   VARCHAR(20) NOT NULL DEFAULT 'Menunggu', -- 'Menunggu' | 'Valid' | 'Revisi'
    catatan_revisi    TEXT,
    diverifikasi_oleh VARCHAR(50),
    tanggal_verifikasi TIMESTAMPTZ
);

-- 6. Riwayat Perubahan Keluarga (Append-Only Audit Trail)
CREATE TABLE riwayat_perubahan_keluarga (
    id_riwayat        SERIAL PRIMARY KEY,
    id_pegawai        INT NOT NULL REFERENCES pegawai_ref(id_pegawai) ON DELETE RESTRICT,
    tipe_entitas      VARCHAR(20) NOT NULL, -- 'PASANGAN' | 'ANAK' | 'KK' | 'PEGAWAI'
    id_entitas_terkait INT NOT NULL,
    jenis_peristiwa   VARCHAR(40) NOT NULL, -- 'MENIKAH' | 'LAHIR' | 'CERAI' | 'WAFAT' | 'AUTO_CUTOFF_20' | 'AUTO_PROMOSI' | 'VERIFIKASI'
    tanggal_efektif   DATE NOT NULL,
    tunjangan_sebelum VARCHAR(40) NOT NULL,
    tunjangan_sesudah VARCHAR(40) NOT NULL,
    keterangan        TEXT,
    waktu_catat       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_riwayat_pegawai_waktu ON riwayat_perubahan_keluarga (id_pegawai, waktu_catat DESC);

-- 7. Akun & Hak Akses RBAC (Data Store D6)
CREATE TABLE users_auth (
    id_user       SERIAL PRIMARY KEY,
    id_pegawai    INT UNIQUE REFERENCES pegawai_ref(id_pegawai) ON DELETE SET NULL,
    username      VARCHAR(50) NOT NULL UNIQUE, -- NIP untuk pegawai
    password_hash VARCHAR(255) NOT NULL,       -- Argon2id
    role          role_enum NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3.2 Read-Only Views untuk Integrasi Lintas Subsistem
PostgreSQL menyediakan dua *view* khusus yang diakses melalui role DB *read-only* (`ro_integration`) dan endpoint NestJS:
1. `v_rekap_kelayakan_tunjangan`: Agregasi per pegawai berisi `nip`, `nama_pegawai`, `jenis_kelamin`, `divisi`, `status_tunj_istri` (`Ya`/`Tidak`/`Pending`), `jumlah_anak_total`, `jumlah_anak_berhak` (maks 2), daftar nomor `anak_ke` yang berhak, ringkasan golongan darah keluarga, dan catatan kelayakan sistem.
2. `v_master_detail_keluarga`: Daftar datar (*flattened*) seluruh anggota keluarga terverifikasi (pasangan & anak) beserta NIK, No. KK, hubungan, tanggal lahir, golongan darah, dan status hidup.

---

## 4. Desain Eligibility Engine & Cron Job

Seluruh logika kelayakan dipusatkan di modul `apps/api/src/modules/eligibility/` dalam bentuk fungsi murni (*pure domain service*) agar deterministik dan mudah diuji otomatis.

### 4.1 Algoritma Evaluasi per Pegawai (Atomik dalam 1 Transaksi DB)
1. **Cek Pegawai Baru (`RB-04`)**: Jika `status_nikah_awal = 'Belum Terdata'` dan belum ada entri `kartu_keluarga`/`data_pasangan` terverifikasi, tandai status rekap `Pending`.
2. **Evaluasi Tunjangan Istri (`RB-01`, `EC-01`, `EC-02`, `EC-04`)**:
   - Jika `pegawai_ref.jenis_kelamin = 'P'`, pastikan seluruh `berhak_tunj_istri = FALSE`.
   - Jika `jenis_kelamin = 'L'`, hanya pasangan dengan `status_verifikasi = 'Terverifikasi'`, `status_hubungan = 'Istri'`, `status_perkawinan = 'Menikah Aktif'`, dan `status_hidup = 'Hidup'` yang mendapat `berhak_tunj_istri = TRUE` (maksimal 1 baris, dikunci *partial unique index*).
3. **Evaluasi Usia & Kuota 2 Anak (`RB-02`, `RB-03`, `EC-03`)**:
   - Hitung usia anak tepat pada tanggal evaluasi (`evaluationDate`): anak gugur syarat jika `evaluationDate > tanggal_lahir + INTERVAL '20 years'` (melewati ulang tahun ke-20), atau `status_pernikahan = 'Menikah'`, atau `status_hidup = 'Wafat'`.
   - Ambil seluruh anak dengan `status_verifikasi = 'Terverifikasi'` yang memenuhi syarat, urutkan berdasarkan `anak_ke ASC, tanggal_lahir ASC`.
   - Tetapkan 2 anak pertama sebagai `berhak_tunj_anak = TRUE` dengan `urutan_prioritas = 1` dan `2`.
   - Tetapkan anak memenuhi syarat berikutnya (ke-3 dst.) sebagai `berhak_tunj_anak = FALSE` dengan `urutan_prioritas = 3, 4, ...` (*Cadangan*).
   - Tetapkan anak yang gugur syarat sebagai `berhak_tunj_anak = FALSE`, `urutan_prioritas = NULL`.
4. **Pencatatan Audit Otomatis (`FR-06`)**: Bandingkan status sebelum dan sesudah evaluasi. Setiap perubahan (`AUTO_CUTOFF_20`, `AUTO_PROMOSI`, `CERAI`, `WAFAT`) langsung ditulis ke `riwayat_perubahan_keluarga` dalam transaksi yang sama.

### 4.2 Penjadwalan Cron Job (`@nestjs/schedule`)
- **Sinkronisasi Induk Pegawai**: Setiap hari pukul `06:00 WIB` (`0 6 * * *`) menarik data `pegawai_ref` dari Sub-Sistem Kepegawaian.
- **Evaluasi Kelayakan Bulanan**: Setiap tanggal 1 pukul `00:30 WIB` (`30 0 1 * *`) + pemicu manual HRD sebelum cut-off penggajian; menjalankan evaluasi untuk seluruh pegawai aktif.
- **Peringatan Dini H-90**: Setiap hari pukul `07:00 WIB` (`0 7 * * *`) mendeteksi anak aktif yang akan mencapai usia 20 tahun dalam rentang 1–90 hari ke depan dan memperbarui panel *Early Warning* HRD.
- **Evaluasi Real-Time (Event-Driven)**: Dipicu langsung setiap kali HRD menekan tombol **Setujui & Verifikasi** pada pengajuan perubahan status.

---

## 5. Kontrak REST API Utama (NestJS — `/api/v1`)

Dokumentasi interaktif otomatis tersedia di `/api/docs` (OpenAPI 3.0 / Swagger, dibatasi jaringan internal).

| Kelompok | Method & Endpoint | Peran Diizinkan | Fungsi |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | Publik / Auth | Autentikasi & deteksi peran RBAC |
| **ESS Pegawai** | `GET /api/v1/ess/profile` | `PEGAWAI` | Profil induk *read-only* + KK, Pasangan, Anak, status tunjangan |
| **ESS Pegawai** | `PUT /api/v1/ess/kk`, `POST /api/v1/ess/spouse`, `POST /api/v1/ess/children`, `POST /api/v1/ess/events` | `PEGAWAI` | Simpan draft / ajukan perubahan & pelaporan peristiwa |
| **Dokumen** | `POST /api/v1/documents/upload` | `PEGAWAI`, `HRD` | Unggah scan PDF/JPG terenkripsi ke MinIO |
| **Dokumen** | `GET /api/v1/documents/:id/preview` | `PEGAWAI` (milik sendiri), `HRD` | *Authenticated stream* untuk tampilan *side-by-side* |
| **HRD** | `GET /api/v1/hrd/dashboard` | `HRD`, `PIMPINAN` | KPI ringkasan, daftar *Early Warning* H-90, pegawai baru *Pending* |
| **HRD** | `GET /api/v1/hrd/verifications`, `POST /api/v1/hrd/verifications/:id/approve`, `POST /api/v1/hrd/verifications/:id/reject` | `HRD` | Antrean & keputusan verifikasi dokumen |
| **Reporting** | `GET /api/v1/reports/recap`, `GET /api/v1/reports/export?format=xlsx\|pdf\|csv\|json`, `GET /api/v1/reports/audit` | `HRD`, `PIMPINAN` | Filter rekap, ekspor laporan, log audit |
| **Integrasi** | `POST /api/v1/integration/employees/sync` | `INTEGRATION`, `ADMIN` | Sinkronisasi masuk `pegawai_ref` dari Sub-Sistem Kepegawaian |
| **Integrasi** | `GET /api/v1/integration/payroll-recap`, `GET /api/v1/integration/family-master` | `INTEGRATION` | Penarikan rekap kelayakan & master detail keluarga oleh Penggajian & subsistem lain |

---

## 6. Keamanan, Kepatuhan UU PDP & Operasional

- **Keamanan Data Pribadi (UU PDP No. 27/2022)**:
  - Seluruh NIK, No. KK, dan pindaian dokumen disimpan hanya di server internal PT. ABC.
  - Bucket MinIO bersifat **private** dengan *Server-Side Encryption (SSE)*; pratinjau dokumen melewati validasi kepemilikan/peran di NestJS.
  - Unggahan file divalidasi menggunakan *magic bytes* (hanya PDF/JPG/PNG, maks 5 MB) dan diberi nama *UUID* acak di storage.
- **Autentikasi & Otorisasi**:
  - Password di-hash dengan **Argon2id**.
  - Token JWT berumur pendek (*HttpOnly Secure Cookie* untuk web, *API Key / Service Token* terpisah untuk endpoint `/integration/*`).
  - Setiap controller NestJS wajib dilindungi `JwtAuthGuard` + `RolesGuard`.
- **Backup & Pemulihan Bencana (DRP)**:
  - Backup harian otomatis pukul `02:00 WIB`: `pg_dump --format=custom` untuk PostgreSQL dan `mc mirror` untuk bucket MinIO, disimpan ke storage backup terpisah dengan retensi minimal 30 hari.
