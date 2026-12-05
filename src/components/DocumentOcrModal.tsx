import React, { useState } from 'react';
import { X, ScanText, Upload, FileCheck2, AlertTriangle, Sparkles } from 'lucide-react';
import { pickText } from '../lib/i18n';
import type { DocumentRecord, LanguageMode } from '../types/dms';

interface OcrResultPreview {
  extractedText: string;
  detectedLanguage: string;
  titleEn: string;
  titleAm: string;
  summaryEn: string;
  summaryAm: string;
  bodyEn: string;
  bodyAm: string;
}

interface DocumentOcrModalProps {
  selectedDoc: DocumentRecord | null;
  canEditSelectedDoc: boolean;
  lang: LanguageMode;
  onClose: () => void;
  onRunOcr: (payload: {
    imageDataUrl: string;
    fileName: string;
    saveAsDocument?: boolean;
    targetDocId?: string;
    classification?: DocumentRecord['classification'];
  }) => Promise<{ ocr: OcrResultPreview; createdOrUpdatedDocId?: string }>;
  onSelectResultDocument?: (docId: string) => void;
}

export const DocumentOcrModal: React.FC<DocumentOcrModalProps> = ({
  selectedDoc,
  canEditSelectedDoc,
  lang,
  onClose,
  onRunOcr,
  onSelectResultDocument,
}) => {
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [mode, setMode] = useState<'new_doc' | 'attach_doc'>(
    selectedDoc && canEditSelectedDoc ? 'new_doc' : 'new_doc'
  );
  const [classification, setClassification] = useState<DocumentRecord['classification']>('Internal');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrResultPreview | null>(null);
  const [savedDocId, setSavedDocId] = useState<string | undefined>(undefined);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setError(pickText('እባክዎ PNG, JPEG, WEBP ወይም GIF ምስል ይምረጡ።', 'Please select a PNG, JPEG, WEBP, or GIF scan image.', lang));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExtract = async () => {
    if (!imageDataUrl) return;
    setProcessing(true);
    setError(null);
    try {
      const data = await onRunOcr({
        imageDataUrl,
        fileName: fileName || 'scanned_record.png',
        saveAsDocument: mode === 'new_doc',
        targetDocId: mode === 'attach_doc' && selectedDoc ? selectedDoc.id : undefined,
        classification,
      });
      setResult(data.ocr);
      setSavedDocId(data.createdOrUpdatedDocId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OCR extraction failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ScanText className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <span>{pickText('የተቃኙ የወረቀት ሰነዶች AI OCR ጽሑፍ ማንበቢያ', 'AI OCR Text Extraction for Scanned Records', lang)}</span>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Upload Zone */}
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFile(e.dataTransfer.files[0]);
            }}
            className="block border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-700 rounded-lg p-5 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-800/40 transition-colors"
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="hidden"
            />
            <Upload className="w-6 h-6 mx-auto text-emerald-800 dark:text-emerald-400 mb-2" />
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              {fileName || pickText('የተቃኘ ሰነድ ምስል ይምረጡ ወይም እዚህ ይጣሉ (PNG/JPEG/WEBP)', 'Click to upload or drag a scanned document image (PNG, JPEG, WEBP)', lang)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {pickText('የግዕዝ/አማርኛ እና የእንግሊዝኛ ጽሑፎችን ለሙሉ ጽሑፍ ፍለጋ ያወጣል', 'Extracts Amharic (Ethiopic) & English text for full-text DMS search indexing', lang)}
            </div>
          </label>

          {imageDataUrl && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-950 p-2">
                <img src={imageDataUrl} alt="Uploaded scan preview" className="max-h-48 w-full object-contain rounded" />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('የውጤት ማስቀመጫ ዘዴ', 'Extraction Output Action', lang)}
                  </label>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        checked={mode === 'new_doc'}
                        onChange={() => setMode('new_doc')}
                      />
                      <span>{pickText('አዲስ ሊፈለግ የሚችል ሰነድ ፍጠር', 'Create New Searchable Document', lang)}</span>
                    </label>
                    {selectedDoc && canEditSelectedDoc && (
                      <label className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                        <input
                          type="radio"
                          checked={mode === 'attach_doc'}
                          onChange={() => setMode('attach_doc')}
                        />
                        <span className="truncate">
                          {pickText('ወደ ተመረጠው ሰነድ አያይዝ፡ ', 'Attach OCR Index to ', lang)}
                          <strong className="font-mono-tabular">{selectedDoc.refNumber}</strong>
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {mode === 'new_doc' && (
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {pickText('የምስጢራዊነት ደረጃ', 'Classification', lang)}
                    </label>
                    <select
                      value={classification}
                      onChange={(e) => setClassification(e.target.value as DocumentRecord['classification'])}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    >
                      <option value="Public">Public</option>
                      <option value="Internal">Internal</option>
                      <option value="Confidential">Confidential</option>
                      <option value="Restricted">Restricted</option>
                    </select>
                  </div>
                )}

                <button
                  type="button"
                  disabled={processing}
                  onClick={handleExtract}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-md disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {processing
                      ? pickText('በማንበብ ላይ...', 'Running OCR Extraction...', lang)
                      : pickText('OCR ጽሑፍ አውጣ እና አስቀምጥ', 'Extract Text & Index Document', lang)}
                  </span>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-md text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4" />
                  <span>{pickText('የOCR ውጤት ተቀምጧል', 'OCR Extraction Complete & Indexed', lang)}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-400">
                  {result.detectedLanguage}
                </span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText(result.titleAm, result.titleEn, lang)}
              </div>
              <pre className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-[11px] whitespace-pre-wrap max-h-44 overflow-y-auto ethiopic-text text-slate-800 dark:text-slate-200">
                {result.extractedText}
              </pre>
              {savedDocId && onSelectResultDocument && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectResultDocument(savedDocId);
                      onClose();
                    }}
                    className="px-3 py-1.5 bg-emerald-800 text-white font-semibold rounded-md hover:bg-emerald-900"
                  >
                    {pickText('ሰነዱን በመመልከቻ ክፈት', 'Open Indexed Document', lang)}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
