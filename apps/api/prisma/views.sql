-- Custom PostgreSQL Constraints, Partial Unique Indexes & Read-Only Views
-- Dijalankan setelah migrasi Prisma awal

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
