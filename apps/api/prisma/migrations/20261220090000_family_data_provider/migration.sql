-- Sub-sistem keluarga menjadi penyedia data keluarga; kalkulasi tunjangan dihapus.
-- 1. Hapus view lama yang bergantung pada kolom kelayakan.
DROP VIEW IF EXISTS v_rekap_kelayakan_tunjangan;
DROP VIEW IF EXISTS v_master_detail_keluarga;
DROP VIEW IF EXISTS v_data_keluarga_pegawai;

-- 2. Arsipkan data pasangan milik pegawai perempuan (tidak relevan: tidak ada tunjangan suami).
UPDATE "data_pasangan" dp
SET "status_verifikasi" = 'Diarsipkan'
FROM "pegawai_ref" p
WHERE dp."id_pegawai" = p."id_pegawai"
  AND p."jenis_kelamin" = 'P'
  AND dp."status_verifikasi" <> 'Diarsipkan';

-- 3. Kolom audit dinetralkan dari istilah tunjangan.
ALTER TABLE "riwayat_perubahan_keluarga"
    RENAME COLUMN "tunjangan_sebelum" TO "status_sebelum";
ALTER TABLE "riwayat_perubahan_keluarga"
    RENAME COLUMN "tunjangan_sesudah" TO "status_sesudah";

-- 4. Kepala keluarga selalu diturunkan dari nama pegawai; kolom input dihapus.
ALTER TABLE "kartu_keluarga" DROP COLUMN "nama_kepala_keluarga";

-- 5. Hapus kolom kelayakan & partial unique index EC-04 (bukan tugas subsistem ini).
DROP INDEX IF EXISTS "idx_one_eligible_wife_per_pegawai";
ALTER TABLE "data_pasangan" DROP COLUMN "berhak_tunj_istri";
ALTER TABLE "data_anak"
    DROP COLUMN "berhak_tunj_anak",
    DROP COLUMN "urutan_prioritas";

-- 6. Hapus tabel snapshot rekap kelayakan.
DROP TABLE IF EXISTS "rekap_kelayakan_snapshot";

-- 7. Read-only view detail anggota keluarga untuk integrasi lintas subsistem.
--    - Kepala keluarga = nama pegawai.
--    - Pegawai perempuan tidak memiliki baris pasangan/suami.
--    - Tidak ada kolom kelayakan tunjangan.
CREATE OR REPLACE VIEW v_master_detail_keluarga AS
SELECT
    p.nip,
    p.nama_pegawai,
    p.jenis_kelamin::TEXT AS jenis_kelamin_pegawai,
    p.nama_pegawai AS nama_kepala_keluarga,
    kk.no_kk,
    'PASANGAN'::TEXT AS tipe_anggota,
    dp.nik_pasangan AS nik,
    dp.nama_lengkap,
    dp.status_hubungan::TEXT AS hubungan,
    NULL::SMALLINT AS anak_ke,
    NULL::DATE AS tanggal_lahir,
    dp.golongan_darah::TEXT AS golongan_darah,
    dp.no_buku_nikah AS nomor_dokumen_legal,
    dp.status_hidup::TEXT AS status_hidup,
    dp.status_perkawinan AS status_pernikahan,
    dp.status_verifikasi
FROM data_pasangan dp
JOIN pegawai_ref p ON p.id_pegawai = dp.id_pegawai
JOIN kartu_keluarga kk ON kk.id_kk = dp.id_kk
WHERE dp.status_verifikasi = 'Terverifikasi'
  AND p.jenis_kelamin = 'L'
  AND dp.status_hubungan = 'Istri'

UNION ALL

SELECT
    p.nip,
    p.nama_pegawai,
    p.jenis_kelamin::TEXT AS jenis_kelamin_pegawai,
    p.nama_pegawai AS nama_kepala_keluarga,
    kk.no_kk,
    'ANAK'::TEXT AS tipe_anggota,
    da.nik_anak AS nik,
    da.nama_lengkap,
    da.status_anak::TEXT AS hubungan,
    da.anak_ke,
    da.tanggal_lahir,
    da.golongan_darah::TEXT AS golongan_darah,
    da.no_akta_lahir AS nomor_dokumen_legal,
    da.status_hidup::TEXT AS status_hidup,
    da.status_pernikahan,
    da.status_verifikasi
FROM data_anak da
JOIN pegawai_ref p ON p.id_pegawai = da.id_pegawai
JOIN kartu_keluarga kk ON kk.id_kk = da.id_kk
WHERE da.status_verifikasi = 'Terverifikasi';

-- 8. Read-only view satu baris per pegawai untuk output data lengkap semua pegawai.
CREATE OR REPLACE VIEW v_data_keluarga_pegawai AS
SELECT
    p.nip,
    p.nama_pegawai,
    p.jenis_kelamin::TEXT AS jenis_kelamin,
    p.divisi,
    p.jabatan,
    kk.no_kk,
    p.nama_pegawai AS nama_kepala_keluarga,
    kk.alamat_kk,
    kk.kota_provinsi,
    istri.nik_pasangan AS nik_istri,
    istri.nama_lengkap AS nama_istri,
    (SELECT COUNT(*)::INT
     FROM data_anak da
     WHERE da.id_pegawai = p.id_pegawai
       AND da.status_verifikasi = 'Terverifikasi') AS jumlah_anak,
    COALESCE(
        (SELECT jsonb_agg(
                    jsonb_build_object(
                        'anak_ke', da.anak_ke,
                        'nik', da.nik_anak,
                        'nama', da.nama_lengkap,
                        'jenis_kelamin', da.jenis_kelamin::TEXT,
                        'tanggal_lahir', to_char(da.tanggal_lahir, 'YYYY-MM-DD'),
                        'status_anak', da.status_anak::TEXT,
                        'status_hidup', da.status_hidup::TEXT,
                        'status_pernikahan', da.status_pernikahan
                    )
                    ORDER BY da.anak_ke
                )
         FROM data_anak da
         WHERE da.id_pegawai = p.id_pegawai
           AND da.status_verifikasi = 'Terverifikasi'),
        '[]'::jsonb
    ) AS daftar_anak,
    p.synced_at AS updated_at
FROM pegawai_ref p
LEFT JOIN kartu_keluarga kk
    ON kk.id_pegawai = p.id_pegawai
   AND kk.status_aktif = TRUE
   AND kk.status_verifikasi = 'Terverifikasi'
LEFT JOIN LATERAL (
    SELECT dp.nik_pasangan, dp.nama_lengkap
    FROM data_pasangan dp
    WHERE dp.id_pegawai = p.id_pegawai
      AND p.jenis_kelamin = 'L'
      AND dp.status_hubungan = 'Istri'
      AND dp.status_verifikasi = 'Terverifikasi'
      AND dp.status_hidup = 'Hidup'
      AND dp.status_perkawinan = 'Menikah Aktif'
    ORDER BY dp.tanggal_menikah DESC, dp.id_pasangan DESC
    LIMIT 1
) istri ON TRUE;
