'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { UserRole } from '@pt-abc/shared';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AdminUserItem } from '@/components/hrd/types';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';

const ASSIGNABLE_ROLES = [
  UserRole.PEGAWAI,
  UserRole.HRD,
  UserRole.PIMPINAN,
  UserRole.ADMIN,
  UserRole.INTEGRATION,
] as const;

export default function AdminPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>(UserRole.PEGAWAI);
  const [newNip, setNewNip] = useState('');
  const [creating, setCreating] = useState(false);

  const [resetTarget, setResetTarget] = useState<AdminUserItem | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetting, setResetting] = useState(false);

  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [evaluatingAll, setEvaluatingAll] = useState(false);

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

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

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
    setCreating(true);
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
          ...(newNip.trim() ? { nip: newNip.trim() } : {}),
        }),
      });
      setCreateOpen(false);
      setNewUsername('');
      setNewPassword('');
      setNewNip('');
      setNewRole(UserRole.PEGAWAI);
      setFeedback({
        type: 'success',
        message: 'Akun pengguna baru berhasil dibuat.',
      });
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Gagal membuat akun pengguna baru.',
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user: AdminUserItem) {
    setFeedback(null);
    setTogglingId(user.idUser);
    try {
      await apiFetch(`/admin/users/${user.idUser}/toggle-active`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      setFeedback({
        type: 'success',
        message: `Status akun ${user.username} diperbarui menjadi ${
          !user.isActive ? 'Aktif' : 'Nonaktif'
        }.`,
      });
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : `Gagal mengubah status aktif akun ${user.username}.`,
      });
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
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordValue }),
      });
      setFeedback({
        type: 'success',
        message: `Kata sandi untuk akun ${resetTarget.username} berhasil diatur ulang.`,
      });
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : `Gagal mengatur ulang kata sandi ${resetTarget.username}.`,
      });
    } finally {
      setResetting(false);
    }
  }

  async function handleEvaluateAll() {
    setFeedback(null);
    setEvaluatingAll(true);
    try {
      const result = await apiFetch<{ message?: string; evaluatedCount?: number }>(
        '/hrd/evaluate-all',
        { method: 'POST' },
      );
      setFeedback({
        type: 'success',
        message:
          result?.message ||
          `Evaluasi kelayakan massal selesai dijalankan${
            typeof result?.evaluatedCount === 'number'
              ? ` (${result.evaluatedCount} pegawai diproses)`
              : ''
          }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Gagal memicu evaluasi kelayakan massal.',
      });
    } finally {
      setEvaluatingAll(false);
    }
  }

  return (
    <AppShell title="Panel Admin Sistem" requireRoles={[UserRole.ADMIN]}>
      <div className="space-y-6">
        <section className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-semibold text-[#1C1917] sm:text-xl">
              Panel Administrasi RBAC & Mesin Kelayakan
            </h1>
            <p className="text-sm text-stone-600">
              Kelola akun pengguna sistem dan jalankan pemicu manual evaluasi kelayakan tunjangan keluarga.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Akun</span>
            </button>
          </div>
        </section>

        {feedback && (
          <div
            role="status"
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm',
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900',
            )}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <section className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#1C1917]">
              Pemicu Manual Eligibility Engine
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Jalankan evaluasi ulang batas usia 20 tahun dan promosi otomatis kuota anak untuk seluruh pegawai secara idempoten.
            </p>
          </div>
          <button
            type="button"
            disabled={evaluatingAll}
            onClick={() => void handleEvaluateAll()}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#0F766E] bg-white px-4 py-2 text-sm font-semibold text-[#0F766E] transition-colors hover:bg-[#0F766E]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>
              {evaluatingAll ? 'Menjalankan Evaluasi...' : 'Jalankan Evaluasi Massal'}
            </span>
          </button>
        </section>

        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#1C1917]">
                Daftar Akun Pengguna RBAC
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-stone-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Muat Ulang</span>
            </button>
          </div>

          {loadingUsers ? (
            <div className="p-8 text-center">
              <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
              <p className="mt-3 text-sm font-medium text-[#1C1917]">
                Memuat daftar akun pengguna...
              </p>
            </div>
          ) : usersError ? (
            <div className="p-6">
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-rose-900">
                      Gagal Memuat Daftar Akun
                    </p>
                    <p className="mt-1 text-sm text-rose-800">{usersError}</p>
                    <button
                      type="button"
                      onClick={() => void loadUsers()}
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Coba Lagi</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-[#1C1917]">
                Belum Ada Akun Pengguna Terdaftar
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Gunakan tombol Tambah Akun di atas untuk mendaftarkan pengguna ESS, HRD, atau Pimpinan.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-[#F8F7F4] text-xs font-semibold uppercase tracking-wide text-stone-600">
                  <tr>
                    <th className="px-4 py-3">Username</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-4 py-3">Pegawai Terhubung</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Dibuat</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 bg-white">
                  {users.map((user) => (
                    <tr key={user.idUser} className="hover:bg-[#F8F7F4]/60">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-[#1C1917]">
                        {user.username}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex rounded-md border border-stone-300 bg-[#F8F7F4] px-2 py-0.5 text-xs font-semibold text-[#1C1917]">
                          {user.role}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-700">
                        {user.pegawai
                          ? `${user.pegawai.nip} : ${user.pegawai.namaPegawai} (${user.pegawai.divisi})`
                          : user.idPegawai
                            ? `ID Pegawai ${user.idPegawai}`
                            : 'Akun Non-Pegawai'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold',
                            user.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-rose-200 bg-rose-50 text-rose-800',
                          )}
                        >
                          {user.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-600">
                        {formatDateId(user.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            disabled={togglingId === user.idUser}
                            onClick={() => void handleToggleActive(user)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-stone-100 disabled:opacity-60"
                          >
                            {user.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                                <span>Nonaktifkan</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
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
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-stone-100"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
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
      </div>

      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <h2 id="create-user-title" className="text-base font-semibold text-[#1C1917]">
                Tambah Akun Pengguna RBAC
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Tutup dialog tambah akun"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateUser(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="create-username"
                  className="block text-sm font-medium text-[#1C1917]"
                >
                  Username
                </label>
                <input
                  id="create-username"
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div>
                <label
                  htmlFor="create-password"
                  className="block text-sm font-medium text-[#1C1917]"
                >
                  Kata Sandi Awal
                </label>
                <input
                  id="create-password"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div>
                <label htmlFor="create-role" className="block text-sm font-medium text-[#1C1917]">
                  Peran RBAC
                </label>
                <select
                  id="create-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="create-nip" className="block text-sm font-medium text-[#1C1917]">
                  NIP Pegawai (Opsional, wajib untuk PEGAWAI)
                </label>
                <input
                  id="create-nip"
                  type="text"
                  value={newNip}
                  onChange={(e) => setNewNip(e.target.value)}
                  placeholder="Contoh: 10001"
                  className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D655E] disabled:opacity-60"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="reset-password-title" className="text-base font-semibold text-[#1C1917]">
                  Reset Kata Sandi
                </h2>
                <p className="mt-1 text-xs text-stone-600">
                  Akun: {resetTarget.username} ({resetTarget.role})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Tutup dialog reset sandi"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetPassword(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="reset-password-input"
                  className="block text-sm font-medium text-[#1C1917]"
                >
                  Kata Sandi Baru (min. 6 karakter)
                </label>
                <input
                  id="reset-password-input"
                  type="password"
                  required
                  minLength={6}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-stone-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D655E] disabled:opacity-60"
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
