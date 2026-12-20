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
2. **Penyediaan Data Keluarga Akurat (OBJ-02)**: Mengelola KK, istri, dan anak beserta status hidup/pernikahan secara akurat, dengan kepala keluarga otomatis = nama pegawai dan tanpa perhitungan kelayakan tunjangan di subsistem ini.
3. **Single Source of Truth Lintas Subsistem (OBJ-03)**: Menyediakan data keluarga terverifikasi (Kartu Keluarga, istri, anak, golongan darah, dan nomor dokumen legal) melalui dua output dokumen resmi, REST API, dan *Read-Only Database View* yang patuh terhadap UU Ketenagakerjaan No. 13/2003 dan UU PDP No. 27/2022. **Subsistem ini tidak menghitung kelayakan tunjangan.**

### Indikator Keberhasilan (KPI)
- **Akurasi Data Keluarga**: 100% sesuai invarian `RB-01` s.d. `RB-06` dan 6 *edge cases*.
- **Konsistensi Kepala Keluarga**: 0 perbedaan antara nama kepala keluarga dan nama pegawai.
- **Kecepatan Verifikasi HRD**: Waktu rata-rata verifikasi dokumen < 2 hari kerja.
- **Performa Sistem**: Pencarian dan pemuatan rekap 2.000+ pegawai < 3 detik pada jaringan intranet/internet stabil.

---

## 2. Ruang Lingkup Produk

### 2.1 Dalam Lingkup (In-Scope Tahap 1)
- Sinkronisasi rekap data induk pegawai (`pegawai_ref`) dari Sub-Sistem Kepegawaian dan deteksi otomatis pegawai baru tanpa data pernikahan (`Pending`).
- Pengelolaan terpisah untuk **Kartu Keluarga**, **Data Istri** (hanya pegawai laki-laki), dan **Data Anak** lengkap dengan NIK (16 digit), No. KK (16 digit), golongan darah, nomor dokumen legal, status hidup, dan status pernikahan. Nama kepala keluarga otomatis = nama pegawai.
- Portal ESS Pegawai (input/ubah data, pelaporan peristiwa menikah/lahir/cerai/wafat, unggah scan PDF/JPG, pantauan status).
- Portal Verifikasi HRD dengan tampilan *side-by-side* (data input vs. pratinjau dokumen) dan alur persetujuan atau pengembalian revisi.
- Persetujuan HRD atas data keluarga dan penerapan peristiwa terjadwal (`MENIKAH`, `LAHIR`, `CERAI`, `WAFAT`) beserta audit trail *append-only*. Tidak ada kalkulasi kelayakan tunjangan di subsistem ini.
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
| **Personalia / HRD** | Dashboard & Portal Verifikasi HRD (Web Desktop) | Verifikasi *side-by-side* dokumen pegawai, setujui/tolak revisi, lengkapi/koreksi data awal pegawai baru, unduh dua output data keluarga, dan cetak/ekspor laporan audit. |
| **Pegawai (ESS)** | Portal ESS (Web / Mobile-Responsive) | Melihat profil keluarga sendiri (*read-only* data induk), mengajukan/memperbarui KK, Pasangan, Anak, melaporkan peristiwa perubahan status, mengunggah scan dokumen, menerima notifikasi. |
| **Sub-Sistem Penggajian & Subsistem Lain** | Integration REST API / Read-Only SQL View | Mengakses data *read-only* Rekap Kelayakan Tunjangan dan Master Detail Anggota Keluarga terverifikasi. |
| **Pimpinan Perusahaan** | Dashboard Eksekutif (Web) | Melihat ringkasan statistik demografi keluarga, total penerima tunjangan, dan laporan audit perubahan (*read-only*). |

---

## 4. Aturan Bisnis Inti & Penanganan Kasus Khusus (Edge Cases)

### 4.1 Aturan Bisnis Wajib
- **RB-01 (Kepala Keluarga Otomatis)**: `nama_kepala_keluarga` tidak diinput. Nilainya selalu diturunkan dari `pegawai_ref.nama_pegawai`. Pegawai laki-laki maupun perempuan otomatis menjadi kepala keluarga.
- **RB-02 (Pasangan Hanya untuk Pegawai Laki-laki)**: Pegawai perempuan tidak memiliki data pasangan/suami dan selalu menjadi kepala keluarga. Data `data_pasangan` hanya boleh berstatus hubungan `Istri` untuk pegawai laki-laki.
- **RB-03 (Bukan Mesin Tunjangan)**: Subsistem tidak menghitung kelayakan, prioritas anak, auto-promosi, auto-cutoff usia, atau status berhak/tidak berhak. Data mentah disediakan untuk subsistem lain.
- **RB-04 (Pegawai Baru Pending)**: Pegawai dengan `status_nikah_awal = 'Belum Terdata'` dan belum memiliki KK terverifikasi ditampilkan pada daftar tindak lanjut HRD.
- **RB-05 (Validasi 16 Digit)**: `no_kk`, `nik_pasangan`, dan `nik_anak` wajib tepat 16 digit numerik, divalidasi di frontend, DTO backend, dan `CHECK` constraint PostgreSQL.
- **RB-06 (Larangan Hard Delete & Audit Append-Only)**: Data pasangan/anak tidak dihapus permanen; perubahan status dan peristiwa dicatat di `riwayat_perubahan_keluarga` dalam transaksi yang sama.
### 4.2 Matriks 6 Kasus Khusus (Edge Cases)

| ID | Kasus Khusus | Perilaku Sistem yang Diwajibkan | Contoh Uji (Referensi Dokumen) |
| :--- | :--- | :--- | :--- |
| **EC-01** | Pegawai laki-laki, istri wafat atau cerai | Data pasangan **tidak dihapus permanen**; status diubah menjadi `Cerai Hidup`/`Cerai Mati` dengan unggahan akta. Data tetap tersedia untuk subsistem penggajian dengan status mentah. | Hendra Wijaya (L): istri wafat, data tetap tercatat, anak tetap tercatat. |
| **EC-02** | Pegawai perempuan menikah/cerai dengan anak | Pegawai perempuan otomatis menjadi kepala keluarga dan tidak memiliki data suami. Anak tetap tercatat. | Rina Kartika (P): fokus pada KK & data anak, tanpa data suami. |
| **EC-03** | Anak menikah atau berusia >20 tahun | Status pernikahan anak diperbarui, data tidak dihapus. Kelayakan tunjangan **tidak dihitung** oleh subsistem ini. | Dedi Pratama: anak ke-1 menikah, data tetap tersedia. |
| **EC-04** | Pegawai baru belum lengkap data nikah | Data dari `pegawai_ref` masuk dengan status `Belum Terdata` dan tampil di daftar tindak lanjut HRD sampai KK dilengkapi/diverifikasi. | Andi Saputra (L): kontrak baru, belum ada KK. |
| **EC-05** | Peristiwa dengan tanggal efektif masa depan | Pengajuan disetujui HRD, tetapi perubahan status baru diterapkan saat tanggal efektif tercapai melalui Cron Job harian. | Peristiwa wafat efektif bulan depan tidak mengubah status hari ini. |
| **EC-06** | NIK duplikat lintas pasangan/anak | Ditolak `409 Conflict` dengan `details.field` yang jelas. | NIK anak sama dengan NIK istri ditolak. |


---

## 5. Siklus Status Kelayakan Anggota Keluarga (State Machine)

Setiap entri pada `data_pasangan` dan `data_anak` mengikuti siklus status berikut:
1. **`Menunggu Verifikasi (Draft)`**: Data & scan dokumen baru diunggah pegawai melalui ESS.
2. **`Perlu Revisi`**: HRD menolak karena dokumen buram/tidak sesuai; pegawai menerima catatan revisi dan mengunggah ulang (kembali ke `Draft`).
3. **`Terverifikasi`**: HRD menyetujui dokumen; data tersedia untuk output resmi tanpa perhitungan kelayakan.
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
- **US-3.1**: Sebagai Pegawai, saya ingin mengisi dan memperbarui data keluarga pada formulir bertab (*1. Kartu Keluarga*, *2. Data Istri* khusus pegawai laki-laki, *3. Data Anak*, *4. Dokumen Legal*) dengan data induk tampil *read-only*.
  - *Acceptance Criteria*: Input NIK dan No. KK divalidasi tepat 16 digit numerik; pilihan golongan darah (`A`, `B`, `AB`, `O`) wajib diisi; unggah scan hanya menerima PDF/JPG/PNG maksimal 5 MB; tersedia tombol **Simpan Draft** dan **Kirim ke HRD**.
- **US-3.2**: Sebagai Pegawai, saya ingin melaporkan peristiwa perubahan status (Menikah, Lahir, Cerai, Wafat) beserta tanggal efektif, nomor akta, dan pindaian dokumen.
  - *Acceptance Criteria*: Pelaporan membentuk antrean verifikasi HRD; status prioritas anak (Prioritas 1, Prioritas 2, Cadangan) tampil jelas di tabel anak pegawai; pegawai menerima notifikasi saat pengajuan disetujui atau diminta revisi.

### Epic 4: Portal Verifikasi & Dashboard HRD (`FR-04`, `UR-02`)
- **US-4.1**: Sebagai Personalia/HRD, saya ingin melihat Dashboard ringkasan operasional (Total Pegawai, KK Terverifikasi, Data Istri, Data Anak, Antrean Verifikasi, daftar Pegawai Baru, serta tabel aktivitas terbaru).
  - *Acceptance Criteria*: Seluruh angka statistik akurat dari database *real-time* dan memuat dalam < 3 detik.
- **US-4.2**: Sebagai Personalia/HRD, saya ingin meninjau pengajuan pegawai secara berdampingan (*side-by-side*): data input & hasil cek otomatis di kiri, pratinjau scan PDF/JPG (dengan fitur *zoom* & unduh) di kanan.
  - *Acceptance Criteria*: Klik **Setujui & Verifikasi** mengubah status menjadi terverifikasi dan mencatat log audit; klik **Kembalikan Revisi** mewajibkan pengisian catatan revisi dan mengirim notifikasi ke pegawai.

### Epic 5: Penerapan Peristiwa Terjadwal & Dua Output Data Keluarga (`FR-05`, `FR-07`)
- **US-5.1**: Sebagai sistem, saya harus menerapkan peristiwa keluarga yang sudah disetujui HRD ketika `tanggal_efektif` tercapai.
  - *Acceptance Criteria*: Eksekusi bersifat idempoten dan transaksional; setiap perubahan status data keluarga tercatat di `riwayat_perubahan_keluarga` dengan `status_sebelum`/`status_sesudah`.
- **US-5.2**: Sebagai Personalia/HRD, saya ingin mengunduh dua output data keluarga (detail per pegawai dan seluruh pegawai) dalam PDF berkop surat, XLSX, CSV, dan JSON.

### Epic 6: Audit Trail Riwayat Perubahan (`FR-06`)
- **US-6.1**: Sebagai HRD/Pimpinan, saya ingin menelusuri riwayat kronologis setiap peristiwa (verifikasi, menikah, lahir, cerai, wafat) beserta status data sebelum dan sesudah.
  - *Acceptance Criteria*: Tabel `riwayat_perubahan_keluarga` bersifat *append-only* (tidak dapat diubah/dihapus melalui aplikasi) dan dapat difilter berdasarkan periode, divisi, NIP, atau jenis peristiwa.

### Epic 7: Rekap Siap Pakai Lintas Subsistem & Pelaporan (`FR-07`, `NFR-02`)
- **US-7.1**: Sebagai Sub-Sistem Penggajian dan Subsistem Lain, saya ingin menarik dua output data keluarga yang sudah terverifikasi: detail per pegawai dan data lengkap seluruh pegawai (1 baris per pegawai).
  - *Acceptance Criteria*: Tersedia filter Divisi/NIP; tersedia ekspor **PDF (utama), XLSX, CSV, dan JSON**; tersedia endpoint REST API *read-only* dan SQL *Read-Only Views* dengan waktu respons di bawah 3 detik untuk 2.000+ pegawai.

---

## 7. Kebutuhan Non-Fungsional & Migrasi Data

| Kategori | Spesifikasi |
| :--- | :--- |
| **Usability (NFR-01)** | Formulir ESS bertab, sederhana, *mobile-responsive* untuk pegawai produksi, serta tampilan desktop *side-by-side* untuk HRD. |
| **Performance (NFR-02)** | Pencarian, filter, dan pemuatan rekap 2.000+ pegawai selesai dalam **< 3 detik** pada jaringan internal stabil. |
| **Security (NFR-03)** | Login terenkripsi (password hash Argon2id/bcrypt), HTTPS/TLS, RBAC ketat, dokumen scan tersimpan terenkripsi tanpa URL publik, patuh UU PDP No. 27/2022. |
| **Data Integrity (NFR-04)** | Validasi 16 digit NIK/No. KK, keunikan NIK, integritas referensial Foreign Key, keunikan NIK lintas tabel, dan backup harian otomatis (DB + dokumen). |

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
- **Bulan 3 (Sprint 5–6)**: Implementasi Portal Verifikasi HRD (*side-by-side*), penerapan peristiwa terjadwal, dan Audit Trail.
- **Bulan 4 (Sprint 7–8)**: Implementasi Dashboard HRD, dua output data keluarga (PDF utama, XLSX/CSV/JSON), serta REST API & *Read-Only Views* lintas subsistem.
- **Bulan 5 (Sprint 9–10)**: *Data cleansing* & migrasi Buku Induk Excel lama, pengujian UAT menyeluruh (termasuk seluruh 6 *edge cases* dan uji beban 2.000+ pegawai).
- **Bulan 6 (Sprint 11–12)**: Pelatihan staf HRD & sosialisasi ESS di 6 divisi, *parallel run* selama 1 siklus penggajian, perbaikan akhir, dan *go-live* penuh.
