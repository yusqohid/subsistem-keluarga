'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Send, X } from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import { EssAnak, EssPasangan } from './types';

export type ReportableEventType = 'MENIKAH' | 'LAHIR' | 'CERAI' | 'WAFAT';
export type EventEntityType = 'PASANGAN' | 'ANAK';

interface EventReportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  spouses: EssPasangan[];
  childrenList: EssAnak[];
  initialEntityType?: EventEntityType;
  initialEntityId?: number;
}

const EVENT_OPTIONS_BY_ENTITY: Record<
  EventEntityType,
  { value: ReportableEventType; label: string }[]
> = {
  PASANGAN: [
    { value: 'MENIKAH', label: 'Menikah' },
    { value: 'CERAI', label: 'Cerai' },
    { value: 'WAFAT', label: 'Wafat' },
  ],
  ANAK: [
    { value: 'LAHIR', label: 'Kelahiran' },
    { value: 'MENIKAH', label: 'Menikah' },
    { value: 'WAFAT', label: 'Wafat' },
  ],
};

export function EventReportModal({
  open,
  onClose,
  onSuccess,
  spouses,
  childrenList,
  initialEntityType,
  initialEntityId,
}: EventReportModalProps) {
  const { showToast } = useToast();
  const [tipeEntitas, setTipeEntitas] = useState<EventEntityType>(
    initialEntityType ?? (spouses.length > 0 ? 'PASANGAN' : 'ANAK'),
  );
  const [idEntitas, setIdEntitas] = useState<string>('');
  const [jenisPeristiwa, setJenisPeristiwa] = useState<ReportableEventType>('CERAI');
  const [tanggalEfektif, setTanggalEfektif] = useState('');
  const [keterangan, setKeterangan] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const entityOptions = useMemo(() => {
    if (tipeEntitas === 'PASANGAN') {
      return spouses.map((s) => ({
        id: s.idPasangan,
        label: `${s.namaLengkap} (${s.nikPasangan})`,
      }));
    }
    return childrenList.map((c) => ({
      id: c.idAnak,
      label: `${c.namaLengkap} (Anak ke-${c.anakKe})`,
    }));
  }, [tipeEntitas, spouses, childrenList]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setErrorMessage(null);
    const nextType = initialEntityType ?? (spouses.length > 0 ? 'PASANGAN' : 'ANAK');
    setTipeEntitas(nextType);
    setJenisPeristiwa(nextType === 'PASANGAN' ? 'CERAI' : 'MENIKAH');

    if (initialEntityId) {
      setIdEntitas(String(initialEntityId));
    } else if (nextType === 'PASANGAN' && spouses[0]) {
      setIdEntitas(String(spouses[0].idPasangan));
    } else if (nextType === 'ANAK' && childrenList[0]) {
      setIdEntitas(String(childrenList[0].idAnak));
    } else {
      setIdEntitas('');
    }
  }, [open, initialEntityType, initialEntityId, spouses, childrenList]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const parsedId = Number.parseInt(idEntitas, 10);
    if (Number.isNaN(parsedId) || parsedId < 1) {
      setErrorMessage('Pilih anggota keluarga terkait peristiwa.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/ess/events', {
        method: 'POST',
        body: JSON.stringify({
          tipe_entitas: tipeEntitas,
          id_entitas: parsedId,
          jenis_peristiwa: jenisPeristiwa,
          tanggal_efektif: tanggalEfektif,
          keterangan: keterangan.trim() || undefined,
        }),
      });
      showToast('Laporan peristiwa masuk antrean verifikasi HRD.', 'success');
      await onSuccess();
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal mengirim laporan peristiwa.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Laporkan Peristiwa Keluarga"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
    >
      <div className="animate-modal-in w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div>
            <h3 className="text-[15.5px] font-semibold text-[#111827]">
              Laporkan Peristiwa Keluarga
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Laporan diteruskan ke antrean verifikasi HRD dan dicatat pada audit trail tanpa menghapus data historis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-[12.5px] font-medium text-[#991B1B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-[#374151]">
              Jenis Peristiwa <span className="text-[#991B1B]">*</span>
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {EVENT_OPTIONS_BY_ENTITY[tipeEntitas].map((opt) => {
                const active = jenisPeristiwa === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setJenisPeristiwa(opt.value)}
                    className={cn(
                      'min-h-11 rounded-lg border px-2 py-2 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]',
                      active
                        ? 'border-[#111827] bg-[#111827] text-white'
                        : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="event-tipe" className="block text-[12px] font-medium text-[#374151]">
                Kategori Anggota <span className="text-[#991B1B]">*</span>
              </label>
              <select
                id="event-tipe"
                value={tipeEntitas}
                onChange={(e) => {
                  const next = e.target.value as EventEntityType;
                  setTipeEntitas(next);
                  const validEvents = EVENT_OPTIONS_BY_ENTITY[next];
                  if (!validEvents.some((opt) => opt.value === jenisPeristiwa)) {
                    setJenisPeristiwa(validEvents[0].value);
                  }
                  if (next === 'PASANGAN') {
                    setIdEntitas(spouses[0] ? String(spouses[0].idPasangan) : '');
                  } else {
                    setIdEntitas(childrenList[0] ? String(childrenList[0].idAnak) : '');
                  }
                }}
                className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              >
                <option value="PASANGAN">Pasangan</option>
                <option value="ANAK">Anak</option>
              </select>
            </div>

            <div>
              <label htmlFor="event-tanggal" className="block text-[12px] font-medium text-[#374151]">
                Tanggal Efektif <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="event-tanggal"
                type="date"
                required
                value={tanggalEfektif}
                onChange={(e) => setTanggalEfektif(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="event-entitas" className="block text-[12px] font-medium text-[#374151]">
              Anggota Keluarga Terkait <span className="text-[#991B1B]">*</span>
            </label>
            <select
              id="event-entitas"
              required
              value={idEntitas}
              onChange={(e) => setIdEntitas(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              {entityOptions.length === 0 ? (
                <option value="">Tidak ada data {tipeEntitas.toLowerCase()}</option>
              ) : (
                entityOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="event-keterangan" className="block text-[12px] font-medium text-[#374151]">
                Keterangan / Nomor Akta Pendukung
              </label>
              <span className="text-[11px] font-medium text-[#6B7280]">Opsional</span>
            </div>
            <textarea
              id="event-keterangan"
              rows={2}
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Contoh: Nomor akta cerai / akta kematian / keterangan singkat"
              className="mt-1.5 block w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[#E5E7EB] pt-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || entityOptions.length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-60"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{submitting ? 'Mengirim...' : 'Kirim Laporan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
