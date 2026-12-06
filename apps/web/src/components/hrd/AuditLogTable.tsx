'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DIVISI_LIST, JenisPeristiwa } from '@pt-abc/shared';
import { AlertCircle, History, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateId } from '@/lib/utils';
import { AuditLogItem, AuditLogResponse, PaginationMeta } from './types';

const PERISTIWA_OPTIONS = Object.values(JenisPeristiwa);

export function AuditLogTable() {
  const [divisi, setDivisi] = useState('');
  const [nip, setNip] = useState('');
  const [jenisPeristiwa, setJenisPeristiwa] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    divisi: '',
    nip: '',
    jenisPeristiwa: '',
  });
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(
    async (
      targetDivisi: string,
      targetNip: string,
      targetJenis: string,
      targetPage: number,
    ) => {
      setError(null);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (targetDivisi) params.set('divisi', targetDivisi);
        if (targetNip.trim()) params.set('nip', targetNip.trim());
        if (targetJenis) params.set('jenis_peristiwa', targetJenis);
        params.set('page', String(targetPage));
        params.set('limit', '25');

        const response = await apiFetch<AuditLogResponse>(`/reports/audit?${params.toString()}`);
        setLogs(response.data);
        setPagination(response.pagination);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Gagal memuat riwayat perubahan keluarga (audit trail).',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadAudit(
      appliedFilters.divisi,
      appliedFilters.nip,
      appliedFilters.jenisPeristiwa,
      page,
    );
  }, [appliedFilters, page, loadAudit]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({ divisi, nip, jenisPeristiwa });
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label
            htmlFor="audit-filter-divisi"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Divisi
          </label>
          <select
            id="audit-filter-divisi"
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
            htmlFor="audit-filter-nip"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            NIP Pegawai
          </label>
          <input
            id="audit-filter-nip"
            type="text"
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            placeholder="Contoh: 10001"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label
            htmlFor="audit-filter-peristiwa"
            className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
          >
            Jenis Peristiwa
          </label>
          <select
            id="audit-filter-peristiwa"
            value={jenisPeristiwa}
            onChange={(e) => setJenisPeristiwa(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <option value="">Semua Peristiwa</option>
            {PERISTIWA_OPTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Filter</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDivisi('');
              setNip('');
              setJenisPeristiwa('');
              setPage(1);
              setAppliedFilters({ divisi: '', nip: '', jenisPeristiwa: '' });
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100"
          >
            Reset
          </button>
        </div>
      </form>

      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
          <p className="mt-3 text-sm font-medium text-[#1C1917]">
            Memuat riwayat audit perubahan keluarga...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-rose-900">Gagal Memuat Audit Trail</p>
              <p className="mt-1 text-sm text-rose-800">{error}</p>
              <button
                type="button"
                onClick={() => void loadAudit(divisi, nip, jenisPeristiwa, page)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <History className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[#1C1917]">
            Belum Ada Log Audit Sesuai Filter
          </h3>
          <p className="mt-1 text-sm text-stone-600">
            Catatan perubahan kelayakan akan muncul otomatis saat HRD menyetujui dokumen atau Cron Job evaluasi bulanan berjalan.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-[#F8F7F4] text-xs font-semibold uppercase tracking-wide text-stone-600">
                <tr>
                  <th className="px-4 py-3">Waktu Catat</th>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Peristiwa</th>
                  <th className="px-4 py-3">Tgl Efektif</th>
                  <th className="px-4 py-3">Perubahan Status</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 bg-white">
                {logs.map((log) => (
                  <tr key={log.idRiwayat} className="hover:bg-[#F8F7F4]/60">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {formatDateId(log.waktuCatat)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-semibold text-[#1C1917]">
                        {log.pegawai?.namaPegawai ?? `Pegawai #${log.idPegawai}`}
                      </p>
                      <p className="font-mono text-xs text-stone-600">
                        {log.pegawai?.nip ? `NIP ${log.pegawai.nip}` : `ID ${log.idPegawai}`}
                        {log.pegawai?.divisi ? ` | ${log.pegawai.divisi}` : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex rounded-md border border-stone-300 bg-[#F8F7F4] px-2 py-0.5 text-xs font-semibold text-[#1C1917]">
                        {log.jenisPeristiwa}
                      </span>
                      <p className="mt-0.5 text-xs text-stone-600">
                        {log.tipeEntitas} #{log.idEntitasTerkait}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                      {formatDateId(log.tanggalEfektif)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      <span className="text-stone-600">{log.tunjanganSebelum}</span>
                      <span className="mx-1.5 text-stone-400">ke</span>
                      <span className="font-semibold text-[#0F766E]">{log.tunjanganSesudah}</span>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-stone-700">
                      {log.keterangan || '-'}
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
                catatan)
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
