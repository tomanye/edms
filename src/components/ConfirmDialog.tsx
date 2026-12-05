import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { pickText } from '../lib/i18n';
import type { LanguageMode } from '../types/dms';

interface ConfirmDialogProps {
  open: boolean;
  lang: LanguageMode;
  titleEn: string;
  titleAm: string;
  messageEn: string;
  messageAm: string;
  confirmLabelEn?: string;
  confirmLabelAm?: string;
  cancelLabelEn?: string;
  cancelLabelAm?: string;
  variant?: 'danger' | 'warning' | 'primary';
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  lang,
  titleEn,
  titleAm,
  messageEn,
  messageAm,
  confirmLabelEn = 'Confirm',
  confirmLabelAm = 'አረጋግጥ',
  cancelLabelEn = 'Cancel',
  cancelLabelAm = 'ተው',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm();
      onCancel();
    } catch {
      // Parent handles/displays error; keep UX responsive
    } finally {
      setSubmitting(false);
    }
  };

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-red-700 hover:bg-red-800 text-white'
      : variant === 'warning'
        ? 'bg-amber-700 hover:bg-amber-800 text-white'
        : 'bg-emerald-800 hover:bg-emerald-900 text-white';

  const iconBgClass =
    variant === 'danger'
      ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400'
      : variant === 'warning'
        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md shadow-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBgClass}`}>
              {variant === 'danger' ? <Trash2 size={18} /> : <AlertTriangle size={18} />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {pickText(titleAm, titleEn, lang)}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {pickText(messageAm, messageEn, lang)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-3.5 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {pickText(cancelLabelAm, cancelLabelEn, lang)}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap shrink-0 ${confirmBtnClass}`}
          >
            {submitting
              ? pickText('በመፈጸም ላይ...', 'Processing...', lang)
              : pickText(confirmLabelAm, confirmLabelEn, lang)}
          </button>
        </div>
      </div>
    </div>
  );
};
