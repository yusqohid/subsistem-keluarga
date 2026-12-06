import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sub-Sistem Informasi Keluarga | PT. ABC',
  description: 'Portal ESS, Verifikasi HRD & Rekap Kelayakan Tunjangan Keluarga PT. ABC',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#F8F7F4] text-[#1C1917] antialiased">{children}</body>
    </html>
  );
}
