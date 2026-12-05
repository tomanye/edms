import type { LanguageMode, MainModule, RolePermissionMatrix } from '../types/dms';

export interface BilingualLabel {
  am: string;
  en: string;
}

export const MODULE_NAV: {
  id: MainModule;
  label: BilingualLabel;
  requiredPermission?: (role: RolePermissionMatrix) => boolean;
  subItems: { id: string; label: BilingualLabel }[];
}[] = [
  {
    id: 'dashboard',
    label: { am: 'ዳሽቦርድ', en: 'Dashboard' },
    subItems: [
      { id: 'overview', label: { am: 'የሥራ ወረፋዬ', en: 'My Work Queue' } },
      { id: 'sla', label: { am: 'የSLA አፈጻጸም', en: 'SLA Overview' } },
      { id: 'activity', label: { am: 'የቅርብ ጊዜ እንቅስቃሴ', en: 'Recent Activity' } },
      { id: 'quick_actions', label: { am: 'ፈጣን እርምጃዎች', en: 'Quick Actions' } },
      { id: 'announcements', label: { am: 'ማስታወቂያዎች', en: 'Announcements' } },
      { id: 'my_sop', label: { am: 'የSOP ተገዢነቴ', en: 'My SOP Compliance' } },
    ],
  },
  {
    id: 'documents',
    label: { am: 'ሰነዶች', en: 'Document Management' },
    requiredPermission: (r) => r.moduleMatrix.documentManagement.view,
    subItems: [
      { id: 'all', label: { am: 'ሁሉም ሰነዶች', en: 'All Documents' } },
      { id: 'my', label: { am: 'የእኔ ሰነዶች', en: 'My Documents' } },
      { id: 'shared', label: { am: 'ለእኔ የተጋሩ', en: 'Shared Documents' } },
      { id: 'version_history', label: { am: 'የሰነድ እትም ታሪክ', en: 'Document Version History' } },
      { id: 'doc_audit', label: { am: 'የሰነድ ኦዲት መዝገብ', en: 'Document Audit Trail' } },
      { id: 'starred', label: { am: 'ኮከብ የተደረገባቸው', en: 'Starred' } },
      { id: 'templates', label: { am: 'ቅጾች', en: 'Templates' } },
      { id: 'sop_linked', label: { am: 'ከSOP ጋር የተገናኙ', en: 'SOP-Linked Documents' } },
      { id: 'trash', label: { am: 'መጣያ', en: 'Trash' } },
    ],
  },
  {
    id: 'correspondence',
    label: { am: 'ደብዳቤዎች እና መልዕክቶች', en: 'Correspondence' },
    requiredPermission: (r) => r.moduleMatrix.correspondence.view,
    subItems: [
      { id: 'inbox_incoming', label: { am: 'ገቢ ደብዳቤዎች', en: 'Incoming Correspondence' } },
      { id: 'inbox_outgoing', label: { am: 'ወጪ ደብዳቤዎች', en: 'Outgoing Correspondence' } },
      { id: 'inbox_internal', label: { am: 'ውስጣዊ ደብዳቤዎች', en: 'Internal Correspondence' } },
      { id: 'my_tasks', label: { am: 'ተግባራቶቼ', en: 'My Tasks' } },
      { id: 'pending_ack', label: { am: 'መረጋገጫ የሚጠብቁ', en: 'Pending Acknowledgements' } },
      { id: 'drafts', label: { am: 'ረቂቆች', en: 'Drafts' } },
      { id: 'dispatched', label: { am: 'የተላኩ', en: 'Sent/Dispatched' } },
      { id: 'closed', label: { am: 'የተዘጉ / የተመዘገቡ', en: 'Closed/Archived' } },
      { id: 'templates', label: { am: 'የደብዳቤ ቅጾች', en: 'Templates' } },
      { id: 'tracking', label: { am: 'የመድረስ ክትትል', en: 'Delivery Tracking' } },
      { id: 'channels', label: { am: 'የማድረሻ መንገዶች', en: 'Delivery Channels' } },
      { id: 'pod', label: { am: 'የመድረስ ማረጋገጫ', en: 'Proof of Delivery' } },
    ],
  },
  {
    id: 'workflows',
    label: { am: 'የሥራ ፍሰቶች እና ማጽደቆች', en: 'Workflow Management' },
    requiredPermission: (r) => r.moduleMatrix.workflowManagement.view,
    subItems: [
      { id: 'designer', label: { am: 'የሥራ ፍሰት ንድፍ (Designer)', en: 'Visual Workflow Designer' } },
      { id: 'executions', label: { am: 'ቀጥታ የፍሰት አፈጻጸም', en: 'Live Executions' } },
      { id: 'pending', label: { am: 'ተግባራቶቼ / ማጽደቆች', en: 'Pending Approvals' } },
      { id: 'submitted', label: { am: 'የተመደቡ ተግባራት', en: 'Assigned Tasks' } },
      { id: 'delegated', label: { am: 'ውክልና የተሰጣቸው', en: 'Delegated' } },
      { id: 'escalations', label: { am: 'ወደ ላይ የወጡ (Escalations)', en: 'Escalations' } },
      { id: 'history', label: { am: 'የፍሰት ታሪክ', en: 'Workflow History' } },
      { id: 'sop_triggered', label: { am: 'በSOP የተቀሰቀሱ', en: 'SOP-Triggered Workflows' } },
      { id: 'routing', label: { am: 'የተግባር ማዞሪያ ደንቦች', en: 'Task Routing Rules' } },
    ],
  },
  {
    id: 'notifications',
    label: { am: 'ማሳወቂያዎች', en: 'Notifications' },
    subItems: [
      { id: 'center', label: { am: 'የማሳወቂያ ማዕከል', en: 'Notification Center' } },
      { id: 'email_logs', label: { am: 'የኢሜይል ማሳወቂያ መዝገብ', en: 'Email Notification Logs' } },
      { id: 'templates', label: { am: 'የማሳወቂያ ቅጾች', en: 'Notification Templates' } },
      { id: 'settings', label: { am: 'የማሳወቂያ ቅንብሮች', en: 'Notification Settings' } },
    ],
  },
  {
    id: 'sop',
    label: { am: 'የSOP አስተዳደር', en: 'SOP Management' },
    subItems: [
      { id: 'library', label: { am: 'የSOP ቤተ-መጽሐፍት', en: 'SOP Library' } },
      { id: 'assigned', label: { am: 'የተመደቡልኝ SOPዎች', en: 'My Assigned SOPs' } },
      { id: 'templates', label: { am: 'የSOP ቅጾች', en: 'SOP Templates' } },
      { id: 'versions', label: { am: 'የSOP እትሞች', en: 'SOP Versions' } },
      { id: 'compliance', label: { am: 'የSOP ተገዢነት መከታተያ', en: 'SOP Compliance Tracker' } },
      { id: 'exceptions', label: { am: 'የSOP ልዩ ፈቃዶች', en: 'SOP Exceptions' } },
    ],
  },
  {
    id: 'meetings',
    label: { am: 'ስብሰባዎች እና ኮሚቴዎች', en: 'Meetings & Committees' },
    subItems: [
      { id: 'my_meetings', label: { am: 'ስብሰባዎቼ', en: 'My Meetings' } },
      { id: 'calendar', label: { am: 'የኢትዮጵያ ቀን መቁጠሪያ', en: 'Calendar' } },
      { id: 'agendas', label: { am: 'አጀንዳዎች', en: 'Agendas' } },
      { id: 'minutes', label: { am: 'ቃለ ጉባኤ እና እርምጃዎች', en: 'Minutes & Actions' } },
      { id: 'committees', label: { am: 'ኮሚቴዎች (መዝገብ እና ምልዓተ ጉባኤ)', en: 'Committees' } },
      { id: 'templates', label: { am: 'የስብሰባ ቅጾች', en: 'Meeting Templates' } },
    ],
  },
  {
    id: 'reports',
    label: { am: 'ሪፖርቶች እና ትንተና', en: 'Reports & Analytics' },
    requiredPermission: (r) => r.moduleMatrix.reportsAndAnalytics.view,
    subItems: [
      { id: 'correspondence', label: { am: 'የደብዳቤ ሪፖርት', en: 'Correspondence' } },
      { id: 'sla', label: { am: 'የSLA ሪፖርት', en: 'SLA' } },
      { id: 'productivity', label: { am: 'የክፍል ምርታማነት', en: 'Department Productivity' } },
      { id: 'audit', label: { am: 'የኦዲት መዝገብ', en: 'Audit Logs' } },
      { id: 'sop_compliance', label: { am: 'የSOP ተገዢነት', en: 'SOP Compliance' } },
    ],
  },
  {
    id: 'files',
    label: { am: 'የፋይል አስተዳዳሪ', en: 'File Manager' },
    subItems: [
      { id: 'my_drive', label: { am: 'የእኔ ድራይቭ', en: 'My Drive' } },
      { id: 'shared_drives', label: { am: 'የጋራ ድራይቮች', en: 'Shared Drives' } },
      { id: 'computers', label: { am: 'ኮምፒውተሮች', en: 'Computers' } },
      { id: 'offline', label: { am: 'ከመስመር ውጭ / ማመሳሰል', en: 'Offline/Sync' } },
      { id: 'sop_repo', label: { am: 'የSOP ማከማቻ', en: 'SOP Repository' } },
    ],
  },
  {
    id: 'profile',
    label: { am: 'የእኔ መገለጫ', en: 'My Profile' },
    subItems: [
      { id: 'overview', label: { am: 'የግል መረጃ', en: 'Profile Details' } },
      { id: 'signature', label: { am: 'ዲጂታል ፊርማ', en: 'Digital Signature' } },
      { id: 'security', label: { am: 'ደህንነት እና ፈቃዶች', en: 'Security & Permissions' } },
      { id: 'activity', label: { am: 'የቅርብ ጊዜ እንቅስቃሴ', en: 'My Activity' } },
    ],
  },
  {
    id: 'admin',
    label: { am: 'የኢንተርፕራይዝ አስተዳደር', en: 'Enterprise Administration' },
    requiredPermission: (r) =>
      r.moduleMatrix.userManagement.view ||
      r.moduleMatrix.systemAdministration.view ||
      r.permissions.auditView,
    subItems: [
      { id: 'user_directory', label: { am: 'የተጠቃሚዎች ማውጫ', en: 'User Directory' } },
      { id: 'ad_integration', label: { am: 'የActive Directory ውህደት', en: 'Active Directory Integration' } },
      { id: 'user_sync', label: { am: 'የተጠቃሚ ማመሳሰል', en: 'User Synchronization' } },
      { id: 'users_roles', label: { am: 'ሚናዎች እና ፈቃዶች', en: 'Roles & Permissions' } },
      { id: 'org_access', label: { am: 'ተቋማዊ መዳረሻ ቁጥጥር', en: 'Organizational Access Control' } },
      { id: 'audit_monitoring', label: { am: 'የኦዲት እና እንቅስቃሴ ክትትል', en: 'Audit & Activity Monitoring' } },
      { id: 'departments', label: { am: 'መዋቅር እና ክፍሎች', en: 'Departments/Org Structure' } },
      { id: 'sla_policies', label: { am: 'የSLA ፖሊሲዎች እና በዓላት', en: 'SLA Policies' } },
      { id: 'archive_policies', label: { am: 'ራስ-ሰር የማህደር ፖሊሲዎች', en: 'Archive Policy Engine' } },
      { id: 'disposition', label: { am: 'የሰነድ ማስወገድ እና ሰርተፊኬት', en: 'Records Disposition' } },
      { id: 'system', label: { am: 'የስርዓት ቅንብሮች', en: 'System Settings' } },
    ],
  },
];

export const UI_STRINGS = {
  brandTitle: { am: 'መሶብ የሰነድ አስተዳደር', en: 'MesobDMS' },
  searchPlaceholder: {
    am: 'በአማርኛ ወይም በእንግሊዝኛ ይፈልጉ (ለምሳሌ፡ ሀገር / ሐገር / selam)...',
    en: 'Search Amharic (homophone-normalized) or English...',
  },
  newCorrespondence: { am: 'አዲስ ደብዳቤ', en: 'New Correspondence' },
  newDocument: { am: 'አዲስ ሰነድ', en: 'New Document' },
  newMeeting: { am: 'አዲስ ስብሰባ', en: 'Schedule Meeting' },
  newSop: { am: 'አዲስ SOP', en: 'Create SOP' },
  fiscalYear: { am: 'የበጀት ዓመት', en: 'Ethiopian Fiscal Year' },
  quarter: { am: 'ሩብ ዓመት', en: 'Quarter' },
  eatTime: { am: 'የምስራቅ አፍሪካ ሰዓት (EAT)', en: 'East Africa Time (UTC+3)' },
  ethiopicNumerals: { am: 'የግዕዝ ቁጥሮች (፩፪፫)', en: 'Ethiopic Numerals (፩፪፫)' },
  arabicNumerals: { am: 'መደበኛ ቁጥሮች (123)', en: 'Arabic Numerals (123)' },
  translitMode: { am: 'የላቲን → ግዕዝ መጻፊያ', en: 'Latin → Ge’ez Transliteration' },
  approve: { am: 'አጽድቅ', en: 'Approve' },
  reject: { am: 'ውድቅ አድርግ', en: 'Reject' },
  delegate: { am: 'ውክልና ስጥ', en: 'Delegate' },
  escalate: { am: 'ወደ ላይ አሳድግ', en: 'Escalate' },
  dispatch: { am: 'ላክ', en: 'Dispatch' },
  acknowledge: { am: 'መድረሱን አረጋግጥ', en: 'Acknowledge Receipt' },
  closeArchive: { am: 'ዝጋ እና መዝግብ', en: 'Close & Archive' },
  exportCsv: { am: 'CSV አውርድ', en: 'Export CSV' },
  exportDoc: { am: 'Word (.doc) አውርድ', en: 'Export DOCX/HTML' },
  printPdf: { am: 'PDF / አትም', en: 'Print / PDF' },
  noResults: { am: 'ምንም ውጤት አልተገኘም', en: 'No matching records found' },
  roleSimulator: { am: 'ንቁ ሚና (RBAC)', en: 'Active Role (RBAC)' },
  legalHold: { am: 'ሕጋዊ እገዳ (Legal Hold)', en: 'Legal Hold' },
  daysRemaining: { am: 'የቀሩ የሥራ ቀናት', en: 'Business Days Left' },
  overdue: { am: 'ጊዜው አልፏል', en: 'Overdue' },
} as const;

export function pickText(am: string, en: string, lang: LanguageMode): string {
  if (lang === 'am') return am;
  if (lang === 'en') return en;
  return `${am} · ${en}`;
}

export function tLabel(pair: BilingualLabel, lang: LanguageMode): string {
  return pickText(pair.am, pair.en, lang);
}
