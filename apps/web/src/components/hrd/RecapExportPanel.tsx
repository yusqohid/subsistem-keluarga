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
import { ApiError, apiFetch, getStoredToken } from '@/lib/api';
import { cn } from '@/lib/utils';
import { PaginationMeta, RecapItem, RecapResponse } from './types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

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

export function RecapExportPanel() {
  const [periode, setPeriode] = useState(getCurrentPeriod);
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    periode: getCurrentPeriod(),
    divisi: '',
    nip: '',
  });
  const [page, setPage] = useState(1);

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

      const token = getStoredToken();
      const response = await fetch(`${API_BASE_URL}/reports/export?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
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

      setExportFeedback({
        type: 'success',
        message: `File ${filename} berhasil diunduh.`,
      });
    } catch (err) {
      setExportFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Gagal mengekspor laporan dalam format ${format.toUpperCase()}.`,
      });
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label
            htmlFor="recap-periode"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Periode (YYYY-MM)
          </label>
          <input
            id="recap-periode"
            type="month"
            value={periode}
            onChange={(e) => setPeriode(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label
            htmlFor="recap-divisi"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Divisi
          </label>
          <select
            id="recap-divisi"
            value={divisi}
            onChange={(e) => setDivisi(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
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
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            NIP Pegawai
          </label>
          <input
            id="recap-nip"
            type="text"
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            placeholder="Contoh: 10001"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100"
          >
            Reset
          </button>
        </div>
      </form>

      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Ekspor Rekap Kelayakan Tunjangan (Periode {activePeriod})
          </h3>
          <p className="text-xs text-stone-600">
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
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
              <span>{exportingFormat === item.format ? 'Mengunduh...' : item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {exportFeedback && (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm',
            exportFeedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900',
          )}
        >
          {exportFeedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
          )}
          <span>{exportFeedback.message}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
          <p className="mt-3 text-sm font-medium text-[#1C1917]">
            Memuat rekap kelayakan tunjangan keluarga...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-rose-900">Gagal Memuat Rekap</p>
              <p className="mt-1 text-sm text-rose-800">{error}</p>
              <button
                type="button"
                onClick={() => void loadRecap(periode, divisi, nip, page)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <FileSpreadsheet className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[#1C1917]">
            Data Rekap Tidak Ditemukan
          </h3>
          <p className="mt-1 text-sm text-stone-600">
            Tidak ada pegawai yang cocok dengan kombinasi filter divisi atau NIP tersebut. Ubah atau reset filter untuk melihat seluruh pegawai.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-[#F8F7F4] text-xs font-semibold uppercase tracking-wide text-stone-600">
                <tr>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Divisi</th>
                  <th className="px-4 py-3">Tunj. Istri</th>
                  <th className="px-4 py-3">Anak Berhak</th>
                  <th className="px-4 py-3">Cadangan</th>
                  <th className="px-4 py-3">Gol. Darah</th>
                  <th className="px-4 py-3">Catatan Kelayakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 bg-white">
                {rows.map((row) => (
                  <tr key={row.nip} className="hover:bg-[#F8F7F4]/60">
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-semibold text-[#1C1917]">{row.nama_pegawai}</p>
                      <p className="font-mono text-xs text-stone-600">
                        NIP {row.nip} ({row.jenis_kelamin})
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-700">{row.divisi}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2.5 py-0.5 text-xs font-semibold',
                          row.status_tunj_istri === 'Ya'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : row.status_tunj_istri === 'Pending'
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : 'border-stone-200 bg-stone-100 text-stone-700',
                        )}
                      >
                        {row.status_tunj_istri}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1C1917]">
                        {row.anak_berhak} / {row.anak_total} terverifikasi
                      </p>
                      {row.daftar_anak_berhak.length > 0 && (
                        <p className="mt-0.5 text-xs text-stone-600">
                          {row.daftar_anak_berhak.map((c) => `#${c.urutan_prioritas ?? c.anak_ke} ${c.nama}`).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-700">
                      {row.anak_cadangan_count}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {row.golongan_darah_keluarga.length > 0
                        ? row.golongan_darah_keluarga.join(', ')
                        : 'Belum ada'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {row.catatan_kelayakan}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && pagination.total_pages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-4 py-3 text-xs text-stone-600">
              <span>
                Halaman {pagination.page} dari {pagination.total_pages} ({pagination.total_records}{' '}
                pegawai)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-stone-100 disabled:opacity-50"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-stone-100 disabled:opacity-50"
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
