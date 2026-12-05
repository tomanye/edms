import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Droplets,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import { DualDateDisplay } from './DualDateDisplay';
import { WatermarkOverlay } from './WatermarkOverlay';
import type {
  DocumentRecord,
  LanguageMode,
  SystemSettings,
  UserAccount,
} from '../types/dms';

interface IntegratedPdfViewerProps {
  document: DocumentRecord;
  activeUser: UserAccount;
  settings: SystemSettings;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  canEdit: boolean;
  downloadBlocked?: boolean;
  onAttachPdf?: (pdfDataUrl: string, pdfFileName: string) => Promise<void>;
  onRemovePdf?: () => Promise<void>;
  onFallbackDownload?: () => void;
}

const PDF_DATA_URL_PREFIX = 'data:application/pdf;base64,';

function buildRenderedPages(doc: DocumentRecord, lang: LanguageMode) {
  const pages: Array<{
    titleEn: string;
    titleAm: string;
    kind: 'cover' | 'content' | 'ocr' | 'signatures';
    blocks: Array<{ heading?: string; text: string; isAmharic?: boolean }>;
  }> = [];

  const bodyAm = (doc.bodyAm || doc.summaryAm || '').trim();
  const bodyEn = (doc.bodyEn || doc.summaryEn || '').trim();

  const coverBlocks: Array<{ heading?: string; text: string; isAmharic?: boolean }> = [];
  if (doc.summaryAm && (lang === 'am' || lang === 'bilingual')) {
    coverBlocks.push({ heading: 'ማጠቃለያ (Summary)', text: doc.summaryAm, isAmharic: true });
  }
  if (doc.summaryEn && (lang === 'en' || lang === 'bilingual' || coverBlocks.length === 0)) {
    coverBlocks.push({ heading: 'Executive Summary', text: doc.summaryEn });
  }

  // Split longer content across crisp readable PDF pages (~1100 chars per page)
  const chunkText = (text: string, maxLen = 1100): string[] => {
    if (!text) return [];
    if (text.length <= maxLen) return [text];
    const paragraphs = text.split(/\n{2,}/);
    const chunks: string[] = [];
    let current = '';
    for (const para of paragraphs) {
      if ((current + '\n\n' + para).trim().length > maxLen && current.trim()) {
        chunks.push(current.trim());
        current = para;
      } else {
        current = current ? `${current}\n\n${para}` : para;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks.length > 0 ? chunks : [text];
  };

  const primaryBody = lang === 'am' ? bodyAm || bodyEn : bodyEn || bodyAm;
  const secondaryBody = lang === 'am' ? (bodyEn && bodyEn !== bodyAm ? bodyEn : '') : (bodyAm && bodyAm !== bodyEn ? bodyAm : '');

  const primaryChunks = chunkText(primaryBody, 1100);
  if (primaryChunks.length > 0) {
    coverBlocks.push({
      heading: lang === 'am' ? 'ዋና ይዘት' : 'Document Body',
      text: primaryChunks[0],
      isAmharic: lang === 'am',
    });
  }

  pages.push({
    titleEn: 'Official Document Sheet',
    titleAm: 'ይፋዊ የሰነድ ገጽ',
    kind: 'cover',
    blocks: coverBlocks,
  });

  for (let i = 1; i < primaryChunks.length; i += 1) {
    pages.push({
      titleEn: `Continuation (Part ${i + 1})`,
      titleAm: `ቀጣይ ገጽ (${i + 1})`,
      kind: 'content',
      blocks: [
        {
          text: primaryChunks[i],
          isAmharic: lang === 'am',
        },
      ],
    });
  }

  if (secondaryBody) {
    const secChunks = chunkText(secondaryBody, 1100);
    secChunks.forEach((chunk, idx) => {
      pages.push({
        titleEn: lang === 'am' ? `English Translation${secChunks.length > 1 ? ` (${idx + 1})` : ''}` : `Amharic Official Text${secChunks.length > 1 ? ` (${idx + 1})` : ''}`,
        titleAm: lang === 'am' ? 'የእንግሊዝኛ ትርጉም' : 'የአማርኛ ይፋዊ ጽሑፍ',
        kind: 'content',
        blocks: [
          {
            heading: lang === 'am' ? 'English Version' : 'አማርኛ ቅጂ',
            text: chunk,
            isAmharic: lang !== 'am',
          },
        ],
      });
    });
  }

  if (doc.ocrExtractedText && doc.ocrExtractedText.trim()) {
    pages.push({
      titleEn: `OCR Indexed Transcript (${doc.ocrLanguage || 'Bilingual'})`,
      titleAm: 'በOCR የተነበበ ጽሑፍ',
      kind: 'ocr',
      blocks: [
        {
          heading: doc.ocrSourceFileName
            ? `Source Scan: ${doc.ocrSourceFileName}`
            : 'Extracted Scanned Text',
          text: doc.ocrExtractedText.trim(),
          isAmharic: true,
        },
      ],
    });
  }

  if (doc.signatures && doc.signatures.length > 0) {
    pages.push({
      titleEn: 'Digital Signatures & Verification',
      titleAm: 'ዲጂታል ፊርማዎች እና ማረጋገጫ',
      kind: 'signatures',
      blocks: [],
    });
  }

  return pages;
}

export const IntegratedPdfViewer: React.FC<IntegratedPdfViewerProps> = ({
  document: doc,
  activeUser,
  settings,
  lang,
  useEthiopicNumerals,
  canEdit,
  downloadBlocked = false,
  onAttachPdf,
  onRemovePdf,
  onFallbackDownload,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showWatermark, setShowWatermark] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const hasValidAttachedPdf = Boolean(
    doc.pdfDataUrl && doc.pdfDataUrl.startsWith(PDF_DATA_URL_PREFIX),
  );

  // Convert attached base64 PDF to a safe Blob URL and clean it up automatically
  const pdfBlobUrl = useMemo(() => {
    if (!hasValidAttachedPdf || !doc.pdfDataUrl) return null;
    try {
      const b64 = doc.pdfDataUrl.slice(PDF_DATA_URL_PREFIX.length).replace(/\s+/g, '');
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [doc.pdfDataUrl, hasValidAttachedPdf]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  // Reset pagination/error when switching documents
  useEffect(() => {
    setCurrentPage(1);
    setRotation(0);
    setZoom(100);
    setStatusError(null);
  }, [doc.id]);

  // Escape closes fullscreen modal
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const renderedPages = useMemo(() => buildRenderedPages(doc, lang), [doc, lang]);
  const totalPages = renderedPages.length;
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const activePageData = renderedPages[safePage - 1];

  const maxSizeMb = Math.max(1, Math.min(settings.storage.maxFileSizeMb || 10, 10));

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onAttachPdf) return;
    setStatusError(null);

    const isPdfMime = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      setStatusError(
        pickText(
          'እባክዎ ትክክለኛ የPDF ፋይል (.pdf) ብቻ ይምረጡ።',
          'Please select a valid PDF file (.pdf).',
          lang,
        ),
      );
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      setStatusError(
        pickText(
          `የPDF ፋይሉ ከተፈቀደው መጠን (${maxSizeMb} MB) ይበልጣል።`,
          `PDF exceeds the maximum upload size of ${maxSizeMb} MB.`,
          lang,
        ),
      );
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          if (!result.startsWith(PDF_DATA_URL_PREFIX)) {
            // Normalize generic application/octet-stream data URLs when extension is .pdf
            const commaIdx = result.indexOf(',');
            if (commaIdx > 0) {
              resolve(`${PDF_DATA_URL_PREFIX}${result.slice(commaIdx + 1)}`);
              return;
            }
            reject(new Error('Could not read PDF content.'));
            return;
          }
          resolve(result);
        };
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      await onAttachPdf(dataUrl, file.name);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePdf = async () => {
    if (!onRemovePdf) return;
    setBusy(true);
    setStatusError(null);
    try {
      await onRemovePdf();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not remove PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = () => {
    if (downloadBlocked) return;
    if (pdfBlobUrl) {
      const a = document.createElement('a');
      a.href = pdfBlobUrl;
      a.download = doc.pdfFileName || `${doc.refNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else if (onFallbackDownload) {
      onFallbackDownload();
    }
  };

  const classificationStyle: Record<DocumentRecord['classification'], string> = {
    Public: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    Internal: 'bg-slate-100 text-slate-800 border-slate-300',
    Confidential: 'bg-amber-100 text-amber-900 border-amber-300',
    Restricted: 'bg-rose-100 text-rose-900 border-rose-300',
  };

  const viewerChrome = (isExpanded: boolean) => (
    <div
      className={`flex flex-col border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-200/80 dark:bg-slate-950 ${
        isExpanded ? 'h-[92vh] w-[94vw] max-w-6xl shadow-2xl' : 'w-full'
      }`}
    >
      {/* Hidden PDF File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Dark PDF Toolbar */}
      <div className="bg-slate-900 text-slate-100 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-mono-tabular text-[11px] truncate max-w-[180px] sm:max-w-[240px]">
            {pdfBlobUrl ? doc.pdfFileName || `${doc.refNumber}.pdf` : `${doc.refNumber}.pdf`}
          </span>
          <span
            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border shrink-0 ${
              pdfBlobUrl
                ? 'bg-emerald-900/60 text-emerald-200 border-emerald-700'
                : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            {pdfBlobUrl
              ? `${pickText('PDF ፋይል', 'Attached PDF', lang)} · ${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB`
              : pickText('የA4 ቅድመ እይታ', 'A4 Preview', lang)}
          </span>
        </div>

        {/* Center Navigation & Zoom */}
        <div className="flex items-center gap-1 flex-wrap">
          {!pdfBlobUrl && (
            <div className="flex items-center gap-0.5 bg-slate-800 rounded px-1 py-0.5 mr-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1 rounded hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-mono-tabular text-[11px]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-1 rounded hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!pdfBlobUrl && (
            <div className="flex items-center gap-0.5 bg-slate-800 rounded px-1 py-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 15))}
                aria-label="Zoom out"
                className="p-1 rounded hover:bg-slate-700"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                title={pickText('ወደ መደበኛ መጠን መልስ', 'Reset zoom', lang)}
                className="px-1.5 font-mono-tabular text-[11px] hover:bg-slate-700 rounded"
              >
                {zoom}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(180, z + 15))}
                aria-label="Zoom in"
                className="p-1 rounded hover:bg-slate-700"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!pdfBlobUrl && (
            <>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                title={pickText('90° አዙር', 'Rotate 90°', lang)}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowWatermark((w) => !w)}
                title={pickText('የውሃ ምልክት አሳይ/ደብቅ', 'Toggle watermark', lang)}
                className={`p-1.5 rounded ${
                  showWatermark ? 'bg-emerald-800 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {canEdit && onAttachPdf && (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              title={pickText('PDF ፋይል አያይዝ/ቀይር', 'Attach or replace PDF file', lang)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-medium disabled:opacity-50"
            >
              <Upload className="w-3 h-3" />
              <span className="hidden sm:inline">
                {busy
                  ? pickText('በመጫን ላይ...', 'Saving...', lang)
                  : pdfBlobUrl
                    ? pickText('PDF ቀይር', 'Replace PDF', lang)
                    : pickText('PDF አያይዝ', 'Attach PDF', lang)}
              </span>
            </button>
          )}

          {canEdit && pdfBlobUrl && onRemovePdf && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemovePdf()}
              title={pickText('የተያያዘውን PDF አስወግድ', 'Remove attached PDF', lang)}
              className="p-1.5 rounded bg-rose-900/70 hover:bg-rose-800 text-rose-100 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            disabled={downloadBlocked}
            onClick={handleDownloadPdf}
            title={
              downloadBlocked
                ? pickText('ማውረድ በመመሪያ ታግዷል', 'Download restricted by policy', lang)
                : pickText('አውርድ', 'Download', lang)
            }
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            title={pickText('አትም', 'Print', lang)}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            title={isExpanded ? pickText('ዝጋ', 'Exit fullscreen', lang) : pickText('ሙሉ ማያ ገጽ', 'Fullscreen preview', lang)}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {statusError && (
        <div className="px-3 py-2 text-xs bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-b border-rose-200 dark:border-rose-800">
          {statusError}
        </div>
      )}

      {/* Viewer Surface */}
      {pdfBlobUrl ? (
        <div className={`relative w-full bg-slate-800 ${isExpanded ? 'flex-1' : 'h-[520px]'}`}>
          <iframe
            src={`${pdfBlobUrl}#toolbar=1&navpanes=0&view=FitH`}
            title={doc.pdfFileName || doc.titleEn}
            className="w-full h-full border-0 bg-white"
          />
          {showWatermark && (
            <WatermarkOverlay
              watermark={settings.watermark}
              doc={doc}
              user={activeUser}
              settings={settings}
              lang={lang}
              surface="preview"
              pageNumber={1}
            />
          )}
        </div>
      ) : (
        <div
          className={`overflow-auto p-4 sm:p-6 flex justify-center items-start ${
            isExpanded ? 'flex-1' : 'max-h-[540px]'
          }`}
        >
          <div
            style={{
              transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
              transformOrigin: 'top center',
            }}
            className="transition-transform duration-150 relative w-full max-w-[680px] min-h-[560px] bg-white text-slate-900 shadow-lg border border-slate-300 rounded-sm p-6 sm:p-8 flex flex-col justify-between"
          >
            {showWatermark && (
              <WatermarkOverlay
                watermark={settings.watermark}
                doc={doc}
                user={activeUser}
                settings={settings}
                lang={lang}
                surface="preview"
                pageNumber={safePage}
              />
            )}

            <div className="relative z-20 space-y-5">
              {/* Official Letterhead */}
              <div className="border-b-2 border-emerald-900 pb-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900 ethiopic-text">
                    {pickText(settings.organizationNameAm, settings.organizationNameEn, lang)}
                  </div>
                  <div className="text-[11px] text-slate-600 ethiopic-text">
                    {pickText(doc.departmentAm, doc.departmentEn, lang)}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span
                    className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border rounded-sm ${classificationStyle[doc.classification]}`}
                  >
                    {doc.classification}
                  </span>
                  <div className="text-[10px] font-mono-tabular text-slate-500">
                    {doc.refNumber} · {doc.version}
                  </div>
                </div>
              </div>

              {/* Cover Page Metadata & Title */}
              {activePageData.kind === 'cover' ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h4 className="text-lg font-display font-bold text-slate-900 leading-snug ethiopic-text">
                      {pickText(doc.titleAm, doc.titleEn, lang)}
                    </h4>
                    <div className="text-xs text-slate-600 ethiopic-text">
                      {lang === 'am' ? doc.titleEn : doc.titleAm}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded p-3">
                    <div>
                      <span className="font-semibold text-slate-600">{pickText('ምድብ፡ ', 'Category: ', lang)}</span>
                      <span className="text-slate-900">{doc.category}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">{pickText('ሁኔታ፡ ', 'Status: ', lang)}</span>
                      <span className="text-slate-900">{doc.status}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">{pickText('ባለቤት፡ ', 'Owner: ', lang)}</span>
                      <span className="text-slate-900 ethiopic-text">
                        {pickText(doc.ownerNameAm, doc.ownerNameEn, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">{pickText('የማቆያ ጊዜ፡ ', 'Retention: ', lang)}</span>
                      <span className="font-mono-tabular text-slate-900">
                        {doc.retentionYears} {pickText('ዓመት', 'yrs', lang)}
                        {doc.legalHold ? ` · ${pickText('ሕጋዊ እገዳ', 'Legal Hold', lang)}` : ''}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="font-semibold text-slate-600">{pickText('የተዘመነበት ቀን፡ ', 'Updated: ', lang)}</span>
                      <DualDateDisplay iso={doc.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pb-1 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="ethiopic-text">
                    {pickText(activePageData.titleAm, activePageData.titleEn, lang)}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-500">{doc.refNumber}</span>
                </div>
              )}

              {/* Page Body Blocks */}
              {activePageData.kind === 'signatures' ? (
                <div className="space-y-3">
                  <div className="text-xs text-slate-600">
                    {pickText(
                      'ከዚህ ሰነድ ጋር የተያያዙ የተረጋገጡ ዲጂታል ፊርማዎች፡',
                      'Verified digital signature specimens attached to this record:',
                      lang,
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(doc.signatures || []).map((sig) => (
                      <div key={sig.id} className="border border-emerald-200 bg-emerald-50/40 rounded p-3 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-emerald-900 font-semibold text-xs">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="ethiopic-text">{pickText(sig.signerNameAm, sig.signerNameEn, lang)}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 ethiopic-text">
                          {pickText(sig.signerTitleAm, sig.signerTitleEn, lang)}
                        </div>
                        {sig.signatureDataUrl && (
                          <img
                            src={sig.signatureDataUrl}
                            alt={`${sig.signerNameEn} signature`}
                            className="h-12 object-contain bg-white border border-slate-200 rounded px-2 py-1"
                          />
                        )}
                        <div className="text-[10px] font-mono-tabular text-slate-500">
                          <DualDateDisplay iso={sig.signedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {activePageData.blocks.map((block, idx) => (
                    <div key={idx} className="space-y-1.5">
                      {block.heading && (
                        <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-900 border-l-2 border-emerald-700 pl-2">
                          {block.heading}
                        </div>
                      )}
                      <p
                        className={`text-[12.5px] leading-relaxed text-slate-800 whitespace-pre-wrap ${
                          block.isAmharic ? 'ethiopic-text' : ''
                        }`}
                      >
                        {block.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Official Page Footer */}
            <div className="relative z-20 mt-8 pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500 font-mono-tabular">
              <span className="truncate max-w-[65%]">
                {doc.trackingCode || `REF:${doc.refNumber}`} · {doc.folderPath || '/'}
              </span>
              <span>
                {pickText('ገጽ', 'Page', lang)} {safePage} / {totalPages}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom Helper Strip when in A4 Preview mode */}
      {!pdfBlobUrl && canEdit && onAttachPdf && (
        <div className="bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span className="ethiopic-text">
            {pickText(
              'ራስ-ሰር የA4 PDF ቅድመ እይታ እየታየ ነው። ዋናውን .pdf ፋይል ለማሳየት መጫን ይችላሉ።',
              'Showing rendered A4 preview. Attach a source .pdf file to render the original binary directly.',
              lang,
            )}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="font-semibold text-emerald-800 dark:text-emerald-400 hover:underline shrink-0"
          >
            {pickText('PDF ጫን', 'Upload .pdf', lang)}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {viewerChrome(false)}
      {fullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={doc.titleEn}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFullscreen(false);
          }}
        >
          {viewerChrome(true)}
        </div>
      )}
    </>
  );
};
