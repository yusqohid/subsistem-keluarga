'use client';

import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { UserRole } from '@pt-abc/shared';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  HardDrive,
  History,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Server,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppShell, CommandItem } from '@/components/AppShell';
import { AuditLogTable } from '@/components/hrd/AuditLogTable';
import { AdminUserItem } from '@/components/hrd/types';
import { StatusBadge, StatusTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, formatAdminActionLabel, formatDateId, formatDateTimeWib, getAdminActionTone } from '@/lib/utils';

type AdminTabId = 'users' | 'integrasi' | 'audit';

interface AdminAuditLogItem {
  idLog: number;
  actorUsername: string;
  aksi: string;
  targetUsername: string | null;
  detail: string | null;
  waktuCatat: string;
}

interface IntegrationHealth {
  status: 'ok' | 'degraded';
  db: 'connected' | 'disconnected';
  storage: 'connected' | 'disconnected';
  last_sync_at: string | null;
  timestamp: string;
}

const ASSIGNABLE_ROLES = [
  UserRole.PEGAWAI,
  UserRole.HRD,
  UserRole.PIMPINAN,
  UserRole.ADMIN,
  UserRole.INTEGRATION,
] as const;

const ROLE_TONES: Record<UserRole, StatusTone> = {
  [UserRole.ADMIN]: 'violet',
  [UserRole.HRD]: 'info',
  [UserRole.PEGAWAI]: 'neutral',
  [UserRole.INTEGRATION]: 'success',
  [UserRole.PIMPINAN]: 'neutral',
};

const RBAC_MATRIX = [
  {
    role: UserRole.ADMIN,
    name: 'Admin Sistem',
    scope: 'Kelola akun RBAC, pemicu evaluasi massal, serta pemantauan integrasi & kesehatan sistem',
  },
  {
    role: UserRole.HRD,
    name: 'Personalia / HRD',
    scope: 'Verifikasi dokumen side-by-side, kelola peringatan H-90, rekap & ekspor penggajian',
  },
  {
    role: UserRole.PEGAWAI,
    name: 'Pegawai PT. ABC',
    scope: 'Akses mandiri Portal ESS untuk KK, Pasangan, Anak, unggah dokumen, dan lapor peristiwa',
  },
  {
    role: UserRole.INTEGRATION,
    name: 'Penggajian & Subsistem Lain',
    scope: 'Akses read-only REST API (/integration/*) dan PostgreSQL Read-Only Views',
  },
  {
    role: UserRole.PIMPINAN,
    name: 'Pimpinan Perusahaan',
    scope: 'Pantau KPI dashboard, peringatan H-90, rekap kelayakan, dan audit trail (baca saja)',
  },
];

const SAMPLE_INTEGRATION_PAYLOAD = JSON.stringify(
  {
    status: 'success',
    periode: '2026-12',
    total_records: 5,
    data: [
      {
        nip: '202104015',
        status_tunj_istri: 'Ya',
        berhak_tunj_istri: true,
        anak_berhak: 2,
        catatan: 'Aktif; Anak ke-3 Cadangan',
      },
    ],
  },
  null,
  2,
);

function AdminPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTabId>('users');
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [loadingAdminAudit, setLoadingAdminAudit] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>(UserRole.PEGAWAI);
  const [newIdPegawai, setNewIdPegawai] = useState('');
  const [creating, setCreating] = useState(false);

  const [resetTarget, setResetTarget] = useState<AdminUserItem | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetting, setResetting] = useState(false);

  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [evaluatingAll, setEvaluatingAll] = useState(false);

  const tabParam = searchParams.get('tab') as AdminTabId | null;
  useEffect(() => {
    if (tabParam === 'users' || tabParam === 'integrasi' || tabParam === 'audit') {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const selectTab = useCallback(
    (tab: AdminTabId) => {
      setActiveTab(tab);
      router.replace(`/admin?tab=${tab}`, { scroll: false });
    },
    [router],
  );

  const loadUsers = useCallback(async () => {
    setUsersError(null);
    setLoadingUsers(true);
    try {
      const data = await apiFetch<AdminUserItem[]>('/admin/users');
      setUsers(data);
    } catch (err) {
      setUsersError(
        err instanceof ApiError
          ? err.message
          : 'Gagal memuat daftar akun pengguna RBAC.',
      );
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const data = await apiFetch<IntegrationHealth>('/integration/health');
      setHealth(data);
    } catch {
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const loadAdminAudit = useCallback(async () => {
    setLoadingAdminAudit(true);
    try {
      const res = await apiFetch<{ data: AdminAuditLogItem[] }>('/admin/audit');
      setAdminAuditLogs(res.data ?? []);
    } catch {
      setAdminAuditLogs([]);
    } finally {
      setLoadingAdminAudit(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
    void loadHealth();
    void loadAdminAudit();
  }, [loadUsers, loadHealth, loadAdminAudit]);

  useEffect(() => {
    if (!createOpen && !resetTarget) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCreateOpen(false);
        setResetTarget(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createOpen, resetTarget]);

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsedPegawaiId = newIdPegawai.trim()
      ? Number.parseInt(newIdPegawai.trim(), 10)
      : undefined;

    if (
      newIdPegawai.trim() &&
      (parsedPegawaiId === undefined || Number.isNaN(parsedPegawaiId) || parsedPegawaiId < 1)
    ) {
      setFeedback({
        type: 'error',
        message: 'ID Pegawai harus berupa bilangan bulat positif.',
      });
      return;
    }

    setCreating(true);
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
          ...(parsedPegawaiId !== undefined ? { idPegawai: parsedPegawaiId } : {}),
        }),
      });
      setCreateOpen(false);
      setNewUsername('');
      setNewPassword('');
      setNewIdPegawai('');
      setNewRole(UserRole.PEGAWAI);
      const msg = 'Akun pengguna baru berhasil dibuat.';
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      await loadUsers();
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Gagal membuat akun pengguna baru.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user: AdminUserItem) {
    setFeedback(null);
    setTogglingId(user.idUser);
    try {
      await apiFetch(`/admin/users/${user.idUser}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const msg = `Status akun ${user.username} diperbarui menjadi ${
        !user.isActive ? 'Aktif' : 'Nonaktif'
      }.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      await loadUsers();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : `Gagal mengubah status aktif akun ${user.username}.`;
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) {
      return;
    }
    setFeedback(null);
    setResetting(true);
    try {
      await apiFetch(`/admin/users/${resetTarget.idUser}/reset-password`, {
        method: 'PATCH',
        body: JSON.stringify({ password: resetPasswordValue }),
      });
      const msg = `Kata sandi untuk akun ${resetTarget.username} berhasil diatur ulang.`;
      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : `Gagal mengatur ulang kata sandi ${resetTarget.username}.`;
      setFeedback({ type: 'error', message: msg });
    } finally {
      setResetting(false);
    }
  }

  async function handleEvaluateAll() {
    setFeedback(null);
    setEvaluatingAll(true);
    try {
      const result = await apiFetch<{
        message?: string;
        job_id?: string;
      }>('/hrd/evaluate-all', { method: 'POST' });

      let msg = result?.message || 'Evaluasi kelayakan massal dimulai.';
      if (result?.job_id) {
        for (let attempt = 0; attempt < 30; attempt += 1) {
          const job = await apiFetch<{
            status: 'RUNNING' | 'COMPLETED' | 'FAILED';
            processedEmployees: number;
            error?: string;
          }>(`/hrd/evaluate-all/${result.job_id}`);
          if (job.status === 'COMPLETED') {
            msg = `Evaluasi kelayakan massal selesai dijalankan (${job.processedEmployees} pegawai diproses).`;
            break;
          }
          if (job.status === 'FAILED') {
            throw new Error(job.error || 'Job evaluasi massal gagal.');
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }

      setFeedback({ type: 'success', message: msg });
      showToast(msg, 'success');
      await loadAdminAudit();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal memicu evaluasi kelayakan massal.';
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setEvaluatingAll(false);
    }
  }

  const commandItems = useMemo<CommandItem[]>(
    () => [
      {
        id: 'admin-cmd-users',
        label: 'Akun & Peran RBAC',
        description: 'Kelola daftar akun pengguna sistem',
        onSelect: () => selectTab('users'),
      },
      {
        id: 'admin-cmd-integrasi',
        label: 'Mesin Kelayakan & Integrasi',
        description: 'Status PostgreSQL, MinIO, dan kontrak REST API',
        onSelect: () => selectTab('integrasi'),
      },
      {
        id: 'admin-cmd-add-user',
        label: 'Tambah Akun RBAC',
        description: 'Buat akun pengguna baru dengan Argon2id',
        onSelect: () => {
          selectTab('users');
          setCreateOpen(true);
        },
      },
    ],
    [selectTab],
  );

  return (
    <AppShell
      title="Administrasi & Integrasi"
      requireRoles={[UserRole.ADMIN]}
      commandItems={commandItems}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-[#111827]">
              Administrasi RBAC &amp; Integrasi Sistem
            </h1>
            <p className="mt-0.5 text-[13px] text-[#6B7280]">
              Kelola akun pengguna, jalankan evaluasi kelayakan massal, dan pantau kesehatan koneksi antar subsistem.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={evaluatingAll}
              onClick={() => void handleEvaluateAll()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
            >
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{evaluatingAll ? 'Mengevaluasi...' : 'Evaluasi Massal'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Tambah Akun</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] font-medium',
              feedback.type === 'success'
                ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#166534]'
                : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]',
            )}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Menu Administrasi Sistem"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            onClick={() => selectTab('users')}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
              activeTab === 'users'
                ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                : 'text-[#4B5563] hover:bg-white/60 hover:text-[#111827]',
            )}
          >
            <Shield className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Akun &amp; Peran RBAC</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'integrasi'}
            onClick={() => selectTab('integrasi')}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
              activeTab === 'integrasi'
                ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                : 'text-[#4B5563] hover:bg-white/60 hover:text-[#111827]',
            )}
          >
            <Server className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Mesin &amp; Integrasi Subsistem</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => selectTab('audit')}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
              activeTab === 'audit'
                ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                : 'text-[#4B5563] hover:bg-white/60 hover:text-[#111827]',
            )}
          >
            <History className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Log Aktivitas &amp; Audit</span>
          </button>
        </div>

        {activeTab === 'users' && (
          <div key="users" className="animate-panel-in space-y-5">
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#111827]" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-[14.5px] font-semibold text-[#111827]">
                    Daftar Akun Pengguna RBAC
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#111827] hover:bg-[#F9FAFB]"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {loadingUsers ? (
                <div role="status" className="p-8 text-center">
                  <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
                  <p className="mt-3 text-[13px] font-medium text-[#111827]">
                    Memuat daftar akun pengguna...
                  </p>
                </div>
              ) : usersError ? (
                <div className="p-6">
                  <div role="alert" className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4">
                    <div className="flex items-start gap-3">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <p className="text-[14px] font-semibold text-[#991B1B]">
                          Gagal Memuat Daftar Akun
                        </p>
                        <p className="mt-1 text-[13px] text-[#991B1B]">{usersError}</p>
                        <button
                          type="button"
                          onClick={() => void loadUsers()}
                          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#FCA5A5] bg-white px-4 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
                        >
                          <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>Coba Lagi</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : users.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-[14px] font-semibold text-[#111827]">
                    Belum Ada Akun Pengguna Terdaftar
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#6B7280]">
                    Gunakan tombol Tambah Akun di atas untuk mendaftarkan pengguna ESS, HRD, atau Pimpinan.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                        <th className="px-4 py-2.5">Username</th>
                        <th className="px-3 py-2.5">Peran</th>
                        <th className="px-3 py-2.5">Pegawai Terhubung</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Dibuat</th>
                        <th className="px-4 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] bg-white">
                      {users.map((user) => (
                        <tr key={user.idUser} className="transition-colors hover:bg-[#F9FAFB]">
                          <td className="whitespace-nowrap px-4 py-3.5 align-top font-medium text-[#111827]">
                            {user.username}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 align-top">
                            <StatusBadge tone={ROLE_TONES[user.role]}>{user.role}</StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 align-top text-[12px] text-[#374151]">
                            {user.pegawai ? (
                              <div>
                                <p className="font-medium text-[#111827]">
                                  {user.pegawai.namaPegawai}
                                </p>
                                <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#6B7280]">
                                  NIP {user.pegawai.nip} · {user.pegawai.divisi}
                                </p>
                              </div>
                            ) : user.idPegawai ? (
                              `ID Pegawai ${user.idPegawai}`
                            ) : (
                              'Akun Non-Pegawai'
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 align-top">
                            <StatusBadge
                              tone={user.isActive ? 'success' : 'danger'}
                              dot={!user.isActive}
                            >
                              {user.isActive ? 'Aktif' : 'Nonaktif'}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 align-top tabular-nums text-[12px] text-[#4B5563]">
                            {formatDateId(user.createdAt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 align-top text-right">
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                disabled={togglingId === user.idUser}
                                onClick={() => void handleToggleActive(user)}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-60"
                              >
                                {user.isActive ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5 text-[#991B1B]" strokeWidth={1.75} aria-hidden="true" />
                                    <span>Nonaktifkan</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5 text-[#166534]" strokeWidth={1.75} aria-hidden="true" />
                                    <span>Aktifkan</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(user);
                                  setResetPasswordValue('');
                                }}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F9FAFB]"
                              >
                                <KeyRound className="h-3.5 w-3.5 text-[#374151]" strokeWidth={1.75} aria-hidden="true" />
                                <span>Reset Sandi</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-3.5">
                <h2 className="text-[14.5px] font-semibold text-[#111827]">
                  Matriks 5 Peran RBAC
                </h2>
                <span className="text-[12px] text-[#6B7280]">Enkripsi Argon2id · JWT Guard</span>
              </div>
              <div className="divide-y divide-[#F3F4F6]">
                {RBAC_MATRIX.map((item) => (
                  <div
                    key={item.role}
                    className="flex flex-col justify-between gap-2 px-5 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-[13.5px] font-medium text-[#111827]">{item.name}</p>
                      <p className="text-[12px] text-[#6B7280]">{item.scope}</p>
                    </div>
                    <StatusBadge tone={ROLE_TONES[item.role]} className="self-start sm:self-center">
                      {item.role}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'integrasi' && (
          <div key="integrasi" className="animate-panel-in space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                    <Database className="h-4 w-4 text-[#374151]" strokeWidth={1.75} aria-hidden="true" />
                    PostgreSQL 16
                  </span>
                  <StatusBadge
                    tone={
                      loadingHealth
                        ? 'neutral'
                        : health?.db === 'connected'
                          ? 'success'
                          : 'danger'
                    }
                  >
                    {loadingHealth
                      ? 'Memeriksa...'
                      : health?.db === 'connected'
                        ? 'Terhubung'
                        : 'Terputus'}
                  </StatusBadge>
                </div>
                <p className="font-mono text-[11.5px] text-[#6B7280]">
                  Views: v_rekap_kelayakan_tunjangan · v_master_detail_keluarga
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                    <HardDrive className="h-4 w-4 text-[#374151]" strokeWidth={1.75} aria-hidden="true" />
                    MinIO Vault (S3)
                  </span>
                  <StatusBadge
                    tone={
                      loadingHealth
                        ? 'neutral'
                        : health?.storage === 'connected'
                          ? 'success'
                          : 'danger'
                    }
                  >
                    {loadingHealth
                      ? 'Memeriksa...'
                      : health?.storage === 'connected'
                        ? 'Terhubung'
                        : 'Terputus'}
                  </StatusBadge>
                </div>
                <p className="font-mono text-[11.5px] text-[#6B7280]">
                  Bucket privat terenkripsi · GET /api/v1/documents/:id/preview
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                    <Server className="h-4 w-4 text-[#374151]" strokeWidth={1.75} aria-hidden="true" />
                    Sinkronisasi Induk
                  </span>
                  <StatusBadge tone={health?.status === 'ok' ? 'success' : 'warning'}>
                    {health?.status === 'ok' ? 'Siap' : 'Periksa'}
                  </StatusBadge>
                </div>
                <p className="tabular-nums text-[12px] text-[#6B7280]">
                  Sinkron terakhir:{' '}
                  {health?.last_sync_at ? formatDateId(health.last_sync_at) : 'Belum ada data sinkron'}
                </p>
              </div>
            </div>

            <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#111827]">
                    Pemicu Manual Eligibility Engine
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-[#6B7280]">
                    Jalankan evaluasi ulang batas usia 20 tahun dan auto-promosi kuota 2 anak untuk seluruh pegawai secara idempoten.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={evaluatingAll}
                  onClick={() => void handleEvaluateAll()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] disabled:opacity-60"
                >
                  <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{evaluatingAll ? 'Menjalankan Evaluasi...' : 'Jalankan Evaluasi Massal'}</span>
                </button>
              </div>
            </section>

            <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-[#111827] p-4 text-[#E5E7EB]">
              <p className="mb-2 font-mono text-[11.5px] text-[#D1D5DB]">
                Contoh Payload Kontrak Integrasi · GET /api/v1/integration/payroll-recap
              </p>
              <pre className="font-mono text-[12px] leading-relaxed">
                {SAMPLE_INTEGRATION_PAYLOAD}
              </pre>
            </div>
          </div>
        )}

        {activeTab === 'audit' && (
          <div key="audit" className="animate-panel-in space-y-6">
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-3.5">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#111827]">
                    Log Aktivitas Administratif (RBAC &amp; Evaluasi)
                  </h2>
                  <p className="text-[12px] text-[#6B7280]">
                    Jejak pembuatan akun, perubahan status aktif, reset kata sandi, dan pemicu evaluasi massal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminAudit()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#111827] hover:bg-[#F9FAFB]"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Segarkan</span>
                </button>
              </div>
              {loadingAdminAudit ? (
                <div className="p-6 text-center text-[13px] text-[#6B7280]">
                  Memuat log aktivitas admin...
                </div>
              ) : adminAuditLogs.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-[#6B7280]">
                  Belum ada aktivitas admin tercatat.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
                        <th className="px-4 py-2.5">Waktu (WIB)</th>
                        <th className="px-3 py-2.5">Admin</th>
                        <th className="px-3 py-2.5">Aksi</th>
                        <th className="px-3 py-2.5">Target</th>
                        <th className="px-4 py-2.5">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] bg-white">
                      {adminAuditLogs.map((item) => (
                        <tr key={item.idLog} className="transition-colors hover:bg-[#F9FAFB]">
                          <td className="whitespace-nowrap px-4 py-3 align-top tabular-nums text-[12px] text-[#4B5563]">
                            {formatDateTimeWib(item.waktuCatat)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top font-medium text-[#111827]">
                            {item.actorUsername}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top">
                            <StatusBadge tone={getAdminActionTone(item.aksi)}>
                              {formatAdminActionLabel(item.aksi)}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top font-mono text-[12px] text-[#374151]">
                            {item.targetUsername || '-'}
                          </td>
                          <td className="min-w-[220px] max-w-md px-4 py-3 align-top text-[12px] leading-relaxed text-[#374151]">
                            {item.detail || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-[14.5px] font-semibold text-[#111827]">
                Audit Trail Perubahan Keluarga (Append-Only)
              </h2>
              <AuditLogTable />
            </section>
          </div>
        )}
      </div>

      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setCreateOpen(false);
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
            <div className="flex items-start justify-between gap-3">
              <h2 id="create-user-title" className="text-[15.5px] font-semibold text-[#111827]">
                Tambah Akun Pengguna RBAC
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Tutup dialog tambah akun"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateUser(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="create-username"
                  className="block text-[12px] font-medium text-[#374151]"
                >
                  Username
                </label>
                <input
                  id="create-username"
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                />
              </div>

              <div>
                <label
                  htmlFor="create-password"
                  className="block text-[12px] font-medium text-[#374151]"
                >
                  Kata Sandi Awal (min. 8 karakter)
                </label>
                <input
                  id="create-password"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                />
              </div>

              <div>
                <label htmlFor="create-role" className="block text-[12px] font-medium text-[#374151]">
                  Peran RBAC
                </label>
                <select
                  id="create-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="create-id-pegawai" className="block text-[12px] font-medium text-[#374151]">
                    ID Pegawai
                  </label>
                  <span className="text-[11px] font-medium text-[#6B7280]">Opsional</span>
                </div>
                <input
                  id="create-id-pegawai"
                  type="number"
                  min={1}
                  value={newIdPegawai}
                  onChange={(e) => setNewIdPegawai(e.target.value)}
                  placeholder="Contoh: 1"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] disabled:opacity-60"
                >
                  {creating ? 'Menyimpan...' : 'Simpan Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-password-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setResetTarget(null);
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="reset-password-title" className="text-[15.5px] font-semibold text-[#111827]">
                  Reset Kata Sandi
                </h2>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  Akun: {resetTarget.username} ({resetTarget.role})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Tutup dialog reset sandi"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetPassword(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="reset-password-input"
                  className="block text-[12px] font-medium text-[#374151]"
                >
                  Kata Sandi Baru (min. 8 karakter)
                </label>
                <input
                  id="reset-password-input"
                  type="password"
                  required
                  minLength={8}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] disabled:opacity-60"
                >
                  {resetting ? 'Memproses...' : 'Simpan Sandi Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F6F7] p-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white px-5 py-3 text-[13px] font-medium text-[#111827]">
            Memuat panel administrasi...
          </div>
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}
