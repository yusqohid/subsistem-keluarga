'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserRole } from '@pt-abc/shared';
import { AlertCircle } from 'lucide-react';
import {
  ApiError,
  apiFetch,
  getDefaultRouteForRole,
  setStoredToken,
} from '@/lib/api';

interface LoginResponse {
  access_token: string;
  user: {
    id_user: number;
    username: string;
    role: UserRole;
  };
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setStoredToken(result.access_token);
      router.push(getDefaultRouteForRole(result.user.role));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message) {
        setError(err.message);
      } else {
        setError('NIP/Username atau kata sandi tidak valid.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F6F6F7] p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
        <div className="flex items-center gap-3">
          <div
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-sm font-bold text-white"
          >
            K
          </div>
          <div>
            <p className="text-[12px] font-medium text-[#6B7280]">
              PT. ABC · Modul Penggajian &amp; HRIS
            </p>
            <h1 className="text-[20px] font-semibold leading-tight text-[#111827]">
              Sub-Sistem Informasi Keluarga
            </h1>
          </div>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-[#4B5563]">
          Masuk menggunakan NIP atau username akun untuk mengakses Portal ESS pegawai, verifikasi HRD, atau administrasi sistem.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="username"
              className="block text-[12.5px] font-medium text-[#374151]"
            >
              NIP / Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              placeholder="Contoh: 202104015"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-[12.5px] font-medium text-[#374151]"
            >
              Kata Sandi
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full rounded-lg bg-[#111827] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {loading ? 'Memproses...' : 'Masuk'}
          </button>
        </form>
      </div>
    </main>
  );
}
