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
  - `penggajian` & subsistem lain: hanya diizinkan mengakses endpoint _read-only_ (`GET /payroll-recap`, `GET /family-master`).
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

### 3.1 Rekap Kelayakan Tunjangan (Untuk Sub-Sistem Penggajian / Payroll Engine)

Menyediakan status final kelayakan tunjangan istri dan kuota maksimal 2 anak yang sudah terverifikasi dan dievaluasi oleh _Eligibility Engine_. **Endpoint ini tidak mengembalikan nominal rupiah gaji.**

- **Method & Path**: `GET /api/v1/integration/payroll-recap`
- **Akses**: `penggajian`, `ADMIN`
- **Query Parameters**:
  - `periode` (wajib): Format `YYYY-MM`, misal `2026-11`. Permintaan tanpa `periode` atau format tidak sesuai mengembalikan `400 Bad Request` dengan `details: [{ "field": "periode", "issue": "..." }]`.
  - `divisi` (opsional): Filter per divisi
  - `nip` (opsional): Filter satu pegawai tertentu
  - `page` (opsional, default `1`), `limit` (opsional, default `100`, maks `500`)

#### Response (`200 OK`) — Mencakup 5 Skenario Referensi PT. ABC

```json
{
  "status": "success",
  "periode": "2026-11",
  "generated_at": "2026-11-23T00:30:12+07:00",
  "pagination": {
    "page": 1,
    "limit": 100,
    "total_records": 5,
    "total_pages": 1
  },
  "data": [
    {
      "nip": "202104015",
      "nama_pegawai": "Budi Santoso",
      "jenis_kelamin": "L",
      "divisi": "Produksi",
      "status_tunj_istri": "Ya",
      "berhak_tunj_istri": true,
      "anak_total": 3,
      "anak_berhak": 2,
      "daftar_anak_berhak": [
        {
          "anak_ke": 1,
          "urutan_prioritas": 1,
          "nik_anak": "1371051003200001",
          "nama": "Fajar Pratama"
        },
        {
          "anak_ke": 2,
          "urutan_prioritas": 2,
          "nik_anak": "1371052207220003",
          "nama": "Nadia Putri"
        }
      ],
      "anak_cadangan_count": 1,
      "golongan_darah_keluarga": ["O", "A", "B", "O"],
      "catatan_kelayakan": "Aktif; Anak ke-3 status Cadangan"
    },
    {
      "nip": "201902088",
      "nama_pegawai": "Rina Kartika",
      "jenis_kelamin": "P",
      "divisi": "Keuangan",
      "status_tunj_istri": "Tidak",
      "berhak_tunj_istri": false,
      "anak_total": 2,
      "anak_berhak": 2,
      "daftar_anak_berhak": [
        {
          "anak_ke": 1,
          "urutan_prioritas": 1,
          "nik_anak": "1371050101180001",
          "nama": "Anak 1 Rina"
        },
        {
          "anak_ke": 2,
          "urutan_prioritas": 2,
          "nik_anak": "1371050505200002",
          "nama": "Anak 2 Rina"
        }
      ],
      "anak_cadangan_count": 0,
      "golongan_darah_keluarga": ["A", "A", "AB"],
      "catatan_kelayakan": "Cerai Hidup; Hak asuh sah tercatat"
    },
    {
      "nip": "201507102",
      "nama_pegawai": "Hendra Wijaya",
      "jenis_kelamin": "L",
      "divisi": "Logistik",
      "status_tunj_istri": "Tidak",
      "berhak_tunj_istri": false,
      "anak_total": 2,
      "anak_berhak": 1,
      "daftar_anak_berhak": [
        {
          "anak_ke": 2,
          "urutan_prioritas": 1,
          "nik_anak": "1371051109120002",
          "nama": "Anak 2 Hendra"
        }
      ],
      "anak_cadangan_count": 0,
      "golongan_darah_keluarga": ["B", "O"],
      "catatan_kelayakan": "Istri wafat; Anak 1 >20th (Auto-Cut)"
    },
    {
      "nip": "202401009",
      "nama_pegawai": "Dedi Pratama",
      "jenis_kelamin": "L",
      "divisi": "Transportasi",
      "status_tunj_istri": "Ya",
      "berhak_tunj_istri": true,
      "anak_total": 3,
      "anak_berhak": 2,
      "daftar_anak_berhak": [
        {
          "anak_ke": 2,
          "urutan_prioritas": 1,
          "nik_anak": "1371051404150002",
          "nama": "Anak 2 Dedi"
        },
        {
          "anak_ke": 3,
          "urutan_prioritas": 2,
          "nik_anak": "1371051908190003",
          "nama": "Anak 3 Dedi"
        }
      ],
      "anak_cadangan_count": 0,
      "golongan_darah_keluarga": ["AB", "O", "A"],
      "catatan_kelayakan": "Anak 1 nikah -> Anak 3 Auto-Promosi"
    },
    {
      "nip": "202610044",
      "nama_pegawai": "Andi Saputra",
      "jenis_kelamin": "L",
      "divisi": "Produksi",
      "status_tunj_istri": "Pending",
      "berhak_tunj_istri": null,
      "anak_total": 0,
      "anak_berhak": 0,
      "daftar_anak_berhak": [],
      "anak_cadangan_count": 0,
      "golongan_darah_keluarga": [],
      "catatan_kelayakan": "Pegawai baru; hubungi Personalia"
    }
  ]
}
```

### 3.2 Master Detail Anggota Keluarga (Untuk Subsistem Internal Lain)

Menyediakan data detail terverifikasi (pasangan & anak dipisahkan secara relasional, lengkap dengan NIK, No. KK, golongan darah, dan nomor dokumen legal).

- **Method & Path**: `GET /api/v1/integration/family-master`
- **Akses**: `penggajian`, subsistem internal terotorisasi, `ADMIN`
- **Query Parameters**: `nip`, `divisi`, `include_inactive` (default `false`), `page`, `limit`

#### Response (`200 OK`)

```json
{
  "status": "success",
  "data": [
    {
      "nip": "202104015",
      "nama_pegawai": "Budi Santoso",
      "kartu_keluarga": {
        "no_kk": "1371051203190004",
        "nama_kepala_keluarga": "Budi Santoso",
        "alamat_kk": "Jl. Khatib Sulaiman No. 12",
        "kota_provinsi": "Padang, Sumatera Barat",
        "tanggal_terbit_kk": "2019-07-20"
      },
      "pasangan": [
        {
          "nik_pasangan": "1371055408950002",
          "nama_lengkap": "Siti Rahmawati",
          "status_hubungan": "Istri",
          "golongan_darah": "O",
          "no_buku_nikah": "0241/032/VII/2019",
          "status_perkawinan": "Menikah Aktif",
          "status_hidup": "Hidup",
          "berhak_tunj_istri": true
        }
      ],
      "anak": [
        {
          "nik_anak": "1371051003200001",
          "nama_lengkap": "Fajar Pratama",
          "anak_ke": 1,
          "tanggal_lahir": "2020-03-10",
          "golongan_darah": "A",
          "status_anak": "Kandung",
          "no_akta_lahir": "1371-LU-01032020-0012",
          "status_pernikahan": "Belum Menikah",
          "status_hidup": "Hidup",
          "berhak_tunj_anak": true,
          "urutan_prioritas": 1
        }
      ]
    }
  ]
}
```

### 3.3 Health Check Integrasi

- **Method & Path**: `GET /api/v1/integration/health`
- **Response (`200 OK`)**: `{ "status": "ok", "db": "connected", "storage": "connected", "last_sync_at": "2026-11-23T06:00:05+07:00" }`

---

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

1. **`v_rekap_kelayakan_tunjangan`**
   Kolom: `nip`, `nama_pegawai`, `jenis_kelamin`, `divisi`, `status_tunj_istri`, `berhak_tunj_istri`, `anak_total`, `anak_berhak`, `golongan_darah_keluarga`, `catatan_kelayakan`, `updated_at`.
2. **`v_master_detail_keluarga`**
   Kolom: `nip`, `no_kk`, `tipe_anggota` (`PASANGAN`/`ANAK`), `nik`, `nama_lengkap`, `hubungan`, `tanggal_lahir`, `golongan_darah`, `nomor_dokumen_legal`, `status_hidup`, `status_pernikahan`, `berhak_tunjangan`, `urutan_prioritas`.

```sql
-- Contoh kueri oleh Sub-Sistem Penggajian sebelum hitung gaji bulanan
SELECT nip, nama_pegawai, status_tunj_istri, berhak_tunj_istri, anak_berhak, catatan_kelayakan
FROM v_rekap_kelayakan_tunjangan
WHERE divisi = 'Produksi'
ORDER BY nip;
```

---

## 6. Checklist Kesepakatan Antar-Tim (Sign-Off Pra-Implementasi)

Sebelum masuk ke sprint integrasi, pastikan hal berikut disepakati bersama tim Sub-Sistem Kepegawaian dan Sistem Utama:

- [ ] Format `nip` seragam di seluruh 7 subsistem sebagai kunci pemersatu.
- [ ] Daftar nilai baku `divisi`, `status_kepegawaian`, dan `status_nikah_awal` telah disepakati.
- [ ] Waktu eksekusi _sync_ harian (`06:00 WIB`) dan tanggal _cut-off_ penarikan rekap penggajian bulanan telah ditetapkan.
- [ ] Mekanisme penerbitan & rotasi `SERVICE_TOKEN` (atau kredensial `ro_integration`) telah ditentukan bersama Admin Sistem.
