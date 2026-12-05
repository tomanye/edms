import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DualDateDisplay } from '../DualDateDisplay';
import { pickText } from '../../lib/i18n';
import {
  BRANCH_TYPE_COLORS,
  WORKFLOW_NODE_META,
  getNodeDimensions,
} from '../../lib/workflowDesigner';
import type {
  DmsState,
  LanguageMode,
  RolePermissionMatrix,
  VisualWorkflowDefinition,
  VisualWorkflowExecution,
  VisualWorkflowStepOutcome,
} from '../../types/dms';
import { WorkflowNodeIcon, computeEdgePath } from './WorkflowNodeIcon';

interface LiveWorkflowExecutionsViewProps {
  state: DmsState;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onAdvanceStep: (
    execId: string,
    payload: {
      nodeId: string;
      outcome: VisualWorkflowStepOutcome;
      comment?: string;
      reassignUserId?: string;
      targetDepartmentId?: string;
    }
  ) => Promise<void>;
  onCancelExecution: (execId: string, reason?: string) => Promise<void>;
  onStartExecution: (
    workflowId: string,
    payload: {
      sourceType: 'Correspondence' | 'Document';
      sourceId?: string;
      sourceRef?: string;
      subjectEn?: string;
      priority?: 'Urgent' | 'High' | 'Normal';
    }
  ) => Promise<VisualWorkflowExecution | null>;
  onOpenDesigner: (workflowId: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const LiveWorkflowExecutionsView: React.FC<LiveWorkflowExecutionsViewProps> = ({
  state,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onAdvanceStep,
  onCancelExecution,
  onStartExecution,
  onOpenDesigner,
  onNotify,
}) => {
  const executions = state.visualWorkflowExecutions || [];
  const definitions = state.visualWorkflows || [];
  const publishedDefs = useMemo(
    () => definitions.filter((d) => d.status === 'Published'),
    [definitions]
  );

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Running' | 'Completed' | 'Rejected' | 'Cancelled'>('ALL');
  const [selectedExecId, setSelectedExecId] = useState<string | null>(executions[0]?.id ?? null);
  const [mapZoom, setMapZoom] = useState(0.58);
  const [commentByNode, setCommentByNode] = useState<Record<string, string>>({});
  const [deptOverrideByNode, setDeptOverrideByNode] = useState<Record<string, string>>({});
  const [userOverrideByNode, setUserOverrideByNode] = useState<Record<string, string>>({});
  const [busyNodeId, setBusyNodeId] = useState<string | null>(null);

  // Start new execution modal
  const [startOpen, setStartOpen] = useState(false);
  const [startWfId, setStartWfId] = useState(publishedDefs[0]?.id || '');
  const [startSourceType, setStartSourceType] = useState<'Correspondence' | 'Document'>('Correspondence');
  const [startSourceId, setStartSourceId] = useState('');
  const [starting, setStarting] = useState(false);

  const canAct =
    rolePerms.moduleMatrix.workflowManagement.approve ||
    rolePerms.moduleMatrix.workflowManagement.edit ||
    rolePerms.moduleMatrix.workflowManagement.manage;
  const canManage = rolePerms.moduleMatrix.workflowManagement.manage;
  const canCreate =
    rolePerms.moduleMatrix.workflowManagement.create ||
    rolePerms.moduleMatrix.workflowManagement.manage;

  const nowMs = Date.now();

  const kpis = useMemo(() => {
    const running = executions.filter((e) => e.status === 'Running').length;
    const completed = executions.filter((e) => e.status === 'Completed').length;
    let activeSteps = 0;
    let overdueSteps = 0;
    for (const ex of executions) {
      if (ex.status !== 'Running') continue;
      for (const s of ex.steps) {
        if (s.status === 'Active') {
          activeSteps += 1;
          if (s.dueAtIso && new Date(s.dueAtIso).getTime() < nowMs) {
            overdueSteps += 1;
          }
        }
      }
    }
    return { total: executions.length, running, completed, activeSteps, overdueSteps };
  }, [executions, nowMs]);

  const filteredExecs = useMemo(() => {
    if (statusFilter === 'ALL') return executions;
    return executions.filter((e) => e.status === statusFilter);
  }, [executions, statusFilter]);

  const selectedExec = useMemo(
    () =>
      filteredExecs.find((e) => e.id === selectedExecId) ||
      executions.find((e) => e.id === selectedExecId) ||
      filteredExecs[0] ||
      null,
    [filteredExecs, executions, selectedExecId]
  );

  const selectedDef: VisualWorkflowDefinition | null = useMemo(() => {
    if (!selectedExec) return null;
    return definitions.find((d) => d.id === selectedExec.workflowId) || null;
  }, [definitions, selectedExec]);

  const canvasBounds = useMemo(() => {
    if (!selectedDef || selectedDef.nodes.length === 0) return { width: 1200, height: 520 };
    let maxX = 800;
    let maxY = 380;
    for (const n of selectedDef.nodes) {
      const dim = getNodeDimensions(n);
      maxX = Math.max(maxX, n.x + dim.width + 80);
      maxY = Math.max(maxY, n.y + dim.height + 110);
    }
    return { width: maxX, height: maxY };
  }, [selectedDef]);

  const activeStepObjects = useMemo(() => {
    if (!selectedExec) return [];
    return selectedExec.steps.filter((s) => s.status === 'Active');
  }, [selectedExec]);

  const handleAction = async (nodeId: string, outcome: VisualWorkflowStepOutcome) => {
    if (!selectedExec) return;
    setBusyNodeId(nodeId);
    try {
      await onAdvanceStep(selectedExec.id, {
        nodeId,
        outcome,
        comment: commentByNode[nodeId]?.trim() || undefined,
        targetDepartmentId: deptOverrideByNode[nodeId] || undefined,
        reassignUserId: userOverrideByNode[nodeId] || undefined,
      });
      setCommentByNode((prev) => ({ ...prev, [nodeId]: '' }));
      onNotify(
        'success',
        pickText('የሥራ ፍሰቱ ወደ ቀጣይ ደረጃ ተላልፏል።', `Step advanced (${outcome}) and routed automatically.`, lang)
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to advance step.');
    } finally {
      setBusyNodeId(null);
    }
  };

  const handleLaunchNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startWfId || !startSourceId) return;
    setStarting(true);
    try {
      const created = await onStartExecution(startWfId, {
        sourceType: startSourceType,
        sourceId: startSourceId,
      });
      if (created) {
        setSelectedExecId(created.id);
      }
      setStartOpen(false);
      onNotify(
        'success',
        pickText('አዲስ የሥራ ፍሰት አፈጻጸም ተጀምሯል።', 'Live workflow execution started and initial task assigned.', lang)
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to start workflow execution.');
    } finally {
      setStarting(false);
    }
  };

  const sourceOptions = useMemo(() => {
    if (startSourceType === 'Correspondence') {
      return state.correspondence
        .filter((c) => !c.isTemplate)
        .map((c) => ({
          id: c.id,
          label: `${c.refNumber} — ${pickText(c.subjectAm, c.subjectEn, lang)} (${c.direction} · ${c.priority})`,
        }));
    }
    return state.documents
      .filter((d) => d.status !== 'Trashed')
      .map((d) => ({
        id: d.id,
        label: `${d.refNumber} — ${pickText(d.titleAm, d.titleEn, lang)}`,
      }));
  }, [startSourceType, state.correspondence, state.documents, lang]);

  return (
    <div className="space-y-5">
      {/* Header & KPI Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
            {pickText('ቀጥታ የሥራ ፍሰት አፈጻጸም', 'Live Workflow Executions', lang)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 ethiopic-text">
            {pickText(
              'የእያንዳንዱን ሰነድና ደብዳቤ ወቅታዊ ደረጃ፣ የተመደበ ባለሙያ/ክፍል፣ ያለፉ ጊዜ ገደቦችንና የኦዲት ታሪክ ይከታተሉ።',
              'Track live document position, assigned officer/department, pending approvals, parallel branches, and overdue SLAs.',
              lang
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreate && publishedDefs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setStartWfId(publishedDefs[0]?.id || '');
                const firstCor = state.correspondence.find((c) => !c.isTemplate);
                setStartSourceType('Correspondence');
                setStartSourceId(firstCor?.id || '');
                setStartOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{pickText('አዲስ ፍሰት አስጀምር', 'Start Workflow Run', lang)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quiet Editorial Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: pickText('በሂደት ላይ', 'Running Instances', lang),
            value: kpis.running,
            tone: 'text-emerald-800 dark:text-emerald-400',
          },
          {
            label: pickText('ንቁ ደረጃዎች', 'Pending Active Steps', lang),
            value: kpis.activeSteps,
            tone: 'text-sky-700 dark:text-sky-400',
          },
          {
            label: pickText('ጊዜ ያለፈባቸው', 'Overdue Tasks', lang),
            value: kpis.overdueSteps,
            tone: kpis.overdueSteps > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300',
          },
          {
            label: pickText('የተጠናቀቁ', 'Completed Runs', lang),
            value: kpis.completed,
            tone: 'text-slate-900 dark:text-slate-100',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 ethiopic-text">{kpi.label}</div>
            <div className={`text-2xl font-bold font-mono-tabular mt-0.5 ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Execution Instance List */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1 overflow-x-auto bg-slate-50/70 dark:bg-slate-950/50">
            {(['ALL', 'Running', 'Completed', 'Rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {st === 'ALL' ? pickText('ሁሉም', 'All', lang) : st}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
            {filteredExecs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {pickText('ምንም የፍሰት አፈጻጸም አልተገኘም።', 'No workflow executions match this filter.', lang)}
              </div>
            ) : (
              filteredExecs.map((ex) => {
                const isSelected = selectedExec?.id === ex.id;
                const activeCount = ex.steps.filter((s) => s.status === 'Active').length;
                const hasOverdue = ex.steps.some(
                  (s) => s.status === 'Active' && s.dueAtIso && new Date(s.dueAtIso).getTime() < nowMs
                );
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExecId(ex.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-l-2 border-l-emerald-700'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                        {ex.instanceRef} · {ex.sourceRef}
                      </span>
                      <span
                        className={`font-semibold ${
                          ex.status === 'Running'
                            ? hasOverdue
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                            : ex.status === 'Completed'
                            ? 'text-slate-600 dark:text-slate-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {hasOverdue && ex.status === 'Running'
                          ? pickText('ጊዜው አልፏል', 'Overdue', lang)
                          : ex.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1 line-clamp-2 ethiopic-text">
                      {pickText(ex.subjectAm, ex.subjectEn, lang)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{ex.workflowCode} v{ex.workflowVersion}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ex.priority}</span>
                      {ex.status === 'Running' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-700 dark:text-sky-400 font-medium">
                            {activeCount} {pickText('ንቁ ደረጃ', activeCount > 1 ? 'parallel steps' : 'active step', lang)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Live Visual Map + Active Step Actions + Step History */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {!selectedExec ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center text-xs text-slate-500">
              {pickText('ዝርዝሩን ለማየት ከግራ በኩል አንድ አፈጻጸም ይምረጡ።', 'Select a workflow execution from the left to inspect its live progress.', lang)}
            </div>
          ) : (
            <>
              {/* Execution Summary Header */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                      {selectedExec.instanceRef}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedExec.sourceType}: {selectedExec.sourceRef}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedExec.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedExec.classification}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 ethiopic-text">
                    {pickText(selectedExec.subjectAm, selectedExec.subjectEn, lang)}
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {pickText(selectedExec.workflowNameAm, selectedExec.workflowNameEn, lang)} ({selectedExec.workflowCode} v{selectedExec.workflowVersion})
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenDesigner(selectedExec.workflowId)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-700 cursor-pointer"
                  >
                    {pickText('ንድፉን ክፈት', 'Open in Designer', lang)}
                  </button>
                  {canManage && selectedExec.status === 'Running' && (
                    <button
                      type="button"
                      onClick={() => void onCancelExecution(selectedExec.id, 'Cancelled from live tracker')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{pickText('ሰርዝ', 'Cancel Run', lang)}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live Flowchart Progress Map */}
              {selectedDef && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50 text-xs">
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {pickText('ቀጥታ የሰነድ አቀማመጥ', 'Live Document Position', lang)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                        {pickText('የተጠናቀቀ', 'Completed', lang)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse" />
                        {pickText('ወቅታዊ ቦታ', 'Active Now', lang)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                        {pickText('ጊዜው ያለፈ/የተመለሰ', 'Overdue / Rejected', lang)}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMapZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 cursor-pointer"
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-mono-tabular px-1.5 text-slate-600 dark:text-slate-300">
                        {Math.round(mapZoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setMapZoom((z) => Math.min(1.1, +(z + 0.1).toFixed(2)))}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 cursor-pointer"
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="overflow-auto max-h-[340px] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:16px_16px] p-3">
                    <div
                      className="relative origin-top-left"
                      style={{
                        width: canvasBounds.width * mapZoom,
                        height: canvasBounds.height * mapZoom,
                      }}
                    >
                      <div
                        className="relative origin-top-left"
                        style={{
                          width: canvasBounds.width,
                          height: canvasBounds.height,
                          transform: `scale(${mapZoom})`,
                        }}
                      >
                        {/* Swimlane groups */}
                        {(selectedDef.groups || []).map((g) => (
                          <div
                            key={g.id}
                            className="absolute rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/40 dark:bg-slate-900/30 pointer-events-none"
                            style={{ left: g.x, top: g.y, width: g.width, height: g.height }}
                          >
                            <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {pickText(g.labelAm, g.labelEn, lang)}
                            </div>
                          </div>
                        ))}

                        {/* SVG Connectors */}
                        <svg
                          className="absolute inset-0 pointer-events-none"
                          width={canvasBounds.width}
                          height={canvasBounds.height}
                        >
                          <defs>
                            <marker id="live-arrow-done" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                              <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
                            </marker>
                            <marker id="live-arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                              <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
                            </marker>
                            <marker id="live-arrow-rej" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                              <path d="M 0 1 L 10 5 L 0 9 z" fill="#e11d48" />
                            </marker>
                          </defs>
                          {selectedDef.edges.map((edge) => {
                            const src = selectedDef.nodes.find((n) => n.id === edge.sourceId);
                            const tgt = selectedDef.nodes.find((n) => n.id === edge.targetId);
                            if (!src || !tgt) return null;
                            const geom = computeEdgePath(src, tgt);
                            const traversed =
                              selectedExec.completedNodeIds.includes(edge.sourceId) &&
                              (selectedExec.completedNodeIds.includes(edge.targetId) ||
                                selectedExec.currentNodeIds.includes(edge.targetId));
                            const isRej = edge.branchType === 'rejected' || edge.branchType === 'resubmit';
                            const stroke = traversed
                              ? '#059669'
                              : isRej
                              ? '#fda4af'
                              : BRANCH_TYPE_COLORS[edge.branchType]?.stroke || '#94a3b8';
                            const marker = traversed
                              ? 'url(#live-arrow-done)'
                              : isRej
                              ? 'url(#live-arrow-rej)'
                              : 'url(#live-arrow-idle)';
                            return (
                              <g key={edge.id}>
                                <path
                                  d={geom.d}
                                  fill="none"
                                  stroke={stroke}
                                  strokeWidth={traversed ? 3 : 2}
                                  strokeDasharray={isRej && !traversed ? '6 4' : undefined}
                                  markerEnd={marker}
                                  opacity={traversed ? 1 : 0.65}
                                />
                              </g>
                            );
                          })}
                        </svg>

                        {/* Nodes */}
                        {selectedDef.nodes.map((node) => {
                          const dim = getNodeDimensions(node);
                          const isCurrent = selectedExec.currentNodeIds.includes(node.id);
                          const isCompleted = selectedExec.completedNodeIds.includes(node.id);
                          const activeStep = selectedExec.steps.find(
                            (s) => s.nodeId === node.id && s.status === 'Active'
                          );
                          const isOverdue = Boolean(
                            activeStep?.dueAtIso && new Date(activeStep.dueAtIso).getTime() < nowMs
                          );
                          const isRejected = selectedExec.steps.some(
                            (s) => s.nodeId === node.id && s.status === 'Rejected' && !isCurrent && !isCompleted
                          );
                          const meta = WORKFLOW_NODE_META[node.type];
                          return (
                            <div
                              key={node.id}
                              style={{ left: node.x, top: node.y, width: dim.width, height: dim.height }}
                              className={`absolute rounded-xl border-2 px-3 py-2 flex items-center gap-2.5 shadow-sm transition-all ${
                                isCurrent
                                  ? isOverdue
                                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-600 ring-4 ring-rose-500/25'
                                    : 'bg-sky-50 dark:bg-sky-950/60 border-sky-600 ring-4 ring-sky-500/25'
                                  : isCompleted
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-600'
                                  : isRejected
                                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-500'
                                  : 'bg-white/90 dark:bg-slate-900/90 border-slate-300 dark:border-slate-700 opacity-70'
                              }`}
                            >
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  isCurrent
                                    ? isOverdue
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-sky-600 text-white'
                                    : isCompleted
                                    ? 'bg-emerald-700 text-white'
                                    : `${meta.accentBg} ${meta.accentText}`
                                }`}
                              >
                                {isCompleted && !isCurrent ? (
                                  <Check className="w-4 h-4" />
                                ) : (
                                  <WorkflowNodeIcon type={node.type} className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate ethiopic-text">
                                  {pickText(node.labelAm, node.labelEn, lang)}
                                </div>
                                <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                                  {isCurrent
                                    ? activeStep?.assignedDepartmentNameEn ||
                                      activeStep?.assignedUserNameEn ||
                                      (isOverdue ? 'Overdue' : 'In Progress')
                                    : isCompleted
                                    ? pickText('ተጠናቋል', 'Completed', lang)
                                    : pickText(meta.labelAm, meta.labelEn, lang)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Active Pending Actions Panel */}
              {selectedExec.status === 'Running' && activeStepObjects.length > 0 && (
                <div className="space-y-3">
                  {activeStepObjects.map((step) => {
                    const isOverdue = Boolean(step.dueAtIso && new Date(step.dueAtIso).getTime() < nowMs);
                    const isApproval = step.nodeType === 'approval';
                    const isRoutingOrReview =
                      step.nodeType === 'management_routing' ||
                      step.nodeType === 'review_comment' ||
                      step.nodeType === 'forward_transfer';
                    const isBusy = busyNodeId === step.nodeId;
                    return (
                      <div
                        key={step.id}
                        className={`bg-white dark:bg-slate-900 border rounded-xl p-4 space-y-3 ${
                          isOverdue
                            ? 'border-rose-300 dark:border-rose-800'
                            : 'border-sky-300 dark:border-sky-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <WorkflowNodeIcon
                              type={step.nodeType}
                              className={`w-4 h-4 ${isOverdue ? 'text-rose-600' : 'text-sky-600'}`}
                            />
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                              {pickText('ንቁ ደረጃ፡', 'Active Step:', lang)}{' '}
                              {pickText(step.nodeLabelAm, step.nodeLabelEn, lang)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            {isOverdue ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {pickText('የSLA ጊዜ አልፏል', 'SLA Overdue', lang)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                <Clock className="w-3.5 h-3.5" />
                                {pickText('ማብቂያ፡', 'Due:', lang)}{' '}
                                {step.dueAtIso ? (
                                  <DualDateDisplay iso={step.dueAtIso} useEthiopicNumerals={useEthiopicNumerals} />
                                ) : (
                                  '—'
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            {pickText('የተመደበ፡', 'Assigned:', lang)}{' '}
                            <strong className="font-semibold text-slate-900 dark:text-slate-100">
                              {step.assignedUserNameEn || step.assignedDepartmentNameEn || 'Unassigned'}
                            </strong>
                          </span>
                          {step.assignedDepartmentNameEn && step.assignedUserNameEn && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{step.assignedDepartmentNameEn}</span>
                            </>
                          )}
                          {step.linkedTaskId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular text-[11px] text-slate-500">
                                Task {step.linkedTaskId}
                              </span>
                            </>
                          )}
                        </div>

                        {canAct && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            {isRoutingOrReview && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <select
                                  value={deptOverrideByNode[step.nodeId] || ''}
                                  onChange={(e) =>
                                    setDeptOverrideByNode((prev) => ({
                                      ...prev,
                                      [step.nodeId]: e.target.value,
                                    }))
                                  }
                                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                                >
                                  <option value="">
                                    {pickText('ቀጣይ ክፍል (በነባሪ ፍሰት)', 'Next Department (use SOP default)', lang)}
                                  </option>
                                  {state.departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {pickText(d.nameAm, d.nameEn, lang)}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={userOverrideByNode[step.nodeId] || ''}
                                  onChange={(e) =>
                                    setUserOverrideByNode((prev) => ({
                                      ...prev,
                                      [step.nodeId]: e.target.value,
                                    }))
                                  }
                                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                                >
                                  <option value="">
                                    {pickText('ቀጣይ ባለሙያ (በነባሪ)', 'Next Officer (use SOP default)', lang)}
                                  </option>
                                  {state.users
                                    .filter((u) => u.active)
                                    .map((u) => (
                                      <option key={u.id} value={u.id}>
                                        {pickText(u.nameAm, u.nameEn, lang)} ({u.departmentEn})
                                      </option>
                                    ))}
                                </select>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={commentByNode[step.nodeId] || ''}
                                onChange={(e) =>
                                  setCommentByNode((prev) => ({
                                    ...prev,
                                    [step.nodeId]: e.target.value,
                                  }))
                                }
                                placeholder={pickText(
                                  'መመሪያ፣ አስተያየት ወይም የውሳኔ ማብራሪያ ያስገቡ...',
                                  'Add minute instruction, review comment, or decision note...',
                                  lang
                                )}
                                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-700"
                              />
                              {isApproval ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleAction(step.nodeId, 'approved')}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{pickText('አጽድቅ', 'Approve', lang)}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleAction(step.nodeId, 'rejected')}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 rounded-lg disabled:opacity-50 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>{pickText('መልስ / አስተካክል', 'Reject / Return', lang)}</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleAction(
                                      step.nodeId,
                                      isRoutingOrReview ? 'forwarded' : 'completed'
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
                                >
                                  {isRoutingOrReview ? (
                                    <Send className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {isRoutingOrReview
                                      ? pickText('መድብና አስተላልፍ', 'Assign & Forward', lang)
                                      : pickText('አጠናቅቅና ቀጥል', 'Complete & Advance', lang)}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Step-by-Step Audit Trail Table */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {pickText('የአፈጻጸም ደረጃዎችና ኦዲት መዝገብ', 'Execution Trail & Completed Steps', lang)} ({selectedExec.steps.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 text-left">
                        <th className="px-4 py-2 font-medium">{pickText('ደረጃ', 'Step', lang)}</th>
                        <th className="px-3 py-2 font-medium">{pickText('ባለቤት / ፈጻሚ', 'Assignee / Actor', lang)}</th>
                        <th className="px-3 py-2 font-medium">{pickText('ሁኔታ', 'Status', lang)}</th>
                        <th className="px-3 py-2 font-medium">{pickText('ጊዜ', 'Timestamp', lang)}</th>
                        <th className="px-4 py-2 font-medium">{pickText('ማብራሪያ', 'Note / Decision', lang)}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedExec.steps.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap ethiopic-text">
                            <span className="inline-flex items-center gap-1.5">
                              <WorkflowNodeIcon type={s.nodeType} className="w-3.5 h-3.5 text-slate-400" />
                              {pickText(s.nodeLabelAm, s.nodeLabelEn, lang)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {s.actorNameEn || s.assignedUserNameEn || s.assignedDepartmentNameEn || '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-semibold">
                            <span
                              className={
                                s.status === 'Completed'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : s.status === 'Active'
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : s.status === 'Rejected'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-slate-500'
                              }
                            >
                              {s.status}
                              {s.outcome && s.outcome !== 'auto' ? ` · ${s.outcome}` : ''}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap">
                            <DualDateDisplay
                              iso={s.completedAtIso || s.enteredAtIso}
                              useEthiopicNumerals={useEthiopicNumerals}
                            />
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-xs">
                            {s.comment || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Start New Workflow Run Modal */}
      {startOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleLaunchNew(e)}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText('የታተመ የሥራ ፍሰት አስጀምር', 'Start Published Workflow Execution', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setStartOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የታተመ የሥራ ፍሰት (SOP)', 'Published Workflow SOP', lang)}
                </label>
                <select
                  required
                  value={startWfId}
                  onChange={(e) => setStartWfId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {publishedDefs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} v{d.version} — {pickText(d.nameAm, d.nameEn, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የምንጭ ዓይነት', 'Record Type', lang)}
                </label>
                <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {(['Correspondence', 'Document'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setStartSourceType(t);
                        const nextFirst =
                          t === 'Correspondence'
                            ? state.correspondence.find((c) => !c.isTemplate)?.id || ''
                            : state.documents.find((d) => d.status !== 'Trashed')?.id || '';
                        setStartSourceId(nextFirst);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        startSourceType === t
                          ? 'bg-emerald-800 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('ሰነድ / ደብዳቤ ይምረጡ', 'Select Record to Route', lang)}
                </label>
                <select
                  required
                  value={startSourceId}
                  onChange={(e) => setStartSourceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="">— {pickText('ይምረጡ', 'Select', lang)} —</option>
                  {sourceOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStartOpen(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {pickText('ተወው', 'Cancel', lang)}
              </button>
              <button
                type="submit"
                disabled={starting || !startWfId || !startSourceId}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{starting ? pickText('በመጀመር ላይ...', 'Starting...', lang) : pickText('ፍሰቱን ጀምር', 'Start Execution', lang)}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
