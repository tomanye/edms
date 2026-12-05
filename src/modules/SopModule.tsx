import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Play,
  Plus,
  AlertTriangle,
  Layers,
  Pencil,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { AmharicTextInput } from '../components/AmharicTextInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { amharicIncludes } from '../lib/amharic';
import { pickText } from '../lib/i18n';
import type {
  DmsState,
  LanguageMode,
  RoleId,
  RolePermissionMatrix,
  SopException,
  SopRecord,
  SopStep,
} from '../types/dms';

interface SopModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onCreateSop: (payload: Partial<SopRecord>) => Promise<void>;
  onUpdateSop: (id: string, patch: Partial<SopRecord>) => Promise<void>;
  onSopAction: (id: string, action: 'attest' | 'publish' | 'trigger_workflow') => Promise<void>;
  onDeleteSop: (id: string) => Promise<void>;
  onCreateException: (payload: { sopId: string; sopCode: string; reasonEn: string; reasonAm: string }) => Promise<void>;
  onUpdateException: (
    id: string,
    patch: { status?: SopException['status']; reasonEn?: string; reasonAm?: string }
  ) => Promise<void>;
  onDeleteException: (id: string) => Promise<void>;
}

const DEFAULT_STEPS: SopStep[] = [
  { order: 1, titleEn: 'Initial Intake & Registration', titleAm: 'የመጀመሪያ መቀበያ እና ምዝገባ', roleId: 'records_officer', slaHours: 4 },
  { order: 2, titleEn: 'Directorate Compliance Approval', titleAm: 'የዳይሬክቶሬት ተገዢነት ማጽደቅ', roleId: 'department_head', slaHours: 24, triggersWorkflow: 'WF-AUTO' },
];

export const SopModule: React.FC<SopModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onCreateSop,
  onUpdateSop,
  onSopAction,
  onDeleteSop,
  onCreateException,
  onUpdateException,
  onDeleteException,
}) => {
  const [selectedSopId, setSelectedSopId] = useState<string | null>(state.sops[0]?.id ?? null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingSopId, setEditingSopId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [confirmDeleteSop, setConfirmDeleteSop] = useState<SopRecord | null>(null);
  const [confirmDeleteExc, setConfirmDeleteExc] = useState<SopException | null>(null);

  // SOP Builder state
  const [code, setCode] = useState('SOP-GOV-012');
  const [titleAm, setTitleAm] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [departmentEn, setDepartmentEn] = useState('Quality Assurance & Process Standards');
  const [reviewCycleMonths, setReviewCycleMonths] = useState(12);
  const [sopStatus, setSopStatus] = useState<SopRecord['status']>('Published');
  const [steps, setSteps] = useState<SopStep[]>(DEFAULT_STEPS);

  // Exception form
  const [excSopId, setExcSopId] = useState(state.sops[0]?.id || 'sop-1');
  const [excReasonAm, setExcReasonAm] = useState('');
  const [excReasonEn, setExcReasonEn] = useState('');

  const resetBuilder = () => {
    setEditingSopId(null);
    setCode(`SOP-GOV-0${state.sops.length + 10}`);
    setTitleAm('');
    setTitleEn('');
    setDepartmentEn('Quality Assurance & Process Standards');
    setReviewCycleMonths(12);
    setSopStatus('Published');
    setSteps(DEFAULT_STEPS.map((s) => ({ ...s })));
  };

  const openEditBuilder = (sop: SopRecord) => {
    setEditingSopId(sop.id);
    setCode(sop.code);
    setTitleAm(sop.titleAm);
    setTitleEn(sop.titleEn);
    setDepartmentEn(sop.departmentEn);
    setReviewCycleMonths(sop.reviewCycleMonths || 12);
    setSopStatus(sop.status);
    setSteps(sop.steps.length > 0 ? sop.steps.map((s) => ({ ...s })) : DEFAULT_STEPS.map((s) => ({ ...s })));
    setShowBuilder(true);
  };

  const sops = useMemo(() => {
    return state.sops
      .filter((s) => {
        if (subItem === 'templates') return s.isTemplate;
        if (s.isTemplate) return false;
        if (subItem === 'assigned') return !s.myAttested || s.status === 'Published';
        return true;
      })
      .filter(
        (s) =>
          amharicIncludes(s.titleAm, searchQuery) ||
          amharicIncludes(s.titleEn, searchQuery) ||
          amharicIncludes(s.code, searchQuery)
      );
  }, [state.sops, subItem, searchQuery]);

  const selectedSop = sops.find((s) => s.id === selectedSopId) || sops[0] || null;

  const handleSaveBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAm.trim() && !titleEn.trim()) {
      setFeedback({ type: 'error', text: pickText('የSOP ርዕስ ያስፈልጋል።', 'SOP title is required.', lang) });
      return;
    }
    const deptMatch = state.departments.find((d) => d.nameEn === departmentEn);
    try {
      if (editingSopId) {
        await onUpdateSop(editingSopId, {
          code: code.trim(),
          titleAm: titleAm.trim() || titleEn.trim(),
          titleEn: titleEn.trim() || titleAm.trim(),
          departmentEn,
          departmentAm: deptMatch?.nameAm || departmentEn,
          reviewCycleMonths,
          status: sopStatus,
          steps,
        });
        setFeedback({ type: 'success', text: pickText('SOP ተዘምኗል።', 'SOP updated successfully.', lang) });
      } else {
        await onCreateSop({
          code: code.trim(),
          titleAm: titleAm.trim() || titleEn.trim(),
          titleEn: titleEn.trim() || titleAm.trim(),
          departmentEn,
          departmentAm: deptMatch?.nameAm || departmentEn,
          reviewCycleMonths,
          steps,
          status: sopStatus,
          isTemplate: subItem === 'templates',
        });
        setFeedback({ type: 'success', text: pickText('አዲስ SOP ታትሟል።', 'Controlled SOP created.', lang) });
      }
      resetBuilder();
      setShowBuilder(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  if (subItem === 'exceptions') {
    const canAdjudicate = rolePerms.permissions.sopPublish || rolePerms.moduleMatrix.workflowManagement.approve;
    return (
      <div className="space-y-5">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!excReasonEn.trim() && !excReasonAm.trim()) {
              setFeedback({ type: 'error', text: pickText('ምክንያቱን ያስገቡ።', 'Exception reason is required.', lang) });
              return;
            }
            const targetSop = state.sops.find((s) => s.id === excSopId) || selectedSop || state.sops[0];
            try {
              await onCreateException({
                sopId: targetSop?.id || 'sop-1',
                sopCode: targetSop?.code || 'SOP-CRC-001',
                reasonAm: excReasonAm || excReasonEn,
                reasonEn: excReasonEn || excReasonAm,
              });
              setExcReasonAm('');
              setExcReasonEn('');
              setFeedback({ type: 'success', text: pickText('የልዩ ፈቃድ ጥያቄ ቀርቧል።', 'Exception waiver submitted.', lang) });
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed' });
            }
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የSOP ልዩ ፈቃድ (Waiver) መጠየቂያ', 'Request SOP Exception / Waiver', lang)}
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {pickText('ተገቢው SOP', 'Target SOP', lang)}
            </label>
            <select
              value={excSopId}
              onChange={(e) => setExcSopId(e.target.value)}
              className="w-full md:w-1/2 px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              {state.sops.filter((s) => !s.isTemplate).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {pickText(s.titleAm, s.titleEn, lang)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('ምክንያት (አማርኛ)', 'Reason (Amharic)', lang)}
              value={excReasonAm}
              onChange={setExcReasonAm}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('ምክንያት (እንግሊዝኛ)', 'Reason (English)', lang)}
              </label>
              <input
                type="text"
                value={excReasonEn}
                onChange={(e) => setExcReasonEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            {pickText('ልዩ ፈቃድ አቅርብ', 'Submit Exception Request', lang)}
          </button>
        </form>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
          {state.sopExceptions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {pickText('ምንም የልዩ ፈቃድ መዝገብ የለም', 'No SOP exception waivers recorded.', lang)}
            </div>
          ) : (
            state.sopExceptions.map((exc) => (
              <div key={exc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
                    {exc.sopCode} · {exc.status}
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text mt-1">
                    {pickText(exc.reasonAm, exc.reasonEn, lang)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {pickText(exc.requestedByAm, exc.requestedByEn, lang)} ·{' '}
                    <DualDateDisplay iso={exc.expiresAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canAdjudicate && exc.status === 'Pending' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onUpdateException(exc.id, { status: 'Approved' });
                            setFeedback({ type: 'success', text: pickText('ልዩ ፈቃዱ ጸድቋል።', 'Waiver approved.', lang) });
                          } catch (err) {
                            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Approval failed' });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{pickText('አጽድቅ', 'Approve', lang)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await onUpdateException(exc.id, { status: 'Rejected' });
                            setFeedback({ type: 'success', text: pickText('ልዩ ፈቃዱ ውድቅ ተደርጓል።', 'Waiver rejected.', lang) });
                          } catch (err) {
                            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Rejection failed' });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{pickText('ውድቅ አድርግ', 'Reject', lang)}</span>
                      </button>
                    </>
                  )}
                  {rolePerms.permissions.sopPublish && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteExc(exc)}
                      className="p-1.5 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50"
                      title={pickText('ሰርዝ', 'Delete Waiver', lang)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!canAdjudicate && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
                </div>
              </div>
            ))
          )}
        </div>

        <ConfirmDialog
          open={Boolean(confirmDeleteExc)}
          lang={lang}
          titleEn="Delete SOP Waiver"
          titleAm="የSOP ልዩ ፈቃድ ሰርዝ"
          messageEn={`Remove waiver record for ${confirmDeleteExc?.sopCode}?`}
          messageAm={`የ${confirmDeleteExc?.sopCode} ልዩ ፈቃድ መዝገብ ይሰረዝ?`}
          confirmLabelEn="Delete"
          confirmLabelAm="ሰርዝ"
          variant="danger"
          onCancel={() => setConfirmDeleteExc(null)}
          onConfirm={async () => {
            if (!confirmDeleteExc) return;
            try {
              await onDeleteException(confirmDeleteExc.id);
              setFeedback({ type: 'success', text: pickText('ልዩ ፈቃዱ ተሰርዟል።', 'Waiver deleted.', lang) });
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{sops.length}</span>{' '}
          {pickText('መደበኛ የአሠራር ደንቦች (SOPs)', 'Controlled SOPs', lang)}
        </div>
        {rolePerms.permissions.sopPublish && (
          <button
            type="button"
            onClick={() => {
              if (showBuilder) {
                resetBuilder();
                setShowBuilder(false);
              } else {
                resetBuilder();
                setShowBuilder(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pickText('የSOP ገንቢ (Builder)', 'Visual SOP Builder', lang)}</span>
          </button>
        )}
      </div>

      {showBuilder && (
        <form
          onSubmit={handleSaveBuilder}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingSopId
                ? pickText('የSOP ዝርዝር እና ደረጃዎች አርትዕ', 'Edit Controlled SOP & Steps', lang)
                : pickText('የSOP ገንቢ እና የሚና ማትሪክስ', 'Visual SOP Builder & Role Matrix', lang)}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetBuilder();
                setShowBuilder(false);
              }}
              className="text-xs text-slate-500"
            >
              {pickText('ዝጋ', 'Close', lang)}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">SOP Code</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <AmharicTextInput
              label={pickText('የSOP ርዕስ (አማርኛ)', 'SOP Title (Amharic)', lang)}
              value={titleAm}
              onChange={setTitleAm}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium mb-1.5">
                {pickText('የSOP ርዕስ (እንግሊዝኛ)', 'SOP Title (English)', lang)}
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">{pickText('የሥራ ክፍል', 'Department', lang)}</label>
              <select
                value={departmentEn}
                onChange={(e) => setDepartmentEn(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Quality Assurance & Process Standards">Quality Assurance & Process Standards</option>
                {state.departments.map((d) => (
                  <option key={d.id} value={d.nameEn}>
                    {pickText(d.nameAm, d.nameEn, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">{pickText('የክለሳ ዑደት (ወራት)', 'Review Cycle (Months)', lang)}</label>
              <input
                type="number"
                min={1}
                max={60}
                value={reviewCycleMonths}
                onChange={(e) => setReviewCycleMonths(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{pickText('ሁኔታ', 'Status', lang)}</label>
              <select
                value={sopStatus}
                onChange={(e) => setSopStatus(e.target.value as SopRecord['status'])}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Draft">Draft</option>
                <option value="Under Review">Under Review</option>
                <option value="Published">Published</option>
                <option value="Retired">Retired</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {pickText('ደረጃዎች እና ሚናዎች (Steps)', 'Workflow Steps & Role Matrix', lang)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSteps((prev) => [
                    ...prev,
                    {
                      order: prev.length + 1,
                      titleEn: 'Verification Step',
                      titleAm: 'የማረጋገጫ ደረጃ',
                      roleId: 'sop_manager',
                      slaHours: 12,
                    },
                  ])
                }
                className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                + {pickText('ደረጃ ጨምር', 'Add Step', lang)}
              </button>
            </div>
            {steps.map((st, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-lg items-center">
                <input
                  type="text"
                  value={st.titleAm}
                  onChange={(e) => {
                    const copy = [...steps];
                    copy[idx] = { ...copy[idx], titleAm: e.target.value };
                    setSteps(copy);
                  }}
                  placeholder="Amharic step"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
                <input
                  type="text"
                  value={st.titleEn}
                  onChange={(e) => {
                    const copy = [...steps];
                    copy[idx] = { ...copy[idx], titleEn: e.target.value };
                    setSteps(copy);
                  }}
                  placeholder="English step"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
                <select
                  value={st.roleId}
                  onChange={(e) => {
                    const copy = [...steps];
                    copy[idx] = { ...copy[idx], roleId: e.target.value as RoleId };
                    setSteps(copy);
                  }}
                  className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                >
                  {state.rbacMatrix.map((r) => (
                    <option key={r.roleId} value={r.roleId}>
                      {r.labelEn}
                    </option>
                  ))}
                </select>
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    value={st.slaHours}
                    onChange={(e) => {
                      const copy = [...steps];
                      copy[idx] = { ...copy[idx], slaHours: Number(e.target.value) };
                      setSteps(copy);
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((prev) =>
                          prev
                            .filter((_, i) => i !== idx)
                            .map((item, i) => ({ ...item, order: i + 1 }))
                        )
                      }
                      className="p-1 text-red-700 hover:bg-red-50 rounded"
                      title="Remove Step"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetBuilder();
                setShowBuilder(false);
              }}
              className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap shrink-0"
            >
              {pickText('ተወው', 'Cancel', lang)}
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              {editingSopId
                ? pickText('ለውጦችን አስቀምጥ', 'Save SOP Changes', lang)
                : pickText('SOP አትም እና ሥራ ላይ አውል', 'Publish Controlled SOP', lang)}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
          {sops.map((sop) => (
            <div
              key={sop.id}
              onClick={() => setSelectedSopId(sop.id)}
              className={`p-4 cursor-pointer transition-colors ${
                selectedSop?.id === sop.id
                  ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                  {sop.code} · {sop.version}
                </span>
                <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {sop.complianceRate}% {pickText('ተገዢነት', 'Compliance', lang)}
                </span>
              </div>
              <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText(sop.titleAm, sop.titleEn, lang)}
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                <span>{sop.status}</span>
                <span aria-hidden="true">·</span>
                <span>{pickText(sop.departmentAm, sop.departmentEn, lang)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          {selectedSop ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="text-xs font-mono-tabular text-slate-500">
                    {selectedSop.code} · {selectedSop.version} · {selectedSop.status}
                  </div>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text mt-1">
                    {pickText(selectedSop.titleAm, selectedSop.titleEn, lang)}
                  </h3>
                </div>
                <Layers className="w-5 h-5 text-emerald-800 shrink-0" />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {pickText('የSOP የሥራ ደረጃዎች እና ሚና ማትሪክስ', 'SOP Steps & Role Matrix', lang)}
                </div>
                <div className="space-y-2">
                  {selectedSop.steps.map((st) => (
                    <div
                      key={st.order}
                      className="p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-lg flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                          {st.order}. {pickText(st.titleAm, st.titleEn, lang)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Role: {st.roleId} · SLA: {st.slaHours}h
                          {st.triggersWorkflow ? ` · Triggers ${st.triggersWorkflow}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                {!selectedSop.myAttested && selectedSop.status !== 'Retired' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await onSopAction(selectedSop.id, 'attest');
                        setFeedback({ type: 'success', text: pickText('ተገዢነት ተረጋግጧል።', 'SOP compliance attested.', lang) });
                      } catch (err) {
                        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Attestation failed' });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{pickText('ተገዢነትን አረጋግጥ', 'Attest Compliance', lang)}</span>
                  </button>
                )}
                {selectedSop.status !== 'Retired' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await onSopAction(selectedSop.id, 'trigger_workflow');
                        setFeedback({ type: 'success', text: pickText('የSOP የሥራ ፍሰት ተቀስቅሷል።', 'SOP execution workflow triggered.', lang) });
                      } catch (err) {
                        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Trigger failed' });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{pickText('የሥራ ፍሰት ቀስቅስ', 'Trigger SOP Workflow', lang)}</span>
                  </button>
                )}
                {rolePerms.permissions.sopPublish && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditBuilder(selectedSop)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{pickText('አርትዕ', 'Edit SOP', lang)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onSopAction(selectedSop.id, 'publish');
                          setFeedback({ type: 'success', text: pickText('አዲስ የSOP እትም ታትሟል።', 'Published minor SOP revision.', lang) });
                        } catch (err) {
                          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Publish failed' });
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap shrink-0"
                    >
                      {pickText('አዲስ እትም አትም', 'Publish Minor Version', lang)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSop(selectedSop)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {selectedSop.status === 'Published' && !selectedSop.isTemplate
                          ? pickText('ጡረታ አውጣ', 'Retire SOP', lang)
                          : pickText('ሰርዝ', 'Delete', lang)}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteSop)}
        lang={lang}
        titleEn={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate
            ? 'Retire Published SOP'
            : 'Delete SOP Permanently'
        }
        titleAm={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate
            ? 'SOP ጡረታ አውጣ'
            : 'SOP እስከመጨረሻው ሰርዝ'
        }
        messageEn={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate
            ? `Retire "${confirmDeleteSop?.code}"? Published SOPs are marked Retired to preserve compliance attestation history.`
            : `Permanently delete "${confirmDeleteSop?.code}" and its linked exceptions?`
        }
        messageAm={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate
            ? `"${confirmDeleteSop?.code}" ጡረታ ይውጣ? የታተመ SOP የታሪክ መዝገብን ለመጠበቅ ወደ Retired ይቀየራል።`
            : `"${confirmDeleteSop?.code}" እና ተያያዥ ልዩ ፈቃዶች እስከመጨረሻው ይሰረዙ?`
        }
        confirmLabelEn={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate ? 'Retire SOP' : 'Delete'
        }
        confirmLabelAm={
          confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate ? 'ጡረታ አውጣ' : 'ሰርዝ'
        }
        variant={confirmDeleteSop?.status === 'Published' && !confirmDeleteSop?.isTemplate ? 'warning' : 'danger'}
        onCancel={() => setConfirmDeleteSop(null)}
        onConfirm={async () => {
          if (!confirmDeleteSop) return;
          try {
            await onDeleteSop(confirmDeleteSop.id);
            setFeedback({
              type: 'success',
              text:
                confirmDeleteSop.status === 'Published' && !confirmDeleteSop.isTemplate
                  ? pickText('SOP ጡረታ እንዲወጣ ተደርጓል።', 'SOP retired.', lang)
                  : pickText('SOP ተሰርዟል።', 'SOP deleted.', lang),
            });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Operation failed' });
          }
        }}
      />
    </div>
  );
};
