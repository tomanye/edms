import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Clock,
  GitBranch,
  Layers,
  PenLine,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import { ConfirmDialog } from './ConfirmDialog';
import { DualDateDisplay } from './DualDateDisplay';
import { EthiopianDatePicker } from './EthiopianDatePicker';
import type {
  DocumentRecord,
  DocumentSignatureWorkflow,
  EthiopianHoliday,
  LanguageMode,
  SignatureStageStatus,
  SignatureWorkflowMode,
  SignatureWorkflowStatus,
  UserAccount,
} from '../types/dms';

export interface CreateSignatureWorkflowPayload {
  titleEn: string;
  titleAm: string;
  mode: SignatureWorkflowMode;
  dueDateIso?: string;
  messageEn?: string;
  messageAm?: string;
  stages: Array<{
    signerId: string;
    stageLabelEn: string;
    stageLabelAm: string;
    required: boolean;
  }>;
}

interface SignatureWorkflowPanelProps {
  document: DocumentRecord;
  users: UserAccount[];
  holidays: EthiopianHoliday[];
  activeUser: UserAccount;
  canRequest: boolean;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onCreateWorkflow: (docId: string, payload: CreateSignatureWorkflowPayload) => Promise<void>;
  onRespondStage: (
    docId: string,
    wfId: string,
    payload: { stageId: string; decision: 'sign' | 'decline'; comment?: string },
  ) => Promise<void>;
  onRemindWorkflow: (docId: string, wfId: string) => Promise<void>;
  onDeleteWorkflow: (docId: string, wfId: string) => Promise<void>;
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

const WF_STATUS_STYLE: Record<SignatureWorkflowStatus, string> = {
  'In Progress': 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Declined: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

const STAGE_STATUS_STYLE: Record<SignatureStageStatus, string> = {
  Queued: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  Active: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Signed: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  Declined: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-500 dark:border-slate-700',
};

export const SignatureWorkflowPanel: React.FC<SignatureWorkflowPanelProps> = ({
  document: doc,
  users,
  holidays,
  activeUser,
  canRequest,
  lang,
  useEthiopicNumerals,
  onCreateWorkflow,
  onRespondStage,
  onRemindWorkflow,
  onDeleteWorkflow,
  onNotify,
}) => {
  const activeUsers = useMemo(() => users.filter((u) => u.active), [users]);
  const workflows = doc.signatureWorkflows || [];

  const [showBuilder, setShowBuilder] = useState(false);
  const [mode, setMode] = useState<SignatureWorkflowMode>('sequential');
  const [titleEn, setTitleEn] = useState(`Signature Request — ${doc.refNumber}`);
  const [titleAm, setTitleAm] = useState(`የፊርማ ጥያቄ — ${doc.refNumber}`);
  const [messageEn, setMessageEn] = useState('');
  const [dueDateIso, setDueDateIso] = useState(new Date(Date.now() + 5 * 86400000).toISOString());
  const [draftStages, setDraftStages] = useState<
    Array<{ key: string; signerId: string; stageLabelEn: string; stageLabelAm: string; required: boolean }>
  >(() => {
    const first = activeUsers[0]?.id || 'usr-1';
    const second = activeUsers.find((u) => u.id !== first)?.id;
    const init = [
      {
        key: 'st-1',
        signerId: first,
        stageLabelEn: 'Initial Reviewer',
        stageLabelAm: 'የመጀመሪያ ገምጋሚ',
        required: true,
      },
    ];
    if (second) {
      init.push({
        key: 'st-2',
        signerId: second,
        stageLabelEn: 'Final Approver',
        stageLabelAm: 'የመጨረሻ አጽዳቂ',
        required: true,
      });
    }
    return init;
  });

  const [stageComments, setStageComments] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRemoveWf, setConfirmRemoveWf] = useState<DocumentSignatureWorkflow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const openBuilder = () => {
    setFormError(null);
    setTitleEn(`Signature Request — ${doc.refNumber}`);
    setTitleAm(`የፊርማ ጥያቄ — ${doc.refNumber}`);
    setMessageEn('');
    setShowBuilder(true);
  };

  const addDraftStage = () => {
    const usedIds = new Set(draftStages.map((s) => s.signerId));
    const nextUser = activeUsers.find((u) => !usedIds.has(u.id));
    if (!nextUser) {
      setFormError(
        pickText(
          'ሁሉም ንቁ ተጠቃሚዎች አስቀድመው ተጨምረዋል።',
          'All active stakeholders have already been added.',
          lang,
        ),
      );
      return;
    }
    setFormError(null);
    setDraftStages((prev) => [
      ...prev,
      {
        key: `st-${Date.now()}`,
        signerId: nextUser.id,
        stageLabelEn: `Stage ${prev.length + 1} Signer`,
        stageLabelAm: `ደረጃ ${prev.length + 1} ፈራሚ`,
        required: true,
      },
    ]);
  };

  const moveStage = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= draftStages.length) return;
    setDraftStages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (draftStages.length === 0) {
      setFormError(pickText('ቢያንስ አንድ ፈራሚ ይምረጡ።', 'Please add at least one signer.', lang));
      return;
    }
    const uniqueIds = new Set(draftStages.map((s) => s.signerId));
    if (uniqueIds.size !== draftStages.length) {
      setFormError(
        pickText(
          'አንድ ተጠቃሚ በተመሳሳይ የፊርማ ሂደት ውስጥ ሁለት ጊዜ መመረጥ አይችልም።',
          'Duplicate signers are not allowed in the same signature workflow.',
          lang,
        ),
      );
      return;
    }

    setBusyKey('create');
    try {
      await onCreateWorkflow(doc.id, {
        titleEn: titleEn.trim() || `Signature Request — ${doc.refNumber}`,
        titleAm: titleAm.trim() || titleEn.trim() || `የፊርማ ጥያቄ — ${doc.refNumber}`,
        mode,
        dueDateIso,
        messageEn: messageEn.trim() || undefined,
        messageAm: messageEn.trim() || undefined,
        stages: draftStages.map((s) => ({
          signerId: s.signerId,
          stageLabelEn: s.stageLabelEn.trim() || 'Signer',
          stageLabelAm: s.stageLabelAm.trim() || s.stageLabelEn.trim() || 'ፈራሚ',
          required: s.required,
        })),
      });
      setShowBuilder(false);
      onNotify?.(
        'success',
        pickText(
          'ባለ ብዙ ደረጃ የዲጂታል ፊርማ ጥያቄ ተጀምሯል።',
          `Started ${mode} multi-stage signature workflow (${draftStages.length} stakeholder${draftStages.length === 1 ? '' : 's'}).`,
          lang,
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start signature workflow.';
      setFormError(msg);
      onNotify?.('error', msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleStageAction = async (
    wfId: string,
    stageId: string,
    decision: 'sign' | 'decline',
  ) => {
    setBusyKey(`${wfId}-${stageId}-${decision}`);
    try {
      await onRespondStage(doc.id, wfId, {
        stageId,
        decision,
        comment: (stageComments[stageId] || '').trim() || undefined,
      });
      setStageComments((prev) => ({ ...prev, [stageId]: '' }));
      onNotify?.(
        'success',
        decision === 'sign'
          ? pickText('ደረጃው በዲጂታል ፊርማ ጸድቋል።', 'Stage signed and verification hash embedded.', lang)
          : pickText('የፊርማ ደረጃው ውድቅ ተደርጓል።', 'Signature stage declined.', lang),
      );
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Could not submit response.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>{pickText('ባለ ብዙ ደረጃ የዲጂታል ፊርማ ፍሰት', 'Multi-Stage Signature Workflows', lang)}</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {pickText(
              'ከብዙ ባለድርሻ አካላት በተከታታይ ወይም በአንድ ጊዜ (ትይዩ) ፊርማ ይጠይቁ።',
              'Route this document to multiple stakeholders using sequential or parallel signing.',
              lang,
            )}
          </p>
        </div>

        {canRequest && (
          <button
            type="button"
            onClick={() => (showBuilder ? setShowBuilder(false) : openBuilder())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md shrink-0"
          >
            {showBuilder ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>
              {showBuilder
                ? pickText('ዝጋ', 'Close', lang)
                : pickText('ፊርማ ጠይቅ', 'Request Signatures', lang)}
            </span>
          </button>
        )}
      </div>

      {/* Request Builder Form */}
      {showBuilder && canRequest && (
        <form
          onSubmit={handleCreate}
          className="border border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/15 rounded-lg p-4 space-y-3.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 dark:border-emerald-900 pb-2.5">
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">
              {pickText('አዲስ የፊርማ ጥያቄ አዘጋጅ', 'New Multi-Stage Signature Request', lang)}
            </h4>

            {/* Sequential vs Parallel Toggle */}
            <div className="inline-flex p-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                onClick={() => setMode('sequential')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium ${
                  mode === 'sequential'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span>{pickText('በተከታታይ (Sequential)', 'Sequential', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('parallel')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium ${
                  mode === 'parallel'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>{pickText('በትይዩ (Parallel)', 'Parallel', lang)}</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            {mode === 'sequential'
              ? pickText(
                  'ተከታታይ ሁነታ፡ እያንዳንዱ ባለድርሻ በቅደም ተከተል (1 → 2 → 3) ሲፈርም ቀጣዩ በራስ-ሰር ይነቃል።',
                  'Sequential mode: Stakeholders sign strictly in order (1 → 2 → 3). Each next stage activates automatically once the prior signer approves.',
                  lang,
                )
              : pickText(
                  'ትይዩ ሁነታ፡ ሁሉም ባለድርሻ አካላት በአንድ ጊዜ ማሳወቂያ ይደርሳቸዋል እና በማንኛውም ቅደም ተከተል መፈረም ይችላሉ።',
                  'Parallel mode: All stakeholders are notified immediately and can sign simultaneously in any order.',
                  lang,
                )}
          </p>

          {formError && (
            <div className="px-3 py-2 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('የጥያቄ ርዕስ (English)', 'Request Title (English)', lang)} *
              </label>
              <input
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('የጥያቄ ርዕስ (አማርኛ)', 'Request Title (Amharic)', lang)}
              </label>
              <input
                type="text"
                value={titleAm}
                onChange={(e) => setTitleAm(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md ethiopic-text"
              />
            </div>
          </div>

          {/* Stakeholder Stages Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {pickText('ፈራሚ ባለድርሻ አካላት', 'Signing Stakeholders', lang)} ({draftStages.length})
              </span>
              <button
                type="button"
                onClick={addDraftStage}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 rounded"
              >
                <Plus className="w-3 h-3" />
                <span>{pickText('ፈራሚ ጨምር', 'Add Signer', lang)}</span>
              </button>
            </div>

            <div className="space-y-2">
              {draftStages.map((st, idx) => (
                <div
                  key={st.key}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2.5 flex flex-wrap items-center gap-2"
                >
                  <span className="w-6 h-6 rounded-full bg-emerald-800 text-white text-[11px] font-mono-tabular font-bold flex items-center justify-center shrink-0">
                    {mode === 'sequential' ? idx + 1 : '•'}
                  </span>

                  <select
                    value={st.signerId}
                    onChange={(e) =>
                      setDraftStages((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, signerId: e.target.value } : row)),
                      )
                    }
                    className="flex-1 min-w-[160px] px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-xs"
                  >
                    {activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {pickText(u.nameAm, u.nameEn, lang)} ({u.roleId.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={lang === 'am' ? st.stageLabelAm : st.stageLabelEn}
                    onChange={(e) =>
                      setDraftStages((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? lang === 'am'
                              ? { ...row, stageLabelAm: e.target.value, stageLabelEn: row.stageLabelEn || e.target.value }
                              : { ...row, stageLabelEn: e.target.value, stageLabelAm: row.stageLabelAm || e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder={pickText('የደረጃ ሚና (ለምሳሌ፡ ሕግ ገምጋሚ)', 'Stage Role (e.g. Legal Reviewer)', lang)}
                    className="w-40 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-xs"
                  />

                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={st.required}
                      onChange={(e) =>
                        setDraftStages((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, required: e.target.checked } : row)),
                        )
                      }
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    <span>{pickText('ግዴታ', 'Required', lang)}</span>
                  </label>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {mode === 'sequential' && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStage(idx, -1)}
                          aria-label="Move stage up"
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftStages.length - 1}
                          onClick={() => moveStage(idx, 1)}
                          aria-label="Move stage down"
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={draftStages.length <= 1}
                      onClick={() => setDraftStages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove signer"
                      className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <EthiopianDatePicker
              label={pickText('የማጠናቀቂያ ቀን (አማራጭ)', 'Due Date (Optional)', lang)}
              valueIso={dueDateIso}
              onChangeIso={setDueDateIso}
              holidays={holidays}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
            />
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                {pickText('መልዕክት / መመሪያ (አማራጭ)', 'Instructions (Optional)', lang)}
              </label>
              <input
                type="text"
                value={messageEn}
                onChange={(e) => setMessageEn(e.target.value)}
                placeholder={pickText('ለፈራሚዎች አጭር መመሪያ...', 'Note for stakeholders...', lang)}
                className="w-full px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-900">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              {pickText('ሰርዝ', 'Cancel', lang)}
            </button>
            <button
              type="submit"
              disabled={busyKey === 'create'}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white font-semibold disabled:opacity-50"
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>
                {busyKey === 'create'
                  ? pickText('በመላክ ላይ...', 'Sending...', lang)
                  : pickText('የፊርማ ፍሰት ጀምር', 'Launch Signature Workflow', lang)}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Existing Signature Workflows List */}
      {workflows.length === 0 ? (
        <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center space-y-1.5 text-xs text-slate-500">
          <UserCheck className="w-6 h-6 mx-auto text-slate-400" />
          <p className="font-medium text-slate-700 dark:text-slate-300">
            {pickText('ለዚህ ሰነድ ገና የፊርማ ጥያቄ አልተጀመረም', 'No multi-stage signature workflows yet', lang)}
          </p>
          <p>
            {pickText(
              'ከላይ ያለውን "ፊርማ ጠይቅ" ቁልፍ በመጫን ተከታታይ ወይም ትይዩ ፊርማ ያስጀምሩ።',
              'Click "Request Signatures" above to assign sequential or parallel stakeholders.',
              lang,
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {workflows.map((wf) => {
            const signedCount = wf.stages.filter((s) => s.status === 'Signed').length;
            const totalCount = wf.stages.length;
            const pct = totalCount > 0 ? Math.round((signedCount / totalCount) * 100) : 0;
            const canManageWf =
              canRequest || wf.requesterId === activeUser.id || activeUser.roleId === 'super_admin';

            return (
              <div
                key={wf.id}
                className="border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden"
              >
                {/* Workflow Card Header */}
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded border font-semibold ${WF_STATUS_STYLE[wf.status]}`}>
                          {wf.status}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium">
                          {wf.mode === 'sequential' ? <GitBranch className="w-2.5 h-2.5" /> : <Layers className="w-2.5 h-2.5" />}
                          {wf.mode === 'sequential'
                            ? pickText('ተከታታይ', 'Sequential', lang)
                            : pickText('ትይዩ', 'Parallel', lang)}
                        </span>
                        <span className="font-mono-tabular text-slate-500">{wf.documentVersion}</span>
                      </div>
                      <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                        {pickText(wf.titleAm, wf.titleEn, lang)}
                      </h5>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span>
                          {pickText('ጠያቂ፡ ', 'Requested by: ', lang)}
                          {pickText(wf.requesterNameAm, wf.requesterNameEn, lang)}
                        </span>
                        <span>·</span>
                        <DualDateDisplay iso={wf.createdAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                      </div>
                    </div>

                    {canManageWf && (
                      <div className="flex items-center gap-1 shrink-0">
                        {wf.status === 'In Progress' && (
                          <button
                            type="button"
                            disabled={busyKey === `rem-${wf.id}`}
                            onClick={async () => {
                              setBusyKey(`rem-${wf.id}`);
                              try {
                                await onRemindWorkflow(doc.id, wf.id);
                                onNotify?.(
                                  'success',
                                  pickText('ለንቁ ፈራሚዎች ማሳሰቢያ ተልኳል።', 'Reminder sent to active signers.', lang),
                                );
                              } catch (err) {
                                onNotify?.('error', err instanceof Error ? err.message : 'Reminder failed.');
                              } finally {
                                setBusyKey(null);
                              }
                            }}
                            title={pickText('ማሳሰቢያ ላክ', 'Send reminder to active signers', lang)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                          >
                            <Bell className="w-3 h-3 text-amber-600" />
                            <span>{pickText('አስታውስ', 'Remind', lang)}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveWf(wf)}
                          title={pickText('ሰርዝ', 'Remove workflow', lang)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-rose-600 hover:border-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full transition-all ${
                          wf.status === 'Declined'
                            ? 'bg-rose-600'
                            : wf.status === 'Completed'
                              ? 'bg-emerald-600'
                              : 'bg-emerald-700'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500">
                      <span>
                        {signedCount} / {totalCount} {pickText('ፈርመዋል', 'signed', lang)}
                      </span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                </div>

                {/* Stages List */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {wf.stages.map((st) => {
                    const isAssignedOrAdmin =
                      st.signerId === activeUser.id || activeUser.roleId === 'super_admin';
                    const canRespond =
                      wf.status === 'In Progress' && st.status === 'Active' && isAssignedOrAdmin;

                    return (
                      <div key={st.id} className="p-3.5 space-y-2 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono-tabular font-bold shrink-0 ${
                                st.status === 'Signed'
                                  ? 'bg-emerald-600 text-white'
                                  : st.status === 'Declined'
                                    ? 'bg-rose-600 text-white'
                                    : st.status === 'Active'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {st.status === 'Signed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : st.status === 'Declined' ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : st.status === 'Active' ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                wf.mode === 'sequential' ? st.order : '•'
                              )}
                            </span>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                                  {pickText(st.signerNameAm, st.signerNameEn, lang)}
                                </span>
                                <span className="text-[10px] text-slate-500 ethiopic-text">
                                  · {pickText(st.stageLabelAm, st.stageLabelEn, lang)}
                                </span>
                                {!st.required && (
                                  <span className="text-[10px] px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                    {pickText('አማራጭ', 'Optional', lang)}
                                  </span>
                                )}
                              </div>

                              {st.verificationHash && (
                                <div className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-emerald-700 dark:text-emerald-400">
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>{st.verificationHash}</span>
                                </div>
                              )}

                              {st.comment && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 italic">
                                  “{st.comment}”
                                </p>
                              )}

                              {st.respondedAtIso && (
                                <div className="text-[10px] font-mono-tabular text-slate-400">
                                  <DualDateDisplay
                                    iso={st.respondedAtIso}
                                    useEthiopicNumerals={useEthiopicNumerals}
                                    includeTime
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded border shrink-0 ${STAGE_STATUS_STYLE[st.status]}`}
                          >
                            {st.status}
                          </span>
                        </div>

                        {/* Inline Sign / Decline Controls for Active Assigned Signer */}
                        {canRespond && (
                          <div className="ml-8 pt-1.5 flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={stageComments[st.id] || ''}
                              onChange={(e) =>
                                setStageComments((prev) => ({ ...prev, [st.id]: e.target.value }))
                              }
                              placeholder={pickText(
                                'አስተያየት (አማራጭ)...',
                                'Optional signing/decline comment...',
                                lang,
                              )}
                              className="flex-1 min-w-[160px] px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                            />
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleStageAction(wf.id, st.id, 'sign')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded disabled:opacity-50"
                            >
                              <PenLine className="w-3 h-3" />
                              <span>{pickText('ፈርም', 'Sign Stage', lang)}</span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleStageAction(wf.id, st.id, 'decline')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white rounded disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>{pickText('ውድቅ አድርግ', 'Decline', lang)}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemoveWf)}
        lang={lang}
        variant="danger"
        titleEn="Remove Signature Workflow?"
        titleAm="የፊርማ ሂደቱ ይሰረዝ?"
        messageEn={
          confirmRemoveWf
            ? `Remove "${confirmRemoveWf.titleEn}"? Already embedded signatures remain on the document.`
            : ''
        }
        messageAm={
          confirmRemoveWf
            ? `"${confirmRemoveWf.titleAm}" ይሰረዛል። ቀድሞ የተፈረሙ ፊርማዎች በሰነዱ ላይ ይቀራሉ።`
            : ''
        }
        confirmLabelEn="Remove"
        confirmLabelAm="ሰርዝ"
        cancelLabelEn="Cancel"
        cancelLabelAm="ተው"
        onCancel={() => setConfirmRemoveWf(null)}
        onConfirm={async () => {
          if (!confirmRemoveWf) return;
          try {
            await onDeleteWorkflow(doc.id, confirmRemoveWf.id);
            onNotify?.('success', pickText('የፊርማ ሂደቱ ተሰርዟል።', 'Signature workflow removed.', lang));
          } catch (err) {
            onNotify?.('error', err instanceof Error ? err.message : 'Delete failed.');
          } finally {
            setConfirmRemoveWf(null);
          }
        }}
      />
    </div>
  );
};
