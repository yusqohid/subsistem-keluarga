-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('L', 'P');

-- CreateEnum
CREATE TYPE "GolonganDarah" AS ENUM ('A', 'B', 'AB', 'O');

-- CreateEnum
CREATE TYPE "HubunganPasangan" AS ENUM ('Istri', 'Suami');

-- CreateEnum
CREATE TYPE "StatusHidup" AS ENUM ('Hidup', 'Wafat');

-- CreateEnum
CREATE TYPE "StatusAnak" AS ENUM ('Kandung', 'Tiri', 'Angkat');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'HRD', 'PEGAWAI', 'INTEGRATION', 'PIMPINAN');

-- CreateTable
CREATE TABLE "pegawai_ref" (
    "id_pegawai" SERIAL NOT NULL,
    "nip" VARCHAR(20) NOT NULL,
    "nama_pegawai" VARCHAR(100) NOT NULL,
    "jenis_kelamin" "Gender" NOT NULL,
    "divisi" VARCHAR(50) NOT NULL,
    "jabatan" VARCHAR(50) NOT NULL,
    "status_kepegawaian" VARCHAR(20) NOT NULL,
    "tanggal_masuk" DATE NOT NULL,
    "status_nikah_awal" VARCHAR(20) NOT NULL,
    "synced_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pegawai_ref_pkey" PRIMARY KEY ("id_pegawai")
);

-- CreateTable
CREATE TABLE "kartu_keluarga" (
    "id_kk" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "no_kk" CHAR(16) NOT NULL,
    "nama_kepala_keluarga" VARCHAR(100) NOT NULL,
    "alamat_kk" VARCHAR(180) NOT NULL,
    "kelurahan_kecamatan" VARCHAR(100) NOT NULL,
    "kota_provinsi" VARCHAR(100) NOT NULL,
    "tanggal_terbit_kk" DATE NOT NULL,
    "status_aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "kartu_keluarga_pkey" PRIMARY KEY ("id_kk")
);

-- CreateTable
CREATE TABLE "data_pasangan" (
    "id_pasangan" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "id_kk" INTEGER NOT NULL,
    "nik_pasangan" CHAR(16) NOT NULL,
    "nama_lengkap" VARCHAR(100) NOT NULL,
    "jenis_kelamin" "Gender" NOT NULL,
    "tempat_tanggal_lahir" VARCHAR(80) NOT NULL,
    "golongan_darah" "GolonganDarah" NOT NULL,
    "pekerjaan" VARCHAR(60),
    "status_hubungan" "HubunganPasangan" NOT NULL,
    "no_buku_nikah" VARCHAR(40) NOT NULL,
    "tanggal_menikah" DATE NOT NULL,
    "status_perkawinan" VARCHAR(20) NOT NULL,
    "tanggal_berakhir" DATE,
    "status_hidup" "StatusHidup" NOT NULL DEFAULT 'Hidup',
    "berhak_tunj_istri" BOOLEAN NOT NULL DEFAULT false,
    "status_verifikasi" VARCHAR(20) NOT NULL DEFAULT 'Draft',

    CONSTRAINT "data_pasangan_pkey" PRIMARY KEY ("id_pasangan")
);

-- CreateTable
CREATE TABLE "data_anak" (
    "id_anak" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "id_kk" INTEGER NOT NULL,
    "nik_anak" CHAR(16) NOT NULL,
    "nama_lengkap" VARCHAR(100) NOT NULL,
    "jenis_kelamin" "Gender" NOT NULL,
    "anak_ke" SMALLINT NOT NULL,
    "tempat_lahir" VARCHAR(60) NOT NULL,
    "tanggal_lahir" DATE NOT NULL,
    "golongan_darah" "GolonganDarah" NOT NULL,
    "status_anak" "StatusAnak" NOT NULL,
    "no_akta_lahir" VARCHAR(40) NOT NULL,
    "status_pernikahan" VARCHAR(20) NOT NULL DEFAULT 'Belum Menikah',
    "status_pendidikan" VARCHAR(40),
    "status_hidup" "StatusHidup" NOT NULL DEFAULT 'Hidup',
    "berhak_tunj_anak" BOOLEAN NOT NULL DEFAULT false,
    "urutan_prioritas" SMALLINT,
    "status_verifikasi" VARCHAR(20) NOT NULL DEFAULT 'Draft',

    CONSTRAINT "data_anak_pkey" PRIMARY KEY ("id_anak")
);

-- CreateTable
CREATE TABLE "dokumen_pendukung" (
    "id_dokumen" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "jenis_dokumen" VARCHAR(30) NOT NULL,
    "nomor_dokumen" VARCHAR(50) NOT NULL,
    "tanggal_dokumen" DATE,
    "path_file" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "tanggal_unggah" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status_validasi" VARCHAR(20) NOT NULL DEFAULT 'Menunggu',
    "catatan_revisi" TEXT,
    "diverifikasi_oleh" VARCHAR(50),
    "tanggal_verifikasi" TIMESTAMPTZ,

    CONSTRAINT "dokumen_pendukung_pkey" PRIMARY KEY ("id_dokumen")
);

-- CreateTable
CREATE TABLE "riwayat_perubahan_keluarga" (
    "id_riwayat" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "tipe_entitas" VARCHAR(20) NOT NULL,
    "id_entitas_terkait" INTEGER NOT NULL,
    "jenis_peristiwa" VARCHAR(40) NOT NULL,
    "tanggal_efektif" DATE NOT NULL,
    "tunjangan_sebelum" VARCHAR(40) NOT NULL,
    "tunjangan_sesudah" VARCHAR(40) NOT NULL,
    "keterangan" TEXT,
    "waktu_catat" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riwayat_perubahan_keluarga_pkey" PRIMARY KEY ("id_riwayat")
);

-- CreateTable
CREATE TABLE "users_auth" (
    "id_user" SERIAL NOT NULL,
    "id_pegawai" INTEGER,
    "username" VARCHAR(50) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_auth_pkey" PRIMARY KEY ("id_user")
);

-- CreateIndex
CREATE UNIQUE INDEX "pegawai_ref_nip_key" ON "pegawai_ref"("nip");

-- CreateIndex
CREATE UNIQUE INDEX "data_pasangan_nik_pasangan_key" ON "data_pasangan"("nik_pasangan");

-- CreateIndex
CREATE UNIQUE INDEX "data_anak_nik_anak_key" ON "data_anak"("nik_anak");

-- CreateIndex
CREATE INDEX "idx_data_anak_eval" ON "data_anak"("id_pegawai", "status_verifikasi", "status_hidup", "status_pernikahan", "tanggal_lahir");

-- CreateIndex
CREATE INDEX "idx_riwayat_pegawai_waktu" ON "riwayat_perubahan_keluarga"("id_pegawai", "waktu_catat" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_id_pegawai_key" ON "users_auth"("id_pegawai");

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_username_key" ON "users_auth"("username");

-- AddForeignKey
ALTER TABLE "kartu_keluarga" ADD CONSTRAINT "kartu_keluarga_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_pasangan" ADD CONSTRAINT "data_pasangan_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_pasangan" ADD CONSTRAINT "data_pasangan_id_kk_fkey" FOREIGN KEY ("id_kk") REFERENCES "kartu_keluarga"("id_kk") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_anak" ADD CONSTRAINT "data_anak_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_anak" ADD CONSTRAINT "data_anak_id_kk_fkey" FOREIGN KEY ("id_kk") REFERENCES "kartu_keluarga"("id_kk") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_pendukung" ADD CONSTRAINT "dokumen_pendukung_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riwayat_perubahan_keluarga" ADD CONSTRAINT "riwayat_perubahan_keluarga_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users_auth" ADD CONSTRAINT "users_auth_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE SET NULL ON UPDATE CASCADE;

-- Custom PostgreSQL Constraints, Partial Unique Indexes & Read-Only Views

-- 1. CHECK constraints 16 digit numerik (RB-05)
ALTER TABLE kartu_keluarga
    DROP CONSTRAINT IF EXISTS chk_no_kk_16_digits,
    ADD CONSTRAINT chk_no_kk_16_digits CHECK (no_kk ~ '^[0-9]{16}$');

ALTER TABLE data_pasangan
    DROP CONSTRAINT IF EXISTS chk_nik_pasangan_16_digits,
    ADD CONSTRAINT chk_nik_pasangan_16_digits CHECK (nik_pasangan ~ '^[0-9]{16}$');

ALTER TABLE data_anak
    DROP CONSTRAINT IF EXISTS chk_nik_anak_16_digits,
    ADD CONSTRAINT chk_nik_anak_16_digits CHECK (nik_anak ~ '^[0-9]{16}$'),
    DROP CONSTRAINT IF EXISTS chk_anak_ke_positive,
    ADD CONSTRAINT chk_anak_ke_positive CHECK (anak_ke > 0);

-- 2. Partial Unique Indexes
-- Maksimal 1 KK aktif per pegawai
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_kk_per_pegawai
    ON kartu_keluarga (id_pegawai)
    WHERE status_aktif = TRUE;

-- Kunci EC-04: Maksimal hanya 1 istri aktif berhak tunjangan per pegawai
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_eligible_wife_per_pegawai
    ON data_pasangan (id_pegawai)
    WHERE berhak_tunj_istri = TRUE;

-- 3. Read-Only Views untuk Integrasi Lintas Subsistem (api_contract.md Section 5)
CREATE OR REPLACE VIEW v_rekap_kelayakan_tunjangan AS
SELECT
    p.nip,
    p.nama_pegawai,
    p.jenis_kelamin,
    p.divisi,
    CASE
        WHEN p.status_nikah_awal = 'Belum Terdata'
             AND NOT EXISTS (SELECT 1 FROM kartu_keluarga kk WHERE kk.id_pegawai = p.id_pegawai)
            THEN 'Pending'
        WHEN p.jenis_kelamin = 'L'
             AND EXISTS (SELECT 1 FROM data_pasangan dp WHERE dp.id_pegawai = p.id_pegawai AND dp.berhak_tunj_istri = TRUE)
            THEN 'Ya'
        ELSE 'Tidak'
    END AS status_tunj_istri,
    CASE
        WHEN p.status_nikah_awal = 'Belum Terdata'
             AND NOT EXISTS (SELECT 1 FROM kartu_keluarga kk WHERE kk.id_pegawai = p.id_pegawai)
            THEN NULL
        ELSE EXISTS (SELECT 1 FROM data_pasangan dp WHERE dp.id_pegawai = p.id_pegawai AND dp.berhak_tunj_istri = TRUE)
    END AS berhak_tunj_istri,
    (SELECT COUNT(*)::INT FROM data_anak da WHERE da.id_pegawai = p.id_pegawai AND da.status_verifikasi = 'Terverifikasi') AS anak_total,
    (SELECT COUNT(*)::INT FROM data_anak da WHERE da.id_pegawai = p.id_pegawai AND da.berhak_tunj_anak = TRUE) AS anak_berhak,
    ARRAY(
        SELECT DISTINCT gd::TEXT FROM (
            SELECT dp.golongan_darah::TEXT AS gd
            FROM data_pasangan dp
            WHERE dp.id_pegawai = p.id_pegawai AND dp.status_verifikasi = 'Terverifikasi'
            UNION ALL
            SELECT da.golongan_darah::TEXT AS gd
            FROM data_anak da
            WHERE da.id_pegawai = p.id_pegawai AND da.status_verifikasi = 'Terverifikasi'
        ) sub
    ) AS golongan_darah_keluarga,
    CASE
        WHEN p.status_nikah_awal = 'Belum Terdata'
             AND NOT EXISTS (SELECT 1 FROM kartu_keluarga kk WHERE kk.id_pegawai = p.id_pegawai)
            THEN 'Pegawai baru; hubungi Personalia'
        ELSE 'Terevaluasi'
    END AS catatan_kelayakan,
    p.synced_at AS updated_at
FROM pegawai_ref p;

CREATE OR REPLACE VIEW v_master_detail_keluarga AS
SELECT
    p.nip,
    kk.no_kk,
    'PASANGAN'::TEXT AS tipe_anggota,
    dp.nik_pasangan AS nik,
    dp.nama_lengkap,
    dp.status_hubungan::TEXT AS hubungan,
    NULL::DATE AS tanggal_lahir,
    dp.golongan_darah::TEXT AS golongan_darah,
    dp.no_buku_nikah AS nomor_dokumen_legal,
    dp.status_hidup::TEXT AS status_hidup,
    dp.status_perkawinan AS status_pernikahan,
    dp.berhak_tunj_istri AS berhak_tunjangan,
    NULL::SMALLINT AS urutan_prioritas
FROM data_pasangan dp
JOIN pegawai_ref p ON p.id_pegawai = dp.id_pegawai
JOIN kartu_keluarga kk ON kk.id_kk = dp.id_kk
WHERE dp.status_verifikasi = 'Terverifikasi'

UNION ALL

SELECT
    p.nip,
    kk.no_kk,
    'ANAK'::TEXT AS tipe_anggota,
    da.nik_anak AS nik,
    da.nama_lengkap,
    da.status_anak::TEXT AS hubungan,
    da.tanggal_lahir,
    da.golongan_darah::TEXT AS golongan_darah,
    da.no_akta_lahir AS nomor_dokumen_legal,
    da.status_hidup::TEXT AS status_hidup,
    da.status_pernikahan,
    da.berhak_tunj_anak AS berhak_tunjangan,
    da.urutan_prioritas
FROM data_anak da
JOIN pegawai_ref p ON p.id_pegawai = da.id_pegawai
JOIN kartu_keluarga kk ON kk.id_kk = da.id_kk
WHERE da.status_verifikasi = 'Terverifikasi';
