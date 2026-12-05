import React, { useMemo, useState } from 'react';
import { Eye, Shield, Sparkles, Sliders, CheckCircle2, AlertTriangle } from 'lucide-react';
import { WatermarkOverlay } from '../../components/WatermarkOverlay';
import { pickText } from '../../lib/i18n';
import { isWatermarkActiveForDoc, resolveWatermarkLines } from '../../lib/watermarkHelper';
import type {
  DocumentWatermarkSettings,
  LanguageMode,
  RolePermissionMatrix,
  SystemSettings,
  UserAccount,
} from '../../types/dms';

interface WatermarkPolicyViewProps {
  watermark: DocumentWatermarkSettings;
  settings: SystemSettings;
  rbacMatrix: RolePermissionMatrix[];
  activeUser: UserAccount;
  lang: LanguageMode;
  disabled?: boolean;
  onChange: (next: DocumentWatermarkSettings) => void;
}

const PLACEHOLDERS: {
  key: DocumentWatermarkSettings['includePlaceholders'][number];
  labelEn: string;
  labelAm: string;
}[] = [
  { key: 'UserID', labelEn: 'User ID (UID)', labelAm: 'የተጠቃሚ መታወቂያ (UID)' },
  { key: 'Username', labelEn: 'Username (@handle)', labelAm: 'የተጠቃሚ መለያ' },
  { key: 'DocumentStatus', labelEn: 'Document Status', labelAm: 'የሰነድ ሁኔታ' },
  { key: 'Version', labelEn: 'Document Version', labelAm: 'የሰነድ እትም' },
  { key: 'Date', labelEn: 'Dual Date (EC/GC)', labelAm: 'ቀን (ዓ.ም/GC)' },
  { key: 'Time', labelEn: 'Time (EAT UTC+3)', labelAm: 'ሰዓት (EAT)' },
  { key: 'DocumentNumber', labelEn: 'Document Number', labelAm: 'የሰነድ ቁጥር' },
  { key: 'Department', labelEn: 'Department', labelAm: 'የሥራ ክፍል' },
  { key: 'Organization', labelEn: 'Organization', labelAm: 'ተቋም' },
];

const COLOR_SWATCHES = ['#1e293b', '#14532d', '#991b1b', '#92400e', '#1e40af', '#475569'];

export const WatermarkPolicyView: React.FC<WatermarkPolicyViewProps> = ({
  watermark,
  settings,
  rbacMatrix,
  activeUser,
  lang,
  disabled = false,
  onChange,
}) => {
  const [simClass, setSimClass] = useState<'Public' | 'Internal' | 'Confidential' | 'Restricted'>('Confidential');
  const [simRole, setSimRole] = useState<string>(activeUser.roleId);
  const [simPage, setSimPage] = useState<number>(1);
  const [testResult, setTestResult] = useState<{
    activeOnPreview: boolean;
    activeOnDownload: boolean;
    activeOnReport: boolean;
    primary: string;
    secondary?: string;
  } | null>(null);

  const patch = (partial: Partial<DocumentWatermarkSettings>) => {
    onChange({ ...watermark, ...partial });
  };

  const togglePlaceholder = (key: DocumentWatermarkSettings['includePlaceholders'][number]) => {
    const exists = watermark.includePlaceholders.includes(key);
    patch({
      includePlaceholders: exists
        ? watermark.includePlaceholders.filter((k) => k !== key)
        : [...watermark.includePlaceholders, key],
    });
  };

  const toggleExemptRole = (roleId: string) => {
    const exists = watermark.exemptRoles.includes(roleId);
    patch({
      exemptRoles: exists
        ? watermark.exemptRoles.filter((r) => r !== roleId)
        : [...watermark.exemptRoles, roleId],
    });
  };

  const simDoc = useMemo(
    () => ({
      refNumber: `${settings.repository.docRefPrefix}-2019-004`,
      classification: simClass,
      status: 'Active' as const,
      version: 'v2.1',
      departmentEn: activeUser.departmentEn,
      departmentAm: activeUser.departmentAm,
    }),
    [settings.repository.docRefPrefix, simClass, activeUser.departmentEn, activeUser.departmentAm]
  );

  const simUser = useMemo(
    () => ({
      ...activeUser,
      roleId: simRole,
    }),
    [activeUser, simRole]
  );

  const handleRunTest = () => {
    const lines = resolveWatermarkLines(watermark, {
      doc: simDoc,
      user: simUser,
      settings,
      lang,
    });
    setTestResult({
      activeOnPreview: isWatermarkActiveForDoc(watermark, simClass, simRole, 'preview'),
      activeOnDownload: isWatermarkActiveForDoc(watermark, simClass, simRole, 'download'),
      activeOnReport: isWatermarkActiveForDoc(watermark, simClass, simRole, 'report'),
      primary: lines.primary,
      secondary: lines.secondary,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Enable Strip */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <span>{pickText('የሰነድ ዋተርማርክ ፖሊሲ ስቱዲዮ', 'Document Watermarking Policy Studio', lang)}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {pickText(
              'በሚስጥራዊነት ደረጃ፣ በተጠቃሚ ሚና እና በቀን ላይ የተመሰረተ ተለዋዋጭ የሰነድ ማህተም ይቆጣጠሩ።',
              'Control static, dynamic user-stamped, and bilingual watermarks across previews, exports, and PDF reports.',
              lang
            )}
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer shrink-0">
          <input
            type="checkbox"
            disabled={disabled}
            checked={watermark.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
            className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
          />
          <span>{pickText('ዋተርማርክ አንቃ', 'Enable Watermarking', lang)}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Configuration Controls */}
        <div className="xl:col-span-7 space-y-4 text-xs">
          {/* Content & Mode */}
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
              <span>{pickText('የዋተርማርክ ይዘት እና ሁነታ', 'Watermark Mode & Dynamic Placeholders', lang)}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {pickText('ሁነታ', 'Watermark Mode', lang)}
                </label>
                <select
                  disabled={disabled}
                  value={watermark.mode}
                  onChange={(e) => patch({ mode: e.target.value as DocumentWatermarkSettings['mode'] })}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="static">Static Label Only</option>
                  <option value="dynamic">Dynamic (User + Timestamp + Doc Ref)</option>
                  <option value="bilingual">Bilingual (Amharic + English + Dynamic Metadata)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {pickText('መደበኛ ጽሑፍ', 'Base Text Preset', lang)}
                </label>
                <select
                  disabled={disabled}
                  value={watermark.staticText}
                  onChange={(e) =>
                    patch({ staticText: e.target.value as DocumentWatermarkSettings['staticText'] })
                  }
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="Confidential">Confidential · ሚስጥራዊ</option>
                  <option value="Draft">Draft · ረቂቅ</option>
                  <option value="Official Copy">Official Copy · ኦፊሴላዊ ቅጂ</option>
                  <option value="Internal Use Only">Internal Use Only · ለውስጥ አገልግሎት ብቻ</option>
                  <option value="Custom">Custom Text</option>
                </select>
              </div>
            </div>

            {watermark.staticText === 'Custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Text (Amharic)</label>
                  <input
                    type="text"
                    disabled={disabled}
                    value={watermark.customTextAm}
                    onChange={(e) => patch({ customTextAm: e.target.value })}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Custom Text (English)</label>
                  <input
                    type="text"
                    disabled={disabled}
                    value={watermark.customTextEn}
                    onChange={(e) => patch({ customTextEn: e.target.value })}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
            )}

            {watermark.mode !== 'static' && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {pickText('ተለዋዋጭ መረጃዎች (Dynamic Placeholders)', 'Dynamic Metadata Tokens', lang)}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PLACEHOLDERS.map((p) => (
                    <label
                      key={p.key}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={watermark.includePlaceholders.includes(p.key)}
                        onChange={() => togglePlaceholder(p.key)}
                      />
                      <span className="truncate">{pickText(p.labelAm, p.labelEn, lang)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Visual Styling & Page Targeting */}
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
              <span>{pickText('ገጽታ፣ ቦታ እና የገጽ ምርጫ', 'Placement, Styling & Page Scope', lang)}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Position</label>
                <select
                  disabled={disabled}
                  value={watermark.position}
                  onChange={(e) =>
                    patch({ position: e.target.value as DocumentWatermarkSettings['position'] })
                  }
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="diagonal">Diagonal Across Page</option>
                  <option value="center">Center</option>
                  <option value="top-left">Top Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="bottom-right">Bottom Right</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Apply To Pages</label>
                <select
                  disabled={disabled}
                  value={watermark.applyPages}
                  onChange={(e) =>
                    patch({ applyPages: e.target.value as DocumentWatermarkSettings['applyPages'] })
                  }
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  <option value="all">All Pages</option>
                  <option value="first">First Page Only</option>
                  <option value="selected">Selected Pages</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  {watermark.applyPages === 'selected' ? 'Page Numbers (e.g. 1, 2)' : 'Pattern Mode'}
                </label>
                {watermark.applyPages === 'selected' ? (
                  <input
                    type="text"
                    disabled={disabled}
                    value={watermark.selectedPagesSpec}
                    onChange={(e) => patch({ selectedPagesSpec: e.target.value })}
                    placeholder="1, 2"
                    className="w-full px-2.5 py-1.5 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                ) : (
                  <label className="inline-flex items-center gap-2 w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={watermark.repeatTile}
                      onChange={(e) => patch({ repeatTile: e.target.checked })}
                    />
                    <span>Repeat Tiled Grid</span>
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-500">Rotation Angle</span>
                  <span className="font-mono-tabular font-semibold">{watermark.rotationDeg}°</span>
                </div>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={5}
                  disabled={disabled}
                  value={watermark.rotationDeg}
                  onChange={(e) => patch({ rotationDeg: Number(e.target.value) })}
                  className="w-full accent-emerald-800"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-500">Font Size</span>
                  <span className="font-mono-tabular font-semibold">{watermark.fontSizePx}px</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={64}
                  step={1}
                  disabled={disabled}
                  value={watermark.fontSizePx}
                  onChange={(e) => patch({ fontSizePx: Number(e.target.value) })}
                  className="w-full accent-emerald-800"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-500">Opacity</span>
                  <span className="font-mono-tabular font-semibold">
                    {Math.round(watermark.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={0.8}
                  step={0.02}
                  disabled={disabled}
                  value={watermark.opacity}
                  onChange={(e) => patch({ opacity: Number(e.target.value) })}
                  className="w-full accent-emerald-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">Color:</span>
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    disabled={disabled}
                    onClick={() => patch({ colorHex: hex })}
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded border ${
                      watermark.colorHex === hex
                        ? 'ring-2 ring-emerald-700 ring-offset-1 border-white'
                        : 'border-slate-300'
                    }`}
                    title={hex}
                  />
                ))}
                <input
                  type="color"
                  disabled={disabled}
                  value={watermark.colorHex}
                  onChange={(e) => patch({ colorHex: e.target.value })}
                  className="w-6 h-6 p-0 border border-slate-200 rounded cursor-pointer"
                />
              </div>

              {watermark.applyPages === 'selected' && (
                <label className="inline-flex items-center gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={watermark.repeatTile}
                    onChange={(e) => patch({ repeatTile: e.target.checked })}
                  />
                  <span>Repeat Tiled Grid</span>
                </label>
              )}
            </div>
          </div>

          {/* Enforcement & Classification Policy Rules */}
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የተፈጻሚነት ደንቦች እና የሚስጥራዊነት ደረጃ ፖሊሲ', 'Enforcement Surfaces & Classification Rules', lang)}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={watermark.enforceOnPreview}
                  onChange={(e) => patch({ enforceOnPreview: e.target.checked })}
                />
                <span>Enforce on Document Preview</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={watermark.enforceOnDownload}
                  onChange={(e) => patch({ enforceOnDownload: e.target.checked })}
                />
                <span>Enforce on Exported / Downloaded Docs</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={watermark.enforceOnReportPdf}
                  onChange={(e) => patch({ enforceOnReportPdf: e.target.checked })}
                />
                <span>Enforce on Exported Reports PDF</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={watermark.allowBypassByAdmin}
                  onChange={(e) => patch({ allowBypassByAdmin: e.target.checked })}
                />
                <span>Allow Exemption for Trusted Roles</span>
              </label>
            </div>

            {watermark.allowBypassByAdmin && (
              <div className="pt-1">
                <div className="text-[11px] text-slate-500 mb-1.5">Exempt Roles:</div>
                <div className="flex flex-wrap gap-2">
                  {rbacMatrix.slice(0, 6).map((r) => (
                    <label
                      key={r.roleId}
                      className="inline-flex items-center gap-1.5 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={watermark.exemptRoles.includes(r.roleId)}
                        onChange={() => toggleExemptRole(r.roleId)}
                      />
                      <span>{r.labelEn}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-2">
                {pickText('በሰነድ ደረጃ ግዴታ ፖሊሲ', 'Classification Mandatory Override Matrix', lang)}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                {(['Public', 'Internal', 'Confidential', 'Restricted'] as const).map((cls) => {
                  const rule = watermark.classificationPolicies[cls];
                  return (
                    <div key={cls} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={rule.mandatory}
                          onChange={(e) =>
                            patch({
                              classificationPolicies: {
                                ...watermark.classificationPolicies,
                                [cls]: { ...rule, mandatory: e.target.checked },
                              },
                            })
                          }
                        />
                        <span>{cls}</span>
                        {rule.mandatory && (
                          <span className="text-[10px] font-mono-tabular text-emerald-800 dark:text-emerald-400">
                            Mandatory
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        disabled={disabled}
                        value={rule.labelOverride || ''}
                        onChange={(e) =>
                          patch({
                            classificationPolicies: {
                              ...watermark.classificationPolicies,
                              [cls]: { ...rule, labelOverride: e.target.value || undefined },
                            },
                          })
                        }
                        placeholder={`Optional ${cls} label override...`}
                        className="w-52 px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Live Interactive Preview & Test Simulator */}
        <div className="xl:col-span-5 space-y-3 text-xs">
          <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                <span>{pickText('ቀጥታ የዋተርማርክ ቅድመ-ዕይታ', 'Live Watermark Preview', lang)}</span>
              </div>
              <button
                type="button"
                onClick={handleRunTest}
                className="px-3 py-1 text-[11px] font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900 whitespace-nowrap"
              >
                {pickText('ዋተርማርክ ሞክር', 'Test Watermark', lang)}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={simClass}
                onChange={(e) =>
                  setSimClass(e.target.value as 'Public' | 'Internal' | 'Confidential' | 'Restricted')
                }
                className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
              >
                <option value="Public">Class: Public</option>
                <option value="Internal">Class: Internal</option>
                <option value="Confidential">Class: Confidential</option>
                <option value="Restricted">Class: Restricted</option>
              </select>
              <select
                value={simRole}
                onChange={(e) => setSimRole(e.target.value)}
                className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
              >
                {rbacMatrix.map((r) => (
                  <option key={r.roleId} value={r.roleId}>
                    Role: {r.labelEn}
                  </option>
                ))}
              </select>
              <select
                value={simPage}
                onChange={(e) => setSimPage(Number(e.target.value))}
                className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
              >
                <option value={1}>Page 1</option>
                <option value={2}>Page 2</option>
                <option value={3}>Page 3</option>
              </select>
            </div>

            {/* Simulated A4 Page */}
            <div className="relative bg-white text-slate-900 border border-slate-200 rounded-md p-5 min-h-[290px] flex flex-col justify-between overflow-hidden">
              <WatermarkOverlay
                watermark={watermark}
                doc={simDoc}
                user={simUser}
                settings={settings}
                lang={lang}
                surface="preview"
                pageNumber={simPage}
              />

              <div className="space-y-2.5 relative z-0">
                <div className="border-b border-slate-200 pb-2 flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-emerald-800 uppercase">
                    {settings.organizationNameEn}
                  </span>
                  <span className="font-mono-tabular text-slate-500">
                    {simDoc.refNumber} · {simClass}
                  </span>
                </div>
                <div className="font-display font-bold text-sm ethiopic-text">
                  {pickText('የሚኒስቴር ቁጥጥር ሰነድ ቅድመ-ዕይታ', 'Sample Ministerial Controlled Directive', lang)}
                </div>
                <p className="text-[11px] text-slate-600 ethiopic-text leading-relaxed">
                  ይህ ሰነድ በመሶብ የሰነድ አስተዳደር ስርዓት (MesobDMS) የተዘጋጀ እና በሚስጥራዊነት ፖሊሲ መሰረት የተጠበቀ የመንግስት መዝገብ ነው።
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Authorized personnel accessing this controlled record are logged with full Ethiopian & Gregorian dual timestamps. Unauthorized redistribution is strictly prohibited.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 relative z-0">
                <span>{simUser.departmentEn}</span>
                <span>Page {simPage} of 3</span>
              </div>
            </div>

            {testResult && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded space-y-1.5 text-[11px]">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  {testResult.activeOnPreview || testResult.activeOnDownload || testResult.activeOnReport ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>
                    Test Output for {simClass} · {simRole} (Page {simPage})
                  </span>
                </div>
                <div className="font-mono-tabular text-slate-700 dark:text-slate-300">
                  Primary: <strong>{testResult.primary}</strong>
                  {testResult.secondary ? ` | Meta: ${testResult.secondary}` : ''}
                </div>
                <div className="text-slate-500 font-mono-tabular">
                  Preview: {testResult.activeOnPreview ? 'Applied' : 'Bypassed'} · Download:{' '}
                  {testResult.activeOnDownload ? 'Applied' : 'Bypassed'} · Report PDF:{' '}
                  {testResult.activeOnReport ? 'Applied' : 'Bypassed'}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
