import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FolderInput,
  GitBranch,
  Play,
  Plus,
  ShieldAlert,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DualDateDisplay } from '../../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../../components/StatusBanner';
import { tLabel as pickText } from '../../lib/i18n';
import type {
  ArchiveDurationUnit,
  ArchiveLifecycleCondition,
  ArchivePolicyRule,
  ArchiveTriggerType,
  DocumentRecord,
  LanguageMode,
} from '../../types/dms';

export interface ArchiveEvaluationMatch {
  docId: string;
  refNumber: string;
  titleEn: string;
  titleAm: string;
  currentStatus: DocumentRecord['status'];
  ruleId: string;
  ruleCode: string;
  ruleNameEn: string;
  reasonEn: string;
  targetFolderPath?: string;
  blockedByLegalHold: boolean;
}

export interface ArchiveEvaluationSummary {
  dryRun: boolean;
  checked: number;
  rulesEvaluated: number;
  matched: number;
  archived: number;
  skippedLegalHold: number;
  checkedAtIso: string;
  matches: ArchiveEvaluationMatch[];
}

interface ArchivePoliciesViewProps {
  policies: ArchivePolicyRule[];
  lastCheckIso?: string;
  totalDocuments: number;
  archivedDocuments: number;
  legalHoldDocuments: number;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  canManage: boolean;
  onCreatePolicy: (payload: Partial<ArchivePolicyRule>) => Promise<void>;
  onUpdatePolicy: (id: string, patch: Partial<ArchivePolicyRule>) => Promise<void>;
  onDeletePolicy: (id: string) => Promise<void>;
  onEvaluatePolicies: (dryRun: boolean) => Promise<ArchiveEvaluationSummary>;
}

const CATEGORIES: ('All' | DocumentRecord['category'])[] = [
  'All',
  'Policy',
  'Directive',
  'Report',
  'Contract',
  'Memo',
  'SOP Artifact',
];

const CLASSIFICATIONS: ('All' | DocumentRecord['classification'])[] = [
  'All',
  'Public',
  'Internal',
  'Confidential',
  'Restricted',
];

const STATUS_SCOPES: ArchivePolicyRule['appliesToStatus'][] = [
  'Any Non-Archived',
  'Active',
  'In Review',
];

const LIFECYCLE_CONDITIONS: {
  value: ArchiveLifecycleCondition;
  labelEn: string;
  labelAm: string;
}[] = [
  {
    value: 'signature_workflow_completed',
    labelEn: 'Digital Signature Workflow Completed',
    labelAm: 'የዲጂታል ፊርማ ሂደት ሲጠናቀቅ',
  },
  {
    value: 'workflow_approved',
    labelEn: 'Linked Approval Workflow Reached Approved',
    labelAm: 'የተያያዘው የማጽደቅ ሂደት ሲጸድቅ',
  },
  {
    value: 'retention_elapsed',
    labelEn: 'Document Retention Schedule Elapsed',
    labelAm: 'የሰነድ ማቆያ ጊዜ ሲያልፍ',
  },
];

const DEFAULT_FORM = {
  code: '',
  nameEn: '',
  nameAm: '',
  descriptionEn: '',
  triggerType: 'duration' as ArchiveTriggerType,
  durationValue: 365,
  durationUnit: 'days' as ArchiveDurationUnit,
  dateField: 'updatedAtIso' as 'createdAtIso' | 'updatedAtIso',
  lifecycleCondition: 'signature_workflow_completed' as ArchiveLifecycleCondition,
  appliesToCategory: 'All' as 'All' | DocumentRecord['category'],
  appliesToClassification: 'All' as 'All' | DocumentRecord['classification'],
  appliesToStatus: 'Active' as ArchivePolicyRule['appliesToStatus'],
  moveToFolderPath: '/Archives/Auto-Archived',
  enabled: true,
};

export const ArchivePoliciesView: React.FC<ArchivePoliciesViewProps> = ({
  policies,
  lastCheckIso,
  totalDocuments,
  archivedDocuments,
  legalHoldDocuments,
  lang,
  useEthiopicNumerals,
  canManage,
  onCreatePolicy,
  onUpdatePolicy,
  onDeletePolicy,
  onEvaluatePolicies,
}) => {
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [evaluating, setEvaluating] = useState<'dry' | 'run' | null>(null);
  const [lastSummary, setLastSummary] = useState<ArchiveEvaluationSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivePolicyRule | null>(null);

  const enabledCount = useMemo(() => policies.filter((p) => p.enabled).length, [policies]);
  const totalAutoArchived = useMemo(
    () => policies.reduce((acc, p) => acc + (p.archivedCount || 0), 0),
    [policies]
  );

  const openCreate = () => {
    const nextNum = String(policies.length + 1).padStart(2, '0');
    setEditingId(null);
    setForm({ ...DEFAULT_FORM, code: `ARC-${nextNum}` });
    setFormOpen(true);
  };

  const openEdit = (rule: ArchivePolicyRule) => {
    setEditingId(rule.id);
    setForm({
      code: rule.code,
      nameEn: rule.nameEn,
      nameAm: rule.nameAm,
      descriptionEn: rule.descriptionEn || '',
      triggerType: rule.triggerType,
      durationValue: rule.durationValue || 365,
      durationUnit: rule.durationUnit || 'days',
      dateField: rule.dateField || 'updatedAtIso',
      lifecycleCondition: rule.lifecycleCondition || 'signature_workflow_completed',
      appliesToCategory: rule.appliesToCategory,
      appliesToClassification: rule.appliesToClassification,
      appliesToStatus: rule.appliesToStatus,
      moveToFolderPath: rule.moveToFolderPath || '',
      enabled: rule.enabled,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameEn.trim()) {
      setFeedback({ type: 'error', text: 'Policy name is required.' });
      return;
    }
    if (form.moveToFolderPath.trim() && (!form.moveToFolderPath.trim().startsWith('/') || form.moveToFolderPath.includes('..'))) {
      setFeedback({
        type: 'error',
        text: 'Destination archive folder must start with "/" and cannot contain "..".',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Partial<ArchivePolicyRule> = {
        code: form.code.trim().toUpperCase() || undefined,
        nameEn: form.nameEn.trim(),
        nameAm: (form.nameAm || form.nameEn).trim(),
        descriptionEn: form.descriptionEn.trim() || undefined,
        triggerType: form.triggerType,
        durationValue: form.triggerType === 'duration' ? Number(form.durationValue) : undefined,
        durationUnit: form.triggerType === 'duration' ? form.durationUnit : undefined,
        dateField: form.triggerType === 'duration' ? form.dateField : undefined,
        lifecycleCondition: form.triggerType === 'lifecycle_stage' ? form.lifecycleCondition : undefined,
        appliesToCategory: form.appliesToCategory,
        appliesToClassification: form.appliesToClassification,
        appliesToStatus: form.appliesToStatus,
        moveToFolderPath: form.moveToFolderPath.trim() || undefined,
        enabled: form.enabled,
        respectLegalHold: true,
      };
      if (editingId) {
        await onUpdatePolicy(editingId, payload);
        setFeedback({ type: 'success', text: `Archive policy ${payload.code || ''} updated.` });
      } else {
        await onCreatePolicy(payload);
        setFeedback({ type: 'success', text: `Archive policy ${payload.code || ''} created.` });
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save archive policy.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: ArchivePolicyRule) => {
    if (!canManage) return;
    setFeedback(null);
    try {
      await onUpdatePolicy(rule.id, { enabled: !rule.enabled });
      setFeedback({
        type: 'success',
        text: `${rule.code} ${!rule.enabled ? 'enabled' : 'paused'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update policy status.',
      });
    }
  };

  const handleEvaluate = async (dryRun: boolean) => {
    if (!canManage) return;
    setEvaluating(dryRun ? 'dry' : 'run');
    setFeedback(null);
    try {
      const summary = await onEvaluatePolicies(dryRun);
      setLastSummary(summary);
      if (dryRun) {
        setFeedback({
          type: 'success',
          text: `Dry run checked ${summary.checked} active records across ${summary.rulesEvaluated} enabled rules: ${summary.matched} eligible for archive${summary.skippedLegalHold > 0 ? `, ${summary.skippedLegalHold} protected by Legal Hold` : ''}.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Policy engine ran on ${summary.checked} records: ${summary.archived} archived${summary.skippedLegalHold > 0 ? `, ${summary.skippedLegalHold} skipped due to Legal Hold` : ''}.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Archive policy evaluation failed.',
      });
    } finally {
      setEvaluating(null);
    }
  };

  const describeTrigger = (rule: ArchivePolicyRule) => {
    if (rule.triggerType === 'duration') {
      const fieldLabel =
        rule.dateField === 'createdAtIso'
          ? pickText({ am: 'ከተፈጠረበት', en: 'after creation' }, lang)
          : pickText({ am: 'ከመጨረሻ ማሻሻያ', en: 'after last update' }, lang);
      return `${rule.durationValue} ${rule.durationUnit} ${fieldLabel}`;
    }
    const found = LIFECYCLE_CONDITIONS.find((c) => c.value === rule.lifecycleCondition);
    return found ? pickText({ am: found.labelAm, en: found.labelEn }, lang) : rule.lifecycleCondition || 'Lifecycle completion';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-display font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Archive className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            {pickText(
              { am: 'ራስ-ሰር የማህደር ፖሊሲ ሞተር', en: 'Automated Archival Policy Engine' },
              lang
            )}
          </h3>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            {pickText(
              {
                am: 'በቆይታ ጊዜ ወይም በሕይወት ዑደት ደረጃ መጠናቀቅ ላይ ተመስርተው ሰነዶችን በራስ-ሰር ወደ ማህደር የሚያዛውሩ ደንቦችን ያዘጋጁ። በሕግ የታገዱ ሰነዶች ሁልጊዜ ይጠበቃሉ።',
                en: 'Define rules that automatically transition documents to Archived status after a duration or lifecycle completion. Records under Legal Hold are always protected.',
              },
              lang
            )}
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={evaluating !== null}
              onClick={() => handleEvaluate(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5" />
              {evaluating === 'dry'
                ? pickText({ am: 'በመፈተሽ ላይ...', en: 'Previewing...' }, lang)
                : pickText({ am: 'ተዛማጆችን አስቀድመህ እይ', en: 'Preview Matches (Dry Run)' }, lang)}
            </button>
            <button
              type="button"
              disabled={evaluating !== null}
              onClick={() => handleEvaluate(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {evaluating === 'run'
                ? pickText({ am: 'በማስኬድ ላይ...', en: 'Running...' }, lang)
                : pickText({ am: 'አሁን አስኪድ', en: 'Run Engine Now' }, lang)}
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
            >
              <Plus className="w-3.5 h-3.5" />
              {pickText({ am: 'አዲስ ፖሊሲ', en: 'New Policy Rule' }, lang)}
            </button>
          </div>
        )}
      </div>

      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] p-3.5">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            {pickText({ am: 'ንቁ ፖሊሲዎች', en: 'Enabled Policies' }, lang)}
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono-tabular text-[var(--color-text-primary)]">
            {enabledCount} <span className="text-xs font-normal text-[var(--color-text-secondary)]">/ {policies.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] p-3.5">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            {pickText({ am: 'በማህደር የተቀመጡ ሰነዶች', en: 'Archived Documents' }, lang)}
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono-tabular text-[var(--color-text-primary)]">
            {archivedDocuments} <span className="text-xs font-normal text-[var(--color-text-secondary)]">/ {totalDocuments}</span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] p-3.5">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            {pickText({ am: 'በራስ-ሰር የተዛወሩ', en: 'Auto-Archived Total' }, lang)}
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
            {totalAutoArchived}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] p-3.5">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            {pickText({ am: 'በሕግ እገዳ የተጠበቁ', en: 'Protected (Legal Hold)' }, lang)}
          </div>
          <div className="mt-1 text-xl font-display font-bold font-mono-tabular text-amber-700 dark:text-amber-400">
            {legalHoldDocuments}
          </div>
        </div>
      </div>

      {lastCheckIso && (
        <div className="text-[11px] text-[var(--color-text-secondary)] flex items-center gap-2">
          <Clock className="w-3.5 h-3.5" />
          <span>{pickText({ am: 'የመጨረሻ ራስ-ሰር ፍተሻ፡', en: 'Last automated run:' }, lang)}</span>
          <DualDateDisplay iso={lastCheckIso} useEthiopicNumerals={useEthiopicNumerals} compact />
        </div>
      )}

      {/* Dry-run / Execution preview results */}
      {lastSummary && (
        <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-card)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--color-surface-muted)] border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
              {lastSummary.dryRun ? (
                <Eye className="w-3.5 h-3.5 text-sky-600" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              )}
              {lastSummary.dryRun
                ? pickText({ am: 'የሙከራ ፍተሻ ውጤት', en: 'Dry Run Preview Results' }, lang)
                : pickText({ am: 'የፖሊሲ አፈጻጸም ውጤት', en: 'Policy Execution Results' }, lang)}
              <span className="text-[11px] font-normal text-[var(--color-text-secondary)]">
                ({lastSummary.matched} matched · {lastSummary.archived} archived · {lastSummary.skippedLegalHold} legal hold)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastSummary(null)}
              className="p-1 rounded hover:bg-[var(--color-surface-card)] text-[var(--color-text-secondary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {lastSummary.matches.length === 0 ? (
            <div className="p-4 text-xs text-[var(--color-text-secondary)]">
              {pickText(
                {
                  am: 'በአሁኑ ጊዜ ከነቃ ፖሊሲ ጋር የሚዛመድ ሰነድ የለም።',
                  en: 'No active documents currently match any enabled archival policy.',
                },
                lang
              )}
            </div>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)] max-h-60 overflow-y-auto">
              {lastSummary.matches.map((m) => (
                <div key={`${m.ruleId}-${m.docId}`} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-medium text-[var(--color-text-primary)]">
                      <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400 mr-1.5">{m.refNumber}</span>
                      {pickText({ am: m.titleAm, en: m.titleEn }, lang)}
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                      {m.ruleCode} · {m.reasonEn}
                      {m.targetFolderPath ? ` → ${m.targetFolderPath}` : ''}
                    </div>
                  </div>
                  {m.blockedByLegalHold ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-medium">
                      <ShieldAlert className="w-3 h-3" />
                      Legal Hold Skipped
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-medium">
                      {lastSummary.dryRun ? 'Eligible to Archive' : 'Archived'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Rule Modal Drawer (inline panel) */}
      {formOpen && canManage && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-emerald-700/30 bg-[var(--color-surface-card)] p-4 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-2.5">
            <h4 className="text-sm font-display font-bold text-[var(--color-text-primary)]">
              {editingId
                ? pickText({ am: 'የማህደር ፖሊሲ አርትዕ', en: 'Edit Archive Policy Rule' }, lang)
                : pickText({ am: 'አዲስ የማህደር ፖሊሲ ፍጠር', en: 'Create Archive Policy Rule' }, lang)}
            </h4>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 rounded hover:bg-[var(--color-surface-muted)] text-[var(--color-text-secondary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Policy Code
              </label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="ARC-04"
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs font-mono-tabular text-[var(--color-text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Rule Name (English) *
              </label>
              <input
                type="text"
                required
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                placeholder="Archive directives after 2 years"
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Rule Name (Amharic)
              </label>
              <input
                type="text"
                value={form.nameAm}
                onChange={(e) => setForm({ ...form, nameAm: e.target.value })}
                placeholder="ከ2 ዓመት በኋላ መመሪያዎችን ማህደር ማድረግ"
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs ethiopic-text text-[var(--color-text-primary)]"
              />
            </div>
          </div>

          {/* Trigger Type */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Trigger Condition Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, triggerType: 'duration' })}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
                    form.triggerType === 'duration'
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Duration Elapsed
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, triggerType: 'lifecycle_stage' })}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
                    form.triggerType === 'lifecycle_stage'
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-[var(--color-border-subtle)] text-[var(--color-text-secondary)]'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Lifecycle Stage
                </button>
              </div>
            </div>

            {form.triggerType === 'duration' ? (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    After *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={36500}
                    required
                    value={form.durationValue}
                    onChange={(e) => setForm({ ...form, durationValue: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-2 text-xs font-mono-tabular text-[var(--color-text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Unit
                  </label>
                  <select
                    value={form.durationUnit}
                    onChange={(e) => setForm({ ...form, durationUnit: e.target.value as ArchiveDurationUnit })}
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2 py-2 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="days">Days</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Measured From
                  </label>
                  <select
                    value={form.dateField}
                    onChange={(e) => setForm({ ...form, dateField: e.target.value as 'createdAtIso' | 'updatedAtIso' })}
                    className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2 py-2 text-xs text-[var(--color-text-primary)]"
                  >
                    <option value="updatedAtIso">Last Updated</option>
                    <option value="createdAtIso">Created Date</option>
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                  Completion Milestone
                </label>
                <select
                  value={form.lifecycleCondition}
                  onChange={(e) =>
                    setForm({ ...form, lifecycleCondition: e.target.value as ArchiveLifecycleCondition })
                  }
                  className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-2 text-xs text-[var(--color-text-primary)]"
                >
                  {LIFECYCLE_CONDITIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {pickText({ am: c.labelAm, en: c.labelEn }, lang)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Scope Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Document Category
              </label>
              <select
                value={form.appliesToCategory}
                onChange={(e) =>
                  setForm({ ...form, appliesToCategory: e.target.value as 'All' | DocumentRecord['category'] })
                }
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Classification
              </label>
              <select
                value={form.appliesToClassification}
                onChange={(e) =>
                  setForm({
                    ...form,
                    appliesToClassification: e.target.value as 'All' | DocumentRecord['classification'],
                  })
                }
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
              >
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Source Status
              </label>
              <select
                value={form.appliesToStatus}
                onChange={(e) =>
                  setForm({ ...form, appliesToStatus: e.target.value as ArchivePolicyRule['appliesToStatus'] })
                }
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs text-[var(--color-text-primary)]"
              >
                {STATUS_SCOPES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--color-text-secondary)] mb-1">
                Move to Archive Folder (optional)
              </label>
              <input
                type="text"
                value={form.moveToFolderPath}
                onChange={(e) => setForm({ ...form, moveToFolderPath: e.target.value })}
                placeholder="/Archives/Annual-Reports"
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-bg)] px-2.5 py-1.5 text-xs font-mono-tabular text-[var(--color-text-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-subtle)]">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              Enable policy for periodic automatic execution
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-[var(--color-border-subtle)] text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Policy'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Rules List */}
      <div className="space-y-2.5">
        {policies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--color-border-subtle)] p-8 text-center text-xs text-[var(--color-text-secondary)]">
            No archival policy rules configured yet.
          </div>
        ) : (
          policies.map((rule) => (
            <div
              key={rule.id}
              className={`rounded-xl border bg-[var(--color-surface-card)] p-4 transition-colors ${
                rule.enabled
                  ? 'border-[var(--color-border-subtle)]'
                  : 'border-[var(--color-border-subtle)] opacity-70'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono-tabular font-bold text-[var(--color-text-primary)]">
                      {rule.code}
                    </span>
                    <span className="text-sm font-semibold text-[var(--color-text-primary)] ethiopic-text">
                      {pickText({ am: rule.nameAm, en: rule.nameEn }, lang)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                        rule.enabled
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {rule.enabled ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  {rule.descriptionEn && (
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {pickText({ am: rule.descriptionAm || rule.descriptionEn, en: rule.descriptionEn }, lang)}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-[var(--color-text-secondary)]">
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--color-text-primary)]">
                      {rule.triggerType === 'duration' ? (
                        <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <GitBranch className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                      )}
                      {describeTrigger(rule)}
                    </span>
                    <span>Category: <strong>{rule.appliesToCategory}</strong></span>
                    <span>Class: <strong>{rule.appliesToClassification}</strong></span>
                    <span>Status: <strong>{rule.appliesToStatus}</strong></span>
                    {rule.moveToFolderPath && (
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <FolderInput className="w-3 h-3" />
                        {rule.moveToFolderPath}
                      </span>
                    )}
                    <span className="font-mono-tabular">
                      Archived: <strong>{rule.archivedCount || 0}</strong>
                    </span>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggle(rule)}
                      title={rule.enabled ? 'Pause rule' : 'Enable rule'}
                      className="p-1.5 rounded-lg border border-[var(--color-border-subtle)] hover:bg-[var(--color-surface-muted)] text-[var(--color-text-primary)]"
                    >
                      {rule.enabled ? (
                        <ToggleRight className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <ToggleLeft className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      title="Edit policy"
                      className="p-1.5 rounded-lg border border-[var(--color-border-subtle)] hover:bg-[var(--color-surface-muted)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rule)}
                      title="Delete policy"
                      className="p-1.5 rounded-lg border border-[var(--color-border-subtle)] hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        titleEn={`Delete Policy ${deleteTarget?.code || ''}?`}
        titleAm={`ፖሊሲ ${deleteTarget?.code || ''} ይሰረዝ?`}
        messageEn="This removes the automated archival rule. Previously archived documents will remain in Archive status."
        messageAm="ይህ ራስ-ሰር የማህደር ፖሊሲን ይሰርዛል። ቀደም ብለው በማህደር የተቀመጡ ሰነዶች እንዳሉ ይቆያሉ።"
        confirmLabelEn="Delete Policy"
        confirmLabelAm="ፖሊሲ ሰርዝ"
        variant="danger"
        lang={lang}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          try {
            await onDeletePolicy(target.id);
            setFeedback({ type: 'success', text: `Deleted policy ${target.code}.` });
          } catch (err) {
            setFeedback({
              type: 'error',
              text: err instanceof Error ? err.message : 'Failed to delete policy.',
            });
          }
        }}
      />
    </div>
  );
};
