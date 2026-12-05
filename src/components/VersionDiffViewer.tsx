import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, GitCompare, X } from 'lucide-react';
import { pickText } from '../lib/i18n';
import { DualDateDisplay } from './DualDateDisplay';
import type { DocumentRecord, DocumentVersion, LanguageMode } from '../types/dms';

interface VersionDiffViewerProps {
  versions: DocumentVersion[];
  document?: DocumentRecord | null;
  initialLeftId?: string;
  initialRightId?: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onClose?: () => void;
  embedded?: boolean;
}

interface DiffToken {
  type: 'same' | 'added' | 'removed';
  text: string;
}

interface SideBySideRow {
  kind: 'same' | 'added' | 'removed' | 'modified';
  leftLine?: number;
  rightLine?: number;
  leftText: string;
  rightText: string;
  leftTokens?: DiffToken[];
  rightTokens?: DiffToken[];
}

function lcsDiff<T>(a: T[], b: T[]): Array<{ type: 'same' | 'removed' | 'added'; value: T }> {
  const m = a.length;
  const n = b.length;
  // Cap DP matrix for extremely large inputs to keep rendering snappy
  if (m * n > 250_000) {
    const out: Array<{ type: 'same' | 'removed' | 'added'; value: T }> = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ type: 'same', value: a[i] });
      } else {
        if (i < m) out.push({ type: 'removed', value: a[i] });
        if (i < n) out.push({ type: 'added', value: b[i] });
      }
    }
    return out;
  }

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops: Array<{ type: 'same' | 'removed' | 'added'; value: T }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ type: 'same', value: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'removed', value: a[i] });
      i += 1;
    } else {
      ops.push({ type: 'added', value: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: 'removed', value: a[i] });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: 'added', value: b[j] });
    j += 1;
  }
  return ops;
}

function diffWords(oldLine: string, newLine: string): { leftTokens: DiffToken[]; rightTokens: DiffToken[] } {
  const oldWords = oldLine.split(/(\s+)/);
  const newWords = newLine.split(/(\s+)/);
  const ops = lcsDiff(oldWords, newWords);
  const leftTokens: DiffToken[] = [];
  const rightTokens: DiffToken[] = [];

  for (const op of ops) {
    if (op.type === 'same') {
      leftTokens.push({ type: 'same', text: op.value });
      rightTokens.push({ type: 'same', text: op.value });
    } else if (op.type === 'removed') {
      leftTokens.push({ type: 'removed', text: op.value });
    } else {
      rightTokens.push({ type: 'added', text: op.value });
    }
  }
  return { leftTokens, rightTokens };
}

function buildSideBySideRows(oldText: string, newText: string): SideBySideRow[] {
  const oldLines = (oldText || '').replace(/\r\n/g, '\n').split('\n');
  const newLines = (newText || '').replace(/\r\n/g, '\n').split('\n');
  const ops = lcsDiff(oldLines, newLines);

  const rows: SideBySideRow[] = [];
  let leftNum = 1;
  let rightNum = 1;
  let idx = 0;

  while (idx < ops.length) {
    const current = ops[idx];
    if (current.type === 'same') {
      rows.push({
        kind: 'same',
        leftLine: leftNum++,
        rightLine: rightNum++,
        leftText: current.value,
        rightText: current.value,
      });
      idx += 1;
      continue;
    }

    // Collect consecutive removed/added block to pair them cleanly side-by-side
    const removedBlock: string[] = [];
    const addedBlock: string[] = [];
    while (idx < ops.length && ops[idx].type !== 'same') {
      if (ops[idx].type === 'removed') removedBlock.push(ops[idx].value);
      else addedBlock.push(ops[idx].value);
      idx += 1;
    }

    const pairCount = Math.max(removedBlock.length, addedBlock.length);
    for (let k = 0; k < pairCount; k += 1) {
      const hasLeft = k < removedBlock.length;
      const hasRight = k < addedBlock.length;
      if (hasLeft && hasRight) {
        const { leftTokens, rightTokens } = diffWords(removedBlock[k], addedBlock[k]);
        rows.push({
          kind: 'modified',
          leftLine: leftNum++,
          rightLine: rightNum++,
          leftText: removedBlock[k],
          rightText: addedBlock[k],
          leftTokens,
          rightTokens,
        });
      } else if (hasLeft) {
        rows.push({
          kind: 'removed',
          leftLine: leftNum++,
          leftText: removedBlock[k],
          rightText: '',
        });
      } else if (hasRight) {
        rows.push({
          kind: 'added',
          rightLine: rightNum++,
          leftText: '',
          rightText: addedBlock[k],
        });
      }
    }
  }
  return rows;
}

export const VersionDiffViewer: React.FC<VersionDiffViewerProps> = ({
  versions,
  document: doc,
  initialLeftId,
  initialRightId,
  lang,
  useEthiopicNumerals,
  onClose,
  embedded = false,
}) => {
  // Include a live snapshot option if the current document has text differing or fewer than 2 saved revisions
  const sortedVersions = useMemo(() => {
    const list = [...versions].sort((a, b) => Date.parse(b.modifiedAtIso) - Date.parse(a.modifiedAtIso));
    if (doc && list.length === 1) {
      const only = list[0];
      const differs = only.bodyEn !== doc.bodyEn || only.bodyAm !== doc.bodyAm;
      if (differs) {
        list.unshift({
          id: '__live__',
          documentId: doc.id,
          versionNumber: `${doc.version} (Live)`,
          versionLabelEn: 'Current Working Copy',
          versionLabelAm: 'ወቅታዊ ቅጂ',
          documentNameEn: doc.titleEn,
          documentNameAm: doc.titleAm,
          fileType: 'PDF',
          modifiedByEn: doc.ownerNameEn,
          modifiedByAm: doc.ownerNameAm,
          modifiedAtIso: doc.updatedAtIso,
          changeSummaryEn: 'Current saved document content',
          changeSummaryAm: 'የሰነዱ ወቅታዊ ይዘት',
          sizeBytes: doc.sizeBytes,
          status: 'Current',
          bodyEn: doc.bodyEn,
          bodyAm: doc.bodyAm,
          checksum: 'live',
        });
      }
    }
    return list;
  }, [versions, doc]);

  const [leftId, setLeftId] = useState<string>(
    initialLeftId || sortedVersions[1]?.id || sortedVersions[0]?.id || '',
  );
  const [rightId, setRightId] = useState<string>(
    initialRightId || sortedVersions[0]?.id || '',
  );
  const [textLang, setTextLang] = useState<'en' | 'am' | 'both'>(lang === 'am' ? 'am' : 'en');
  const [onlyChanges, setOnlyChanges] = useState(false);

  useEffect(() => {
    if (initialLeftId && sortedVersions.some((v) => v.id === initialLeftId)) {
      setLeftId(initialLeftId);
    } else if (!sortedVersions.some((v) => v.id === leftId)) {
      setLeftId(sortedVersions[1]?.id || sortedVersions[0]?.id || '');
    }
    if (initialRightId && sortedVersions.some((v) => v.id === initialRightId)) {
      setRightId(initialRightId);
    } else if (!sortedVersions.some((v) => v.id === rightId)) {
      setRightId(sortedVersions[0]?.id || '');
    }
  }, [sortedVersions, initialLeftId, initialRightId, leftId, rightId]);

  const leftVer = sortedVersions.find((v) => v.id === leftId) || null;
  const rightVer = sortedVersions.find((v) => v.id === rightId) || null;

  const enRows = useMemo(
    () => (leftVer && rightVer ? buildSideBySideRows(leftVer.bodyEn, rightVer.bodyEn) : []),
    [leftVer, rightVer],
  );
  const amRows = useMemo(
    () => (leftVer && rightVer ? buildSideBySideRows(leftVer.bodyAm, rightVer.bodyAm) : []),
    [leftVer, rightVer],
  );

  const stats = useMemo(() => {
    const active = textLang === 'am' ? amRows : textLang === 'en' ? enRows : [...enRows, ...amRows];
    return active.reduce(
      (acc, r) => {
        if (r.kind === 'added') acc.added += 1;
        else if (r.kind === 'removed') acc.removed += 1;
        else if (r.kind === 'modified') acc.modified += 1;
        else acc.same += 1;
        return acc;
      },
      { added: 0, removed: 0, modified: 0, same: 0 },
    );
  }, [enRows, amRows, textLang]);

  const renderDiffTable = (rows: SideBySideRow[], label: string, isAmharic: boolean) => {
    const visible = onlyChanges ? rows.filter((r) => r.kind !== 'same') : rows;
    return (
      <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
        <div className="px-3 py-2 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <span>{label}</span>
          <div className="hidden sm:grid grid-cols-2 gap-4 text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
            <span>{leftVer?.versionNumber}</span>
            <span>{rightVer?.versionNumber}</span>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {pickText(
              'በተመረጡት ሁለት እትሞች መካከል ምንም የጽሑፍ ልዩነት የለም።',
              'No differences detected between the two selected revisions.',
              lang,
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className={`min-w-[600px] divide-y divide-slate-100 dark:divide-slate-800 text-xs ${isAmharic ? 'ethiopic-text' : ''}`}>
              {/* Column Subheader */}
              <div className="grid grid-cols-2 bg-slate-50 dark:bg-slate-900/70 text-[10px] font-mono-tabular text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <div className="px-3 py-1.5 border-r border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {pickText('መሠረታዊ (ግራ)', 'Base (Left)', lang)}: {leftVer?.versionNumber}
                  </span>
                  <span className="truncate max-w-[160px]">
                    {leftVer ? pickText(leftVer.versionLabelAm, leftVer.versionLabelEn, lang) : ''}
                  </span>
                </div>
                <div className="px-3 py-1.5 flex items-center justify-between">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-400">
                    {pickText('ንጽጽር (ቀኝ)', 'Target (Right)', lang)}: {rightVer?.versionNumber}
                  </span>
                  <span className="truncate max-w-[160px]">
                    {rightVer ? pickText(rightVer.versionLabelAm, rightVer.versionLabelEn, lang) : ''}
                  </span>
                </div>
              </div>

              {visible.map((row, idx) => (
                <div key={idx} className="grid grid-cols-2 items-stretch">
                  {/* Left Side */}
                  <div
                    className={`flex border-r border-slate-200 dark:border-slate-800 ${
                      row.kind === 'removed'
                        ? 'bg-rose-50/90 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200'
                        : row.kind === 'modified'
                          ? 'bg-rose-50/50 dark:bg-rose-950/20 text-slate-900 dark:text-slate-100'
                          : row.kind === 'added'
                            ? 'bg-slate-50 dark:bg-slate-900/40 text-slate-300'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-9 shrink-0 select-none text-right pr-2 py-1.5 font-mono-tabular text-[10px] text-slate-400 border-r border-slate-200/70 dark:border-slate-800">
                      {row.leftLine ?? ''}
                    </span>
                    <span className="w-5 shrink-0 select-none text-center py-1.5 font-mono-tabular text-[11px] font-bold">
                      {row.kind === 'removed' || row.kind === 'modified' ? '−' : ''}
                    </span>
                    <div className="flex-1 px-2 py-1.5 whitespace-pre-wrap break-words leading-relaxed">
                      {row.leftTokens
                        ? row.leftTokens.map((t, ti) =>
                            t.type === 'removed' ? (
                              <mark
                                key={ti}
                                className="bg-rose-200 dark:bg-rose-900/70 text-rose-950 dark:text-rose-100 rounded-xs px-0.5 line-through"
                              >
                                {t.text}
                              </mark>
                            ) : (
                              <React.Fragment key={ti}>{t.text}</React.Fragment>
                            ),
                          )
                        : row.leftText || '\u00A0'}
                    </div>
                  </div>

                  {/* Right Side */}
                  <div
                    className={`flex ${
                      row.kind === 'added'
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                        : row.kind === 'modified'
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-slate-100'
                          : row.kind === 'removed'
                            ? 'bg-slate-50 dark:bg-slate-900/40 text-slate-300'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-9 shrink-0 select-none text-right pr-2 py-1.5 font-mono-tabular text-[10px] text-slate-400 border-r border-slate-200/70 dark:border-slate-800">
                      {row.rightLine ?? ''}
                    </span>
                    <span className="w-5 shrink-0 select-none text-center py-1.5 font-mono-tabular text-[11px] font-bold">
                      {row.kind === 'added' || row.kind === 'modified' ? '+' : ''}
                    </span>
                    <div className="flex-1 px-2 py-1.5 whitespace-pre-wrap break-words leading-relaxed">
                      {row.rightTokens
                        ? row.rightTokens.map((t, ti) =>
                            t.type === 'added' ? (
                              <mark
                                key={ti}
                                className="bg-emerald-200 dark:bg-emerald-900/70 text-emerald-950 dark:text-emerald-100 rounded-xs px-0.5"
                              >
                                {t.text}
                              </mark>
                            ) : (
                              <React.Fragment key={ti}>{t.text}</React.Fragment>
                            ),
                          )
                        : row.rightText || '\u00A0'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (sortedVersions.length < 2) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-6 text-center space-y-2">
        <GitCompare className="w-7 h-7 text-slate-400 mx-auto" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          {pickText('ለማነጻጸር ቢያንስ 2 እትሞች ያስፈልጋሉ', 'At least 2 revisions are required to compare', lang)}
        </p>
        <p className="text-xs text-slate-500">
          {pickText(
            'ከ"የእትም ታሪክ" ውስጥ አዲስ እትም ይጫኑ እና ልዩነቱን ጎን ለጎን ይመልከቱ።',
            'Upload a new revision from Version History to view side-by-side changes.',
            lang,
          )}
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-2 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md"
          >
            {pickText('ዝጋ', 'Close', lang)}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`bg-white dark:bg-slate-900 flex flex-col overflow-hidden ${
        embedded ? 'rounded-lg border border-slate-200 dark:border-slate-800' : 'rounded-lg border border-slate-200 dark:border-slate-700 max-w-6xl w-full max-h-[88vh] shadow-2xl'
      }`}
    >
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <GitCompare className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የሰነድ እትሞች ጎን-ለጎን ንጽጽር', 'Compare Document Versions (Side-by-Side)', lang)}
              {doc ? ` · ${doc.refNumber}` : ''}
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular mt-0.5">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">+{stats.added} {pickText('ተጨመረ', 'added', lang)}</span>
              <span className="text-rose-700 dark:text-rose-400 font-semibold">−{stats.removed} {pickText('ተወገደ', 'removed', lang)}</span>
              <span className="text-amber-700 dark:text-amber-400 font-semibold">~{stats.modified} {pickText('ተቀየረ', 'modified', lang)}</span>
              <span className="text-slate-500">{stats.same} {pickText('ያልተቀየረ', 'unchanged', lang)}</span>
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diff viewer"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Revision Pickers & Filter Bar */}
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-end justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500 mb-1">
              {pickText('መሠረታዊ እትም (ግራ)', 'Base Revision (Left)', lang)}
            </label>
            <select
              value={leftId}
              onChange={(e) => setLeftId(e.target.value)}
              className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md font-mono-tabular text-xs"
            >
              {sortedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.versionNumber} — {pickText(v.versionLabelAm, v.versionLabelEn, lang)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              const prevLeft = leftId;
              setLeftId(rightId);
              setRightId(prevLeft);
            }}
            title={pickText('ቦታ ቀያይር', 'Swap left and right revisions', lang)}
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 hover:border-emerald-700 text-slate-600 dark:text-slate-300"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <div>
            <label className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500 mb-1">
              {pickText('የንጽጽር እትም (ቀኝ)', 'Target Revision (Right)', lang)}
            </label>
            <select
              value={rightId}
              onChange={(e) => setRightId(e.target.value)}
              className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md font-mono-tabular text-xs"
            >
              {sortedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.versionNumber} — {pickText(v.versionLabelAm, v.versionLabelEn, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[11px]">
            {(['en', 'am', 'both'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTextLang(mode)}
                className={`px-2 py-1 rounded font-medium ${
                  textLang === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode === 'en' ? 'English' : mode === 'am' ? 'አማርኛ' : pickText('ሁለቱም', 'Both', lang)}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyChanges}
              onChange={(e) => setOnlyChanges(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700"
            />
            <span>{pickText('ልዩነቶችን ብቻ አሳይ', 'Changes only', lang)}</span>
          </label>
        </div>
      </div>

      {/* Metadata Comparison Strip */}
      {leftVer && rightVer && (
        <div className="px-5 py-2.5 bg-slate-50/60 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-600 dark:text-slate-300">
          <div className="space-y-0.5">
            <div className="font-medium text-slate-800 dark:text-slate-100">
              {leftVer.versionNumber} · {pickText(leftVer.modifiedByAm, leftVer.modifiedByEn, lang)}
            </div>
            <div className="text-slate-500">
              <DualDateDisplay iso={leftVer.modifiedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime /> ·{' '}
              <span className="font-mono-tabular">{(leftVer.sizeBytes / 1024).toFixed(1)} KB</span>
            </div>
            <div className="ethiopic-text text-slate-600 dark:text-slate-400">
              {pickText(leftVer.changeSummaryAm, leftVer.changeSummaryEn, lang)}
            </div>
          </div>
          <div className="space-y-0.5 sm:border-l sm:border-slate-200 sm:dark:border-slate-700 sm:pl-3">
            <div className="font-medium text-emerald-900 dark:text-emerald-300">
              {rightVer.versionNumber} · {pickText(rightVer.modifiedByAm, rightVer.modifiedByEn, lang)}
            </div>
            <div className="text-slate-500">
              <DualDateDisplay iso={rightVer.modifiedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime /> ·{' '}
              <span className="font-mono-tabular">{(rightVer.sizeBytes / 1024).toFixed(1)} KB</span>
            </div>
            <div className="ethiopic-text text-slate-600 dark:text-slate-400">
              {pickText(rightVer.changeSummaryAm, rightVer.changeSummaryEn, lang)}
            </div>
          </div>
        </div>
      )}

      {/* Diff Tables */}
      <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
        {(textLang === 'en' || textLang === 'both') &&
          renderDiffTable(enRows, 'English Revision Diff', false)}
        {(textLang === 'am' || textLang === 'both') &&
          renderDiffTable(amRows, 'አማርኛ የእትም ንጽጽር (Amharic Diff)', true)}
      </div>
    </div>
  );
};
