'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserRole } from '@pt-abc/shared';
import {
  AlertCircle,
  Clock,
  FileSpreadsheet,
  History,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AuditLogTable } from '@/components/hrd/AuditLogTable';
import { H90WarningTable } from '@/components/hrd/H90WarningTable';
import { RecapExportPanel } from '@/components/hrd/RecapExportPanel';
import { SideBySideReview } from '@/components/hrd/SideBySideReview';
import { HrdDashboardResponse } from '@/components/hrd/types';
import { ApiError, apiFetch, getCurrentUser } from '@/lib/api';
import { cn } from '@/lib/utils';

type HrdTabId = 'verifikasi' | 'h90' | 'rekap' | 'audit';

export default function HrdDashboardPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [activeTab, setActiveTab] = useState<HrdTabId>('verifikasi');
  const [dashboard, setDashboard] = useState<HrdDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [currentUser, dashboardData] = await Promise.all([
        getCurrentUser(),
        apiFetch<HrdDashboardResponse>('/hrd/dashboard'),
      ]);
      setRole(currentUser.role);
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

  return (
    <AppShell
      title="Dashboard & Verifikasi HRD"
      requireRoles={[UserRole.HRD, UserRole.PIMPINAN]}
    >
      <div className="space-y-6">
        <section className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-semibold text-[#1C1917] sm:text-xl">
              Dashboard Operasional & Verifikasi Keluarga
            </h1>
            <p className="text-sm text-stone-600">
              {isPimpinan
                ? 'Mode Pimpinan (Baca Saja): Pantau peringatan dini H-90, rekap kelayakan, dan audit trail.'
                : 'Verifikasi side-by-side dokumen legal, pantau peringatan dini H-90, dan ekspor rekap penggajian.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Segarkan KPI</span>
          </button>
        </section>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-rose-900">
                  Gagal Memuat KPI Dashboard
                </p>
                <p className="mt-1 text-sm text-rose-800">{error}</p>
              </div>
            </div>
          </div>
        )}

        <section
          aria-label="Ringkasan KPI Kelayakan Tunjangan"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Total Pegawai Terdata
            </p>
            <p className="mt-2 text-2xl font-semibold text-[#1C1917]">
              {loading ? '...' : (dashboard?.kpi.total_pegawai ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Berhak Tunj. Istri
            </p>
            <p className="mt-2 text-2xl font-semibold text-emerald-800">
              {loading ? '...' : (dashboard?.kpi.berhak_tunj_istri ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Anak Berhak Tunjangan
            </p>
            <p className="mt-2 text-2xl font-semibold text-[#0F766E]">
              {loading ? '...' : (dashboard?.kpi.anak_berhak ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Antrean Verifikasi
            </p>
            <p className="mt-2 text-2xl font-semibold text-amber-800">
              {loading ? '...' : (dashboard?.kpi.antrean_verifikasi ?? 0)}
            </p>
          </div>
        </section>

        {dashboard && dashboard.pending_new_employees.length > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <UserPlus className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-amber-950">
                  Pegawai Baru Berstatus Pending ({dashboard.pending_new_employees.length})
                </h2>
                <p className="mt-0.5 text-xs text-amber-900">
                  Pegawai berikut memiliki status nikah awal Belum Terdata dan belum melengkapi Kartu Keluarga.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {dashboard.pending_new_employees.map((emp) => (
                    <span
                      key={emp.idPegawai}
                      className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-950"
                    >
                      {emp.nip} : {emp.namaPegawai} ({emp.divisi})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        <div
          role="tablist"
          aria-label="Menu Modul HRD"
          className="flex flex-wrap gap-2 rounded-xl border border-stone-200 bg-white p-2"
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
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]',
                  isActive
                    ? 'bg-[#0F766E] text-white'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-[#1C1917]',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && (
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-xs font-semibold',
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-100 text-stone-700',
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <section aria-live="polite">
          {activeTab === 'verifikasi' && !isPimpinan && (
            <SideBySideReview
              isReadOnly={isPimpinan}
              onActionComplete={loadDashboard}
            />
          )}
          {activeTab === 'h90' && <H90WarningTable />}
          {activeTab === 'rekap' && <RecapExportPanel />}
          {activeTab === 'audit' && <AuditLogTable />}
        </section>
      </div>
    </AppShell>
  );
}
