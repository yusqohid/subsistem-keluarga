'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserRole } from '@pt-abc/shared';
import {
  AlertTriangle,
  Baby,
  CheckCircle2,
  FileCheck2,
  Flag,
  Heart,
  IdCard,
  Send,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ChildrenTab } from '@/components/ess/ChildrenTab';
import { DocumentsTab } from '@/components/ess/DocumentsTab';
import {
  EventEntityType,
  EventReportModal,
} from '@/components/ess/EventReportModal';
import { KkFormTab } from '@/components/ess/KkFormTab';
import { SpouseTab } from '@/components/ess/SpouseTab';
import { EssProfile } from '@/components/ess/types';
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

  async function handleSubmitToHrd() {
    setSubmitFeedback(null);
    setSubmittingToHrd(true);
    try {
      await apiFetch('/ess/submit', { method: 'POST' });
      setSubmitFeedback({
        type: 'success',
        message: 'Pengajuan data keluarga berhasil dikirim ke antrean verifikasi HRD.',
      });
      await loadProfile();
    } catch (error) {
      setSubmitFeedback({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Gagal mengirim pengajuan ke HRD.',
      });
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
    <AppShell title="Portal ESS Keluarga" requireRoles={[UserRole.PEGAWAI]}>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">
              Portal ESS Data Keluarga
            </h1>
            <p className="text-sm text-slate-600">
              Pembaruan Kartu Keluarga, Pasangan, Anak, dan Dokumen Legal untuk verifikasi HRD.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openEventModal()}
              disabled={!profile || (profile.dataPasangan.length === 0 && profile.dataAnak.length === 0)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              <Flag className="h-4 w-4" aria-hidden="true" />
              <span>Laporkan Peristiwa</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSubmitToHrd()}
              disabled={submittingToHrd || !profile}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submittingToHrd ? 'Mengirim...' : 'Kirim ke HRD'}</span>
            </button>
          </div>
        </div>

        {submitFeedback && (
          <div
            role={submitFeedback.type === 'error' ? 'alert' : 'status'}
            className={cn(
              'flex items-start gap-2 rounded-xl border p-3.5 text-sm',
              submitFeedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700',
            )}
          >
            {submitFeedback.type === 'error' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{submitFeedback.message}</span>
          </div>
        )}

        {revisionDocs.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Perlu Revisi Dokumen ({revisionDocs.length} dokumen)
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs">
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
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Memuat data profil keluarga...
          </div>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {loadError}
          </div>
        )}

        {!loading && profile && (
          <>
            <section
              aria-label="Data Induk Pegawai (Read-Only)"
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                  Data Induk Pegawai (Read-Only)
                </h2>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {profile.statusKepegawaian}
                </span>
              </div>
              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-xs text-slate-500">NIP</dt>
                  <dd className="font-mono font-semibold text-slate-900">{profile.nip}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Nama Pegawai</dt>
                  <dd className="font-semibold text-slate-900">{profile.namaPegawai}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Divisi</dt>
                  <dd className="font-medium text-slate-800">{profile.divisi}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Jabatan</dt>
                  <dd className="font-medium text-slate-800">{profile.jabatan}</dd>
                </div>
              </dl>
            </section>

            <div
              role="tablist"
              aria-label="Formulir ESS Bertab"
              className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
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
                      'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:justify-start sm:text-sm',
                      isActive
                        ? 'bg-[#0F766E] text-white shadow-xs'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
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
                  onSuccess={loadProfile}
                />
              )}
            </section>

            <EventReportModal
              open={eventModalOpen}
              onClose={() => setEventModalOpen(false)}
              onSuccess={loadProfile}
              spouses={profile.dataPasangan}
              childrenList={profile.dataAnak}
              initialEntityType={eventInitialType}
              initialEntityId={eventInitialId}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
