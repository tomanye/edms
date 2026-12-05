import React, { useMemo, useState } from 'react';
import {
  Save,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Send,
  Download,
  Upload,
  ExternalLink,
} from 'lucide-react';
import { WatermarkPolicyView } from './WatermarkPolicyView';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { downloadJson } from '../../lib/exporters';
import { pickText } from '../../lib/i18n';
import type {
  DmsState,
  LanguageMode,
  MainModule,
  SystemSettings,
  UserAccount,
} from '../../types/dms';

export type SettingsSectionKey =
  | 'repository'
  | 'sharing'
  | 'pdf_watermark'
  | 'corr_workflow'
  | 'notifications_smtp'
  | 'sop_meetings'
  | 'storage'
  | 'localization'
  | 'security';

interface EnterpriseSettingsViewProps {
  section: SettingsSectionKey;
  state: DmsState;
  activeUser: UserAccount;
  lang: LanguageMode;
  canConfigure: boolean;
  onSaveSettings: (patch: Partial<SystemSettings> & { smtpPassword?: string; section?: string }) => Promise<void>;
  onResetSettings: (section: string) => Promise<void>;
  onTestSmtp: (payload: { host: string; port: number; senderEmail: string }) => Promise<void>;
  onImportSettings: (config: Record<string, unknown>) => Promise<void>;
  onNavigate?: (mod: MainModule, sub: string) => void;
  onSyncUiPreferences?: (nextLang: LanguageMode, nextTheme: 'light' | 'dark') => void;
}

export const EnterpriseSettingsView: React.FC<EnterpriseSettingsViewProps> = ({
  section,
  state,
  activeUser,
  lang,
  canConfigure,
  onSaveSettings,
  onResetSettings,
  onTestSmtp,
  onImportSettings,
  onNavigate,
  onSyncUiPreferences,
}) => {
  const [draft, setDraft] = useState<SystemSettings>(() => structuredClone(state.settings));
  const [smtpPassword, setSmtpPassword] = useState('');
  const [extInput, setExtInput] = useState(() => state.settings.storage.allowedExtensions.join(', '));
  const [pdfSubTab, setPdfSubTab] = useState<'watermark' | 'pdf_export'>('watermark');
  const [saving, setSaving] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    titleAm?: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Re-sync draft cleanly when persisted state changes from reset/import/save
  const stateJson = useMemo(() => JSON.stringify(state.settings), [state.settings]);
  React.useEffect(() => {
    setDraft(structuredClone(state.settings));
    setExtInput(state.settings.storage.allowedExtensions.join(', '));
  }, [stateJson]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== stateJson || smtpPassword.trim().length > 0,
    [draft, stateJson, smtpPassword]
  );

  const handleSave = async () => {
    if (!canConfigure) return;
    // Basic client validation
    if (draft.storage.maxFileSizeMb < 1 || draft.storage.maxFileSizeMb > 500) {
      setBanner({ type: 'error', text: 'Max file size must be between 1 MB and 500 MB.' });
      return;
    }
    if (draft.smtp.port < 1 || draft.smtp.port > 65535) {
      setBanner({ type: 'error', text: 'SMTP port must be between 1 and 65535.' });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const normalizedExts = extInput
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/^\.+/, ''))
        .filter(Boolean);

      const payload: SystemSettings & { smtpPassword?: string; section?: string } = {
        ...draft,
        storage: {
          ...draft.storage,
          allowedExtensions: normalizedExts.length > 0 ? normalizedExts : ['pdf'],
        },
        section,
      };
      if (smtpPassword.trim()) {
        payload.smtpPassword = smtpPassword.trim();
      }
      await onSaveSettings(payload);
      setSmtpPassword('');
      if (section === 'localization' && onSyncUiPreferences) {
        onSyncUiPreferences(draft.localization.defaultInterfaceLang, draft.localization.defaultTheme);
      }
      setBanner({
        type: 'success',
        text: pickText('ቅንብሮቹ በተሳካ ሁኔታ ተቀምጠዋል እና ኦዲት ተመዝግቧል።', 'Settings saved and recorded in audit trail.', lang),
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(structuredClone(state.settings));
    setExtInput(state.settings.storage.allowedExtensions.join(', '));
    setSmtpPassword('');
    setBanner(null);
  };

  const handleExportConfigJson = () => {
    downloadJson(`MesobDMS_Settings_${new Date().toISOString().slice(0, 10)}.json`, state.settings);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Record<string, unknown>;
        setConfirmModal({
          title: pickText('የቅንብር መዝገብ ማስገባት አረጋግጥ', 'Confirm Settings Bundle Import', lang),
          message: `Import configuration from "${file.name}"? This overwrites active system settings and logs an audit entry.`,
          onConfirm: async () => {
            await onImportSettings(parsed);
            setBanner({ type: 'success', text: `Imported configuration from ${file.name}.` });
          },
        });
      } catch {
        setBanner({ type: 'error', text: 'Invalid JSON configuration file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const resetSectionKey =
    section === 'pdf_watermark'
      ? 'watermark'
      : section === 'corr_workflow'
      ? 'correspondenceWorkflow'
      : section === 'notifications_smtp'
      ? 'smtp'
      : section === 'sop_meetings'
      ? 'sopMeetings'
      : section;

  return (
    <div className="space-y-4">
      {/* Unsaved Changes & Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          {isDirty ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              {pickText('ያልተቀመጡ ለውጦች አሉ', 'Unsaved configuration changes', lang)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              {pickText('ሁሉም ቅንብሮች ተመሳስለዋል', 'All changes saved to enterprise store', lang)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canConfigure && (
            <>
              <button
                type="button"
                onClick={() =>
                  setConfirmModal({
                    title: pickText('ክፍሉን ወደ መነሻ መልስ', 'Reset Section to Defaults', lang),
                    message: 'Restore default MesobDMS settings for this section?',
                    onConfirm: async () => {
                      await onResetSettings(resetSectionKey);
                      setBanner({ type: 'success', text: 'Section restored to default policy values.' });
                    },
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md hover:border-amber-600 text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{pickText('ወደ መነሻ መልስ', 'Reset Section', lang)}</span>
              </button>

              {isDirty && (
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-md text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  {pickText('ተወው', 'Discard', lang)}
                </button>
              )}

              <button
                type="button"
                disabled={saving || !isDirty}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white rounded-md disabled:opacity-45 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : pickText('ለውጦችን አስቀምጥ', 'Save Changes', lang)}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!canConfigure && (
        <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-300">
          {pickText(
            'ቅንብሮችን ለማየት ብቻ የተገደበ መዳረሻ። ለማሻሻል የSuper Admin ወይም የSystem Administration ፈቃድ ያስፈልጋል።',
            'Read-only configuration preview. Administrator privileges are required to modify enterprise policies.',
            lang
          )}
        </div>
      )}

      {banner && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* A. Document Management & Repository */}
      {section === 'repository' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የሰነድ አስተዳደር እና ማከማቻ ቅንብሮች', 'Document Management & Repository Policies', lang)}
            </h3>
            <p className="text-slate-500 mt-0.5">
              Configure numbering, Ethiopic sorting, versioning, QR physical custody, signatures, and Gemini AI OCR.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Document Reference Prefix
              </label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.repository.docRefPrefix}
                onChange={(e) =>
                  setDraft({ ...draft, repository: { ...draft.repository, docRefPrefix: e.target.value } })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Default Classification
              </label>
              <select
                disabled={!canConfigure}
                value={draft.repository.defaultClassification}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    repository: {
                      ...draft.repository,
                      defaultClassification: e.target.value as SystemSettings['repository']['defaultClassification'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Public">Public</option>
                <option value="Internal">Internal</option>
                <option value="Confidential">Confidential</option>
                <option value="Restricted">Restricted</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Default Retention (Years)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                disabled={!canConfigure}
                value={draft.defaultRetentionYears}
                onChange={(e) => setDraft({ ...draft, defaultRetentionYears: Number(e.target.value) })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                ['enableEthiopicCollation', 'Default Ethiopic Alphabet Collation (ሀ-ፐ)'],
                ['enableAmharicNormalization', 'Amharic Homophone Search Normalization (ሀ/ሐ/ኀ, ሰ/ሠ, አ/ዐ)'],
                ['versioningEnabled', 'Enable Automatic Revision Versioning'],
                ['allowVersionRestore', 'Allow Authorized Historical Version Restoration'],
                ['enableQrTracking', 'Enable Physical Document QR Custody Labels & Scanning'],
                ['enableVisualSignatures', 'Enable PDF Visual Profile Signature Overlay'],
                ['enableOcr', 'Enable Gemini AI Bilingual OCR Extraction'],
                ['ocrAutoIndex', 'Auto-Index OCR Text for Full-Text Search'],
                ['allowPrivateAnnotations', 'Allow Private Collaborator Annotations'],
                ['enableWebsocketSync', 'Enable Real-Time WebSocket Document Collaboration'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={Boolean(draft.repository[key])}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      repository: { ...draft.repository, [key]: e.target.checked },
                    })
                  }
                />
                <span className="text-slate-700 dark:text-slate-300">{label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Max Retained Versions / Doc</label>
              <input
                type="number"
                min={1}
                max={200}
                disabled={!canConfigure}
                value={draft.repository.maxRetainedVersions}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    repository: { ...draft.repository, maxRetainedVersions: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Default OCR Language</label>
              <select
                disabled={!canConfigure}
                value={draft.repository.ocrDefaultLanguage}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    repository: {
                      ...draft.repository,
                      ocrDefaultLanguage: e.target.value as SystemSettings['repository']['ocrDefaultLanguage'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Bilingual">Bilingual (Amharic + English)</option>
                <option value="Amharic">Amharic (Ge&apos;ez)</option>
                <option value="English">English</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Default Annotation Visibility</label>
              <select
                disabled={!canConfigure}
                value={draft.repository.annotationDefaultVisibility}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    repository: {
                      ...draft.repository,
                      annotationDefaultVisibility: e.target.value as 'shared' | 'private',
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="shared">Shared with Collaborators</option>
                <option value="private">Private to Author</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* B. Sharing, Access & Collaboration */}
      {section === 'sharing' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('ማጋራት፣ መዳረሻ እና የትብብር ፖሊሲዎች', 'Sharing, External Links & Collaboration Governance', lang)}
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Default Link Access Mode</label>
              <select
                disabled={!canConfigure}
                value={draft.sharing.defaultLinkAccessMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sharing: {
                      ...draft.sharing,
                      defaultLinkAccessMode: e.target.value as SystemSettings['sharing']['defaultLinkAccessMode'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Restricted">Restricted (Named Users Only)</option>
                <option value="Ministry Domain">Ministry Domain (MIDG)</option>
                <option value="Anyone with Link">Anyone with Link</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Default Link Permission</label>
              <select
                disabled={!canConfigure}
                value={draft.sharing.defaultLinkPermission}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sharing: {
                      ...draft.sharing,
                      defaultLinkPermission: e.target.value as SystemSettings['sharing']['defaultLinkPermission'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Viewer">Viewer</option>
                <option value="Commenter">Commenter</option>
                <option value="Editor">Editor</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Default Link Expiry (Days)</label>
              <input
                type="number"
                min={1}
                max={365}
                disabled={!canConfigure}
                value={draft.sharing.defaultLinkExpiryDays}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sharing: { ...draft.sharing, defaultLinkExpiryDays: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                ['allowExternalLinkOnConfidential', 'Allow Public Link Sharing on Confidential Documents'],
                ['allowDownloadByDefault', 'Allow Download on Newly Shared Links by Default'],
                ['allowAdGroupSharing', 'Permit Sharing with Active Directory Security Groups'],
                ['allowOuSharing', 'Permit Sharing with Organizational Units / Directorates'],
                ['auditAllShareEvents', 'Log Immutable Audit Events for Every Share & Link Change'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={Boolean(draft.sharing[key])}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      sharing: { ...draft.sharing, [key]: e.target.checked },
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* C. PDF Reporting & Document Watermarking */}
      {section === 'pdf_watermark' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit text-xs">
            <button
              type="button"
              onClick={() => setPdfSubTab('watermark')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                pdfSubTab === 'watermark'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {pickText('የሰነድ ዋተርማርክ ፖሊሲ', 'Document Watermarking Studio', lang)}
            </button>
            <button
              type="button"
              onClick={() => setPdfSubTab('pdf_export')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                pdfSubTab === 'pdf_export'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {pickText('የሪፖርት PDF ወጪ ቅንብር', 'Reports PDF Export Config', lang)}
            </button>
          </div>

          {pdfSubTab === 'watermark' ? (
            <WatermarkPolicyView
              watermark={draft.watermark}
              settings={draft}
              rbacMatrix={state.rbacMatrix}
              activeUser={activeUser}
              lang={lang}
              disabled={!canConfigure}
              onChange={(wm) => setDraft({ ...draft, watermark: wm })}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pickText('የሪፖርት PDF አብነት እና የቀን መቁጠሪያ ቅንብር', 'Reports PDF Export Template & Calendar Settings', lang)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Header Title (Amharic)</label>
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={draft.pdfReporting.headerTitleAm}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, headerTitleAm: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Header Title (English)</label>
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={draft.pdfReporting.headerTitleEn}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, headerTitleEn: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Footer Note (Amharic)</label>
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={draft.pdfReporting.footerTextAm}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, footerTextAm: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Footer Note (English)</label>
                  <input
                    type="text"
                    disabled={!canConfigure}
                    value={draft.pdfReporting.footerTextEn}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, footerTextEn: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Report Calendar Mode</label>
                  <select
                    disabled={!canConfigure}
                    value={draft.pdfReporting.calendarMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: {
                          ...draft.pdfReporting,
                          calendarMode: e.target.value as SystemSettings['pdfReporting']['calendarMode'],
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="dual">Dual Calendar (Ethiopian 13-Month + Gregorian)</option>
                    <option value="ethiopian">Ethiopian Calendar Only</option>
                    <option value="gregorian">Gregorian Calendar Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Default Report Language</label>
                  <select
                    disabled={!canConfigure}
                    value={draft.pdfReporting.reportLanguage}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: {
                          ...draft.pdfReporting,
                          reportLanguage: e.target.value as LanguageMode,
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="bilingual">Bilingual (Amharic + English)</option>
                    <option value="am">Amharic Only</option>
                    <option value="en">English Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Paper Size</label>
                  <select
                    disabled={!canConfigure}
                    value={draft.pdfReporting.paperSize}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: {
                          ...draft.pdfReporting,
                          paperSize: e.target.value as 'A4' | 'Letter',
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="Letter">US Letter</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canConfigure}
                    checked={draft.pdfReporting.showOrgLogo}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, showOrgLogo: e.target.checked },
                      })
                    }
                  />
                  <span>Include Official Ministry Emblem</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canConfigure}
                    checked={draft.pdfReporting.showPageNumbers}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, showPageNumbers: e.target.checked },
                      })
                    }
                  />
                  <span>Show Page Numbers</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canConfigure}
                    checked={draft.pdfReporting.showTimestamp}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        pdfReporting: { ...draft.pdfReporting, showTimestamp: e.target.checked },
                      })
                    }
                  />
                  <span>Show EAT (UTC+3) Export Timestamp</span>
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* D. Correspondence & Workflow Settings */}
      {section === 'corr_workflow' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የደብዳቤ እና የሥራ ፍሰት ደንቦች', 'Correspondence Numbering, Delivery & Workflow SLA Rules', lang)}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Letter Ref Prefix</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.letterRefPrefix}
                onChange={(e) => setDraft({ ...draft, letterRefPrefix: e.target.value })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Dispatch Channel</label>
              <select
                disabled={!canConfigure}
                value={draft.correspondenceWorkflow.defaultDispatchChannel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    correspondenceWorkflow: {
                      ...draft.correspondenceWorkflow,
                      defaultDispatchChannel: e.target.value as SystemSettings['correspondenceWorkflow']['defaultDispatchChannel'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Internal Portal">Internal Portal</option>
                <option value="Official Email">Official Email</option>
                <option value="Physical Courier">Physical Courier</option>
                <option value="Diplomatic Pouch">Diplomatic Pouch</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default SLA (Business Days)</label>
              <input
                type="number"
                min={1}
                max={60}
                disabled={!canConfigure}
                value={draft.defaultSlaBusinessDays}
                onChange={(e) => setDraft({ ...draft, defaultSlaBusinessDays: Number(e.target.value) })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">SLA Warning Lead (Hours)</label>
              <input
                type="number"
                min={1}
                max={168}
                disabled={!canConfigure}
                value={draft.correspondenceWorkflow.slaWarningThresholdHours}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    correspondenceWorkflow: {
                      ...draft.correspondenceWorkflow,
                      slaWarningThresholdHours: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                ['requireProofOfDelivery', 'Require Digital Proof of Delivery on Dispatch'],
                ['autoNumberingEnabled', 'Auto-Generate Sequential Reference Numbers'],
                ['autoEscalateOverdue', 'Automatically Escalate Breached Workflow Tasks'],
                ['allowTaskDelegation', 'Allow Officers to Delegate Workflow Approvals'],
                ['holidayAwareSla', 'Skip Configured Ethiopian Holidays in SLA Calculation'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={Boolean(draft.correspondenceWorkflow[key])}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      correspondenceWorkflow: {
                        ...draft.correspondenceWorkflow,
                        [key]: e.target.checked,
                      },
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* E. Notifications & SMTP Administration */}
      {section === 'notifications_smtp' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pickText('የSMTP ኢሜይል መግቢያ እና ማሳወቂያዎች አስተዳደር', 'SMTP Relay Gateway & Notification Routing', lang)}
              </h3>
              <p className="text-slate-500 mt-0.5">
                Configure outbound ministerial SMTP credentials and validate relay connectivity. Passwords are stored server-side only.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('notifications', 'email_logs')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                  <span>{pickText('የኢሜይል መዝገብ እና ቅጾች', 'Email Logs & Templates', lang)}</span>
                </button>
              )}
              {canConfigure && (
                <button
                  type="button"
                  disabled={testingSmtp}
                  onClick={async () => {
                    setTestingSmtp(true);
                    setBanner(null);
                    try {
                      await onTestSmtp({
                        host: draft.smtp.host,
                        port: draft.smtp.port,
                        senderEmail: draft.smtp.senderEmail,
                      });
                      setBanner({ type: 'success', text: 'SMTP relay validation succeeded.' });
                    } catch (err) {
                      setBanner({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'SMTP validation failed.',
                      });
                    } finally {
                      setTestingSmtp(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testingSmtp ? 'Testing...' : pickText('SMTP ግንኙነት ሞክር', 'Test Connection', lang)}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">SMTP Host</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.smtp.host}
                onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, host: e.target.value } })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                disabled={!canConfigure}
                value={draft.smtp.port}
                onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, port: Number(e.target.value) } })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Transport Security</label>
              <select
                disabled={!canConfigure}
                value={draft.smtp.security}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    smtp: { ...draft.smtp, security: e.target.value as SystemSettings['smtp']['security'] },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="STARTTLS">STARTTLS (Recommended)</option>
                <option value="TLS">TLS / SSL (465)</option>
                <option value="None">None (Internal Relay Only)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Sender Address</label>
              <input
                type="email"
                disabled={!canConfigure}
                value={draft.smtp.senderEmail}
                onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, senderEmail: e.target.value } })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">SMTP Username</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.smtp.username}
                onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, username: e.target.value } })}
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                SMTP Password ({draft.smtp.passwordConfigured ? 'Configured on Server' : 'Not Set'})
              </label>
              <input
                type="password"
                disabled={!canConfigure}
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                placeholder="Enter new secret to rotate..."
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-200">Relay Status: </span>
              <span
                className={`font-semibold ${
                  state.settings.smtp.lastTestStatus === 'Connected'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : state.settings.smtp.lastTestStatus === 'Failed'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-500'
                }`}
              >
                {state.settings.smtp.lastTestStatus || 'Untested'}
              </span>
              {state.settings.smtp.lastTestMessage && (
                <span className="ml-2 text-slate-500">· {state.settings.smtp.lastTestMessage}</span>
              )}
            </div>
            <span className="font-mono-tabular text-slate-500">
              Templates: {state.emailTemplates.filter((t) => t.enabled).length}/{state.emailTemplates.length} active
            </span>
          </div>
        </div>
      )}

      {/* F. SOP & Meetings Settings */}
      {section === 'sop_meetings' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የSOP ተገዢነት እና የኮሚቴ ስብሰባዎች ቅንብር', 'SOP Compliance & Committee Meeting Governance', lang)}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">SOP Review Cycle (Months)</label>
              <input
                type="number"
                min={1}
                max={60}
                disabled={!canConfigure}
                value={draft.sopMeetings.sopReviewCycleMonths}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sopMeetings: { ...draft.sopMeetings, sopReviewCycleMonths: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Meeting Quorum (%)</label>
              <input
                type="number"
                min={25}
                max={100}
                disabled={!canConfigure}
                value={draft.sopMeetings.defaultMeetingQuorumPct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sopMeetings: { ...draft.sopMeetings, defaultMeetingQuorumPct: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Meeting Calendar</label>
              <select
                disabled={!canConfigure}
                value={draft.sopMeetings.meetingCalendarDefault}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sopMeetings: {
                      ...draft.sopMeetings,
                      meetingCalendarDefault: e.target.value as 'ethiopian' | 'dual',
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="dual">Dual Ethiopian & Gregorian</option>
                <option value="ethiopian">Ethiopian Calendar Primary</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canConfigure}
                checked={draft.sopMeetings.requireStaffAttestation}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sopMeetings: { ...draft.sopMeetings, requireStaffAttestation: e.target.checked },
                  })
                }
              />
              <span>Require Mandatory Staff Attestation on Published SOPs</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canConfigure}
                checked={draft.sopMeetings.allowSopExceptions}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sopMeetings: { ...draft.sopMeetings, allowSopExceptions: e.target.checked },
                  })
                }
              />
              <span>Allow Time-Bound SOP Waiver Exceptions</span>
            </label>
          </div>
        </div>
      )}

      {/* G. File Manager & Storage */}
      {section === 'storage' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የፋይል ማከማቻ፣ ኮታ እና የተፈቀዱ ቅጥያዎች', 'Sovereign Storage Quota, File Size & Extension Enforcement', lang)}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Storage Provider</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.storage.providerName}
                onChange={(e) =>
                  setDraft({ ...draft, storage: { ...draft.storage, providerName: e.target.value } })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Object Storage Endpoint</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.storage.endpointUrl}
                onChange={(e) =>
                  setDraft({ ...draft, storage: { ...draft.storage, endpointUrl: e.target.value } })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Ministry Storage Quota (GB)</label>
              <input
                type="number"
                min={10}
                max={50000}
                disabled={!canConfigure}
                value={draft.storage.quotaGb}
                onChange={(e) =>
                  setDraft({ ...draft, storage: { ...draft.storage, quotaGb: Number(e.target.value) } })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Max Upload File Size (MB)</label>
              <input
                type="number"
                min={1}
                max={500}
                disabled={!canConfigure}
                value={draft.storage.maxFileSizeMb}
                onChange={(e) =>
                  setDraft({ ...draft, storage: { ...draft.storage, maxFileSizeMb: Number(e.target.value) } })
                }
                className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Allowed File Extensions (enforced server-side on File Manager uploads)
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={extInput}
              onChange={(e) => {
                setExtInput(e.target.value);
                setDraft({
                  ...draft,
                  storage: {
                    ...draft.storage,
                    allowedExtensions: e.target.value
                      .split(',')
                      .map((s) => s.trim().toLowerCase())
                      .filter(Boolean),
                  },
                });
              }}
              className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canConfigure}
                checked={draft.storage.enableOfflineSync}
                onChange={(e) =>
                  setDraft({ ...draft, storage: { ...draft.storage, enableOfflineSync: e.target.checked } })
                }
              />
              <span>Enable Offline Drive Pinning</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canConfigure}
                checked={draft.storage.fileVersioningEnabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    storage: { ...draft.storage, fileVersioningEnabled: e.target.checked },
                  })
                }
              />
              <span>Enable File Snapshot Versioning</span>
            </label>
          </div>
        </div>
      )}

      {/* H. Localization & Regional */}
      {section === 'localization' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('ቋንቋ፣ የኢትዮጵያ ቀን መቁጠሪያ እና የክልል ቅንብር', 'Ethiopian Localization, Calendar & Organization Identity', lang)}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Organization Name (Amharic)</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.organizationNameAm}
                onChange={(e) => setDraft({ ...draft, organizationNameAm: e.target.value })}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Organization Name (English)</label>
              <input
                type="text"
                disabled={!canConfigure}
                value={draft.organizationNameEn}
                onChange={(e) => setDraft({ ...draft, organizationNameEn: e.target.value })}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Interface Language</label>
              <select
                disabled={!canConfigure}
                value={draft.localization.defaultInterfaceLang === 'am' ? 'am' : 'en'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    localization: {
                      ...draft.localization,
                      defaultInterfaceLang: e.target.value as LanguageMode,
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="am">Amharic (አማርኛ)</option>
                <option value="en">English (En)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Calendar Mode</label>
              <select
                disabled={!canConfigure}
                value={draft.localization.defaultCalendar}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    localization: {
                      ...draft.localization,
                      defaultCalendar: e.target.value as 'dual' | 'ethiopian' | 'gregorian',
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="dual">Dual Calendar (Ethiopian 13-Month + Gregorian)</option>
                <option value="ethiopian">Ethiopian Calendar Primary</option>
                <option value="gregorian">Gregorian Calendar</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Default Theme</label>
              <select
                disabled={!canConfigure}
                value={draft.localization.defaultTheme}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    localization: {
                      ...draft.localization,
                      defaultTheme: e.target.value as 'light' | 'dark',
                    },
                  })
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="light">Light Workspace</option>
                <option value="dark">Dark Workspace</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Timezone & Fiscal Start (EC Month)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={draft.localization.timezone}
                  className="flex-1 px-3 py-1.5 font-mono-tabular bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md text-slate-500"
                />
                <input
                  type="number"
                  min={1}
                  max={13}
                  disabled={!canConfigure}
                  value={draft.fiscalYearStartMonthEc}
                  onChange={(e) => setDraft({ ...draft, fiscalYearStartMonthEc: Number(e.target.value) })}
                  title="Ethiopian Fiscal Year Start Month (Hamle = 11)"
                  className="w-20 px-2.5 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer pt-2 border-t border-slate-100 dark:border-slate-800">
            <input
              type="checkbox"
              disabled={!canConfigure}
              checked={draft.useEthiopicNumerals}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  useEthiopicNumerals: e.target.checked,
                  localization: { ...draft.localization, useEthiopicNumerals: e.target.checked },
                })
              }
            />
            <span>Display Ethiopic Numerals (፩፪፫) by Default</span>
          </label>
        </div>
      )}

      {/* I. Security Policies & Configuration Backup */}
      {section === 'security' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የደህንነት ፖሊሲ፣ MFA እና Fayda SSO ቅንብር', 'Security Policies, Authentication & Sovereign Residency', lang)}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">SSO Provider</label>
                <select
                  disabled={!canConfigure}
                  value={draft.ssoProvider}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ssoProvider: e.target.value as SystemSettings['ssoProvider'],
                    })
                  }
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="OIDC / National Digital ID (Fayda)">OIDC / National Digital ID (Fayda)</option>
                  <option value="SAML 2.0 Federal Gateway">SAML 2.0 Federal Gateway</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Data Residency Region</label>
                <input
                  type="text"
                  readOnly
                  value={draft.dataResidencyRegion}
                  className="w-full px-3 py-1.5 font-mono-tabular bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md text-emerald-800 dark:text-emerald-400"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Session Timeout (Minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={480}
                  disabled={!canConfigure}
                  value={draft.security.sessionTimeoutMinutes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, sessionTimeoutMinutes: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Min Password Length</label>
                <input
                  type="number"
                  min={8}
                  max={32}
                  disabled={!canConfigure}
                  value={draft.security.passwordMinLength}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, passwordMinLength: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Max Failed Login Attempts</label>
                <input
                  type="number"
                  min={3}
                  max={20}
                  disabled={!canConfigure}
                  value={draft.security.maxLoginAttempts}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, maxLoginAttempts: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={draft.security.enforceMfa}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      enforceMfa: e.target.checked,
                      security: { ...draft.security, enforceMfa: e.target.checked },
                    })
                  }
                />
                <span>Enforce MFA Across All Ministerial Roles</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={draft.security.requireSpecialChars}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, requireSpecialChars: e.target.checked },
                    })
                  }
                />
                <span>Require Special Characters in Local Passwords</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={draft.security.auditSettingsChanges}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, auditSettingsChanges: e.target.checked },
                    })
                  }
                />
                <span>Audit Every Configuration Change</span>
              </label>
            </div>
          </div>

          {/* Configuration Export / Import / Full Reset */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pickText('የስርዓት ቅንብር መጠባበቂያ (Export / Import / Reset)', 'Configuration Backup, Import & Factory Reset', lang)}
              </div>
              <div className="text-slate-500 mt-0.5">
                Export sanitized enterprise settings JSON or restore a signed ministry configuration bundle.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportConfigJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                <span>{pickText('JSON አውርድ', 'Export Settings JSON', lang)}</span>
              </button>

              {canConfigure && (
                <>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 font-medium cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                    <span>{pickText('JSON አስገባ', 'Import Settings', lang)}</span>
                    <input type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        title: pickText('ሁሉንም ቅንብሮች ወደ መነሻ መልስ', 'Reset All Settings to Defaults', lang),
                        message: 'Restore every settings category in MesobDMS back to factory defaults?',
                        onConfirm: async () => {
                          await onResetSettings('all');
                          setBanner({ type: 'success', text: 'All enterprise settings restored to defaults.' });
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 font-medium whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{pickText('ሁሉንም ዳግም አስጀምር', 'Reset All Defaults', lang)}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmModal)}
        lang={lang}
        titleEn={confirmModal?.title || ''}
        titleAm={confirmModal?.titleAm || confirmModal?.title || ''}
        messageEn={confirmModal?.message || ''}
        messageAm={confirmModal?.message || ''}
        variant="warning"
        onCancel={() => setConfirmModal(null)}
        onConfirm={async () => {
          if (!confirmModal) return;
          try {
            await confirmModal.onConfirm();
          } catch (err) {
            setBanner({
              type: 'error',
              text: err instanceof Error ? err.message : 'Operation failed.',
            });
          }
        }}
      />
    </div>
  );
};
