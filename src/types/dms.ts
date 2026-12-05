export type LanguageMode = 'am' | 'en' | 'bilingual';

export type MainModule =
  | 'dashboard'
  | 'sop'
  | 'documents'
  | 'correspondence'
  | 'workflows'
  | 'meetings'
  | 'notifications'
  | 'reports'
  | 'files'
  | 'profile'
  | 'admin';

export type CorrespondenceStage =
  | 'Draft'
  | 'Review'
  | 'Approve'
  | 'Dispatch'
  | 'Acknowledge'
  | 'Closed';

export type CorrespondenceDirection = 'Incoming' | 'Outgoing' | 'Internal';

export type DeliveryChannel = 'Internal Portal' | 'Official Email' | 'Physical Courier' | 'Diplomatic Pouch';

export type SopStatus = 'Draft' | 'Under Review' | 'Published' | 'Superseded' | 'Retired';

export type MeetingStatus = 'Scheduled' | 'Agenda Finalized' | 'Convened' | 'Minutes Drafted' | 'Closed';

export type RoleId =
  | 'super_admin'
  | 'director_general'
  | 'department_head'
  | 'records_officer'
  | 'sop_manager'
  | 'committee_secretary'
  | 'staff_officer'
  | 'auditor'
  | string;

export type AuthSource = 'Active Directory' | 'Local';
export type AccountStatus = 'Active' | 'Inactive' | 'Locked' | 'Pending Sync';

export interface UserAccount {
  id: string;
  nameEn: string;
  nameAm: string;
  username: string;
  email: string;
  authSource: AuthSource;
  organizationalUnit: string;
  roleId: RoleId;
  assignedRoles: RoleId[];
  departmentEn: string;
  departmentAm: string;
  clearanceLevel: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
  mfaEnabled: boolean;
  active: boolean;
  accountStatus: AccountStatus;
  lastLoginIso: string;
  adSyncedAtIso?: string;
  permissionOverrides?: string[];
  jobTitleEn?: string;
  jobTitleAm?: string;
  phone?: string;
  officeLocation?: string;
  bioEn?: string;
  avatarDataUrl?: string;
  storedSignatureDataUrl?: string;
  passwordHash?: string;
  hasLocalPassword?: boolean;
  passwordUpdatedAtIso?: string;
}

export interface DepartmentNode {
  id: string;
  code: string;
  nameEn: string;
  nameAm: string;
  headNameEn: string;
  headNameAm: string;
  organizationalUnit: string;
  parentId?: string;
  staffCount: number;
}

export type PhysicalCustodyStatus = 'In Vault' | 'Checked Out' | 'In Transit' | 'Archived Physical';

export interface PhysicalCustodyRecord {
  locationEn: string;
  locationAm: string;
  custodianEn: string;
  custodianAm: string;
  status: PhysicalCustodyStatus;
  lastScannedAtIso: string;
  lastScannedByEn: string;
  lastScannedByAm: string;
}

export interface DocumentSignature {
  id: string;
  documentId: string;
  versionNumber: string;
  signerId: string;
  signerNameEn: string;
  signerNameAm: string;
  signerTitleEn: string;
  signerTitleAm: string;
  signerRole: RoleId;
  signatureDataUrl: string;
  signedAtIso: string;
  verificationHash: string;
  posXPercent: number;
  posYPercent: number;
  pageNumber: number;
}

export type SignatureWorkflowMode = 'sequential' | 'parallel';
export type SignatureStageStatus = 'Queued' | 'Active' | 'Signed' | 'Declined' | 'Cancelled';
export type SignatureWorkflowStatus = 'In Progress' | 'Completed' | 'Declined' | 'Cancelled';

export interface SignatureWorkflowStage {
  id: string;
  order: number;
  signerId: string;
  signerNameEn: string;
  signerNameAm: string;
  signerTitleEn: string;
  signerTitleAm: string;
  signerRole: RoleId;
  stageLabelEn: string;
  stageLabelAm: string;
  required: boolean;
  status: SignatureStageStatus;
  notifiedAtIso?: string;
  respondedAtIso?: string;
  comment?: string;
  signatureId?: string;
  verificationHash?: string;
}

export interface DocumentSignatureWorkflow {
  id: string;
  documentId: string;
  documentVersion: string;
  titleEn: string;
  titleAm: string;
  mode: SignatureWorkflowMode;
  status: SignatureWorkflowStatus;
  requesterId: string;
  requesterNameEn: string;
  requesterNameAm: string;
  createdAtIso: string;
  updatedAtIso: string;
  completedAtIso?: string;
  dueDateIso?: string;
  messageEn?: string;
  messageAm?: string;
  stages: SignatureWorkflowStage[];
}

export type DocumentPermissionLevel = 'Viewer' | 'Commenter' | 'Editor' | 'Owner';

export type SharePrincipalType = 'user' | 'ad_user' | 'group' | 'org_unit';

export interface DocumentShareEntry {
  id: string;
  principalType: SharePrincipalType;
  principalId: string;
  principalNameEn: string;
  principalNameAm: string;
  principalSubtitle?: string;
  permission: DocumentPermissionLevel;
  sharedByEn: string;
  sharedByAm: string;
  sharedAtIso: string;
  expiresAtIso?: string;
  status: 'Active' | 'Expired' | 'Revoked';
}

export interface DocumentLinkShareConfig {
  accessMode: 'Restricted' | 'Ministry Domain' | 'Anyone with Link';
  linkPermission: 'Viewer' | 'Commenter' | 'Editor';
  linkToken: string;
  expiresAtIso?: string;
  allowDownload: boolean;
  viewCount?: number;
  lastAccessedAtIso?: string;
}

export interface PublicSharedDocumentPayload {
  document: {
    id: string;
    refNumber: string;
    titleEn: string;
    titleAm: string;
    summaryEn?: string;
    summaryAm?: string;
    bodyEn: string;
    bodyAm: string;
    category: DocumentRecord['category'];
    classification: DocumentRecord['classification'];
    status: DocumentRecord['status'];
    departmentEn: string;
    departmentAm: string;
    version: string;
    updatedAtIso: string;
    legalHold: boolean;
    mimeType: string;
    fileSizeKb: number;
    pdfFileName?: string | null;
    pdfDataUrl?: string | null;
  };
  linkPolicy: {
    accessMode: DocumentLinkShareConfig['accessMode'];
    linkPermission: DocumentLinkShareConfig['linkPermission'];
    allowDownload: boolean;
    expiresAtIso?: string;
    tokenFingerprint: string;
  };
  organization: {
    nameEn: string;
    nameAm: string;
    useEthiopicNumerals: boolean;
  };
  watermark: DocumentWatermarkSettings;
}

export interface SystemGroup {
  id: string;
  nameEn: string;
  nameAm: string;
  adGroupCn?: string;
  memberCount: number;
  departmentEn: string;
  departmentAm: string;
}

export type AnnotationToolType =
  | 'sticky_note'
  | 'text_comment'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'drawing'
  | 'text_box'
  | 'shape';

export type AnnotationShapeType = 'arrow' | 'rectangle' | 'circle';

export type AnnotationVisibility = 'shared' | 'private';

export interface AnnotationReply {
  id: string;
  authorId: string;
  authorNameEn: string;
  authorNameAm: string;
  text: string;
  mentions: string[];
  createdAtIso: string;
}

export interface DocumentAnnotation {
  id: string;
  documentId: string;
  type: AnnotationToolType;
  pageNumber: number;
  posXPercent: number;
  posYPercent: number;
  widthPercent?: number;
  heightPercent?: number;
  endXPercent?: number;
  endYPercent?: number;
  color: string;
  title?: string;
  content: string;
  selectedText?: string;
  selectionStart?: number;
  selectionEnd?: number;
  selectionLang?: 'am' | 'en';
  strokePoints?: { x: number; y: number }[];
  shapeType?: AnnotationShapeType;
  visibility: AnnotationVisibility;
  status: 'Open' | 'Resolved';
  authorId: string;
  authorNameEn: string;
  authorNameAm: string;
  createdAtIso: string;
  updatedAtIso: string;
  mentions: string[];
  replies: AnnotationReply[];
}

export interface DocumentRecord {
  id: string;
  refNumber: string;
  trackingCode?: string;
  titleEn: string;
  titleAm: string;
  summaryEn: string;
  summaryAm: string;
  bodyEn: string;
  bodyAm: string;
  category: 'Policy' | 'Directive' | 'Memo' | 'Contract' | 'SOP Artifact' | 'Report';
  classification: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
  ownerId: string;
  ownerNameEn: string;
  ownerNameAm: string;
  departmentEn: string;
  departmentAm: string;
  version: string;
  status: 'Active' | 'In Review' | 'Archived' | 'Trashed';
  starred: boolean;
  sharedWithMe: boolean;
  isTemplate: boolean;
  linkedSopId?: string;
  legalHold: boolean;
  retentionYears: number;
  createdAtIso: string;
  updatedAtIso: string;
  sizeBytes: number;
  mimeType: string;
  folderPath?: string;
  shortcutFolders?: string[];
  ocrExtractedText?: string;
  ocrLanguage?: string;
  ocrSourceFileName?: string;
  ocrProcessedAtIso?: string;
  pdfDataUrl?: string;
  pdfFileName?: string;
  physicalCustody?: PhysicalCustodyRecord;
  signatures?: DocumentSignature[];
  signatureWorkflows?: DocumentSignatureWorkflow[];
  shares?: DocumentShareEntry[];
  linkShare?: DocumentLinkShareConfig;
  annotations?: DocumentAnnotation[];
  checkedOutBy?: DocumentCheckoutLock | null;
  tags?: string[];
}

export interface DocumentCheckoutLock {
  lockedByUserId: string;
  lockedByNameEn: string;
  lockedByNameAm: string;
  lockedAtIso: string;
  expiresAtIso?: string;
  reasonEn?: string;
  reasonAm?: string;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  versionNumber: string;
  versionLabelEn: string;
  versionLabelAm: string;
  documentNameEn: string;
  documentNameAm: string;
  fileType: 'PDF' | 'DOCX';
  modifiedByEn: string;
  modifiedByAm: string;
  modifiedAtIso: string;
  changeSummaryEn: string;
  changeSummaryAm: string;
  sizeBytes: number;
  status: 'Current' | 'Superseded' | 'Restored' | 'Archived';
  restoredFromVersion?: string;
  bodyEn: string;
  bodyAm: string;
  checksum: string;
}

export type NotificationCategory =
  | 'Workflow Tasks'
  | 'Incoming Correspondence'
  | 'Document Review and Approval'
  | 'Deadline Reminders'
  | 'Overdue Tasks'
  | 'System Notifications';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  priority: 'Urgent' | 'High' | 'Normal';
  senderEn: string;
  senderAm: string;
  subjectEn: string;
  subjectAm: string;
  messageEn: string;
  messageAm: string;
  timestampIso: string;
  targetModule: MainModule;
  targetSubItem: string;
  targetRef: string;
  read: boolean;
  dismissed: boolean;
  emailDeliveryStatus: 'Delivered' | 'Pending' | 'Failed' | 'Skipped';
}

export interface EmailTemplate {
  id: string;
  code: string;
  category: NotificationCategory;
  triggerEventEn: string;
  triggerEventAm: string;
  subjectEn: string;
  subjectAm: string;
  bodyEn: string;
  bodyAm: string;
  recipientRule: string;
  enabled: boolean;
}

export interface EmailDeliveryLog {
  id: string;
  notificationId: string;
  templateCode: string;
  category: NotificationCategory;
  recipientEmail: string;
  recipientName: string;
  subjectEn: string;
  subjectAm: string;
  status: 'Delivered' | 'Pending' | 'Failed';
  errorMessage?: string;
  sentAtIso: string;
  retryCount: number;
}

export interface NotificationPreference {
  category: NotificationCategory;
  inApp: boolean;
  email: boolean;
  dailyDigest: boolean;
}

export interface AdGroupMapping {
  id: string;
  adGroupCn: string;
  roleId: RoleId;
  organizationalUnit: string;
}

export interface AdSyncHistoryEntry {
  id: string;
  startedAtIso: string;
  completedAtIso: string;
  triggeredByEn: string;
  triggeredByAm: string;
  status: 'Success' | 'Partial Warning' | 'Failed';
  usersCreated: number;
  usersUpdated: number;
  usersDisabled: number;
  errorsCount: number;
  summaryEn: string;
  summaryAm: string;
}

export interface AdSyncError {
  id: string;
  timestampIso: string;
  username: string;
  organizationalUnit: string;
  reasonEn: string;
  reasonAm: string;
  status: 'Pending' | 'Failed' | 'Resolved';
}

export interface ActiveDirectoryConfig {
  connected: boolean;
  domain: string;
  serverUrl: string;
  bindAccount: string;
  selectedOus: string[];
  availableOus: string[];
  autoProvisionUsers: boolean;
  disableRemovedUsers: boolean;
  syncIntervalMinutes: number;
  lastSyncIso: string;
  groupMappings: AdGroupMapping[];
  syncHistory: AdSyncHistoryEntry[];
  syncErrors: AdSyncError[];
}

export type GranularModuleKey =
  | 'documentManagement'
  | 'documentVersionHistory'
  | 'correspondence'
  | 'workflowManagement'
  | 'reportsAndAnalytics'
  | 'userManagement'
  | 'systemAdministration';

export interface ModulePermissionSet {
  view: boolean;
  create?: boolean;
  edit?: boolean;
  delete?: boolean;
  approve?: boolean;
  manage: boolean;
}

export type OrgScopeLevel = 'Ministry-Wide' | 'Directorate Only' | 'Department Only' | 'Own Records Only';

export interface ProofOfDelivery {
  channel: DeliveryChannel;
  trackingCode: string;
  recipientNameEn: string;
  recipientNameAm: string;
  dispatchedAtIso: string;
  acknowledgedAtIso?: string;
  digitalSignatureHash?: string;
  notesEn?: string;
  notesAm?: string;
}

export interface CorrespondenceItem {
  id: string;
  refNumber: string;
  direction: CorrespondenceDirection;
  subjectEn: string;
  subjectAm: string;
  bodyEn: string;
  bodyAm: string;
  senderEn: string;
  senderAm: string;
  recipientEn: string;
  recipientAm: string;
  priority: 'Urgent' | 'High' | 'Normal';
  stage: CorrespondenceStage;
  channel: DeliveryChannel;
  assignedToId: string;
  assignedToEn: string;
  assignedToAm: string;
  createdAtIso: string;
  dueDateIso: string;
  slaBusinessDays: number;
  isTemplate: boolean;
  proofOfDelivery?: ProofOfDelivery;
  history: {
    stage: CorrespondenceStage;
    actorEn: string;
    actorAm: string;
    timestampIso: string;
    commentEn: string;
    commentAm: string;
  }[];
}

export interface SopStep {
  order: number;
  titleEn: string;
  titleAm: string;
  roleId: RoleId;
  slaHours: number;
  triggersWorkflow?: string;
  triggersLetterTemplate?: string;
}

export interface SopException {
  id: string;
  sopId: string;
  sopCode: string;
  reasonEn: string;
  reasonAm: string;
  requestedByEn: string;
  requestedByAm: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Expired';
  expiresAtIso: string;
}

export interface SopRecord {
  id: string;
  code: string;
  titleEn: string;
  titleAm: string;
  departmentEn: string;
  departmentAm: string;
  version: string;
  status: SopStatus;
  complianceRate: number;
  assignedUsers: number;
  completedUsers: number;
  myAttested: boolean;
  effectiveDateIso: string;
  reviewCycleMonths: number;
  isTemplate: boolean;
  steps: SopStep[];
}

export type SlaPeriodUnit = 'minutes' | 'hours' | 'days' | 'business_days';

export type SlaWarningUnit = 'minutes' | 'hours' | 'days';

export type SlaTriggerAction = 'notify_assignee' | 'escalate' | 'delegate';

export interface WorkflowHistoryEntry {
  id: string;
  timestampIso: string;
  fromStatus?: 'Pending' | 'Approved' | 'Rejected' | 'Delegated' | 'Escalated';
  toStatus: 'Pending' | 'Approved' | 'Rejected' | 'Delegated' | 'Escalated';
  action:
    | 'CREATED'
    | 'UPDATED'
    | 'APPROVED'
    | 'REJECTED'
    | 'DELEGATED'
    | 'ESCALATED'
    | 'SLA_WARNING'
    | 'SLA_BREACH_NOTIFY'
    | 'SLA_BREACH_ESCALATE'
    | 'SLA_BREACH_DELEGATE';
  actorId: string;
  actorNameEn: string;
  actorNameAm: string;
  actorRole: string;
  noteEn?: string;
  noteAm?: string;
  isAutomatedSla?: boolean;
}

export interface SlaTriggerRule {
  id: string;
  code: string;
  nameEn: string;
  nameAm: string;
  appliesToPriority: 'All' | 'Urgent' | 'High' | 'Normal';
  appliesToSourceType: 'All' | 'Correspondence' | 'SOP' | 'Document' | 'Meeting Action';
  periodValue: number;
  periodUnit: SlaPeriodUnit;
  warningBeforeValue: number;
  warningBeforeUnit: SlaWarningUnit;
  breachAction: SlaTriggerAction;
  escalateToUserId?: string;
  enabled: boolean;
  lastTriggeredAtIso?: string;
  triggerCount: number;
}

export interface WorkflowTask {
  id: string;
  titleEn: string;
  titleAm: string;
  sourceType: 'Correspondence' | 'SOP' | 'Document' | 'Meeting Action';
  sourceRef: string;
  requesterEn: string;
  requesterAm: string;
  assigneeId: string;
  assigneeEn: string;
  assigneeAm: string;
  delegatedToEn?: string;
  delegatedToAm?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Delegated' | 'Escalated';
  priority: 'Urgent' | 'High' | 'Normal';
  slaDueIso: string;
  createdAtIso: string;
  updatedAtIso?: string;
  sopTriggered: boolean;
  routingRuleEn: string;
  routingRuleAm: string;
  history?: WorkflowHistoryEntry[];
  slaRuleId?: string;
  slaPeriodValue?: number;
  slaPeriodUnit?: SlaPeriodUnit;
  slaWarningBeforeValue?: number;
  slaWarningBeforeUnit?: SlaWarningUnit;
  slaAutoAction?: SlaTriggerAction;
  slaEscalateToUserId?: string;
  slaWarningTriggeredAtIso?: string;
  slaBreachTriggeredAtIso?: string;
  visualExecutionId?: string;
  visualNodeId?: string;
}

export type VisualWorkflowNodeType =
  | 'start'
  | 'end'
  | 'record_room'
  | 'user_assignment'
  | 'department_assignment'
  | 'management_routing'
  | 'forward_transfer'
  | 'approval'
  | 'review_comment'
  | 'decision'
  | 'notification'
  | 'parallel'
  | 'sla_timer';

export type VisualWorkflowBranchType =
  | 'default'
  | 'yes'
  | 'no'
  | 'approved'
  | 'rejected'
  | 'resubmit'
  | 'condition'
  | 'parallel'
  | 'escalate';

export type VisualWorkflowConditionField =
  | 'documentType'
  | 'priority'
  | 'classification'
  | 'department'
  | 'approvalStatus'
  | 'direction';

export type VisualWorkflowConditionOperator = 'equals' | 'not_equals' | 'contains' | 'in';

export type VisualWorkflowNodePermission =
  | 'view'
  | 'comment'
  | 'edit'
  | 'approve'
  | 'forward'
  | 'dispatch';

export type ManagementRoutingLevel = 'DG' | 'DDG' | 'Director' | 'TeamLead';

export interface VisualWorkflowNodeConfig {
  assigneeUserId?: string;
  departmentId?: string;
  roleId?: RoleId;
  managementLevel?: ManagementRoutingLevel;
  allowReassignment?: boolean;
  requireAttachment?: boolean;
  requiredActionEn?: string;
  requiredActionAm?: string;
  slaDurationValue?: number;
  slaDurationUnit?: 'hours' | 'days' | 'business_days';
  escalationUserId?: string;
  escalationAction?: 'notify' | 'escalate' | 'delegate';
  notifyOnEnter?: boolean;
  notifyChannels?: ('in_app' | 'email')[];
  notificationTemplateEn?: string;
  classificationDefault?: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
  autoAssignRefNumber?: boolean;
  parallelMode?: 'all' | 'any';
  decisionField?: VisualWorkflowConditionField;
  decisionDescriptionEn?: string;
  permissions?: VisualWorkflowNodePermission[];
}

export interface VisualWorkflowNode {
  id: string;
  type: VisualWorkflowNodeType;
  labelEn: string;
  labelAm: string;
  descriptionEn?: string;
  descriptionAm?: string;
  x: number;
  y: number;
  groupId?: string;
  config: VisualWorkflowNodeConfig;
}

export interface VisualWorkflowEdgeCondition {
  field: VisualWorkflowConditionField;
  operator: VisualWorkflowConditionOperator;
  value: string;
}

export interface VisualWorkflowEdge {
  id: string;
  sourceId: string;
  targetId: string;
  labelEn: string;
  labelAm: string;
  branchType: VisualWorkflowBranchType;
  condition?: VisualWorkflowEdgeCondition;
}

export interface VisualWorkflowGroup {
  id: string;
  labelEn: string;
  labelAm: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tone: 'slate' | 'emerald' | 'sky' | 'amber';
}

export interface VisualWorkflowVersionSnapshot {
  version: number;
  publishedAtIso: string;
  publishedByNameEn: string;
  changeNoteEn?: string;
  nodes: VisualWorkflowNode[];
  edges: VisualWorkflowEdge[];
  groups?: VisualWorkflowGroup[];
}

export type VisualWorkflowCategory =
  | 'Incoming Correspondence'
  | 'Outgoing Correspondence'
  | 'Internal Memo'
  | 'Document Approval'
  | 'SOP Compliance'
  | 'Custom';

export interface VisualWorkflowDefinition {
  id: string;
  code: string;
  nameEn: string;
  nameAm: string;
  descriptionEn: string;
  descriptionAm: string;
  category: VisualWorkflowCategory;
  applicableDocTypes: string[];
  responsibleDepartmentIds: string[];
  responsibleRoles: RoleId[];
  status: 'Draft' | 'Published' | 'Archived';
  version: number;
  isTemplate?: boolean;
  autoTriggerOnCorrespondence?: boolean;
  autoTriggerDirection?: 'Incoming' | 'Outgoing' | 'Internal' | 'All';
  startConditionEn?: string;
  completionCriteriaEn?: string;
  mandatoryAttachments: string[];
  defaultSlaHours: number;
  reminderHoursBefore?: number;
  escalationPolicyEn?: string;
  notifyOnStart?: boolean;
  notifyOnComplete?: boolean;
  nodes: VisualWorkflowNode[];
  edges: VisualWorkflowEdge[];
  groups?: VisualWorkflowGroup[];
  versionHistory: VisualWorkflowVersionSnapshot[];
  createdByNameEn: string;
  updatedByNameEn: string;
  createdAtIso: string;
  updatedAtIso: string;
  publishedAtIso?: string;
}

export type VisualWorkflowStepOutcome =
  | 'approved'
  | 'rejected'
  | 'resubmit'
  | 'forwarded'
  | 'completed'
  | 'yes'
  | 'no'
  | 'auto';

export interface VisualWorkflowExecutionStep {
  id: string;
  nodeId: string;
  nodeType: VisualWorkflowNodeType;
  nodeLabelEn: string;
  nodeLabelAm: string;
  status: 'Active' | 'Completed' | 'Rejected' | 'Skipped' | 'Escalated';
  assignedUserId?: string;
  assignedUserNameEn?: string;
  assignedUserNameAm?: string;
  assignedDepartmentId?: string;
  assignedDepartmentNameEn?: string;
  linkedTaskId?: string;
  enteredAtIso: string;
  dueAtIso?: string;
  completedAtIso?: string;
  outcome?: VisualWorkflowStepOutcome;
  comment?: string;
  actorNameEn?: string;
}

export interface VisualWorkflowExecution {
  id: string;
  instanceRef: string;
  workflowId: string;
  workflowCode: string;
  workflowNameEn: string;
  workflowNameAm: string;
  workflowVersion: number;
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
  status: 'Running' | 'Completed' | 'Rejected' | 'Cancelled';
  currentNodeIds: string[];
  completedNodeIds: string[];
  steps: VisualWorkflowExecutionStep[];
  startedByNameEn: string;
  startedAtIso: string;
  completedAtIso?: string;
  updatedAtIso: string;
}

export interface AgendaItem {
  id: string;
  order: number;
  topicEn: string;
  topicAm: string;
  presenterEn: string;
  presenterAm: string;
  durationMinutes: number;
}

export interface ActionItem {
  id: string;
  descriptionEn: string;
  descriptionAm: string;
  ownerEn: string;
  ownerAm: string;
  dueDateIso: string;
  status: 'Open' | 'In Progress' | 'Completed';
  convertedToTaskId?: string;
  linkedSopCode?: string;
}

export type MeetingActionItem = ActionItem;

export interface ResolutionItem {
  id: string;
  code: string;
  summaryEn: string;
  summaryAm: string;
  votesFor: number;
  votesAgainst: number;
  abstentions: number;
  passed: boolean;
}

export interface CommitteeRecord {
  id: string;
  nameEn: string;
  nameAm: string;
  mandateEn: string;
  mandateAm: string;
  chairEn: string;
  chairAm: string;
  memberCount: number;
  quorumRequired: number;
}

export type Committee = CommitteeRecord;

export interface MeetingRecord {
  id: string;
  committeeId: string;
  committeeNameEn: string;
  committeeNameAm: string;
  titleEn: string;
  titleAm: string;
  scheduledAtIso: string;
  locationEn: string;
  locationAm: string;
  status: MeetingStatus;
  attendeesPresent: number;
  quorumRequired: number;
  isTemplate: boolean;
  agenda: AgendaItem[];
  minutesSummaryEn: string;
  minutesSummaryAm: string;
  resolutions: ResolutionItem[];
  actionItems: ActionItem[];
  attachedDocRefs: string[];
}

export interface EthiopianHoliday {
  id: string;
  nameEn: string;
  nameAm: string;
  ecMonth: number;
  ecDay: number;
  movable: boolean;
  category: 'Public' | 'Religious';
}

export interface FileNode {
  id: string;
  nameEn: string;
  nameAm: string;
  drive: 'My Drive' | 'Shared Drives' | 'Computers' | 'SOP Repository';
  folderPath: string;
  sizeBytes: number;
  updatedAtIso: string;
  offlineSynced: boolean;
  classification: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
  mimeType: string;
  isFolder?: boolean;
  starred?: boolean;
  shortcutToId?: string;
  shares?: DocumentShareEntry[];
  linkShare?: DocumentLinkShareConfig;
}

export type AuditActivityCategory =
  | 'Authentication'
  | 'Document Access & Modification'
  | 'Version Restoration'
  | 'Workflow Assignment & Approval'
  | 'Correspondence Forwarding'
  | 'Role & Permission Changes'
  | 'Active Directory Sync'
  | 'Administrative Operations';

export interface AuditLogEntry {
  id: string;
  timestampIso: string;
  actorNameEn: string;
  actorNameAm: string;
  actorRole: RoleId;
  organizationalUnit: string;
  module: string;
  activityCategory: AuditActivityCategory;
  action: string;
  targetType: string;
  targetRef: string;
  detailsEn: string;
  detailsAm: string;
  ipAddress: string;
  beforeState?: string;
  afterState?: string;
}

export interface RolePermissionMatrix {
  roleId: RoleId;
  labelEn: string;
  labelAm: string;
  descriptionEn: string;
  descriptionAm: string;
  isSystemRole: boolean;
  inheritsFrom?: RoleId;
  orgScope: OrgScopeLevel;
  permissions: {
    documentsRead: boolean;
    documentsWrite: boolean;
    correspondenceApprove: boolean;
    correspondenceDispatch: boolean;
    sopPublish: boolean;
    meetingsManage: boolean;
    reportsExport: boolean;
    adminConfigure: boolean;
    auditView: boolean;
    legalHoldOverride: boolean;
  };
  moduleMatrix: Record<GranularModuleKey, ModulePermissionSet>;
  abacConstraintEn: string;
  abacConstraintAm: string;
}

export type WatermarkPosition =
  | 'diagonal'
  | 'center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface ClassificationWatermarkRule {
  mandatory: boolean;
  labelOverride?: string;
}

export interface DocumentWatermarkSettings {
  enabled: boolean;
  mode: 'static' | 'dynamic' | 'bilingual';
  staticText: 'Confidential' | 'Draft' | 'Official Copy' | 'Internal Use Only' | 'Custom';
  customTextAm: string;
  customTextEn: string;
  includePlaceholders: (
    | 'UserID'
    | 'Username'
    | 'DocumentStatus'
    | 'Version'
    | 'Date'
    | 'Time'
    | 'DocumentNumber'
    | 'Department'
    | 'Organization'
  )[];
  position: WatermarkPosition;
  rotationDeg: number;
  fontSizePx: number;
  colorHex: string;
  opacity: number;
  repeatTile: boolean;
  applyPages: 'all' | 'first' | 'selected';
  selectedPagesSpec: string;
  enforceOnPreview: boolean;
  enforceOnDownload: boolean;
  enforceOnReportPdf: boolean;
  enforceOnPrint?: boolean;
  allowBypassByAdmin: boolean;
  exemptRoles: RoleId[];
  classificationPolicies: Record<
    'Public' | 'Internal' | 'Confidential' | 'Restricted',
    ClassificationWatermarkRule
  >;
}

export interface RepositorySettings {
  defaultLanguage: LanguageMode;
  docRefPrefix: string;
  defaultClassification: 'Public' | 'Internal' | 'Confidential' | 'Restricted';
  enableEthiopicCollation: boolean;
  enableAmharicNormalization: boolean;
  versioningEnabled: boolean;
  maxRetainedVersions: number;
  allowVersionRestore: boolean;
  enableQrTracking: boolean;
  enableVisualSignatures: boolean;
  enableOcr: boolean;
  ocrDefaultLanguage: 'Bilingual' | 'Amharic' | 'English';
  ocrAutoIndex: boolean;
  annotationDefaultVisibility: 'shared' | 'private';
  allowPrivateAnnotations: boolean;
  enableWebsocketSync: boolean;
}

export interface SharingPolicySettings {
  defaultLinkAccessMode: 'Restricted' | 'Ministry Domain' | 'Anyone with Link';
  defaultLinkPermission: 'Viewer' | 'Commenter' | 'Editor';
  defaultLinkExpiryDays: number;
  allowExternalLinkOnConfidential: boolean;
  allowDownloadByDefault: boolean;
  allowAdGroupSharing: boolean;
  allowOuSharing: boolean;
  auditAllShareEvents: boolean;
}

export interface PdfReportingSettings {
  headerTitleEn: string;
  headerTitleAm: string;
  footerTextEn: string;
  footerTextAm: string;
  showOrgLogo: boolean;
  showPageNumbers: boolean;
  showTimestamp: boolean;
  calendarMode: 'dual' | 'ethiopian' | 'gregorian';
  reportLanguage: LanguageMode;
  paperSize: 'A4' | 'Letter';
}

export interface CorrespondenceWorkflowSettings {
  defaultDispatchChannel: DeliveryChannel;
  requireProofOfDelivery: boolean;
  autoNumberingEnabled: boolean;
  slaWarningThresholdHours: number;
  autoEscalateOverdue: boolean;
  allowTaskDelegation: boolean;
  holidayAwareSla: boolean;
}

export interface SmtpSettings {
  host: string;
  port: number;
  security: 'TLS' | 'STARTTLS' | 'None';
  senderEmail: string;
  senderNameEn: string;
  senderNameAm: string;
  username: string;
  passwordConfigured: boolean;
  lastTestedAtIso?: string;
  lastTestStatus?: 'Connected' | 'Failed' | 'Untested';
  lastTestMessage?: string;
}

export interface SopMeetingSettings {
  requireStaffAttestation: boolean;
  sopReviewCycleMonths: number;
  allowSopExceptions: boolean;
  defaultMeetingQuorumPct: number;
  meetingCalendarDefault: 'ethiopian' | 'dual';
}

export interface StorageSettings {
  providerName: string;
  endpointUrl: string;
  quotaGb: number;
  maxFileSizeMb: number;
  allowedExtensions: string[];
  enableOfflineSync: boolean;
  fileVersioningEnabled: boolean;
  fileRetentionDays: number;
}

export interface LocalizationSettings {
  defaultInterfaceLang: LanguageMode;
  timezone: 'Africa/Addis_Ababa (UTC+3)';
  defaultCalendar: 'dual' | 'ethiopian' | 'gregorian';
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY';
  useEthiopicNumerals: boolean;
  defaultTheme: 'light' | 'dark';
}

export interface SecurityPolicySettings {
  passwordMinLength: number;
  requireSpecialChars: boolean;
  sessionTimeoutMinutes: number;
  maxLoginAttempts: number;
  enforceMfa: boolean;
  auditSettingsChanges: boolean;
}

export interface SystemSettings {
  organizationNameEn: string;
  organizationNameAm: string;
  letterRefPrefix: string;
  defaultSlaBusinessDays: number;
  defaultRetentionYears: number;
  enforceMfa: boolean;
  ssoProvider: 'OIDC / National Digital ID (Fayda)' | 'SAML 2.0 Federal Gateway';
  dataResidencyRegion: 'Addis Ababa Sovereign Cloud (et-addis-1)';
  useEthiopicNumerals: boolean;
  fiscalYearStartMonthEc: number;
  repository: RepositorySettings;
  sharing: SharingPolicySettings;
  pdfReporting: PdfReportingSettings;
  watermark: DocumentWatermarkSettings;
  correspondenceWorkflow: CorrespondenceWorkflowSettings;
  smtp: SmtpSettings;
  sopMeetings: SopMeetingSettings;
  storage: StorageSettings;
  localization: LocalizationSettings;
  security: SecurityPolicySettings;
}

export interface Announcement {
  id: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  publishedAtIso: string;
  departmentEn: string;
  departmentAm: string;
}

export type ArchiveTriggerType = 'duration' | 'lifecycle_stage';
export type ArchiveDurationUnit = 'days' | 'months' | 'years';
export type ArchiveLifecycleCondition =
  | 'signature_workflow_completed'
  | 'workflow_approved'
  | 'retention_elapsed';

export interface ArchivePolicyRule {
  id: string;
  code: string;
  nameEn: string;
  nameAm: string;
  descriptionEn?: string;
  descriptionAm?: string;
  triggerType: ArchiveTriggerType;
  durationValue?: number;
  durationUnit?: ArchiveDurationUnit;
  dateField?: 'createdAtIso' | 'updatedAtIso';
  lifecycleCondition?: ArchiveLifecycleCondition;
  appliesToCategory: 'All' | DocumentRecord['category'];
  appliesToClassification: 'All' | DocumentRecord['classification'];
  appliesToStatus: 'Active' | 'In Review' | 'Any Non-Archived';
  moveToFolderPath?: string;
  respectLegalHold: boolean;
  enabled: boolean;
  archivedCount: number;
  lastTriggeredAtIso?: string;
}

export interface DocumentFacetCriteria {
  keyword?: string;
  category?: 'All' | DocumentRecord['category'];
  classification?: 'All' | DocumentRecord['classification'];
  status?: 'All' | DocumentRecord['status'];
  department?: string;
  legalHold?: 'all' | 'only' | 'exclude';
  checkoutState?: 'all' | 'locked' | 'mine' | 'unlocked';
  contentFilter?: 'all' | 'pdf' | 'ocr';
  tag?: string;
  dateFromIso?: string;
  dateToIso?: string;
}

export interface SavedDocumentFilter {
  id: string;
  nameEn: string;
  nameAm: string;
  ownerId: string;
  ownerNameEn: string;
  isShared: boolean;
  criteria: DocumentFacetCriteria;
  createdAtIso: string;
}

export type DispositionActionType = 'Destroy' | 'Permanent Archive' | 'Transfer';
export type DispositionRequestStatus = 'Pending Approval' | 'Approved' | 'Rejected' | 'Executed';

export interface DispositionRequest {
  id: string;
  requestNumber: string;
  documentId: string;
  documentRefNumber: string;
  documentTitleEn: string;
  documentTitleAm: string;
  category: DocumentRecord['category'];
  classification: DocumentRecord['classification'];
  departmentEn: string;
  departmentAm: string;
  retentionYears: number;
  dispositionAction: DispositionActionType;
  reasonEn: string;
  reasonAm?: string;
  status: DispositionRequestStatus;
  requestedByUserId: string;
  requestedByNameEn: string;
  requestedByNameAm: string;
  requestedAtIso: string;
  reviewedByUserId?: string;
  reviewedByNameEn?: string;
  reviewedByNameAm?: string;
  reviewedAtIso?: string;
  reviewCommentEn?: string;
  executedByUserId?: string;
  executedByNameEn?: string;
  executedByNameAm?: string;
  executedAtIso?: string;
  certificateId?: string;
}

export interface DestructionCertificate {
  id: string;
  certificateNumber: string;
  dispositionRequestId: string;
  requestNumber: string;
  documentId: string;
  documentRefNumber: string;
  documentTitleEn: string;
  documentTitleAm: string;
  category: DocumentRecord['category'];
  classification: DocumentRecord['classification'];
  departmentEn: string;
  departmentAm: string;
  retentionYears: number;
  originalVersion: string;
  originalCreatedAtIso: string;
  originalChecksum: string;
  dispositionAction: DispositionActionType;
  methodEn: string;
  reasonEn: string;
  requestedByNameEn: string;
  approvedByNameEn: string;
  executedByNameEn: string;
  executedAtIso: string;
  organizationNameEn: string;
  organizationNameAm: string;
  certificateHash: string;
}

export interface DmsState {
  users: UserAccount[];
  systemGroups?: SystemGroup[];
  departments: DepartmentNode[];
  documents: DocumentRecord[];
  documentVersions: DocumentVersion[];
  savedDocumentFilters?: SavedDocumentFilter[];
  dispositionRequests?: DispositionRequest[];
  destructionCertificates?: DestructionCertificate[];
  correspondence: CorrespondenceItem[];
  sops: SopRecord[];
  sopExceptions: SopException[];
  workflows: WorkflowTask[];
  visualWorkflows?: VisualWorkflowDefinition[];
  visualWorkflowExecutions?: VisualWorkflowExecution[];
  slaTriggerRules?: SlaTriggerRule[];
  lastSlaCheckIso?: string;
  archivePolicies?: ArchivePolicyRule[];
  lastArchiveCheckIso?: string;
  committees: CommitteeRecord[];
  meetings: MeetingRecord[];
  notifications: NotificationItem[];
  emailTemplates: EmailTemplate[];
  emailLogs: EmailDeliveryLog[];
  notificationPreferences: NotificationPreference[];
  adConfig: ActiveDirectoryConfig;
  holidays: EthiopianHoliday[];
  files: FileNode[];
  auditLogs: AuditLogEntry[];
  rbacMatrix: RolePermissionMatrix[];
  settings: SystemSettings;
  announcements: Announcement[];
}
