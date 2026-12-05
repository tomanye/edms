import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Bookmark,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  PenTool,
  Phone,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { AvatarCaptureModal } from '../components/AvatarCaptureModal';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { ProfileActivityLog } from '../components/ProfileActivityLog';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { pickText } from '../lib/i18n';
import type {
  DmsState,
  LanguageMode,
  MainModule,
  RolePermissionMatrix,
  UserAccount,
} from '../types/dms';

export interface UpdateProfilePayload {
  nameEn?: string;
  nameAm?: string;
  email?: string;
  jobTitleEn?: string;
  jobTitleAm?: string;
  phone?: string;
  officeLocation?: string;
  bioEn?: string;
  mfaEnabled?: boolean;
  avatarDataUrl?: string | null;
}

interface ProfileModuleProps {
  state: DmsState;
  activeUser: UserAccount;
  rolePerms: RolePermissionMatrix;
  subItem: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onNavigate: (mod: MainModule, sub: string) => void;
  onUpdateProfile: (userId: string, payload: UpdateProfilePayload) => Promise<void>;
  onUpdateSignature: (userId: string, signatureDataUrl: string | null) => Promise<void>;
  onChangePassword: (
    userId: string,
    payload: { currentPassword?: string; newPassword: string; confirmPassword: string }
  ) => Promise<void>;
}

type ProfileTab = 'overview' | 'signature' | 'security' | 'activity';

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  documentManagement: 'Document Management',
  documentVersionHistory: 'Version History',
  correspondence: 'Correspondence',
  sopManagement: 'SOP Governance',
  workflows: 'Workflows',
  committeeMeetings: 'Committee Meetings',
  notifications: 'Notifications',
  reportsAudit: 'Reports & Audit',
  fileManager: 'File Manager',
  userManagement: 'User Management',
  systemAdministration: 'System Administration',
};

export const ProfileModule: React.FC<ProfileModuleProps> = ({
  state,
  activeUser,
  rolePerms,
  subItem,
  lang,
  useEthiopicNumerals,
  onNavigate,
  onUpdateProfile,
  onUpdateSignature,
  onChangePassword,
}) => {
  const resolveTab = (sub: string): ProfileTab => {
    if (sub === 'signature' || sub === 'security' || sub === 'activity') return sub;
    return 'overview';
  };
  const [tab, setTab] = useState<ProfileTab>(() => resolveTab(subItem));
  useEffect(() => {
    setTab(resolveTab(subItem));
  }, [subItem]);

  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable profile fields synced with activeUser (when switching roles too)
  const [nameEn, setNameEn] = useState(activeUser.nameEn);
  const [nameAm, setNameAm] = useState(activeUser.nameAm);
  const [email, setEmail] = useState(activeUser.email);
  const [jobTitleEn, setJobTitleEn] = useState(activeUser.jobTitleEn || '');
  const [jobTitleAm, setJobTitleAm] = useState(activeUser.jobTitleAm || '');
  const [phone, setPhone] = useState(activeUser.phone || '');
  const [officeLocation, setOfficeLocation] = useState(activeUser.officeLocation || '');
  const [bioEn, setBioEn] = useState(activeUser.bioEn || '');

  useEffect(() => {
    setNameEn(activeUser.nameEn);
    setNameAm(activeUser.nameAm);
    setEmail(activeUser.email);
    setJobTitleEn(activeUser.jobTitleEn || '');
    setJobTitleAm(activeUser.jobTitleAm || '');
    setPhone(activeUser.phone || '');
    setOfficeLocation(activeUser.officeLocation || '');
    setBioEn(activeUser.bioEn || '');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setFeedback(null);
  }, [activeUser]);

  // Change Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  const minPwLength = Math.max(8, state.settings.security?.passwordMinLength || 12);
  const requireSpecialPw = state.settings.security?.requireSpecialChars !== false;
  const hasExistingPassword = Boolean(activeUser.hasLocalPassword);

  const pwChecks = useMemo(() => {
    const lengthOk = newPassword.length >= minPwLength;
    const upperOk = /[A-Z]/.test(newPassword);
    const lowerOk = /[a-z]/.test(newPassword);
    const digitOk = /[0-9]/.test(newPassword);
    const specialOk = !requireSpecialPw || /[^A-Za-z0-9]/.test(newPassword);
    const noUsernameOk =
      !newPassword ||
      !activeUser.username ||
      !newPassword.toLowerCase().includes(activeUser.username.toLowerCase());
    const matchOk = Boolean(newPassword) && newPassword === confirmPassword;
    const score = [lengthOk, upperOk, lowerOk, digitOk, requireSpecialPw ? specialOk : true].filter(Boolean).length;
    const allValid = lengthOk && upperOk && lowerOk && digitOk && specialOk && noUsernameOk && matchOk;
    return { lengthOk, upperOk, lowerOk, digitOk, specialOk, noUsernameOk, matchOk, score, allValid };
  }, [newPassword, confirmPassword, minPwLength, requireSpecialPw, activeUser.username]);

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwChecks.allValid) return;
    if (hasExistingPassword && !currentPassword) return;
    setPwSaving(true);
    setFeedback(null);
    try {
      await onChangePassword(activeUser.id, {
        currentPassword: hasExistingPassword ? currentPassword : undefined,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPw(false);
      setShowNewPw(false);
      setShowConfirmPw(false);
      setFeedback({
        type: 'success',
        text: pickText(
          'የይለፍ ቃልዎ በተሳካ ሁኔታ ተዘምኗል።',
          'Your account password has been updated securely.',
          lang
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update password.',
      });
    } finally {
      setPwSaving(false);
    }
  };

  // Avatar camera/upload modal state
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  // Signature pad refs & state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigUploadRef = useRef<HTMLInputElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);

  // Personal summaries
  const myCheckedOutDocs = useMemo(() => {
    const now = Date.now();
    return state.documents.filter((d) => {
      if (d.status === 'Trashed' || !d.checkedOutBy) return false;
      if (d.checkedOutBy.lockedByUserId !== activeUser.id) return false;
      if (d.checkedOutBy.expiresAtIso) {
        const exp = Date.parse(d.checkedOutBy.expiresAtIso);
        if (Number.isFinite(exp) && exp <= now) return false;
      }
      return true;
    });
  }, [state.documents, activeUser.id]);

  const myOwnedDocsCount = useMemo(
    () => state.documents.filter((d) => d.status !== 'Trashed' && d.ownerId === activeUser.id).length,
    [state.documents, activeUser.id]
  );

  const myPendingTasks = useMemo(
    () =>
      state.workflows.filter(
        (w) =>
          (w.status === 'Pending' || w.status === 'Escalated') &&
          (w.assigneeEn === activeUser.nameEn || w.assigneeAm === activeUser.nameAm)
      ),
    [state.workflows, activeUser.nameEn, activeUser.nameAm]
  );

  const mySavedFilters = useMemo(
    () => (state.savedDocumentFilters || []).filter((f) => f.ownerId === activeUser.id),
    [state.savedDocumentFilters, activeUser.id]
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateProfile(activeUser.id, {
        nameEn: nameEn.trim(),
        nameAm: nameAm.trim(),
        email: email.trim(),
        jobTitleEn: jobTitleEn.trim(),
        jobTitleAm: jobTitleAm.trim(),
        phone: phone.trim(),
        officeLocation: officeLocation.trim(),
        bioEn: bioEn.trim(),
      });
      setFeedback({
        type: 'success',
        text: pickText('የመገለጫ መረጃዎ ተዘምኗል።', 'Your profile details have been updated.', lang),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAvatar = async (dataUrl: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateProfile(activeUser.id, { avatarDataUrl: dataUrl });
      setFeedback({
        type: 'success',
        text: pickText('የመገለጫ ፎቶ ተዘምኗል።', 'Profile photo updated.', lang),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateProfile(activeUser.id, { avatarDataUrl: null });
      setFeedback({
        type: 'success',
        text: pickText('የመገለጫ ፎቶ ተወግዷል።', 'Profile photo removed.', lang),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to remove photo.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMfa = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateProfile(activeUser.id, { mfaEnabled: !activeUser.mfaEnabled });
      setFeedback({
        type: 'success',
        text: !activeUser.mfaEnabled
          ? pickText('ባለሁለት ደረጃ ማረጋገጫ (MFA) ነቅቷል።', 'Multi-factor authentication enabled.', lang)
          : pickText('ባለሁለት ደረጃ ማረጋገጫ (MFA) ጠፍቷል።', 'Multi-factor authentication disabled.', lang),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update MFA.' });
    } finally {
      setSaving(false);
    }
  };

  // Signature canvas handlers
  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleSaveCanvasSignature = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const dataUrl = canvas.toDataURL('image/png');
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateSignature(activeUser.id, dataUrl);
      handleClearCanvas();
      setFeedback({
        type: 'success',
        text: pickText('ዲጂታል ፊርማዎ ተቀምጧል።', 'Digital signature saved to your profile.', lang),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save signature.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSignature = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'image/png') {
      setFeedback({
        type: 'error',
        text: pickText('PNG ፊርማ ምስል ብቻ ይምረጡ።', 'Please upload a transparent or white-background PNG signature.', lang),
      });
      return;
    }
    if (file.size > 240 * 1024) {
      setFeedback({
        type: 'error',
        text: pickText('የፊርማ ፋይል ከ240 KB መብለጥ የለበትም።', 'Signature image must be 240 KB or smaller.', lang),
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setSaving(true);
      setFeedback(null);
      try {
        await onUpdateSignature(activeUser.id, dataUrl);
        setFeedback({
          type: 'success',
          text: pickText('ዲጂታል ፊርማዎ ተጫኗል።', 'Uploaded signature saved to your profile.', lang),
        });
      } catch (err) {
        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Signature upload failed.' });
      } finally {
        setSaving(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearStoredSignature = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateSignature(activeUser.id, null);
      setFeedback({
        type: 'success',
        text: pickText('የተቀመጠው ፊርማ ተሰርዟል።', 'Stored signature removed.', lang),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to clear signature.' });
    } finally {
      setSaving(false);
    }
  };

  const switchTab = (next: ProfileTab) => {
    setTab(next);
    onNavigate('profile', next);
  };

  return (
    <div className="space-y-6">
      {/* Institutional Profile Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {activeUser.avatarDataUrl ? (
                <img
                  src={activeUser.avatarDataUrl}
                  alt={activeUser.nameEn}
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-emerald-800 text-white flex items-center justify-center text-lg font-bold tracking-tight">
                  {getInitials(activeUser.nameEn)}
                </div>
              )}
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                title={pickText('በካሜራ አንሳ ወይም ፎቶ ጫን', 'Take photo or upload avatar', lang)}
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-700 flex items-center justify-center shadow-sm"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {pickText(activeUser.nameAm, activeUser.nameEn, lang)}
                </h1>
                <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {pickText(rolePerms.labelAm, rolePerms.labelEn, lang)}
                </span>
                <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {activeUser.clearanceLevel}
                </span>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'am' ? activeUser.nameEn : activeUser.nameAm}
                {(activeUser.jobTitleEn || activeUser.jobTitleAm) && (
                  <> · {pickText(activeUser.jobTitleAm || activeUser.jobTitleEn || '', activeUser.jobTitleEn || activeUser.jobTitleAm || '', lang)}</>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                <span className="font-mono-tabular">@{activeUser.username}</span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3 h-3" />
                  {activeUser.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  {pickText(activeUser.departmentAm, activeUser.departmentEn, lang)}
                </span>
                {activeUser.mfaEnabled && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    MFA Active
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            <div className="inline-flex items-center gap-1.5">
              <span>{pickText('መጨረሻ የገቡበት፡', 'Last sign-in:', lang)}</span>
              <DualDateDisplay
                iso={activeUser.lastLoginIso}
                useEthiopicNumerals={useEthiopicNumerals}
                includeTime
                compact
              />
            </div>
            <div className="font-mono-tabular">
              {activeUser.authSource} · {activeUser.organizationalUnit}
            </div>
            {activeUser.avatarDataUrl && (
              <button
                type="button"
                onClick={() => void handleRemoveAvatar()}
                disabled={saving}
                className="text-[11px] text-rose-700 dark:text-rose-400 hover:underline"
              >
                {pickText('ፎቶ አስወግድ', 'Remove photo', lang)}
              </button>
            )}
          </div>
        </div>

        {/* Quick stats strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onNavigate('documents', 'my')}
            className="text-left p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-700 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{pickText('የኔ ሰነዶች', 'Owned Records', lang)}</span>
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {myOwnedDocsCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('documents', 'all')}
            className="text-left p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-700 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>{pickText('የተቆለፉ ሰነዶቼ', 'Checked Out by Me', lang)}</span>
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {myCheckedOutDocs.length}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workflows', 'my_tasks')}
            className="text-left p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-700 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{pickText('በመጠባበቅ ላይ ያሉ ስራዎች', 'Pending Tasks', lang)}</span>
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {myPendingTasks.length}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('documents', 'all')}
            className="text-left p-3 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-700 transition-colors"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{pickText('የተቀመጡ ማጣሪያዎች', 'Saved Filters', lang)}</span>
            </div>
            <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
              {mySavedFilters.length}
            </div>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            { id: 'overview', icon: User, am: 'የግል መረጃ', en: 'Profile Details' },
            { id: 'signature', icon: PenTool, am: 'ዲጂታል ፊርማ', en: 'Digital Signature' },
            { id: 'security', icon: Shield, am: 'ደህንነት እና ፈቃዶች', en: 'Security & Permissions' },
            { id: 'activity', icon: Activity, am: 'የቅርብ ጊዜ እንቅስቃሴ', en: 'My Activity' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors ${
                active
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{pickText(item.am, item.en, lang)}</span>
            </button>
          );
        })}
      </div>

      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* TAB 1: Profile Details */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pickText('የግል እና የስራ መረጃ', 'Personal & Contact Details', lang)}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {activeUser.authSource === 'Active Directory'
                    ? pickText(
                        'ይህ መለያ ከActive Directory ጋር የተገናኘ ነው፤ ሚናዎች እና የደህንነት ደረጃ በአስተዳዳሪ ብቻ ይቀየራሉ።',
                        'Linked to Active Directory. Role, department, and clearance are managed by administrators.',
                        lang
                      )
                    : pickText(
                        'የመገለጫ እና የመገኛ መረጃዎን እዚህ ያዘምኑ።',
                        'Keep your display name, title, and contact details up to date.',
                        lang
                      )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('ሙሉ ስም (እንግሊዝኛ)', 'Full Name (English)', lang)} *
                </span>
                <input
                  type="text"
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('ሙሉ ስም (አማርኛ)', 'Full Name (Amharic)', lang)} *
                </span>
                <input
                  type="text"
                  required
                  lang="am"
                  value={nameAm}
                  onChange={(e) => setNameAm(e.target.value)}
                  className="w-full px-3 py-2 ethiopic-text bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('ኢሜይል', 'Official Email', lang)} *
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                  <Phone className="w-3 h-3 text-slate-400" />
                  <span>{pickText('ስልክ ቁጥር', 'Phone / Extension', lang)}</span>
                </span>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251 11 ..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('የስራ መደብ (እንግሊዝኛ)', 'Job Title (English)', lang)}
                </span>
                <input
                  type="text"
                  value={jobTitleEn}
                  onChange={(e) => setJobTitleEn(e.target.value)}
                  placeholder="e.g., Senior Records Officer"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('የስራ መደብ (አማርኛ)', 'Job Title (Amharic)', lang)}
                </span>
                <input
                  type="text"
                  lang="am"
                  value={jobTitleAm}
                  onChange={(e) => setJobTitleAm(e.target.value)}
                  placeholder="ለምሳሌ፡ ከፍተኛ የመዝገብ ባለሙያ"
                  className="w-full px-3 py-2 ethiopic-text bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" />
                  <span>{pickText('የቢሮ አድራሻ', 'Office Location', lang)}</span>
                </span>
                <input
                  type="text"
                  value={officeLocation}
                  onChange={(e) => setOfficeLocation(e.target.value)}
                  placeholder="e.g., HQ Building B, Floor 4, Room 412"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('አጭር ማብራሪያ', 'Role Summary / Bio', lang)}
                </span>
                <textarea
                  rows={3}
                  value={bioEn}
                  onChange={(e) => setBioEn(e.target.value)}
                  placeholder="Brief description of responsibilities and areas of oversight..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? pickText('በማስቀመጥ ላይ...', 'Saving...', lang)
                    : pickText('ለውጦችን አስቀምጥ', 'Save Profile', lang)}
                </span>
              </button>
            </div>
          </form>

          {/* Right column: Active Check-outs & Pending Tasks */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>{pickText('የተቆለፉ ሰነዶቼ', 'My Checked-Out Locks', lang)}</span>
                </h3>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {myCheckedOutDocs.length}
                </span>
              </div>
              {myCheckedOutDocs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {pickText('በአሁኑ ጊዜ የቆለፉት ሰነድ የለም።', 'You have no active check-out locks.', lang)}
                </p>
              ) : (
                <div className="space-y-2">
                  {myCheckedOutDocs.slice(0, 5).map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onNavigate('documents', 'all')}
                      className="w-full text-left p-2.5 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-700 text-xs space-y-0.5"
                    >
                      <div className="font-mono-tabular text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                        {doc.refNumber}
                      </div>
                      <div className="truncate text-slate-600 dark:text-slate-300">
                        {pickText(doc.titleAm, doc.titleEn, lang)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>{pickText('የኔ የተቀመጡ ማጣሪያዎች', 'My Saved Filters', lang)}</span>
                </h3>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {mySavedFilters.length}
                </span>
              </div>
              {mySavedFilters.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {pickText('ምንም የተቀመጠ ማጣሪያ የለም።', 'No personal filters saved yet.', lang)}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {mySavedFilters.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {pickText(f.nameAm, f.nameEn, lang)}
                      </span>
                      <span className="text-[10px] text-slate-500 shrink-0 ml-2">
                        {f.isShared ? 'Shared' : 'Private'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('notifications', 'settings')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 text-slate-700 dark:text-slate-200"
            >
              <Bell className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{pickText('የማሳወቂያ ቅንብሮችን አስተካክል', 'Manage Notification Preferences', lang)}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Digital Signature */}
      {tab === 'signature' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pickText('የተቀመጠ ዲጂታል ፊርማ', 'Stored Digital Signature', lang)}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {pickText(
                    'ይህ ፊርማ በሰነዶች እና በደብዳቤዎች የፊርማ ሂደት ውስጥ ጥቅም ላይ ይውላል።',
                    'Used when signing documents and multi-stage approval workflows.',
                    lang
                  )}
                </p>
              </div>
              {activeUser.storedSignatureDataUrl && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearStoredSignature()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{pickText('አጥፋ', 'Remove', lang)}</span>
                </button>
              )}
            </div>

            <div className="h-44 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white flex items-center justify-center p-4">
              {activeUser.storedSignatureDataUrl ? (
                <img
                  src={activeUser.storedSignatureDataUrl}
                  alt="Stored digital signature"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="text-center text-xs text-slate-400 space-y-1">
                  <PenTool className="w-6 h-6 mx-auto opacity-50" />
                  <p>{pickText('እስካሁን የተቀመጠ ፊርማ የለም።', 'No digital signature saved yet.', lang)}</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-500">
                {pickText('ወይም የPNG ፊርማ ምስል ይጫኑ (ከ240 KB በታች)', 'Or upload a PNG signature image (max 240 KB)', lang)}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => sigUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:border-emerald-700"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{pickText('PNG ጫን', 'Upload PNG', lang)}</span>
              </button>
              <input
                ref={sigUploadRef}
                type="file"
                accept="image/png"
                onChange={handleUploadSignature}
                className="hidden"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {pickText('አዲስ ፊርማ ይሳሉ', 'Draw New Signature', lang)}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {pickText('በመዳፊት ወይም በጣት ከታች ባለው ሳጥን ውስጥ ይፈርሙ።', 'Sign inside the box below using mouse, trackpad, or touch.', lang)}
              </p>
            </div>

            <canvas
              ref={canvasRef}
              width={520}
              height={176}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-44 bg-white border border-slate-300 dark:border-slate-600 rounded-lg touch-none cursor-crosshair"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClearCanvas}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
              >
                {pickText('አጽዳ', 'Clear Pad', lang)}
              </button>
              <button
                type="button"
                disabled={!hasStroke || saving}
                onClick={() => void handleSaveCanvasSignature()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-40"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{pickText('ፊርማ አስቀምጥ', 'Save Signature', lang)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Security & Role Permissions */}
      {tab === 'security' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pickText('ባለሁለት ደረጃ ማረጋገጫ (MFA)', 'Multi-Factor Authentication (MFA)', lang)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeUser.mfaEnabled
                    ? pickText('መለያዎ በMFA ተጠብቋል።', 'Your account requires a second verification factor on sign-in.', lang)
                    : pickText('ለተጨማሪ ደህንነት MFA እንዲያነቁ ይመከራል።', 'Enable MFA to add an extra layer of protection to your account.', lang)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleToggleMfa()}
              className={`px-4 py-2 text-xs font-semibold rounded-md border transition-colors shrink-0 ${
                activeUser.mfaEnabled
                  ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-rose-600'
                  : 'bg-emerald-800 hover:bg-emerald-900 text-white border-emerald-800'
              }`}
            >
              {activeUser.mfaEnabled
                ? pickText('MFA አጥፋ', 'Disable MFA', lang)
                : pickText('MFA አንቃ', 'Enable MFA', lang)}
            </button>
          </div>

          {/* Change Password Form */}
          <form
            onSubmit={handleSubmitPassword}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {hasExistingPassword
                      ? pickText('የይለፍ ቃል ቀይር', 'Change Password', lang)
                      : pickText('የይለፍ ቃል ያዘጋጁ', 'Set Account Password', lang)}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeUser.authSource === 'Active Directory'
                      ? pickText(
                          'ዋናው የActive Directory ይለፍ ቃልዎ በተቋሙ ዳይሬክቶሪ ይተዳደራል። እዚህ የMesobDMS ተጠባባቂ የይለፍ ቃልዎን ማዘመን ይችላሉ።',
                          'Primary domain credentials are managed in Active Directory. Update your local MesobDMS fallback password below.',
                          lang
                        )
                      : hasExistingPassword
                        ? pickText(
                            'የመለያዎን የይለፍ ቃል በደህንነት ያዘምኑ።',
                            'Verify your current password and choose a strong new password.',
                            lang
                          )
                        : pickText(
                            'ለመለያዎ ጠንካራ የይለፍ ቃል ያዘጋጁ።',
                            'Configure an initial strong password for your account.',
                            lang
                          )}
                  </p>
                </div>
              </div>
              {activeUser.passwordUpdatedAtIso && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 shrink-0">
                  <span>{pickText('መጨረሻ የተቀየረው፡', 'Last changed:', lang)}</span>
                  <DualDateDisplay
                    iso={activeUser.passwordUpdatedAtIso}
                    useEthiopicNumerals={useEthiopicNumerals}
                    compact
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {hasExistingPassword && (
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {pickText('የአሁኑ የይለፍ ቃል', 'Current Password', lang)} *
                  </span>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showCurrentPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </label>
              )}

              <label className={`space-y-1 ${hasExistingPassword ? '' : 'md:col-span-1'}`}>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('አዲስ የይለፍ ቃል', 'New Password', lang)} *
                </span>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showNewPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {pickText('አዲሱን የይለፍ ቃል ያረጋግጡ', 'Confirm New Password', lang)} *
                </span>
                <div className="relative">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showConfirmPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>
            </div>

            {/* Strength meter & policy requirements */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((bar) => (
                  <div
                    key={bar}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      !newPassword
                        ? 'bg-slate-200 dark:bg-slate-800'
                        : pwChecks.score >= bar
                          ? pwChecks.score <= 2
                            ? 'bg-rose-500'
                            : pwChecks.score <= 4
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                          : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-2 w-16 text-right">
                  {!newPassword
                    ? ''
                    : pwChecks.score <= 2
                      ? pickText('ደካማ', 'Weak', lang)
                      : pwChecks.score <= 4
                        ? pickText('መካከለኛ', 'Fair', lang)
                        : pickText('ጠንካራ', 'Strong', lang)}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                {[
                  { ok: pwChecks.lengthOk, label: `${minPwLength}+ characters` },
                  { ok: pwChecks.upperOk, label: 'Uppercase (A-Z)' },
                  { ok: pwChecks.lowerOk, label: 'Lowercase (a-z)' },
                  { ok: pwChecks.digitOk, label: 'Number (0-9)' },
                  ...(requireSpecialPw ? [{ ok: pwChecks.specialOk, label: 'Special char (!@#...)' }] : []),
                  { ok: pwChecks.noUsernameOk, label: 'Excludes username' },
                  { ok: pwChecks.matchOk, label: 'Passwords match' },
                ].map((rule) => (
                  <span
                    key={rule.label}
                    className={`inline-flex items-center gap-1 ${
                      rule.ok
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Check className={`w-3 h-3 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                    <span>{rule.label}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={pwSaving || !pwChecks.allValid || (hasExistingPassword && !currentPassword)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {pwSaving
                    ? pickText('በማዘመን ላይ...', 'Updating...', lang)
                    : hasExistingPassword
                      ? pickText('የይለፍ ቃል ቀይር', 'Update Password', lang)
                      : pickText('የይለፍ ቃል አስቀምጥ', 'Set Password', lang)}
                </span>
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pickText('የሚናዬ ፈቃዶች ማትሪክስ', 'My Active Role Permissions', lang)}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {pickText(rolePerms.labelAm, rolePerms.labelEn, lang)} · Scope: {rolePerms.orgScope}
                </p>
              </div>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-2.5">{pickText('ሞጁል', 'Module', lang)}</th>
                  <th className="px-3 py-2.5 text-center">View</th>
                  <th className="px-3 py-2.5 text-center">Create</th>
                  <th className="px-3 py-2.5 text-center">Edit</th>
                  <th className="px-3 py-2.5 text-center">Delete</th>
                  <th className="px-3 py-2.5 text-center">Approve</th>
                  <th className="px-3 py-2.5 text-center">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {Object.entries(rolePerms.moduleMatrix).map(([key, perms]) => (
                  <tr key={key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                      {MODULE_LABELS[key] || key}
                    </td>
                    {(['view', 'create', 'edit', 'delete', 'approve', 'manage'] as const).map((col) => (
                      <td key={col} className="px-3 py-2.5 text-center">
                        {perms[col] ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 mx-auto" />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-700">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: My Activity */}
      {tab === 'activity' && (
        <ProfileActivityLog
          auditLogs={state.auditLogs}
          activeUser={activeUser}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
        />
      )}

      {/* Camera / Upload Avatar Capture Modal */}
      <AvatarCaptureModal
        open={avatarModalOpen}
        currentAvatarUrl={activeUser.avatarDataUrl}
        userName={pickText(activeUser.nameAm, activeUser.nameEn, lang)}
        lang={lang}
        onClose={() => setAvatarModalOpen(false)}
        onSaveAvatar={handleSaveAvatar}
        onRemoveAvatar={activeUser.avatarDataUrl ? handleRemoveAvatar : undefined}
      />
    </div>
  );
};
