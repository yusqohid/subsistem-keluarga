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
import { StatusBadge, getVerificationTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import {
  cn,
  formatDateId,
  formatDocumentTypeLabel,
  formatPeristiwaLabel,
  formatTipeEntitasLabel,
} from '@/lib/utils';
import { VerificationQueueItem } from './types';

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
  const { showToast } = useToast();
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
        if (prev && data.some((item) => item.idPengajuan === prev)) {
          return prev;
        }
        return data[0]?.idPengajuan ?? null;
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
    () => queue.find((item) => item.idPengajuan === selectedId) ?? null,
    [queue, selectedId],
  );

  const loadPreview = useCallback(async (docId: number, fallbackMime: string) => {
    setPreviewLoading(true);
    setPreviewError(null);
    setZoomPercent(100);

    try {
      const response = await fetch(`${API_BASE_URL}/documents/${docId}/preview`, {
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
    if (!selectedItem || selectedItem.idDokumen === null) {
      setPreviewUrl((prev) => {
        if (prev) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }
    void loadPreview(selectedItem.idDokumen, selectedItem.mimeType ?? 'application/pdf');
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
      await apiFetch(`/hrd/verifications/${selectedItem.idPengajuan}/approve`, {
        method: 'POST',
      });
      const msg = `Dokumen ${selectedItem.jenisDokumen} (${selectedItem.pegawai.namaPegawai}) disetujui dan kelayakan telah diperbarui.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      await fetchQueue();
      if (onActionComplete) {
        await onActionComplete();
      }
    } catch (error) {
      const msg =
        error instanceof ApiError
          ? error.message
          : 'Gagal menyetujui verifikasi dokumen.';
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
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
      setRejectError(
        'Catatan revisi wajib diisi minimal 5 karakter agar pegawai memahami perbaikan yang diperlukan.',
      );
      return;
    }

    setRejectError(null);
    setFeedback(null);
    setActionLoading(true);
    try {
      await apiFetch(`/hrd/verifications/${selectedItem.idPengajuan}/reject`, {
        method: 'POST',
        body: JSON.stringify({ catatan_revisi: trimmed }),
      });
      setRejectModalOpen(false);
      setRejectNote('');
      const msg = `Dokumen ${selectedItem.jenisDokumen} (${selectedItem.pegawai.namaPegawai}) dikembalikan untuk revisi.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'warning');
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
      <div
        role="status"
        className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center"
      >
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
        <p className="mt-3 text-[13.5px] font-medium text-[#111827]">
          Memuat antrean verifikasi dokumen keluarga...
        </p>
        <p className="mt-1 text-[12px] text-[#6B7280]">
          Mengambil daftar pengajuan berstatus Menunggu dari server HRIS.
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
          <div className="flex-1">
            <h2 className="text-[14px] font-semibold text-[#991B1B]">
              Gagal Memuat Antrean Verifikasi
            </h2>
            <p className="mt-1 text-[13px] text-[#991B1B]">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchQueue()}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Coba Muat Ulang</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (queue.length === 0) {
    return (
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A34A]" strokeWidth={1.75} aria-hidden="true" />
        <h2 className="mt-3 text-[15px] font-semibold text-[#111827]">
          Antrean Verifikasi Kosong
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Seluruh dokumen pengajuan keluarga berstatus Menunggu telah diproses. Muat ulang untuk memeriksa pengajuan terbaru.
        </p>
        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
            'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] font-medium',
            feedback.type === 'success'
              ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
              : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]',
          )}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <label
            htmlFor="verification-queue-select"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Pilih Dokumen Antrean ({queue.length} Menunggu)
          </label>
          <select
            id="verification-queue-select"
            value={selectedId ?? ''}
            onChange={(event) => setSelectedId(Number(event.target.value))}
            className="min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] font-medium text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            {queue.map((item) => (
              <option key={item.idPengajuan} value={item.idPengajuan}>
                {item.pegawai.nip} · {item.pegawai.namaPegawai} ({item.pegawai.divisi}) :{' '}
                {formatDocumentTypeLabel(item.jenisDokumen)} ({item.nomorDokumen})
              </option>
            ))}
          </select>

          {queue.length > 1 && queue.length <= 6 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {queue.map((item) => {
                const active = item.idPengajuan === selectedId;
                return (
                  <button
                    key={item.idPengajuan}
                    type="button"
                    onClick={() => setSelectedId(item.idPengajuan)}
                    className={cn(
                      'min-h-9 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
                      active
                        ? 'border-[#111827] bg-[#111827] text-white'
                        : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#374151] hover:bg-[#F3F4F6]',
                    )}
                  >
                    {item.pegawai.namaPegawai.split(' ')[0]} ·{' '}
                    {formatDocumentTypeLabel(item.jenisDokumen)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Segarkan</span>
        </button>
      </div>

      {selectedItem && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section
            aria-label="Panel Kiri: Data Pengajuan Keluarga"
            className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-5 lg:col-span-5"
          >
            <div className="space-y-4">
              <div className="border-b border-[#E5E7EB] pb-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                      Pemohon Verifikasi · Pengajuan #{selectedItem.idPengajuan} ·{' '}
                      {formatTipeEntitasLabel(
                        selectedItem.tipeEntitas,
                        selectedItem.idEntitasTerkait,
                      )}
                    </p>
                    <h2 className="mt-0.5 text-[16px] font-semibold text-[#111827]">
                      {selectedItem.pegawai.namaPegawai}
                    </h2>
                    <p className="tabular-nums text-[12.5px] text-[#6B7280]">
                      NIP {selectedItem.pegawai.nip} · {selectedItem.pegawai.divisi} ·{' '}
                      {selectedItem.pegawai.jabatan}
                    </p>
                  </div>
                  <StatusBadge tone={getVerificationTone(selectedItem.statusValidasi)}>
                    {selectedItem.statusValidasi}
                  </StatusBadge>
                </div>

                {selectedItem.jenisPengajuan === 'PERISTIWA' && (
                  <div className="mt-3 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[12px] text-[#9A3412]">
                    <p className="font-semibold">
                      Pelaporan Peristiwa: {formatPeristiwaLabel(selectedItem.jenisPeristiwa)} (
                      {formatTipeEntitasLabel(
                        selectedItem.tipeEntitas,
                        selectedItem.idEntitasTerkait,
                      )}
                      )
                    </p>
                    {selectedItem.tanggalEfektif && (
                      <p className="mt-0.5 tabular-nums">
                        Tanggal Efektif: {formatDateId(selectedItem.tanggalEfektif)}
                      </p>
                    )}
                    {selectedItem.keterangan && (
                      <p className="mt-0.5">{selectedItem.keterangan}</p>
                    )}
                  </div>
                )}

                <dl className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-[12px]">
                  <div>
                    <dt className="text-[#6B7280]">Jenis Dokumen</dt>
                    <dd className="font-semibold text-[#111827]">
                      {formatDocumentTypeLabel(selectedItem.jenisDokumen)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7280]">Nomor Dokumen</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#111827]">
                      {selectedItem.nomorDokumen}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7280]">Gender Pegawai</dt>
                    <dd className="font-semibold text-[#111827]">
                      {selectedItem.pegawai.jenisKelamin === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7280]">Tanggal Unggah</dt>
                    <dd className="font-semibold tabular-nums text-[#111827]">
                      {formatDateId(selectedItem.tanggalUnggah)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div>
                <h3 className="text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                  Indikator Validasi Format 16 Digit
                </h3>
                {digitChecks.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-[12px] font-medium text-[#9A3412]">
                    Belum ada data KK, pasangan, atau anak yang tersimpan pada profil pegawai ini.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {digitChecks.map((check, idx) => (
                      <li
                        key={`${check.label}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] px-3 py-2 text-[12px]"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#111827]">{check.label}</p>
                          <p className="font-mono tabular-nums text-[#4B5563]">{check.value}</p>
                        </div>
                        <StatusBadge tone={check.valid ? 'success' : 'danger'} dot={!check.valid}>
                          {check.valid ? 'Valid 16 Digit' : 'Periksa Digit'}
                        </StatusBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 border-t border-[#E5E7EB] pt-4">
                <div>
                  <h3 className="text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                    Kartu Keluarga Aktif
                  </h3>
                  {activeKk ? (
                    <div className="mt-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-[12px] text-[#111827]">
                      <p className="font-semibold">
                        No. KK:{' '}
                        <span className="font-mono tabular-nums">{activeKk.noKk}</span>
                      </p>
                      <p className="mt-0.5 text-[#374151]">
                        Kepala Keluarga: {activeKk.namaKepalaKeluarga}
                      </p>
                      <p className="mt-0.5 text-[#4B5563]">
                        {activeKk.alamatKk}, {activeKk.kelurahanKecamatan}, {activeKk.kotaProvinsi}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-[12px] text-[#6B7280]">Belum ada Kartu Keluarga aktif.</p>
                  )}
                </div>

                <div>
                  <h3 className="text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                    Data Pasangan ({selectedItem.pegawai.dataPasangan.length})
                  </h3>
                  {selectedItem.pegawai.dataPasangan.length === 0 ? (
                    <p className="mt-1 text-[12px] text-[#6B7280]">Tidak ada data pasangan.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {selectedItem.pegawai.dataPasangan.map((spouse) => (
                        <li
                          key={spouse.idPasangan}
                          className="rounded-lg border border-[#E5E7EB] p-2.5 text-[12px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[#111827]">
                              {spouse.namaLengkap} ({spouse.statusHubungan})
                            </span>
                            <StatusBadge tone={spouse.berhakTunjIstri ? 'success' : 'neutral'}>
                              {spouse.berhakTunjIstri ? 'Berhak Tunj. Istri' : 'Tidak Berhak'}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-[#4B5563]">
                            {spouse.statusPerkawinan} · {spouse.statusHidup} · Verifikasi:{' '}
                            {spouse.statusVerifikasi}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                    Data Anak ({selectedItem.pegawai.dataAnak.length})
                  </h3>
                  {selectedItem.pegawai.dataAnak.length === 0 ? (
                    <p className="mt-1 text-[12px] text-[#6B7280]">Tidak ada data anak.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {selectedItem.pegawai.dataAnak.map((child) => (
                        <li
                          key={child.idAnak}
                          className="rounded-lg border border-[#E5E7EB] p-2.5 text-[12px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[#111827]">
                              Anak ke-{child.anakKe}: {child.namaLengkap} ({child.statusAnak})
                            </span>
                            <StatusBadge
                              tone={
                                child.berhakTunjAnak
                                  ? 'success'
                                  : child.urutanPrioritas && child.urutanPrioritas >= 3
                                    ? 'info'
                                    : 'warning'
                              }
                            >
                              {child.berhakTunjAnak
                                ? `Berhak (Prioritas ${child.urutanPrioritas ?? '-'})`
                                : child.urutanPrioritas && child.urutanPrioritas >= 3
                                  ? `Cadangan (Urutan ${child.urutanPrioritas})`
                                  : 'Tidak Berhak'}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 tabular-nums text-[#4B5563]">
                            Lahir: {formatDateId(child.tanggalLahir)} · {child.statusPernikahan} · Verifikasi:{' '}
                            {child.statusVerifikasi}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {!isReadOnly && (
              <div className="flex flex-col gap-2.5 border-t border-[#E5E7EB] pt-4 sm:flex-row">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setRejectError(null);
                    setRejectModalOpen(true);
                  }}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2.5 text-[13px] font-medium text-[#991B1B] transition-colors hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Kembalikan Revisi</span>
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void handleApprove()}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-2 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{actionLoading ? 'Memproses...' : 'Setujui & Verifikasi'}</span>
                </button>
              </div>
            )}
          </section>

          <section
            aria-label="Panel Kanan: Pratinjau Dokumen Legal"
            className="flex flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F6F6F7] lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-4 py-2.5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#4B5563]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-[13px] font-semibold text-[#111827]">
                  Pratinjau Dokumen Terenkripsi (MinIO ·{' '}
                  <span className="tabular-nums">{zoomPercent}%</span>)
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.max(50, z - 25))}
                  disabled={!previewUrl || zoomPercent <= 50}
                  aria-label="Perkecil pratinjau dokumen"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50"
                >
                  <ZoomOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent(100)}
                  disabled={!previewUrl}
                  aria-label="Reset zoom ke 100 persen"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium tabular-nums text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>100%</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent((z) => Math.min(250, z + 25))}
                  disabled={!previewUrl || zoomPercent >= 250}
                  aria-label="Perbesar pratinjau dokumen"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50"
                >
                  <ZoomIn className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPreview}
                  disabled={!previewUrl}
                  aria-label="Unduh dokumen legal"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50"
                >
                  <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Unduh</span>
                </button>
              </div>
            </div>

            <div className="flex min-h-[420px] flex-1 items-center justify-center overflow-auto p-4">
              {previewLoading && (
                <div className="text-center">
                  <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
                  <p className="mt-2 text-[12.5px] text-[#4B5563]">
                    Mengunduh stream dokumen terenkripsi...
                  </p>
                </div>
              )}

              {!previewLoading && previewError && (
                <div className="max-w-sm rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-center">
                  <ShieldAlert className="mx-auto h-6 w-6 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
                  <p className="mt-2 text-[13.5px] font-semibold text-[#991B1B]">
                    Pratinjau Tidak Tersedia
                  </p>
                  <p className="mt-1 text-[12px] text-[#991B1B]">{previewError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedItem.idDokumen !== null) {
                        void loadPreview(
                          selectedItem.idDokumen,
                          selectedItem.mimeType ?? 'application/pdf',
                        );
                      }
                    }}
                    className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Muat Ulang Pratinjau</span>
                  </button>
                </div>
              )}

              {!previewLoading && !previewError && selectedItem.idDokumen === null && (
                <div className="max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-5 text-center">
                  <FileText className="mx-auto h-7 w-7 text-[#6B7280]" strokeWidth={1.75} aria-hidden="true" />
                  <p className="mt-2 text-[13.5px] font-semibold text-[#111827]">
                    Pengajuan Tanpa Lampiran Dokumen Baru
                  </p>
                  <p className="mt-1 text-[12px] text-[#6B7280]">
                    Tinjau rincian peristiwa dan data keluarga pegawai pada panel sebelah kiri sebelum menyetujui atau mengembalikan revisi.
                  </p>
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
                      className="h-full w-full rounded-lg border border-[#D1D5DB] bg-white"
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
                      className="rounded-lg border border-[#D1D5DB] bg-white object-contain shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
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
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setRejectModalOpen(false);
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="reject-modal-title" className="text-[15.5px] font-semibold text-[#111827]">
                  Kembalikan Dokumen untuk Revisi
                </h2>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  {selectedItem.pegawai.namaPegawai} ({selectedItem.jenisDokumen}:{' '}
                  <span className="font-mono">{selectedItem.nomorDokumen}</span>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                aria-label="Tutup dialog revisi"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRejectSubmit(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="catatan-revisi"
                  className="block text-[12.5px] font-medium text-[#374151]"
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
                  className="mt-1.5 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                />
              </div>

              {rejectError && (
                <p className="rounded-lg border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-[12px] font-medium text-[#991B1B]">
                  {rejectError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setRejectModalOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#991B1B] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#7F1D1D] disabled:opacity-60"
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
