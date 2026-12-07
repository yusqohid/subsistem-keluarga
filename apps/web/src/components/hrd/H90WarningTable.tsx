'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DIVISI_LIST } from '@pt-abc/shared';
import { AlertCircle, Clock, Download, RefreshCw, Search } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { formatDateId, formatDateTimeWib } from '@/lib/utils';
import { H90Response, H90WarningItem } from './types';

export function H90WarningTable() {
  const { showToast } = useToast();
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState('');
  const [items, setItems] = useState<H90WarningItem[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const loadWarnings = useCallback(async (filterDivisi: string, filterNip: string) => {
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterDivisi) params.set('divisi', filterDivisi);
      if (filterNip.trim()) params.set('nip', filterNip.trim());
      const query = params.toString();
      const response = await apiFetch<H90Response>(
        `/reports/h90${query ? `?${query}` : ''}`,
      );
      setItems(response.data);
      setGeneratedAt(response.generated_at);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat daftar peringatan dini H-90.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWarnings('', '');
  }, [loadWarnings]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadWarnings(divisi, nip);
  }

  async function handleExportH90(format: 'xlsx' | 'pdf' | 'csv' | 'json') {
    setExportingFormat(format);
    try {
      const params = new URLSearchParams({ format });
      if (divisi) params.set('divisi', divisi);
      if (nip.trim()) params.set('nip', nip.trim());
      const res = await fetch(`${API_BASE_URL}/reports/h90/export?${params.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Ekspor H-90 gagal (HTTP ${res.status}).`);
      }
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `peringatan-dini-h90.${format}`;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`File ${filename} berhasil diunduh.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor daftar H-90.', 'error');
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:grid-cols-3 sm:items-end"
      >
        <div>
          <label
            htmlFor="h90-filter-divisi"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Filter Divisi
          </label>
          <select
            id="h90-filter-divisi"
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
            htmlFor="h90-filter-nip"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Cari NIP Pegawai
          </label>
          <input
            id="h90-filter-nip"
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
            <span>Terapkan Filter</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDivisi('');
              setNip('');
              void loadWarnings('', '');
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            Reset
          </button>
        </div>
      </form>

      {loading ? (
        <div role="status" className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
          <p className="mt-3 text-[13px] font-medium text-[#111827]">
            Memuat daftar peringatan dini H-90...
          </p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[#991B1B]">Gagal Memuat Data H-90</p>
              <p className="mt-1 text-[13px] text-[#991B1B]">{error}</p>
              <button
                type="button"
                onClick={() => void loadWarnings(divisi, nip)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <Clock className="mx-auto h-8 w-8 text-[#6B7280]" strokeWidth={1.75} aria-hidden="true" />
          <h3 className="mt-3 text-[15px] font-semibold text-[#111827]">
            Tidak Ada Anak dalam Jendela H-90
          </h3>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Saat ini tidak ada anak terverifikasi yang akan mencapai usia 20 tahun dalam 1 hingga 90 hari ke depan sesuai filter yang dipilih.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3 text-[12px] text-[#6B7280]">
            <span>
              Menampilkan <strong className="tabular-nums text-[#111827]">{items.length}</strong> anak dalam jendela peringatan 1 hingga 90 hari sebelum usia 20 tahun.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {generatedAt && (
                <span className="tabular-nums">Dievaluasi: {formatDateTimeWib(generatedAt)}</span>
              )}
              {(['xlsx', 'pdf', 'csv', 'json'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={exportingFormat !== null}
                  onClick={() => void handleExportH90(fmt)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-50"
                >
                  <Download className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>{exportingFormat === fmt ? '...' : fmt.toUpperCase()}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                  <th className="px-4 py-2.5">Pegawai</th>
                  <th className="px-3 py-2.5">Divisi</th>
                  <th className="px-3 py-2.5">Nama Anak</th>
                  <th className="px-3 py-2.5">NIK Anak</th>
                  <th className="px-3 py-2.5">Tgl Lahir</th>
                  <th className="px-3 py-2.5">Batas Usia 20 Th</th>
                  <th className="px-3 py-2.5">Sisa Hari</th>
                  <th className="px-4 py-2.5">Status Tunjangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] bg-white">
                {items.map((row) => (
                  <tr key={row.id_anak} className="transition-colors hover:bg-[#F9FAFB]">
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <p className="font-medium text-[#111827]">{row.nama_pegawai}</p>
                      <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#6B7280]">
                        NIP {row.nip}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top text-[#374151]">
                      {row.divisi}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      <p className="font-medium text-[#111827]">{row.nama_anak}</p>
                      <p className="mt-0.5 tabular-nums text-[11.5px] text-[#6B7280]">
                        Anak ke-{row.anak_ke}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top font-mono text-[12px] tabular-nums text-[#374151]">
                      {row.nik_anak}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-[#374151]">
                      {formatDateId(row.tanggal_lahir)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-[#374151]">
                      {formatDateId(row.tanggal_ulang_tahun_20)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      <StatusBadge
                        tone={row.sisa_hari <= 30 ? 'danger' : 'warning'}
                        dot={row.sisa_hari <= 30}
                        className="tabular-nums"
                      >
                        H-{row.sisa_hari} ({row.sisa_hari} hari)
                      </StatusBadge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <StatusBadge tone={row.berhak_tunj_anak ? 'success' : 'info'}>
                        {row.berhak_tunj_anak
                          ? `Berhak · Prioritas ${row.urutan_prioritas ?? '-'}`
                          : 'Cadangan'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
