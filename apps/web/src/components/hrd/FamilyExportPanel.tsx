'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DIVISI_LIST } from '@pt-abc/shared';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
} from 'lucide-react';
import { StatusBadge, getVerificationTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';
import { FamilyListResponse, FamilyRow } from './types';

type ExportFormat = 'pdf' | 'xlsx' | 'csv' | 'json';
const FORMATS: Array<{ format: ExportFormat; label: string; primary?: boolean }> = [
  { format: 'pdf', label: 'Unduh PDF', primary: true },
  { format: 'xlsx', label: 'XLSX' },
  { format: 'csv', label: 'CSV' },
  { format: 'json', label: 'JSON' },
];

interface FamilyExportPanelProps {
  initialNip?: string;
}

async function downloadFile(url: string, fallbackName: string): Promise<string> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Ekspor gagal dengan status HTTP ${response.status}.`);
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
  const filename = filenameMatch?.[1] || fallbackName;
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
  return filename;
}

export function FamilyExportPanel({ initialNip = '' }: FamilyExportPanelProps) {
  const { showToast } = useToast();
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState(initialNip);
  const [appliedDivisi, setAppliedDivisi] = useState('');
  const [appliedNip, setAppliedNip] = useState(initialNip);
  const [detailNip, setDetailNip] = useState(initialNip);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<FamilyRow[]>([]);
  const [pagination, setPagination] = useState<FamilyListResponse['pagination'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setNip(initialNip);
    setDetailNip(initialNip);
    setPage(1);
    setAppliedNip(initialNip);
  }, [initialNip]);

  const loadRows = useCallback(
    async (targetDivisi: string, targetNip: string, targetPage: number) => {
      setError(null);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (targetDivisi) params.set('divisi', targetDivisi);
        if (targetNip.trim()) params.set('nip', targetNip.trim());
        params.set('page', String(targetPage));
        params.set('limit', '25');
        const response = await apiFetch<FamilyListResponse>(`/reports/family?${params.toString()}`);
        setRows(response.data);
        setPagination(response.pagination);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Gagal memuat data keluarga pegawai.',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadRows(appliedDivisi, appliedNip, page);
  }, [appliedDivisi, appliedNip, page, loadRows]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedDivisi(divisi);
    setAppliedNip(nip);
  }

  async function handleMasterExport(format: ExportFormat) {
    setFeedback(null);
    setExportingKey(`master-${format}`);
    try {
      const params = new URLSearchParams({ format });
      if (appliedDivisi) params.set('divisi', appliedDivisi);
      if (appliedNip.trim()) params.set('nip', appliedNip.trim());
      const filename = await downloadFile(
        `${API_BASE_URL}/reports/family/export?${params.toString()}`,
        `data-keluarga-pegawai.${format}`,
      );
      const msg = `File ${filename} berhasil diunduh.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekspor data keluarga seluruh pegawai.';
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setExportingKey(null);
    }
  }

  async function handleDetailExport(targetNip: string, format: ExportFormat) {
    const trimmed = targetNip.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', message: 'Isi NIP pegawai terlebih dahulu untuk mengunduh detail keluarga.' });
      return;
    }
    setFeedback(null);
    setExportingKey(`detail-${trimmed}-${format}`);
    try {
      const filename = await downloadFile(
        `${API_BASE_URL}/reports/family/${encodeURIComponent(trimmed)}/export?format=${format}`,
        `data-keluarga-${trimmed}.${format}`,
      );
      const msg = `File ${filename} berhasil diunduh.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekspor detail keluarga pegawai.';
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setExportingKey(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label htmlFor="family-divisi" className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
            Divisi
          </label>
          <select
            id="family-divisi"
            value={divisi}
            onChange={(e) => setDivisi(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <option value="">Semua Divisi</option>
            {DIVISI_LIST.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="family-nip" className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
            NIP Pegawai
          </label>
          <input
            id="family-nip"
            type="text"
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            placeholder="Contoh: 202104015"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Tampilkan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDivisi('');
              setNip('');
              setPage(1);
              setAppliedDivisi('');
              setAppliedNip('');
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
          >
            Reset
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4">
          <div>
            <h3 className="text-[14px] font-semibold text-[#111827]">
              Output 2 · Data Lengkap Semua Pegawai
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Satu dokumen berisi tabel seluruh pegawai (1 baris per pegawai), dengan kop surat resmi.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((item) => (
              <button
                key={`master-${item.format}`}
                type="button"
                disabled={exportingKey !== null}
                onClick={() => void handleMasterExport(item.format)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-medium disabled:opacity-60',
                  item.primary
                    ? 'bg-[#111827] text-white hover:bg-[#1F2937]'
                    : 'border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F9FAFB]',
                )}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{exportingKey === `master-${item.format}` ? 'Mengunduh...' : item.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4">
          <div>
            <h3 className="text-[14px] font-semibold text-[#111827]">
              Output 1 · Detail Keluarga Per Pegawai
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Dokumen keluarga satu pegawai (istri, anak 1, anak 2, dst.) dengan kop surat resmi.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={detailNip}
              onChange={(e) => setDetailNip(e.target.value)}
              placeholder="NIP pegawai"
              aria-label="NIP pegawai untuk unduh detail keluarga"
              className="min-h-11 flex-1 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
            {FORMATS.map((item) => (
              <button
                key={`detail-${item.format}`}
                type="button"
                disabled={exportingKey !== null}
                onClick={() => void handleDetailExport(detailNip, item.format)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-medium disabled:opacity-60',
                  item.primary
                    ? 'bg-[#111827] text-white hover:bg-[#1F2937]'
                    : 'border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F9FAFB]',
                )}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{exportingKey === `detail-${detailNip.trim()}-${item.format}` ? '...' : item.label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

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

      {loading ? (
        <div role="status" className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
          <p className="mt-3 text-[13px] font-medium text-[#111827]">Memuat data keluarga pegawai...</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[#991B1B]">Gagal Memuat Data Keluarga</p>
              <p className="mt-1 text-[13px] text-[#991B1B]">{error}</p>
              <button
                type="button"
                onClick={() => void loadRows(appliedDivisi, appliedNip, page)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <FileSpreadsheet className="mx-auto h-8 w-8 text-[#6B7280]" strokeWidth={1.75} aria-hidden="true" />
          <h3 className="mt-3 text-[15px] font-semibold text-[#111827]">Data Pegawai Tidak Ditemukan</h3>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Tidak ada pegawai yang cocok dengan filter divisi atau NIP tersebut.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                  <th className="px-4 py-2.5">Pegawai</th>
                  <th className="px-3 py-2.5">JK</th>
                  <th className="px-3 py-2.5">Kartu Keluarga</th>
                  <th className="px-3 py-2.5">Istri</th>
                  <th className="px-3 py-2.5">Anak</th>
                  <th className="px-4 py-2.5 text-right">Unduh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] bg-white">
                {rows.map((row) => (
                  <tr key={row.nip} className="transition-colors hover:bg-[#F9FAFB]">
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <p className="font-medium text-[#111827]">{row.nama_pegawai}</p>
                      <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#6B7280]">
                        {row.nip} · {row.divisi} · {row.jabatan}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 align-top text-[12px] text-[#374151]">
                      {row.jenis_kelamin === 'L' ? 'L' : 'P'}
                    </td>
                    <td className="px-3 py-3.5 align-top text-[12px]">
                      {row.kartu_keluarga ? (
                        <>
                          <p className="font-mono tabular-nums text-[#111827]">
                            {row.kartu_keluarga.no_kk}
                          </p>
                          <p className="mt-0.5 text-[#4B5563]">
                            Kepala: {row.nama_kepala_keluarga}
                          </p>
                          <StatusBadge
                            tone={getVerificationTone(row.kartu_keluarga.status_verifikasi)}
                            className="mt-1"
                          >
                            {row.kartu_keluarga.status_verifikasi}
                          </StatusBadge>
                        </>
                      ) : (
                        <span className="text-[#6B7280]">Belum ada KK</span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 align-top text-[12px]">
                      {row.istri ? (
                        <>
                          <p className="font-medium text-[#111827]">{row.istri.nama_lengkap}</p>
                          <p className="mt-0.5 font-mono tabular-nums text-[#6B7280]">
                            {row.istri.nik_pasangan}
                          </p>
                        </>
                      ) : (
                        <span className="text-[#6B7280]">
                          {row.jenis_kelamin === 'P' ? 'Tidak diperlukan' : '-'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 align-top text-[12px]">
                      {row.anak.length === 0 ? (
                        <span className="text-[#6B7280]">-</span>
                      ) : (
                        <ul className="space-y-0.5 text-[#374151]">
                          {row.anak.map((child) => (
                            <li key={child.nik_anak}>
                              <span className="font-medium text-[#111827]">
                                Anak ke-{child.anak_ke}: {child.nama_lengkap}
                              </span>{' '}
                              <span className="text-[#6B7280]">
                                ({child.jenis_kelamin}, {formatDateId(child.tanggal_lahir)})
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                      <button
                        type="button"
                        disabled={exportingKey !== null}
                        onClick={() => void handleDetailExport(row.nip, 'pdf')}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#111827] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1F2937] disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{exportingKey === `detail-${row.nip}-pdf` ? '...' : 'Unduh PDF'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination && pagination.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-[#E5E7EB] px-4 py-3 text-[12px] text-[#4B5563]">
              <span>
                Halaman {pagination.page} dari {pagination.total_pages} ({pagination.total_records} pegawai)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-medium text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-50"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-medium text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-50"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
