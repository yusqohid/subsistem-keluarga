import { cn } from '@/lib/utils';

export type StatusTone =
  | 'success'
  | 'warning'
  | 'info'
  | 'violet'
  | 'danger'
  | 'neutral';

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]',
  warning: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]',
  info: 'bg-[#DBEAFE] text-[#1E40AF] border-[#93C5FD]',
  violet: 'bg-[#EDE9FE] text-[#5B21B6] border-[#C4B5FD]',
  danger: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]',
  neutral: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
};

interface StatusBadgeProps {
  tone?: StatusTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function StatusBadge({
  tone = 'neutral',
  dot = false,
  children,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.4] whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

export function getVerificationTone(status: string): StatusTone {
  switch (status) {
    case 'Terverifikasi':
    case 'Valid':
    case 'Aktif':
      return 'success';
    case 'Menunggu':
    case 'Menunggu HRD':
    case 'Draft':
      return 'warning';
    case 'Revisi':
    case 'Perlu Revisi':
      return 'danger';
    case 'Diarsipkan':
      return 'neutral';
    default:
      return 'neutral';
  }
}
