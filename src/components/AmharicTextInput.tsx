import React, { useState } from 'react';
import { Languages } from 'lucide-react';
import { transliterateLatinToGeez } from '../lib/amharic';
import type { LanguageMode } from '../types/dms';

interface AmharicTextInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  label?: string;
  multiline?: boolean;
  rows?: number;
  lang: LanguageMode;
}

export const AmharicTextInput: React.FC<AmharicTextInputProps> = ({
  value,
  onChange,
  placeholder,
  label,
  multiline = false,
  rows = 4,
  lang,
}) => {
  const [translitActive, setTranslitActive] = useState(true);

  const handleInputChange = (nextVal: string) => {
    if (translitActive) {
      onChange(transliterateLatinToGeez(nextVal));
    } else {
      onChange(nextVal);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {label && (
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {label}
          </label>
        )}
        <button
          type="button"
          onClick={() => setTranslitActive((t) => !t)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
            translitActive
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
          }`}
        >
          <Languages className="w-3.5 h-3.5" />
          <span>
            {lang === 'en'
              ? translitActive
                ? 'Latin → Ge’ez: ON'
                : 'Latin → Ge’ez: OFF'
              : translitActive
              ? 'ላቲን → ግዕዝ፡ በርቷል'
              : 'ላቲን → ግዕዝ፡ ጠፍቷል'}
          </span>
        </button>
      </div>

      {multiline ? (
        <textarea
          rows={rows}
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={placeholder}
          lang="am"
          className="w-full px-3 py-2 text-sm ethiopic-text bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-emerald-700"
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={placeholder}
          lang="am"
          className="w-full px-3 py-2 text-sm ethiopic-text bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-emerald-700"
        />
      )}
    </div>
  );
};
