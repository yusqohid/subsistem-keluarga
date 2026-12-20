# AGENTS.md — Panduan Pengembangan untuk AI Coding Agents
## Sub-Sistem Informasi Keluarga PT. ABC

File ini adalah panduan kerja wajib bagi seluruh AI coding agents dan pengembang yang berkontribusi pada repositori ini. Baca `PRD.md` dan `ARCHITECTURE.md` sebagai sumber kebenaran utama sebelum mengubah kode atau skema.

---

## 1. Konteks & Tech Stack Terkunci

Jangan mengganti atau menambah teknologi di luar stack yang telah disepakati tanpa persetujuan eksplisit:
- **Monorepo**: `pnpm` workspaces (`apps/web`, `apps/api`, `packages/shared`)
- **Frontend (`apps/web`)**: Next.js (App Router, TypeScript strict), Tailwind CSS, shadcn/ui
- **Backend / API Server (`apps/api`)**: NestJS (TypeScript strict), Prisma ORM, `@nestjs/schedule`, Swagger/OpenAPI
- **Database**: PostgreSQL 16 (6 tabel 3NF + `users_auth` + *Read-Only Views*)
- **Object Storage**: MinIO (S3-compatible, private bucket, SSE encryption)
- **Testing**: Jest / Vitest (unit & integration), Playwright (E2E kritis)

---

## 2. Aturan Bisnis yang Tidak Boleh Dilanggar (Non-Negotiable Invariants)

Setiap perubahan pada backend, database, atau skrip migrasi **wajib** menjaga invarian berikut:

1. **Kepala Keluarga Otomatis**: `nama_kepala_keluarga` tidak diinput dan tidak disimpan terpisah. Nilainya selalu diturunkan dari `pegawai_ref.nama_pegawai` agar tidak pernah berbeda dari nama pegawai.
2. **Pasangan Hanya untuk Pegawai Laki-laki**: Pegawai perempuan (`'P'`) otomatis menjadi kepala keluarga dan **tidak boleh** memiliki `data_pasangan` (tidak ada tunjangan suami). Pasangan yang valid hanya berstatus hubungan `Istri` untuk pegawai laki-laki (`'L'`).
3. **Bukan Mesin Tunjangan**: Subsistem ini **tidak menghitung** kelayakan tunjangan, nominal, prioritas anak, auto-promosi, auto-cutoff usia, atau status berhak/tidak berhak. Tidak boleh ada kolom `berhak_tunj_*`, `urutan_prioritas`, atau snapshot kelayakan. Subsistem lain yang menghitung kelayakan berdasarkan data mentah yang disediakan.
4. **Larangan Hard Delete**: Jangan pernah menghapus permanen (`DELETE`) baris pada `data_pasangan` atau `data_anak` saat terjadi perceraian, kematian, atau anak gugur syarat. Ubah statusnya dan arsipkan demi jejak audit.
5. **Audit Trail Atomik**: Setiap perubahan status data keluarga (persetujuan HRD maupun penerapan peristiwa terjadwal) **wajib** dieksekusi di dalam satu `prisma.$transaction(...)` bersama penyisipan baris baru ke `riwayat_perubahan_keluarga`. Tabel audit bersifat *append-only* (dilarang `UPDATE`/`DELETE`) dan mencatat `status_sebelum`/`status_sesudah`.
6. **Validasi 16 Digit & Golongan Darah (`RB-05`)**: Validasi tepat 16 digit numerik (`^[0-9]{16}$`) untuk `no_kk`, `nik_pasangan`, dan `nik_anak` harus ditegakkan di frontend, DTO backend, dan `CHECK` constraint PostgreSQL.
7. **Keamanan Dokumen (UU PDP)**: Jangan pernah membuat bucket MinIO bersifat publik atau menyimpan URL publik permanen. Akses pratinjau scan dokumen wajib melewati endpoint NestJS terautentikasi yang memverifikasi kepemilikan/peran RBAC.
8. **Dua Output Resmi**: Output subsistem hanya dua: (a) detail keluarga per pegawai, (b) data lengkap semua pegawai (1 baris per pegawai). Output utama adalah PDF berkop surat resmi; format XLSX/CSV/JSON bersifat pendukung.

## 3. Batasan Ruang Lingkup (Do Not Build)

Jangan menambahkan fitur di luar ruang lingkup Tahap 1:
- Jangan menambahkan perhitungan kelayakan tunjangan, prioritas anak, auto-promosi, auto-cutoff usia, atau nominal rupiah.
- Jangan membangun modul perhitungan nominal rupiah gaji atau potongan (tanggung jawab Sub-Sistem Penggajian).
- Jangan membangun CRUD master kepegawaian (tabel `pegawai_ref` hanya diperbarui melalui endpoint/job sinkronisasi).
- Jangan menambahkan integrasi API Dukcapil eksternal atau library OCR dokumen.

---

## 4. Konvensi Arsitektur & Kode

### 4.1 Backend (`apps/api` — NestJS)
- Ikuti struktur modul domain: `auth`, `employee-sync`, `family`, `documents`, `audit`, `reporting`.
- Pisahkan `Controller` (routing & DTO), `Service` (orkestrasi transaksi & I/O), dan pure function/helper untuk pemetaan data keluarga agar mudah diuji tanpa ketergantungan database.
- Setiap endpoint **wajib** memiliki:
  - Decorator `@UseGuards(JwtAuthGuard, RolesGuard)` dan `@Roles(...)` (kecuali `/auth/login` dan `/health`).
  - Validasi DTO menggunakan `class-validator` dengan `whitelist: true` dan `forbidNonWhitelisted: true`.
  - Decorator Swagger (`@ApiTags`, `@ApiOperation`, `@ApiResponse`).
- Jangan mengubah struktur payload endpoint `/api/v1/integration/*` atau kolom pada SQL *Read-Only Views* (`v_rekap_kelayakan_tunjangan`, `v_master_detail_keluarga`) tanpa pembaruan versi API dan konfirmasi kontrak integrasi.

### 4.2 Frontend (`apps/web` — Next.js)
- Gunakan TypeScript `strict: true`; hindari tipe `any`.
- **Jangan duplikasi logika kelayakan tunjangan di frontend** — tampilkan status (`Berhak`, `Cadangan`, `Gugur`, `Pending`) yang dikembalikan oleh API NestJS.
- Portal ESS harus *mobile-responsive* (formulir bertab: KK, Pasangan, Anak, Dokumen Legal; data induk tampil *read-only*).
- Layar verifikasi HRD harus mendukung tampilan *side-by-side* (data input & indikator validasi di kiri, pratinjau PDF/JPG dengan zoom di kanan).

### 4.3 Database (PostgreSQL & Prisma)
- Seluruh perubahan skema wajib melalui migrasi Prisma terversi (`prisma migrate dev`), bukan perubahan manual di database.
- Pertahankan custom SQL untuk *partial unique indexes*, `CHECK` constraints 16 digit, dan *Read-Only Views* di file migrasi SQL.

---

## 5. Standar Pengujian Wajib

Sebelum menyelesaikan tugas atau membuat PR, pastikan semua pemeriksaan lolos:

```bash
pnpm lint          # ESLint + Prettier di seluruh workspace
pnpm typecheck     # TypeScript strict check (web, api, shared)
pnpm test          # Unit & integration tests
```

### Kasus Uji Wajib pada Data Keluarga & Output
Setiap perubahan pada modul `family` atau `reporting` wajib menyertakan/meloloskan unit test untuk skenario berikut:
- [ ] Kepala keluarga selalu diturunkan dari `nama_pegawai` (bukan input), baik pegawai laki-laki maupun perempuan.
- [ ] Pegawai perempuan tidak dapat menambah data pasangan dan output `istri` selalu kosong.
- [ ] Persetujuan HRD memperbarui status entitas, dokumen, dan mencatat audit trail `status_sebelum`/`status_sesudah` secara atomik.
- [ ] Peristiwa keluarga yang disetujui dengan tanggal efektif masa depan baru diterapkan saat tanggalnya tercapai.
- [ ] Hanya anggota `Terverifikasi` yang masuk output; tidak ada kolom kelayakan/tunjangan di API, view, maupun PDF.
- [ ] Output detail per pegawai dan output seluruh pegawai (1 baris per pegawai) tersedia dalam PDF, XLSX, CSV, dan JSON; PDF berkop surat.
- [ ] NIK unik lintas `data_pasangan`/`data_anak`, dan `riwayat_perubahan_keluarga` menolak `UPDATE`/`DELETE`.

## 6. Definition of Done (DoD)

Sebuah fitur/tugas dianggap selesai hanya jika:
1. Kode mematuhi `PRD.md` dan `ARCHITECTURE.md` tanpa melanggar invarian aturan bisnis.
2. Seluruh endpoint baru memiliki RBAC Guard, validasi DTO, dan dokumentasi Swagger.
3. Unit test (dan migrasi Prisma jika ada perubahan DB) lulus 100% tanpa error lint/typecheck.
4. Tidak ada kredensial, API key, atau data kependudukan asli pegawai yang masuk ke repositori (gunakan data dummy pada `seed.ts`).
