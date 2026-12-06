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

1. **RB-01 (Tunjangan Istri)**: Hanya pegawai dengan `jenis_kelamin === 'L'` dan istri berstatus `Menikah Aktif`, `Hidup`, serta `Terverifikasi` yang boleh memiliki `berhak_tunj_istri = true`. Pegawai wanita (`'P'`) **selalu** `false`.
2. **EC-04 (Maksimal 1 Istri Aktif)**: Tidak boleh ada lebih dari satu baris `data_pasangan` dengan `berhak_tunj_istri = true` untuk `id_pegawai` yang sama. Pertahankan *partial unique index* `idx_one_eligible_wife_per_pegawai` di PostgreSQL.
3. **RB-02 & RB-03 (Kuota 2 Anak & Auto-Promotion)**:
   - Syarat anak berhak: `status_verifikasi === 'Terverifikasi'`, `status_hidup === 'Hidup'`, `status_pernikahan === 'Belum Menikah'`, dan usia $\le 20$ tahun pada tanggal evaluasi (`evaluationDate <= tanggal_lahir + 20 tahun`).
   - Maksimal 2 anak dengan `berhak_tunj_anak = true` (`urutan_prioritas` 1 dan 2), diurutkan dari `anak_ke ASC, tanggal_lahir ASC`.
   - Anak ke-3 dst. yang memenuhi syarat berstatus *Cadangan* (`berhak_tunj_anak = false`, `urutan_prioritas >= 3`) dan **wajib** otomatis naik prioritas saat slot 1 atau 2 kosong.
4. **Larangan Hard Delete**: Jangan pernah menghapus permanen (`DELETE`) baris pada `data_pasangan` atau `data_anak` saat terjadi perceraian, kematian, atau anak gugur syarat. Ubah statusnya dan arsipkan demi jejak audit.
5. **Audit Trail Atomik**: Setiap perubahan status kelayakan (baik dari persetujuan HRD maupun *Cron Job*) **wajib** dieksekusi di dalam satu `prisma.$transaction(...)` bersama penyisipan baris baru ke `riwayat_perubahan_keluarga`. Tabel audit bersifat *append-only* (dilarang `UPDATE`/`DELETE`).
6. **Validasi 16 Digit & Golongan Darah (`RB-05`)**: Validasi tepat 16 digit numerik (`^[0-9]{16}$`) untuk `no_kk`, `nik_pasangan`, dan `nik_anak` harus ditegakkan di frontend, DTO backend, dan `CHECK` constraint PostgreSQL.
7. **Keamanan Dokumen (UU PDP)**: Jangan pernah membuat bucket MinIO bersifat publik atau menyimpan URL publik permanen. Akses pratinjau scan dokumen wajib melewati endpoint NestJS terautentikasi yang memverifikasi kepemilikan/peran RBAC.

---

## 3. Batasan Ruang Lingkup (Do Not Build)

Jangan menambahkan fitur di luar ruang lingkup Tahap 1:
- Jangan membangun modul perhitungan nominal rupiah gaji atau potongan (tanggung jawab Sub-Sistem Penggajian).
- Jangan membangun CRUD master kepegawaian (tabel `pegawai_ref` hanya diperbarui melalui endpoint/job sinkronisasi).
- Jangan menambahkan integrasi API Dukcapil eksternal atau library OCR dokumen.

---

## 4. Konvensi Arsitektur & Kode

### 4.1 Backend (`apps/api` — NestJS)
- Ikuti struktur modul 7 domain: `auth`, `employee-sync`, `family`, `documents`, `eligibility`, `audit`, `reporting`.
- Pisahkan `Controller` (routing & DTO), `Service` (orkestrasi transaksi & I/O), dan **Pure Domain Functions** (khususnya di `eligibility/` untuk kalkulasi usia, prioritas anak, dan diff audit) agar logika bisnis dapat diuji tanpa ketergantungan database.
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

### Kasus Uji Wajib pada `eligibility-engine`
Setiap perubahan pada modul `eligibility` wajib menyertakan/meloloskan unit test untuk skenario berikut:
- [ ] Pegawai pria menikah aktif $\rightarrow$ `berhak_tunj_istri = true`; pegawai wanita menikah/cerai $\rightarrow$ `berhak_tunj_istri = false` (`RB-01`, `EC-02`).
- [ ] Pegawai pria istri wafat/cerai $\rightarrow$ pasangan tidak terhapus, `berhak_tunj_istri = false`, anak tetap dievaluasi (`EC-01`).
- [ ] Pegawai pria menikah kembali $\rightarrow$ pasangan lama `false`, pasangan baru `true`, maksimal 1 istri aktif (`EC-04`).
- [ ] Batas usia tepat 20 tahun (hari ulang tahun ke-20 masih `true`; ke-20 + 1 hari otomatis `false` / `AUTO_CUTOFF_20`), termasuk tanggal lahir 29 Februari (tahun kabisat).
- [ ] Pegawai dengan 3 anak: Anak 1 & 2 `Berhak`, Anak 3 `Cadangan`; saat Anak 1 menikah atau > 20 tahun, Anak 3 otomatis naik ke `Berhak` (`AUTO_PROMOSI`) dan tercatat di `riwayat_perubahan_keluarga` (`EC-03`).
- [ ] Pegawai baru dengan `status_nikah_awal = 'Belum Terdata'` tampil berstatus `Pending` (`EC-05`).
- [ ] Pembedaan `status_anak` (`Kandung`, `Tiri`, `Angkat`) dengan validasi keunikan NIK (`EC-06`).
- [ ] Eksekusi *Cron Job* bulanan bersifat **idempoten** (dijalankan 2x di hari yang sama tidak menggandakan log audit).

---

## 6. Definition of Done (DoD)

Sebuah fitur/tugas dianggap selesai hanya jika:
1. Kode mematuhi `PRD.md` dan `ARCHITECTURE.md` tanpa melanggar invarian aturan bisnis.
2. Seluruh endpoint baru memiliki RBAC Guard, validasi DTO, dan dokumentasi Swagger.
3. Unit test (dan migrasi Prisma jika ada perubahan DB) lulus 100% tanpa error lint/typecheck.
4. Tidak ada kredensial, API key, atau data kependudukan asli pegawai yang masuk ke repositori (gunakan data dummy pada `seed.ts`).
