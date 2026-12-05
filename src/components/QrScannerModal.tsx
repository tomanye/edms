import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  Upload,
  ScanLine,
  X,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  MapPin,
} from 'lucide-react';
import { DualDateDisplay } from './DualDateDisplay';
import { pickText } from '../lib/i18n';
import { resolveDocumentFromQrString } from '../lib/qrHelper';
import type { DocumentRecord, LanguageMode, PhysicalCustodyStatus } from '../types/dms';

interface QrScannerModalProps {
  documents: DocumentRecord[];
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onClose: () => void;
  onSelectAndOpenDocument: (docId: string) => void;
  onLogScanCustody: (
    docId: string,
    payload: {
      status: PhysicalCustodyStatus;
      locationEn: string;
      locationAm: string;
      scanMethod: string;
    }
  ) => Promise<void>;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  documents,
  lang,
  useEthiopicNumerals,
  onClose,
  onSelectAndOpenDocument,
  onLogScanCustody,
}) => {
  const [scanMode, setScanMode] = useState<'camera' | 'upload' | 'manual'>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [rawScanned, setRawScanned] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [matchedDocId, setMatchedDocId] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanMethodLabel, setScanMethodLabel] = useState('Camera Scanner');
  const [custodyStatus, setCustodyStatus] = useState<PhysicalCustodyStatus>('In Vault');
  const [custodyLocation, setCustodyLocation] = useState('Central Sovereign Vault · Intake Desk');
  const [custodySaved, setCustodySaved] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleDecodedValue = (value: string, method: string) => {
    setRawScanned(value);
    setScanMethodLabel(method);
    const found = resolveDocumentFromQrString(value, documents);
    if (found) {
      setMatchedDocId(found.id);
      setScanError(null);
      setCustodyStatus(found.physicalCustody?.status || 'In Vault');
      setCustodyLocation(found.physicalCustody?.locationEn || 'Central Sovereign Vault');
      setCustodySaved(false);
    } else {
      setMatchedDocId(null);
      setScanError(
        pickText(
          `ከ "${value}" ጋር የሚዛመድ ሰነድ አልተገኘም`,
          `No document matched scanned payload "${value}".`,
          lang
        )
      );
    }
  };

  useEffect(() => {
    if (scanMode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          pickText(
            'በዚህ አሳሽ ውስጥ ካሜራ አይገኝም። የQR ምስል ይጫኑ ወይም መለያ ቁጥር ያስገቡ።',
            'Camera access is unavailable in this browser context. Upload a QR image or enter a tracking code below.',
            lang
          )
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraActive(true);

          const scanLoop = () => {
            if (cancelled || !videoRef.current || !canvasRef.current) return;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQR(imageData.data, imageData.width, imageData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code && code.data) {
                  handleDecodedValue(code.data, 'Live Camera QR');
                  stopCamera();
                  return;
                }
              }
            }
            rafRef.current = requestAnimationFrame(scanLoop);
          };
          rafRef.current = requestAnimationFrame(scanLoop);
        }
      } catch {
        setCameraError(
          pickText(
            'የካሜራ ፈቃድ ተከልክሏል ወይም ካሜራ አልተገኘም። የQR ምስል መጫን ወይም ኮድ ማስገባት ይችላሉ።',
            'Camera permission denied or no camera detected. Use Upload QR Image or Barcode Input.',
            lang
          )
        );
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanMode]);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = window.document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
          handleDecodedValue(code.data, 'QR Image Upload');
        } else {
          setScanError(
            pickText(
              'በተጫነው ምስል ውስጥ ትክክለኛ QR ኮድ አልተገኘም',
              'Could not detect a valid QR code in the uploaded image.',
              lang
            )
          );
          setMatchedDocId(null);
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const matchedDoc = matchedDocId ? documents.find((d) => d.id === matchedDocId) || null : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-2xl w-full overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የሰነድ QR ኮድ መቃኛ እና መከታተያ', 'Scan Physical Document QR Code', lang)}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          {[
            { id: 'camera' as const, icon: Camera, label: pickText('ቀጥታ ካሜራ', 'Camera Scan', lang) },
            { id: 'upload' as const, icon: Upload, label: pickText('የQR ምስል ጫን', 'Upload QR Image', lang) },
            { id: 'manual' as const, icon: ScanLine, label: pickText('ኮድ / ID አስገባ', 'Scanner Wedge / ID', lang) },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScanMode(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scanMode === tab.id
                    ? 'bg-emerald-800 text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Camera Mode */}
          {scanMode === 'camera' && (
            <div className="space-y-2">
              {cameraError ? (
                <div className="p-4 border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 rounded-lg text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <p>{cameraError}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setScanMode('upload')}
                        className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-amber-300 rounded font-medium text-slate-900 dark:text-slate-100"
                      >
                        {pickText('የQR ምስል ጫን', 'Switch to Image Upload', lang)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setScanMode('manual')}
                        className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-amber-300 rounded font-medium text-slate-900 dark:text-slate-100"
                      >
                        {pickText('በኮድ ፈልግ', 'Switch to ID / Code Entry', lang)}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-video max-h-60 flex items-center justify-center">
                  <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-40 h-40 border-2 border-emerald-400 rounded-lg" />
                  </div>
                  {!cameraActive && (
                    <span className="absolute text-xs text-slate-300">Initializing camera...</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Upload QR Image Mode */}
          {scanMode === 'upload' && (
            <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center cursor-pointer hover:border-emerald-700 transition-colors">
              <Upload className="w-6 h-6 text-emerald-800 dark:text-emerald-400 mx-auto mb-2" />
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {pickText('የQR ኮድ PNG/JPG ምስል ይምረጡ', 'Select a QR Code PNG/JPG image to decode', lang)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {pickText('ከሰነድ QR መለያ የወረደውን ምስል መጫን ይችላሉ', 'You can upload any downloaded document QR label PNG', lang)}
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageFileChange}
                className="hidden"
              />
            </label>
          )}

          {/* Manual / Keyboard-Wedge Scanner Input */}
          {scanMode === 'manual' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDecodedValue(manualInput, 'Handheld Barcode / Direct ID');
              }}
              className="space-y-3"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="DOC-2019-001, QR-MIDG-2019-DOC-001, or MESOBDMS|..."
                  className="flex-1 px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap"
                >
                  {pickText('አረጋግጥ', 'Lookup Code', lang)}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span>{pickText('ፈጣን ናሙናዎች፡', 'Quick test codes:', lang)}</span>
                {documents.filter((d) => d.status !== 'Trashed').slice(0, 3).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      const code = d.trackingCode || d.refNumber;
                      setManualInput(code);
                      handleDecodedValue(code, 'Quick Lookup');
                    }}
                    className="px-2 py-0.5 font-mono-tabular bg-slate-100 dark:bg-slate-800 rounded hover:text-emerald-800"
                  >
                    {d.refNumber}
                  </button>
                ))}
              </div>
            </form>
          )}

          {/* Error Feedback */}
          {scanError && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-700 dark:text-red-300">
              {scanError}
            </div>
          )}

          {/* Matched Document Card & Physical Check-In/Out */}
          {matchedDoc && (
            <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{pickText('ሰነድ ተለይቷል', 'Document Verified', lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{matchedDoc.refNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{matchedDoc.version}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                    {pickText(matchedDoc.titleAm, matchedDoc.titleEn, lang)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Decoded: <span className="font-mono-tabular">{rawScanned}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectAndOpenDocument(matchedDoc.id);
                    stopCamera();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap"
                >
                  <span>{pickText('ሰነዱን ክፈት', 'Open Document', lang)}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Log Scan / Update Physical Location */}
              <div className="pt-3 border-t border-emerald-200/70 dark:border-emerald-800/70 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                    {pickText('የአካል መዝገብ ፍተሻ መዝግብ', 'Log Physical Custody Scan', lang)}
                  </span>
                  {matchedDoc.physicalCustody && (
                    <span className="text-[11px] text-slate-500">
                      Last: <DualDateDisplay iso={matchedDoc.physicalCustody.lastScannedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={custodyStatus}
                    onChange={(e) => setCustodyStatus(e.target.value as PhysicalCustodyStatus)}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    <option value="In Vault">In Vault</option>
                    <option value="Checked Out">Checked Out</option>
                    <option value="In Transit">In Transit</option>
                    <option value="Archived Physical">Archived Physical</option>
                  </select>
                  <input
                    type="text"
                    value={custodyLocation}
                    onChange={(e) => setCustodyLocation(e.target.value)}
                    placeholder="Current shelf / desk"
                    className="sm:col-span-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                </div>

                <div className="flex items-center justify-between">
                  {custodySaved ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {pickText('የQR ፍተሻ በኦዲት መዝገብ ተመዝግቧል ✓', 'Scan recorded in physical custody & audit log ✓', lang)}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await onLogScanCustody(matchedDoc.id, {
                        status: custodyStatus,
                        locationEn: custodyLocation,
                        locationAm: custodyLocation,
                        scanMethod: scanMethodLabel,
                      });
                      setCustodySaved(true);
                    }}
                    className="px-3.5 py-1.5 font-semibold bg-slate-900 text-white rounded hover:bg-emerald-900"
                  >
                    {pickText('ፍተሻውን መዝግብ', 'Record Scan', lang)}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
