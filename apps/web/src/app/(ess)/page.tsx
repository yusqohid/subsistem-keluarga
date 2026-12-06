'use client';

import { useState } from 'react';
import Link from 'next/link';

const TABS = [
  { id: 'kk', label: '1. Kartu Keluarga' },
  { id: 'pasangan', label: '2. Data Pasangan' },
  { id: 'anak', label: '3. Data Anak' },
  { id: 'dokumen', label: '4. Dokumen Legal' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function EssPortalPage() {
  const [activeTab, setActiveTab] = useState<TabId>('kk');

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Portal ESS Keluarga — PT. ABC
          </h1>
          <p className="text-sm text-slate-600">
            Pembaruan data KK, Pasangan, Anak, dan dokumen legal terverifikasi HRD
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Link href="/hrd" className="text-slate-600 hover:text-slate-900">
            Portal HRD
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
          >
            Login
          </Link>
        </div>
      </header>

      <nav className="mt-4 flex flex-wrap gap-2" aria-label="Formulir ESS Bertab">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {activeTab === 'kk' && (
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kartu Keluarga (KK)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Validasi 16 digit Nomor KK dan alamat domisili keluarga.
            </p>
          </div>
        )}
        {activeTab === 'pasangan' && (
          <div>
            <h2 className="text-base font-semibold text-slate-900">Data Pasangan</h2>
            <p className="mt-1 text-sm text-slate-600">
              Kelola data pasangan aktif/historis (tanpa hard delete) dan status tunjangan dari API.
            </p>
          </div>
        )}
        {activeTab === 'anak' && (
          <div>
            <h2 className="text-base font-semibold text-slate-900">Data Anak</h2>
            <p className="mt-1 text-sm text-slate-600">
              Menampilkan status prioritas anak (Prioritas 1, Prioritas 2, Cadangan, atau Gugur).
            </p>
          </div>
        )}
        {activeTab === 'dokumen' && (
          <div>
            <h2 className="text-base font-semibold text-slate-900">Dokumen Legal (MinIO Vault)</h2>
            <p className="mt-1 text-sm text-slate-600">
              Unggah pindaian KK, Buku Nikah, Akta Lahir, Cerai, Kematian, atau Akta Angkat (PDF/JPG/PNG maks 5 MB).
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
