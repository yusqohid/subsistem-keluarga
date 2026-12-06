# Product Requirements Document (PRD)
## Sub-Sistem Informasi Keluarga — PT. ABC

| Atribut | Keterangan |
| :--- | :--- |
| **Nama Produk** | Sub-Sistem Informasi Keluarga PT. ABC (Modul HRIS) |
| **Versi Dokumen** | 1.0 (Baseline Pengembangan Tahap 1) |
| **Referensi Utama** | Laporan Analisis dan Pengembangan Proyek Sub-Sistem Keluarga PT. ABC (v2, 2026) |
| **Target Pengguna** | ~2.000+ Pegawai PT. ABC (6 Divisi), Staf Personalia/HRD, Sub-Sistem Penggajian, Subsistem Internal Lain, Pimpinan, Admin Sistem |
| **Tech Stack Terkunci** | Next.js (TypeScript) + NestJS (API Server) + PostgreSQL 16 + MinIO (On-Premise) |
| **Target Waktu Rilis** | 4–6 Bulan (Metodologi Agile / Iteratif Terstruktur) |

---

## 1. Latar Belakang & Tujuan Produk

PT. ABC mengelola lebih dari 2.000 pegawai dengan estimasi 4.000+ anak di enam divisi (SDM, Produksi, Logistik, Keuangan, Pemasaran, Transportasi). Sistem lama berbasis formulir kertas dan Microsoft Excel menimbulkan kebocoran dana tunjangan (anak berusia > 20 tahun atau sudah menikah terlewat dicabut haknya), keterlambatan pemutakhiran data perubahan status keluarga, serta ketidaktersediaan data terstandar lintas subsistem.

### Tujuan Produk
1. **Digitalisasi Hulu–Hilir (OBJ-01)**: Menyediakan portal mandiri pegawai (*Employee Self Service / ESS*) untuk pembaruan data KK, Pasangan, dan Anak beserta unggahan scan dokumen legal yang diverifikasi HRD tanpa ketik ulang.
2. **Otomasi Kelayakan Tunjangan (OBJ-02)**: Menghitung usia anak secara otomatis, menjalankan *auto-flagging* saat anak melewati batas usia 20 tahun/menikah/wafat, serta menjalankan *auto-promotion* kuota maksimal 2 anak secara akurat.
3. **Single Source of Truth Lintas Subsistem (OBJ-03)**: Menyediakan data rekap kelayakan tunjangan dan master detail keluarga terverifikasi (termasuk golongan darah dan nomor dokumen legal) melalui Web, ekspor file, REST API, dan *Read-Only Database View* yang patuh terhadap UU Ketenagakerjaan No. 13/2003 dan UU PDP No. 27/2022.

### Indikator Keberhasilan (KPI)
- **Akurasi Auto-Flagging & Auto-Promotion**: 100% sesuai aturan bisnis (`RB-01` s.d. `RB-05`) dan 6 *edge cases*.
- **Zero Salah Bayar Batas Usia**: 0 anak berusia > 20 tahun atau berstatus menikah yang masih lolos sebagai penerima tunjangan aktif.
- **Kecepatan Verifikasi HRD**: Waktu rata-rata verifikasi dokumen < 2 hari kerja.
- **Performa Sistem**: Pencarian dan pemuatan rekap 2.000+ pegawai < 3 detik pada jaringan intranet/internet stabil.

---

## 2. Ruang Lingkup Produk

### 2.1 Dalam Lingkup (In-Scope Tahap 1)
- Sinkronisasi rekap data induk pegawai (`pegawai_ref`) dari Sub-Sistem Kepegawaian dan deteksi otomatis pegawai baru tanpa data pernikahan (`Pending`).
- Pengelolaan terpisah untuk **Kartu Keluarga**, **Data Pasangan**, dan **Data Anak** lengkap dengan NIK (16 digit), No. KK (16 digit), golongan darah, nomor dokumen legal, status hidup, dan status pernikahan.
- Portal ESS Pegawai (input/ubah data, pelaporan peristiwa menikah/lahir/cerai/wafat, unggah scan PDF/JPG, pantauan status).
- Portal Verifikasi HRD dengan tampilan *side-by-side* (data input vs. pratinjau dokumen) dan alur persetujuan atau pengembalian revisi.
- Evaluasi kelayakan otomatis (*event-driven* saat approval + *Cron Job* bulanan) serta peringatan dini **H-90 hari** sebelum anak genap berusia 20 tahun.
- Pencatatan jejak audit permanen (*append-only*) pada `riwayat_perubahan_keluarga`.
- Publikasi rekap siap pakai (tampilan web, ekspor PDF/Excel/CSV/JSON, REST API *read-only*, dan SQL *Read-Only Views*).
- Autentikasi terenkripsi dan pengaturan hak akses berbasis peran (RBAC — 5 peran).

### 2.2 Di Luar Lingkup (Out-of-Scope Tahap 1)
- Pengelolaan master data induk kepegawaian (tanggung jawab Sub-Sistem Kepegawaian).
- Kalkulasi nominal rupiah gaji, potongan, atau transfer gaji (tanggung jawab Sub-Sistem Penggajian).
- Integrasi langsung ke API kependudukan eksternal (Dukcapil).
- Pembacaan otomatis teks dokumen berbasis OCR.

---

## 3. Peran Pengguna & Matriks Hak Akses (RBAC)

| Peran | Akses Antarmuka / Saluran | Hak Akses Utama |
| :--- | :--- | :--- |
| **Admin Sistem** | Panel Admin (Web) | Kelola akun pengguna, konfigurasi peran RBAC, jadwal Cron Job, keamanan, dan pantau log aktivitas. |
| **Personalia / HRD** | Dashboard & Portal Verifikasi HRD (Web Desktop) | Verifikasi *side-by-side* dokumen pegawai, setujui/tolak revisi, lengkapi/koreksi data awal pegawai baru, kelola peringatan dini H-90, cetak/ekspor laporan audit & rekap. |
| **Pegawai (ESS)** | Portal ESS (Web / Mobile-Responsive) | Melihat profil keluarga sendiri (*read-only* data induk), mengajukan/memperbarui KK, Pasangan, Anak, melaporkan peristiwa perubahan status, mengunggah scan dokumen, menerima notifikasi. |
| **Sub-Sistem Penggajian & Subsistem Lain** | Integration REST API / Read-Only SQL View | Mengakses data *read-only* Rekap Kelayakan Tunjangan dan Master Detail Anggota Keluarga terverifikasi. |
| **Pimpinan Perusahaan** | Dashboard Eksekutif (Web) | Melihat ringkasan statistik demografi keluarga, total penerima tunjangan, dan laporan audit perubahan (*read-only*). |

---

## 4. Aturan Bisnis Inti & Penanganan Kasus Khusus (Edge Cases)

### 4.1 Aturan Bisnis Wajib
- **RB-01 (Tunjangan Istri)**: Hanya diberikan kepada **pegawai pria (`jenis_kelamin = 'L'`)** yang menikah sah, berstatus pernikahan aktif, istri berstatus `Hidup`, dan terverifikasi buku nikah. Pegawai wanita (`jenis_kelamin = 'P'`) selalu memiliki `berhak_tunj_istri = false` (tidak ada tunjangan suami).
- **RB-02 (Tunjangan Anak)**: Diberikan bertahap maksimal untuk **2 anak** yang masih `Hidup`, berusia **$\le 20$ tahun**, dan berstatus `Belum Menikah`.
- **RB-03 (Auto-Flagging & Auto-Promotion)**: Jika anak prioritas 1 atau 2 gugur syarat (usia > 20 tahun, berubah status menjadi `Menikah`, atau `Wafat`), sistem otomatis mengubah `berhak_tunj_anak = false` dan mempromosikan anak berikutnya (anak ke-3 dst.) yang memenuhi syarat ke slot prioritas kosong berdasarkan urutan kelahiran (`anak_ke` terkecil / tertua yang memenuhi syarat).
- **RB-04 (Pegawai Baru)**: Pegawai baru yang masuk melalui sinkronisasi `pegawai_ref` tanpa data pernikahan (`status_nikah_awal = 'Belum Terdata'`) ditandai `Pending` dan memicu peringatan bagi HRD serta pegawai agar melengkapi data awal.
- **RB-05 (Struktur Data Legal & Medis)**: Data pasangan dan anak wajib dipisahkan secara relasional, divalidasi 16 digit untuk NIK dan No. KK, serta wajib memuat golongan darah (`A`, `B`, `AB`, `O`) dan nomor dokumen legal (No. KK, No. Buku Nikah, No. Akta Lahir/Cerai/Kematian).

### 4.2 Matriks 6 Kasus Khusus (Edge Cases)

| ID | Kasus Khusus | Perilaku Sistem yang Diwajibkan | Contoh Uji (Referensi Dokumen) |
| :--- | :--- | :--- | :--- |
| **EC-01** | Pegawai pria, istri wafat atau cerai | Data pasangan **tidak dihapus permanen**; status diubah menjadi `Cerai Hidup` atau `Cerai Mati` dengan unggahan akta. `berhak_tunj_istri` otomatis menjadi `false` sejak tanggal efektif; evaluasi tunjangan anak tetap berjalan. | Hendra Wijaya (L): istri wafat $\rightarrow$ `tunj_istri = Tidak`, anak 1 >20 th (*Auto-Cut*), anak 2 tetap berhak. |
| **EC-02** | Pegawai wanita menikah atau cerai dengan anak | `berhak_tunj_istri` selalu `false`. Jika bercerai dan memegang hak asuh sah (dibuktikan KK/Akta Cerai), anak tetap tercatat dan berhak atas tunjangan anak maksimal 2 anak. | Rina Kartika (P): `Cerai Hidup`, hak asuh sah $\rightarrow$ `tunj_istri = Tidak`, 2 anak berhak. |
| **EC-03** | Pergeseran kuota anak (*Auto-Promotion*) | Pegawai punya $\ge 3$ anak. Ketika Anak 1 atau 2 gugur syarat (>20 th/nikah/wafat), Anak 3 otomatis naik dari `Cadangan` menjadi `Berhak` (slot 1 atau 2) dan dicatat di audit log. | Budi Santoso (3 anak: 1 & 2 berhak, 3 cadangan); Dedi Pratama (Anak 1 nikah $\rightarrow$ Anak 3 *Auto-Promosi*). |
| **EC-04** | Pegawai pria menikah kembali | Seluruh riwayat pasangan terdahulu tetap tersimpan di `data_pasangan`. Sistem mengunci (di aplikasi & database) agar maksimal hanya **1 istri sah aktif** yang memiliki `berhak_tunj_istri = true` pada satu periode. | Pegawai duda menikah lagi $\rightarrow$ pasangan lama `Cerai Mati/Hidup (false)`, pasangan baru `Menikah Aktif (true)`. |
| **EC-05** | Pegawai baru belum lengkap data nikah | Data dari `pegawai_ref` masuk dengan status `Belum Terdata` $\rightarrow$ status kelayakan tampil `Pending` di dashboard HRD & ESS hingga pegawai melengkapi data ke Personalia. | Andi Saputra (L): kontrak baru $\rightarrow$ `tunj_istri = Pending`, muncul di daftar tindak lanjut Personalia. |
| **EC-06** | Status anak kandung, tiri, dan angkat | Atribut `status_anak` membedakan `Kandung`, `Tiri`, dan `Angkat`. Setiap jenis wajib menyertakan nomor & scan akta legal relevan serta validasi NIK unik untuk mencegah klaim ganda. | Pengajuan anak angkat wajib melampirkan akta pengangkatan/KK terverifikasi HRD. |

---

## 5. Siklus Status Kelayakan Anggota Keluarga (State Machine)

Setiap entri pada `data_pasangan` dan `data_anak` mengikuti siklus status berikut:
1. **`Menunggu Verifikasi (Draft)`**: Data & scan dokumen baru diunggah pegawai melalui ESS.
2. **`Perlu Revisi`**: HRD menolak karena dokumen buram/tidak sesuai; pegawai menerima catatan revisi dan mengunggah ulang (kembali ke `Draft`).
3. **`Terverifikasi & Memenuhi Syarat`**: HRD menyetujui dokumen; *Eligibility Engine* langsung mengevaluasi aturan `RB-01` s.d. `RB-03`:
   - **`Aktif – Berhak Tunjangan`**: Istri sah aktif pegawai pria, atau Anak prioritas 1–2 ($\le 20$ th, belum menikah, hidup).
   - **`Terdaftar – Cadangan (Antrean)`**: Anak ke-3 dst. yang memenuhi syarat usia & belum menikah (menunggu slot kuota 2 anak kosong; dapat berpindah otomatis ke `Aktif` via **Auto-Promosi**).
4. **`Gugur Syarat (Non-Tunjangan)`**: Usia anak melewati 20 tahun, anak menikah, pasangan cerai, atau anggota keluarga wafat (dipicu *Cron Job* atau pelaporan peristiwa terverifikasi).
5. **`Diarsipkan (Historis)`**: Data tidak lagi masuk tunjangan aktif dan disimpan permanen untuk jejak audit.

---

## 6. Spesifikasi Fitur, User Stories & Acceptance Criteria

### Epic 1: Autentikasi & RBAC (`FR-09`, `NFR-03`)
- **US-1.1**: Sebagai pengguna, saya ingin login menggunakan NIP/Username dan kata sandi sehingga sistem otomatis mengarahkan saya ke antarmuka sesuai peran RBAC.
  - *Acceptance Criteria*: Kata sandi di-hash (Argon2id/bcrypt); akses lintas peran ditolak (`403 Forbidden`); deteksi peran otomatis tampil di halaman login; komunikasi wajib HTTPS.

### Epic 2: Sinkronisasi Data Induk Pegawai (`FR-01`, `RB-04`)
- **US-2.1**: Sebagai sistem, saya harus menerima rekap data induk dari Sub-Sistem Kepegawaian (terjadwal pukul 06:00 & pemicu manual Admin/HRD) ke tabel `pegawai_ref`.
  - *Acceptance Criteria*: Data pegawai baru/aktif tersinkronisasi tanpa menimpa data keluarga; pegawai baru tanpa status nikah otomatis muncul di daftar *Pending* pada Dashboard HRD.

### Epic 3: Portal ESS Pegawai (`FR-02`, `FR-03`, `FR-04`, `NFR-01`)
- **US-3.1**: Sebagai Pegawai, saya ingin mengisi dan memperbarui data keluarga pada formulir bertab (*1. Kartu Keluarga*, *2. Data Pasangan*, *3. Data Anak*, *4. Dokumen Legal*) dengan data induk tampil *read-only*.
  - *Acceptance Criteria*: Input NIK dan No. KK divalidasi tepat 16 digit numerik; pilihan golongan darah (`A`, `B`, `AB`, `O`) wajib diisi; unggah scan hanya menerima PDF/JPG/PNG maksimal 5 MB; tersedia tombol **Simpan Draft** dan **Kirim ke HRD**.
- **US-3.2**: Sebagai Pegawai, saya ingin melaporkan peristiwa perubahan status (Menikah, Lahir, Cerai, Wafat) beserta tanggal efektif, nomor akta, dan pindaian dokumen.
  - *Acceptance Criteria*: Pelaporan membentuk antrean verifikasi HRD; status prioritas anak (Prioritas 1, Prioritas 2, Cadangan) tampil jelas di tabel anak pegawai; pegawai menerima notifikasi saat pengajuan disetujui atau diminta revisi.

### Epic 4: Portal Verifikasi & Dashboard HRD (`FR-04`, `UR-02`)
- **US-4.1**: Sebagai Personalia/HRD, saya ingin melihat Dashboard ringkasan operasional (Total Pegawai, Berhak Tunj. Istri, Anak Berhak, Antrean Verifikasi, kotak *Early Warning* H-90 & Pegawai Baru, serta tabel aktivitas terbaru).
  - *Acceptance Criteria*: Seluruh angka statistik akurat dari database *real-time* dan memuat dalam < 3 detik.
- **US-4.2**: Sebagai Personalia/HRD, saya ingin meninjau pengajuan pegawai secara berdampingan (*side-by-side*): data input & hasil cek otomatis di kiri, pratinjau scan PDF/JPG (dengan fitur *zoom* & unduh) di kanan.
  - *Acceptance Criteria*: Klik **Setujui & Verifikasi** mengubah status menjadi terverifikasi, langsung memicu evaluasi kelayakan, dan mencatat log audit; klik **Kembalikan Revisi** mewajibkan pengisian catatan revisi dan mengirim notifikasi ke pegawai.

### Epic 5: Evaluasi Otomatis, Cron Job & Peringatan Dini (`FR-05`, `FR-08`)
- **US-5.1**: Sebagai sistem, saya harus menjalankan *Cron Job* evaluasi bulanan otomatis untuk menghitung usia seluruh anak aktif, melakukan *auto-flagging* anak berusia > 20 tahun, dan melakukan *auto-promotion* anak cadangan ke slot prioritas kosong.
  - *Acceptance Criteria*: Eksekusi bersifat idempoten dan transaksional; setiap perubahan status kelayakan tercatat di `riwayat_perubahan_keluarga` dan memicu notifikasi ke pegawai.
- **US-5.2**: Sebagai Personalia/HRD, saya ingin menerima daftar peringatan dini (**H-90 hari**) untuk anak yang akan genap berusia 20 tahun dalam 90 hari ke depan.
  - *Acceptance Criteria*: Daftar H-90 tampil di menu khusus & kotak *Early Warning* dashboard HRD serta dapat diekspor.

### Epic 6: Audit Trail Riwayat Perubahan (`FR-06`)
- **US-6.1**: Sebagai HRD/Pimpinan, saya ingin menelusuri riwayat kronologis setiap peristiwa (menikah, lahir, cerai, wafat, auto-cutoff, auto-promosi) beserta status tunjangan sebelum dan sesudah.
  - *Acceptance Criteria*: Tabel `riwayat_perubahan_keluarga` bersifat *append-only* (tidak dapat diubah/dihapus melalui aplikasi) dan dapat difilter berdasarkan periode, divisi, NIP, atau jenis peristiwa.

### Epic 7: Rekap Siap Pakai Lintas Subsistem & Pelaporan (`FR-07`, `NFR-02`)
- **US-7.1**: Sebagai Sub-Sistem Penggajian dan Subsistem Lain, saya ingin menarik data *Rekap Kelayakan Tunjangan* dan *Master Detail Anggota Keluarga* yang sudah terverifikasi.
  - *Acceptance Criteria*: Tersedia filter Periode, Divisi, dan Mode View di UI; tersedia ekspor **CSV, JSON, PDF, dan Excel (`.xlsx`)**; tersedia endpoint REST API *read-only* dan SQL *Read-Only Views* dengan waktu respons < 3 detik untuk 2.000+ pegawai.

---

## 7. Kebutuhan Non-Fungsional & Migrasi Data

| Kategori | Spesifikasi |
| :--- | :--- |
| **Usability (NFR-01)** | Formulir ESS bertab, sederhana, *mobile-responsive* untuk pegawai produksi, serta tampilan desktop *side-by-side* untuk HRD. |
| **Performance (NFR-02)** | Pencarian, filter, dan pemuatan rekap 2.000+ pegawai selesai dalam **< 3 detik** pada jaringan internal stabil. |
| **Security (NFR-03)** | Login terenkripsi (password hash Argon2id/bcrypt), HTTPS/TLS, RBAC ketat, dokumen scan tersimpan terenkripsi tanpa URL publik, patuh UU PDP No. 27/2022. |
| **Data Integrity (NFR-04)** | Validasi 16 digit NIK/No. KK, keunikan NIK, integritas referensial Foreign Key, *partial unique index* 1 istri aktif, dan backup harian otomatis (DB + dokumen). |

### Strategi Migrasi Data Excel Lama
Sebelum *go-live*, wajib dijalankan pipeline *data cleansing* terhadap Buku Induk Excel lama:
1. Standardisasi seluruh format tanggal lahir menjadi `YYYY-MM-DD`.
2. Deduplikasi dan validasi panjang 16 digit pada NIK dan No. KK (rekaman bermasalah ditampung di laporan anomali untuk dikoreksi HRD).
3. Pemisahan baris Excel lama menjadi relasi 3NF (`pegawai_ref`, `kartu_keluarga`, `data_pasangan`, `data_anak`).
4. Kampanye pemutakhiran data mandiri via ESS (khususnya kelengkapan golongan darah dan scan KK terbaru) selama masa transisi.

---

## 8. Roadmap Implementasi (Target 4–6 Bulan)

- **Bulan 1 (Sprint 1–2)**: Finalisasi kontrak data dengan Sub-Sistem Kepegawaian & Penggajian, setup monorepo & infrastruktur Docker (PostgreSQL, MinIO), implementasi Auth/RBAC dan Sinkronisasi `pegawai_ref`.
- **Bulan 2 (Sprint 3–4)**: Implementasi Master KK, Pasangan, Anak, Document Vault (MinIO), dan Portal ESS Pegawai.
- **Bulan 3 (Sprint 5–6)**: Implementasi Portal Verifikasi HRD (*side-by-side*), *Eligibility Engine* (`RB-01` s.d. `RB-05` + 6 *edge cases*), *Cron Job* bulanan, dan Audit Trail.
- **Bulan 4 (Sprint 7–8)**: Implementasi Dashboard HRD, Peringatan Dini H-90, Ekspor Laporan (PDF/Excel/CSV/JSON), serta REST API & *Read-Only Views* lintas subsistem.
- **Bulan 5 (Sprint 9–10)**: *Data cleansing* & migrasi Buku Induk Excel lama, pengujian UAT menyeluruh (termasuk seluruh 6 *edge cases* dan uji beban 2.000+ pegawai).
- **Bulan 6 (Sprint 11–12)**: Pelatihan staf HRD & sosialisasi ESS di 6 divisi, *parallel run* selama 1 siklus penggajian, perbaikan akhir, dan *go-live* penuh.
