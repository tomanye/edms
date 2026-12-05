import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  X,
  ExternalLink,
  MailCheck,
  MailWarning,
  RotateCw,
  Send,
  AlertTriangle,
  SlidersHorizontal,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { amharicIncludes } from '../lib/amharic';
import { pickText } from '../lib/i18n';
import type {
  DmsState,
  EmailTemplate,
  LanguageMode,
  MainModule,
  NotificationCategory,
  NotificationPreference,
  RolePermissionMatrix,
} from '../types/dms';

interface NotificationsModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onNavigate: (mod: MainModule, sub: string) => void;
  onMarkRead: (id: string, read: boolean) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onDeleteNotification: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onSimulateNotification: (payload: {
    category: NotificationCategory;
    priority: 'Urgent' | 'High' | 'Normal';
    recipientEmail: string;
    subjectEn: string;
    subjectAm: string;
    simulateFailure: boolean;
  }) => Promise<void>;
  onCreateEmailTemplate: (payload: Partial<EmailTemplate>) => Promise<void>;
  onUpdateEmailTemplate: (id: string, patch: Partial<EmailTemplate>) => Promise<void>;
  onDeleteEmailTemplate: (id: string) => Promise<void>;
  onRetryEmailLog: (id: string) => Promise<void>;
  onDeleteEmailLog: (id: string) => Promise<void>;
  onSavePreferences: (preferences: NotificationPreference[]) => Promise<void>;
}

const CATEGORIES: NotificationCategory[] = [
  'Workflow Tasks',
  'Incoming Correspondence',
  'Document Review and Approval',
  'Deadline Reminders',
  'Overdue Tasks',
  'System Notifications',
];

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onNavigate,
  onMarkRead,
  onDismiss,
  onDeleteNotification,
  onMarkAllRead,
  onSimulateNotification,
  onCreateEmailTemplate,
  onUpdateEmailTemplate,
  onDeleteEmailTemplate,
  onRetryEmailLog,
  onDeleteEmailLog,
  onSavePreferences,
}) => {
  const canConfigure =
    rolePerms.roleId === 'super_admin' ||
    rolePerms.permissions.adminConfigure ||
    rolePerms.moduleMatrix.systemAdministration.manage;

  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [confirmState, setConfirmState] = useState<{
    kind: 'notification' | 'email_log' | 'email_template';
    id: string;
    label: string;
  } | null>(null);

  // Notification Center filters & pagination
  const [catFilter, setCatFilter] = useState<'All' | NotificationCategory>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | 'Urgent' | 'High' | 'Normal'>('All');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'priority'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 5;

  // Email Log filter
  const [logStatusFilter, setLogStatusFilter] = useState<'All' | 'Delivered' | 'Failed' | 'Pending'>('All');

  // Template preview & CRUD state
  const [selectedTplId, setSelectedTplId] = useState<string>(state.emailTemplates[0]?.id || '');
  const [tplFormMode, setTplFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [tplCode, setTplCode] = useState('');
  const [tplCategory, setTplCategory] = useState<NotificationCategory>('Workflow Tasks');
  const [tplTriggerEn, setTplTriggerEn] = useState('');
  const [tplTriggerAm, setTplTriggerAm] = useState('');
  const [tplRecipientRule, setTplRecipientRule] = useState('');
  const [tplSubjectEn, setTplSubjectEn] = useState('');
  const [tplSubjectAm, setTplSubjectAm] = useState('');
  const [tplBodyEn, setTplBodyEn] = useState('');
  const [tplBodyAm, setTplBodyAm] = useState('');

  // Preferences state
  const [prefs, setPrefs] = useState<NotificationPreference[]>(state.notificationPreferences);
  const [prefsSaved, setPrefsSaved] = useState(false);

  useEffect(() => {
    setPrefs(state.notificationPreferences);
  }, [state.notificationPreferences]);

  // Simulator state
  const [simFailure, setSimFailure] = useState(false);
  const [simSubjectEn, setSimSubjectEn] = useState('Urgent Ministerial Workflow Review');
  const [simSubjectAm, setSimSubjectAm] = useState('አስቸኳይ የሚኒስቴር የሥራ ፍሰት ግምገማ');

  const openCreateTpl = () => {
    setTplCode(`TPL-MAIL-${state.emailTemplates.length + 1}`);
    setTplCategory('Workflow Tasks');
    setTplTriggerEn('');
    setTplTriggerAm('');
    setTplRecipientRule('Assigned Officer Email');
    setTplSubjectEn('');
    setTplSubjectAm('');
    setTplBodyEn('Hello {{recipientName}}, regarding {{taskRef}}...');
    setTplBodyAm('ሰላም {{recipientName}}፣ {{taskRef}}ን በተመለከተ...');
    setTplFormMode('create');
  };

  const openEditTpl = (tpl: EmailTemplate) => {
    setTplCode(tpl.code);
    setTplCategory(tpl.category);
    setTplTriggerEn(tpl.triggerEventEn);
    setTplTriggerAm(tpl.triggerEventAm);
    setTplRecipientRule(tpl.recipientRule);
    setTplSubjectEn(tpl.subjectEn);
    setTplSubjectAm(tpl.subjectAm);
    setTplBodyEn(tpl.bodyEn);
    setTplBodyAm(tpl.bodyAm);
    setTplFormMode('edit');
  };

  const renderConfirmDialog = () => (
    <ConfirmDialog
      open={Boolean(confirmState)}
      lang={lang}
      titleEn={
        confirmState?.kind === 'email_template'
          ? 'Delete Email Template'
          : confirmState?.kind === 'email_log'
          ? 'Delete Email Log'
          : 'Delete Notification'
      }
      titleAm={
        confirmState?.kind === 'email_template'
          ? 'የኢሜይል ቅጽ ሰርዝ'
          : confirmState?.kind === 'email_log'
          ? 'የኢሜይል መዝገብ ሰርዝ'
          : 'ማሳወቂያ ሰርዝ'
      }
      messageEn={`Permanently delete "${confirmState?.label || ''}"? This action is recorded in the audit trail.`}
      messageAm={`"${confirmState?.label || ''}"ን በቋሚነት መሰረዝ ይፈልጋሉ? ይህ እርምጃ በኦዲት መዝገብ ውስጥ ይመዘገባል።`}
      confirmLabelEn="Delete"
      confirmLabelAm="ሰርዝ"
      variant="danger"
      onCancel={() => setConfirmState(null)}
      onConfirm={async () => {
        if (!confirmState) return;
        try {
          if (confirmState.kind === 'notification') {
            await onDeleteNotification(confirmState.id);
            setFeedback({ type: 'success', text: pickText('ማሳወቂያው ተሰርዟል።', 'Notification deleted.', lang) });
          } else if (confirmState.kind === 'email_log') {
            await onDeleteEmailLog(confirmState.id);
            setFeedback({ type: 'success', text: pickText('የኢሜይል መዝገብ ተሰርዟል።', 'Email log deleted.', lang) });
          } else {
            await onDeleteEmailTemplate(confirmState.id);
            setTplFormMode('closed');
            setFeedback({ type: 'success', text: pickText('የኢሜይል ቅጽ ተሰርዟል።', 'Email template deleted.', lang) });
          }
        } catch (err) {
          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete operation failed.' });
          throw err;
        }
      }}
    />
  );

  const filteredNotifications = useMemo(() => {
    const priorityRank = { Urgent: 0, High: 1, Normal: 2 };
    const list = state.notifications
      .filter((n) => !n.dismissed)
      .filter((n) => (catFilter === 'All' ? true : n.category === catFilter))
      .filter((n) => (priorityFilter === 'All' ? true : n.priority === priorityFilter))
      .filter((n) => (onlyUnread ? !n.read : true))
      .filter(
        (n) =>
          amharicIncludes(n.subjectAm, searchQuery) ||
          amharicIncludes(n.subjectEn, searchQuery) ||
          amharicIncludes(n.targetRef, searchQuery) ||
          amharicIncludes(n.senderAm, searchQuery)
      );

    return [...list].sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = priorityRank[a.priority] - priorityRank[b.priority];
        if (diff !== 0) return diff;
      }
      return Date.parse(b.timestampIso) - Date.parse(a.timestampIso);
    });
  }, [state.notifications, catFilter, priorityFilter, onlyUnread, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / pageSize));
  const pagedNotifications = filteredNotifications.slice((page - 1) * pageSize, page * pageSize);

  // Email Notification Logs View
  if (subItem === 'email_logs') {
    const logs = state.emailLogs.filter((l) =>
      logStatusFilter === 'All' ? true : l.status === logStatusFilter
    );
    const failedCount = state.emailLogs.filter((l) => l.status === 'Failed').length;
    const deliveredCount = state.emailLogs.filter((l) => l.status === 'Delivered').length;

    return (
      <div className="space-y-5">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500">{pickText('ጠቅላላ የኢሜይል ማሳወቂያዎች', 'Total Email Dispatches', lang)}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{state.emailLogs.length}</div>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500">{pickText('የደረሱ (Delivered)', 'Delivered Successfully', lang)}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {deliveredCount}
            </div>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500">{pickText('ያልተሳኩ (Failed)', 'Failed / Bounced', lang)}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-red-700 dark:text-red-400">
              {failedCount}
            </div>
          </div>
        </div>

        {/* Simulate Delivery Test Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <input
              type="text"
              value={simSubjectAm}
              onChange={(e) => setSimSubjectAm(e.target.value)}
              placeholder="Amharic email subject"
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md flex-1"
            />
            <input
              type="text"
              value={simSubjectEn}
              onChange={(e) => setSimSubjectEn(e.target.value)}
              placeholder="English email subject"
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md flex-1"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={simFailure}
                onChange={(e) => setSimFailure(e.target.checked)}
              />
              <span>{pickText('የSMTP ስህተት አስመስል', 'Simulate SMTP Failure', lang)}</span>
            </label>
          </div>
          <button
            type="button"
            onClick={() =>
              onSimulateNotification({
                category: 'Workflow Tasks',
                priority: simFailure ? 'Urgent' : 'High',
                recipientEmail: 'mekonnen.g@midg.gov.et',
                subjectEn: simSubjectEn,
                subjectAm: simSubjectAm,
                simulateFailure: simFailure,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{pickText('የሙከራ ኢሜይል ላክ', 'Trigger Test Notification', lang)}</span>
          </button>
        </div>

        {/* Logs Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የኢሜይል ማሳወቂያ መዝገብ እና ዳግም መላክ', 'Email Notification Delivery Logs', lang)}
            </h2>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md text-xs">
              {(['All', 'Delivered', 'Failed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLogStatusFilter(st)}
                  className={`px-2.5 py-1 rounded ${
                    logStatusFilter === st
                      ? 'bg-white dark:bg-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">{pickText('ተቀባይ', 'Recipient', lang)}</th>
                  <th className="py-2.5 px-3">{pickText('ርዕስ እና ቅጽ', 'Subject & Template', lang)}</th>
                  <th className="py-2.5 px-3">{pickText('ሰዓት (EC/GC)', 'Sent At', lang)}</th>
                  <th className="py-2.5 px-3">{pickText('ሁኔታ', 'Status', lang)}</th>
                  <th className="py-2.5 px-4 text-right">{pickText('እርምጃ', 'Action', lang)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{log.recipientName}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-500">{log.recipientEmail}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium ethiopic-text text-slate-800 dark:text-slate-200">
                        {pickText(log.subjectAm, log.subjectEn, lang)}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {log.templateCode} · {log.category}
                      </div>
                      {log.errorMessage && (
                        <div className="text-[11px] text-red-700 dark:text-red-400 mt-0.5">{log.errorMessage}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <DualDateDisplay iso={log.sentAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                    </td>
                    <td className="py-3 px-3">
                      {log.status === 'Delivered' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <MailCheck className="w-3.5 h-3.5" /> Delivered
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                          <MailWarning className="w-3.5 h-3.5" /> Failed (Retries: {log.retryCount})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {log.status === 'Failed' && (
                          <button
                            type="button"
                            onClick={() => onRetryEmailLog(log.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded hover:bg-amber-100"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>{pickText('እንደገና ላክ', 'Retry Delivery', lang)}</span>
                          </button>
                        )}
                        {canConfigure && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                kind: 'email_log',
                                id: log.id,
                                label: `${log.recipientEmail} · ${log.subjectEn}`,
                              })
                            }
                            title={pickText('መዝገብ ሰርዝ', 'Delete log entry', lang)}
                            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-400 hover:text-red-700 hover:border-red-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {renderConfirmDialog()}
      </div>
    );
  }

  // Notification Email Templates View
  if (subItem === 'templates') {
    const selectedTpl = state.emailTemplates.find((t) => t.id === selectedTplId) || state.emailTemplates[0];
    return (
      <div className="space-y-4">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {pickText('የኢሜይል ማሳወቂያ ቅጾች', 'Automated Email Notification Templates', lang)}
              </span>
              {canConfigure && (
                <button
                  type="button"
                  onClick={openCreateTpl}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900"
                >
                  <Plus className="w-3 h-3" />
                  <span>{pickText('አዲስ ቅጽ', 'New Template', lang)}</span>
                </button>
              )}
            </div>
            {state.emailTemplates.map((tpl) => (
              <div
                key={tpl.id}
                onClick={() => {
                  setSelectedTplId(tpl.id);
                  setTplFormMode('closed');
                }}
                className={`p-4 cursor-pointer transition-colors ${
                  selectedTpl?.id === tpl.id && tplFormMode !== 'create'
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                    {tpl.code}
                  </span>
                  <span className={tpl.enabled ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                    {tpl.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">{tpl.category}</div>
                <div className="mt-0.5 text-[11px] text-slate-500 ethiopic-text">
                  {pickText(tpl.triggerEventAm, tpl.triggerEventEn, lang)}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            {tplFormMode !== 'closed' ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!tplCode.trim() || !tplSubjectEn.trim()) {
                    setFeedback({
                      type: 'error',
                      text: pickText('የቅጽ ኮድ እና ርዕስ ያስፈልጋል።', 'Template code and English subject are required.', lang),
                    });
                    return;
                  }
                  const payload: Partial<EmailTemplate> = {
                    code: tplCode.trim().toUpperCase(),
                    category: tplCategory,
                    triggerEventEn: tplTriggerEn.trim() || 'Custom Event Trigger',
                    triggerEventAm: (tplTriggerAm || tplTriggerEn).trim() || 'ብጁ ክስተት',
                    recipientRule: tplRecipientRule.trim() || 'Assigned Officer Email',
                    subjectEn: tplSubjectEn.trim(),
                    subjectAm: (tplSubjectAm || tplSubjectEn).trim(),
                    bodyEn: tplBodyEn,
                    bodyAm: tplBodyAm || tplBodyEn,
                  };
                  try {
                    if (tplFormMode === 'create') {
                      await onCreateEmailTemplate(payload);
                      setFeedback({ type: 'success', text: pickText('አዲስ የኢሜይል ቅጽ ተፈጥሯል።', 'Email template created.', lang) });
                    } else if (selectedTpl) {
                      await onUpdateEmailTemplate(selectedTpl.id, payload);
                      setFeedback({ type: 'success', text: pickText('የኢሜይል ቅጽ ተዘምኗል።', 'Email template updated.', lang) });
                    }
                    setTplFormMode('closed');
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save template.' });
                  }
                }}
                className="space-y-3 text-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tplFormMode === 'create'
                      ? pickText('አዲስ የኢሜይል ቅጽ ፍጠር', 'Create Email Notification Template', lang)
                      : pickText('የኢሜይል ቅጽ አርትዕ', `Edit Template · ${selectedTpl?.code || ''}`, lang)}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTplFormMode('closed')}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={tplCode}
                    onChange={(e) => setTplCode(e.target.value)}
                    placeholder="Template Code (e.g. TPL-MAIL-7)"
                    className="px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <select
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value as NotificationCategory)}
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={tplTriggerEn}
                    onChange={(e) => setTplTriggerEn(e.target.value)}
                    placeholder="Trigger Event (English)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={tplTriggerAm}
                    onChange={(e) => setTplTriggerAm(e.target.value)}
                    placeholder="ቀስቃሽ ክስተት (አማርኛ)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                </div>
                <input
                  type="text"
                  value={tplRecipientRule}
                  onChange={(e) => setTplRecipientRule(e.target.value)}
                  placeholder="Recipient Rule (e.g. Assigned Officer + Department Head)"
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={tplSubjectEn}
                    onChange={(e) => setTplSubjectEn(e.target.value)}
                    placeholder="Subject (English)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={tplSubjectAm}
                    onChange={(e) => setTplSubjectAm(e.target.value)}
                    placeholder="ርዕስ (አማርኛ)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <textarea
                    rows={4}
                    value={tplBodyEn}
                    onChange={(e) => setTplBodyEn(e.target.value)}
                    placeholder="Body (English)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <textarea
                    rows={4}
                    value={tplBodyAm}
                    onChange={(e) => setTplBodyAm(e.target.value)}
                    placeholder="መልዕክት (አማርኛ)"
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTplFormMode('closed')}
                    className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {pickText('ተው', 'Cancel', lang)}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-emerald-800 text-white font-semibold rounded hover:bg-emerald-900"
                  >
                    {tplFormMode === 'create'
                      ? pickText('ቅጽ ፍጠር', 'Create Template', lang)
                      : pickText('ለውጦችን አስቀምጥ', 'Save Changes', lang)}
                  </button>
                </div>
              </form>
            ) : selectedTpl ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <div className="text-xs font-mono-tabular text-slate-500">
                      {selectedTpl.code} · {selectedTpl.category}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {pickText('የኢሜይል ርዕስ እና መልዕክት ቅድመ-እይታ', 'Email Subject & Message Preview', lang)}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canConfigure && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditTpl(selectedTpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                        >
                          <Pencil className="w-3 h-3" /> {pickText('አርትዕ', 'Edit', lang)}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              kind: 'email_template',
                              id: selectedTpl.id,
                              label: selectedTpl.code,
                            })
                          }
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-400 hover:text-red-700 hover:border-red-300"
                          title={pickText('ቅጽ ሰርዝ', 'Delete template', lang)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={!canConfigure}
                      onClick={() => onUpdateEmailTemplate(selectedTpl.id, { enabled: !selectedTpl.enabled })}
                      className={`px-3 py-1 text-xs font-semibold rounded border disabled:opacity-50 ${
                        selectedTpl.enabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      {selectedTpl.enabled ? 'Trigger Active' : 'Trigger Paused'}
                    </button>
                  </div>
                </div>

                <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                  <div>
                    <strong>Recipients:</strong> {selectedTpl.recipientRule}
                  </div>
                  <div>
                    <strong>Trigger:</strong> {pickText(selectedTpl.triggerEventAm, selectedTpl.triggerEventEn, lang)}
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg space-y-3 text-xs">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">Subject Preview</div>
                    <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                      {selectedTpl.subjectAm
                        .replace('{{taskRef}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{refNumber}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{docRef}}', 'DOC-2019-001')
                        .replace('{{version}}', 'v3.2')
                        .replace('{{subject}}', 'ዲጂታል ፊርማ')
                        .replace('{{sender}}', 'የገንዘብ ሚኒስቴር')}
                    </div>
                    <div className="mt-0.5 text-slate-700 dark:text-slate-300">
                      {selectedTpl.subjectEn
                        .replace('{{taskRef}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{refNumber}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{docRef}}', 'DOC-2019-001')
                        .replace('{{version}}', 'v3.2')
                        .replace('{{subject}}', 'Digital Signature')
                        .replace('{{sender}}', 'Ministry of Finance')}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <pre className="whitespace-pre-wrap font-sans ethiopic-text text-slate-800 dark:text-slate-200">
                      {selectedTpl.bodyAm
                        .replace('{{recipientName}}', 'ዶ/ር መኮንን ገብረመድኅን')
                        .replace('{{taskRef}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{refNumber}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{docRef}}', 'DOC-2019-001')
                        .replace('{{version}}', 'v3.2')
                        .replace('{{actor}}', 'አቶ በረከት ኃይሉ')
                        .replace('{{dualDueDate}}', 'ኅዳር 28, 2019 ዓ.ም')}
                    </pre>
                    <pre className="whitespace-pre-wrap font-sans text-slate-700 dark:text-slate-300">
                      {selectedTpl.bodyEn
                        .replace('{{recipientName}}', 'Dr. Mekonnen Gebremedhin')
                        .replace('{{taskRef}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{refNumber}}', 'FDRE-MIDG/04/2019/0142')
                        .replace('{{docRef}}', 'DOC-2019-001')
                        .replace('{{version}}', 'v3.2')
                        .replace('{{actor}}', 'Bereket Hailu')
                        .replace('{{dualDueDate}}', 'Hidar 28, 2019 EC (Dec 7, 2026)')}
                    </pre>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500">
                {pickText('ምንም የኢሜይል ቅጽ የለም።', 'No email templates configured.', lang)}
              </div>
            )}
          </div>
        </div>
        {renderConfirmDialog()}
      </div>
    );
  }

  // Notification Preferences View
  if (subItem === 'settings') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-emerald-800" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የግል ማሳወቂያ ምርጫዎች', 'Notification Delivery Preferences', lang)}
            </h2>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onSavePreferences(prefs);
              setPrefsSaved(true);
              setTimeout(() => setPrefsSaved(false), 2500);
            }}
            className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
          >
            {prefsSaved ? pickText('ተቀምጧል ✓', 'Preferences Saved ✓', lang) : pickText('ምርጫዎችን አስቀምጥ', 'Save Preferences', lang)}
          </button>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
              <th className="py-3 px-5">{pickText('የማሳወቂያ ምድብ', 'Category', lang)}</th>
              <th className="py-3 px-4 text-center">{pickText('በመተግበሪያ ውስጥ', 'In-App Bell', lang)}</th>
              <th className="py-3 px-4 text-center">{pickText('ኢሜይል', 'Email Alert', lang)}</th>
              <th className="py-3 px-4 text-center">{pickText('ዕለታዊ ማጠቃለያ (08:00 EAT)', 'Daily Digest (EAT)', lang)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {prefs.map((p, idx) => (
              <tr key={p.category}>
                <td className="py-3.5 px-5 font-medium text-slate-900 dark:text-slate-100">{p.category}</td>
                {(['inApp', 'email', 'dailyDigest'] as const).map((field) => (
                  <td key={field} className="py-3.5 px-4 text-center">
                    <input
                      type="checkbox"
                      checked={p[field]}
                      onChange={(e) => {
                        const copy = [...prefs];
                        copy[idx] = { ...copy[idx], [field]: e.target.checked };
                        setPrefs(copy);
                      }}
                      className="rounded border-slate-300"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Default: Notification Center
  return (
    <div className="space-y-4">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value as 'All' | NotificationCategory);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="All">{pickText('ሁሉም ምድቦች', 'All Categories', lang)}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value as 'All' | 'Urgent' | 'High' | 'Normal');
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="All">{pickText('ሁሉም ቅድሚያዎች', 'All Priorities', lang)}</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Normal">Normal</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'priority')}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="newest">{pickText('በቅርብ ጊዜ', 'Sort: Newest First', lang)}</option>
            <option value="priority">{pickText('በቅድሚያ', 'Sort: Highest Priority', lang)}</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 ml-2">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => {
                setOnlyUnread(e.target.checked);
                setPage(1);
              }}
            />
            <span>{pickText('ያልተነበቡ ብቻ', 'Unread only', lang)}</span>
          </label>
        </div>

        <button
          type="button"
          onClick={onMarkAllRead}
          className="px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded-md hover:bg-emerald-50"
        >
          {pickText('ሁሉንም እንደተነበበ ምልክት አድርግ', 'Mark All Read', lang)}
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
        {pagedNotifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-6 h-6 text-slate-400 mx-auto" />
            <div className="text-sm text-slate-500">
              {pickText('ምንም ማሳወቂያ አልተገኘም', 'No matching notifications.', lang)}
            </div>
          </div>
        ) : (
          pagedNotifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                !n.read ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {n.priority === 'Urgent' && (
                    <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                      <AlertTriangle className="w-3.5 h-3.5" /> Urgent
                    </span>
                  )}
                  {n.priority === 'High' && (
                    <span className="font-semibold text-amber-700 dark:text-amber-400">High</span>
                  )}
                  {n.priority === 'Normal' && <span className="text-slate-500">Normal</span>}
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{n.category}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-mono-tabular text-emerald-800 dark:text-emerald-400">{n.targetRef}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span
                    className={
                      n.emailDeliveryStatus === 'Failed'
                        ? 'text-red-700 dark:text-red-400 font-medium'
                        : 'text-slate-500'
                    }
                  >
                    Email: {n.emailDeliveryStatus}
                  </span>
                </div>

                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(n.subjectAm, n.subjectEn, lang)}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 ethiopic-text">
                  {pickText(n.messageAm, n.messageEn, lang)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {pickText(n.senderAm, n.senderEn, lang)} ·{' '}
                  <DualDateDisplay iso={n.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onMarkRead(n.id, true);
                    onNavigate(n.targetModule, n.targetSubItem);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
                >
                  <span>{pickText('ክፈት', 'Open', lang)}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMarkRead(n.id, !n.read)}
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 hover:border-emerald-700"
                  title={n.read ? 'Mark unread' : 'Mark read'}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(n.id)}
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-500 hover:text-amber-700"
                  title={pickText('ደብቅ (Dismiss)', 'Dismiss', lang)}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      kind: 'notification',
                      id: n.id,
                      label: pickText(n.subjectAm, n.subjectEn, lang),
                    })
                  }
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-400 hover:text-red-700 hover:border-red-300"
                  title={pickText('በቋሚነት ሰርዝ', 'Delete permanently', lang)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {page} of {totalPages} ({filteredNotifications.length} notifications)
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
      {renderConfirmDialog()}
    </div>
  );
};
