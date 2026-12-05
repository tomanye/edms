import React from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { calculateSlaSummary, formatDualDate, formatShortEthiopianDate } from '../lib/ethiopianCalendar';
import type { EthiopianHoliday, LanguageMode } from '../types/dms';

interface DualDateDisplayProps {
  iso: string;
  useEthiopicNumerals?: boolean;
  includeTime?: boolean;
  compact?: boolean;
  className?: string;
}

export const DualDateDisplay: React.FC<DualDateDisplayProps> = ({
  iso,
  useEthiopicNumerals = false,
  includeTime = false,
  compact = false,
  className = '',
}) => {
  const formatted = compact
    ? formatShortEthiopianDate(iso, useEthiopicNumerals)
    : formatDualDate(iso, { useEthiopicNumerals, includeTime });

  return (
    <span className={`font-mono-tabular text-xs text-slate-600 dark:text-slate-300 ${className}`}>
      {formatted}
    </span>
  );
};

interface SlaIndicatorProps {
  dueDateIso: string;
  holidays: EthiopianHoliday[];
  lang: LanguageMode;
  useEthiopicNumerals?: boolean;
}

export const SlaIndicator: React.FC<SlaIndicatorProps> = ({
  dueDateIso,
  holidays,
  lang,
}) => {
  const sla = calculateSlaSummary(dueDateIso, holidays);

  if (sla.overdue) {
    const days = Math.abs(sla.remainingBusinessDays);
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>
          {lang === 'am'
            ? `ጊዜው አልፏል (${days} ቀን)`
            : lang === 'en'
            ? `Overdue (${days}d)`
            : `ጊዜው አልፏል · Overdue (${days}d)`}
        </span>
      </span>
    );
  }

  if (sla.approaching) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>
          {lang === 'am'
            ? `${sla.remainingBusinessDays} የሥራ ቀን ቀረ`
            : lang === 'en'
            ? `${sla.remainingBusinessDays}d left`
            : `${sla.remainingBusinessDays} ቀን · ${sla.remainingBusinessDays}d left`}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'am'
          ? `${sla.remainingBusinessDays} የሥራ ቀን`
          : lang === 'en'
          ? `${sla.remainingBusinessDays}d SLA`
          : `${sla.remainingBusinessDays} ቀን · ${sla.remainingBusinessDays}d SLA`}
      </span>
    </span>
  );
};
