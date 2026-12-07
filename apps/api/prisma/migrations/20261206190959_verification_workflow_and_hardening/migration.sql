-- AlterTable
ALTER TABLE "dokumen_pendukung" ADD COLUMN     "id_entitas_terkait" INTEGER,
ADD COLUMN     "tipe_entitas" VARCHAR(20);

-- AlterTable
ALTER TABLE "kartu_keluarga" ADD COLUMN     "status_verifikasi" VARCHAR(20) NOT NULL DEFAULT 'Draft';

-- AlterTable
ALTER TABLE "users_auth" ADD COLUMN     "token_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "pengajuan_verifikasi" (
    "id_pengajuan" SERIAL NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "jenis_pengajuan" VARCHAR(20) NOT NULL,
    "tipe_entitas" VARCHAR(20) NOT NULL,
    "id_entitas_terkait" INTEGER NOT NULL,
    "id_dokumen" INTEGER,
    "jenis_peristiwa" VARCHAR(40),
    "tanggal_efektif" DATE,
    "keterangan" TEXT,
    "status_pengajuan" VARCHAR(20) NOT NULL DEFAULT 'MENUNGGU',
    "catatan_revisi" TEXT,
    "diverifikasi_oleh" VARCHAR(50),
    "tanggal_verifikasi" TIMESTAMPTZ,
    "applied_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "pengajuan_verifikasi_pkey" PRIMARY KEY ("id_pengajuan")
);

-- CreateTable
CREATE TABLE "rekap_kelayakan_snapshot" (
    "id_snapshot" SERIAL NOT NULL,
    "periode" VARCHAR(7) NOT NULL,
    "id_pegawai" INTEGER NOT NULL,
    "nip" VARCHAR(20) NOT NULL,
    "nama_pegawai" VARCHAR(100) NOT NULL,
    "jenis_kelamin" "Gender" NOT NULL,
    "divisi" VARCHAR(50) NOT NULL,
    "status_tunj_istri" VARCHAR(20) NOT NULL,
    "berhak_tunj_istri" BOOLEAN,
    "anak_total" INTEGER NOT NULL,
    "anak_berhak" INTEGER NOT NULL,
    "daftar_anak_berhak" JSONB NOT NULL,
    "anak_cadangan_count" INTEGER NOT NULL,
    "golongan_darah_keluarga" JSONB NOT NULL,
    "catatan_kelayakan" VARCHAR(120) NOT NULL,
    "generated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rekap_kelayakan_snapshot_pkey" PRIMARY KEY ("id_snapshot")
);

-- CreateTable
CREATE TABLE "notifikasi" (
    "id_notifikasi" SERIAL NOT NULL,
    "id_user" INTEGER NOT NULL,
    "judul" VARCHAR(120) NOT NULL,
    "pesan" TEXT NOT NULL,
    "kategori" VARCHAR(30) NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifikasi_pkey" PRIMARY KEY ("id_notifikasi")
);

-- CreateTable
CREATE TABLE "audit_aktivitas_admin" (
    "id_log" SERIAL NOT NULL,
    "actor_username" VARCHAR(50) NOT NULL,
    "aksi" VARCHAR(50) NOT NULL,
    "target_username" VARCHAR(50),
    "detail" TEXT,
    "waktu_catat" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_aktivitas_admin_pkey" PRIMARY KEY ("id_log")
);

-- CreateIndex
CREATE INDEX "idx_pengajuan_status_created" ON "pengajuan_verifikasi"("status_pengajuan", "created_at");

-- CreateIndex
CREATE INDEX "idx_pengajuan_pegawai_status" ON "pengajuan_verifikasi"("id_pegawai", "status_pengajuan");

-- CreateIndex
CREATE INDEX "idx_snapshot_periode_filter" ON "rekap_kelayakan_snapshot"("periode", "divisi", "nip");

-- CreateIndex
CREATE UNIQUE INDEX "uq_snapshot_periode_pegawai" ON "rekap_kelayakan_snapshot"("periode", "id_pegawai");

-- CreateIndex
CREATE INDEX "idx_notifikasi_user_read" ON "notifikasi"("id_user", "is_read", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_admin_waktu" ON "audit_aktivitas_admin"("waktu_catat" DESC);

-- CreateIndex
CREATE INDEX "idx_data_pasangan_pegawai_verif" ON "data_pasangan"("id_pegawai", "status_verifikasi");

-- CreateIndex
CREATE INDEX "idx_dokumen_validasi_pegawai" ON "dokumen_pendukung"("status_validasi", "id_pegawai");

-- AddForeignKey
ALTER TABLE "pengajuan_verifikasi" ADD CONSTRAINT "pengajuan_verifikasi_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pengajuan_verifikasi" ADD CONSTRAINT "pengajuan_verifikasi_id_dokumen_fkey" FOREIGN KEY ("id_dokumen") REFERENCES "dokumen_pendukung"("id_dokumen") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rekap_kelayakan_snapshot" ADD CONSTRAINT "rekap_kelayakan_snapshot_id_pegawai_fkey" FOREIGN KEY ("id_pegawai") REFERENCES "pegawai_ref"("id_pegawai") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifikasi" ADD CONSTRAINT "notifikasi_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users_auth"("id_user") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data normalization before CHECK constraints (P2-1, P2-4)
UPDATE "dokumen_pendukung"
SET "status_validasi" = 'Valid'
WHERE "status_validasi" = 'Disetujui';

UPDATE "kartu_keluarga" kk
SET "status_verifikasi" = 'Terverifikasi'
WHERE EXISTS (
    SELECT 1 FROM "data_pasangan" dp WHERE dp.id_kk = kk.id_kk AND dp.status_verifikasi = 'Terverifikasi'
) OR EXISTS (
    SELECT 1 FROM "data_anak" da WHERE da.id_kk = kk.id_kk AND da.status_verifikasi = 'Terverifikasi'
);

-- CHECK Constraints untuk integritas status string (P2-6)
ALTER TABLE "pegawai_ref"
    DROP CONSTRAINT IF EXISTS chk_pegawai_status_nikah_awal,
    ADD CONSTRAINT chk_pegawai_status_nikah_awal CHECK (status_nikah_awal IN ('Menikah', 'Belum Menikah', 'Cerai Hidup', 'Cerai Mati', 'Belum Terdata'));

ALTER TABLE "kartu_keluarga"
    DROP CONSTRAINT IF EXISTS chk_kk_status_verifikasi,
    ADD CONSTRAINT chk_kk_status_verifikasi CHECK (status_verifikasi IN ('Draft', 'Perlu Revisi', 'Terverifikasi', 'Diarsipkan'));

ALTER TABLE "data_pasangan"
    DROP CONSTRAINT IF EXISTS chk_pasangan_status_verifikasi,
    ADD CONSTRAINT chk_pasangan_status_verifikasi CHECK (status_verifikasi IN ('Draft', 'Perlu Revisi', 'Terverifikasi', 'Diarsipkan')),
    DROP CONSTRAINT IF EXISTS chk_pasangan_status_perkawinan,
    ADD CONSTRAINT chk_pasangan_status_perkawinan CHECK (status_perkawinan IN ('Menikah Aktif', 'Cerai Hidup', 'Cerai Mati'));

ALTER TABLE "data_anak"
    DROP CONSTRAINT IF EXISTS chk_anak_status_verifikasi,
    ADD CONSTRAINT chk_anak_status_verifikasi CHECK (status_verifikasi IN ('Draft', 'Perlu Revisi', 'Terverifikasi', 'Diarsipkan')),
    DROP CONSTRAINT IF EXISTS chk_anak_status_pernikahan,
    ADD CONSTRAINT chk_anak_status_pernikahan CHECK (status_pernikahan IN ('Belum Menikah', 'Menikah'));

ALTER TABLE "dokumen_pendukung"
    DROP CONSTRAINT IF EXISTS chk_dokumen_status_validasi,
    ADD CONSTRAINT chk_dokumen_status_validasi CHECK (status_validasi IN ('Menunggu', 'Valid', 'Revisi')),
    DROP CONSTRAINT IF EXISTS chk_dokumen_jenis_dokumen,
    ADD CONSTRAINT chk_dokumen_jenis_dokumen CHECK (jenis_dokumen IN ('KK', 'BUKU_NIKAH', 'AKTA_LAHIR', 'AKTA_CERAI', 'AKTA_KEMATIAN', 'AKTA_ANGKAT'));

ALTER TABLE "pengajuan_verifikasi"
    DROP CONSTRAINT IF EXISTS chk_pengajuan_jenis,
    ADD CONSTRAINT chk_pengajuan_jenis CHECK (jenis_pengajuan IN ('DATA_KELUARGA', 'PERISTIWA')),
    DROP CONSTRAINT IF EXISTS chk_pengajuan_tipe_entitas,
    ADD CONSTRAINT chk_pengajuan_tipe_entitas CHECK (tipe_entitas IN ('KK', 'PASANGAN', 'ANAK')),
    DROP CONSTRAINT IF EXISTS chk_pengajuan_status,
    ADD CONSTRAINT chk_pengajuan_status CHECK (status_pengajuan IN ('MENUNGGU', 'DISETUJUI', 'DITOLAK'));

-- Append-Only Database Enforcement pada riwayat_perubahan_keluarga (P2-16)
CREATE OR REPLACE FUNCTION prevent_riwayat_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Tabel riwayat_perubahan_keluarga bersifat append-only (UPDATE/DELETE dilarang).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_riwayat_append_only ON "riwayat_perubahan_keluarga";
CREATE TRIGGER trg_riwayat_append_only
    BEFORE UPDATE OR DELETE ON "riwayat_perubahan_keluarga"
    FOR EACH ROW EXECUTE FUNCTION prevent_riwayat_mutation();

-- Read-Only Views diperbarui untuk Pending KK Terverifikasi (P2-4) & Master Aktif (P1-12)
CREATE OR REPLACE VIEW v_rekap_kelayakan_tunjangan AS
SELECT
    p.nip,
    p.nama_pegawai,
    p.jenis_kelamin,
    p.divisi,
    CASE
        WHEN p.status_nikah_awal = 'Belum Terdata'
             AND NOT EXISTS (
                 SELECT 1 FROM kartu_keluarga kk
                 WHERE kk.id_pegawai = p.id_pegawai
                   AND kk.status_aktif = TRUE
                   AND kk.status_verifikasi = 'Terverifikasi'
             )
            THEN 'Pending'
        WHEN p.jenis_kelamin = 'L'
             AND EXISTS (SELECT 1 FROM data_pasangan dp WHERE dp.id_pegawai = p.id_pegawai AND dp.berhak_tunj_istri = TRUE)
            THEN 'Ya'
        ELSE 'Tidak'
    END AS status_tunj_istri,
    CASE
        WHEN p.status_nikah_awal = 'Belum Terdata'
             AND NOT EXISTS (
                 SELECT 1 FROM kartu_keluarga kk
                 WHERE kk.id_pegawai = p.id_pegawai
                   AND kk.status_aktif = TRUE
                   AND kk.status_verifikasi = 'Terverifikasi'
             )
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
             AND NOT EXISTS (
                 SELECT 1 FROM kartu_keluarga kk
                 WHERE kk.id_pegawai = p.id_pegawai
                   AND kk.status_aktif = TRUE
                   AND kk.status_verifikasi = 'Terverifikasi'
             )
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
  AND dp.status_hidup = 'Hidup'
  AND dp.status_perkawinan = 'Menikah Aktif'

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
WHERE da.status_verifikasi = 'Terverifikasi'
  AND da.status_hidup = 'Hidup'
  AND da.status_pernikahan = 'Belum Menikah';
