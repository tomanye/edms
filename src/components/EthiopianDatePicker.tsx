import React, { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  ETHIOPIAN_MONTHS_AM,
  ETHIOPIAN_MONTHS_EN,
  ETHIOPIAN_WEEKDAYS_SHORT_AM,
  ETHIOPIAN_WEEKDAYS_SHORT_EN,
  ethiopianToGregorian,
  ethiopianToIso,
  formatDualDate,
  formatNum,
  getEthiopianMonthDays,
  getWeekdayForEthiopianDate,
  isoToEthiopian,
} from '../lib/ethiopianCalendar';
import type { EthiopianHoliday, LanguageMode } from '../types/dms';

interface EthiopianDatePickerProps {
  valueIso: string;
  onChangeIso: (iso: string) => void;
  holidays: EthiopianHoliday[];
  lang: LanguageMode;
  useEthiopicNumerals?: boolean;
  label?: string;
}

export const EthiopianDatePicker: React.FC<EthiopianDatePickerProps> = ({
  valueIso,
  onChangeIso,
  holidays,
  lang,
  useEthiopicNumerals = false,
  label,
}) => {
  const currentEc = isoToEthiopian(valueIso);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(currentEc.year);
  const [viewMonth, setViewMonth] = useState(currentEc.month);

  const daysInMonth = getEthiopianMonthDays(viewYear, viewMonth);
  const firstWeekday = getWeekdayForEthiopianDate(viewYear, viewMonth, 1);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(13);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 13) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const iso = ethiopianToIso(viewYear, viewMonth, day, 10, 0);
    onChangeIso(iso);
    setOpen(false);
  };

  const weekdays = lang === 'en' ? ETHIOPIAN_WEEKDAYS_SHORT_EN : ETHIOPIAN_WEEKDAYS_SHORT_AM;

  return (
    <div className="relative">
      {label && (
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-700 transition-colors"
      >
        <span className="font-mono-tabular text-slate-800 dark:text-slate-100 truncate">
          {formatDualDate(valueIso, { useEthiopicNumerals })}
        </span>
        <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1.5 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-3">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Previous Ethiopian month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                {ETHIOPIAN_MONTHS_AM[viewMonth - 1]} {formatNum(viewYear, useEthiopicNumerals)} ዓ.ም
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {ETHIOPIAN_MONTHS_EN[viewMonth - 1]} · {viewMonth}/13
              </div>
            </div>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Next Ethiopian month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {weekdays.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const isSelected =
                currentEc.year === viewYear && currentEc.month === viewMonth && currentEc.day === day;
              const holiday = holidays.find((h) => h.ecMonth === viewMonth && h.ecDay === day);
              const gc = ethiopianToGregorian(viewYear, viewMonth, day);

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  title={
                    holiday
                      ? `${holiday.nameAm} (${holiday.nameEn}) — ${gc.year}-${gc.month}-${gc.day}`
                      : `${gc.year}-${String(gc.month).padStart(2, '0')}-${String(gc.day).padStart(2, '0')}`
                  }
                  className={`flex flex-col items-center justify-center py-1 rounded text-xs transition-colors tabular-nums ${
                    isSelected
                      ? 'bg-emerald-800 text-white font-semibold'
                      : holiday
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span>{formatNum(day, useEthiopicNumerals)}</span>
                  <span className={`text-[9px] leading-none ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>
                    {gc.day}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              {holidays.filter((h) => h.ecMonth === viewMonth).length > 0
                ? holidays
                    .filter((h) => h.ecMonth === viewMonth)
                    .map((h) => `${h.ecDay}: ${lang === 'en' ? h.nameEn : h.nameAm}`)
                    .join(' · ')
                : lang === 'en'
                ? '13-month EC ↔ GC sync'
                : '13 ወር የኢትዮጵያ ቀን መቁጠሪያ'}
            </span>
            <button
              type="button"
              onClick={() => {
                const todayEc = isoToEthiopian(new Date().toISOString());
                setViewYear(todayEc.year);
                setViewMonth(todayEc.month);
                handleSelectDay(todayEc.day);
              }}
              className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 ml-2"
            >
              {lang === 'en' ? 'Today' : 'ዛሬ'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
