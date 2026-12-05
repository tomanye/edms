import type {
  VisualWorkflowBranchType,
  VisualWorkflowDefinition,
  VisualWorkflowExecution,
  VisualWorkflowNode,
  VisualWorkflowNodeConfig,
  VisualWorkflowNodeType,
} from '../types/dms';

export interface WorkflowNodeMeta {
  type: VisualWorkflowNodeType;
  category: 'flow' | 'routing' | 'action' | 'automation';
  labelEn: string;
  labelAm: string;
  shortDescEn: string;
  shortDescAm: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
  dotColor: string;
  width: number;
  height: number;
  defaultConfig: VisualWorkflowNodeConfig;
}

export const WORKFLOW_NODE_WIDTH = 216;
export const WORKFLOW_NODE_HEIGHT = 82;

export const WORKFLOW_NODE_META: Record<VisualWorkflowNodeType, WorkflowNodeMeta> = {
  start: {
    type: 'start',
    category: 'flow',
    labelEn: 'Start',
    labelAm: 'መጀመሪያ',
    shortDescEn: 'Workflow initiation point',
    shortDescAm: 'የፍሰት መጀመሪያ ነጥብ',
    accentBorder: 'border-emerald-600 dark:border-emerald-500',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/50',
    accentText: 'text-emerald-800 dark:text-emerald-300',
    dotColor: '#059669',
    width: 176,
    height: 64,
    defaultConfig: { notifyOnEnter: false },
  },
  end: {
    type: 'end',
    category: 'flow',
    labelEn: 'End / Complete',
    labelAm: 'መጨረሻ / ማጠናቀቂያ',
    shortDescEn: 'Close workflow with audit trail',
    shortDescAm: 'ፍሰቱን በኦዲት መዝገብ ዝጋ',
    accentBorder: 'border-slate-700 dark:border-slate-400',
    accentBg: 'bg-slate-100 dark:bg-slate-800',
    accentText: 'text-slate-900 dark:text-slate-100',
    dotColor: '#334155',
    width: 176,
    height: 64,
    defaultConfig: { notifyOnEnter: true, notifyChannels: ['in_app'] },
  },
  record_room: {
    type: 'record_room',
    category: 'routing',
    labelEn: 'Record Room',
    labelAm: 'መዝገብ ቤት',
    shortDescEn: 'Register, assign ref #, scan & classify',
    shortDescAm: 'መዝግብ፣ ቁጥር ስጥ፣ ስካን አድርግና መድብ',
    accentBorder: 'border-teal-600 dark:border-teal-500',
    accentBg: 'bg-teal-50 dark:bg-teal-950/40',
    accentText: 'text-teal-800 dark:text-teal-300',
    dotColor: '#0d9488',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      roleId: 'records_officer',
      autoAssignRefNumber: true,
      classificationDefault: 'Internal',
      requireAttachment: true,
      slaDurationValue: 4,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app'],
      permissions: ['view', 'edit', 'forward'],
      requiredActionEn: 'Register letter, assign reference number, scan attachment, and classify.',
    },
  },
  management_routing: {
    type: 'management_routing',
    category: 'routing',
    labelEn: 'Management Routing',
    labelAm: 'የአመራር መምሪያ',
    shortDescEn: 'Route to DG, DDG, or Director',
    shortDescAm: 'ወደ ዋና ዳይሬክተር / ም/ዋና ዳይሬክተር መምራት',
    accentBorder: 'border-indigo-600 dark:border-indigo-500',
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    accentText: 'text-indigo-800 dark:text-indigo-300',
    dotColor: '#4f46e5',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      managementLevel: 'DG',
      allowReassignment: true,
      slaDurationValue: 8,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app', 'email'],
      permissions: ['view', 'comment', 'approve', 'forward'],
      requiredActionEn: 'Review executive priority and direct to responsible directorate.',
    },
  },
  user_assignment: {
    type: 'user_assignment',
    category: 'routing',
    labelEn: 'User Assignment',
    labelAm: 'ለተጠቃሚ መመደብ',
    shortDescEn: 'Assign task to a specific officer',
    shortDescAm: 'ተግባሩን ለተወሰነ ባለሙያ መድብ',
    accentBorder: 'border-sky-600 dark:border-sky-500',
    accentBg: 'bg-sky-50 dark:bg-sky-950/40',
    accentText: 'text-sky-800 dark:text-sky-300',
    dotColor: '#0284c7',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      allowReassignment: true,
      slaDurationValue: 24,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app', 'email'],
      permissions: ['view', 'comment', 'edit'],
    },
  },
  department_assignment: {
    type: 'department_assignment',
    category: 'routing',
    labelEn: 'Department Assignment',
    labelAm: 'ለክፍል መመደብ',
    shortDescEn: 'Route to a department or directorate',
    shortDescAm: 'ወደ ክፍል ወይም ዳይሬክቶሬት መድብ',
    accentBorder: 'border-blue-600 dark:border-blue-500',
    accentBg: 'bg-blue-50 dark:bg-blue-950/40',
    accentText: 'text-blue-800 dark:text-blue-300',
    dotColor: '#2563eb',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      allowReassignment: true,
      slaDurationValue: 2,
      slaDurationUnit: 'business_days',
      notifyOnEnter: true,
      notifyChannels: ['in_app', 'email'],
      permissions: ['view', 'comment', 'edit', 'forward'],
      requiredActionEn: 'Process correspondence, draft response, and submit feedback.',
    },
  },
  forward_transfer: {
    type: 'forward_transfer',
    category: 'routing',
    labelEn: 'Forward / Transfer',
    labelAm: 'ማስተላለፍ / ማዛወር',
    shortDescEn: 'Transfer between units or managers',
    shortDescAm: 'በክፍሎች ወይም ኃላፊዎች መካከል አስተላልፍ',
    accentBorder: 'border-cyan-600 dark:border-cyan-500',
    accentBg: 'bg-cyan-50 dark:bg-cyan-950/40',
    accentText: 'text-cyan-800 dark:text-cyan-300',
    dotColor: '#0891b2',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      allowReassignment: true,
      slaDurationValue: 8,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app'],
      permissions: ['view', 'forward'],
    },
  },
  approval: {
    type: 'approval',
    category: 'action',
    labelEn: 'Approval',
    labelAm: 'ማጽደቅ',
    shortDescEn: 'Approve, reject, or request revision',
    shortDescAm: 'አጽድቅ፣ ውድቅ አድርግ ወይም ማሻሻያ ጠይቅ',
    accentBorder: 'border-emerald-700 dark:border-emerald-500',
    accentBg: 'bg-emerald-50/80 dark:bg-emerald-950/40',
    accentText: 'text-emerald-900 dark:text-emerald-300',
    dotColor: '#047857',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      managementLevel: 'Director',
      slaDurationValue: 16,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app', 'email'],
      permissions: ['view', 'comment', 'approve'],
      requiredActionEn: 'Verify response accuracy and record formal approval or rejection.',
    },
  },
  review_comment: {
    type: 'review_comment',
    category: 'action',
    labelEn: 'Review & Comment',
    labelAm: 'ግምገማና አስተያየት',
    shortDescEn: 'Review document & add instructions',
    shortDescAm: 'ሰነዱን ገምግምና አስተያየት/መመሪያ ስጥ',
    accentBorder: 'border-violet-600 dark:border-violet-500',
    accentBg: 'bg-violet-50 dark:bg-violet-950/40',
    accentText: 'text-violet-800 dark:text-violet-300',
    dotColor: '#7c3aed',
    width: WORKFLOW_NODE_WIDTH,
    height: WORKFLOW_NODE_HEIGHT,
    defaultConfig: {
      allowReassignment: true,
      slaDurationValue: 12,
      slaDurationUnit: 'hours',
      notifyOnEnter: true,
      notifyChannels: ['in_app'],
      permissions: ['view', 'comment', 'forward'],
      requiredActionEn: 'Add review comments and assign downstream owner.',
    },
  },
  decision: {
    type: 'decision',
    category: 'automation',
    labelEn: 'Decision / Condition',
    labelAm: 'ውሳኔ / ሁኔታ',
    shortDescEn: 'Conditional YES/NO or multi-branch routing',
    shortDescAm: 'በሁኔታ ላይ የተመሠረተ ቅርንጫፍ መምሪያ',
    accentBorder: 'border-amber-600 dark:border-amber-500',
    accentBg: 'bg-amber-50 dark:bg-amber-950/40',
    accentText: 'text-amber-900 dark:text-amber-300',
    dotColor: '#d97706',
    width: 210,
    height: 82,
    defaultConfig: {
      decisionField: 'priority',
      decisionDescriptionEn: 'Route based on priority, classification, department, or type.',
    },
  },
  parallel: {
    type: 'parallel',
    category: 'automation',
    labelEn: 'Parallel Processing',
    labelAm: 'ትይዩ አፈጻጸም',
    shortDescEn: 'Run multiple branches simultaneously',
    shortDescAm: 'ብዙ ክፍሎች በአንድ ጊዜ እንዲሰሩ ማድረግ',
    accentBorder: 'border-sky-700 dark:border-sky-400',
    accentBg: 'bg-sky-50/90 dark:bg-sky-950/50',
    accentText: 'text-sky-900 dark:text-sky-200',
    dotColor: '#0369a1',
    width: 210,
    height: 78,
    defaultConfig: {
      parallelMode: 'all',
    },
  },
  notification: {
    type: 'notification',
    category: 'automation',
    labelEn: 'Notification',
    labelAm: 'ማሳወቂያ',
    shortDescEn: 'Send automatic in-app & email alerts',
    shortDescAm: 'ራስ-ሰር የስርዓትና ኢሜይል ማሳወቂያ ላክ',
    accentBorder: 'border-orange-500 dark:border-orange-400',
    accentBg: 'bg-orange-50 dark:bg-orange-950/40',
    accentText: 'text-orange-800 dark:text-orange-300',
    dotColor: '#ea580c',
    width: 204,
    height: 74,
    defaultConfig: {
      notifyOnEnter: true,
      notifyChannels: ['in_app', 'email'],
      notificationTemplateEn: 'Automated status update triggered by workflow step.',
    },
  },
  sla_timer: {
    type: 'sla_timer',
    category: 'automation',
    labelEn: 'SLA / Timer',
    labelAm: 'የጊዜ ገደብ (SLA)',
    shortDescEn: 'Deadline & auto-escalation control',
    shortDescAm: 'የማብቂያ ጊዜና ራስ-ሰር ማሳደጊያ ደንብ',
    accentBorder: 'border-rose-600 dark:border-rose-500',
    accentBg: 'bg-rose-50 dark:bg-rose-950/40',
    accentText: 'text-rose-800 dark:text-rose-300',
    dotColor: '#e11d48',
    width: 204,
    height: 74,
    defaultConfig: {
      slaDurationValue: 24,
      slaDurationUnit: 'hours',
      escalationAction: 'escalate',
      notifyChannels: ['in_app', 'email'],
    },
  },
};

export const TOOLBOX_ORDER: VisualWorkflowNodeType[] = [
  'start',
  'end',
  'record_room',
  'management_routing',
  'user_assignment',
  'department_assignment',
  'forward_transfer',
  'approval',
  'review_comment',
  'decision',
  'parallel',
  'notification',
  'sla_timer',
];

export const BRANCH_TYPE_COLORS: Record<
  VisualWorkflowBranchType,
  { stroke: string; badgeBg: string; badgeText: string; labelEn: string; labelAm: string }
> = {
  default: {
    stroke: '#64748b',
    badgeBg: 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600',
    badgeText: 'text-slate-700 dark:text-slate-200',
    labelEn: 'Next',
    labelAm: 'ቀጣይ',
  },
  yes: {
    stroke: '#059669',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950 border-emerald-400',
    badgeText: 'text-emerald-800 dark:text-emerald-300',
    labelEn: 'YES',
    labelAm: 'አዎ',
  },
  no: {
    stroke: '#d97706',
    badgeBg: 'bg-amber-50 dark:bg-amber-950 border-amber-400',
    badgeText: 'text-amber-800 dark:text-amber-300',
    labelEn: 'NO',
    labelAm: 'አይ',
  },
  approved: {
    stroke: '#047857',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950 border-emerald-500',
    badgeText: 'text-emerald-800 dark:text-emerald-300',
    labelEn: 'Approved',
    labelAm: 'ጸድቋል',
  },
  rejected: {
    stroke: '#e11d48',
    badgeBg: 'bg-rose-50 dark:bg-rose-950 border-rose-400',
    badgeText: 'text-rose-800 dark:text-rose-300',
    labelEn: 'Rejected',
    labelAm: 'ተመልሷል',
  },
  resubmit: {
    stroke: '#ea580c',
    badgeBg: 'bg-orange-50 dark:bg-orange-950 border-orange-400',
    badgeText: 'text-orange-800 dark:text-orange-300',
    labelEn: 'Resubmit',
    labelAm: 'እንደገና አቅርብ',
  },
  condition: {
    stroke: '#4f46e5',
    badgeBg: 'bg-indigo-50 dark:bg-indigo-950 border-indigo-400',
    badgeText: 'text-indigo-800 dark:text-indigo-300',
    labelEn: 'Condition',
    labelAm: 'ሁኔታ',
  },
  parallel: {
    stroke: '#0284c7',
    badgeBg: 'bg-sky-50 dark:bg-sky-950 border-sky-400',
    badgeText: 'text-sky-800 dark:text-sky-300',
    labelEn: 'Parallel',
    labelAm: 'ትይዩ',
  },
  escalate: {
    stroke: '#dc2626',
    badgeBg: 'bg-red-50 dark:bg-red-950 border-red-400',
    badgeText: 'text-red-800 dark:text-red-300',
    labelEn: 'Escalate',
    labelAm: 'አሳድግ',
  },
};

export interface WorkflowValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  nodeId?: string;
  messageEn: string;
  messageAm: string;
}

export function validateVisualWorkflow(
  def: Pick<VisualWorkflowDefinition, 'nameEn' | 'nodes' | 'edges'>
): WorkflowValidationIssue[] {
  const issues: WorkflowValidationIssue[] = [];
  const nodes = def.nodes || [];
  const edges = def.edges || [];

  if (!def.nameEn?.trim()) {
    issues.push({
      id: 'missing-name',
      severity: 'error',
      messageEn: 'Workflow name is required before publishing.',
      messageAm: 'ከማተም በፊት የሥራ ፍሰቱ ስም ያስፈልጋል።',
    });
  }

  const startNodes = nodes.filter((n) => n.type === 'start');
  const endNodes = nodes.filter((n) => n.type === 'end');

  if (startNodes.length === 0) {
    issues.push({
      id: 'no-start',
      severity: 'error',
      messageEn: 'Workflow must include at least one Start node.',
      messageAm: 'የሥራ ፍሰቱ ቢያንስ አንድ የመጀመሪያ (Start) ነጥብ ሊኖረው ይገባል።',
    });
  } else if (startNodes.length > 1) {
    issues.push({
      id: 'multi-start',
      severity: 'warning',
      nodeId: startNodes[1].id,
      messageEn: 'Multiple Start nodes detected; only the primary Start node is triggered automatically.',
      messageAm: 'ከአንድ በላይ የመጀመሪያ ነጥቦች ተገኝተዋል፤ ዋናው ብቻ በራስ-ሰር ይጀምራል።',
    });
  }

  if (endNodes.length === 0) {
    issues.push({
      id: 'no-end',
      severity: 'error',
      messageEn: 'Workflow must include at least one End / Complete node.',
      messageAm: 'የሥራ ፍሰቱ ቢያንስ አንድ የመጨረሻ (End) ነጥብ ሊኖረው ይገባል።',
    });
  }

  const outgoingMap = new Map<string, typeof edges>();
  const incomingMap = new Map<string, typeof edges>();
  for (const n of nodes) {
    outgoingMap.set(n.id, []);
    incomingMap.set(n.id, []);
  }
  for (const e of edges) {
    outgoingMap.get(e.sourceId)?.push(e);
    incomingMap.get(e.targetId)?.push(e);
  }

  // BFS reachability from all start nodes
  const reachable = new Set<string>();
  const queue = startNodes.map((n) => n.id);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (reachable.has(cur)) continue;
    reachable.add(cur);
    for (const e of outgoingMap.get(cur) || []) {
      if (!reachable.has(e.targetId)) queue.push(e.targetId);
    }
  }

  for (const n of nodes) {
    const out = outgoingMap.get(n.id) || [];
    const inc = incomingMap.get(n.id) || [];

    if (n.type !== 'start' && inc.length === 0) {
      issues.push({
        id: `orphan-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `"${n.labelEn}" has no incoming connector.`,
        messageAm: `«${n.labelAm || n.labelEn}» ወደ እሱ የሚገባ መስመር የለውም።`,
      });
    } else if (startNodes.length > 0 && !reachable.has(n.id)) {
      issues.push({
        id: `unreachable-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `"${n.labelEn}" cannot be reached from Start.`,
        messageAm: `«${n.labelAm || n.labelEn}» ከመጀመሪያው ነጥብ መድረስ አይቻልም።`,
      });
    }

    if (n.type !== 'end' && out.length === 0) {
      issues.push({
        id: `deadend-${n.id}`,
        severity: 'error',
        nodeId: n.id,
        messageEn: `"${n.labelEn}" has no outgoing connector to continue the workflow.`,
        messageAm: `«${n.labelAm || n.labelEn}» ፍሰቱን የሚቀጥል መውጫ መስመር የለውም።`,
      });
    }

    if (n.type === 'decision' && out.length < 2) {
      issues.push({
        id: `decision-branches-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `Decision "${n.labelEn}" should have at least 2 outgoing condition branches (e.g. YES / NO).`,
        messageAm: `የውሳኔ ነጥብ «${n.labelAm || n.labelEn}» ቢያንስ 2 መውጫ ቅርንጫፎች (አዎ/አይ) ሊኖሩት ይገባል።`,
      });
    }

    if (n.type === 'parallel' && out.length < 2) {
      issues.push({
        id: `parallel-branches-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `Parallel gateway "${n.labelEn}" has fewer than 2 simultaneous branches.`,
        messageAm: `ትይዩ ነጥብ «${n.labelAm || n.labelEn}» ከ2 ያነሱ ቅርንጫፎች አሉት።`,
      });
    }

    if (n.type === 'approval' && out.length > 0) {
      const hasReject = out.some((e) => e.branchType === 'rejected' || e.branchType === 'resubmit');
      if (!hasReject) {
        issues.push({
          id: `approval-reject-${n.id}`,
          severity: 'warning',
          nodeId: n.id,
          messageEn: `Approval "${n.labelEn}" has no rejection / revision path configured.`,
          messageAm: `የማጽደቅ ደረጃ «${n.labelAm || n.labelEn}» የመመለሻ (Rejection) መስመር አልተዘጋጀለትም።`,
        });
      }
    }

    if (n.type === 'user_assignment' && !n.config?.assigneeUserId && !n.config?.roleId) {
      issues.push({
        id: `unassigned-user-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `User assignment "${n.labelEn}" has no specific user or fallback role selected.`,
        messageAm: `«${n.labelAm || n.labelEn}» የተመደበ ተጠቃሚ ወይም ሚና የለውም።`,
      });
    }

    if (n.type === 'department_assignment' && !n.config?.departmentId) {
      issues.push({
        id: `unassigned-dept-${n.id}`,
        severity: 'warning',
        nodeId: n.id,
        messageEn: `Department node "${n.labelEn}" will prompt for target department at runtime unless pre-selected.`,
        messageAm: `«${n.labelAm || n.labelEn}» ክፍል ካልተመረጠ በአፈጻጸም ወቅት ይመረጣል።`,
      });
    }
  }

  return issues;
}

export function getNodeDimensions(node: Pick<VisualWorkflowNode, 'type'>) {
  const meta = WORKFLOW_NODE_META[node.type] || WORKFLOW_NODE_META.user_assignment;
  return { width: meta.width, height: meta.height };
}

export function createDefaultVisualWorkflowTemplates(): VisualWorkflowDefinition[] {
  const baseIso = '2026-09-12T08:30:00.000Z';

  const incomingNodes: VisualWorkflowNode[] = [
    {
      id: 'n-start',
      type: 'start',
      labelEn: 'External Letter Received',
      labelAm: 'የውጭ ደብዳቤ መድረስ',
      descriptionEn: 'Triggered when an incoming external correspondence arrives.',
      x: 48,
      y: 196,
      groupId: 'grp-intake',
      config: { notifyOnEnter: false },
    },
    {
      id: 'n-record',
      type: 'record_room',
      labelEn: 'Record Room Registration',
      labelAm: 'መዝገብ ቤት ምዝገባ',
      descriptionEn: 'Register incoming letter, assign ref #, scan/upload PDF, and classify.',
      x: 276,
      y: 187,
      groupId: 'grp-intake',
      config: {
        roleId: 'records_officer',
        autoAssignRefNumber: true,
        classificationDefault: 'Internal',
        requireAttachment: true,
        slaDurationValue: 4,
        slaDurationUnit: 'hours',
        notifyOnEnter: true,
        notifyChannels: ['in_app'],
        permissions: ['view', 'edit', 'forward'],
        requiredActionEn: 'Assign official reference number, scan letter, capture sender metadata & classify.',
      },
    },
    {
      id: 'n-priority',
      type: 'decision',
      labelEn: 'Urgent / Executive?',
      labelAm: 'አስቸኳይ / ለዋና ዳይሬክተር?',
      descriptionEn: 'Checks priority to route Urgent letters directly to DG and standard letters to DDG.',
      x: 548,
      y: 187,
      groupId: 'grp-exec',
      config: {
        decisionField: 'priority',
        decisionDescriptionEn: 'If Priority = Urgent, route to Director General (DG); otherwise route to DDG.',
      },
    },
    {
      id: 'n-dg',
      type: 'management_routing',
      labelEn: 'Director General (DG)',
      labelAm: 'ዋና ዳይሬክተር (DG)',
      descriptionEn: 'Executive routing for urgent or ministerial correspondence.',
      x: 824,
      y: 96,
      groupId: 'grp-exec',
      config: {
        managementLevel: 'DG',
        roleId: 'super_admin',
        allowReassignment: true,
        slaDurationValue: 4,
        slaDurationUnit: 'hours',
        notifyOnEnter: true,
        notifyChannels: ['in_app', 'email'],
        permissions: ['view', 'comment', 'approve', 'forward'],
        requiredActionEn: 'Review urgent incoming letter and direct executive instruction.',
      },
    },
    {
      id: 'n-ddg',
      type: 'management_routing',
      labelEn: 'Deputy DG (DDG)',
      labelAm: 'ም/ዋና ዳይሬክተር (DDG)',
      descriptionEn: 'Standard executive routing for operational external letters.',
      x: 824,
      y: 272,
      groupId: 'grp-exec',
      config: {
        managementLevel: 'DDG',
        roleId: 'department_head',
        allowReassignment: true,
        slaDurationValue: 12,
        slaDurationUnit: 'hours',
        notifyOnEnter: true,
        notifyChannels: ['in_app', 'email'],
        permissions: ['view', 'comment', 'forward'],
        requiredActionEn: 'Review incoming letter and forward to relevant directorate.',
      },
    },
    {
      id: 'n-mgmt-review',
      type: 'review_comment',
      labelEn: 'Management Review & Minute',
      labelAm: 'የአመራር ግምገማና መመሪያ',
      descriptionEn: 'DG/DDG records minute comments and assigns responsible department/officer.',
      x: 1104,
      y: 187,
      groupId: 'grp-exec',
      config: {
        managementLevel: 'DG',
        allowReassignment: true,
        slaDurationValue: 8,
        slaDurationUnit: 'hours',
        notifyOnEnter: true,
        notifyChannels: ['in_app'],
        permissions: ['view', 'comment', 'forward'],
        requiredActionEn: 'Add formal minute comment and select responsible department.',
      },
    },
    {
      id: 'n-dept',
      type: 'department_assignment',
      labelEn: 'Department Processing',
      labelAm: 'የክፍል አፈጻጸምና ምላሽ',
      descriptionEn: 'Assigned directorate prepares draft response, attaches supporting files & submits.',
      x: 548,
      y: 446,
      groupId: 'grp-action',
      config: {
        departmentId: 'dept-ops',
        allowReassignment: true,
        requireAttachment: true,
        slaDurationValue: 2,
        slaDurationUnit: 'business_days',
        notifyOnEnter: true,
        notifyChannels: ['in_app', 'email'],
        permissions: ['view', 'comment', 'edit', 'forward'],
        requiredActionEn: 'Investigate matter, draft formal response letter, and attach supporting evidence.',
      },
    },
    {
      id: 'n-sla',
      type: 'sla_timer',
      labelEn: '48h Response SLA',
      labelAm: 'የ48 ሰዓት ገደብ',
      descriptionEn: 'Monitors department processing deadline and escalates if overdue.',
      x: 828,
      y: 450,
      groupId: 'grp-action',
      config: {
        slaDurationValue: 48,
        slaDurationUnit: 'hours',
        escalationAction: 'escalate',
        escalationUserId: 'usr-1',
        notifyChannels: ['in_app', 'email'],
      },
    },
    {
      id: 'n-approval',
      type: 'approval',
      labelEn: 'Management Approval',
      labelAm: 'የአመራር ማጽደቅ',
      descriptionEn: 'Final executive review and sign-off before external dispatch.',
      x: 1098,
      y: 446,
      groupId: 'grp-action',
      config: {
        managementLevel: 'DG',
        roleId: 'director_general',
        slaDurationValue: 12,
        slaDurationUnit: 'hours',
        notifyOnEnter: true,
        notifyChannels: ['in_app', 'email'],
        permissions: ['view', 'comment', 'approve', 'dispatch'],
        requiredActionEn: 'Approve response for dispatch or reject with revision instructions.',
      },
    },
    {
      id: 'n-notify',
      type: 'notification',
      labelEn: 'Dispatch & Registry Alert',
      labelAm: 'የመላኪያና መዝገብ ቤት ማሳወቂያ',
      descriptionEn: 'Notifies Record Room and originating unit to dispatch approved letter.',
      x: 1368,
      y: 450,
      groupId: 'grp-close',
      config: {
        notifyOnEnter: true,
        notifyChannels: ['in_app', 'email'],
        notificationTemplateEn: 'Approved response is ready for official stamping, dispatch, and archiving.',
      },
    },
    {
      id: 'n-end',
      type: 'end',
      labelEn: 'Dispatch & Close',
      labelAm: 'መላክና መዝጋት',
      descriptionEn: 'Final decision logged, response dispatched, full audit trail sealed.',
      x: 1624,
      y: 455,
      groupId: 'grp-close',
      config: { notifyOnEnter: true, notifyChannels: ['in_app'] },
    },
  ];

  const incomingEdges: VisualWorkflowDefinition['edges'] = [
    { id: 'e-1', sourceId: 'n-start', targetId: 'n-record', labelEn: 'Receive', labelAm: 'ተቀበል', branchType: 'default' },
    { id: 'e-2', sourceId: 'n-record', targetId: 'n-priority', labelEn: 'Registered', labelAm: 'ተመዝግቧል', branchType: 'default' },
    {
      id: 'e-3',
      sourceId: 'n-priority',
      targetId: 'n-dg',
      labelEn: 'YES · Urgent',
      labelAm: 'አዎ · አስቸኳይ',
      branchType: 'yes',
      condition: { field: 'priority', operator: 'equals', value: 'Urgent' },
    },
    {
      id: 'e-4',
      sourceId: 'n-priority',
      targetId: 'n-ddg',
      labelEn: 'NO · Standard',
      labelAm: 'አይ · መደበኛ',
      branchType: 'no',
      condition: { field: 'priority', operator: 'not_equals', value: 'Urgent' },
    },
    { id: 'e-5', sourceId: 'n-dg', targetId: 'n-mgmt-review', labelEn: 'Direct', labelAm: 'ምራ', branchType: 'default' },
    { id: 'e-6', sourceId: 'n-ddg', targetId: 'n-mgmt-review', labelEn: 'Direct', labelAm: 'ምራ', branchType: 'default' },
    { id: 'e-7', sourceId: 'n-mgmt-review', targetId: 'n-dept', labelEn: 'Assign Unit', labelAm: 'ለክፍል መድብ', branchType: 'default' },
    { id: 'e-8', sourceId: 'n-dept', targetId: 'n-sla', labelEn: 'Submit Draft', labelAm: 'ረቂቅ ላክ', branchType: 'default' },
    { id: 'e-9', sourceId: 'n-sla', targetId: 'n-approval', labelEn: 'On Time', labelAm: 'በጊዜው', branchType: 'default' },
    { id: 'e-10', sourceId: 'n-approval', targetId: 'n-dept', labelEn: 'Rejected · Revise', labelAm: 'ተመልሷል · አስተካክል', branchType: 'rejected' },
    { id: 'e-11', sourceId: 'n-approval', targetId: 'n-notify', labelEn: 'Approved', labelAm: 'ጸድቋል', branchType: 'approved' },
    { id: 'e-12', sourceId: 'n-notify', targetId: 'n-end', labelEn: 'Archive', labelAm: 'መዝግብና ዝጋ', branchType: 'default' },
  ];

  const incomingGroups: VisualWorkflowDefinition['groups'] = [
    { id: 'grp-intake', labelEn: '1. Intake & Record Room', labelAm: '1. መቀበያና መዝገብ ቤት', x: 24, y: 120, width: 492, height: 224, tone: 'emerald' },
    { id: 'grp-exec', labelEn: '2. Executive Routing & Minute', labelAm: '2. የአመራር መምሪያና ግምገማ', x: 528, y: 56, width: 816, height: 320, tone: 'sky' },
    { id: 'grp-action', labelEn: '3. Department Action & Approval', labelAm: '3. የክፍል አፈጻጸምና ማጽደቅ', x: 528, y: 404, width: 816, height: 170, tone: 'amber' },
    { id: 'grp-close', labelEn: '4. Dispatch & Closure', labelAm: '4. መላኪያና መዝጊያ', x: 1352, y: 404, width: 468, height: 170, tone: 'slate' },
  ];

  const parallelNodes: VisualWorkflowNode[] = [
    { id: 'p-start', type: 'start', labelEn: 'Policy Draft Submitted', labelAm: 'የፖሊሲ ረቂቅ ቀርቧል', x: 48, y: 185, config: {} },
    { id: 'p-fork', type: 'parallel', labelEn: 'Parallel Directorate Review', labelAm: 'ትይዩ የክፍሎች ግምገማ', x: 278, y: 178, config: { parallelMode: 'all' } },
    {
      id: 'p-legal',
      type: 'department_assignment',
      labelEn: 'Legal Compliance Review',
      labelAm: 'የሕግ ተገዢነት ግምገማ',
      x: 560,
      y: 88,
      config: { departmentId: 'dept-legal', slaDurationValue: 24, slaDurationUnit: 'hours', notifyOnEnter: true, permissions: ['view', 'comment'] },
    },
    {
      id: 'p-finance',
      type: 'department_assignment',
      labelEn: 'Finance Impact Review',
      labelAm: 'የፋይናንስ ተጽዕኖ ግምገማ',
      x: 560,
      y: 268,
      config: { departmentId: 'dept-fin', slaDurationValue: 24, slaDurationUnit: 'hours', notifyOnEnter: true, permissions: ['view', 'comment'] },
    },
    {
      id: 'p-consolidate',
      type: 'user_assignment',
      labelEn: 'Consolidate Feedback',
      labelAm: 'አስተያየቶችን ማጠቃለል',
      x: 846,
      y: 176,
      config: { roleId: 'records_officer', slaDurationValue: 12, slaDurationUnit: 'hours', notifyOnEnter: true, permissions: ['view', 'edit', 'comment'] },
    },
    {
      id: 'p-approve',
      type: 'approval',
      labelEn: 'Executive Approval',
      labelAm: 'የበላይ አመራር ማጽደቅ',
      x: 1126,
      y: 176,
      config: { managementLevel: 'DG', slaDurationValue: 16, slaDurationUnit: 'hours', notifyOnEnter: true, permissions: ['view', 'approve'] },
    },
    { id: 'p-end', type: 'end', labelEn: 'Published & Archived', labelAm: 'ታትሟልና ተመዝግቧል', x: 1404, y: 185, config: { notifyOnEnter: true } },
  ];

  const parallelEdges: VisualWorkflowDefinition['edges'] = [
    { id: 'pe-1', sourceId: 'p-start', targetId: 'p-fork', labelEn: 'Initiate', labelAm: 'ጀምር', branchType: 'default' },
    { id: 'pe-2', sourceId: 'p-fork', targetId: 'p-legal', labelEn: 'Branch A · Legal', labelAm: 'ቅርንጫፍ ሀ · ሕግ', branchType: 'parallel' },
    { id: 'pe-3', sourceId: 'p-fork', targetId: 'p-finance', labelEn: 'Branch B · Finance', labelAm: 'ቅርንጫፍ ለ · ፋይናንስ', branchType: 'parallel' },
    { id: 'pe-4', sourceId: 'p-legal', targetId: 'p-consolidate', labelEn: 'Legal OK', labelAm: 'ሕግ ጸድቋል', branchType: 'default' },
    { id: 'pe-5', sourceId: 'p-finance', targetId: 'p-consolidate', labelEn: 'Finance OK', labelAm: 'ፋይናንስ ጸድቋል', branchType: 'default' },
    { id: 'pe-6', sourceId: 'p-consolidate', targetId: 'p-approve', labelEn: 'Submit Final', labelAm: 'የመጨረሻ ላክ', branchType: 'default' },
    { id: 'pe-7', sourceId: 'p-approve', targetId: 'p-consolidate', labelEn: 'Revise', labelAm: 'አስተካክል', branchType: 'rejected' },
    { id: 'pe-8', sourceId: 'p-approve', targetId: 'p-end', labelEn: 'Approved', labelAm: 'ጸድቋል', branchType: 'approved' },
  ];

  const outgoingNodes: VisualWorkflowNode[] = [
    { id: 'o-start', type: 'start', labelEn: 'Draft Request', labelAm: 'የደብዳቤ ጥያቄ', x: 48, y: 165, config: {} },
    { id: 'o-draft', type: 'department_assignment', labelEn: 'Originating Department', labelAm: 'አዘጋጅ ክፍል', x: 278, y: 156, config: { slaDurationValue: 16, slaDurationUnit: 'hours', requireAttachment: true, permissions: ['view', 'edit'] } },
    { id: 'o-review', type: 'review_comment', labelEn: 'Directorate Review', labelAm: 'የዳይሬክቶሬት ግምገማ', x: 554, y: 156, config: { managementLevel: 'Director', slaDurationValue: 8, slaDurationUnit: 'hours', permissions: ['view', 'comment', 'forward'] } },
    { id: 'o-approve', type: 'approval', labelEn: 'DG Sign-Off', labelAm: 'የዋና ዳይሬክተር ፊርማ', x: 830, y: 156, config: { managementLevel: 'DG', slaDurationValue: 12, slaDurationUnit: 'hours', permissions: ['view', 'approve'] } },
    { id: 'o-dispatch', type: 'record_room', labelEn: 'Record Room Dispatch', labelAm: 'መዝገብ ቤት መላክ', x: 1106, y: 156, config: { roleId: 'records_officer', autoAssignRefNumber: true, slaDurationValue: 4, slaDurationUnit: 'hours', permissions: ['view', 'dispatch'] } },
    { id: 'o-end', type: 'end', labelEn: 'Dispatched & Closed', labelAm: 'ተልኳልና ተዘግቷል', x: 1380, y: 165, config: { notifyOnEnter: true } },
  ];

  const outgoingEdges: VisualWorkflowDefinition['edges'] = [
    { id: 'oe-1', sourceId: 'o-start', targetId: 'o-draft', labelEn: 'Start', labelAm: 'ጀምር', branchType: 'default' },
    { id: 'oe-2', sourceId: 'o-draft', targetId: 'o-review', labelEn: 'Submit', labelAm: 'ላክ', branchType: 'default' },
    { id: 'oe-3', sourceId: 'o-review', targetId: 'o-approve', labelEn: 'Cleared', labelAm: 'ተረጋግጧል', branchType: 'default' },
    { id: 'oe-4', sourceId: 'o-approve', targetId: 'o-draft', labelEn: 'Return', labelAm: 'መልስ', branchType: 'rejected' },
    { id: 'oe-5', sourceId: 'o-approve', targetId: 'o-dispatch', labelEn: 'Signed', labelAm: 'ተፈርሟል', branchType: 'approved' },
    { id: 'oe-6', sourceId: 'o-dispatch', targetId: 'o-end', labelEn: 'Sent', labelAm: 'ተልኳል', branchType: 'default' },
  ];

  return [
    {
      id: 'vwf-incoming-ext',
      code: 'WF-SOP-001',
      nameEn: 'Incoming External Correspondence SOP',
      nameAm: 'የውጭ ገቢ ደብዳቤዎች የሥራ ፍሰት (SOP)',
      descriptionEn:
        'End-to-end automated routing for incoming letters from external institutions: Record Room registration, priority gateway to DG/DDG, executive review & minute, department processing, 48h SLA control, approval with revision loop, and official dispatch.',
      descriptionAm:
        'ከውጭ ተቋማት የሚመጡ ገቢ ደብዳቤዎችን ከመዝገብ ቤት ምዝገባ እስከ ዋና/ም/ዋና ዳይሬክተር መምሪያ፣ የክፍል ምላሽ ዝግጅት፣ የ48 ሰዓት ገደብ፣ ማጽደቅ እና መላክ የሚቆጣጠር ሙሉ ፍሰት።',
      category: 'Incoming Correspondence',
      applicableDocTypes: ['Incoming Letter', 'Ministerial Directive', 'Official Notice'],
      responsibleDepartmentIds: ['dept-exec', 'dept-ops'],
      responsibleRoles: ['records_officer', 'department_head', 'director_general', 'super_admin'],
      status: 'Published',
      version: 1,
      isTemplate: true,
      autoTriggerOnCorrespondence: true,
      autoTriggerDirection: 'Incoming',
      startConditionEn: 'Triggered automatically when a new Incoming external correspondence is registered.',
      completionCriteriaEn: 'Management approval recorded, response dispatched, and Record Room archive reference assigned.',
      mandatoryAttachments: ['Scanned Original Letter (PDF)', 'Draft Official Response'],
      defaultSlaHours: 48,
      reminderHoursBefore: 8,
      escalationPolicyEn: 'Escalate overdue department responses to the Director General office after 48 hours.',
      notifyOnStart: true,
      notifyOnComplete: true,
      nodes: incomingNodes,
      edges: incomingEdges,
      groups: incomingGroups,
      versionHistory: [
        {
          version: 1,
          publishedAtIso: baseIso,
          publishedByNameEn: 'System Administrator',
          changeNoteEn: 'Initial published SOP aligned with institutional incoming correspondence directive.',
          nodes: incomingNodes,
          edges: incomingEdges,
          groups: incomingGroups,
        },
      ],
      createdByNameEn: 'System Administrator',
      updatedByNameEn: 'System Administrator',
      createdAtIso: baseIso,
      updatedAtIso: baseIso,
      publishedAtIso: baseIso,
    },
    {
      id: 'vwf-parallel-policy',
      code: 'WF-SOP-002',
      nameEn: 'Parallel Policy & Directive Approval',
      nameAm: 'ትይዩ የፖሊሲና መመሪያ ማጽደቂያ ፍሰት',
      descriptionEn:
        'Simultaneous Legal and Finance review gateway followed by consolidation and executive approval.',
      descriptionAm: 'የሕግና የፋይናንስ ክፍሎች በአንድ ጊዜ ገምግመው በዋና ዳይሬክተር የሚጸድቅ የፖሊሲ ፍሰት።',
      category: 'Document Approval',
      applicableDocTypes: ['Policy', 'SOP', 'Directive', 'Contract'],
      responsibleDepartmentIds: ['dept-legal', 'dept-fin'],
      responsibleRoles: ['department_head', 'records_officer', 'director_general'],
      status: 'Published',
      version: 1,
      isTemplate: true,
      autoTriggerOnCorrespondence: false,
      startConditionEn: 'Manually initiated on new Policy, SOP, or high-value Contract drafts.',
      completionCriteriaEn: 'Both parallel reviews cleared and Executive Approval signed.',
      mandatoryAttachments: ['Draft Policy Document'],
      defaultSlaHours: 72,
      reminderHoursBefore: 12,
      escalationPolicyEn: 'Notify Compliance Office if any parallel branch exceeds 24 hours.',
      notifyOnStart: true,
      notifyOnComplete: true,
      nodes: parallelNodes,
      edges: parallelEdges,
      groups: [],
      versionHistory: [
        {
          version: 1,
          publishedAtIso: baseIso,
          publishedByNameEn: 'System Administrator',
          changeNoteEn: 'Initial published multi-department parallel review template.',
          nodes: parallelNodes,
          edges: parallelEdges,
          groups: [],
        },
      ],
      createdByNameEn: 'System Administrator',
      updatedByNameEn: 'System Administrator',
      createdAtIso: baseIso,
      updatedAtIso: baseIso,
      publishedAtIso: baseIso,
    },
    {
      id: 'vwf-outgoing-dispatch',
      code: 'WF-SOP-003',
      nameEn: 'Outgoing Official Letter & Dispatch',
      nameAm: 'ወጪ ይፋዊ ደብዳቤ ዝግጅትና መላኪያ',
      descriptionEn:
        'Standard drafting, directorate review, DG sign-off, and Record Room stamping/dispatch process.',
      descriptionAm: 'ወጪ ደብዳቤዎችን ከዝግጅት እስከ ዳይሬክቶሬት ግምገማ፣ ፊርማና መዝገብ ቤት መላክ የሚመራ ፍሰት።',
      category: 'Outgoing Correspondence',
      applicableDocTypes: ['Outgoing Letter', 'External Circular'],
      responsibleDepartmentIds: ['dept-ops'],
      responsibleRoles: ['records_officer', 'department_head', 'director_general'],
      status: 'Draft',
      version: 1,
      isTemplate: true,
      autoTriggerOnCorrespondence: false,
      autoTriggerDirection: 'Outgoing',
      startConditionEn: 'Initiated when a department drafts an external official letter.',
      completionCriteriaEn: 'Signed by DG, stamped with outgoing ref #, and dispatched.',
      mandatoryAttachments: ['Formatted Official Letter'],
      defaultSlaHours: 36,
      reminderHoursBefore: 6,
      notifyOnStart: true,
      notifyOnComplete: true,
      nodes: outgoingNodes,
      edges: outgoingEdges,
      groups: [],
      versionHistory: [],
      createdByNameEn: 'System Administrator',
      updatedByNameEn: 'System Administrator',
      createdAtIso: baseIso,
      updatedAtIso: baseIso,
    },
  ];
}

export function createInitialSeedExecutions(): VisualWorkflowExecution[] {
  const now = Date.now();
  const h = (offsetHours: number) => new Date(now + offsetHours * 3600000).toISOString();

  return [
    {
      id: 'vexec-seed-1',
      instanceRef: 'RUN-2026-001',
      workflowId: 'vwf-incoming-ext',
      workflowCode: 'WF-SOP-001',
      workflowNameEn: 'Incoming External Correspondence SOP',
      workflowNameAm: 'የውጭ ገቢ ደብዳቤዎች የሥራ ፍሰት (SOP)',
      workflowVersion: 1,
      sourceType: 'Correspondence',
      sourceId: 'cor-1',
      sourceRef: 'IN-2026-0041',
      subjectEn: 'Ministry of Health — Annual Pharmaceutical Supply Coordination Letter',
      subjectAm: 'ከጤና ሚኒስቴር — ዓመታዊ የመድኃኒት አቅርቦት ቅንጅት ደብዳቤ',
      documentType: 'Incoming Letter',
      direction: 'Incoming',
      priority: 'Urgent',
      classification: 'Confidential',
      departmentNameEn: 'Operations Directorate',
      status: 'Running',
      currentNodeIds: ['n-dept'],
      completedNodeIds: ['n-start', 'n-record', 'n-priority', 'n-dg', 'n-mgmt-review'],
      steps: [
        {
          id: 'step-s1',
          nodeId: 'n-start',
          nodeType: 'start',
          nodeLabelEn: 'External Letter Received',
          nodeLabelAm: 'የውጭ ደብዳቤ መድረስ',
          status: 'Completed',
          enteredAtIso: h(-28),
          completedAtIso: h(-28),
          outcome: 'auto',
          actorNameEn: 'Registry Intake',
        },
        {
          id: 'step-s2',
          nodeId: 'n-record',
          nodeType: 'record_room',
          nodeLabelEn: 'Record Room Registration',
          nodeLabelAm: 'መዝገብ ቤት ምዝገባ',
          status: 'Completed',
          assignedUserNameEn: 'Records Officer',
          enteredAtIso: h(-28),
          dueAtIso: h(-24),
          completedAtIso: h(-26),
          outcome: 'completed',
          comment: 'Assigned ref IN-2026-0041, scanned 4-page PDF, marked Confidential & Urgent.',
          actorNameEn: 'Records Officer',
        },
        {
          id: 'step-s3',
          nodeId: 'n-priority',
          nodeType: 'decision',
          nodeLabelEn: 'Urgent / Executive?',
          nodeLabelAm: 'አስቸኳይ / ለዋና ዳይሬክተር?',
          status: 'Completed',
          enteredAtIso: h(-26),
          completedAtIso: h(-26),
          outcome: 'yes',
          comment: 'Auto-evaluated: priority == Urgent → routed to Director General (DG).',
          actorNameEn: 'Workflow Engine',
        },
        {
          id: 'step-s4',
          nodeId: 'n-dg',
          nodeType: 'management_routing',
          nodeLabelEn: 'Director General (DG)',
          nodeLabelAm: 'ዋና ዳይሬክተር (DG)',
          status: 'Completed',
          assignedUserNameEn: 'Director General',
          enteredAtIso: h(-26),
          dueAtIso: h(-22),
          completedAtIso: h(-20),
          outcome: 'forwarded',
          comment: 'Acknowledged urgent priority. Forwarded for minute instruction.',
          actorNameEn: 'Director General',
        },
        {
          id: 'step-s5',
          nodeId: 'n-mgmt-review',
          nodeType: 'review_comment',
          nodeLabelEn: 'Management Review & Minute',
          nodeLabelAm: 'የአመራር ግምገማና መመሪያ',
          status: 'Completed',
          assignedUserNameEn: 'Director General',
          enteredAtIso: h(-20),
          dueAtIso: h(-12),
          completedAtIso: h(-18),
          outcome: 'forwarded',
          comment: 'Operations Directorate: prepare consolidated regional stock reply within 48h.',
          actorNameEn: 'Director General',
        },
        {
          id: 'step-s6',
          nodeId: 'n-dept',
          nodeType: 'department_assignment',
          nodeLabelEn: 'Department Processing',
          nodeLabelAm: 'የክፍል አፈጻጸምና ምላሽ',
          status: 'Active',
          assignedDepartmentNameEn: 'Operations Directorate',
          enteredAtIso: h(-18),
          dueAtIso: h(30),
        },
      ],
      startedByNameEn: 'Records Officer',
      startedAtIso: h(-28),
      updatedAtIso: h(-18),
    },
    {
      id: 'vexec-seed-2',
      instanceRef: 'RUN-2026-002',
      workflowId: 'vwf-parallel-policy',
      workflowCode: 'WF-SOP-002',
      workflowNameEn: 'Parallel Policy & Directive Approval',
      workflowNameAm: 'ትይዩ የፖሊሲና መመሪያ ማጽደቂያ ፍሰት',
      workflowVersion: 1,
      sourceType: 'Document',
      sourceId: 'doc-1',
      sourceRef: 'POL-2026-008',
      subjectEn: 'Updated Procurement Transparency & Digital Archiving Directive',
      subjectAm: 'የተሻሻለ የግዥ ግልጽነትና ዲጂታል ማህደር መመሪያ',
      documentType: 'Directive',
      priority: 'High',
      classification: 'Internal',
      status: 'Running',
      currentNodeIds: ['p-legal', 'p-finance'],
      completedNodeIds: ['p-start', 'p-fork'],
      steps: [
        {
          id: 'step-p1',
          nodeId: 'p-start',
          nodeType: 'start',
          nodeLabelEn: 'Policy Draft Submitted',
          nodeLabelAm: 'የፖሊሲ ረቂቅ ቀርቧል',
          status: 'Completed',
          enteredAtIso: h(-30),
          completedAtIso: h(-30),
          outcome: 'auto',
          actorNameEn: 'System Administrator',
        },
        {
          id: 'step-p2',
          nodeId: 'p-fork',
          nodeType: 'parallel',
          nodeLabelEn: 'Parallel Directorate Review',
          nodeLabelAm: 'ትይዩ የክፍሎች ግምገማ',
          status: 'Completed',
          enteredAtIso: h(-30),
          completedAtIso: h(-30),
          outcome: 'auto',
          comment: 'Spawned 2 parallel branches: Legal Compliance Review & Finance Impact Review.',
          actorNameEn: 'Workflow Engine',
        },
        {
          id: 'step-p3',
          nodeId: 'p-legal',
          nodeType: 'department_assignment',
          nodeLabelEn: 'Legal Compliance Review',
          nodeLabelAm: 'የሕግ ተገዢነት ግምገማ',
          status: 'Active',
          assignedDepartmentNameEn: 'Legal Affairs',
          enteredAtIso: h(-30),
          dueAtIso: h(-6), // Intentionally overdue so overdue badge/KPI is visible immediately!
        },
        {
          id: 'step-p4',
          nodeId: 'p-finance',
          nodeType: 'department_assignment',
          nodeLabelEn: 'Finance Impact Review',
          nodeLabelAm: 'የፋይናንስ ተጽዕኖ ግምገማ',
          status: 'Active',
          assignedDepartmentNameEn: 'Finance & Budget',
          enteredAtIso: h(-30),
          dueAtIso: h(14),
        },
      ],
      startedByNameEn: 'System Administrator',
      startedAtIso: h(-30),
      updatedAtIso: h(-30),
    },
  ];
}
