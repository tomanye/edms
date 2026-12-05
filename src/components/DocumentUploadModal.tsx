import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import type {
  DmsState,
  DocumentRecord,
  LanguageMode,
  UserAccount,
} from '../types/dms';

type QueueItemStatus = 'queued' | 'reading' | 'uploading' | 'completed' | 'error';

interface UploadQueueItem {
  id: string;
  file: File;
  title: string;
  progress: number;
  status: QueueItemStatus;
  error?: string;
  createdRef?: string;
}

interface DocumentUploadModalProps {
  open: boolean;
  lang: LanguageMode;
  activeUser: UserAccount;
  existingFolders: string[];
  defaultClassification: DocumentRecord['classification'];
  maxFileSizeMb: number;
  onClose: () => void;
  onStateSynced?: (nextState: DmsState) => void;
  onCreateDocumentFallback?: (payload: Partial<DocumentRecord>) => Promise<void>;
  onBatchComplete?: (uploadedCount: number) => void;
}

const MAX_INLINE_PDF_BYTES = 8 * 1024 * 1024; // 8 MB raw fits safely inside 15 MB JSON body after base64
const MAX_INLINE_TEXT_BYTES = 512 * 1024; // 512 KB text preview extraction

const CATEGORIES: DocumentRecord['category'][] = [
  'Directive',
  'Policy',
  'Memo',
  'Contract',
  'Report',
  'SOP Artifact',
];

const CLASSIFICATIONS: DocumentRecord['classification'][] = [
  'Public',
  'Internal',
  'Confidential',
  'Restricted',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || name;
}

function getFileIcon(mime: string, name: string) {
  const lower = name.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/.test(lower)) {
    return <ImageIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
  }
  if (/\.(csv|xlsx?|ods)$/.test(lower) || mime.includes('spreadsheet') || mime.includes('csv')) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />;
  }
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
    return <FileText className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
  }
  return <FileIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />;
}

function readFileWithProgress(
  file: File,
  mode: 'dataUrl' | 'text',
  onProgress: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    reader.onerror = () => reject(new Error('Could not read file from disk.'));
    reader.onload = () => {
      onProgress(100);
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    if (mode === 'dataUrl') reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

function postDocumentWithProgress(
  payload: Record<string, unknown>,
  onProgress: (pct: number) => void
): Promise<DmsState> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/documents', true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(parsed as DmsState);
      } else {
        const msg =
          parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
            ? (parsed as { error: string }).error
            : `Upload failed (HTTP ${xhr.status}).`;
        reject(new Error(msg));
      }
    };
    xhr.send(JSON.stringify(payload));
  });
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  open,
  lang,
  activeUser,
  existingFolders,
  defaultClassification,
  maxFileSizeMb,
  onClose,
  onStateSynced,
  onCreateDocumentFallback,
  onBatchComplete,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [category, setCategory] = useState<DocumentRecord['category']>('Memo');
  const [classification, setClassification] = useState<DocumentRecord['classification']>(
    defaultClassification || 'Internal'
  );
  const [folderPath, setFolderPath] = useState<string>(
    existingFolders[0] || '/Executive Directives/EFY 2019'
  );
  const [isUploading, setIsUploading] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  const folderOptions = useMemo(() => {
    const base = new Set<string>([
      '/Executive Directives/EFY 2019',
      '/Policy & Standards',
      '/Archives/Intake',
      ...existingFolders.filter(Boolean),
    ]);
    return Array.from(base).sort();
  }, [existingFolders]);

  const stats = useMemo(() => {
    const total = queue.length;
    const completed = queue.filter((q) => q.status === 'completed').length;
    const failed = queue.filter((q) => q.status === 'error').length;
    const pending = queue.filter((q) => q.status === 'queued').length;
    const active = queue.filter((q) => q.status === 'reading' || q.status === 'uploading').length;
    const totalProgress =
      total === 0
        ? 0
        : Math.round(queue.reduce((acc, item) => acc + item.progress, 0) / total);
    return { total, completed, failed, pending, active, totalProgress };
  }, [queue]);

  if (!open) return null;

  const maxBytes = Math.max(1, maxFileSizeMb || 25) * 1024 * 1024;

  const enqueueFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const nextItems: UploadQueueItem[] = incoming.map((file, idx) => {
      const tooLarge = file.size > maxBytes;
      return {
        id: `up-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        title: stripExtension(file.name),
        progress: 0,
        status: tooLarge ? 'error' : 'queued',
        error: tooLarge
          ? `Exceeds maximum allowed size (${maxFileSizeMb} MB).`
          : undefined,
      };
    });

    setQueue((prev) => [...prev, ...nextItems]);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  const patchItem = (id: string, partial: Partial<UploadQueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...partial } : item)));
  };

  const removeItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const clearCompleted = () => {
    setQueue((prev) => prev.filter((item) => item.status !== 'completed'));
  };

  const processSingleFile = async (item: UploadQueueItem): Promise<boolean> => {
    const file = item.file;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isTextLike =
      file.type.startsWith('text/') ||
      /\.(txt|md|csv|json|xml|html?)$/i.test(file.name);

    let pdfDataUrl: string | undefined;
    let bodyEn = `Uploaded file: ${file.name} (${formatBytes(file.size)}, ${file.type || 'application/octet-stream'}).`;
    let summaryEn = `Uploaded ${file.name} (${formatBytes(file.size)}).`;

    try {
      patchItem(item.id, { status: 'reading', progress: 5, error: undefined });

      if (isPdf && file.size <= MAX_INLINE_PDF_BYTES) {
        pdfDataUrl = await readFileWithProgress(file, 'dataUrl', (pct) => {
          patchItem(item.id, { progress: 5 + Math.round(pct * 0.4) }); // 5% -> 45%
        });
        bodyEn = `PDF attachment "${file.name}" (${formatBytes(file.size)}) attached for integrated browser viewing.`;
      } else if (isTextLike && file.size <= MAX_INLINE_TEXT_BYTES) {
        const text = await readFileWithProgress(file, 'text', (pct) => {
          patchItem(item.id, { progress: 5 + Math.round(pct * 0.4) });
        });
        const trimmed = text.trim();
        if (trimmed) {
          bodyEn = trimmed.slice(0, 20000);
          summaryEn = trimmed.replace(/\s+/g, ' ').slice(0, 140);
        }
      } else {
        patchItem(item.id, { progress: 40 });
      }

      patchItem(item.id, { status: 'uploading', progress: 45 });

      const cleanTitle = item.title.trim() || stripExtension(file.name);
      const docPayload: Record<string, unknown> = {
        titleEn: cleanTitle,
        titleAm: cleanTitle,
        summaryEn,
        summaryAm: summaryEn,
        bodyEn,
        bodyAm: bodyEn,
        category,
        classification,
        folderPath: folderPath.trim() || '/Executive Directives/EFY 2019',
        sizeBytes: file.size,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
        pdfDataUrl,
        pdfFileName: isPdf ? file.name : undefined,
        actorId: activeUser.id,
        actorNameEn: activeUser.nameEn,
        actorNameAm: activeUser.nameAm,
        actorRole: activeUser.roleId,
      };

      if (onStateSynced) {
        const nextState = await postDocumentWithProgress(docPayload, (pct) => {
          patchItem(item.id, { progress: 45 + Math.round(pct * 0.52) }); // 45% -> 97%
        });
        onStateSynced(nextState);
        const createdDoc = nextState.documents?.[0];
        patchItem(item.id, {
          status: 'completed',
          progress: 100,
          createdRef: createdDoc?.refNumber,
        });
      } else if (onCreateDocumentFallback) {
        patchItem(item.id, { progress: 75 });
        await onCreateDocumentFallback(docPayload as Partial<DocumentRecord>);
        patchItem(item.id, { status: 'completed', progress: 100 });
      }

      return true;
    } catch (err) {
      patchItem(item.id, {
        status: 'error',
        error: err instanceof Error ? err.message : 'Upload failed.',
      });
      return false;
    }
  };

  const runUploads = async (onlyFailed = false) => {
    const cleanedFolder = folderPath.trim() || '/Executive Directives/EFY 2019';
    if (!cleanedFolder.startsWith('/') || cleanedFolder.includes('..') || cleanedFolder.includes('\\')) {
      setFolderError('Folder path must start with "/" and cannot contain "..".');
      return;
    }
    setFolderError(null);

    const targets = queue.filter((q) =>
      onlyFailed ? q.status === 'error' && q.file.size <= maxBytes : q.status === 'queued'
    );
    if (targets.length === 0) return;

    setIsUploading(true);
    let uploadedCount = 0;
    for (const item of targets) {
      const ok = await processSingleFile(item);
      if (ok) uploadedCount += 1;
    }
    setIsUploading(false);

    if (uploadedCount > 0 && onBatchComplete) {
      onBatchComplete(uploadedCount);
    }
  };

  const handleClose = () => {
    if (isUploading) return;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={pickText('ብዙ ፋይሎችን ይጫኑ', 'Upload Documents', lang)}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
              <UploadCloud className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pickText('ፋይሎችን ጎትተው ይጫኑ', 'Upload Documents', lang)}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {pickText(
                  `ብዙ ፋይሎችን በአንድ ጊዜ ይጫኑ (ከፍተኛ ${maxFileSizeMb} MB/ፋይል)`,
                  `Drag & drop or select multiple files (up to ${maxFileSizeMb} MB each)`,
                  lang
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={handleClose}
            aria-label="Close upload dialog"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Drag-and-Drop Zone */}
          <div
            role="button"
            tabIndex={0}
            aria-label={pickText('ፋይሎችን እዚህ ይጣሉ ወይም ለመምረጥ ጠቅ ያድርጉ', 'Drop files here or click to browse', lang)}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (!isUploading && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`relative rounded-xl border-2 border-dashed p-7 text-center transition-all cursor-pointer select-none ${
              isDragging
                ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/40 scale-[1.01] shadow-inner'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-600/70 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20'
            } ${isUploading ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              disabled={isUploading}
              accept=".pdf,.doc,.docx,.txt,.md,.csv,.xlsx,.xls,.png,.jpg,.jpeg"
              onChange={(e) => {
                if (e.target.files) {
                  enqueueFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="sr-only"
            />
            <div
              className={`mx-auto w-11 h-11 rounded-full flex items-center justify-center mb-2.5 transition-transform ${
                isDragging
                  ? 'bg-emerald-700 text-white -translate-y-0.5'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              <UploadCloud className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDragging
                ? pickText('ፋይሎቹን እዚህ ይልቀቁ', 'Drop files here to add to upload queue', lang)
                : pickText('ፋይሎችን እዚህ ጎትተው ይጣሉ ወይም ይምረጡ', 'Drag & drop files here, or click to browse', lang)}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {pickText(
                'PDF (እስከ 8 MB ቀጥታ እይታ), DOCX, TXT, CSV, XLSX, PNG, JPG',
                'PDF (live preview up to 8 MB), DOCX, TXT, CSV, XLSX, PNG, JPG',
                lang
              )}
            </p>
          </div>

          {/* Batch Metadata Defaults */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {pickText('ምድብ', 'Category', lang)}
              </label>
              <select
                disabled={isUploading}
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentRecord['category'])}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                {pickText('የሚስጥራዊነት ደረጃ', 'Classification', lang)}
              </label>
              <select
                disabled={isUploading}
                value={classification}
                onChange={(e) =>
                  setClassification(e.target.value as DocumentRecord['classification'])
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1">
                <FolderOpen className="w-3 h-3" />
                {pickText('መዳረሻ አቃፊ', 'Destination Folder', lang)}
              </label>
              <input
                type="text"
                list="dms-upload-folders"
                disabled={isUploading}
                value={folderPath}
                onChange={(e) => {
                  setFolderPath(e.target.value);
                  setFolderError(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <datalist id="dms-upload-folders">
                {folderOptions.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>
          </div>

          {folderError && (
            <div className="text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{folderError}</span>
            </div>
          )}

          {/* Multi-file Progress Queue */}
          {queue.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {/* Overall batch progress header */}
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {pickText('የፋይል ሰልፍ', 'Upload Queue', lang)} ({stats.completed}/{stats.total})
                    {stats.failed > 0 && (
                      <span className="ml-2 text-red-600 dark:text-red-400 font-medium">
                        · {stats.failed} {pickText('አልተሳካም', 'failed', lang)}
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {stats.totalProgress}%
                    </span>
                    {stats.completed > 0 && !isUploading && (
                      <button
                        type="button"
                        onClick={clearCompleted}
                        className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
                      >
                        {pickText('የተጠናቀቁትን አጽዳ', 'Clear completed', lang)}
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      stats.failed > 0 && stats.completed + stats.failed === stats.total
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${stats.totalProgress}%` }}
                  />
                </div>
              </div>

              {/* Per-file list */}
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {queue.map((item) => {
                  const isBusy = item.status === 'reading' || item.status === 'uploading';
                  return (
                    <li key={item.id} className="px-3.5 py-2.5 space-y-1.5 bg-white dark:bg-slate-900">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className="mt-0.5">{getFileIcon(item.file.type, item.file.name)}</div>
                          <div className="min-w-0 flex-1">
                            {item.status === 'queued' && !isUploading ? (
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) => patchItem(item.id, { title: e.target.value })}
                                aria-label={`Document title for ${item.file.name}`}
                                className="w-full text-xs font-medium text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-600 focus:outline-none pb-0.5"
                              />
                            ) : (
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                {item.title}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="truncate max-w-[220px]">{item.file.name}</span>
                              <span>·</span>
                              <span className="font-mono-tabular">{formatBytes(item.file.size)}</span>
                              {item.createdRef && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400 font-semibold">
                                    {item.createdRef}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.status === 'queued' && (
                            <span className="text-[11px] text-slate-500 font-medium">
                              {pickText('በተራ ላይ', 'Queued', lang)}
                            </span>
                          )}
                          {isBusy && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-mono-tabular font-semibold">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              {item.status === 'reading'
                                ? pickText('በማንበብ ላይ', 'Reading', lang)
                                : pickText('በመጫን ላይ', 'Uploading', lang)}{' '}
                              {item.progress}%
                            </span>
                          )}
                          {item.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              100%
                            </span>
                          )}
                          {item.status === 'error' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 font-semibold">
                              <AlertCircle className="w-3.5 h-3.5" />
                              {pickText('ስህተት', 'Error', lang)}
                            </span>
                          )}

                          {!isBusy && (
                            <button
                              type="button"
                              disabled={isUploading}
                              onClick={() => removeItem(item.id)}
                              title="Remove file"
                              aria-label={`Remove ${item.file.name}`}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-red-600 disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Individual file progress bar */}
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            item.status === 'error'
                              ? 'bg-red-500'
                              : item.status === 'completed'
                              ? 'bg-emerald-600'
                              : isBusy
                              ? 'bg-emerald-500'
                              : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                          style={{
                            width: `${item.status === 'error' ? Math.max(item.progress, 100) : item.progress}%`,
                          }}
                        />
                      </div>

                      {item.error && (
                        <div className="text-[11px] text-red-600 dark:text-red-400">
                          {item.error}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {stats.total === 0
              ? pickText('ፋይል ገና አልተመረጠም', 'No files queued yet', lang)
              : isUploading
              ? pickText('ፋይሎች በመጫን ላይ ናቸው...', 'Processing upload queue...', lang)
              : stats.completed === stats.total && stats.total > 0
              ? pickText('ሁሉም ፋይሎች በተሳካ ሁኔታ ተጭነዋል።', 'All queued files uploaded.', lang)
              : pickText(
                  `${stats.pending} ፋይል ለመጫን ዝግጁ ነው`,
                  `${stats.pending} file${stats.pending === 1 ? '' : 's'} ready to upload`,
                  lang
                )}
          </div>
          <div className="flex items-center gap-2">
            {stats.failed > 0 && !isUploading && queue.some((q) => q.status === 'error' && q.file.size <= maxBytes) && (
              <button
                type="button"
                onClick={() => void runUploads(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {pickText('ያልተሳኩትን እንደገና ሞክር', 'Retry Failed', lang)}
              </button>
            )}
            <button
              type="button"
              disabled={isUploading}
              onClick={handleClose}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              {stats.completed > 0 && stats.pending === 0
                ? pickText('ጨርስ', 'Done', lang)
                : pickText('ዝጋ', 'Close', lang)}
            </button>
            <button
              type="button"
              disabled={isUploading || stats.pending === 0}
              onClick={() => void runUploads(false)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-45"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{pickText('በመጫን ላይ...', 'Uploading...', lang)}</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>
                    {pickText(
                      `ሁሉንም ጫን (${stats.pending})`,
                      `Upload ${stats.pending > 0 ? `(${stats.pending})` : 'Files'}`,
                      lang
                    )}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
