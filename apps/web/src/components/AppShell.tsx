'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { UserRole } from '@pt-abc/shared';
import { LogOut, Menu, ShieldCheck, User, Users, Wrench, X } from 'lucide-react';
import {
  CurrentUser,
  clearStoredToken,
  getCurrentUser,
  getDefaultRouteForRole,
  getStoredToken,
  logout,
} from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  roles: UserRole[];
  icon: typeof Users;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Portal ESS',
    roles: [UserRole.PEGAWAI],
    icon: User,
  },
  {
    href: '/hrd',
    label: 'Verifikasi HRD',
    roles: [UserRole.HRD, UserRole.PIMPINAN],
    icon: ShieldCheck,
  },
  {
    href: '/admin',
    label: 'Admin & Master',
    roles: [UserRole.ADMIN],
    icon: Wrench,
  },
];

const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  [UserRole.PEGAWAI]: 'bg-slate-100 text-slate-700 border-slate-200',
  [UserRole.HRD]: 'bg-blue-50 text-blue-700 border-blue-200',
  [UserRole.PIMPINAN]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [UserRole.ADMIN]: 'bg-amber-50 text-amber-800 border-amber-200',
  [UserRole.INTEGRATION]: 'bg-purple-50 text-purple-700 border-purple-200',
};

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  requireRoles?: UserRole[];
}

export function AppShell({ children, title, requireRoles }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(requireRoles));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const requiredRolesKey = requireRoles?.join(',') ?? '';

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const token = getStoredToken();
      if (!token) {
        if (requireRoles && requireRoles.length > 0) {
          router.replace('/login');
        }
        if (active) {
          setCheckingAuth(false);
        }
        return;
      }

      try {
        const currentUser = await getCurrentUser();
        if (!active) {
          return;
        }

        if (requireRoles && requireRoles.length > 0 && !requireRoles.includes(currentUser.role)) {
          router.replace(getDefaultRouteForRole(currentUser.role));
          return;
        }

        setUser(currentUser);
      } catch {
        clearStoredToken();
        if (requireRoles && requireRoles.length > 0) {
          router.replace('/login');
        }
      } finally {
        if (active) {
          setCheckingAuth(false);
        }
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [requiredRolesKey, requireRoles, router]);

  const visibleNavItems = useMemo(() => {
    if (!user) {
      return [];
    }
    return NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  }, [user]);

  function handleLogout() {
    logout();
    setUser(null);
    router.push('/login');
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F7F4] p-4">
        <div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-5 py-3 text-sm text-[#1C1917] shadow-sm">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-[#0F766E]" />
          <span>Memeriksa sesi pengguna...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#1C1917]">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#1C1917]">
                {title || 'Sub-Sistem Informasi Keluarga'}
              </p>
              <p className="truncate text-xs text-stone-600">PT. ABC</p>
            </div>
          </div>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {user && (
              <>
                <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-[#F8F7F4] px-3 py-1.5">
                  <span className="text-sm font-medium text-[#1C1917]">{user.username}</span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                      ROLE_BADGE_CLASS[user.role]
                    }`}
                  >
                    {user.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-300 p-2 text-stone-700 hover:bg-stone-100 hover:text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 md:hidden"
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-stone-200 bg-white px-4 py-3 md:hidden">
            <div className="space-y-2">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      isActive
                        ? 'bg-[#0F766E] text-white'
                        : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              {user && (
                <div className="flex items-center justify-between border-t border-stone-200 pt-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#1C1917]">{user.username}</span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                        ROLE_BADGE_CLASS[user.role]
                      }`}
                    >
                      {user.role}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-[#1C1917] hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
