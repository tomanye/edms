import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter,
  CheckCircle2,
  Copy,
  FileText,
  Grid,
  History,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ConfirmDialog } from '../ConfirmDialog';
import { DualDateDisplay } from '../DualDateDisplay';
import { pickText } from '../../lib/i18n';
import {
  BRANCH_TYPE_COLORS,
  TOOLBOX_ORDER,
  WORKFLOW_NODE_META,
  getNodeDimensions,
  validateVisualWorkflow,
  type WorkflowValidationIssue,
} from '../../lib/workflowDesigner';
import type {
  DmsState,
  LanguageMode,
  ManagementRoutingLevel,
  RoleId,
  RolePermissionMatrix,
  VisualWorkflowBranchType,
  VisualWorkflowCategory,
  VisualWorkflowConditionField,
  VisualWorkflowConditionOperator,
  VisualWorkflowDefinition,
  VisualWorkflowEdge,
  VisualWorkflowExecution,
  VisualWorkflowGroup,
  VisualWorkflowNode,
  VisualWorkflowNodePermission,
  VisualWorkflowNodeType,
} from '../../types/dms';
import { WorkflowNodeIcon, computeEdgePath } from './WorkflowNodeIcon';

interface VisualWorkflowDesignerProps {
  state: DmsState;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  initialWorkflowId?: string | null;
  onCreateWorkflow: (payload: Partial<VisualWorkflowDefinition>) => Promise<VisualWorkflowDefinition | null>;
  onSaveWorkflow: (id: string, patch: Partial<VisualWorkflowDefinition>) => Promise<void>;
  onPublishWorkflow: (
    id: string,
    payload: {
      nodes: VisualWorkflowNode[];
      edges: VisualWorkflowEdge[];
      groups: VisualWorkflowGroup[];
      changeNoteEn?: string;
    }
  ) => Promise<void>;
  onDuplicateWorkflow: (id: string) => Promise<VisualWorkflowDefinition | null>;
  onRestoreVersion: (id: string, version: number) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onExecuteWorkflow: (
    id: string,
    payload: { sourceType: 'Correspondence' | 'Document'; sourceId: string }
  ) => Promise<VisualWorkflowExecution | null>;
  onOpenExecutions: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface GraphSnapshot {
  nodes: VisualWorkflowNode[];
  edges: VisualWorkflowEdge[];
  groups: VisualWorkflowGroup[];
}

const ALL_PERMISSIONS: VisualWorkflowNodePermission[] = [
  'view',
  'comment',
  'edit',
  'approve',
  'forward',
  'dispatch',
];

const CATEGORIES: VisualWorkflowCategory[] = [
  'Incoming Correspondence',
  'Outgoing Correspondence',
  'Internal Memo',
  'Document Approval',
  'SOP Compliance',
  'Custom',
];

const GROUP_TONE_CLASSES: Record<VisualWorkflowGroup['tone'], string> = {
  slate: 'border-slate-300 dark:border-slate-700 bg-slate-100/40 dark:bg-slate-800/30',
  emerald: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20',
  sky: 'border-sky-300 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20',
  amber: 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20',
};

const SNAP_SIZE = 16;
const snapCoord = (v: number, enabled: boolean) =>
  enabled ? Math.round(v / SNAP_SIZE) * SNAP_SIZE : Math.round(v);

export const VisualWorkflowDesigner: React.FC<VisualWorkflowDesignerProps> = ({
  state,
  lang,
  useEthiopicNumerals,
  rolePerms,
  initialWorkflowId,
  onCreateWorkflow,
  onSaveWorkflow,
  onPublishWorkflow,
  onDuplicateWorkflow,
  onRestoreVersion,
  onDeleteWorkflow,
  onExecuteWorkflow,
  onOpenExecutions,
  onNotify,
}) => {
  const workflows = state.visualWorkflows || [];
  const [selectedWfId, setSelectedWfId] = useState<string>(
    initialWorkflowId || workflows[0]?.id || ''
  );

  useEffect(() => {
    if (initialWorkflowId && workflows.some((w) => w.id === initialWorkflowId)) {
      setSelectedWfId(initialWorkflowId);
    }
  }, [initialWorkflowId, workflows]);

  const activeWf = useMemo(
    () => workflows.find((w) => w.id === selectedWfId) || workflows[0] || null,
    [workflows, selectedWfId]
  );

  // Local editable draft state
  const [nodes, setNodes] = useState<VisualWorkflowNode[]>([]);
  const [edges, setEdges] = useState<VisualWorkflowEdge[]>([]);
  const [groups, setGroups] = useState<VisualWorkflowGroup[]>([]);
  const [dirty, setDirty] = useState(false);

  // Undo / Redo history stacks
  const [undoStack, setUndoStack] = useState<GraphSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<GraphSnapshot[]>([]);

  // SOP metadata draft
  const [sopDraft, setSopDraft] = useState<{
    nameEn: string;
    nameAm: string;
    code: string;
    category: VisualWorkflowCategory;
    descriptionEn: string;
    descriptionAm: string;
    applicableDocTypesText: string;
    responsibleDepartmentIds: string[];
    responsibleRoles: RoleId[];
    autoTriggerOnCorrespondence: boolean;
    autoTriggerDirection: 'Incoming' | 'Outgoing' | 'Internal' | 'All';
    startConditionEn: string;
    completionCriteriaEn: string;
    mandatoryAttachmentsText: string;
    defaultSlaHours: number;
    reminderHoursBefore: number;
    escalationPolicyEn: string;
    notifyOnStart: boolean;
    notifyOnComplete: boolean;
  } | null>(null);

  // Sync local graph whenever selected workflow ID or its updatedAt changes
  const syncedKeyRef = useRef<string>('');
  useEffect(() => {
    if (!activeWf) return;
    const key = `${activeWf.id}:${activeWf.updatedAtIso}`;
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setNodes(structuredClone(activeWf.nodes || []));
    setEdges(structuredClone(activeWf.edges || []));
    setGroups(structuredClone(activeWf.groups || []));
    setSopDraft({
      nameEn: activeWf.nameEn,
      nameAm: activeWf.nameAm,
      code: activeWf.code,
      category: activeWf.category,
      descriptionEn: activeWf.descriptionEn,
      descriptionAm: activeWf.descriptionAm,
      applicableDocTypesText: (activeWf.applicableDocTypes || []).join(', '),
      responsibleDepartmentIds: [...(activeWf.responsibleDepartmentIds || [])],
      responsibleRoles: [...(activeWf.responsibleRoles || [])],
      autoTriggerOnCorrespondence: Boolean(activeWf.autoTriggerOnCorrespondence),
      autoTriggerDirection: activeWf.autoTriggerDirection || 'Incoming',
      startConditionEn: activeWf.startConditionEn || '',
      completionCriteriaEn: activeWf.completionCriteriaEn || '',
      mandatoryAttachmentsText: (activeWf.mandatoryAttachments || []).join(', '),
      defaultSlaHours: activeWf.defaultSlaHours || 24,
      reminderHoursBefore: activeWf.reminderHoursBefore || 4,
      escalationPolicyEn: activeWf.escalationPolicyEn || '',
      notifyOnStart: activeWf.notifyOnStart !== false,
      notifyOnComplete: activeWf.notifyOnComplete !== false,
    });
    setUndoStack([]);
    setRedoStack([]);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    setSelectedGroupId(null);
    setDirty(false);
  }, [activeWf]);

  // Studio UI states
  const [studioTab, setStudioTab] = useState<'canvas' | 'sop' | 'versions'>('canvas');
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(0.76);
  const [pan, setPan] = useState({ x: 18, y: 18 });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showValidationPanel, setShowValidationPanel] = useState(false);

  // Selection states
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  // Interactive pointer states
  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    kind: 'node' | 'pan' | 'group' | 'group_resize';
    id?: string;
    startClientX: number;
    startClientY: number;
    origPositions?: Record<string, { x: number; y: number }>;
    origPan?: { x: number; y: number };
    origGroup?: { x: number; y: number; width: number; height: number };
    moved: boolean;
  } | null>(null);

  // Connector drawing state
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [connectPointer, setConnectPointer] = useState<{ x: number; y: number } | null>(null);

  // Modals
  const [saving, setSaving] = useState(false);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameAm, setNewNameAm] = useState('');
  const [newCategory, setNewCategory] = useState<VisualWorkflowCategory>('Incoming Correspondence');
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishNote, setPublishNote] = useState('');
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [runSourceType, setRunSourceType] = useState<'Correspondence' | 'Document'>('Correspondence');
  const [runSourceId, setRunSourceId] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Permissions
  const canCreate =
    rolePerms.moduleMatrix.workflowManagement.create ||
    rolePerms.moduleMatrix.workflowManagement.manage;
  const canEdit =
    rolePerms.moduleMatrix.workflowManagement.edit ||
    rolePerms.moduleMatrix.workflowManagement.manage;
  const canPublish =
    rolePerms.moduleMatrix.workflowManagement.approve ||
    rolePerms.moduleMatrix.workflowManagement.manage;
  const canDelete =
    rolePerms.moduleMatrix.workflowManagement.delete ||
    rolePerms.moduleMatrix.workflowManagement.manage;

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-29),
      {
        nodes: structuredClone(nodes),
        edges: structuredClone(edges),
        groups: structuredClone(groups),
      },
    ]);
    setRedoStack([]);
  }, [nodes, edges, groups]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        { nodes: structuredClone(nodes), edges: structuredClone(edges), groups: structuredClone(groups) },
      ]);
      setNodes(last.nodes);
      setEdges(last.edges);
      setGroups(last.groups);
      setDirty(true);
      return prev.slice(0, -1);
    });
  }, [nodes, edges, groups]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        { nodes: structuredClone(nodes), edges: structuredClone(edges), groups: structuredClone(groups) },
      ]);
      setNodes(next.nodes);
      setEdges(next.edges);
      setGroups(next.groups);
      setDirty(true);
      return prev.slice(0, -1);
    });
  }, [nodes, edges, groups]);

  // Validation
  const validationIssues: WorkflowValidationIssue[] = useMemo(
    () =>
      validateVisualWorkflow({
        nameEn: sopDraft?.nameEn || activeWf?.nameEn || '',
        nodes,
        edges,
      }),
    [sopDraft?.nameEn, activeWf?.nameEn, nodes, edges]
  );
  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;
  const issueNodeSet = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>();
    for (const iss of validationIssues) {
      if (!iss.nodeId) continue;
      if (iss.severity === 'error' || !map.has(iss.nodeId)) {
        map.set(iss.nodeId, iss.severity);
      }
    }
    return map;
  }, [validationIssues]);

  // Convert client mouse coords to canvas logical coords
  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasViewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  // Delete selected items helper
  const deleteSelected = useCallback(() => {
    if (!canEdit) return;
    if (selectedNodeIds.length > 0) {
      pushHistory();
      const idSet = new Set(selectedNodeIds);
      setNodes((prev) => prev.filter((n) => !idSet.has(n.id)));
      setEdges((prev) => prev.filter((e) => !idSet.has(e.sourceId) && !idSet.has(e.targetId)));
      setSelectedNodeIds([]);
      setDirty(true);
    } else if (selectedEdgeId) {
      pushHistory();
      setEdges((prev) => prev.filter((e) => e.id !== selectedEdgeId));
      setSelectedEdgeId(null);
      setDirty(true);
    } else if (selectedGroupId) {
      pushHistory();
      setGroups((prev) => prev.filter((g) => g.id !== selectedGroupId));
      setSelectedGroupId(null);
      setDirty(true);
    }
  }, [canEdit, selectedNodeIds, selectedEdgeId, selectedGroupId, pushHistory]);

  // Keyboard shortcuts: Undo, Redo, Delete, Escape
  useEffect(() => {
    if (studioTab !== 'canvas') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeIds.length > 0 || selectedEdgeId || selectedGroupId) {
          e.preventDefault();
          deleteSelected();
        }
      } else if (e.key === 'Escape') {
        setConnectingFromId(null);
        setConnectPointer(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioTab, handleUndo, handleRedo, deleteSelected, selectedNodeIds, selectedEdgeId, selectedGroupId]);

  // Global mouse move/up for dragging nodes, groups, resizing groups, panning, and connecting
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (connectingFromId) {
        setConnectPointer(clientToCanvas(e.clientX, e.clientY));
      }
      const drag = dragStateRef.current;
      if (!drag) return;
      const dxScreen = e.clientX - drag.startClientX;
      const dyScreen = e.clientY - drag.startClientY;
      if (Math.abs(dxScreen) > 2 || Math.abs(dyScreen) > 2) {
        drag.moved = true;
      }

      if (drag.kind === 'pan' && drag.origPan) {
        setPan({ x: drag.origPan.x + dxScreen, y: drag.origPan.y + dyScreen });
      } else if (drag.kind === 'node' && drag.origPositions && canEdit) {
        const dx = dxScreen / zoom;
        const dy = dyScreen / zoom;
        setNodes((prev) =>
          prev.map((n) => {
            const orig = drag.origPositions![n.id];
            if (!orig) return n;
            return {
              ...n,
              x: Math.max(16, snapCoord(orig.x + dx, snapToGrid)),
              y: Math.max(16, snapCoord(orig.y + dy, snapToGrid)),
            };
          })
        );
        setDirty(true);
      } else if (drag.kind === 'group' && drag.id && drag.origGroup && canEdit) {
        const dx = dxScreen / zoom;
        const dy = dyScreen / zoom;
        setGroups((prev) =>
          prev.map((g) =>
            g.id === drag.id
              ? {
                  ...g,
                  x: Math.max(8, snapCoord(drag.origGroup!.x + dx, snapToGrid)),
                  y: Math.max(8, snapCoord(drag.origGroup!.y + dy, snapToGrid)),
                }
              : g
          )
        );
        setDirty(true);
      } else if (drag.kind === 'group_resize' && drag.id && drag.origGroup && canEdit) {
        const dx = dxScreen / zoom;
        const dy = dyScreen / zoom;
        setGroups((prev) =>
          prev.map((g) =>
            g.id === drag.id
              ? {
                  ...g,
                  width: Math.max(240, snapCoord(drag.origGroup!.width + dx, snapToGrid)),
                  height: Math.max(140, snapCoord(drag.origGroup!.height + dy, snapToGrid)),
                }
              : g
          )
        );
        setDirty(true);
      }
    };

    const onMouseUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [canEdit, clientToCanvas, connectingFromId, snapToGrid, zoom]);

  const addNodeAt = (type: VisualWorkflowNodeType, x?: number, y?: number) => {
    if (!canEdit) return;
    pushHistory();
    const meta = WORKFLOW_NODE_META[type];
    const fallbackX =
      nodes.length > 0 ? Math.max(...nodes.map((n) => n.x)) + 260 : 80;
    const fallbackY = 180 + (nodes.length % 3) * 40;
    const newNode: VisualWorkflowNode = {
      id: `n-${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      labelEn: meta.labelEn,
      labelAm: meta.labelAm,
      descriptionEn: meta.shortDescEn,
      x: Math.max(16, snapCoord(x ?? fallbackX, snapToGrid)),
      y: Math.max(16, snapCoord(y ?? fallbackY, snapToGrid)),
      config: structuredClone(meta.defaultConfig),
    };
    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeIds([newNode.id]);
    setSelectedEdgeId(null);
    setSelectedGroupId(null);
    setDirty(true);
  };

  const addSwimlaneGroup = () => {
    if (!canEdit) return;
    pushHistory();
    const newGroup: VisualWorkflowGroup = {
      id: `grp-${Date.now().toString(36)}`,
      labelEn: `Phase ${groups.length + 1}`,
      labelAm: `ደረጃ ${groups.length + 1}`,
      x: snapCoord(40 + groups.length * 40, snapToGrid),
      y: snapCoord(40 + groups.length * 32, snapToGrid),
      width: 520,
      height: 240,
      tone: (['emerald', 'sky', 'amber', 'slate'] as const)[groups.length % 4],
    };
    setGroups((prev) => [...prev, newGroup]);
    setSelectedGroupId(newGroup.id);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    setDirty(true);
  };

  const completeConnection = (targetNodeId: string) => {
    if (!connectingFromId || !canEdit) return;
    if (connectingFromId === targetNodeId) {
      setConnectingFromId(null);
      setConnectPointer(null);
      return;
    }
    const exists = edges.some(
      (e) => e.sourceId === connectingFromId && e.targetId === targetNodeId
    );
    if (exists) {
      setConnectingFromId(null);
      setConnectPointer(null);
      return;
    }
    const srcNode = nodes.find((n) => n.id === connectingFromId);
    const existingFromSrc = edges.filter((e) => e.sourceId === connectingFromId);
    let branchType: VisualWorkflowBranchType = 'default';
    let labelEn = 'Next';
    let labelAm = 'ቀጣይ';
    if (srcNode?.type === 'decision') {
      branchType = existingFromSrc.length === 0 ? 'yes' : 'no';
      labelEn = branchType === 'yes' ? 'YES' : 'NO';
      labelAm = branchType === 'yes' ? 'አዎ' : 'አይ';
    } else if (srcNode?.type === 'approval') {
      const hasApproved = existingFromSrc.some((e) => e.branchType === 'approved');
      branchType = hasApproved ? 'rejected' : 'approved';
      labelEn = hasApproved ? 'Rejected · Revise' : 'Approved';
      labelAm = hasApproved ? 'ተመልሷል · አስተካክል' : 'ጸድቋል';
    } else if (srcNode?.type === 'parallel') {
      branchType = 'parallel';
      labelEn = `Branch ${existingFromSrc.length + 1}`;
      labelAm = `ቅርንጫፍ ${existingFromSrc.length + 1}`;
    }

    pushHistory();
    const newEdge: VisualWorkflowEdge = {
      id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      sourceId: connectingFromId,
      targetId: targetNodeId,
      labelEn,
      labelAm,
      branchType,
    };
    setEdges((prev) => [...prev, newEdge]);
    setSelectedEdgeId(newEdge.id);
    setSelectedNodeIds([]);
    setSelectedGroupId(null);
    setConnectingFromId(null);
    setConnectPointer(null);
    setDirty(true);
  };

  // Auto-align nodes horizontally using BFS layers from Start
  const handleAutoAlignLayout = () => {
    if (!canEdit || nodes.length === 0) return;
    pushHistory();
    const starts = nodes.filter((n) => n.type === 'start');
    const levelMap = new Map<string, number>();
    const q: Array<{ id: string; lvl: number }> = (starts.length > 0 ? starts : [nodes[0]]).map(
      (n) => ({ id: n.id, lvl: 0 })
    );
    while (q.length > 0) {
      const { id, lvl } = q.shift()!;
      if (levelMap.has(id)) continue;
      levelMap.set(id, lvl);
      for (const e of edges) {
        if (e.sourceId === id && e.branchType !== 'rejected' && e.branchType !== 'resubmit') {
          if (!levelMap.has(e.targetId)) q.push({ id: e.targetId, lvl: lvl + 1 });
        }
      }
    }
    let maxLvl = Math.max(0, ...Array.from(levelMap.values()));
    for (const n of nodes) {
      if (!levelMap.has(n.id)) {
        maxLvl += 1;
        levelMap.set(n.id, maxLvl);
      }
    }
    const cols = new Map<number, VisualWorkflowNode[]>();
    for (const n of nodes) {
      const l = levelMap.get(n.id) || 0;
      if (!cols.has(l)) cols.set(l, []);
      cols.get(l)!.push(n);
    }
    const updated = nodes.map((n) => {
      const l = levelMap.get(n.id) || 0;
      const col = cols.get(l)!;
      const idx = col.findIndex((c) => c.id === n.id);
      const totalHeight = col.length * 128;
      const startY = Math.max(64, 240 - totalHeight / 2);
      return {
        ...n,
        x: snapCoord(48 + l * 268, snapToGrid),
        y: snapCoord(startY + idx * 136, snapToGrid),
      };
    });
    setNodes(updated);
    setPan({ x: 20, y: 20 });
    setDirty(true);
  };

  // Multi-select align helpers
  const alignSelectedNodes = (axis: 'horizontal' | 'vertical') => {
    if (!canEdit || selectedNodeIds.length < 2) return;
    pushHistory();
    const sel = nodes.filter((n) => selectedNodeIds.includes(n.id));
    if (axis === 'horizontal') {
      const avgY = sel.reduce((sum, n) => sum + n.y, 0) / sel.length;
      setNodes((prev) =>
        prev.map((n) =>
          selectedNodeIds.includes(n.id) ? { ...n, y: snapCoord(avgY, snapToGrid) } : n
        )
      );
    } else {
      const avgX = sel.reduce((sum, n) => sum + n.x, 0) / sel.length;
      setNodes((prev) =>
        prev.map((n) =>
          selectedNodeIds.includes(n.id) ? { ...n, x: snapCoord(avgX, snapToGrid) } : n
        )
      );
    }
    setDirty(true);
  };

  const handleFitView = useCallback(() => {
    const vp = canvasViewportRef.current;
    if (!vp || nodes.length === 0) return;
    const rect = vp.getBoundingClientRect();
    let maxX = 400;
    let maxY = 300;
    for (const n of nodes) {
      const dim = getNodeDimensions(n);
      maxX = Math.max(maxX, n.x + dim.width + 60);
      maxY = Math.max(maxY, n.y + dim.height + 90);
    }
    const scaleX = (rect.width - 32) / maxX;
    const scaleY = (rect.height - 32) / maxY;
    const nextZoom = Math.max(0.35, Math.min(1, +Math.min(scaleX, scaleY).toFixed(2)));
    setZoom(nextZoom);
    setPan({ x: 16, y: 16 });
  }, [nodes]);

  const buildSavePayload = (): Partial<VisualWorkflowDefinition> => ({
    ...(sopDraft
      ? {
          nameEn: sopDraft.nameEn.trim(),
          nameAm: sopDraft.nameAm.trim() || sopDraft.nameEn.trim(),
          code: sopDraft.code.trim().toUpperCase(),
          category: sopDraft.category,
          descriptionEn: sopDraft.descriptionEn.trim(),
          descriptionAm: sopDraft.descriptionAm.trim(),
          applicableDocTypes: sopDraft.applicableDocTypesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          responsibleDepartmentIds: sopDraft.responsibleDepartmentIds,
          responsibleRoles: sopDraft.responsibleRoles,
          autoTriggerOnCorrespondence: sopDraft.autoTriggerOnCorrespondence,
          autoTriggerDirection: sopDraft.autoTriggerDirection,
          startConditionEn: sopDraft.startConditionEn.trim(),
          completionCriteriaEn: sopDraft.completionCriteriaEn.trim(),
          mandatoryAttachments: sopDraft.mandatoryAttachmentsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          defaultSlaHours: Math.max(1, Number(sopDraft.defaultSlaHours) || 24),
          reminderHoursBefore: Math.max(1, Number(sopDraft.reminderHoursBefore) || 4),
          escalationPolicyEn: sopDraft.escalationPolicyEn.trim(),
          notifyOnStart: sopDraft.notifyOnStart,
          notifyOnComplete: sopDraft.notifyOnComplete,
        }
      : {}),
    nodes,
    edges,
    groups,
  });

  const handleSave = async () => {
    if (!activeWf || !canEdit) return;
    setSaving(true);
    try {
      await onSaveWorkflow(activeWf.id, buildSavePayload());
      setDirty(false);
      onNotify(
        'success',
        pickText('የሥራ ፍሰቱ ተቀምጧል።', `Saved "${sopDraft?.nameEn || activeWf.nameEn}".`, lang)
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save workflow.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPublish = async () => {
    if (!activeWf || !canPublish) return;
    if (errorCount > 0) {
      setShowValidationPanel(true);
      setPublishModalOpen(false);
      onNotify(
        'error',
        pickText(
          'ከማተም በፊት የማረጋገጫ ስህተቶችን ያስተካክሉ።',
          `Resolve ${errorCount} validation error(s) before publishing.`,
          lang
        )
      );
      return;
    }
    setSaving(true);
    try {
      if (dirty) {
        await onSaveWorkflow(activeWf.id, buildSavePayload());
      }
      await onPublishWorkflow(activeWf.id, {
        nodes,
        edges,
        groups,
        changeNoteEn: publishNote.trim() || undefined,
      });
      setPublishNote('');
      setPublishModalOpen(false);
      setDirty(false);
      onNotify(
        'success',
        pickText('የሥራ ፍሰቱ በተሳካ ሁኔታ ታትሟል!', 'Workflow published and ready for live execution.', lang)
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNameEn.trim()) return;
    setSaving(true);
    try {
      const created = await onCreateWorkflow({
        nameEn: newNameEn.trim(),
        nameAm: newNameAm.trim() || newNameEn.trim(),
        category: newCategory,
      });
      if (created) {
        setSelectedWfId(created.id);
      }
      setNewNameEn('');
      setNewNameAm('');
      setNewModalOpen(false);
      onNotify('success', pickText('አዲስ የሥራ ፍሰት ተፈጥሯል።', 'Created new draft workflow.', lang));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Create failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunOnRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWf || !runSourceId) return;
    setSaving(true);
    try {
      await onExecuteWorkflow(activeWf.id, {
        sourceType: runSourceType,
        sourceId: runSourceId,
      });
      setRunModalOpen(false);
      onNotify(
        'success',
        pickText(
          'ፍሰቱ ተጀምሯል! ወደ ቀጥታ አፈጻጸም እየሄዱ ነው።',
          'Workflow execution launched! Routing tasks have been created.',
          lang
        )
      );
      onOpenExecutions();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setSaving(false);
    }
  };

  // Update helpers for Inspector
  const updateSelectedNode = (patch: Partial<VisualWorkflowNode>) => {
    if (selectedNodeIds.length !== 1 || !canEdit) return;
    const id = selectedNodeIds[0];
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
    setDirty(true);
  };

  const updateSelectedNodeConfig = (patch: Partial<VisualWorkflowNode['config']>) => {
    if (selectedNodeIds.length !== 1 || !canEdit) return;
    const id = selectedNodeIds[0];
    setNodes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, config: { ...n.config, ...patch } } : n))
    );
    setDirty(true);
  };

  const updateSelectedEdge = (patch: Partial<VisualWorkflowEdge>) => {
    if (!selectedEdgeId || !canEdit) return;
    setEdges((prev) => prev.map((e) => (e.id === selectedEdgeId ? { ...e, ...patch } : e)));
    setDirty(true);
  };

  const updateSelectedGroup = (patch: Partial<VisualWorkflowGroup>) => {
    if (!selectedGroupId || !canEdit) return;
    setGroups((prev) => prev.map((g) => (g.id === selectedGroupId ? { ...g, ...patch } : g)));
    setDirty(true);
  };

  const selectedNode =
    selectedNodeIds.length === 1 ? nodes.find((n) => n.id === selectedNodeIds[0]) || null : null;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) || null : null;
  const selectedGroup = selectedGroupId
    ? groups.find((g) => g.id === selectedGroupId) || null
    : null;

  const getNodeSubtitle = (node: VisualWorkflowNode): string => {
    if (node.config?.assigneeUserId) {
      const u = state.users.find((usr) => usr.id === node.config.assigneeUserId);
      if (u) return pickText(u.nameAm, u.nameEn, lang);
    }
    if (node.config?.departmentId) {
      const d = state.departments.find((dep) => dep.id === node.config.departmentId);
      if (d) return pickText(d.nameAm, d.nameEn, lang);
    }
    if (node.config?.managementLevel) {
      const lvlMap: Record<ManagementRoutingLevel, string> = {
        DG: 'Director General (DG)',
        DDG: 'Deputy DG (DDG)',
        Director: 'Director',
        TeamLead: 'Team Lead',
      };
      return lvlMap[node.config.managementLevel];
    }
    if (node.type === 'decision' && node.config?.decisionField) {
      return `Rule: ${node.config.decisionField}`;
    }
    if (node.type === 'sla_timer' && node.config?.slaDurationValue) {
      return `${node.config.slaDurationValue} ${node.config.slaDurationUnit || 'hours'} · ${node.config.escalationAction || 'escalate'}`;
    }
    if (node.type === 'parallel') {
      return node.config?.parallelMode === 'any' ? 'Join: First branch' : 'Join: Wait all';
    }
    const meta = WORKFLOW_NODE_META[node.type];
    return pickText(meta.labelAm, meta.labelEn, lang);
  };

  const sourceOptions = useMemo(() => {
    if (runSourceType === 'Correspondence') {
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
  }, [runSourceType, state.correspondence, state.documents, lang]);

  const toolboxGroups: Array<{
    key: 'flow' | 'routing' | 'action' | 'automation';
    titleEn: string;
    titleAm: string;
  }> = [
    { key: 'flow', titleEn: 'Initiation & Closure', titleAm: 'መጀመሪያና መዝጊያ' },
    { key: 'routing', titleEn: 'Routing & Assignment', titleAm: 'መምሪያና ምደባ' },
    { key: 'action', titleEn: 'Review & Approval', titleAm: 'ግምገማና ማጽደቅ' },
    { key: 'automation', titleEn: 'Gateways & Automation', titleAm: 'ውሳኔና ራስ-ሰር' },
  ];

  const containerClass = fullscreen
    ? 'fixed inset-0 z-40 bg-slate-50 dark:bg-slate-950 flex flex-col p-3'
    : 'flex flex-col space-y-3';

  return (
    <div className={containerClass}>
      {/* Top Studio Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <select
            aria-label="Select workflow definition"
            value={activeWf?.id || ''}
            onChange={(e) => setSelectedWfId(e.target.value)}
            className="max-w-[300px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-700"
          >
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} · {pickText(w.nameAm, w.nameEn, lang)} (v{w.version} · {w.status})
              </option>
            ))}
          </select>

          {activeWf && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeWf.status === 'Published'
                      ? 'bg-emerald-500'
                      : activeWf.status === 'Draft'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                  }`}
                />
                <span
                  className={
                    activeWf.status === 'Published'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  {activeWf.status}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">v{activeWf.version}</span>
              {activeWf.autoTriggerOnCorrespondence && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    Auto ({activeWf.autoTriggerDirection || 'All'})
                  </span>
                </>
              )}
              {dirty && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    {pickText('ያልተቀመጠ ለውጥ', 'Unsaved edits', lang)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Studio Mode Tabs + Primary Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs">
            {(
              [
                { id: 'canvas', labelEn: 'Flowchart', labelAm: 'ንድፍ', icon: LayoutGrid },
                { id: 'sop', labelEn: 'SOP Config', labelAm: 'የSOP ቅንብር', icon: FileText },
                { id: 'versions', labelEn: `Versions (${activeWf?.versionHistory.length || 0})`, labelAm: `እትሞች (${activeWf?.versionHistory.length || 0})`, icon: History },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStudioTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    studioTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{pickText(tab.labelAm, tab.labelEn, lang)}</span>
                </button>
              );
            })}
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{pickText('አዲስ', 'New', lang)}</span>
            </button>
          )}

          {activeWf && canCreate && (
            <button
              type="button"
              onClick={async () => {
                const copy = await onDuplicateWorkflow(activeWf.id);
                if (copy) {
                  setSelectedWfId(copy.id);
                  onNotify('success', pickText('ንድፉ ተገልብጧል።', `Duplicated as "${copy.nameEn}".`, lang));
                }
              }}
              title={pickText('ንድፉን ገልብጥ', 'Duplicate workflow', lang)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-700 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}

          {activeWf && canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-700 text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? pickText('በማስቀመጥ...', 'Saving...', lang) : pickText('አስቀምጥ', 'Save', lang)}</span>
            </button>
          )}

          {activeWf && canPublish && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setPublishModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{pickText('አትም', 'Publish', lang)}</span>
            </button>
          )}

          {activeWf && activeWf.status === 'Published' && canCreate && (
            <button
              type="button"
              onClick={() => {
                setRunSourceType('Correspondence');
                setRunSourceId(state.correspondence.find((c) => !c.isTemplate)?.id || '');
                setRunModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{pickText('አስኪድ', 'Run', lang)}</span>
            </button>
          )}

          {activeWf && canDelete && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              title={pickText('ሰርዝ', 'Delete workflow', lang)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? 'Exit fullscreen' : 'Expand studio'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-700 cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* CANVAS TAB */}
      {studioTab === 'canvas' && activeWf && (
        <div
          className={`grid grid-cols-1 lg:grid-cols-12 gap-3 ${
            fullscreen ? 'flex-1 min-h-0' : 'h-[660px]'
          }`}
        >
          {/* Left: Workflow Element Toolbox */}
          <aside className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden min-h-0">
            <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText('የፍሰት አካላት', 'Workflow Elements', lang)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {pickText('ጎትተው ይጣሉ ወይም ይጫኑ', 'Drag onto canvas or click', lang)}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-3">
              {toolboxGroups.map((grp) => {
                const items = TOOLBOX_ORDER.map((t) => WORKFLOW_NODE_META[t]).filter(
                  (m) => m.category === grp.key
                );
                return (
                  <div key={grp.key} className="space-y-1">
                    <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {pickText(grp.titleAm, grp.titleEn, lang)}
                    </div>
                    {items.map((meta) => (
                      <button
                        key={meta.type}
                        type="button"
                        disabled={!canEdit}
                        draggable={canEdit}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/mesob-wf-node', meta.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => addNodeAt(meta.type)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-600 dark:hover:border-emerald-500 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors cursor-grab active:cursor-grabbing disabled:opacity-50"
                      >
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${meta.accentBg} ${meta.accentText}`}
                        >
                          <WorkflowNodeIcon type={meta.type} className="w-3.5 h-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate ethiopic-text">
                            {pickText(meta.labelAm, meta.labelEn, lang)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center: Interactive Flowchart Canvas */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden min-h-0 relative">
            {/* Canvas Tools Strip */}
            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />

                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))}
                  title="Zoom out"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleFitView}
                  title="Fit workflow to viewport"
                  className="px-2 py-1 text-[11px] font-mono-tabular rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 cursor-pointer"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
                  title="Zoom in"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />

                <button
                  type="button"
                  onClick={() => setSnapToGrid((s) => !s)}
                  title="Toggle snap-to-grid"
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border cursor-pointer ${
                    snapToGrid
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  <span className="hidden sm:inline">Snap</span>
                </button>

                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={handleAutoAlignLayout}
                      title="Auto-arrange workflow layout"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 cursor-pointer"
                    >
                      <LayoutGrid className="w-3 h-3" />
                      <span className="hidden sm:inline">{pickText('አስተካክል', 'Auto-Align', lang)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={addSwimlaneGroup}
                      title="Add swimlane group frame"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 cursor-pointer"
                    >
                      <Layers className="w-3 h-3" />
                      <span className="hidden sm:inline">{pickText('ቡድን', 'Group', lang)}</span>
                    </button>
                  </>
                )}

                {selectedNodeIds.length >= 2 && canEdit && (
                  <>
                    <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />
                    <button
                      type="button"
                      onClick={() => alignSelectedNodes('horizontal')}
                      title="Align selected horizontally"
                      className="p-1.5 rounded border border-emerald-600 bg-emerald-50 text-emerald-800 cursor-pointer"
                    >
                      <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => alignSelectedNodes('vertical')}
                      title="Align selected vertically"
                      className="p-1.5 rounded border border-emerald-600 bg-emerald-50 text-emerald-800 cursor-pointer"
                    >
                      <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowValidationPanel((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                  errorCount > 0
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    : warningCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                {errorCount > 0 ? (
                  <AlertCircle className="w-3.5 h-3.5" />
                ) : warningCount > 0 ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {errorCount > 0
                    ? `${errorCount} Error${errorCount > 1 ? 's' : ''}`
                    : warningCount > 0
                    ? `${warningCount} Warning${warningCount > 1 ? 's' : ''}`
                    : pickText('ትክክል ነው', 'Valid', lang)}
                </span>
              </button>
            </div>

            {/* Interactive Connection Hint */}
            {connectingFromId && (
              <div className="px-3 py-1.5 bg-emerald-800 text-white text-[11px] flex items-center justify-between">
                <span>
                  {pickText(
                    'መስመሩን ለማገናኘት የታለመውን አካል ይጫኑ (ለመሰረዝ Esc ይጫኑ)',
                    'Click any target node to finish connector (press Esc to cancel)',
                    lang
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConnectingFromId(null);
                    setConnectPointer(null);
                  }}
                  className="underline font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Infinite Pan/Zoom Viewport */}
            <div
              ref={canvasViewportRef}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/mesob-wf-node')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const nodeType = e.dataTransfer.getData('application/mesob-wf-node') as VisualWorkflowNodeType;
                if (nodeType && WORKFLOW_NODE_META[nodeType]) {
                  const pt = clientToCanvas(e.clientX, e.clientY);
                  const dim = WORKFLOW_NODE_META[nodeType];
                  addNodeAt(nodeType, pt.x - dim.width / 2, pt.y - dim.height / 2);
                }
              }}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  const delta = e.deltaY > 0 ? -0.06 : 0.06;
                  setZoom((z) => Math.max(0.35, Math.min(1.5, +(z + delta).toFixed(2))));
                }
              }}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
                  if (connectingFromId) {
                    setConnectingFromId(null);
                    setConnectPointer(null);
                    return;
                  }
                  setSelectedNodeIds([]);
                  setSelectedEdgeId(null);
                  setSelectedGroupId(null);
                  dragStateRef.current = {
                    kind: 'pan',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origPan: { ...pan },
                    moved: false,
                  };
                }
              }}
              className="flex-1 relative overflow-hidden select-none cursor-grab active:cursor-grabbing bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:18px_18px] bg-slate-50/70 dark:bg-slate-950"
            >
              <div
                data-canvas-bg="true"
                className="absolute inset-0 origin-top-left"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  width: 3000,
                  height: 2000,
                }}
              >
                {/* Swimlane Group Frames */}
                {groups.map((grp) => {
                  const isSel = selectedGroupId === grp.id;
                  return (
                    <div
                      key={grp.id}
                      style={{ left: grp.x, top: grp.y, width: grp.width, height: grp.height }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedGroupId(grp.id);
                        setSelectedNodeIds([]);
                        setSelectedEdgeId(null);
                        if (!canEdit) return;
                        pushHistory();
                        dragStateRef.current = {
                          kind: 'group',
                          id: grp.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origGroup: { x: grp.x, y: grp.y, width: grp.width, height: grp.height },
                          moved: false,
                        };
                      }}
                      className={`absolute rounded-xl border-2 border-dashed transition-colors ${
                        GROUP_TONE_CLASSES[grp.tone || 'slate']
                      } ${isSel ? 'ring-2 ring-emerald-600' : ''}`}
                    >
                      <div className="px-3 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 ethiopic-text cursor-move">
                        {pickText(grp.labelAm, grp.labelEn, lang)}
                      </div>
                      {canEdit && (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            pushHistory();
                            dragStateRef.current = {
                              kind: 'group_resize',
                              id: grp.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              origGroup: { x: grp.x, y: grp.y, width: grp.width, height: grp.height },
                              moved: false,
                            };
                          }}
                          title="Resize group"
                          className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-sm bg-slate-400/60 hover:bg-emerald-700 cursor-nwse-resize"
                        />
                      )}
                    </div>
                  );
                })}

                {/* SVG Connector Layer */}
                <svg className="absolute inset-0 pointer-events-none" width={3000} height={2000}>
                  <defs>
                    {Object.entries(BRANCH_TYPE_COLORS).map(([bt, style]) => (
                      <marker
                        key={bt}
                        id={`wf-arrow-${bt}`}
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6.5"
                        markerHeight="6.5"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill={style.stroke} />
                      </marker>
                    ))}
                    <marker
                      id="wf-arrow-selected"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#047857" />
                    </marker>
                  </defs>

                  {edges.map((edge) => {
                    const src = nodes.find((n) => n.id === edge.sourceId);
                    const tgt = nodes.find((n) => n.id === edge.targetId);
                    if (!src || !tgt) return null;
                    const geom = computeEdgePath(src, tgt);
                    const isSel = selectedEdgeId === edge.id;
                    const btStyle = BRANCH_TYPE_COLORS[edge.branchType] || BRANCH_TYPE_COLORS.default;
                    const isDashed =
                      edge.branchType === 'rejected' ||
                      edge.branchType === 'resubmit' ||
                      edge.branchType === 'escalate';
                    return (
                      <g key={edge.id}>
                        {/* Invisible wide hit path */}
                        <path
                          d={geom.d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={16}
                          className="pointer-events-auto cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEdgeId(edge.id);
                            setSelectedNodeIds([]);
                            setSelectedGroupId(null);
                          }}
                        />
                        <path
                          d={geom.d}
                          fill="none"
                          stroke={isSel ? '#047857' : btStyle.stroke}
                          strokeWidth={isSel ? 3.2 : 2.1}
                          strokeDasharray={isDashed ? '6 4' : undefined}
                          markerEnd={isSel ? 'url(#wf-arrow-selected)' : `url(#wf-arrow-${edge.branchType})`}
                        />
                      </g>
                    );
                  })}

                  {/* Rubber-band live connection line */}
                  {connectingFromId && connectPointer && (() => {
                    const src = nodes.find((n) => n.id === connectingFromId);
                    if (!src) return null;
                    const sDim = getNodeDimensions(src);
                    const sx = src.x + sDim.width;
                    const sy = src.y + sDim.height / 2;
                    const tx = connectPointer.x;
                    const ty = connectPointer.y;
                    const c = Math.max(40, Math.abs(tx - sx) * 0.4);
                    return (
                      <path
                        d={`M ${sx} ${sy} C ${sx + c} ${sy}, ${tx - c} ${ty}, ${tx} ${ty}`}
                        fill="none"
                        stroke="#059669"
                        strokeWidth={2.2}
                        strokeDasharray="6 4"
                      />
                    );
                  })()}
                </svg>

                {/* Edge Midpoint Labels (clickable) */}
                {edges.map((edge) => {
                  const src = nodes.find((n) => n.id === edge.sourceId);
                  const tgt = nodes.find((n) => n.id === edge.targetId);
                  if (!src || !tgt) return null;
                  const geom = computeEdgePath(src, tgt);
                  const isSel = selectedEdgeId === edge.id;
                  const btStyle = BRANCH_TYPE_COLORS[edge.branchType] || BRANCH_TYPE_COLORS.default;
                  const labelText = pickText(edge.labelAm || edge.labelEn, edge.labelEn, lang);
                  if (!labelText) return null;
                  return (
                    <button
                      key={`lbl-${edge.id}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setSelectedNodeIds([]);
                        setSelectedGroupId(null);
                      }}
                      style={{
                        left: geom.midX,
                        top: geom.midY,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`absolute px-2 py-0.5 text-[10px] font-semibold rounded border shadow-xs whitespace-nowrap transition-transform cursor-pointer ${
                        isSel
                          ? 'bg-emerald-800 text-white border-emerald-900 scale-105'
                          : `${btStyle.badgeBg} ${btStyle.badgeText} hover:scale-105`
                      }`}
                    >
                      {labelText}
                    </button>
                  );
                })}

                {/* Interactive Draggable Workflow Nodes */}
                {nodes.map((node) => {
                  const meta = WORKFLOW_NODE_META[node.type] || WORKFLOW_NODE_META.user_assignment;
                  const dim = getNodeDimensions(node);
                  const isSel = selectedNodeIds.includes(node.id);
                  const isEndpoint = node.type === 'start' || node.type === 'end';
                  const issueSeverity = issueNodeSet.get(node.id);
                  const isConnectTarget = Boolean(connectingFromId && connectingFromId !== node.id);

                  return (
                    <div
                      key={node.id}
                      style={{ left: node.x, top: node.y, width: dim.width, height: dim.height }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        if (connectingFromId) {
                          completeConnection(node.id);
                          return;
                        }
                        let nextSel: string[];
                        if (e.shiftKey) {
                          nextSel = isSel
                            ? selectedNodeIds.filter((id) => id !== node.id)
                            : [...selectedNodeIds, node.id];
                        } else {
                          nextSel = isSel ? selectedNodeIds : [node.id];
                        }
                        setSelectedNodeIds(nextSel);
                        setSelectedEdgeId(null);
                        setSelectedGroupId(null);

                        if (!canEdit) return;
                        pushHistory();
                        const origPositions: Record<string, { x: number; y: number }> = {};
                        for (const id of nextSel) {
                          const found = nodes.find((nn) => nn.id === id);
                          if (found) origPositions[id] = { x: found.x, y: found.y };
                        }
                        dragStateRef.current = {
                          kind: 'node',
                          id: node.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origPositions,
                          moved: false,
                        };
                      }}
                      className={`group absolute bg-white dark:bg-slate-900 border-2 shadow-sm flex items-center gap-2.5 px-3 py-2 transition-shadow ${
                        isEndpoint ? 'rounded-full' : 'rounded-xl'
                      } ${meta.accentBorder} ${
                        isSel
                          ? 'ring-3 ring-emerald-600/35 shadow-md'
                          : isConnectTarget
                          ? 'ring-2 ring-emerald-500/40 cursor-crosshair'
                          : 'hover:shadow-md cursor-move'
                      }`}
                    >
                      {/* Input Port (Left) */}
                      {node.type !== 'start' && (
                        <button
                          type="button"
                          title="Input connector port"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (connectingFromId) completeConnection(node.id);
                          }}
                          className={`absolute -left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 transition-transform ${
                            isConnectTarget
                              ? 'bg-emerald-600 scale-125 cursor-crosshair'
                              : 'bg-slate-400 opacity-0 group-hover:opacity-100'
                          }`}
                        />
                      )}

                      {/* Icon badge (rotated diamond accent for Decision gateway) */}
                      <div
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${meta.accentBg} ${meta.accentText} ${
                          node.type === 'decision'
                            ? 'rounded-md rotate-45'
                            : isEndpoint
                            ? 'rounded-full'
                            : 'rounded-lg'
                        }`}
                      >
                        <span className={node.type === 'decision' ? '-rotate-45' : ''}>
                          <WorkflowNodeIcon type={node.type} className="w-4 h-4" />
                        </span>
                      </div>

                      {/* Node text */}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate ethiopic-text leading-tight">
                          {pickText(node.labelAm, node.labelEn, lang)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {getNodeSubtitle(node)}
                        </div>
                        {node.config?.slaDurationValue && node.type !== 'sla_timer' && (
                          <div className="text-[9px] font-mono-tabular text-slate-400 dark:text-slate-500 mt-0.5">
                            SLA: {node.config.slaDurationValue}
                            {node.config.slaDurationUnit === 'business_days'
                              ? ' bd'
                              : node.config.slaDurationUnit === 'days'
                              ? ' d'
                              : ' h'}
                            {node.config.requireAttachment ? ' · Attach req.' : ''}
                          </div>
                        )}
                      </div>

                      {/* Validation dot */}
                      {issueSeverity && (
                        <span
                          title={
                            validationIssues.find((i) => i.nodeId === node.id)?.messageEn
                          }
                          className={`absolute -top-2 -right-2 w-4 h-4 rounded-full flex items-center justify-center text-white text-[9px] font-bold shadow ${
                            issueSeverity === 'error' ? 'bg-rose-600' : 'bg-amber-500'
                          }`}
                        >
                          !
                        </span>
                      )}

                      {/* Output Port (Right) — click to wire to another node */}
                      {node.type !== 'end' && canEdit && (
                        <button
                          type="button"
                          title={pickText('መስመር አገናኝ', 'Connect to next step', lang)}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setConnectingFromId(node.id);
                            setConnectPointer({
                              x: node.x + dim.width + 20,
                              y: node.y + dim.height / 2,
                            });
                          }}
                          className={`absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 text-white text-[11px] font-bold flex items-center justify-center transition-all cursor-crosshair ${
                            connectingFromId === node.id
                              ? 'bg-emerald-600 scale-125 opacity-100'
                              : 'bg-emerald-700 opacity-75 group-hover:opacity-100 hover:scale-110'
                          }`}
                        >
                          +
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Validation Popover Drawer */}
              {showValidationPanel && (
                <div className="absolute right-3 top-3 w-80 max-h-64 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-20 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-slate-100">
                    <span>{pickText('የፍሰት ማረጋገጫ ውጤት', 'Workflow Validation', lang)}</span>
                    <button
                      type="button"
                      onClick={() => setShowValidationPanel(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {validationIssues.length === 0 ? (
                    <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 py-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {pickText(
                          'ሁሉም ደረጃዎችና መስመሮች ትክክል ናቸው። ለማተም ዝግጁ ነው።',
                          'All nodes and branches pass validation. Ready to publish.',
                          lang
                        )}
                      </span>
                    </div>
                  ) : (
                    validationIssues.map((iss) => (
                      <button
                        key={iss.id}
                        type="button"
                        onClick={() => {
                          if (iss.nodeId) {
                            setSelectedNodeIds([iss.nodeId]);
                            setSelectedEdgeId(null);
                          }
                        }}
                        className={`w-full text-left p-2 rounded-lg border text-[11px] flex items-start gap-2 cursor-pointer ${
                          iss.severity === 'error'
                            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                            : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300'
                        }`}
                      >
                        {iss.severity === 'error' ? (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span className="ethiopic-text">{pickText(iss.messageAm, iss.messageEn, lang)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Subtle bottom canvas helper bar */}
              <div className="absolute left-3 bottom-2.5 text-[10px] text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-slate-900/85 backdrop-blur px-2.5 py-1 rounded-md border border-slate-200/80 dark:border-slate-800 pointer-events-none">
                {nodes.length} nodes · {edges.length} connectors · Drag background to pan · Click + port to connect · Shift+Click to multi-select
              </div>
            </div>
          </div>

          {/* Right: Property Inspector Panel */}
          <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden min-h-0">
            <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                {selectedNode
                  ? pickText('የደረጃ ቅንብር', 'Node Inspector', lang)
                  : selectedEdge
                  ? pickText('የመስመር / ሁኔታ ቅንብር', 'Connector Inspector', lang)
                  : selectedGroup
                  ? pickText('የቡድን ቅንብር', 'Group Inspector', lang)
                  : pickText('የፍሰት ማጠቃለያ', 'Workflow Summary', lang)}
              </div>
              {(selectedNode || selectedEdge || selectedGroup) && canEdit && (
                <button
                  type="button"
                  onClick={deleteSelected}
                  title="Delete selected"
                  className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 p-1 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {/* NODE INSPECTOR */}
              {selectedNode && (
                <>
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${WORKFLOW_NODE_META[selectedNode.type].accentBg} ${WORKFLOW_NODE_META[selectedNode.type].accentText}`}
                    >
                      <WorkflowNodeIcon type={selectedNode.type} className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {pickText(
                          WORKFLOW_NODE_META[selectedNode.type].labelAm,
                          WORKFLOW_NODE_META[selectedNode.type].labelEn,
                          lang
                        )}
                      </div>
                      <div className="text-[10px] font-mono-tabular text-slate-400">{selectedNode.id}</div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Label (English)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedNode.labelEn}
                      onChange={(e) => updateSelectedNode({ labelEn: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      ስያሜ (አማርኛ)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedNode.labelAm}
                      onChange={(e) => updateSelectedNode({ labelAm: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 ethiopic-text"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {pickText('መግለጫ', 'Description / SOP Instructions', lang)}
                    </label>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={selectedNode.descriptionEn || ''}
                      onChange={(e) => updateSelectedNode({ descriptionEn: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {/* Management Level Routing */}
                  {(selectedNode.type === 'management_routing' ||
                    selectedNode.type === 'approval' ||
                    selectedNode.type === 'review_comment') && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {pickText('የአመራር ደረጃ', 'Management Position', lang)}
                      </label>
                      <select
                        disabled={!canEdit}
                        value={selectedNode.config?.managementLevel || ''}
                        onChange={(e) =>
                          updateSelectedNodeConfig({
                            managementLevel: (e.target.value || undefined) as ManagementRoutingLevel | undefined,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        <option value="">— None —</option>
                        <option value="DG">Director General (DG)</option>
                        <option value="DDG">Deputy Director General (DDG)</option>
                        <option value="Director">Directorate Head / Director</option>
                        <option value="TeamLead">Team Leader</option>
                      </select>
                    </div>
                  )}

                  {/* Specific User Assignment */}
                  {selectedNode.type !== 'start' &&
                    selectedNode.type !== 'end' &&
                    selectedNode.type !== 'decision' &&
                    selectedNode.type !== 'parallel' &&
                    selectedNode.type !== 'notification' &&
                    selectedNode.type !== 'sla_timer' && (
                      <>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            {pickText('የተመደበ ተጠቃሚ', 'Assigned User (Optional)', lang)}
                          </label>
                          <select
                            disabled={!canEdit}
                            value={selectedNode.config?.assigneeUserId || ''}
                            onChange={(e) =>
                              updateSelectedNodeConfig({ assigneeUserId: e.target.value || undefined })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Resolve by Dept / Role —</option>
                            {state.users
                              .filter((u) => u.active)
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.nameEn} ({u.departmentEn})
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            {pickText('የተመደበ ክፍል', 'Target Department', lang)}
                          </label>
                          <select
                            disabled={!canEdit}
                            value={selectedNode.config?.departmentId || ''}
                            onChange={(e) =>
                              updateSelectedNodeConfig({ departmentId: e.target.value || undefined })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Select at runtime / role —</option>
                            {state.departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.nameEn}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            {pickText('ተጠባባቂ ሚና (RBAC)', 'Fallback RBAC Role', lang)}
                          </label>
                          <select
                            disabled={!canEdit}
                            value={selectedNode.config?.roleId || ''}
                            onChange={(e) =>
                              updateSelectedNodeConfig({ roleId: (e.target.value || undefined) as RoleId | undefined })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Any —</option>
                            {state.rbacMatrix.map((r) => (
                              <option key={r.roleId} value={r.roleId}>
                                {r.labelEn}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}

                  {/* Record Room Specific */}
                  {selectedNode.type === 'record_room' && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={selectedNode.config?.autoAssignRefNumber !== false}
                          onChange={(e) =>
                            updateSelectedNodeConfig({ autoAssignRefNumber: e.target.checked })
                          }
                          className="accent-emerald-700"
                        />
                        <span>Auto-assign official reference #</span>
                      </label>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Default Classification
                        </label>
                        <select
                          disabled={!canEdit}
                          value={selectedNode.config?.classificationDefault || 'Internal'}
                          onChange={(e) =>
                            updateSelectedNodeConfig({
                              classificationDefault: e.target.value as 'Public' | 'Internal' | 'Confidential' | 'Restricted',
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          <option value="Public">Public</option>
                          <option value="Internal">Internal</option>
                          <option value="Confidential">Confidential</option>
                          <option value="Restricted">Restricted</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Decision Gateway Specific */}
                  {selectedNode.type === 'decision' && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Primary Evaluation Field
                      </label>
                      <select
                        disabled={!canEdit}
                        value={selectedNode.config?.decisionField || 'priority'}
                        onChange={(e) =>
                          updateSelectedNodeConfig({
                            decisionField: e.target.value as VisualWorkflowConditionField,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        <option value="priority">Priority (Urgent / High / Normal)</option>
                        <option value="classification">Security Classification</option>
                        <option value="documentType">Document Type</option>
                        <option value="department">Department</option>
                        <option value="direction">Correspondence Direction</option>
                        <option value="approvalStatus">Approval Status</option>
                      </select>
                      <p className="text-[10px] text-slate-500">
                        Click each outgoing connector line to configure exact branch conditions (YES/NO or multi-condition).
                      </p>
                    </div>
                  )}

                  {/* Parallel Gateway Specific */}
                  {selectedNode.type === 'parallel' && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Parallel Synchronization Rule
                      </label>
                      <select
                        disabled={!canEdit}
                        value={selectedNode.config?.parallelMode || 'all'}
                        onChange={(e) =>
                          updateSelectedNodeConfig({
                            parallelMode: e.target.value as 'all' | 'any',
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        <option value="all">Wait for ALL branches to finish</option>
                        <option value="any">Proceed when FIRST branch finishes</option>
                      </select>
                    </div>
                  )}

                  {/* Notification Template */}
                  {selectedNode.type === 'notification' && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Notification Message Template
                      </label>
                      <textarea
                        rows={3}
                        disabled={!canEdit}
                        value={selectedNode.config?.notificationTemplateEn || ''}
                        onChange={(e) =>
                          updateSelectedNodeConfig({ notificationTemplateEn: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {/* SLA & Escalation */}
                  {selectedNode.type !== 'start' &&
                    selectedNode.type !== 'end' &&
                    selectedNode.type !== 'decision' &&
                    selectedNode.type !== 'parallel' &&
                    selectedNode.type !== 'notification' && (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {pickText('የጊዜ ገደብ (SLA) እና ማሳደግ', 'SLA Deadline & Escalation', lang)}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min={1}
                            disabled={!canEdit}
                            value={selectedNode.config?.slaDurationValue ?? 24}
                            onChange={(e) =>
                              updateSelectedNodeConfig({
                                slaDurationValue: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-mono-tabular"
                          />
                          <select
                            disabled={!canEdit}
                            value={selectedNode.config?.slaDurationUnit || 'hours'}
                            onChange={(e) =>
                              updateSelectedNodeConfig({
                                slaDurationUnit: e.target.value as 'hours' | 'days' | 'business_days',
                              })
                            }
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            <option value="hours">Hours</option>
                            <option value="days">Days</option>
                            <option value="business_days">Business Days</option>
                          </select>
                        </div>
                        <select
                          disabled={!canEdit}
                          value={selectedNode.config?.escalationAction || 'escalate'}
                          onChange={(e) =>
                            updateSelectedNodeConfig({
                              escalationAction: e.target.value as 'notify' | 'escalate' | 'delegate',
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          <option value="escalate">On Breach: Auto-Escalate</option>
                          <option value="notify">On Breach: Send Reminder Alert</option>
                          <option value="delegate">On Breach: Auto-Delegate</option>
                        </select>
                        <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(selectedNode.config?.requireAttachment)}
                            onChange={(e) =>
                              updateSelectedNodeConfig({ requireAttachment: e.target.checked })
                            }
                            className="accent-emerald-700"
                          />
                          <span>Require mandatory attachment</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={selectedNode.config?.notifyOnEnter !== false}
                            onChange={(e) =>
                              updateSelectedNodeConfig({ notifyOnEnter: e.target.checked })
                            }
                            className="accent-emerald-700"
                          />
                          <span>Notify assignee on task entry</span>
                        </label>

                        {/* Node Permissions */}
                        <div className="pt-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Allowed Step Actions
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {ALL_PERMISSIONS.map((perm) => {
                              const current = selectedNode.config?.permissions || [];
                              const checked = current.includes(perm);
                              return (
                                <label key={perm} className="flex items-center gap-1 text-[11px] capitalize cursor-pointer">
                                  <input
                                    type="checkbox"
                                    disabled={!canEdit}
                                    checked={checked}
                                    onChange={(e) => {
                                      const next = e.target.checked
                                        ? [...current, perm]
                                        : current.filter((p) => p !== perm);
                                      updateSelectedNodeConfig({ permissions: next });
                                    }}
                                    className="accent-emerald-700"
                                  />
                                  <span>{perm}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                </>
              )}

              {/* EDGE / CONNECTOR INSPECTOR */}
              {selectedEdge && (
                <>
                  <div className="text-[11px] text-slate-500 pb-2 border-b border-slate-100 dark:border-slate-800">
                    {nodes.find((n) => n.id === selectedEdge.sourceId)?.labelEn} →{' '}
                    {nodes.find((n) => n.id === selectedEdge.targetId)?.labelEn}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Branch Type
                    </label>
                    <select
                      disabled={!canEdit}
                      value={selectedEdge.branchType}
                      onChange={(e) =>
                        updateSelectedEdge({ branchType: e.target.value as VisualWorkflowBranchType })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(BRANCH_TYPE_COLORS).map(([bt, info]) => (
                        <option key={bt} value={bt}>
                          {info.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Label (English)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedEdge.labelEn}
                      onChange={(e) => updateSelectedEdge({ labelEn: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      ስያሜ (አማርኛ)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedEdge.labelAm}
                      onChange={(e) => updateSelectedEdge({ labelAm: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 ethiopic-text"
                    />
                  </div>

                  {/* Executable Routing Condition */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Conditional Routing Rule
                    </div>
                    <select
                      disabled={!canEdit}
                      value={selectedEdge.condition?.field || ''}
                      onChange={(e) => {
                        const field = e.target.value as VisualWorkflowConditionField | '';
                        if (!field) {
                          updateSelectedEdge({ condition: undefined });
                        } else {
                          updateSelectedEdge({
                            condition: {
                              field,
                              operator: selectedEdge.condition?.operator || 'equals',
                              value: selectedEdge.condition?.value || '',
                            },
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">No condition (always follow)</option>
                      <option value="priority">Priority</option>
                      <option value="classification">Classification</option>
                      <option value="documentType">Document Type</option>
                      <option value="department">Department</option>
                      <option value="direction">Direction</option>
                      <option value="approvalStatus">Approval Status</option>
                    </select>
                    {selectedEdge.condition && (
                      <>
                        <select
                          disabled={!canEdit}
                          value={selectedEdge.condition.operator}
                          onChange={(e) =>
                            updateSelectedEdge({
                              condition: {
                                ...selectedEdge.condition!,
                                operator: e.target.value as VisualWorkflowConditionOperator,
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          <option value="equals">Equals</option>
                          <option value="not_equals">Does not equal</option>
                          <option value="contains">Contains</option>
                          <option value="in">In list (comma-separated)</option>
                        </select>
                        <input
                          type="text"
                          disabled={!canEdit}
                          placeholder="e.g. Urgent, Confidential, Policy"
                          value={selectedEdge.condition.value}
                          onChange={(e) =>
                            updateSelectedEdge({
                              condition: { ...selectedEdge.condition!, value: e.target.value },
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </>
                    )}
                  </div>
                </>
              )}

              {/* GROUP INSPECTOR */}
              {selectedGroup && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Phase / Swimlane Label (EN)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedGroup.labelEn}
                      onChange={(e) => updateSelectedGroup({ labelEn: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      ስያሜ (አማርኛ)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={selectedGroup.labelAm}
                      onChange={(e) => updateSelectedGroup({ labelAm: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 ethiopic-text"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Zone Accent
                    </label>
                    <select
                      disabled={!canEdit}
                      value={selectedGroup.tone}
                      onChange={(e) =>
                        updateSelectedGroup({ tone: e.target.value as VisualWorkflowGroup['tone'] })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="emerald">Emerald</option>
                      <option value="sky">Sky</option>
                      <option value="amber">Amber</option>
                      <option value="slate">Slate</option>
                    </select>
                  </div>
                </>
              )}

              {/* EMPTY SELECTION SUMMARY */}
              {!selectedNode && !selectedEdge && !selectedGroup && (
                <div className="space-y-3 text-slate-600 dark:text-slate-300">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                      {pickText(activeWf.nameAm, activeWf.nameEn, lang)}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed ethiopic-text">
                      {pickText(activeWf.descriptionAm || activeWf.descriptionEn, activeWf.descriptionEn, lang)}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Category</span>
                      <span className="font-medium">{activeWf.category}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Nodes / Connectors</span>
                      <span className="font-mono-tabular font-medium">
                        {nodes.length} / {edges.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Default SLA</span>
                      <span className="font-mono-tabular font-medium">{activeWf.defaultSlaHours}h</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Auto-Trigger</span>
                      <span className="font-medium">
                        {activeWf.autoTriggerOnCorrespondence
                          ? `${activeWf.autoTriggerDirection || 'All'} Correspondence`
                          : 'Manual'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {pickText(
                      'ዝርዝር ቅንብሮችን ለማስተካከል በንድፉ ላይ ያለ ማንኛውንም አካል፣ መስመር ወይም ቡድን ይጫኑ።',
                      'Click any node, connector label, or swimlane frame on the canvas to configure its assignments, SLA, permissions, or conditions.',
                      lang
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStudioTab('sop')}
                    className="w-full py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-700 cursor-pointer"
                  >
                    {pickText('የSOP ቅንብሮችን አርትዕ', 'Edit Full SOP Settings', lang)}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* SOP CONFIGURATION TAB */}
      {studioTab === 'sop' && sopDraft && activeWf && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText('የSOP እና የራስ-ሰር ፍሰት ቅንብር', 'SOP Configuration & Workflow Automation', lang)}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pickText(
                  'የሰነድ ዓይነቶችን፣ ኃላፊነት ያላቸውን ክፍሎች፣ የSLA ደንቦችንና ራስ-ሰር ማስጀመሪያ ሁኔታዎችን ያዋቅሩ።',
                  'Define applicable document types, responsible units, auto-trigger rules, mandatory attachments, and escalation policies.',
                  lang
                )}
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{pickText('ቅንብሮችን አስቀምጥ', 'Save SOP Config', lang)}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Workflow / SOP Name (English)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.nameEn}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, nameEn: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                የሥራ ፍሰት ስም (አማርኛ)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.nameAm}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, nameAm: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ethiopic-text"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">SOP Code</label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.code}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, code: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Category</label>
              <select
                disabled={!canEdit}
                value={sopDraft.category}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, category: e.target.value as VisualWorkflowCategory });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Description (English)
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={sopDraft.descriptionEn}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, descriptionEn: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Applicable Document Types (comma-separated)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.applicableDocTypesText}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, applicableDocTypesText: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mandatory Document Attachments (comma-separated)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.mandatoryAttachmentsText}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, mandatoryAttachmentsText: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Default SLA Duration (hours)
              </label>
              <input
                type="number"
                min={1}
                disabled={!canEdit}
                value={sopDraft.defaultSlaHours}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, defaultSlaHours: Number(e.target.value) || 24 });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Reminder Before Deadline (hours)
              </label>
              <input
                type="number"
                min={1}
                disabled={!canEdit}
                value={sopDraft.reminderHoursBefore}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, reminderHoursBefore: Number(e.target.value) || 4 });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Workflow Start Conditions
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.startConditionEn}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, startConditionEn: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Completion Criteria
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.completionCriteriaEn}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, completionCriteriaEn: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                SLA Escalation Policy
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={sopDraft.escalationPolicyEn}
                onChange={(e) => {
                  setSopDraft({ ...sopDraft, escalationPolicyEn: e.target.value });
                  setDirty(true);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            {/* Auto-Trigger Correspondence Automation */}
            <div className="md:col-span-2 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={sopDraft.autoTriggerOnCorrespondence}
                  onChange={(e) => {
                    setSopDraft({ ...sopDraft, autoTriggerOnCorrespondence: e.target.checked });
                    setDirty(true);
                  }}
                  className="accent-emerald-700 w-4 h-4"
                />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100 block">
                    Auto-trigger on new Correspondence registration
                  </strong>
                  <span className="text-[11px] text-slate-500">
                    When published, new correspondence matching the selected direction will automatically start this workflow and route tasks.
                  </span>
                </span>
              </label>
              <select
                disabled={!canEdit || !sopDraft.autoTriggerOnCorrespondence}
                value={sopDraft.autoTriggerDirection}
                onChange={(e) => {
                  setSopDraft({
                    ...sopDraft,
                    autoTriggerDirection: e.target.value as 'Incoming' | 'Outgoing' | 'Internal' | 'All',
                  });
                  setDirty(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50"
              >
                <option value="Incoming">Incoming Correspondence</option>
                <option value="Outgoing">Outgoing Correspondence</option>
                <option value="Internal">Internal Memo</option>
                <option value="All">All Directions</option>
              </select>
            </div>

            {/* Responsible Departments */}
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Responsible Departments
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40">
                {state.departments.map((d) => {
                  const checked = sopDraft.responsibleDepartmentIds.includes(d.id);
                  return (
                    <label key={d.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...sopDraft.responsibleDepartmentIds, d.id]
                            : sopDraft.responsibleDepartmentIds.filter((id) => id !== d.id);
                          setSopDraft({ ...sopDraft, responsibleDepartmentIds: next });
                          setDirty(true);
                        }}
                        className="accent-emerald-700"
                      />
                      <span>{d.nameEn}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Responsible Roles */}
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Authorized RBAC Roles
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40">
                {state.rbacMatrix.map((r) => {
                  const checked = sopDraft.responsibleRoles.includes(r.roleId);
                  return (
                    <label key={r.roleId} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...sopDraft.responsibleRoles, r.roleId]
                            : sopDraft.responsibleRoles.filter((id) => id !== r.roleId);
                          setSopDraft({ ...sopDraft, responsibleRoles: next });
                          setDirty(true);
                        }}
                        className="accent-emerald-700"
                      />
                      <span>{r.labelEn}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VERSION HISTORY TAB */}
      {studioTab === 'versions' && activeWf && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {pickText('የእትም ታሪክ (Version Control)', 'Published Version History', lang)}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeWf.code} · {pickText(activeWf.nameAm, activeWf.nameEn, lang)}
              </p>
            </div>
          </div>
          {activeWf.versionHistory.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {pickText(
                'ገና የታተመ እትም የለም። የመጀመሪያውን እትም ለመፍጠር «አትም» ይጫኑ።',
                'No published snapshots yet. Click Publish to create version v1.',
                lang
              )}
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 text-left">
                  <th className="px-5 py-2.5 font-medium">Version</th>
                  <th className="px-4 py-2.5 font-medium">Published By</th>
                  <th className="px-4 py-2.5 font-medium">Published Date</th>
                  <th className="px-4 py-2.5 font-medium">Elements</th>
                  <th className="px-4 py-2.5 font-medium">Change Note</th>
                  <th className="px-5 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeWf.versionHistory.map((snap) => (
                  <tr key={snap.version} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                      v{snap.version}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {snap.publishedByNameEn}
                    </td>
                    <td className="px-4 py-3 text-slate-500 font-mono-tabular text-[11px]">
                      <DualDateDisplay iso={snap.publishedAtIso} useEthiopicNumerals={useEthiopicNumerals} />
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-600 dark:text-slate-400">
                      {snap.nodes.length} nodes · {snap.edges.length} edges
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {snap.changeNoteEn || '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onRestoreVersion(activeWf.id, snap.version);
                            setStudioTab('canvas');
                            onNotify('success', `Restored snapshot v${snap.version} as Draft.`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:border-emerald-700 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore Draft</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* NEW WORKFLOW MODAL */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <form
            onSubmit={(e) => void handleCreateNew(e)}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {pickText('አዲስ የሥራ ፍሰት ፍጠር', 'Create Custom Visual Workflow', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Workflow Name (English) *</label>
                <input
                  required
                  type="text"
                  value={newNameEn}
                  onChange={(e) => setNewNameEn(e.target.value)}
                  placeholder="e.g. Emergency Procurement Approval SOP"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">ስም (አማርኛ)</label>
                <input
                  type="text"
                  value={newNameAm}
                  onChange={(e) => setNewNameAm(e.target.value)}
                  placeholder="ለምሳሌ፡ አስቸኳይ የግዥ ማጽደቂያ ፍሰት"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ethiopic-text"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as VisualWorkflowCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !newNameEn.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Create Draft
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PUBLISH MODAL */}
      {publishModalOpen && activeWf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Publish {activeWf.code} (v{activeWf.versionHistory.length > 0 ? activeWf.version + 1 : activeWf.version})
              </h3>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Publishing snapshots this flowchart and activates it for live document and correspondence routing.
              </p>
              {errorCount > 0 && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  {errorCount} validation error(s) must be resolved before publishing.
                </div>
              )}
              {warningCount > 0 && errorCount === 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                  {warningCount} non-blocking warning(s) noted. You can still publish.
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">Version Change Note</label>
                <input
                  type="text"
                  value={publishNote}
                  onChange={(e) => setPublishNote(e.target.value)}
                  placeholder="e.g. Added priority gateway to DG for urgent letters"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPublishModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || errorCount > 0}
                onClick={() => void handleConfirmPublish()}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Confirm & Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RUN WORKFLOW MODAL */}
      {runModalOpen && activeWf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <form
            onSubmit={(e) => void handleRunOnRecord(e)}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Run {activeWf.code} v{activeWf.version}
              </h3>
              <button
                type="button"
                onClick={() => setRunModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                {(['Correspondence', 'Document'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setRunSourceType(t);
                      const first =
                        t === 'Correspondence'
                          ? state.correspondence.find((c) => !c.isTemplate)?.id || ''
                          : state.documents.find((d) => d.status !== 'Trashed')?.id || '';
                      setRunSourceId(first);
                    }}
                    className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                      runSourceType === t ? 'bg-emerald-800 text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div>
                <label className="block font-semibold mb-1">Select Record</label>
                <select
                  required
                  value={runSourceId}
                  onChange={(e) => setRunSourceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">— Choose record —</option>
                  {sourceOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRunModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !runSourceId}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Live Execution</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION */}
      {confirmDeleteOpen && activeWf && (
        <ConfirmDialog
          open={confirmDeleteOpen}
          lang={lang}
          titleEn={`Delete ${activeWf.code}?`}
          titleAm={`${activeWf.code} ይሰረዝ?`}
          messageEn={`Permanently delete visual workflow "${activeWf.nameEn}"? Workflows with active running executions cannot be deleted.`}
          messageAm={`የሥራ ፍሰት ንድፍ «${activeWf.nameAm}» በቋሚነት ይሰረዝ?`}
          confirmLabelEn="Delete Workflow"
          confirmLabelAm="ሰርዝ"
          variant="danger"
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={async () => {
            try {
              await onDeleteWorkflow(activeWf.id);
              setConfirmDeleteOpen(false);
              onNotify('success', `Deleted "${activeWf.nameEn}".`);
            } catch (err) {
              setConfirmDeleteOpen(false);
              onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
            }
          }}
        />
      )}
    </div>
  );
};
