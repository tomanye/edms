import React, { useEffect, useState } from 'react';
import { QrCode, Download, Printer, MapPin, CheckCircle2, X } from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { pickText } from '../lib/i18n';
import { buildDocumentQrPayload, renderQrDataUrl } from '../lib/qrHelper';
import type { DocumentRecord, LanguageMode, PhysicalCustodyStatus } from '../types/dms';

interface DocumentQrModalProps {
  document: DocumentRecord;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onClose: () => void;
  onLogPhysicalCustody: (
    docId: string,
    payload: {
      status: PhysicalCustodyStatus;
      locationEn: string;
      locationAm: string;
      scanMethod: string;
    }
  ) => Promise<void>;
}

const CUSTODY_STATUSES: PhysicalCustodyStatus[] = [
  'In Vault',
  'Checked Out',
  'In Transit',
  'Archived Physical',
];

export const DocumentQrModal: React.FC<DocumentQrModalProps> = ({
  document: doc,
  lang,
  useEthiopicNumerals,
  onClose,
  onLogPhysicalCustody,
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [status, setStatus] = useState<PhysicalCustodyStatus>(doc.physicalCustody?.status || 'In Vault');
  const [locationEn, setLocationEn] = useState(
    doc.physicalCustody?.locationEn || 'Central Sovereign Vault · Cabinet B-04'
  );
  const [locationAm, setLocationAm] = useState(
    doc.physicalCustody?.locationAm || 'ማዕከላዊ ሉዓላዊ መዝገብ ቤት · ካቢኔ B-04'
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const payload = buildDocumentQrPayload(doc);
  const trackingCode = doc.trackingCode || `QR-MIDG-2019-${doc.refNumber}`;

  useEffect(() => {
    let mounted = true;
    renderQrDataUrl(payload, 240).then((url) => {
      if (mounted) setQrUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [payload]);

  const handleDownloadQrPng = () => {
    if (!qrUrl) return;
    const link = window.document.createElement('a');
    link.href = qrUrl;
    link.download = `${doc.refNumber}-QR.png`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleUpdateCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onLogPhysicalCustody(doc.id, {
        status,
        locationEn,
        locationAm,
        scanMethod: 'Physical Label Panel',
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-2xl w-full overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የወረቀት ሰነድ መከታተያ QR መለያ', 'Physical Document Tracking QR Label', lang)}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-900">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* QR Code Label Card */}
          <div className="md:col-span-5 border border-slate-200 dark:border-slate-700 rounded-lg p-4 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col items-center text-center space-y-3">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`QR Code for ${doc.refNumber}`}
                className="w-44 h-44 bg-white p-2 rounded border border-slate-200"
              />
            ) : (
              <div className="w-44 h-44 bg-slate-100 dark:bg-slate-800 rounded flex items-center justify-center text-xs text-slate-500">
                Generating QR...
              </div>
            )}

            <div className="space-y-0.5 w-full">
              <div className="text-xs font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                {doc.refNumber}
              </div>
              <div className="text-[11px] font-mono-tabular text-emerald-800 dark:text-emerald-400">
                {trackingCode}
              </div>
              <div className="text-[11px] text-slate-500 truncate ethiopic-text">
                {pickText(doc.titleAm, doc.titleEn, lang)}
              </div>
            </div>

            <div className="flex items-center gap-2 w-full pt-1">
              <button
                type="button"
                onClick={handleDownloadQrPng}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pickText('PNG አውርድ', 'Save QR PNG', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:border-emerald-700"
                title="Print Tracking Label"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Physical Custody & Check-in/Out Form */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-1.5 text-xs">
              <div className="text-slate-500">{pickText('የQR መረጃ ኮድ (Payload)', 'Encoded Tracking Payload', lang)}</div>
              <div className="p-2 font-mono-tabular text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded break-all select-all">
                {payload}
              </div>
            </div>

            {doc.physicalCustody && (
              <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                    {pickText('ወቅታዊ የአካል መዝገብ ሁኔታ', 'Current Physical Custody', lang)}
                  </span>
                  <span className="font-semibold text-emerald-800 dark:text-emerald-400">
                    {doc.physicalCustody.status}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400 ethiopic-text">
                  {pickText(doc.physicalCustody.locationAm, doc.physicalCustody.locationEn, lang)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {pickText('ተቆጣጣሪ፡ ', 'Custodian: ', lang)}
                  {pickText(doc.physicalCustody.custodianAm, doc.physicalCustody.custodianEn, lang)}
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <DualDateDisplay
                    iso={doc.physicalCustody.lastScannedAtIso}
                    useEthiopicNumerals={useEthiopicNumerals}
                    includeTime
                  />
                </div>
              </div>
            )}

            <form onSubmit={handleUpdateCustody} className="space-y-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {pickText('የአካል እንቅስቃሴ መመዝገቢያ (Check-In / Out)', 'Update Physical Custody & Location', lang)}
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PhysicalCustodyStatus)}
                  className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  {CUSTODY_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={locationEn}
                  onChange={(e) => setLocationEn(e.target.value)}
                  placeholder="Shelf / Room / Custodian Desk (English)"
                  className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                />
                <input
                  type="text"
                  value={locationAm}
                  onChange={(e) => setLocationAm(e.target.value)}
                  placeholder="ቦታ / መደርደሪያ (አማርኛ)"
                  className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md ethiopic-text"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                {savedNotice ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {pickText('ተመዝግቧል', 'Custody logged', lang)}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 font-semibold bg-slate-900 dark:bg-emerald-800 text-white rounded-md hover:bg-emerald-900 disabled:opacity-50"
                >
                  {saving ? pickText('በማስቀመጥ ላይ...', 'Logging...', lang) : pickText('ሁኔታውን መዝግብ', 'Log Custody Update', lang)}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
