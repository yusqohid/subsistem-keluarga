'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { UserRole } from '@pt-abc/shared';
import {
  AlertCircle,
  ArrowUpRight,
  Baby,
  ChevronDown,
  ChevronUp,
  Clock,
  FileSpreadsheet,
  HeartHandshake,
  History,
  Inbox,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  AppShell,
  CommandItem,
  NotificationPreviewItem,
} from '@/components/AppShell';
import { AuditLogTable } from '@/components/hrd/AuditLogTable';
import { H90WarningTable } from '@/components/hrd/H90WarningTable';
import { RecapExportPanel } from '@/components/hrd/RecapExportPanel';
import { SideBySideReview } from '@/components/hrd/SideBySideReview';
import { HrdDashboardResponse } from '@/components/hrd/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch, getCurrentUser } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';

type HrdTabId = 'verifikasi' | 'h90' | 'rekap' | 'audit';

function HrdDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [role, setRole] = useState<UserRole | null>(null);
  const [username, setUsername] = useState<string>('');
  const [activeTab, setActiveTab] = useState<HrdTabId>('verifikasi');
  const [dashboard, setDashboard] = useState<HrdDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [recapNipFilter, setRecapNipFilter] = useState('');
  const [pendingExpanded, setPendingExpanded] = useState(false);

  const tabParam = searchParams.get('tab') as HrdTabId | null;

  useEffect(() => {
    if (!tabParam) {
      return;
    }
    if (['verifikasi', 'h90', 'rekap', 'audit'].includes(tabParam)) {
      if (role === UserRole.PIMPINAN && tabParam === 'verifikasi') {
        setActiveTab('h90');
      } else {
        setActiveTab(tabParam);
      }
    }
  }, [tabParam, role]);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [currentUser, dashboardData] = await Promise.all([
        getCurrentUser(),
        apiFetch<HrdDashboardResponse>('/hrd/dashboard'),
      ]);
      setRole(currentUser.role);
      setUsername(currentUser.username);
      if (currentUser.role === UserRole.PIMPINAN) {
        setActiveTab((prev) => (prev === 'verifikasi' ? 'h90' : prev));
      }
      setDashboard(dashboardData);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat ringkasan KPI dashboard HRD.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const isPimpinan = role === UserRole.PIMPINAN;

  const selectTab = useCallback(
    (tab: HrdTabId, nipFilter?: string) => {
      if (typeof nipFilter === 'string') {
        setRecapNipFilter(nipFilter);
      } else if (tab !== 'rekap') {
        setRecapNipFilter('');
      }
      setActiveTab(tab);
      router.replace(`/hrd?tab=${tab}`, { scroll: false });
    },
    [router],
  );

  async function handleEvaluateAll() {
    if (isPimpinan) return;
    setEvaluating(true);
    try {
      const res = await apiFetch<{
        status?: string;
        job_id?: string;
        message?: string;
      }>('/hrd/evaluate-all', {
        method: 'POST',
      });

      if (res?.job_id) {
        for (let attempt = 0; attempt < 30; attempt += 1) {
          const job = await apiFetch<{
            status: 'RUNNING' | 'COMPLETED' | 'FAILED';
            processedEmployees: number;
            error?: string;
          }>(`/hrd/evaluate-all/${res.job_id}`);
          if (job.status === 'COMPLETED') {
            showToast(
              `Evaluasi kelayakan massal selesai (${job.processedEmployees} pegawai diproses).`,
              'success',
            );
            await loadDashboard();
            return;
          }
          if (job.status === 'FAILED') {
            throw new Error(job.error || 'Job evaluasi massal gagal.');
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }

      showToast(
        res?.message || 'Evaluasi kelayakan tunjangan seluruh pegawai selesai dijalankan.',
        'success',
      );
      await loadDashboard();
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal menjalankan evaluasi massal.',
        'error',
      );
    } finally {
      setEvaluating(false);
    }
  }

  const tabs = useMemo(() => {
    const base: Array<{
      id: HrdTabId;
      label: string;
      icon: typeof ShieldCheck;
      badge?: number;
    }> = [];

    if (!isPimpinan) {
      base.push({
        id: 'verifikasi',
        label: 'Antrean Verifikasi',
        icon: ShieldCheck,
        badge: dashboard?.kpi.antrean_verifikasi,
      });
    }

    base.push(
      {
        id: 'h90',
        label: 'Peringatan Dini H-90',
        icon: Clock,
        badge: dashboard?.early_warning_h90.length,
      },
      {
        id: 'rekap',
        label: 'Rekap & Ekspor',
        icon: FileSpreadsheet,
      },
      {
        id: 'audit',
        label: 'Audit Trail',
        icon: History,
      },
    );

    return base;
  }, [isPimpinan, dashboard]);

  const notifications = useMemo<NotificationPreviewItem[]>(() => {
    if (!dashboard) return [];
    const items: NotificationPreviewItem[] = [];
    if (dashboard.kpi.antrean_verifikasi > 0 && !isPimpinan) {
      items.push({
        id: 'hrd-queue',
        title: `${dashboard.kpi.antrean_verifikasi} berkas menunggu verifikasi`,
        detail: 'Buka tab Antrean Verifikasi untuk pemeriksaan side-by-side.',
        tone: 'warning',
        href: '/hrd?tab=verifikasi',
      });
    }
    if (dashboard.early_warning_h90.length > 0) {
      items.push({
        id: 'hrd-h90',
        title: `${dashboard.early_warning_h90.length} anak dalam jendela H-90`,
        detail: 'Akan mencapai usia 20 tahun dalam 90 hari ke depan.',
        tone: 'danger',
        href: '/hrd?tab=h90',
      });
    }
    if (dashboard.pending_new_employees.length > 0) {
      items.push({
        id: 'hrd-pending',
        title: `${dashboard.pending_new_employees.length} pegawai baru belum lengkap`,
        detail: 'Status nikah awal Belum Terdata dan belum ada KK.',
        tone: 'info',
      });
    }
    return items;
  }, [dashboard, isPimpinan]);

  const commandItems = useMemo<CommandItem[]>(() => {
    return tabs.map((tab) => ({
      id: `cmd-hrd-${tab.id}`,
      label: tab.label,
      description: `Buka modul ${tab.label}`,
      onSelect: () => selectTab(tab.id),
    }));
  }, [tabs, selectTab]);

  const wifePercentage =
    dashboard && dashboard.kpi.total_pegawai > 0
      ? Math.round((dashboard.kpi.berhak_tunj_istri / dashboard.kpi.total_pegawai) * 100)
      : null;

  return (
    <AppShell
      title="Dashboard & Verifikasi HRD"
      requireRoles={[UserRole.HRD, UserRole.PIMPINAN]}
      queueCount={dashboard?.kpi.antrean_verifikasi}
      notifications={notifications}
      commandItems={commandItems}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[22px] leading-tight tracking-tight">
              <span className="font-semibold text-[#111827]">
                Dashboard Operasional &amp; Verifikasi
              </span>
              {username && (
                <span className="font-normal text-[#6B7280]"> · {username}</span>
              )}
            </h1>
            <p className="mt-0.5 text-[13px] text-[#6B7280]">
              {isPimpinan
                ? 'Mode Pimpinan (Baca Saja): Pantau peringatan dini H-90, rekap kelayakan, dan audit trail.'
                : 'Verifikasi side-by-side dokumen legal, pantau peringatan dini H-90, dan ekspor rekap penggajian.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Segarkan KPI</span>
            </button>
            {!isPimpinan && (
              <button
                type="button"
                disabled={evaluating}
                onClick={() => void handleEvaluateAll()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
              >
                <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{evaluating ? 'Mengevaluasi...' : 'Evaluasi Massal'}</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <p className="text-[14px] font-semibold text-[#991B1B]">
                  Gagal Memuat KPI Dashboard
                </p>
                <p className="mt-0.5 text-[13px] text-[#991B1B]">{error}</p>
              </div>
            </div>
          </div>
        )}

        <section
          aria-label="Ringkasan KPI Kelayakan Tunjangan"
          className="grid grid-cols-2 divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:grid-cols-5"
        >
          <button
            type="button"
            onClick={() => selectTab('rekap')}
            className="group relative flex flex-col justify-between p-4 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111827]"
          >
            <div className="flex items-center justify-between text-[12px] text-[#4B5563]">
              <span className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[#111827]" strokeWidth={1.75} aria-hidden="true" />
                <span>Total Pegawai</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#4B5563] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-[1.15] tabular-nums text-[#111827]">
                {loading ? '...' : <AnimatedCounter value={dashboard?.kpi.total_pegawai ?? 0} />}
              </span>
              <span className="text-[11.5px] text-[#6B7280]">terdata</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectTab('rekap')}
            className="group relative flex flex-col justify-between p-4 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111827]"
          >
            <div className="flex items-center justify-between text-[12px] text-[#4B5563]">
              <span className="flex items-center gap-1.5">
                <HeartHandshake className="h-3.5 w-3.5 text-[#5B21B6]" strokeWidth={1.75} aria-hidden="true" />
                <span>Berhak Tunj. Istri</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#4B5563] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-[1.15] tabular-nums text-[#111827]">
                {loading ? '...' : <AnimatedCounter value={dashboard?.kpi.berhak_tunj_istri ?? 0} />}
              </span>
              {wifePercentage !== null && (
                <span className="tabular-nums text-[11.5px] font-medium text-[#166534]">
                  {wifePercentage}%
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectTab('rekap')}
            className="group relative flex flex-col justify-between p-4 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111827]"
          >
            <div className="flex items-center justify-between text-[12px] text-[#4B5563]">
              <span className="flex items-center gap-1.5">
                <Baby className="h-3.5 w-3.5 text-[#1E40AF]" strokeWidth={1.75} aria-hidden="true" />
                <span>Anak Berhak</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#4B5563] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-[1.15] tabular-nums text-[#111827]">
                {loading ? '...' : <AnimatedCounter value={dashboard?.kpi.anak_berhak ?? 0} />}
              </span>
              <span className="text-[11.5px] font-medium text-[#1E40AF]">&le; 2 anak</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectTab(isPimpinan ? 'h90' : 'verifikasi')}
            className="group relative flex flex-col justify-between p-4 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111827]"
          >
            <div className="flex items-center justify-between text-[12px] text-[#4B5563]">
              <span className="flex items-center gap-1.5">
                <Inbox className="h-3.5 w-3.5 text-[#9A3412]" strokeWidth={1.75} aria-hidden="true" />
                <span>Antrean Verifikasi</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#4B5563] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-[1.15] tabular-nums text-[#111827]">
                {loading ? '...' : <AnimatedCounter value={dashboard?.kpi.antrean_verifikasi ?? 0} />}
              </span>
              <span className="text-[11.5px] font-medium text-[#9A3412]">
                {(dashboard?.kpi.antrean_verifikasi ?? 0) > 0 ? 'Menunggu' : 'Tuntas'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectTab('h90')}
            className="group relative col-span-2 flex flex-col justify-between p-4 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111827] sm:col-span-1"
          >
            <div className="flex items-center justify-between text-[12px] text-[#4B5563]">
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
                <span>H-90 Usia 20</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#4B5563] opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-[1.15] tabular-nums text-[#111827]">
                {loading ? '...' : <AnimatedCounter value={dashboard?.early_warning_h90.length ?? 0} />}
              </span>
              <span className="text-[11.5px] font-medium text-[#991B1B]">Batas usia</span>
            </div>
          </button>
        </section>

        {dashboard && dashboard.pending_new_employees.length > 0 && (() => {
          const totalPending =
            dashboard.pending_new_employees_total ?? dashboard.pending_new_employees.length;
          const visiblePending = pendingExpanded
            ? dashboard.pending_new_employees
            : dashboard.pending_new_employees.slice(0, 3);
          const hasMore = dashboard.pending_new_employees.length > 3;

          return (
            <section
              aria-label="Daftar Pegawai Baru Berstatus Pending"
              className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white"
            >
              <div className="flex flex-col gap-2 border-b border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-[#111827]">
                    Pegawai Baru Belum Lengkap KK
                  </h2>
                  <StatusBadge tone="warning" className="tabular-nums">
                    {totalPending} Pending
                  </StatusBadge>
                  <span className="text-[12px] text-[#6B7280]">
                    Status nikah awal Belum Terdata dan belum mengunggah Kartu Keluarga
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {hasMore && (
                    <button
                      type="button"
                      onClick={() => setPendingExpanded((prev) => !prev)}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#374151] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                    >
                      <span>
                        {pendingExpanded
                          ? 'Ringkas'
                          : `Lihat ${dashboard.pending_new_employees.length} daftar`}
                      </span>
                      {pendingExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => selectTab('rekap', '')}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                  >
                    <span>Buka Rekap</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <ul className="divide-y divide-[#F3F4F6]">
                {visiblePending.map((emp) => {
                  const initials = emp.namaPegawai
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase();
                  return (
                    <li
                      key={emp.idPegawai}
                      className="flex flex-col gap-2 px-4 py-2.5 transition-colors hover:bg-[#F9FAFB] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F3F4F6] text-[11px] font-semibold text-[#111827]"
                        >
                          {initials || 'PG'}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#111827]">
                            {emp.namaPegawai}
                          </p>
                          <p className="truncate tabular-nums text-[12px] text-[#6B7280]">
                            NIP {emp.nip} · {emp.divisi} · {emp.jabatan}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pl-11 sm:justify-end sm:pl-0">
                        <span className="tabular-nums text-[12px] text-[#6B7280]">
                          Masuk {formatDateId(emp.tanggalMasuk)}
                        </span>
                        <button
                          type="button"
                          onClick={() => selectTab('rekap', emp.nip)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                        >
                          <span>Periksa</span>
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })()}

        <div
          role="tablist"
          aria-label="Menu Modul HRD"
          className="inline-flex w-full flex-wrap gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1 sm:w-auto"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
                  isActive
                    ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                    : 'text-[#4B5563] hover:bg-white/60 hover:text-[#111827]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && (
                  <StatusBadge
                    tone={isActive ? 'neutral' : 'warning'}
                    className="tabular-nums"
                  >
                    {tab.badge}
                  </StatusBadge>
                )}
              </button>
            );
          })}
        </div>

        <section key={activeTab} aria-live="polite" className="animate-panel-in">
          {role !== null && activeTab === 'verifikasi' && !isPimpinan && (
            <SideBySideReview
              isReadOnly={isPimpinan}
              onActionComplete={loadDashboard}
            />
          )}
          {role !== null && activeTab === 'h90' && <H90WarningTable />}
          {role !== null && activeTab === 'rekap' && (
            <RecapExportPanel initialNip={recapNipFilter} />
          )}
          {role !== null && activeTab === 'audit' && <AuditLogTable />}
        </section>
      </div>
    </AppShell>
  );
}

export default function HrdDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F6F7] p-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white px-5 py-3 text-[13px] font-medium text-[#111827]">
            Memuat dashboard HRD...
          </div>
        </div>
      }
    >
      <HrdDashboardContent />
    </Suspense>
  );
}
