import React, { useState } from 'react';
import { Clock, Lock, Unlock, X } from 'lucide-react';
import { pickText } from '../lib/i18n';
import type { DocumentRecord, LanguageMode } from '../types/dms';

interface DocumentCheckInModalProps {
  mode: 'checkout' | 'checkin';
  doc: DocumentRecord;
  lang: LanguageMode;
  onClose: () => void;
  onCheckOut: (payload: { reasonEn?: string; durationHours?: number }) => Promise<void>;
  onCheckIn: (payload: {
    commentEn?: string;
    createNewVersion?: boolean;
    versionLabelEn?: string;
    bodyEn?: string;
    bodyAm?: string;
  }) => Promise<void>;
}

export const DocumentCheckInModal: React.FC<DocumentCheckInModalProps> = ({
  mode,
  doc,
  lang,
  onClose,
  onCheckOut,
  onCheckIn,
}) => {
  const [reason, setReason] = useState('');
  const [durationHours, setDurationHours] = useState<string>('4');
  const [comment, setComment] = useState('');
  const [createNewVersion, setCreateNewVersion] = useState(false);
  const [versionLabel, setVersionLabel] = useState('');
  const [bodyEn, setBodyEn] = useState(doc.bodyEn || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCheckOut = mode === 'checkout';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (isCheckOut) {
        await onCheckOut({
          reasonEn: reason.trim() || undefined,
          durationHours: durationHours === 'none' ? undefined : Number(durationHours),
        });
      } else {
        await onCheckIn({
          commentEn: comment.trim() || undefined,
          createNewVersion,
          versionLabelEn: createNewVersion && versionLabel.trim() ? versionLabel.trim() : undefined,
          bodyEn: createNewVersion ? bodyEn : undefined,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isCheckOut ? 'Check Out Document' : 'Check In Document'}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                isCheckOut
                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {isCheckOut ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isCheckOut
                  ? pickText('ሰነድ ቆልፈህ ውሰድ (Check Out)', 'Check Out Document', lang)
                  : pickText('ሰነድ መልሰህ አስገባ (Check In)', 'Check In Document', lang)}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {doc.refNumber} · {pickText(doc.titleAm, doc.titleEn, lang)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {isCheckOut ? (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {pickText(
                  'ሰነዱን ሲቆልፉ ሌሎች ተጠቃሚዎች እስኪመልሱት ድረስ ማርትዕ፣ አዲስ እትም መጫን ወይም ማዛወር አይችሉም።',
                  'Checking out acquires an exclusive edit lock. Other users can still view and comment, but cannot edit, move, upload versions, or delete until you check it back in.',
                  lang
                )}
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {pickText('ራስ-ሰር የቁልፍ ማብቂያ ጊዜ', 'Auto-Expiry Duration', lang)}
                </label>
                <select
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="2">2 hours</option>
                  <option value="4">4 hours (Recommended)</option>
                  <option value="8">8 hours (Workday)</option>
                  <option value="24">24 hours</option>
                  <option value="72">72 hours (3 days)</option>
                  <option value="none">No automatic expiry</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('ምክንያት / ማስታወሻ (አማራጭ)', 'Editing Note / Reason (optional)', lang)}
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={pickText(
                    'ለምሳሌ፡ የሕግ አንቀጽ 4 ማሻሻያ...',
                    'e.g. Updating Section 4 compliance clauses...',
                    lang
                  )}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የማስገቢያ ማስታወሻ', 'Check-In Comment', lang)}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={pickText(
                    'የተደረጉ ለውጦችን በአጭሩ ይግለጹ...',
                    'Summarize changes made during checkout...',
                    lang
                  )}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createNewVersion}
                  onChange={(e) => setCreateNewVersion(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  {pickText(
                    'እንደ አዲስ እትም አስቀምጥ (minor version ይጨምራል)',
                    `Create a new version on check-in (current: ${doc.version})`,
                    lang
                  )}
                </span>
              </label>

              {createNewVersion && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {pickText('የእትም መለያ', 'Version Label', lang)}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={versionLabel}
                      onChange={(e) => setVersionLabel(e.target.value)}
                      placeholder="e.g. Post-Legal Review Draft"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {pickText('የተሻሻለ ይዘት (English)', 'Updated Document Content (English)', lang)}
                    </label>
                    <textarea
                      rows={4}
                      value={bodyEn}
                      onChange={(e) => setBodyEn(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {pickText('ተው', 'Cancel', lang)}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
              isCheckOut
                ? 'bg-amber-700 hover:bg-amber-800'
                : 'bg-emerald-800 hover:bg-emerald-900'
            }`}
          >
            {isCheckOut ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>
              {submitting
                ? pickText('በማስኬድ ላይ...', 'Processing...', lang)
                : isCheckOut
                ? pickText('ቆልፈህ ውሰድ', 'Check Out & Lock', lang)
                : pickText('መልሰህ አስገባ', 'Check In & Release Lock', lang)}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
