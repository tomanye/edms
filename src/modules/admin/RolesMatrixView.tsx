import React, { useState } from 'react';
import { Shield, Plus, Trash2, CheckSquare, Square, Building2, Pencil } from 'lucide-react';
import { pickText } from '../../lib/i18n';
import type {
  DmsState,
  GranularModuleKey,
  LanguageMode,
  ModulePermissionSet,
  OrgScopeLevel,
  RolePermissionMatrix,
} from '../../types/dms';

interface RolesMatrixViewProps {
  state: DmsState;
  mode: 'roles' | 'org_access';
  lang: LanguageMode;
  rolePerms: RolePermissionMatrix;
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
}

const MODULE_ROWS: {
  key: GranularModuleKey;
  labelEn: string;
  labelAm: string;
  supported: (keyof ModulePermissionSet)[];
}[] = [
  { key: 'documentManagement', labelEn: 'Document Management', labelAm: 'የሰነዶች አስተዳደር', supported: ['view', 'create', 'edit', 'delete', 'approve', 'manage'] },
  { key: 'documentVersionHistory', labelEn: 'Document Version History', labelAm: 'የሰነድ እትም ታሪክ', supported: ['view', 'manage'] },
  { key: 'correspondence', labelEn: 'Correspondence', labelAm: 'ደብዳቤዎች', supported: ['view', 'create', 'edit', 'delete', 'approve', 'manage'] },
  { key: 'workflowManagement', labelEn: 'Workflow Management', labelAm: 'የሥራ ፍሰት', supported: ['view', 'create', 'edit', 'delete', 'approve', 'manage'] },
  { key: 'reportsAndAnalytics', labelEn: 'Reports and Analytics', labelAm: 'ሪፖርቶች እና ትንተና', supported: ['view', 'manage'] },
  { key: 'userManagement', labelEn: 'User Management', labelAm: 'የተጠቃሚ አስተዳደር', supported: ['view', 'manage'] },
  { key: 'systemAdministration', labelEn: 'System Administration', labelAm: 'የስርዓት አስተዳደር', supported: ['view', 'manage'] },
];

const ACTION_COLUMNS: { key: keyof ModulePermissionSet; labelEn: string }[] = [
  { key: 'view', labelEn: 'View' },
  { key: 'create', labelEn: 'Create' },
  { key: 'edit', labelEn: 'Edit' },
  { key: 'delete', labelEn: 'Delete' },
  { key: 'approve', labelEn: 'Approve' },
  { key: 'manage', labelEn: 'Manage' },
];

export const RolesMatrixView: React.FC<RolesMatrixViewProps> = ({
  state,
  mode,
  lang,
  rolePerms,
  onCreateRole,
  onUpdateRoleMatrix,
  onDeleteRole,
}) => {
  const [selectedRoleId, setSelectedRoleId] = useState<string>(state.rbacMatrix[0]?.roleId || 'super_admin');
  const [showCreate, setShowCreate] = useState(false);
  const [newLabelAm, setNewLabelAm] = useState('');
  const [newLabelEn, setNewLabelEn] = useState('');
  const [newDescEn, setNewDescEn] = useState('');
  const [inheritsFrom, setInheritsFrom] = useState<string>('staff_officer');
  const [newScope, setNewScope] = useState<OrgScopeLevel>('Department Only');
  const [editingRole, setEditingRole] = useState(false);
  const [editLabelAm, setEditLabelAm] = useState('');
  const [editLabelEn, setEditLabelEn] = useState('');
  const [editDescEn, setEditDescEn] = useState('');

  const canManageAdmin = rolePerms.moduleMatrix.systemAdministration.manage;
  const selectedRole = state.rbacMatrix.find((r) => r.roleId === selectedRoleId) || state.rbacMatrix[0];

  const assignedUsers = state.users.filter((u) => u.assignedRoles.includes(selectedRole.roleId));
  const mappedAdGroups = state.adConfig.groupMappings.filter((g) => g.roleId === selectedRole.roleId);
  const inheritedParent = selectedRole.inheritsFrom
    ? state.rbacMatrix.find((r) => r.roleId === selectedRole.inheritsFrom)
    : null;

  if (mode === 'org_access') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-emerald-800" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('ተቋማዊ መዳረሻ ቁጥጥር (Organizational Scope & OU Governance)', 'Organizational Access Control & Scope Matrix', lang)}
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.rbacMatrix.map((role) => (
            <div key={role.roleId} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(role.labelAm, role.labelEn, lang)}
                </div>
                <div className="text-slate-500 ethiopic-text">
                  {pickText(role.abacConstraintAm, role.abacConstraintEn, lang)}
                </div>
              </div>
              <select
                disabled={!canManageAdmin}
                value={role.orgScope}
                onChange={(e) => onUpdateRoleMatrix(role.roleId, { orgScope: e.target.value as OrgScopeLevel })}
                className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-50"
              >
                <option value="Ministry-Wide">Ministry-Wide</option>
                <option value="Directorate Only">Directorate Only</option>
                <option value="Department Only">Department Only</option>
                <option value="Own Records Only">Own Records Only</option>
              </select>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የሚና እና የፈቃድ አስተዳደር', 'Enterprise Roles & Granular Permission Matrix', lang)}
          </h2>
        </div>
        {canManageAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pickText('አዲስ ሚና ፍጠር', 'Create Custom Role', lang)}</span>
          </button>
        )}
      </div>

      {/* Create Role Form */}
      {showCreate && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newLabelEn && !newLabelAm) return;
            await onCreateRole({
              labelAm: newLabelAm || newLabelEn,
              labelEn: newLabelEn || newLabelAm,
              descriptionEn: newDescEn || 'Custom organizational role.',
              inheritsFrom: inheritsFrom || undefined,
              orgScope: newScope,
            });
            setNewLabelAm('');
            setNewLabelEn('');
            setNewDescEn('');
            setShowCreate(false);
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={newLabelAm}
              onChange={(e) => setNewLabelAm(e.target.value)}
              placeholder="የሚና ስም (አማርኛ)"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <input
              type="text"
              value={newLabelEn}
              onChange={(e) => setNewLabelEn(e.target.value)}
              placeholder="Role Name (English)"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <select
              value={inheritsFrom}
              onChange={(e) => setInheritsFrom(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="">No Parent Inheritance</option>
              {state.rbacMatrix.map((r) => (
                <option key={r.roleId} value={r.roleId}>
                  Inherits from: {r.labelEn}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newDescEn}
              onChange={(e) => setNewDescEn(e.target.value)}
              placeholder="Role responsibility description"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <select
              value={newScope}
              onChange={(e) => setNewScope(e.target.value as OrgScopeLevel)}
              className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="Ministry-Wide">Ministry-Wide</option>
              <option value="Directorate Only">Directorate Only</option>
              <option value="Department Only">Department Only</option>
              <option value="Own Records Only">Own Records Only</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-slate-500">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 font-semibold bg-emerald-800 text-white rounded-md">
              Create Role
            </button>
          </div>
        </form>
      )}

      {/* Split Layout: Role List + Granular Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Role List */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
          {state.rbacMatrix.map((role) => (
            <div
              key={role.roleId}
              onClick={() => setSelectedRoleId(role.roleId)}
              className={`p-3.5 cursor-pointer transition-colors ${
                selectedRole.roleId === role.roleId
                  ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(role.labelAm, role.labelEn, lang)}
                </div>
                {!role.isSystemRole && canManageAdmin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRole(role.roleId);
                    }}
                    className="p-1 text-slate-400 hover:text-red-700"
                    title="Delete custom role"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-2">
                <span>{role.orgScope}</span>
                {role.inheritsFrom && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Inherits: {role.inheritsFrom}</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Selected Role Details & 7-Module Structured Permission Matrix */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex-1 min-w-[200px]">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                    {pickText(selectedRole.labelAm, selectedRole.labelEn, lang)}
                  </h3>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditLabelAm(selectedRole.labelAm);
                        setEditLabelEn(selectedRole.labelEn);
                        setEditDescEn(selectedRole.descriptionEn);
                        setEditingRole((v) => !v);
                      }}
                      title="Edit role details"
                      className="p-1 text-slate-400 hover:text-emerald-800 rounded"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 ethiopic-text">
                  {pickText(selectedRole.descriptionAm, selectedRole.descriptionEn, lang)}
                </p>
              </div>
              <select
                disabled={!canManageAdmin}
                value={selectedRole.orgScope}
                onChange={(e) => onUpdateRoleMatrix(selectedRole.roleId, { orgScope: e.target.value as OrgScopeLevel })}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Ministry-Wide">Scope: Ministry-Wide</option>
                <option value="Directorate Only">Scope: Directorate Only</option>
                <option value="Department Only">Scope: Department Only</option>
                <option value="Own Records Only">Scope: Own Records Only</option>
              </select>
            </div>

            {editingRole && canManageAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onUpdateRoleMatrix(selectedRole.roleId, {
                    labelAm: editLabelAm.trim() || selectedRole.labelAm,
                    labelEn: editLabelEn.trim() || selectedRole.labelEn,
                    descriptionEn: editDescEn.trim() || selectedRole.descriptionEn,
                  });
                  setEditingRole(false);
                }}
                className="p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-md grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
              >
                <input
                  type="text"
                  value={editLabelAm}
                  onChange={(e) => setEditLabelAm(e.target.value)}
                  placeholder="የሚና ስም (አማርኛ)"
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
                <input
                  type="text"
                  value={editLabelEn}
                  onChange={(e) => setEditLabelEn(e.target.value)}
                  placeholder="Role Name (English)"
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editDescEn}
                    onChange={(e) => setEditDescEn(e.target.value)}
                    placeholder="Description"
                    className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-emerald-800 text-white font-semibold rounded"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {/* Structured Permission Matrix */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">{pickText('ሞጁል', 'Module', lang)}</th>
                    {ACTION_COLUMNS.map((col) => (
                      <th key={col.key} className="py-2.5 px-2 text-center">
                        {col.labelEn}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {MODULE_ROWS.map((row) => {
                    const perms = selectedRole.moduleMatrix[row.key];
                    const parentPerms = inheritedParent?.moduleMatrix[row.key];
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                          {pickText(row.labelAm, row.labelEn, lang)}
                        </td>
                        {ACTION_COLUMNS.map((col) => {
                          const supported = row.supported.includes(col.key);
                          if (!supported) {
                            return (
                              <td key={col.key} className="py-2.5 px-2 text-center text-slate-300 dark:text-slate-700">
                                —
                              </td>
                            );
                          }
                          const checked = Boolean(perms[col.key]);
                          const inheritedVal = parentPerms ? Boolean(parentPerms[col.key]) : undefined;
                          const isOverride = inheritedVal !== undefined && inheritedVal !== checked;

                          return (
                            <td key={col.key} className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                disabled={!canManageAdmin}
                                title={
                                  isOverride
                                    ? `Override (inherited: ${inheritedVal ? 'Allow' : 'Deny'})`
                                    : inheritedVal
                                    ? 'Inherited from parent role'
                                    : undefined
                                }
                                onClick={() =>
                                  onUpdateRoleMatrix(selectedRole.roleId, {
                                    moduleKey: row.key,
                                    actionKey: col.key,
                                    value: !checked,
                                  })
                                }
                                className={`inline-flex items-center justify-center p-1 rounded disabled:opacity-50 ${
                                  isOverride
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : checked
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-300 dark:text-slate-700'
                                }`}
                              >
                                {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Inheritance, User Assignments & AD Group Mappings */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የተመደቡ ተጠቃሚዎች', 'Assigned Users', lang)} ({assignedUsers.length})
                </div>
                <div className="space-y-1 text-slate-600 dark:text-slate-400">
                  {assignedUsers.length === 0
                    ? 'None'
                    : assignedUsers.map((u) => (
                        <div key={u.id} className="truncate">
                          {pickText(u.nameAm, u.nameEn, lang)} ({u.username})
                        </div>
                      ))}
                </div>
              </div>
              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pickText('የተገናኙ AD ቡድኖች', 'Mapped AD Groups', lang)} ({mappedAdGroups.length})
                </div>
                <div className="space-y-1 font-mono-tabular text-[11px] text-slate-600 dark:text-slate-400">
                  {mappedAdGroups.length === 0
                    ? 'No AD group mappings'
                    : mappedAdGroups.map((g) => <div key={g.id}>{g.adGroupCn}</div>)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
