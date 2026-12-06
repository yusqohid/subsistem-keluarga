'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { NIK_KK_REGEX } from '@pt-abc/shared';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ApiError, apiFetch, getStoredToken } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';
import { VerificationQueueItem } from './types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface SideBySideReviewProps {
  isReadOnly?: boolean;
  onActionComplete?: () => Promise<void> | void;
}

function getDigitStatusBadge(value: string | null | undefined, label: string) {
  const valid = Boolean(value && NIK_KK_REGEX.test(value));
  return {
    label,
    value: value || 'Belum diisi',
    valid,
  };
}

export function SideBySideReview({
  isReadOnly = false,
  onActionComplete,
}: SideBySideReviewProps) {
  const [queue, setQueue] = useState<VerificationQueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);

  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const data = await apiFetch<VerificationQueueItem[]>('/hrd/verifications');
      setQueue(data);
      setSelectedId((prev) => {
        if (prev && data.some((item) => item.idDokumen === prev)) {
          return prev;
        }
        return data[0]?.idDokumen ?? null;
      });
    } catch (error) {
      setLoadError(
        error instanceof ApiError
          ? error.message
          : 'Gagal memuat antrean verifikasi dokumen HRD.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const selectedItem = useMemo(
    () => queue.find((item) => item.idDokumen === selectedId) ?? null,
    [queue, selectedId],
  );

  const loadPreview = useCallback(async (docId: number, fallbackMime: string) => {
    setPreviewLoading(true);
    setPreviewError(null);
    setZoomPercent(100);

    try {
      const token = getStoredToken();
      const response = await fetch(`${API_BASE_URL}/documents/${docId}/preview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`Dokumen gagal dimuat (HTTP ${response.status}).`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewMime(blob.type || fallbackMime);
      setPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return objectUrl;
      });
    } catch (error) {
      setPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      setPreviewError(
        error instanceof Error
          ? error.message
          : 'Gagal memuat pratinjau dokumen legal.',
      );
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedItem) {
      setPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      return;
    }
    void loadPreview(selectedItem.idDokumen, selectedItem.mimeType);
  }, [selectedItem, loadPreview]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!rejectModalOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setRejectModalOpen(false);
        setRejectError(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rejectModalOpen]);

  async function handleApprove() {
    if (!selectedItem || isReadOnly) {
      return;
    }
    setFeedback(null);
    setActionLoading(true);
    try {
      await apiFetch(`/hrd/verifications/${selectedItem.idDokumen}/approve`, {
        method: 'POST',
      });
      setFeedback({
        type: 'success',
        message: `Dokumen ${selectedItem.jenisDokumen} (${selectedItem.pegawai.namaPegawai}) disetujui dan kelayakan telah diperbarui.`,
      });
      await fetchQueue();
      if (onActionComplete) {
        await onActionComplete();
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Gagal menyetujui verifikasi dokumen.',
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRejectSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedItem || isReadOnly) {
      return;
    }

    const trimmed = rejectNote.trim();
    if (trimmed.length < 5) {
      setRejectError('Catatan revisi wajib diisi minimal 5 karakter agar pegawai memahami perbaikan yang diperlukan.');
      return;
    }

    setRejectError(null);
    setFeedback(null);
    setActionLoading(true);
    try {
      await apiFetch(`/hrd/verifications/${selectedItem.idDokumen}/reject`, {
        method: 'POST',
        body: JSON.stringify({ catatan_revisi: trimmed }),
      });
      setRejectModalOpen(false);
      setRejectNote('');
      setFeedback({
        type: 'success',
        message: `Dokumen ${selectedItem.jenisDokumen} (${selectedItem.pegawai.namaPegawai}) dikembalikan untuk revisi.`,
      });
      await fetchQueue();
      if (onActionComplete) {
        await onActionComplete();
      }
    } catch (error) {
      setRejectError(
        error instanceof ApiError
          ? error.message
          : 'Gagal mengembalikan dokumen untuk revisi.',
      );
    } finally {
      setActionLoading(false);
    }
  }

  function handleDownloadPreview() {
    if (!previewUrl || !selectedItem) {
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = previewUrl;
    const ext = previewMime.includes('pdf')
      ? 'pdf'
      : previewMime.includes('png')
        ? 'png'
        : 'jpg';
    anchor.download = `${selectedItem.pegawai.nip}_${selectedItem.jenisDokumen}.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
        <p className="mt-3 text-sm font-medium text-[#1C1917]">
          Memuat antrean verifikasi dokumen keluarga...
        </p>
        <p className="mt-1 text-xs text-stone-600">
          Mengambil daftar pengajuan berstatus Menunggu dari server HRIS.
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-rose-900">
              Gagal Memuat Antrean Verifikasi
            </h2>
            <p className="mt-1 text-sm text-rose-800">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchQueue()}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba Muat Ulang</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (queue.length === 0) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-[#1C1917]">
          Antrean Verifikasi Kosong
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Seluruh dokumen pengajuan keluarga berstatus Menunggu telah diproses. Periksa kembali secara berkala atau muat ulang antrean.
        </p>
        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Muat Ulang Antrean</span>
        </button>
      </div>
    );
  }

  const activeKk =
    selectedItem?.pegawai.kartuKeluarga.find((kk) => kk.statusAktif) ??
    selectedItem?.pegawai.kartuKeluarga[0] ??
    null;

  const digitChecks = selectedItem
    ? [
        getDigitStatusBadge(activeKk?.noKk, 'Nomor KK (16 digit)'),
        ...selectedItem.pegawai.dataPasangan.map((p) =>
          getDigitStatusBadge(p.nikPasangan, `NIK Pasangan: ${p.namaLengkap}`),
        ),
        ...selectedItem.pegawai.dataAnak.map((a) =>
          getDigitStatusBadge(a.nikAnak, `NIK Anak ke-${a.anakKe}: ${a.namaLengkap}`),
        ),
      ]
    : [];

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900',
          )}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <label
            htmlFor="verification-queue-select"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Pilih Dokumen Antrean ({queue.length} Menunggu)
          </label>
          <select
            id="verification-queue-select"
            value={selectedId ?? ''}
            onChange={(event) => setSelectedId(Number(event.target.value))}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            {queue.map((item) => (
              <option key={item.idDokumen} value={item.idDokumen}>
                {item.pegawai.nip} | {item.pegawai.namaPegawai} ({item.pegawai.divisi}) :{' '}
                {item.jenisDokumen} ({item.nomorDokumen})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Segarkan</span>
        </button>
      </div>

      {selectedItem && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section
            aria-label="Panel Kiri: Data Pengajuan Keluarga"
            className="space-y-4 rounded-xl border border-stone-200 bg-white p-5 lg:col-span-5"
          >
            <div className="border-b border-stone-200 pb-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#0F766E]">
                    Pemohon Verifikasi
                  </p>
                  <h2 className="mt-0.5 text-base font-semibold text-[#1C1917]">
                    {selectedItem.pegawai.namaPegawai}
                  </h2>
                  <p className="text-xs text-stone-600">
                    NIP {selectedItem.pegawai.nip} | {selectedItem.pegawai.divisi} |{' '}
                    {selectedItem.pegawai.jabatan}
                  </p>
                </div>
                <span className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  {selectedItem.statusValidasi}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-stone-200 bg-[#F8F7F4] p-3 text-xs">
                <div>
                  <dt className="text-stone-600">Jenis Dokumen</dt>
                  <dd className="font-semibold text-[#1C1917]">{selectedItem.jenisDokumen}</dd>
                </div>
                <div>
                  <dt className="text-stone-600">Nomor Dokumen</dt>
                  <dd className="font-mono font-semibold text-[#1C1917]">
                    {selectedItem.nomorDokumen}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-600">Gender Pegawai</dt>
                  <dd className="font-semibold text-[#1C1917]">
                    {selectedItem.pegawai.jenisKelamin === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-600">Tanggal Unggah</dt>
                  <dd className="font-semibold text-[#1C1917]">
                    {formatDateId(selectedItem.tanggalUnggah)}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
                Indikator Validasi Format 16 Digit
              </h3>
              {digitChecks.length === 0 ? (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Belum ada data KK, pasangan, atau anak yang tersimpan pada profil pegawai ini.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {digitChecks.map((check, idx) => (
                    <li
                      key={`${check.label}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#1C1917]">{check.label}</p>
                        <p className="font-mono text-stone-600">{check.value}</p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold',
                          check.valid
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-800',
                        )}
                      >
                        {check.valid ? 'Valid 16 Digit' : 'Periksa Digit'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3 border-t border-stone-200 pt-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
                  Kartu Keluarga Aktif
                </h3>
                {activeKk ? (
                  <div className="mt-1.5 rounded-lg border border-stone-200 bg-[#F8F7F4] p-3 text-xs text-[#1C1917]">
                    <p className="font-semibold">
                      No. KK: <span className="font-mono">{activeKk.noKk}</span>
                    </p>
                    <p className="mt-0.5 text-stone-700">
                      Kepala Keluarga: {activeKk.namaKepalaKeluarga}
                    </p>
                    <p className="mt-0.5 text-stone-600">
                      {activeKk.alamatKk}, {activeKk.kelurahanKecamatan}, {activeKk.kotaProvinsi}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-stone-600">Belum ada Kartu Keluarga aktif.</p>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
                  Data Pasangan ({selectedItem.pegawai.dataPasangan.length})
                </h3>
                {selectedItem.pegawai.dataPasangan.length === 0 ? (
                  <p className="mt-1 text-xs text-stone-600">Tidak ada data pasangan.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {selectedItem.pegawai.dataPasangan.map((spouse) => (
                      <li
                        key={spouse.idPasangan}
                        className="rounded-lg border border-stone-200 p-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-[#1C1917]">
                            {spouse.namaLengkap} ({spouse.statusHubungan})
                          </span>
                          <span
                            className={cn(
                              'rounded border px-1.5 py-0.5 text-[11px] font-semibold',
                              spouse.berhakTunjIstri
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-stone-200 bg-stone-100 text-stone-700',
                            )}
                          >
                            {spouse.berhakTunjIstri ? 'Berhak Tunj. Istri' : 'Tidak Berhak'}
                          </span>
                        </div>
                        <p className="mt-1 text-stone-600">
                          Status: {spouse.statusPerkawinan} | {spouse.statusHidup} | Verifikasi:{' '}
                          {spouse.statusVerifikasi}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
                  Data Anak ({selectedItem.pegawai.dataAnak.length})
                </h3>
                {selectedItem.pegawai.dataAnak.length === 0 ? (
                  <p className="mt-1 text-xs text-stone-600">Tidak ada data anak.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {selectedItem.pegawai.dataAnak.map((child) => (
                      <li
                        key={child.idAnak}
                        className="rounded-lg border border-stone-200 p-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-[#1C1917]">
                            Anak ke-{child.anakKe}: {child.namaLengkap} ({child.statusAnak})
                          </span>
                          <span
                            className={cn(
                              'rounded border px-1.5 py-0.5 text-[11px] font-semibold',
                              child.berhakTunjAnak
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-amber-200 bg-amber-50 text-amber-900',
                            )}
                          >
                            {child.berhakTunjAnak
                              ? `Berhak (Prioritas ${child.urutanPrioritas ?? '-'})`
                              : child.urutanPrioritas && child.urutanPrioritas >= 3
                                ? `Cadangan (Urutan ${child.urutanPrioritas})`
                                : 'Tidak Berhak'}
                          </span>
                        </div>
                        <p className="mt-1 text-stone-600">
                          Lahir: {formatDateId(child.tanggalLahir)} | {child.statusPernikahan} |{' '}
                          Verifikasi: {child.statusVerifikasi}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {!isReadOnly && (
              <div className="flex flex-col gap-2.5 border-t border-stone-200 pt-4 sm:flex-row">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void handleApprove()}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{actionLoading ? 'Memproses...' : 'Setujui & Verifikasi'}</span>
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setRejectError(null);
                    setRejectModalOpen(true);
                  }}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Kembalikan Revisi</span>
                </button>
              </div>
            )}
          </section>

          <section
            aria-label="Panel Kanan: Pratinjau Dokumen Legal"
            className="flex flex-col rounded-xl border border-stone-200 bg-white p-5 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#1C1917]">
                  Pratinjau Dokumen Legal ({zoomPercent}%)
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.max(50, z - 25))}
                  disabled={!previewUrl || zoomPercent <= 50}
                  aria-label="Perkecil pratinjau dokumen"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-300 bg-white text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50"
                >
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent(100)}
                  disabled={!previewUrl}
                  aria-label="Reset zoom ke 100 persen"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>100%</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.min(250, z + 25))}
                  disabled={!previewUrl || zoomPercent >= 250}
                  aria-label="Perbesar pratinjau dokumen"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-300 bg-white text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50"
                >
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPreview}
                  disabled={!previewUrl}
                  aria-label="Unduh dokumen legal"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Unduh</span>
                </button>
              </div>
            </div>

            <div className="mt-4 flex min-h-[420px] flex-1 items-center justify-center overflow-auto rounded-lg border border-stone-200 bg-[#F8F7F4] p-3">
              {previewLoading && (
                <div className="text-center">
                  <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
                  <p className="mt-2 text-xs text-stone-700">
                    Mengunduh stream dokumen terenkripsi...
                  </p>
                </div>
              )}

              {!previewLoading && previewError && (
                <div className="max-w-sm rounded-lg border border-rose-200 bg-rose-50 p-4 text-center">
                  <ShieldAlert className="mx-auto h-6 w-6 text-rose-700" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-rose-900">
                    Pratinjau Tidak Tersedia
                  </p>
                  <p className="mt-1 text-xs text-rose-800">{previewError}</p>
                  <button
                    type="button"
                    onClick={() => void loadPreview(selectedItem.idDokumen, selectedItem.mimeType)}
                    className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Muat Ulang Pratinjau</span>
                  </button>
                </div>
              )}

              {!previewLoading && !previewError && previewUrl && (
                previewMime.includes('pdf') ? (
                  <div
                    style={{ width: `${zoomPercent}%`, minWidth: '100%' }}
                    className="h-[540px]"
                  >
                    <iframe
                      src={previewUrl}
                      title={`Pratinjau ${selectedItem.jenisDokumen}`}
                      className="h-full w-full rounded border border-stone-300 bg-white"
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-center overflow-auto">
                    <img
                      src={previewUrl}
                      alt={`Dokumen ${selectedItem.jenisDokumen} milik ${selectedItem.pegawai.namaPegawai}`}
                      style={{
                        width: `${zoomPercent}%`,
                        maxWidth: 'none',
                      }}
                      className="rounded border border-stone-300 bg-white object-contain shadow-xs"
                    />
                  </div>
                )
              )}
            </div>
          </section>
        </div>
      )}

      {rejectModalOpen && selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="reject-modal-title" className="text-base font-semibold text-[#1C1917]">
                  Kembalikan Dokumen untuk Revisi
                </h2>
                <p className="mt-1 text-xs text-stone-600">
                  {selectedItem.pegawai.namaPegawai} ({selectedItem.jenisDokumen}:{' '}
                  {selectedItem.nomorDokumen})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                aria-label="Tutup dialog revisi"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRejectSubmit(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="catatan-revisi"
                  className="block text-sm font-medium text-[#1C1917]"
                >
                  Catatan Revisi (Wajib)
                </label>
                <textarea
                  id="catatan-revisi"
                  rows={4}
                  required
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="Contoh: Foto halaman tanda tangan pejabat pada Buku Nikah terpotong. Mohon unggah ulang pindaian penuh."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              {rejectError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {rejectError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setRejectModalOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                >
                  {actionLoading ? 'Menyimpan...' : 'Kirim Catatan Revisi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
