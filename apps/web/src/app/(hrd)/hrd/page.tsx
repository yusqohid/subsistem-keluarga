import Link from 'next/link';

export default function HrdDashboardPage() {
  return (
    <main className="mx-auto max-w-7xl p-6">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Dashboard & Portal Verifikasi HRD
          </h1>
          <p className="text-sm text-slate-600">
            Verifikasi side-by-side dokumen, Early Warning H-90, Pegawai Baru Pending & Rekap
          </p>
        </div>
        <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
          Kembali ke ESS
        </Link>
      </header>

      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-slate-500">Total Pegawai</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">—</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-slate-500">Berhak Tunj. Istri</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">—</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-slate-500">Anak Berhak</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">—</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-slate-500">Antrean Verifikasi</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">—</p>
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Panel Kiri: Data Input & Cek Aturan</h2>
          <p className="mt-1 text-sm text-slate-600">
            Menampilkan data pengajuan pegawai dan indikator validasi 16 digit serta status kelayakan.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Panel Kanan: Pratinjau Dokumen Legal</h2>
          <p className="mt-1 text-sm text-slate-600">
            Stream PDF/JPG terautentikasi dari endpoint NestJS dengan kontrol zoom.
          </p>
        </div>
      </section>
    </main>
  );
}
