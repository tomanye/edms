import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface StatusFeedback {
  type: 'success' | 'error';
  text: string;
}

interface StatusBannerProps {
  feedback: StatusFeedback | null;
  onDismiss: () => void;
}

export const StatusBanner: React.FC<StatusBannerProps> = ({ feedback, onDismiss }) => {
  if (!feedback) return null;

  const isError = feedback.type === 'error';

  return (
    <div
      className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs font-medium ${
        isError
          ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300'
          : 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300'
      }`}
      role="status"
    >
      <div className="flex items-center gap-2 min-w-0">
        {isError ? (
          <AlertCircle size={15} className="shrink-0" />
        ) : (
          <CheckCircle2 size={15} className="shrink-0" />
        )}
        <span className="truncate">{feedback.text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
        aria-label="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  );
};
