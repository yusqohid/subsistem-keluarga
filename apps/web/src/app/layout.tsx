import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui/ToastProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sub-Sistem Informasi Keluarga | PT. ABC',
  description: 'Portal ESS, Verifikasi HRD, dan Rekap Kelayakan Tunjangan Keluarga PT. ABC',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#F6F6F7] font-sans text-[#111827] antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
