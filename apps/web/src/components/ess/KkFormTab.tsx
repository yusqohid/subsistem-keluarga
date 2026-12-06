'use client';

import { FormEvent, useEffect, useState } from 'react';
import { NIK_KK_REGEX } from '@pt-abc/shared';
import { CheckCircle2, AlertCircle, Save } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { toDateInputValue } from '@/lib/utils';
import { EssKartuKeluarga } from './types';

interface KkFormTabProps {
  activeKk: EssKartuKeluarga | null;
  onSuccess: () => Promise<void>;
}

export function KkFormTab({ activeKk, onSuccess }: KkFormTabProps) {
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
      setSuccessMessage('Data Kartu Keluarga berhasil disimpan.');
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
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">1. Data Kartu Keluarga (KK)</h2>
          <p className="text-sm text-slate-600">
            Pastikan Nomor KK tepat 16 digit sesuai dokumen resmi Dukcapil.
          </p>
        </div>
        {activeKk && (
          <span className="inline-flex w-fit items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            KK Aktif Terdata
          </span>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="kk-no-kk" className="block text-sm font-medium text-slate-700">
            Nomor Kartu Keluarga (16 Digit) <span className="text-red-600">*</span>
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
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
          {noKk.length > 0 && !isNoKkValid && (
            <p className="mt-1 text-xs text-red-600">
              Nomor KK harus tepat 16 digit angka ({noKk.length}/16).
            </p>
          )}
        </div>

        <div>
          <label htmlFor="kk-kepala" className="block text-sm font-medium text-slate-700">
            Nama Kepala Keluarga <span className="text-red-600">*</span>
          </label>
          <input
            id="kk-kepala"
            type="text"
            required
            maxLength={100}
            value={namaKepalaKeluarga}
            onChange={(e) => setNamaKepalaKeluarga(e.target.value)}
            placeholder="Sesuai Kartu Keluarga"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="kk-alamat" className="block text-sm font-medium text-slate-700">
            Alamat Lengkap KK <span className="text-red-600">*</span>
          </label>
          <input
            id="kk-alamat"
            type="text"
            required
            maxLength={180}
            value={alamatKk}
            onChange={(e) => setAlamatKk(e.target.value)}
            placeholder="Jl. Khatib Sulaiman No. 12, RT 01/RW 02"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label htmlFor="kk-kelurahan" className="block text-sm font-medium text-slate-700">
            Kelurahan / Kecamatan <span className="text-red-600">*</span>
          </label>
          <input
            id="kk-kelurahan"
            type="text"
            required
            maxLength={100}
            value={kelurahanKecamatan}
            onChange={(e) => setKelurahanKecamatan(e.target.value)}
            placeholder="Contoh: Padang Utara"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label htmlFor="kk-kota" className="block text-sm font-medium text-slate-700">
            Kota / Provinsi <span className="text-red-600">*</span>
          </label>
          <input
            id="kk-kota"
            type="text"
            required
            maxLength={100}
            value={kotaProvinsi}
            onChange={(e) => setKotaProvinsi(e.target.value)}
            placeholder="Contoh: Padang, Sumatera Barat"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label htmlFor="kk-tanggal" className="block text-sm font-medium text-slate-700">
            Tanggal Terbit KK <span className="text-red-600">*</span>
          </label>
          <input
            id="kk-tanggal"
            type="date"
            required
            value={tanggalTerbitKk}
            onChange={(e) => setTanggalTerbitKk(e.target.value)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div className="flex items-end justify-end sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Menyimpan...' : 'Simpan Data KK'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
