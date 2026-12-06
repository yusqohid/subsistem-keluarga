'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Send, X } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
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

const EVENT_OPTIONS: { value: ReportableEventType; label: string }[] = [
  { value: 'MENIKAH', label: 'Menikah' },
  { value: 'LAHIR', label: 'Kelahiran Anak' },
  { value: 'CERAI', label: 'Perceraian' },
  { value: 'WAFAT', label: 'Wafat / Meninggal Dunia' },
];

export function EventReportModal({
  open,
  onClose,
  onSuccess,
  spouses,
  childrenList,
  initialEntityType,
  initialEntityId,
}: EventReportModalProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Laporkan Peristiwa Keluarga</h3>
            <p className="text-xs text-slate-500">
              Laporan akan diteruskan ke antrean verifikasi HRD tanpa menghapus data historis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="event-tipe" className="block text-sm font-medium text-slate-700">
                Kategori Anggota <span className="text-red-600">*</span>
              </label>
              <select
                id="event-tipe"
                value={tipeEntitas}
                onChange={(e) => {
                  const next = e.target.value as EventEntityType;
                  setTipeEntitas(next);
                  if (next === 'PASANGAN') {
                    setIdEntitas(spouses[0] ? String(spouses[0].idPasangan) : '');
                  } else {
                    setIdEntitas(childrenList[0] ? String(childrenList[0].idAnak) : '');
                  }
                }}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <option value="PASANGAN">Pasangan</option>
                <option value="ANAK">Anak</option>
              </select>
            </div>

            <div>
              <label htmlFor="event-jenis" className="block text-sm font-medium text-slate-700">
                Jenis Peristiwa <span className="text-red-600">*</span>
              </label>
              <select
                id="event-jenis"
                value={jenisPeristiwa}
                onChange={(e) => setJenisPeristiwa(e.target.value as ReportableEventType)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                {EVENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="event-entitas" className="block text-sm font-medium text-slate-700">
              Anggota Keluarga Terkait <span className="text-red-600">*</span>
            </label>
            <select
              id="event-entitas"
              required
              value={idEntitas}
              onChange={(e) => setIdEntitas(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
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
            <label htmlFor="event-tanggal" className="block text-sm font-medium text-slate-700">
              Tanggal Efektif Peristiwa <span className="text-red-600">*</span>
            </label>
            <input
              id="event-tanggal"
              type="date"
              required
              value={tanggalEfektif}
              onChange={(e) => setTanggalEfektif(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div>
            <label htmlFor="event-keterangan" className="block text-sm font-medium text-slate-700">
              Keterangan / Nomor Akta Pendukung
            </label>
            <textarea
              id="event-keterangan"
              rows={3}
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Contoh: Nomor akta cerai / akta kematian / keterangan tambahan"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || entityOptions.length === 0}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Mengirim...' : 'Kirim Laporan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
