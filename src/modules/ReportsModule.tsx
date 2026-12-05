import React, { useMemo, useState } from 'react';
import { Download, Printer, FileDown, X, Lock, ShieldCheck } from 'lucide-react';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { EthiopianDatePicker } from '../components/EthiopianDatePicker';
import { WatermarkOverlay } from '../components/WatermarkOverlay';
import { downloadReportPdfHtml, downloadUtf8Csv } from '../lib/exporters';
import { formatDualDate, formatShortEthiopianDate, getEatPartsFromIso } from '../lib/ethiopianCalendar';
import { pickText } from '../lib/i18n';
import { isWatermarkActiveForDoc, resolveWatermarkLines } from '../lib/watermarkHelper';
import type { DmsState, LanguageMode, RolePermissionMatrix, UserAccount } from '../types/dms';

interface ReportsModuleProps {
  state: DmsState;
  subItem: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  activeUser: UserAccount;
  onLogReportExport: (payload: { reportType: string; format: string; watermarked: boolean }) => Promise<void>;
}

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  state,
  subItem,
  lang,
  useEthiopicNumerals,
  rolePerms,
  activeUser,
  onLogReportExport,
}) => {
  const [fromIso, setFromIso] = useState('2026-09-11T00:00:00.000Z');
  const [toIso, setToIso] = useState('2027-09-10T23:59:59.000Z');
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);

  const canExport = Boolean(
    rolePerms.permissions.reportsExport ||
      rolePerms.moduleMatrix.reportsAndAnalytics.manage ||
      rolePerms.roleId === 'super_admin'
  );

  const pdfConf = state.settings.pdfReporting;
  const effectiveReportLang = pdfConf.reportLanguage || lang;
  const watermarkOnReport = isWatermarkActiveForDoc(
    state.settings.watermark,
    'Internal',
    activeUser.roleId,
    'report'
  );

  const formatCal = (iso: string) => {
    if (pdfConf.calendarMode === 'ethiopian') {
      return formatShortEthiopianDate(iso, useEthiopicNumerals);
    }
    if (pdfConf.calendarMode === 'gregorian') {
      return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }
    return formatDualDate(iso, { useEthiopicNumerals });
  };

  const deptMetrics = useMemo(() => {
    return state.departments.map((dept) => ({
      name: pickText(dept.nameAm, dept.nameEn, effectiveReportLang),
      code: dept.code,
      staff: dept.staffCount,
      docs: state.documents.filter((d) => d.departmentEn === dept.nameEn).length + 2,
      slaPct: dept.code === 'CRC' ? 96 : dept.code === 'ODG' ? 98 : dept.code === 'EIS' ? 89 : 92,
    }));
  }, [state.departments, state.documents, effectiveReportLang]);

  const handleExportAuditCsv = () => {
    if (!canExport) return;
    downloadUtf8Csv(
      'MesobDMS_Audit_Report_EC2019',
      ['Timestamp (Ethiopian & Gregorian)', 'Actor (Amharic)', 'Actor (English)', 'Role', 'Action', 'Target', 'Details (Amharic)', 'Details (English)'],
      state.auditLogs.map((a) => [
        formatDualDate(a.timestampIso, { includeTime: true }),
        a.actorNameAm,
        a.actorNameEn,
        a.actorRole,
        a.action,
        a.targetRef,
        a.detailsAm,
        a.detailsEn,
      ])
    );
  };

  const handleExportCorrespondenceCsv = () => {
    if (!canExport) return;
    downloadUtf8Csv(
      'MesobDMS_Correspondence_Report_EC2019',
      ['Ref Number', 'Direction', 'Subject (Amharic)', 'Subject (English)', 'Stage', 'Channel', 'Created (EC/GC)'],
      state.correspondence
        .filter((c) => !c.isTemplate)
        .map((c) => [
          c.refNumber,
          c.direction,
          c.subjectAm,
          c.subjectEn,
          c.stage,
          c.channel,
          formatDualDate(c.createdAtIso),
        ])
    );
  };

  const handlePrintPdf = async () => {
    if (!canExport) return;
    await onLogReportExport({
      reportType: `Analytics Report (${subItem})`,
      format: 'PDF Print',
      watermarked: watermarkOnReport,
    });
    window.print();
  };

  const handleDownloadReportHtml = async () => {
    if (!canExport) return;
    const wmLines = watermarkOnReport
      ? resolveWatermarkLines(state.settings.watermark, {
          doc: {
            refNumber: `RPT-${subItem.toUpperCase()}`,
            classification: 'Internal',
            departmentEn: activeUser.departmentEn,
            departmentAm: activeUser.departmentAm,
          },
          user: activeUser,
          settings: state.settings,
          lang: effectiveReportLang,
        })
      : null;

    const nowIso = new Date().toISOString();
    const eat = getEatPartsFromIso(nowIso);
    const eatTime = `${String(eat.hour).padStart(2, '0')}:${String(eat.minute).padStart(2, '0')} EAT`;

    downloadReportPdfHtml({
      filename: `MesobDMS_Report_${subItem}_${nowIso.slice(0, 10)}`,
      headerTitleAm: pdfConf.headerTitleAm,
      headerTitleEn: pdfConf.headerTitleEn,
      footerTextAm: pdfConf.footerTextAm,
      footerTextEn: pdfConf.footerTextEn,
      dateRangeLabel: `${formatCal(fromIso)} — ${formatCal(toIso)}`,
      exportedBy: `${activeUser.nameEn} (${activeUser.roleId})`,
      exportedAtLabel: `${formatCal(nowIso)} · ${eatTime}`,
      paperSize: pdfConf.paperSize,
      watermarkPrimary: wmLines?.primary,
      watermarkSecondary: wmLines?.secondary,
      watermarkOpacity: state.settings.watermark.opacity,
      watermarkColor: state.settings.watermark.colorHex,
      watermarkRotationDeg: state.settings.watermark.rotationDeg,
      metricsRows: deptMetrics.map((d) => ({ label: d.name, docs: d.docs, slaPct: d.slaPct })),
      sopRows: state.sops
        .filter((s) => !s.isTemplate)
        .map((s) => ({
          code: s.code,
          title: pickText(s.titleAm, s.titleEn, effectiveReportLang),
          complianceRate: s.complianceRate,
        })),
    });

    await onLogReportExport({
      reportType: `Analytics Report (${subItem})`,
      format: 'Printable Report HTML/PDF',
      watermarked: watermarkOnReport,
    });
  };

  return (
    <div className="space-y-6">
      {/* Ethiopian Calendar Date Range Filter & Export Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-end justify-between gap-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 min-w-[280px]">
          <EthiopianDatePicker
            label={pickText('ከቀን (የኢትዮጵያ ቀን መቁጠሪያ)', 'From Date (Ethiopian Calendar)', lang)}
            valueIso={fromIso}
            onChangeIso={setFromIso}
            holidays={state.holidays}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
          />
          <EthiopianDatePicker
            label={pickText('እስከ ቀን (የኢትዮጵያ ቀን መቁጠሪያ)', 'To Date (Ethiopian Calendar)', lang)}
            valueIso={toIso}
            onChangeIso={setToIso}
            holidays={state.holidays}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!canExport ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <Lock className="w-3.5 h-3.5" />
              {pickText('ሪፖርት ለማውጣት ፈቃድ የለዎትም', 'Report export permission required', lang)}
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={subItem === 'audit' ? handleExportAuditCsv : handleExportCorrespondenceCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                <span>{pickText('UTF-8 CSV አውርድ', 'Export UTF-8 CSV', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => setPdfPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{pickText('PDF ሪፖርት አውጣ', 'Export Report PDF', lang)}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Department Productivity & SLA SVG Visualization */}
      {subItem !== 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የዳይሬክቶሬቶች የSLA አፈጻጸም (%)', 'Directorate SLA Compliance (%)', lang)}
            </h2>
            <div className="space-y-3">
              {deptMetrics.map((dm) => (
                <div key={dm.code} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-3">{dm.name}</span>
                    <span className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                      {dm.slaPct}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 rounded-full"
                      style={{ width: `${dm.slaPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የSOP ተገዢነት እና የደብዳቤ ስርጭት ማጠቃለያ', 'SOP Compliance & Channel Breakdown', lang)}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {state.sops
                .filter((s) => !s.isTemplate)
                .map((sop) => (
                  <div key={sop.id} className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-mono-tabular text-slate-500">{sop.code}</div>
                    <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {sop.complianceRate}%
                    </div>
                    <div className="text-[11px] text-slate-500 truncate ethiopic-text">
                      {pickText(sop.titleAm, sop.titleEn, lang)}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}

      {/* Immutable Audit Log Table with Dual Timestamps */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የማይቀየር የኦዲት መዝገብ (Immutable Dual-Timestamp Audit Trail)', 'Immutable Audit Logs (EAT UTC+3)', lang)}
          </h2>
          <span className="text-xs font-mono-tabular text-slate-500">{state.auditLogs.length} events</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">{pickText('ሰዓት እና ቀን (EC/GC)', 'Dual Timestamp', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ተጠቃሚ', 'Actor', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ድርጊት', 'Action', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ዝርዝር', 'Details', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {state.auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <DualDateDisplay iso={log.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {pickText(log.actorNameAm, log.actorNameEn, lang)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-500">
                      {log.actorRole} · {log.ipAddress}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-tabular text-emerald-800 dark:text-emerald-400">
                    {log.action}
                  </td>
                  <td className="py-3 px-3 ethiopic-text text-slate-700 dark:text-slate-300">
                    {pickText(log.detailsAm, log.detailsEn, lang)} ({log.targetRef})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Configurable PDF Report Preview & Export Modal */}
      {pdfPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {pickText('የPDF ሪፖርት ቅድመ-ዕይታ እና ወጪ', 'Configured Report PDF Preview & Export', lang)}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono-tabular">
                  {pdfConf.paperSize} · {pdfConf.calendarMode} · {pdfConf.reportLanguage} · Watermark:{' '}
                  {watermarkOnReport ? 'Active' : 'Bypassed/Off'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadReportHtml()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                  <span>{pickText('ሪፖርት አውርድ (.html)', 'Download Report (.html)', lang)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrintPdf()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{pickText('PDF አትም / አስቀምጥ', 'Print / Save PDF', lang)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPreviewOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 bg-slate-100 dark:bg-slate-950 overflow-y-auto">
              <div className="relative bg-white text-slate-900 border border-slate-200 rounded-md p-8 max-w-3xl mx-auto shadow-sm space-y-6 overflow-hidden">
                <WatermarkOverlay
                  watermark={state.settings.watermark}
                  doc={{
                    refNumber: `RPT-${subItem.toUpperCase()}`,
                    classification: 'Internal',
                    departmentEn: activeUser.departmentEn,
                    departmentAm: activeUser.departmentAm,
                  }}
                  user={activeUser}
                  settings={state.settings}
                  lang={effectiveReportLang}
                  surface="report"
                  pageNumber={1}
                />

                {/* Configured Official Header */}
                <div className="border-b-2 border-emerald-800 pb-4 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    {(effectiveReportLang === 'am' || effectiveReportLang === 'bilingual') && (
                      <div className="text-sm font-bold text-emerald-900 ethiopic-text">
                        {pdfConf.headerTitleAm}
                      </div>
                    )}
                    {(effectiveReportLang === 'en' || effectiveReportLang === 'bilingual') && (
                      <div className="text-sm font-bold text-slate-900">
                        {pdfConf.headerTitleEn}
                      </div>
                    )}
                    <div className="text-[11px] font-mono-tabular text-slate-500">
                      Period: {formatCal(fromIso)} — {formatCal(toIso)}
                    </div>
                  </div>
                  {pdfConf.showOrgLogo && (
                    <div className="w-11 h-11 rounded border border-emerald-800/30 bg-emerald-50 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-6 h-6 text-emerald-800" />
                    </div>
                  )}
                </div>

                {/* Summary KPI Strip */}
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="p-3 border border-slate-200 rounded">
                    <div className="text-slate-500">Controlled Documents</div>
                    <div className="text-lg font-bold font-mono-tabular mt-0.5">{state.documents.length}</div>
                  </div>
                  <div className="p-3 border border-slate-200 rounded">
                    <div className="text-slate-500">Active Correspondence</div>
                    <div className="text-lg font-bold font-mono-tabular mt-0.5">
                      {state.correspondence.filter((c) => !c.isTemplate).length}
                    </div>
                  </div>
                  <div className="p-3 border border-slate-200 rounded">
                    <div className="text-slate-500">Audit Events Logged</div>
                    <div className="text-lg font-bold font-mono-tabular mt-0.5">{state.auditLogs.length}</div>
                  </div>
                </div>

                {/* Directorate SLA Table */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    Directorate SLA Performance & Document Load
                  </h4>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50">
                        <th className="py-2 px-3">Directorate</th>
                        <th className="py-2 px-3">Documents</th>
                        <th className="py-2 px-3">SLA Compliance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {deptMetrics.map((dm) => (
                        <tr key={dm.code}>
                          <td className="py-2 px-3 ethiopic-text">{dm.name}</td>
                          <td className="py-2 px-3 font-mono-tabular">{dm.docs}</td>
                          <td className="py-2 px-3 font-mono-tabular font-semibold">{dm.slaPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Configured Official Footer */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <div className="ethiopic-text">
                    {pickText(pdfConf.footerTextAm, pdfConf.footerTextEn, effectiveReportLang)}
                  </div>
                  <div className="font-mono-tabular">
                    {pdfConf.showTimestamp && `${formatCal(new Date().toISOString())} · `}
                    {pdfConf.showPageNumbers && 'Page 1 of 1'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
