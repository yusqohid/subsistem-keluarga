# API Contract & Cross-Subsystem Integration Specification (API_CONTRACT.md)

## Sub-Sistem Informasi Keluarga — PT. ABC

Dokumen ini merupakan kesepakatan teknis (_data contract_) antara **Sub-Sistem Informasi Keluarga** dengan **Sub-Sistem Kepegawaian** (hulu), **Sub-Sistem Penggajian / Sistem Utama** (hilir), dan **subsistem internal PT. ABC lainnya**.

| Atribut                           | Nilai                                                                          |
| :-------------------------------- | :----------------------------------------------------------------------------- |
| **Versi API**                     | `v1`                                                                           |
| **Base URL (Internal)**           | `https://keluarga.internal.ptabc.co.id/api/v1/integration`                     |
| **Protokol & Format**             | HTTPS (TLS 1.2+), `Content-Type: application/json`, UTF-8                      |
| **Format Tanggal & Waktu**        | Tanggal: `YYYY-MM-DD` (ISO 8601); Timestamp: `YYYY-MM-DDTHH:mm:ss+07:00` (WIB) |
| **Business Key Lintas Subsistem** | `nip` (`VARCHAR(20)`, unik per pegawai)                                        |

---

## 1. Autentikasi & Keamanan Integrasi

Seluruh endpoint `/api/v1/integration/*` hanya dapat diakses dari jaringan intranet/VPN internal PT. ABC dan wajib menyertakan header autentikasi layanan (_service-to-service_):

```http
Authorization: Bearer <SERVICE_TOKEN>
X-Subsystem-Client: kepegawaian | penggajian | <nama-subsistem>
Content-Type: application/json
```

- Setiap subsistem memiliki _service token_ terpisah dengan hak akses minimal (_least privilege_):
  - `kepegawaian`: hanya diizinkan mengakses endpoint sinkronisasi pegawai (`POST /employees/sync`, `GET /employees/pending`).
  - `penggajian` & subsistem lain: hanya diizinkan mengakses endpoint _read-only_ (`GET /family-detail`, `GET /family-master`, dan endpoint ekspornya).
- Akses tanpa token valid mengembalikan `401 Unauthorized`; akses di luar kewenangan subsistem mengembalikan `403 Forbidden`.

---

## 2. Integrasi Hulu: Sub-Sistem Kepegawaian $\rightarrow$ Sub-Sistem Keluarga

### 2.1 Sinkronisasi Batch Data Induk Pegawai (`pegawai_ref`)

Mengirimkan pembaruan data induk pegawai baru/aktif (bersifat **idempoten** dengan _upsert_ berdasarkan `nip`). Dijadwalkan setiap hari pukul `06:00 WIB` atau dipicu saat ada pegawai baru/mutasi.

- **Method & Path**: `POST /api/v1/integration/employees/sync`
- **Akses**: `kepegawaian`, `ADMIN`

#### Request Body

```json
{
  "sync_batch_id": "SYNC-20261123-0600",
  "synced_at": "2026-11-23T06:00:00+07:00",
  "employees": [
    {
      "nip": "202104015",
      "nama_pegawai": "Budi Santoso",
      "jenis_kelamin": "L",
      "divisi": "Produksi",
      "jabatan": "Operator Senior",
      "status_kepegawaian": "Tetap",
      "tanggal_masuk": "2021-04-01",
      "status_nikah_awal": "Menikah"
    },
    {
      "nip": "202610044",
      "nama_pegawai": "Andi Saputra",
      "jenis_kelamin": "L",
      "divisi": "Produksi",
      "jabatan": "Operator Baru",
      "status_kepegawaian": "Kontrak",
      "tanggal_masuk": "2026-10-01",
      "status_nikah_awal": "Belum Terdata"
    }
  ]
}
```

#### Aturan Validasi Field

| Field                | Tipe   | Wajib | Nilai / Format yang Diizinkan                                                      |
| :------------------- | :----- | :---- | :--------------------------------------------------------------------------------- |
| `nip`                | string | Ya    | Maks. 20 karakter, unik (_business key_)                                           |
| `nama_pegawai`       | string | Ya    | Maks. 100 karakter                                                                 |
| `jenis_kelamin`      | enum   | Ya    | `"L"` atau `"P"` (menentukan aturan `RB-01`)                                       |
| `divisi`             | string | Ya    | `"SDM"`, `"Produksi"`, `"Logistik"`, `"Keuangan"`, `"Pemasaran"`, `"Transportasi"` |
| `jabatan`            | string | Ya    | Maks. 50 karakter                                                                  |
| `status_kepegawaian` | string | Ya    | `"Tetap"`, `"Kontrak"`, `"Nonaktif"`                                               |
| `tanggal_masuk`      | date   | Ya    | Format `YYYY-MM-DD`                                                                |
| `status_nikah_awal`  | enum   | Ya    | `"Menikah"`, `"Belum Menikah"`, `"Cerai Hidup"`, `"Cerai Mati"`, `"Belum Terdata"` |

#### Response (`200 OK`)

```json
{
  "status": "success",
  "sync_batch_id": "SYNC-20261123-0600",
  "summary": {
    "total_received": 2,
    "inserted": 1,
    "updated": 1,
    "pending_new_employees": 1,
    "failed": 0
  },
  "pending_nips": ["202610044"],
  "errors": []
}
```

### 2.2 Cek Daftar Pegawai Baru Belum Lengkap Data Nikah

Digunakan oleh Sub-Sistem Kepegawaian atau HRD untuk memantau pegawai yang masih berstatus `Pending` (`RB-04`).

- **Method & Path**: `GET /api/v1/integration/employees/pending`
- **Response (`200 OK`)**:

```json
{
  "status": "success",
  "total": 1,
  "data": [
    {
      "nip": "202610044",
      "nama_pegawai": "Andi Saputra",
      "divisi": "Produksi",
      "tanggal_masuk": "2026-10-01",
      "status_nikah_awal": "Belum Terdata",
      "action_required": "Pegawai baru; wajib menghubungi Personalia untuk melengkapi data pernikahan/KK"
    }
  ]
}
```

---

## 3. Integrasi Hilir: Sub-Sistem Keluarga $\rightarrow$ Penggajian & Subsistem Lain

### 3.1 Detail Keluarga Per Pegawai (Output 1)
Menyediakan data keluarga satu pegawai: identitas pegawai, Kartu Keluarga, data istri (khusus pegawai laki-laki), dan seluruh anak terverifikasi. **Tidak ada kalkulasi kelayakan tunjangan.** Kepala keluarga selalu bernilai `nama_pegawai`; pegawai perempuan tidak memiliki data pasangan/suami.
- **Method & Path**: `GET /api/v1/integration/family-detail?nip=202104015`
- **Akses**: `penggajian`, subsistem internal terotorisasi, `ADMIN`
- **Query Parameters**:
  - `nip` (wajib): business key pegawai. Permintaan tanpa `nip` mengembalikan `400 Bad Request` dengan `details: [{ "field": "nip", "issue": "..." }]`.
#### Response (`200 OK`)
```json
{
  "nip": "202104015",
  "nama_pegawai": "Budi Santoso",
  "jenis_kelamin": "L",
  "divisi": "Produksi",
  "jabatan": "Operator Senior",
  "status_kepegawaian": "Tetap",
  "tanggal_masuk": "2021-04-01",
  "status_nikah_awal": "Menikah",
  "nama_kepala_keluarga": "Budi Santoso",
  "kartu_keluarga": {
    "no_kk": "1371051203190004",
    "nama_kepala_keluarga": "Budi Santoso",
    "alamat_kk": "Jl. Khatib Sulaiman No. 12",
    "kelurahan_kecamatan": "Lolong Belanti, Padang Utara",
    "kota_provinsi": "Padang, Sumatera Barat",
    "tanggal_terbit_kk": "2019-07-20",
    "status_verifikasi": "Terverifikasi"
  },
  "istri": [
    {
      "nik_pasangan": "1371055408950002",
      "nama_lengkap": "Siti Rahmawati",
      "jenis_kelamin": "P",
      "tempat_tanggal_lahir": "Padang, 14-08-1995",
      "golongan_darah": "O",
      "pekerjaan": "Ibu Rumah Tangga",
      "status_hubungan": "Istri",
      "no_buku_nikah": "0241/032/VII/2019",
      "tanggal_menikah": "2019-07-15",
      "status_perkawinan": "Menikah Aktif",
      "tanggal_berakhir": null,
      "status_hidup": "Hidup",
      "status_verifikasi": "Terverifikasi"
    }
  ],
  "anak": [
    {
      "anak_ke": 1,
      "nik_anak": "1371051003200001",
      "nama_lengkap": "Fajar Pratama",
      "jenis_kelamin": "L",
      "tempat_lahir": "Padang",
      "tanggal_lahir": "2020-03-10",
      "golongan_darah": "A",
      "status_anak": "Kandung",
      "no_akta_lahir": "1371-LU-01032020-0012",
      "status_pendidikan": "SD",
      "status_pernikahan": "Belum Menikah",
      "status_hidup": "Hidup",
      "status_verifikasi": "Terverifikasi"
    }
  ]
}
```
> Hanya anggota keluarga berstatus `Terverifikasi` yang dikembalikan. Pegawai perempuan selalu mengembalikan `"istri": []` dan `nama_kepala_keluarga` = nama pegawai.

### 3.2 Data Lengkap Seluruh Pegawai (Output 2)
Menyediakan satu baris per pegawai berisi Kartu Keluarga, istri aktif (jika ada), dan daftar anak terverifikasi. Tanpa kolom tunjangan/kelayakan.
- **Method & Path**: `GET /api/v1/integration/family-master`
- **Akses**: `penggajian`, subsistem internal terotorisasi, `ADMIN`
- **Query Parameters**: `nip` (opsional), `divisi` (opsional), `page` (default `1`), `limit` (default `25`, maks `500`)
#### Response (`200 OK`)
```json
{
  "status": "success",
  "generated_at": "2026-12-20T09:44:17.027Z",
  "pagination": { "page": 1, "limit": 25, "total_records": 5, "total_pages": 1 },
  "data": [
    {
      "nip": "202104015",
      "nama_pegawai": "Budi Santoso",
      "jenis_kelamin": "L",
      "divisi": "Produksi",
      "jabatan": "Operator Senior",
      "nama_kepala_keluarga": "Budi Santoso",
      "kartu_keluarga": { "no_kk": "1371051203190004", "status_verifikasi": "Terverifikasi" },
      "istri": { "nik_pasangan": "1371055408950002", "nama_lengkap": "Siti Rahmawati", "status_perkawinan": "Menikah Aktif" },
      "anak": [
        { "anak_ke": 1, "nik_anak": "1371051003200001", "nama_lengkap": "Fajar Pratama" }
      ]
    }
  ]
}
```
### 3.3 Ekspor Dokumen Resmi
Kedua output tersedia sebagai dokumen siap cetak berkop surat resmi PT. ABC. Format: `pdf` (utama), `xlsx`, `csv`, `json`.
- **Detail per pegawai**: `GET /api/v1/integration/family-detail/export?nip=202104015&format=pdf`
- **Seluruh pegawai**: `GET /api/v1/integration/family-master/export?format=pdf`
- **Akses**: service token `penggajian`/subsistem terotorisasi; HRD & Pimpinan juga dapat mengunduh lewat `/api/v1/reports/family/:nip/export` dan `/api/v1/reports/family/export`.

## 4. Format Error Standar

Semua respons gagal (`4xx` / `5xx`) mengikuti format seragam berikut:

```json
{
  "status": "error",
  "statusCode": 422,
  "error": "VALIDATION_ERROR",
  "message": "Data sinkronisasi gagal divalidasi",
  "details": [
    {
      "field": "employees[0].jenis_kelamin",
      "issue": "Harus bernilai 'L' atau 'P'"
    }
  ],
  "timestamp": "2026-11-23T06:00:02+07:00"
}
```

| HTTP Code     | Arti                                                             | Tindakan Pemanggil                                       |
| :------------ | :--------------------------------------------------------------- | :------------------------------------------------------- |
| `400` / `422` | Payload tidak valid / gagal aturan format (misal bukan 16 digit) | Perbaiki payload sesuai `details`, jangan retry otomatis |
| `401` / `403` | Token tidak valid atau subsistem tidak punya izin endpoint       | Periksa `Authorization` dan `X-Subsystem-Client`         |
| `404`         | `nip` atau sumber daya tidak ditemukan                           | Pastikan `nip` sudah tersinkronisasi                     |
| `409`         | Konflik keunikan data (misal duplikasi NIK)                      | Audit data ganda di sistem pengirim                      |
| `500` / `503` | Gangguan internal / database                                     | Lakukan _exponential backoff retry_ maks. 3 kali         |

---

## 5. Alternatif Integrasi Database: Read-Only SQL Views

Jika Sub-Sistem Penggajian atau subsistem lain berada pada klaster PostgreSQL internal yang sama, integrasi dapat langsung membaca dua _view_ menggunakan akun database khusus **`ro_integration`** (`SELECT` only):

1. **`v_master_detail_keluarga`**
   Kolom: `nip`, `nama_pegawai`, `jenis_kelamin_pegawai`, `nama_kepala_keluarga` (= nama pegawai), `no_kk`, `tipe_anggota` (`PASANGAN`/`ANAK`), `nik`, `nama_lengkap`, `hubungan`, `anak_ke`, `tanggal_lahir`, `golongan_darah`, `nomor_dokumen_legal`, `status_hidup`, `status_pernikahan`, `status_verifikasi`.
   Hanya anggota `Terverifikasi`; baris pasangan hanya berasal dari pegawai laki-laki.
2. **`v_data_keluarga_pegawai`**
   Kolom: `nip`, `nama_pegawai`, `jenis_kelamin`, `divisi`, `jabatan`, `no_kk`, `nama_kepala_keluarga`, `alamat_kk`, `kota_provinsi`, `nik_istri`, `nama_istri`, `jumlah_anak`, `daftar_anak` (JSONB), `updated_at`. Satu baris per pegawai.
```sql
-- Contoh kueri oleh Sub-Sistem Penggajian (data mentah; kelayakan dihitung di subsistem pemanggil)
SELECT nip, nama_pegawai, nama_kepala_keluarga, nik_istri, nama_istri, jumlah_anak, daftar_anak
FROM v_data_keluarga_pegawai
WHERE divisi = 'Produksi'
ORDER BY nip;
```

## 6. Checklist Kesepakatan Antar-Tim (Sign-Off Pra-Implementasi)

Sebelum masuk ke sprint integrasi, pastikan hal berikut disepakati bersama tim Sub-Sistem Kepegawaian dan Sistem Utama:

- [ ] Format `nip` seragam di seluruh 7 subsistem sebagai kunci pemersatu.
- [ ] Daftar nilai baku `divisi`, `status_kepegawaian`, dan `status_nikah_awal` telah disepakati.
- [ ] Waktu eksekusi _sync_ harian (`06:00 WIB`) dan jadwal penarikan dua output data keluarga telah ditetapkan.
- [ ] Mekanisme penerbitan & rotasi `SERVICE_TOKEN` (atau kredensial `ro_integration`) telah ditentukan bersama Admin Sistem.
