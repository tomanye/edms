import React, { useMemo, useState } from 'react';
import {
  X,
  UserPlus,
  Users,
  Building2,
  Link2,
  Copy,
  Check,
  Lock,
  Globe,
  ShieldCheck,
  Trash2,
  Calendar,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { pickText } from '../lib/i18n';
import { canShareOrManageDoc, isIsoExpired } from '../lib/docPermissions';
import type {
  DmsState,
  DocumentLinkShareConfig,
  DocumentPermissionLevel,
  DocumentRecord,
  LanguageMode,
  RolePermissionMatrix,
  SharePrincipalType,
} from '../types/dms';

interface DocumentShareModalProps {
  document: DocumentRecord;
  state: DmsState;
  currentPermission: DocumentPermissionLevel | null;
  rolePerms: RolePermissionMatrix;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onClose: () => void;
  onAddShare: (
    docId: string,
    payload: {
      principalType: SharePrincipalType;
      principalId: string;
      permission: DocumentPermissionLevel;
      expiresAtIso?: string;
    }
  ) => Promise<void>;
  onUpdateShare: (
    docId: string,
    shareId: string,
    patch: { permission?: DocumentPermissionLevel; status?: 'Active' | 'Expired' | 'Revoked'; expiresAtIso?: string }
  ) => Promise<void>;
  onRevokeShare: (docId: string, shareId: string) => Promise<void>;
  onUpdateLinkShare: (
    docId: string,
    patch: Partial<DocumentLinkShareConfig>
  ) => Promise<void>;
  onRotateLinkToken?: (docId: string) => Promise<void>;
  onPreviewShareLink?: (token: string) => void;
}

export const DocumentShareModal: React.FC<DocumentShareModalProps> = ({
  document: doc,
  state,
  currentPermission,
  rolePerms,
  lang,
  useEthiopicNumerals,
  onClose,
  onAddShare,
  onUpdateShare,
  onRevokeShare,
  onUpdateLinkShare,
  onRotateLinkToken,
  onPreviewShareLink,
}) => {
  const [principalType, setPrincipalType] = useState<SharePrincipalType>('ad_user');
  const [selectedPrincipalId, setSelectedPrincipalId] = useState<string>(state.users[1]?.id || state.users[0]?.id || '');
  const [permission, setPermission] = useState<DocumentPermissionLevel>('Viewer');
  const [expiryDays, setExpiryDays] = useState<string>('none');
  const [customExpiry, setCustomExpiry] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [tab, setTab] = useState<'access' | 'audit'>('access');

  const sharingPolicy = state.settings.sharing;
  const canManage = canShareOrManageDoc(currentPermission, rolePerms);
  const isOwner = currentPermission === 'Owner';
  const externalLinkBlocked =
    doc.classification === 'Restricted' ||
    (doc.classification === 'Confidential' && !sharingPolicy.allowExternalLinkOnConfidential);
  const linkShare = doc.linkShare || {
    accessMode: sharingPolicy.defaultLinkAccessMode,
    linkPermission: sharingPolicy.defaultLinkPermission,
    linkToken: `midg-lnk-${doc.id}`,
    allowDownload: sharingPolicy.allowDownloadByDefault,
  };

  const principalOptions = useMemo(() => {
    if (principalType === 'ad_user' || principalType === 'user') {
      return state.users
        .filter((u) => (principalType === 'ad_user' ? u.authSource === 'Active Directory' : u.authSource === 'Local'))
        .map((u) => ({
          id: u.id,
          label: `${pickText(u.nameAm, u.nameEn, lang)} (${u.username})`,
          sub: `${u.email} · ${u.departmentEn}`,
        }));
    }
    if (principalType === 'group') {
      return (state.systemGroups || []).map((g) => ({
        id: g.id,
        label: pickText(g.nameAm, g.nameEn, lang),
        sub: `${g.adGroupCn || g.departmentEn} · ${g.memberCount} members`,
      }));
    }
    return state.departments.map((d) => ({
      id: d.organizationalUnit,
      label: pickText(d.nameAm, d.nameEn, lang),
      sub: d.organizationalUnit,
    }));
  }, [principalType, state.users, state.systemGroups, state.departments, lang]);

  const handleTypeSwitch = (nextType: SharePrincipalType) => {
    setPrincipalType(nextType);
    if (nextType === 'ad_user') {
      setSelectedPrincipalId(state.users.find((u) => u.authSource === 'Active Directory')?.id || '');
    } else if (nextType === 'user') {
      setSelectedPrincipalId(state.users.find((u) => u.authSource === 'Local')?.id || '');
    } else if (nextType === 'group') {
      setSelectedPrincipalId(state.systemGroups?.[0]?.id || '');
    } else {
      setSelectedPrincipalId(state.departments[0]?.organizationalUnit || '');
    }
  };

  const computeExpiryIso = (): string | undefined => {
    if (expiryDays === 'custom' && customExpiry) {
      return new Date(`${customExpiry}T23:59:59.000Z`).toISOString();
    }
    if (expiryDays !== 'none' && Number(expiryDays) > 0) {
      return new Date(Date.now() + Number(expiryDays) * 86400000).toISOString();
    }
    return undefined;
  };

  const handleSubmitShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPrincipalId || !canManage) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onAddShare(doc.id, {
        principalType,
        principalId: selectedPrincipalId,
        permission,
        expiresAtIso: computeExpiryIso(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update sharing');
    } finally {
      setSaving(false);
    }
  };

  const shareUrl = `${window.location.origin}/share/${encodeURIComponent(linkShare.linkToken)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Fallback ignored in restricted clipboard environments
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const shareAuditLogs = state.auditLogs.filter(
    (a) =>
      a.targetRef.includes(doc.refNumber) &&
      (a.action.includes('SHARE') || a.action.includes('LINK'))
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-tabular">
              <span>{doc.refNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{doc.classification}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-800 dark:text-emerald-400 font-semibold">
                {pickText('የእርስዎ ፈቃድ፡ ', 'Your Access: ', lang)}
                {currentPermission || 'None'}
              </span>
            </div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text truncate mt-0.5">
              {pickText('ሰነድ ማጋራት እና መዳረሻ መቆጣጠሪያ', 'Share & Manage Access', lang)} — {pickText(doc.titleAm, doc.titleEn, lang)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sharing dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 py-2 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('access')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'access'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {pickText('ተጋሪዎች እና አገናኝ', 'People, Groups & Link', lang)}
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'audit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {pickText('የማጋራት ኦዲት', 'Sharing Audit Trail', lang)} ({shareAuditLogs.length})
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {tab === 'access' ? (
            <>
              {/* Add Share Form */}
              {canManage ? (
                <form onSubmit={handleSubmitShare} className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'ad_user' as const, icon: ShieldCheck, label: pickText('AD ተጠቃሚ', 'AD User', lang), enabled: true },
                        { id: 'user' as const, icon: UserPlus, label: pickText('የአካባቢ ተጠቃሚ', 'Local User', lang), enabled: true },
                        { id: 'group' as const, icon: Users, label: pickText('ቡድን', 'System Group', lang), enabled: sharingPolicy.allowAdGroupSharing },
                        { id: 'org_unit' as const, icon: Building2, label: pickText('ክፍል / OU', 'Org Unit', lang), enabled: sharingPolicy.allowOuSharing },
                      ]
                    )
                      .filter((t) => t.enabled)
                      .map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleTypeSwitch(t.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                            principalType === t.id
                              ? 'bg-emerald-800 text-white border-emerald-800'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={selectedPrincipalId}
                      onChange={(e) => setSelectedPrincipalId(e.target.value)}
                      className="sm:col-span-6 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-xs"
                    >
                      {principalOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={permission}
                      onChange={(e) => setPermission(e.target.value as DocumentPermissionLevel)}
                      className="sm:col-span-3 px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium"
                    >
                      <option value="Viewer">Viewer (Read/Download)</option>
                      <option value="Commenter">Commenter (Annotate)</option>
                      <option value="Editor">Editor (Edit/Manage)</option>
                      {isOwner && <option value="Owner">Owner (Full Control)</option>}
                    </select>

                    <button
                      type="submit"
                      disabled={saving || !selectedPrincipalId}
                      className="sm:col-span-3 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-md disabled:opacity-50 whitespace-nowrap"
                    >
                      {saving ? pickText('በማጋራት ላይ...', 'Sharing...', lang) : pickText('አጋራ', 'Grant Access', lang)}
                    </button>
                  </div>

                  {/* Optional Access Expiration */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{pickText('የመዳረሻ ጊዜ ገደብ፡', 'Access Expiration:', lang)}</span>
                    <select
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(e.target.value)}
                      className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      <option value="none">{pickText('ገደብ የለሽ', 'No expiration', lang)}</option>
                      <option value="7">7 days</option>
                      <option value="30">30 days</option>
                      <option value="90">90 days</option>
                      <option value="custom">Custom date</option>
                    </select>
                    {expiryDays === 'custom' && (
                      <input
                        type="date"
                        value={customExpiry}
                        onChange={(e) => setCustomExpiry(e.target.value)}
                        className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    )}
                  </div>
                </form>
              ) : (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    {pickText(
                      'ይህን ሰነድ የማጋራት ቅንብር ለመቀየር የOwner ወይም Editor ፈቃድ ያስፈልጋል።',
                      'Owner or Editor permissions are required to modify sharing settings.',
                      lang
                    )}
                  </span>
                </div>
              )}

              {/* People & Groups with Access */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {pickText('መዳረሻ ያላቸው ሰዎች እና ቡድኖች', 'People & Groups with Access', lang)}
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {/* Document Primary Owner */}
                  <div className="p-3 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/30">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 ethiopic-text truncate">
                        {pickText(doc.ownerNameAm, doc.ownerNameEn, lang)}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {pickText(doc.departmentAm, doc.departmentEn, lang)} · Primary Document Owner
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 shrink-0">
                      Owner
                    </span>
                  </div>

                  {/* Shared Principals */}
                  {(doc.shares || []).length === 0 ? (
                    <div className="p-4 text-center text-slate-500">
                      {pickText('እስካሁን ለሌሎች ተጠቃሚዎች አልተጋራም', 'Not shared with additional users or groups yet.', lang)}
                    </div>
                  ) : (
                    (doc.shares || []).map((share) => {
                      const expired = isIsoExpired(share.expiresAtIso);
                      const effectiveStatus = share.status === 'Revoked' ? 'Revoked' : expired ? 'Expired' : 'Active';
                      return (
                        <div key={share.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-900 dark:text-slate-100 ethiopic-text truncate">
                              {pickText(share.principalNameAm, share.principalNameEn, lang)}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                              <span>{share.principalSubtitle || share.principalType}</span>
                              <span aria-hidden="true">·</span>
                              <DualDateDisplay iso={share.sharedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                              {share.expiresAtIso && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className={expired ? 'text-red-600 font-medium' : 'text-amber-700 dark:text-amber-400'}>
                                    {expired ? 'Expired' : 'Expires'}{' '}
                                    <DualDateDisplay iso={share.expiresAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  effectiveStatus === 'Active'
                                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                    : 'text-red-600 font-medium'
                                }
                              >
                                {effectiveStatus}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {canManage ? (
                              <>
                                <select
                                  value={share.permission}
                                  onChange={(e) =>
                                    onUpdateShare(doc.id, share.id, {
                                      permission: e.target.value as DocumentPermissionLevel,
                                      status: 'Active',
                                    })
                                  }
                                  className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-xs"
                                >
                                  <option value="Viewer">Viewer</option>
                                  <option value="Commenter">Commenter</option>
                                  <option value="Editor">Editor</option>
                                  {isOwner && <option value="Owner">Owner</option>}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => onRevokeShare(doc.id, share.id)}
                                  title="Revoke access"
                                  className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {share.permission}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* General Link Access */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {linkShare.accessMode === 'Restricted' ? (
                      <Lock className="w-3.5 h-3.5 text-slate-600" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-emerald-700" />
                    )}
                    <span>{pickText('አጠቃላይ የአገናኝ መዳረሻ', 'General Link Access', lang)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onPreviewShareLink && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPreviewShareLink(linkShare.linkToken);
                        }}
                        title={pickText('የውጭ ማጋሪያ ገጽን ይመልከቱ', 'Preview external share viewer', lang)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:border-emerald-700 font-medium whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>{pickText('ቅድመ-ዕይታ', 'Preview', lang)}</span>
                      </button>
                    )}
                    {canManage && onRotateLinkToken && (
                      <button
                        type="button"
                        disabled={rotating}
                        onClick={async () => {
                          setErrorMsg(null);
                          setRotating(true);
                          try {
                            await onRotateLinkToken(doc.id);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : 'Failed to rotate link token');
                          } finally {
                            setRotating(false);
                          }
                        }}
                        title={pickText('አዲስ ቶከን ይፍጠሩ (የቀድሞውን ይሰርዛል)', 'Regenerate link token (invalidates old URLs)', lang)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:border-amber-600 font-medium whitespace-nowrap disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
                        <span>{pickText('ቶከን ቀይር', 'Rotate Link', lang)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:border-emerald-700 font-medium whitespace-nowrap"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? pickText('ተቀድቷል', 'Link Copied', lang) : pickText('አገናኝ ቅዳ', 'Copy Link', lang)}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    disabled={!canManage}
                    value={linkShare.accessMode}
                    onChange={async (e) => {
                      setErrorMsg(null);
                      try {
                        await onUpdateLinkShare(doc.id, {
                          accessMode: e.target.value as DocumentLinkShareConfig['accessMode'],
                        });
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Policy restriction');
                      }
                    }}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-60"
                  >
                    <option value="Restricted">Restricted (Shared Only)</option>
                    <option value="Ministry Domain">Ministry Domain (MIDG)</option>
                    <option value="Anyone with Link" disabled={externalLinkBlocked}>
                      Anyone with Link {externalLinkBlocked ? '(Blocked by Policy)' : ''}
                    </option>
                  </select>

                  <select
                    disabled={!canManage || linkShare.accessMode === 'Restricted'}
                    value={linkShare.linkPermission}
                    onChange={(e) =>
                      onUpdateLinkShare(doc.id, {
                        linkPermission: e.target.value as DocumentLinkShareConfig['linkPermission'],
                      })
                    }
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-50"
                  >
                    <option value="Viewer">Viewer</option>
                    <option value="Commenter">Commenter</option>
                    <option value="Editor">Editor</option>
                  </select>

                  <label className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={linkShare.allowDownload}
                      onChange={(e) =>
                        onUpdateLinkShare(doc.id, { allowDownload: e.target.checked })
                      }
                    />
                    <span>{pickText('ማውረድ ፍቀድ', 'Allow download', lang)}</span>
                  </label>
                </div>

                {canManage && linkShare.accessMode !== 'Restricted' && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <span>{pickText('የአገናኝ ጊዜ ገደብ፡', 'Link Expiration:', lang)}</span>
                    <input
                      type="date"
                      value={linkShare.expiresAtIso ? linkShare.expiresAtIso.slice(0, 10) : ''}
                      onChange={(e) =>
                        onUpdateLinkShare(doc.id, {
                          expiresAtIso: e.target.value ? `${e.target.value}T23:59:59.000Z` : '',
                        })
                      }
                      className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                    />
                  </div>
                )}

                <div className="p-2 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded font-mono-tabular text-[11px] text-slate-500 flex items-center justify-between gap-2 truncate">
                  <span className="truncate">{shareUrl}</span>
                  <button type="button" onClick={handleCopyLink} className="text-emerald-800 dark:text-emerald-400 shrink-0">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                {(linkShare.viewCount ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {pickText('የውጭ ዕይታዎች፡', 'External views:', lang)}{' '}
                      <strong className="font-mono-tabular text-slate-700 dark:text-slate-200">
                        {linkShare.viewCount}
                      </strong>
                    </span>
                    {linkShare.lastAccessedAtIso && (
                      <span className="inline-flex items-center gap-1">
                        <span>{pickText('መጨረሻ የታየበት፡', 'Last accessed:', lang)}</span>
                        <DualDateDisplay
                          iso={linkShare.lastAccessedAtIso}
                          useEthiopicNumerals={useEthiopicNumerals}
                          compact
                        />
                      </span>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Sharing & Permission Audit History */
            <div className="space-y-2">
              {shareAuditLogs.length === 0 ? (
                <div className="p-6 text-center text-slate-500">
                  {pickText('ለዚህ ሰነድ የተመዘገበ የማጋራት ኦዲት የለም', 'No sharing audit entries recorded for this document yet.', lang)}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {shareAuditLogs.map((a) => (
                    <div key={a.id} className="p-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                          {a.action}
                        </span>
                        <DualDateDisplay iso={a.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                      </div>
                      <div className="text-slate-800 dark:text-slate-200 ethiopic-text">
                        {pickText(a.detailsAm, a.detailsEn, lang)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pickText(a.actorNameAm, a.actorNameEn, lang)}
                        {a.afterState ? ` · ${a.afterState}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
