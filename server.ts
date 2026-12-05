import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import { SEED_DMS_STATE } from './src/data/seedDms';
import {
  canCommentOnDoc,
  canEditDoc,
  canModifyAnnotation,
  canShareOrManageDoc,
  extractMentions,
  resolveEffectiveDocPermission,
} from './src/lib/docPermissions';
import {
  ethiopianToGregorian,
  formatDualDate,
  getEthiopianFiscalYear,
  gregorianToEthiopian,
} from './src/lib/ethiopianCalendar';
import type {
  AnnotationShapeType,
  AnnotationToolType,
  ArchiveDurationUnit,
  ArchiveLifecycleCondition,
  ArchivePolicyRule,
  ArchiveTriggerType,
  AuditActivityCategory,
  AuditLogEntry,
  CorrespondenceStage,
  DmsState,
  DocumentRecord,
  DocumentAnnotation,
  DocumentCheckoutLock,
  DocumentPermissionLevel,
  DocumentSignatureWorkflow,
  EmailTemplate,
  GranularModuleKey,
  MeetingRecord,
  ModulePermissionSet,
  NotificationItem,
  NotificationPreference,
  PhysicalCustodyStatus,
  RoleId,
  RolePermissionMatrix,
  SavedDocumentFilter,
  DocumentFacetCriteria,
  DispositionActionType,
  DispositionRequest,
  DestructionCertificate,
  SharePrincipalType,
  SignatureWorkflowMode,
  SignatureWorkflowStage,
  SlaPeriodUnit,
  SlaTriggerAction,
  SlaTriggerRule,
  SlaWarningUnit,
  SopRecord,
  UserAccount,
  VisualWorkflowDefinition,
  VisualWorkflowEdge,
  VisualWorkflowExecution,
  VisualWorkflowExecutionStep,
  VisualWorkflowGroup,
  VisualWorkflowNode,
  VisualWorkflowStepOutcome,
  WorkflowHistoryEntry,
  WorkflowTask,
} from './src/types/dms';
import {
  createDefaultVisualWorkflowTemplates,
  createInitialSeedExecutions,
  validateVisualWorkflow,
} from './src/lib/workflowDesigner';

function isSafeSignatureDataUrl(val: unknown): val is string {
  if (typeof val !== 'string' || val.length > 350000) return false;
  if (val.startsWith('data:image/png;base64,')) return true;
  if (val.startsWith('data:image/svg+xml')) {
    const decoded = decodeURIComponent(val);
    if (/<script/i.test(decoded) || /\bon[a-z]+\s*=/i.test(decoded) || /javascript:/i.test(decoded)) {
      return false;
    }
    return true;
  }
  return false;
}

function isSafeAvatarDataUrl(val: unknown): val is string {
  if (typeof val !== 'string' || val.length > 420000) return false;
  return (
    val.startsWith('data:image/png;base64,') ||
    val.startsWith('data:image/jpeg;base64,') ||
    val.startsWith('data:image/webp;base64,')
  );
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const VALID_SLA_PERIOD_UNITS: SlaPeriodUnit[] = ['minutes', 'hours', 'days', 'business_days'];
const VALID_SLA_WARNING_UNITS: SlaWarningUnit[] = ['minutes', 'hours', 'days'];
const VALID_SLA_ACTIONS: SlaTriggerAction[] = ['notify_assignee', 'escalate', 'delegate'];

function validatePdfDataUrl(val: unknown, maxSizeMb: number): { valid: true; byteLength: number } | { valid: false; error: string } {
  if (typeof val !== 'string') {
    return { valid: false, error: 'PDF payload must be a base64 data URL string.' };
  }
  const prefix = 'data:application/pdf;base64,';
  if (!val.startsWith(prefix)) {
    return { valid: false, error: 'Only valid PDF files (data:application/pdf;base64,...) are allowed.' };
  }
  const b64 = val.slice(prefix.length).replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    return { valid: false, error: 'Invalid base64 encoding in PDF payload.' };
  }
  const byteLength = Buffer.byteLength(b64, 'base64');
  const effectiveMaxMb = Math.max(1, Math.min(maxSizeMb || 10, 10));
  if (byteLength > effectiveMaxMb * 1024 * 1024) {
    return { valid: false, error: `PDF exceeds maximum allowed size (${effectiveMaxMb} MB).` };
  }
  return { valid: true, byteLength };
}

function warningOffsetToMs(value: number, unit: SlaWarningUnit): number {
  const safe = Math.max(0, value);
  if (unit === 'minutes') return safe * 60 * 1000;
  if (unit === 'hours') return safe * 60 * 60 * 1000;
  return safe * 24 * 60 * 60 * 1000;
}

function computeSlaDueIso(
  baseIso: string,
  periodValue: number,
  periodUnit: SlaPeriodUnit,
  holidays: DmsState['holidays'] = [],
): string {
  const base = new Date(baseIso);
  const startMs = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
  const safeVal = Math.max(1, Math.min(3650, Math.round(periodValue)));
  if (periodUnit === 'minutes') {
    return new Date(startMs + safeVal * 60 * 1000).toISOString();
  }
  if (periodUnit === 'hours') {
    return new Date(startMs + safeVal * 60 * 60 * 1000).toISOString();
  }
  if (periodUnit === 'days') {
    return new Date(startMs + safeVal * 24 * 60 * 60 * 1000).toISOString();
  }
  // business_days: skip weekends (Sat/Sun) and configured Ethiopian holidays
  const holidayKeys = new Set(holidays.map((h) => `${h.ecMonth}-${h.ecDay}`));
  const cursor = new Date(startMs);
  let added = 0;
  let guard = 0;
  while (added < safeVal && guard < 1000) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
    const dow = cursor.getUTCDay();
    const ec = gregorianToEthiopian(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
    );
    if (dow !== 0 && dow !== 6 && !holidayKeys.has(`${ec.month}-${ec.day}`)) {
      added += 1;
    }
  }
  return cursor.toISOString();
}

function formatPeriodLabel(val: number, unit: SlaPeriodUnit): { en: string; am: string } {
  const enUnit =
    unit === 'minutes' ? (val === 1 ? 'minute' : 'minutes')
    : unit === 'hours' ? (val === 1 ? 'hour' : 'hours')
    : unit === 'business_days' ? (val === 1 ? 'business day' : 'business days')
    : (val === 1 ? 'day' : 'days');
  const amUnit =
    unit === 'minutes' ? 'ደቂቃ'
    : unit === 'hours' ? 'ሰዓት'
    : unit === 'business_days' ? 'የሥራ ቀን'
    : 'ቀን';
  return { en: `${val} ${enUnit}`, am: `${val} ${amUnit}` };
}

function buildInitialWorkflowHistory(wf: WorkflowTask): WorkflowHistoryEntry[] {
  const createdTime = wf.createdAtIso || new Date().toISOString();
  const entries: WorkflowHistoryEntry[] = [
    {
      id: `wfh-${wf.id}-init`,
      timestampIso: createdTime,
      toStatus: 'Pending',
      action: 'CREATED',
      actorId: 'system',
      actorNameEn: wf.requesterEn || 'System',
      actorNameAm: wf.requesterAm || 'ስርዓት',
      actorRole: wf.requesterEn?.includes('SLA') ? 'sla_engine' : 'requester',
      noteEn: `Task created and assigned to ${wf.assigneeEn}${wf.routingRuleEn ? ` (${wf.routingRuleEn})` : ''}`,
      noteAm: `የሥራ ፍሰት ተፈጥሮ ለ${wf.assigneeAm} ተመድቧል`,
      isAutomatedSla: wf.requesterEn?.includes('SLA'),
    },
  ];
  if (wf.status !== 'Pending') {
    const stepTime = wf.updatedAtIso || new Date(new Date(createdTime).getTime() + 4 * 3600000).toISOString();
    if (wf.status === 'Delegated') {
      entries.push({
        id: `wfh-${wf.id}-delegated`,
        timestampIso: stepTime,
        fromStatus: 'Pending',
        toStatus: 'Delegated',
        action: 'DELEGATED',
        actorId: wf.assigneeId,
        actorNameEn: wf.assigneeEn,
        actorNameAm: wf.assigneeAm,
        actorRole: 'assignee',
        noteEn: `Delegated to ${wf.delegatedToEn || 'delegate officer'} for operational review`,
        noteAm: `ለግምገማ ወደ ${wf.delegatedToAm || 'ተወካይ ባለሙያ'} ተላልፏል`,
      });
    } else if (wf.status === 'Escalated') {
      entries.push({
        id: `wfh-${wf.id}-escalated`,
        timestampIso: wf.slaBreachTriggeredAtIso || stepTime,
        fromStatus: 'Pending',
        toStatus: 'Escalated',
        action: 'SLA_BREACH_ESCALATE',
        actorId: 'sla-engine',
        actorNameEn: 'SLA Watchdog Engine',
        actorNameAm: 'የSLA ክትትል ስርዓት',
        actorRole: 'sla_engine',
        noteEn: `Automatically escalated after SLA period elapsed`,
        noteAm: `የSLA የጊዜ ገደብ በማለፉ በራስ-ሰር ተሳድጓል`,
        isAutomatedSla: true,
      });
    } else if (wf.status === 'Approved' || wf.status === 'Rejected') {
      entries.push({
        id: `wfh-${wf.id}-${wf.status.toLowerCase()}`,
        timestampIso: stepTime,
        fromStatus: 'Pending',
        toStatus: wf.status,
        action: wf.status === 'Approved' ? 'APPROVED' : 'REJECTED',
        actorId: wf.assigneeId,
        actorNameEn: wf.assigneeEn,
        actorNameAm: wf.assigneeAm,
        actorRole: 'approver',
        noteEn: `Task marked as ${wf.status}`,
        noteAm: `የሥራ ፍሰቱ ${wf.status === 'Approved' ? 'ጸድቋል' : 'ውድቅ ተደርጓል'}`,
      });
    }
  }
  return entries;
}

function findMatchingSlaRule(state: DmsState, wf: WorkflowTask): SlaTriggerRule | undefined {
  const rules = (state.slaTriggerRules || []).filter((r) => r.enabled);
  if (wf.slaRuleId) {
    const direct = rules.find((r) => r.id === wf.slaRuleId);
    if (direct) return direct;
  }
  return (
    rules.find((r) => r.appliesToPriority === wf.priority && r.appliesToSourceType === wf.sourceType) ||
    rules.find((r) => r.appliesToPriority === wf.priority && r.appliesToSourceType === 'All') ||
    rules.find((r) => r.appliesToPriority === 'All' && r.appliesToSourceType === wf.sourceType) ||
    rules.find((r) => r.appliesToPriority === 'All' && r.appliesToSourceType === 'All')
  );
}

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'dms-store.json');

function migrateState(loaded: Partial<DmsState>): DmsState {
  const merged: DmsState = {
    ...structuredClone(SEED_DMS_STATE),
    ...loaded,
  };

  // Backfill new user properties for existing stores
  merged.users = (merged.users || SEED_DMS_STATE.users).map((u, idx) => {
    const seedMatch = SEED_DMS_STATE.users.find((su) => su.id === u.id) || SEED_DMS_STATE.users[idx % SEED_DMS_STATE.users.length];
    return {
      ...seedMatch,
      ...u,
      username: u.username || seedMatch.username,
      authSource: u.authSource || seedMatch.authSource,
      organizationalUnit: u.organizationalUnit || seedMatch.organizationalUnit,
      assignedRoles: u.assignedRoles || [u.roleId],
      accountStatus: u.accountStatus || (u.active ? 'Active' : 'Inactive'),
      lastLoginIso: u.lastLoginIso || seedMatch.lastLoginIso,
      jobTitleEn: u.jobTitleEn || seedMatch.jobTitleEn || 'Ministry Officer',
      jobTitleAm: u.jobTitleAm || seedMatch.jobTitleAm || 'የሚኒስቴር ባለሙያ',
      storedSignatureDataUrl: u.storedSignatureDataUrl || seedMatch.storedSignatureDataUrl,
    };
  });

  // Backfill QR tracking, physical custody, digital signatures, sharing & annotations on documents
  merged.documents = (merged.documents || SEED_DMS_STATE.documents).map((d, idx) => {
    const seedDoc = SEED_DMS_STATE.documents.find((sd) => sd.id === d.id) || SEED_DMS_STATE.documents[idx % SEED_DMS_STATE.documents.length];
    return {
      ...d,
      trackingCode: d.trackingCode || seedDoc?.trackingCode || `QR-MIDG-2019-${d.refNumber}`,
      folderPath: d.folderPath || seedDoc?.folderPath || '/Executive Directives/EFY 2019',
      shortcutFolders: d.shortcutFolders || seedDoc?.shortcutFolders || [],
      physicalCustody: d.physicalCustody || seedDoc?.physicalCustody || {
        locationEn: 'Central Sovereign Vault · Shelf A-01',
        locationAm: 'ማዕከላዊ መዝገብ ቤት · መደርደሪያ A-01',
        custodianEn: d.ownerNameEn,
        custodianAm: d.ownerNameAm,
        status: 'In Vault',
        lastScannedAtIso: d.updatedAtIso,
        lastScannedByEn: d.ownerNameEn,
        lastScannedByAm: d.ownerNameAm,
      },
      signatures: d.signatures || seedDoc?.signatures || [],
      shares: d.shares || seedDoc?.shares || [],
      linkShare: d.linkShare || seedDoc?.linkShare || {
        accessMode: 'Restricted',
        linkPermission: 'Viewer',
        linkToken: `midg-lnk-${d.id}`,
        allowDownload: true,
      },
      annotations: d.annotations || seedDoc?.annotations || [],
    };
  });

  // Backfill new department properties
  merged.departments = (merged.departments || SEED_DMS_STATE.departments).map((d, idx) => {
    const seedMatch = SEED_DMS_STATE.departments.find((sd) => sd.id === d.id) || SEED_DMS_STATE.departments[idx % SEED_DMS_STATE.departments.length];
    return {
      ...seedMatch,
      ...d,
      organizationalUnit: d.organizationalUnit || seedMatch.organizationalUnit,
    };
  });

  // Backfill RBAC moduleMatrix and orgScope
  const existingRoleIds = new Set((merged.rbacMatrix || []).map((r) => r.roleId));
  const missingRoles = SEED_DMS_STATE.rbacMatrix.filter((sr) => !existingRoleIds.has(sr.roleId));
  merged.rbacMatrix = [...(merged.rbacMatrix || []), ...missingRoles].map((r) => {
    const seedRole = SEED_DMS_STATE.rbacMatrix.find((sr) => sr.roleId === r.roleId) || SEED_DMS_STATE.rbacMatrix[0];
    return {
      ...seedRole,
      ...r,
      descriptionEn: r.descriptionEn || seedRole.descriptionEn,
      descriptionAm: r.descriptionAm || seedRole.descriptionAm,
      isSystemRole: typeof r.isSystemRole === 'boolean' ? r.isSystemRole : seedRole.isSystemRole,
      orgScope: r.orgScope || seedRole.orgScope,
      moduleMatrix: r.moduleMatrix || seedRole.moduleMatrix,
    };
  });

  // Backfill AuditLog fields
  merged.auditLogs = (merged.auditLogs || SEED_DMS_STATE.auditLogs).map((a) => ({
    ...a,
    organizationalUnit: a.organizationalUnit || 'OU=Executive,OU=MIDG,DC=midg,DC=gov,DC=et',
    module: a.module || a.targetType || 'System',
    activityCategory: a.activityCategory || 'Administrative Operations',
  }));

  // Backfill centralized enterprise settings sections
  const loadedSettings = (loaded.settings || {}) as Partial<DmsState['settings']>;
  const seedSet = SEED_DMS_STATE.settings;
  merged.settings = {
    ...seedSet,
    ...loadedSettings,
    repository: { ...seedSet.repository, ...(loadedSettings.repository || {}) },
    sharing: { ...seedSet.sharing, ...(loadedSettings.sharing || {}) },
    pdfReporting: { ...seedSet.pdfReporting, ...(loadedSettings.pdfReporting || {}) },
    watermark: {
      ...seedSet.watermark,
      ...(loadedSettings.watermark || {}),
      classificationPolicies: {
        ...seedSet.watermark.classificationPolicies,
        ...(loadedSettings.watermark?.classificationPolicies || {}),
      },
    },
    correspondenceWorkflow: {
      ...seedSet.correspondenceWorkflow,
      ...(loadedSettings.correspondenceWorkflow || {}),
    },
    smtp: { ...seedSet.smtp, ...(loadedSettings.smtp || {}) },
    sopMeetings: { ...seedSet.sopMeetings, ...(loadedSettings.sopMeetings || {}) },
    storage: { ...seedSet.storage, ...(loadedSettings.storage || {}) },
    localization: { ...seedSet.localization, ...(loadedSettings.localization || {}) },
    security: { ...seedSet.security, ...(loadedSettings.security || {}) },
  };

  if (!merged.documentVersions || merged.documentVersions.length === 0) {
    merged.documentVersions = structuredClone(SEED_DMS_STATE.documentVersions);
  }
  if (!merged.notifications || merged.notifications.length === 0) {
    merged.notifications = structuredClone(SEED_DMS_STATE.notifications);
  }
  if (!merged.emailTemplates || merged.emailTemplates.length === 0) {
    merged.emailTemplates = structuredClone(SEED_DMS_STATE.emailTemplates);
  }
  if (!merged.emailLogs || merged.emailLogs.length === 0) {
    merged.emailLogs = structuredClone(SEED_DMS_STATE.emailLogs);
  }
  if (!merged.notificationPreferences || merged.notificationPreferences.length === 0) {
    merged.notificationPreferences = structuredClone(SEED_DMS_STATE.notificationPreferences);
  }
  if (!merged.adConfig) {
    merged.adConfig = structuredClone(SEED_DMS_STATE.adConfig);
  }
  if (!merged.systemGroups || merged.systemGroups.length === 0) {
    merged.systemGroups = structuredClone(SEED_DMS_STATE.systemGroups);
  }
  if (!merged.slaTriggerRules || merged.slaTriggerRules.length === 0) {
    merged.slaTriggerRules = structuredClone(SEED_DMS_STATE.slaTriggerRules || []);
  }
  if (!merged.archivePolicies || merged.archivePolicies.length === 0) {
    merged.archivePolicies = structuredClone(SEED_DMS_STATE.archivePolicies || []);
  }
  if (!merged.savedDocumentFilters) {
    merged.savedDocumentFilters = [
      {
        id: 'flt-confidential',
        nameEn: 'Confidential Records',
        nameAm: 'ሚስጥራዊ ሰነዶች',
        ownerId: 'usr-5',
        ownerNameEn: 'System Administrator',
        isShared: true,
        criteria: { classification: 'Confidential' },
        createdAtIso: '2026-09-11T08:00:00.000Z',
      },
      {
        id: 'flt-legal-hold',
        nameEn: 'Legal Hold Only',
        nameAm: 'በሕግ የታገዱ ብቻ',
        ownerId: 'usr-5',
        ownerNameEn: 'System Administrator',
        isShared: true,
        criteria: { legalHold: 'only' },
        createdAtIso: '2026-09-11T08:00:00.000Z',
      },
    ];
  }
  if (!merged.dispositionRequests) {
    merged.dispositionRequests = [];
  }
  if (!merged.destructionCertificates) {
    merged.destructionCertificates = [];
  }
  merged.workflows = (merged.workflows || SEED_DMS_STATE.workflows).map((wf) => ({
    ...wf,
    history: wf.history && wf.history.length > 0 ? wf.history : buildInitialWorkflowHistory(wf),
  }));
  if (!merged.visualWorkflows || merged.visualWorkflows.length === 0) {
    merged.visualWorkflows = createDefaultVisualWorkflowTemplates();
  }
  if (!merged.visualWorkflowExecutions) {
    merged.visualWorkflowExecutions = createInitialSeedExecutions();
  }

  return merged;
}

function computeVisualNodeDueIso(node: VisualWorkflowNode, fallbackHours = 24): string {
  const val = Math.max(1, Number(node.config?.slaDurationValue) || fallbackHours);
  const unit = node.config?.slaDurationUnit || 'hours';
  const mult = unit === 'business_days' ? 24 * 3600000 : unit === 'days' ? 24 * 3600000 : 3600000;
  return new Date(Date.now() + val * mult).toISOString();
}

function resolveVisualNodeAssignee(
  state: DmsState,
  node: VisualWorkflowNode,
  overrideUserId?: string,
  overrideDeptId?: string
): { user: UserAccount; deptNameEn?: string; deptId?: string } {
  const activeUsers = state.users.filter((u) => u.active);
  const fallback = activeUsers[0] || state.users[0];

  if (overrideUserId) {
    const found = activeUsers.find((u) => u.id === overrideUserId);
    if (found) {
      const dept = overrideDeptId ? state.departments.find((d) => d.id === overrideDeptId) : undefined;
      return { user: found, deptId: dept?.id, deptNameEn: dept?.nameEn || found.departmentEn };
    }
  }

  if (node.config?.assigneeUserId) {
    const found = activeUsers.find((u) => u.id === node.config.assigneeUserId);
    if (found) {
      return { user: found, deptNameEn: found.departmentEn };
    }
  }

  const targetDeptId = overrideDeptId || node.config?.departmentId;
  if (targetDeptId) {
    const dept = state.departments.find((d) => d.id === targetDeptId);
    if (dept) {
      const deptUser =
        activeUsers.find(
          (u) =>
            u.departmentEn.toLowerCase() === dept.nameEn.toLowerCase() &&
            (u.roleId === 'department_head' || u.roleId === 'director_general')
        ) ||
        activeUsers.find((u) => u.departmentEn.toLowerCase() === dept.nameEn.toLowerCase()) ||
        activeUsers.find((u) => u.roleId === 'department_head') ||
        fallback;
      return { user: deptUser, deptId: dept.id, deptNameEn: dept.nameEn };
    }
  }

  if (node.config?.managementLevel) {
    const lvl = node.config.managementLevel;
    const roleMatch =
      lvl === 'DG'
        ? activeUsers.find((u) => u.roleId === 'director_general') ||
          activeUsers.find((u) => u.roleId === 'super_admin')
        : lvl === 'DDG' || lvl === 'Director'
        ? activeUsers.find((u) => u.roleId === 'department_head') ||
          activeUsers.find((u) => u.roleId === 'director_general')
        : activeUsers.find((u) => u.roleId === 'staff_officer');
    if (roleMatch) {
      return { user: roleMatch, deptNameEn: roleMatch.departmentEn };
    }
  }

  if (node.config?.roleId) {
    const byRole = activeUsers.find((u) => u.roleId === node.config.roleId);
    if (byRole) {
      return { user: byRole, deptNameEn: byRole.departmentEn };
    }
  }

  return { user: fallback, deptNameEn: fallback?.departmentEn };
}

function matchesEdgeCondition(
  edge: VisualWorkflowEdge,
  exec: VisualWorkflowExecution,
  lastOutcome?: VisualWorkflowStepOutcome
): boolean {
  if (!edge.condition || !edge.condition.value?.trim()) return false;
  const { field, operator, value } = edge.condition;
  let actual = '';
  switch (field) {
    case 'priority':
      actual = exec.priority || '';
      break;
    case 'classification':
      actual = exec.classification || '';
      break;
    case 'documentType':
      actual = exec.documentType || exec.sourceType || '';
      break;
    case 'department':
      actual = exec.departmentNameEn || '';
      break;
    case 'direction':
      actual = exec.direction || '';
      break;
    case 'approvalStatus':
      actual = lastOutcome || '';
      break;
  }
  const a = actual.trim().toLowerCase();
  const v = value.trim().toLowerCase();
  if (operator === 'equals') return a === v;
  if (operator === 'not_equals') return a !== v;
  if (operator === 'contains') return a.includes(v);
  if (operator === 'in') {
    return v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .includes(a);
  }
  return false;
}

function enterVisualWorkflowNode(
  state: DmsState,
  wfDef: VisualWorkflowDefinition,
  exec: VisualWorkflowExecution,
  nodeId: string,
  actorUser: UserAccount,
  depth = 0,
  overrideUserId?: string,
  overrideDeptId?: string,
  lastOutcome?: VisualWorkflowStepOutcome
): void {
  if (depth > 25) return;
  const node = wfDef.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const now = new Date().toISOString();

  // Parallel join check: if node has >1 incoming parallel/branch edge and isn't a revision loop target
  if (node.type !== 'start' && node.type !== 'end') {
    const incoming = wfDef.edges.filter(
      (e) => e.targetId === node.id && e.branchType !== 'rejected' && e.branchType !== 'resubmit'
    );
    if (incoming.length > 1) {
      const stillActiveUpstream = incoming.some((e) => exec.currentNodeIds.includes(e.sourceId));
      if (stillActiveUpstream && node.config?.parallelMode !== 'any') {
        return; // Wait until all active parallel branches complete
      }
    }
  }

  // Handle End node
  if (node.type === 'end') {
    exec.steps.push({
      id: `vstep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nodeId: node.id,
      nodeType: 'end',
      nodeLabelEn: node.labelEn,
      nodeLabelAm: node.labelAm,
      status: 'Completed',
      enteredAtIso: now,
      completedAtIso: now,
      outcome: 'completed',
      actorNameEn: actorUser.nameEn,
      comment: 'Workflow completed with full audit trail.',
    });
    if (!exec.completedNodeIds.includes(node.id)) {
      exec.completedNodeIds.push(node.id);
    }
    exec.currentNodeIds = exec.currentNodeIds.filter((id) => id !== node.id);
    if (exec.currentNodeIds.length === 0) {
      exec.status = 'Completed';
      exec.completedAtIso = now;
      if (exec.sourceType === 'Correspondence') {
        const cor = state.correspondence.find((c) => c.id === exec.sourceId || c.refNumber === exec.sourceRef);
        if (cor && cor.stage !== 'Closed') {
          cor.stage = 'Closed';
        }
      }
      if (wfDef.notifyOnComplete !== false) {
        state.notifications.unshift({
          id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          category: 'Workflow Tasks',
          priority: exec.priority,
          senderEn: actorUser.nameEn,
          senderAm: actorUser.nameAm,
          subjectEn: `Workflow Completed: ${exec.sourceRef} (${wfDef.code})`,
          subjectAm: `የሥራ ፍሰት ተጠናቋል፡ ${exec.sourceRef} (${wfDef.code})`,
          messageEn: `${wfDef.nameEn} finished for "${exec.subjectEn}".`,
          messageAm: `${wfDef.nameAm} ለ«${exec.subjectAm}» ተጠናቋል።`,
          timestampIso: now,
          targetModule: 'workflows',
          targetSubItem: 'executions',
          targetRef: exec.instanceRef,
          read: false,
          dismissed: false,
          emailDeliveryStatus: 'Delivered',
        });
      }
    }
    exec.updatedAtIso = now;
    return;
  }

  // Automatic gateway / pass-through nodes
  if (
    node.type === 'start' ||
    node.type === 'notification' ||
    node.type === 'sla_timer' ||
    node.type === 'parallel' ||
    node.type === 'decision'
  ) {
    const outgoing = wfDef.edges.filter((e) => e.sourceId === node.id);
    let chosenEdges: VisualWorkflowEdge[] = [];
    let autoOutcome: VisualWorkflowStepOutcome = 'auto';
    let autoComment = '';

    if (node.type === 'notification') {
      state.notifications.unshift({
        id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        category: exec.sourceType === 'Correspondence' ? 'Incoming Correspondence' : 'Workflow Tasks',
        priority: exec.priority,
        senderEn: 'Workflow Engine',
        senderAm: 'የፍሰት ሞተር',
        subjectEn: `[${wfDef.code}] ${node.labelEn} — ${exec.sourceRef}`,
        subjectAm: `[${wfDef.code}] ${node.labelAm || node.labelEn} — ${exec.sourceRef}`,
        messageEn: node.config?.notificationTemplateEn || exec.subjectEn,
        messageAm: exec.subjectAm || exec.subjectEn,
        timestampIso: now,
        targetModule: 'workflows',
        targetSubItem: 'executions',
        targetRef: exec.instanceRef,
        read: false,
        dismissed: false,
        emailDeliveryStatus: node.config?.notifyChannels?.includes('email') ? 'Delivered' : 'Skipped',
      });
      autoComment = `Automated alert dispatched (${(node.config?.notifyChannels || ['in_app']).join(', ')}).`;
      chosenEdges = outgoing.slice(0, 1);
    } else if (node.type === 'sla_timer') {
      const dueStr = `${node.config?.slaDurationValue || wfDef.defaultSlaHours} ${node.config?.slaDurationUnit || 'hours'}`;
      autoComment = `SLA timer armed: ${dueStr} (${node.config?.escalationAction || 'escalate'} on breach).`;
      chosenEdges = outgoing.filter((e) => e.branchType !== 'escalate').slice(0, 1);
      if (chosenEdges.length === 0) chosenEdges = outgoing.slice(0, 1);
    } else if (node.type === 'parallel') {
      chosenEdges = outgoing;
      autoComment = `Spawned ${chosenEdges.length} parallel branch(es) simultaneously.`;
    } else if (node.type === 'decision') {
      const matched = outgoing.find((e) => matchesEdgeCondition(e, exec, lastOutcome));
      if (matched) {
        chosenEdges = [matched];
        autoOutcome = matched.branchType === 'yes' ? 'yes' : matched.branchType === 'no' ? 'no' : 'auto';
        autoComment = `Auto-evaluated condition: ${matched.condition?.field} ${matched.condition?.operator} "${matched.condition?.value}" → ${matched.labelEn}.`;
      } else {
        const fallbackEdge =
          outgoing.find((e) => e.branchType === 'no' || e.branchType === 'default') || outgoing[0];
        if (fallbackEdge) {
          chosenEdges = [fallbackEdge];
          autoOutcome = fallbackEdge.branchType === 'no' ? 'no' : 'auto';
          autoComment = `Default branch selected → ${fallbackEdge.labelEn}.`;
        }
      }
    } else {
      chosenEdges = outgoing;
      autoComment = 'Workflow initiated.';
    }

    exec.steps.push({
      id: `vstep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nodeId: node.id,
      nodeType: node.type,
      nodeLabelEn: node.labelEn,
      nodeLabelAm: node.labelAm,
      status: 'Completed',
      enteredAtIso: now,
      completedAtIso: now,
      outcome: autoOutcome,
      comment: autoComment,
      actorNameEn: node.type === 'start' ? actorUser.nameEn : 'Workflow Engine',
    });
    if (!exec.completedNodeIds.includes(node.id)) {
      exec.completedNodeIds.push(node.id);
    }
    exec.currentNodeIds = exec.currentNodeIds.filter((id) => id !== node.id);

    for (const edge of chosenEdges) {
      enterVisualWorkflowNode(state, wfDef, exec, edge.targetId, actorUser, depth + 1, overrideUserId, overrideDeptId, autoOutcome);
    }
    exec.updatedAtIso = now;
    return;
  }

  // Interactive task node: create real WorkflowTask + active execution step
  const { user: assignee, deptId, deptNameEn } = resolveVisualNodeAssignee(
    state,
    node,
    overrideUserId,
    overrideDeptId
  );
  const dueAtIso = computeVisualNodeDueIso(node, wfDef.defaultSlaHours || 24);
  const taskId = `wf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const linkedTask: WorkflowTask = {
    id: taskId,
    titleEn: `[${node.labelEn}] ${exec.sourceRef}: ${exec.subjectEn}`,
    titleAm: `[${node.labelAm || node.labelEn}] ${exec.sourceRef}፡ ${exec.subjectAm || exec.subjectEn}`,
    sourceType: exec.sourceType,
    sourceRef: exec.sourceRef,
    requesterEn: actorUser.nameEn,
    requesterAm: actorUser.nameAm,
    assigneeId: assignee.id,
    assigneeEn: assignee.nameEn,
    assigneeAm: assignee.nameAm,
    status: 'Pending',
    priority: exec.priority,
    slaDueIso: dueAtIso,
    createdAtIso: now,
    sopTriggered: true,
    routingRuleEn: `${wfDef.code} v${wfDef.version} · ${node.labelEn}`,
    routingRuleAm: `${wfDef.code} v${wfDef.version} · ${node.labelAm || node.labelEn}`,
    slaPeriodValue: node.config?.slaDurationValue || wfDef.defaultSlaHours || 24,
    slaPeriodUnit: (node.config?.slaDurationUnit || 'hours') as SlaPeriodUnit,
    slaAutoAction: (node.config?.escalationAction || 'escalate') as SlaTriggerAction,
    slaEscalateToUserId: node.config?.escalationUserId || 'usr-1',
    visualExecutionId: exec.id,
    visualNodeId: node.id,
  };
  linkedTask.history = buildInitialWorkflowHistory(linkedTask);
  state.workflows.unshift(linkedTask);

  if (node.config?.notifyOnEnter !== false) {
    state.notifications.unshift({
      id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      category: exec.sourceType === 'Correspondence' ? 'Incoming Correspondence' : 'Workflow Tasks',
      priority: exec.priority,
      senderEn: actorUser.nameEn,
      senderAm: actorUser.nameAm,
      subjectEn: `Action Required (${node.labelEn}): ${exec.sourceRef}`,
      subjectAm: `ተግባር ያስፈልጋል (${node.labelAm || node.labelEn})፡ ${exec.sourceRef}`,
      messageEn: `${exec.subjectEn} — assigned to ${assignee.nameEn}${deptNameEn ? ` (${deptNameEn})` : ''}.`,
      messageAm: `${exec.subjectAm || exec.subjectEn} — ለ${assignee.nameAm} ተመድቧል።`,
      timestampIso: now,
      targetModule: 'workflows',
      targetSubItem: 'executions',
      targetRef: exec.instanceRef,
      read: false,
      dismissed: false,
      emailDeliveryStatus: node.config?.notifyChannels?.includes('email') ? 'Delivered' : 'Skipped',
    });
  }

  exec.steps.push({
    id: `vstep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    nodeId: node.id,
    nodeType: node.type,
    nodeLabelEn: node.labelEn,
    nodeLabelAm: node.labelAm,
    status: 'Active',
    assignedUserId: assignee.id,
    assignedUserNameEn: assignee.nameEn,
    assignedUserNameAm: assignee.nameAm,
    assignedDepartmentId: deptId,
    assignedDepartmentNameEn: deptNameEn,
    linkedTaskId: taskId,
    enteredAtIso: now,
    dueAtIso,
  });

  if (!exec.currentNodeIds.includes(node.id)) {
    exec.currentNodeIds.push(node.id);
  }
  if (deptNameEn) {
    exec.departmentNameEn = deptNameEn;
  }
  exec.updatedAtIso = now;
}

function startVisualWorkflowExecution(
  state: DmsState,
  wfDef: VisualWorkflowDefinition,
  actorUser: UserAccount,
  params: {
    sourceType: 'Correspondence' | 'Document' | 'SOP';
    sourceId: string;
    sourceRef: string;
    subjectEn: string;
    subjectAm: string;
    documentType?: string;
    direction?: 'Incoming' | 'Outgoing' | 'Internal';
    priority: 'Urgent' | 'High' | 'Normal';
    classification: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
    departmentNameEn?: string;
  }
): VisualWorkflowExecution {
  if (!state.visualWorkflowExecutions) {
    state.visualWorkflowExecutions = [];
  }
  const now = new Date().toISOString();
  const seq = String(state.visualWorkflowExecutions.length + 1).padStart(3, '0');
  const exec: VisualWorkflowExecution = {
    id: `vexec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    instanceRef: `RUN-2026-${seq}`,
    workflowId: wfDef.id,
    workflowCode: wfDef.code,
    workflowNameEn: wfDef.nameEn,
    workflowNameAm: wfDef.nameAm,
    workflowVersion: wfDef.version,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    sourceRef: params.sourceRef,
    subjectEn: params.subjectEn,
    subjectAm: params.subjectAm || params.subjectEn,
    documentType: params.documentType,
    direction: params.direction,
    priority: params.priority,
    classification: params.classification,
    departmentNameEn: params.departmentNameEn,
    status: 'Running',
    currentNodeIds: [],
    completedNodeIds: [],
    steps: [],
    startedByNameEn: actorUser.nameEn,
    startedAtIso: now,
    updatedAtIso: now,
  };

  const startNode = wfDef.nodes.find((n) => n.type === 'start') || wfDef.nodes[0];
  state.visualWorkflowExecutions.unshift(exec);
  if (startNode) {
    enterVisualWorkflowNode(state, wfDef, exec, startNode.id, actorUser, 0);
  }
  return exec;
}

function advanceVisualWorkflowExecution(
  state: DmsState,
  exec: VisualWorkflowExecution,
  nodeId: string,
  outcome: VisualWorkflowStepOutcome,
  actorUser: UserAccount,
  comment?: string,
  overrideUserId?: string,
  overrideDeptId?: string
): { ok: boolean; error?: string } {
  const wfDef = (state.visualWorkflows || []).find((w) => w.id === exec.workflowId);
  if (!wfDef) return { ok: false, error: 'Workflow definition not found.' };
  if (exec.status !== 'Running') return { ok: false, error: 'Workflow execution is no longer running.' };
  if (!exec.currentNodeIds.includes(nodeId)) {
    return { ok: false, error: 'Selected step is not currently active.' };
  }

  const now = new Date().toISOString();
  const activeStep = [...exec.steps].reverse().find((s) => s.nodeId === nodeId && s.status === 'Active');
  if (activeStep) {
    activeStep.status = outcome === 'rejected' ? 'Rejected' : 'Completed';
    activeStep.completedAtIso = now;
    activeStep.outcome = outcome;
    activeStep.comment = comment?.trim() || undefined;
    activeStep.actorNameEn = actorUser.nameEn;

    if (activeStep.linkedTaskId) {
      const linkedTask = state.workflows.find((w) => w.id === activeStep.linkedTaskId);
      if (linkedTask && linkedTask.status === 'Pending') {
        linkedTask.status = outcome === 'rejected' ? 'Rejected' : 'Approved';
        linkedTask.updatedAtIso = now;
      }
    }
  }

  exec.currentNodeIds = exec.currentNodeIds.filter((id) => id !== nodeId);
  if (outcome !== 'rejected' && !exec.completedNodeIds.includes(nodeId)) {
    exec.completedNodeIds.push(nodeId);
  }

  const outgoing = wfDef.edges.filter((e) => e.sourceId === nodeId);
  let selectedEdges: VisualWorkflowEdge[] = [];

  if (outcome === 'rejected' || outcome === 'resubmit') {
    const rejEdge = outgoing.find((e) => e.branchType === 'rejected' || e.branchType === 'resubmit');
    if (rejEdge) {
      selectedEdges = [rejEdge];
    } else if (exec.currentNodeIds.length === 0) {
      exec.status = 'Rejected';
      exec.completedAtIso = now;
      exec.updatedAtIso = now;
      return { ok: true };
    }
  } else if (outcome === 'approved') {
    const appEdge = outgoing.find((e) => e.branchType === 'approved' || e.branchType === 'yes' || e.branchType === 'default');
    selectedEdges = appEdge ? [appEdge] : outgoing.filter((e) => e.branchType !== 'rejected').slice(0, 1);
  } else if (outcome === 'yes' || outcome === 'no') {
    const branchEdge = outgoing.find((e) => e.branchType === outcome) || outgoing[0];
    if (branchEdge) selectedEdges = [branchEdge];
  } else {
    selectedEdges = outgoing.filter((e) => e.branchType !== 'rejected' && e.branchType !== 'resubmit');
    if (selectedEdges.length === 0 && outgoing.length > 0) {
      selectedEdges = [outgoing[0]];
    }
  }

  for (const edge of selectedEdges) {
    enterVisualWorkflowNode(state, wfDef, exec, edge.targetId, actorUser, 0, overrideUserId, overrideDeptId, outcome);
  }

  if (exec.currentNodeIds.length === 0 && exec.status === 'Running') {
    exec.status = 'Completed';
    exec.completedAtIso = now;
  }
  exec.updatedAtIso = now;
  return { ok: true };
}

function ensureStore(): DmsState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial = structuredClone(SEED_DMS_STATE);
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DmsState>;
    const migrated = migrateState(parsed);
    fs.writeFileSync(STORE_PATH, JSON.stringify(migrated, null, 2), 'utf-8');
    return migrated;
  } catch {
    const fallback = structuredClone(SEED_DMS_STATE);
    fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

function saveStore(state: DmsState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

function appendAudit(
  state: DmsState,
  params: {
    actorNameEn: string;
    actorNameAm: string;
    actorRole: RoleId;
    organizationalUnit?: string;
    module?: string;
    activityCategory?: AuditActivityCategory;
    action: string;
    targetType: string;
    targetRef: string;
    detailsEn: string;
    detailsAm: string;
    beforeState?: string;
    afterState?: string;
  }
): void {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestampIso: new Date().toISOString(),
    actorNameEn: params.actorNameEn,
    actorNameAm: params.actorNameAm,
    actorRole: params.actorRole,
    organizationalUnit: params.organizationalUnit || 'OU=Executive,OU=MIDG,DC=midg,DC=gov,DC=et',
    module: params.module || params.targetType,
    activityCategory: params.activityCategory || 'Administrative Operations',
    action: params.action,
    targetType: params.targetType,
    targetRef: params.targetRef,
    detailsEn: params.detailsEn,
    detailsAm: params.detailsAm,
    ipAddress: '10.240.12.104',
    beforeState: params.beforeState,
    afterState: params.afterState,
  };
  state.auditLogs.unshift(entry);
}

function incrementMinorVersion(ver: string): string {
  const match = ver.match(/v?(\d+)\.(\d+)/);
  if (!match) return 'v1.1';
  const major = Number(match[1]);
  const minor = Number(match[2]) + 1;
  return `v${major}.${minor}`;
}

function sanitizeStateForUser(rawState: DmsState, viewerUserId?: string): DmsState {
  const safeUsers = rawState.users.map((u) => {
    const { passwordHash, ...rest } = u;
    return {
      ...rest,
      hasLocalPassword: Boolean(passwordHash),
    };
  });
  if (!viewerUserId) {
    return {
      ...rawState,
      users: safeUsers,
    };
  }
  return {
    ...rawState,
    users: safeUsers,
    documents: rawState.documents.map((doc) => ({
      ...doc,
      annotations: (doc.annotations || []).filter(
        (ann) => ann.visibility !== 'private' || ann.authorId === viewerUserId
      ),
    })),
    savedDocumentFilters: (rawState.savedDocumentFilters || []).filter(
      (flt) => flt.isShared || flt.ownerId === viewerUserId
    ),
  };
}

function getActorContext(state: DmsState, payload: Record<string, unknown>) {
  const matchedById = payload.actorId
    ? state.users.find((u) => u.id === String(payload.actorId))
    : undefined;
  const requestedRole =
    typeof payload.actorRole === 'string' && payload.actorRole.trim()
      ? (payload.actorRole.trim() as RoleId)
      : matchedById?.roleId;
  const leastPrivilegeRole =
    state.rbacMatrix.find((r) => r.roleId === 'auditor') ||
    state.rbacMatrix.find((r) => r.roleId === 'staff_officer') ||
    state.rbacMatrix[state.rbacMatrix.length - 1];
  const matchedRole = requestedRole
    ? state.rbacMatrix.find((r) => r.roleId === requestedRole)
    : undefined;
  const rolePerms = matchedRole || leastPrivilegeRole;
  const roleId = rolePerms.roleId;
  const actorUser =
    matchedById ||
    state.users.find((u) => u.roleId === roleId) ||
    state.users[0];
  return { actorUser, rolePerms, roleId };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  let state = ensureStore();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/dms' });

  interface DmsWsClient {
    ws: WebSocket;
    userId?: string;
    nameEn?: string;
    nameAm?: string;
    docId?: string;
  }

  const wsClients = new Set<DmsWsClient>();

  const getPresenceSnapshot = () => {
    const byDoc: Record<string, string[]> = {};
    for (const c of wsClients) {
      if (c.ws.readyState === WebSocket.OPEN && c.docId && c.userId) {
        if (!byDoc[c.docId]) byDoc[c.docId] = [];
        if (!byDoc[c.docId].includes(c.userId)) {
          byDoc[c.docId].push(c.userId);
        }
      }
    }
    return byDoc;
  };

  const broadcastPresence = () => {
    const presence = getPresenceSnapshot();
    const msg = JSON.stringify({ type: 'presence:sync', presence });
    for (const c of wsClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  };

  const broadcastStateUpdate = (reason: string, docId?: string) => {
    const presence = getPresenceSnapshot();
    for (const c of wsClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        const payloadState = sanitizeStateForUser(state, c.userId);
        c.ws.send(
          JSON.stringify({
            type: 'dms:state_updated',
            reason,
            docId,
            presence,
            state: payloadState,
          })
        );
      }
    }
  };

  wss.on('connection', (ws) => {
    const client: DmsWsClient = { ws };
    wsClients.add(client);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          userId?: string;
          nameEn?: string;
          nameAm?: string;
          docId?: string;
          documentId?: string;
        };
        if (msg.type === 'identify' || msg.type === 'join_document') {
          if (msg.userId) client.userId = msg.userId;
          if (msg.nameEn) client.nameEn = msg.nameEn;
          if (msg.nameAm) client.nameAm = msg.nameAm;
          if (msg.type === 'join_document') {
            client.docId = msg.docId || msg.documentId || undefined;
          }
          broadcastPresence();
        } else if (msg.type === 'leave_document') {
          client.docId = undefined;
          broadcastPresence();
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      wsClients.delete(client);
      broadcastPresence();
    });

    ws.send(JSON.stringify({ type: 'presence:sync', presence: getPresenceSnapshot() }));
  });

  const canConfigureSystem = (rolePerms: RolePermissionMatrix, roleId: string) =>
    Boolean(
      roleId === 'super_admin' ||
        rolePerms.permissions.adminConfigure ||
        rolePerms.moduleMatrix.systemAdministration.manage
    );

  const canManageUsers = (rolePerms: RolePermissionMatrix, roleId: string) =>
    Boolean(
      roleId === 'super_admin' ||
        rolePerms.moduleMatrix.userManagement.manage ||
        rolePerms.permissions.adminConfigure
    );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timeEat: formatDualDate(new Date().toISOString(), { includeTime: true }) });
  });

  app.get('/api/state', (req, res) => {
    const viewerUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
    res.json(sanitizeStateForUser(state, viewerUserId));
  });

  app.post('/api/reset', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to reset system data.' });
    }
    state = structuredClone(SEED_DMS_STATE);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'SYSTEM_STATE_RESET',
      targetType: 'SystemState',
      targetRef: 'SEED_DMS_STATE',
      detailsEn: 'Reset DMS dataset to baseline seed state.',
      detailsAm: 'የDMS መረጃ ወደ መጀመሪያው ነባሪ ሁኔታ ተመልሷል።',
    });
    saveStore(state);
    broadcastStateUpdate('reset');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Announcements CRUD
  app.post('/api/announcements', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canPublish =
      canConfigureSystem(rolePerms, roleId) ||
      rolePerms.moduleMatrix.documentManagement.create ||
      roleId === 'director_general' ||
      roleId === 'department_head';
    if (!canPublish) {
      return res.status(403).json({ error: 'Permission required to publish official announcements.' });
    }
    const titleEn = String(body.titleEn || '').trim();
    const bodyEn = String(body.bodyEn || '').trim();
    if (!titleEn || !bodyEn) {
      return res.status(400).json({ error: 'Announcement title and body are required.' });
    }
    const now = new Date().toISOString();
    const ann = {
      id: `ann-${Date.now()}`,
      titleEn,
      titleAm: String(body.titleAm || titleEn).trim(),
      bodyEn,
      bodyAm: String(body.bodyAm || bodyEn).trim(),
      publishedAtIso: now,
      departmentEn: String(body.departmentEn || actorUser.departmentEn),
      departmentAm: String(body.departmentAm || actorUser.departmentAm),
    };
    state.announcements.unshift(ann);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Dashboard & Announcements',
      activityCategory: 'Administrative Operations',
      action: 'ANNOUNCEMENT_CREATED',
      targetType: 'Announcement',
      targetRef: ann.titleEn,
      detailsEn: `Published announcement "${ann.titleEn}"`,
      detailsAm: `"${ann.titleAm}" ማስታወቂያ ታትሟል`,
    });
    saveStore(state);
    broadcastStateUpdate('announcement:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/announcements/:id', (req, res) => {
    const ann = state.announcements.find((a) => a.id === req.params.id);
    if (!ann) return res.status(404).json({ error: 'Announcement not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canEdit =
      canConfigureSystem(rolePerms, roleId) ||
      rolePerms.moduleMatrix.documentManagement.edit ||
      roleId === 'director_general' ||
      roleId === 'department_head';
    if (!canEdit) {
      return res.status(403).json({ error: 'Permission required to update announcements.' });
    }
    if (typeof body.titleEn === 'string' && body.titleEn.trim()) ann.titleEn = body.titleEn.trim();
    if (typeof body.titleAm === 'string' && body.titleAm.trim()) ann.titleAm = body.titleAm.trim();
    if (typeof body.bodyEn === 'string' && body.bodyEn.trim()) ann.bodyEn = body.bodyEn.trim();
    if (typeof body.bodyAm === 'string' && body.bodyAm.trim()) ann.bodyAm = body.bodyAm.trim();
    if (typeof body.departmentEn === 'string' && body.departmentEn.trim()) ann.departmentEn = body.departmentEn.trim();
    if (typeof body.departmentAm === 'string' && body.departmentAm.trim()) ann.departmentAm = body.departmentAm.trim();
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Dashboard & Announcements',
      activityCategory: 'Administrative Operations',
      action: 'ANNOUNCEMENT_UPDATED',
      targetType: 'Announcement',
      targetRef: ann.titleEn,
      detailsEn: `Updated announcement "${ann.titleEn}"`,
      detailsAm: `"${ann.titleAm}" ማስታወቂያ ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('announcement:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/announcements/:id', (req, res) => {
    const ann = state.announcements.find((a) => a.id === req.params.id);
    if (!ann) return res.status(404).json({ error: 'Announcement not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    const canDel =
      canConfigureSystem(rolePerms, roleId) ||
      rolePerms.moduleMatrix.documentManagement.delete ||
      roleId === 'director_general';
    if (!canDel) {
      return res.status(403).json({ error: 'Permission required to delete announcements.' });
    }
    state.announcements = state.announcements.filter((a) => a.id !== req.params.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Dashboard & Announcements',
      activityCategory: 'Administrative Operations',
      action: 'ANNOUNCEMENT_DELETED',
      targetType: 'Announcement',
      targetRef: ann.titleEn,
      detailsEn: `Deleted announcement "${ann.titleEn}"`,
      detailsAm: `"${ann.titleAm}" ማስታወቂያ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('announcement:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.get('/api/calendar/convert', (req, res) => {
    const ecParam = typeof req.query.ec === 'string' ? req.query.ec : undefined;
    const gcParam = typeof req.query.gc === 'string' ? req.query.gc : undefined;
    if (ecParam) {
      const [y, m, d] = ecParam.split('-').map(Number);
      if (y && m && d) {
        const gc = ethiopianToGregorian(y, m, d);
        const iso = new Date(Date.UTC(gc.year, gc.month - 1, gc.day, 6, 0, 0)).toISOString();
        return res.json({
          ethiopian: { year: y, month: m, day: d },
          gregorian: gc,
          fiscalYear: getEthiopianFiscalYear(iso),
          dualLabel: formatDualDate(iso),
        });
      }
    }
    if (gcParam) {
      const [y, m, d] = gcParam.split('-').map(Number);
      if (y && m && d) {
        const ec = gregorianToEthiopian(y, m, d);
        const iso = new Date(Date.UTC(y, m - 1, d, 6, 0, 0)).toISOString();
        return res.json({
          ethiopian: ec,
          gregorian: { year: y, month: m, day: d },
          fiscalYear: getEthiopianFiscalYear(iso),
          dualLabel: formatDualDate(iso),
        });
      }
    }
    return res.status(400).json({ error: 'Provide ?ec=YYYY-MM-DD or ?gc=YYYY-MM-DD' });
  });

  // Documents & Document Version History
  app.post('/api/documents', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.documentManagement.create &&
      !rolePerms.permissions.documentsWrite &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Active role lacks permission to create documents.' });
    }
    const rawFolder = typeof body.folderPath === 'string' && body.folderPath.trim()
      ? body.folderPath.trim()
      : '/Executive Directives/EFY 2019';
    if (rawFolder.includes('..') || rawFolder.includes('\\') || !rawFolder.startsWith('/')) {
      return res.status(400).json({ error: 'Folder path must start with "/" and cannot contain path traversal segments ("..").' });
    }
    const pdfDataUrl =
      typeof body.pdfDataUrl === 'string' &&
      body.pdfDataUrl.startsWith('data:application/pdf;base64,') &&
      body.pdfDataUrl.length <= 12 * 1024 * 1024
        ? body.pdfDataUrl
        : undefined;
    const pdfFileName =
      typeof body.pdfFileName === 'string' && body.pdfFileName.trim()
        ? path.basename(body.pdfFileName.trim()).slice(0, 180)
        : undefined;

    const now = new Date().toISOString();
    const uidSuffix = crypto.randomBytes(3).toString('hex');
    const docId = `doc-${Date.now()}-${uidSuffix}`;
    const prefix = state.settings.repository?.docRefPrefix || 'DOC-2019';
    const refNumber = `${prefix}-${String(state.documents.length + 1).padStart(3, '0')}`;
    const doc = {
      id: docId,
      refNumber,
      trackingCode: `QR-MIDG-2019-${refNumber}`,
      titleEn: String(body.titleEn || 'Untitled Document'),
      titleAm: String(body.titleAm || body.titleEn || 'ርዕስ አልባ ሰነድ'),
      summaryEn: String(body.summaryEn || ''),
      summaryAm: String(body.summaryAm || ''),
      bodyEn: String(body.bodyEn || ''),
      bodyAm: String(body.bodyAm || ''),
      category: (body.category || 'Memo') as DocumentRecord['category'],
      classification: (body.classification || state.settings.repository?.defaultClassification || 'Internal') as DocumentRecord['classification'],
      ownerId: String(body.ownerId || actorUser.id),
      ownerNameEn: String(body.ownerNameEn || actorUser.nameEn),
      ownerNameAm: String(body.ownerNameAm || actorUser.nameAm),
      departmentEn: String(body.departmentEn || actorUser.departmentEn),
      departmentAm: String(body.departmentAm || actorUser.departmentAm),
      version: 'v1.0',
      status: 'Active' as const,
      starred: Boolean(body.starred),
      sharedWithMe: false,
      isTemplate: Boolean(body.isTemplate),
      linkedSopId: body.linkedSopId ? String(body.linkedSopId) : undefined,
      legalHold: Boolean(body.legalHold),
      retentionYears: Number(body.retentionYears || state.settings.defaultRetentionYears),
      createdAtIso: now,
      updatedAtIso: now,
      sizeBytes: Number(body.sizeBytes || 256000),
      mimeType: String(body.mimeType || 'application/pdf'),
      folderPath: rawFolder,
      pdfDataUrl,
      pdfFileName,
      shortcutFolders: [],
      ocrExtractedText: typeof body.ocrExtractedText === 'string' ? body.ocrExtractedText : undefined,
      ocrLanguage: typeof body.ocrLanguage === 'string' ? body.ocrLanguage : undefined,
      ocrSourceFileName: typeof body.ocrSourceFileName === 'string' ? body.ocrSourceFileName : undefined,
      ocrProcessedAtIso: body.ocrExtractedText ? now : undefined,
      physicalCustody: {
        locationEn: 'Central Sovereign Vault · Intake Tray',
        locationAm: 'ማዕከላዊ መዝገብ ቤት · መቀበያ',
        custodianEn: String(body.ownerNameEn || actorUser.nameEn),
        custodianAm: String(body.ownerNameAm || actorUser.nameAm),
        status: 'In Vault' as const,
        lastScannedAtIso: now,
        lastScannedByEn: String(body.ownerNameEn || actorUser.nameEn),
        lastScannedByAm: String(body.ownerNameAm || actorUser.nameAm),
      },
      signatures: [],
      shares: [],
      linkShare: {
        accessMode: 'Restricted' as const,
        linkPermission: 'Viewer' as const,
        linkToken: `midg-lnk-${docId}`,
        allowDownload: true,
      },
      annotations: [],
    };
    state.documents.unshift(doc);
    state.documentVersions.unshift({
      id: `ver-${Date.now()}-${uidSuffix}`,
      documentId: docId,
      versionNumber: 'v1.0',
      versionLabelEn: 'Initial Release',
      versionLabelAm: 'የመጀመሪያ እትም',
      documentNameEn: doc.titleEn,
      documentNameAm: doc.titleAm,
      fileType: doc.mimeType.includes('pdf') ? 'PDF' : 'DOCX',
      modifiedByEn: doc.ownerNameEn,
      modifiedByAm: doc.ownerNameAm,
      modifiedAtIso: now,
      changeSummaryEn: 'Initial document creation in MesobDMS.',
      changeSummaryAm: 'የሰነዱ የመጀመሪያ እትም በስርዓቱ ውስጥ ተፈጥሯል።',
      sizeBytes: doc.sizeBytes,
      status: 'Current',
      bodyEn: doc.bodyEn,
      bodyAm: doc.bodyAm,
      checksum: `sha256:${Math.random().toString(16).slice(2, 12)}`,
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_CREATED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Created document "${doc.titleEn}" (v1.0)`,
      detailsAm: `"${doc.titleAm}" ሰነድ (v1.0) ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('document:created', docId);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  // AI OCR Text Extraction via @google/genai
  app.post('/api/documents/ocr', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!state.settings.repository?.enableOcr) {
      return res.status(403).json({ error: 'AI OCR indexing is currently disabled in Enterprise Settings.' });
    }
    if (!rolePerms.moduleMatrix.documentManagement.create && !rolePerms.moduleMatrix.documentManagement.edit) {
      return res.status(403).json({ error: 'Active role lacks permission to create or scan documents.' });
    }

    const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Please upload a valid PNG, JPEG, WEBP, or GIF image for OCR extraction.' });
    }
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    if (base64Data.length > 12_000_000) {
      return res.status(413).json({ error: 'Uploaded scan image exceeds 8 MB limit.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY in Settings -> Secrets to run AI OCR extraction.',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text:
                'Perform high-accuracy Optical Character Recognition (OCR) on this scanned physical record image. ' +
                'Preserve Amharic/Ge’ez script (Ethiopic Unicode) and English text faithfully, including reference numbers, dates, and headings. ' +
                'Return structured JSON with the verbatim extracted text, detected primary language, bilingual document titles, and concise bilingual summaries.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              extractedText: { type: Type.STRING, description: 'Full verbatim OCR text extracted from the image.' },
              detectedLanguage: { type: Type.STRING, description: 'Detected language(s), e.g., Amharic, English, or Bilingual (Amharic & English).' },
              titleEn: { type: Type.STRING, description: 'Concise English title derived from the scanned record.' },
              titleAm: { type: Type.STRING, description: 'Concise Amharic title derived from the scanned record.' },
              summaryEn: { type: Type.STRING, description: '1-2 sentence English summary.' },
              summaryAm: { type: Type.STRING, description: '1-2 sentence Amharic summary.' },
              bodyEn: { type: Type.STRING, description: 'English portion or translation of extracted record text.' },
              bodyAm: { type: Type.STRING, description: 'Amharic portion or transcription of extracted record text.' },
            },
            required: ['extractedText', 'detectedLanguage', 'titleEn', 'titleAm', 'summaryEn', 'summaryAm'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        extractedText?: string;
        detectedLanguage?: string;
        titleEn?: string;
        titleAm?: string;
        summaryEn?: string;
        summaryAm?: string;
        bodyEn?: string;
        bodyAm?: string;
      };

      const extractedText = String(parsed.extractedText || '').trim();
      const saveAsDocument = Boolean(body.saveAsDocument);
      const targetDocId = typeof body.targetDocId === 'string' ? body.targetDocId : undefined;
      const sourceFileName = String(body.fileName || 'scanned_record.png');
      const now = new Date().toISOString();

      let createdOrUpdatedDocId: string | undefined;

      if (targetDocId) {
        const targetDoc = state.documents.find((d) => d.id === targetDocId);
        if (!targetDoc) return res.status(404).json({ error: 'Target document not found' });
        const level = resolveEffectiveDocPermission(targetDoc, actorUser, rolePerms, state);
        if (!canEditDoc(level)) {
          return res.status(403).json({ error: 'You do not have Editor permission to attach OCR text to this document.' });
        }
        targetDoc.ocrExtractedText = extractedText;
        targetDoc.ocrLanguage = parsed.detectedLanguage || 'Bilingual';
        targetDoc.ocrSourceFileName = sourceFileName;
        targetDoc.ocrProcessedAtIso = now;
        targetDoc.updatedAtIso = now;
        createdOrUpdatedDocId = targetDoc.id;

        appendAudit(state, {
          actorNameEn: actorUser.nameEn,
          actorNameAm: actorUser.nameAm,
          actorRole: roleId,
          organizationalUnit: actorUser.organizationalUnit,
          module: 'Document Management',
          activityCategory: 'Document Access & Modification',
          action: 'DOCUMENT_OCR_ATTACHED',
          targetType: 'Document',
          targetRef: targetDoc.refNumber,
          detailsEn: `Extracted ${extractedText.length} OCR characters from "${sourceFileName}" (${targetDoc.ocrLanguage})`,
          detailsAm: `ከ"${sourceFileName}" በAI OCR ${extractedText.length} ፊደላት ተነብበው ተያይዘዋል`,
        });
        saveStore(state);
        broadcastStateUpdate('document:ocr_updated', targetDoc.id);
      } else if (saveAsDocument) {
        const docId = `doc-${Date.now()}`;
        const refNumber = `DOC-2019-${String(state.documents.length + 1).padStart(3, '0')}`;
        const newDoc = {
          id: docId,
          refNumber,
          trackingCode: `QR-MIDG-2019-${refNumber}`,
          titleEn: String(parsed.titleEn || `Scanned Record (${sourceFileName})`),
          titleAm: String(parsed.titleAm || `የተቃኘ ሰነድ (${sourceFileName})`),
          summaryEn: String(parsed.summaryEn || extractedText.slice(0, 140)),
          summaryAm: String(parsed.summaryAm || extractedText.slice(0, 140)),
          bodyEn: String(parsed.bodyEn || extractedText),
          bodyAm: String(parsed.bodyAm || extractedText),
          category: 'Directive' as const,
          classification: (body.classification as 'Public' | 'Internal' | 'Confidential' | 'Restricted') || 'Internal',
          ownerId: actorUser.id,
          ownerNameEn: actorUser.nameEn,
          ownerNameAm: actorUser.nameAm,
          departmentEn: actorUser.departmentEn,
          departmentAm: actorUser.departmentAm,
          version: 'v1.0',
          status: 'Active' as const,
          starred: false,
          sharedWithMe: false,
          isTemplate: false,
          legalHold: false,
          retentionYears: state.settings.defaultRetentionYears,
          createdAtIso: now,
          updatedAtIso: now,
          sizeBytes: Math.round((base64Data.length * 3) / 4),
          mimeType: 'application/pdf',
          folderPath: '/Scanned Physical Records/OCR Intake',
          shortcutFolders: [],
          ocrExtractedText: extractedText,
          ocrLanguage: parsed.detectedLanguage || 'Bilingual',
          ocrSourceFileName: sourceFileName,
          ocrProcessedAtIso: now,
          physicalCustody: {
            locationEn: 'OCR Intake Tray · Central Registry',
            locationAm: 'የOCR መቀበያ · ማዕከላዊ መዝገብ',
            custodianEn: actorUser.nameEn,
            custodianAm: actorUser.nameAm,
            status: 'In Vault' as const,
            lastScannedAtIso: now,
            lastScannedByEn: actorUser.nameEn,
            lastScannedByAm: actorUser.nameAm,
          },
          signatures: [],
          shares: [],
          linkShare: {
            accessMode: 'Restricted' as const,
            linkPermission: 'Viewer' as const,
            linkToken: `midg-lnk-${docId}`,
            allowDownload: true,
          },
          annotations: [],
        };
        state.documents.unshift(newDoc);
        state.documentVersions.unshift({
          id: `ver-${Date.now()}`,
          documentId: docId,
          versionNumber: 'v1.0',
          versionLabelEn: 'AI OCR Digitized Record',
          versionLabelAm: 'በAI OCR የተቀየረ ሰነድ',
          documentNameEn: newDoc.titleEn,
          documentNameAm: newDoc.titleAm,
          fileType: 'PDF',
          modifiedByEn: actorUser.nameEn,
          modifiedByAm: actorUser.nameAm,
          modifiedAtIso: now,
          changeSummaryEn: `Digitized scanned image "${sourceFileName}" using AI OCR text extraction.`,
          changeSummaryAm: `"${sourceFileName}" የተቃኘ ምስል በAI OCR ወደ ጽሑፍ ተቀይሯል።`,
          sizeBytes: newDoc.sizeBytes,
          status: 'Current',
          bodyEn: newDoc.bodyEn,
          bodyAm: newDoc.bodyAm,
          checksum: `sha256:${crypto.createHash('sha256').update(extractedText).digest('hex').slice(0, 12)}`,
        });
        createdOrUpdatedDocId = docId;

        appendAudit(state, {
          actorNameEn: actorUser.nameEn,
          actorNameAm: actorUser.nameAm,
          actorRole: roleId,
          organizationalUnit: actorUser.organizationalUnit,
          module: 'Document Management',
          activityCategory: 'Document Access & Modification',
          action: 'DOCUMENT_OCR_CREATED',
          targetType: 'Document',
          targetRef: newDoc.refNumber,
          detailsEn: `Digitized scanned physical record "${sourceFileName}" into ${newDoc.refNumber} (${newDoc.ocrLanguage})`,
          detailsAm: `የተቃኘ የወረቀት ሰነድ "${sourceFileName}" ወደ ${newDoc.refNumber} ተቀይሯል`,
        });
        saveStore(state);
        broadcastStateUpdate('document:ocr_created', docId);
      }

      return res.json({
        ocr: {
          extractedText,
          detectedLanguage: parsed.detectedLanguage || 'Bilingual',
          titleEn: parsed.titleEn || sourceFileName,
          titleAm: parsed.titleAm || sourceFileName,
          summaryEn: parsed.summaryEn || '',
          summaryAm: parsed.summaryAm || '',
          bodyEn: parsed.bodyEn || extractedText,
          bodyAm: parsed.bodyAm || extractedText,
        },
        createdOrUpdatedDocId,
        state: sanitizeStateForUser(state, actorUser.id),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini OCR request failed';
      return res.status(502).json({ error: `OCR extraction failed: ${message}` });
    }
  });

  app.patch('/api/documents/:id', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);

    const {
      starred,
      status,
      legalHold,
      titleEn,
      titleAm,
      summaryEn,
      summaryAm,
      bodyEn,
      bodyAm,
      category,
      classification,
      retentionYears,
      folderPath,
      addShortcutFolder,
      removeShortcutFolder,
      pdfDataUrl,
      pdfFileName,
      actorNameEn,
      actorNameAm,
    } = body as {
      starred?: boolean;
      status?: 'Active' | 'In Review' | 'Archived' | 'Trashed';
      legalHold?: boolean;
      titleEn?: string;
      titleAm?: string;
      summaryEn?: string;
      summaryAm?: string;
      bodyEn?: string;
      bodyAm?: string;
      category?: 'Policy' | 'Directive' | 'Memo' | 'Contract' | 'SOP Artifact' | 'Report';
      classification?: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
      retentionYears?: number;
      folderPath?: string;
      addShortcutFolder?: string;
      removeShortcutFolder?: string;
      pdfDataUrl?: string | null;
      pdfFileName?: string | null;
      actorNameEn?: string;
      actorNameAm?: string;
    };

    const requiresEdit =
      typeof titleEn === 'string' ||
      typeof titleAm === 'string' ||
      typeof summaryEn === 'string' ||
      typeof summaryAm === 'string' ||
      typeof bodyEn === 'string' ||
      typeof bodyAm === 'string' ||
      typeof category === 'string' ||
      typeof classification === 'string' ||
      typeof retentionYears === 'number' ||
      typeof folderPath === 'string' ||
      typeof status === 'string' ||
      pdfDataUrl !== undefined ||
      pdfFileName !== undefined;

    if (requiresEdit && !canEditDoc(level)) {
      return res.status(403).json({ error: 'Editor or Owner permission required to modify this document.' });
    }
    if (requiresEdit) {
      const blockingLock = getBlockingCheckoutLock(doc, actorUser.id);
      if (blockingLock) {
        return res.status(423).json({
          error: `Document is currently checked out by ${blockingLock.lockedByNameEn}. Wait for check-in or ask an administrator to unlock it.`,
        });
      }
    }
    if (typeof legalHold === 'boolean' && !rolePerms.permissions.legalHoldOverride && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Legal Hold Override permission required.' });
    }
    if (pdfDataUrl !== undefined && pdfDataUrl !== null) {
      const check = validatePdfDataUrl(pdfDataUrl, state.settings.storage.maxFileSizeMb);
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
      doc.pdfDataUrl = pdfDataUrl;
      doc.sizeBytes = check.byteLength;
      doc.mimeType = 'application/pdf';
      const rawName = typeof pdfFileName === 'string' && pdfFileName.trim() ? pdfFileName.trim() : `${doc.refNumber}.pdf`;
      doc.pdfFileName = rawName.replace(/[^A-Za-z0-9._\-\u1200-\u137F ]/g, '_').slice(0, 140);
    } else if (pdfDataUrl === null) {
      delete doc.pdfDataUrl;
      delete doc.pdfFileName;
    }

    let actionName =
      pdfDataUrl !== undefined
        ? (pdfDataUrl === null ? 'DOCUMENT_PDF_REMOVED' : 'DOCUMENT_PDF_ATTACHED')
        : 'DOCUMENT_UPDATED';
    let detailEn =
      pdfDataUrl !== undefined
        ? (pdfDataUrl === null
            ? `Removed attached PDF file from ${doc.refNumber}`
            : `Attached PDF file "${doc.pdfFileName}" (${Math.round(doc.sizeBytes / 1024)} KB)`)
        : `Updated metadata/status (${doc.status}, LegalHold=${doc.legalHold})`;
    let detailAm =
      pdfDataUrl !== undefined
        ? (pdfDataUrl === null
            ? `የተያያዘው PDF ፋይል ከ${doc.refNumber} ተወግዷል`
            : `PDF ፋይል "${doc.pdfFileName}" ተያይዟል`)
        : `የሰነድ መረጃ/ሁኔታ ተዘምኗል (${doc.status})`;

    if (typeof starred === 'boolean') doc.starred = starred;
    if (typeof legalHold === 'boolean') doc.legalHold = legalHold;
    if (typeof titleEn === 'string' && titleEn.trim()) {
      actionName = 'DOCUMENT_RENAMED';
      detailEn = `Renamed "${doc.titleEn}" to "${titleEn.trim()}"`;
      detailAm = `የሰነድ ርዕስ ወደ "${titleAm?.trim() || titleEn.trim()}" ተቀይሯል`;
      doc.titleEn = titleEn.trim();
    }
    if (typeof titleAm === 'string' && titleAm.trim()) {
      doc.titleAm = titleAm.trim();
    }
    if (typeof summaryEn === 'string') doc.summaryEn = summaryEn.trim();
    if (typeof summaryAm === 'string') doc.summaryAm = summaryAm.trim();
    if (typeof bodyEn === 'string') doc.bodyEn = bodyEn;
    if (typeof bodyAm === 'string') doc.bodyAm = bodyAm;
    if (category && ['Policy', 'Directive', 'Memo', 'Contract', 'SOP Artifact', 'Report'].includes(category)) {
      doc.category = category;
    }
    if (classification && ['Public', 'Internal', 'Confidential', 'Restricted'].includes(classification)) {
      doc.classification = classification;
    }
    if (typeof retentionYears === 'number' && !Number.isNaN(retentionYears)) {
      doc.retentionYears = Math.max(1, Math.min(100, retentionYears));
    }
    if (typeof folderPath === 'string' && folderPath.trim()) {
      actionName = 'DOCUMENT_MOVED';
      detailEn = `Moved ${doc.refNumber} to folder "${folderPath.trim()}"`;
      detailAm = `${doc.refNumber} ወደ "${folderPath.trim()}" አቃፊ ተዛውሯል`;
      doc.folderPath = folderPath.trim();
    }
    if (typeof addShortcutFolder === 'string' && addShortcutFolder.trim()) {
      const existing = doc.shortcutFolders || [];
      if (!existing.includes(addShortcutFolder.trim())) {
        doc.shortcutFolders = [...existing, addShortcutFolder.trim()];
      }
      actionName = 'DOCUMENT_SHORTCUT_ADDED';
      detailEn = `Added shortcut to "${addShortcutFolder.trim()}"`;
      detailAm = `ወደ "${addShortcutFolder.trim()}" አቋራጭ ተጨምሯል`;
    }
    if (typeof removeShortcutFolder === 'string') {
      doc.shortcutFolders = (doc.shortcutFolders || []).filter((f) => f !== removeShortcutFolder);
    }
    if (status && ['Active', 'In Review', 'Archived', 'Trashed'].includes(status)) {
      if (status === 'Trashed') {
        if (doc.legalHold) {
          return res.status(403).json({ error: 'Cannot trash document under Legal Hold' });
        }
        if (level !== 'Owner' && !rolePerms.moduleMatrix.documentManagement.delete && roleId !== 'super_admin') {
          return res.status(403).json({ error: 'Delete permission required to move document to Recycle Bin.' });
        }
        actionName = 'DOCUMENT_TRASHED';
        detailEn = `Moved ${doc.refNumber} to Recycle Bin`;
        detailAm = `${doc.refNumber} ወደ መጣያ ተልኳል`;
      }
      doc.status = status;
    }

    doc.updatedAtIso = new Date().toISOString();
    appendAudit(state, {
      actorNameEn: actorNameEn || actorUser.nameEn,
      actorNameAm: actorNameAm || actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: actionName,
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: detailEn,
      detailsAm: detailAm,
    });
    saveStore(state);
    broadcastStateUpdate('document:updated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/bulk', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const rawIds = Array.isArray(body.ids) ? body.ids : [];
    const ids = Array.from(new Set(rawIds.map((v) => String(v || '').trim()).filter(Boolean)));
    if (ids.length === 0) {
      return res.status(400).json({ error: 'Select at least one document.' });
    }
    if (ids.length > 100) {
      return res.status(400).json({ error: 'Maximum 100 documents can be updated in a single bulk operation.' });
    }

    const action = String(body.action || '').trim();
    if (!['move', 'status', 'trash', 'restore', 'purge'].includes(action)) {
      return res.status(400).json({ error: 'Invalid bulk action.' });
    }

    let normalizedFolder = '';
    if (action === 'move') {
      const rawFolder = typeof body.folderPath === 'string' ? body.folderPath.trim() : '';
      if (!rawFolder || rawFolder.includes('..') || rawFolder.length > 160) {
        return res.status(400).json({ error: 'A valid destination folder path is required.' });
      }
      normalizedFolder = rawFolder.startsWith('/') ? rawFolder : `/${rawFolder}`;
    }

    const targetStatus =
      action === 'trash'
        ? 'Trashed'
        : action === 'restore'
          ? 'Active'
          : String(body.status || '').trim();
    if (action === 'status' && !['Active', 'In Review', 'Archived', 'Trashed'].includes(targetStatus)) {
      return res.status(400).json({ error: 'Invalid target document status.' });
    }

    const now = new Date().toISOString();
    const processedRefs: string[] = [];
    const processedIds: string[] = [];
    const skipped: Array<{ id: string; refNumber: string; reason: string }> = [];
    let hadForbidden = false;

    for (const id of ids) {
      const doc = state.documents.find((d) => d.id === id);
      if (!doc) {
        skipped.push({ id, refNumber: id, reason: 'Document not found' });
        continue;
      }
      const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
      const blockingLock = getBlockingCheckoutLock(doc, actorUser.id);
      if (blockingLock) {
        skipped.push({
          id: doc.id,
          refNumber: doc.refNumber,
          reason: `Checked out by ${blockingLock.lockedByNameEn}`,
        });
        continue;
      }
      const hasDeletePerm =
        level === 'Owner' || rolePerms.moduleMatrix.documentManagement.delete || roleId === 'super_admin';

      if (action === 'move') {
        if (!canEditDoc(level)) {
          hadForbidden = true;
          skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'No edit permission' });
          continue;
        }
        doc.folderPath = normalizedFolder;
        doc.updatedAtIso = now;
        processedIds.push(doc.id);
        processedRefs.push(doc.refNumber);
      } else if (action === 'purge') {
        if (doc.legalHold) {
          hadForbidden = true;
          skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'Protected by Legal Hold' });
          continue;
        }
        if (!hasDeletePerm) {
          hadForbidden = true;
          skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'No delete permission' });
          continue;
        }
        if (doc.status !== 'Trashed') {
          skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'Must be in Trash before purging' });
          continue;
        }
        processedIds.push(doc.id);
        processedRefs.push(doc.refNumber);
      } else {
        // status / trash / restore
        const nextStatus = targetStatus as DocumentRecord['status'];
        if (nextStatus === 'Trashed') {
          if (doc.legalHold) {
            hadForbidden = true;
            skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'Protected by Legal Hold' });
            continue;
          }
          if (!hasDeletePerm) {
            hadForbidden = true;
            skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'No delete permission' });
            continue;
          }
        } else if (!canEditDoc(level)) {
          hadForbidden = true;
          skipped.push({ id: doc.id, refNumber: doc.refNumber, reason: 'No edit permission' });
          continue;
        }
        doc.status = nextStatus;
        doc.updatedAtIso = now;
        processedIds.push(doc.id);
        processedRefs.push(doc.refNumber);
      }
    }

    if (processedIds.length === 0) {
      return res.status(hadForbidden ? 403 : 400).json({
        error: skipped[0]?.reason || 'No documents were eligible for this bulk action.',
        summary: { processed: 0, skipped },
      });
    }

    if (action === 'purge') {
      const purgeSet = new Set(processedIds);
      state.documents = state.documents.filter((d) => !purgeSet.has(d.id));
      state.documentVersions = state.documentVersions.filter((v) => !purgeSet.has(v.documentId));
    }

    const auditActionMap: Record<string, string> = {
      move: 'DOCUMENT_BULK_MOVED',
      status: 'DOCUMENT_BULK_STATUS_CHANGED',
      trash: 'DOCUMENT_BULK_TRASHED',
      restore: 'DOCUMENT_BULK_RESTORED',
      purge: 'DOCUMENT_BULK_PURGED',
    };
    const detailEn =
      action === 'move'
        ? `Bulk moved ${processedIds.length} document(s) to "${normalizedFolder}": ${processedRefs.join(', ')}`
        : action === 'purge'
          ? `Bulk permanently deleted ${processedIds.length} document(s): ${processedRefs.join(', ')}`
          : `Bulk updated status to "${targetStatus}" for ${processedIds.length} document(s): ${processedRefs.join(', ')}`;
    const detailAm =
      action === 'move'
        ? `${processedIds.length} ሰነዶች ወደ "${normalizedFolder}" በጅምላ ተዛውረዋል`
        : action === 'purge'
          ? `${processedIds.length} ሰነዶች በጅምላ ሙሉ በሙሉ ተሰርዘዋል`
          : `የ${processedIds.length} ሰነዶች ሁኔታ ወደ "${targetStatus}" በጅምላ ተቀይሯል`;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: auditActionMap[action],
      targetType: 'Document',
      targetRef: processedRefs.slice(0, 5).join(', ') + (processedRefs.length > 5 ? ` +${processedRefs.length - 5}` : ''),
      detailsEn: detailEn,
      detailsAm: detailAm,
    });

    saveStore(state);
    broadcastStateUpdate(`document:bulk_${action}`);
    res.json({
      summary: { processed: processedIds.length, skipped },
      state: sanitizeStateForUser(state, actorUser.id),
    });
  });

  app.delete('/api/documents/:id', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (doc.legalHold) {
      return res.status(403).json({ error: 'Cannot permanently delete document under Legal Hold.' });
    }
    const blockingLock = getBlockingCheckoutLock(doc, actorUser.id);
    if (blockingLock) {
      return res.status(423).json({
        error: `Cannot delete document while checked out by ${blockingLock.lockedByNameEn}.`,
      });
    }
    if (level !== 'Owner' && !rolePerms.moduleMatrix.documentManagement.delete && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Owner or Delete permission required to purge document.' });
    }
    if (doc.status !== 'Trashed') {
      return res.status(400).json({ error: 'Move document to Recycle Bin before permanent deletion.' });
    }
    state.documents = state.documents.filter((d) => d.id !== doc.id);
    state.documentVersions = state.documentVersions.filter((v) => v.documentId !== doc.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_PERMANENTLY_DELETED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Permanently purged "${doc.titleEn}" (${doc.refNumber}) and its version history from Trash.`,
      detailsAm: `"${doc.titleAm}" (${doc.refNumber}) እና የእትም ታሪኩ ከመጣያ ሙሉ በሙሉ ተሰርዟል።`,
    });
    saveStore(state);
    broadcastStateUpdate('document:deleted', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  function getActiveCheckoutLock(doc: DocumentRecord): DocumentCheckoutLock | null {
    const lock = doc.checkedOutBy;
    if (!lock) return null;
    if (lock.expiresAtIso) {
      const expMs = Date.parse(lock.expiresAtIso);
      if (Number.isFinite(expMs) && expMs <= Date.now()) {
        doc.checkedOutBy = null;
        return null;
      }
    }
    return lock;
  }

  function getBlockingCheckoutLock(doc: DocumentRecord, actorUserId: string): DocumentCheckoutLock | null {
    const lock = getActiveCheckoutLock(doc);
    if (!lock) return null;
    return lock.lockedByUserId !== actorUserId ? lock : null;
  }

  // Document Check-Out (acquire exclusive edit lock)
  app.post('/api/documents/:id/checkout', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level)) {
      return res.status(403).json({ error: 'Editor or Owner permission required to check out this document.' });
    }
    if (doc.status === 'Trashed') {
      return res.status(400).json({ error: 'Restore the document from Trash before checking it out.' });
    }
    const existing = getActiveCheckoutLock(doc);
    if (existing && existing.lockedByUserId !== actorUser.id) {
      return res.status(423).json({
        error: `Already checked out by ${existing.lockedByNameEn}.`,
      });
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const rawHours = body.durationHours !== undefined && body.durationHours !== null && body.durationHours !== ''
      ? Number(body.durationHours)
      : undefined;
    const durationHours = rawHours !== undefined && Number.isFinite(rawHours) && rawHours > 0
      ? Math.min(168, Math.max(1, Math.round(rawHours)))
      : undefined;
    const expiresAtIso = durationHours ? new Date(nowMs + durationHours * 3600_000).toISOString() : undefined;
    const reasonEn = typeof body.reasonEn === 'string' && body.reasonEn.trim() ? body.reasonEn.trim().slice(0, 240) : undefined;
    const reasonAm = typeof body.reasonAm === 'string' && body.reasonAm.trim() ? body.reasonAm.trim().slice(0, 240) : reasonEn;

    doc.checkedOutBy = {
      lockedByUserId: actorUser.id,
      lockedByNameEn: actorUser.nameEn,
      lockedByNameAm: actorUser.nameAm,
      lockedAtIso: nowIso,
      expiresAtIso,
      reasonEn,
      reasonAm,
    };

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_CHECKED_OUT',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Checked out "${doc.titleEn}" (${doc.refNumber}) for exclusive editing${durationHours ? ` (${durationHours}h lock)` : ''}${reasonEn ? ` · Reason: ${reasonEn}` : ''}`,
      detailsAm: `"${doc.titleAm}" (${doc.refNumber}) ለብቸኛ አርትዖት ተቆልፏል`,
    });
    saveStore(state);
    broadcastStateUpdate('document:checked_out', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Document Check-In (release lock, optionally creating a new revision)
  app.post('/api/documents/:id/checkin', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    const existing = getActiveCheckoutLock(doc);
    if (!existing) {
      return res.status(400).json({ error: 'Document is not currently checked out.' });
    }
    if (existing.lockedByUserId !== actorUser.id) {
      return res.status(403).json({
        error: `Only ${existing.lockedByNameEn} can check in this document. Administrators may use Force Unlock.`,
      });
    }

    const nowIso = new Date().toISOString();
    const commentEn = typeof body.commentEn === 'string' && body.commentEn.trim()
      ? body.commentEn.trim().slice(0, 300)
      : 'Checked in after editing.';
    const createNewVersion = Boolean(body.createNewVersion);
    let createdVersionNum: string | undefined;

    if (createNewVersion) {
      const nextVer = incrementMinorVersion(doc.version);
      createdVersionNum = nextVer;
      state.documentVersions.forEach((v) => {
        if (v.documentId === doc.id && v.status === 'Current') {
          v.status = 'Superseded';
        }
      });
      const nextBodyEn = typeof body.bodyEn === 'string' && body.bodyEn.trim() ? body.bodyEn : doc.bodyEn;
      const nextBodyAm = typeof body.bodyAm === 'string' && body.bodyAm.trim() ? body.bodyAm : doc.bodyAm;
      state.documentVersions.unshift({
        id: `ver-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        documentId: doc.id,
        versionNumber: nextVer,
        versionLabelEn: typeof body.versionLabelEn === 'string' && body.versionLabelEn.trim()
          ? body.versionLabelEn.trim().slice(0, 120)
          : 'Check-In Revision',
        versionLabelAm: typeof body.versionLabelAm === 'string' && body.versionLabelAm.trim()
          ? body.versionLabelAm.trim().slice(0, 120)
          : 'የማስገቢያ እትም',
        documentNameEn: doc.titleEn,
        documentNameAm: doc.titleAm,
        fileType: doc.mimeType.includes('pdf') ? 'PDF' : 'DOCX',
        modifiedByEn: actorUser.nameEn,
        modifiedByAm: actorUser.nameAm,
        modifiedAtIso: nowIso,
        changeSummaryEn: commentEn,
        changeSummaryAm: commentEn,
        sizeBytes: Math.max(doc.sizeBytes, nextBodyEn.length * 12),
        status: 'Current',
        bodyEn: nextBodyEn,
        bodyAm: nextBodyAm,
        checksum: `sha256:${crypto.createHash('sha256').update(`${nextBodyEn}|${nextBodyAm}|${nextVer}`).digest('hex').slice(0, 16)}`,
      });
      doc.version = nextVer;
      doc.bodyEn = nextBodyEn;
      doc.bodyAm = nextBodyAm;
      doc.updatedAtIso = nowIso;
    }

    doc.checkedOutBy = null;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_CHECKED_IN',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Checked in "${doc.titleEn}" (${doc.refNumber})${createdVersionNum ? ` as ${createdVersionNum}` : ''} · ${commentEn}`,
      detailsAm: `"${doc.titleAm}" (${doc.refNumber}) ቁልፉ ተከፍቶ ገብቷል${createdVersionNum ? ` (${createdVersionNum})` : ''}`,
    });
    saveStore(state);
    broadcastStateUpdate('document:checked_in', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Administrator Force Unlock
  app.post('/api/documents/:id/force-unlock', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canForceUnlock =
      roleId === 'super_admin' ||
      rolePerms.moduleMatrix.documentManagement.manage ||
      rolePerms.moduleMatrix.systemAdministration.manage;
    if (!canForceUnlock) {
      return res.status(403).json({ error: 'Administrator or Document Manager permission required to force-unlock a document.' });
    }
    const existing = getActiveCheckoutLock(doc);
    if (!existing) {
      return res.status(400).json({ error: 'Document is not currently locked.' });
    }

    const nowIso = new Date().toISOString();
    const reasonEn = typeof body.reasonEn === 'string' && body.reasonEn.trim()
      ? body.reasonEn.trim().slice(0, 240)
      : 'Administrative override to release stale checkout lock.';
    const prevHolder = existing.lockedByNameEn;
    doc.checkedOutBy = null;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Administrative Operations',
      action: 'DOCUMENT_FORCE_UNLOCKED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Force-unlocked "${doc.titleEn}" (${doc.refNumber}) previously checked out by ${prevHolder}. Reason: ${reasonEn}`,
      detailsAm: `"${doc.titleAm}" (${doc.refNumber}) በአስተዳዳሪ በግዳጅ ተከፍቷል`,
    });

    state.notifications.unshift({
      id: `notif-unlock-${Date.now()}`,
      category: 'System Notifications',
      priority: 'High',
      senderEn: actorUser.nameEn,
      senderAm: actorUser.nameAm,
      subjectEn: `Checkout Lock Released: ${doc.refNumber}`,
      subjectAm: `የሰነድ ቁልፍ ተለቋል፡ ${doc.refNumber}`,
      messageEn: `${actorUser.nameEn} force-unlocked "${doc.titleEn}" (previously held by ${prevHolder}). Reason: ${reasonEn}`,
      messageAm: `${actorUser.nameAm} የ"${doc.titleAm}" ሰነድ ቁልፍን በአስተዳዳሪ ፈቃድ ለቀዋል።`,
      timestampIso: nowIso,
      targetModule: 'documents',
      targetSubItem: 'all',
      targetRef: doc.refNumber,
      read: false,
      dismissed: false,
      emailDeliveryStatus: 'Skipped',
    });

    saveStore(state);
    broadcastStateUpdate('document:force_unlocked', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/copy', (req, res) => {
    const source = state.documents.find((d) => d.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(source, actorUser, rolePerms, state);
    if (!level) {
      return res.status(403).json({ error: 'Access denied to copy this document.' });
    }

    const now = new Date().toISOString();
    const docId = `doc-${Date.now()}`;
    const refNumber = `DOC-2019-${String(state.documents.length + 1).padStart(3, '0')}`;
    const targetFolder = typeof body.folderPath === 'string' && body.folderPath.trim()
      ? body.folderPath.trim()
      : source.folderPath || '/My Drive/Copies';

    const copyDoc = {
      ...structuredClone(source),
      id: docId,
      refNumber,
      trackingCode: `QR-MIDG-2019-${refNumber}`,
      titleEn: `Copy of ${source.titleEn}`,
      titleAm: `ቅጂ — ${source.titleAm}`,
      ownerId: actorUser.id,
      ownerNameEn: actorUser.nameEn,
      ownerNameAm: actorUser.nameAm,
      departmentEn: actorUser.departmentEn,
      departmentAm: actorUser.departmentAm,
      version: 'v1.0',
      status: 'Active' as const,
      legalHold: false,
      folderPath: targetFolder,
      shortcutFolders: [],
      createdAtIso: now,
      updatedAtIso: now,
      signatures: [],
      shares: [],
      linkShare: {
        accessMode: 'Restricted' as const,
        linkPermission: 'Viewer' as const,
        linkToken: `midg-lnk-${docId}`,
        allowDownload: true,
      },
      annotations: [],
    };
    state.documents.unshift(copyDoc);
    state.documentVersions.unshift({
      id: `ver-${Date.now()}`,
      documentId: docId,
      versionNumber: 'v1.0',
      versionLabelEn: `Copied from ${source.refNumber}`,
      versionLabelAm: `ከ${source.refNumber} የተቀዳ`,
      documentNameEn: copyDoc.titleEn,
      documentNameAm: copyDoc.titleAm,
      fileType: copyDoc.mimeType.includes('pdf') ? 'PDF' : 'DOCX',
      modifiedByEn: actorUser.nameEn,
      modifiedByAm: actorUser.nameAm,
      modifiedAtIso: now,
      changeSummaryEn: `Created copy from ${source.refNumber} (${source.version}) into ${targetFolder}.`,
      changeSummaryAm: `ከ${source.refNumber} (${source.version}) ወደ ${targetFolder} ቅጂ ተፈጥሯል።`,
      sizeBytes: copyDoc.sizeBytes,
      status: 'Current',
      bodyEn: copyDoc.bodyEn,
      bodyAm: copyDoc.bodyAm,
      checksum: `sha256:${crypto.createHash('sha256').update(copyDoc.bodyEn + now).digest('hex').slice(0, 12)}`,
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_COPIED',
      targetType: 'Document',
      targetRef: copyDoc.refNumber,
      detailsEn: `Copied ${source.refNumber} as ${copyDoc.refNumber} in ${targetFolder}`,
      detailsAm: `${source.refNumber} ወደ ${copyDoc.refNumber} (${targetFolder}) ተቀድቷል`,
    });
    saveStore(state);
    broadcastStateUpdate('document:copied', docId);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  // Document Sharing & Link Access Management
  app.post('/api/documents/:id/shares', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canShareOrManageDoc(level, rolePerms)) {
      return res.status(403).json({ error: 'Owner or Editor permission required to share this document.' });
    }

    const principalType = String(body.principalType || 'user') as SharePrincipalType;
    const principalId = String(body.principalId || '').trim();
    const permission = String(body.permission || 'Viewer') as DocumentPermissionLevel;
    const expiresAtIso = typeof body.expiresAtIso === 'string' && body.expiresAtIso.trim()
      ? body.expiresAtIso.trim()
      : undefined;

    if (!principalId || !['Viewer', 'Commenter', 'Editor', 'Owner'].includes(permission)) {
      return res.status(400).json({ error: 'Valid principalId and permission level are required.' });
    }
    if (permission === 'Owner' && level !== 'Owner') {
      return res.status(403).json({ error: 'Only an Owner can grant Owner permissions.' });
    }

    let principalNameEn = String(body.principalNameEn || principalId);
    let principalNameAm = String(body.principalNameAm || principalNameEn);
    let principalSubtitle = typeof body.principalSubtitle === 'string' ? body.principalSubtitle : undefined;

    if (principalType === 'user' || principalType === 'ad_user') {
      const targetUser = state.users.find((u) => u.id === principalId);
      if (targetUser) {
        principalNameEn = targetUser.nameEn;
        principalNameAm = targetUser.nameAm;
        principalSubtitle = `${targetUser.email} · ${targetUser.authSource}`;
      }
    } else if (principalType === 'group') {
      const grp = (state.systemGroups || []).find((g) => g.id === principalId);
      if (grp) {
        principalNameEn = grp.nameEn;
        principalNameAm = grp.nameAm;
        principalSubtitle = `${grp.adGroupCn || grp.departmentEn} · ${grp.memberCount} members`;
      }
    } else if (principalType === 'org_unit') {
      const dept = state.departments.find((d) => d.organizationalUnit === principalId);
      if (dept) {
        principalNameEn = dept.nameEn;
        principalNameAm = dept.nameAm;
        principalSubtitle = dept.organizationalUnit;
      }
    }

    const now = new Date().toISOString();
    if (!Array.isArray(doc.shares)) doc.shares = [];
    const existing = doc.shares.find((s) => s.principalId === principalId && s.principalType === principalType);
    if (existing) {
      existing.permission = permission;
      existing.expiresAtIso = expiresAtIso;
      existing.status = 'Active';
      existing.sharedByEn = actorUser.nameEn;
      existing.sharedByAm = actorUser.nameAm;
      existing.sharedAtIso = now;
    } else {
      doc.shares.unshift({
        id: `shr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        principalType,
        principalId,
        principalNameEn,
        principalNameAm,
        principalSubtitle,
        permission,
        sharedByEn: actorUser.nameEn,
        sharedByAm: actorUser.nameAm,
        sharedAtIso: now,
        expiresAtIso,
        status: 'Active',
      });
    }
    doc.sharedWithMe = true;
    doc.updatedAtIso = now;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_SHARED',
      targetType: 'DocumentShare',
      targetRef: doc.refNumber,
      detailsEn: `Shared ${doc.refNumber} with ${principalNameEn} (${principalType}) as ${permission}${expiresAtIso ? ` until ${expiresAtIso.slice(0, 10)}` : ''}`,
      detailsAm: `${doc.refNumber} ለ${principalNameAm} በ${permission} ፈቃድ ተጋርቷል`,
      afterState: `${principalNameEn}: ${permission}`,
    });

    state.notifications.unshift({
      id: `ntf-${Date.now()}`,
      category: 'Document Review and Approval',
      priority: 'Normal',
      senderEn: actorUser.nameEn,
      senderAm: actorUser.nameAm,
      subjectEn: `Document Shared: ${doc.refNumber} (${permission})`,
      subjectAm: `ሰነድ ተጋርቷል፡ ${doc.refNumber} (${permission})`,
      messageEn: `${actorUser.nameEn} granted ${principalNameEn} ${permission} access to "${doc.titleEn}".`,
      messageAm: `${actorUser.nameAm} ለ${principalNameAm} በ"${doc.titleAm}" ላይ የ${permission} መዳረሻ ሰጥተዋል።`,
      timestampIso: now,
      targetModule: 'documents',
      targetSubItem: 'shared',
      targetRef: doc.refNumber,
      read: false,
      dismissed: false,
      emailDeliveryStatus: 'Delivered',
    });

    saveStore(state);
    broadcastStateUpdate('document:shared', doc.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/documents/:id/shares/:shareId', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canShareOrManageDoc(level, rolePerms)) {
      return res.status(403).json({ error: 'Owner or Editor permission required to update sharing settings.' });
    }

    const share = (doc.shares || []).find((s) => s.id === req.params.shareId);
    if (!share) return res.status(404).json({ error: 'Share record not found' });

    const prevPerm = share.permission;
    const prevStatus = share.status;
    if (body.permission && ['Viewer', 'Commenter', 'Editor', 'Owner'].includes(String(body.permission))) {
      if (body.permission === 'Owner' && level !== 'Owner') {
        return res.status(403).json({ error: 'Only an Owner can assign Owner permission.' });
      }
      share.permission = String(body.permission) as DocumentPermissionLevel;
    }
    if (body.status && ['Active', 'Expired', 'Revoked'].includes(String(body.status))) {
      share.status = String(body.status) as 'Active' | 'Expired' | 'Revoked';
    }
    if (typeof body.expiresAtIso === 'string') {
      share.expiresAtIso = body.expiresAtIso.trim() || undefined;
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Role & Permission Changes',
      action: share.status === 'Revoked' ? 'DOCUMENT_SHARE_REVOKED' : 'DOCUMENT_SHARE_UPDATED',
      targetType: 'DocumentShare',
      targetRef: doc.refNumber,
      detailsEn: `Updated access for ${share.principalNameEn}: ${share.permission} (${share.status})`,
      detailsAm: `የ${share.principalNameAm} መዳረሻ ተዘምኗል (${share.permission}, ${share.status})`,
      beforeState: `${prevPerm} (${prevStatus})`,
      afterState: `${share.permission} (${share.status})`,
    });

    saveStore(state);
    broadcastStateUpdate('document:share_updated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/documents/:id/shares/:shareId', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...body, ...req.query });
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canShareOrManageDoc(level, rolePerms)) {
      return res.status(403).json({ error: 'Owner or Editor permission required to revoke sharing.' });
    }

    const targetShare = (doc.shares || []).find((s) => s.id === req.params.shareId);
    if (!targetShare) return res.status(404).json({ error: 'Share record not found' });

    doc.shares = (doc.shares || []).filter((s) => s.id !== req.params.shareId);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Role & Permission Changes',
      action: 'DOCUMENT_SHARE_REVOKED',
      targetType: 'DocumentShare',
      targetRef: doc.refNumber,
      detailsEn: `Revoked ${targetShare.permission} access for ${targetShare.principalNameEn}`,
      detailsAm: `የ${targetShare.principalNameAm} የሰነድ መዳረሻ ተሰርዟል`,
      beforeState: `${targetShare.principalNameEn}: ${targetShare.permission}`,
      afterState: 'Revoked',
    });

    saveStore(state);
    broadcastStateUpdate('document:share_revoked', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/documents/:id/link-share', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canShareOrManageDoc(level, rolePerms)) {
      return res.status(403).json({ error: 'Owner or Editor permission required to manage link sharing.' });
    }

    // Security policy: Restricted documents cannot be opened to Anyone with Link
    if (doc.classification === 'Restricted' && body.accessMode === 'Anyone with Link') {
      return res.status(403).json({
        error: 'Organizational policy prohibits public link sharing on Restricted documents.',
      });
    }

    const current = doc.linkShare || {
      accessMode: 'Restricted' as const,
      linkPermission: 'Viewer' as const,
      linkToken: `midg-lnk-${doc.id}`,
      allowDownload: true,
    };

    doc.linkShare = {
      accessMode: ['Restricted', 'Ministry Domain', 'Anyone with Link'].includes(String(body.accessMode))
        ? (String(body.accessMode) as 'Restricted' | 'Ministry Domain' | 'Anyone with Link')
        : current.accessMode,
      linkPermission: ['Viewer', 'Commenter', 'Editor'].includes(String(body.linkPermission))
        ? (String(body.linkPermission) as 'Viewer' | 'Commenter' | 'Editor')
        : current.linkPermission,
      linkToken: current.linkToken,
      expiresAtIso: typeof body.expiresAtIso === 'string'
        ? body.expiresAtIso.trim() || undefined
        : current.expiresAtIso,
      allowDownload: typeof body.allowDownload === 'boolean' ? body.allowDownload : current.allowDownload,
    };

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Role & Permission Changes',
      action: 'DOCUMENT_LINK_POLICY_UPDATED',
      targetType: 'DocumentLinkShare',
      targetRef: doc.refNumber,
      detailsEn: `Link access set to "${doc.linkShare.accessMode}" (${doc.linkShare.linkPermission})`,
      detailsAm: `የአገናኝ መዳረሻ ወደ "${doc.linkShare.accessMode}" (${doc.linkShare.linkPermission}) ተዘምኗል`,
    });

    saveStore(state);
    broadcastStateUpdate('document:link_updated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Rotate / regenerate document share link token (invalidates previously copied URLs)
  app.post('/api/documents/:id/link-share/rotate', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canShareOrManageDoc(level, rolePerms)) {
      return res.status(403).json({ error: 'Owner or Editor permission required to rotate share links.' });
    }

    const current = doc.linkShare || {
      accessMode: 'Restricted' as const,
      linkPermission: 'Viewer' as const,
      linkToken: '',
      allowDownload: true,
    };
    const nextToken = `midg-${crypto.randomBytes(18).toString('base64url')}`;
    doc.linkShare = {
      ...current,
      linkToken: nextToken,
    };

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Role & Permission Changes',
      action: 'DOCUMENT_LINK_TOKEN_ROTATED',
      targetType: 'DocumentLinkShare',
      targetRef: doc.refNumber,
      detailsEn: 'Rotated external share link token; previous share URLs are now invalid.',
      detailsAm: 'የውጭ ማጋሪያ አገናኝ ቶከን ተቀይሯል፤ የቀድሞ አገናኞች አይሰሩም።',
    });

    saveStore(state);
    broadcastStateUpdate('document:link_rotated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Lightweight per-IP rate limiter for unauthenticated public share link endpoints
  const publicShareHits = new Map<string, { count: number; resetAt: number }>();
  const checkPublicShareRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const bucket = publicShareHits.get(ip);
    if (!bucket || now > bucket.resetAt) {
      if (publicShareHits.size > 5000) {
        for (const [k, v] of publicShareHits) {
          if (now > v.resetAt) publicShareHits.delete(k);
        }
      }
      publicShareHits.set(ip, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (bucket.count >= 60) return false;
    bucket.count += 1;
    return true;
  };

  const hashTokenDigest = (raw: string) =>
    crypto.createHash('sha256').update(raw, 'utf8').digest();

  const findDocumentByShareToken = (rawToken: string): DocumentRecord | null => {
    const trimmed = rawToken.trim();
    if (trimmed.length < 4 || trimmed.length > 128 || !/^[A-Za-z0-9._~-]+$/.test(trimmed)) {
      return null;
    }
    const targetDigest = hashTokenDigest(trimmed);
    let matched: DocumentRecord | null = null;
    for (const doc of state.documents) {
      const candidate = doc.linkShare?.linkToken;
      if (!candidate) continue;
      const candDigest = hashTokenDigest(candidate);
      if (crypto.timingSafeEqual(targetDigest, candDigest)) {
        matched = doc;
      }
    }
    if (!matched || matched.status === 'Trashed') return null;
    return matched;
  };

  const validatePublicShareAccess = (
    doc: DocumentRecord
  ): { ok: true } | { ok: false; status: number; code: string; error: string } => {
    const link = doc.linkShare;
    if (!link || link.accessMode === 'Restricted') {
      return {
        ok: false,
        status: 403,
        code: 'ACCESS_RESTRICTED',
        error: 'This document link is restricted or has been revoked by the owner.',
      };
    }
    if (doc.classification === 'Restricted') {
      return {
        ok: false,
        status: 403,
        code: 'POLICY_RESTRICTED',
        error: 'Organizational security policy blocks external link access for Restricted records.',
      };
    }
    if (link.expiresAtIso) {
      const expMs = Date.parse(link.expiresAtIso);
      if (Number.isFinite(expMs) && expMs <= Date.now()) {
        return {
          ok: false,
          status: 410,
          code: 'LINK_EXPIRED',
          error: 'This shared document link has expired.',
        };
      }
    }
    if (link.accessMode === 'Ministry Domain') {
      return {
        ok: false,
        status: 403,
        code: 'DOMAIN_REQUIRED',
        error: 'This link is limited to authenticated Ministry Domain personnel. Please open it inside the MesobDMS workspace.',
      };
    }
    return { ok: true };
  };

  // Public External Share Link Viewer endpoint (strict allowlisted DTO — never leaks internal state)
  app.get('/api/public/share/:token', (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkPublicShareRateLimit(clientIp)) {
      return res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }

    const token = String(req.params.token || '');
    const doc = findDocumentByShareToken(token);
    if (!doc) {
      return res.status(404).json({
        code: 'LINK_NOT_FOUND',
        error: 'This shared link is invalid, rotated, or no longer available.',
      });
    }

    const check = validatePublicShareAccess(doc);
    if (!check.ok) {
      return res.status(check.status).json({ code: check.code, error: check.error });
    }

    const link = doc.linkShare!;
    const nowIso = new Date().toISOString();
    link.viewCount = (link.viewCount || 0) + 1;
    link.lastAccessedAtIso = nowIso;

    const fingerprint = crypto
      .createHash('sha256')
      .update(link.linkToken, 'utf8')
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();

    appendAudit(state, {
      actorNameEn: `External Viewer (${fingerprint})`,
      actorNameAm: `የውጭ ተመልካች (${fingerprint})`,
      actorRole: 'auditor',
      organizationalUnit: 'External Share Link',
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'EXTERNAL_LINK_VIEWED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Document viewed via external share link (views: ${link.viewCount}, download ${link.allowDownload ? 'enabled' : 'blocked'}).`,
      detailsAm: `ሰነዱ በውጭ ማጋሪያ አገናኝ ታይቷል (ዕይታዎች፡ ${link.viewCount})።`,
    });
    saveStore(state);

    const safePdfDataUrl =
      typeof doc.pdfDataUrl === 'string' && doc.pdfDataUrl.startsWith('data:application/pdf;base64,')
        ? doc.pdfDataUrl
        : null;

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json({
      document: {
        id: doc.id,
        refNumber: doc.refNumber,
        titleEn: doc.titleEn,
        titleAm: doc.titleAm,
        summaryEn: doc.summaryEn,
        summaryAm: doc.summaryAm,
        bodyEn: doc.bodyEn,
        bodyAm: doc.bodyAm,
        category: doc.category,
        classification: doc.classification,
        status: doc.status,
        departmentEn: doc.departmentEn,
        departmentAm: doc.departmentAm,
        version: doc.version,
        updatedAtIso: doc.updatedAtIso,
        legalHold: doc.legalHold,
        mimeType: doc.mimeType,
        fileSizeKb: Math.max(1, Math.round((doc.sizeBytes || 0) / 1024)),
        pdfFileName: safePdfDataUrl ? doc.pdfFileName || `${doc.refNumber}.pdf` : null,
        pdfDataUrl: safePdfDataUrl,
      },
      linkPolicy: {
        accessMode: link.accessMode,
        linkPermission: link.linkPermission,
        allowDownload: link.allowDownload,
        expiresAtIso: link.expiresAtIso,
        tokenFingerprint: fingerprint,
      },
      organization: {
        nameEn: state.settings.organizationNameEn,
        nameAm: state.settings.organizationNameAm,
        useEthiopicNumerals: state.settings.useEthiopicNumerals,
      },
      watermark: state.settings.watermark,
    });
  });

  // Public External Share Link Download / Print Audit Endpoint (enforces allowDownload)
  app.post('/api/public/share/:token/download-log', (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkPublicShareRateLimit(clientIp)) {
      return res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }

    const token = String(req.params.token || '');
    const doc = findDocumentByShareToken(token);
    if (!doc) {
      return res.status(404).json({ code: 'LINK_NOT_FOUND', error: 'Shared link not found.' });
    }
    const check = validatePublicShareAccess(doc);
    if (!check.ok) {
      return res.status(check.status).json({ code: check.code, error: check.error });
    }
    if (!doc.linkShare?.allowDownload) {
      return res.status(403).json({
        code: 'DOWNLOAD_DISABLED',
        error: 'Downloads and exports are disabled on this shared link.',
      });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const format = body.format === 'print' ? 'print' : body.format === 'pdf' ? 'pdf' : 'doc';
    const fingerprint = crypto
      .createHash('sha256')
      .update(doc.linkShare.linkToken, 'utf8')
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();

    appendAudit(state, {
      actorNameEn: `External Viewer (${fingerprint})`,
      actorNameAm: `የውጭ ተመልካች (${fingerprint})`,
      actorRole: 'auditor',
      organizationalUnit: 'External Share Link',
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'EXTERNAL_LINK_DOWNLOADED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `External recipient exported document (${format.toUpperCase()}) via shared link.`,
      detailsAm: `የውጭ ተቀባይ ሰነዱን (${format.toUpperCase()}) በማጋሪያ አገናኝ አውርዷል።`,
    });
    saveStore(state);
    res.json({ ok: true });
  });

  // Document Annotations, Sticky Notes & Threaded Comments
  app.post('/api/documents/:id/annotations', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    const visibility = body.visibility === 'private' ? 'private' : 'shared';

    if (visibility === 'shared' && !canCommentOnDoc(level)) {
      return res.status(403).json({ error: 'Commenter, Editor, or Owner permission required to add shared annotations.' });
    }
    if (visibility === 'private' && !level) {
      return res.status(403).json({ error: 'View permission required to create personal annotations.' });
    }

    const allowedTypes: AnnotationToolType[] = [
      'sticky_note',
      'text_comment',
      'highlight',
      'underline',
      'strikethrough',
      'drawing',
      'text_box',
      'shape',
    ];
    const annType = String(body.type || 'sticky_note') as AnnotationToolType;
    if (!allowedTypes.includes(annType)) {
      return res.status(400).json({ error: 'Invalid annotation type.' });
    }

    const now = new Date().toISOString();
    const content = String(body.content || '').slice(0, 2000);
    const mentions = extractMentions(content);

    const rawPoints = Array.isArray(body.strokePoints)
      ? body.strokePoints
          .slice(0, 400)
          .map((pt: { x?: unknown; y?: unknown }) => ({
            x: Math.min(100, Math.max(0, Number(pt?.x ?? 0))),
            y: Math.min(100, Math.max(0, Number(pt?.y ?? 0))),
          }))
      : undefined;

    const ann: DocumentAnnotation = {
      id: `ann-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      documentId: doc.id,
      type: annType,
      pageNumber: Math.max(1, Number(body.pageNumber || 1)),
      posXPercent: Math.min(95, Math.max(2, Number(body.posXPercent ?? 50))),
      posYPercent: Math.min(95, Math.max(2, Number(body.posYPercent ?? 50))),
      widthPercent: typeof body.widthPercent === 'number' ? Math.min(90, Math.max(4, body.widthPercent)) : undefined,
      heightPercent: typeof body.heightPercent === 'number' ? Math.min(90, Math.max(4, body.heightPercent)) : undefined,
      endXPercent: typeof body.endXPercent === 'number' ? Math.min(98, Math.max(2, body.endXPercent)) : undefined,
      endYPercent: typeof body.endYPercent === 'number' ? Math.min(98, Math.max(2, body.endYPercent)) : undefined,
      color: String(body.color || '#FEF08A').slice(0, 24),
      title: typeof body.title === 'string' ? body.title.slice(0, 120) : undefined,
      content,
      selectedText: typeof body.selectedText === 'string' ? body.selectedText.slice(0, 600) : undefined,
      selectionStart: typeof body.selectionStart === 'number' ? body.selectionStart : undefined,
      selectionEnd: typeof body.selectionEnd === 'number' ? body.selectionEnd : undefined,
      selectionLang: body.selectionLang === 'am' || body.selectionLang === 'en' ? body.selectionLang : undefined,
      strokePoints: rawPoints,
      shapeType: ['arrow', 'rectangle', 'circle'].includes(String(body.shapeType))
        ? (String(body.shapeType) as AnnotationShapeType)
        : undefined,
      visibility,
      status: 'Open',
      authorId: actorUser.id,
      authorNameEn: actorUser.nameEn,
      authorNameAm: actorUser.nameAm,
      createdAtIso: now,
      updatedAtIso: now,
      mentions,
      replies: [],
    };

    if (!Array.isArray(doc.annotations)) doc.annotations = [];
    doc.annotations.push(ann);

    // Notify @mentioned users on shared annotations
    if (visibility === 'shared' && mentions.length > 0) {
      for (const handle of mentions) {
        const mentionedUser = state.users.find(
          (u) => u.username.toLowerCase() === handle || u.id.toLowerCase() === handle
        );
        if (mentionedUser && mentionedUser.id !== actorUser.id) {
          state.notifications.unshift({
            id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            category: 'Document Review and Approval',
            priority: 'High',
            senderEn: actorUser.nameEn,
            senderAm: actorUser.nameAm,
            subjectEn: `Mentioned in ${doc.refNumber}: ${ann.title || ann.type}`,
            subjectAm: `በ${doc.refNumber} ማስታወሻ ላይ ተጠቅሰዋል`,
            messageEn: `${actorUser.nameEn} mentioned @${mentionedUser.username}: "${content.slice(0, 120)}"`,
            messageAm: `${actorUser.nameAm} @${mentionedUser.username} ን ጠቅሰዋል፡ "${content.slice(0, 120)}"`,
            timestampIso: now,
            targetModule: 'documents',
            targetSubItem: 'all',
            targetRef: doc.refNumber,
            read: false,
            dismissed: false,
            emailDeliveryStatus: 'Delivered',
          });
        }
      }
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Collaboration',
      activityCategory: 'Document Access & Modification',
      action: 'ANNOTATION_ADDED',
      targetType: 'DocumentAnnotation',
      targetRef: `${doc.refNumber} (${ann.type})`,
      detailsEn: `Added ${ann.visibility} ${ann.type} on page ${ann.pageNumber}${ann.title ? `: "${ann.title}"` : ''}`,
      detailsAm: `በገጽ ${ann.pageNumber} ላይ ${ann.type} ማስታወሻ ተጨምሯል`,
    });

    saveStore(state);
    broadcastStateUpdate('annotation:created', doc.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/documents/:id/annotations/:annId', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const ann = (doc.annotations || []).find((a) => a.id === req.params.annId);
    if (!ann) return res.status(404).json({ error: 'Annotation not found' });

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);

    if (!canModifyAnnotation(ann, actorUser, level)) {
      return res.status(403).json({ error: 'Not authorized to modify this annotation.' });
    }

    const now = new Date().toISOString();
    if (typeof body.content === 'string') {
      ann.content = body.content.slice(0, 2000);
      ann.mentions = Array.from(new Set([...ann.mentions, ...extractMentions(ann.content)]));
    }
    if (typeof body.title === 'string') ann.title = body.title.slice(0, 120);
    if (typeof body.color === 'string') ann.color = body.color.slice(0, 24);
    if (typeof body.posXPercent === 'number') ann.posXPercent = Math.min(95, Math.max(2, body.posXPercent));
    if (typeof body.posYPercent === 'number') ann.posYPercent = Math.min(95, Math.max(2, body.posYPercent));
    if (typeof body.pageNumber === 'number') ann.pageNumber = Math.max(1, body.pageNumber);
    if (body.status === 'Open' || body.status === 'Resolved') {
      ann.status = body.status;
    }
    ann.updatedAtIso = now;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Collaboration',
      activityCategory: 'Document Access & Modification',
      action: body.status === 'Resolved' ? 'ANNOTATION_RESOLVED' : 'ANNOTATION_UPDATED',
      targetType: 'DocumentAnnotation',
      targetRef: `${doc.refNumber} (${ann.type})`,
      detailsEn: `Updated ${ann.type} (${ann.status})`,
      detailsAm: `የ${ann.type} ማስታወሻ ተዘምኗል (${ann.status})`,
    });

    saveStore(state);
    broadcastStateUpdate('annotation:updated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/documents/:id/annotations/:annId', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const ann = (doc.annotations || []).find((a) => a.id === req.params.annId);
    if (!ann) return res.status(404).json({ error: 'Annotation not found' });

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...body, ...req.query });
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);

    if (!canModifyAnnotation(ann, actorUser, level)) {
      return res.status(403).json({ error: 'Not authorized to delete this annotation.' });
    }

    doc.annotations = (doc.annotations || []).filter((a) => a.id !== req.params.annId);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Collaboration',
      activityCategory: 'Document Access & Modification',
      action: 'ANNOTATION_DELETED',
      targetType: 'DocumentAnnotation',
      targetRef: `${doc.refNumber} (${ann.type})`,
      detailsEn: `Deleted ${ann.type} annotation created by ${ann.authorNameEn}`,
      detailsAm: `በ${ann.authorNameAm} የተፈጠረው ${ann.type} ማስታወሻ ተሰርዟል`,
    });

    saveStore(state);
    broadcastStateUpdate('annotation:deleted', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/annotations/:annId/replies', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const ann = (doc.annotations || []).find((a) => a.id === req.params.annId);
    if (!ann) return res.status(404).json({ error: 'Annotation not found' });

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);

    if (ann.visibility === 'private' && ann.authorId !== actorUser.id) {
      return res.status(403).json({ error: 'Cannot reply to another user’s private annotation.' });
    }
    if (ann.visibility === 'shared' && !canCommentOnDoc(level)) {
      return res.status(403).json({ error: 'Commenter or higher permission required to reply.' });
    }

    const text = String(body.text || '').trim().slice(0, 1500);
    if (!text) return res.status(400).json({ error: 'Reply text cannot be empty.' });

    const now = new Date().toISOString();
    const mentions = extractMentions(text);
    const reply = {
      id: `rep-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      authorId: actorUser.id,
      authorNameEn: actorUser.nameEn,
      authorNameAm: actorUser.nameAm,
      text,
      mentions,
      createdAtIso: now,
    };

    ann.replies.push(reply);
    ann.updatedAtIso = now;

    // Notify original author & mentioned users
    const notifyIds = new Set<string>();
    if (ann.authorId !== actorUser.id) notifyIds.add(ann.authorId);
    for (const handle of mentions) {
      const mUser = state.users.find(
        (u) => u.username.toLowerCase() === handle || u.id.toLowerCase() === handle
      );
      if (mUser && mUser.id !== actorUser.id) notifyIds.add(mUser.id);
    }

    if (ann.visibility === 'shared' && notifyIds.size > 0) {
      state.notifications.unshift({
        id: `ntf-${Date.now()}`,
        category: 'Document Review and Approval',
        priority: mentions.length > 0 ? 'High' : 'Normal',
        senderEn: actorUser.nameEn,
        senderAm: actorUser.nameAm,
        subjectEn: `New Reply on ${doc.refNumber}`,
        subjectAm: `በ${doc.refNumber} አስተያየት ላይ ምላሽ ተሰጥቷል`,
        messageEn: `${actorUser.nameEn}: "${text.slice(0, 120)}"`,
        messageAm: `${actorUser.nameAm}፡ "${text.slice(0, 120)}"`,
        timestampIso: now,
        targetModule: 'documents',
        targetSubItem: 'all',
        targetRef: doc.refNumber,
        read: false,
        dismissed: false,
        emailDeliveryStatus: 'Delivered',
      });
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Collaboration',
      activityCategory: 'Document Access & Modification',
      action: 'ANNOTATION_REPLY_ADDED',
      targetType: 'AnnotationReply',
      targetRef: `${doc.refNumber} (${ann.id})`,
      detailsEn: `Replied on ${ann.type}: "${text.slice(0, 80)}"`,
      detailsAm: `በ${ann.type} ላይ ምላሽ ተሰጥቷል`,
    });

    saveStore(state);
    broadcastStateUpdate('annotation:replied', doc.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/versions', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level) && !rolePerms.moduleMatrix.documentVersionHistory.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Editor or Version Management permission required to upload a new version.' });
    }
    const blockingLock = getBlockingCheckoutLock(doc, actorUser.id);
    if (blockingLock) {
      return res.status(423).json({
        error: `Document is checked out by ${blockingLock.lockedByNameEn}. Cannot upload a new version until checked in.`,
      });
    }
    const now = new Date().toISOString();
    const prevVersion = doc.version;
    const nextVer = incrementMinorVersion(doc.version);
    state.documentVersions.forEach((v) => {
      if (v.documentId === doc.id && v.status === 'Current') {
        v.status = 'Superseded';
      }
    });
    const newBodyEn = typeof body.bodyEn === 'string' && body.bodyEn.trim() ? body.bodyEn : doc.bodyEn;
    const newBodyAm = typeof body.bodyAm === 'string' && body.bodyAm.trim() ? body.bodyAm : doc.bodyAm;
    const newVersion = {
      id: `ver-${Date.now()}`,
      documentId: doc.id,
      versionNumber: nextVer,
      versionLabelEn: String(body.versionLabelEn || 'Revised Edition'),
      versionLabelAm: String(body.versionLabelAm || 'የተሻሻለ እትም'),
      documentNameEn: doc.titleEn,
      documentNameAm: doc.titleAm,
      fileType: doc.mimeType.includes('pdf') ? ('PDF' as const) : ('DOCX' as const),
      modifiedByEn: actorUser.nameEn,
      modifiedByAm: actorUser.nameAm,
      modifiedAtIso: now,
      changeSummaryEn: String(body.changeSummaryEn || 'Uploaded revised content.'),
      changeSummaryAm: String(body.changeSummaryAm || 'የተሻሻለ የሰነድ ይዘት ተጭኗል።'),
      sizeBytes: doc.sizeBytes + 48200,
      status: 'Current' as const,
      bodyEn: newBodyEn,
      bodyAm: newBodyAm,
      checksum: `sha256:${Math.random().toString(16).slice(2, 12)}`,
    };
    state.documentVersions.unshift(newVersion);
    doc.version = nextVer;
    doc.bodyEn = newBodyEn;
    doc.bodyAm = newBodyAm;
    doc.updatedAtIso = now;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Version History',
      activityCategory: 'Document Access & Modification',
      action: 'VERSION_UPLOADED',
      targetType: 'DocumentVersion',
      targetRef: `${doc.refNumber} (${nextVer})`,
      detailsEn: `Uploaded ${nextVer}: ${newVersion.changeSummaryEn}`,
      detailsAm: `አዲስ እትም ${nextVer} ተጭኗል፡ ${newVersion.changeSummaryAm}`,
      beforeState: prevVersion,
      afterState: `${nextVer} (Current)`,
    });
    saveStore(state);
    broadcastStateUpdate('document:version_uploaded', doc.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/versions/:versionId/restore', (req, res) => {
    if (!state.settings.repository?.allowVersionRestore) {
      return res.status(403).json({ error: 'Version restoration is disabled by Enterprise Repository policy.' });
    }
    const doc = state.documents.find((d) => d.id === req.params.id);
    const targetVer = state.documentVersions.find(
      (v) => v.id === req.params.versionId && v.documentId === req.params.id
    );
    if (!doc || !targetVer) return res.status(404).json({ error: 'Version not found' });

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level) && !rolePerms.moduleMatrix.documentVersionHistory.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Editor or Version Management permission required to restore versions.' });
    }
    const blockingLock = getBlockingCheckoutLock(doc, actorUser.id);
    if (blockingLock) {
      return res.status(423).json({
        error: `Document is checked out by ${blockingLock.lockedByNameEn}. Cannot restore versions until checked in.`,
      });
    }

    const now = new Date().toISOString();
    const prevVersion = doc.version;
    const restoredVersionNumber = incrementMinorVersion(doc.version);

    state.documentVersions.forEach((v) => {
      if (v.documentId === doc.id && v.status === 'Current') {
        v.status = 'Superseded';
      }
    });

    const restoredEntry = {
      id: `ver-${Date.now()}`,
      documentId: doc.id,
      versionNumber: restoredVersionNumber,
      versionLabelEn: `Restored from ${targetVer.versionNumber}`,
      versionLabelAm: `ከ${targetVer.versionNumber} የተመለሰ እትም`,
      documentNameEn: doc.titleEn,
      documentNameAm: doc.titleAm,
      fileType: targetVer.fileType,
      modifiedByEn: actorUser.nameEn,
      modifiedByAm: actorUser.nameAm,
      modifiedAtIso: now,
      changeSummaryEn: `Restored document state to ${targetVer.versionNumber} (${targetVer.versionLabelEn}).`,
      changeSummaryAm: `የሰነዱ ይዘት ወደ እትም ${targetVer.versionNumber} (${targetVer.versionLabelAm}) ተመልሷል።`,
      sizeBytes: targetVer.sizeBytes,
      status: 'Current' as const,
      restoredFromVersion: targetVer.versionNumber,
      bodyEn: targetVer.bodyEn,
      bodyAm: targetVer.bodyAm,
      checksum: targetVer.checksum,
    };

    state.documentVersions.unshift(restoredEntry);
    doc.version = restoredVersionNumber;
    doc.bodyEn = targetVer.bodyEn;
    doc.bodyAm = targetVer.bodyAm;
    doc.sizeBytes = targetVer.sizeBytes;
    doc.updatedAtIso = now;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Version History',
      activityCategory: 'Version Restoration',
      action: 'VERSION_RESTORED',
      targetType: 'DocumentVersion',
      targetRef: `${doc.refNumber} (${restoredVersionNumber})`,
      detailsEn: `Restored ${doc.refNumber} from ${targetVer.versionNumber} as new ${restoredVersionNumber}.`,
      detailsAm: `${doc.refNumber} ከ${targetVer.versionNumber} ወደ አዲስ እትም ${restoredVersionNumber} ተመልሷል።`,
      beforeState: prevVersion,
      afterState: `${restoredVersionNumber} (Restored from ${targetVer.versionNumber})`,
    });

    state.notifications.unshift({
      id: `ntf-${Date.now()}`,
      category: 'Document Review and Approval',
      priority: 'High',
      senderEn: actorUser.nameEn,
      senderAm: actorUser.nameAm,
      subjectEn: `Document Restored: ${doc.refNumber} (${restoredVersionNumber})`,
      subjectAm: `ሰነድ ተመልሷል፡ ${doc.refNumber} (${restoredVersionNumber})`,
      messageEn: `Restored from historical version ${targetVer.versionNumber}.`,
      messageAm: `ከቀድሞው እትም ${targetVer.versionNumber} ወደ አዲስ እትም ተመልሷል።`,
      timestampIso: now,
      targetModule: 'documents',
      targetSubItem: 'version_history',
      targetRef: doc.refNumber,
      read: false,
      dismissed: false,
      emailDeliveryStatus: 'Delivered',
    });

    saveStore(state);
    broadcastStateUpdate('document:version_restored', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/audit-event', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Version History',
      activityCategory: 'Document Access & Modification',
      action: String(body.action || 'DOCUMENT_DOWNLOADED'),
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: String(body.detailsEn || `Accessed or downloaded ${doc.refNumber}`),
      detailsAm: String(body.detailsAm || `${doc.refNumber} ታይቷል ወይም ወርዷል`),
    });
    saveStore(state);
    broadcastStateUpdate('document:audit_logged', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/scan', (req, res) => {
    if (!state.settings.repository?.enableQrTracking) {
      return res.status(403).json({ error: 'Physical QR custody tracking is disabled in Enterprise Settings.' });
    }
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!level && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Access denied to update physical custody for this document.' });
    }

    const { status, locationEn, locationAm, custodianEn, custodianAm, scanMethod } = body as {
      status?: PhysicalCustodyStatus;
      locationEn?: string;
      locationAm?: string;
      custodianEn?: string;
      custodianAm?: string;
      scanMethod?: string;
    };

    const allowedStatuses: PhysicalCustodyStatus[] = ['In Vault', 'Checked Out', 'In Transit', 'Archived Physical'];
    const nextStatus: PhysicalCustodyStatus = status && allowedStatuses.includes(status)
      ? status
      : doc.physicalCustody?.status || 'In Vault';
    const now = new Date().toISOString();
    const prevStatus = doc.physicalCustody?.status || 'In Vault';

    doc.physicalCustody = {
      locationEn: String(locationEn || doc.physicalCustody?.locationEn || 'Central Sovereign Vault'),
      locationAm: String(locationAm || doc.physicalCustody?.locationAm || 'ማዕከላዊ መዝገብ ቤት'),
      custodianEn: String(custodianEn || actorUser.nameEn || doc.ownerNameEn),
      custodianAm: String(custodianAm || actorUser.nameAm || doc.ownerNameAm),
      status: nextStatus,
      lastScannedAtIso: now,
      lastScannedByEn: actorUser.nameEn,
      lastScannedByAm: actorUser.nameAm,
    };

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_QR_SCANNED',
      targetType: 'PhysicalDocument',
      targetRef: `${doc.refNumber} (${doc.trackingCode || doc.id})`,
      detailsEn: `Physical QR scan (${scanMethod || 'UI Scanner'}): ${nextStatus} at ${doc.physicalCustody.locationEn}`,
      detailsAm: `የሰነድ QR ኮድ ተነቧል፡ ${nextStatus} (${doc.physicalCustody.locationAm})`,
      beforeState: prevStatus,
      afterState: nextStatus,
    });

    saveStore(state);
    broadcastStateUpdate('document:qr_scanned', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/sign', (req, res) => {
    if (!state.settings.repository?.enableVisualSignatures) {
      return res.status(403).json({ error: 'Visual PDF signature overlays are disabled in Enterprise Settings.' });
    }
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const { signerId, actorId, actorRole, posXPercent, posYPercent, pageNumber, signatureDataUrl } = req.body || {};
    const role = state.rbacMatrix.find((r) => r.roleId === actorRole);
    const isAuthorized = Boolean(
      role &&
        (role.moduleMatrix.documentManagement.approve ||
          role.moduleMatrix.documentManagement.manage ||
          role.permissions.correspondenceApprove)
    );
    if (!isAuthorized) {
      return res.status(403).json({ error: 'Active role is not authorized to digitally sign documents.' });
    }

    const effectiveSignerId = signerId || actorId;
    const signer = state.users.find((u) => u.id === effectiveSignerId) || state.users.find((u) => u.roleId === actorRole);
    if (!signer) {
      return res.status(404).json({ error: 'Authorized signer profile not found.' });
    }

    const resolvedSig = isSafeSignatureDataUrl(signatureDataUrl)
      ? signatureDataUrl
      : signer.storedSignatureDataUrl;
    if (!resolvedSig || !isSafeSignatureDataUrl(resolvedSig)) {
      return res.status(400).json({ error: 'No valid stored profile signature found for signer.' });
    }

    const now = new Date().toISOString();
    const clampedX = Math.min(88, Math.max(4, Number(posXPercent ?? 62)));
    const clampedY = Math.min(90, Math.max(6, Number(posYPercent ?? 74)));
    const hash = crypto
      .createHash('sha256')
      .update(`${doc.id}|${doc.version}|${signer.id}|${now}|${resolvedSig.slice(0, 64)}`)
      .digest('hex')
      .slice(0, 16);

    const sigEntry = {
      id: `sig-${Date.now()}`,
      documentId: doc.id,
      versionNumber: doc.version,
      signerId: signer.id,
      signerNameEn: signer.nameEn,
      signerNameAm: signer.nameAm,
      signerTitleEn: signer.jobTitleEn || role!.labelEn,
      signerTitleAm: signer.jobTitleAm || role!.labelAm,
      signerRole: role!.roleId,
      signatureDataUrl: resolvedSig,
      signedAtIso: now,
      verificationHash: `sha256:${hash}`,
      posXPercent: clampedX,
      posYPercent: clampedY,
      pageNumber: Math.max(1, Number(pageNumber || 1)),
    };

    if (!Array.isArray(doc.signatures)) doc.signatures = [];
    doc.signatures.push(sigEntry);
    doc.updatedAtIso = now;

    appendAudit(state, {
      actorNameEn: signer.nameEn,
      actorNameAm: signer.nameAm,
      actorRole: role!.roleId,
      organizationalUnit: signer.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'DOCUMENT_DIGITALLY_SIGNED',
      targetType: 'Document',
      targetRef: `${doc.refNumber} (${doc.version})`,
      detailsEn: `Applied stored profile digital signature to ${doc.refNumber} (${sigEntry.verificationHash})`,
      detailsAm: `በ${doc.refNumber} ላይ ዲጂታል ፊርማ ተፈርሟል (${sigEntry.verificationHash})`,
      afterState: `${doc.signatures.length} signature(s)`,
    });

    state.notifications.unshift({
      id: `ntf-${Date.now()}`,
      category: 'Document Review and Approval',
      priority: 'Normal',
      senderEn: signer.nameEn,
      senderAm: signer.nameAm,
      subjectEn: `PDF Digitally Signed: ${doc.refNumber}`,
      subjectAm: `ሰነድ በዲጂታል ፊርማ ጸድቋል፡ ${doc.refNumber}`,
      messageEn: `${signer.nameEn} placed an official visual signature on ${doc.version}.`,
      messageAm: `${signer.nameAm} በ${doc.version} ላይ ኦፊሴላዊ ዲጂታል ፊርማ አስቀምጠዋል።`,
      timestampIso: now,
      targetModule: 'documents',
      targetSubItem: 'all',
      targetRef: doc.refNumber,
      read: false,
      dismissed: false,
      emailDeliveryStatus: 'Delivered',
    });

    saveStore(state);
    broadcastStateUpdate('document:signed', doc.id);
    res.status(201).json(sanitizeStateForUser(state, String(actorId || signer.id)));
  });

  // Multi-Stage Digital Signature Workflows (Sequential & Parallel)
  app.post('/api/documents/:id/signature-workflows', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level) && !rolePerms.moduleMatrix.documentManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Editor or Owner permission required to request document signatures.' });
    }

    const mode: SignatureWorkflowMode = body.mode === 'parallel' ? 'parallel' : 'sequential';
    const rawStages = Array.isArray(body.stages) ? body.stages : [];
    if (rawStages.length === 0) {
      return res.status(400).json({ error: 'At least one stakeholder signer is required.' });
    }
    if (rawStages.length > 20) {
      return res.status(400).json({ error: 'Maximum 20 signers allowed per signature workflow.' });
    }

    const now = new Date().toISOString();
    const seenSigners = new Set<string>();
    const stages: SignatureWorkflowStage[] = [];
    for (let idx = 0; idx < rawStages.length; idx += 1) {
      const item = (rawStages[idx] || {}) as Record<string, unknown>;
      const signerId = String(item.signerId || '').trim();
      const signer = state.users.find((u) => u.id === signerId && u.active);
      if (!signer) {
        return res.status(400).json({ error: `Invalid or inactive signer at stage ${idx + 1}.` });
      }
      if (seenSigners.has(signer.id)) {
        return res.status(400).json({ error: `Duplicate signer "${signer.nameEn}" is not allowed in the same workflow.` });
      }
      seenSigners.add(signer.id);
      const isInitialActive = mode === 'parallel' || idx === 0;
      const defaultLabelEn = idx === rawStages.length - 1 ? 'Final Approver' : idx === 0 ? 'Initial Reviewer' : `Stage ${idx + 1} Signer`;
      const defaultLabelAm = idx === rawStages.length - 1 ? 'የመጨረሻ አጽዳቂ' : idx === 0 ? 'የመጀመሪያ ገምጋሚ' : `ደረጃ ${idx + 1} ፈራሚ`;
      stages.push({
        id: `sigstg-${Date.now()}-${idx + 1}`,
        order: idx + 1,
        signerId: signer.id,
        signerNameEn: signer.nameEn,
        signerNameAm: signer.nameAm,
        signerTitleEn: signer.jobTitleEn || signer.roleId,
        signerTitleAm: signer.jobTitleAm || signer.roleId,
        signerRole: signer.roleId,
        stageLabelEn: String(item.stageLabelEn || defaultLabelEn).trim().slice(0, 80),
        stageLabelAm: String(item.stageLabelAm || item.stageLabelEn || defaultLabelAm).trim().slice(0, 80),
        required: item.required !== false,
        status: isInitialActive ? 'Active' : 'Queued',
        notifiedAtIso: isInitialActive ? now : undefined,
      });
    }

    const titleEn = String(body.titleEn || `Signature Request — ${doc.refNumber}`).trim().slice(0, 160);
    const titleAm = String(body.titleAm || `የፊርማ ጥያቄ — ${doc.refNumber}`).trim().slice(0, 160);
    const messageEn = typeof body.messageEn === 'string' ? body.messageEn.trim().slice(0, 500) : undefined;
    const messageAm = typeof body.messageAm === 'string' ? body.messageAm.trim().slice(0, 500) : undefined;
    const dueDateIso = typeof body.dueDateIso === 'string' && body.dueDateIso.trim() ? body.dueDateIso.trim() : undefined;

    const sigWorkflow: DocumentSignatureWorkflow = {
      id: `sigwf-${Date.now()}`,
      documentId: doc.id,
      documentVersion: doc.version,
      titleEn,
      titleAm,
      mode,
      status: 'In Progress',
      requesterId: actorUser.id,
      requesterNameEn: actorUser.nameEn,
      requesterNameAm: actorUser.nameAm,
      createdAtIso: now,
      updatedAtIso: now,
      dueDateIso,
      messageEn,
      messageAm,
      stages,
    };

    if (!Array.isArray(doc.signatureWorkflows)) doc.signatureWorkflows = [];
    doc.signatureWorkflows.unshift(sigWorkflow);
    if (doc.status === 'Active') doc.status = 'In Review';
    doc.updatedAtIso = now;

    const activeStages = stages.filter((s) => s.status === 'Active');
    for (const st of activeStages) {
      state.notifications.unshift({
        id: `notif-sigreq-${Date.now()}-${st.order}`,
        category: 'Document Review and Approval',
        priority: 'High',
        senderEn: actorUser.nameEn,
        senderAm: actorUser.nameAm,
        subjectEn: `Signature Requested (${mode}): ${doc.refNumber}`,
        subjectAm: `የዲጂታል ፊርማ ጥያቄ፡ ${doc.refNumber}`,
        messageEn: `${actorUser.nameEn} requested your signature as "${st.stageLabelEn}" on "${doc.titleEn}" (${mode === 'sequential' ? `Stage ${st.order} of ${stages.length}` : 'Parallel signing'}).`,
        messageAm: `${actorUser.nameAm} በ"${doc.titleAm}" ላይ እንደ "${st.stageLabelAm}" እንዲፈርሙ ጠይቀዋል።`,
        timestampIso: now,
        targetModule: 'documents',
        targetSubItem: 'all',
        targetRef: doc.refNumber,
        read: false,
        dismissed: false,
        emailDeliveryStatus: 'Delivered',
      });
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'SIGNATURE_WORKFLOW_STARTED',
      targetType: 'Document',
      targetRef: `${doc.refNumber} (${doc.version})`,
      detailsEn: `Started ${mode} signature workflow "${titleEn}" with ${stages.length} stakeholder(s): ${stages.map((s) => s.signerNameEn).join(mode === 'sequential' ? ' → ' : ', ')}`,
      detailsAm: `ባለ ${stages.length} ደረጃ (${mode}) የዲጂታል ፊርማ ሂደት ተጀምሯል`,
      afterState: 'In Progress',
    });

    saveStore(state);
    broadcastStateUpdate('document:signature_workflow_created', doc.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/signature-workflows/:wfId/respond', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const sigWf = (doc.signatureWorkflows || []).find((w) => w.id === req.params.wfId);
    if (!sigWf) return res.status(404).json({ error: 'Signature workflow not found' });
    if (sigWf.status !== 'In Progress') {
      return res.status(400).json({ error: `Signature workflow is already ${sigWf.status}.` });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    const stageId = String(body.stageId || '').trim();
    const decision = String(body.decision || '').trim();
    if (decision !== 'sign' && decision !== 'decline') {
      return res.status(400).json({ error: 'Decision must be "sign" or "decline".' });
    }

    const stage = stageId
      ? sigWf.stages.find((s) => s.id === stageId)
      : sigWf.stages.find((s) => s.signerId === actorUser.id && s.status === 'Active');
    if (!stage) {
      return res.status(404).json({ error: 'Signature stage not found.' });
    }
    if (stage.status !== 'Active') {
      return res.status(400).json({
        error:
          stage.status === 'Queued'
            ? 'This stage is queued waiting for previous sequential signers.'
            : `Stage is already ${stage.status}.`,
      });
    }
    if (stage.signerId !== actorUser.id && roleId !== 'super_admin') {
      return res.status(403).json({
        error: `Only assigned signer (${stage.signerNameEn}) can respond to this stage.`,
      });
    }

    const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 400) : '';
    const now = new Date().toISOString();
    stage.respondedAtIso = now;
    if (comment) stage.comment = comment;

    if (decision === 'decline') {
      stage.status = 'Declined';
      sigWf.status = 'Declined';
      sigWf.updatedAtIso = now;
      for (const s of sigWf.stages) {
        if (s.status === 'Queued' || s.status === 'Active') {
          s.status = 'Cancelled';
        }
      }
      state.notifications.unshift({
        id: `notif-sigdec-${Date.now()}`,
        category: 'Document Review and Approval',
        priority: 'Urgent',
        senderEn: actorUser.nameEn,
        senderAm: actorUser.nameAm,
        subjectEn: `Signature Declined: ${doc.refNumber}`,
        subjectAm: `የፊርማ ጥያቄ ውድቅ ተደረገ፡ ${doc.refNumber}`,
        messageEn: `${actorUser.nameEn} declined stage "${stage.stageLabelEn}" on "${doc.titleEn}"${comment ? `: ${comment}` : '.'}`,
        messageAm: `${actorUser.nameAm} በ"${doc.titleAm}" ላይ የ"${stage.stageLabelAm}" ፊርማን ውድቅ አድርገዋል።`,
        timestampIso: now,
        targetModule: 'documents',
        targetSubItem: 'all',
        targetRef: doc.refNumber,
        read: false,
        dismissed: false,
        emailDeliveryStatus: 'Delivered',
      });
      appendAudit(state, {
        actorNameEn: actorUser.nameEn,
        actorNameAm: actorUser.nameAm,
        actorRole: roleId,
        organizationalUnit: actorUser.organizationalUnit,
        module: 'Document Management',
        activityCategory: 'Workflow Assignment & Approval',
        action: 'SIGNATURE_WORKFLOW_DECLINED',
        targetType: 'Document',
        targetRef: `${doc.refNumber} (${doc.version})`,
        detailsEn: `Declined stage ${stage.order} (${stage.stageLabelEn}) in "${sigWf.titleEn}"${comment ? ` — ${comment}` : ''}`,
        detailsAm: `ደረጃ ${stage.order} (${stage.stageLabelAm}) ፊርማ ውድቅ ተደርጓል`,
        beforeState: 'In Progress',
        afterState: 'Declined',
      });
    } else {
      const signerProfile = state.users.find((u) => u.id === stage.signerId) || actorUser;
      const customSig = isSafeSignatureDataUrl(body.signatureDataUrl) ? body.signatureDataUrl : undefined;
      const safeName = signerProfile.nameEn.replace(/[<>&"']/g, '');
      const fallbackSvg = `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="64"><text x="12" y="42" font-family="Georgia,serif" font-style="italic" font-size="22" fill="#064e3b">${safeName}</text></svg>`,
      )}`;
      const resolvedSig =
        customSig ||
        (isSafeSignatureDataUrl(signerProfile.storedSignatureDataUrl)
          ? signerProfile.storedSignatureDataUrl
          : fallbackSvg);

      const hash = crypto
        .createHash('sha256')
        .update(`${doc.id}|${doc.version}|${sigWf.id}|${stage.id}|${actorUser.id}|${now}`)
        .digest('hex')
        .slice(0, 16);
      const verificationHash = `sha256:${hash}`;
      const sigId = `sig-${Date.now()}-${stage.order}`;

      if (!Array.isArray(doc.signatures)) doc.signatures = [];
      const existingCount = doc.signatures.length;
      doc.signatures.push({
        id: sigId,
        documentId: doc.id,
        versionNumber: doc.version,
        signerId: signerProfile.id,
        signerNameEn: signerProfile.nameEn,
        signerNameAm: signerProfile.nameAm,
        signerTitleEn: stage.stageLabelEn || signerProfile.jobTitleEn || 'Authorized Signer',
        signerTitleAm: stage.stageLabelAm || signerProfile.jobTitleAm || 'ፈራሚ',
        signerRole: signerProfile.roleId,
        signatureDataUrl: resolvedSig,
        signedAtIso: now,
        verificationHash,
        posXPercent: 10 + (existingCount % 2) * 44,
        posYPercent: Math.min(86, 62 + Math.floor(existingCount / 2) * 14),
        pageNumber: 1,
      });

      stage.status = 'Signed';
      stage.signatureId = sigId;
      stage.verificationHash = verificationHash;
      sigWf.updatedAtIso = now;

      if (sigWf.mode === 'sequential') {
        const nextQueued = sigWf.stages
          .filter((s) => s.status === 'Queued')
          .sort((a, b) => a.order - b.order)[0];
        if (nextQueued) {
          nextQueued.status = 'Active';
          nextQueued.notifiedAtIso = now;
          state.notifications.unshift({
            id: `notif-signext-${Date.now()}-${nextQueued.order}`,
            category: 'Document Review and Approval',
            priority: 'High',
            senderEn: actorUser.nameEn,
            senderAm: actorUser.nameAm,
            subjectEn: `Your Turn to Sign (Stage ${nextQueued.order}/${sigWf.stages.length}): ${doc.refNumber}`,
            subjectAm: `የፊርማ ተራዎ ደርሷል (ደረጃ ${nextQueued.order}/${sigWf.stages.length})፡ ${doc.refNumber}`,
            messageEn: `${stage.signerNameEn} signed "${doc.titleEn}". Stage ${nextQueued.order} (${nextQueued.stageLabelEn}) is now active for your signature.`,
            messageAm: `${stage.signerNameAm} ፈርመዋል። ደረጃ ${nextQueued.order} (${nextQueued.stageLabelAm}) ለእርስዎ ፊርማ ዝግጁ ነው።`,
            timestampIso: now,
            targetModule: 'documents',
            targetSubItem: 'all',
            targetRef: doc.refNumber,
            read: false,
            dismissed: false,
            emailDeliveryStatus: 'Delivered',
          });
        }
      }

      const allRequiredSigned = sigWf.stages
        .filter((s) => s.required)
        .every((s) => s.status === 'Signed');
      if (allRequiredSigned) {
        sigWf.status = 'Completed';
        sigWf.completedAtIso = now;
        for (const s of sigWf.stages) {
          if (s.status === 'Queued' || s.status === 'Active') {
            s.status = 'Cancelled';
          }
        }
        if (doc.status === 'In Review') doc.status = 'Active';
        state.notifications.unshift({
          id: `notif-sigdone-${Date.now()}`,
          category: 'Document Review and Approval',
          priority: 'Normal',
          senderEn: actorUser.nameEn,
          senderAm: actorUser.nameAm,
          subjectEn: `All Signatures Completed: ${doc.refNumber}`,
          subjectAm: `ሁሉም ፊርማዎች ተጠናቀቁ፡ ${doc.refNumber}`,
          messageEn: `Signature workflow "${sigWf.titleEn}" on "${doc.titleEn}" is complete.`,
          messageAm: `በ"${doc.titleAm}" ላይ የተጀመረው የፊርማ ሂደት ተጠናቋል።`,
          timestampIso: now,
          targetModule: 'documents',
          targetSubItem: 'all',
          targetRef: doc.refNumber,
          read: false,
          dismissed: false,
          emailDeliveryStatus: 'Delivered',
        });
      }

      appendAudit(state, {
        actorNameEn: actorUser.nameEn,
        actorNameAm: actorUser.nameAm,
        actorRole: roleId,
        organizationalUnit: actorUser.organizationalUnit,
        module: 'Document Management',
        activityCategory: 'Workflow Assignment & Approval',
        action: allRequiredSigned ? 'SIGNATURE_WORKFLOW_COMPLETED' : 'SIGNATURE_STAGE_SIGNED',
        targetType: 'Document',
        targetRef: `${doc.refNumber} (${doc.version})`,
        detailsEn: `Signed stage ${stage.order}/${sigWf.stages.length} (${stage.stageLabelEn}) in "${sigWf.titleEn}" (${verificationHash})${comment ? ` — ${comment}` : ''}`,
        detailsAm: `ደረጃ ${stage.order}/${sigWf.stages.length} (${stage.stageLabelAm}) ፊርማ ተፈርሟል (${verificationHash})`,
        afterState: sigWf.status,
      });
    }

    doc.updatedAtIso = now;
    saveStore(state);
    broadcastStateUpdate('document:signature_workflow_updated', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/documents/:id/signature-workflows/:wfId/remind', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const sigWf = (doc.signatureWorkflows || []).find((w) => w.id === req.params.wfId);
    if (!sigWf) return res.status(404).json({ error: 'Signature workflow not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level) && sigWf.requesterId !== actorUser.id && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Not authorized to send signature reminders.' });
    }
    const activeStages = sigWf.stages.filter((s) => s.status === 'Active');
    const now = new Date().toISOString();
    for (const st of activeStages) {
      st.notifiedAtIso = now;
      state.notifications.unshift({
        id: `notif-sigrem-${Date.now()}-${st.order}`,
        category: 'Deadline Reminders',
        priority: 'High',
        senderEn: actorUser.nameEn,
        senderAm: actorUser.nameAm,
        subjectEn: `Reminder: Signature Needed on ${doc.refNumber}`,
        subjectAm: `ማሳሰቢያ፡ በ${doc.refNumber} ላይ ፊርማ ይጠበቃል`,
        messageEn: `Friendly reminder to sign stage ${st.order} (${st.stageLabelEn}) of "${sigWf.titleEn}".`,
        messageAm: `በ"${sigWf.titleAm}" ደረጃ ${st.order} (${st.stageLabelAm}) ላይ እንዲፈርሙ ማሳሰቢያ ተልኳል።`,
        timestampIso: now,
        targetModule: 'documents',
        targetSubItem: 'all',
        targetRef: doc.refNumber,
        read: false,
        dismissed: false,
        emailDeliveryStatus: 'Delivered',
      });
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'SIGNATURE_REMINDER_SENT',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Sent signature reminder to ${activeStages.map((s) => s.signerNameEn).join(', ') || 'none'}`,
      detailsAm: `የፊርማ ማሳሰቢያ ተልኳል`,
    });
    saveStore(state);
    broadcastStateUpdate('document:signature_reminder', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/documents/:id/signature-workflows/:wfId', (req, res) => {
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const sigWf = (doc.signatureWorkflows || []).find((w) => w.id === req.params.wfId);
    if (!sigWf) return res.status(404).json({ error: 'Signature workflow not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    const level = resolveEffectiveDocPermission(doc, actorUser, rolePerms, state);
    if (!canEditDoc(level) && sigWf.requesterId !== actorUser.id && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Not authorized to remove this signature workflow.' });
    }
    doc.signatureWorkflows = (doc.signatureWorkflows || []).filter((w) => w.id !== sigWf.id);
    doc.updatedAtIso = new Date().toISOString();
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'SIGNATURE_WORKFLOW_REMOVED',
      targetType: 'Document',
      targetRef: doc.refNumber,
      detailsEn: `Cancelled/removed signature workflow "${sigWf.titleEn}"`,
      detailsAm: `የፊርማ ሂደት "${sigWf.titleAm}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('document:signature_workflow_deleted', doc.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Correspondence CRUD + Stage Transitions
  app.post('/api/correspondence', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.correspondence.create && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Active role lacks permission to create correspondence.' });
    }
    const now = new Date().toISOString();
    const seq = String(145 + state.correspondence.length).padStart(4, '0');
    const dueMs = Date.now() + Number(body.slaBusinessDays || state.settings.defaultSlaBusinessDays) * 86400000;
    const assignee = state.users.find((u) => u.id === String(body.assignedToId || 'usr-1')) || state.users[0];
    const item = {
      id: `cor-${Date.now()}`,
      refNumber: `${state.settings.letterRefPrefix}/04/2019/${seq}`,
      direction: (body.direction as 'Incoming' | 'Outgoing' | 'Internal') || 'Outgoing',
      subjectEn: String(body.subjectEn || 'Official Correspondence'),
      subjectAm: String(body.subjectAm || body.subjectEn || 'ኦፊሴላዊ ደብዳቤ'),
      bodyEn: String(body.bodyEn || ''),
      bodyAm: String(body.bodyAm || ''),
      senderEn: String(body.senderEn || state.settings.organizationNameEn),
      senderAm: String(body.senderAm || state.settings.organizationNameAm),
      recipientEn: String(body.recipientEn || 'External Institution'),
      recipientAm: String(body.recipientAm || 'ተቀባይ ተቋም'),
      priority: (body.priority as 'Urgent' | 'High' | 'Normal') || 'Normal',
      stage: (body.stage as CorrespondenceStage) || 'Draft',
      channel: (body.channel as 'Internal Portal' | 'Official Email' | 'Physical Courier' | 'Diplomatic Pouch') ||
        state.settings.correspondenceWorkflow?.defaultDispatchChannel ||
        'Internal Portal',
      assignedToId: assignee.id,
      assignedToEn: String(body.assignedToEn || assignee.nameEn),
      assignedToAm: String(body.assignedToAm || assignee.nameAm),
      createdAtIso: now,
      dueDateIso: typeof body.dueDateIso === 'string' && body.dueDateIso ? body.dueDateIso : new Date(dueMs).toISOString(),
      slaBusinessDays: Number(body.slaBusinessDays || state.settings.defaultSlaBusinessDays),
      isTemplate: Boolean(body.isTemplate),
      history: [
        {
          stage: (body.stage as CorrespondenceStage) || 'Draft',
          actorEn: actorUser.nameEn,
          actorAm: actorUser.nameAm,
          timestampIso: now,
          commentEn: 'Correspondence created in DMS.',
          commentAm: 'ደብዳቤው በስርዓቱ ውስጥ ተፈጥሯል።',
        },
      ],
    };
    state.correspondence.unshift(item);

    // Auto-trigger matching published Visual Workflow SOP for non-template correspondence
    if (!item.isTemplate && Array.isArray(state.visualWorkflows)) {
      const matchingVisualWf = state.visualWorkflows.find(
        (vw) =>
          vw.status === 'Published' &&
          vw.autoTriggerOnCorrespondence &&
          (!vw.autoTriggerDirection ||
            vw.autoTriggerDirection === 'All' ||
            vw.autoTriggerDirection === item.direction)
      );
      if (matchingVisualWf) {
        startVisualWorkflowExecution(state, matchingVisualWf, actorUser, {
          sourceType: 'Correspondence',
          sourceId: item.id,
          sourceRef: item.refNumber,
          subjectEn: item.subjectEn,
          subjectAm: item.subjectAm,
          documentType: `${item.direction} Letter`,
          direction: item.direction,
          priority: item.priority,
          classification: 'Internal',
          departmentNameEn: actorUser.departmentEn,
        });
      }
    }

    if (item.stage === 'Review' || item.stage === 'Approve') {
      state.workflows.unshift({
        id: `wf-${Date.now()}`,
        titleEn: `Review/Approve ${item.refNumber}: ${item.subjectEn}`,
        titleAm: `ግምገማ/ማጽደቅ ${item.refNumber}፡ ${item.subjectAm}`,
        sourceType: 'Correspondence',
        sourceRef: item.refNumber,
        requesterEn: actorUser.nameEn,
        requesterAm: actorUser.nameAm,
        assigneeId: item.assignedToId,
        assigneeEn: item.assignedToEn,
        assigneeAm: item.assignedToAm,
        status: 'Pending',
        priority: item.priority,
        slaDueIso: item.dueDateIso,
        createdAtIso: now,
        sopTriggered: false,
        routingRuleEn: 'Auto-routed via Correspondence Composer',
        routingRuleAm: 'ከደብዳቤ ማዘጋጃ በቀጥታ የተላለፈ',
      });
      state.notifications.unshift({
        id: `ntf-${Date.now()}`,
        category: item.direction === 'Incoming' ? 'Incoming Correspondence' : 'Workflow Tasks',
        priority: item.priority,
        senderEn: actorUser.nameEn,
        senderAm: actorUser.nameAm,
        subjectEn: `New Correspondence Routed: ${item.refNumber}`,
        subjectAm: `አዲስ ደብዳቤ ተመድቧል፡ ${item.refNumber}`,
        messageEn: item.subjectEn,
        messageAm: item.subjectAm,
        timestampIso: now,
        targetModule: 'correspondence',
        targetSubItem: item.direction === 'Incoming' ? 'inbox_incoming' : 'inbox_outgoing',
        targetRef: item.refNumber,
        read: false,
        dismissed: false,
        emailDeliveryStatus: 'Delivered',
      });
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Correspondence',
      activityCategory: 'Correspondence Forwarding',
      action: 'CORRESPONDENCE_CREATED',
      targetType: 'Correspondence',
      targetRef: item.refNumber,
      detailsEn: `Created ${item.direction} correspondence (${item.stage})`,
      detailsAm: `${item.direction} ደብዳቤ (${item.stage}) ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('correspondence:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/correspondence/:id', (req, res) => {
    const item = state.correspondence.find((c) => c.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Correspondence not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.correspondence.edit && !rolePerms.moduleMatrix.correspondence.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Edit permission required to update correspondence.' });
    }
    if (!item.isTemplate && ['Dispatch', 'Acknowledge', 'Closed'].includes(item.stage)) {
      return res.status(400).json({ error: 'Dispatched or closed correspondence cannot be edited directly.' });
    }

    if (typeof body.subjectEn === 'string' && body.subjectEn.trim()) item.subjectEn = body.subjectEn.trim();
    if (typeof body.subjectAm === 'string' && body.subjectAm.trim()) item.subjectAm = body.subjectAm.trim();
    if (typeof body.bodyEn === 'string') item.bodyEn = body.bodyEn;
    if (typeof body.bodyAm === 'string') item.bodyAm = body.bodyAm;
    if (typeof body.senderEn === 'string' && body.senderEn.trim()) item.senderEn = body.senderEn.trim();
    if (typeof body.senderAm === 'string' && body.senderAm.trim()) item.senderAm = body.senderAm.trim();
    if (typeof body.recipientEn === 'string' && body.recipientEn.trim()) item.recipientEn = body.recipientEn.trim();
    if (typeof body.recipientAm === 'string' && body.recipientAm.trim()) item.recipientAm = body.recipientAm.trim();
    if (body.direction && ['Incoming', 'Outgoing', 'Internal'].includes(String(body.direction))) {
      item.direction = String(body.direction) as 'Incoming' | 'Outgoing' | 'Internal';
    }
    if (body.channel && ['Internal Portal', 'Official Email', 'Physical Courier', 'Diplomatic Pouch'].includes(String(body.channel))) {
      item.channel = String(body.channel) as 'Internal Portal' | 'Official Email' | 'Physical Courier' | 'Diplomatic Pouch';
    }
    if (body.priority && ['Urgent', 'High', 'Normal'].includes(String(body.priority))) {
      item.priority = String(body.priority) as 'Urgent' | 'High' | 'Normal';
    }
    if (typeof body.dueDateIso === 'string' && body.dueDateIso.trim()) {
      item.dueDateIso = body.dueDateIso.trim();
    }
    if (typeof body.assignedToId === 'string' && body.assignedToId.trim()) {
      const assignee = state.users.find((u) => u.id === body.assignedToId);
      if (assignee) {
        item.assignedToId = assignee.id;
        item.assignedToEn = assignee.nameEn;
        item.assignedToAm = assignee.nameAm;
      }
    }

    item.history.push({
      stage: item.stage,
      actorEn: actorUser.nameEn,
      actorAm: actorUser.nameAm,
      timestampIso: new Date().toISOString(),
      commentEn: 'Updated correspondence details and routing metadata.',
      commentAm: 'የደብዳቤው ዝርዝር እና መምሪያ መረጃ ተዘምኗል።',
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Correspondence',
      activityCategory: 'Correspondence Forwarding',
      action: 'CORRESPONDENCE_UPDATED',
      targetType: 'Correspondence',
      targetRef: item.refNumber,
      detailsEn: `Updated "${item.subjectEn}" (${item.priority}, ${item.channel})`,
      detailsAm: `"${item.subjectAm}" ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('correspondence:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/correspondence/:id', (req, res) => {
    const item = state.correspondence.find((c) => c.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Correspondence not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.moduleMatrix.correspondence.delete && !rolePerms.moduleMatrix.correspondence.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Delete permission required to remove correspondence.' });
    }
    if (item.proofOfDelivery && !item.isTemplate) {
      return res.status(409).json({
        error: 'Dispatched correspondence with Proof of Delivery cannot be deleted; transition stage to Closed instead.',
      });
    }
    state.correspondence = state.correspondence.filter((c) => c.id !== item.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Correspondence',
      activityCategory: 'Correspondence Forwarding',
      action: 'CORRESPONDENCE_DELETED',
      targetType: 'Correspondence',
      targetRef: item.refNumber,
      detailsEn: `Deleted correspondence "${item.subjectEn}" (${item.stage})`,
      detailsAm: `"${item.subjectAm}" ደብዳቤ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('correspondence:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/correspondence/:id/transition', (req, res) => {
    const item = state.correspondence.find((c) => c.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Correspondence not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const { nextStage, commentEn, commentAm } = body as {
      nextStage: CorrespondenceStage;
      commentEn?: string;
      commentAm?: string;
    };

    if (nextStage === 'Approve' && !rolePerms.moduleMatrix.correspondence.approve && !rolePerms.permissions.correspondenceApprove && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Approval permission required to approve correspondence.' });
    }
    if (nextStage === 'Dispatch' && !rolePerms.moduleMatrix.correspondence.manage && !rolePerms.permissions.correspondenceDispatch && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Dispatch permission required to dispatch official correspondence.' });
    }
    if (
      !rolePerms.moduleMatrix.correspondence.edit &&
      !rolePerms.moduleMatrix.correspondence.approve &&
      !rolePerms.moduleMatrix.correspondence.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Active role lacks permission to transition correspondence stages.' });
    }

    const now = new Date().toISOString();
    const prevStage = item.stage;
    item.stage = nextStage;
    if (nextStage === 'Dispatch' && !item.proofOfDelivery) {
      item.proofOfDelivery = {
        channel: item.channel,
        trackingCode: `TRK-2019-${Math.floor(1000 + Math.random() * 9000)}`,
        recipientNameEn: item.recipientEn,
        recipientNameAm: item.recipientAm,
        dispatchedAtIso: now,
        digitalSignatureHash: `SHA256:${Math.random().toString(16).slice(2, 14)}`,
        notesEn: 'Dispatched with cryptographic timestamp seal.',
        notesAm: 'በዲጂታል የጊዜ ማኅተም ተልኳል።',
      };
    }
    if (nextStage === 'Acknowledge' && item.proofOfDelivery) {
      item.proofOfDelivery.acknowledgedAtIso = now;
      item.proofOfDelivery.notesEn = 'Recipient confirmed Proof of Delivery.';
      item.proofOfDelivery.notesAm = 'ተቀባዩ የመድረስ ማረጋገጫውን ፈርሟል።';
    }
    item.history.push({
      stage: nextStage,
      actorEn: actorUser.nameEn,
      actorAm: actorUser.nameAm,
      timestampIso: now,
      commentEn: commentEn || `Transitioned stage to ${nextStage}.`,
      commentAm: commentAm || `ደረጃው ወደ ${nextStage} ተሸጋግሯል።`,
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Correspondence',
      activityCategory: 'Correspondence Forwarding',
      action: `CORRESPONDENCE_${nextStage.toUpperCase()}`,
      targetType: 'Correspondence',
      targetRef: item.refNumber,
      detailsEn: `Stage changed from ${prevStage} to ${nextStage}`,
      detailsAm: `የደብዳቤ ሁኔታ ከ${prevStage} ወደ ${nextStage} ተቀይሯል`,
      beforeState: prevStage,
      afterState: nextStage,
    });
    saveStore(state);
    broadcastStateUpdate('correspondence:transitioned');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/correspondence/bulk', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const { ids, nextStage } = body as { ids: string[]; nextStage: CorrespondenceStage };
    if (
      !rolePerms.moduleMatrix.correspondence.edit &&
      !rolePerms.moduleMatrix.correspondence.approve &&
      !rolePerms.moduleMatrix.correspondence.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Active role lacks permission for bulk correspondence actions.' });
    }
    const now = new Date().toISOString();
    state.correspondence.forEach((item) => {
      if (Array.isArray(ids) && ids.includes(item.id)) {
        item.stage = nextStage;
        item.history.push({
          stage: nextStage,
          actorEn: actorUser.nameEn,
          actorAm: actorUser.nameAm,
          timestampIso: now,
          commentEn: `Bulk action set stage to ${nextStage}.`,
          commentAm: `በጅምላ እርምጃ ወደ ${nextStage} ተቀይሯል።`,
        });
      }
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Correspondence',
      activityCategory: 'Correspondence Forwarding',
      action: 'CORRESPONDENCE_BULK_ACTION',
      targetType: 'Correspondence',
      targetRef: `${Array.isArray(ids) ? ids.length : 0} items`,
      detailsEn: `Bulk transitioned ${Array.isArray(ids) ? ids.length : 0} items to ${nextStage}`,
      detailsAm: `${Array.isArray(ids) ? ids.length : 0} ደብዳቤዎች በጅምላ ወደ ${nextStage} ተቀይረዋል`,
    });
    saveStore(state);
    broadcastStateUpdate('correspondence:bulk');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Notifications & Email Admin CRUD
  app.patch('/api/notifications/:id', (req, res) => {
    const ntf = state.notifications.find((n) => n.id === req.params.id);
    if (!ntf) return res.status(404).json({ error: 'Notification not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser } = getActorContext(state, body);
    if (typeof body.read === 'boolean') ntf.read = body.read;
    if (typeof body.dismissed === 'boolean') ntf.dismissed = body.dismissed;
    saveStore(state);
    broadcastStateUpdate('notification:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/notifications/:id', (req, res) => {
    const ntf = state.notifications.find((n) => n.id === req.params.id);
    if (!ntf) return res.status(404).json({ error: 'Notification not found' });
    const { actorUser, roleId } = getActorContext(state, { ...req.body, ...req.query });
    state.notifications = state.notifications.filter((n) => n.id !== req.params.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'NOTIFICATION_DELETED',
      targetType: 'Notification',
      targetRef: ntf.targetRef || ntf.id,
      detailsEn: `Deleted notification "${ntf.subjectEn}"`,
      detailsAm: `ማሳወቂያ "${ntf.subjectAm}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('notification:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/notifications/mark-all-read', (req, res) => {
    const { actorUser } = getActorContext(state, (req.body || {}) as Record<string, unknown>);
    state.notifications.forEach((n) => {
      n.read = true;
    });
    saveStore(state);
    broadcastStateUpdate('notification:all_read');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/notifications/simulate', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId) && !rolePerms.permissions.auditView) {
      return res.status(403).json({ error: 'Administrator or Notification Operator permission required.' });
    }
    const now = new Date().toISOString();
    const { category, priority, recipientEmail, subjectEn, subjectAm, simulateFailure } = body as {
      category?: NotificationItem['category'];
      priority?: 'Urgent' | 'High' | 'Normal';
      recipientEmail?: string;
      subjectEn?: string;
      subjectAm?: string;
      simulateFailure?: boolean;
    };
    const ntfId = `ntf-${Date.now()}`;
    const status = simulateFailure ? ('Failed' as const) : ('Delivered' as const);
    state.notifications.unshift({
      id: ntfId,
      category: category || 'Workflow Tasks',
      priority: priority || 'High',
      senderEn: 'Automated Notification Engine',
      senderAm: 'ራስ-ሰር የማሳወቂያ ሞተር',
      subjectEn: subjectEn || 'Simulated Workflow & Email Alert',
      subjectAm: subjectAm || 'የሙከራ የሥራ ፍሰት እና የኢሜይል ማሳወቂያ',
      messageEn: 'Generated from Notification Administration test console.',
      messageAm: 'ከማሳወቂያ አስተዳደር ኮንሶል የተላከ የሙከራ መልዕክት።',
      timestampIso: now,
      targetModule: 'workflows',
      targetSubItem: 'pending',
      targetRef: 'WF-SIM-2019',
      read: false,
      dismissed: false,
      emailDeliveryStatus: status,
    });
    state.emailLogs.unshift({
      id: `elog-${Date.now()}`,
      notificationId: ntfId,
      templateCode: 'TPL-MAIL-WF',
      category: category || 'Workflow Tasks',
      recipientEmail: recipientEmail || 'mekonnen.g@midg.gov.et',
      recipientName: 'Dr. Mekonnen Gebremedhin',
      subjectEn: subjectEn || 'Simulated Workflow & Email Alert',
      subjectAm: subjectAm || 'የሙከራ የሥራ ፍሰት እና የኢሜይል ማሳወቂያ',
      status,
      errorMessage: simulateFailure ? 'Simulated SMTP relay rejection (550 5.7.1)' : undefined,
      sentAtIso: now,
      retryCount: 0,
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'NOTIFICATION_SIMULATED',
      targetType: 'Notification',
      targetRef: String(recipientEmail || 'mekonnen.g@midg.gov.et'),
      detailsEn: `Triggered test alert (${status}) to ${recipientEmail || 'mekonnen.g@midg.gov.et'}`,
      detailsAm: `የሙከራ ማሳወቂያ (${status}) ተልኳል`,
    });
    saveStore(state);
    broadcastStateUpdate('notification:simulated');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/email-templates', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to create email templates.' });
    }
    const code = String(body.code || `TPL-MAIL-${state.emailTemplates.length + 1}`).trim().toUpperCase();
    if (state.emailTemplates.some((t) => t.code === code)) {
      return res.status(409).json({ error: `Email template code "${code}" already exists.` });
    }
    const tpl = {
      id: `tpl-${Date.now()}`,
      code,
      category: (body.category as EmailTemplate['category']) || 'Workflow Tasks',
      triggerEventEn: String(body.triggerEventEn || 'Custom Event Trigger'),
      triggerEventAm: String(body.triggerEventAm || body.triggerEventEn || 'ብጁ ክስተት'),
      subjectEn: String(body.subjectEn || 'Notification Subject'),
      subjectAm: String(body.subjectAm || body.subjectEn || 'የማሳወቂያ ርዕስ'),
      bodyEn: String(body.bodyEn || 'Hello {{recipient}}, {{details}}'),
      bodyAm: String(body.bodyAm || body.bodyEn || 'ሰላም {{recipient}}፣ {{details}}'),
      recipientRule: String(body.recipientRule || 'Assigned Officer Email'),
      enabled: body.enabled !== false,
    };
    state.emailTemplates.unshift(tpl);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'EMAIL_TEMPLATE_CREATED',
      targetType: 'EmailTemplate',
      targetRef: tpl.code,
      detailsEn: `Created email template ${tpl.code} (${tpl.triggerEventEn})`,
      detailsAm: `የኢሜይል ቅጽ ${tpl.code} ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('email_template:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/email-templates/:id', (req, res) => {
    const tpl = state.emailTemplates.find((t) => t.id === req.params.id);
    if (!tpl) return res.status(404).json({ error: 'Template not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to modify email templates.' });
    }
    if (typeof body.code === 'string' && body.code.trim()) {
      const nextCode = body.code.trim().toUpperCase();
      if (state.emailTemplates.some((t) => t.id !== tpl.id && t.code.toUpperCase() === nextCode)) {
        return res.status(409).json({ error: `Email template code "${nextCode}" already exists.` });
      }
      tpl.code = nextCode;
    }
    if (typeof body.category === 'string') tpl.category = body.category as EmailTemplate['category'];
    if (typeof body.triggerEventEn === 'string') tpl.triggerEventEn = body.triggerEventEn;
    if (typeof body.triggerEventAm === 'string') tpl.triggerEventAm = body.triggerEventAm;
    if (typeof body.subjectEn === 'string') tpl.subjectEn = body.subjectEn;
    if (typeof body.subjectAm === 'string') tpl.subjectAm = body.subjectAm;
    if (typeof body.bodyEn === 'string') tpl.bodyEn = body.bodyEn;
    if (typeof body.bodyAm === 'string') tpl.bodyAm = body.bodyAm;
    if (typeof body.recipientRule === 'string') tpl.recipientRule = body.recipientRule;
    if (typeof body.enabled === 'boolean') tpl.enabled = body.enabled;
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'EMAIL_TEMPLATE_UPDATED',
      targetType: 'EmailTemplate',
      targetRef: tpl.code,
      detailsEn: `Updated email template ${tpl.code} (enabled=${tpl.enabled})`,
      detailsAm: `የኢሜይል ቅጽ ${tpl.code} ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('email_template:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/email-templates/:id', (req, res) => {
    const tpl = state.emailTemplates.find((t) => t.id === req.params.id);
    if (!tpl) return res.status(404).json({ error: 'Template not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to delete email templates.' });
    }
    state.emailTemplates = state.emailTemplates.filter((t) => t.id !== tpl.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'EMAIL_TEMPLATE_DELETED',
      targetType: 'EmailTemplate',
      targetRef: tpl.code,
      detailsEn: `Deleted email template ${tpl.code}`,
      detailsAm: `የኢሜይል ቅጽ ${tpl.code} ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('email_template:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/email-logs/:id/retry', (req, res) => {
    const log = state.emailLogs.find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: 'Email log not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId) && !rolePerms.permissions.auditView) {
      return res.status(403).json({ error: 'Permission required to retry failed email deliveries.' });
    }
    log.status = 'Delivered';
    log.retryCount += 1;
    log.errorMessage = undefined;
    log.sentAtIso = new Date().toISOString();
    const ntf = state.notifications.find((n) => n.id === log.notificationId);
    if (ntf) ntf.emailDeliveryStatus = 'Delivered';
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'EMAIL_NOTIFICATION_RETRIED',
      targetType: 'EmailLog',
      targetRef: log.recipientEmail,
      detailsEn: `Retried failed email "${log.subjectEn}" -> Delivered`,
      detailsAm: `ያልተሳካው ኢሜይል "${log.subjectAm}" በድጋሚ ተልኮ ደርሷል`,
    });
    saveStore(state);
    broadcastStateUpdate('email_log:retried');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/email-logs/:id', (req, res) => {
    const log = state.emailLogs.find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: 'Email log not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to purge email delivery logs.' });
    }
    state.emailLogs = state.emailLogs.filter((l) => l.id !== log.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Notifications',
      activityCategory: 'Administrative Operations',
      action: 'EMAIL_LOG_DELETED',
      targetType: 'EmailLog',
      targetRef: log.recipientEmail,
      detailsEn: `Deleted email delivery log for "${log.subjectEn}"`,
      detailsAm: `የ"${log.subjectAm}" የኢሜይል መዝገብ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('email_log:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/notification-preferences', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser } = getActorContext(state, body);
    const { preferences } = body as { preferences: NotificationPreference[] };
    if (Array.isArray(preferences)) {
      state.notificationPreferences = preferences;
    }
    saveStore(state);
    broadcastStateUpdate('notification:prefs_updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // SOPs & Exceptions CRUD
  app.post('/api/sops', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.sopPublish && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'SOP Publish permission required to create SOPs.' });
    }
    const sop = {
      id: `sop-${Date.now()}`,
      code: String(body.code || `SOP-NEW-${state.sops.length + 1}`),
      titleEn: String(body.titleEn || 'New Standard Operating Procedure'),
      titleAm: String(body.titleAm || body.titleEn || 'አዲስ የአሠራር ደንብ'),
      departmentEn: String(body.departmentEn || 'Quality Assurance & Process Standards'),
      departmentAm: String(body.departmentAm || 'የጥራት ማረጋገጫ ክፍል'),
      version: 'v1.0',
      status: (body.status as SopRecord['status']) || 'Published',
      complianceRate: 100,
      assignedUsers: 15,
      completedUsers: 15,
      myAttested: true,
      effectiveDateIso: new Date().toISOString(),
      reviewCycleMonths: Number(body.reviewCycleMonths || 12),
      isTemplate: Boolean(body.isTemplate),
      steps: Array.isArray(body.steps) ? body.steps : [],
    };
    state.sops.unshift(sop);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Administrative Operations',
      action: 'SOP_CREATED',
      targetType: 'SOP',
      targetRef: sop.code,
      detailsEn: `Created ${sop.code} (${sop.status}, ${sop.steps.length} steps)`,
      detailsAm: `${sop.code} (${sop.steps.length} ደረጃዎች) ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('sop:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/sops/:id', (req, res) => {
    const sop = state.sops.find((s) => s.id === req.params.id);
    if (!sop) return res.status(404).json({ error: 'SOP not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const { action } = body as { action?: string };

    if (action === 'attest') {
      if (!sop.myAttested) {
        sop.myAttested = true;
        sop.completedUsers = Math.min(sop.assignedUsers, sop.completedUsers + 1);
        sop.complianceRate = Math.round((sop.completedUsers / Math.max(1, sop.assignedUsers)) * 100);
      }
    } else if (action === 'trigger_workflow') {
      if (!rolePerms.moduleMatrix.workflowManagement.create && !rolePerms.permissions.sopPublish && roleId !== 'super_admin') {
        return res.status(403).json({ error: 'Permission required to trigger SOP execution workflows.' });
      }
      state.workflows.unshift({
        id: `wf-${Date.now()}`,
        titleEn: `SOP Triggered Execution: ${sop.code} — ${sop.titleEn}`,
        titleAm: `በSOP የተቀሰቀሰ ተግባር፡ ${sop.code} — ${sop.titleAm}`,
        sourceType: 'SOP',
        sourceRef: sop.code,
        requesterEn: actorUser.nameEn,
        requesterAm: actorUser.nameAm,
        assigneeId: 'usr-1',
        assigneeEn: 'Dr. Mekonnen Gebremedhin',
        assigneeAm: 'ዶ/ር መኮንን ገብረመድኅን',
        status: 'Pending',
        priority: 'High',
        slaDueIso: new Date(Date.now() + 2 * 86400000).toISOString(),
        createdAtIso: new Date().toISOString(),
        sopTriggered: true,
        routingRuleEn: `SOP Role Matrix (${sop.steps[0]?.roleId || 'sop_manager'})`,
        routingRuleAm: `የSOP ሚና ማትሪክስ (${sop.steps[0]?.roleId || 'sop_manager'})`,
      });
    } else {
      if (!rolePerms.permissions.sopPublish && roleId !== 'super_admin') {
        return res.status(403).json({ error: 'SOP Publish permission required to edit or publish SOPs.' });
      }
      if (action === 'publish') {
        sop.status = 'Published';
        const major = parseFloat(sop.version.replace('v', '')) || 1;
        sop.version = `v${(major + 0.1).toFixed(1)}`;
      }
      if (typeof body.code === 'string' && body.code.trim()) sop.code = body.code.trim();
      if (typeof body.titleEn === 'string' && body.titleEn.trim()) sop.titleEn = body.titleEn.trim();
      if (typeof body.titleAm === 'string' && body.titleAm.trim()) sop.titleAm = body.titleAm.trim();
      if (typeof body.departmentEn === 'string' && body.departmentEn.trim()) sop.departmentEn = body.departmentEn.trim();
      if (typeof body.departmentAm === 'string' && body.departmentAm.trim()) sop.departmentAm = body.departmentAm.trim();
      if (typeof body.reviewCycleMonths === 'number') sop.reviewCycleMonths = Math.max(1, body.reviewCycleMonths);
      if (typeof body.status === 'string' && ['Draft', 'Under Review', 'Published', 'Superseded', 'Retired'].includes(body.status)) {
        sop.status = body.status as SopRecord['status'];
      }
      if (Array.isArray(body.steps)) {
        sop.steps = body.steps as SopRecord['steps'];
      }
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: `SOP_${String(action || 'UPDATED').toUpperCase()}`,
      targetType: 'SOP',
      targetRef: sop.code,
      detailsEn: `Executed ${action || 'metadata edit'} on ${sop.code}`,
      detailsAm: `በ${sop.code} ላይ ${action || 'ማሻሻያ'} ተፈጽሟል`,
    });
    saveStore(state);
    broadcastStateUpdate('sop:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/sops/:id', (req, res) => {
    const sop = state.sops.find((s) => s.id === req.params.id);
    if (!sop) return res.status(404).json({ error: 'SOP not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.permissions.sopPublish && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'SOP Publish permission required to retire or delete SOPs.' });
    }
    let auditAction = 'SOP_DELETED';
    let detailEn = `Deleted SOP ${sop.code}`;
    let detailAm = `SOP ${sop.code} ተሰርዟል`;
    if (sop.status === 'Published' && !sop.isTemplate) {
      sop.status = 'Retired';
      auditAction = 'SOP_RETIRED';
      detailEn = `Retired active SOP ${sop.code} to preserve compliance history.`;
      detailAm = `የተግባር ታሪኩን ለመጠበቅ ${sop.code} ጡረታ እንዲወጣ ተደርጓል።`;
    } else {
      state.sops = state.sops.filter((s) => s.id !== sop.id);
      state.sopExceptions = state.sopExceptions.filter((e) => e.sopId !== sop.id);
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Administrative Operations',
      action: auditAction,
      targetType: 'SOP',
      targetRef: sop.code,
      detailsEn: detailEn,
      detailsAm: detailAm,
    });
    saveStore(state);
    broadcastStateUpdate('sop:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/sop-exceptions', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    const sop = state.sops.find((s) => s.id === String(body.sopId || 'sop-1'));
    const exc = {
      id: `exc-${Date.now()}`,
      sopId: sop?.id || String(body.sopId || 'sop-1'),
      sopCode: sop?.code || String(body.sopCode || 'SOP-CRC-001'),
      reasonEn: String(body.reasonEn || 'Operational waiver'),
      reasonAm: String(body.reasonAm || body.reasonEn || 'ልዩ የሥራ ፈቃድ'),
      requestedByEn: String(body.requestedByEn || actorUser.nameEn),
      requestedByAm: String(body.requestedByAm || actorUser.nameAm),
      status: 'Pending' as const,
      expiresAtIso: typeof body.expiresAtIso === 'string' && body.expiresAtIso
        ? body.expiresAtIso
        : new Date(Date.now() + 14 * 86400000).toISOString(),
    };
    state.sopExceptions.unshift(exc);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'SOP_EXCEPTION_REQUESTED',
      targetType: 'SopException',
      targetRef: exc.sopCode,
      detailsEn: `Requested exception waiver for ${exc.sopCode}: "${exc.reasonEn}"`,
      detailsAm: `ለ${exc.sopCode} ልዩ ፈቃድ ተጠይቋል`,
    });
    saveStore(state);
    broadcastStateUpdate('sop_exception:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/sop-exceptions/:id', (req, res) => {
    const exc = state.sopExceptions.find((e) => e.id === req.params.id);
    if (!exc) return res.status(404).json({ error: 'SOP exception not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.sopPublish && !rolePerms.moduleMatrix.workflowManagement.approve && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'SOP Publish or Approval permission required to adjudicate exceptions.' });
    }
    const prevStatus = exc.status;
    if (body.status && ['Pending', 'Approved', 'Rejected', 'Expired'].includes(String(body.status))) {
      exc.status = String(body.status) as 'Pending' | 'Approved' | 'Rejected' | 'Expired';
    }
    if (typeof body.reasonEn === 'string' && body.reasonEn.trim()) exc.reasonEn = body.reasonEn.trim();
    if (typeof body.reasonAm === 'string' && body.reasonAm.trim()) exc.reasonAm = body.reasonAm.trim();
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: `SOP_EXCEPTION_${exc.status.toUpperCase()}`,
      targetType: 'SopException',
      targetRef: exc.sopCode,
      detailsEn: `SOP waiver status changed from ${prevStatus} to ${exc.status}`,
      detailsAm: `የ${exc.sopCode} ልዩ ፈቃድ ሁኔታ ወደ ${exc.status} ተቀይሯል`,
      beforeState: prevStatus,
      afterState: exc.status,
    });
    saveStore(state);
    broadcastStateUpdate('sop_exception:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/sop-exceptions/:id', (req, res) => {
    const exc = state.sopExceptions.find((e) => e.id === req.params.id);
    if (!exc) return res.status(404).json({ error: 'SOP exception not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.permissions.sopPublish && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'SOP Publish permission required to delete exceptions.' });
    }
    state.sopExceptions = state.sopExceptions.filter((e) => e.id !== exc.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'SOP Management',
      activityCategory: 'Administrative Operations',
      action: 'SOP_EXCEPTION_DELETED',
      targetType: 'SopException',
      targetRef: exc.sopCode,
      detailsEn: `Removed waiver record for ${exc.sopCode}`,
      detailsAm: `የ${exc.sopCode} ልዩ ፈቃድ መዝገብ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('sop_exception:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  function evaluateWorkflowSlaTriggers(triggeredBy?: {
    id: string;
    nameEn: string;
    nameAm: string;
    role: string;
    orgUnit: string;
  }): { checked: number; warned: number; breached: number; updatedIds: string[] } {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let checked = 0;
    let warned = 0;
    let breached = 0;
    const updatedIds: string[] = [];

    for (const wf of state.workflows) {
      if (wf.status !== 'Pending' && wf.status !== 'Delegated') continue;
      const dueMs = new Date(wf.slaDueIso).getTime();
      if (Number.isNaN(dueMs)) continue;
      checked += 1;

      if (!wf.history) wf.history = buildInitialWorkflowHistory(wf);
      const matchedRule = findMatchingSlaRule(state, wf);
      const warnVal =
        typeof wf.slaWarningBeforeValue === 'number'
          ? wf.slaWarningBeforeValue
          : (matchedRule?.warningBeforeValue ?? 4);
      const warnUnit: SlaWarningUnit =
        wf.slaWarningBeforeUnit || matchedRule?.warningBeforeUnit || 'hours';
      const warnMs = warningOffsetToMs(warnVal, warnUnit);
      const autoAction: SlaTriggerAction =
        wf.slaAutoAction || matchedRule?.breachAction || 'escalate';
      const escalateTargetId =
        wf.slaEscalateToUserId || matchedRule?.escalateToUserId || 'usr-1';
      const escalateUser = state.users.find((u) => u.id === escalateTargetId);
      const assigneeUser = state.users.find((u) => u.id === wf.assigneeId);

      // 1. Check SLA Breach (overdue)
      if (nowMs >= dueMs && !wf.slaBreachTriggeredAtIso) {
        const prevStatus = wf.status;
        wf.slaBreachTriggeredAtIso = nowIso;
        wf.updatedAtIso = nowIso;
        breached += 1;
        updatedIds.push(wf.id);

        if (matchedRule) {
          matchedRule.lastTriggeredAtIso = nowIso;
          matchedRule.triggerCount = (matchedRule.triggerCount || 0) + 1;
        }

        let historyAction: WorkflowHistoryEntry['action'] = 'SLA_BREACH_NOTIFY';
        let noteEn = `SLA deadline breached (${wf.sourceRef}). Urgent reminder sent to ${wf.assigneeEn}.`;
        let noteAm = `የSLA የጊዜ ገደብ አልፏል (${wf.sourceRef})። አስቸኳይ ማሳሰቢያ ለ${wf.assigneeAm} ተልኳል።`;

        if (autoAction === 'escalate') {
          wf.status = 'Escalated';
          historyAction = 'SLA_BREACH_ESCALATE';
          noteEn = `SLA deadline breached. Automatically escalated${escalateUser ? ` to ${escalateUser.nameEn}` : ''}${matchedRule ? ` via ${matchedRule.code}` : ''}.`;
          noteAm = `የSLA የጊዜ ገደብ አልፏል። በራስ-ሰር${escalateUser ? ` ወደ ${escalateUser.nameAm}` : ''} ተሳድጓል።`;
          if (escalateUser && escalateUser.id !== wf.assigneeId) {
            wf.assigneeId = escalateUser.id;
            wf.assigneeEn = escalateUser.nameEn;
            wf.assigneeAm = escalateUser.nameAm;
          }
        } else if (autoAction === 'delegate' && escalateUser) {
          wf.status = 'Delegated';
          wf.delegatedToEn = escalateUser.nameEn;
          wf.delegatedToAm = escalateUser.nameAm;
          historyAction = 'SLA_BREACH_DELEGATE';
          noteEn = `SLA deadline breached. Automatically delegated to ${escalateUser.nameEn}${matchedRule ? ` via ${matchedRule.code}` : ''}.`;
          noteAm = `የSLA የጊዜ ገደብ አልፏል። በራስ-ሰር ለ${escalateUser.nameAm} ተላልፏል።`;
        }

        wf.history.push({
          id: `wfh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestampIso: nowIso,
          fromStatus: prevStatus,
          toStatus: wf.status,
          action: historyAction,
          actorId: triggeredBy?.id || 'sla-engine',
          actorNameEn: triggeredBy ? `SLA Trigger (${triggeredBy.nameEn})` : 'SLA Watchdog Engine',
          actorNameAm: triggeredBy ? `የSLA ቀስቃሽ (${triggeredBy.nameAm})` : 'የSLA ክትትል ስርዓት',
          actorRole: triggeredBy?.role || 'sla_engine',
          noteEn,
          noteAm,
          isAutomatedSla: true,
        });

        const notifId = `notif-sla-breach-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        state.notifications.unshift({
          id: notifId,
          category: 'Overdue Tasks',
          priority: 'Urgent',
          senderEn: 'SLA Watchdog Engine',
          senderAm: 'የSLA ክትትል ስርዓት',
          subjectEn: `SLA Breached: ${wf.sourceRef} (${wf.status})`,
          subjectAm: `የSLA ጊዜ አለፈ፡ ${wf.sourceRef}`,
          messageEn: noteEn,
          messageAm: noteAm,
          timestampIso: nowIso,
          targetModule: 'workflows',
          targetSubItem: wf.status === 'Escalated' ? 'escalations' : 'pending',
          targetRef: wf.sourceRef,
          read: false,
          dismissed: false,
          emailDeliveryStatus: 'Delivered',
        });

        const recipient = escalateUser || assigneeUser;
        if (recipient?.email) {
          state.emailLogs.unshift({
            id: `eml-sla-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            notificationId: notifId,
            templateCode: 'TPL-SLA-BREACH',
            category: 'Overdue Tasks',
            recipientEmail: recipient.email,
            recipientName: recipient.nameEn,
            subjectEn: `[SLA BREACH] ${wf.titleEn}`,
            subjectAm: `[SLA አልፏል] ${wf.titleAm}`,
            status: 'Delivered',
            sentAtIso: nowIso,
            retryCount: 0,
          });
        }

        appendAudit(state, {
          actorNameEn: triggeredBy?.nameEn || 'SLA Watchdog Engine',
          actorNameAm: triggeredBy?.nameAm || 'የSLA ክትትል ስርዓት',
          actorRole: triggeredBy?.role || 'super_admin',
          organizationalUnit: triggeredBy?.orgUnit || 'OU=Executive,OU=MIDG,DC=midg,DC=gov,DC=et',
          module: 'Workflow Management',
          activityCategory: 'Workflow Assignment & Approval',
          action: autoAction === 'escalate' ? 'WORKFLOW_SLA_ESCALATED' : 'WORKFLOW_SLA_BREACHED',
          targetType: 'WorkflowTask',
          targetRef: wf.sourceRef,
          detailsEn: noteEn,
          detailsAm: noteAm,
          beforeState: prevStatus,
          afterState: wf.status,
        });
        continue;
      }

      // 2. Check SLA Warning Window (approaching due)
      if (warnMs > 0 && dueMs - nowMs <= warnMs && nowMs < dueMs && !wf.slaWarningTriggeredAtIso) {
        wf.slaWarningTriggeredAtIso = nowIso;
        wf.updatedAtIso = nowIso;
        warned += 1;
        updatedIds.push(wf.id);

        if (matchedRule) {
          matchedRule.lastTriggeredAtIso = nowIso;
          matchedRule.triggerCount = (matchedRule.triggerCount || 0) + 1;
        }

        const noteEn = `SLA warning triggered (${warnVal} ${warnUnit} before deadline) for ${wf.assigneeEn}.`;
        const noteAm = `የSLA ማስጠንቀቂያ (ከጊዜ ገደብ ${warnVal} ${warnUnit === 'minutes' ? 'ደቂቃ' : warnUnit === 'hours' ? 'ሰዓት' : 'ቀን'} በፊት) ለ${wf.assigneeAm} ተልኳል።`;

        wf.history.push({
          id: `wfh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestampIso: nowIso,
          fromStatus: wf.status,
          toStatus: wf.status,
          action: 'SLA_WARNING',
          actorId: triggeredBy?.id || 'sla-engine',
          actorNameEn: triggeredBy ? `SLA Trigger (${triggeredBy.nameEn})` : 'SLA Watchdog Engine',
          actorNameAm: triggeredBy ? `የSLA ቀስቃሽ (${triggeredBy.nameAm})` : 'የSLA ክትትል ስርዓት',
          actorRole: triggeredBy?.role || 'sla_engine',
          noteEn,
          noteAm,
          isAutomatedSla: true,
        });

        state.notifications.unshift({
          id: `notif-sla-warn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          category: 'Deadline Reminders',
          priority: 'High',
          senderEn: 'SLA Watchdog Engine',
          senderAm: 'የSLA ክትትል ስርዓት',
          subjectEn: `SLA Warning: ${wf.sourceRef} due soon`,
          subjectAm: `የSLA ማስጠንቀቂያ፡ ${wf.sourceRef} ሊጠናቀቅ ተቃርቧል`,
          messageEn: noteEn,
          messageAm: noteAm,
          timestampIso: nowIso,
          targetModule: 'workflows',
          targetSubItem: 'pending',
          targetRef: wf.sourceRef,
          read: false,
          dismissed: false,
          emailDeliveryStatus: 'Delivered',
        });

        appendAudit(state, {
          actorNameEn: triggeredBy?.nameEn || 'SLA Watchdog Engine',
          actorNameAm: triggeredBy?.nameAm || 'የSLA ክትትል ስርዓት',
          actorRole: triggeredBy?.role || 'super_admin',
          organizationalUnit: triggeredBy?.orgUnit || 'OU=Executive,OU=MIDG,DC=midg,DC=gov,DC=et',
          module: 'Workflow Management',
          activityCategory: 'Workflow Assignment & Approval',
          action: 'WORKFLOW_SLA_WARNING',
          targetType: 'WorkflowTask',
          targetRef: wf.sourceRef,
          detailsEn: noteEn,
          detailsAm: noteAm,
        });
      }
    }

    state.lastSlaCheckIso = nowIso;
    return { checked, warned, breached, updatedIds };
  }

  // Workflows CRUD
  app.post('/api/workflows', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.create &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Workflow create permission required.' });
    }
    const titleEn = String(body.titleEn || '').trim();
    if (!titleEn) return res.status(400).json({ error: 'Workflow task title is required.' });
    const assignee = state.users.find((u) => u.id === String(body.assigneeId || actorUser.id)) || actorUser;
    const now = new Date().toISOString();

    const selectedRule =
      typeof body.slaRuleId === 'string' && body.slaRuleId
        ? (state.slaTriggerRules || []).find((r) => r.id === body.slaRuleId)
        : undefined;
    const rawPeriodVal = Number(body.slaPeriodValue ?? selectedRule?.periodValue ?? 0);
    const periodUnit = VALID_SLA_PERIOD_UNITS.includes(body.slaPeriodUnit as SlaPeriodUnit)
      ? (body.slaPeriodUnit as SlaPeriodUnit)
      : selectedRule?.periodUnit;
    const hasPeriod = Number.isFinite(rawPeriodVal) && rawPeriodVal > 0 && Boolean(periodUnit);

    const computedDueIso =
      typeof body.slaDueIso === 'string' && body.slaDueIso.trim() && body.useExplicitDate === true
        ? body.slaDueIso.trim()
        : hasPeriod && periodUnit
          ? computeSlaDueIso(now, rawPeriodVal, periodUnit, state.holidays)
          : typeof body.slaDueIso === 'string' && body.slaDueIso.trim()
            ? body.slaDueIso.trim()
            : computeSlaDueIso(now, state.settings.defaultSlaBusinessDays || 3, 'business_days', state.holidays);

    const warnValRaw = Number(body.slaWarningBeforeValue ?? selectedRule?.warningBeforeValue ?? 4);
    const warnUnit: SlaWarningUnit = VALID_SLA_WARNING_UNITS.includes(body.slaWarningBeforeUnit as SlaWarningUnit)
      ? (body.slaWarningBeforeUnit as SlaWarningUnit)
      : (selectedRule?.warningBeforeUnit || 'hours');
    const autoAction: SlaTriggerAction = VALID_SLA_ACTIONS.includes(body.slaAutoAction as SlaTriggerAction)
      ? (body.slaAutoAction as SlaTriggerAction)
      : (selectedRule?.breachAction || 'escalate');
    const escalateToUserId =
      typeof body.slaEscalateToUserId === 'string' && body.slaEscalateToUserId
        ? body.slaEscalateToUserId
        : (selectedRule?.escalateToUserId || 'usr-1');

    const periodLabel = hasPeriod && periodUnit ? formatPeriodLabel(rawPeriodVal, periodUnit) : null;
    const taskId = `wf-${Date.now()}`;
    const noteText = typeof body.note === 'string' ? body.note.trim() : '';

    const task: WorkflowTask = {
      id: taskId,
      titleEn,
      titleAm: String(body.titleAm || titleEn).trim(),
      sourceType: (['Correspondence', 'SOP', 'Document', 'Meeting Action'].includes(String(body.sourceType))
        ? String(body.sourceType)
        : 'Document') as 'Correspondence' | 'SOP' | 'Document' | 'Meeting Action',
      sourceRef: String(body.sourceRef || `TSK-${state.workflows.length + 1}`),
      requesterEn: actorUser.nameEn,
      requesterAm: actorUser.nameAm,
      assigneeId: assignee.id,
      assigneeEn: assignee.nameEn,
      assigneeAm: assignee.nameAm,
      status: 'Pending',
      priority: (['Urgent', 'High', 'Normal'].includes(String(body.priority))
        ? String(body.priority)
        : 'Normal') as 'Urgent' | 'High' | 'Normal',
      slaDueIso: computedDueIso,
      createdAtIso: now,
      updatedAtIso: now,
      sopTriggered: body.sourceType === 'SOP',
      routingRuleEn: String(
        body.routingRuleEn ||
          (selectedRule ? `${selectedRule.code}: ${selectedRule.nameEn}` : 'Manual Executive Assignment'),
      ),
      routingRuleAm: String(
        body.routingRuleAm ||
          (selectedRule ? `${selectedRule.code}፡ ${selectedRule.nameAm}` : 'በእጅ የተመደበ የሥራ ፍሰት'),
      ),
      slaRuleId: selectedRule?.id,
      slaPeriodValue: hasPeriod ? Math.round(rawPeriodVal) : undefined,
      slaPeriodUnit: hasPeriod ? periodUnit : undefined,
      slaWarningBeforeValue: Number.isFinite(warnValRaw) && warnValRaw >= 0 ? warnValRaw : 4,
      slaWarningBeforeUnit: warnUnit,
      slaAutoAction: autoAction,
      slaEscalateToUserId: escalateToUserId,
      history: [
        {
          id: `wfh-${taskId}-created`,
          timestampIso: now,
          toStatus: 'Pending',
          action: 'CREATED',
          actorId: actorUser.id,
          actorNameEn: actorUser.nameEn,
          actorNameAm: actorUser.nameAm,
          actorRole: roleId,
          noteEn: noteText || `Assigned to ${assignee.nameEn}${periodLabel ? ` · SLA period: ${periodLabel.en}` : ''}`,
          noteAm: noteText || `ለ${assignee.nameAm} ተመድቧል${periodLabel ? ` · SLA ጊዜ፡ ${periodLabel.am}` : ''}`,
        },
      ],
    };
    state.workflows.unshift(task);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'WORKFLOW_CREATED',
      targetType: 'WorkflowTask',
      targetRef: task.sourceRef,
      detailsEn: `Created workflow task "${task.titleEn}" assigned to ${task.assigneeEn}${periodLabel ? ` (SLA: ${periodLabel.en})` : ''}`,
      detailsAm: `የሥራ ፍሰት "${task.titleAm}" ለ${task.assigneeAm} ተመድቧል`,
    });
    saveStore(state);
    broadcastStateUpdate('workflow:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/workflows/:id', (req, res) => {
    const wf = state.workflows.find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Workflow task not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.edit &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Workflow edit permission required.' });
    }
    const now = new Date().toISOString();
    const prevStatus = wf.status;
    const changesEn: string[] = [];

    if (typeof body.titleEn === 'string' && body.titleEn.trim() && body.titleEn.trim() !== wf.titleEn) {
      wf.titleEn = body.titleEn.trim();
      changesEn.push('title');
    }
    if (typeof body.titleAm === 'string' && body.titleAm.trim()) wf.titleAm = body.titleAm.trim();
    if (typeof body.sourceRef === 'string' && body.sourceRef.trim()) wf.sourceRef = body.sourceRef.trim();
    if (body.priority && ['Urgent', 'High', 'Normal'].includes(String(body.priority)) && body.priority !== wf.priority) {
      changesEn.push(`priority ${wf.priority} → ${String(body.priority)}`);
      wf.priority = String(body.priority) as 'Urgent' | 'High' | 'Normal';
    }
    if (typeof body.routingRuleEn === 'string' && body.routingRuleEn.trim()) wf.routingRuleEn = body.routingRuleEn.trim();
    if (typeof body.routingRuleAm === 'string' && body.routingRuleAm.trim()) wf.routingRuleAm = body.routingRuleAm.trim();
    if (typeof body.slaRuleId === 'string') {
      wf.slaRuleId = body.slaRuleId || undefined;
    }
    if (body.slaPeriodValue !== undefined && VALID_SLA_PERIOD_UNITS.includes(body.slaPeriodUnit as SlaPeriodUnit)) {
      const pv = Number(body.slaPeriodValue);
      if (Number.isFinite(pv) && pv > 0) {
        wf.slaPeriodValue = Math.round(pv);
        wf.slaPeriodUnit = body.slaPeriodUnit as SlaPeriodUnit;
        if (body.recomputeDueFromPeriod === true) {
          wf.slaDueIso = computeSlaDueIso(now, wf.slaPeriodValue, wf.slaPeriodUnit, state.holidays);
          delete wf.slaWarningTriggeredAtIso;
          delete wf.slaBreachTriggeredAtIso;
          changesEn.push(`SLA reset to ${formatPeriodLabel(wf.slaPeriodValue, wf.slaPeriodUnit).en}`);
        }
      }
    }
    if (body.slaWarningBeforeValue !== undefined) {
      const wv = Number(body.slaWarningBeforeValue);
      if (Number.isFinite(wv) && wv >= 0) wf.slaWarningBeforeValue = wv;
    }
    if (VALID_SLA_WARNING_UNITS.includes(body.slaWarningBeforeUnit as SlaWarningUnit)) {
      wf.slaWarningBeforeUnit = body.slaWarningBeforeUnit as SlaWarningUnit;
    }
    if (VALID_SLA_ACTIONS.includes(body.slaAutoAction as SlaTriggerAction)) {
      wf.slaAutoAction = body.slaAutoAction as SlaTriggerAction;
    }
    if (typeof body.slaEscalateToUserId === 'string') {
      wf.slaEscalateToUserId = body.slaEscalateToUserId || undefined;
    }
    if (typeof body.slaDueIso === 'string' && body.slaDueIso.trim() && body.slaDueIso.trim() !== wf.slaDueIso) {
      wf.slaDueIso = body.slaDueIso.trim();
      delete wf.slaWarningTriggeredAtIso;
      delete wf.slaBreachTriggeredAtIso;
      changesEn.push('SLA deadline');
    }
    if (typeof body.assigneeId === 'string' && body.assigneeId !== wf.assigneeId) {
      const assignee = state.users.find((u) => u.id === body.assigneeId);
      if (assignee) {
        changesEn.push(`reassigned to ${assignee.nameEn}`);
        wf.assigneeId = assignee.id;
        wf.assigneeEn = assignee.nameEn;
        wf.assigneeAm = assignee.nameAm;
      }
    }
    if (body.status && ['Pending', 'Approved', 'Rejected', 'Delegated', 'Escalated'].includes(String(body.status))) {
      wf.status = String(body.status) as WorkflowTask['status'];
    }
    wf.updatedAtIso = now;
    if (!wf.history) wf.history = buildInitialWorkflowHistory(wf);
    const noteText = typeof body.note === 'string' ? body.note.trim() : '';
    wf.history.push({
      id: `wfh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: now,
      fromStatus: prevStatus,
      toStatus: wf.status,
      action: 'UPDATED',
      actorId: actorUser.id,
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      noteEn: noteText || (changesEn.length > 0 ? `Updated ${changesEn.join(', ')}` : 'Workflow configuration updated'),
      noteAm: noteText || 'የሥራ ፍሰት ዝርዝር ተዘምኗል',
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'WORKFLOW_UPDATED',
      targetType: 'WorkflowTask',
      targetRef: wf.sourceRef,
      detailsEn: `Updated workflow "${wf.titleEn}" (${wf.priority}, assignee=${wf.assigneeEn})`,
      detailsAm: `የሥራ ፍሰት "${wf.titleAm}" ተዘምኗል`,
      beforeState: prevStatus,
      afterState: wf.status,
    });
    saveStore(state);
    broadcastStateUpdate('workflow:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/workflows/:id/action', (req, res) => {
    const wf = state.workflows.find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Workflow task not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const { decision, delegatedToId, delegatedToEn, delegatedToAm, note } = body as {
      decision: 'Approved' | 'Rejected' | 'Delegated' | 'Escalated';
      delegatedToId?: string;
      delegatedToEn?: string;
      delegatedToAm?: string;
      note?: string;
    };
    if (!['Approved', 'Rejected', 'Delegated', 'Escalated'].includes(String(decision))) {
      return res.status(400).json({ error: 'Invalid workflow decision.' });
    }
    const isApproving = decision === 'Approved' || decision === 'Rejected';
    if (isApproving && !rolePerms.moduleMatrix.workflowManagement.approve && !rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Workflow approve permission required.' });
    }
    if (!isApproving && !rolePerms.moduleMatrix.workflowManagement.edit && !rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Workflow edit permission required to delegate or escalate.' });
    }
    const prevStatus = wf.status;
    const now = new Date().toISOString();
    if (decision === 'Approved' || decision === 'Rejected' || decision === 'Escalated') {
      wf.status = decision;
    } else if (decision === 'Delegated') {
      const delegateUser = delegatedToId ? state.users.find((u) => u.id === delegatedToId) : undefined;
      wf.status = 'Delegated';
      wf.delegatedToEn = delegateUser?.nameEn || delegatedToEn || 'Tigist Abebe';
      wf.delegatedToAm = delegateUser?.nameAm || delegatedToAm || 'ወ/ሮ ትዕግሥት አበበ';
    }
    wf.updatedAtIso = now;
    if (!wf.history) wf.history = buildInitialWorkflowHistory(wf);
    const trimmedNote = typeof note === 'string' ? note.trim() : '';
    const actionMap: Record<typeof decision, WorkflowHistoryEntry['action']> = {
      Approved: 'APPROVED',
      Rejected: 'REJECTED',
      Delegated: 'DELEGATED',
      Escalated: 'ESCALATED',
    };
    wf.history.push({
      id: `wfh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: now,
      fromStatus: prevStatus,
      toStatus: wf.status,
      action: actionMap[decision],
      actorId: actorUser.id,
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      noteEn:
        trimmedNote ||
        (decision === 'Delegated'
          ? `Delegated to ${wf.delegatedToEn}`
          : `Status changed from ${prevStatus} to ${decision}`),
      noteAm:
        trimmedNote ||
        (decision === 'Delegated'
          ? `ወደ ${wf.delegatedToAm} ተላልፏል`
          : `ሁኔታ ከ${prevStatus} ወደ ${decision} ተቀይሯል`),
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: `WORKFLOW_${String(decision).toUpperCase()}`,
      targetType: 'WorkflowTask',
      targetRef: wf.sourceRef,
      detailsEn: `Workflow decision: ${decision}${wf.delegatedToEn && decision === 'Delegated' ? ` -> ${wf.delegatedToEn}` : ''}${trimmedNote ? ` (${trimmedNote})` : ''}`,
      detailsAm: `የሥራ ፍሰት ውሳኔ፡ ${decision}`,
      beforeState: prevStatus,
      afterState: wf.status,
    });

    // Keep linked live Visual Workflow Execution synchronized when task is approved/rejected
    if (
      wf.visualExecutionId &&
      wf.visualNodeId &&
      (decision === 'Approved' || decision === 'Rejected')
    ) {
      const linkedExec = (state.visualWorkflowExecutions || []).find(
        (ex) => ex.id === wf.visualExecutionId && ex.status === 'Running'
      );
      if (linkedExec && linkedExec.currentNodeIds.includes(wf.visualNodeId)) {
        advanceVisualWorkflowExecution(
          state,
          linkedExec,
          wf.visualNodeId,
          decision === 'Approved' ? 'approved' : 'rejected',
          actorUser,
          trimmedNote || undefined
        );
      }
    }

    saveStore(state);
    broadcastStateUpdate('workflow:action');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Manual & automated SLA trigger evaluation endpoint
  app.post('/api/workflows/sla/evaluate', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.edit &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      !rolePerms.moduleMatrix.workflowManagement.approve &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Workflow management permission required to run SLA triggers.' });
    }
    const summary = evaluateWorkflowSlaTriggers({
      id: actorUser.id,
      nameEn: actorUser.nameEn,
      nameAm: actorUser.nameAm,
      role: roleId,
      orgUnit: actorUser.organizationalUnit,
    });
    saveStore(state);
    if (summary.warned > 0 || summary.breached > 0) {
      broadcastStateUpdate('workflow:sla_triggered');
    }
    res.json({
      summary,
      state: sanitizeStateForUser(state, actorUser.id),
    });
  });

  // SLA Trigger Rules CRUD
  app.post('/api/sla-rules', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Workflow manage permission required to create SLA trigger rules.' });
    }
    const nameEn = String(body.nameEn || '').trim();
    if (!nameEn) return res.status(400).json({ error: 'Rule name is required.' });
    const periodValue = Number(body.periodValue);
    const periodUnit = body.periodUnit as SlaPeriodUnit;
    if (!Number.isFinite(periodValue) || periodValue <= 0 || !VALID_SLA_PERIOD_UNITS.includes(periodUnit)) {
      return res.status(400).json({ error: 'Valid SLA period value and unit are required.' });
    }
    const warningBeforeValue = Number(body.warningBeforeValue ?? 0);
    const warningBeforeUnit = VALID_SLA_WARNING_UNITS.includes(body.warningBeforeUnit as SlaWarningUnit)
      ? (body.warningBeforeUnit as SlaWarningUnit)
      : 'hours';
    const breachAction = VALID_SLA_ACTIONS.includes(body.breachAction as SlaTriggerAction)
      ? (body.breachAction as SlaTriggerAction)
      : 'escalate';

    if (!state.slaTriggerRules) state.slaTriggerRules = [];
    const code = String(body.code || `RULE-0${state.slaTriggerRules.length + 1}`).trim().toUpperCase();
    if (state.slaTriggerRules.some((r) => r.code.toUpperCase() === code)) {
      return res.status(409).json({ error: `SLA rule code "${code}" already exists.` });
    }
    const rule: SlaTriggerRule = {
      id: `sla-rule-${Date.now()}`,
      code,
      nameEn,
      nameAm: String(body.nameAm || nameEn).trim(),
      appliesToPriority: (['All', 'Urgent', 'High', 'Normal'].includes(String(body.appliesToPriority))
        ? String(body.appliesToPriority)
        : 'All') as SlaTriggerRule['appliesToPriority'],
      appliesToSourceType: (['All', 'Correspondence', 'SOP', 'Document', 'Meeting Action'].includes(String(body.appliesToSourceType))
        ? String(body.appliesToSourceType)
        : 'All') as SlaTriggerRule['appliesToSourceType'],
      periodValue: Math.round(periodValue),
      periodUnit,
      warningBeforeValue: Number.isFinite(warningBeforeValue) && warningBeforeValue >= 0 ? Math.round(warningBeforeValue) : 0,
      warningBeforeUnit,
      breachAction,
      escalateToUserId: typeof body.escalateToUserId === 'string' && body.escalateToUserId ? body.escalateToUserId : undefined,
      enabled: body.enabled !== false,
      triggerCount: 0,
    };
    state.slaTriggerRules.push(rule);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Administrative Operations',
      action: 'SLA_RULE_CREATED',
      targetType: 'SlaTriggerRule',
      targetRef: rule.code,
      detailsEn: `Created SLA trigger rule ${rule.code}: ${rule.nameEn} (${rule.periodValue} ${rule.periodUnit})`,
      detailsAm: `የSLA ቀስቃሽ ደንብ ${rule.code} ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('sla_rule:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/sla-rules/:id', (req, res) => {
    const rules = state.slaTriggerRules || [];
    const rule = rules.find((r) => r.id === req.params.id);
    if (!rule) return res.status(404).json({ error: 'SLA trigger rule not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Workflow manage permission required to update SLA trigger rules.' });
    }
    if (typeof body.code === 'string' && body.code.trim()) {
      const nextCode = body.code.trim().toUpperCase();
      if (rules.some((r) => r.id !== rule.id && r.code.toUpperCase() === nextCode)) {
        return res.status(409).json({ error: `SLA rule code "${nextCode}" already exists.` });
      }
      rule.code = nextCode;
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) rule.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string' && body.nameAm.trim()) rule.nameAm = body.nameAm.trim();
    if (['All', 'Urgent', 'High', 'Normal'].includes(String(body.appliesToPriority))) {
      rule.appliesToPriority = String(body.appliesToPriority) as SlaTriggerRule['appliesToPriority'];
    }
    if (['All', 'Correspondence', 'SOP', 'Document', 'Meeting Action'].includes(String(body.appliesToSourceType))) {
      rule.appliesToSourceType = String(body.appliesToSourceType) as SlaTriggerRule['appliesToSourceType'];
    }
    if (body.periodValue !== undefined) {
      const pv = Number(body.periodValue);
      if (!Number.isFinite(pv) || pv <= 0) return res.status(400).json({ error: 'SLA period value must be positive.' });
      rule.periodValue = Math.round(pv);
    }
    if (VALID_SLA_PERIOD_UNITS.includes(body.periodUnit as SlaPeriodUnit)) {
      rule.periodUnit = body.periodUnit as SlaPeriodUnit;
    }
    if (body.warningBeforeValue !== undefined) {
      const wv = Number(body.warningBeforeValue);
      if (Number.isFinite(wv) && wv >= 0) rule.warningBeforeValue = Math.round(wv);
    }
    if (VALID_SLA_WARNING_UNITS.includes(body.warningBeforeUnit as SlaWarningUnit)) {
      rule.warningBeforeUnit = body.warningBeforeUnit as SlaWarningUnit;
    }
    if (VALID_SLA_ACTIONS.includes(body.breachAction as SlaTriggerAction)) {
      rule.breachAction = body.breachAction as SlaTriggerAction;
    }
    if (typeof body.escalateToUserId === 'string') {
      rule.escalateToUserId = body.escalateToUserId || undefined;
    }
    if (typeof body.enabled === 'boolean') {
      rule.enabled = body.enabled;
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Administrative Operations',
      action: 'SLA_RULE_UPDATED',
      targetType: 'SlaTriggerRule',
      targetRef: rule.code,
      detailsEn: `Updated SLA rule ${rule.code} (${rule.periodValue} ${rule.periodUnit}, enabled=${rule.enabled})`,
      detailsAm: `የSLA ቀስቃሽ ደንብ ${rule.code} ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('sla_rule:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/sla-rules/:id', (req, res) => {
    const rules = state.slaTriggerRules || [];
    const rule = rules.find((r) => r.id === req.params.id);
    if (!rule) return res.status(404).json({ error: 'SLA trigger rule not found.' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Workflow manage permission required to delete SLA trigger rules.' });
    }
    state.slaTriggerRules = rules.filter((r) => r.id !== rule.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Administrative Operations',
      action: 'SLA_RULE_DELETED',
      targetType: 'SlaTriggerRule',
      targetRef: rule.code,
      detailsEn: `Deleted SLA trigger rule ${rule.code}: ${rule.nameEn}`,
      detailsAm: `የSLA ቀስቃሽ ደንብ ${rule.code} ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('sla_rule:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/workflows/:id', (req, res) => {
    const wf = state.workflows.find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Workflow task not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (
      !rolePerms.moduleMatrix.workflowManagement.delete &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Workflow delete permission required.' });
    }
    state.workflows = state.workflows.filter((w) => w.id !== wf.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'WORKFLOW_DELETED',
      targetType: 'WorkflowTask',
      targetRef: wf.sourceRef,
      detailsEn: `Deleted workflow task "${wf.titleEn}"`,
      detailsAm: `የሥራ ፍሰት "${wf.titleAm}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('workflow:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // =========================================================================
  // Visual Workflow Designer & Live Execution Engine API
  // =========================================================================

  app.post('/api/visual-workflows', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.create &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to create visual workflows.' });
    }
    const nameEn = String(body.nameEn || '').trim();
    if (!nameEn) {
      return res.status(400).json({ error: 'Workflow name (English) is required.' });
    }
    if (!state.visualWorkflows) state.visualWorkflows = [];
    const now = new Date().toISOString();
    const seq = String(state.visualWorkflows.length + 1).padStart(3, '0');
    const code = String(body.code || `WF-SOP-${seq}`).trim().toUpperCase();

    const defaultNodes: VisualWorkflowNode[] = [
      { id: `n-start-${Date.now()}`, type: 'start', labelEn: 'Start', labelAm: 'መጀመሪያ', x: 80, y: 180, config: {} },
      { id: `n-end-${Date.now() + 1}`, type: 'end', labelEn: 'Complete & Close', labelAm: 'ማጠናቀቂያ', x: 560, y: 180, config: { notifyOnEnter: true } },
    ];
    const defaultEdges: VisualWorkflowEdge[] = [
      {
        id: `e-init-${Date.now()}`,
        sourceId: defaultNodes[0].id,
        targetId: defaultNodes[1].id,
        labelEn: 'Next',
        labelAm: 'ቀጣይ',
        branchType: 'default',
      },
    ];

    const created: VisualWorkflowDefinition = {
      id: `vwf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      nameEn,
      nameAm: String(body.nameAm || nameEn).trim(),
      descriptionEn: String(body.descriptionEn || '').trim(),
      descriptionAm: String(body.descriptionAm || '').trim(),
      category: (String(body.category || 'Custom') as VisualWorkflowDefinition['category']),
      applicableDocTypes: Array.isArray(body.applicableDocTypes)
        ? body.applicableDocTypes.map(String).filter(Boolean)
        : ['Official Letter'],
      responsibleDepartmentIds: Array.isArray(body.responsibleDepartmentIds)
        ? body.responsibleDepartmentIds.map(String).filter(Boolean)
        : [],
      responsibleRoles: Array.isArray(body.responsibleRoles)
        ? (body.responsibleRoles.map(String) as RoleId[])
        : ['records_officer', 'department_head'],
      status: 'Draft',
      version: 1,
      isTemplate: Boolean(body.isTemplate),
      autoTriggerOnCorrespondence: Boolean(body.autoTriggerOnCorrespondence),
      autoTriggerDirection: (body.autoTriggerDirection as VisualWorkflowDefinition['autoTriggerDirection']) || 'Incoming',
      startConditionEn: String(body.startConditionEn || 'Manually started or triggered by matching correspondence.').trim(),
      completionCriteriaEn: String(body.completionCriteriaEn || 'All required approvals recorded and audit trail sealed.').trim(),
      mandatoryAttachments: Array.isArray(body.mandatoryAttachments)
        ? body.mandatoryAttachments.map(String).filter(Boolean)
        : [],
      defaultSlaHours: Math.max(1, Number(body.defaultSlaHours) || 24),
      reminderHoursBefore: Math.max(1, Number(body.reminderHoursBefore) || 4),
      escalationPolicyEn: String(body.escalationPolicyEn || '').trim(),
      notifyOnStart: body.notifyOnStart !== false,
      notifyOnComplete: body.notifyOnComplete !== false,
      nodes: Array.isArray(body.nodes) && body.nodes.length > 0 ? (body.nodes as VisualWorkflowNode[]) : defaultNodes,
      edges: Array.isArray(body.edges) ? (body.edges as VisualWorkflowEdge[]) : defaultEdges,
      groups: Array.isArray(body.groups) ? (body.groups as VisualWorkflowGroup[]) : [],
      versionHistory: [],
      createdByNameEn: actorUser.nameEn,
      updatedByNameEn: actorUser.nameEn,
      createdAtIso: now,
      updatedAtIso: now,
    };

    state.visualWorkflows.unshift(created);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_CREATED',
      targetType: 'VisualWorkflow',
      targetRef: created.code,
      detailsEn: `Created visual workflow "${created.nameEn}" (${created.nodes.length} nodes, ${created.edges.length} connectors).`,
      detailsAm: `የሥራ ፍሰት ንድፍ «${created.nameAm}» ተፈጥሯል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:created', created.id);
    res.status(201).json({ workflow: created, state: sanitizeStateForUser(state, actorUser.id) });
  });

  app.patch('/api/visual-workflows/:id', (req, res) => {
    const wf = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Visual workflow not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.edit &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to edit visual workflows.' });
    }

    if (typeof body.nameEn === 'string' && body.nameEn.trim()) wf.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string') wf.nameAm = body.nameAm.trim() || wf.nameEn;
    if (typeof body.code === 'string' && body.code.trim()) wf.code = body.code.trim().toUpperCase();
    if (typeof body.descriptionEn === 'string') wf.descriptionEn = body.descriptionEn.trim();
    if (typeof body.descriptionAm === 'string') wf.descriptionAm = body.descriptionAm.trim();
    if (typeof body.category === 'string') wf.category = body.category as VisualWorkflowDefinition['category'];
    if (Array.isArray(body.applicableDocTypes)) wf.applicableDocTypes = body.applicableDocTypes.map(String).filter(Boolean);
    if (Array.isArray(body.responsibleDepartmentIds)) wf.responsibleDepartmentIds = body.responsibleDepartmentIds.map(String).filter(Boolean);
    if (Array.isArray(body.responsibleRoles)) wf.responsibleRoles = body.responsibleRoles.map(String) as RoleId[];
    if (typeof body.autoTriggerOnCorrespondence === 'boolean') wf.autoTriggerOnCorrespondence = body.autoTriggerOnCorrespondence;
    if (typeof body.autoTriggerDirection === 'string') wf.autoTriggerDirection = body.autoTriggerDirection as VisualWorkflowDefinition['autoTriggerDirection'];
    if (typeof body.startConditionEn === 'string') wf.startConditionEn = body.startConditionEn.trim();
    if (typeof body.completionCriteriaEn === 'string') wf.completionCriteriaEn = body.completionCriteriaEn.trim();
    if (Array.isArray(body.mandatoryAttachments)) wf.mandatoryAttachments = body.mandatoryAttachments.map(String).filter(Boolean);
    if (body.defaultSlaHours !== undefined) wf.defaultSlaHours = Math.max(1, Number(body.defaultSlaHours) || 24);
    if (body.reminderHoursBefore !== undefined) wf.reminderHoursBefore = Math.max(1, Number(body.reminderHoursBefore) || 4);
    if (typeof body.escalationPolicyEn === 'string') wf.escalationPolicyEn = body.escalationPolicyEn.trim();
    if (typeof body.notifyOnStart === 'boolean') wf.notifyOnStart = body.notifyOnStart;
    if (typeof body.notifyOnComplete === 'boolean') wf.notifyOnComplete = body.notifyOnComplete;
    if (typeof body.isTemplate === 'boolean') wf.isTemplate = body.isTemplate;
    if (body.status === 'Draft' || body.status === 'Archived') wf.status = body.status;
    if (Array.isArray(body.nodes)) wf.nodes = body.nodes as VisualWorkflowNode[];
    if (Array.isArray(body.edges)) wf.edges = body.edges as VisualWorkflowEdge[];
    if (Array.isArray(body.groups)) wf.groups = body.groups as VisualWorkflowGroup[];

    wf.updatedByNameEn = actorUser.nameEn;
    wf.updatedAtIso = new Date().toISOString();

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_UPDATED',
      targetType: 'VisualWorkflow',
      targetRef: wf.code,
      detailsEn: `Saved visual workflow "${wf.nameEn}" (${wf.nodes.length} nodes, ${wf.edges.length} connectors).`,
      detailsAm: `የሥራ ፍሰት ንድፍ «${wf.nameAm}» ተዘምኗል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:updated', wf.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/visual-workflows/:id/publish', (req, res) => {
    const wf = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Visual workflow not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.approve &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Approval or admin permission required to publish visual workflows.' });
    }

    if (Array.isArray(body.nodes)) wf.nodes = body.nodes as VisualWorkflowNode[];
    if (Array.isArray(body.edges)) wf.edges = body.edges as VisualWorkflowEdge[];
    if (Array.isArray(body.groups)) wf.groups = body.groups as VisualWorkflowGroup[];

    const issues = validateVisualWorkflow(wf);
    const errors = issues.filter((i) => i.severity === 'error');
    if (errors.length > 0) {
      return res.status(400).json({
        error: `Cannot publish: ${errors[0].messageEn}`,
        issues,
      });
    }

    const now = new Date().toISOString();
    const nextVersion = wf.versionHistory.length > 0 ? wf.version + 1 : wf.version;
    wf.version = nextVersion;
    wf.status = 'Published';
    wf.publishedAtIso = now;
    wf.updatedAtIso = now;
    wf.updatedByNameEn = actorUser.nameEn;
    wf.versionHistory.unshift({
      version: nextVersion,
      publishedAtIso: now,
      publishedByNameEn: actorUser.nameEn,
      changeNoteEn: String(body.changeNoteEn || `Published v${nextVersion}`).trim(),
      nodes: structuredClone(wf.nodes),
      edges: structuredClone(wf.edges),
      groups: structuredClone(wf.groups || []),
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_PUBLISHED',
      targetType: 'VisualWorkflow',
      targetRef: wf.code,
      detailsEn: `Published visual workflow "${wf.nameEn}" v${nextVersion} (${wf.nodes.length} nodes).`,
      detailsAm: `የሥራ ፍሰት ንድፍ «${wf.nameAm}» እትም v${nextVersion} ታትሟል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:published', wf.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/visual-workflows/:id/duplicate', (req, res) => {
    const src = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!src) return res.status(404).json({ error: 'Visual workflow not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.create &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to duplicate visual workflows.' });
    }
    const now = new Date().toISOString();
    const seq = String((state.visualWorkflows?.length || 0) + 1).padStart(3, '0');
    const copy: VisualWorkflowDefinition = {
      ...structuredClone(src),
      id: `vwf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: `WF-SOP-${seq}`,
      nameEn: `${src.nameEn} (Copy)`,
      nameAm: `${src.nameAm} (ቅጂ)`,
      status: 'Draft',
      version: 1,
      isTemplate: false,
      autoTriggerOnCorrespondence: false,
      versionHistory: [],
      createdByNameEn: actorUser.nameEn,
      updatedByNameEn: actorUser.nameEn,
      createdAtIso: now,
      updatedAtIso: now,
      publishedAtIso: undefined,
    };
    state.visualWorkflows!.unshift(copy);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_DUPLICATED',
      targetType: 'VisualWorkflow',
      targetRef: copy.code,
      detailsEn: `Duplicated "${src.nameEn}" (${src.code}) as "${copy.nameEn}" (${copy.code}).`,
      detailsAm: `«${src.nameAm}» እንደ «${copy.nameAm}» ተገልብጧል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:duplicated', copy.id);
    res.status(201).json({ workflow: copy, state: sanitizeStateForUser(state, actorUser.id) });
  });

  app.post('/api/visual-workflows/:id/restore-version', (req, res) => {
    const wf = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Visual workflow not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.edit &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to restore workflow versions.' });
    }
    const targetVersion = Number(body.version);
    const snap = wf.versionHistory.find((v) => v.version === targetVersion);
    if (!snap) return res.status(404).json({ error: `Version v${targetVersion} not found.` });

    wf.nodes = structuredClone(snap.nodes);
    wf.edges = structuredClone(snap.edges);
    wf.groups = structuredClone(snap.groups || []);
    wf.status = 'Draft';
    wf.updatedAtIso = new Date().toISOString();
    wf.updatedByNameEn = actorUser.nameEn;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_VERSION_RESTORED',
      targetType: 'VisualWorkflow',
      targetRef: wf.code,
      detailsEn: `Restored "${wf.nameEn}" to snapshot v${targetVersion} as Draft.`,
      detailsAm: `«${wf.nameAm}» ወደ እትም v${targetVersion} ተመልሷል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:restored', wf.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/visual-workflows/:id', (req, res) => {
    const wf = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Visual workflow not found.' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (
      !rolePerms.moduleMatrix.workflowManagement.delete &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to delete visual workflows.' });
    }
    const hasRunning = (state.visualWorkflowExecutions || []).some(
      (ex) => ex.workflowId === wf.id && ex.status === 'Running'
    );
    if (hasRunning) {
      return res.status(409).json({
        error: 'Cannot delete a workflow that has active running executions. Complete or cancel them first.',
      });
    }
    state.visualWorkflows = (state.visualWorkflows || []).filter((w) => w.id !== wf.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_DELETED',
      targetType: 'VisualWorkflow',
      targetRef: wf.code,
      detailsEn: `Deleted visual workflow "${wf.nameEn}" (${wf.code}).`,
      detailsAm: `የሥራ ፍሰት ንድፍ «${wf.nameAm}» ተሰርዟል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:deleted', wf.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/visual-workflows/:id/execute', (req, res) => {
    const wf = (state.visualWorkflows || []).find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Visual workflow not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.create &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to start a workflow execution.' });
    }
    if (wf.status !== 'Published') {
      return res.status(400).json({ error: 'Only Published workflows can be executed. Publish this workflow first.' });
    }

    const sourceType = (body.sourceType === 'Document' ? 'Document' : body.sourceType === 'SOP' ? 'SOP' : 'Correspondence') as
      | 'Correspondence'
      | 'Document'
      | 'SOP';
    const sourceId = String(body.sourceId || '').trim();

    let sourceRef = String(body.sourceRef || '').trim();
    let subjectEn = String(body.subjectEn || '').trim();
    let subjectAm = String(body.subjectAm || '').trim();
    let priority: 'Urgent' | 'High' | 'Normal' =
      body.priority === 'Urgent' || body.priority === 'High' ? body.priority : 'Normal';
    let classification: 'Public' | 'Internal' | 'Confidential' | 'Restricted' = 'Internal';
    let direction: 'Incoming' | 'Outgoing' | 'Internal' | undefined;
    let documentType = String(body.documentType || '').trim() || undefined;
    let departmentNameEn = String(body.departmentNameEn || '').trim() || undefined;

    if (sourceType === 'Correspondence' && sourceId) {
      const cor = state.correspondence.find((c) => c.id === sourceId);
      if (cor) {
        sourceRef = cor.refNumber;
        subjectEn = cor.subjectEn;
        subjectAm = cor.subjectAm;
        priority = cor.priority;
        classification = 'Internal';
        direction = cor.direction;
        documentType = `${cor.direction} Letter`;
        departmentNameEn = cor.recipientEn || actorUser.departmentEn;
      }
    } else if (sourceType === 'Document' && sourceId) {
      const doc = state.documents.find((d) => d.id === sourceId);
      if (doc) {
        sourceRef = doc.refNumber;
        subjectEn = doc.titleEn;
        subjectAm = doc.titleAm;
        classification = doc.classification || 'Internal';
        documentType = doc.category;
        departmentNameEn = doc.departmentEn;
      }
    }

    if (!subjectEn) {
      return res.status(400).json({ error: 'Select a valid correspondence/document or provide a subject.' });
    }
    if (!sourceRef) {
      sourceRef = `REF-${Date.now().toString().slice(-5)}`;
    }

    const exec = startVisualWorkflowExecution(state, wf, actorUser, {
      sourceType,
      sourceId: sourceId || sourceRef,
      sourceRef,
      subjectEn,
      subjectAm: subjectAm || subjectEn,
      documentType,
      direction,
      priority,
      classification,
      departmentNameEn,
    });

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_EXECUTED',
      targetType: 'VisualWorkflowExecution',
      targetRef: exec.instanceRef,
      detailsEn: `Started ${wf.code} v${wf.version} for ${sourceRef} ("${subjectEn}"). Active step(s): ${exec.currentNodeIds.length}.`,
      detailsAm: `${wf.code} v${wf.version} ለ${sourceRef} ተጀምሯል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:executed', exec.id);
    res.status(201).json({ execution: exec, state: sanitizeStateForUser(state, actorUser.id) });
  });

  app.post('/api/visual-workflow-executions/:execId/advance', (req, res) => {
    const exec = (state.visualWorkflowExecutions || []).find((e) => e.id === req.params.execId);
    if (!exec) return res.status(404).json({ error: 'Workflow execution not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (
      !rolePerms.moduleMatrix.workflowManagement.approve &&
      !rolePerms.moduleMatrix.workflowManagement.edit &&
      !rolePerms.moduleMatrix.workflowManagement.manage &&
      roleId !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Permission required to advance workflow steps.' });
    }

    const nodeId = String(body.nodeId || exec.currentNodeIds[0] || '').trim();
    const validOutcomes: VisualWorkflowStepOutcome[] = [
      'approved',
      'rejected',
      'resubmit',
      'forwarded',
      'completed',
      'yes',
      'no',
    ];
    const outcome = (
      validOutcomes.includes(body.outcome as VisualWorkflowStepOutcome) ? body.outcome : 'completed'
    ) as VisualWorkflowStepOutcome;
    const comment = typeof body.comment === 'string' ? body.comment : undefined;
    const overrideUserId = typeof body.reassignUserId === 'string' && body.reassignUserId ? body.reassignUserId : undefined;
    const overrideDeptId = typeof body.targetDepartmentId === 'string' && body.targetDepartmentId ? body.targetDepartmentId : undefined;

    const result = advanceVisualWorkflowExecution(
      state,
      exec,
      nodeId,
      outcome,
      actorUser,
      comment,
      overrideUserId,
      overrideDeptId
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: `VISUAL_WORKFLOW_STEP_${outcome.toUpperCase()}`,
      targetType: 'VisualWorkflowExecution',
      targetRef: exec.instanceRef,
      detailsEn: `Advanced ${exec.instanceRef} (${exec.sourceRef}) at node ${nodeId} with outcome "${outcome}". Status: ${exec.status}.${comment ? ` Note: ${comment}` : ''}`,
      detailsAm: `የፍሰት አፈጻጸም ${exec.instanceRef} በውጤት «${outcome}» ወደ ቀጣይ ደረጃ ተላልፏል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:advanced', exec.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/visual-workflow-executions/:execId/cancel', (req, res) => {
    const exec = (state.visualWorkflowExecutions || []).find((e) => e.id === req.params.execId);
    if (!exec) return res.status(404).json({ error: 'Workflow execution not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.workflowManagement.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Administrator permission required to cancel a workflow execution.' });
    }
    const now = new Date().toISOString();
    exec.status = 'Cancelled';
    exec.currentNodeIds = [];
    exec.completedAtIso = now;
    exec.updatedAtIso = now;
    for (const step of exec.steps) {
      if (step.status === 'Active') {
        step.status = 'Skipped';
        step.completedAtIso = now;
        step.comment = String(body.reason || 'Cancelled by administrator');
      }
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Workflow Management',
      activityCategory: 'Workflow Assignment & Approval',
      action: 'VISUAL_WORKFLOW_CANCELLED',
      targetType: 'VisualWorkflowExecution',
      targetRef: exec.instanceRef,
      detailsEn: `Cancelled workflow execution ${exec.instanceRef} for ${exec.sourceRef}.`,
      detailsAm: `የፍሰት አፈጻጸም ${exec.instanceRef} ተሰርዟል።`,
    });
    saveStore(state);
    broadcastStateUpdate('visual_workflow:cancelled', exec.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Committees & Meetings CRUD
  app.post('/api/committees', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to create committees.' });
    }
    const nameEn = String(body.nameEn || '').trim();
    if (!nameEn) return res.status(400).json({ error: 'Committee name is required.' });
    const committee = {
      id: `cmt-${Date.now()}`,
      nameEn,
      nameAm: String(body.nameAm || nameEn).trim(),
      mandateEn: String(body.mandateEn || 'Governance and oversight committee.'),
      mandateAm: String(body.mandateAm || body.mandateEn || 'የአስተዳደር እና ክትትል ኮሚቴ።'),
      chairEn: String(body.chairEn || actorUser.nameEn),
      chairAm: String(body.chairAm || actorUser.nameAm),
      memberCount: Math.max(2, Number(body.memberCount || 7)),
      quorumRequired: Math.max(1, Number(body.quorumRequired || 5)),
    };
    state.committees.push(committee);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'COMMITTEE_CREATED',
      targetType: 'Committee',
      targetRef: committee.nameEn,
      detailsEn: `Created committee "${committee.nameEn}" (Quorum ${committee.quorumRequired}/${committee.memberCount})`,
      detailsAm: `"${committee.nameAm}" ኮሚቴ ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('committee:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/committees/:id', (req, res) => {
    const cmt = state.committees.find((c) => c.id === req.params.id);
    if (!cmt) return res.status(404).json({ error: 'Committee not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to update committees.' });
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) cmt.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string' && body.nameAm.trim()) cmt.nameAm = body.nameAm.trim();
    if (typeof body.mandateEn === 'string') cmt.mandateEn = body.mandateEn;
    if (typeof body.mandateAm === 'string') cmt.mandateAm = body.mandateAm;
    if (typeof body.chairEn === 'string' && body.chairEn.trim()) cmt.chairEn = body.chairEn.trim();
    if (typeof body.chairAm === 'string' && body.chairAm.trim()) cmt.chairAm = body.chairAm.trim();
    if (typeof body.memberCount === 'number') cmt.memberCount = Math.max(2, body.memberCount);
    if (typeof body.quorumRequired === 'number') cmt.quorumRequired = Math.max(1, Math.min(cmt.memberCount, body.quorumRequired));
    state.meetings.forEach((m) => {
      if (m.committeeId === cmt.id) {
        m.committeeNameEn = cmt.nameEn;
        m.committeeNameAm = cmt.nameAm;
        if (m.status !== 'Closed') m.quorumRequired = cmt.quorumRequired;
      }
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'COMMITTEE_UPDATED',
      targetType: 'Committee',
      targetRef: cmt.nameEn,
      detailsEn: `Updated committee "${cmt.nameEn}"`,
      detailsAm: `"${cmt.nameAm}" ኮሚቴ ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('committee:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/committees/:id', (req, res) => {
    const cmt = state.committees.find((c) => c.id === req.params.id);
    if (!cmt) return res.status(404).json({ error: 'Committee not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to delete committees.' });
    }
    const activeMeetings = state.meetings.filter((m) => m.committeeId === cmt.id && m.status !== 'Closed');
    if (activeMeetings.length > 0) {
      return res.status(409).json({
        error: `Cannot delete committee with ${activeMeetings.length} active or scheduled meeting(s). Close or delete those meetings first.`,
      });
    }
    state.committees = state.committees.filter((c) => c.id !== cmt.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'COMMITTEE_DELETED',
      targetType: 'Committee',
      targetRef: cmt.nameEn,
      detailsEn: `Deleted committee "${cmt.nameEn}"`,
      detailsAm: `"${cmt.nameAm}" ኮሚቴ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('committee:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/meetings', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to schedule meetings.' });
    }
    const committee = state.committees.find((c) => c.id === body.committeeId) || state.committees[0];
    const meeting = {
      id: `mtg-${Date.now()}`,
      committeeId: committee.id,
      committeeNameEn: committee.nameEn,
      committeeNameAm: committee.nameAm,
      titleEn: String(body.titleEn || 'Committee Session'),
      titleAm: String(body.titleAm || body.titleEn || 'የኮሚቴ ስብሰባ'),
      scheduledAtIso: typeof body.scheduledAtIso === 'string' && body.scheduledAtIso
        ? body.scheduledAtIso
        : new Date(Date.now() + 3 * 86400000).toISOString(),
      locationEn: String(body.locationEn || 'Main Executive Hall'),
      locationAm: String(body.locationAm || 'ዋና የሥራ አስፈጻሚ አዳራሽ'),
      status: 'Scheduled' as const,
      attendeesPresent: 0,
      quorumRequired: committee.quorumRequired,
      isTemplate: Boolean(body.isTemplate),
      agenda: [
        {
          id: `ag-${Date.now()}`,
          order: 1,
          topicEn: String(body.initialTopicEn || 'Opening & Quorum Check'),
          topicAm: String(body.initialTopicAm || 'መክፈቻ እና ምልዓተ ጉባኤ ማረጋገጫ'),
          presenterEn: committee.chairEn,
          presenterAm: committee.chairAm,
          durationMinutes: 20,
        },
      ],
      minutesSummaryEn: '',
      minutesSummaryAm: '',
      resolutions: [],
      actionItems: [],
      attachedDocRefs: [],
    };
    state.meetings.unshift(meeting);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'MEETING_SCHEDULED',
      targetType: 'Meeting',
      targetRef: meeting.titleEn,
      detailsEn: `Scheduled meeting for ${committee.nameEn}`,
      detailsAm: `ለ${committee.nameAm} ስብሰባ ተይዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('meeting:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/meetings/:id', (req, res) => {
    const mtg = state.meetings.find((m) => m.id === req.params.id);
    if (!mtg) return res.status(404).json({ error: 'Meeting not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to update meetings.' });
    }
    if (typeof body.titleEn === 'string' && body.titleEn.trim()) mtg.titleEn = body.titleEn.trim();
    if (typeof body.titleAm === 'string' && body.titleAm.trim()) mtg.titleAm = body.titleAm.trim();
    if (typeof body.scheduledAtIso === 'string' && body.scheduledAtIso.trim()) mtg.scheduledAtIso = body.scheduledAtIso.trim();
    if (typeof body.locationEn === 'string' && body.locationEn.trim()) mtg.locationEn = body.locationEn.trim();
    if (typeof body.locationAm === 'string' && body.locationAm.trim()) mtg.locationAm = body.locationAm.trim();
    if (typeof body.quorumRequired === 'number') mtg.quorumRequired = Math.max(1, body.quorumRequired);
    if (body.status && ['Scheduled', 'Agenda Finalized', 'Convened', 'Minutes Drafted', 'Closed'].includes(String(body.status))) {
      mtg.status = String(body.status) as MeetingRecord['status'];
    }
    if (typeof body.attendeesPresent === 'number') mtg.attendeesPresent = body.attendeesPresent;
    if (typeof body.minutesSummaryEn === 'string') mtg.minutesSummaryEn = body.minutesSummaryEn;
    if (typeof body.minutesSummaryAm === 'string') mtg.minutesSummaryAm = body.minutesSummaryAm;

    if (body.newAgendaItem && typeof body.newAgendaItem === 'object') {
      const ag = body.newAgendaItem as Record<string, unknown>;
      mtg.agenda.push({
        id: `ag-${Date.now()}`,
        order: mtg.agenda.length + 1,
        topicEn: String(ag.topicEn || 'Agenda Item'),
        topicAm: String(ag.topicAm || ag.topicEn || 'የአጀንዳ ነጥብ'),
        presenterEn: String(ag.presenterEn || actorUser.nameEn),
        presenterAm: String(ag.presenterAm || actorUser.nameAm),
        durationMinutes: Math.max(5, Number(ag.durationMinutes || 15)),
      });
    }
    if (typeof body.deleteAgendaId === 'string') {
      mtg.agenda = mtg.agenda
        .filter((a) => a.id !== body.deleteAgendaId)
        .map((a, idx) => ({ ...a, order: idx + 1 }));
    }

    if (body.newResolution && typeof body.newResolution === 'object') {
      const resItem = body.newResolution as Record<string, unknown>;
      const votesFor = Number(resItem.votesFor || 0);
      const votesAgainst = Number(resItem.votesAgainst || 0);
      const abstentions = Number(resItem.abstentions || 0);
      mtg.resolutions.push({
        id: `res-${Date.now()}`,
        code: String(resItem.code || `RES-${mtg.resolutions.length + 1}`),
        summaryEn: String(resItem.summaryEn || ''),
        summaryAm: String(resItem.summaryAm || resItem.summaryEn || ''),
        votesFor,
        votesAgainst,
        abstentions,
        passed: typeof resItem.passed === 'boolean' ? resItem.passed : votesFor > votesAgainst,
      });
    }
    if (typeof body.deleteResolutionId === 'string') {
      mtg.resolutions = mtg.resolutions.filter((r) => r.id !== body.deleteResolutionId);
    }

    if (body.newActionItem && typeof body.newActionItem === 'object') {
      const nai = body.newActionItem as Record<string, unknown>;
      const act = {
        id: `act-${Date.now()}`,
        descriptionEn: String(nai.descriptionEn),
        descriptionAm: String(nai.descriptionAm || nai.descriptionEn),
        ownerEn: String(nai.ownerEn || 'Tigist Abebe'),
        ownerAm: String(nai.ownerAm || 'ወ/ሮ ትዕግሥት አበበ'),
        dueDateIso: new Date(Date.now() + 7 * 86400000).toISOString(),
        status: 'Open' as const,
        linkedSopCode: nai.linkedSopCode ? String(nai.linkedSopCode) : undefined,
      };
      mtg.actionItems.push(act);
    }
    if (body.updateActionItem && typeof body.updateActionItem === 'object') {
      const uai = body.updateActionItem as Record<string, unknown>;
      const targetAct = mtg.actionItems.find((a) => a.id === String(uai.id));
      if (targetAct) {
        if (uai.status && ['Open', 'In Progress', 'Completed'].includes(String(uai.status))) {
          targetAct.status = String(uai.status) as 'Open' | 'In Progress' | 'Completed';
        }
        if (typeof uai.descriptionEn === 'string' && uai.descriptionEn.trim()) targetAct.descriptionEn = uai.descriptionEn.trim();
        if (typeof uai.descriptionAm === 'string' && uai.descriptionAm.trim()) targetAct.descriptionAm = uai.descriptionAm.trim();
      }
    }
    if (typeof body.deleteActionId === 'string') {
      mtg.actionItems = mtg.actionItems.filter((a) => a.id !== body.deleteActionId);
    }
    if (body.convertActionId) {
      const act = mtg.actionItems.find((a) => a.id === body.convertActionId);
      if (act && !act.convertedToTaskId) {
        const taskId = `wf-${Date.now()}`;
        act.convertedToTaskId = taskId;
        state.workflows.unshift({
          id: taskId,
          titleEn: `Meeting Action: ${act.descriptionEn}`,
          titleAm: `የስብሰባ እርምጃ፡ ${act.descriptionAm}`,
          sourceType: 'Meeting Action',
          sourceRef: mtg.committeeNameEn,
          requesterEn: mtg.committeeNameEn,
          requesterAm: mtg.committeeNameAm,
          assigneeId: 'usr-2',
          assigneeEn: act.ownerEn,
          assigneeAm: act.ownerAm,
          status: 'Pending',
          priority: 'High',
          slaDueIso: act.dueDateIso,
          createdAtIso: new Date().toISOString(),
          sopTriggered: Boolean(act.linkedSopCode),
          routingRuleEn: 'Converted from Committee Resolution Action Item',
          routingRuleAm: 'ከኮሚቴ ስብሰባ ውሳኔ ወደ ተግባር የተቀየረ',
        });
      }
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'MEETING_UPDATED',
      targetType: 'Meeting',
      targetRef: mtg.titleEn,
      detailsEn: `Updated meeting "${mtg.titleEn}" (${mtg.status})`,
      detailsAm: `"${mtg.titleAm}" ስብሰባ ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('meeting:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/meetings/:id', (req, res) => {
    const mtg = state.meetings.find((m) => m.id === req.params.id);
    if (!mtg) return res.status(404).json({ error: 'Meeting not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.permissions.meetingsManage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Meetings management permission required to delete meetings.' });
    }
    state.meetings = state.meetings.filter((m) => m.id !== mtg.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Meetings & Committees',
      activityCategory: 'Administrative Operations',
      action: 'MEETING_DELETED',
      targetType: 'Meeting',
      targetRef: mtg.titleEn,
      detailsEn: `Cancelled and deleted meeting "${mtg.titleEn}"`,
      detailsAm: `"${mtg.titleAm}" ስብሰባ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('meeting:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Files (enforces centralized Storage Settings: maxFileSizeMb & allowedExtensions)
  app.post('/api/files', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.documentManagement.create && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Create permission required to upload files or create folders.' });
    }
    const isFolder = Boolean(body.isFolder);
    const nameEn = String(body.nameEn || (isFolder ? 'New Folder' : 'Uploaded_Document.pdf')).trim();
    const sizeBytes = isFolder ? 0 : Number(body.sizeBytes || 420000);

    if (!isFolder && state.settings.storage) {
      const maxBytes = Math.max(1, state.settings.storage.maxFileSizeMb) * 1024 * 1024;
      if (sizeBytes > maxBytes) {
        return res.status(400).json({
          error: `File exceeds configured maximum size limit (${state.settings.storage.maxFileSizeMb} MB).`,
        });
      }
      const allowed = state.settings.storage.allowedExtensions.map((ext) => ext.toLowerCase().replace(/^\./, ''));
      const extMatch = nameEn.toLowerCase().match(/\.([a-z0-9]+)$/);
      const ext = extMatch ? extMatch[1] : '';
      if (allowed.length > 0 && (!ext || !allowed.includes(ext))) {
        return res.status(400).json({
          error: `File extension ".${ext || 'none'}" is blocked by Enterprise Storage Policy. Allowed: ${allowed.join(', ')}.`,
        });
      }
    }

    const node = {
      id: `file-${Date.now()}`,
      nameEn,
      nameAm: String(body.nameAm || nameEn || (isFolder ? 'አዲስ አቃፊ' : 'የተጫነ_ፋይል.pdf')),
      drive: (body.drive as 'My Drive' | 'Shared Drives' | 'Computers' | 'SOP Repository') || 'My Drive',
      folderPath: String(body.folderPath || '/Uploads/EFY 2019'),
      sizeBytes,
      updatedAtIso: new Date().toISOString(),
      offlineSynced: Boolean(body.offlineSynced),
      classification: (body.classification as 'Public' | 'Internal' | 'Confidential' | 'Restricted') || 'Internal',
      mimeType: String(body.mimeType || (isFolder ? 'inode/directory' : 'application/pdf')),
      isFolder,
      starred: false,
    };
    state.files.unshift(node);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'File Manager',
      activityCategory: 'Document Access & Modification',
      action: isFolder ? 'FOLDER_CREATED' : 'FILE_UPLOADED',
      targetType: isFolder ? 'Folder' : 'File',
      targetRef: node.nameEn,
      detailsEn: `Created ${isFolder ? 'folder' : 'file'} "${node.nameEn}" in ${node.drive}${node.folderPath}`,
      detailsAm: `"${node.nameAm}" በ${node.drive} ውስጥ ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('file:created', node.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/files/:id', (req, res) => {
    const f = state.files.find((x) => x.id === req.params.id);
    if (!f) return res.status(404).json({ error: 'File not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);

    const isEditingStructure =
      typeof body.nameEn === 'string' ||
      typeof body.folderPath === 'string' ||
      typeof body.drive === 'string' ||
      typeof body.classification === 'string';
    if (isEditingStructure && !rolePerms.moduleMatrix.documentManagement.edit && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Edit permission required to modify files or folders.' });
    }

    if (typeof body.offlineSynced === 'boolean') {
      f.offlineSynced = body.offlineSynced;
    }
    if (typeof body.starred === 'boolean') {
      f.starred = body.starred;
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) {
      f.nameEn = body.nameEn.trim();
      f.nameAm = typeof body.nameAm === 'string' && body.nameAm.trim() ? body.nameAm.trim() : f.nameEn;
    }
    if (typeof body.folderPath === 'string' && body.folderPath.trim()) {
      f.folderPath = body.folderPath.trim();
    }
    if (typeof body.drive === 'string') {
      f.drive = body.drive as 'My Drive' | 'Shared Drives' | 'Computers' | 'SOP Repository';
    }
    if (typeof body.classification === 'string' && ['Public', 'Internal', 'Confidential', 'Restricted'].includes(body.classification)) {
      f.classification = body.classification as 'Public' | 'Internal' | 'Confidential' | 'Restricted';
    }
    f.updatedAtIso = new Date().toISOString();

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'File Manager',
      activityCategory: 'Document Access & Modification',
      action: 'FILE_UPDATED',
      targetType: f.isFolder ? 'Folder' : 'File',
      targetRef: f.nameEn,
      detailsEn: `Updated "${f.nameEn}" in ${f.drive}${f.folderPath}`,
      detailsAm: `"${f.nameAm}" በ${f.drive} ውስጥ ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('file:updated', f.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/files/:id/copy', (req, res) => {
    const source = state.files.find((x) => x.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'File not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.documentManagement.create && !rolePerms.moduleMatrix.documentManagement.edit && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Create or Edit permission required to copy files.' });
    }
    const copyNode = {
      ...structuredClone(source),
      id: `file-${Date.now()}`,
      nameEn: `Copy_of_${source.nameEn}`,
      nameAm: `ቅጂ_${source.nameAm}`,
      folderPath: typeof body.folderPath === 'string' && body.folderPath.trim() ? body.folderPath.trim() : source.folderPath,
      updatedAtIso: new Date().toISOString(),
    };
    state.files.unshift(copyNode);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'File Manager',
      activityCategory: 'Document Access & Modification',
      action: 'FILE_COPIED',
      targetType: 'File',
      targetRef: copyNode.nameEn,
      detailsEn: `Copied "${source.nameEn}" to "${copyNode.nameEn}"`,
      detailsAm: `"${source.nameAm}" ወደ "${copyNode.nameAm}" ተቀድቷል`,
    });
    saveStore(state);
    broadcastStateUpdate('file:copied', copyNode.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/files/:id/shortcut', (req, res) => {
    const source = state.files.find((x) => x.id === req.params.id);
    if (!source) return res.status(404).json({ error: 'File not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.documentManagement.create && !rolePerms.moduleMatrix.documentManagement.edit && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Create or Edit permission required to create shortcuts.' });
    }
    const shortcutNode = {
      ...structuredClone(source),
      id: `file-${Date.now()}`,
      nameEn: `Shortcut -> ${source.nameEn}`,
      nameAm: `አቋራጭ -> ${source.nameAm}`,
      drive: (body.drive as 'My Drive' | 'Shared Drives' | 'Computers' | 'SOP Repository') || 'My Drive',
      folderPath: typeof body.folderPath === 'string' && body.folderPath.trim() ? body.folderPath.trim() : '/Shortcuts',
      shortcutToId: source.id,
      updatedAtIso: new Date().toISOString(),
    };
    state.files.unshift(shortcutNode);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'File Manager',
      activityCategory: 'Document Access & Modification',
      action: 'FILE_SHORTCUT_CREATED',
      targetType: 'Shortcut',
      targetRef: source.nameEn,
      detailsEn: `Created shortcut to "${source.nameEn}" in ${shortcutNode.drive}${shortcutNode.folderPath}`,
      detailsAm: `ለ"${source.nameAm}" አቋራጭ ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('file:shortcut', shortcutNode.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/files/:id', (req, res) => {
    const target = state.files.find((x) => x.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'File not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!rolePerms.moduleMatrix.documentManagement.delete && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Delete permission required to remove files or folders.' });
    }
    state.files = state.files.filter((x) => x.id !== req.params.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'File Manager',
      activityCategory: 'Document Access & Modification',
      action: 'FILE_DELETED',
      targetType: target.isFolder ? 'Folder' : 'File',
      targetRef: target.nameEn,
      detailsEn: `Deleted "${target.nameEn}" from ${target.drive}`,
      detailsAm: `"${target.nameAm}" ከ${target.drive} ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('file:deleted', target.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Holidays CRUD
  app.post('/api/holidays', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to manage calendar holidays.' });
    }
    const holiday = {
      id: `hol-${Date.now()}`,
      nameEn: String(body.nameEn || 'Custom Holiday'),
      nameAm: String(body.nameAm || body.nameEn || 'ብሔራዊ በዓል'),
      ecMonth: Math.max(1, Math.min(13, Number(body.ecMonth || 1))),
      ecDay: Math.max(1, Math.min(30, Number(body.ecDay || 1))),
      movable: Boolean(body.movable),
      category: (body.category === 'Religious' ? 'Religious' : 'Public') as 'Public' | 'Religious',
    };
    state.holidays.push(holiday);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'HOLIDAY_CREATED',
      targetType: 'Holiday',
      targetRef: holiday.nameEn,
      detailsEn: `Added Ethiopian calendar holiday "${holiday.nameEn}" (${holiday.ecMonth}/${holiday.ecDay})`,
      detailsAm: `የኢትዮጵያ በዓል "${holiday.nameAm}" ተጨምሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('holiday:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/holidays/:id', (req, res) => {
    const holiday = state.holidays.find((h) => h.id === req.params.id);
    if (!holiday) return res.status(404).json({ error: 'Holiday not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to update calendar holidays.' });
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) holiday.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string' && body.nameAm.trim()) holiday.nameAm = body.nameAm.trim();
    if (typeof body.ecMonth === 'number') holiday.ecMonth = Math.max(1, Math.min(13, body.ecMonth));
    if (typeof body.ecDay === 'number') holiday.ecDay = Math.max(1, Math.min(30, body.ecDay));
    if (typeof body.movable === 'boolean') holiday.movable = body.movable;
    if (body.category === 'Public' || body.category === 'Religious') holiday.category = body.category;
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'HOLIDAY_UPDATED',
      targetType: 'Holiday',
      targetRef: holiday.nameEn,
      detailsEn: `Updated holiday "${holiday.nameEn}" (${holiday.ecMonth}/${holiday.ecDay})`,
      detailsAm: `"${holiday.nameAm}" በዓል ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('holiday:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/holidays/:id', (req, res) => {
    const holiday = state.holidays.find((h) => h.id === req.params.id);
    if (!holiday) return res.status(404).json({ error: 'Holiday not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to delete calendar holidays.' });
    }
    state.holidays = state.holidays.filter((h) => h.id !== req.params.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'HOLIDAY_DELETED',
      targetType: 'Holiday',
      targetRef: holiday.nameEn,
      detailsEn: `Removed holiday "${holiday.nameEn}"`,
      detailsAm: `"${holiday.nameAm}" በዓል ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('holiday:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Organizational Departments CRUD
  app.post('/api/departments', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'User or System Administration permission required to create departments.' });
    }
    const nameEn = String(body.nameEn || '').trim();
    const code = String(body.code || `DEPT-${state.departments.length + 1}`).trim().toUpperCase();
    if (!nameEn) return res.status(400).json({ error: 'Department name is required.' });
    if (state.departments.some((d) => d.code.toLowerCase() === code.toLowerCase())) {
      return res.status(409).json({ error: `Department code "${code}" already exists.` });
    }
    const dept = {
      id: `dept-${Date.now()}`,
      code,
      nameEn,
      nameAm: String(body.nameAm || nameEn).trim(),
      headNameEn: String(body.headNameEn || actorUser.nameEn),
      headNameAm: String(body.headNameAm || actorUser.nameAm),
      organizationalUnit: String(body.organizationalUnit || `OU=${code},OU=MIDG,DC=midg,DC=gov,DC=et`),
      parentId: typeof body.parentId === 'string' && body.parentId ? body.parentId : undefined,
      staffCount: Math.max(0, Number(body.staffCount || 1)),
    };
    state.departments.push(dept);
    if (!state.adConfig.availableOus.includes(dept.organizationalUnit)) {
      state.adConfig.availableOus.push(dept.organizationalUnit);
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'DEPARTMENT_CREATED',
      targetType: 'Department',
      targetRef: dept.code,
      detailsEn: `Created organizational unit "${dept.nameEn}" (${dept.code})`,
      detailsAm: `የሥራ ክፍል "${dept.nameAm}" (${dept.code}) ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('department:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/departments/:id', (req, res) => {
    const dept = state.departments.find((d) => d.id === req.params.id);
    if (!dept) return res.status(404).json({ error: 'Department not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'User or System Administration permission required to update departments.' });
    }
    if (typeof body.code === 'string' && body.code.trim()) {
      const nextCode = body.code.trim().toUpperCase();
      if (state.departments.some((d) => d.id !== dept.id && d.code.toUpperCase() === nextCode)) {
        return res.status(409).json({ error: `Department code "${nextCode}" already exists.` });
      }
      dept.code = nextCode;
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) dept.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string' && body.nameAm.trim()) dept.nameAm = body.nameAm.trim();
    if (typeof body.headNameEn === 'string' && body.headNameEn.trim()) dept.headNameEn = body.headNameEn.trim();
    if (typeof body.headNameAm === 'string' && body.headNameAm.trim()) dept.headNameAm = body.headNameAm.trim();
    if (typeof body.organizationalUnit === 'string' && body.organizationalUnit.trim()) {
      dept.organizationalUnit = body.organizationalUnit.trim();
    }
    if (typeof body.staffCount === 'number') dept.staffCount = Math.max(0, body.staffCount);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'DEPARTMENT_UPDATED',
      targetType: 'Department',
      targetRef: dept.code,
      detailsEn: `Updated department "${dept.nameEn}" (${dept.code})`,
      detailsAm: `የሥራ ክፍል "${dept.nameAm}" ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('department:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/departments/:id', (req, res) => {
    const dept = state.departments.find((d) => d.id === req.params.id);
    if (!dept) return res.status(404).json({ error: 'Department not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'User or System Administration permission required to delete departments.' });
    }
    const assignedUsers = state.users.filter(
      (u) => u.active && (u.departmentEn === dept.nameEn || u.organizationalUnit === dept.organizationalUnit)
    );
    if (assignedUsers.length > 0) {
      return res.status(409).json({
        error: `Cannot delete department "${dept.nameEn}" while ${assignedUsers.length} active user(s) are assigned to it.`,
      });
    }
    const activeDocs = state.documents.filter((d) => d.status !== 'Trashed' && d.departmentEn === dept.nameEn);
    if (activeDocs.length > 0) {
      return res.status(409).json({
        error: `Cannot delete department "${dept.nameEn}" while ${activeDocs.length} active document(s) belong to it.`,
      });
    }
    state.departments = state.departments.filter((d) => d.id !== dept.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Administrative Operations',
      action: 'DEPARTMENT_DELETED',
      targetType: 'Department',
      targetRef: dept.code,
      detailsEn: `Deleted organizational department "${dept.nameEn}" (${dept.code})`,
      detailsAm: `የሥራ ክፍል "${dept.nameAm}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('department:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Enterprise Users & Active Directory CRUD
  app.post('/api/users', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'User management permission required to create user accounts.' });
    }
    const now = new Date().toISOString();
    const dept = state.departments.find((d) => d.nameEn === body.departmentEn) || state.departments[0];
    const username = String(body.username || `user.${Date.now().toString().slice(-4)}`).trim();
    if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      return res.status(409).json({ error: `Username "${username}" already exists.` });
    }
    const newUser = {
      id: `usr-${Date.now()}`,
      nameEn: String(body.nameEn || 'New Officer'),
      nameAm: String(body.nameAm || body.nameEn || 'አዲስ ባለሙያ'),
      username,
      email: String(body.email || `${username}@midg.gov.et`),
      authSource: 'Local' as const,
      organizationalUnit: dept.organizationalUnit,
      roleId: (body.roleId as RoleId) || 'staff_officer',
      assignedRoles: [(body.roleId as RoleId) || 'staff_officer'],
      departmentEn: dept.nameEn,
      departmentAm: dept.nameAm,
      clearanceLevel: (body.clearanceLevel as UserAccount['clearanceLevel']) || 'Internal',
      jobTitleEn: String(body.jobTitleEn || 'Ministry Officer'),
      jobTitleAm: String(body.jobTitleAm || 'የሚኒስቴር ባለሙያ'),
      mfaEnabled: Boolean(body.mfaEnabled ?? true),
      active: true,
      accountStatus: 'Active' as const,
      lastLoginIso: now,
    };
    state.users.unshift(newUser);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: newUser.organizationalUnit,
      module: 'User Management',
      activityCategory: 'Administrative Operations',
      action: 'LOCAL_USER_CREATED',
      targetType: 'UserAccount',
      targetRef: newUser.username,
      detailsEn: `Created local user ${newUser.nameEn} (${newUser.roleId})`,
      detailsAm: `አዲስ ተጠቃሚ ${newUser.nameAm} (${newUser.roleId}) ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('user:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/users/:id', (req, res) => {
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId: actorRoleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, actorRoleId)) {
      return res.status(403).json({ error: 'User management permission required to update accounts.' });
    }
    const prevStatus = user.accountStatus;
    const prevRole = user.roleId;
    const {
      nameEn,
      nameAm,
      email,
      departmentEn,
      clearanceLevel,
      jobTitleEn,
      jobTitleAm,
      accountStatus,
      roleId,
      assignedRoles,
      organizationalUnit,
      mfaEnabled,
    } = body as Partial<UserAccount>;

    if (typeof nameEn === 'string' && nameEn.trim()) user.nameEn = nameEn.trim();
    if (typeof nameAm === 'string' && nameAm.trim()) user.nameAm = nameAm.trim();
    if (typeof email === 'string' && email.trim()) user.email = email.trim();
    if (typeof jobTitleEn === 'string' && jobTitleEn.trim()) user.jobTitleEn = jobTitleEn.trim();
    if (typeof jobTitleAm === 'string' && jobTitleAm.trim()) user.jobTitleAm = jobTitleAm.trim();
    if (clearanceLevel && ['Public', 'Internal', 'Confidential', 'Restricted'].includes(clearanceLevel)) {
      user.clearanceLevel = clearanceLevel;
    }
    if (typeof departmentEn === 'string') {
      const dept = state.departments.find((d) => d.nameEn === departmentEn);
      if (dept) {
        user.departmentEn = dept.nameEn;
        user.departmentAm = dept.nameAm;
        user.organizationalUnit = dept.organizationalUnit;
      }
    }
    if (accountStatus) {
      if (accountStatus !== 'Active' && user.roleId === 'super_admin') {
        const otherActiveAdmins = state.users.filter((u) => u.id !== user.id && u.active && u.roleId === 'super_admin');
        if (otherActiveAdmins.length === 0) {
          return res.status(409).json({ error: 'Cannot deactivate the last active Super Administrator.' });
        }
      }
      user.accountStatus = accountStatus;
      user.active = accountStatus === 'Active';
    }
    if (roleId) {
      if (user.roleId === 'super_admin' && roleId !== 'super_admin') {
        const otherActiveAdmins = state.users.filter((u) => u.id !== user.id && u.active && u.roleId === 'super_admin');
        if (otherActiveAdmins.length === 0) {
          return res.status(409).json({ error: 'Cannot demote the last active Super Administrator.' });
        }
      }
      user.roleId = roleId;
    }
    if (Array.isArray(assignedRoles) && assignedRoles.length > 0) {
      user.assignedRoles = assignedRoles;
      user.roleId = assignedRoles[0];
    }
    if (organizationalUnit) user.organizationalUnit = organizationalUnit;
    if (typeof mfaEnabled === 'boolean') user.mfaEnabled = mfaEnabled;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: actorRoleId,
      organizationalUnit: user.organizationalUnit,
      module: 'User Management',
      activityCategory: prevRole !== user.roleId ? 'Role & Permission Changes' : 'Administrative Operations',
      action: 'USER_ACCOUNT_UPDATED',
      targetType: 'UserAccount',
      targetRef: user.username,
      detailsEn: `Updated ${user.username} (Status=${user.accountStatus}, Role=${user.roleId})`,
      detailsAm: `የ${user.username} መለያ ተዘምኗል (${user.accountStatus}, ${user.roleId})`,
      beforeState: `status=${prevStatus}, role=${prevRole}`,
      afterState: `status=${user.accountStatus}, role=${user.roleId}`,
    });
    saveStore(state);
    broadcastStateUpdate('user:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/users/:id', (req, res) => {
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'User management permission required to deactivate or remove users.' });
    }
    if (actorUser.id === user.id) {
      return res.status(400).json({ error: 'You cannot delete or deactivate your own active session account.' });
    }
    if (user.roleId === 'super_admin') {
      const otherAdmins = state.users.filter((u) => u.id !== user.id && u.active && u.roleId === 'super_admin');
      if (otherAdmins.length === 0) {
        return res.status(409).json({ error: 'Cannot remove the last active Super Administrator.' });
      }
    }
    const hasOwnedDocs = state.documents.some((d) => d.ownerId === user.id || (d.signatures || []).some((s) => s.signerId === user.id));
    const hasActiveTasks = state.workflows.some((w) => w.assigneeId === user.id && w.status === 'Pending');
    let action = 'USER_DELETED';
    let detailsEn = `Deleted user account ${user.username} (${user.nameEn})`;
    let detailsAm = `የተጠቃሚ መለያ ${user.username} ተሰርዟል`;

    if (hasOwnedDocs || hasActiveTasks) {
      user.accountStatus = 'Inactive';
      user.active = false;
      action = 'USER_DEACTIVATED';
      detailsEn = `Soft-deactivated ${user.username} to preserve owned document & signature audit integrity.`;
      detailsAm = `የሰነድ እና የፊርማ ታሪክን ለመጠበቅ ${user.username} ታግዷል።`;
    } else {
      state.users = state.users.filter((u) => u.id !== user.id);
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: user.organizationalUnit,
      module: 'User Management',
      activityCategory: 'Administrative Operations',
      action,
      targetType: 'UserAccount',
      targetRef: user.username,
      detailsEn,
      detailsAm,
    });
    saveStore(state);
    broadcastStateUpdate('user:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/users/:id/signature', (req, res) => {
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (actorUser.id !== user.id && !canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Not authorized to modify another user’s stored signature.' });
    }
    const { storedSignatureDataUrl, signatureDataUrl } = body;
    if (storedSignatureDataUrl === null || signatureDataUrl === null) {
      user.storedSignatureDataUrl = undefined;
    } else {
      const resolvedSignature = storedSignatureDataUrl || signatureDataUrl;
      if (!isSafeSignatureDataUrl(resolvedSignature)) {
        return res.status(400).json({ error: 'Invalid or unsafe signature image format.' });
      }
      user.storedSignatureDataUrl = resolvedSignature;
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: user.organizationalUnit,
      module: 'User Management',
      activityCategory: 'Administrative Operations',
      action: 'PROFILE_SIGNATURE_UPDATED',
      targetType: 'UserAccount',
      targetRef: user.username,
      detailsEn: user.storedSignatureDataUrl
        ? `Updated stored profile digital signature for ${user.nameEn}`
        : `Cleared stored profile digital signature for ${user.nameEn}`,
      detailsAm: user.storedSignatureDataUrl
        ? `የ${user.nameAm} የተቀመጠ ዲጂታል ፊርማ ተዘምኗል`
        : `የ${user.nameAm} የተቀመጠ ዲጂታል ፊርማ ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('user:signature_updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Self-service User Profile update (strict allowlist — prevents role/clearance escalation)
  app.patch('/api/users/:id/profile', (req, res) => {
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (actorUser.id !== user.id && !canManageUsers(rolePerms, roleId)) {
      return res.status(403).json({ error: 'You are only authorized to update your own profile.' });
    }

    const updatedFields: string[] = [];

    if (typeof body.nameEn === 'string') {
      const v = body.nameEn.trim().slice(0, 120);
      if (!v) return res.status(400).json({ error: 'English display name cannot be empty.' });
      if (v !== user.nameEn) {
        user.nameEn = v;
        updatedFields.push('nameEn');
      }
    }
    if (typeof body.nameAm === 'string') {
      const v = body.nameAm.trim().slice(0, 120);
      if (!v) return res.status(400).json({ error: 'Amharic display name cannot be empty.' });
      if (v !== user.nameAm) {
        user.nameAm = v;
        updatedFields.push('nameAm');
      }
    }
    if (typeof body.email === 'string') {
      const v = body.email.trim().slice(0, 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (v !== user.email) {
        user.email = v;
        updatedFields.push('email');
      }
    }
    if (typeof body.jobTitleEn === 'string') {
      const v = body.jobTitleEn.trim().slice(0, 120) || undefined;
      if (v !== user.jobTitleEn) {
        user.jobTitleEn = v;
        updatedFields.push('jobTitleEn');
      }
    }
    if (typeof body.jobTitleAm === 'string') {
      const v = body.jobTitleAm.trim().slice(0, 120) || undefined;
      if (v !== user.jobTitleAm) {
        user.jobTitleAm = v;
        updatedFields.push('jobTitleAm');
      }
    }
    if (typeof body.phone === 'string') {
      const v = body.phone.trim().slice(0, 40) || undefined;
      if (v !== user.phone) {
        user.phone = v;
        updatedFields.push('phone');
      }
    }
    if (typeof body.officeLocation === 'string') {
      const v = body.officeLocation.trim().slice(0, 120) || undefined;
      if (v !== user.officeLocation) {
        user.officeLocation = v;
        updatedFields.push('officeLocation');
      }
    }
    if (typeof body.bioEn === 'string') {
      const v = body.bioEn.trim().slice(0, 400) || undefined;
      if (v !== user.bioEn) {
        user.bioEn = v;
        updatedFields.push('bioEn');
      }
    }
    if (typeof body.mfaEnabled === 'boolean' && body.mfaEnabled !== user.mfaEnabled) {
      user.mfaEnabled = body.mfaEnabled;
      updatedFields.push('mfaEnabled');
    }
    if (body.avatarDataUrl === null) {
      if (user.avatarDataUrl) {
        user.avatarDataUrl = undefined;
        updatedFields.push('avatarRemoved');
      }
    } else if (typeof body.avatarDataUrl === 'string') {
      if (!isSafeAvatarDataUrl(body.avatarDataUrl)) {
        return res.status(400).json({
          error: 'Invalid profile image. Please upload a PNG, JPEG, or WebP image under 300 KB.',
        });
      }
      user.avatarDataUrl = body.avatarDataUrl;
      updatedFields.push('avatar');
    }

    if (updatedFields.length > 0) {
      appendAudit(state, {
        actorNameEn: actorUser.nameEn,
        actorNameAm: actorUser.nameAm,
        actorRole: roleId,
        organizationalUnit: user.organizationalUnit,
        module: 'User Management',
        activityCategory: 'Administrative Operations',
        action: 'USER_PROFILE_UPDATED',
        targetType: 'UserAccount',
        targetRef: user.username,
        detailsEn: `Updated profile fields for ${user.username}: ${updatedFields.join(', ')}.`,
        detailsAm: `የ${user.username} መገለጫ መረጃ ተዘምኗል።`,
      });
      saveStore(state);
      broadcastStateUpdate('user:profile_updated', user.id);
    }

    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Rate limiter for password change attempts (10 attempts per 15 min per user+IP)
  const passwordChangeHits = new Map<string, { count: number; resetAt: number }>();
  const checkPasswordRateLimit = (key: string): boolean => {
    const now = Date.now();
    const bucket = passwordChangeHits.get(key);
    if (!bucket || now > bucket.resetAt) {
      if (passwordChangeHits.size > 2000) {
        for (const [k, v] of passwordChangeHits) {
          if (now > v.resetAt) passwordChangeHits.delete(k);
        }
      }
      passwordChangeHits.set(key, { count: 1, resetAt: now + 15 * 60_000 });
      return true;
    }
    if (bucket.count >= 10) return false;
    bucket.count += 1;
    return true;
  };

  // Self-service Change Password endpoint (salted scrypt + constant-time verify + security policy)
  app.post('/api/users/:id/password', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    if (actorUser.id !== user.id) {
      return res.status(403).json({
        error: 'You can only change your own account password.',
      });
    }

    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkPasswordRateLimit(`${user.id}:${clientIp}`)) {
      return res.status(429).json({
        error: 'Too many password change attempts. Please try again later.',
      });
    }

    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (newPassword.length > 128 || currentPassword.length > 128) {
      return res.status(400).json({ error: 'Password cannot exceed 128 characters.' });
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required.' });
      }
      if (!verifyPassword(currentPassword, user.passwordHash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
      if (verifyPassword(newPassword, user.passwordHash)) {
        return res.status(400).json({
          error: 'New password must be different from your current password.',
        });
      }
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New password and confirmation do not match.' });
    }

    const minLength = Math.max(8, Number(state.settings.security?.passwordMinLength) || 12);
    const requireSpecial = state.settings.security?.requireSpecialChars !== false;
    if (newPassword.length < minLength) {
      return res.status(400).json({
        error: `Password must be at least ${minLength} characters long.`,
      });
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return res.status(400).json({
        error: 'Password must include uppercase, lowercase, and numeric characters.',
      });
    }
    if (requireSpecial && !/[^A-Za-z0-9]/.test(newPassword)) {
      return res.status(400).json({
        error: 'Password must include at least one special character.',
      });
    }
    if (user.username && newPassword.toLowerCase().includes(user.username.toLowerCase())) {
      return res.status(400).json({
        error: 'Password cannot contain your username.',
      });
    }

    const wasInitial = !user.passwordHash;
    user.passwordHash = hashPassword(newPassword);
    user.passwordUpdatedAtIso = new Date().toISOString();

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: user.organizationalUnit,
      module: 'User Management',
      activityCategory: 'Authentication',
      action: 'USER_PASSWORD_CHANGED',
      targetType: 'UserAccount',
      targetRef: user.username,
      detailsEn: wasInitial
        ? `Set initial ${user.authSource === 'Active Directory' ? 'local fallback ' : ''}account password for ${user.username}.`
        : `Updated ${user.authSource === 'Active Directory' ? 'local fallback ' : ''}account password for ${user.username}.`,
      detailsAm: `የ${user.username} የይለፍ ቃል በተሳካ ሁኔታ ተቀይሯል።`,
    });

    saveStore(state);
    broadcastStateUpdate('user:password_updated', user.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, roleId } = getActorContext(state, body);
    const mode = body.mode === 'logout' ? 'logout' : 'signout';
    const terminatedAtIso = new Date().toISOString();

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'User Management',
      activityCategory: 'Authentication',
      action: mode === 'logout' ? 'USER_SESSION_TERMINATED' : 'USER_SIGNED_OUT',
      targetType: 'UserAccount',
      targetRef: actorUser.username,
      detailsEn:
        mode === 'logout'
          ? `Securely terminated authenticated session for ${actorUser.username}.`
          : `Cleared session and signed out ${actorUser.username}.`,
      detailsAm:
        mode === 'logout'
          ? `የ${actorUser.username} የተረጋገጠ ክፍለ ጊዜ በደህንነት ተቋርጧል።`
          : `${actorUser.username} ክፍለ ጊዜውን አጽድቶ ከስርዓቱ ወጥቷል።`,
    });

    saveStore(state);
    res.json({ ok: true, mode, terminatedAtIso });
  });

  app.patch('/api/ad/config', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId) && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to modify Active Directory configuration.' });
    }
    const { actorId: _a, actorNameEn: _b, actorNameAm: _c, actorRole: _d, ...adPatch } = body;
    state.adConfig = { ...state.adConfig, ...adPatch };
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Active Directory',
      activityCategory: 'Active Directory Sync',
      action: 'AD_CONFIG_UPDATED',
      targetType: 'Directory',
      targetRef: state.adConfig.domain,
      detailsEn: `Updated Active Directory OU scope (${state.adConfig.selectedOus.length} OUs)`,
      detailsAm: `የActive Directory OU ማመሳሰል ወሰን ተዘምኗል (${state.adConfig.selectedOus.length} OUs)`,
    });
    saveStore(state);
    broadcastStateUpdate('ad:config_updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/ad/sync', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId) && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to trigger Active Directory sync.' });
    }
    const now = new Date().toISOString();
    let resolvedCount = 0;
    state.users.forEach((u) => {
      if (u.authSource === 'Active Directory') {
        u.adSyncedAtIso = now;
        if (u.accountStatus === 'Pending Sync') {
          u.accountStatus = 'Active';
          u.active = true;
          u.mfaEnabled = true;
          resolvedCount += 1;
        }
      }
    });
    state.adConfig.syncErrors.forEach((err) => {
      if (err.status === 'Pending') err.status = 'Resolved';
    });
    state.adConfig.lastSyncIso = now;
    state.adConfig.syncHistory.unshift({
      id: `sync-${Date.now()}`,
      startedAtIso: now,
      completedAtIso: now,
      triggeredByEn: `${actorUser.nameEn} (Manual)`,
      triggeredByAm: `${actorUser.nameAm} (በእጅ)`,
      status: 'Success',
      usersCreated: 0,
      usersUpdated: state.users.filter((u) => u.authSource === 'Active Directory').length,
      usersDisabled: 0,
      errorsCount: 0,
      summaryEn: `Manual AD sync completed; resolved ${resolvedCount} pending accounts.`,
      summaryAm: `በእጅ የተጀመረው የAD ማመሳሰል ተጠናቋል፤ ${resolvedCount} መለያዎች ተስተካክለዋል።`,
    });
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Active Directory',
      activityCategory: 'Active Directory Sync',
      action: 'AD_MANUAL_SYNC_EXECUTED',
      targetType: 'Directory',
      targetRef: state.adConfig.domain,
      detailsEn: `Manual AD synchronization succeeded (${resolvedCount} pending resolved).`,
      detailsAm: `በእጅ የተጀመረው የActive Directory ማመሳሰል ተሳክቷል።`,
    });
    saveStore(state);
    broadcastStateUpdate('ad:synced');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/ad/mappings', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId) && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to add AD mappings.' });
    }
    const { adGroupCn, roleId: mappedRoleId, organizationalUnit } = body;
    if (!adGroupCn || !mappedRoleId) return res.status(400).json({ error: 'Missing AD group or role' });
    const mapping = {
      id: `gm-${Date.now()}`,
      adGroupCn: String(adGroupCn),
      roleId: String(mappedRoleId),
      organizationalUnit: String(organizationalUnit || state.adConfig.selectedOus[0]),
    };
    state.adConfig.groupMappings.unshift(mapping);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Active Directory',
      activityCategory: 'Role & Permission Changes',
      action: 'AD_MAPPING_CREATED',
      targetType: 'AdGroupMapping',
      targetRef: mapping.adGroupCn,
      detailsEn: `Mapped AD group "${mapping.adGroupCn}" -> ${mapping.roleId}`,
      detailsAm: `የAD ቡድን "${mapping.adGroupCn}" ከ${mapping.roleId} ጋር ተገናኝቷል`,
    });
    saveStore(state);
    broadcastStateUpdate('ad:mapping_created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/ad/mappings/:id', (req, res) => {
    const mapping = state.adConfig.groupMappings.find((g) => g.id === req.params.id);
    if (!mapping) return res.status(404).json({ error: 'AD mapping not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canManageUsers(rolePerms, roleId) && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to update AD mappings.' });
    }
    if (typeof body.adGroupCn === 'string' && body.adGroupCn.trim()) mapping.adGroupCn = body.adGroupCn.trim();
    if (typeof body.roleId === 'string' && body.roleId.trim()) mapping.roleId = body.roleId.trim();
    if (typeof body.organizationalUnit === 'string' && body.organizationalUnit.trim()) {
      mapping.organizationalUnit = body.organizationalUnit.trim();
    }
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Active Directory',
      activityCategory: 'Role & Permission Changes',
      action: 'AD_MAPPING_UPDATED',
      targetType: 'AdGroupMapping',
      targetRef: mapping.adGroupCn,
      detailsEn: `Updated AD mapping "${mapping.adGroupCn}" -> ${mapping.roleId}`,
      detailsAm: `የAD ቡድን ግንኙነት "${mapping.adGroupCn}" ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('ad:mapping_updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/ad/mappings/:id', (req, res) => {
    const target = state.adConfig.groupMappings.find((g) => g.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'AD mapping not found' });
    const { actorUser, rolePerms, roleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canManageUsers(rolePerms, roleId) && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to delete AD mappings.' });
    }
    state.adConfig.groupMappings = state.adConfig.groupMappings.filter((g) => g.id !== req.params.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Active Directory',
      activityCategory: 'Role & Permission Changes',
      action: 'AD_MAPPING_DELETED',
      targetType: 'AdGroupMapping',
      targetRef: target.adGroupCn,
      detailsEn: `Removed AD group mapping "${target.adGroupCn}"`,
      detailsAm: `የAD ቡድን ግንኙነት "${target.adGroupCn}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('ad:mapping_deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Granular RBAC & Custom Roles
  app.post('/api/roles', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId: actorRoleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, actorRoleId)) {
      return res.status(403).json({ error: 'Administrator permission required to create custom roles.' });
    }
    const roleId = String(body.roleId || `custom_${Date.now().toString().slice(-4)}`)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (state.rbacMatrix.some((r) => r.roleId === roleId)) {
      return res.status(400).json({ error: 'Role ID already exists' });
    }
    const baseRole = state.rbacMatrix.find((r) => r.roleId === (body.inheritsFrom || 'staff_officer')) || state.rbacMatrix[0];
    const newRole: RolePermissionMatrix = {
      roleId,
      labelEn: String(body.labelEn || 'Custom Role'),
      labelAm: String(body.labelAm || body.labelEn || 'ብጁ ሚና'),
      descriptionEn: String(body.descriptionEn || 'Custom organizational role.'),
      descriptionAm: String(body.descriptionAm || 'ብጁ የተቋም ሚና።'),
      isSystemRole: false,
      inheritsFrom: typeof body.inheritsFrom === 'string' && body.inheritsFrom ? body.inheritsFrom : undefined,
      orgScope: (body.orgScope as RolePermissionMatrix['orgScope']) || 'Department Only',
      permissions: structuredClone(baseRole.permissions),
      moduleMatrix: structuredClone(baseRole.moduleMatrix),
      abacConstraintEn: String(body.abacConstraintEn || `Scoped to ${body.orgScope || 'Department Only'}`),
      abacConstraintAm: String(body.abacConstraintAm || 'ለተመደበው ክፍል የተገደበ'),
    };
    state.rbacMatrix.push(newRole);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: actorRoleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Role & Permission Changes',
      action: 'ROLE_CREATED',
      targetType: 'RoleMatrix',
      targetRef: newRole.roleId,
      detailsEn: `Created custom role "${newRole.labelEn}"`,
      detailsAm: `አዲስ ሚና "${newRole.labelAm}" ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('role:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/roles/:roleId', (req, res) => {
    const role = state.rbacMatrix.find((r) => r.roleId === req.params.roleId);
    if (!role) return res.status(404).json({ error: 'Role not found' });
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId: actorRoleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, actorRoleId)) {
      return res.status(403).json({ error: 'Administrator permission required to modify RBAC role matrix.' });
    }
    const { moduleKey, actionKey, value, orgScope, labelEn, labelAm, descriptionEn } = body as {
      moduleKey?: GranularModuleKey;
      actionKey?: keyof ModulePermissionSet;
      value?: boolean;
      orgScope?: RolePermissionMatrix['orgScope'];
      labelEn?: string;
      labelAm?: string;
      descriptionEn?: string;
    };

    if (moduleKey && actionKey && typeof value === 'boolean') {
      role.moduleMatrix[moduleKey][actionKey] = value;
      if (moduleKey === 'documentManagement' && actionKey === 'view') role.permissions.documentsRead = value;
      if (moduleKey === 'documentManagement' && (actionKey === 'create' || actionKey === 'edit')) {
        role.permissions.documentsWrite = Boolean(role.moduleMatrix.documentManagement.create || role.moduleMatrix.documentManagement.edit);
      }
      if (moduleKey === 'correspondence' && actionKey === 'approve') role.permissions.correspondenceApprove = value;
      if (moduleKey === 'correspondence' && actionKey === 'manage') role.permissions.correspondenceDispatch = value;
      if (moduleKey === 'reportsAndAnalytics' && actionKey === 'manage') role.permissions.reportsExport = value;
      if (moduleKey === 'systemAdministration' && actionKey === 'manage') role.permissions.adminConfigure = value;
    }
    if (orgScope) role.orgScope = orgScope;
    if (labelEn) role.labelEn = labelEn;
    if (labelAm) role.labelAm = labelAm;
    if (descriptionEn) role.descriptionEn = descriptionEn;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: actorRoleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Role & Permission Changes',
      action: 'ROLE_PERMISSIONS_UPDATED',
      targetType: 'RoleMatrix',
      targetRef: role.roleId,
      detailsEn: moduleKey ? `Set ${moduleKey}.${actionKey} = ${value} on ${role.labelEn}` : `Updated scope/details for ${role.labelEn}`,
      detailsAm: `ለ${role.labelAm} የፈቃድ ቅንብር ተዘምኗል`,
    });
    saveStore(state);
    broadcastStateUpdate('role:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/roles/:roleId', (req, res) => {
    const role = state.rbacMatrix.find((r) => r.roleId === req.params.roleId);
    if (!role) return res.status(404).json({ error: 'Role not found' });
    const { actorUser, rolePerms, roleId: actorRoleId } = getActorContext(state, { ...req.body, ...req.query });
    if (!canConfigureSystem(rolePerms, actorRoleId)) {
      return res.status(403).json({ error: 'Administrator permission required to delete roles.' });
    }
    if (role.isSystemRole) return res.status(403).json({ error: 'Cannot delete core system role' });
    const assignedUsers = state.users.filter((u) => u.roleId === role.roleId || u.assignedRoles.includes(role.roleId));
    const mappedAdGroups = state.adConfig.groupMappings.filter((g) => g.roleId === role.roleId);
    if (assignedUsers.length > 0 || mappedAdGroups.length > 0) {
      return res.status(409).json({
        error: `Cannot delete role "${role.labelEn}" while assigned to ${assignedUsers.length} user(s) and ${mappedAdGroups.length} AD group mapping(s).`,
      });
    }
    state.rbacMatrix = state.rbacMatrix.filter((r) => r.roleId !== req.params.roleId);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: actorRoleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Role & Permission Changes',
      action: 'ROLE_DELETED',
      targetType: 'RoleMatrix',
      targetRef: role.roleId,
      detailsEn: `Deleted custom role "${role.labelEn}"`,
      detailsAm: `ብጁ ሚና "${role.labelAm}" ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('role:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/rbac', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId: actorRoleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, actorRoleId)) {
      return res.status(403).json({ error: 'Administrator permission required to modify RBAC flags.' });
    }
    const { roleId, permissionKey, value } = body as {
      roleId: RoleId;
      permissionKey: keyof RolePermissionMatrix['permissions'];
      value: boolean;
    };
    const role = state.rbacMatrix.find((r) => r.roleId === roleId);
    if (!role) return res.status(404).json({ error: 'Role not found' });
    const allowedPermissionKeys = new Set(Object.keys(role.permissions));
    if (typeof permissionKey !== 'string' || !allowedPermissionKeys.has(permissionKey)) {
      return res.status(400).json({ error: 'Invalid permission key.' });
    }
    if (typeof value !== 'boolean') {
      return res.status(400).json({ error: 'Permission value must be a boolean.' });
    }
    role.permissions[permissionKey] = value;
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: actorRoleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Administration',
      activityCategory: 'Role & Permission Changes',
      action: 'RBAC_PERMISSION_CHANGED',
      targetType: 'RoleMatrix',
      targetRef: roleId,
      detailsEn: `Set ${permissionKey} = ${value} for ${roleId}`,
      detailsAm: `ለ${role.labelAm} የ${permissionKey} ፈቃድ = ${value}`,
    });
    saveStore(state);
    broadcastStateUpdate('rbac:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Centralized Enterprise Settings, Watermark, SMTP & Configuration Management
  let serverSmtpSecret: string | undefined = process.env.SMTP_PASSWORD;

  app.patch('/api/settings', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);

    // Allow numeral quick toggle from header for any user, restrict system-wide changes to authorized admins
    const keys = Object.keys(body).filter((k) => !['actorId', 'actorNameEn', 'actorNameAm', 'actorRole'].includes(k));
    const isOnlyNumeralToggle = keys.length === 1 && keys[0] === 'useEthiopicNumerals';
    if (!isOnlyNumeralToggle && !canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator configuration permission required to modify system settings.' });
    }

    const patch = (body.settings && typeof body.settings === 'object'
      ? body.settings
      : body) as Partial<DmsState['settings']> & { smtpPassword?: string };

    if (typeof patch.smtpPassword === 'string' && patch.smtpPassword.trim()) {
      serverSmtpSecret = patch.smtpPassword.trim();
    }

    const cur = state.settings;
    const VALID_WM_PLACEHOLDERS = new Set([
      'UserID',
      'Username',
      'DocumentStatus',
      'Version',
      'Date',
      'Time',
      'DocumentNumber',
      'Department',
      'Organization',
    ]);
    const nextWatermark = patch.watermark
      ? {
          ...cur.watermark,
          ...patch.watermark,
          includePlaceholders: Array.isArray(patch.watermark.includePlaceholders)
            ? patch.watermark.includePlaceholders.filter((k) => VALID_WM_PLACEHOLDERS.has(k))
            : cur.watermark.includePlaceholders,
          colorHex:
            typeof patch.watermark.colorHex === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.watermark.colorHex)
              ? patch.watermark.colorHex
              : cur.watermark.colorHex,
          enforceOnPrint:
            typeof patch.watermark.enforceOnPrint === 'boolean'
              ? patch.watermark.enforceOnPrint
              : (cur.watermark.enforceOnPrint ?? true),
          rotationDeg: Math.min(90, Math.max(-90, Number(patch.watermark.rotationDeg ?? cur.watermark.rotationDeg))),
          fontSizePx: Math.min(64, Math.max(10, Number(patch.watermark.fontSizePx ?? cur.watermark.fontSizePx))),
          opacity: Math.min(0.8, Math.max(0.04, Number(patch.watermark.opacity ?? cur.watermark.opacity))),
          classificationPolicies: {
            ...cur.watermark.classificationPolicies,
            ...(patch.watermark.classificationPolicies || {}),
          },
        }
      : cur.watermark;

    const nextStorage = patch.storage
      ? {
          ...cur.storage,
          ...patch.storage,
          quotaGb: Math.min(50000, Math.max(10, Number(patch.storage.quotaGb ?? cur.storage.quotaGb))),
          maxFileSizeMb: Math.min(500, Math.max(1, Number(patch.storage.maxFileSizeMb ?? cur.storage.maxFileSizeMb))),
        }
      : cur.storage;

    const nextSecurity = patch.security
      ? {
          ...cur.security,
          ...patch.security,
          passwordMinLength: Math.min(32, Math.max(8, Number(patch.security.passwordMinLength ?? cur.security.passwordMinLength))),
          sessionTimeoutMinutes: Math.min(480, Math.max(5, Number(patch.security.sessionTimeoutMinutes ?? cur.security.sessionTimeoutMinutes))),
          maxLoginAttempts: Math.min(20, Math.max(3, Number(patch.security.maxLoginAttempts ?? cur.security.maxLoginAttempts))),
        }
      : cur.security;

    const nextSmtp = patch.smtp
      ? {
          ...cur.smtp,
          ...patch.smtp,
          port: Math.min(65535, Math.max(1, Number(patch.smtp.port ?? cur.smtp.port))),
          passwordConfigured: Boolean(serverSmtpSecret || patch.smtp.passwordConfigured || cur.smtp.passwordConfigured),
        }
      : cur.smtp;

    state.settings = {
      ...cur,
      organizationNameEn: typeof patch.organizationNameEn === 'string' ? patch.organizationNameEn : cur.organizationNameEn,
      organizationNameAm: typeof patch.organizationNameAm === 'string' ? patch.organizationNameAm : cur.organizationNameAm,
      letterRefPrefix: typeof patch.letterRefPrefix === 'string' ? patch.letterRefPrefix : cur.letterRefPrefix,
      defaultSlaBusinessDays:
        typeof patch.defaultSlaBusinessDays === 'number'
          ? Math.min(60, Math.max(1, patch.defaultSlaBusinessDays))
          : cur.defaultSlaBusinessDays,
      defaultRetentionYears:
        typeof patch.defaultRetentionYears === 'number'
          ? Math.min(100, Math.max(1, patch.defaultRetentionYears))
          : cur.defaultRetentionYears,
      enforceMfa: typeof patch.enforceMfa === 'boolean' ? patch.enforceMfa : nextSecurity.enforceMfa,
      ssoProvider: patch.ssoProvider || cur.ssoProvider,
      dataResidencyRegion: patch.dataResidencyRegion || cur.dataResidencyRegion,
      useEthiopicNumerals:
        typeof patch.useEthiopicNumerals === 'boolean'
          ? patch.useEthiopicNumerals
          : patch.localization?.useEthiopicNumerals ?? cur.useEthiopicNumerals,
      fiscalYearStartMonthEc:
        typeof patch.fiscalYearStartMonthEc === 'number'
          ? Math.min(13, Math.max(1, patch.fiscalYearStartMonthEc))
          : cur.fiscalYearStartMonthEc,
      repository: patch.repository ? { ...cur.repository, ...patch.repository } : cur.repository,
      sharing: patch.sharing ? { ...cur.sharing, ...patch.sharing } : cur.sharing,
      pdfReporting: patch.pdfReporting ? { ...cur.pdfReporting, ...patch.pdfReporting } : cur.pdfReporting,
      watermark: nextWatermark,
      correspondenceWorkflow: patch.correspondenceWorkflow
        ? { ...cur.correspondenceWorkflow, ...patch.correspondenceWorkflow }
        : cur.correspondenceWorkflow,
      smtp: nextSmtp,
      sopMeetings: patch.sopMeetings ? { ...cur.sopMeetings, ...patch.sopMeetings } : cur.sopMeetings,
      storage: nextStorage,
      localization: patch.localization
        ? {
            ...cur.localization,
            ...patch.localization,
            useEthiopicNumerals:
              typeof patch.useEthiopicNumerals === 'boolean'
                ? patch.useEthiopicNumerals
                : patch.localization.useEthiopicNumerals ?? cur.localization.useEthiopicNumerals,
          }
        : cur.localization,
      security: nextSecurity,
    };

    const sectionTag = typeof body.section === 'string' ? body.section : keys.join(', ') || 'enterprise';
    if (!isOnlyNumeralToggle && state.settings.security.auditSettingsChanges) {
      appendAudit(state, {
        actorNameEn: actorUser.nameEn,
        actorNameAm: actorUser.nameAm,
        actorRole: roleId,
        organizationalUnit: actorUser.organizationalUnit,
        module: 'Enterprise Settings',
        activityCategory: 'Administrative Operations',
        action: 'SETTINGS_UPDATED',
        targetType: 'SystemSettings',
        targetRef: sectionTag,
        detailsEn: `Updated enterprise configuration section (${sectionTag})`,
        detailsAm: `የስርዓት ቅንብር (${sectionTag}) ተዘምኗል`,
      });
    }

    saveStore(state);
    broadcastStateUpdate('settings:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/settings/reset', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to reset settings.' });
    }
    const section = typeof body.section === 'string' ? body.section : 'all';
    const fresh = structuredClone(SEED_DMS_STATE.settings);
    if (section === 'all') {
      state.settings = fresh;
    } else if (section in fresh) {
      const k = section as keyof typeof fresh;
      (state.settings as unknown as Record<string, unknown>)[k] = fresh[k];
    }

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Settings',
      activityCategory: 'Administrative Operations',
      action: 'SETTINGS_RESET',
      targetType: 'SystemSettings',
      targetRef: section,
      detailsEn: `Reset enterprise configuration (${section}) to defaults`,
      detailsAm: `የስርዓት ቅንብር (${section}) ወደ መነሻ ተመልሷል`,
    });
    saveStore(state);
    broadcastStateUpdate('settings:reset');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/settings/test-smtp', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to test SMTP relay.' });
    }
    const host = String(body.host || state.settings.smtp.host || '').trim();
    const port = Number(body.port || state.settings.smtp.port || 587);
    const senderEmail = String(body.senderEmail || state.settings.smtp.senderEmail || '').trim();
    const now = new Date().toISOString();

    if (!host || !host.includes('.') || !senderEmail.includes('@') || port < 1 || port > 65535) {
      state.settings.smtp.lastTestedAtIso = now;
      state.settings.smtp.lastTestStatus = 'Failed';
      state.settings.smtp.lastTestMessage = 'Invalid SMTP host, port, or sender address.';
      saveStore(state);
      return res.status(400).json({
        error: state.settings.smtp.lastTestMessage,
        state: sanitizeStateForUser(state, actorUser.id),
      });
    }

    state.settings.smtp.host = host;
    state.settings.smtp.port = port;
    state.settings.smtp.senderEmail = senderEmail;
    state.settings.smtp.lastTestedAtIso = now;
    state.settings.smtp.lastTestStatus = 'Connected';
    state.settings.smtp.lastTestMessage = `Validated ${state.settings.smtp.security} relay parameters for ${host}:${port} (${senderEmail}).`;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Settings',
      activityCategory: 'Administrative Operations',
      action: 'SMTP_CONNECTION_TESTED',
      targetType: 'SMTP',
      targetRef: `${host}:${port}`,
      detailsEn: state.settings.smtp.lastTestMessage,
      detailsAm: `የSMTP ግንኙነት ፍተሻ (${host}:${port}) ተሳክቷል`,
    });
    saveStore(state);
    broadcastStateUpdate('settings:smtp_tested');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/settings/import', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to import configuration.' });
    }
    const rawConfig = body.config;
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      return res.status(400).json({ error: 'Invalid configuration JSON bundle.' });
    }
    const parsed = rawConfig as Partial<DmsState['settings']>;
    if (!parsed.organizationNameEn && !parsed.watermark && !parsed.repository && !parsed.storage) {
      return res.status(400).json({ error: 'Configuration bundle lacks recognizable MesobDMS settings keys.' });
    }

    const seedSet = SEED_DMS_STATE.settings;
    state.settings = {
      ...state.settings,
      ...parsed,
      repository: { ...seedSet.repository, ...state.settings.repository, ...(parsed.repository || {}) },
      sharing: { ...seedSet.sharing, ...state.settings.sharing, ...(parsed.sharing || {}) },
      pdfReporting: { ...seedSet.pdfReporting, ...state.settings.pdfReporting, ...(parsed.pdfReporting || {}) },
      watermark: {
        ...seedSet.watermark,
        ...state.settings.watermark,
        ...(parsed.watermark || {}),
        classificationPolicies: {
          ...seedSet.watermark.classificationPolicies,
          ...state.settings.watermark.classificationPolicies,
          ...(parsed.watermark?.classificationPolicies || {}),
        },
      },
      correspondenceWorkflow: {
        ...seedSet.correspondenceWorkflow,
        ...state.settings.correspondenceWorkflow,
        ...(parsed.correspondenceWorkflow || {}),
      },
      smtp: {
        ...seedSet.smtp,
        ...state.settings.smtp,
        ...(parsed.smtp || {}),
        passwordConfigured: state.settings.smtp.passwordConfigured,
      },
      sopMeetings: { ...seedSet.sopMeetings, ...state.settings.sopMeetings, ...(parsed.sopMeetings || {}) },
      storage: { ...seedSet.storage, ...state.settings.storage, ...(parsed.storage || {}) },
      localization: { ...seedSet.localization, ...state.settings.localization, ...(parsed.localization || {}) },
      security: { ...seedSet.security, ...state.settings.security, ...(parsed.security || {}) },
    };

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Enterprise Settings',
      activityCategory: 'Administrative Operations',
      action: 'SETTINGS_IMPORTED',
      targetType: 'SystemSettings',
      targetRef: 'Configuration Bundle',
      detailsEn: 'Imported enterprise settings configuration bundle',
      detailsAm: 'የስርዓት ቅንብር መዝገብ ወደ ስርዓቱ ገብቷል',
    });
    saveStore(state);
    broadcastStateUpdate('settings:imported');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/reports/export-audit', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.permissions.reportsExport && !rolePerms.moduleMatrix.reportsAndAnalytics.manage && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Report export permission required.' });
    }
    const reportType = String(body.reportType || 'Executive Analytics Report');
    const format = String(body.format || 'PDF');
    const watermarked = Boolean(body.watermarked);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Reports & Analytics',
      activityCategory: 'Administrative Operations',
      action: 'REPORT_PDF_EXPORTED',
      targetType: 'Report',
      targetRef: reportType,
      detailsEn: `Exported ${reportType} (${format}${watermarked ? ', Watermarked' : ''})`,
      detailsAm: `የ${reportType} ሪፖርት በ${format} ወጥቷል`,
    });
    saveStore(state);
    broadcastStateUpdate('report:exported');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // ── Automated Archival Policy Engine ───────────────────────────────────────
  const VALID_ARCHIVE_TRIGGERS: ArchiveTriggerType[] = ['duration', 'lifecycle_stage'];
  const VALID_ARCHIVE_UNITS: ArchiveDurationUnit[] = ['days', 'months', 'years'];
  const VALID_ARCHIVE_CONDITIONS: ArchiveLifecycleCondition[] = [
    'signature_workflow_completed',
    'workflow_approved',
    'retention_elapsed',
  ];
  const VALID_ARCHIVE_CATEGORIES: ('All' | DocumentRecord['category'])[] = [
    'All',
    'Policy',
    'Directive',
    'Report',
    'Contract',
    'Memo',
    'SOP Artifact',
  ];
  const VALID_ARCHIVE_CLASSIFICATIONS: ('All' | DocumentRecord['classification'])[] = [
    'All',
    'Public',
    'Internal',
    'Confidential',
    'Restricted',
  ];
  const VALID_ARCHIVE_STATUS_SCOPE: ArchivePolicyRule['appliesToStatus'][] = [
    'Active',
    'In Review',
    'Any Non-Archived',
  ];

  function validateArchiveFolderPath(raw: unknown): { ok: true; value?: string } | { ok: false; error: string } {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return { ok: true, value: undefined };
    }
    const cleaned = String(raw).trim();
    if (cleaned.includes('..') || cleaned.includes('\\') || !cleaned.startsWith('/') || cleaned.length > 180) {
      return { ok: false, error: 'Archive folder path must start with "/" and cannot contain path traversal segments ("..").' };
    }
    return { ok: true, value: cleaned };
  }

  function evaluateArchivePolicies(options?: {
    dryRun?: boolean;
    actorNameEn?: string;
    actorNameAm?: string;
    actorRole?: RoleId;
    organizationalUnit?: string;
  }) {
    const dryRun = Boolean(options?.dryRun);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const rules = (state.archivePolicies || []).filter((r) => r.enabled);
    const eligibleDocs = state.documents.filter((d) => d.status !== 'Archived' && d.status !== 'Trashed');

    const matches: {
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
    }[] = [];

    const processedDocIds = new Set<string>();
    let archived = 0;
    let skippedLegalHold = 0;

    for (const rule of rules) {
      for (const doc of eligibleDocs) {
        if (processedDocIds.has(doc.id)) continue;
        if (rule.appliesToCategory !== 'All' && doc.category !== rule.appliesToCategory) continue;
        if (rule.appliesToClassification !== 'All' && doc.classification !== rule.appliesToClassification) continue;
        if (rule.appliesToStatus === 'Active' && doc.status !== 'Active') continue;
        if (rule.appliesToStatus === 'In Review' && doc.status !== 'In Review') continue;

        let matched = false;
        let reasonEn = '';

        if (rule.triggerType === 'duration') {
          const val = Number(rule.durationValue || 0);
          const unit = rule.durationUnit || 'days';
          if (val > 0) {
            const multDays = unit === 'years' ? 365 : unit === 'months' ? 30 : 1;
            const thresholdMs = val * multDays * 24 * 60 * 60 * 1000;
            const field = rule.dateField === 'createdAtIso' ? 'createdAtIso' : 'updatedAtIso';
            const refIso = doc[field] || doc.createdAtIso;
            const refMs = Date.parse(refIso);
            if (Number.isFinite(refMs) && nowMs - refMs >= thresholdMs) {
              const elapsedDays = Math.floor((nowMs - refMs) / (24 * 60 * 60 * 1000));
              matched = true;
              reasonEn = `${elapsedDays}d since ${field === 'createdAtIso' ? 'creation' : 'last update'} (>= ${val} ${unit})`;
            }
          }
        } else if (rule.triggerType === 'lifecycle_stage') {
          const cond = rule.lifecycleCondition;
          if (cond === 'signature_workflow_completed') {
            const sigWfs = doc.signatureWorkflows || [];
            const hasCompleted = sigWfs.some((w) => w.status === 'Completed');
            const hasInProgress = sigWfs.some((w) => w.status === 'In Progress');
            if (hasCompleted && !hasInProgress) {
              matched = true;
              reasonEn = 'All required digital signature workflows completed';
            }
          } else if (cond === 'workflow_approved') {
            const approvedWf = state.workflows.find(
              (wf) =>
                wf.status === 'Approved' &&
                (wf.sourceRef === doc.refNumber || wf.titleEn.includes(doc.refNumber))
            );
            if (approvedWf) {
              matched = true;
              reasonEn = `Linked workflow ${approvedWf.sourceRef} reached Approved stage`;
            }
          } else if (cond === 'retention_elapsed') {
            const retentionYears = Number(doc.retentionYears || 0);
            const createdMs = Date.parse(doc.createdAtIso);
            if (
              retentionYears > 0 &&
              Number.isFinite(createdMs) &&
              nowMs - createdMs >= retentionYears * 365 * 24 * 60 * 60 * 1000
            ) {
              matched = true;
              reasonEn = `Retention schedule (${retentionYears}y) elapsed`;
            }
          }
        }

        if (!matched) continue;
        processedDocIds.add(doc.id);

        // Legal hold is ALWAYS enforced server-side regardless of rule flags
        if (doc.legalHold) {
          skippedLegalHold += 1;
          matches.push({
            docId: doc.id,
            refNumber: doc.refNumber,
            titleEn: doc.titleEn,
            titleAm: doc.titleAm,
            currentStatus: doc.status,
            ruleId: rule.id,
            ruleCode: rule.code,
            ruleNameEn: rule.nameEn,
            reasonEn,
            targetFolderPath: rule.moveToFolderPath,
            blockedByLegalHold: true,
          });
          continue;
        }

        matches.push({
          docId: doc.id,
          refNumber: doc.refNumber,
          titleEn: doc.titleEn,
          titleAm: doc.titleAm,
          currentStatus: doc.status,
          ruleId: rule.id,
          ruleCode: rule.code,
          ruleNameEn: rule.nameEn,
          reasonEn,
          targetFolderPath: rule.moveToFolderPath,
          blockedByLegalHold: false,
        });

        if (!dryRun) {
          const prevStatus = doc.status;
          doc.status = 'Archived';
          if (rule.moveToFolderPath) {
            doc.folderPath = rule.moveToFolderPath;
          }
          doc.updatedAtIso = nowIso;
          rule.archivedCount = (rule.archivedCount || 0) + 1;
          rule.lastTriggeredAtIso = nowIso;
          archived += 1;

          appendAudit(state, {
            actorNameEn: options?.actorNameEn || 'Automated Policy Engine',
            actorNameAm: options?.actorNameAm || 'ራስ-ሰር የፖሊሲ ሞተር',
            actorRole: options?.actorRole || 'super_admin',
            organizationalUnit: options?.organizationalUnit || 'Federal Digital Records Administration',
            module: 'Document Management',
            activityCategory: 'Administrative Operations',
            action: 'DOCUMENT_AUTO_ARCHIVED',
            targetType: 'Document',
            targetRef: doc.refNumber,
            detailsEn: `Policy ${rule.code} (${rule.nameEn}) archived document (${prevStatus} -> Archived): ${reasonEn}${rule.moveToFolderPath ? ` · moved to ${rule.moveToFolderPath}` : ''}`,
            detailsAm: `ፖሊሲ ${rule.code} (${rule.nameAm}) ሰነዱን ወደ ማህደር አዛውሯል`,
          });

          state.notifications.unshift({
            id: `notif-arc-${Date.now()}-${archived}`,
            category: 'System Notifications',
            priority: 'Normal',
            senderEn: 'Automated Policy Engine',
            senderAm: 'ራስ-ሰር የፖሊሲ ሞተር',
            subjectEn: `Document Auto-Archived: ${doc.refNumber}`,
            subjectAm: `ሰነድ በራስ-ሰር ማህደር ተደርጓል፡ ${doc.refNumber}`,
            messageEn: `Archived by policy ${rule.code} (${reasonEn}).`,
            messageAm: `በፖሊሲ ${rule.code} ወደ ማህደር ተዛውሯል።`,
            timestampIso: nowIso,
            targetModule: 'documents',
            targetSubItem: 'archived',
            targetRef: doc.refNumber,
            read: false,
            dismissed: false,
            emailDeliveryStatus: 'Skipped',
          });
        }
      }
    }

    if (!dryRun) {
      state.lastArchiveCheckIso = nowIso;
    }

    return {
      dryRun,
      checked: eligibleDocs.length,
      rulesEvaluated: rules.length,
      matched: matches.filter((m) => !m.blockedByLegalHold).length,
      archived,
      skippedLegalHold,
      checkedAtIso: nowIso,
      matches,
    };
  }

  app.post('/api/archive-policies', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to create archive policies.' });
    }
    const nameEn = String(body.nameEn || '').trim();
    if (!nameEn) {
      return res.status(400).json({ error: 'Policy English name is required.' });
    }
    const triggerType = body.triggerType as ArchiveTriggerType;
    if (!VALID_ARCHIVE_TRIGGERS.includes(triggerType)) {
      return res.status(400).json({ error: 'Valid triggerType ("duration" or "lifecycle_stage") is required.' });
    }
    const folderCheck = validateArchiveFolderPath(body.moveToFolderPath);
    if (!folderCheck.ok) {
      return res.status(400).json({ error: folderCheck.error });
    }

    let durationValue: number | undefined;
    let durationUnit: ArchiveDurationUnit | undefined;
    let dateField: 'createdAtIso' | 'updatedAtIso' | undefined;
    let lifecycleCondition: ArchiveLifecycleCondition | undefined;

    if (triggerType === 'duration') {
      const parsedVal = Number(body.durationValue);
      const parsedUnit = body.durationUnit as ArchiveDurationUnit;
      if (!Number.isFinite(parsedVal) || parsedVal <= 0 || !VALID_ARCHIVE_UNITS.includes(parsedUnit)) {
        return res.status(400).json({ error: 'Positive duration value and valid unit (days, months, years) are required.' });
      }
      durationValue = Math.round(parsedVal);
      durationUnit = parsedUnit;
      dateField = body.dateField === 'createdAtIso' ? 'createdAtIso' : 'updatedAtIso';
    } else {
      const parsedCond = body.lifecycleCondition as ArchiveLifecycleCondition;
      if (!VALID_ARCHIVE_CONDITIONS.includes(parsedCond)) {
        return res.status(400).json({ error: 'Valid lifecycle completion condition is required.' });
      }
      lifecycleCondition = parsedCond;
    }

    if (!state.archivePolicies) state.archivePolicies = [];
    const code = String(body.code || `ARC-0${state.archivePolicies.length + 1}`).trim().toUpperCase();
    if (state.archivePolicies.some((r) => r.code.toUpperCase() === code)) {
      return res.status(409).json({ error: `Archive policy code "${code}" already exists.` });
    }

    const appliesToCategory = VALID_ARCHIVE_CATEGORIES.includes(body.appliesToCategory as 'All' | DocumentRecord['category'])
      ? (body.appliesToCategory as 'All' | DocumentRecord['category'])
      : 'All';
    const appliesToClassification = VALID_ARCHIVE_CLASSIFICATIONS.includes(
      body.appliesToClassification as 'All' | DocumentRecord['classification']
    )
      ? (body.appliesToClassification as 'All' | DocumentRecord['classification'])
      : 'All';
    const appliesToStatus = VALID_ARCHIVE_STATUS_SCOPE.includes(body.appliesToStatus as ArchivePolicyRule['appliesToStatus'])
      ? (body.appliesToStatus as ArchivePolicyRule['appliesToStatus'])
      : 'Any Non-Archived';

    const rule: ArchivePolicyRule = {
      id: `arc-policy-${Date.now()}`,
      code,
      nameEn,
      nameAm: String(body.nameAm || nameEn).trim(),
      descriptionEn: typeof body.descriptionEn === 'string' && body.descriptionEn.trim() ? body.descriptionEn.trim() : undefined,
      descriptionAm: typeof body.descriptionAm === 'string' && body.descriptionAm.trim() ? body.descriptionAm.trim() : undefined,
      triggerType,
      durationValue,
      durationUnit,
      dateField,
      lifecycleCondition,
      appliesToCategory,
      appliesToClassification,
      appliesToStatus,
      moveToFolderPath: folderCheck.value,
      respectLegalHold: true,
      enabled: body.enabled !== false,
      archivedCount: 0,
    };

    state.archivePolicies.push(rule);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: 'ARCHIVE_POLICY_CREATED',
      targetType: 'ArchivePolicyRule',
      targetRef: rule.code,
      detailsEn: `Created automated archival policy ${rule.code}: ${rule.nameEn} (${rule.triggerType})`,
      detailsAm: `ራስ-ሰር የማህደር ፖሊሲ ${rule.code} ተፈጥሯል`,
    });
    saveStore(state);
    broadcastStateUpdate('archive_policy:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.patch('/api/archive-policies/:id', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to modify archive policies.' });
    }
    const rules = state.archivePolicies || [];
    const rule = rules.find((r) => r.id === req.params.id);
    if (!rule) {
      return res.status(404).json({ error: 'Archive policy not found.' });
    }

    if (typeof body.moveToFolderPath !== 'undefined') {
      const folderCheck = validateArchiveFolderPath(body.moveToFolderPath);
      if (!folderCheck.ok) {
        return res.status(400).json({ error: folderCheck.error });
      }
      rule.moveToFolderPath = folderCheck.value;
    }
    if (typeof body.code === 'string' && body.code.trim()) {
      const nextCode = body.code.trim().toUpperCase();
      if (rules.some((r) => r.id !== rule.id && r.code.toUpperCase() === nextCode)) {
        return res.status(409).json({ error: `Archive policy code "${nextCode}" already exists.` });
      }
      rule.code = nextCode;
    }
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) rule.nameEn = body.nameEn.trim();
    if (typeof body.nameAm === 'string' && body.nameAm.trim()) rule.nameAm = body.nameAm.trim();
    if (typeof body.descriptionEn === 'string') rule.descriptionEn = body.descriptionEn.trim() || undefined;
    if (typeof body.descriptionAm === 'string') rule.descriptionAm = body.descriptionAm.trim() || undefined;
    if (typeof body.enabled === 'boolean') rule.enabled = body.enabled;

    if (body.triggerType && VALID_ARCHIVE_TRIGGERS.includes(body.triggerType as ArchiveTriggerType)) {
      rule.triggerType = body.triggerType as ArchiveTriggerType;
    }
    if (rule.triggerType === 'duration') {
      if (body.durationValue !== undefined) {
        const val = Number(body.durationValue);
        if (!Number.isFinite(val) || val <= 0) {
          return res.status(400).json({ error: 'Duration value must be a positive number.' });
        }
        rule.durationValue = Math.round(val);
      }
      if (body.durationUnit && VALID_ARCHIVE_UNITS.includes(body.durationUnit as ArchiveDurationUnit)) {
        rule.durationUnit = body.durationUnit as ArchiveDurationUnit;
      }
      if (body.dateField === 'createdAtIso' || body.dateField === 'updatedAtIso') {
        rule.dateField = body.dateField;
      }
      rule.lifecycleCondition = undefined;
    } else {
      if (body.lifecycleCondition && VALID_ARCHIVE_CONDITIONS.includes(body.lifecycleCondition as ArchiveLifecycleCondition)) {
        rule.lifecycleCondition = body.lifecycleCondition as ArchiveLifecycleCondition;
      }
      rule.durationValue = undefined;
      rule.durationUnit = undefined;
      rule.dateField = undefined;
    }

    if (VALID_ARCHIVE_CATEGORIES.includes(body.appliesToCategory as 'All' | DocumentRecord['category'])) {
      rule.appliesToCategory = body.appliesToCategory as 'All' | DocumentRecord['category'];
    }
    if (VALID_ARCHIVE_CLASSIFICATIONS.includes(body.appliesToClassification as 'All' | DocumentRecord['classification'])) {
      rule.appliesToClassification = body.appliesToClassification as 'All' | DocumentRecord['classification'];
    }
    if (VALID_ARCHIVE_STATUS_SCOPE.includes(body.appliesToStatus as ArchivePolicyRule['appliesToStatus'])) {
      rule.appliesToStatus = body.appliesToStatus as ArchivePolicyRule['appliesToStatus'];
    }
    rule.respectLegalHold = true;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: 'ARCHIVE_POLICY_UPDATED',
      targetType: 'ArchivePolicyRule',
      targetRef: rule.code,
      detailsEn: `Updated archival policy ${rule.code} (${rule.enabled ? 'Enabled' : 'Disabled'})`,
      detailsAm: `የማህደር ፖሊሲ ${rule.code} ተሻሽሏል`,
    });
    saveStore(state);
    broadcastStateUpdate('archive_policy:updated');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/archive-policies/:id', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to delete archive policies.' });
    }
    const rules = state.archivePolicies || [];
    const rule = rules.find((r) => r.id === req.params.id);
    if (!rule) {
      return res.status(404).json({ error: 'Archive policy not found.' });
    }
    state.archivePolicies = rules.filter((r) => r.id !== rule.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: 'ARCHIVE_POLICY_DELETED',
      targetType: 'ArchivePolicyRule',
      targetRef: rule.code,
      detailsEn: `Deleted archival policy ${rule.code}: ${rule.nameEn}`,
      detailsAm: `የማህደር ፖሊሲ ${rule.code} ተሰርዟል`,
    });
    saveStore(state);
    broadcastStateUpdate('archive_policy:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/archive-policies/evaluate', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!canConfigureSystem(rolePerms, roleId)) {
      return res.status(403).json({ error: 'Administrator permission required to evaluate archive policies.' });
    }
    const dryRun = Boolean(body.dryRun);
    const summary = evaluateArchivePolicies({
      dryRun,
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
    });
    if (!dryRun) {
      saveStore(state);
      broadcastStateUpdate('archive_policy:evaluated');
    }
    res.json({
      summary,
      state: sanitizeStateForUser(state, actorUser.id),
    });
  });

  // ── Saved Document Search Filters ──────────────────────────────────────────
  app.post('/api/saved-filters', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    if (!rolePerms.moduleMatrix.documentManagement.view && roleId !== 'super_admin') {
      return res.status(403).json({ error: 'Document view permission required to save search filters.' });
    }
    const nameEn = String(body.nameEn || '').trim().slice(0, 80);
    if (!nameEn) {
      return res.status(400).json({ error: 'Filter name is required.' });
    }
    const nameAm = String(body.nameAm || nameEn).trim().slice(0, 80);
    const wantsShared = Boolean(body.isShared);
    const canShareFilter =
      roleId === 'super_admin' ||
      rolePerms.moduleMatrix.documentManagement.manage ||
      rolePerms.moduleMatrix.documentManagement.edit ||
      rolePerms.moduleMatrix.systemAdministration.manage;
    if (wantsShared && !canShareFilter) {
      return res.status(403).json({ error: 'Editor or Administrator permission required to publish a shared filter.' });
    }

    const rawCrit = (body.criteria && typeof body.criteria === 'object' ? body.criteria : {}) as Record<string, unknown>;
    const criteria: DocumentFacetCriteria = {};
    if (typeof rawCrit.keyword === 'string' && rawCrit.keyword.trim()) criteria.keyword = rawCrit.keyword.trim().slice(0, 120);
    if (typeof rawCrit.category === 'string' && VALID_ARCHIVE_CATEGORIES.includes(rawCrit.category as 'All' | DocumentRecord['category']) && rawCrit.category !== 'All') {
      criteria.category = rawCrit.category as DocumentRecord['category'];
    }
    if (typeof rawCrit.classification === 'string' && VALID_ARCHIVE_CLASSIFICATIONS.includes(rawCrit.classification as 'All' | DocumentRecord['classification']) && rawCrit.classification !== 'All') {
      criteria.classification = rawCrit.classification as DocumentRecord['classification'];
    }
    if (typeof rawCrit.status === 'string' && ['Active', 'In Review', 'Archived', 'Trashed'].includes(rawCrit.status)) {
      criteria.status = rawCrit.status as DocumentRecord['status'];
    }
    if (typeof rawCrit.department === 'string' && rawCrit.department.trim() && rawCrit.department !== 'All') {
      criteria.department = rawCrit.department.trim().slice(0, 120);
    }
    if (rawCrit.legalHold === 'only' || rawCrit.legalHold === 'exclude') {
      criteria.legalHold = rawCrit.legalHold;
    }
    if (rawCrit.checkoutState === 'locked' || rawCrit.checkoutState === 'mine' || rawCrit.checkoutState === 'unlocked') {
      criteria.checkoutState = rawCrit.checkoutState;
    }
    if (rawCrit.contentFilter === 'pdf' || rawCrit.contentFilter === 'ocr') {
      criteria.contentFilter = rawCrit.contentFilter;
    }
    if (typeof rawCrit.tag === 'string' && rawCrit.tag.trim()) {
      criteria.tag = rawCrit.tag.trim().slice(0, 80);
    }
    if (typeof rawCrit.dateFromIso === 'string' && Number.isFinite(Date.parse(rawCrit.dateFromIso))) {
      criteria.dateFromIso = rawCrit.dateFromIso.slice(0, 30);
    }
    if (typeof rawCrit.dateToIso === 'string' && Number.isFinite(Date.parse(rawCrit.dateToIso))) {
      criteria.dateToIso = rawCrit.dateToIso.slice(0, 30);
    }

    if (Object.keys(criteria).length === 0) {
      return res.status(400).json({ error: 'Select at least one filter criterion before saving.' });
    }

    if (!state.savedDocumentFilters) state.savedDocumentFilters = [];
    const entry: SavedDocumentFilter = {
      id: `flt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      nameEn,
      nameAm,
      ownerId: actorUser.id,
      ownerNameEn: actorUser.nameEn,
      isShared: wantsShared,
      criteria,
      createdAtIso: new Date().toISOString(),
    };
    state.savedDocumentFilters.push(entry);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'SAVED_FILTER_CREATED',
      targetType: 'SavedDocumentFilter',
      targetRef: entry.nameEn,
      detailsEn: `Saved ${entry.isShared ? 'shared' : 'personal'} document search filter "${entry.nameEn}".`,
      detailsAm: `የሰነድ ፍለጋ ማጣሪያ "${entry.nameAm}" ተቀምጧል።`,
    });
    saveStore(state);
    broadcastStateUpdate('saved_filter:created');
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.delete('/api/saved-filters/:id', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const filters = state.savedDocumentFilters || [];
    const target = filters.find((f) => f.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Saved filter not found.' });
    }
    const isAdmin =
      roleId === 'super_admin' ||
      rolePerms.moduleMatrix.documentManagement.manage ||
      rolePerms.moduleMatrix.systemAdministration.manage;
    if (target.ownerId !== actorUser.id && !isAdmin) {
      return res.status(403).json({ error: 'Only the filter owner or an administrator can delete this saved filter.' });
    }
    state.savedDocumentFilters = filters.filter((f) => f.id !== target.id);
    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'Document Management',
      activityCategory: 'Document Access & Modification',
      action: 'SAVED_FILTER_DELETED',
      targetType: 'SavedDocumentFilter',
      targetRef: target.nameEn,
      detailsEn: `Deleted saved search filter "${target.nameEn}".`,
      detailsAm: `የተቀመጠ የፍለጋ ማጣሪያ "${target.nameAm}" ተሰርዟል።`,
    });
    saveStore(state);
    broadcastStateUpdate('saved_filter:deleted');
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  // Records Disposition & Certificate of Destruction (Dual-Control + Legal Hold / Lock Protection)
  const VALID_DISPOSITION_ACTIONS: DispositionActionType[] = [
    'Destroy',
    'Permanent Archive',
    'Transfer',
  ];

  const hasActiveCheckoutLock = (doc: DocumentRecord): boolean => {
    const lock = doc.checkedOutBy;
    if (!lock) return false;
    if (lock.expiresAtIso) {
      const expMs = Date.parse(lock.expiresAtIso);
      if (Number.isFinite(expMs) && expMs <= Date.now()) return false;
    }
    return true;
  };

  app.post('/api/disposition/requests', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canNominate = Boolean(
      roleId === 'super_admin' ||
        roleId === 'director_general' ||
        rolePerms.moduleMatrix.documentManagement.delete ||
        rolePerms.moduleMatrix.documentManagement.manage ||
        rolePerms.moduleMatrix.systemAdministration.edit ||
        rolePerms.moduleMatrix.systemAdministration.manage
    );
    if (!canNominate) {
      return res.status(403).json({
        error: 'Records officer, manager, or administrator permission is required to nominate records for disposition.',
      });
    }

    const documentId = String(body.documentId || '').trim();
    const doc = state.documents.find((d) => d.id === documentId);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    if (doc.legalHold) {
      return res.status(409).json({
        error: 'Document is under active Legal Hold and cannot be nominated for disposition.',
      });
    }
    if (hasActiveCheckoutLock(doc)) {
      return res.status(423).json({
        error: `Document is currently checked out by ${doc.checkedOutBy?.lockedByNameEn || 'another user'}. Check it in before disposition.`,
      });
    }

    const dispositionAction = String(body.dispositionAction || 'Destroy') as DispositionActionType;
    if (!VALID_DISPOSITION_ACTIONS.includes(dispositionAction)) {
      return res.status(400).json({ error: 'Invalid disposition action.' });
    }

    const reasonEn = String(body.reasonEn || '').trim().slice(0, 600);
    if (!reasonEn) {
      return res.status(400).json({ error: 'Disposition justification reason is required.' });
    }
    const reasonAm = typeof body.reasonAm === 'string' ? body.reasonAm.trim().slice(0, 600) : undefined;

    if (!state.dispositionRequests) state.dispositionRequests = [];
    const existingOpen = state.dispositionRequests.find(
      (r) =>
        r.documentId === doc.id &&
        (r.status === 'Pending Approval' || r.status === 'Approved')
    );
    if (existingOpen) {
      return res.status(409).json({
        error: `An open disposition request (${existingOpen.requestNumber}) already exists for this record.`,
      });
    }

    const year = new Date().getUTCFullYear();
    const seq = String(state.dispositionRequests.length + 1).padStart(3, '0');
    const nowIso = new Date().toISOString();
    const requestRecord: DispositionRequest = {
      id: `dsp-${crypto.randomBytes(6).toString('hex')}`,
      requestNumber: `DSP-${year}-${seq}`,
      documentId: doc.id,
      documentRefNumber: doc.refNumber,
      documentTitleEn: doc.titleEn,
      documentTitleAm: doc.titleAm,
      category: doc.category,
      classification: doc.classification,
      departmentEn: doc.departmentEn,
      departmentAm: doc.departmentAm,
      retentionYears: doc.retentionYears,
      dispositionAction,
      reasonEn,
      reasonAm,
      status: 'Pending Approval',
      requestedByUserId: actorUser.id,
      requestedByNameEn: actorUser.nameEn,
      requestedByNameAm: actorUser.nameAm,
      requestedAtIso: nowIso,
    };
    state.dispositionRequests.unshift(requestRecord);

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: 'DISPOSITION_REQUESTED',
      targetType: 'DispositionRequest',
      targetRef: `${requestRecord.requestNumber} (${doc.refNumber})`,
      detailsEn: `Nominated ${doc.refNumber} for "${dispositionAction}": ${reasonEn}`,
      detailsAm: `${doc.refNumber} ለ"${dispositionAction}" ማስወገድ ቀርቧል`,
    });

    saveStore(state);
    broadcastStateUpdate('disposition:requested', requestRecord.id);
    res.status(201).json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/disposition/requests/:id/review', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canReview = Boolean(
      roleId === 'super_admin' ||
        roleId === 'director_general' ||
        rolePerms.moduleMatrix.documentManagement.approve ||
        rolePerms.moduleMatrix.systemAdministration.manage
    );
    if (!canReview) {
      return res.status(403).json({
        error: 'Approver or administrator permission is required to review disposition requests.',
      });
    }

    const list = state.dispositionRequests || [];
    const reqRec = list.find((r) => r.id === req.params.id);
    if (!reqRec) {
      return res.status(404).json({ error: 'Disposition request not found.' });
    }
    if (reqRec.status !== 'Pending Approval') {
      return res.status(400).json({
        error: `Only pending requests can be reviewed (current status: ${reqRec.status}).`,
      });
    }

    const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : null;
    if (!decision) {
      return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
    }

    // Dual-control separation of duties: requester cannot approve their own disposition request
    if (decision === 'approve' && reqRec.requestedByUserId === actorUser.id) {
      return res.status(403).json({
        error: 'Dual-control policy requires a different authorized approver to approve your disposition request.',
      });
    }

    if (decision === 'approve') {
      const doc = state.documents.find((d) => d.id === reqRec.documentId);
      if (!doc) {
        return res.status(404).json({ error: 'Target document no longer exists.' });
      }
      if (doc.legalHold) {
        return res.status(409).json({
          error: 'Target document was placed on Legal Hold and cannot be approved for disposition.',
        });
      }
      if (hasActiveCheckoutLock(doc)) {
        return res.status(423).json({
          error: 'Target document is currently checked out. Check it in before approving disposition.',
        });
      }
    }

    const commentEn = typeof body.commentEn === 'string' ? body.commentEn.trim().slice(0, 500) : undefined;
    reqRec.status = decision === 'approve' ? 'Approved' : 'Rejected';
    reqRec.reviewedByUserId = actorUser.id;
    reqRec.reviewedByNameEn = actorUser.nameEn;
    reqRec.reviewedByNameAm = actorUser.nameAm;
    reqRec.reviewedAtIso = new Date().toISOString();
    reqRec.reviewCommentEn = commentEn;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: decision === 'approve' ? 'DISPOSITION_APPROVED' : 'DISPOSITION_REJECTED',
      targetType: 'DispositionRequest',
      targetRef: `${reqRec.requestNumber} (${reqRec.documentRefNumber})`,
      detailsEn: `${decision === 'approve' ? 'Approved' : 'Rejected'} ${reqRec.dispositionAction} request ${reqRec.requestNumber}${commentEn ? ` — ${commentEn}` : ''}`,
      detailsAm: `የማስወገድ ጥያቄ ${reqRec.requestNumber} ${decision === 'approve' ? 'ጸድቋል' : 'ውድቅ ተደርጓል'}`,
    });

    saveStore(state);
    broadcastStateUpdate('disposition:reviewed', reqRec.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  app.post('/api/disposition/requests/:id/execute', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const { actorUser, rolePerms, roleId } = getActorContext(state, body);
    const canExecute = Boolean(
      roleId === 'super_admin' ||
        rolePerms.moduleMatrix.documentManagement.delete ||
        rolePerms.moduleMatrix.systemAdministration.manage
    );
    if (!canExecute) {
      return res.status(403).json({
        error: 'Administrator or records deletion permission is required to execute disposition.',
      });
    }

    const list = state.dispositionRequests || [];
    const reqRec = list.find((r) => r.id === req.params.id);
    if (!reqRec) {
      return res.status(404).json({ error: 'Disposition request not found.' });
    }
    if (reqRec.status !== 'Approved') {
      return res.status(400).json({
        error: `Only approved disposition requests can be executed (current status: ${reqRec.status}).`,
      });
    }

    const docIndex = state.documents.findIndex((d) => d.id === reqRec.documentId);
    if (docIndex === -1) {
      return res.status(404).json({ error: 'Target document not found or already purged.' });
    }
    const doc = state.documents[docIndex];
    if (doc.legalHold) {
      return res.status(409).json({
        error: 'Execution blocked: document is currently under active Legal Hold.',
      });
    }
    if (hasActiveCheckoutLock(doc)) {
      return res.status(423).json({
        error: 'Execution blocked: document is currently checked out.',
      });
    }

    const nowIso = new Date().toISOString();
    const defaultMethod =
      reqRec.dispositionAction === 'Destroy'
        ? 'Cryptographic Purge & Tamper-Evident Metadata Snapshot'
        : reqRec.dispositionAction === 'Permanent Archive'
          ? 'Immutable Permanent Archival Transfer (/Permanent-Archive)'
          : 'Controlled Inter-Agency Records Transfer (/External-Transfer)';
    const methodEn =
      typeof body.methodEn === 'string' && body.methodEn.trim()
        ? body.methodEn.trim().slice(0, 240)
        : defaultMethod;

    const docVersions = state.documentVersions.filter((v) => v.documentId === doc.id);
    const originalChecksum = `sha256:${crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          id: doc.id,
          refNumber: doc.refNumber,
          titleEn: doc.titleEn,
          titleAm: doc.titleAm,
          version: doc.version,
          bodyEn: doc.bodyEn,
          bodyAm: doc.bodyAm,
          versionsCount: docVersions.length,
          sizeBytes: doc.sizeBytes,
        }),
        'utf8'
      )
      .digest('hex')}`;

    if (!state.destructionCertificates) state.destructionCertificates = [];
    const year = new Date().getUTCFullYear();
    const certSeq = String(state.destructionCertificates.length + 1).padStart(3, '0');
    const certId = `cod-${crypto.randomBytes(6).toString('hex')}`;
    const certNumber = `COD-${year}-${certSeq}`;

    const certBase = {
      id: certId,
      certificateNumber: certNumber,
      dispositionRequestId: reqRec.id,
      requestNumber: reqRec.requestNumber,
      documentId: doc.id,
      documentRefNumber: doc.refNumber,
      documentTitleEn: doc.titleEn,
      documentTitleAm: doc.titleAm,
      category: doc.category,
      classification: doc.classification,
      departmentEn: doc.departmentEn,
      departmentAm: doc.departmentAm,
      retentionYears: doc.retentionYears,
      originalVersion: doc.version,
      originalCreatedAtIso: doc.createdAtIso,
      originalChecksum,
      dispositionAction: reqRec.dispositionAction,
      methodEn,
      reasonEn: reqRec.reasonEn,
      requestedByNameEn: reqRec.requestedByNameEn,
      approvedByNameEn: reqRec.reviewedByNameEn || 'Authorized Approver',
      executedByNameEn: actorUser.nameEn,
      executedAtIso: nowIso,
      organizationNameEn: state.settings.organizationNameEn,
      organizationNameAm: state.settings.organizationNameAm,
    };

    const certificateHash = `sha256:${crypto
      .createHash('sha256')
      .update(JSON.stringify(certBase), 'utf8')
      .digest('hex')}`;

    const certificate: DestructionCertificate = {
      ...certBase,
      certificateHash,
    };
    state.destructionCertificates.unshift(certificate);

    if (reqRec.dispositionAction === 'Destroy') {
      state.documents.splice(docIndex, 1);
      state.documentVersions = state.documentVersions.filter((v) => v.documentId !== doc.id);
    } else {
      doc.status = 'Archived';
      doc.folderPath =
        reqRec.dispositionAction === 'Permanent Archive'
          ? '/Permanent-Archive'
          : '/External-Transfer';
      doc.updatedAtIso = nowIso;
    }

    reqRec.status = 'Executed';
    reqRec.executedByUserId = actorUser.id;
    reqRec.executedByNameEn = actorUser.nameEn;
    reqRec.executedByNameAm = actorUser.nameAm;
    reqRec.executedAtIso = nowIso;
    reqRec.certificateId = certificate.id;

    appendAudit(state, {
      actorNameEn: actorUser.nameEn,
      actorNameAm: actorUser.nameAm,
      actorRole: roleId,
      organizationalUnit: actorUser.organizationalUnit,
      module: 'System Administration',
      activityCategory: 'Administrative Operations',
      action: 'DISPOSITION_EXECUTED',
      targetType: 'DestructionCertificate',
      targetRef: `${certificate.certificateNumber} (${doc.refNumber})`,
      detailsEn: `Executed "${reqRec.dispositionAction}" on ${doc.refNumber}. Issued tamper-evident certificate ${certificate.certificateNumber} (${certificateHash.slice(0, 22)}...).`,
      detailsAm: `በ${doc.refNumber} ላይ "${reqRec.dispositionAction}" ተፈጽሟል፤ የምስክር ወረቀት ${certificate.certificateNumber} ተሰጥቷል።`,
    });

    saveStore(state);
    broadcastStateUpdate('disposition:executed', certificate.id);
    res.json(sanitizeStateForUser(state, actorUser.id));
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Automated periodic SLA & Archival Policy watchdog (checks every 60s)
  const slaTimer = setInterval(() => {
    try {
      const summary = evaluateWorkflowSlaTriggers();
      if (summary.warned > 0 || summary.breached > 0) {
        saveStore(state);
        broadcastStateUpdate('workflow:sla_triggered');
      }
      const arcSummary = evaluateArchivePolicies({ dryRun: false });
      if (arcSummary.archived > 0) {
        saveStore(state);
        broadcastStateUpdate('archive_policy:auto_archived');
      }
    } catch (err) {
      console.error('Background watchdog check error:', err);
    }
  }, 60_000);
  slaTimer.unref();

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MesobDMS server + WebSocket listening on http://localhost:${PORT}`);
  });
}

startServer();
