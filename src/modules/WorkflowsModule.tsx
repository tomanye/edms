import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  Clock,
  Forward,
  GitBranch,
  History,
  Pencil,
  Play,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay, SlaIndicator } from '../components/DualDateDisplay';
import { EthiopianDatePicker } from '../components/EthiopianDatePicker';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { WorkflowAuditTimeline } from '../components/WorkflowAuditTimeline';
import { VisualWorkflowDesigner } from '../components/workflow/VisualWorkflowDesigner';
import { LiveWorkflowExecutionsView } from '../components/workflow/LiveWorkflowExecutionsView';
import { amharicIncludes } from '../lib/amharic';
import { pickText, UI_STRINGS } from '../lib/i18n';
import type {
  DmsState,
  LanguageMode,
  MainModule,
  RolePermissionMatrix,
  SlaPeriodUnit,
  SlaTriggerAction,
  SlaTriggerRule,
  SlaWarningUnit,
  VisualWorkflowDefinition,
  VisualWorkflowEdge,
  VisualWorkflowExecution,
  VisualWorkflowGroup,
  VisualWorkflowNode,
  VisualWorkflowStepOutcome,
  WorkflowTask,
} from '../types/dms';

interface WorkflowsModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onCreateWorkflow: (payload: {
    titleEn: string;
    titleAm: string;
    sourceType: WorkflowTask['sourceType'];
    sourceRef: string;
    assigneeId: string;
    priority: WorkflowTask['priority'];
    slaDueIso?: string;
    useExplicitDate?: boolean;
    routingRuleEn: string;
    routingRuleAm: string;
    slaRuleId?: string;
    slaPeriodValue?: number;
    slaPeriodUnit?: SlaPeriodUnit;
    slaWarningBeforeValue?: number;
    slaWarningBeforeUnit?: SlaWarningUnit;
    slaAutoAction?: SlaTriggerAction;
    slaEscalateToUserId?: string;
    note?: string;
  }) => Promise<void>;
  onUpdateWorkflow: (
    id: string,
    patch: {
      titleEn?: string;
      titleAm?: string;
      priority?: WorkflowTask['priority'];
      slaDueIso?: string;
      assigneeId?: string;
      status?: WorkflowTask['status'];
      slaRuleId?: string;
      slaPeriodValue?: number;
      slaPeriodUnit?: SlaPeriodUnit;
      recomputeDueFromPeriod?: boolean;
      slaWarningBeforeValue?: number;
      slaWarningBeforeUnit?: SlaWarningUnit;
      slaAutoAction?: SlaTriggerAction;
      slaEscalateToUserId?: string;
      note?: string;
    },
  ) => Promise<void>;
  onWorkflowDecision: (
    id: string,
    decision: 'Approved' | 'Rejected' | 'Delegated' | 'Escalated',
    delegatedToId?: string,
    note?: string,
  ) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onEvaluateSla: () => Promise<{ checked: number; warned: number; breached: number; updatedIds: string[] }>;
  onCreateSlaRule: (payload: Partial<SlaTriggerRule>) => Promise<void>;
  onUpdateSlaRule: (id: string, patch: Partial<SlaTriggerRule>) => Promise<void>;
  onDeleteSlaRule: (id: string) => Promise<void>;
  onNavigate?: (mod: MainModule, sub: string) => void;
  onCreateVisualWorkflow?: (payload: Partial<VisualWorkflowDefinition>) => Promise<VisualWorkflowDefinition | null>;
  onSaveVisualWorkflow?: (id: string, patch: Partial<VisualWorkflowDefinition>) => Promise<void>;
  onPublishVisualWorkflow?: (
    id: string,
    payload: {
      nodes: VisualWorkflowNode[];
      edges: VisualWorkflowEdge[];
      groups: VisualWorkflowGroup[];
      changeNoteEn?: string;
    }
  ) => Promise<void>;
  onDuplicateVisualWorkflow?: (id: string) => Promise<VisualWorkflowDefinition | null>;
  onRestoreVisualWorkflowVersion?: (id: string, version: number) => Promise<void>;
  onDeleteVisualWorkflow?: (id: string) => Promise<void>;
  onExecuteVisualWorkflow?: (
    id: string,
    payload: { sourceType: 'Correspondence' | 'Document'; sourceId?: string }
  ) => Promise<VisualWorkflowExecution | null>;
  onAdvanceVisualExecution?: (
    execId: string,
    payload: {
      nodeId: string;
      outcome: VisualWorkflowStepOutcome;
      comment?: string;
      reassignUserId?: string;
      targetDepartmentId?: string;
    }
  ) => Promise<void>;
  onCancelVisualExecution?: (execId: string, reason?: string) => Promise<void>;
}

const PRIORITY_STYLE: Record<WorkflowTask['priority'], string> = {
  Urgent: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  High: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Normal: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const STATUS_STYLE: Record<WorkflowTask['status'], string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  Delegated: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  Escalated: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
};

function formatPeriodUnit(unit: SlaPeriodUnit | SlaWarningUnit, lang: LanguageMode): string {
  switch (unit) {
    case 'minutes':
      return pickText('ደቂቃ', 'min', lang);
    case 'hours':
      return pickText('ሰዓት', 'hr', lang);
    case 'business_days':
      return pickText('የሥራ ቀን', 'business days', lang);
    default:
      return pickText('ቀን', 'days', lang);
  }
}

function formatActionLabel(action: SlaTriggerAction, lang: LanguageMode): string {
  switch (action) {
    case 'escalate':
      return pickText('በራስ-ሰር አሳድግ', 'Auto-Escalate', lang);
    case 'delegate':
      return pickText('በራስ-ሰር አስተላልፍ', 'Auto-Delegate', lang);
    default:
      return pickText('ማሳሰቢያ ላክ', 'Notify Assignee', lang);
  }
}

function computeSlaProgress(createdIso: string, dueIso: string) {
  const start = new Date(createdIso).getTime();
  const due = new Date(dueIso).getTime();
  const now = Date.now();
  if (Number.isNaN(start) || Number.isNaN(due) || due <= start) {
    return { percent: now >= due ? 100 : 0, overdue: now >= due, remainingMs: due - now };
  }
  const elapsed = now - start;
  const total = due - start;
  const percent = Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
  return { percent, overdue: now >= due, remainingMs: due - now };
}

function formatRemainingHuman(ms: number, lang: LanguageMode): string {
  const abs = Math.abs(ms);
  const mins = Math.round(abs / 60000);
  if (mins < 60) {
    return ms < 0
      ? pickText(`ከ${mins} ደቂቃ በፊት አልፏል`, `${mins}m overdue`, lang)
      : pickText(`${mins} ደቂቃ ቀርቷል`, `${mins}m remaining`, lang);
  }
  const hrs = Math.round(abs / 3600000);
  if (hrs < 48) {
    return ms < 0
      ? pickText(`ከ${hrs} ሰዓት በፊት አልፏል`, `${hrs}h overdue`, lang)
      : pickText(`${hrs} ሰዓት ቀርቷል`, `${hrs}h remaining`, lang);
  }
  const days = Math.round(abs / 86400000);
  return ms < 0
    ? pickText(`ከ${days} ቀን በፊት አልፏል`, `${days}d overdue`, lang)
    : pickText(`${days} ቀን ቀርቷል`, `${days}d remaining`, lang);
}

export const WorkflowsModule: React.FC<WorkflowsModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onCreateWorkflow,
  onUpdateWorkflow,
  onWorkflowDecision,
  onDeleteWorkflow,
  onEvaluateSla,
  onCreateSlaRule,
  onUpdateSlaRule,
  onDeleteSlaRule,
  onNavigate,
  onCreateVisualWorkflow,
  onSaveVisualWorkflow,
  onPublishVisualWorkflow,
  onDuplicateVisualWorkflow,
  onRestoreVisualWorkflowVersion,
  onDeleteVisualWorkflow,
  onExecuteVisualWorkflow,
  onAdvanceVisualExecution,
  onCancelVisualExecution,
}) => {
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [designerTargetWfId, setDesignerTargetWfId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(state.workflows[0]?.id ?? null);
  const [decisionNote, setDecisionNote] = useState('');
  const [runningSla, setRunningSla] = useState(false);

  // Task Create/Edit Modal/Inline form state
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkflowTask | null>(null);
  const [delegateModalTask, setDelegateModalTask] = useState<WorkflowTask | null>(null);
  const [delegateUserId, setDelegateUserId] = useState<string>(state.users[0]?.id || 'usr-1');
  const [delegateNote, setDelegateNote] = useState('');
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<WorkflowTask | null>(null);

  const [titleEn, setTitleEn] = useState('');
  const [titleAm, setTitleAm] = useState('');
  const [sourceType, setSourceType] = useState<WorkflowTask['sourceType']>('Document');
  const [sourceRef, setSourceRef] = useState('');
  const [assigneeId, setAssigneeId] = useState(state.users.find((u) => u.active)?.id || 'usr-1');
  const [priority, setPriority] = useState<WorkflowTask['priority']>('High');
  const [slaMode, setSlaMode] = useState<'period' | 'date'>('period');
  const [slaRuleId, setSlaRuleId] = useState('');
  const [slaPeriodValue, setSlaPeriodValue] = useState(24);
  const [slaPeriodUnit, setSlaPeriodUnit] = useState<SlaPeriodUnit>('hours');
  const [slaWarningBeforeValue, setSlaWarningBeforeValue] = useState(4);
  const [slaWarningBeforeUnit, setSlaWarningBeforeUnit] = useState<SlaWarningUnit>('hours');
  const [slaAutoAction, setSlaAutoAction] = useState<SlaTriggerAction>('escalate');
  const [slaEscalateToUserId, setSlaEscalateToUserId] = useState('usr-1');
  const [slaDueIso, setSlaDueIso] = useState(new Date(Date.now() + 3 * 86400000).toISOString());
  const [recomputeDueFromPeriod, setRecomputeDueFromPeriod] = useState(false);
  const [formNote, setFormNote] = useState('');

  // SLA Trigger Rule CRUD state (for `routing` / `templates` view)
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRule, setEditingRule] = useState<SlaTriggerRule | null>(null);
  const [confirmDeleteRule, setConfirmDeleteRule] = useState<SlaTriggerRule | null>(null);
  const [ruleCode, setRuleCode] = useState('');
  const [ruleNameEn, setRuleNameEn] = useState('');
  const [ruleNameAm, setRuleNameAm] = useState('');
  const [rulePriority, setRulePriority] = useState<SlaTriggerRule['appliesToPriority']>('All');
  const [ruleSourceType, setRuleSourceType] = useState<SlaTriggerRule['appliesToSourceType']>('All');
  const [rulePeriodVal, setRulePeriodVal] = useState(24);
  const [rulePeriodUnit, setRulePeriodUnit] = useState<SlaPeriodUnit>('hours');
  const [ruleWarnVal, setRuleWarnVal] = useState(4);
  const [ruleWarnUnit, setRuleWarnUnit] = useState<SlaWarningUnit>('hours');
  const [ruleAction, setRuleAction] = useState<SlaTriggerAction>('escalate');
  const [ruleEscalateTo, setRuleEscalateTo] = useState('usr-1');

  const activeUsers = useMemo(() => state.users.filter((u) => u.active), [state.users]);
  const slaRules = state.slaTriggerRules || [];

  const canCreate = rolePerms.moduleMatrix.workflowManagement.create || rolePerms.moduleMatrix.workflowManagement.manage;
  const canEdit = rolePerms.moduleMatrix.workflowManagement.edit || rolePerms.moduleMatrix.workflowManagement.manage;
  const canApprove = rolePerms.moduleMatrix.workflowManagement.approve || rolePerms.moduleMatrix.workflowManagement.manage;
  const canDelete = rolePerms.moduleMatrix.workflowManagement.delete || rolePerms.moduleMatrix.workflowManagement.manage;
  const canManage = rolePerms.moduleMatrix.workflowManagement.manage;

  const tasks = useMemo(() => {
    return state.workflows
      .filter((w) => {
        if (subItem === 'pending') return w.status === 'Pending';
        if (subItem === 'delegated') return w.status === 'Delegated';
        if (subItem === 'escalations') return w.status === 'Escalated';
        if (subItem === 'history') return w.status === 'Approved' || w.status === 'Rejected';
        if (subItem === 'sop_triggered') return w.sopTriggered;
        return true;
      })
      .filter(
        (w) =>
          amharicIncludes(w.titleAm, searchQuery) ||
          amharicIncludes(w.titleEn, searchQuery) ||
          amharicIncludes(w.sourceRef, searchQuery) ||
          amharicIncludes(w.assigneeEn, searchQuery) ||
          amharicIncludes(w.assigneeAm, searchQuery),
      );
  }, [state.workflows, subItem, searchQuery]);

  // Keep selectedTaskId pointing to a visible task when switching sub-views
  useEffect(() => {
    if (tasks.length === 0) {
      setSelectedTaskId(null);
      return;
    }
    if (!selectedTaskId || !tasks.some((t) => t.id === selectedTaskId)) {
      setSelectedTaskId(tasks[0].id);
    }
  }, [tasks, selectedTaskId]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId],
  );

  const resetForm = () => {
    setEditingTask(null);
    setTitleEn('');
    setTitleAm('');
    setSourceType('Document');
    setSourceRef('');
    setAssigneeId(activeUsers[0]?.id || 'usr-1');
    setPriority('High');
    setSlaMode('period');
    setSlaRuleId('');
    setSlaPeriodValue(24);
    setSlaPeriodUnit('hours');
    setSlaWarningBeforeValue(4);
    setSlaWarningBeforeUnit('hours');
    setSlaAutoAction('escalate');
    setSlaEscalateToUserId('usr-1');
    setSlaDueIso(new Date(Date.now() + 3 * 86400000).toISOString());
    setRecomputeDueFromPeriod(false);
    setFormNote('');
  };

  const applyPresetRule = (ruleId: string) => {
    setSlaRuleId(ruleId);
    const rule = slaRules.find((r) => r.id === ruleId);
    if (!rule) return;
    setSlaPeriodValue(rule.periodValue);
    setSlaPeriodUnit(rule.periodUnit);
    setSlaWarningBeforeValue(rule.warningBeforeValue);
    setSlaWarningBeforeUnit(rule.warningBeforeUnit);
    setSlaAutoAction(rule.breachAction);
    if (rule.escalateToUserId) setSlaEscalateToUserId(rule.escalateToUserId);
  };

  const openEditTask = (wf: WorkflowTask) => {
    setEditingTask(wf);
    setTitleEn(wf.titleEn);
    setTitleAm(wf.titleAm);
    setSourceType(wf.sourceType);
    setSourceRef(wf.sourceRef);
    setAssigneeId(wf.assigneeId);
    setPriority(wf.priority);
    setSlaRuleId(wf.slaRuleId || '');
    setSlaPeriodValue(wf.slaPeriodValue || 24);
    setSlaPeriodUnit(wf.slaPeriodUnit || 'hours');
    setSlaWarningBeforeValue(wf.slaWarningBeforeValue ?? 4);
    setSlaWarningBeforeUnit(wf.slaWarningBeforeUnit || 'hours');
    setSlaAutoAction(wf.slaAutoAction || 'escalate');
    setSlaEscalateToUserId(wf.slaEscalateToUserId || 'usr-1');
    setSlaDueIso(wf.slaDueIso);
    setSlaMode(wf.slaPeriodValue ? 'period' : 'date');
    setRecomputeDueFromPeriod(false);
    setFormNote('');
    setShowForm(true);
  };

  const handleRunSlaCheck = async () => {
    setRunningSla(true);
    try {
      const summary = await onEvaluateSla();
      setFeedback({
        type: 'success',
        text: pickText(
          `የSLA ፍተሻ ተጠናቋል፡ ${summary.checked} ንቁ ተግባራት ተፈትሸዋል (${summary.warned} ማስጠንቀቂያ፣ ${summary.breached} ጊዜያቸው ያለፈ)።`,
          `SLA check completed: ${summary.checked} active checked · ${summary.warned} warning(s) fired · ${summary.breached} breach(es) actioned.`,
          lang,
        ),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'SLA check failed' });
    } finally {
      setRunningSla(false);
    }
  };

  const resetRuleForm = () => {
    setEditingRule(null);
    setRuleCode(`RULE-0${slaRules.length + 1}`);
    setRuleNameEn('');
    setRuleNameAm('');
    setRulePriority('All');
    setRuleSourceType('All');
    setRulePeriodVal(24);
    setRulePeriodUnit('hours');
    setRuleWarnVal(4);
    setRuleWarnUnit('hours');
    setRuleAction('escalate');
    setRuleEscalateTo('usr-1');
  };

  const openEditRule = (r: SlaTriggerRule) => {
    setEditingRule(r);
    setRuleCode(r.code);
    setRuleNameEn(r.nameEn);
    setRuleNameAm(r.nameAm);
    setRulePriority(r.appliesToPriority);
    setRuleSourceType(r.appliesToSourceType);
    setRulePeriodVal(r.periodValue);
    setRulePeriodUnit(r.periodUnit);
    setRuleWarnVal(r.warningBeforeValue);
    setRuleWarnUnit(r.warningBeforeUnit);
    setRuleAction(r.breachAction);
    setRuleEscalateTo(r.escalateToUserId || 'usr-1');
    setShowRuleForm(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleNameEn.trim() && !ruleNameAm.trim()) {
      setFeedback({ type: 'error', text: pickText('የደንቡ ስም ያስፈልጋል።', 'Rule name is required.', lang) });
      return;
    }
    try {
      const payload: Partial<SlaTriggerRule> = {
        code: ruleCode.trim() || `RULE-0${slaRules.length + 1}`,
        nameEn: ruleNameEn.trim() || ruleNameAm.trim(),
        nameAm: ruleNameAm.trim() || ruleNameEn.trim(),
        appliesToPriority: rulePriority,
        appliesToSourceType: ruleSourceType,
        periodValue: Math.max(1, Number(rulePeriodVal) || 1),
        periodUnit: rulePeriodUnit,
        warningBeforeValue: Math.max(0, Number(ruleWarnVal) || 0),
        warningBeforeUnit: ruleWarnUnit,
        breachAction: ruleAction,
        escalateToUserId: ruleEscalateTo,
      };
      if (editingRule) {
        await onUpdateSlaRule(editingRule.id, payload);
        setFeedback({ type: 'success', text: pickText('የSLA ደንብ ተዘምኗል።', 'SLA trigger rule updated.', lang) });
      } else {
        await onCreateSlaRule({ ...payload, enabled: true });
        setFeedback({ type: 'success', text: pickText('አዲስ የSLA ደንብ ተፈጥሯል።', 'SLA trigger rule created.', lang) });
      }
      resetRuleForm();
      setShowRuleForm(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not save SLA rule' });
    }
  };

  // Interactive Visual Workflow & SOP Designer Sub-View
  if (subItem === 'designer') {
    return (
      <div className="space-y-3">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        <VisualWorkflowDesigner
          state={state}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          rolePerms={rolePerms}
          initialWorkflowId={designerTargetWfId}
          onCreateWorkflow={async (payload) =>
            onCreateVisualWorkflow ? onCreateVisualWorkflow(payload) : null
          }
          onSaveWorkflow={async (id, patch) => {
            if (onSaveVisualWorkflow) await onSaveVisualWorkflow(id, patch);
          }}
          onPublishWorkflow={async (id, payload) => {
            if (onPublishVisualWorkflow) await onPublishVisualWorkflow(id, payload);
          }}
          onDuplicateWorkflow={async (id) =>
            onDuplicateVisualWorkflow ? onDuplicateVisualWorkflow(id) : null
          }
          onRestoreVersion={async (id, version) => {
            if (onRestoreVisualWorkflowVersion) await onRestoreVisualWorkflowVersion(id, version);
          }}
          onDeleteWorkflow={async (id) => {
            if (onDeleteVisualWorkflow) await onDeleteVisualWorkflow(id);
          }}
          onExecuteWorkflow={async (id, payload) =>
            onExecuteVisualWorkflow ? onExecuteVisualWorkflow(id, payload) : null
          }
          onOpenExecutions={() => onNavigate?.('workflows', 'executions')}
          onNotify={(type, text) => setFeedback({ type, text })}
        />
      </div>
    );
  }

  // Live Workflow Executions Tracker Sub-View
  if (subItem === 'executions') {
    return (
      <div className="space-y-3">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        <LiveWorkflowExecutionsView
          state={state}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          rolePerms={rolePerms}
          onAdvanceStep={async (execId, payload) => {
            if (onAdvanceVisualExecution) await onAdvanceVisualExecution(execId, payload);
          }}
          onCancelExecution={async (execId, reason) => {
            if (onCancelVisualExecution) await onCancelVisualExecution(execId, reason);
          }}
          onStartExecution={async (wfId, payload) =>
            onExecuteVisualWorkflow ? onExecuteVisualWorkflow(wfId, payload) : null
          }
          onOpenDesigner={(wfId) => {
            setDesignerTargetWfId(wfId);
            onNavigate?.('workflows', 'designer');
          }}
          onNotify={(type, text) => setFeedback({ type, text })}
        />
      </div>
    );
  }

  // Routing Rules & Automated SLA Triggers Sub-View
  if (subItem === 'routing' || subItem === 'templates') {
    return (
      <div className="space-y-4">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {subItem === 'routing'
                  ? pickText('የተግባር ማዞሪያ እና SLA ቀስቃሽ ደንቦች', 'Task Routing & SLA Trigger Rules', lang)
                  : pickText('መደበኛ የፍሰት እና SLA ቅጾች', 'Workflow & SLA Templates', lang)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {pickText(
                  'የጊዜ ገደብ (SLA) ማስጠንቀቂያዎችን እና በራስ-ሰር የሚፈጸሙ እርምጃዎችን ያቀናብሩ። ስርዓቱ በየ60 ሰከንዱ ይፈትሻል።',
                  'Configure time-period SLA windows, warning thresholds, and automated breach actions. Background watchdog runs every 60s.',
                  lang,
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(canEdit || canApprove) && (
                <button
                  type="button"
                  disabled={runningSla}
                  onClick={() => void handleRunSlaCheck()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-700 text-slate-800 dark:text-slate-100 rounded-md disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    {runningSla
                      ? pickText('በመፈተሽ ላይ...', 'Checking...', lang)
                      : pickText('SLA አሁን ፈትሽ', 'Run SLA Check Now', lang)}
                  </span>
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    if (showRuleForm) {
                      resetRuleForm();
                      setShowRuleForm(false);
                    } else {
                      resetRuleForm();
                      setShowRuleForm(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{pickText('አዲስ የSLA ደንብ', 'New SLA Rule', lang)}</span>
                </button>
              )}
            </div>
          </div>

          {showRuleForm && canManage && (
            <form
              onSubmit={handleSaveRule}
              className="p-5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-700 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  {editingRule
                    ? pickText('የSLA ቀስቃሽ ደንብ አርትዕ', 'Edit SLA Trigger Rule', lang)
                    : pickText('አዲስ የSLA ቀስቃሽ ደንብ ፍጠር', 'Create SLA Trigger Rule', lang)}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetRuleForm();
                    setShowRuleForm(false);
                  }}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('መለያ ኮድ', 'Rule Code', lang)}
                  </label>
                  <input
                    type="text"
                    value={ruleCode}
                    onChange={(e) => setRuleCode(e.target.value)}
                    placeholder="RULE-04"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ስም (English)', 'Rule Name (English)', lang)} *
                  </label>
                  <input
                    type="text"
                    required
                    value={ruleNameEn}
                    onChange={(e) => setRuleNameEn(e.target.value)}
                    placeholder="Urgent Contract Review (< 12h)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ስም (አማርኛ)', 'Rule Name (Amharic)', lang)}
                  </label>
                  <input
                    type="text"
                    value={ruleNameAm}
                    onChange={(e) => setRuleNameAm(e.target.value)}
                    placeholder="አስቸኳይ የውል ግምገማ (< 12 ሰዓት)"
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded ethiopic-text"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ቅድሚያ', 'Applies to Priority', lang)}
                  </label>
                  <select
                    value={rulePriority}
                    onChange={(e) => setRulePriority(e.target.value as SlaTriggerRule['appliesToPriority'])}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    <option value="All">{pickText('ሁሉም', 'All Priorities', lang)}</option>
                    <option value="Urgent">Urgent</option>
                    <option value="High">High</option>
                    <option value="Normal">Normal</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ምንጭ ዓይነት', 'Source Type', lang)}
                  </label>
                  <select
                    value={ruleSourceType}
                    onChange={(e) => setRuleSourceType(e.target.value as SlaTriggerRule['appliesToSourceType'])}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    <option value="All">{pickText('ሁሉም', 'All Types', lang)}</option>
                    <option value="Correspondence">Correspondence</option>
                    <option value="SOP">SOP</option>
                    <option value="Document">Document</option>
                    <option value="Meeting Action">Meeting Action</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('የSLA ጊዜ ገደብ', 'SLA Period', lang)} *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={rulePeriodVal}
                      onChange={(e) => setRulePeriodVal(Number(e.target.value))}
                      className="w-20 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono-tabular"
                    />
                    <select
                      value={rulePeriodUnit}
                      onChange={(e) => setRulePeriodUnit(e.target.value as SlaPeriodUnit)}
                      className="flex-1 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                    >
                      <option value="minutes">{pickText('ደቂቃ', 'Minutes', lang)}</option>
                      <option value="hours">{pickText('ሰዓት', 'Hours', lang)}</option>
                      <option value="days">{pickText('ቀን', 'Days', lang)}</option>
                      <option value="business_days">{pickText('የሥራ ቀን', 'Business Days', lang)}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ቅድመ-ማስጠንቀቂያ', 'Warn Before Due', lang)}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={ruleWarnVal}
                      onChange={(e) => setRuleWarnVal(Number(e.target.value))}
                      className="w-20 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono-tabular"
                    />
                    <select
                      value={ruleWarnUnit}
                      onChange={(e) => setRuleWarnUnit(e.target.value as SlaWarningUnit)}
                      className="flex-1 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                    >
                      <option value="minutes">{pickText('ደቂቃ', 'Minutes', lang)}</option>
                      <option value="hours">{pickText('ሰዓት', 'Hours', lang)}</option>
                      <option value="days">{pickText('ቀን', 'Days', lang)}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ጊዜው ሲያልፍ የሚወሰድ እርምጃ', 'On Breach Action', lang)}
                  </label>
                  <select
                    value={ruleAction}
                    onChange={(e) => setRuleAction(e.target.value as SlaTriggerAction)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    <option value="escalate">{pickText('በራስ-ሰር አሳድግ (Escalated)', 'Auto-Escalate Status & Reassign', lang)}</option>
                    <option value="delegate">{pickText('በራስ-ሰር አስተላልፍ (Delegated)', 'Auto-Delegate to Target User', lang)}</option>
                    <option value="notify_assignee">{pickText('አስቸኳይ ማሳሰቢያ ብቻ ላክ', 'Notify Assignee Only', lang)}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('የማሳደጊያ / ተወካይ ተጠቃሚ', 'Escalation / Delegate Target', lang)}
                  </label>
                  <select
                    value={ruleEscalateTo}
                    onChange={(e) => setRuleEscalateTo(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                  >
                    {activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {pickText(u.nameAm, u.nameEn, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetRuleForm();
                    setShowRuleForm(false);
                  }}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {pickText('ሰርዝ', 'Cancel', lang)}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-emerald-800 hover:bg-emerald-900 text-white font-semibold"
                >
                  {editingRule ? pickText('ለውጦችን አስቀምጥ', 'Update Rule', lang) : pickText('ደንብ ፍጠር', 'Create Rule', lang)}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {slaRules.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                {pickText('ምንም የSLA ቀስቃሽ ደንብ አልተመዘገበም።', 'No SLA trigger rules configured yet.', lang)}
              </div>
            ) : (
              slaRules.map((r) => {
                const targetUser = state.users.find((u) => u.id === r.escalateToUserId);
                return (
                  <div key={r.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                          {r.code}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${
                            r.enabled
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          {r.enabled ? pickText('ንቁ', 'Active', lang) : pickText('የተዘጋ', 'Paused', lang)}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {r.appliesToPriority} · {r.appliesToSourceType}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                        {pickText(r.nameAm, r.nameEn, lang)}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Clock className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                          {pickText('ጊዜ ገደብ፡', 'Period:', lang)} {r.periodValue} {formatPeriodUnit(r.periodUnit, lang)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          {pickText('ማስጠንቀቂያ፡', 'Warn:', lang)} {r.warningBeforeValue}{' '}
                          {formatPeriodUnit(r.warningBeforeUnit, lang)} {pickText('በፊት', 'before', lang)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="w-3 h-3 text-slate-400" />
                          {formatActionLabel(r.breachAction, lang)}
                          {targetUser ? ` → ${pickText(targetUser.nameAm, targetUser.nameEn, lang)}` : ''}
                        </span>
                        <span className="font-mono-tabular text-slate-500">
                          {pickText('የተቀሰቀሰበት፡', 'Fired:', lang)} {r.triggerCount || 0}×
                        </span>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onUpdateSlaRule(r.id, { enabled: !r.enabled });
                            } catch (err) {
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Update failed' });
                            }
                          }}
                          title={r.enabled ? pickText('አቁም', 'Pause rule', lang) : pickText('አንቃ', 'Enable rule', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-700"
                        >
                          <Power className={`w-3.5 h-3.5 ${r.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditRule(r)}
                          title={pickText('አርትዕ', 'Edit rule', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-700"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRule(r)}
                          title={pickText('ሰርዝ', 'Delete rule', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-600 hover:border-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(confirmDeleteRule)}
          lang={lang}
          titleEn="Delete SLA Trigger Rule?"
          titleAm="የSLA ደንብ ይሰረዝ?"
          messageEn={confirmDeleteRule ? `Rule "${confirmDeleteRule.code}" will be permanently removed.` : ''}
          messageAm={confirmDeleteRule ? `ደንብ "${confirmDeleteRule.code}" ለዘለቄታው ይሰረዛል።` : ''}
          confirmLabelEn="Delete"
          confirmLabelAm="ሰርዝ"
          cancelLabelEn="Cancel"
          cancelLabelAm="ተው"
          variant="danger"
          onCancel={() => setConfirmDeleteRule(null)}
          onConfirm={async () => {
            if (!confirmDeleteRule) return;
            try {
              await onDeleteSlaRule(confirmDeleteRule.id);
              setFeedback({ type: 'success', text: pickText('የSLA ደንብ ተሰርዟል።', 'SLA trigger rule deleted.', lang) });
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
            } finally {
              setConfirmDeleteRule(null);
            }
          }}
        />
      </div>
    );
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim() && !titleAm.trim()) {
      setFeedback({ type: 'error', text: pickText('የተግባር ርዕስ ያስፈልጋል።', 'Task title is required.', lang) });
      return;
    }
    try {
      const matchedRule = slaRules.find((r) => r.id === slaRuleId);
      if (editingTask) {
        await onUpdateWorkflow(editingTask.id, {
          titleEn: titleEn.trim() || titleAm.trim(),
          titleAm: titleAm.trim() || titleEn.trim(),
          priority,
          assigneeId,
          slaRuleId: slaRuleId || '',
          slaPeriodValue: slaMode === 'period' ? Math.max(1, Number(slaPeriodValue) || 1) : undefined,
          slaPeriodUnit: slaMode === 'period' ? slaPeriodUnit : undefined,
          recomputeDueFromPeriod: slaMode === 'period' && recomputeDueFromPeriod,
          slaDueIso: slaMode === 'date' ? slaDueIso : undefined,
          slaWarningBeforeValue: Math.max(0, Number(slaWarningBeforeValue) || 0),
          slaWarningBeforeUnit,
          slaAutoAction,
          slaEscalateToUserId,
          note: formNote.trim() || undefined,
        });
        setFeedback({ type: 'success', text: pickText('የሥራ ፍሰት ተዘምኗል።', 'Workflow task updated.', lang) });
      } else {
        await onCreateWorkflow({
          titleEn: titleEn.trim() || titleAm.trim(),
          titleAm: titleAm.trim() || titleEn.trim(),
          sourceType,
          sourceRef: sourceRef.trim() || `TSK-${state.workflows.length + 1}`,
          assigneeId,
          priority,
          useExplicitDate: slaMode === 'date',
          slaDueIso: slaMode === 'date' ? slaDueIso : undefined,
          slaRuleId: slaRuleId || undefined,
          slaPeriodValue: slaMode === 'period' ? Math.max(1, Number(slaPeriodValue) || 1) : undefined,
          slaPeriodUnit: slaMode === 'period' ? slaPeriodUnit : undefined,
          slaWarningBeforeValue: Math.max(0, Number(slaWarningBeforeValue) || 0),
          slaWarningBeforeUnit,
          slaAutoAction,
          slaEscalateToUserId,
          routingRuleEn: matchedRule
            ? `${matchedRule.code}: ${matchedRule.nameEn}`
            : slaMode === 'period'
              ? `Custom SLA Trigger (${slaPeriodValue} ${slaPeriodUnit})`
              : 'Manual Task Assignment',
          routingRuleAm: matchedRule
            ? `${matchedRule.code}፡ ${matchedRule.nameAm}`
            : slaMode === 'period'
              ? `ብጁ SLA ቀስቃሽ (${slaPeriodValue} ${formatPeriodUnit(slaPeriodUnit, 'am')})`
              : 'በእጅ የተመደበ የሥራ ፍሰት',
          note: formNote.trim() || undefined,
        });
        setFeedback({ type: 'success', text: pickText('አዲስ የሥራ ፍሰት ተፈጥሯል።', 'Workflow task created.', lang) });
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleDecision = async (
    task: WorkflowTask,
    decision: 'Approved' | 'Rejected' | 'Escalated',
    note?: string,
  ) => {
    try {
      await onWorkflowDecision(task.id, decision, undefined, note?.trim() || undefined);
      setDecisionNote('');
      setFeedback({
        type: 'success',
        text: pickText(
          `${task.sourceRef} ወደ ${decision} ተቀይሯል።`,
          `${task.sourceRef} marked as ${decision}.`,
          lang,
        ),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Action failed' });
    }
  };

  const selectedSla = selectedTask
    ? computeSlaProgress(selectedTask.createdAtIso, selectedTask.slaDueIso)
    : null;

  return (
    <div className="space-y-4">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Top Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tasks.length} {pickText('የሥራ ፍሰቶች', 'Workflow Tasks', lang)}
          </h2>
          {state.lastSlaCheckIso && (
            <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
              {pickText('የመጨረሻ SLA ፍተሻ፡', 'Last SLA check:', lang)}{' '}
              {new Date(state.lastSlaCheckIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {!canApprove && !rolePerms.permissions.correspondenceApprove && (
            <span className="text-xs text-amber-700 dark:text-amber-400">
              {pickText('ንቁ ሚናዎ የማጽደቅ ፈቃድ የለውም', 'Current RBAC role lacks Approval permission', lang)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(canEdit || canApprove) && (
            <button
              type="button"
              disabled={runningSla}
              onClick={() => void handleRunSlaCheck()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-700 text-slate-700 dark:text-slate-200 rounded-md whitespace-nowrap disabled:opacity-50"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>
                {runningSla
                  ? pickText('በመፈተሽ ላይ...', 'Checking SLA...', lang)
                  : pickText('SLA ቀስቃሽ ፈትሽ', 'Run SLA Check', lang)}
              </span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm();
                  setShowForm(false);
                } else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{pickText('አዲስ ተግባር ፍጠር', 'Create Workflow Task', lang)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Create / Edit Workflow Form with Integrated SLA Period Trigger */}
      {showForm && (
        <form
          onSubmit={handleSubmitForm}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingTask
                ? pickText('የሥራ ፍሰት አርትዕ', 'Edit Workflow Task', lang)
                : pickText('አዲስ የሥራ ፍሰት ፍጠር', 'Create New Workflow Task', lang)}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ርዕስ (English)', 'Title (English)', lang)} *
              </label>
              <input
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Approve Q3 Infrastructure Procurement Plan"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ርዕስ (አማርኛ)', 'Title (Amharic)', lang)}
              </label>
              <input
                type="text"
                value={titleAm}
                onChange={(e) => setTitleAm(e.target.value)}
                placeholder="የ3ኛ ሩብ ዓመት ግዥ ዕቅድ ማጽደቅ"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ምንጭ ዓይነት', 'Source Type', lang)}
              </label>
              <select
                disabled={Boolean(editingTask)}
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as WorkflowTask['sourceType'])}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-60"
              >
                <option value="Document">Document</option>
                <option value="Correspondence">Correspondence</option>
                <option value="SOP">SOP</option>
                <option value="Meeting Action">Meeting Action</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ማጣቀሻ ቁጥር', 'Reference Code', lang)}
              </label>
              <input
                type="text"
                disabled={Boolean(editingTask)}
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                placeholder={`TSK-${state.workflows.length + 1}`}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md font-mono-tabular disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ተመዳቢ', 'Assignee', lang)}
              </label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {pickText(u.nameAm, u.nameEn, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ቅድሚያ', 'Priority', lang)}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as WorkflowTask['priority'])}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Urgent">Urgent</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
              </select>
            </div>
          </div>

          {/* SLA Trigger Configuration Section */}
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                {pickText('የSLA ቀስቃሽ እና የጊዜ ገደብ', 'SLA Trigger & Time Period', lang)}
              </span>
              <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSlaMode('period')}
                  className={`px-2.5 py-0.5 rounded font-medium ${
                    slaMode === 'period'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {pickText('በጊዜ ቆይታ (Period)', 'By Time Period', lang)}
                </button>
                <button
                  type="button"
                  onClick={() => setSlaMode('date')}
                  className={`px-2.5 py-0.5 rounded font-medium ${
                    slaMode === 'date'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {pickText('በቀን ምርጫ', 'Explicit Date', lang)}
                </button>
              </div>
            </div>

            {slaMode === 'period' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ዝግጁ የSLA ደንብ', 'Preset Rule', lang)}
                  </label>
                  <select
                    value={slaRuleId}
                    onChange={(e) => applyPresetRule(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    <option value="">{pickText('ብጁ ጊዜ...', 'Custom period...', lang)}</option>
                    {slaRules.filter((r) => r.enabled).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} ({r.periodValue} {formatPeriodUnit(r.periodUnit, lang)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('የጊዜ ቆይታ', 'SLA Period', lang)}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={slaPeriodValue}
                      onChange={(e) => {
                        setSlaPeriodValue(Number(e.target.value));
                        if (editingTask) setRecomputeDueFromPeriod(true);
                      }}
                      className="w-16 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-mono-tabular"
                    />
                    <select
                      value={slaPeriodUnit}
                      onChange={(e) => {
                        setSlaPeriodUnit(e.target.value as SlaPeriodUnit);
                        if (editingTask) setRecomputeDueFromPeriod(true);
                      }}
                      className="flex-1 px-1.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      <option value="minutes">{pickText('ደቂቃ', 'Minutes', lang)}</option>
                      <option value="hours">{pickText('ሰዓት', 'Hours', lang)}</option>
                      <option value="days">{pickText('ቀን', 'Days', lang)}</option>
                      <option value="business_days">{pickText('የሥራ ቀን', 'Business Days', lang)}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ማስጠንቀቂያ (በፊት)', 'Warn Before', lang)}
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={slaWarningBeforeValue}
                      onChange={(e) => setSlaWarningBeforeValue(Number(e.target.value))}
                      className="w-16 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-mono-tabular"
                    />
                    <select
                      value={slaWarningBeforeUnit}
                      onChange={(e) => setSlaWarningBeforeUnit(e.target.value as SlaWarningUnit)}
                      className="flex-1 px-1.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      <option value="minutes">{pickText('ደቂቃ', 'Min', lang)}</option>
                      <option value="hours">{pickText('ሰዓት', 'Hr', lang)}</option>
                      <option value="days">{pickText('ቀን', 'Day', lang)}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('ሲያልፍ እርምጃ', 'Breach Action', lang)}
                  </label>
                  <select
                    value={slaAutoAction}
                    onChange={(e) => setSlaAutoAction(e.target.value as SlaTriggerAction)}
                    className="w-full px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    <option value="escalate">{pickText('አሳድግ', 'Auto-Escalate', lang)}</option>
                    <option value="delegate">{pickText('አስተላልፍ', 'Auto-Delegate', lang)}</option>
                    <option value="notify_assignee">{pickText('ማሳሰቢያ ላክ', 'Notify Only', lang)}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {pickText('የማሳደጊያ ሰው', 'Target User', lang)}
                  </label>
                  <select
                    value={slaEscalateToUserId}
                    onChange={(e) => setSlaEscalateToUserId(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {pickText(u.nameAm, u.nameEn, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="max-w-sm">
                <EthiopianDatePicker
                  label={pickText('የSLA ማብቂያ ቀን', 'SLA Deadline Date', lang)}
                  valueIso={slaDueIso}
                  onChangeIso={setSlaDueIso}
                  holidays={state.holidays}
                  lang={lang}
                  useEthiopicNumerals={useEthiopicNumerals}
                />
              </div>
            )}

            {editingTask && slaMode === 'period' && (
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recomputeDueFromPeriod}
                  onChange={(e) => setRecomputeDueFromPeriod(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  {pickText(
                    'የማብቂያ ጊዜውን ከአሁን ጀምሮ በአዲሱ ቆይታ እንደገና አስላ',
                    'Recalculate SLA deadline starting from now using this period',
                    lang,
                  )}
                </span>
              </label>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {pickText('የኦዲት ማስታወሻ (አማራጭ)', 'Audit Timeline Note (Optional)', lang)}
            </label>
            <input
              type="text"
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder={pickText('ለምን እንደተፈጠረ/እንደተዘመነ አጭር ማስታወሻ...', 'Short reason recorded in the workflow timeline...', lang)}
              className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="px-3.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              {pickText('ሰርዝ', 'Cancel', lang)}
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white font-semibold"
            >
              {editingTask
                ? pickText('ለውጦችን አስቀምጥ', 'Save Changes', lang)
                : pickText('ተግባር ፍጠር', 'Create Task', lang)}
            </button>
          </div>
        </form>
      )}

      {/* Split Master-Detail View: Task List + Detail View with Visual Audit Trail Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Workflow Tasks List */}
        <div className="lg:col-span-6 space-y-2.5">
          {tasks.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center text-sm text-slate-500">
              {pickText('ምንም የሥራ ፍሰት አልተገኘም።', 'No workflow tasks match this view.', lang)}
            </div>
          ) : (
            tasks.map((wf) => {
              const isSelected = wf.id === selectedTask?.id;
              const eventCount = wf.history?.length || 1;
              return (
                <div
                  key={wf.id}
                  onClick={() => setSelectedTaskId(wf.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTaskId(wf.id);
                    }
                  }}
                  className={`text-left w-full bg-white dark:bg-slate-900 border rounded-lg p-4 transition-colors cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'border-emerald-700 ring-1 ring-emerald-700/30 dark:border-emerald-500'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                          {wf.sourceRef}
                        </span>
                        <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${PRIORITY_STYLE[wf.priority]}`}>
                          {wf.priority}
                        </span>
                        <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${STATUS_STYLE[wf.status]}`}>
                          {wf.status}
                        </span>
                        {wf.slaPeriodValue && wf.slaPeriodUnit && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Clock className="w-2.5 h-2.5" />
                            {wf.slaPeriodValue} {formatPeriodUnit(wf.slaPeriodUnit, lang)}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text leading-snug">
                        {pickText(wf.titleAm, wf.titleEn, lang)}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditTask(wf)}
                          title={pickText('አርትዕ', 'Edit', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-800 hover:border-emerald-700"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTask(wf)}
                          title={pickText('ሰርዝ', 'Delete', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="ethiopic-text truncate max-w-[60%]">
                      {pickText('ተመዳቢ፡ ', 'Assignee: ', lang)}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {pickText(wf.assigneeAm, wf.assigneeEn, lang)}
                      </span>
                      {wf.delegatedToEn && wf.status === 'Delegated' && (
                        <span className="text-sky-700 dark:text-sky-400">
                          {' → '}{pickText(wf.delegatedToAm || wf.delegatedToEn, wf.delegatedToEn, lang)}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-slate-500">
                        <History className="w-3 h-3" />
                        {eventCount}
                      </span>
                      <SlaIndicator
                        dueDateIso={wf.slaDueIso}
                        holidays={state.holidays}
                        lang={lang}
                        useEthiopicNumerals={useEthiopicNumerals}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Workflow Detail View & Visual Audit Trail Timeline */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          {selectedTask && selectedSla ? (
            <>
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
                      {selectedTask.sourceRef}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{selectedTask.sourceType}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${PRIORITY_STYLE[selectedTask.priority]}`}>
                      {selectedTask.priority}
                    </span>
                    <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${STATUS_STYLE[selectedTask.status]}`}>
                      {selectedTask.status}
                    </span>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditTask(selectedTask)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 text-slate-700 dark:text-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{pickText('አርትዕ', 'Edit', lang)}</span>
                    </button>
                  )}
                </div>

                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(selectedTask.titleAm, selectedTask.titleEn, lang)}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pt-1">
                  <div>
                    <span className="font-medium text-slate-500">{pickText('ጠያቂ፡ ', 'Requester: ', lang)}</span>
                    <span className="ethiopic-text">{pickText(selectedTask.requesterAm, selectedTask.requesterEn, lang)}</span>
                  </div>
                  <div>
                    <span className="font-medium text-slate-500">{pickText('ተመዳቢ፡ ', 'Assignee: ', lang)}</span>
                    <span className="ethiopic-text">{pickText(selectedTask.assigneeAm, selectedTask.assigneeEn, lang)}</span>
                  </div>
                  {selectedTask.delegatedToEn && (
                    <div className="sm:col-span-2">
                      <span className="font-medium text-slate-500">{pickText('ተወካይ፡ ', 'Delegated To: ', lang)}</span>
                      <span className="ethiopic-text text-sky-700 dark:text-sky-400">
                        {pickText(selectedTask.delegatedToAm || selectedTask.delegatedToEn, selectedTask.delegatedToEn, lang)}
                      </span>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <span className="font-medium text-slate-500">{pickText('ደንብ፡ ', 'Routing: ', lang)}</span>
                    <span className="ethiopic-text">{pickText(selectedTask.routingRuleAm, selectedTask.routingRuleEn, lang)}</span>
                  </div>
                </div>
              </div>

              {/* SLA Trigger Status & Countdown Bar */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    {pickText('የSLA ጊዜ ሁኔታ', 'SLA Trigger Status', lang)}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                      selectedTask.status === 'Approved' || selectedTask.status === 'Rejected'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : selectedTask.slaBreachTriggeredAtIso || selectedSla.overdue
                          ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                          : selectedTask.slaWarningTriggeredAtIso
                            ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    }`}
                  >
                    {selectedTask.status === 'Approved' || selectedTask.status === 'Rejected'
                      ? pickText('ተጠናቋል', 'Completed', lang)
                      : selectedTask.slaBreachTriggeredAtIso
                        ? pickText('ጊዜ አልፎ ተቀስቅሷል', 'Breach Triggered', lang)
                        : selectedSla.overdue
                          ? pickText('ጊዜው አልፏል', 'Overdue (Pending Check)', lang)
                          : selectedTask.slaWarningTriggeredAtIso
                            ? pickText('ማስጠንቀቂያ ተልኳል', 'Warning Sent', lang)
                            : pickText('በጊዜ ገደብ ውስጥ', 'On Track', lang)}
                  </span>
                </div>

                {selectedTask.status !== 'Approved' && selectedTask.status !== 'Rejected' && (
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        style={{ width: `${selectedSla.percent}%` }}
                        className={`h-full transition-all ${
                          selectedSla.overdue
                            ? 'bg-red-600'
                            : selectedSla.percent >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                      <span>{formatRemainingHuman(selectedSla.remainingMs, lang)}</span>
                      <span>{selectedSla.percent}%</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span>
                    {pickText('ማብቂያ፡ ', 'Due: ', lang)}
                    <DualDateDisplay iso={selectedTask.slaDueIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </span>
                  {selectedTask.slaAutoAction && (
                    <span className="font-mono-tabular text-[10px] text-slate-500">
                      {formatActionLabel(selectedTask.slaAutoAction, lang)}
                    </span>
                  )}
                </div>
              </div>

              {/* Decision Action Bar with Optional Audit Note */}
              {(selectedTask.status === 'Pending' ||
                selectedTask.status === 'Delegated' ||
                selectedTask.status === 'Escalated') &&
                (canApprove || canEdit) && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={decisionNote}
                      onChange={(e) => setDecisionNote(e.target.value)}
                      placeholder={pickText(
                        'የውሳኔ ማስታወሻ ያክሉ (በጊዜ መስመሩ ላይ ይመዘገባል)...',
                        'Add an optional comment recorded on the timeline...',
                        lang,
                      )}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDecision(selectedTask, 'Approved', decisionNote)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{pickText(UI_STRINGS.approve.am, UI_STRINGS.approve.en, lang)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(selectedTask, 'Rejected', decisionNote)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{pickText(UI_STRINGS.reject.am, UI_STRINGS.reject.en, lang)}</span>
                          </button>
                        </>
                      )}
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setDelegateModalTask(selectedTask);
                              setDelegateUserId(
                                activeUsers.find((u) => u.id !== selectedTask.assigneeId)?.id ||
                                  activeUsers[0]?.id ||
                                  'usr-1',
                              );
                              setDelegateNote(decisionNote);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-sky-600 text-slate-700 dark:text-slate-200 rounded-md"
                          >
                            <Forward className="w-3.5 h-3.5 text-sky-600" />
                            <span>{pickText(UI_STRINGS.delegate.am, UI_STRINGS.delegate.en, lang)}</span>
                          </button>
                          {selectedTask.status !== 'Escalated' && (
                            <button
                              type="button"
                              onClick={() => void handleDecision(selectedTask, 'Escalated', decisionNote)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-red-600 text-red-700 dark:text-red-400 rounded-md"
                            >
                              <AlertOctagon className="w-3.5 h-3.5" />
                              <span>{pickText('አሳድግ', 'Escalate', lang)}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

              {/* Visual Audit Trail Timeline */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <WorkflowAuditTimeline
                  workflow={selectedTask}
                  auditLogs={state.auditLogs}
                  lang={lang}
                  useEthiopicNumerals={useEthiopicNumerals}
                />
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              {pickText(
                'ዝርዝሩን እና የኦዲት የጊዜ መስመሩን ለማየት የሥራ ፍሰት ይምረጡ።',
                'Select a workflow task to view details and its audit trail timeline.',
                lang,
              )}
            </div>
          )}
        </div>
      </div>

      {/* Delegate Modal */}
      {delegateModalTask && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDelegateModalTask(null);
          }}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pickText('ተግባር አስተላልፍ (Delegate)', 'Delegate Workflow Task', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setDelegateModalTask(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-300 ethiopic-text">
              {pickText(delegateModalTask.titleAm, delegateModalTask.titleEn, lang)}
            </p>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ተወካይ ይምረጡ', 'Select Delegate', lang)}
              </label>
              <select
                value={delegateUserId}
                onChange={(e) => setDelegateUserId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {pickText(u.nameAm, u.nameEn, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('ማስታወሻ (አማራጭ)', 'Note (Optional)', lang)}
              </label>
              <input
                type="text"
                value={delegateNote}
                onChange={(e) => setDelegateNote(e.target.value)}
                placeholder={pickText('የውክልና ምክንያት...', 'Reason for delegation...', lang)}
                className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDelegateModalTask(null)}
                className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700"
              >
                {pickText('ሰርዝ', 'Cancel', lang)}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onWorkflowDecision(
                      delegateModalTask.id,
                      'Delegated',
                      delegateUserId,
                      delegateNote.trim() || undefined,
                    );
                    setDecisionNote('');
                    setDelegateNote('');
                    setFeedback({
                      type: 'success',
                      text: pickText('ተግባሩ በተሳካ ሁኔታ ተላልፏል።', 'Task delegated successfully.', lang),
                    });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delegation failed' });
                  } finally {
                    setDelegateModalTask(null);
                  }
                }}
                className="px-4 py-1.5 rounded bg-emerald-800 hover:bg-emerald-900 text-white font-semibold"
              >
                {pickText('አስተላልፍ', 'Confirm Delegate', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Task Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmDeleteTask)}
        lang={lang}
        titleEn="Delete Workflow Task?"
        titleAm="የሥራ ፍሰት ይሰረዝ?"
        messageEn={confirmDeleteTask ? `"${confirmDeleteTask.titleEn}" will be permanently deleted.` : ''}
        messageAm={confirmDeleteTask ? `"${confirmDeleteTask.titleAm}" ለዘለቄታው ይሰረዛል።` : ''}
        confirmLabelEn="Delete"
        confirmLabelAm="ሰርዝ"
        cancelLabelEn="Cancel"
        cancelLabelAm="ተው"
        variant="danger"
        onCancel={() => setConfirmDeleteTask(null)}
        onConfirm={async () => {
          if (!confirmDeleteTask) return;
          try {
            await onDeleteWorkflow(confirmDeleteTask.id);
            setFeedback({ type: 'success', text: pickText('የሥራ ፍሰት ተሰርዟል።', 'Workflow task deleted.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
          } finally {
            setConfirmDeleteTask(null);
          }
        }}
      />
    </div>
  );
};
