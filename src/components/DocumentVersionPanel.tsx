import React, { useMemo, useState } from 'react';
import {
  History,
  Eye,
  Download,
  GitCompare,
  RotateCcw,
  Info,
  X,
  Plus,
} from 'lucide-react';
import { AmharicTextInput } from './AmharicTextInput';
import { ConfirmDialog } from './ConfirmDialog';
import { DualDateDisplay } from './DualDateDisplay';
import { VersionDiffViewer } from './VersionDiffViewer';
import { downloadWordDocument } from '../lib/exporters';
import { pickText } from '../lib/i18n';
import type {
  AuditLogEntry,
  DmsState,
  DocumentRecord,
  DocumentVersion,
  LanguageMode,
  RolePermissionMatrix,
} from '../types/dms';

interface DocumentVersionPanelProps {
  state: DmsState;
  document?: DocumentRecord | null;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onUploadRevision: (
    docId: string,
    payload: { versionLabelEn: string; versionLabelAm: string; changeSummaryEn: string; changeSummaryAm: string; bodyEn: string; bodyAm: string }
  ) => Promise<void>;
  onRestoreVersion: (docId: string, versionId: string) => Promise<void>;
  onLogDocumentAudit: (docId: string, action: string, detailsEn: string, detailsAm: string) => Promise<void>;
  onSelectDocument?: (docId: string) => void;
}

export const DocumentVersionPanel: React.FC<DocumentVersionPanelProps> = ({
  state,
  document: activeDoc,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onUploadRevision,
  onRestoreVersion,
  onLogDocumentAudit,
  onSelectDocument,
}) => {
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<DocumentVersion | null>(null);
  const [detailsVersion, setDetailsVersion] = useState<DocumentVersion | null>(null);
  const [confirmRestoreVersion, setConfirmRestoreVersion] = useState<DocumentVersion | null>(null);
  const [showNewRevision, setShowNewRevision] = useState(false);

  const [revLabelAm, setRevLabelAm] = useState('');
  const [revLabelEn, setRevLabelEn] = useState('');
  const [revSummaryAm, setRevSummaryAm] = useState('');
  const [revSummaryEn, setRevSummaryEn] = useState('');
  const [revBodyAm, setRevBodyAm] = useState(activeDoc?.bodyAm || '');
  const [revBodyEn, setRevBodyEn] = useState(activeDoc?.bodyEn || '');

  const canManageVersions = rolePerms.moduleMatrix.documentVersionHistory.manage;
  const allowRestoreByPolicy = state.settings.repository.allowVersionRestore;

  const versions = useMemo(() => {
    const list = activeDoc
      ? state.documentVersions.filter((v) => v.documentId === activeDoc.id)
      : state.documentVersions;
    return [...list].sort((a, b) => Date.parse(b.modifiedAtIso) - Date.parse(a.modifiedAtIso));
  }, [state.documentVersions, activeDoc]);

  const docAuditEvents: AuditLogEntry[] = useMemo(() => {
    return state.auditLogs.filter((a) => {
      if (activeDoc) {
        return a.targetRef.includes(activeDoc.refNumber);
      }
      return (
        a.activityCategory === 'Document Access & Modification' ||
        a.activityCategory === 'Version Restoration'
      );
    });
  }, [state.auditLogs, activeDoc]);

  const toggleCompare = (verId: string) => {
    setCompareSelection((prev) => {
      if (prev.includes(verId)) return prev.filter((id) => id !== verId);
      if (prev.length >= 2) return [prev[1], verId];
      return [...prev, verId];
    });
  };

  const comparePair = useMemo(() => {
    if (compareSelection.length !== 2) return null;
    const v1 = versions.find((v) => v.id === compareSelection[0]);
    const v2 = versions.find((v) => v.id === compareSelection[1]);
    if (!v1 || !v2) return null;
    // Order older -> newer
    return Date.parse(v1.modifiedAtIso) <= Date.parse(v2.modifiedAtIso)
      ? { older: v1, newer: v2 }
      : { older: v2, newer: v1 };
  }, [compareSelection, versions]);

  const handleDownloadVersion = async (v: DocumentVersion) => {
    downloadWordDocument({
      filename: `${v.documentId}-${v.versionNumber}`,
      refNumber: `${v.versionNumber} · ${v.versionLabelEn}`,
      titleAm: v.documentNameAm,
      titleEn: v.documentNameEn,
      dateIso: v.modifiedAtIso,
      senderAm: v.modifiedByAm,
      senderEn: v.modifiedByEn,
      recipientAm: 'የእትም መዝገብ',
      recipientEn: 'Version Archive',
      bodyAm: v.bodyAm,
      bodyEn: v.bodyEn,
    });
    await onLogDocumentAudit(
      v.documentId,
      'VERSION_DOWNLOADED',
      `Downloaded historical version ${v.versionNumber} (${v.versionLabelEn})`,
      `የቀድሞ እትም ${v.versionNumber} (${v.versionLabelAm}) ወርዷል`
    );
  };

  const handleViewVersion = async (v: DocumentVersion) => {
    setViewingVersion(v);
    await onLogDocumentAudit(
      v.documentId,
      'VERSION_VIEWED',
      `Viewed historical version ${v.versionNumber}`,
      `የቀድሞ እትም ${v.versionNumber} ታይቷል`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <History className="w-5 h-5 text-emerald-800 dark:text-emerald-400 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeDoc
                ? pickText(`የእትም ታሪክ፡ ${activeDoc.refNumber}`, `Version History: ${activeDoc.refNumber}`, lang)
                : pickText('ሁሉም የሰነድ እትሞች ታሪክ', 'Enterprise Document Version Registry', lang)}
            </h2>
            <p className="text-xs text-slate-500">
              {versions.length} {pickText('እትሞች ተመዝግበዋል · ለማነጻጸር 2 እትሞችን ይምረጡ', 'revisions tracked · select 2 versions to compare', lang)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!activeDoc && onSelectDocument && (
            <select
              onChange={(e) => e.target.value && onSelectDocument(e.target.value)}
              defaultValue=""
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="">{pickText('ሰነድ ይምረጡ...', 'Filter by document...', lang)}</option>
              {state.documents
                .filter((d) => d.status !== 'Trashed')
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.refNumber} — {pickText(d.titleAm, d.titleEn, lang)}
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            disabled={compareSelection.length !== 2}
            onClick={() => setShowCompareModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 disabled:opacity-40 transition-colors"
          >
            <GitCompare className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
            <span>
              {pickText('የተመረጡትን አነጻጽር', 'Compare Selected', lang)} ({compareSelection.length}/2)
            </span>
          </button>

          {activeDoc && canManageVersions && (
            <button
              type="button"
              onClick={() => {
                setRevBodyAm(activeDoc.bodyAm);
                setRevBodyEn(activeDoc.bodyEn);
                setShowNewRevision((s) => !s);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{pickText('አዲስ እትም ጫን', 'Upload Revision', lang)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Upload New Revision Drawer */}
      {showNewRevision && activeDoc && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onUploadRevision(activeDoc.id, {
              versionLabelAm: revLabelAm || 'የተሻሻለ እትም',
              versionLabelEn: revLabelEn || 'Updated Revision',
              changeSummaryAm: revSummaryAm || 'የሰነድ ይዘት ተዘምኗል።',
              changeSummaryEn: revSummaryEn || 'Document content revised.',
              bodyAm: revBodyAm,
              bodyEn: revBodyEn,
            });
            setRevLabelAm('');
            setRevLabelEn('');
            setRevSummaryAm('');
            setRevSummaryEn('');
            setShowNewRevision(false);
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="text-sm font-semibold">{pickText('አዲስ የሰነድ እትም መመዝገቢያ', 'Publish New Document Revision', lang)}</span>
            <button type="button" onClick={() => setShowNewRevision(false)} className="text-xs text-slate-500">
              {pickText('ዝጋ', 'Cancel', lang)}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              value={revLabelAm}
              onChange={(e) => setRevLabelAm(e.target.value)}
              placeholder="የእትም መለያ (አማርኛ) ለምሳሌ፡ የሕግ ማሻሻያ"
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <input
              type="text"
              value={revLabelEn}
              onChange={(e) => setRevLabelEn(e.target.value)}
              placeholder="Version Label (English) e.g. Legal Addendum"
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              value={revSummaryAm}
              onChange={(e) => setRevSummaryAm(e.target.value)}
              placeholder="የለውጡ ማጠቃለያ (አማርኛ)"
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <input
              type="text"
              value={revSummaryEn}
              onChange={(e) => setRevSummaryEn(e.target.value)}
              placeholder="Change Summary (English)"
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('የተሻሻለ ይዘት (አማርኛ)', 'Revised Body (Amharic)', lang)}
              value={revBodyAm}
              onChange={setRevBodyAm}
              multiline
              rows={3}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium mb-1.5">
                {pickText('የተሻሻለ ይዘት (እንግሊዝኛ)', 'Revised Body (English)', lang)}
              </label>
              <textarea
                rows={4}
                value={revBodyEn}
                onChange={(e) => setRevBodyEn(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md">
              {pickText('እትሙን አስቀምጥ', 'Commit Revision', lang)}
            </button>
          </div>
        </form>
      )}

      {/* Chronological Timeline & Audit Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            {pickText('የጊዜ ቅደም ተከተል የእትም ታሪክ', 'Chronological Revision Timeline', lang)}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {versions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {pickText('ምንም የእትም ታሪክ አልተገኘም', 'No version records found.', lang)}
              </div>
            ) : (
              versions.map((v) => {
                const isSelectedForDiff = compareSelection.includes(v.id);
                return (
                  <div key={v.id} className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelectedForDiff}
                          onChange={() => toggleCompare(v.id)}
                          aria-label={`Select ${v.versionNumber} for comparison`}
                          className="mt-1 rounded border-slate-300"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                              {v.versionNumber}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-medium text-emerald-800 dark:text-emerald-400 ethiopic-text">
                              {pickText(v.versionLabelAm, v.versionLabelEn, lang)}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-mono-tabular text-slate-500">{v.fileType}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-mono-tabular text-slate-500">{(v.sizeBytes / 1024).toFixed(0)} KB</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span
                              className={`font-medium ${
                                v.status === 'Current'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : v.status === 'Restored'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {v.status}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                            {pickText(v.documentNameAm, v.documentNameEn, lang)}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 ethiopic-text">
                            {pickText(v.changeSummaryAm, v.changeSummaryEn, lang)}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{pickText(v.modifiedByAm, v.modifiedByEn, lang)}</span>
                            <span aria-hidden="true">·</span>
                            <DualDateDisplay iso={v.modifiedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleViewVersion(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{pickText('ይመልከቱ', 'View', lang)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadVersion(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{pickText('አውርድ', 'Download', lang)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailsVersion(v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                        >
                          <Info className="w-3.5 h-3.5" />
                          <span>{pickText('ዝርዝር', 'Details', lang)}</span>
                        </button>
                        {v.status !== 'Current' && canManageVersions && allowRestoreByPolicy && (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreVersion(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded hover:bg-amber-100"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{pickText('መልስ', 'Restore', lang)}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Document Audit History Side Panel */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            {pickText('የሰነድ ኦዲት እንቅስቃሴ', 'Document Audit History', lang)}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
            {docAuditEvents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {pickText('ምንም የኦዲት መዝገብ የለም', 'No document audit events recorded.', lang)}
              </div>
            ) : (
              docAuditEvents.map((ev) => (
                <div key={ev.id} className="p-3.5 space-y-1 text-xs">
                  <div className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                    {ev.action} · {ev.targetRef}
                  </div>
                  <div className="text-slate-800 dark:text-slate-200 ethiopic-text">
                    {pickText(ev.detailsAm, ev.detailsEn, lang)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {pickText(ev.actorNameAm, ev.actorNameEn, lang)} ·{' '}
                    <DualDateDisplay iso={ev.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Historical Version Viewer Modal */}
      {viewingVersion && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-xs font-mono-tabular text-emerald-800 dark:text-emerald-400">
                  {viewingVersion.versionNumber} · {viewingVersion.fileType} · {viewingVersion.status}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(viewingVersion.documentNameAm, viewingVersion.documentNameEn, lang)}
                </h3>
              </div>
              <button type="button" onClick={() => setViewingVersion(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">አማርኛ (Historical Snapshot)</div>
                <pre className="text-xs ethiopic-text whitespace-pre-wrap font-sans text-slate-800 dark:text-slate-200">
                  {viewingVersion.bodyAm}
                </pre>
              </div>
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">English (Historical Snapshot)</div>
                <pre className="text-xs whitespace-pre-wrap font-sans text-slate-800 dark:text-slate-200">
                  {viewingVersion.bodyEn}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modification Details Modal */}
      {detailsVersion && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-semibold">{pickText('የእትም ዝርዝር መረጃ', 'Revision Technical Details', lang)}</h3>
              <button type="button" onClick={() => setDetailsVersion(null)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-slate-500">Version</dt>
              <dd className="font-mono-tabular font-semibold">{detailsVersion.versionNumber} ({detailsVersion.status})</dd>
              <dt className="text-slate-500">Label</dt>
              <dd className="ethiopic-text">{pickText(detailsVersion.versionLabelAm, detailsVersion.versionLabelEn, lang)}</dd>
              <dt className="text-slate-500">Modified By</dt>
              <dd>{pickText(detailsVersion.modifiedByAm, detailsVersion.modifiedByEn, lang)}</dd>
              <dt className="text-slate-500">Timestamp</dt>
              <dd><DualDateDisplay iso={detailsVersion.modifiedAtIso} includeTime /></dd>
              <dt className="text-slate-500">Checksum</dt>
              <dd className="font-mono-tabular">{detailsVersion.checksum}</dd>
              <dt className="text-slate-500">Size</dt>
              <dd className="font-mono-tabular">{detailsVersion.sizeBytes.toLocaleString()} bytes</dd>
              {detailsVersion.restoredFromVersion && (
                <>
                  <dt className="text-slate-500">Restored From</dt>
                  <dd className="font-mono-tabular text-amber-700">{detailsVersion.restoredFromVersion}</dd>
                </>
              )}
            </dl>
          </div>
        </div>
      )}

      {/* Side-by-Side Version Comparison Modal */}
      {showCompareModal && comparePair && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCompareModal(false);
          }}
        >
          <VersionDiffViewer
            versions={versions}
            document={activeDoc}
            initialLeftId={comparePair.older.id}
            initialRightId={comparePair.newer.id}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
            onClose={() => setShowCompareModal(false)}
          />
        </div>
      )}

      {/* Restore Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(confirmRestoreVersion)}
        lang={lang}
        variant="warning"
        titleAm="እትም ወደ ቀድሞው ይመለስ?"
        titleEn="Confirm Version Restoration"
        messageAm={
          confirmRestoreVersion
            ? `እትም ${confirmRestoreVersion.versionNumber}ን መመለስ የሰነዱን ዋና ይዘት ያዘምናል እንዲሁም በእትም ታሪክ እና በኦዲት መዝገብ ላይ እንደ አዲስ እትም ይመዘገባል።`
            : ''
        }
        messageEn={
          confirmRestoreVersion
            ? `Restoring ${confirmRestoreVersion.versionNumber} (${confirmRestoreVersion.versionLabelEn}) will create a new current revision and record an immutable restoration entry in the version timeline and audit trail.`
            : ''
        }
        confirmLabelAm="አረጋግጥ እና መልስ"
        confirmLabelEn="Confirm Restore"
        cancelLabelAm="ይቅር"
        cancelLabelEn="Cancel"
        onCancel={() => setConfirmRestoreVersion(null)}
        onConfirm={async () => {
          if (confirmRestoreVersion) {
            await onRestoreVersion(confirmRestoreVersion.documentId, confirmRestoreVersion.id);
          }
        }}
      />
    </div>
  );
};
