import React, { useState } from 'react';
import { RefreshCw, Server, CheckCircle2, AlertTriangle, XCircle, Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DualDateDisplay } from '../../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../../components/StatusBanner';
import { pickText } from '../../lib/i18n';
import type { ActiveDirectoryConfig, DmsState, LanguageMode, RolePermissionMatrix } from '../../types/dms';

interface ActiveDirectoryViewProps {
  state: DmsState;
  mode: 'integration' | 'sync';
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onUpdateAdConfig: (patch: Partial<ActiveDirectoryConfig>) => Promise<void>;
  onTriggerAdSync: () => Promise<void>;
  onAddAdMapping: (payload: { adGroupCn: string; roleId: string; organizationalUnit: string }) => Promise<void>;
  onUpdateAdMapping: (
    id: string,
    patch: { adGroupCn?: string; roleId?: string; organizationalUnit?: string }
  ) => Promise<void>;
  onDeleteAdMapping: (id: string) => Promise<void>;
}

export const ActiveDirectoryView: React.FC<ActiveDirectoryViewProps> = ({
  state,
  mode,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onUpdateAdConfig,
  onTriggerAdSync,
  onAddAdMapping,
  onUpdateAdMapping,
  onDeleteAdMapping,
}) => {
  const { adConfig } = state;
  const [syncing, setSyncing] = useState(false);
  const [newGroupCn, setNewGroupCn] = useState('');
  const [newRoleId, setNewRoleId] = useState(state.rbacMatrix[0]?.roleId || 'staff_officer');
  const [newOu, setNewOu] = useState(adConfig.selectedOus[0] || '');
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [editGroupCn, setEditGroupCn] = useState('');
  const [editRoleId, setEditRoleId] = useState('');
  const [editOu, setEditOu] = useState('');
  const [deleteMappingTarget, setDeleteMappingTarget] = useState<{ id: string; adGroupCn: string } | null>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);

  const canManage = rolePerms.moduleMatrix.systemAdministration.manage || rolePerms.moduleMatrix.userManagement.manage;

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await onTriggerAdSync();
      setFeedback({ type: 'success', text: pickText('የAD ማመሳሰል ተጠናቋል።', 'Active Directory synchronization completed.', lang) });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Synchronization failed.' });
    } finally {
      setSyncing(false);
    }
  };

  const toggleOu = (ou: string) => {
    const exists = adConfig.selectedOus.includes(ou);
    const next = exists ? adConfig.selectedOus.filter((x) => x !== ou) : [...adConfig.selectedOus, ou];
    onUpdateAdConfig({ selectedOus: next });
  };

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      {/* Connection Status & Manual Sync Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Server className="w-5 h-5 text-emerald-800 dark:text-emerald-400 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <span>{pickText('የActive Directory ውህደት', 'Active Directory Domain Connection', lang)}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {adConfig.connected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
            <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
              Domain: {adConfig.domain} · Server: {adConfig.serverUrl}
            </div>
            <div className="text-xs text-slate-500">
              {pickText('የመጨረሻ ማመሳሰል፡ ', 'Last Synchronization: ', lang)}
              <DualDateDisplay iso={adConfig.lastSyncIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!canManage || syncing}
          onClick={handleManualSync}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? pickText('በማመሳሰል ላይ...', 'Synchronizing...', lang) : pickText('አሁን አመሳስል', 'Synchronize Now', lang)}</span>
        </button>
      </div>

      {/* Integration Settings & OU Selection */}
      {mode === 'integration' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የOrganizational Unit (OU) ምርጫ', 'Organizational Unit (OU) Synchronization Scope', lang)}
            </h3>
            <div className="space-y-2 text-xs">
              {adConfig.availableOus.map((ou) => (
                <label
                  key={ou}
                  className="flex items-center gap-2.5 p-2.5 border border-slate-100 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={adConfig.selectedOus.includes(ou)}
                    onChange={() => toggleOu(ou)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-mono-tabular text-slate-800 dark:text-slate-200">{ou}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የAD ቡድን ወደ ሚና ማገናኛ (Group Mapping)', 'AD Group-to-Application-Role Mapping', lang)}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {adConfig.groupMappings.map((gm) =>
                editingMappingId === gm.id ? (
                  <div key={gm.id} className="py-2.5 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editGroupCn}
                        onChange={(e) => setEditGroupCn(e.target.value)}
                        className="px-2 py-1 font-mono-tabular bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                      />
                      <select
                        value={editRoleId}
                        onChange={(e) => setEditRoleId(e.target.value)}
                        className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        {state.rbacMatrix.map((r) => (
                          <option key={r.roleId} value={r.roleId}>
                            {r.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={editOu}
                        onChange={(e) => setEditOu(e.target.value)}
                        className="flex-1 px-2 py-1 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        {adConfig.availableOus.map((ou) => (
                          <option key={ou} value={ou}>
                            {ou}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!editGroupCn.trim()) return;
                          try {
                            await onUpdateAdMapping(gm.id, {
                              adGroupCn: editGroupCn.trim(),
                              roleId: editRoleId,
                              organizationalUnit: editOu,
                            });
                            setEditingMappingId(null);
                            setFeedback({ type: 'success', text: pickText('የAD ግንኙነት ተዘምኗል።', 'AD group mapping updated.', lang) });
                          } catch (err) {
                            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update mapping.' });
                          }
                        }}
                        className="p-1.5 bg-emerald-800 text-white rounded hover:bg-emerald-900"
                        title="Save"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMappingId(null)}
                        className="p-1.5 border border-slate-300 dark:border-slate-700 rounded text-slate-500"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={gm.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {gm.adGroupCn}
                      </div>
                      <div className="text-slate-500">
                        → Role: <span className="text-emerald-800 dark:text-emerald-400 font-medium">{gm.roleId}</span>
                        {gm.organizationalUnit && (
                          <span className="ml-2 font-mono-tabular text-[10px] text-slate-400">
                            ({gm.organizationalUnit})
                          </span>
                        )}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMappingId(gm.id);
                            setEditGroupCn(gm.adGroupCn);
                            setEditRoleId(gm.roleId);
                            setEditOu(gm.organizationalUnit || adConfig.availableOus[0] || '');
                          }}
                          className="p-1 text-slate-400 hover:text-emerald-700"
                          title="Edit mapping"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteMappingTarget({ id: gm.id, adGroupCn: gm.adGroupCn })}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Delete mapping"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>

            {canManage && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newGroupCn.trim()) return;
                  try {
                    await onAddAdMapping({
                      adGroupCn: newGroupCn.trim(),
                      roleId: newRoleId,
                      organizationalUnit: newOu,
                    });
                    setNewGroupCn('');
                    setFeedback({ type: 'success', text: pickText('የAD ግንኙነት ተጨምሯል።', 'AD group mapping added.', lang) });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to add mapping.' });
                  }
                }}
                className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
              >
                <input
                  type="text"
                  value={newGroupCn}
                  onChange={(e) => setNewGroupCn(e.target.value)}
                  placeholder="CN=MIDG_New_Group"
                  className="px-2.5 py-1.5 font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
                <select
                  value={newRoleId}
                  onChange={(e) => setNewRoleId(e.target.value)}
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                >
                  {state.rbacMatrix.map((r) => (
                    <option key={r.roleId} value={r.roleId}>
                      {r.labelEn}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-900 text-white rounded hover:bg-emerald-800"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Mapping
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {/* Synchronization Errors */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የማመሳሰል ስህተቶች እና በመጠባበቅ ላይ ያሉ መለያዎች', 'Synchronization Warnings & Errors', lang)}
          </h3>
          <span className="text-xs font-mono-tabular text-slate-500">{adConfig.syncErrors.length} items</span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {adConfig.syncErrors.map((err) => (
            <div key={err.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {err.status === 'Resolved' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Synchronized
                    </span>
                  ) : err.status === 'Pending' ? (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Pending
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                      <XCircle className="w-3.5 h-3.5" /> Failed
                    </span>
                  )}
                  <span className="font-mono-tabular font-semibold">{err.username}</span>
                  <span className="font-mono-tabular text-slate-500">{err.organizationalUnit}</span>
                </div>
                <div className="ethiopic-text text-slate-700 dark:text-slate-300">
                  {pickText(err.reasonAm, err.reasonEn, lang)}
                </div>
              </div>
              <DualDateDisplay iso={err.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
            </div>
          ))}
        </div>
      </section>

      {/* Synchronization History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {pickText('የማመሳሰል ታሪክ', 'Synchronization Execution History', lang)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">{pickText('ሰዓት (EC/GC)', 'Timestamp', lang)}</th>
                <th className="py-2.5 px-3">{pickText('አስጀማሪ', 'Triggered By', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ሁኔታ', 'Status', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ውጤት', 'Metrics', lang)}</th>
                <th className="py-2.5 px-4">{pickText('ማጠቃለያ', 'Summary', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {adConfig.syncHistory.map((h) => (
                <tr key={h.id}>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <DualDateDisplay iso={h.startedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </td>
                  <td className="py-3 px-3">{pickText(h.triggeredByAm, h.triggeredByEn, lang)}</td>
                  <td className="py-3 px-3 font-medium">
                    <span
                      className={
                        h.status === 'Success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : h.status === 'Partial Warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700'
                      }
                    >
                      {h.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono-tabular">
                    +{h.usersCreated} / ↻{h.usersUpdated} / ⚠{h.errorsCount}
                  </td>
                  <td className="py-3 px-4 ethiopic-text">{pickText(h.summaryAm, h.summaryEn, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ConfirmDialog
        open={Boolean(deleteMappingTarget)}
        lang={lang}
        titleEn="Remove AD Group Mapping"
        titleAm="የAD ቡድን ግንኙነት ሰርዝ"
        messageEn={`Remove role mapping for "${deleteMappingTarget?.adGroupCn || ''}"?`}
        messageAm={`ለ"${deleteMappingTarget?.adGroupCn || ''}" የተመደበውን ሚና ግንኙነት ማስወገድ ይፈልጋሉ?`}
        confirmLabelEn="Remove"
        confirmLabelAm="አስወግድ"
        variant="danger"
        onCancel={() => setDeleteMappingTarget(null)}
        onConfirm={async () => {
          if (!deleteMappingTarget) return;
          try {
            await onDeleteAdMapping(deleteMappingTarget.id);
            setFeedback({ type: 'success', text: pickText('የAD ግንኙነት ተሰርዟል።', 'AD group mapping removed.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove mapping.' });
            throw err;
          }
        }}
      />
    </div>
  );
};
