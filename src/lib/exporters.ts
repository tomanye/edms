import { formatDualDate } from './ethiopianCalendar';

/** Export array of objects as UTF-8 BOM CSV so Excel/LibreOffice renders Ge'ez script cleanly with zero mojibake */
export function downloadUtf8Csv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number): string => {
    const raw = String(val ?? '');
    const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvBody = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\r\n');
  // Prepend UTF-8 BOM (\uFEFF) for flawless Ge'ez rendering in spreadsheet software
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/** Export rich bilingual Word-compatible document (.doc) with Ethiopic font declaration and optional watermark banner */
export function downloadWordDocument(params: {
  filename: string;
  refNumber: string;
  titleAm: string;
  titleEn: string;
  dateIso: string;
  senderAm: string;
  senderEn: string;
  recipientAm: string;
  recipientEn: string;
  bodyAm: string;
  bodyEn: string;
  watermarkPrimary?: string;
  watermarkSecondary?: string;
}): void {
  const dualDate = formatDualDate(params.dateIso);
  const watermarkBlock = params.watermarkPrimary
    ? `<div style="border:1px dashed #94a3b8;padding:6px 10px;margin-bottom:14px;font-size:9pt;color:#475569;text-align:center;">
        <strong>WATERMARK: ${escapeHtml(params.watermarkPrimary)}</strong>${
        params.watermarkSecondary ? ` &nbsp;|&nbsp; ${escapeHtml(params.watermarkSecondary)}` : ''
      }
      </div>`
    : '';

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="am">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(params.refNumber)}</title>
<style>
  body { font-family: "Noto Sans Ethiopic", "Nyala", "Abyssinica SIL", "Public Sans", sans-serif; line-height: 1.65; color: #0f172a; margin: 36px; }
  .header { border-bottom: 2px solid #14532d; padding-bottom: 12px; margin-bottom: 20px; }
  .gov { font-size: 14pt; font-weight: bold; color: #14532d; }
  .meta { font-size: 10pt; color: #475569; margin-top: 6px; }
  .cols { width: 100%; border-collapse: collapse; margin-top: 16px; }
  .cols td { width: 50%; vertical-align: top; padding: 12px; border: 1px solid #cbd5e1; }
  h2 { font-size: 12pt; margin: 0 0 8px 0; }
</style>
</head>
<body>
  ${watermarkBlock}
  <div class="header">
    <div class="gov">የኢትዮጵያ ፌዴራላዊ ዲሞክራሲያዊ ሪፐብሊክ · Federal Democratic Republic of Ethiopia</div>
    <div class="meta">ቁጥር / Ref: <strong>${escapeHtml(params.refNumber)}</strong> &nbsp;|&nbsp; ቀን / Date: <strong>${escapeHtml(dualDate)}</strong></div>
  </div>
  <table class="cols">
    <tr>
      <td>
        <h2>${escapeHtml(params.titleAm)}</h2>
        <p><strong>ላኪ:</strong> ${escapeHtml(params.senderAm)}<br/><strong>ተቀባይ:</strong> ${escapeHtml(params.recipientAm)}</p>
        <p>${escapeHtml(params.bodyAm).replace(/\n/g, '<br/>')}</p>
      </td>
      <td>
        <h2>${escapeHtml(params.titleEn)}</h2>
        <p><strong>From:</strong> ${escapeHtml(params.senderEn)}<br/><strong>To:</strong> ${escapeHtml(params.recipientEn)}</p>
        <p>${escapeHtml(params.bodyEn).replace(/\n/g, '<br/>')}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], { type: 'application/msword;charset=utf-8;' });
  triggerBlobDownload(blob, `${params.filename}.doc`);
}

/** Export printable bilingual Report HTML/PDF bundle respecting PDF Reporting & Watermark settings */
export function downloadReportPdfHtml(params: {
  filename: string;
  headerTitleAm: string;
  headerTitleEn: string;
  footerTextAm: string;
  footerTextEn: string;
  dateRangeLabel: string;
  exportedBy: string;
  exportedAtLabel: string;
  paperSize: 'A4' | 'Letter';
  watermarkPrimary?: string;
  watermarkSecondary?: string;
  watermarkOpacity?: number;
  watermarkColor?: string;
  watermarkRotationDeg?: number;
  metricsRows: { label: string; docs: number; slaPct: number }[];
  sopRows: { code: string; title: string; complianceRate: number }[];
}): void {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(params.watermarkColor || '')
    ? params.watermarkColor!
    : '#1e293b';
  const safeOpacity = Math.max(0.02, Math.min(1, Number(params.watermarkOpacity ?? 0.14) || 0.14));
  const safeRotation = Math.max(-180, Math.min(180, Number(params.watermarkRotationDeg ?? -32) || -32));
  const wmOverlay = params.watermarkPrimary
    ? `<div class="wm" style="color:${safeColor};opacity:${safeOpacity};transform:translate(-50%,-50%) rotate(${safeRotation}deg);">
        <div>${escapeHtml(params.watermarkPrimary)}</div>
        ${params.watermarkSecondary ? `<div class="wm-sub">${escapeHtml(params.watermarkSecondary)}</div>` : ''}
      </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="am">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(params.headerTitleEn)}</title>
<style>
  @page { size: ${params.paperSize}; margin: 18mm; }
  body { font-family: "Noto Sans Ethiopic", "Public Sans", system-ui, sans-serif; color: #0f172a; margin: 28px; position: relative; }
  .wm { position: fixed; top: 50%; left: 50%; font-size: 30pt; font-weight: 800; text-align: center; pointer-events: none; z-index: 99; white-space: nowrap; }
  .wm-sub { font-size: 10pt; font-family: monospace; margin-top: 4px; }
  .header { border-bottom: 2px solid #14532d; padding-bottom: 10px; margin-bottom: 18px; }
  .title-am { font-size: 13pt; font-weight: 700; color: #14532d; }
  .title-en { font-size: 12pt; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .meta { font-size: 9pt; color: #475569; margin-top: 6px; }
  h3 { font-size: 11pt; margin: 18px 0 8px; color: #14532d; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-bottom: 16px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  th { background: #f8fafc; font-weight: 600; }
  .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 8.5pt; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  ${wmOverlay}
  <div class="header">
    <div class="title-am">${escapeHtml(params.headerTitleAm)}</div>
    <div class="title-en">${escapeHtml(params.headerTitleEn)}</div>
    <div class="meta">Period: ${escapeHtml(params.dateRangeLabel)} &nbsp;|&nbsp; Exported by: ${escapeHtml(params.exportedBy)} &nbsp;|&nbsp; ${escapeHtml(params.exportedAtLabel)}</div>
  </div>
  <h3>Directorate SLA Compliance & Document Throughput</h3>
  <table>
    <thead><tr><th>Directorate</th><th>Managed Docs</th><th>SLA Compliance</th></tr></thead>
    <tbody>
      ${params.metricsRows
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r.label)}</td><td>${r.docs}</td><td>${r.slaPct}%</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <h3>SOP Compliance Summary</h3>
  <table>
    <thead><tr><th>SOP Code</th><th>Title</th><th>Compliance Rate</th></tr></thead>
    <tbody>
      ${params.sopRows
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.code)}</td><td>${escapeHtml(s.title)}</td><td>${s.complianceRate}%</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="footer">
    <span>${escapeHtml(params.footerTextAm)} · ${escapeHtml(params.footerTextEn)}</span>
    <span>${escapeHtml(params.paperSize)} Official Export</span>
  </div>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(blob, `${params.filename}.html`);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Export a standalone print-ready PDF HTML copy of a document with dynamic watermark overlay */
export function downloadPrintableDocumentPdfHtml(params: {
  filename: string;
  refNumber: string;
  titleAm: string;
  titleEn: string;
  status: string;
  classification: string;
  version: string;
  departmentEn: string;
  departmentAm: string;
  dateIso: string;
  bodyEn: string;
  bodyAm?: string;
  exportedBy: string;
  exportedById: string;
  organizationNameEn: string;
  organizationNameAm: string;
  watermarkPrimary?: string;
  watermarkSecondary?: string;
  watermarkOpacity?: number;
  watermarkColor?: string;
  watermarkRotationDeg?: number;
  watermarkFontSizePx?: number;
  watermarkRepeatTile?: boolean;
}): void {
  const dualDate = formatDualDate(params.dateIso);
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(params.watermarkColor || '')
    ? params.watermarkColor!
    : '#1e293b';
  const safeOpacity = Math.max(0.04, Math.min(0.85, Number(params.watermarkOpacity ?? 0.14) || 0.14));
  const safeRotation = Math.max(-90, Math.min(90, Number(params.watermarkRotationDeg ?? -32) || -32));
  const safeFontPx = Math.max(12, Math.min(56, Number(params.watermarkFontSizePx ?? 24) || 24));

  const wmBlock = params.watermarkPrimary
    ? params.watermarkRepeatTile
      ? `<div class="wm-grid">${Array.from({ length: 6 })
          .map(
            () =>
              `<div class="wm-cell" style="color:${safeColor};opacity:${safeOpacity};font-size:${safeFontPx}px;transform:rotate(${safeRotation}deg);">
                <div>${escapeHtml(params.watermarkPrimary!)}</div>
                ${params.watermarkSecondary ? `<div class="wm-sub">${escapeHtml(params.watermarkSecondary)}</div>` : ''}
              </div>`
          )
          .join('')}</div>`
      : `<div class="wm-single" style="color:${safeColor};opacity:${safeOpacity};font-size:${Math.round(safeFontPx * 1.15)}px;transform:translate(-50%,-50%) rotate(${safeRotation}deg);">
          <div>${escapeHtml(params.watermarkPrimary)}</div>
          ${params.watermarkSecondary ? `<div class="wm-sub">${escapeHtml(params.watermarkSecondary)}</div>` : ''}
        </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(params.refNumber)} — ${escapeHtml(params.titleEn)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: "Noto Sans Ethiopic", "Public Sans", system-ui, sans-serif; color: #0f172a; margin: 0; padding: 28px; position: relative; min-height: 100vh; }
  .wm-single { position: fixed; top: 50%; left: 50%; font-weight: 800; text-align: center; pointer-events: none; z-index: 99; max-width: 90%; line-height: 1.2; letter-spacing: 0.06em; }
  .wm-grid { position: fixed; inset: 0; display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(3, 1fr); place-items: center; pointer-events: none; z-index: 99; padding: 24px; }
  .wm-cell { font-weight: 800; text-align: center; line-height: 1.2; max-width: 280px; letter-spacing: 0.05em; }
  .wm-sub { font-size: 0.42em; font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 600; margin-top: 4px; letter-spacing: 0.02em; }
  .header { border-bottom: 2px solid #065F46; padding-bottom: 12px; margin-bottom: 18px; }
  .org-am { font-size: 12pt; font-weight: 700; color: #065F46; }
  .org-en { font-size: 11pt; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .meta-bar { display: flex; flex-wrap: wrap; gap: 14px; font-size: 8.5pt; color: #475569; margin-top: 8px; padding: 8px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; }
  .doc-title { font-size: 14pt; font-weight: 700; margin: 16px 0 4px; color: #0f172a; }
  .doc-title-am { font-size: 12pt; font-weight: 600; margin: 0 0 14px; color: #334155; }
  .body-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px; line-height: 1.7; font-size: 10pt; white-space: pre-wrap; background: #ffffff; }
  .footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 8pt; color: #64748b; display: flex; justify-content: space-between; }
  @media print { .no-print { display: none !important; } }
  .no-print { margin-bottom: 16px; padding: 8px 12px; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; font-size: 9pt; color: #065f46; display: flex; justify-content: space-between; align-items: center; }
  .print-btn { background: #065f46; color: #fff; border: none; border-radius: 4px; padding: 5px 12px; font-size: 8.5pt; font-weight: 600; cursor: pointer; }
</style>
</head>
<body>
  ${wmBlock}
  <div class="no-print">
    <span>Controlled watermarked copy — use <strong>Print / Save as PDF</strong> to generate a stamped PDF.</span>
    <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  <div class="header">
    <div class="org-am">${escapeHtml(params.organizationNameAm)}</div>
    <div class="org-en">${escapeHtml(params.organizationNameEn)}</div>
    <div class="meta-bar">
      <span><strong>Ref:</strong> ${escapeHtml(params.refNumber)}</span>
      <span><strong>Status:</strong> ${escapeHtml(params.status)}</span>
      <span><strong>Classification:</strong> ${escapeHtml(params.classification)}</span>
      <span><strong>Version:</strong> ${escapeHtml(params.version)}</span>
      <span><strong>Date:</strong> ${escapeHtml(dualDate)}</span>
      <span><strong>Dept:</strong> ${escapeHtml(params.departmentEn)}</span>
    </div>
  </div>
  <h1 class="doc-title">${escapeHtml(params.titleEn)}</h1>
  ${params.titleAm ? `<div class="doc-title-am">${escapeHtml(params.titleAm)}</div>` : ''}
  <div class="body-box">${escapeHtml(params.bodyEn)}${params.bodyAm ? `\n\n---\n\n${escapeHtml(params.bodyAm)}` : ''}</div>
  <div class="footer">
    <span>Traceable Export · User: ${escapeHtml(params.exportedBy)} (UID:${escapeHtml(params.exportedById)})</span>
    <span>${params.watermarkPrimary ? escapeHtml(params.watermarkPrimary) : 'Official Record'}</span>
  </div>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(blob, `${params.filename}-watermarked-pdf.html`);
}

/** Export structured JSON data as a formatted downloadable file */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.json') ? filename : `${filename}.json`);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
