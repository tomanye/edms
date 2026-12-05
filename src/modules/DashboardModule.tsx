import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  MailPlus,
  CalendarPlus,
  ClipboardCheck,
  Megaphone,
  Activity,
  Plus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay, SlaIndicator } from '../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { pickText, UI_STRINGS } from '../lib/i18n';
import { calculateSlaSummary, formatNum } from '../lib/ethiopianCalendar';
import type { Announcement, DmsState, LanguageMode, MainModule, RolePermissionMatrix } from '../types/dms';

interface DashboardModuleProps {
  state: DmsState;
  subItem: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onNavigate: (mod: MainModule, sub: string) => void;
  onOpenCompose: () => void;
  onAttestSop: (sopId: string) => void;
  onCreateAnnouncement: (payload: Partial<Announcement>) => Promise<void>;
  onUpdateAnnouncement: (id: string, patch: Partial<Announcement>) => Promise<void>;
  onDeleteAnnouncement: (id: string) => Promise<void>;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  state,
  subItem,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onNavigate,
  onOpenCompose,
  onAttestSop,
  onCreateAnnouncement,
  onUpdateAnnouncement,
  onDeleteAnnouncement,
}) => {
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [annFormOpen, setAnnFormOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitleAm, setAnnTitleAm] = useState('');
  const [annTitleEn, setAnnTitleEn] = useState('');
  const [annBodyAm, setAnnBodyAm] = useState('');
  const [annBodyEn, setAnnBodyEn] = useState('');
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);
  const [savingAnn, setSavingAnn] = useState(false);

  const canPublishAnn =
    rolePerms.roleId === 'super_admin' ||
    rolePerms.roleId === 'director_general' ||
    rolePerms.roleId === 'department_head' ||
    rolePerms.permissions.adminConfigure ||
    rolePerms.moduleMatrix.documentManagement.create;
  const canEditAnn =
    rolePerms.roleId === 'super_admin' ||
    rolePerms.roleId === 'director_general' ||
    rolePerms.roleId === 'department_head' ||
    rolePerms.permissions.adminConfigure ||
    rolePerms.moduleMatrix.documentManagement.edit;
  const canDeleteAnn =
    rolePerms.roleId === 'super_admin' ||
    rolePerms.roleId === 'director_general' ||
    rolePerms.permissions.adminConfigure ||
    rolePerms.moduleMatrix.documentManagement.delete;

  const openCreateAnn = () => {
    setEditingAnn(null);
    setAnnTitleAm('');
    setAnnTitleEn('');
    setAnnBodyAm('');
    setAnnBodyEn('');
    setAnnFormOpen(true);
  };

  const openEditAnn = (ann: Announcement) => {
    setEditingAnn(ann);
    setAnnTitleAm(ann.titleAm);
    setAnnTitleEn(ann.titleEn);
    setAnnBodyAm(ann.bodyAm);
    setAnnBodyEn(ann.bodyEn);
    setAnnFormOpen(true);
  };

  const handleSaveAnn = async (e: React.FormEvent) => {
    e.preventDefault();
    const titleEn = (annTitleEn || annTitleAm).trim();
    const bodyEn = (annBodyEn || annBodyAm).trim();
    if (!titleEn || !bodyEn) {
      setFeedback({
        type: 'error',
        text: pickText('የማስታወቂያ ርዕስ እና ይዘት ያስፈልጋል።', 'Announcement title and body are required.', lang),
      });
      return;
    }
    setSavingAnn(true);
    try {
      const payload = {
        titleEn,
        titleAm: (annTitleAm || titleEn).trim(),
        bodyEn,
        bodyAm: (annBodyAm || bodyEn).trim(),
      };
      if (editingAnn) {
        await onUpdateAnnouncement(editingAnn.id, payload);
        setFeedback({ type: 'success', text: pickText('ማስታወቂያው ተዘምኗል።', 'Announcement updated.', lang) });
      } else {
        await onCreateAnnouncement(payload);
        setFeedback({ type: 'success', text: pickText('አዲስ ማስታወቂያ ታትሟል።', 'Announcement published.', lang) });
      }
      setAnnFormOpen(false);
      setEditingAnn(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save announcement.' });
    } finally {
      setSavingAnn(false);
    }
  };

  const pendingWorkflows = state.workflows.filter((w) => w.status === 'Pending' || w.status === 'Escalated');
  const activeLetters = state.correspondence.filter((c) => !c.isTemplate && c.stage !== 'Closed');
  const overdueCount = activeLetters.filter((c) => calculateSlaSummary(c.dueDateIso, state.holidays).overdue).length;
  const avgSopCompliance = Math.round(
    state.sops.filter((s) => !s.isTemplate).reduce((sum, s) => sum + s.complianceRate, 0) /
      Math.max(1, state.sops.filter((s) => !s.isTemplate).length)
  );

  return (
    <div className="space-y-6">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('workflows', 'pending')}
          className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {pickText('ማጽደቅ የሚጠብቁ ሥራዎች', 'My Work Queue', lang)}
          </div>
          <div className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatNum(pendingWorkflows.length, useEthiopicNumerals)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {pickText('ደብዳቤዎች እና የSOP ፍሰቶች', 'Correspondence & SOP approvals', lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('correspondence', 'tracking')}
          className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {pickText('በሂደት ላይ ያሉ ደብዳቤዎች', 'Active Correspondence', lang)}
          </div>
          <div className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatNum(activeLetters.length, useEthiopicNumerals)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {overdueCount > 0
              ? pickText(`${overdueCount} ጊዜው ያለፈበት (SLA)`, `${overdueCount} overdue SLA clock`, lang)
              : pickText('ሁሉም በSLA ጊዜ ውስጥ', 'All within Ethiopian business-day SLA', lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('sop', 'compliance')}
          className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {pickText('አማካይ የSOP ተገዢነት', 'SOP Compliance Rate', lang)}
          </div>
          <div className="mt-2 text-2xl font-display font-bold text-emerald-800 dark:text-emerald-400 tabular-nums">
            {avgSopCompliance}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {pickText('የታተሙ መደበኛ የአሠራር ደንቦች', 'Across published ministerial SOPs', lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('meetings', 'my_meetings')}
          className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {pickText('የተያዙ ስብሰባዎች', 'Scheduled Committee Sessions', lang)}
          </div>
          <div className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatNum(state.meetings.filter((m) => !m.isTemplate && m.status !== 'Closed').length, useEthiopicNumerals)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {pickText('ምልዓተ ጉባኤ እና አጀንዳ ዝግጁ', 'Quorum & bilingual agendas tracked', lang)}
          </div>
        </button>
      </div>

      {/* Quick Actions Strip */}
      {(subItem === 'overview' || subItem === 'quick_actions') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            {pickText('ፈጣን እርምጃዎች', 'Quick Actions', lang)}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={onOpenCompose}
              className="flex items-center gap-3 p-3 text-left rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
            >
              <MailPlus className="w-4 h-4 text-emerald-800 dark:text-emerald-400 shrink-0" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {pickText(UI_STRINGS.newCorrespondence.am, UI_STRINGS.newCorrespondence.en, lang)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('documents', 'all')}
              className="flex items-center gap-3 p-3 text-left rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
            >
              <FilePlus2 className="w-4 h-4 text-emerald-800 dark:text-emerald-400 shrink-0" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {pickText(UI_STRINGS.newDocument.am, UI_STRINGS.newDocument.en, lang)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('meetings', 'calendar')}
              className="flex items-center gap-3 p-3 text-left rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
            >
              <CalendarPlus className="w-4 h-4 text-emerald-800 dark:text-emerald-400 shrink-0" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {pickText('የኢትዮጵያ ቀን መቁጠሪያ', 'Ethiopian Calendar View', lang)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sop', 'library')}
              className="flex items-center gap-3 p-3 text-left rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
            >
              <ClipboardCheck className="w-4 h-4 text-emerald-800 dark:text-emerald-400 shrink-0" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {pickText('የSOP ቤተ-መጽሐፍት ክፈት', 'Open SOP Library', lang)}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Main 2-Column Operational Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Work Queue + SLA Overview (2 columns wide) */}
        <div className="lg:col-span-2 space-y-6">
          {(subItem === 'overview' || subItem === 'sla') && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {subItem === 'sla'
                    ? pickText('የSLA አፈጻጸም እና የቀሩ ቀናት', 'SLA Overview (Ethiopian Business Days)', lang)
                    : pickText('የሥራ ወረፋዬ', 'My Work Queue', lang)}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('workflows', 'pending')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
                >
                  <span>{pickText('ሁሉንም ይመልከቱ', 'View all', lang)}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingWorkflows.map((wf) => (
                  <div key={wf.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                        {pickText(wf.titleAm, wf.titleEn, lang)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono-tabular">{wf.sourceRef}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pickText(wf.requesterAm, wf.requesterEn, lang)}</span>
                        <span aria-hidden="true">·</span>
                        <DualDateDisplay iso={wf.slaDueIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <SlaIndicator dueDateIso={wf.slaDueIso} holidays={state.holidays} lang={lang} />
                      <button
                        type="button"
                        onClick={() => onNavigate('workflows', 'pending')}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-md hover:bg-emerald-800 hover:text-white transition-colors whitespace-nowrap"
                      >
                        {pickText('ክፈት', 'Review', lang)}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* My SOP Compliance */}
          {(subItem === 'overview' || subItem === 'my_sop') && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {pickText('የSOP ተገዢነቴ', 'My SOP Compliance', lang)}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('sop', 'assigned')}
                  className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
                >
                  {pickText('ወደ SOP ማዕከል', 'Open SOP Center', lang)}
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.sops
                  .filter((s) => !s.isTemplate)
                  .map((sop) => (
                    <div key={sop.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                          {pickText(sop.titleAm, sop.titleEn, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono-tabular">{sop.code}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{sop.version}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{sop.complianceRate}% {pickText('ተገዢነት', 'compliant', lang)}</span>
                        </div>
                      </div>
                      <div className="shrink-0">
                        {sop.myAttested ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{pickText('ተረጋግጧል', 'Attested', lang)}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAttestSop(sop.id)}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 transition-colors whitespace-nowrap"
                          >
                            {pickText('ማረጋገጫ ስጥ', 'Attest Now', lang)}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Announcements & Recent Activity */}
        <div className="space-y-6">
          {(subItem === 'overview' || subItem === 'announcements') && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pickText('ማስታወቂያዎች', 'Announcements', lang)}
                  </h2>
                </div>
                {canPublishAnn && (
                  <button
                    type="button"
                    onClick={openCreateAnn}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{pickText('አዲስ', 'Publish', lang)}</span>
                  </button>
                )}
              </div>

              {annFormOpen && (
                <form
                  onSubmit={handleSaveAnn}
                  className="p-3.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {editingAnn
                        ? pickText('ማስታወቂያ አርትዕ', 'Edit Announcement', lang)
                        : pickText('አዲስ ማስታወቂያ አትም', 'Publish Announcement', lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAnnFormOpen(false);
                        setEditingAnn(null);
                      }}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={annTitleEn}
                    onChange={(e) => setAnnTitleEn(e.target.value)}
                    placeholder="Title (English)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={annTitleAm}
                    onChange={(e) => setAnnTitleAm(e.target.value)}
                    placeholder="ርዕስ (አማርኛ)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <textarea
                    rows={2}
                    value={annBodyEn}
                    onChange={(e) => setAnnBodyEn(e.target.value)}
                    placeholder="Announcement details (English)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <textarea
                    rows={2}
                    value={annBodyAm}
                    onChange={(e) => setAnnBodyAm(e.target.value)}
                    placeholder="ዝርዝር መልዕክት (አማርኛ)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAnnFormOpen(false);
                        setEditingAnn(null);
                      }}
                      className="px-2.5 py-1 border border-slate-300 dark:border-slate-600 rounded"
                    >
                      {pickText('ተው', 'Cancel', lang)}
                    </button>
                    <button
                      type="submit"
                      disabled={savingAnn}
                      className="px-3 py-1 font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900 disabled:opacity-50"
                    >
                      {savingAnn
                        ? pickText('በማስቀመጥ ላይ...', 'Saving...', lang)
                        : editingAnn
                        ? pickText('አዘምን', 'Save Changes', lang)
                        : pickText('አትም', 'Publish', lang)}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
                {state.announcements.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    {pickText('ምንም ማስታወቂያ የለም።', 'No announcements published yet.', lang)}
                  </div>
                ) : (
                  state.announcements.map((ann, idx) => (
                    <div key={ann.id} className={idx > 0 ? 'pt-3 space-y-1.5' : 'space-y-1.5'}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                          {pickText(ann.titleAm, ann.titleEn, lang)}
                        </div>
                        {(canEditAnn || canDeleteAnn) && (
                          <div className="flex items-center gap-1 shrink-0">
                            {canEditAnn && (
                              <button
                                type="button"
                                onClick={() => openEditAnn(ann)}
                                title={pickText('አርትዕ', 'Edit announcement', lang)}
                                className="p-1 text-slate-400 hover:text-emerald-700"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteAnn && (
                              <button
                                type="button"
                                onClick={() => setDeleteAnnTarget(ann)}
                                title={pickText('ሰርዝ', 'Delete announcement', lang)}
                                className="p-1 text-slate-400 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 ethiopic-text">
                        {pickText(ann.bodyAm, ann.bodyEn, lang)}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span>{pickText(ann.departmentAm, ann.departmentEn, lang)}</span>
                        <span aria-hidden="true">·</span>
                        <DualDateDisplay iso={ann.publishedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {(subItem === 'overview' || subItem === 'activity') && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {pickText('የቅርብ ጊዜ እንቅስቃሴ (ኦዲት)', 'Recent Activity (Dual Timestamp)', lang)}
                </h2>
              </div>
              <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                {state.auditLogs.slice(0, 5).map((log, idx) => (
                  <div key={log.id} className={idx > 0 ? 'pt-3 space-y-1' : 'space-y-1'}>
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 ethiopic-text">
                      {pickText(log.detailsAm, log.detailsEn, lang)}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{pickText(log.actorNameAm, log.actorNameEn, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{log.targetRef}</span>
                      <span aria-hidden="true">·</span>
                      <DualDateDisplay iso={log.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(deleteAnnTarget)}
        lang={lang}
        titleEn="Delete Announcement"
        titleAm="ማስታወቂያ ሰርዝ"
        messageEn={`Are you sure you want to permanently delete "${deleteAnnTarget?.titleEn || ''}"?`}
        messageAm={`"${deleteAnnTarget?.titleAm || ''}" ማስታወቂያን በቋሚነት መሰረዝ ይፈልጋሉ?`}
        confirmLabelEn="Delete"
        confirmLabelAm="ሰርዝ"
        variant="danger"
        onCancel={() => setDeleteAnnTarget(null)}
        onConfirm={async () => {
          if (!deleteAnnTarget) return;
          try {
            await onDeleteAnnouncement(deleteAnnTarget.id);
            setFeedback({ type: 'success', text: pickText('ማስታወቂያው ተሰርዟል።', 'Announcement deleted.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete announcement.' });
            throw err;
          }
        }}
      />
    </div>
  );
};
