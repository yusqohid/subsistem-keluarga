'use client';

import { FormEvent, useState } from 'react';
import {
  Gender,
  GolonganDarah,
  HubunganPasangan,
  NIK_KK_REGEX,
} from '@pt-abc/shared';
import { AlertCircle, CheckCircle2, Edit3, Flag, Plus, X } from 'lucide-react';
import { StatusBadge, getVerificationTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateId, toDateInputValue } from '@/lib/utils';
import { EssPasangan } from './types';

interface SpouseTabProps {
  spouses: EssPasangan[];
  hasActiveKk: boolean;
  onSuccess: () => Promise<void>;
  onReportEvent: (spouse: EssPasangan) => void;
}

export function SpouseTab({
  spouses,
  hasActiveKk,
  onSuccess,
  onReportEvent,
}: SpouseTabProps) {
  const { showToast } = useToast();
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
      const endpoint = editingId ? `/ess/spouse/${editingId}` : '/ess/spouse';
      const method = editingId ? 'PUT' : 'POST';
      await apiFetch(endpoint, {
        method,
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
      const msg = editingId
        ? 'Pembaruan data pasangan diajukan sebagai Draft untuk verifikasi HRD.'
        : 'Data pasangan berhasil ditambahkan sebagai Draft.';
      setSuccessMessage(msg);
      showToast(msg, 'success');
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
          <h2 className="text-[14.5px] font-semibold text-[#111827]">2. Data Pasangan</h2>
          <p className="text-[12.5px] text-[#6B7280]">
            Aturan RB-01: Tunjangan istri hanya aktif bagi pegawai pria dengan istri hidup terverifikasi.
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
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50 sm:w-auto"
        >
          {showForm ? (
            <>
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Tutup Formulir</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Tambah Pasangan</span>
            </>
          )}
        </button>
      </div>

      {!hasActiveKk && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-[12.5px] font-medium text-[#9A3412]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Lengkapi dan simpan Kartu Keluarga aktif terlebih dahulu sebelum menambah pasangan.</span>
        </div>
      )}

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

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h3 className="text-[13.5px] font-semibold text-[#111827]">
              {editingId ? 'Ajukan Perubahan Data Pasangan' : 'Tambah Data Pasangan Baru'}
            </h3>
          </div>

          <div>
            <label htmlFor="spouse-nik" className="block text-[12px] font-medium text-[#374151]">
              NIK Pasangan (16 Digit) <span className="text-[#991B1B]">*</span>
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
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
            {nikPasangan.length > 0 && !isNikValid && (
              <p className="mt-1 text-[11.5px] font-medium text-[#991B1B]">
                NIK harus tepat 16 digit ({nikPasangan.length}/16).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="spouse-nama" className="block text-[12px] font-medium text-[#374151]">
              Nama Lengkap <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="spouse-nama"
              type="text"
              required
              maxLength={100}
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="spouse-hubungan" className="block text-[12px] font-medium text-[#374151]">
              Hubungan <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="spouse-hubungan"
              value={statusHubungan}
              onChange={(e) => setStatusHubungan(e.target.value as HubunganPasangan)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <option value={HubunganPasangan.Istri}>Istri</option>
              <option value={HubunganPasangan.Suami}>Suami</option>
            </select>
          </div>

          <div>
            <label htmlFor="spouse-gender" className="block text-[12px] font-medium text-[#374151]">
              Jenis Kelamin <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="spouse-gender"
              value={jenisKelamin}
              onChange={(e) => setJenisKelamin(e.target.value as Gender)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <option value={Gender.P}>Perempuan (P)</option>
              <option value={Gender.L}>Laki-laki (L)</option>
            </select>
          </div>

          <div>
            <label htmlFor="spouse-ttl" className="block text-[12px] font-medium text-[#374151]">
              Tempat &amp; Tanggal Lahir <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="spouse-ttl"
              type="text"
              required
              maxLength={80}
              value={tempatTanggalLahir}
              onChange={(e) => setTempatTanggalLahir(e.target.value)}
              placeholder="Contoh: Padang, 1995-08-14"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="spouse-goldar" className="block text-[12px] font-medium text-[#374151]">
              Golongan Darah <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="spouse-goldar"
              value={golonganDarah}
              onChange={(e) => setGolonganDarah(e.target.value as GolonganDarah)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              {Object.values(GolonganDarah).map((gd) => (
                <option key={gd} value={gd}>
                  {gd}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="spouse-buku-nikah" className="block text-[12px] font-medium text-[#374151]">
              Nomor Buku Nikah <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="spouse-buku-nikah"
              type="text"
              required
              maxLength={40}
              value={noBukuNikah}
              onChange={(e) => setNoBukuNikah(e.target.value)}
              placeholder="Contoh: 0241/032/VII/2019"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="spouse-tgl-nikah" className="block text-[12px] font-medium text-[#374151]">
              Tanggal Menikah <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="spouse-tgl-nikah"
              type="date"
              required
              value={tanggalMenikah}
              onChange={(e) => setTanggalMenikah(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between">
              <label htmlFor="spouse-pekerjaan" className="block text-[12px] font-medium text-[#374151]">
                Pekerjaan
              </label>
              <span className="text-[11px] font-medium text-[#6B7280]">Opsional</span>
            </div>
            <input
              id="spouse-pekerjaan"
              type="text"
              maxLength={60}
              value={pekerjaan}
              onChange={(e) => setPekerjaan(e.target.value)}
              placeholder="Contoh: Ibu Rumah Tangga / Guru"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Pasangan'}
            </button>
          </div>
        </form>
      )}

      {spouses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-6 text-center text-[13px] text-[#4B5563]">
          Belum ada data pasangan tercatat. Gunakan tombol Tambah Pasangan setelah Kartu Keluarga aktif tersimpan.
        </div>
      ) : (
        <div className="space-y-3">
          {spouses.map((spouse) => {
            const canEdit =
              spouse.statusVerifikasi === 'Draft' ||
              spouse.statusVerifikasi === 'Perlu Revisi';
            return (
              <div
                key={spouse.idPasangan}
                className="rounded-xl border border-[#E5E7EB] bg-white p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-[#111827]">
                        {spouse.namaLengkap}
                      </h3>
                      <StatusBadge tone="neutral">{spouse.statusHubungan}</StatusBadge>
                      <StatusBadge
                        tone={getVerificationTone(spouse.statusVerifikasi)}
                        dot={spouse.statusVerifikasi === 'Perlu Revisi'}
                      >
                        {spouse.statusVerifikasi}
                      </StatusBadge>
                      <StatusBadge
                        tone={spouse.display_status?.tone ?? (spouse.berhakTunjIstri ? 'success' : 'neutral')}
                      >
                        {spouse.display_status
                          ? `Tunj. Istri: ${spouse.display_status.label}`
                          : spouse.berhakTunjIstri
                            ? 'Tunj. Istri: Berhak'
                            : 'Tunj. Istri: Tidak Berhak'}
                      </StatusBadge>
                    </div>
                    <div className="grid grid-cols-1 gap-x-6 gap-y-1 text-[12px] text-[#4B5563] sm:grid-cols-2 lg:grid-cols-3">
                      <p>
                        NIK:{' '}
                        <span className="font-mono font-medium tabular-nums text-[#111827]">
                          {spouse.nikPasangan}
                        </span>
                      </p>
                      <p className="tabular-nums">No. Buku Nikah: {spouse.noBukuNikah}</p>
                      <p className="tabular-nums">Tgl Menikah: {formatDateId(spouse.tanggalMenikah)}</p>
                      <p>Gol. Darah: {spouse.golonganDarah}</p>
                      <p>Status Perkawinan: {spouse.statusPerkawinan}</p>
                      <p>Status Hidup: {spouse.statusHidup}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => startEdit(spouse)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReportEvent(spouse)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#FDBA74] bg-[#FFEDD5] px-3 py-1.5 text-[12.5px] font-medium text-[#9A3412] hover:bg-[#FED7AA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                    >
                      <Flag className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Laporkan Peristiwa</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
