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
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import { PaginationMeta, RecapItem, RecapResponse } from './types';

const EXPORT_FORMATS = [
  { format: 'xlsx', label: 'Unduh XLSX' },
  { format: 'pdf', label: 'Unduh PDF' },
  { format: 'csv', label: 'Unduh CSV' },
  { format: 'json', label: 'Unduh JSON' },
] as const;

type ExportFormat = (typeof EXPORT_FORMATS)[number]['format'];

function getCurrentPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'PG';
}

interface RecapExportPanelProps {
  initialNip?: string;
}

export function RecapExportPanel({ initialNip = '' }: RecapExportPanelProps) {
  const { showToast } = useToast();
  const [periode, setPeriode] = useState(getCurrentPeriod);
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState(initialNip);
  const [appliedFilters, setAppliedFilters] = useState({
    periode: getCurrentPeriod(),
    divisi: '',
    nip: initialNip,
  });
  const [page, setPage] = useState(1);

  useEffect(() => {
    setNip(initialNip);
    setPage(1);
    setAppliedFilters((prev) => ({
      ...prev,
      nip: initialNip,
    }));
  }, [initialNip]);

  const [rows, setRows] = useState<RecapItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [activePeriod, setActivePeriod] = useState(getCurrentPeriod);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadRecap = useCallback(
    async (
      targetPeriode: string,
      targetDivisi: string,
      targetNip: string,
      targetPage: number,
    ) => {
      setError(null);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (targetPeriode) params.set('periode', targetPeriode);
        if (targetDivisi) params.set('divisi', targetDivisi);
        if (targetNip.trim()) params.set('nip', targetNip.trim());
        params.set('page', String(targetPage));
        params.set('limit', '25');

        const response = await apiFetch<RecapResponse>(`/reports/recap?${params.toString()}`);
        setRows(response.data);
        setPagination(response.pagination);
        setActivePeriod(response.periode);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Gagal memuat rekap kelayakan tunjangan keluarga.',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadRecap(
      appliedFilters.periode,
      appliedFilters.divisi,
      appliedFilters.nip,
      page,
    );
  }, [appliedFilters, page, loadRecap]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({ periode, divisi, nip });
  }

  async function handleExport(format: ExportFormat) {
    setExportFeedback(null);
    setExportingFormat(format);
    try {
      const params = new URLSearchParams();
      params.set('format', format);
      if (periode) params.set('periode', periode);
      if (divisi) params.set('divisi', divisi);
      if (nip.trim()) params.set('nip', nip.trim());

      const response = await fetch(`${API_BASE_URL}/reports/export?${params.toString()}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`Ekspor gagal dengan status HTTP ${response.status}.`);
      }

      const disposition = response.headers.get('Content-Disposition') || '';
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename =
        filenameMatch?.[1] || `rekap-tunjangan-keluarga-${periode || 'terkini'}.${format}`;

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);

      const msg = `File ${filename} berhasil diunduh.`;
      setExportFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal mengekspor laporan dalam format ${format.toUpperCase()}.`;
      setExportFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label
            htmlFor="recap-periode"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Periode (YYYY-MM)
          </label>
          <input
            id="recap-periode"
            type="month"
            value={periode}
            onChange={(e) => setPeriode(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label
            htmlFor="recap-divisi"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Divisi
          </label>
          <select
            id="recap-divisi"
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
          <label
            htmlFor="recap-nip"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            NIP Pegawai
          </label>
          <input
            id="recap-nip"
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
              const current = getCurrentPeriod();
              setPeriode(current);
              setDivisi('');
              setNip('');
              setPage(1);
              setAppliedFilters({ periode: current, divisi: '', nip: '' });
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
          >
            Reset
          </button>
        </div>
      </form>

      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[14px] font-semibold text-[#111827]">
            Ekspor Rekap Kelayakan Tunjangan (Periode{' '}
            <span className="tabular-nums">{activePeriod}</span>)
          </h3>
          <p className="text-[12px] text-[#6B7280]">
            Unduh laporan resmi sesuai filter aktif untuk Sub-Sistem Penggajian atau arsip HRD.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXPORT_FORMATS.map((item) => (
            <button
              key={item.format}
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleExport(item.format)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 text-[#374151]" strokeWidth={1.75} aria-hidden="true" />
              <span>{exportingFormat === item.format ? 'Mengunduh...' : item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {exportFeedback && (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] font-medium',
            exportFeedback.type === 'success'
              ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
              : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]',
          )}
        >
          {exportFeedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{exportFeedback.message}</span>
        </div>
      )}

      {loading ? (
        <div role="status" className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
          <p className="mt-3 text-[13px] font-medium text-[#111827]">
            Memuat rekap kelayakan tunjangan keluarga...
          </p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[#991B1B]">Gagal Memuat Rekap</p>
              <p className="mt-1 text-[13px] text-[#991B1B]">{error}</p>
              <button
                type="button"
                onClick={() => void loadRecap(periode, divisi, nip, page)}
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
          <h3 className="mt-3 text-[15px] font-semibold text-[#111827]">
            Data Rekap Tidak Ditemukan
          </h3>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Tidak ada pegawai yang cocok dengan kombinasi filter divisi atau NIP tersebut. Ubah atau reset filter untuk melihat seluruh pegawai.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                  <th className="px-4 py-2.5">Pegawai</th>
                  <th className="px-3 py-2.5">Divisi</th>
                  <th className="px-3 py-2.5">Tunj. Istri</th>
                  <th className="px-3 py-2.5">Anak Berhak</th>
                  <th className="px-3 py-2.5">Cadangan</th>
                  <th className="px-3 py-2.5">Gol. Darah</th>
                  <th className="px-4 py-2.5">Catatan Kelayakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] bg-white">
                {rows.map((row) => (
                  <tr key={row.nip} className="transition-colors hover:bg-[#F9FAFB]">
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F3F4F6] text-[11px] font-semibold text-[#111827]"
                        >
                          {getInitials(row.nama_pegawai)}
                        </span>
                        <div>
                          <p className="font-medium text-[#111827]">
                            {row.nama_pegawai}{' '}
                            <span className="font-normal text-[#6B7280]">
                              ({row.jenis_kelamin})
                            </span>
                          </p>
                          <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#6B7280]">
                            NIP {row.nip}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top text-[#374151]">
                      {row.divisi}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      <StatusBadge
                        tone={
                          row.status_tunj_istri === 'Ya'
                            ? 'success'
                            : row.status_tunj_istri === 'Pending'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {row.status_tunj_istri}
                      </StatusBadge>
                    </td>
                    <td className="min-w-[200px] px-3 py-3.5 align-top">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1" aria-hidden="true">
                          {[1, 2].map((slot) => (
                            <span
                              key={slot}
                              className={cn(
                                'h-1.5 w-4 rounded-full',
                                slot <= row.anak_berhak ? 'bg-[#16A34A]' : 'bg-[#E5E7EB]',
                              )}
                            />
                          ))}
                        </div>
                        <span className="font-medium tabular-nums text-[#111827]">
                          {row.anak_berhak} / {row.anak_total}
                        </span>
                      </div>
                      {row.daftar_anak_berhak.length > 0 && (
                        <p className="mt-1 text-[11.5px] leading-relaxed text-[#6B7280]">
                          {row.daftar_anak_berhak
                            .map((c) => `P${c.urutan_prioritas ?? c.anak_ke}: ${c.nama}`)
                            .join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-[#374151]">
                      {row.anak_cadangan_count}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top text-[12px] text-[#374151]">
                      {row.golongan_darah_keluarga.length > 0
                        ? row.golongan_darah_keluarga.join(', ')
                        : '-'}
                    </td>
                    <td className="min-w-[180px] max-w-xs px-4 py-3.5 align-top text-[12px] leading-relaxed text-[#4B5563]">
                      {row.catatan_kelayakan}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-[12px] text-[#4B5563]">
              <span className="tabular-nums">
                Menampilkan halaman {pagination.page} dari {Math.max(1, pagination.total_pages)} ({pagination.total_records} pegawai)
              </span>
              {pagination.total_pages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                  >
                    &lt; Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                  >
                    Berikutnya &gt;
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
