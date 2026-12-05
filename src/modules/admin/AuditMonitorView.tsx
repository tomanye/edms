import React, { useMemo, useState } from 'react';
import { Download, Eye, X, ShieldCheck } from 'lucide-react';
import { DualDateDisplay } from '../../components/DualDateDisplay';
import { EthiopianDatePicker } from '../../components/EthiopianDatePicker';
import { amharicIncludes } from '../../lib/amharic';
import { formatDualDate } from '../../lib/ethiopianCalendar';
import { downloadUtf8Csv } from '../../lib/exporters';
import { pickText } from '../../lib/i18n';
import type { AuditActivityCategory, AuditLogEntry, DmsState, LanguageMode } from '../../types/dms';

interface AuditMonitorViewProps {
  state: DmsState;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
}

const ACTIVITY_CATEGORIES: ('All' | AuditActivityCategory)[] = [
  'All',
  'Authentication',
  'Document Access & Modification',
  'Version Restoration',
  'Workflow Assignment & Approval',
  'Correspondence Forwarding',
  'Role & Permission Changes',
  'Active Directory Sync',
  'Administrative Operations',
];

export const AuditMonitorView: React.FC<AuditMonitorViewProps> = ({
  state,
  searchQuery,
  lang,
  useEthiopicNumerals,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | AuditActivityCategory>('All');
  const [moduleFilter, setModuleFilter] = useState<string>('All');
  const [ouFilter, setOuFilter] = useState<string>('All');
  const [fromIso, setFromIso] = useState<string>('2026-09-11T00:00:00.000Z');
  const [toIso, setToIso] = useState<string>('2027-09-10T23:59:59.000Z');
  const [selectedEvent, setSelectedEvent] = useState<AuditLogEntry | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const modules = useMemo(() => ['All', ...Array.from(new Set(state.auditLogs.map((a) => a.module)))], [state.auditLogs]);
  const ous = useMemo(() => ['All', ...Array.from(new Set(state.auditLogs.map((a) => a.organizationalUnit)))], [state.auditLogs]);

  const filteredLogs = useMemo(() => {
    const fromTs = Date.parse(fromIso);
    const toTs = Date.parse(toIso);
    return state.auditLogs
      .filter((a) => (categoryFilter === 'All' ? true : a.activityCategory === categoryFilter))
      .filter((a) => (moduleFilter === 'All' ? true : a.module === moduleFilter))
      .filter((a) => (ouFilter === 'All' ? true : a.organizationalUnit === ouFilter))
      .filter((a) => {
        const ts = Date.parse(a.timestampIso);
        return ts >= fromTs && ts <= toTs;
      })
      .filter(
        (a) =>
          amharicIncludes(a.actorNameAm, searchQuery) ||
          amharicIncludes(a.actorNameEn, searchQuery) ||
          amharicIncludes(a.detailsAm, searchQuery) ||
          amharicIncludes(a.detailsEn, searchQuery) ||
          amharicIncludes(a.targetRef, searchQuery) ||
          amharicIncludes(a.action, searchQuery)
      );
  }, [state.auditLogs, categoryFilter, moduleFilter, ouFilter, fromIso, toIso, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const pagedLogs = filteredLogs.slice((page - 1) * pageSize, page * pageSize);

  const exportCsv = () => {
    downloadUtf8Csv(
      'MesobDMS_Enterprise_Audit_Monitor',
      ['Dual Timestamp (EC/GC)', 'Actor', 'Role', 'OU', 'Module', 'Category', 'Action', 'Target', 'Details'],
      filteredLogs.map((a) => [
        formatDualDate(a.timestampIso, { includeTime: true }),
        a.actorNameEn,
        a.actorRole,
        a.organizationalUnit,
        a.module,
        a.activityCategory,
        a.action,
        a.targetRef,
        a.detailsEn,
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Advanced Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('ማዕከላዊ የኦዲት እና እንቅስቃሴ ክትትል', 'Enterprise Audit Trail & Activity Monitoring', lang)}
            </h2>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{pickText('CSV አውርድ', 'Export CSV', lang)}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as 'All' | AuditActivityCategory);
              setPage(1);
            }}
            className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            {ACTIVITY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? pickText('ሁሉም የድርጊት አይነቶች', 'All Activity Types', lang) : c}
              </option>
            ))}
          </select>

          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            {modules.map((m) => (
              <option key={m} value={m}>
                {m === 'All' ? pickText('ሁሉም ሞጁሎች', 'All Modules', lang) : m}
              </option>
            ))}
          </select>

          <select
            value={ouFilter}
            onChange={(e) => {
              setOuFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            {ous.map((o) => (
              <option key={o} value={o}>
                {o === 'All' ? pickText('ሁሉም OU ክፍሎች', 'All Org Units (OU)', lang) : o}
              </option>
            ))}
          </select>

          <EthiopianDatePicker
            valueIso={fromIso}
            onChangeIso={setFromIso}
            holidays={state.holidays}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
          />
          <EthiopianDatePicker
            valueIso={toIso}
            onChangeIso={setToIso}
            holidays={state.holidays}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
          />
        </div>
      </div>

      {/* Audit Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">{pickText('ቀን እና ሰዓት (EC/GC)', 'Dual Timestamp', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ተጠቃሚ', 'Actor', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ምድብ እና ሞጁል', 'Category & Module', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ድርጊት', 'Action', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ዝርዝር', 'Summary', lang)}</th>
                <th className="py-2.5 px-4 text-right">{pickText('እይታ', 'Inspect', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <DualDateDisplay iso={log.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {pickText(log.actorNameAm, log.actorNameEn, lang)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-500">{log.actorRole}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{log.activityCategory}</div>
                    <div className="text-[11px] text-slate-500">{log.module}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-tabular text-emerald-800 dark:text-emerald-400">
                    {log.action}
                  </td>
                  <td className="py-3 px-3 ethiopic-text max-w-xs truncate">
                    {pickText(log.detailsAm, log.detailsEn, lang)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(log)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                    >
                      <Eye className="w-3.5 h-3.5" /> Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {page} of {totalPages} ({filteredLogs.length} events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Detailed Audit Inspector Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-lg w-full p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-semibold">Audit Event Details</h3>
              <button type="button" onClick={() => setSelectedEvent(null)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-slate-500">Action</dt>
              <dd className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">{selectedEvent.action}</dd>
              <dt className="text-slate-500">Category</dt>
              <dd>{selectedEvent.activityCategory}</dd>
              <dt className="text-slate-500">Actor & IP</dt>
              <dd>{pickText(selectedEvent.actorNameAm, selectedEvent.actorNameEn, lang)} ({selectedEvent.ipAddress})</dd>
              <dt className="text-slate-500">Org Unit</dt>
              <dd className="font-mono-tabular text-[11px]">{selectedEvent.organizationalUnit}</dd>
              <dt className="text-slate-500">Target Ref</dt>
              <dd className="font-mono-tabular">{selectedEvent.targetRef}</dd>
              <dt className="text-slate-500">Timestamp</dt>
              <dd><DualDateDisplay iso={selectedEvent.timestampIso} includeTime /></dd>
              <dt className="text-slate-500 col-span-2 pt-2">Description</dt>
              <dd className="col-span-2 p-2.5 bg-slate-50 dark:bg-slate-800 rounded ethiopic-text">
                {pickText(selectedEvent.detailsAm, selectedEvent.detailsEn, lang)}
              </dd>
              {(selectedEvent.beforeState || selectedEvent.afterState) && (
                <>
                  <dt className="text-slate-500">Before State</dt>
                  <dd className="font-mono-tabular text-red-700 dark:text-red-400">{selectedEvent.beforeState || '—'}</dd>
                  <dt className="text-slate-500">After State</dt>
                  <dd className="font-mono-tabular text-emerald-700 dark:text-emerald-400">{selectedEvent.afterState || '—'}</dd>
                </>
              )}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};
