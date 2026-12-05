import React, { useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Forward,
  Pencil,
  PlusCircle,
  User,
  XCircle,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import { DualDateDisplay } from './DualDateDisplay';
import type {
  AuditLogEntry,
  LanguageMode,
  WorkflowHistoryEntry,
  WorkflowTask,
} from '../types/dms';

interface WorkflowAuditTimelineProps {
  workflow: WorkflowTask;
  auditLogs: AuditLogEntry[];
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
}

const STATUS_BADGE_CLASS: Record<WorkflowTask['status'], string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  Delegated: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  Escalated: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
};

function getActionMeta(action: WorkflowHistoryEntry['action'], lang: LanguageMode) {
  switch (action) {
    case 'CREATED':
      return {
        label: pickText('ተግባር ተፈጠረ', 'Task Created', lang),
        icon: PlusCircle,
        dotClass: 'bg-emerald-600 text-white ring-emerald-100 dark:ring-emerald-950',
      };
    case 'APPROVED':
      return {
        label: pickText('ጸድቋል', 'Approved', lang),
        icon: CheckCircle2,
        dotClass: 'bg-emerald-700 text-white ring-emerald-100 dark:ring-emerald-950',
      };
    case 'REJECTED':
      return {
        label: pickText('ውድቅ ተደርጓል', 'Rejected', lang),
        icon: XCircle,
        dotClass: 'bg-rose-600 text-white ring-rose-100 dark:ring-rose-950',
      };
    case 'DELEGATED':
      return {
        label: pickText('ተላልፏል (Delegated)', 'Delegated', lang),
        icon: Forward,
        dotClass: 'bg-sky-600 text-white ring-sky-100 dark:ring-sky-950',
      };
    case 'ESCALATED':
      return {
        label: pickText('ተሳድጓል (Escalated)', 'Escalated', lang),
        icon: AlertOctagon,
        dotClass: 'bg-red-600 text-white ring-red-100 dark:ring-red-950',
      };
    case 'SLA_WARNING':
      return {
        label: pickText('የSLA ማስጠንቀቂያ ቀስቃሽ', 'SLA Warning Triggered', lang),
        icon: AlertTriangle,
        dotClass: 'bg-amber-500 text-white ring-amber-100 dark:ring-amber-950',
      };
    case 'SLA_BREACH_ESCALATE':
      return {
        label: pickText('የSLA ጊዜ አለፈ · በራስ-ሰር ተሳድጓል', 'SLA Breached · Auto-Escalated', lang),
        icon: AlertOctagon,
        dotClass: 'bg-red-700 text-white ring-red-100 dark:ring-red-950',
      };
    case 'SLA_BREACH_DELEGATE':
      return {
        label: pickText('የSLA ጊዜ አለፈ · በራስ-ሰር ተላልፏል', 'SLA Breached · Auto-Delegated', lang),
        icon: Forward,
        dotClass: 'bg-orange-600 text-white ring-orange-100 dark:ring-orange-950',
      };
    case 'SLA_BREACH_NOTIFY':
      return {
        label: pickText('የSLA ጊዜ አለፈ · ማሳሰቢያ ተልኳል', 'SLA Breached · Alert Sent', lang),
        icon: Clock,
        dotClass: 'bg-red-600 text-white ring-red-100 dark:ring-red-950',
      };
    default:
      return {
        label: pickText('ዝርዝር ተዘምኗል', 'Updated', lang),
        icon: Pencil,
        dotClass: 'bg-slate-600 text-white ring-slate-100 dark:ring-slate-800',
      };
  }
}

function formatRoleLabel(role: string): string {
  return role
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const WorkflowAuditTimeline: React.FC<WorkflowAuditTimelineProps> = ({
  workflow,
  auditLogs,
  lang,
  useEthiopicNumerals,
}) => {
  const entries = useMemo(() => {
    const base: WorkflowHistoryEntry[] =
      workflow.history && workflow.history.length > 0
        ? [...workflow.history]
        : [
            {
              id: `wfh-${workflow.id}-fallback`,
              timestampIso: workflow.createdAtIso,
              toStatus: 'Pending',
              action: 'CREATED',
              actorId: 'system',
              actorNameEn: workflow.requesterEn,
              actorNameAm: workflow.requesterAm,
              actorRole: 'requester',
              noteEn: `Task created and assigned to ${workflow.assigneeEn}`,
              noteAm: `ተግባር ተፈጥሮ ለ${workflow.assigneeAm} ተመድቧል`,
            },
          ];

    // Also include any matching legacy auditLogs not already represented within 3 seconds
    const relatedAudits = auditLogs.filter(
      (a) =>
        a.targetType === 'WorkflowTask' &&
        a.targetRef === workflow.sourceRef &&
        !base.some(
          (h) => Math.abs(new Date(h.timestampIso).getTime() - new Date(a.timestampIso).getTime()) < 3000,
        ),
    );

    const mappedAudits: WorkflowHistoryEntry[] = relatedAudits.map((a) => {
      const upper = a.action.toUpperCase();
      let action: WorkflowHistoryEntry['action'] = 'UPDATED';
      if (upper.includes('CREATED')) action = 'CREATED';
      else if (upper.includes('APPROVED')) action = 'APPROVED';
      else if (upper.includes('REJECTED')) action = 'REJECTED';
      else if (upper.includes('DELEGATED')) action = 'DELEGATED';
      else if (upper.includes('SLA_WARNING')) action = 'SLA_WARNING';
      else if (upper.includes('SLA_ESCALATED')) action = 'SLA_BREACH_ESCALATE';
      else if (upper.includes('SLA_BREACHED')) action = 'SLA_BREACH_NOTIFY';
      else if (upper.includes('ESCALATED')) action = 'ESCALATED';

      const validStatus = (val?: string): WorkflowTask['status'] | undefined => {
        if (val === 'Pending' || val === 'Approved' || val === 'Rejected' || val === 'Delegated' || val === 'Escalated') {
          return val;
        }
        return undefined;
      };

      return {
        id: `audit-${a.id}`,
        timestampIso: a.timestampIso,
        fromStatus: validStatus(a.beforeState),
        toStatus: validStatus(a.afterState) || workflow.status,
        action,
        actorId: a.actorRole,
        actorNameEn: a.actorNameEn,
        actorNameAm: a.actorNameAm,
        actorRole: a.actorRole,
        noteEn: a.detailsEn,
        noteAm: a.detailsAm,
        isAutomatedSla: upper.includes('SLA_'),
      };
    });

    return [...base, ...mappedAudits].sort(
      (a, b) => new Date(a.timestampIso).getTime() - new Date(b.timestampIso).getTime(),
    );
  }, [workflow, auditLogs]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {pickText('የኦዲት ታሪክ የጊዜ መስመር', 'Audit Trail Timeline', lang)}
        </h4>
        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
          {entries.length} {pickText('ደረጃዎች', entries.length === 1 ? 'event' : 'events', lang)}
        </span>
      </div>

      <ol className="relative border-l-2 border-slate-200 dark:border-slate-700 ml-3 space-y-4 py-1">
        {entries.map((entry) => {
          const meta = getActionMeta(entry.action, lang);
          const Icon = meta.icon;
          const showTransition = entry.fromStatus && entry.fromStatus !== entry.toStatus;

          return (
            <li key={entry.id} className="ml-5 relative">
              <span
                className={`absolute -left-[31px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full ring-4 ${meta.dotClass}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </span>

              <div
                className={`rounded-lg border p-3 space-y-1.5 ${
                  entry.isAutomatedSla
                    ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-900/50'
                    : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                      {meta.label}
                    </span>
                    {entry.isAutomatedSla && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                        <Bot className="w-2.5 h-2.5" />
                        <span>SLA</span>
                      </span>
                    )}
                  </div>

                  {/* Status / Transition badge */}
                  <div className="flex items-center gap-1 text-[10px] font-medium">
                    {showTransition && entry.fromStatus ? (
                      <>
                        <span className={`px-1.5 py-0.5 rounded border ${STATUS_BADGE_CLASS[entry.fromStatus]}`}>
                          {entry.fromStatus}
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span className={`px-1.5 py-0.5 rounded border ${STATUS_BADGE_CLASS[entry.toStatus]}`}>
                          {entry.toStatus}
                        </span>
                      </>
                    ) : (
                      <span className={`px-1.5 py-0.5 rounded border ${STATUS_BADGE_CLASS[entry.toStatus]}`}>
                        {entry.toStatus}
                      </span>
                    )}
                  </div>
                </div>

                {(entry.noteEn || entry.noteAm) && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 ethiopic-text leading-relaxed">
                    {pickText(entry.noteAm || entry.noteEn || '', entry.noteEn || entry.noteAm || '', lang)}
                  </p>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200/60 dark:border-slate-700/60">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {entry.isAutomatedSla ? (
                      <Bot className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <User className="w-3 h-3 shrink-0 text-slate-400" />
                    )}
                    <span className="font-medium text-slate-700 dark:text-slate-200 ethiopic-text truncate">
                      {pickText(entry.actorNameAm, entry.actorNameEn, lang)}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono-tabular">
                      {formatRoleLabel(entry.actorRole)}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono-tabular">
                    <DualDateDisplay
                      iso={entry.timestampIso}
                      useEthiopicNumerals={useEthiopicNumerals}
                      includeTime
                    />
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
