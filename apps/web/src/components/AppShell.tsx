'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { UserRole } from '@pt-abc/shared';
import {
  Bell,
  Clock,
  FileSpreadsheet,
  History,
  Inbox,
  LogOut,
  Menu,
  Search,
  Server,
  Shield,
  User,
  X,
} from 'lucide-react';
import { StatusBadge, StatusTone } from '@/components/ui/StatusBadge';
import {
  CurrentUser,
  apiFetch,
  getCurrentUser,
  getDefaultRouteForRole,
  logout,
} from '@/lib/api';
import { cn, formatDateTimeWib } from '@/lib/utils';

export interface CommandItem {
  id: string;
  label: string;
  description: string;
  href?: string;
  onSelect?: () => void;
}

export interface NotificationPreviewItem {
  id: string;
  title: string;
  detail: string;
  meta?: string;
  tone?: StatusTone;
  href?: string;
}

interface NavItem {
  id: string;
  href: string;
  label: string;
  roles: UserRole[];
  icon: typeof Inbox;
  group: 'MENU' | 'SISTEM';
  match: (pathname: string, tab: string | null) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'ess',
    href: '/',
    label: 'Portal ESS',
    roles: [UserRole.PEGAWAI],
    icon: User,
    group: 'MENU',
    match: (pathname) => pathname === '/',
  },
  {
    id: 'hrd-verifikasi',
    href: '/hrd?tab=verifikasi',
    label: 'Verifikasi HRD',
    roles: [UserRole.HRD],
    icon: Inbox,
    group: 'MENU',
    match: (pathname, tab) =>
      pathname === '/hrd' && (!tab || tab === 'verifikasi'),
  },
  {
    id: 'hrd-h90',
    href: '/hrd?tab=h90',
    label: 'Peringatan H-90',
    roles: [UserRole.HRD, UserRole.PIMPINAN],
    icon: Clock,
    group: 'MENU',
    match: (pathname, tab) => pathname === '/hrd' && tab === 'h90',
  },
  {
    id: 'hrd-rekap',
    href: '/hrd?tab=rekap',
    label: 'Rekap & Ekspor',
    roles: [UserRole.HRD, UserRole.PIMPINAN],
    icon: FileSpreadsheet,
    group: 'MENU',
    match: (pathname, tab) => pathname === '/hrd' && tab === 'rekap',
  },
  {
    id: 'hrd-audit',
    href: '/hrd?tab=audit',
    label: 'Audit Trail',
    roles: [UserRole.HRD, UserRole.PIMPINAN],
    icon: History,
    group: 'MENU',
    match: (pathname, tab) => pathname === '/hrd' && tab === 'audit',
  },
  {
    id: 'admin-users',
    href: '/admin?tab=users',
    label: 'Akun RBAC',
    roles: [UserRole.ADMIN],
    icon: Shield,
    group: 'SISTEM',
    match: (pathname, tab) =>
      pathname === '/admin' && (!tab || tab === 'users'),
  },
  {
    id: 'admin-integrasi',
    href: '/admin?tab=integrasi',
    label: 'Mesin & Integrasi',
    roles: [UserRole.ADMIN],
    icon: Server,
    group: 'SISTEM',
    match: (pathname, tab) => pathname === '/admin' && tab === 'integrasi',
  },
  {
    id: 'admin-audit',
    href: '/admin?tab=audit',
    label: 'Audit Sistem',
    roles: [UserRole.ADMIN],
    icon: History,
    group: 'SISTEM',
    match: (pathname, tab) => pathname === '/admin' && tab === 'audit',
  },
];

const ROLE_TONE: Record<UserRole, StatusTone> = {
  [UserRole.PEGAWAI]: 'neutral',
  [UserRole.HRD]: 'info',
  [UserRole.PIMPINAN]: 'success',
  [UserRole.ADMIN]: 'violet',
  [UserRole.INTEGRATION]: 'info',
};

function getInitials(username: string): string {
  const parts = username
    .replace(/[^a-zA-Z0-9.\s]/g, '')
    .split(/[.\s_-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return username.slice(0, 2).toUpperCase() || 'AB';
}

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  requireRoles?: UserRole[];
  queueCount?: number;
  notifications?: NotificationPreviewItem[];
  commandItems?: CommandItem[];
}

function AppShellInner({
  children,
  title,
  requireRoles,
  queueCount,
  notifications = [],
  commandItems = [],
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');

  const [user, setUser] = useState<CurrentUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(requireRoles));
  const [serverNotifications, setServerNotifications] = useState<NotificationPreviewItem[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const openMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);

  const requiredRolesKey = requireRoles?.join(',') ?? '';

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const currentUser = await getCurrentUser();
        if (!active) {
          return;
        }

        if (
          requireRoles &&
          requireRoles.length > 0 &&
          !requireRoles.includes(currentUser.role)
        ) {
          router.replace(getDefaultRouteForRole(currentUser.role));
          return;
        }

        setUser(currentUser);

        try {
          const notifRes = await apiFetch<{
            data: Array<{
              idNotifikasi: number;
              judul: string;
              pesan: string;
              kategori: string;
              isRead: boolean;
              createdAt: string;
            }>;
          }>('/notifications');
          if (active && Array.isArray(notifRes.data)) {
            setServerNotifications(
              notifRes.data
                .filter((n) => !n.isRead)
                .map((n) => ({
                  id: `srv-${n.idNotifikasi}`,
                  title: n.judul,
                  detail: n.pesan,
                  meta: formatDateTimeWib(n.createdAt),
                  tone:
                    n.kategori === 'REVISI'
                      ? 'danger'
                      : n.kategori === 'VERIFIKASI'
                        ? 'success'
                        : 'info',
                })),
            );
          }
        } catch {
          // Abaikan jika notifikasi gagal dimuat
        }
      } catch {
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

  const closeMobileSidebar = useCallback(() => {
    setMobileMenuOpen(false);
    window.requestAnimationFrame(() => {
      openMenuBtnRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCmdQuery('');
        setCmdOpen((prev) => !prev);
        return;
      }

      const activeTag = document.activeElement?.tagName ?? '';
      if (
        event.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)
      ) {
        event.preventDefault();
        setCmdQuery('');
        setCmdOpen(true);
        return;
      }

      if (event.key === 'Escape') {
        if (cmdOpen) {
          setCmdOpen(false);
        }
        if (notifOpen) {
          setNotifOpen(false);
        }
        if (mobileMenuOpen) {
          closeMobileSidebar();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cmdOpen, notifOpen, mobileMenuOpen, closeMobileSidebar]);

  useEffect(() => {
    if (cmdOpen) {
      window.setTimeout(() => cmdInputRef.current?.focus(), 20);
    }
  }, [cmdOpen]);

  const visibleNavItems = useMemo(() => {
    if (!user) {
      return [];
    }
    return NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  }, [user]);

  const menuGroupItems = useMemo(
    () => visibleNavItems.filter((item) => item.group === 'MENU'),
    [visibleNavItems],
  );
  const systemGroupItems = useMemo(
    () => visibleNavItems.filter((item) => item.group === 'SISTEM'),
    [visibleNavItems],
  );

  const activeNavLabel = useMemo(() => {
    const matched = visibleNavItems.find((item) =>
      item.match(pathname, currentTab),
    );
    return matched?.label || title || 'Sub-Sistem Informasi Keluarga';
  }, [visibleNavItems, pathname, currentTab, title]);

  const allCommandItems = useMemo<CommandItem[]>(() => {
    const navCommands: CommandItem[] = visibleNavItems.map((item) => ({
      id: `nav-${item.id}`,
      label: item.label,
      description: `Buka halaman ${item.label}`,
      href: item.href,
    }));
    return [...navCommands, ...commandItems];
  }, [visibleNavItems, commandItems]);

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) {
      return allCommandItems;
    }
    return allCommandItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q),
    );
  }, [allCommandItems, cmdQuery]);

  const mergedNotifications = useMemo(
    () => [...serverNotifications, ...notifications],
    [serverNotifications, notifications],
  );
  const unreadCount = mergedNotifications.length;

  async function handleLogout() {
    await logout();
    setUser(null);
    router.push('/login');
  }

  function renderNavGroup(label: string, items: NavItem[]) {
    if (items.length === 0) {
      return null;
    }
    return (
      <div>
        <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wider text-[#4B5563] uppercase">
          {label}
        </div>
        <nav className="space-y-1" aria-label={`Navigasi ${label.toLowerCase()}`}>
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.match(pathname, currentTab);
            const showQueueCount =
              item.id === 'hrd-verifikasi' &&
              typeof queueCount === 'number' &&
              queueCount > 0;

            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center justify-between rounded-lg border px-2.5 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
                  isActive
                    ? 'border-[#E5E7EB] bg-white font-medium text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                    : 'border-transparent text-[#4B5563] hover:bg-white/70 hover:text-[#111827]',
                )}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-[#111827]' : 'text-[#4B5563]',
                    )}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {showQueueCount && (
                  <span className="tabular-nums rounded-full border border-[#FDBA74] bg-[#FFEDD5] px-1.5 py-0.5 text-[11px] font-semibold text-[#9A3412]">
                    {queueCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    );
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F6F7] p-4">
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white px-5 py-3 text-[13px] font-medium text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        >
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#111827]" />
          <span>Memeriksa sesi pengguna...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F6F7] text-[#111827] lg:flex-row">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/35 lg:hidden"
          onClick={closeMobileSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        aria-label="Sidebar navigasi aplikasi"
        className={cn(
          'fixed top-0 left-0 z-40 flex h-screen w-[248px] shrink-0 flex-col justify-between bg-[#F6F6F7] px-3 py-3.5 transition-transform duration-200 lg:sticky lg:translate-x-0',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between px-1.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-xs font-bold text-white"
              >
                K
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-semibold leading-tight text-[#111827]">
                  Keluarga HRIS
                </p>
                <p className="truncate text-[11px] leading-tight text-[#4B5563]">
                  PT. ABC · Penggajian
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeMobileSidebar}
              aria-label="Tutup menu navigasi"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4B5563] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] lg:hidden"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCmdQuery('');
              setCmdOpen(true);
            }}
            className="flex min-h-11 w-full items-center justify-between rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-[12.5px] text-[#4B5563] transition-colors hover:border-[#D1D5DB] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Cari cepat</span>
            </span>
            <kbd className="rounded border border-[#D1D5DB] bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#374151]">
              ⌘K
            </kbd>
          </button>

          {renderNavGroup('MENU', menuGroupItems)}
          {renderNavGroup('SISTEM', systemGroupItems)}
        </div>

        {user && (
          <div className="space-y-2 border-t border-[#E5E7EB] pt-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-white p-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111827] text-[11px] font-semibold text-white"
                >
                  {getInitials(user.username)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-[#111827]">
                    {user.username}
                  </p>
                  <p className="truncate text-[11px] text-[#6B7280]">
                    {user.idPegawai ? `ID Pegawai #${user.idPegawai}` : 'Akses Sistem'}
                  </p>
                </div>
              </div>
              <StatusBadge tone={ROLE_TONE[user.role]}>{user.role}</StatusBadge>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:py-2.5 lg:pr-2.5">
        <div className="flex flex-1 flex-col overflow-hidden border-y border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:rounded-2xl lg:border">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                ref={openMenuBtnRef}
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                aria-expanded={mobileMenuOpen}
                aria-controls="app-sidebar"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] lg:hidden"
              >
                <Menu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>

              <div className="hidden min-w-0 items-center gap-1.5 text-[12.5px] text-[#6B7280] sm:flex">
                <span className="rounded-md border border-[#E5E7EB] bg-[#F3F4F6] px-2 py-1 font-medium text-[#111827]">
                  PT. ABC · Penggajian
                </span>
                <span aria-hidden="true" className="text-[#6B7280]">
                  /
                </span>
                <span className="truncate font-medium text-[#111827]">
                  {activeNavLabel}
                </span>
              </div>

              <span className="truncate text-[13px] font-semibold text-[#111827] sm:hidden">
                {activeNavLabel}
              </span>
            </div>

            <div className="relative flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCmdQuery('');
                  setCmdOpen(true);
                }}
                className="hidden min-h-11 w-56 items-center justify-between rounded-full border border-[#E5E7EB] bg-[#F3F4F6] px-3.5 text-[12.5px] text-[#4B5563] transition-colors hover:border-[#D1D5DB] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] md:flex lg:w-64"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">Navigasi cepat (tekan /)</span>
                </span>
                <kbd className="rounded border border-[#D1D5DB] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#374151]">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Peringatan & aktivitas (${unreadCount})`}
                aria-expanded={notifOpen}
                className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#374151] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              >
                <Bell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#DC2626] ring-2 ring-white"
                  />
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Peringatan dan aktivitas terkini"
                  className="animate-modal-in absolute top-13 right-0 z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]"
                >
                  <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
                    <span className="text-[13px] font-semibold text-[#111827]">
                      Peringatan &amp; Aktivitas
                    </span>
                    <div className="flex items-center gap-1">
                      {serverNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            void apiFetch('/notifications/read-all', { method: 'PATCH' }).then(
                              () => setServerNotifications([]),
                            );
                          }}
                          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                        >
                          Tandai Dibaca
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="rounded-md px-2 py-1 text-[12px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                  {mergedNotifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-[12.5px] text-[#6B7280]">
                      Tidak ada peringatan aktif saat ini.
                    </div>
                  ) : (
                    <div className="max-h-72 divide-y divide-[#F3F4F6] overflow-y-auto">
                      {mergedNotifications.map((item) => (
                        <div key={item.id} className="px-4 py-3 text-[12.5px]">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium text-[#111827]">{item.title}</p>
                            {item.tone && (
                              <StatusBadge tone={item.tone} className="shrink-0">
                                Info
                              </StatusBadge>
                            )}
                          </div>
                          <p className="mt-0.5 text-[12px] text-[#4B5563]">{item.detail}</p>
                          {item.meta && (
                            <p className="mt-1 tabular-nums text-[11px] text-[#6B7280]">
                              {item.meta}
                            </p>
                          )}
                          {item.href && (
                            <Link
                              href={item.href}
                              onClick={() => setNotifOpen(false)}
                              className="mt-1.5 inline-block text-[12px] font-medium text-[#111827] underline underline-offset-2"
                            >
                              Buka tampilan terkait
                            </Link>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto bg-white p-4 lg:p-6">
            {children}
          </main>
        </div>
      </div>

      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigasi cepat"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setCmdOpen(false);
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-20 backdrop-blur-[2px]"
        >
          <div className="animate-modal-in w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
            <div className="flex items-center gap-2.5 border-b border-[#E5E7EB] px-4 py-3">
              <Search className="h-4 w-4 text-[#4B5563]" strokeWidth={1.75} aria-hidden="true" />
              <label htmlFor="cmd-palette-input" className="sr-only">
                Cari halaman atau aksi
              </label>
              <input
                ref={cmdInputRef}
                id="cmd-palette-input"
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Cari menu, tab, atau aksi..."
                className="w-full text-[13.5px] text-[#111827] placeholder-[#6B7280] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="min-h-8 rounded border border-[#E5E7EB] px-2 py-0.5 font-mono text-[11px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto p-2">
              {filteredCommands.length === 0 ? (
                <p className="px-3 py-6 text-center text-[12.5px] text-[#6B7280]">
                  Tidak ada perintah atau halaman yang cocok.
                </p>
              ) : (
                filteredCommands.map((cmd) =>
                  cmd.href ? (
                    <Link
                      key={cmd.id}
                      href={cmd.href}
                      onClick={() => setCmdOpen(false)}
                      className="flex min-h-11 flex-col justify-center rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                    >
                      <span className="text-[13px] font-medium text-[#111827]">
                        {cmd.label}
                      </span>
                      <span className="text-[11.5px] text-[#6B7280]">
                        {cmd.description}
                      </span>
                    </Link>
                  ) : (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        setCmdOpen(false);
                        cmd.onSelect?.();
                      }}
                      className="flex min-h-11 w-full flex-col justify-center rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                    >
                      <span className="text-[13px] font-medium text-[#111827]">
                        {cmd.label}
                      </span>
                      <span className="text-[11.5px] text-[#6B7280]">
                        {cmd.description}
                      </span>
                    </button>
                  ),
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell(props: AppShellProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F6F7] p-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white px-5 py-3 text-[13px] font-medium text-[#111827]">
            Memuat antarmuka...
          </div>
        </div>
      }
    >
      <AppShellInner {...props} />
    </Suspense>
  );
}
