import QRCode from 'qrcode';
import type { DocumentRecord } from '../types/dms';

export function buildDocumentQrPayload(doc: DocumentRecord): string {
  const tracking = doc.trackingCode || `QR-MIDG-2019-${doc.refNumber}`;
  return `MESOBDMS|${doc.id}|${doc.refNumber}|${tracking}`;
}

export async function renderQrDataUrl(text: string, size = 220): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function resolveDocumentFromQrString(
  rawInput: string,
  documents: DocumentRecord[]
): DocumentRecord | null {
  const cleaned = rawInput.trim();
  if (!cleaned) return null;

  if (cleaned.startsWith('MESOBDMS|')) {
    const parts = cleaned.split('|');
    const docId = parts[1];
    const refNumber = parts[2];
    const tracking = parts[3];
    return (
      documents.find(
        (d) =>
          d.id === docId ||
          d.refNumber.toLowerCase() === (refNumber || '').toLowerCase() ||
          (d.trackingCode && d.trackingCode.toLowerCase() === (tracking || '').toLowerCase())
      ) || null
    );
  }

  const lower = cleaned.toLowerCase();
  return (
    documents.find(
      (d) =>
        d.id.toLowerCase() === lower ||
        d.refNumber.toLowerCase() === lower ||
        (d.trackingCode && d.trackingCode.toLowerCase() === lower)
    ) || null
  );
}
