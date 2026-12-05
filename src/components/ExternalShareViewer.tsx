import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Clock,
  Download,
  FileText,
  Globe,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { WatermarkOverlay } from './WatermarkOverlay';
import { pickText } from '../lib/i18n';
import type { LanguageMode, PublicSharedDocumentPayload } from '../types/dms';

interface ExternalShareViewerProps {
  token: string;
  initialLang?: LanguageMode;
  onExitToWorkspace: () => void;
}

type ShareErrorState = {
  status: number;
  code: string;
  message: string;
};

export const ExternalShareViewer: React.FC<ExternalShareViewerProps> = ({
  token,
  initialLang = 'en',
  onExitToWorkspace,
}) => {
  const [lang, setLang] = useState<LanguageMode>(initialLang === 'am' ? 'am' : 'en');
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState<PublicSharedDocumentPayload | null>(null);
  const [error, setError] = useState<ShareErrorState | null>(null);
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>('text');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/public/share/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setPayload(null);
          setError({
            status: res.status,
            code: String(data.code || 'SHARE_ERROR'),
            message: String(data.error || 'Unable to open this shared link.'),
          });
          return;
        }
        const typed = data as PublicSharedDocumentPayload;
        setPayload(typed);
        setViewMode(typed.document.pdfDataUrl ? 'pdf' : 'text');
      } catch {
        if (!active) return;
        setError({
          status: 0,
          code: 'NETWORK_ERROR',
          message: 'Network error while retrieving the shared document.',
        });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  // Convert validated PDF data URL into a Blob URL for cleaner browser rendering
  const pdfBlobUrl = useMemo(() => {
    const raw = payload?.document.pdfDataUrl;
    if (!raw || !raw.startsWith('data:application/pdf;base64,')) return null;
    try {
      const b64 = raw.slice('data:application/pdf;base64,'.length);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [payload?.document.pdfDataUrl]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  const recordDownload = async (format: 'pdf' | 'doc' | 'print') => {
    try {
      const res = await fetch(`/api/public/share/${encodeURIComponent(token)}/download-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  const handleDownloadPdf = async () => {
    if (!payload || !payload.linkPolicy.allowDownload || !pdfBlobUrl) return;
    const ok = await recordDownload('pdf');
    if (!ok) return;
    const a = document.createElement('a');
    a.href = pdfBlobUrl;
    a.download = payload.document.pdfFileName || `${payload.document.refNumber}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadText = async () => {
    if (!payload || !payload.linkPolicy.allowDownload) return;
    const ok = await recordDownload('doc');
    if (!ok) return;
    const d = payload.document;
    const lines = [
      `${payload.organization.nameEn} (${payload.organization.nameAm})`,
      `Reference: ${d.refNumber} | Version: ${d.version} | Classification: ${d.classification}`,
      `Department: ${d.departmentEn}`,
      `Shared Link Fingerprint: ${payload.linkPolicy.tokenFingerprint}`,
      '',
      d.titleEn,
      d.titleAm,
      '',
      '---',
      '',
      d.bodyEn,
      '',
      d.bodyAm,
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${d.refNumber}-shared.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrint = async () => {
    if (!payload || !payload.linkPolicy.allowDownload) return;
    const ok = await recordDownload('print');
    if (!ok) return;
    window.print();
  };

  const guestUser = useMemo(
    () => ({
      id: `ext-${payload?.linkPolicy.tokenFingerprint || 'GUEST'}`,
      username: `EXT-${payload?.linkPolicy.tokenFingerprint || 'GUEST'}`,
      nameEn: `External Viewer · ${payload?.linkPolicy.tokenFingerprint || 'GUEST'}`,
      nameAm: `የውጭ ተመልካች · ${payload?.linkPolicy.tokenFingerprint || 'GUEST'}`,
      departmentEn: 'External Share Link',
      roleId: 'auditor' as const,
    }),
    [payload?.linkPolicy.tokenFingerprint]
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Standalone institutional header */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 print:hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-emerald-800 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                MesobDMS · {pickText('የተጋራ ሰነድ ዕይታ', 'Shared Document Viewer', lang)}
              </div>
              {payload && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {pickText(payload.organization.nameAm, payload.organization.nameEn, lang)}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'am' ? 'en' : 'am'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
              <span>{lang === 'am' ? 'EN' : 'አማ'}</span>
            </button>
            <button
              type="button"
              onClick={onExitToWorkspace}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{pickText('ወደ ሲስተሙ ይግቡ', 'Open Workspace', lang)}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6">
        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center space-y-3">
            <div className="w-7 h-7 border-2 border-emerald-700 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pickText('የተጋራውን ሰነድ በማረጋገጥ ላይ...', 'Verifying shared link policy and loading document...', lang)}
            </p>
          </div>
        ) : error ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg mx-auto my-12 p-7 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-lg mx-auto flex items-center justify-center ${
                error.code === 'LINK_EXPIRED'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400'
                  : error.code === 'DOMAIN_REQUIRED'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
              }`}
            >
              {error.code === 'LINK_EXPIRED' ? (
                <Clock className="w-6 h-6" />
              ) : error.code === 'DOMAIN_REQUIRED' ? (
                <Building2 className="w-6 h-6" />
              ) : (
                <ShieldAlert className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-1.5">
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {error.code === 'LINK_EXPIRED'
                  ? pickText('የአገናኙ ጊዜ አልፏል', 'Shared Link Expired', lang)
                  : error.code === 'DOMAIN_REQUIRED'
                    ? pickText('የሚኒስቴር መግቢያ ያስፈልጋል', 'Ministry Domain Sign-In Required', lang)
                    : error.code === 'ACCESS_RESTRICTED' || error.code === 'POLICY_RESTRICTED'
                      ? pickText('መዳረሻ ተገድቧል', 'Access Restricted', lang)
                      : error.code === 'RATE_LIMITED'
                        ? pickText('በጣም ብዙ ጥያቄዎች', 'Too Many Requests', lang)
                        : pickText('አገናኙ አልተገኘም', 'Shared Link Unavailable', lang)}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {error.message}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onExitToWorkspace}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{pickText('ወደ MesobDMS ይሂዱ', 'Go to MesobDMS Workspace', lang)}</span>
              </button>
            </div>
          </div>
        ) : payload ? (
          <div className="space-y-4">
            {/* Document metadata & action header */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 print:border-0 print:p-0">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {payload.document.refNumber}
                    </span>
                    <span>·</span>
                    <span>v{payload.document.version}</span>
                    <span>·</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-sans font-medium">
                      {payload.document.category}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-sans font-medium ${
                        payload.document.classification === 'Confidential'
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      }`}
                    >
                      {payload.document.classification}
                    </span>
                    {payload.document.legalHold && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-sans font-medium">
                        {pickText('የህግ እግድ', 'Legal Hold', lang)}
                      </span>
                    )}
                  </div>

                  <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {pickText(payload.document.titleAm, payload.document.titleEn, lang)}
                  </h1>
                  {payload.document.titleAm && payload.document.titleEn && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'am' ? payload.document.titleEn : payload.document.titleAm}
                    </p>
                  )}
                </div>

                {/* Actions gated by allowDownload */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
                  {payload.linkPolicy.allowDownload ? (
                    <>
                      {pdfBlobUrl && (
                        <button
                          type="button"
                          onClick={handleDownloadPdf}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{pickText('PDF አውርድ', 'Download PDF', lang)}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDownloadText}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{pickText('ጽሁፍ አውርድ', 'Download Copy', lang)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrint}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{pickText('አትም', 'Print', lang)}</span>
                      </button>
                    </>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{pickText('ለዕይታ ብቻ (ማውረድ ተዘግቷል)', 'View Only · Download Disabled', lang)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Metadata strip */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    <strong className="font-medium text-slate-700 dark:text-slate-300">
                      {pickText('ክፍል፡', 'Department:', lang)}
                    </strong>{' '}
                    {pickText(payload.document.departmentAm, payload.document.departmentEn, lang)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <strong className="font-medium text-slate-700 dark:text-slate-300">
                      {pickText('የተዘመነበት፡', 'Updated:', lang)}
                    </strong>
                    <DualDateDisplay
                      iso={payload.document.updatedAtIso}
                      useEthiopicNumerals={payload.organization.useEthiopicNumerals}
                      compact
                    />
                  </span>
                  {payload.linkPolicy.expiresAtIso && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <Clock className="w-3 h-3" />
                      <span>{pickText('የሚያበቃበት፡', 'Expires:', lang)}</span>
                      <DualDateDisplay
                        iso={payload.linkPolicy.expiresAtIso}
                        useEthiopicNumerals={payload.organization.useEthiopicNumerals}
                        compact
                      />
                    </span>
                  )}
                </div>

                <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    {pickText('የተመዘገበ መዳረሻ', 'Audited Link', lang)} · #{payload.linkPolicy.tokenFingerprint}
                  </span>
                </div>
              </div>

              {/* Switch between embedded PDF and structured text if PDF exists */}
              {pdfBlobUrl && (
                <div className="flex items-center gap-2 pt-1 print:hidden">
                  <button
                    type="button"
                    onClick={() => setViewMode('pdf')}
                    className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                      viewMode === 'pdf'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {pickText('PDF ቅድመ-ዕይታ', 'PDF Preview', lang)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('text')}
                    className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                      viewMode === 'text'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {pickText('የሰነድ ጽሁፍ', 'Document Text', lang)}
                  </button>
                </div>
              )}
            </div>

            {/* Watermarked Document Surface */}
            <div className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden min-h-[480px]">
              <WatermarkOverlay
                watermark={payload.watermark}
                doc={{
                  refNumber: payload.document.refNumber,
                  classification: payload.document.classification,
                  departmentEn: payload.document.departmentEn,
                  departmentAm: payload.document.departmentAm,
                  status: payload.document.status,
                  version: payload.document.version,
                }}
                user={guestUser}
                settings={{
                  organizationNameEn: payload.organization.nameEn,
                  organizationNameAm: payload.organization.nameAm,
                  useEthiopicNumerals: payload.organization.useEthiopicNumerals,
                }}
                lang={lang}
                surface="preview"
              />

              {viewMode === 'pdf' && pdfBlobUrl ? (
                <iframe
                  title={payload.document.pdfFileName || payload.document.refNumber}
                  src={
                    payload.linkPolicy.allowDownload
                      ? pdfBlobUrl
                      : `${pdfBlobUrl}#toolbar=0&navpanes=0`
                  }
                  className="w-full h-[72vh] border-0 bg-slate-100 dark:bg-slate-950"
                />
              ) : (
                <article
                  className={`p-6 sm:p-10 space-y-6 text-sm leading-relaxed text-slate-800 dark:text-slate-200 ${
                    payload.linkPolicy.allowDownload ? '' : 'select-none'
                  }`}
                >
                  {(payload.document.summaryEn || payload.document.summaryAm) && (
                    <div className="p-4 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 mb-1">
                        {pickText('ማጠቃለያ', 'Executive Summary', lang)}
                      </div>
                      <p>
                        {pickText(
                          payload.document.summaryAm || payload.document.summaryEn || '',
                          payload.document.summaryEn || payload.document.summaryAm || '',
                          lang
                        )}
                      </p>
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">
                    {pickText(
                      payload.document.bodyAm || payload.document.bodyEn,
                      payload.document.bodyEn || payload.document.bodyAm,
                      lang
                    )}
                  </div>
                </article>
              )}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
};
