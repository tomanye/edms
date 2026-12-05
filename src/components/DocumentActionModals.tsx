import React, { useState } from 'react';
import { X, FolderInput, Pencil, Copy, CornerUpRight, Info, Activity, FileEdit } from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { pickText } from '../lib/i18n';
import type { AuditLogEntry, DocumentRecord, LanguageMode } from '../types/dms';

export type DocumentModalAction =
  | { type: 'rename'; doc: DocumentRecord }
  | { type: 'edit'; doc: DocumentRecord }
  | { type: 'move'; doc: DocumentRecord }
  | { type: 'copy'; doc: DocumentRecord }
  | { type: 'shortcut'; doc: DocumentRecord }
  | { type: 'details'; doc: DocumentRecord }
  | { type: 'activity'; doc: DocumentRecord };

export interface EditDocumentPayload {
  titleEn: string;
  titleAm: string;
  summaryEn: string;
  summaryAm: string;
  bodyEn: string;
  bodyAm: string;
  category: DocumentRecord['category'];
  classification: DocumentRecord['classification'];
  retentionYears: number;
}

interface DocumentActionModalsProps {
  modal: DocumentModalAction;
  auditLogs: AuditLogEntry[];
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onClose: () => void;
  onRename: (docId: string, titleEn: string, titleAm: string) => Promise<void>;
  onEditDocument: (docId: string, patch: EditDocumentPayload) => Promise<void>;
  onMove: (docId: string, folderPath: string) => Promise<void>;
  onCopy: (docId: string, folderPath: string) => Promise<void>;
  onAddShortcut: (docId: string, folderPath: string) => Promise<void>;
}

const FOLDER_SUGGESTIONS = [
  '/Executive Directives/EFY 2019',
  '/Central Registry/Hidar 2019',
  '/Controlled SOPs/Security Architecture',
  '/Shared Drives/Pinned Policies',
  '/Scanned Physical Records/OCR Intake',
  '/My Drive/Working Drafts',
];

export const DocumentActionModals: React.FC<DocumentActionModalsProps> = ({
  modal,
  auditLogs,
  lang,
  useEthiopicNumerals,
  onClose,
  onRename,
  onEditDocument,
  onMove,
  onCopy,
  onAddShortcut,
}) => {
  const [titleEn, setTitleEn] = useState(modal.doc.titleEn);
  const [titleAm, setTitleAm] = useState(modal.doc.titleAm);
  const [summaryEn, setSummaryEn] = useState(modal.doc.summaryEn);
  const [summaryAm, setSummaryAm] = useState(modal.doc.summaryAm);
  const [bodyEn, setBodyEn] = useState(modal.doc.bodyEn);
  const [bodyAm, setBodyAm] = useState(modal.doc.bodyAm);
  const [category, setCategory] = useState<DocumentRecord['category']>(modal.doc.category);
  const [classification, setClassification] = useState<DocumentRecord['classification']>(
    modal.doc.classification
  );
  const [retentionYears, setRetentionYears] = useState<number>(modal.doc.retentionYears || 10);
  const [folderPath, setFolderPath] = useState(modal.doc.folderPath || FOLDER_SUGGESTIONS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const docActivity = auditLogs.filter((a) => a.targetRef.includes(modal.doc.refNumber));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg w-full overflow-hidden ${
          modal.type === 'edit' ? 'max-w-2xl' : 'max-w-lg'
        }`}
      >
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {modal.type === 'rename' && <Pencil className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'edit' && <FileEdit className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'move' && <FolderInput className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'copy' && <Copy className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'shortcut' && <CornerUpRight className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'details' && <Info className="w-4 h-4 text-emerald-800" />}
            {modal.type === 'activity' && <Activity className="w-4 h-4 text-emerald-800" />}
            <span>
              {modal.type === 'rename' && pickText('የሰነድ ስም ቀይር', 'Rename Document', lang)}
              {modal.type === 'edit' && pickText('የሰነድ መረጃ እና ይዘት አርትዕ', 'Edit Document Metadata & Content', lang)}
              {modal.type === 'move' && pickText('ወደ አቃፊ አዛውር', 'Move Document To Folder', lang)}
              {modal.type === 'copy' && pickText('ሰነድ ቅዳ', 'Copy Document To Folder', lang)}
              {modal.type === 'shortcut' && pickText('አቋራጭ ፍጠር', 'Add Shortcut To Folder', lang)}
              {modal.type === 'details' && pickText('የሰነድ ዝርዝር መረጃ', 'Document Details & Metadata', lang)}
              {modal.type === 'activity' && pickText('የሰነድ እንቅስቃሴ ታሪክ', 'Document Activity & Audit History', lang)}
            </span>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-900">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 text-xs space-y-4 max-h-[82vh] overflow-y-auto">
          {formError && (
            <div className="px-3 py-2 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 font-medium">
              {formError}
            </div>
          )}

          {modal.type === 'rename' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!titleEn.trim() && !titleAm.trim()) {
                  setFormError(pickText('ርዕስ ባዶ ሊሆን አይችልም።', 'Title cannot be empty.', lang));
                  return;
                }
                setSubmitting(true);
                setFormError(null);
                try {
                  await onRename(modal.doc.id, titleEn.trim() || titleAm.trim(), titleAm.trim() || titleEn.trim());
                  onClose();
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Rename failed');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('ርዕስ (አማርኛ)', 'Title (Amharic)', lang)}
                </label>
                <input
                  type="text"
                  value={titleAm}
                  onChange={(e) => setTitleAm(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('ርዕስ (እንግሊዝኛ)', 'Title (English)', lang)}
                </label>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0">
                  {pickText('ተወው', 'Cancel', lang)}
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-1.5 bg-emerald-800 text-white font-semibold rounded-md whitespace-nowrap shrink-0">
                  {submitting ? 'Saving...' : pickText('አስቀምጥ', 'Save Name', lang)}
                </button>
              </div>
            </form>
          )}

          {modal.type === 'edit' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!titleEn.trim() && !titleAm.trim()) {
                  setFormError(pickText('ቢያንስ አንድ ርዕስ ያስፈልጋል።', 'At least one title is required.', lang));
                  return;
                }
                setSubmitting(true);
                setFormError(null);
                try {
                  await onEditDocument(modal.doc.id, {
                    titleEn: titleEn.trim() || titleAm.trim(),
                    titleAm: titleAm.trim() || titleEn.trim(),
                    summaryEn: summaryEn.trim(),
                    summaryAm: summaryAm.trim(),
                    bodyEn,
                    bodyAm,
                    category,
                    classification,
                    retentionYears: Math.max(1, Number(retentionYears) || 10),
                  });
                  onClose();
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Update failed');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div className="text-slate-500 font-mono-tabular">
                {modal.doc.refNumber} · {modal.doc.version}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('ርዕስ (አማርኛ)', 'Title (Amharic)', lang)}
                  </label>
                  <input
                    type="text"
                    value={titleAm}
                    onChange={(e) => setTitleAm(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('ርዕስ (እንግሊዝኛ)', 'Title (English)', lang)}
                  </label>
                  <input
                    type="text"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('ምድብ', 'Category', lang)}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DocumentRecord['category'])}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="Directive">Directive / መመሪያ</option>
                    <option value="Policy">Policy / ፖሊሲ</option>
                    <option value="Memo">Memo / ማስታወሻ</option>
                    <option value="Contract">Contract / ውል</option>
                    <option value="Report">Report / ሪፖርት</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('የደህንነት ደረጃ', 'Classification', lang)}
                  </label>
                  <select
                    value={classification}
                    onChange={(e) => setClassification(e.target.value as DocumentRecord['classification'])}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="Public">Public / ይፋዊ</option>
                    <option value="Internal">Internal / ውስጣዊ</option>
                    <option value="Confidential">Confidential / ሚስጥራዊ</option>
                    <option value="Restricted">Restricted / ከፍተኛ ሚስጥር</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('የማቆያ ጊዜ (ዓመት)', 'Retention (Years)', lang)}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={retentionYears}
                    onChange={(e) => setRetentionYears(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('አጭር መግለጫ (አማርኛ)', 'Summary (Amharic)', lang)}
                  </label>
                  <input
                    type="text"
                    value={summaryAm}
                    onChange={(e) => setSummaryAm(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('አጭር መግለጫ (እንግሊዝኛ)', 'Summary (English)', lang)}
                  </label>
                  <input
                    type="text"
                    value={summaryEn}
                    onChange={(e) => setSummaryEn(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('ይዘት (አማርኛ)', 'Body Content (Amharic)', lang)}
                  </label>
                  <textarea
                    rows={4}
                    value={bodyAm}
                    onChange={(e) => setBodyAm(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pickText('ይዘት (እንግሊዝኛ)', 'Body Content (English)', lang)}
                  </label>
                  <textarea
                    rows={4}
                    value={bodyEn}
                    onChange={(e) => setBodyEn(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={onClose} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0">
                  {pickText('ተወው', 'Cancel', lang)}
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-md whitespace-nowrap shrink-0">
                  {submitting ? 'Saving...' : pickText('ለውጦችን አስቀምጥ', 'Save Metadata & Content', lang)}
                </button>
              </div>
            </form>
          )}

          {(modal.type === 'move' || modal.type === 'copy' || modal.type === 'shortcut') && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!folderPath.trim()) {
                  setFormError(pickText('የአቃፊ መንገድ ያስገቡ።', 'Folder path is required.', lang));
                  return;
                }
                setSubmitting(true);
                setFormError(null);
                try {
                  if (modal.type === 'move') await onMove(modal.doc.id, folderPath.trim());
                  else if (modal.type === 'copy') await onCopy(modal.doc.id, folderPath.trim());
                  else await onAddShortcut(modal.doc.id, folderPath.trim());
                  onClose();
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Action failed');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div className="text-slate-500 font-mono-tabular">
                {modal.doc.refNumber} · {pickText(modal.doc.titleAm, modal.doc.titleEn, lang)}
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የመድረሻ አቃፊ', 'Destination Folder Path', lang)}
                </label>
                <input
                  type="text"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md font-mono-tabular"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOLDER_SUGGESTIONS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFolderPath(f)}
                    className={`px-2 py-1 rounded border text-[11px] font-mono-tabular ${
                      folderPath === f
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0">
                  {pickText('ተወው', 'Cancel', lang)}
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-1.5 bg-emerald-800 text-white font-semibold rounded-md whitespace-nowrap shrink-0">
                  {submitting ? 'Applying...' : pickText('አረጋግጥ', 'Confirm', lang)}
                </button>
              </div>
            </form>
          )}

          {modal.type === 'details' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-slate-500">Reference & Version</div>
                  <div className="font-mono-tabular font-semibold">{modal.doc.refNumber} · {modal.doc.version}</div>
                </div>
                <div>
                  <div className="text-slate-500">Classification & Retention</div>
                  <div className="font-medium">{modal.doc.classification} · {modal.doc.retentionYears} yrs</div>
                </div>
                <div>
                  <div className="text-slate-500">Owner</div>
                  <div className="ethiopic-text font-medium">{pickText(modal.doc.ownerNameAm, modal.doc.ownerNameEn, lang)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Department</div>
                  <div className="ethiopic-text">{pickText(modal.doc.departmentAm, modal.doc.departmentEn, lang)}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Folder Path</div>
                  <div className="font-mono-tabular">{modal.doc.folderPath || '/Executive Directives/EFY 2019'}</div>
                </div>
                {modal.doc.shortcutFolders && modal.doc.shortcutFolders.length > 0 && (
                  <div className="col-span-2">
                    <div className="text-slate-500">Shortcuts</div>
                    <div className="font-mono-tabular text-[11px]">{modal.doc.shortcutFolders.join(', ')}</div>
                  </div>
                )}
                {modal.doc.ocrProcessedAtIso && (
                  <div className="col-span-2 p-2.5 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded">
                    <div className="font-semibold text-emerald-900 dark:text-emerald-300">
                      OCR Indexed ({modal.doc.ocrLanguage})
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Source: {modal.doc.ocrSourceFileName}
                    </div>
                  </div>
                )}
                <div className="col-span-2">
                  <div className="text-slate-500">Last Modified</div>
                  <DualDateDisplay iso={modal.doc.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                </div>
              </div>
            </div>
          )}

          {modal.type === 'activity' && (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {docActivity.length === 0 ? (
                <div className="p-6 text-center text-slate-500">No activity recorded for this document yet.</div>
              ) : (
                docActivity.map((a) => (
                  <div key={a.id} className="p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">{a.action}</span>
                      <DualDateDisplay iso={a.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 ethiopic-text">
                      {pickText(a.detailsAm, a.detailsEn, lang)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {pickText(a.actorNameAm, a.actorNameEn, lang)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
