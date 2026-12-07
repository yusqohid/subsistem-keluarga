'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserRole } from '@pt-abc/shared';
import {
  AlertTriangle,
  Baby,
  Check,
  CheckCircle2,
  FileCheck2,
  Flag,
  Heart,
  IdCard,
  Info,
  Send,
} from 'lucide-react';
import {
  AppShell,
  CommandItem,
  NotificationPreviewItem,
} from '@/components/AppShell';
import { ChildrenTab } from '@/components/ess/ChildrenTab';
import { DocumentsTab } from '@/components/ess/DocumentsTab';
import {
  EventEntityType,
  EventReportModal,
} from '@/components/ess/EventReportModal';
import { KkFormTab } from '@/components/ess/KkFormTab';
import { SpouseTab } from '@/components/ess/SpouseTab';
import { EssProfile } from '@/components/ess/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AnimatedCounter } from '@/components/ui/AnimatedCounter';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'kk', label: '1. Kartu Keluarga', icon: IdCard },
  { id: 'pasangan', label: '2. Data Pasangan', icon: Heart },
  { id: 'anak', label: '3. Data Anak', icon: Baby },
  { id: 'dokumen', label: '4. Dokumen Legal', icon: FileCheck2 },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function EssPortalPage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('kk');
  const [profile, setProfile] = useState<EssProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [submittingToHrd, setSubmittingToHrd] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventInitialType, setEventInitialType] = useState<EventEntityType | undefined>(undefined);
  const [eventInitialId, setEventInitialId] = useState<number | undefined>(undefined);

  const loadProfile = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiFetch<EssProfile>('/ess/profile');
      setProfile(data);
    } catch (error) {
      if (error instanceof ApiError) {
        setLoadError(error.message);
      } else {
        setLoadError('Gagal memuat profil keluarga pegawai.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const activeKk = useMemo(() => {
    if (!profile || profile.kartuKeluarga.length === 0) {
      return null;
    }
    return profile.kartuKeluarga.find((kk) => kk.statusAktif) ?? profile.kartuKeluarga[0];
  }, [profile]);

  const revisionDocs = useMemo(() => {
    if (!profile) {
      return [];
    }
    return profile.dokumenPendukung.filter((doc) => doc.statusValidasi === 'Revisi');
  }, [profile]);

  const eligibilitySummary = useMemo(() => {
    if (!profile) {
      return null;
    }
    if (profile.eligibility_summary) {
      return {
        overallStatus: profile.eligibility_summary.status_kelayakan,
        tunjIstriStatus: profile.eligibility_summary.status_tunj_istri,
        eligibleChildrenCount: profile.eligibility_summary.anak_berhak_count,
        reserveChildrenCount: profile.eligibility_summary.anak_cadangan_count,
        totalChildrenCount: profile.eligibility_summary.anak_total_count,
        totalDocsCount: profile.dokumenPendukung.length,
        reason: profile.eligibility_summary.reason,
      };
    }
    return {
      overallStatus: profile.status_kelayakan ?? 'Pending',
      tunjIstriStatus: { label: 'Pending', tone: 'warning' as const },
      eligibleChildrenCount: 0,
      reserveChildrenCount: 0,
      totalChildrenCount: profile.dataAnak.length,
      totalDocsCount: profile.dokumenPendukung.length,
      reason: 'Menunggu sinkronisasi status dari server.',
    };
  }, [profile]);

  const stepperSteps = useMemo(() => {
    if (!profile) {
      return [];
    }
    const hasKk = Boolean(activeKk);
    const hasMembers = profile.dataPasangan.length > 0 || profile.dataAnak.length > 0;
    const hasDocs = profile.dokumenPendukung.length > 0;
    const allVerified =
      hasKk &&
      hasDocs &&
      revisionDocs.length === 0 &&
      !profile.dataPasangan.some((p) => p.statusVerifikasi === 'Draft') &&
      !profile.dataAnak.some((a) => a.statusVerifikasi === 'Draft') &&
      !profile.dokumenPendukung.some((d) => d.statusValidasi === 'Menunggu');

    return [
      { label: 'Data Induk', done: true },
      { label: 'Kartu Keluarga', done: hasKk },
      { label: 'Pasangan, Anak & Scan', done: hasMembers && hasDocs },
      { label: 'Verifikasi HRD', done: allVerified },
    ];
  }, [profile, activeKk, revisionDocs.length]);

  const completedStepsCount = useMemo(
    () => stepperSteps.filter((step) => step.done).length,
    [stepperSteps],
  );

  const notifications = useMemo<NotificationPreviewItem[]>(() => {
    return revisionDocs.map((doc) => ({
      id: `rev-${doc.idDokumen}`,
      title: `Revisi ${doc.jenisDokumen} (${doc.nomorDokumen})`,
      detail: doc.catatanRevisi || 'Silakan unggah ulang pindaian yang lebih jelas.',
      tone: 'danger',
    }));
  }, [revisionDocs]);

  const commandItems = useMemo<CommandItem[]>(() => {
    const tabCommands: CommandItem[] = TABS.map((tab) => ({
      id: `ess-tab-${tab.id}`,
      label: tab.label,
      description: `Buka tab ${tab.label} pada Portal ESS`,
      onSelect: () => setActiveTab(tab.id),
    }));
    if (profile && (profile.dataPasangan.length > 0 || profile.dataAnak.length > 0)) {
      tabCommands.push({
        id: 'ess-report-event',
        label: 'Laporkan Peristiwa Keluarga',
        description: 'Laporkan kelahiran, pernikahan, perceraian, atau wafat',
        onSelect: () => openEventModal(),
      });
    }
    return tabCommands;
  }, [profile]);

  async function handleSubmitToHrd() {
    setSubmitFeedback(null);
    setSubmittingToHrd(true);
    try {
      await apiFetch('/ess/submit', { method: 'POST' });
      const msg = 'Pengajuan data keluarga berhasil dikirim ke antrean verifikasi HRD.';
      setSubmitFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      await loadProfile();
    } catch (error) {
      const msg =
        error instanceof ApiError
          ? error.message
          : 'Gagal mengirim pengajuan ke HRD.';
      setSubmitFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setSubmittingToHrd(false);
    }
  }

  function openEventModal(type?: EventEntityType, id?: number) {
    setEventInitialType(type);
    setEventInitialId(id);
    setEventModalOpen(true);
  }

  return (
    <AppShell
      title="Portal ESS Data Keluarga"
      requireRoles={[UserRole.PEGAWAI]}
      notifications={notifications}
      commandItems={commandItems}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[22px] leading-tight tracking-tight">
              <span className="font-semibold text-[#111827]">Portal ESS Data Keluarga</span>
              {profile && (
                <span className="font-normal text-[#6B7280]"> · {profile.namaPegawai}</span>
              )}
            </h1>
            <p className="mt-0.5 text-[13px] text-[#6B7280]">
              Pembaruan Kartu Keluarga, Pasangan, Anak, dan Dokumen Legal untuk verifikasi HRD.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEventModal()}
              disabled={
                !profile ||
                (profile.dataPasangan.length === 0 && profile.dataAnak.length === 0)
              }
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50 sm:flex-none"
            >
              <Flag className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Laporkan Peristiwa</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSubmitToHrd()}
              disabled={submittingToHrd || !profile}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-2 disabled:opacity-60 sm:flex-none"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{submittingToHrd ? 'Mengirim...' : 'Kirim ke HRD'}</span>
            </button>
          </div>
        </div>

        {submitFeedback && (
          <div
            role={submitFeedback.type === 'error' ? 'alert' : 'status'}
            className={cn(
              'flex items-start gap-2.5 rounded-xl border p-3.5 text-[13px] font-medium',
              submitFeedback.type === 'error'
                ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]'
                : 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]',
            )}
          >
            {submitFeedback.type === 'error' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{submitFeedback.message}</span>
          </div>
        )}

        {revisionDocs.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[13px] text-[#991B1B]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Perlu Revisi Dokumen ({revisionDocs.length} dokumen)
                </p>
                <ul className="list-disc space-y-1 pl-4 text-[12px]">
                  {revisionDocs.map((doc) => (
                    <li key={doc.idDokumen}>
                      <span className="font-semibold">{doc.jenisDokumen}</span> ({doc.nomorDokumen}):{' '}
                      {doc.catatanRevisi || 'Silakan unggah ulang dokumen yang lebih jelas.'}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {loading && (
          <div
            role="status"
            className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#4B5563]"
          >
            <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
            <p className="mt-3 font-medium text-[#111827]">Memuat data profil keluarga...</p>
          </div>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[13px] font-medium text-[#991B1B]"
          >
            {loadError}
          </div>
        )}

        {!loading && profile && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="min-w-0 space-y-5 xl:col-span-8">
              <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[14.5px] font-semibold text-[#111827]">
                    Progres Kelengkapan Data Keluarga
                  </h2>
                  <span className="tabular-nums text-[12px] font-medium text-[#6B7280]">
                    {completedStepsCount} dari 4 langkah selesai
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {stepperSteps.map((step, idx) => {
                    const isCurrent = !step.done && idx === completedStepsCount;
                    return (
                      <div
                        key={step.label}
                        className={cn(
                          'flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors duration-200',
                          step.done
                            ? 'border-[#86EFAC] bg-[#DCFCE7]/50'
                            : isCurrent
                              ? 'border-[#111827] bg-white'
                              : 'border-[#E5E7EB] bg-[#F9FAFB]',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                            step.done
                              ? 'bg-[#16A34A] text-white'
                              : isCurrent
                                ? 'bg-[#111827] text-white'
                                : 'bg-[#E5E7EB] text-[#4B5563]',
                          )}
                        >
                          {step.done ? <Check className="h-3 w-3" strokeWidth={2.5} /> : idx + 1}
                        </span>
                        <span className="text-[12px] font-medium text-[#111827]">
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {eligibilitySummary?.overallStatus === 'Pending' && (
                  <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-2.5 text-[12.5px] text-[#9A3412]">
                      <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <p>
                        <span className="font-semibold">Status Kelayakan: Pending</span> — {eligibilitySummary.reason}
                      </p>
                    </div>
                    <StatusBadge tone="warning" className="self-start sm:self-center">
                      Pending
                    </StatusBadge>
                  </div>
                )}
              </section>

              <section
                aria-label="Data Induk Pegawai (Read-Only)"
                className="rounded-xl border border-[#E5E7EB] bg-white p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[14.5px] font-semibold text-[#111827]">
                    Data Induk Pegawai (Read-Only)
                  </h2>
                  <StatusBadge tone="neutral">{profile.statusKepegawaian}</StatusBadge>
                </div>
                <dl className="grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-[11.5px] text-[#6B7280]">NIP</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#111827]">
                      {profile.nip}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11.5px] text-[#6B7280]">Nama Pegawai</dt>
                    <dd className="mt-0.5 font-semibold text-[#111827]">{profile.namaPegawai}</dd>
                  </div>
                  <div>
                    <dt className="text-[11.5px] text-[#6B7280]">Divisi &amp; Jabatan</dt>
                    <dd className="mt-0.5 font-medium text-[#374151]">
                      {profile.divisi} · {profile.jabatan}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11.5px] text-[#6B7280]">Status Nikah Awal</dt>
                    <dd className="mt-0.5 font-medium text-[#374151]">
                      {profile.statusNikahAwal}
                    </dd>
                  </div>
                </dl>
              </section>

              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                <div
                  role="tablist"
                  aria-label="Formulir ESS Bertab"
                  className="grid grid-cols-2 gap-1 border-b border-[#E5E7EB] bg-[#F3F4F6] p-1.5 sm:flex sm:flex-wrap"
                >
                  {TABS.map((tab) => {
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
                          'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] sm:justify-start sm:text-[13px]',
                          isActive
                            ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                            : 'text-[#4B5563] hover:bg-white/60 hover:text-[#111827]',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <section key={activeTab} className="animate-panel-in p-4 sm:p-5">
                  {activeTab === 'kk' && (
                    <KkFormTab activeKk={activeKk} onSuccess={loadProfile} />
                  )}
                  {activeTab === 'pasangan' && (
                    <SpouseTab
                      spouses={profile.dataPasangan}
                      hasActiveKk={Boolean(activeKk)}
                      onSuccess={loadProfile}
                      onReportEvent={(spouse) => openEventModal('PASANGAN', spouse.idPasangan)}
                    />
                  )}
                  {activeTab === 'anak' && (
                    <ChildrenTab
                      childrenList={profile.dataAnak}
                      hasActiveKk={Boolean(activeKk)}
                      onSuccess={loadProfile}
                      onReportEvent={(child) => openEventModal('ANAK', child.idAnak)}
                    />
                  )}
                  {activeTab === 'dokumen' && (
                    <DocumentsTab
                      documents={profile.dokumenPendukung}
                      activeKk={activeKk}
                      spouses={profile.dataPasangan}
                      childrenList={profile.dataAnak}
                      onSuccess={loadProfile}
                    />
                  )}
                </section>
              </div>
            </div>

            <aside className="min-w-0 space-y-5 xl:col-span-4">
              {eligibilitySummary && (
                <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-[#111827]">
                      Status Kelayakan &amp; Kuota
                    </h2>
                    <StatusBadge
                      tone={
                        eligibilitySummary.overallStatus === 'Berhak'
                          ? 'success'
                          : eligibilitySummary.overallStatus === 'Pending'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {eligibilitySummary.overallStatus}
                    </StatusBadge>
                  </div>
                  <div className="divide-y divide-[#F3F4F6] text-[12.5px]">
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-[#4B5563]">Tunjangan Istri</span>
                      <StatusBadge tone={eligibilitySummary.tunjIstriStatus.tone}>
                        {eligibilitySummary.tunjIstriStatus.label}
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-[#4B5563]">Anak Terdaftar</span>
                      <span className="font-medium tabular-nums text-[#111827]">
                        <AnimatedCounter value={eligibilitySummary.totalChildrenCount} /> anak
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-[#4B5563]">Anak Berhak (Maks. 2)</span>
                      <span className="font-medium tabular-nums text-[#111827]">
                        <AnimatedCounter value={eligibilitySummary.eligibleChildrenCount} /> / 2 slot
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-[#4B5563]">Anak Cadangan</span>
                      <span className="font-medium tabular-nums text-[#111827]">
                        <AnimatedCounter value={eligibilitySummary.reserveChildrenCount} /> anak
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-[#4B5563]">Dokumen Terunggah</span>
                      <span className="font-medium tabular-nums text-[#111827]">
                        <AnimatedCounter value={eligibilitySummary.totalDocsCount} /> berkas
                      </span>
                    </div>
                  </div>
                </section>
              )}

              <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4">
                <h2 className="text-[14px] font-semibold text-[#111827]">
                  Ketentuan Tunjangan Keluarga
                </h2>
                <div className="space-y-2.5 text-[12px] leading-relaxed text-[#4B5563]">
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                    <p className="font-semibold text-[#111827]">RB-01 · Tunjangan Istri</p>
                    <p className="mt-0.5">
                      Aktif bagi pegawai pria menikah aktif dengan istri hidup dan dokumen terverifikasi HRD.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                    <p className="font-semibold text-[#111827]">RB-02 &amp; RB-03 · Kuota 2 Anak</p>
                    <p className="mt-0.5">
                      Anak belum menikah hingga usia 20 tahun berhak tunjangan (maks. 2 anak). Anak ke-3 otomatis berstatus Cadangan dan naik bila slot kosong.
                    </p>
                  </div>
                </div>
              </section>
            </aside>

            <EventReportModal
              open={eventModalOpen}
              onClose={() => setEventModalOpen(false)}
              onSuccess={loadProfile}
              spouses={profile.dataPasangan}
              childrenList={profile.dataAnak}
              initialEntityType={eventInitialType}
              initialEntityId={eventInitialId}
            />
          </div>
        )}
      </div>
    </AppShell>
  );
}
