import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  Plus,
  Trash2,
  Building2,
  FileText,
  Share2,
  ShieldCheck,
  Mail,
  Workflow,
  ClipboardCheck,
  HardDrive,
  Globe,
  Lock,
  Users,
  Network,
  RefreshCw,
  KeyRound,
  Activity,
  Search,
  Pencil,
  Check,
  Award,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { ETHIOPIAN_MONTHS_AM, ETHIOPIAN_MONTHS_EN } from '../lib/ethiopianCalendar';
import { pickText } from '../lib/i18n';
import { UserDirectoryView } from './admin/UserDirectoryView';
import { ActiveDirectoryView } from './admin/ActiveDirectoryView';
import { RolesMatrixView } from './admin/RolesMatrixView';
import { AuditMonitorView } from './admin/AuditMonitorView';
import { EnterpriseSettingsView, type SettingsSectionKey } from './admin/EnterpriseSettingsView';
import { ArchivePoliciesView, type ArchiveEvaluationSummary } from './admin/ArchivePoliciesView';
import { RecordsDispositionView } from './admin/RecordsDispositionView';
import type {
  ActiveDirectoryConfig,
  ArchivePolicyRule,
  DepartmentNode,
  DispositionActionType,
  DmsState,
  EthiopianHoliday,
  GranularModuleKey,
  LanguageMode,
  MainModule,
  ModulePermissionSet,
  OrgScopeLevel,
  RolePermissionMatrix,
  SystemSettings,
  UserAccount,
} from '../types/dms';

type AdminTabId =
  | SettingsSectionKey
  | 'user_directory'
  | 'ad_integration'
  | 'user_sync'
  | 'users_roles'
  | 'org_access'
  | 'audit_monitoring'
  | 'departments'
  | 'sla_policies'
  | 'archive_policies'
  | 'disposition';

interface AdminModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  activeUser: UserAccount;
  onNavigate?: (mod: MainModule, sub: string) => void;
  onAddHoliday: (payload: Omit<EthiopianHoliday, 'id'>) => Promise<void>;
  onUpdateHoliday: (id: string, patch: Partial<EthiopianHoliday>) => Promise<void>;
  onDeleteHoliday: (id: string) => Promise<void>;
  onCreateDepartment: (payload: Partial<DepartmentNode>) => Promise<void>;
  onUpdateDepartment: (id: string, patch: Partial<DepartmentNode>) => Promise<void>;
  onDeleteDepartment: (id: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<SystemSettings> & { smtpPassword?: string; section?: string }) => Promise<void>;
  onResetSettings: (section: string) => Promise<void>;
  onTestSmtp: (payload: { host: string; port: number; senderEmail: string }) => Promise<void>;
  onImportSettings: (config: Record<string, unknown>) => Promise<void>;
  onSyncUiPreferences?: (nextLang: LanguageMode, nextTheme: 'light' | 'dark') => void;
  onCreateUser: (payload: Partial<UserAccount>) => Promise<void>;
  onUpdateUser: (id: string, patch: Partial<UserAccount>) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onUpdateAdConfig: (patch: Partial<ActiveDirectoryConfig>) => Promise<void>;
  onTriggerAdSync: () => Promise<void>;
  onAddAdMapping: (payload: { adGroupCn: string; roleId: string; organizationalUnit: string }) => Promise<void>;
  onUpdateAdMapping: (
    id: string,
    patch: { adGroupCn?: string; roleId?: string; organizationalUnit?: string }
  ) => Promise<void>;
  onDeleteAdMapping: (id: string) => Promise<void>;
  onCreateRole: (payload: {
    labelEn: string;
    labelAm: string;
    descriptionEn: string;
    inheritsFrom?: string;
    orgScope: OrgScopeLevel;
  }) => Promise<void>;
  onUpdateRoleMatrix: (
    roleId: string,
    payload: {
      moduleKey?: GranularModuleKey;
      actionKey?: keyof ModulePermissionSet;
      value?: boolean;
      orgScope?: OrgScopeLevel;
      labelEn?: string;
      labelAm?: string;
      descriptionEn?: string;
    }
  ) => Promise<void>;
  onDeleteRole: (roleId: string) => Promise<void>;
  onCreateArchivePolicy: (payload: Partial<ArchivePolicyRule>) => Promise<void>;
  onUpdateArchivePolicy: (id: string, patch: Partial<ArchivePolicyRule>) => Promise<void>;
  onDeleteArchivePolicy: (id: string) => Promise<void>;
  onEvaluateArchivePolicies: (dryRun: boolean) => Promise<ArchiveEvaluationSummary>;
  onCreateDispositionRequest: (payload: {
    documentId: string;
    dispositionAction: DispositionActionType;
    reasonEn: string;
  }) => Promise<void>;
  onReviewDispositionRequest: (
    id: string,
    payload: { decision: 'approve' | 'reject'; commentEn?: string }
  ) => Promise<void>;
  onExecuteDispositionRequest: (id: string, payload?: { methodEn?: string }) => Promise<void>;
}

const ADMIN_TABS: {
  id: AdminTabId;
  group: 'policies' | 'identity';
  icon: React.FC<{ className?: string }>;
  labelAm: string;
  labelEn: string;
  keywords: string;
}[] = [
  {
    id: 'repository',
    group: 'policies',
    icon: FileText,
    labelAm: 'ሰነድ እና ማከማቻ',
    labelEn: 'Documents & Repository',
    keywords: 'document versioning ocr qr signature retention legal hold collation ethiopic numbering prefix',
  },
  {
    id: 'sharing',
    group: 'policies',
    icon: Share2,
    labelAm: 'ማጋራት እና ትብብር',
    labelEn: 'Sharing & Collaboration',
    keywords: 'share link expiration viewer commenter editor owner domain external annotations websocket',
  },
  {
    id: 'pdf_watermark',
    group: 'policies',
    icon: ShieldCheck,
    labelAm: 'PDF ሪፖርት እና ዋተርማርክ',
    labelEn: 'PDF Export & Watermarking',
    keywords: 'watermark confidential draft dynamic user timestamp opacity rotation classification report pdf header footer',
  },
  {
    id: 'corr_workflow',
    group: 'policies',
    icon: Workflow,
    labelAm: 'ደብዳቤ እና የሥራ ፍሰት',
    labelEn: 'Correspondence & Workflows',
    keywords: 'letter dispatch channel proof of delivery sla escalation delegation holiday',
  },
  {
    id: 'notifications_smtp',
    group: 'policies',
    icon: Mail,
    labelAm: 'SMTP ኢሜይል እና ማሳወቂያ',
    labelEn: 'Notifications & SMTP Gateway',
    keywords: 'smtp email host port tls starttls sender test connection template alerts',
  },
  {
    id: 'sop_meetings',
    group: 'policies',
    icon: ClipboardCheck,
    labelAm: 'SOP እና ስብሰባዎች',
    labelEn: 'SOP & Meeting Governance',
    keywords: 'sop attestation review cycle quorum committee meeting calendar',
  },
  {
    id: 'storage',
    group: 'policies',
    icon: HardDrive,
    labelAm: 'የፋይል ማከማቻ እና ኮታ',
    labelEn: 'File Manager & Storage',
    keywords: 'storage quota mb gb file size extension pdf docx offline sync provider endpoint',
  },
  {
    id: 'localization',
    group: 'policies',
    icon: Globe,
    labelAm: 'ቋንቋ፣ ቀን እና ክልል',
    labelEn: 'Localization & Regional',
    keywords: 'amharic english bilingual ethiopian calendar numerals theme timezone utc+3 fiscal year organization',
  },
  {
    id: 'security',
    group: 'policies',
    icon: Lock,
    labelAm: 'ደህንነት እና መጠባበቂያ',
    labelEn: 'Security & Config Backup',
    keywords: 'security mfa password session timeout sso fayda export import json reset defaults',
  },
  {
    id: 'user_directory',
    group: 'identity',
    icon: Users,
    labelAm: 'የተጠቃሚዎች ማውጫ',
    labelEn: 'User Directory',
    keywords: 'users directory staff clearance accounts',
  },
  {
    id: 'ad_integration',
    group: 'identity',
    icon: Network,
    labelAm: 'Active Directory ውህደት',
    labelEn: 'Active Directory Integration',
    keywords: 'ad ldap domain ou group mappings',
  },
  {
    id: 'user_sync',
    group: 'identity',
    icon: RefreshCw,
    labelAm: 'የተጠቃሚ ማመሳሰል',
    labelEn: 'User Synchronization',
    keywords: 'sync history errors schedule',
  },
  {
    id: 'users_roles',
    group: 'identity',
    icon: KeyRound,
    labelAm: 'ሚናዎች እና ፈቃዶች',
    labelEn: 'Roles & Permissions',
    keywords: 'rbac permissions matrix custom role',
  },
  {
    id: 'org_access',
    group: 'identity',
    icon: Building2,
    labelAm: 'ተቋማዊ መዳረሻ',
    labelEn: 'Org Access Control',
    keywords: 'scope directorate department abac',
  },
  {
    id: 'audit_monitoring',
    group: 'identity',
    icon: Activity,
    labelAm: 'የኦዲት ክትትል',
    labelEn: 'Audit & Activity Monitoring',
    keywords: 'audit logs events security trail',
  },
  {
    id: 'departments',
    group: 'identity',
    icon: Building2,
    labelAm: 'መዋቅር እና ክፍሎች',
    labelEn: 'Departments Structure',
    keywords: 'departments org chart head staff',
  },
  {
    id: 'sla_policies',
    group: 'identity',
    icon: Calendar,
    labelAm: 'የSLA በዓላት',
    labelEn: 'Ethiopian Holidays & SLA',
    keywords: 'holidays sla calendar ethiopian public',
  },
  {
    id: 'archive_policies',
    group: 'policies',
    icon: Archive,
    labelAm: 'ራስ-ሰር የማህደር ፖሊሲዎች',
    labelEn: 'Archive Policy Engine',
    keywords: 'archive retention automation lifecycle policy rules duration',
  },
  {
    id: 'disposition',
    group: 'policies',
    icon: Award,
    labelAm: 'የሰነድ ማስወገድ እና ሰርተፊኬት',
    labelEn: 'Records Disposition',
    keywords: 'disposition destroy purge certificate destruction retention dual control legal hold',
  },
];

const SETTINGS_SECTION_SET = new Set<string>([
  'repository',
  'sharing',
  'pdf_watermark',
  'corr_workflow',
  'notifications_smtp',
  'sop_meetings',
  'storage',
  'localization',
  'security',
]);

export const AdminModule: React.FC<AdminModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  activeUser,
  onNavigate,
  onAddHoliday,
  onUpdateHoliday,
  onDeleteHoliday,
  onCreateDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onUpdateSettings,
  onResetSettings,
  onTestSmtp,
  onImportSettings,
  onSyncUiPreferences,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onUpdateAdConfig,
  onTriggerAdSync,
  onAddAdMapping,
  onUpdateAdMapping,
  onDeleteAdMapping,
  onCreateRole,
  onUpdateRoleMatrix,
  onDeleteRole,
  onCreateArchivePolicy,
  onUpdateArchivePolicy,
  onDeleteArchivePolicy,
  onEvaluateArchivePolicies,
  onCreateDispositionRequest,
  onReviewDispositionRequest,
  onExecuteDispositionRequest,
}) => {
  const resolveTabFromSubItem = (sub: string): AdminTabId => {
    if (sub === 'system' || sub === 'integrations' || sub === 'retention' || sub === 'numbering') {
      return 'repository';
    }
    if (ADMIN_TABS.some((t) => t.id === sub)) {
      return sub as AdminTabId;
    }
    return 'user_directory';
  };

  const [activeTab, setActiveTab] = useState<AdminTabId>(() => resolveTabFromSubItem(subItem));
  const [settingsSearch, setSettingsSearch] = useState('');
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);

  // Holiday form & edit state
  const [holNameAm, setHolNameAm] = useState('');
  const [holNameEn, setHolNameEn] = useState('');
  const [holMonth, setHolMonth] = useState(1);
  const [holDay, setHolDay] = useState(1);
  const [holCategory, setHolCategory] = useState<'Public' | 'Religious'>('Public');
  const [editingHolId, setEditingHolId] = useState<string | null>(null);
  const [editHolAm, setEditHolAm] = useState('');
  const [editHolEn, setEditHolEn] = useState('');
  const [editHolMonth, setEditHolMonth] = useState(1);
  const [editHolDay, setEditHolDay] = useState(1);
  const [editHolCat, setEditHolCat] = useState<'Public' | 'Religious'>('Public');

  // Department CRUD state
  const [deptFormOpen, setDeptFormOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentNode | null>(null);
  const [deptCode, setDeptCode] = useState('');
  const [deptNameEn, setDeptNameEn] = useState('');
  const [deptNameAm, setDeptNameAm] = useState('');
  const [deptHeadEn, setDeptHeadEn] = useState('');
  const [deptHeadAm, setDeptHeadAm] = useState('');
  const [deptOu, setDeptOu] = useState('');
  const [deptStaffCount, setDeptStaffCount] = useState(10);

  // Confirmation target
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'department' | 'holiday';
    id: string;
    labelAm: string;
    labelEn: string;
  } | null>(null);

  const canManageOrg =
    rolePerms.roleId === 'super_admin' ||
    rolePerms.moduleMatrix.userManagement.manage ||
    rolePerms.moduleMatrix.systemAdministration.manage;

  useEffect(() => {
    setActiveTab(resolveTabFromSubItem(subItem));
  }, [subItem]);

  const canConfigure = Boolean(
    rolePerms.roleId === 'super_admin' ||
      rolePerms.permissions.adminConfigure ||
      rolePerms.moduleMatrix.systemAdministration.manage
  );

  const filteredTabs = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    if (!q) return ADMIN_TABS;
    return ADMIN_TABS.filter(
      (t) =>
        t.labelEn.toLowerCase().includes(q) ||
        t.labelAm.includes(q) ||
        t.keywords.toLowerCase().includes(q)
    );
  }, [settingsSearch]);

  const policyTabs = filteredTabs.filter((t) => t.group === 'policies');
  const identityTabs = filteredTabs.filter((t) => t.group === 'identity');

  return (
    <div className="space-y-4">
      {/* Unified Enterprise Settings Center Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
            {pickText(
              'የኢንተርፕራይዝ ቅንብሮች እና አስተዳደር ማዕከል',
              'Enterprise Settings & Administration Center',
              lang
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {pickText(state.settings.organizationNameAm, state.settings.organizationNameEn, lang)} ·{' '}
            <span className="font-mono-tabular">{state.settings.dataResidencyRegion}</span>
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            placeholder={pickText(
              'ቅንብሮችን ይፈልጉ (ዋተርማርክ፣ SMTP፣ ኮታ)...',
              'Search settings (watermark, SMTP, storage, RBAC)...',
              lang
            )}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
          />
        </div>
      </div>

      {/* Left Vertical Tab Navigation + Right Config Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-4">
          {policyTabs.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {pickText('የስርዓት እና ፖሊሲ ቅንብሮች', 'Platform & Policy Settings', lang)}
              </div>
              {policyTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs text-left transition-colors ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate ethiopic-text">{pickText(tab.labelAm, tab.labelEn, lang)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {identityTabs.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {pickText('ማንነት፣ ሚና እና ኦዲት', 'Identity, Access & Audit', lang)}
              </div>
              {identityTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs text-left transition-colors ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate ethiopic-text">{pickText(tab.labelAm, tab.labelEn, lang)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredTabs.length === 0 && (
            <div className="p-3 text-xs text-slate-500 text-center">
              {pickText('ተዛማጅ ቅንብር አልተገኘም', 'No matching settings section.', lang)}
            </div>
          )}
        </aside>

        <div className="lg:col-span-9 min-w-0">
          {SETTINGS_SECTION_SET.has(activeTab) && (
            <EnterpriseSettingsView
              section={activeTab as SettingsSectionKey}
              state={state}
              activeUser={activeUser}
              lang={lang}
              canConfigure={canConfigure}
              onSaveSettings={onUpdateSettings}
              onResetSettings={onResetSettings}
              onTestSmtp={onTestSmtp}
              onImportSettings={onImportSettings}
              onNavigate={onNavigate}
              onSyncUiPreferences={onSyncUiPreferences}
            />
          )}

          {activeTab === 'user_directory' && (
            <UserDirectoryView
              state={state}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
              rolePerms={rolePerms}
              activeUserId={activeUser.id}
              onCreateUser={onCreateUser}
              onUpdateUser={onUpdateUser}
              onDeleteUser={onDeleteUser}
            />
          )}

          {(activeTab === 'ad_integration' || activeTab === 'user_sync') && (
            <ActiveDirectoryView
              state={state}
              mode={activeTab === 'ad_integration' ? 'integration' : 'sync'}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
              rolePerms={rolePerms}
              onUpdateAdConfig={onUpdateAdConfig}
              onTriggerAdSync={onTriggerAdSync}
              onAddAdMapping={onAddAdMapping}
              onUpdateAdMapping={onUpdateAdMapping}
              onDeleteAdMapping={onDeleteAdMapping}
            />
          )}

          {(activeTab === 'users_roles' || activeTab === 'org_access') && (
            <RolesMatrixView
              state={state}
              mode={activeTab === 'org_access' ? 'org_access' : 'roles'}
              lang={lang}
              rolePerms={rolePerms}
              onCreateRole={onCreateRole}
              onUpdateRoleMatrix={onUpdateRoleMatrix}
              onDeleteRole={onDeleteRole}
            />
          )}

          {activeTab === 'audit_monitoring' && (
            <AuditMonitorView
              state={state}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
            />
          )}

          {activeTab === 'departments' && (
            <div className="space-y-4">
              <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pickText('ተቋማዊ መዋቅር እና የሥራ ክፍሎች', 'Organizational Units & Departments', lang)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {state.departments.length} {pickText('ክፍሎች ተመዝግበዋል', 'departments registered', lang)}
                  </p>
                </div>
                {canManageOrg && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDept(null);
                      setDeptCode(`DEPT-${state.departments.length + 1}`);
                      setDeptNameEn('');
                      setDeptNameAm('');
                      setDeptHeadEn(activeUser.nameEn);
                      setDeptHeadAm(activeUser.nameAm);
                      setDeptOu('');
                      setDeptStaffCount(10);
                      setDeptFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{pickText('አዲስ ክፍል ፍጠር', 'Add Department', lang)}</span>
                  </button>
                )}
              </div>

              {deptFormOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!deptNameEn.trim() && !deptNameAm.trim()) {
                      setFeedback({
                        type: 'error',
                        text: pickText('የክፍል ስም ያስፈልጋል።', 'Department name is required.', lang),
                      });
                      return;
                    }
                    const payload: Partial<DepartmentNode> = {
                      code: deptCode.trim().toUpperCase(),
                      nameEn: (deptNameEn || deptNameAm).trim(),
                      nameAm: (deptNameAm || deptNameEn).trim(),
                      headNameEn: (deptHeadEn || activeUser.nameEn).trim(),
                      headNameAm: (deptHeadAm || deptHeadEn || activeUser.nameAm).trim(),
                      organizationalUnit:
                        deptOu.trim() || `OU=${deptCode.trim().toUpperCase()},OU=MIDG,DC=midg,DC=gov,DC=et`,
                      staffCount: Math.max(0, Number(deptStaffCount) || 0),
                    };
                    try {
                      if (editingDept) {
                        await onUpdateDepartment(editingDept.id, payload);
                        setFeedback({ type: 'success', text: pickText('ክፍሉ ተዘምኗል።', 'Department updated.', lang) });
                      } else {
                        await onCreateDepartment(payload);
                        setFeedback({ type: 'success', text: pickText('አዲስ ክፍል ተፈጥሯል።', 'Department created.', lang) });
                      }
                      setDeptFormOpen(false);
                      setEditingDept(null);
                    } catch (err) {
                      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save department.' });
                    }
                  }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {editingDept
                        ? pickText('ክፍል አርትዕ', `Edit Department · ${editingDept.code}`, lang)
                        : pickText('አዲስ ክፍል መመዝገቢያ', 'Create Organizational Department', lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDeptFormOpen(false);
                        setEditingDept(null);
                      }}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={deptCode}
                      onChange={(e) => setDeptCode(e.target.value)}
                      placeholder="Code (e.g. LEGAL)"
                      className="px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <input
                      type="text"
                      value={deptNameEn}
                      onChange={(e) => setDeptNameEn(e.target.value)}
                      placeholder="Department Name (English)"
                      className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <input
                      type="text"
                      value={deptNameAm}
                      onChange={(e) => setDeptNameAm(e.target.value)}
                      placeholder="የክፍል ስም (አማርኛ)"
                      className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <input
                      type="text"
                      value={deptHeadEn}
                      onChange={(e) => setDeptHeadEn(e.target.value)}
                      placeholder="Department Head (English)"
                      className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <input
                      type="text"
                      value={deptHeadAm}
                      onChange={(e) => setDeptHeadAm(e.target.value)}
                      placeholder="የክፍል ኃላፊ (አማርኛ)"
                      className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <input
                      type="number"
                      min={0}
                      value={deptStaffCount}
                      onChange={(e) => setDeptStaffCount(Number(e.target.value))}
                      placeholder="Staff Count"
                      className="px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <input
                    type="text"
                    value={deptOu}
                    onChange={(e) => setDeptOu(e.target.value)}
                    placeholder="Active Directory OU (optional, auto-generated if empty)"
                    className="w-full px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDeptFormOpen(false);
                        setEditingDept(null);
                      }}
                      className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md"
                    >
                      {pickText('ተው', 'Cancel', lang)}
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
                    >
                      {editingDept
                        ? pickText('ለውጦችን አስቀምጥ', 'Save Changes', lang)
                        : pickText('ክፍል ፍጠር', 'Create Department', lang)}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {state.departments.map((d) => (
                  <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Building2 className="w-5 h-5 text-emerald-800 dark:text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                          {d.code} · {pickText(d.nameAm, d.nameEn, lang)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {pickText('ኃላፊ፡ ', 'Head: ', lang)} {pickText(d.headNameAm, d.headNameEn, lang)}
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span className="font-mono-tabular">{d.organizationalUnit}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                        {d.staffCount} {pickText('ሠራተኞች', 'Staff', lang)}
                      </span>
                      {canManageOrg && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDept(d);
                              setDeptCode(d.code);
                              setDeptNameEn(d.nameEn);
                              setDeptNameAm(d.nameAm);
                              setDeptHeadEn(d.headNameEn);
                              setDeptHeadAm(d.headNameAm);
                              setDeptOu(d.organizationalUnit);
                              setDeptStaffCount(d.staffCount);
                              setDeptFormOpen(true);
                            }}
                            title={pickText('አርትዕ', 'Edit department', lang)}
                            className="p-1.5 text-slate-400 hover:text-emerald-700"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'department',
                                id: d.id,
                                labelAm: d.nameAm,
                                labelEn: d.nameEn,
                              })
                            }
                            title={pickText('ሰርዝ', 'Delete department', lang)}
                            className="p-1.5 text-slate-400 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'archive_policies' && (
            <ArchivePoliciesView
              policies={state.archivePolicies || []}
              lastCheckIso={state.lastArchiveCheckIso}
              totalDocuments={state.documents.filter((d) => d.status !== 'Trashed').length}
              archivedDocuments={state.documents.filter((d) => d.status === 'Archived').length}
              legalHoldDocuments={state.documents.filter((d) => d.legalHold && d.status !== 'Trashed').length}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
              canManage={
                activeUser.roleId === 'super_admin' ||
                rolePerms.moduleMatrix.systemAdministration.edit ||
                rolePerms.moduleMatrix.systemAdministration.manage
              }
              onCreatePolicy={onCreateArchivePolicy}
              onUpdatePolicy={onUpdateArchivePolicy}
              onDeletePolicy={onDeleteArchivePolicy}
              onEvaluatePolicies={onEvaluateArchivePolicies}
            />
          )}

          {activeTab === 'disposition' && (
            <RecordsDispositionView
              documents={state.documents}
              requests={state.dispositionRequests || []}
              certificates={state.destructionCertificates || []}
              activeUser={activeUser}
              canNominate={Boolean(
                activeUser.roleId === 'super_admin' ||
                  activeUser.roleId === 'director_general' ||
                  rolePerms.moduleMatrix.documentManagement.delete ||
                  rolePerms.moduleMatrix.documentManagement.manage ||
                  rolePerms.moduleMatrix.systemAdministration.edit ||
                  rolePerms.moduleMatrix.systemAdministration.manage
              )}
              canApprove={Boolean(
                activeUser.roleId === 'super_admin' ||
                  activeUser.roleId === 'director_general' ||
                  rolePerms.moduleMatrix.documentManagement.approve ||
                  rolePerms.moduleMatrix.systemAdministration.manage
              )}
              canExecute={Boolean(
                activeUser.roleId === 'super_admin' ||
                  rolePerms.moduleMatrix.documentManagement.delete ||
                  rolePerms.moduleMatrix.systemAdministration.manage
              )}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
              onCreateRequest={onCreateDispositionRequest}
              onReviewRequest={onReviewDispositionRequest}
              onExecuteRequest={onExecuteDispositionRequest}
            />
          )}

          {activeTab === 'sla_policies' && (
            <div className="space-y-5">
              <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!holNameAm.trim() && !holNameEn.trim()) return;
                  try {
                    await onAddHoliday({
                      nameAm: (holNameAm || holNameEn).trim(),
                      nameEn: (holNameEn || holNameAm).trim(),
                      ecMonth: holMonth,
                      ecDay: holDay,
                      movable: false,
                      category: holCategory,
                    });
                    setHolNameAm('');
                    setHolNameEn('');
                    setFeedback({ type: 'success', text: pickText('በዓሉ ተጨምሯል።', 'Holiday added to SLA calendar.', lang) });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to add holiday.' });
                  }
                }}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-700" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pickText('የኢትዮጵያ በዓላት እና የSLA የሥራ ቀን ማስያ', 'Ethiopian Public/Religious Holiday & SLA Calendar Config', lang)}
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={holNameAm}
                    onChange={(e) => setHolNameAm(e.target.value)}
                    placeholder="የበዓል ስም (አማርኛ)"
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={holNameEn}
                    onChange={(e) => setHolNameEn(e.target.value)}
                    placeholder="Holiday Name (English)"
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <select
                    disabled={!canConfigure}
                    value={holMonth}
                    onChange={(e) => setHolMonth(Number(e.target.value))}
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    {ETHIOPIAN_MONTHS_AM.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m} ({ETHIOPIAN_MONTHS_EN[idx]})
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={!canConfigure}
                    value={holCategory}
                    onChange={(e) => setHolCategory(e.target.value as 'Public' | 'Religious')}
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="Public">Public</option>
                    <option value="Religious">Religious</option>
                  </select>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      disabled={!canConfigure}
                      min={1}
                      max={30}
                      value={holDay}
                      onChange={(e) => setHolDay(Number(e.target.value))}
                      className="w-16 px-2.5 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                    />
                    <button
                      type="submit"
                      disabled={!canConfigure}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{pickText('ጨምር', 'Add', lang)}</span>
                    </button>
                  </div>
                </div>
              </form>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {state.holidays.map((h) =>
                  editingHolId === h.id ? (
                    <div key={h.id} className="px-5 py-3 grid grid-cols-1 sm:grid-cols-6 gap-2 items-center text-xs">
                      <input
                        type="text"
                        value={editHolAm}
                        onChange={(e) => setEditHolAm(e.target.value)}
                        className="px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      />
                      <input
                        type="text"
                        value={editHolEn}
                        onChange={(e) => setEditHolEn(e.target.value)}
                        className="px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      />
                      <select
                        value={editHolMonth}
                        onChange={(e) => setEditHolMonth(Number(e.target.value))}
                        className="px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        {ETHIOPIAN_MONTHS_AM.map((m, idx) => (
                          <option key={m} value={idx + 1}>
                            {m} ({ETHIOPIAN_MONTHS_EN[idx]})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editHolDay}
                        onChange={(e) => setEditHolDay(Number(e.target.value))}
                        className="px-2 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      />
                      <select
                        value={editHolCat}
                        onChange={(e) => setEditHolCat(e.target.value as 'Public' | 'Religious')}
                        className="px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        <option value="Public">Public</option>
                        <option value="Religious">Religious</option>
                      </select>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onUpdateHoliday(h.id, {
                                nameAm: editHolAm.trim() || h.nameAm,
                                nameEn: editHolEn.trim() || h.nameEn,
                                ecMonth: editHolMonth,
                                ecDay: editHolDay,
                                category: editHolCat,
                              });
                              setEditingHolId(null);
                              setFeedback({ type: 'success', text: pickText('በዓሉ ተዘምኗል።', 'Holiday updated.', lang) });
                            } catch (err) {
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update holiday.' });
                            }
                          }}
                          className="p-1.5 bg-emerald-800 text-white rounded hover:bg-emerald-900"
                          title="Save"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingHolId(null)}
                          className="p-1.5 border border-slate-300 dark:border-slate-700 rounded text-slate-500"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div key={h.id} className="px-5 py-3 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                          {pickText(h.nameAm, h.nameEn, lang)}
                        </span>
                        <span className="ml-3 font-mono-tabular text-slate-500">
                          {ETHIOPIAN_MONTHS_AM[h.ecMonth - 1]} {h.ecDay} · {h.category}
                        </span>
                      </div>
                      {canConfigure && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingHolId(h.id);
                              setEditHolAm(h.nameAm);
                              setEditHolEn(h.nameEn);
                              setEditHolMonth(h.ecMonth);
                              setEditHolDay(h.ecDay);
                              setEditHolCat(h.category);
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-700"
                            title={pickText('አርትዕ', 'Edit holiday', lang)}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'holiday',
                                id: h.id,
                                labelAm: h.nameAm,
                                labelEn: h.nameEn,
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-700"
                            title={pickText('ሰርዝ', 'Remove holiday', lang)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        lang={lang}
        titleEn={confirmDelete?.kind === 'department' ? 'Delete Department' : 'Remove Holiday'}
        titleAm={confirmDelete?.kind === 'department' ? 'ክፍል ሰርዝ' : 'በዓል አስወግድ'}
        messageEn={
          confirmDelete?.kind === 'department'
            ? `Delete organizational unit "${confirmDelete.labelEn}"? Deletion is blocked if active users or documents are still assigned.`
            : `Remove "${confirmDelete?.labelEn || ''}" from the Ethiopian SLA business-day calendar?`
        }
        messageAm={
          confirmDelete?.kind === 'department'
            ? `"${confirmDelete.labelAm}" ክፍልን መሰረዝ ይፈልጋሉ? ንቁ ተጠቃሚዎች ወይም ሰነዶች ካሉበት መሰረዝ ይከለከላል።`
            : `"${confirmDelete?.labelAm || ''}"ን ከSLA የሥራ ቀን መቁጠሪያ ማስወገድ ይፈልጋሉ?`
        }
        confirmLabelEn="Delete"
        confirmLabelAm="ሰርዝ"
        variant="danger"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          try {
            if (confirmDelete.kind === 'department') {
              await onDeleteDepartment(confirmDelete.id);
              setFeedback({ type: 'success', text: pickText('ክፍሉ ተሰርዟል።', 'Department deleted.', lang) });
            } else {
              await onDeleteHoliday(confirmDelete.id);
              setFeedback({ type: 'success', text: pickText('በዓሉ ተወግዷል።', 'Holiday removed.', lang) });
            }
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete operation failed.' });
            throw err;
          }
        }}
      />
    </div>
  );
};
