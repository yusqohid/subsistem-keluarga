'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DIVISI_LIST } from '@pt-abc/shared';
import { AlertCircle, Clock, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';
import { H90Response, H90WarningItem } from './types';

export function H90WarningTable() {
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState('');
  const [items, setItems] = useState<H90WarningItem[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-3 sm:items-end"
      >
        <div>
          <label
            htmlFor="h90-filter-divisi"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Filter Divisi
          </label>
          <select
            id="h90-filter-divisi"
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
            htmlFor="h90-filter-nip"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Cari NIP Pegawai
          </label>
          <input
            id="h90-filter-nip"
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
            <span>Terapkan Filter</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDivisi('');
              setNip('');
              void loadWarnings('', '');
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            Reset
          </button>
        </div>
      </form>

      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
          <p className="mt-3 text-sm font-medium text-[#1C1917]">
            Memuat daftar peringatan dini H-90...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-rose-900">Gagal Memuat Data H-90</p>
              <p className="mt-1 text-sm text-rose-800">{error}</p>
              <button
                type="button"
                onClick={() => void loadWarnings(divisi, nip)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <Clock className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[#1C1917]">
            Tidak Ada Anak dalam Jendela H-90
          </h3>
          <p className="mt-1 text-sm text-stone-600">
            Saat ini tidak ada anak terverifikasi yang akan mencapai usia 20 tahun dalam 1 sampai 90 hari ke depan sesuai filter yang dipilih.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3 text-xs text-stone-600">
            <span>
              Menampilkan <strong className="text-[#1C1917]">{items.length}</strong> anak dalam jendela peringatan 1 hingga 90 hari sebelum usia 20 tahun.
            </span>
            {generatedAt && <span>Dievaluasi: {formatDateId(generatedAt)}</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-[#F8F7F4] text-xs font-semibold uppercase tracking-wide text-stone-600">
                <tr>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Divisi</th>
                  <th className="px-4 py-3">Nama Anak</th>
                  <th className="px-4 py-3">NIK Anak</th>
                  <th className="px-4 py-3">Tgl Lahir</th>
                  <th className="px-4 py-3">Batas Usia 20 Th</th>
                  <th className="px-4 py-3">Sisa Hari</th>
                  <th className="px-4 py-3">Status Tunjangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 bg-white">
                {items.map((row) => (
                  <tr key={row.id_anak} className="hover:bg-[#F8F7F4]/60">
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-semibold text-[#1C1917]">{row.nama_pegawai}</p>
                      <p className="font-mono text-xs text-stone-600">NIP {row.nip}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-700">{row.divisi}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-[#1C1917]">{row.nama_anak}</p>
                      <p className="text-xs text-stone-600">Anak ke-{row.anak_ke}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-700">
                      {row.nik_anak}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-700">
                      {formatDateId(row.tanggal_lahir)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-stone-700">
                      {formatDateId(row.tanggal_ulang_tahun_20)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2.5 py-0.5 text-xs font-semibold',
                          row.sisa_hari <= 30
                            ? 'border-rose-200 bg-rose-50 text-rose-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900',
                        )}
                      >
                        H-{row.sisa_hari} ({row.sisa_hari} hari)
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold',
                          row.berhak_tunj_anak
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-stone-200 bg-stone-100 text-stone-700',
                        )}
                      >
                        {row.berhak_tunj_anak
                          ? `Berhak (Prioritas ${row.urutan_prioritas ?? '-'})`
                          : 'Cadangan'}
                      </span>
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
