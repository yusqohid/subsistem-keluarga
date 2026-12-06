'use client';

import { FormEvent, useState } from 'react';
import {
  Gender,
  GolonganDarah,
  HubunganPasangan,
  NIK_KK_REGEX,
} from '@pt-abc/shared';
import { AlertCircle, CheckCircle2, Edit3, Flag, Plus, X } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, formatDateId, toDateInputValue } from '@/lib/utils';
import { EssPasangan } from './types';

interface SpouseTabProps {
  spouses: EssPasangan[];
  hasActiveKk: boolean;
  onSuccess: () => Promise<void>;
  onReportEvent: (spouse: EssPasangan) => void;
}

const VERIFICATION_BADGE: Record<string, string> = {
  Terverifikasi: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  'Perlu Revisi': 'border-red-200 bg-red-50 text-red-700',
  Diarsipkan: 'border-slate-200 bg-slate-100 text-slate-600',
  Draft: 'border-amber-200 bg-amber-50 text-amber-800',
};

export function SpouseTab({
  spouses,
  hasActiveKk,
  onSuccess,
  onReportEvent,
}: SpouseTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [nikPasangan, setNikPasangan] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState<Gender>(Gender.P);
  const [tempatTanggalLahir, setTempatTanggalLahir] = useState('');
  const [golonganDarah, setGolonganDarah] = useState<GolonganDarah>(GolonganDarah.O);
  const [pekerjaan, setPekerjaan] = useState('');
  const [statusHubungan, setStatusHubungan] = useState<HubunganPasangan>(HubunganPasangan.Istri);
  const [noBukuNikah, setNoBukuNikah] = useState('');
  const [tanggalMenikah, setTanggalMenikah] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setNikPasangan('');
    setNamaLengkap('');
    setJenisKelamin(Gender.P);
    setTempatTanggalLahir('');
    setGolonganDarah(GolonganDarah.O);
    setPekerjaan('');
    setStatusHubungan(HubunganPasangan.Istri);
    setNoBukuNikah('');
    setTanggalMenikah('');
  }

  function startEdit(spouse: EssPasangan) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditingId(spouse.idPasangan);
    setNikPasangan(spouse.nikPasangan);
    setNamaLengkap(spouse.namaLengkap);
    setJenisKelamin(spouse.jenisKelamin);
    setTempatTanggalLahir(spouse.tempatTanggalLahir);
    setGolonganDarah(spouse.golonganDarah);
    setPekerjaan(spouse.pekerjaan ?? '');
    setStatusHubungan(spouse.statusHubungan);
    setNoBukuNikah(spouse.noBukuNikah);
    setTanggalMenikah(toDateInputValue(spouse.tanggalMenikah));
    setShowForm(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedNik = nikPasangan.trim();
    if (!NIK_KK_REGEX.test(trimmedNik)) {
      setErrorMessage('NIK pasangan wajib tepat 16 digit numerik.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/ess/spouse', {
        method: 'POST',
        body: JSON.stringify({
          nik_pasangan: trimmedNik,
          nama_lengkap: namaLengkap.trim(),
          jenis_kelamin: jenisKelamin,
          tempat_tanggal_lahir: tempatTanggalLahir.trim(),
          golongan_darah: golonganDarah,
          pekerjaan: pekerjaan.trim() || undefined,
          status_hubungan: statusHubungan,
          no_buku_nikah: noBukuNikah.trim(),
          tanggal_menikah: tanggalMenikah,
        }),
      });
      setSuccessMessage(
        editingId
          ? 'Pembaruan data pasangan diajukan sebagai Draft untuk verifikasi HRD.'
          : 'Data pasangan berhasil ditambahkan sebagai Draft.',
      );
      resetForm();
      setShowForm(false);
      await onSuccess();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal menyimpan data pasangan.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isNikValid = NIK_KK_REGEX.test(nikPasangan.trim());

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">2. Data Pasangan</h2>
          <p className="text-sm text-slate-600">
            Status kelayakan tunjangan istri ditetapkan dan diverifikasi oleh HRD melalui sistem.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasActiveKk}
          onClick={() => {
            resetForm();
            setErrorMessage(null);
            setSuccessMessage(null);
            setShowForm((prev) => !prev);
          }}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {showForm ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Tutup Formulir</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Pasangan</span>
            </>
          )}
        </button>
      </div>

      {!hasActiveKk && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Lengkapi dan simpan Kartu Keluarga aktif terlebih dahulu sebelum menambah pasangan.</span>
        </div>
      )}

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

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Ajukan Perubahan Data Pasangan' : 'Tambah Data Pasangan Baru'}
            </h3>
          </div>

          <div>
            <label htmlFor="spouse-nik" className="block text-sm font-medium text-slate-700">
              NIK Pasangan (16 Digit) <span className="text-red-600">*</span>
            </label>
            <input
              id="spouse-nik"
              type="text"
              inputMode="numeric"
              maxLength={16}
              required
              value={nikPasangan}
              onChange={(e) => setNikPasangan(e.target.value.replace(/\D/g, '').slice(0, 16))}
              placeholder="16 digit NIK"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
            {nikPasangan.length > 0 && !isNikValid && (
              <p className="mt-1 text-xs text-red-600">
                NIK harus tepat 16 digit ({nikPasangan.length}/16).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="spouse-nama" className="block text-sm font-medium text-slate-700">
              Nama Lengkap <span className="text-red-600">*</span>
            </label>
            <input
              id="spouse-nama"
              type="text"
              required
              maxLength={100}
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div>
            <label htmlFor="spouse-hubungan" className="block text-sm font-medium text-slate-700">
              Hubungan <span className="text-red-600">*</span>
            </label>
            <select
              id="spouse-hubungan"
              value={statusHubungan}
              onChange={(e) => setStatusHubungan(e.target.value as HubunganPasangan)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <option value={HubunganPasangan.Istri}>Istri</option>
              <option value={HubunganPasangan.Suami}>Suami</option>
            </select>
          </div>

          <div>
            <label htmlFor="spouse-gender" className="block text-sm font-medium text-slate-700">
              Jenis Kelamin <span className="text-red-600">*</span>
            </label>
            <select
              id="spouse-gender"
              value={jenisKelamin}
              onChange={(e) => setJenisKelamin(e.target.value as Gender)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <option value={Gender.P}>Perempuan (P)</option>
              <option value={Gender.L}>Laki-laki (L)</option>
            </select>
          </div>

          <div>
            <label htmlFor="spouse-ttl" className="block text-sm font-medium text-slate-700">
              Tempat &amp; Tanggal Lahir <span className="text-red-600">*</span>
            </label>
            <input
              id="spouse-ttl"
              type="text"
              required
              maxLength={80}
              value={tempatTanggalLahir}
              onChange={(e) => setTempatTanggalLahir(e.target.value)}
              placeholder="Contoh: Padang, 1995-08-14"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div>
            <label htmlFor="spouse-goldar" className="block text-sm font-medium text-slate-700">
              Golongan Darah <span className="text-red-600">*</span>
            </label>
            <select
              id="spouse-goldar"
              value={golonganDarah}
              onChange={(e) => setGolonganDarah(e.target.value as GolonganDarah)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              {Object.values(GolonganDarah).map((gd) => (
                <option key={gd} value={gd}>
                  {gd}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="spouse-buku-nikah" className="block text-sm font-medium text-slate-700">
              Nomor Buku Nikah <span className="text-red-600">*</span>
            </label>
            <input
              id="spouse-buku-nikah"
              type="text"
              required
              maxLength={40}
              value={noBukuNikah}
              onChange={(e) => setNoBukuNikah(e.target.value)}
              placeholder="Contoh: 0241/032/VII/2019"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div>
            <label htmlFor="spouse-tgl-nikah" className="block text-sm font-medium text-slate-700">
              Tanggal Menikah <span className="text-red-600">*</span>
            </label>
            <input
              id="spouse-tgl-nikah"
              type="date"
              required
              value={tanggalMenikah}
              onChange={(e) => setTanggalMenikah(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="spouse-pekerjaan" className="block text-sm font-medium text-slate-700">
              Pekerjaan (Opsional)
            </label>
            <input
              id="spouse-pekerjaan"
              type="text"
              maxLength={60}
              value={pekerjaan}
              onChange={(e) => setPekerjaan(e.target.value)}
              placeholder="Contoh: Ibu Rumah Tangga / Guru"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Pasangan'}
            </button>
          </div>
        </form>
      )}

      {spouses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
          Belum ada data pasangan tercatat.
        </div>
      ) : (
        <div className="space-y-3">
          {spouses.map((spouse) => (
            <div
              key={spouse.idPasangan}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{spouse.namaLengkap}</h3>
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {spouse.statusHubungan}
                    </span>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs font-medium',
                        VERIFICATION_BADGE[spouse.statusVerifikasi] ??
                          'border-slate-200 bg-slate-50 text-slate-700',
                      )}
                    >
                      {spouse.statusVerifikasi}
                    </span>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs font-semibold',
                        spouse.berhakTunjIstri
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-100 text-slate-600',
                      )}
                    >
                      {spouse.berhakTunjIstri ? 'Tunj. Istri: Berhak' : 'Tunj. Istri: Tidak Berhak'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-3">
                    <p>NIK: <span className="font-mono text-slate-800">{spouse.nikPasangan}</span></p>
                    <p>No. Buku Nikah: {spouse.noBukuNikah}</p>
                    <p>Tgl Menikah: {formatDateId(spouse.tanggalMenikah)}</p>
                    <p>Gol. Darah: {spouse.golonganDarah}</p>
                    <p>Status Perkawinan: {spouse.statusPerkawinan}</p>
                    <p>Status Hidup: {spouse.statusHidup}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(spouse)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReportEvent(spouse)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Laporkan Peristiwa</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
