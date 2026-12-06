'use client';

import { FormEvent, useEffect, useState } from 'react';
import { NIK_KK_REGEX } from '@pt-abc/shared';
import { AlertCircle, CheckCircle2, Save } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { toDateInputValue } from '@/lib/utils';
import { EssKartuKeluarga } from './types';

interface KkFormTabProps {
  activeKk: EssKartuKeluarga | null;
  onSuccess: () => Promise<void>;
}

export function KkFormTab({ activeKk, onSuccess }: KkFormTabProps) {
  const { showToast } = useToast();
  const [noKk, setNoKk] = useState('');
  const [namaKepalaKeluarga, setNamaKepalaKeluarga] = useState('');
  const [alamatKk, setAlamatKk] = useState('');
  const [kelurahanKecamatan, setKelurahanKecamatan] = useState('');
  const [kotaProvinsi, setKotaProvinsi] = useState('');
  const [tanggalTerbitKk, setTanggalTerbitKk] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (activeKk) {
      setNoKk(activeKk.noKk);
      setNamaKepalaKeluarga(activeKk.namaKepalaKeluarga);
      setAlamatKk(activeKk.alamatKk);
      setKelurahanKecamatan(activeKk.kelurahanKecamatan);
      setKotaProvinsi(activeKk.kotaProvinsi);
      setTanggalTerbitKk(toDateInputValue(activeKk.tanggalTerbitKk));
    }
  }, [activeKk]);

  const isNoKkValid = NIK_KK_REGEX.test(noKk.trim());

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedNoKk = noKk.trim();
    if (!NIK_KK_REGEX.test(trimmedNoKk)) {
      setErrorMessage('Nomor Kartu Keluarga wajib tepat 16 digit numerik.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/ess/kk', {
        method: 'PUT',
        body: JSON.stringify({
          no_kk: trimmedNoKk,
          nama_kepala_keluarga: namaKepalaKeluarga.trim(),
          alamat_kk: alamatKk.trim(),
          kelurahan_kecamatan: kelurahanKecamatan.trim(),
          kota_provinsi: kotaProvinsi.trim(),
          tanggal_terbit_kk: tanggalTerbitKk,
        }),
      });
      const msg = 'Data Kartu Keluarga berhasil disimpan.';
      setSuccessMessage(msg);
      showToast(msg, 'success');
      await onSuccess();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal menyimpan data Kartu Keluarga.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14.5px] font-semibold text-[#111827]">
            1. Data Kartu Keluarga (KK)
          </h2>
          <p className="text-[12.5px] text-[#6B7280]">
            Pastikan Nomor KK tepat 16 digit sesuai dokumen resmi Dukcapil.
          </p>
        </div>
        {activeKk && <StatusBadge tone="success">KK Aktif Terdata</StatusBadge>}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-[12.5px] font-medium text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[#86EFAC] bg-[#DCFCE7] p-3 text-[12.5px] font-medium text-[#166534]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="kk-no-kk" className="block text-[12px] font-medium text-[#374151]">
            Nomor Kartu Keluarga (16 Digit) <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-no-kk"
            type="text"
            inputMode="numeric"
            maxLength={16}
            required
            value={noKk}
            onChange={(e) => setNoKk(e.target.value.replace(/\D/g, '').slice(0, 16))}
            placeholder="Contoh: 1371051203190004"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
          {noKk.length > 0 && !isNoKkValid && (
            <p className="mt-1 text-[11.5px] font-medium text-[#991B1B]">
              Nomor KK harus tepat 16 digit angka ({noKk.length}/16).
            </p>
          )}
        </div>

        <div>
          <label htmlFor="kk-kepala" className="block text-[12px] font-medium text-[#374151]">
            Nama Kepala Keluarga <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-kepala"
            type="text"
            required
            maxLength={100}
            value={namaKepalaKeluarga}
            onChange={(e) => setNamaKepalaKeluarga(e.target.value)}
            placeholder="Sesuai Kartu Keluarga"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="kk-alamat" className="block text-[12px] font-medium text-[#374151]">
            Alamat Lengkap KK <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-alamat"
            type="text"
            required
            maxLength={180}
            value={alamatKk}
            onChange={(e) => setAlamatKk(e.target.value)}
            placeholder="Jl. Khatib Sulaiman No. 12, RT 01/RW 02"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label htmlFor="kk-kelurahan" className="block text-[12px] font-medium text-[#374151]">
            Kelurahan / Kecamatan <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-kelurahan"
            type="text"
            required
            maxLength={100}
            value={kelurahanKecamatan}
            onChange={(e) => setKelurahanKecamatan(e.target.value)}
            placeholder="Contoh: Padang Utara"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label htmlFor="kk-kota" className="block text-[12px] font-medium text-[#374151]">
            Kota / Provinsi <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-kota"
            type="text"
            required
            maxLength={100}
            value={kotaProvinsi}
            onChange={(e) => setKotaProvinsi(e.target.value)}
            placeholder="Contoh: Padang, Sumatera Barat"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label htmlFor="kk-tanggal" className="block text-[12px] font-medium text-[#374151]">
            Tanggal Terbit KK <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="kk-tanggal"
            type="date"
            required
            value={tanggalTerbitKk}
            onChange={(e) => setTanggalTerbitKk(e.target.value)}
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div className="flex items-end justify-end pt-2 sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-2 disabled:opacity-60 sm:w-auto"
          >
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{submitting ? 'Menyimpan...' : 'Simpan Data KK'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
