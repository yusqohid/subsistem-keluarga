'use client';

import { FormEvent, useState } from 'react';
import {
  Gender,
  GolonganDarah,
  NIK_KK_REGEX,
  StatusAnak,
} from '@pt-abc/shared';
import { AlertCircle, CheckCircle2, Edit3, Flag, Plus, X } from 'lucide-react';
import {
  StatusBadge,
  StatusTone,
  getVerificationTone,
} from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateId, toDateInputValue } from '@/lib/utils';
import { EssAnak } from './types';

interface ChildrenTabProps {
  childrenList: EssAnak[];
  hasActiveKk: boolean;
  onSuccess: () => Promise<void>;
  onReportEvent: (child: EssAnak) => void;
}

function getChildPriorityBadge(child: EssAnak): {
  label: string;
  tone: StatusTone;
  dot?: boolean;
} {
  if (child.berhakTunjAnak && child.urutanPrioritas === 1) {
    return { label: 'Prioritas 1 (Berhak)', tone: 'success' };
  }
  if (child.berhakTunjAnak && child.urutanPrioritas === 2) {
    return { label: 'Prioritas 2 (Berhak)', tone: 'success' };
  }
  if (!child.berhakTunjAnak && child.urutanPrioritas !== null && child.urutanPrioritas >= 3) {
    return { label: `Cadangan (Urutan ${child.urutanPrioritas})`, tone: 'info' };
  }
  if (
    child.statusHidup === 'Wafat' ||
    child.statusPernikahan === 'Menikah' ||
    child.statusVerifikasi === 'Diarsipkan' ||
    (child.statusVerifikasi === 'Terverifikasi' && !child.berhakTunjAnak)
  ) {
    return { label: 'Gugur', tone: 'danger', dot: true };
  }
  return {
    label: child.statusVerifikasi || 'Pending',
    tone: 'warning',
  };
}

export function ChildrenTab({
  childrenList,
  hasActiveKk,
  onSuccess,
  onReportEvent,
}: ChildrenTabProps) {
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [nikAnak, setNikAnak] = useState('');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState<Gender>(Gender.L);
  const [anakKe, setAnakKe] = useState('1');
  const [tempatLahir, setTempatLahir] = useState('');
  const [tanggalLahir, setTanggalLahir] = useState('');
  const [golonganDarah, setGolonganDarah] = useState<GolonganDarah>(GolonganDarah.O);
  const [statusAnak, setStatusAnak] = useState<StatusAnak>(StatusAnak.Kandung);
  const [noAktaLahir, setNoAktaLahir] = useState('');
  const [statusPendidikan, setStatusPendidikan] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setNikAnak('');
    setNamaLengkap('');
    setJenisKelamin(Gender.L);
    setAnakKe('1');
    setTempatLahir('');
    setTanggalLahir('');
    setGolonganDarah(GolonganDarah.O);
    setStatusAnak(StatusAnak.Kandung);
    setNoAktaLahir('');
    setStatusPendidikan('');
  }

  function startEdit(child: EssAnak) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setEditingId(child.idAnak);
    setNikAnak(child.nikAnak);
    setNamaLengkap(child.namaLengkap);
    setJenisKelamin(child.jenisKelamin);
    setAnakKe(String(child.anakKe));
    setTempatLahir(child.tempatLahir);
    setTanggalLahir(toDateInputValue(child.tanggalLahir));
    setGolonganDarah(child.golonganDarah);
    setStatusAnak(child.statusAnak);
    setNoAktaLahir(child.noAktaLahir);
    setStatusPendidikan(child.statusPendidikan ?? '');
    setShowForm(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedNik = nikAnak.trim();
    if (!NIK_KK_REGEX.test(trimmedNik)) {
      setErrorMessage('NIK anak wajib tepat 16 digit numerik.');
      return;
    }

    const parsedAnakKe = Number.parseInt(anakKe, 10);
    if (Number.isNaN(parsedAnakKe) || parsedAnakKe < 1) {
      setErrorMessage('Urutan anak (anak ke-) minimal 1.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = editingId ? `/ess/children/${editingId}` : '/ess/children';
      const method = editingId ? 'PUT' : 'POST';
      await apiFetch(endpoint, {
        method,
        body: JSON.stringify({
          nik_anak: trimmedNik,
          nama_lengkap: namaLengkap.trim(),
          jenis_kelamin: jenisKelamin,
          anak_ke: parsedAnakKe,
          tempat_lahir: tempatLahir.trim(),
          tanggal_lahir: tanggalLahir,
          golongan_darah: golonganDarah,
          status_anak: statusAnak,
          no_akta_lahir: noAktaLahir.trim(),
          status_pendidikan: statusPendidikan.trim() || undefined,
        }),
      });
      const msg = editingId
        ? 'Pembaruan data anak diajukan sebagai Draft untuk verifikasi HRD.'
        : 'Data anak berhasil ditambahkan sebagai Draft.';
      setSuccessMessage(msg);
      showToast(msg, 'success');
      resetForm();
      setShowForm(false);
      await onSuccess();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal menyimpan data anak.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isNikValid = NIK_KK_REGEX.test(nikAnak.trim());

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14.5px] font-semibold text-[#111827]">3. Data Anak</h2>
          <p className="text-[12.5px] text-[#6B7280]">
            Prioritas kuota maksimal 2 anak (Prioritas 1, Prioritas 2, Cadangan, atau Gugur) dievaluasi otomatis oleh sistem.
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
              <span>Tambah Anak</span>
            </>
          )}
        </button>
      </div>

      {!hasActiveKk && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-[12.5px] font-medium text-[#9A3412]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Lengkapi dan simpan Kartu Keluarga aktif terlebih dahulu sebelum menambah anak.</span>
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
              {editingId ? 'Ajukan Perubahan Data Anak' : 'Tambah Data Anak Baru'}
            </h3>
          </div>

          <div>
            <label htmlFor="child-nik" className="block text-[12px] font-medium text-[#374151]">
              NIK Anak (16 Digit) <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-nik"
              type="text"
              inputMode="numeric"
              maxLength={16}
              required
              value={nikAnak}
              onChange={(e) => setNikAnak(e.target.value.replace(/\D/g, '').slice(0, 16))}
              placeholder="16 digit NIK anak"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
            {nikAnak.length > 0 && !isNikValid && (
              <p className="mt-1 text-[11.5px] font-medium text-[#991B1B]">
                NIK harus tepat 16 digit ({nikAnak.length}/16).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="child-nama" className="block text-[12px] font-medium text-[#374151]">
              Nama Lengkap <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-nama"
              type="text"
              required
              maxLength={100}
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="child-gender" className="block text-[12px] font-medium text-[#374151]">
              Jenis Kelamin <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="child-gender"
              value={jenisKelamin}
              onChange={(e) => setJenisKelamin(e.target.value as Gender)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <option value={Gender.L}>Laki-laki (L)</option>
              <option value={Gender.P}>Perempuan (P)</option>
            </select>
          </div>

          <div>
            <label htmlFor="child-anak-ke" className="block text-[12px] font-medium text-[#374151]">
              Anak Ke- <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-anak-ke"
              type="number"
              min={1}
              required
              value={anakKe}
              onChange={(e) => setAnakKe(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="child-tempat" className="block text-[12px] font-medium text-[#374151]">
              Tempat Lahir <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-tempat"
              type="text"
              required
              maxLength={60}
              value={tempatLahir}
              onChange={(e) => setTempatLahir(e.target.value)}
              placeholder="Contoh: Padang"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="child-tgl" className="block text-[12px] font-medium text-[#374151]">
              Tanggal Lahir <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-tgl"
              type="date"
              required
              value={tanggalLahir}
              onChange={(e) => setTanggalLahir(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <label htmlFor="child-goldar" className="block text-[12px] font-medium text-[#374151]">
              Golongan Darah <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="child-goldar"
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
            <label htmlFor="child-status" className="block text-[12px] font-medium text-[#374151]">
              Status Anak <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="child-status"
              value={statusAnak}
              onChange={(e) => setStatusAnak(e.target.value as StatusAnak)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              {Object.values(StatusAnak).map((sa) => (
                <option key={sa} value={sa}>
                  {sa}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="child-akta" className="block text-[12px] font-medium text-[#374151]">
              Nomor Akta Lahir <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="child-akta"
              type="text"
              required
              maxLength={40}
              value={noAktaLahir}
              onChange={(e) => setNoAktaLahir(e.target.value)}
              placeholder="Contoh: 1371-LU-01032020-0012"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="child-pendidikan" className="block text-[12px] font-medium text-[#374151]">
                Status Pendidikan
              </label>
              <span className="text-[11px] font-medium text-[#6B7280]">Opsional</span>
            </div>
            <input
              id="child-pendidikan"
              type="text"
              maxLength={40}
              value={statusPendidikan}
              onChange={(e) => setStatusPendidikan(e.target.value)}
              placeholder="Contoh: SD / SMP / SMA"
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
              {submitting ? 'Menyimpan...' : 'Simpan Anak'}
            </button>
          </div>
        </form>
      )}

      {childrenList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-6 text-center text-[13px] text-[#4B5563]">
          Belum ada data anak tercatat. Gunakan tombol Tambah Anak untuk mendaftarkan anak kandung, tiri, atau angkat.
        </div>
      ) : (
        <div className="space-y-3">
          {childrenList.map((child) => {
            const badge = getChildPriorityBadge(child);
            const canEdit =
              child.statusVerifikasi === 'Draft' ||
              child.statusVerifikasi === 'Perlu Revisi';
            return (
              <div
                key={child.idAnak}
                className="rounded-xl border border-[#E5E7EB] bg-white p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-semibold text-[#111827]">
                        {child.namaLengkap}
                      </h3>
                      <StatusBadge tone="neutral">
                        Anak ke-{child.anakKe} ({child.statusAnak})
                      </StatusBadge>
                      <StatusBadge tone={badge.tone} dot={badge.dot}>
                        {badge.label}
                      </StatusBadge>
                      <StatusBadge tone={getVerificationTone(child.statusVerifikasi)}>
                        Verifikasi: {child.statusVerifikasi}
                      </StatusBadge>
                    </div>

                    <div className="grid grid-cols-1 gap-x-6 gap-y-1 text-[12px] text-[#4B5563] sm:grid-cols-2 lg:grid-cols-3">
                      <p>
                        NIK:{' '}
                        <span className="font-mono font-medium tabular-nums text-[#111827]">
                          {child.nikAnak}
                        </span>
                      </p>
                      <p className="tabular-nums">
                        Lahir: {child.tempatLahir}, {formatDateId(child.tanggalLahir)}
                      </p>
                      <p className="font-mono text-[11.5px]">No. Akta: {child.noAktaLahir}</p>
                      <p>Gol. Darah: {child.golonganDarah}</p>
                      <p>Status Nikah: {child.statusPernikahan}</p>
                      <p>Status Hidup: {child.statusHidup}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => startEdit(child)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                      >
                        <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReportEvent(child)}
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
