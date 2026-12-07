'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  JenisDokumen,
  MAX_DOCUMENT_SIZE_BYTES,
} from '@pt-abc/shared';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import { StatusBadge, getVerificationTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { API_BASE_URL, ApiError, apiFetch } from '@/lib/api';
import { formatDateId, formatDocumentTypeLabel } from '@/lib/utils';
import { EssAnak, EssDokumen, EssKartuKeluarga, EssPasangan } from './types';

interface DocumentsTabProps {
  documents: EssDokumen[];
  activeKk?: EssKartuKeluarga | null;
  spouses?: EssPasangan[];
  childrenList?: EssAnak[];
  onSuccess: () => Promise<void>;
}

const JENIS_DOKUMEN_LABELS: Record<JenisDokumen, string> = {
  [JenisDokumen.KK]: 'Kartu Keluarga (KK)',
  [JenisDokumen.BUKU_NIKAH]: 'Buku Nikah / Akta Perkawinan',
  [JenisDokumen.AKTA_LAHIR]: 'Akta Kelahiran Anak',
  [JenisDokumen.AKTA_CERAI]: 'Akta Perceraian',
  [JenisDokumen.AKTA_KEMATIAN]: 'Akta Kematian',
  [JenisDokumen.AKTA_ANGKAT]: 'Akta Pengangkatan Anak',
};

export function DocumentsTab({
  documents,
  activeKk,
  spouses = [],
  childrenList = [],
  onSuccess,
}: DocumentsTabProps) {
  const { showToast } = useToast();
  const [jenisDokumen, setJenisDokumen] = useState<JenisDokumen>(JenisDokumen.KK);
  const [nomorDokumen, setNomorDokumen] = useState('');
  const [selectedEntityRef, setSelectedEntityRef] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<EssDokumen | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!previewDoc) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
        }
        setPreviewUrl(null);
        setPreviewDoc(null);
        setPreviewError(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDoc, previewUrl]);

  function handleFileChange(file: File | null) {
    setErrorMessage(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const isAllowedType = (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(
      file.type,
    );
    if (!isAllowedType) {
      setErrorMessage('Format file harus PDF, JPG, atau PNG.');
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      setErrorMessage('Ukuran file maksimal 5 MB.');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!selectedFile) {
      setErrorMessage('Pilih file pindaian dokumen (PDF/JPG/PNG, maks 5 MB).');
      return;
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('jenis_dokumen', jenisDokumen);
    formData.append('nomor_dokumen', nomorDokumen.trim());
    if (selectedEntityRef) {
      const [tipe, idStr] = selectedEntityRef.split(':');
      if (tipe && idStr) {
        formData.append('tipe_entitas', tipe);
        formData.append('id_entitas_terkait', idStr);
      }
    }

    setUploading(true);
    try {
      await apiFetch('/documents/upload', {
        method: 'POST',
        body: formData,
      });
      const msg = 'Dokumen berhasil diunggah ke MinIO Vault.';
      setSuccessMessage(msg);
      showToast(msg, 'success');
      setNomorDokumen('');
      setSelectedEntityRef('');
      setSelectedFile(null);
      await onSuccess();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal mengunggah dokumen.');
      }
    } finally {
      setUploading(false);
    }
  }

  async function openPreview(doc: EssDokumen) {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setPreviewDoc(doc);
    setPreviewError(null);
    setPreviewLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/documents/${doc.idDokumen}/preview`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`Gagal memuat pratinjau (${response.status}).`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewMime(blob.type || doc.mimeType);
      setPreviewUrl(objectUrl);
    } catch (error) {
      setPreviewError(
        error instanceof Error ? error.message : 'Gagal memuat pratinjau dokumen.',
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  function closePreview() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewDoc(null);
    setPreviewError(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[14.5px] font-semibold text-[#111827]">
          4. Dokumen Legal (MinIO Vault)
        </h2>
        <p className="text-[12.5px] text-[#6B7280]">
          Unggah pindaian dokumen resmi dalam format PDF, JPG, atau PNG (maksimal 5 MB) melalui jalur privat terenkripsi.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-[12.5px] font-medium text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[#86EFAC] bg-[#DCFCE7] p-3 text-[12.5px] font-medium text-[#166534]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form
        onSubmit={handleUpload}
        className="grid grid-cols-1 gap-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 sm:grid-cols-3"
      >
        <div>
          <label htmlFor="doc-jenis" className="block text-[12px] font-medium text-[#374151]">
            Jenis Dokumen <span className="text-[#991B1B]">*</span>
          </label>
          <select
            id="doc-jenis"
            value={jenisDokumen}
            onChange={(e) => setJenisDokumen(e.target.value as JenisDokumen)}
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            {Object.values(JenisDokumen).map((jd) => (
              <option key={jd} value={jd}>
                {JENIS_DOKUMEN_LABELS[jd]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="doc-nomor" className="block text-[12px] font-medium text-[#374151]">
            Nomor Dokumen <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="doc-nomor"
            type="text"
            required
            maxLength={50}
            value={nomorDokumen}
            onChange={(e) => setNomorDokumen(e.target.value)}
            placeholder="Nomor KK / Akta / Buku Nikah"
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          />
        </div>

        <div>
          <label htmlFor="doc-file" className="block text-[12px] font-medium text-[#374151]">
            File Pindaian (PDF/JPG/PNG &le; 5 MB) <span className="text-[#991B1B]">*</span>
          </label>
          <input
            id="doc-file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            className="mt-1.5 block min-h-11 w-full rounded-lg text-[12px] text-[#374151] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#111827] file:px-3 file:py-2 file:text-[12px] file:font-medium file:text-white hover:file:bg-[#1F2937]"
          />
        </div>

        <div>
          <label htmlFor="doc-entity" className="block text-[12px] font-medium text-[#374151]">
            Tautkan ke Anggota / KK (Opsional)
          </label>
          <select
            id="doc-entity"
            value={selectedEntityRef}
            onChange={(e) => setSelectedEntityRef(e.target.value)}
            className="mt-1.5 block min-h-11 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
          >
            <option value="">Otomatis / Umum</option>
            {activeKk && (
              <option value={`KK:${activeKk.idKk}`}>
                KK · {activeKk.noKk} ({activeKk.namaKepalaKeluarga})
              </option>
            )}
            {spouses.map((s) => (
              <option key={`sp-${s.idPasangan}`} value={`PASANGAN:${s.idPasangan}`}>
                Pasangan · {s.namaLengkap} ({s.statusVerifikasi})
              </option>
            ))}
            {childrenList.map((c) => (
              <option key={`ch-${c.idAnak}`} value={`ANAK:${c.idAnak}`}>
                Anak ke-{c.anakKe} · {c.namaLengkap} ({c.statusVerifikasi})
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end sm:col-span-3">
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1F2937] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] disabled:opacity-50 sm:w-auto"
          >
            <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{uploading ? 'Mengunggah...' : 'Unggah Dokumen'}</span>
          </button>
        </div>
      </form>

      {documents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-6 text-center text-[13px] text-[#4B5563]">
          Belum ada dokumen legal yang diunggah. Unggah pindaian KK, Buku Nikah, atau Akta Lahir sebelum mengirim pengajuan ke HRD.
        </div>
      ) : (
        <div className="space-y-3">
          {documents.map((doc) => (
            <div
              key={doc.idDokumen}
              className="rounded-xl border border-[#E5E7EB] bg-white p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-[#4B5563]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-[13.5px] font-semibold text-[#111827]">
                      {formatDocumentTypeLabel(doc.jenisDokumen)}
                    </span>
                    <span className="font-mono text-[12px] text-[#4B5563]">
                      {doc.nomorDokumen}
                    </span>
                    <StatusBadge
                      tone={getVerificationTone(doc.statusValidasi)}
                      dot={doc.statusValidasi === 'Revisi'}
                    >
                      {doc.statusValidasi}
                    </StatusBadge>
                  </div>
                  <p className="tabular-nums text-[12px] text-[#6B7280]">
                    Diunggah: {formatDateId(doc.tanggalUnggah)}
                    {doc.diverifikasiOleh ? ` · Verifikator: ${doc.diverifikasiOleh}` : ''}
                  </p>
                  {doc.catatanRevisi && (
                    <div className="mt-2 rounded-lg border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-[12px] text-[#991B1B]">
                      <span className="font-semibold">Catatan Revisi HRD:</span> {doc.catatanRevisi}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void openPreview(doc)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
                >
                  <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Pratinjau</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${previewDoc.jenisDokumen}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closePreview();
            }
          }}
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-in flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.10)]">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5">
              <div>
                <h3 className="text-[14.5px] font-semibold text-[#111827]">
                  {previewDoc.jenisDokumen} · <span className="font-mono">{previewDoc.nomorDokumen}</span>
                </h3>
                <p className="text-[12px] text-[#6B7280]">
                  Pratinjau terautentikasi (MinIO Vault)
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Tutup pratinjau"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#F6F6F7] p-4">
              {previewLoading && (
                <div className="flex h-64 items-center justify-center text-[13px] text-[#4B5563]">
                  Memuat dokumen terenkripsi...
                </div>
              )}
              {previewError && (
                <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[13px] font-medium text-[#991B1B]">
                  {previewError}
                </div>
              )}
              {!previewLoading && !previewError && previewUrl && (
                previewMime === 'application/pdf' ? (
                  <iframe
                    src={previewUrl}
                    title={`Dokumen ${previewDoc.nomorDokumen}`}
                    className="h-[70vh] w-full rounded-xl border border-[#E5E7EB] bg-white"
                  />
                ) : (
                  <div className="flex justify-center">
                    <img
                      src={previewUrl}
                      alt={`Dokumen ${previewDoc.nomorDokumen}`}
                      className="max-h-[70vh] w-auto max-w-full rounded-xl border border-[#E5E7EB] bg-white object-contain"
                    />
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
