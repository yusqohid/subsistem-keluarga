'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DIVISI_LIST, JenisPeristiwa } from '@pt-abc/shared';
import { AlertCircle, History, RefreshCw, Search } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ApiError, apiFetch } from '@/lib/api';
import {
  formatDateId,
  formatDateTimeWib,
  formatPeristiwaLabel,
  formatTipeEntitasLabel,
  formatTunjanganStatusLabel,
  getPeristiwaTone,
  getTunjanganStatusTone,
} from '@/lib/utils';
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
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label
            htmlFor="audit-filter-divisi"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Divisi
          </label>
          <select
            id="audit-filter-divisi"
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
            htmlFor="audit-filter-nip"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            NIP Pegawai
          </label>
          <input
            id="audit-filter-nip"
            type="text"
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            placeholder="Contoh: 202104015"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label
            htmlFor="audit-filter-peristiwa"
            className="block text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase"
          >
            Jenis Peristiwa
          </label>
          <select
            id="audit-filter-peristiwa"
            value={jenisPeristiwa}
            onChange={(e) => setJenisPeristiwa(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <option value="">Semua Peristiwa</option>
            {PERISTIWA_OPTIONS.map((item) => (
              <option key={item} value={item}>
                {formatPeristiwaLabel(item)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
          >
            Reset
          </button>
        </div>
      </form>

      {loading ? (
        <div role="status" className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
          <p className="mt-3 text-[13px] font-medium text-[#111827]">
            Memuat riwayat audit perubahan keluarga...
          </p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[#991B1B]">Gagal Memuat Audit Trail</p>
              <p className="mt-1 text-[13px] text-[#991B1B]">{error}</p>
              <button
                type="button"
                onClick={() => void loadAudit(divisi, nip, jenisPeristiwa, page)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          <History className="mx-auto h-8 w-8 text-[#6B7280]" strokeWidth={1.75} aria-hidden="true" />
          <h3 className="mt-3 text-[15px] font-semibold text-[#111827]">
            Belum Ada Log Audit Sesuai Filter
          </h3>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Catatan perubahan kelayakan tercatat otomatis saat HRD menyetujui dokumen atau Cron Job evaluasi bulanan berjalan.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                  <th className="px-4 py-2.5">Waktu Catat</th>
                  <th className="px-3 py-2.5">Pegawai</th>
                  <th className="px-3 py-2.5">Peristiwa</th>
                  <th className="px-3 py-2.5">Tgl Efektif</th>
                  <th className="px-3 py-2.5">Perubahan Status</th>
                  <th className="px-4 py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] bg-white">
                {logs.map((log) => (
                  <tr key={log.idRiwayat} className="transition-colors hover:bg-[#F9FAFB]">
                    <td className="whitespace-nowrap px-4 py-3.5 align-top tabular-nums text-[12px] text-[#4B5563]">
                      {formatDateTimeWib(log.waktuCatat)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      <p className="font-medium text-[#111827]">
                        {log.pegawai?.namaPegawai ?? `Pegawai #${log.idPegawai}`}
                      </p>
                      <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#6B7280]">
                        {log.pegawai?.nip ? `NIP ${log.pegawai.nip}` : `ID ${log.idPegawai}`}
                        {log.pegawai?.divisi ? ` · ${log.pegawai.divisi}` : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      <StatusBadge tone={getPeristiwaTone(log.jenisPeristiwa)}>
                        {formatPeristiwaLabel(log.jenisPeristiwa)}
                      </StatusBadge>
                      <p className="mt-1 text-[11.5px] text-[#6B7280]">
                        {formatTipeEntitasLabel(log.tipeEntitas, log.idEntitasTerkait)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-[12px] text-[#4B5563]">
                      {formatDateId(log.tanggalEfektif)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 align-top text-[12px]">
                      <div className="inline-flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone="neutral">
                          {formatTunjanganStatusLabel(log.tunjanganSebelum)}
                        </StatusBadge>
                        <span className="text-[11px] font-medium text-[#6B7280]" aria-label="menjadi">
                          {' → '}
                        </span>
                        <StatusBadge tone={getTunjanganStatusTone(log.tunjanganSesudah)}>
                          {formatTunjanganStatusLabel(log.tunjanganSesudah)}
                        </StatusBadge>
                      </div>
                    </td>
                    <td className="min-w-[220px] max-w-sm px-4 py-3.5 align-top text-[12px] leading-relaxed text-[#374151]">
                      {log.keterangan || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-[12px] text-[#4B5563]">
              <span className="tabular-nums">
                Halaman {pagination.page} dari {Math.max(1, pagination.total_pages)} ({pagination.total_records} catatan)
              </span>
              {pagination.total_pages > 1 && (
                <div className="flex gap-2">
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
