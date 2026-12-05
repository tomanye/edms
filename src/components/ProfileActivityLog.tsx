import React, { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  FileText,
  GitBranch,
  History,
  KeyRound,
  Mail,
  RefreshCw,
  Search,
  Settings,
  Shield,
} from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { amharicIncludes } from '../lib/amharic';
import { pickText } from '../lib/i18n';
import type {
  AuditActivityCategory,
  AuditLogEntry,
  LanguageMode,
  UserAccount,
} from '../types/dms';

interface ProfileActivityLogProps {
  auditLogs: AuditLogEntry[];
  activeUser: UserAccount;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
}

const CATEGORY_META: Record<
  AuditActivityCategory,
  {
    icon: React.FC<{ className?: string }>;
    labelEn: string;
    labelAm: string;
    badgeClass: string;
  }
> = {
  Authentication: {
    icon: KeyRound,
    labelEn: 'Sign-Ins & Auth',
    labelAm: 'መግቢያ እና ማረጋገጫ',
    badgeClass:
      'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  'Document Access & Modification': {
    icon: FileText,
    labelEn: 'Documents',
    labelAm: 'ሰነዶች',
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  'Version Restoration': {
    icon: History,
    labelEn: 'Versions',
    labelAm: 'ቅጂዎች',
    badgeClass:
      'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
  'Workflow Assignment & Approval': {
    icon: GitBranch,
    labelEn: 'Workflows',
    labelAm: 'የስራ ሂደቶች',
    badgeClass:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  'Correspondence Forwarding': {
    icon: Mail,
    labelEn: 'Correspondence',
    labelAm: 'ደብዳቤዎች',
    badgeClass:
      'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  },
  'Role & Permission Changes': {
    icon: Shield,
    labelEn: 'Permissions',
    labelAm: 'ፈቃዶች',
    badgeClass:
      'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
  'Active Directory Sync': {
    icon: RefreshCw,
    labelEn: 'Directory Sync',
    labelAm: 'AD ማመሳሰል',
    badgeClass:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  'Administrative Operations': {
    icon: Settings,
    labelEn: 'System & Settings',
    labelAm: 'ስርዓት እና ቅንብሮች',
    badgeClass:
      'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

function sanitizeCsvCell(val: string): string {
  const str = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export const ProfileActivityLog: React.FC<ProfileActivityLogProps> = ({
  auditLogs,
  activeUser,
  lang,
  useEthiopicNumerals,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AuditActivityCategory>('All');
  const [limit, setLimit] = useState(25);

  const userLogs = useMemo(() => {
    return auditLogs.filter(
      (l) =>
        l.actorNameEn === activeUser.nameEn ||
        l.actorNameAm === activeUser.nameAm ||
        l.targetRef === activeUser.username
    );
  }, [auditLogs, activeUser.nameEn, activeUser.nameAm, activeUser.username]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: userLogs.length };
    for (const entry of userLogs) {
      map[entry.activityCategory] = (map[entry.activityCategory] || 0) + 1;
    }
    return map;
  }, [userLogs]);

  const filteredLogs = useMemo(() => {
    return userLogs.filter((l) => {
      if (categoryFilter !== 'All' && l.activityCategory !== categoryFilter) return false;
      if (!search.trim()) return true;
      return (
        amharicIncludes(l.action, search) ||
        amharicIncludes(l.detailsEn, search) ||
        amharicIncludes(l.detailsAm || '', search) ||
        amharicIncludes(l.targetRef, search) ||
        amharicIncludes(l.module, search)
      );
    });
  }, [userLogs, categoryFilter, search]);

  const visibleLogs = filteredLogs.slice(0, limit);

  const handleExportCsv = () => {
    const header = [
      'Timestamp (UTC)',
      'Category',
      'Module',
      'Action',
      'Target Ref',
      'Details (EN)',
      'IP Address',
    ];
    const rows = filteredLogs.map((l) => [
      l.timestampIso,
      l.activityCategory,
      l.module,
      l.action,
      l.targetRef || '',
      l.detailsEn || '',
      l.ipAddress || '',
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `activity-log-${activeUser.username}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Quick Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              key: 'All' as const,
              labelEn: 'Total Actions',
              labelAm: 'ጠቅላላ እንቅስቃሴዎች',
              count: counts.All || 0,
              icon: Activity,
              accent: 'text-slate-900 dark:text-slate-100',
            },
            {
              key: 'Document Access & Modification' as const,
              labelEn: 'Document Changes',
              labelAm: 'የሰነድ ለውጦች',
              count:
                (counts['Document Access & Modification'] || 0) +
                (counts['Version Restoration'] || 0),
              icon: FileText,
              accent: 'text-emerald-800 dark:text-emerald-400',
            },
            {
              key: 'Authentication' as const,
              labelEn: 'Sign-Ins & Credentials',
              labelAm: 'መግቢያ እና ይለፍ ቃል',
              count: counts.Authentication || 0,
              icon: KeyRound,
              accent: 'text-sky-700 dark:text-sky-400',
            },
            {
              key: 'Administrative Operations' as const,
              labelEn: 'Settings & Admin',
              labelAm: 'ቅንብሮች እና አስተዳደር',
              count:
                (counts['Administrative Operations'] || 0) +
                (counts['Role & Permission Changes'] || 0),
              icon: Settings,
              accent: 'text-rose-700 dark:text-rose-400',
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          const active = categoryFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setCategoryFilter(card.key)}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                active
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{pickText(card.labelAm, card.labelEn, lang)}</span>
                <Icon className="w-3.5 h-3.5 opacity-70" />
              </div>
              <div className={`text-xl font-bold font-mono-tabular mt-1 ${card.accent}`}>
                {card.count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Timeline Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {pickText('የቅርብ ጊዜ የእንቅስቃሴ መዝገብ', 'Recent Activity Log', lang)}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {pickText(
                `ከ${userLogs.length} ውስጥ ${filteredLogs.length} እንቅስቃሴዎች ታይተዋል`,
                `Showing ${visibleLogs.length} of ${filteredLogs.length} matching events`,
                lang
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | AuditActivityCategory)}
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="All">
                {pickText('ሁሉም ምድቦች', 'All Categories', lang)} ({counts.All || 0})
              </option>
              {(Object.keys(CATEGORY_META) as AuditActivityCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {pickText(CATEGORY_META[cat].labelAm, CATEGORY_META[cat].labelEn, lang)} (
                  {counts[cat] || 0})
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={pickText('እንቅስቃሴ ፈልግ...', 'Search actions or refs...', lang)}
                className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md w-52"
              />
            </div>

            <button
              type="button"
              disabled={filteredLogs.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {visibleLogs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {pickText(
              'ከማጣሪያዎ ጋር የሚዛመድ እንቅስቃሴ አልተገኘም።',
              'No recorded activity matches the selected category or search.',
              lang
            )}
          </div>
        ) : (
          <div className="p-5">
            <ol className="relative border-l border-slate-200 dark:border-slate-800 ml-3 space-y-5">
              {visibleLogs.map((entry) => {
                const meta =
                  CATEGORY_META[entry.activityCategory] ||
                  CATEGORY_META['Administrative Operations'];
                const Icon = meta.icon;
                return (
                  <li key={entry.id} className="ml-6">
                    <span
                      className={`absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full border ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3" />
                    </span>

                    <div className="bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3.5 space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                            {entry.action}
                          </span>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                          >
                            {pickText(meta.labelAm, meta.labelEn, lang)}
                          </span>
                          {entry.targetRef && (
                            <span className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-400 font-medium">
                              {entry.targetRef}
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          <DualDateDisplay
                            iso={entry.timestampIso}
                            useEthiopicNumerals={useEthiopicNumerals}
                            includeTime
                            compact
                          />
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {pickText(entry.detailsAm || entry.detailsEn, entry.detailsEn, lang)}
                      </p>

                      {(entry.beforeState || entry.afterState) && (
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 pt-0.5">
                          {entry.beforeState && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">
                              From: {entry.beforeState}
                            </span>
                          )}
                          {entry.afterState && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">
                              To: {entry.afterState}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                        <span>{entry.module}</span>
                        {entry.ipAddress && (
                          <span className="font-mono-tabular">IP: {entry.ipAddress}</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {filteredLogs.length > limit && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => setLimit((prev) => prev + 25)}
                  className="px-4 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 text-slate-700 dark:text-slate-200"
                >
                  {pickText(
                    `ተጨማሪ ጫን (${filteredLogs.length - limit} ቀርተዋል)`,
                    `Load More (${filteredLogs.length - limit} remaining)`,
                    lang
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
