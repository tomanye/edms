import { formatDualDate, getEatPartsFromIso } from './ethiopianCalendar';
import type {
  DocumentRecord,
  DocumentWatermarkSettings,
  LanguageMode,
  RoleId,
  SystemSettings,
  UserAccount,
} from '../types/dms';

export interface WatermarkRenderContext {
  doc?: (Pick<DocumentRecord, 'refNumber' | 'classification' | 'departmentEn' | 'departmentAm'> & {
    status?: DocumentRecord['status'];
    version?: string;
  }) | null;
  user: Pick<UserAccount, 'id' | 'username' | 'nameEn' | 'nameAm' | 'departmentEn' | 'roleId'>;
  settings: Pick<SystemSettings, 'organizationNameEn' | 'organizationNameAm' | 'useEthiopicNumerals'>;
  lang: LanguageMode;
  nowIso?: string;
}

/** Determine whether a watermark MUST appear for a document based on classification policy and role exemptions */
export function isWatermarkActiveForDoc(
  wm: DocumentWatermarkSettings,
  classification: 'Public' | 'Internal' | 'Confidential' | 'Restricted',
  userRole: RoleId,
  surface: 'preview' | 'download' | 'report' | 'print'
): boolean {
  const policy = wm.classificationPolicies?.[classification];
  const mandatoryForClass = Boolean(policy?.mandatory);

  // Check if role is explicitly exempted AND admin bypass is permitted
  const isExempt = wm.allowBypassByAdmin && wm.exemptRoles.includes(userRole);
  if (isExempt && !mandatoryForClass) return false;
  if (isExempt && mandatoryForClass && userRole === 'super_admin') return false;

  if (!wm.enabled && !mandatoryForClass) return false;

  if (surface === 'preview') return wm.enforceOnPreview || mandatoryForClass;
  if (surface === 'download') return wm.enforceOnDownload || mandatoryForClass;
  if (surface === 'print') return (wm.enforceOnPrint ?? wm.enforceOnDownload) || mandatoryForClass;
  return wm.enforceOnReportPdf || mandatoryForClass;
}

export function shouldApplyWatermarkOnPage(
  wm: DocumentWatermarkSettings,
  pageNumber: number
): boolean {
  if (wm.applyPages === 'all') return true;
  if (wm.applyPages === 'first') return pageNumber === 1;
  const tokens = (wm.selectedPagesSpec || '1')
    .split(',')
    .map((t) => Number(t.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (tokens.length === 0) return true;
  return tokens.includes(pageNumber);
}

/** Resolve static, dynamic, and bilingual watermark label with real user/doc/date placeholders */
export function resolveWatermarkLines(
  wm: DocumentWatermarkSettings,
  ctx: WatermarkRenderContext
): { primary: string; secondary?: string } {
  const iso = ctx.nowIso || new Date().toISOString();
  const dualDate = formatDualDate(iso, { useEthiopicNumerals: ctx.settings.useEthiopicNumerals });
  const eatParts = getEatPartsFromIso(iso);
  const eatTime = `${String(eatParts.hour).padStart(2, '0')}:${String(eatParts.minute).padStart(2, '0')} EAT`;

  const staticAmMap: Record<DocumentWatermarkSettings['staticText'], string> = {
    Confidential: 'ሚስጥራዊ',
    Draft: 'ረቂቅ',
    'Official Copy': 'ኦፊሴላዊ ቅጂ',
    'Internal Use Only': 'ለውስጥ አገልግሎት ብቻ',
    Custom: wm.customTextAm || 'ቁጥጥር የሚደረግበት ሰነድ',
  };

  const staticEn =
    wm.staticText === 'Custom'
      ? wm.customTextEn || 'CONTROLLED RECORD'
      : wm.staticText.toUpperCase();
  const staticAm = staticAmMap[wm.staticText];

  const classOverride = ctx.doc
    ? wm.classificationPolicies?.[ctx.doc.classification]?.labelOverride
    : undefined;

  const baseEn = classOverride || staticEn;
  const baseAm = staticAm;

  const statusAmMap: Record<DocumentRecord['status'], string> = {
    Active: 'ንቁ',
    'In Review': 'በግምገማ ላይ',
    Archived: 'በማህደር የተቀመጠ',
    Trashed: 'የተሰረዘ',
  };

  const placeholderTokens: string[] = [];
  for (const key of wm.includePlaceholders || []) {
    if (key === 'UserID') placeholderTokens.push(`UID:${ctx.user.id}`);
    else if (key === 'Username') placeholderTokens.push(`@${ctx.user.username}`);
    else if (key === 'DocumentStatus' && ctx.doc?.status) {
      placeholderTokens.push(
        ctx.lang === 'am'
          ? `ሁኔታ:${statusAmMap[ctx.doc.status] || ctx.doc.status}`
          : `STATUS:${ctx.doc.status.toUpperCase()}`
      );
    } else if (key === 'Version' && ctx.doc?.version) {
      placeholderTokens.push(ctx.doc.version);
    } else if (key === 'Date') placeholderTokens.push(dualDate);
    else if (key === 'Time') placeholderTokens.push(eatTime);
    else if (key === 'DocumentNumber' && ctx.doc?.refNumber) placeholderTokens.push(ctx.doc.refNumber);
    else if (key === 'Department') placeholderTokens.push(ctx.doc?.departmentEn || ctx.user.departmentEn);
    else if (key === 'Organization') placeholderTokens.push(ctx.settings.organizationNameEn);
  }

  const metaLine = placeholderTokens.join(' · ');

  if (wm.mode === 'static') {
    return {
      primary: ctx.lang === 'am' ? baseAm : baseEn,
      secondary: ctx.lang === 'bilingual' ? baseAm : undefined,
    };
  }

  if (wm.mode === 'bilingual') {
    return {
      primary: `${baseAm} · ${baseEn}`,
      secondary: metaLine || undefined,
    };
  }

  // dynamic mode
  return {
    primary: ctx.lang === 'am' ? `${baseAm} · ${ctx.doc?.refNumber || ''}`.trim() : baseEn,
    secondary: metaLine || `${ctx.user.username} · ${dualDate}`,
  };
}
