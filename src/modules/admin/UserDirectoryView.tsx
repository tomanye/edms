import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Lock,
  Unlock,
  CheckCircle2,
  Clock,
  Ban,
  Shield,
  X,
  Trash2,
  Pencil,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DualDateDisplay } from '../../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../../components/StatusBanner';
import { amharicIncludes } from '../../lib/amharic';
import { pickText } from '../../lib/i18n';
import type {
  AccountStatus,
  AuthSource,
  DmsState,
  LanguageMode,
  RoleId,
  RolePermissionMatrix,
  UserAccount,
} from '../../types/dms';

interface UserDirectoryViewProps {
  state: DmsState;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  activeUserId: string;
  onCreateUser: (payload: Partial<UserAccount>) => Promise<void>;
  onUpdateUser: (id: string, patch: Partial<UserAccount>) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
}

export const UserDirectoryView: React.FC<UserDirectoryViewProps> = ({
  state,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  activeUserId,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'All' | AuthSource>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AccountStatus>('All');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserAccount | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editNameAm, setEditNameAm] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editJobTitleEn, setEditJobTitleEn] = useState('');
  const [editClearance, setEditClearance] = useState<UserAccount['clearanceLevel']>('Internal');

  const [newNameAm, setNewNameAm] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState(state.departments[0]?.nameEn || '');
  const [newRole, setNewRole] = useState<RoleId>('staff_officer');

  const canManageUsers = rolePerms.moduleMatrix.userManagement.manage;

  const openUserInspector = (u: UserAccount) => {
    setSelectedUserId(u.id);
    setEditingProfile(false);
    setEditNameAm(u.nameAm);
    setEditNameEn(u.nameEn);
    setEditEmail(u.email);
    setEditDept(u.departmentEn);
    setEditJobTitleEn(u.jobTitleEn || '');
    setEditClearance(u.clearanceLevel);
  };

  const stats = useMemo(() => {
    const users = state.users;
    return {
      total: users.length,
      active: users.filter((u) => u.accountStatus === 'Active').length,
      inactive: users.filter((u) => u.accountStatus === 'Inactive').length,
      adUsers: users.filter((u) => u.authSource === 'Active Directory').length,
      localUsers: users.filter((u) => u.authSource === 'Local').length,
      locked: users.filter((u) => u.accountStatus === 'Locked').length,
      pendingSync: users.filter((u) => u.accountStatus === 'Pending Sync').length,
    };
  }, [state.users]);

  const filteredUsers = useMemo(() => {
    return state.users
      .filter((u) => (sourceFilter === 'All' ? true : u.authSource === sourceFilter))
      .filter((u) => (statusFilter === 'All' ? true : u.accountStatus === statusFilter))
      .filter((u) => (deptFilter === 'All' ? true : u.departmentEn === deptFilter))
      .filter(
        (u) =>
          amharicIncludes(u.nameAm, searchQuery) ||
          amharicIncludes(u.nameEn, searchQuery) ||
          amharicIncludes(u.username, searchQuery) ||
          amharicIncludes(u.email, searchQuery)
      );
  }, [state.users, sourceFilter, statusFilter, deptFilter, searchQuery]);

  const selectedUser = state.users.find((u) => u.id === selectedUserId) || null;

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      {/* 7-Metric User Management Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: pickText('ጠቅላላ ተጠቃሚዎች', 'Total Users', lang), value: stats.total, tone: 'text-slate-900 dark:text-slate-100' },
          { label: pickText('ንቁ ተጠቃሚዎች', 'Active', lang), value: stats.active, tone: 'text-emerald-700 dark:text-emerald-400' },
          { label: pickText('የማይንቀሳቀሱ', 'Inactive', lang), value: stats.inactive, tone: 'text-slate-500' },
          { label: pickText('Active Directory', 'AD Users', lang), value: stats.adUsers, tone: 'text-slate-900 dark:text-slate-100' },
          { label: pickText('የውስጥ (Local)', 'Local Users', lang), value: stats.localUsers, tone: 'text-slate-900 dark:text-slate-100' },
          { label: pickText('የተቆለፉ መለያዎች', 'Locked', lang), value: stats.locked, tone: 'text-red-700 dark:text-red-400' },
          { label: pickText('ማመሳሰል የሚጠብቁ', 'Pending Sync', lang), value: stats.pendingSync, tone: 'text-amber-700 dark:text-amber-400' },
        ].map((k) => (
          <div key={k.label} className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-[11px] text-slate-500 truncate">{k.label}</div>
            <div className={`mt-1 text-xl font-display font-bold tabular-nums ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Filters & Create Local User Button */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'All' | AuthSource)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="All">{pickText('ሁሉም ምንጮች', 'All Auth Sources', lang)}</option>
            <option value="Active Directory">Active Directory</option>
            <option value="Local">Local</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | AccountStatus)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="All">{pickText('ሁሉም ሁኔታዎች', 'All Statuses', lang)}</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Locked">Locked</option>
            <option value="Pending Sync">Pending Sync</option>
          </select>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            <option value="All">{pickText('ሁሉም ክፍሎች', 'All Departments', lang)}</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.nameEn}>
                {pickText(d.nameAm, d.nameEn, lang)}
              </option>
            ))}
          </select>
        </div>

        {canManageUsers && (
          <button
            type="button"
            onClick={() => setShowCreateUser((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{pickText('አዲስ Local ተጠቃሚ ፍጠር', 'Create Local User', lang)}</span>
          </button>
        )}
      </div>

      {/* Create Local User Form */}
      {showCreateUser && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newNameEn.trim() && !newNameAm.trim()) return;
            try {
              const deptObj = state.departments.find((d) => d.nameEn === newDept);
              await onCreateUser({
                nameAm: (newNameAm || newNameEn).trim(),
                nameEn: (newNameEn || newNameAm).trim(),
                username: (newUsername || newNameEn.toLowerCase().replace(/\s+/g, '.')).trim(),
                email: (newEmail || `${newUsername || 'user'}@midg.gov.et`).trim(),
                departmentEn: newDept,
                departmentAm: deptObj?.nameAm || newDept,
                roleId: newRole,
              });
              setNewNameAm('');
              setNewNameEn('');
              setNewUsername('');
              setNewEmail('');
              setShowCreateUser(false);
              setFeedback({ type: 'success', text: pickText('አዲስ ተጠቃሚ ተፈጥሯል።', 'User account created.', lang) });
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create user.' });
            }
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-semibold">{pickText('አዲስ Local ተጠቃሚ መመዝገቢያ', 'Provision Local Application User', lang)}</h3>
            <button type="button" onClick={() => setShowCreateUser(false)} className="text-xs text-slate-500">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              value={newNameAm}
              onChange={(e) => setNewNameAm(e.target.value)}
              placeholder="ሙሉ ስም (አማርኛ)"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <input
              type="text"
              value={newNameEn}
              onChange={(e) => setNewNameEn(e.target.value)}
              placeholder="Full Name (English)"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username (e.g. solomon.b)"
              className="px-3 py-2 font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email (@midg.gov.et)"
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <select
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              {state.departments.map((d) => (
                <option key={d.id} value={d.nameEn}>
                  {d.nameEn}
                </option>
              ))}
            </select>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              {state.rbacMatrix.map((r) => (
                <option key={r.roleId} value={r.roleId}>
                  {r.labelEn}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md">
              {pickText('ተጠቃሚውን ፍጠር', 'Create User', lang)}
            </button>
          </div>
        </form>
      )}

      {/* Directory Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">{pickText('ሙሉ ስም እና ኢሜይል', 'User & Username', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ምንጭ እና OU', 'Source & Org Unit', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ክፍል እና ሚና', 'Department & Roles', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ሁኔታ', 'Status', lang)}</th>
                <th className="py-2.5 px-3">{pickText('የመጨረሻ መግቢያ', 'Last Login', lang)}</th>
                <th className="py-2.5 px-4 text-right">{pickText('እርምጃ', 'Actions', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => (
                <tr
                  key={u.id}
                  onClick={() => openUserInspector(u)}
                  className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                      {pickText(u.nameAm, u.nameEn, lang)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-500">
                      {u.username} · {u.email}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{u.authSource}</div>
                    <div className="text-[10px] font-mono-tabular text-slate-500 truncate max-w-[200px]" title={u.organizationalUnit}>
                      {u.organizationalUnit}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="text-slate-800 dark:text-slate-200 truncate max-w-[190px]">
                      {pickText(u.departmentAm, u.departmentEn, lang)}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-emerald-800 dark:text-emerald-400">
                      {u.assignedRoles.join(', ')}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {u.accountStatus === 'Active' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Active
                      </span>
                    )}
                    {u.accountStatus === 'Pending Sync' && (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                        <Clock className="w-3.5 h-3.5" /> Pending Sync
                      </span>
                    )}
                    {u.accountStatus === 'Locked' && (
                      <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                        <Lock className="w-3.5 h-3.5" /> Locked
                      </span>
                    )}
                    {u.accountStatus === 'Inactive' && (
                      <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                        <Ban className="w-3.5 h-3.5" /> Inactive
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <DualDateDisplay iso={u.lastLoginIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                  </td>
                  <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    {canManageUsers && (
                      <div className="inline-flex items-center gap-1">
                        {u.accountStatus === 'Locked' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateUser(u.id, { accountStatus: 'Active' })}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700"
                            title="Unlock account"
                          >
                            <Unlock className="w-3 h-3" /> Unlock
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateUser(u.id, { accountStatus: 'Locked' })}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded text-red-700 dark:text-red-400 hover:bg-red-50"
                            title="Lock account"
                          >
                            <Lock className="w-3 h-3" /> Lock
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            openUserInspector(u);
                            setEditingProfile(true);
                          }}
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 hover:border-emerald-700"
                          title={pickText('አርትዕ', 'Edit user profile', lang)}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {u.id !== activeUserId && (
                          <button
                            type="button"
                            onClick={() => setDeleteUserTarget(u)}
                            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded text-slate-500 hover:text-red-700 hover:border-red-300"
                            title={pickText('ሰርዝ / አግድ', 'Remove or soft-deactivate user', lang)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Profile & Override Inspector Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold ethiopic-text">
                  {pickText(selectedUser.nameAm, selectedUser.nameEn, lang)}
                </h3>
                <div className="text-xs font-mono-tabular text-slate-500">
                  {selectedUser.username} · {selectedUser.email}
                </div>
              </div>
              <button type="button" onClick={() => setSelectedUserId(null)} className="text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Auth Source</div>
                <div className="font-medium">{selectedUser.authSource}</div>
              </div>
              <div>
                <div className="text-slate-500">Clearance & MFA</div>
                <div className="font-medium">
                  {selectedUser.clearanceLevel} · MFA {selectedUser.mfaEnabled ? 'Enabled' : 'Disabled'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-slate-500">Organizational Unit</div>
                <div className="font-mono-tabular text-[11px]">{selectedUser.organizationalUnit}</div>
              </div>
              {selectedUser.storedSignatureDataUrl && (
                <div className="col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="text-slate-500">
                    {pickText('የተቀመጠ ዲጂታል ፊርማ', 'Stored Digital Signature Specimen', lang)}
                  </div>
                  <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded flex items-center justify-between gap-3">
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 ethiopic-text">
                      {pickText(
                        selectedUser.jobTitleAm || selectedUser.departmentAm,
                        selectedUser.jobTitleEn || selectedUser.departmentEn,
                        lang
                      )}
                    </div>
                    <img
                      src={selectedUser.storedSignatureDataUrl}
                      alt={`${selectedUser.nameEn} stored signature`}
                      className="h-10 bg-white px-2 py-0.5 rounded border border-slate-200 object-contain"
                    />
                  </div>
                </div>
              )}
              {selectedUser.permissionOverrides && selectedUser.permissionOverrides.length > 0 && (
                <div className="col-span-2 p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
                  <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" /> Explicit Permission Overrides
                  </div>
                  <div className="font-mono-tabular text-[11px] mt-0.5">
                    {selectedUser.permissionOverrides.join(', ')}
                  </div>
                </div>
              )}
            </div>

            {canManageUsers && editingProfile && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const deptObj = state.departments.find((d) => d.nameEn === editDept);
                    await onUpdateUser(selectedUser.id, {
                      nameEn: editNameEn.trim() || selectedUser.nameEn,
                      nameAm: editNameAm.trim() || selectedUser.nameAm,
                      email: editEmail.trim() || selectedUser.email,
                      departmentEn: editDept,
                      departmentAm: deptObj?.nameAm || selectedUser.departmentAm,
                      jobTitleEn: editJobTitleEn.trim(),
                      clearanceLevel: editClearance,
                    });
                    setEditingProfile(false);
                    setFeedback({ type: 'success', text: pickText('የተጠቃሚ መረጃ ተዘምኗል።', 'User profile updated.', lang) });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update user.' });
                  }
                }}
                className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs"
              >
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  {pickText('የተጠቃሚ መገለጫ አርትዕ', 'Edit User Profile', lang)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editNameEn}
                    onChange={(e) => setEditNameEn(e.target.value)}
                    placeholder="Full Name (English)"
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={editNameAm}
                    onChange={(e) => setEditNameAm(e.target.value)}
                    placeholder="ሙሉ ስም (አማርኛ)"
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email"
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={editJobTitleEn}
                    onChange={(e) => setEditJobTitleEn(e.target.value)}
                    placeholder="Job Title (English)"
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <select
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {state.departments.map((d) => (
                      <option key={d.id} value={d.nameEn}>
                        {d.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editClearance}
                    onChange={(e) => setEditClearance(e.target.value as UserAccount['clearanceLevel'])}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {(['Public', 'Internal', 'Confidential', 'Restricted'] as const).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {pickText('ተው', 'Cancel', lang)}
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-emerald-800 text-white font-semibold rounded hover:bg-emerald-900"
                  >
                    {pickText('ለውጦችን አስቀምጥ', 'Save Profile', lang)}
                  </button>
                </div>
              </form>
            )}

            {canManageUsers && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    {pickText('ዋና ሚና ቀይር', 'Assign Primary Role', lang)}
                  </label>
                  {!editingProfile && (
                    <button
                      type="button"
                      onClick={() => setEditingProfile(true)}
                      className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 hover:underline font-medium"
                    >
                      <Pencil className="w-3 h-3" /> {pickText('መገለጫ አርትዕ', 'Edit Profile', lang)}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedUser.roleId}
                    onChange={(e) =>
                      onUpdateUser(selectedUser.id, {
                        roleId: e.target.value,
                        assignedRoles: [e.target.value],
                      })
                    }
                    className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    {state.rbacMatrix.map((r) => (
                      <option key={r.roleId} value={r.roleId}>
                        {r.labelEn} ({r.labelAm})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateUser(selectedUser.id, {
                        accountStatus: selectedUser.accountStatus === 'Active' ? 'Inactive' : 'Active',
                      })
                    }
                    className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700"
                  >
                    {selectedUser.accountStatus === 'Active' ? 'Deactivate' : 'Activate'}
                  </button>
                  {selectedUser.id !== activeUserId && (
                    <button
                      type="button"
                      onClick={() => setDeleteUserTarget(selectedUser)}
                      className="px-3 py-1.5 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      {pickText('ሰርዝ', 'Delete', lang)}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        lang={lang}
        titleEn="Remove or Deactivate User"
        titleAm="ተጠቃሚን ሰርዝ ወይም አግድ"
        messageEn={`Remove "${deleteUserTarget?.nameEn || ''}" (${deleteUserTarget?.username || ''})? Users who own documents, signatures, or active tasks are automatically soft-deactivated to preserve audit integrity.`}
        messageAm={`"${deleteUserTarget?.nameAm || ''}" (${deleteUserTarget?.username || ''}) ይሰረዝ? ሰነዶች፣ ፊርማዎች ወይም ንቁ ተግባራት ያላቸው ተጠቃሚዎች የኦዲት ታሪክን ለመጠበቅ በራስ-ሰር ይታገዳሉ።`}
        confirmLabelEn="Confirm"
        confirmLabelAm="አረጋግጥ"
        variant="danger"
        onCancel={() => setDeleteUserTarget(null)}
        onConfirm={async () => {
          if (!deleteUserTarget) return;
          try {
            await onDeleteUser(deleteUserTarget.id);
            if (selectedUserId === deleteUserTarget.id) setSelectedUserId(null);
            setFeedback({
              type: 'success',
              text: pickText('የተጠቃሚ መለያ እርምጃ ተፈጽሟል።', 'User account removed or soft-deactivated.', lang),
            });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove user.' });
            throw err;
          }
        }}
      />
    </div>
  );
};
