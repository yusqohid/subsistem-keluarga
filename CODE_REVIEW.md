# Review Kode — Sub-Sistem Informasi Keluarga

**Untuk:** Agent Antigravity (Gemini 4 Hydrogen)
**Commit:** `2bf286f`
**Tanggal review:** 2026-12-07
**Sifat review:** audit statis + eksekusi quality gate; tidak ada perubahan kode aplikasi

---

## 1. Ringkasan Eksekutif

Fondasi domain sudah bagus: eligibility engine dipisahkan sebagai pure function, constraint 16 digit dan partial unique index ada, dokumen MinIO tidak memakai URL publik, dan UI ESS/HRD sudah responsif dengan aksesibilitas dasar yang layak.

Namun **belum siap pilot**. Empat masalah memutus alur inti verifikasi dan pelaporan:

1. Edit pasangan/anak di ESS selalu membuat baris baru.
2. Approval HRD dan evaluasi kelayakan berjalan di dua transaksi terpisah.
3. Satu approval memverifikasi **semua** draft pegawai dan menerapkan event yang pernah ditolak.
4. Filter `periode` diabaikan, sementara ekspor dipotong diam-diam di 500 baris.

**Verdict:** `CONDITIONAL FAIL` untuk UAT/pilot. Layak demo internal setelah P0 dibereskan.

---

## 2. Verifikasi yang Dijalankan

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Typecheck | `pnpm typecheck` | Lulus, 10.92s |
| Lint | `pnpm lint` | Lulus, tanpa error/warning |
| Unit/integration test | `pnpm test` | Lulus, 4 file, 19 test |
| Production build | `pnpm build` | Lulus; API + 5 route Next.js ter-build |
| Clean-checkout dependency | hapus sementara `packages/shared/dist`, lalu `tsc` API | **Gagal**: `TS2307 Cannot find module '@pt-abc/shared'` |
| Playwright E2E | tidak dijalankan | Butuh server; temuan UI di bawah berasal dari alur kode, bukan observasi browser |

Catatan: `dist` shared tidak pernah di-commit dan root `typecheck`/`test`/`dev` tidak mem-build shared terlebih dahulu. Pipeline lokal saat ini lulus karena artefak `dist` sudah ada dari build sebelumnya.

---

## 3. Temuan P0 — Blocker

| # | Temuan | Lokasi | Bukti dan dampak | Perbaikan |
|---|---|---|---|---|
| P0-1 | **Edit pasangan/anak selalu membuat data baru** | `apps/web/src/components/ess/SpouseTab.tsx:94`, `ChildrenTab.tsx:137` | `editingId` hanya dipakai untuk teks tombol; request selalu `POST /ess/spouse` atau `POST /ess/children`, padahal API menyediakan `PUT /ess/spouse/:id` dan `PUT /ess/children/:id` yang tidak pernah dipanggil. Dampak: duplikasi data, NIK bentrok, dan pengajuan koreksi tidak pernah tersimpan sebagai koreksi. Prisma `P2002` juga tidak dipetakan sehingga muncul 500, bukan 409. | Pilih method berdasarkan `editingId`: `PUT /ess/spouse/${editingId}` untuk edit, `POST` untuk create. Tambahkan test yang memastikan edit tidak menambah baris. Petakan `P2002` ke 409. |
| P0-2 | **Approval HRD tidak atomik dengan evaluasi kelayakan** | `apps/api/src/modules/family/family.service.ts:452-531` | Transaksi hanya mencakup update dokumen, status verifikasi, dan event. `evaluateEmployee()` dipanggil di baris 529 **setelah** transaksi commit, dan membuka transaksi baru. Jika evaluasi gagal, dokumen sudah `Valid` tetapi `berhak_tunj_*` dan audit belum berubah. Ini melanggar AGENTS.md invarian #5 dan ARCHITECTURE §4.1 langkah 4. | Refactor `evaluateEmployee` menjadi `evaluateEmployeeTx(tx, id, date)`; panggil di dalam transaksi approval yang sama, termasuk penulisan `riwayat_perubahan_keluarga`. Sediakan test rollback: jika evaluasi melempar error, dokumen tidak boleh berubah menjadi `Valid`. |
| P0-3 | **Satu dokumen memverifikasi semua draft dan menerapkan event yang sudah ditolak** | `family.service.ts:468-524` | `updateMany` menandai **semua** pasangan/anak berstatus Draft/Perlu Revisi milik pegawai sebagai `Terverifikasi`, bukan hanya entitas yang didukung dokumen. `pendingEvents` mencari baris audit berisi `MENUNGGU_VERIFIKASI` tanpa relasi ke dokumen; event yang ditolak tetap memenuhi filter dan akan diterapkan saat dokumen lain di-approve. Tidak ada state guard: dokumen yang sudah `Valid` bisa di-approve ulang. | Tambahkan relasi dokumen→entitas (`id_entitas_terkait`, `tipe_entitas`) atau tabel `pengajuan_verifikasi`. Approve hanya entitas yang tercakup. Jangan pakai `riwayat_perubahan_keluarga` sebagai queue event. Tambahkan status `MENUNGGU/DISETUJUI/DITOLAK` pada pengajuan, bukan menumpuk marker di tabel audit. |
| P0-4 | **Laporan periode salah dan ekspor terpotong** | `apps/api/src/modules/reporting/reporting.service.ts:37-43,135,239` | `periode` hanya diterima lalu di-echo; evaluasi selalu memakai `new Date()`. HRD memilih Oktober 2026 tetapi menerima kelayakan hari ini dengan label Oktober. `exportReport` memanggil recap dengan `limit: 500`; untuk 2.000+ pegawai (NFR-02) file ekspor kehilangan 75% data tanpa peringatan. `api_contract.md` menyatakan `periode` wajib untuk payroll-recap. | Kunci kontrak: tolak request tanpa periode valid, atau simpan snapshot bulanan (`rekap_kelayakan_snapshot`) yang dipakai untuk periode historis. Ekspor harus membaca seluruh halaman sampai `total_records` atau memakai streaming writer. Tambahkan test dengan >500 baris dan periode historis. |
| P0-5 | **Deploy fresh tidak menjalankan migrasi** | `apps/api/Dockerfile`, `docker-compose.yml:34` | Container API hanya menjalankan `node dist/main`; compose tidak memiliki service migrasi. Database baru akan kosong dan semua endpoint gagal `P2021 table does not exist`. | Tambahkan entrypoint `prisma migrate deploy` sebelum start, atau service `migrate` one-shot dengan `depends_on: condition: service_completed_successfully`. Pisahkan seed agar tidak berjalan otomatis di production. |

---

## 4. Temuan P1 — Harus Diperbaiki Sebelum UAT

| # | Temuan | Lokasi | Bukti dan dampak | Perbaikan |
|---|---|---|---|---|
| P1-1 | **Batas usia memakai tanggal UTC, bukan WIB** | `eligibility.pure.ts:87-99`, `eligibility.service.ts:85-95` | Cron berjalan 00:30 WIB = 17:30 UTC hari sebelumnya. Pada 1 November 00:30 WIB, `evaluationDate` menjadi 31 Oktober; anak yang genap 20 tahun pada 31 Oktober masih dianggap berhak. Auto-cutoff bisa tertunda hingga evaluasi berikutnya. | Normalisasi tanggal evaluasi ke kalender `Asia/Jakarta` sebelum masuk pure function, misalnya string `YYYY-MM-DD` WIB lalu `Date.UTC(y,m,d)`. Tambahkan test cron 00:30 WIB. |
| P1-2 | **Update `berhak_tunj_istri` bisa melanggar partial unique index** | `eligibility.service.ts:54-59` | Update dilakukan per baris. Jika baris yang baru eligible diproses sebelum baris lama yang masih `true`, PostgreSQL menolak `idx_one_eligible_wife_per_pegawai`. Urutan `dataPasangan` tidak dijamin dan endpoint tidak memakai `orderBy`. | Fase 1: `updateMany({ idPegawai, berhakTunjIstri: true }, { false })`. Fase 2: set satu pemenang `true`. Tentukan pemenang secara deterministik (misalnya pernikahan aktif terbaru) dan tulis test untuk transisi EC-04. |
| P1-3 | **Submit ESS bisa menjadi jalan buntu** | `family.service.ts:199-251,349-351` | `submitEss` menghitung Draft dan mengembalikan `submitted`, tetapi queue HRD hanya membaca `dokumen_pendukung.statusValidasi = 'Menunggu'`. Pasangan/anak Draft tanpa dokumen baru tidak pernah muncul di UI HRD. Demikian pula event dari `POST /ess/events` tidak masuk queue; event hanya dieksekusi saat ada dokumen yang di-approve. | Buat model pengajuan eksplisit yang mencakup entitas + dokumen + event. `submitEss` harus membuat pengajuan dan gagal jika tidak ada item yang benar-benar bisa diverifikasi. Queue HRD membaca pengajuan, bukan dokumen saja. |
| P1-4 | **`tanggal_efektif` event diabaikan** | `family.service.ts:365-450` | Approval langsung mengubah status dan evaluasi memakai waktu sekarang. Peristiwa cerai/wafat yang berlaku bulan depan sudah mencabut tunjangan hari ini. | Simpan event dengan status pending sampai `tanggal_efektif <= today`, atau masukkan tanggal efektif ke perhitungan eligibility. Jelaskan kebijakan backdate dan uji keduanya. |
| P1-5 | **Token disimpan di `localStorage`** | `apps/web/src/lib/api.ts:4,35-49` | Bertentangan dengan ARCHITECTURE §6 yang mensyaratkan HttpOnly Secure Cookie. XSS apa pun dapat mencuri token HRD/Admin. | Pindahkan sesi ke cookie `HttpOnly; Secure; SameSite=Strict` via endpoint login, tambahkan CSRF protection, dan hapus pembacaan token dari JS. |
| P1-6 | **JWT secret punya fallback dev yang diketahui** | `auth.module.ts:16`, `jwt.strategy.ts:19`, `service-token.guard.ts:75,142` | Jika `JWT_SECRET` tidak diset, aplikasi tetap hidup dengan `dev_secret_change_in_production`. Compose juga memberi default yang diketahui. Penyerang bisa memalsukan token `ADMIN`. | Fail-fast saat bootstrap jika secret tidak ada atau <32 karakter. Terapkan hal yang sama untuk `SERVICE_TOKEN_*`. |
| P1-7 | **Upload dokumen belum dibatasi di level parser dan tidak punya DTO** | `documents.controller.ts:35,42-51`, `documents.service.ts:51,66-87` | `FileInterceptor('file')` tanpa `limits.fileSize`; pengecekan 5 MB baru setelah seluruh file masuk memori. `jenis_dokumen`/`nomor_dokumen` tidak divalidasi; `id_pegawai` HRD di-`Number()` tanpa cek NaN/karyawan. SSE gagal → upload ulang tanpa enkripsi dan hanya log warning. | Set `limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES, files: 1 }`; buat DTO dengan `@IsEnum(JenisDokumen)`, `@IsNotEmpty`, `@MaxLength`; validasi target pegawai; petakan error Multer ke 413. Hapus fallback tanpa SSE—gagal tertutup dengan pesan jelas. |
| P1-8 | **Duplikasi NIK mengembalikan 500, bukan 409** | `family.service.ts:72-121`, exception filter | Constraint unik ada, tetapi `P2002` tidak ditangani. Kontrak §4 mensyaratkan 409 untuk konflik keunikan. UI hanya menampilkan "Terjadi kesalahan internal". | Tangkap `PrismaClientKnownRequestError` P2002/P2003 dan petakan ke 409/400 dengan `details.field`. |
| P1-9 | **`integration/health` terbuka tanpa autentikasi** | `reporting.controller.ts:172-177` | Endpoint di bawah `/integration/*` tidak memakai `ServiceTokenGuard`, padahal kontrak menyatakan seluruh path integration memakai service token. | Lindungi dengan `ServiceTokenGuard` + role `INTEGRATION/ADMIN`, atau pindahkan ke `/health/integration` yang memang publik. |
| P1-10 | **Tidak ada rate limit login, revocation, atau pengecekan `isActive` per request** | `auth.service.ts`, `jwt.strategy.ts` | Akun dinonaktifkan tetap bisa memakai token hingga 1 hari. Login bisa di-brute-force. | Tambahkan throttle login, `tokenVersion`/`sessionVersion` di `users_auth`, dan validasi user aktif di `JwtStrategy.validate`. |
| P1-11 | **Clean checkout tidak lolos typecheck/test** | root `package.json`, `packages/shared/package.json` | Dibuktikan: tanpa `packages/shared/dist`, API gagal resolve `@pt-abc/shared`. Root `typecheck`, `test`, dan `dev` tidak mem-build shared terlebih dahulu. | Tambahkan `pnpm --filter @pt-abc/shared build` sebagai prerequisite, atau gunakan TS project references / `exports` yang menunjuk source untuk development. Tambahkan CI yang menjalankan urutan dari clean clone. |
| P1-12 | **`family-master` default tetap mengembalikan pasangan cerai/wafat** | `reporting.service.ts:165-170` | `include_inactive=false` hanya memfilter `statusVerifikasi='Terverifikasi'`. Pasangan yang sudah cerai/wafat tetap berstatus Terverifikasi, jadi tetap muncul. Ini bertentangan dengan parameter "include inactive". | Filter juga `statusHidup='Hidup'` dan `statusPerkawinan='Menikah Aktif'` untuk mode default; terapkan aturan yang sama pada `v_master_detail_keluarga`. |

---

## 5. Temuan P2 — Perbaikan Berikutnya

| # | Temuan | Lokasi | Dampak / perbaikan |
|---|---|---|---|
| P2-1 | Status dokumen tidak konsisten | `seed.ts:317` dan lainnya memakai `Disetujui`; aplikasi memakai `Valid`; badge UI memakai `Terverifikasi` | Dokumen seed tidak dikenali badge. Satukan enum status dokumen di shared, migrasikan data seed, tambahkan CHECK constraint. |
| P2-2 | Logika kelayakan diduplikasi di frontend | `ChildrenTab.tsx:28-62` | Frontend menurunkan label "Gugur" dari status hidup/nikah. Melanggar AGENTS 4.2. Kembalikan `display_status` + `reason` dari API dan render apa adanya. |
| P2-3 | ESS tidak menampilkan status kelayakan agregat / `Pending` | `apps/web/src/app/(ess)/page.tsx`, `ess.controller.ts:44` | EC-05 meminta status Pending tampil di ESS. `/ess/profile` hanya mengembalikan data mentah; UI hanya badge per anggota. Tambahkan `status_kelayakan` pada response profile. |
| P2-4 | `Pending` berubah terlalu cepat | `eligibility.service.ts:30`, `family.service.ts:50-68` | `hasVerifiedKk` sebenarnya hanya "ada KK aktif". Menyimpan KK draft langsung mengubah status dari Pending menjadi Tidak. Kunci definisi bisnis: Pending sampai KK/data terverifikasi HRD, lalu sesuaikan query dashboard dan view. |
| P2-5 | NIK unik hanya per tabel | `schema.prisma:90,115` | NIK yang sama bisa ada di `data_pasangan` dan `data_anak`. EC-06 meminta pencegahan klaim ganda. Tambahkan validasi lintas tabel atau tabel identitas terpusat. |
| P2-6 | Status string bebas di database | `migration.sql`, kolom `status_verifikasi`, `status_perkawinan`, `status_pernikahan`, `status_validasi` | Nilai salah ketik akan lolos dan membuat baris tak pernah dievaluasi. Tambahkan CHECK constraint atau enum. |
| P2-7 | Relasi gender–hubungan tidak divalidasi | `family.dto.ts`, `family.service.ts:72-121` | Pegawai pria bisa menyimpan "Istri" dengan `jenis_kelamin=L`; pegawai wanita bisa menyimpan "Istri". Engine akan memberi false, tetapi data tetap tidak valid. Tambahkan validasi DTO/service + constraint. |
| P2-8 | Tanggal lahir/nikah masa depan diterima | `CreateChildDto` (`@IsDateString` saja) | Anak dengan tanggal lahir masa depan bisa dianggap berhak. Tambahkan `@MaxDate`/validasi bisnis. |
| P2-9 | `evaluateEmployee` menulis ulang semua baris | `eligibility.service.ts:54-66` | Cron 2.000 pegawai melakukan update tanpa perubahan. Gunakan `updateMany` hanya untuk diff, atau batch berdasarkan ID yang berubah. |
| P2-10 | Cron tidak punya lock/konkurensi | `runMonthlyEvaluation`, `evaluate-all` | Dua eksekusi paralel dapat menulis audit ganda atau memicu unique violation. Gunakan advisory lock PostgreSQL atau job queue. |
| P2-11 | `evaluate-all` sinkron di request HTTP | `hrd.controller.ts:58-70` | 2.000+ transaksi bisa melewati timeout proxy. Jadikan job asinkron dengan status progres. |
| P2-12 | Ekspor H-90 belum ada | `reporting.controller.ts` | PRD Epic 5 menyebut H-90 dapat diekspor. Tambahkan format CSV/XLSX atau pakai ulang export service. |
| P2-13 | HRD belum bisa mengoreksi data pegawai baru | tidak ada endpoint | PRD memberi HRD hak "lengkapi/koreksi data awal pegawai baru". Saat ini HRD hanya bisa upload dokumen. Tambahkan endpoint terkontrol + audit. |
| P2-14 | Admin tidak bisa melihat audit trail | `reports/audit` hanya `HRD/PIMPINAN` | PRD Admin mencakup "pantau log aktivitas". Tambahkan akses ADMIN atau halaman audit admin. |
| P2-15 | Aksi admin tidak diaudit | `admin-users.controller.ts` | Pembuatan user, reset password, dan nonaktifkan akun tidak tercatat. Tambahkan audit log admin. |
| P2-16 | "Append-only" tidak ditegakkan di database | `riwayat_perubahan_keluarga` | Aplikasi tidak melakukan UPDATE/DELETE, tetapi role aplikasi tetap punya hak. Revoke UPDATE/DELETE untuk role aplikasi, atau tambahkan trigger penolak. |
| P2-17 | UI Pimpinan sempat memanggil endpoint HRD | `hrd/page.tsx:39-49`, `SideBySideReview` | Role baru diketahui setelah dashboard dimuat; `SideBySideReview` sudah merender dan memanggil `/hrd/verifications` → 403. Tunggu role selesai dimuat sebelum render komponen verifikasi. |
| P2-18 | Batas password frontend tidak sesuai backend | `admin/page.tsx:476,575` (`minLength=6`) vs DTO `MinLength(8)` | User bisa submit 6–7 karakter lalu mendapat error server. Samakan menjadi 8. |
| P2-19 | Modal event menawarkan kombinasi tidak valid | `EventReportModal.tsx` | "Kelahiran Anak" bisa dipilih untuk PASANGAN; "Perceraian" untuk ANAK. Backend menolak dengan 400. Filter opsi berdasarkan tipe entitas. |
| P2-20 | Tidak ada notifikasi | seluruh repo | PRD Epic 3/5 mensyaratkan notifikasi persetujuan/revisi dan hasil cron. Belum ada model, endpoint, atau UI. Minimal dokumentasikan sebagai deferred dengan persetujuan produk. |
| P2-21 | `pending_new_employees` dibatasi 10 tanpa total | `family.service.ts:305-311`, dashboard UI | Label "(10)" bisa disalahartikan sebagai total. Kembalikan `total` terpisah atau hapus `take`. |
| P2-22 | `views.sql` menduplikasi SQL migrasi | `prisma/views.sql` vs `migrations/0001_init/migration.sql` | Dua sumber kebenaran; rawan drift. Simpan satu sumber dan buat script verifikasi/idempotent apply. |
| P2-23 | Enum terduplikasi | Prisma `Role/Gender` dan `@pt-abc/shared` | Dua definisi untuk nilai yang sama. Gunakan satu sumber (shared sebagai canonical) dan konversi di boundary. |
| P2-24 | Index kurang untuk query utama | `schema.prisma` | Tidak ada index `data_pasangan(id_pegawai, status_verifikasi)` dan `dokumen_pendukung(status_validasi, id_pegawai)`; NFR <3 detik belum dibuktikan. Tambahkan index dan benchmark 2.000 baris. |
| P2-25 | Error filter punya kondisi mati | `http-exception.filter.ts` | `!STATUS_ERROR_CODES[statusCode]` selalu false untuk status yang dipetakan, sehingga `body.error` kustom tidak pernah dipakai. Rapikan atau hapus. |
| P2-26 | Nilai `h90`/audit memakai tanggal UTC di UI | `formatDateId` | Timestamp audit ditampilkan sebagai tanggal lokal tanpa zona eksplisit. Tampilkan waktu WIB dan zona. |
| P2-27 | Tidak ada CI | repo | Quality gate hanya dijalankan manual. Tambahkan workflow `install → build shared → lint → typecheck → test → build`. |
| P2-28 | Swagger terbuka | `main.ts` | `/api/docs` tanpa guard. Batasi di reverse proxy atau nonaktifkan di production. |

---

## 6. Matriks Kesesuaian Requirement

| Requirement | Status | Catatan |
|---|---|---|
| RB-01 tunjangan istri | ✅ Lulus | Pure function + test pria/wanita; data gender–hubungan belum divalidasi (P2-7) |
| EC-04 maksimal 1 istri berhak | ⚠️ Sebagian | Partial unique index ada; urutan update bisa melanggar index (P1-2) |
| RB-02/RB-03 kuota 2 anak + promosi | ✅ Lulus | Test 3 anak dan auto-promosi lulus |
| Batas usia 20 tahun & 29 Februari | ✅ Lulus | Test hari-H dan H+1 lulus; tanggal evaluasi WIB masih salah (P1-1) |
| EC-01 istri wafat/cerai | ✅ Lulus | Data tidak dihapus, anak tetap dievaluasi; jalur approval punya masalah atomik (P0-2) |
| EC-02 pegawai wanita | ✅ Lulus | `berhak_tunj_istri=false`; anak tetap dievaluasi |
| EC-05 pegawai baru Pending | ❌ Gagal | Pending hilang setelah KK draft disimpan; ESS tidak menampilkan status agregat |
| EC-06 kandung/tiri/angkat + NIK unik | ⚠️ Sebagian | Tipe anak ada dan NIK unik per tabel; tidak lintas tabel, dokumen tidak terhubung ke entitas |
| Audit trail atomik | ❌ Gagal | Evaluasi di luar transaksi approval (P0-2); queue event disimpan di tabel audit (P0-3) |
| Larangan hard delete | ✅ Lulus | Tidak ada DELETE pada data keluarga; FK `RESTRICT` |
| Validasi 16 digit | ✅ Lulus | Frontend, DTO, dan CHECK constraint |
| Keamanan dokumen UU PDP | ⚠️ Sebagian | Objek privat + preview terautentikasi + magic bytes; localStorage, upload tanpa limit parser, SSE fallback |
| RBAC ketat | ⚠️ Sebagian | Guard per endpoint; token nonaktif masih berlaku, integration health terbuka, Pimpinan memicu 403 |
| Cron idempoten | ⚠️ Sebagian | Idempoten sequential terbukti; konkurensi belum aman |
| Side-by-side HRD | ✅ Lulus | Layout, zoom, unduh, approve/reject tersedia |
| Filter periode/divisi/NIP + ekspor | ❌ Gagal | Periode diabaikan; ekspor dibatasi 500 baris |
| Notifikasi | ❌ Tidak ada | Belum diimplementasikan |
| Performa 2.000+ | ❓ Belum terbukti | Tidak ada benchmark; index utama kurang |

---

## 7. Urutan Perbaikan yang Disarankan

1. **P0-2 + P0-3 (satu paket):** desain ulang alur approval. Tambahkan migrasi untuk relasi dokumen↔entitas/pengajuan, pindahkan event keluar dari tabel audit, dan jadikan approval + evaluasi satu transaksi. Acceptance: test rollback, approve hanya entitas terkait, reject lalu approve dokumen lain tidak menerapkan event yang ditolak.
2. **P0-1:** perbaiki method `PUT` di dua tab ESS dan petakan konflik NIK ke 409. Acceptance: test edit tidak menambah baris.
3. **P0-4:** tegakkan `periode` dan ekspor penuh. Acceptance: test 501+ baris, periode historis tidak memakai data hari ini.
4. **P0-5 + P1-11:** entrypoint migrasi dan build shared di clean checkout. Acceptance: `docker compose up` pada volume kosong langsung sehat; CI dari clone bersih lulus.
5. **P1-1, P1-2, P1-3, P1-4:** perbaiki kalender WIB, two-phase update, model pengajuan, dan tanggal efektif. Acceptance: test cron 00:30 WIB, transisi EC-04, dan submit tanpa dokumen ditolak dengan pesan jelas.
6. **P1-5..P1-10:** hardening keamanan dan kontrak error. Acceptance: token tidak bisa dibaca JS, secret wajib, login throttle, upload 413, duplicate NIK 409, integration health 401.
7. **P2:** konsistensi status, index, CI, notifikasi, dan duplikasi logika frontend.

---

## 8. Catatan untuk Agent

- Jangan menambah logika kelayakan baru di frontend. API harus mengembalikan status tampilan (`Berhak`, `Cadangan`, `Gugur`, `Pending`) beserta alasan, dan UI hanya merender.
- Setiap perubahan skema baru wajib lewat `prisma migrate dev`, termasuk partial index/CHECK yang sudah ada; jangan edit database manual.
- Untuk setiap P0/P1, sertakan test yang gagal sebelum fix. Test mock Prisma saat ini tidak akan menangkap pelanggaran unique index, atomicity, atau queue—tambahkan test dengan PostgreSQL nyata (Testcontainers) untuk alur approval dan migrasi.
- Perbarui `api_contract.md` hanya jika kontrak berubah; jika `periode` dijadikan wajib, dokumentasikan error 400/422 dan contohnya.
- Jangan mengklaim "selesai" hanya karena `pnpm test` hijau: 19 test saat ini tidak menyentuh DB, alur approval, queue, maupun UI edit.
