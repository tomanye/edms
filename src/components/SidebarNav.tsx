import React from 'react';
import {
  LayoutDashboard,
  ClipboardCheck,
  FileText,
  Mail,
  GitBranch,
  CalendarDays,
  BarChart3,
  FolderKanban,
  Settings,
  Bell,
  ChevronDown,
  ChevronRight,
  Shield,
  UserCircle,
} from 'lucide-react';
import { MODULE_NAV, tLabel, UI_STRINGS } from '../lib/i18n';
import type { LanguageMode, MainModule, RoleId, RolePermissionMatrix } from '../types/dms';

interface SidebarNavProps {
  activeModule: MainModule;
  activeSubItem: string;
  onNavigate: (mod: MainModule, subItem: string) => void;
  lang: LanguageMode;
  activeRole: RoleId;
  rolePerms: RolePermissionMatrix;
  rbacMatrix: RolePermissionMatrix[];
  onRoleChange: (role: RoleId) => void;
  badges: Record<MainModule, number>;
}

const MODULE_ICONS: Record<MainModule, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  sop: ClipboardCheck,
  documents: FileText,
  correspondence: Mail,
  workflows: GitBranch,
  meetings: CalendarDays,
  notifications: Bell,
  reports: BarChart3,
  files: FolderKanban,
  profile: UserCircle,
  admin: Settings,
};

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeModule,
  activeSubItem,
  onNavigate,
  lang,
  activeRole,
  rolePerms,
  rbacMatrix,
  onRoleChange,
  badges,
}) => {
  const visibleModules = MODULE_NAV.filter((mod) =>
    mod.requiredPermission ? mod.requiredPermission(rolePerms) : true
  );

  const isSubVisible = (modId: MainModule, subId: string): boolean => {
    if (modId === 'documents') {
      if ((subId === 'version_history' || subId === 'doc_audit') && !rolePerms.moduleMatrix.documentVersionHistory.view) {
        return false;
      }
    }
    if (modId === 'notifications') {
      if ((subId === 'email_logs' || subId === 'templates') && !rolePerms.moduleMatrix.systemAdministration.view && !rolePerms.permissions.auditView) {
        return false;
      }
    }
    if (modId === 'admin') {
      if (['user_directory', 'ad_integration', 'user_sync', 'users_roles', 'org_access'].includes(subId)) {
        return rolePerms.moduleMatrix.userManagement.view || rolePerms.moduleMatrix.systemAdministration.view;
      }
      if (subId === 'audit_monitoring') {
        return rolePerms.permissions.auditView || rolePerms.moduleMatrix.systemAdministration.view;
      }
      return rolePerms.moduleMatrix.systemAdministration.view;
    }
    return true;
  };

  return (
    <aside className="w-[264px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-screen sticky top-0 select-none">
      {/* Brand header */}
      <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
        <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
          {tLabel(UI_STRINGS.brandTitle, lang)}
        </span>
      </div>

      {/* Navigation modules */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Primary DMS Navigation">
        {visibleModules.map((mod) => {
          const Icon = MODULE_ICONS[mod.id];
          const isActive = activeModule === mod.id;
          const badgeCount = badges[mod.id] || 0;
          const visibleSubs = mod.subItems.filter((s) => isSubVisible(mod.id, s.id));
          if (visibleSubs.length === 0) return null;

          return (
            <div key={mod.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => onNavigate(mod.id, visibleSubs[0].id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-lg transition-colors text-left ${
                  isActive
                    ? 'bg-emerald-900/10 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{tLabel(mod.label, lang)}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {badgeCount > 0 && (
                    <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                      {badgeCount}
                    </span>
                  )}
                  {isActive ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </span>
              </button>

              {isActive && (
                <div className="pl-7 pr-1 py-1 space-y-0.5">
                  {visibleSubs.map((sub) => {
                    const isSubActive = activeSubItem === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => onNavigate(mod.id, sub.id)}
                        className={`w-full text-left px-2.5 py-1.5 text-xs rounded-md transition-colors truncate ${
                          isSubActive
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        {tLabel(sub.label, lang)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Active RBAC Role Simulator */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
        <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
          <Shield className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>{tLabel(UI_STRINGS.roleSimulator, lang)}</span>
        </label>
        <select
          value={activeRole}
          onChange={(e) => onRoleChange(e.target.value as RoleId)}
          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
        >
          {rbacMatrix.map((role) => (
            <option key={role.roleId} value={role.roleId}>
              {lang === 'am' ? role.labelAm : lang === 'en' ? role.labelEn : `${role.labelAm} (${role.labelEn})`}
            </option>
          ))}
        </select>
        <div className="mt-1.5 text-[10px] text-slate-500 truncate">
          {pickScopeLabel(rolePerms.orgScope, lang)}
        </div>
      </div>
    </aside>
  );
};

function pickScopeLabel(scope: RolePermissionMatrix['orgScope'], lang: LanguageMode): string {
  const map: Record<RolePermissionMatrix['orgScope'], { am: string; en: string }> = {
    'Ministry-Wide': { am: 'ወሰን፡ ሙሉ ሚኒስቴር', en: 'Scope: Ministry-Wide' },
    'Directorate Only': { am: 'ወሰን፡ ዳይሬክቶሬት ብቻ', en: 'Scope: Directorate Only' },
    'Department Only': { am: 'ወሰን፡ ክፍል ብቻ', en: 'Scope: Department Only' },
    'Own Records Only': { am: 'ወሰን፡ የራስ ሰነዶች ብቻ', en: 'Scope: Own Records Only' },
  };
  const entry = map[scope] || map['Ministry-Wide'];
  return lang === 'am' ? entry.am : lang === 'en' ? entry.en : `${entry.am} · ${entry.en}`;
}
