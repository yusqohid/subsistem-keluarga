import Link from 'next/link';

export default function AdminPage() {
  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Panel Admin Sistem</h1>
          <p className="text-sm text-slate-600">
            Manajemen akun RBAC, konfigurasi Cron Job & audit keamanan
          </p>
        </div>
        <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
          Kembali ke ESS
        </Link>
      </header>
    </main>
  );
}
