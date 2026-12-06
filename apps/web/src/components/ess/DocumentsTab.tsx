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
import { ApiError, apiFetch, getStoredToken } from '@/lib/api';
import { cn, formatDateId } from '@/lib/utils';
import { EssDokumen } from './types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface DocumentsTabProps {
  documents: EssDokumen[];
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

const VALIDATION_BADGE: Record<string, string> = {
  Terverifikasi: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Revisi: 'border-red-200 bg-red-50 text-red-700',
  Menunggu: 'border-amber-200 bg-amber-50 text-amber-800',
};

export function DocumentsTab({ documents, onSuccess }: DocumentsTabProps) {
  const [jenisDokumen, setJenisDokumen] = useState<JenisDokumen>(JenisDokumen.KK);
  const [nomorDokumen, setNomorDokumen] = useState('');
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

    setUploading(true);
    try {
      await apiFetch('/documents/upload', {
        method: 'POST',
        body: formData,
      });
      setSuccessMessage('Dokumen berhasil diunggah ke MinIO Vault.');
      setNomorDokumen('');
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
      const token = getStoredToken();
      const response = await fetch(`${API_BASE_URL}/documents/${doc.idDokumen}/preview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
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
        <h2 className="text-base font-semibold text-slate-900">4. Dokumen Legal (MinIO Vault)</h2>
        <p className="text-sm text-slate-600">
          Unggah pindaian dokumen resmi dalam format PDF, JPG, atau PNG (maksimal 5 MB).
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      <form
        onSubmit={handleUpload}
        className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3"
      >
        <div>
          <label htmlFor="doc-jenis" className="block text-sm font-medium text-slate-700">
            Jenis Dokumen <span className="text-red-600">*</span>
          </label>
          <select
            id="doc-jenis"
            value={jenisDokumen}
            onChange={(e) => setJenisDokumen(e.target.value as JenisDokumen)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            {Object.values(JenisDokumen).map((jd) => (
              <option key={jd} value={jd}>
                {JENIS_DOKUMEN_LABELS[jd]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="doc-nomor" className="block text-sm font-medium text-slate-700">
            Nomor Dokumen <span className="text-red-600">*</span>
          </label>
          <input
            id="doc-nomor"
            type="text"
            required
            maxLength={50}
            value={nomorDokumen}
            onChange={(e) => setNomorDokumen(e.target.value)}
            placeholder="Nomor KK / Akta / Buku Nikah"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        <div>
          <label htmlFor="doc-file" className="block text-sm font-medium text-slate-700">
            File Pindaian (PDF/JPG/PNG &le; 5 MB) <span className="text-red-600">*</span>
          </label>
          <input
            id="doc-file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            className="mt-1 block min-h-11 w-full rounded-lg text-xs text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-[#0F766E] file:px-3 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-[#0D655E]"
          />
        </div>

        <div className="flex justify-end sm:col-span-3">
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0D655E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{uploading ? 'Mengunggah...' : 'Unggah Dokumen'}</span>
          </button>
        </div>
      </form>

      {documents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
          Belum ada dokumen legal yang diunggah.
        </div>
      ) : (
        <div className="space-y-3">
          {documents.map((doc) => (
            <div
              key={doc.idDokumen}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-900">
                      {doc.jenisDokumen}
                    </span>
                    <span className="font-mono text-xs text-slate-600">{doc.nomorDokumen}</span>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs font-medium',
                        VALIDATION_BADGE[doc.statusValidasi] ??
                          'border-slate-200 bg-slate-50 text-slate-700',
                      )}
                    >
                      {doc.statusValidasi}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Diunggah: {formatDateId(doc.tanggalUnggah)}
                    {doc.diverifikasiOleh ? ` • Verifikator: ${doc.diverifikasiOleh}` : ''}
                  </p>
                  {doc.catatanRevisi && (
                    <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <span className="font-semibold">Catatan Revisi HRD:</span> {doc.catatanRevisi}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void openPreview(doc)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {previewDoc.jenisDokumen} - {previewDoc.nomorDokumen}
                </h3>
                <p className="text-xs text-slate-500">Pratinjau terautentikasi (MinIO Vault)</p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Tutup pratinjau"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 p-4">
              {previewLoading && (
                <div className="flex h-64 items-center justify-center text-sm text-slate-600">
                  Memuat dokumen...
                </div>
              )}
              {previewError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {previewError}
                </div>
              )}
              {!previewLoading && !previewError && previewUrl && (
                previewMime === 'application/pdf' ? (
                  <iframe
                    src={previewUrl}
                    title={`Dokumen ${previewDoc.nomorDokumen}`}
                    className="h-[70vh] w-full rounded-lg border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="flex justify-center">
                    <img
                      src={previewUrl}
                      alt={`Dokumen ${previewDoc.nomorDokumen}`}
                      className="max-h-[70vh] rounded-lg border border-slate-200 object-contain"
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
