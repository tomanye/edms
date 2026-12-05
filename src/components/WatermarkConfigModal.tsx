import React, { useMemo, useState } from 'react';
import { Check, Droplets, Eye, ShieldCheck, X } from 'lucide-react';
import { WatermarkOverlay } from './WatermarkOverlay';
import { StatusBanner, type StatusFeedback } from './StatusBanner';
import { tLabel as pickText } from '../lib/i18n';
import { resolveWatermarkLines } from '../lib/watermarkHelper';
import type {
  DocumentRecord,
  DocumentWatermarkSettings,
  LanguageMode,
  SystemSettings,
  UserAccount,
  WatermarkPosition,
} from '../types/dms';

interface WatermarkConfigModalProps {
  open: boolean;
  watermark: DocumentWatermarkSettings;
  settings: SystemSettings;
  activeUser: UserAccount;
  sampleDoc?: DocumentRecord | null;
  lang: LanguageMode;
  canEdit: boolean;
  onClose: () => void;
  onSave: (next: DocumentWatermarkSettings) => Promise<void>;
}

const PLACEHOLDER_OPTIONS: {
  key: DocumentWatermarkSettings['includePlaceholders'][number];
  labelEn: string;
  labelAm: string;
  highlight?: boolean;
}[] = [
  { key: 'DocumentStatus', labelEn: 'Document Status', labelAm: 'የሰነድ ሁኔታ', highlight: true },
  { key: 'UserID', labelEn: 'User ID (UID)', labelAm: 'የተጠቃሚ መታወቂያ', highlight: true },
  { key: 'Username', labelEn: 'Username (@handle)', labelAm: 'የተጠቃሚ መለያ' },
  { key: 'DocumentNumber', labelEn: 'Document Ref #', labelAm: 'የሰነድ ቁጥር' },
  { key: 'Version', labelEn: 'Version', labelAm: 'እትም' },
  { key: 'Date', labelEn: 'Dual Date (EC/GC)', labelAm: 'ቀን (ዓ.ም/GC)' },
  { key: 'Time', labelEn: 'Time (EAT)', labelAm: 'ሰዓት (EAT)' },
  { key: 'Department', labelEn: 'Department', labelAm: 'የሥራ ክፍል' },
  { key: 'Organization', labelEn: 'Organization', labelAm: 'ተቋም' },
];

const POSITIONS: { value: WatermarkPosition; label: string }[] = [
  { value: 'diagonal', label: 'Diagonal' },
  { value: 'center', label: 'Center' },
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
];

const COLOR_SWATCHES = ['#065F46', '#1e293b', '#991b1b', '#92400e', '#1e40af', '#475569'];

export const WatermarkConfigModal: React.FC<WatermarkConfigModalProps> = ({
  open,
  watermark,
  settings,
  activeUser,
  sampleDoc,
  lang,
  canEdit,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<DocumentWatermarkSettings>(() => ({
    ...watermark,
    enforceOnPrint: watermark.enforceOnPrint ?? true,
  }));
  const [previewStatus, setPreviewStatus] = useState<DocumentRecord['status']>(
    sampleDoc?.status || 'Active'
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);

  const previewDoc = useMemo(
    () => ({
      refNumber: sampleDoc?.refNumber || `${settings.repository.docRefPrefix}-2019-001`,
      classification: sampleDoc?.classification || ('Confidential' as const),
      status: previewStatus,
      version: sampleDoc?.version || 'v2.0',
      departmentEn: sampleDoc?.departmentEn || activeUser.departmentEn,
      departmentAm: sampleDoc?.departmentAm || activeUser.departmentAm,
    }),
    [sampleDoc, settings.repository.docRefPrefix, previewStatus, activeUser]
  );

  const resolvedPreview = useMemo(
    () =>
      resolveWatermarkLines(draft, {
        doc: previewDoc,
        user: activeUser,
        settings,
        lang,
      }),
    [draft, previewDoc, activeUser, settings, lang]
  );

  if (!open) return null;

  const togglePlaceholder = (key: DocumentWatermarkSettings['includePlaceholders'][number]) => {
    if (!canEdit) return;
    const exists = draft.includePlaceholders.includes(key);
    setDraft({
      ...draft,
      includePlaceholders: exists
        ? draft.includePlaceholders.filter((k) => k !== key)
        : [...draft.includePlaceholders, key],
    });
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    setFeedback(null);
    try {
      await onSave(draft);
      setFeedback({
        type: 'success',
        text: pickText(
          { am: 'የውሃ ምልክት ቅንብር ተቀምጧል።', en: 'Dynamic watermark configuration saved.' },
          lang
        ),
      });
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save watermark settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Dynamic Watermark Configuration"
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-bold text-[var(--color-text-primary)]">
                {pickText(
                  { am: 'ተለዋዋጭ የPDF ውሃ ምልክት አገልግሎት', en: 'Dynamic Watermarking Service' },
                  lang
                )}
              </h3>
              <p className="text-[11px] text-[var(--color-text-secondary)]">
                {pickText(
                  {
                    am: 'በሚወጡ እና በሚታተሙ PDF ሰነዶች ላይ የሰነድ ሁኔታ እና የተጠቃሚ መታወቂያ ያስቀምጡ።',
                    en: 'Overlay live document status, user IDs, and tracking stamps on exported and printed PDFs.',
                  },
                  lang
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--color-surface-muted)] text-[var(--color-text-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Controls */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-xs font-semibold text-[var(--color-text-primary)]">
                    {pickText({ am: 'የውሃ ምልክት አገልግሎትን አንቃ', en: 'Enable Dynamic Watermarking' }, lang)}
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
              </div>

              {/* Mode & Label */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Watermark Mode
                  </label>
                  <select
                    disabled={!canEdit}
                    value={draft.mode}
                    onChange={(e) =>
                      setDraft({ ...draft, mode: e.target.value as DocumentWatermarkSettings['mode'] })
                    }
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="dynamic">Dynamic (User & Status Stamp)</option>
                    <option value="bilingual">Bilingual (Amharic + English + Stamp)</option>
                    <option value="static">Static Label Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Primary Label
                  </label>
                  <select
                    disabled={!canEdit}
                    value={draft.staticText}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        staticText: e.target.value as DocumentWatermarkSettings['staticText'],
                      })
                    }
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="Confidential">Confidential</option>
                    <option value="Internal Use Only">Internal Use Only</option>
                    <option value="Official Copy">Official Copy</option>
                    <option value="Draft">Draft</option>
                    <option value="Custom">Custom Text</option>
                  </select>
                </div>
              </div>

              {draft.staticText === 'Custom' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                      Custom Text (English)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={draft.customTextEn}
                      onChange={(e) => setDraft({ ...draft, customTextEn: e.target.value })}
                      className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                      Custom Text (Amharic)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={draft.customTextAm}
                      onChange={(e) => setDraft({ ...draft, customTextAm: e.target.value })}
                      className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs ethiopic-text text-[var(--color-text-primary)]"
                    />
                  </div>
                </div>
              )}

              {/* Dynamic Placeholders */}
              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-primary)] mb-1.5">
                  Dynamic Overlay Fields
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PLACEHOLDER_OPTIONS.map((opt) => {
                    const active = draft.includePlaceholders.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => togglePlaceholder(opt.key)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                            : 'border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)]'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-emerald-700 text-white'
                              : 'border border-[var(--color-border-subtle)]'
                          }`}
                        >
                          {active && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span className="truncate">{pickText({ am: opt.labelAm, en: opt.labelEn }, lang)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Appearance */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Position
                  </label>
                  <select
                    disabled={!canEdit}
                    value={draft.position}
                    onChange={(e) =>
                      setDraft({ ...draft, position: e.target.value as WatermarkPosition })
                    }
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2 py-1.5 text-xs text-[var(--color-text-primary)]"
                  >
                    {POSITIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Opacity ({Math.round(draft.opacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    disabled={!canEdit}
                    min={0.05}
                    max={0.6}
                    step={0.01}
                    value={draft.opacity}
                    onChange={(e) => setDraft({ ...draft, opacity: Number(e.target.value) })}
                    className="w-full accent-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Rotation ({draft.rotationDeg}°)
                  </label>
                  <input
                    type="range"
                    disabled={!canEdit}
                    min={-75}
                    max={75}
                    step={1}
                    value={draft.rotationDeg}
                    onChange={(e) => setDraft({ ...draft, rotationDeg: Number(e.target.value) })}
                    className="w-full accent-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Size ({draft.fontSizePx}px)
                  </label>
                  <input
                    type="range"
                    disabled={!canEdit}
                    min={12}
                    max={44}
                    step={1}
                    value={draft.fontSizePx}
                    onChange={(e) => setDraft({ ...draft, fontSizePx: Number(e.target.value) })}
                    className="w-full accent-emerald-700"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--color-text-secondary)] mr-1">
                    Ink Color:
                  </span>
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setDraft({ ...draft, colorHex: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-full border-2 ${
                        draft.colorHex.toLowerCase() === hex.toLowerCase()
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent'
                      }`}
                      title={hex}
                    />
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-primary)]">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={draft.repeatTile}
                    onChange={(e) => setDraft({ ...draft, repeatTile: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  Repeat tiled pattern
                </label>
              </div>

              {/* Enforcement Surfaces */}
              <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] p-3">
                <div className="text-[11px] font-semibold text-[var(--color-text-primary)] mb-2">
                  Enforce Watermark On
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[var(--color-text-secondary)]">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={draft.enforceOnPreview}
                      onChange={(e) => setDraft({ ...draft, enforceOnPreview: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    PDF Preview
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={draft.enforceOnDownload}
                      onChange={(e) => setDraft({ ...draft, enforceOnDownload: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    Export / Download
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={draft.enforceOnPrint ?? true}
                      onChange={(e) => setDraft({ ...draft, enforceOnPrint: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    Print PDF
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={draft.enforceOnReportPdf}
                      onChange={(e) => setDraft({ ...draft, enforceOnReportPdf: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    Reports PDF
                  </label>
                </div>
              </div>
            </div>

            {/* Live PDF Sheet Preview */}
            <div className="lg:col-span-5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  Live PDF Sheet Preview
                </span>
                <select
                  value={previewStatus}
                  onChange={(e) => setPreviewStatus(e.target.value as DocumentRecord['status'])}
                  className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2 py-0.5 text-[11px] text-[var(--color-text-primary)]"
                >
                  <option value="Active">Status: Active</option>
                  <option value="In Review">Status: In Review</option>
                  <option value="Archived">Status: Archived</option>
                </select>
              </div>
              <div className="relative h-72 rounded-xl border border-slate-300 bg-white text-slate-900 p-5 overflow-hidden shadow-inner">
                <WatermarkOverlay
                  watermark={draft}
                  doc={previewDoc}
                  user={activeUser}
                  settings={settings}
                  lang={lang}
                  surface="print"
                  forceShow={draft.enabled}
                />
                <div className="border-b-2 border-emerald-800 pb-2 mb-3">
                  <div className="text-[10px] font-bold text-emerald-900 ethiopic-text">
                    {settings.organizationNameAm}
                  </div>
                  <div className="text-[9px] font-semibold text-slate-700">
                    {settings.organizationNameEn}
                  </div>
                </div>
                <div className="text-[10px] font-mono text-slate-500 mb-2">
                  Ref: {previewDoc.refNumber} · Status: {previewDoc.status} · {previewDoc.version}
                </div>
                <div className="space-y-2">
                  <div className="h-2.5 bg-slate-200 rounded w-3/4" />
                  <div className="h-2 bg-slate-100 rounded w-full" />
                  <div className="h-2 bg-slate-100 rounded w-11/12" />
                  <div className="h-2 bg-slate-100 rounded w-5/6" />
                  <div className="h-2 bg-slate-100 rounded w-full mt-3" />
                  <div className="h-2 bg-slate-100 rounded w-4/5" />
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] p-2.5 text-[10px] font-mono-tabular text-[var(--color-text-secondary)] break-words">
                <div className="font-semibold text-[var(--color-text-primary)]">{resolvedPreview.primary}</div>
                {resolvedPreview.secondary && <div className="mt-0.5">{resolvedPreview.secondary}</div>}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--color-text-secondary)]">
            {canEdit
              ? 'Applies immediately to all document previews, exports, and printed PDFs.'
              : 'Read-only view. Administrator permission required to modify watermark policy.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-muted)]"
            >
              Close
            </button>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Watermark Policy'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
