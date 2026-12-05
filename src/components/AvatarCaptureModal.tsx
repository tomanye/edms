import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  VideoOff,
  X,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import type { LanguageMode } from '../types/dms';

interface AvatarCaptureModalProps {
  open: boolean;
  currentAvatarUrl?: string;
  userName: string;
  lang: LanguageMode;
  onClose: () => void;
  onSaveAvatar: (dataUrl: string) => Promise<void>;
  onRemoveAvatar?: () => Promise<void>;
}

const OUTPUT_SIZE = 320;
const MAX_DATA_URL_LENGTH = 390000;

function cropSourceToSquareJpeg(
  source: HTMLVideoElement | HTMLImageElement,
  sourceWidth: number,
  sourceHeight: number,
  mirror: boolean
): string {
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  const side = Math.min(sourceWidth, sourceHeight);
  const sx = Math.max(0, (sourceWidth - side) / 2);
  const sy = Math.max(0, (sourceHeight - side) / 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

  if (mirror) {
    ctx.save();
    ctx.translate(OUTPUT_SIZE, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.restore();
  } else {
    ctx.drawImage(source, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  }

  let quality = 0.86;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.45) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

export const AvatarCaptureModal: React.FC<AvatarCaptureModalProps> = ({
  open,
  currentAvatarUrl,
  userName,
  lang,
  onClose,
  onSaveAvatar,
  onRemoveAvatar,
}) => {
  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        pickText(
          'ይህ አሳሽ የካሜራ መዳረሻን አይደግፍም። እባክዎ ፋይል ይጫኑ።',
          'Camera access is not supported in this browser. You can upload an image file instead.',
          lang
        )
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraReady(true);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? pickText(
              'የካሜራ ፈቃድ ተከልክሏል። በአሳሹ ቅንብር ካሜራን ይፍቀዱ ወይም ፎቶ ከፋይል ይጫኑ።',
              'Camera permission was denied. Allow camera access in your browser or upload a photo file.',
              lang
            )
          : pickText(
              'ካሜራ ማግኘት አልተቻለም። እባክዎ ፎቶ ከፋይል ይጫኑ።',
              'No accessible camera was found. You can upload a photo from your device instead.',
              lang
            );
      setCameraError(msg);
    }
  }, [facingMode, lang, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setPreviewDataUrl(null);
      setActionError(null);
      setCameraError(null);
      return;
    }
    if (mode === 'camera' && !previewDataUrl) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, mode, previewDataUrl, startCamera, stopCamera]);

  if (!open) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    setActionError(null);
    try {
      const dataUrl = cropSourceToSquareJpeg(
        video,
        video.videoWidth,
        video.videoHeight,
        facingMode === 'user'
      );
      setPreviewDataUrl(dataUrl);
      stopCamera();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to capture image.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActionError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setActionError(
        pickText(
          'PNG፣ JPEG ወይም WebP ምስል ብቻ ይምረጡ።',
          'Please select a PNG, JPEG, or WebP image file.',
          lang
        )
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setActionError(
        pickText('የፋይሉ መጠን ከ10 MB መብለጥ የለበትም።', 'Image file must be 10 MB or smaller.', lang)
      );
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const dataUrl = cropSourceToSquareJpeg(img, img.naturalWidth, img.naturalHeight, false);
        setPreviewDataUrl(dataUrl);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to process image.');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setActionError(
        pickText('ምስሉን ማንበብ አልተቻለም።', 'Could not decode the selected image file.', lang)
      );
    };
    img.src = objectUrl;
  };

  const handleSave = async () => {
    if (!previewDataUrl) return;
    setSaving(true);
    setActionError(null);
    try {
      await onSaveAvatar(previewDataUrl);
      stopCamera();
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save profile photo.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!onRemoveAvatar) return;
    setSaving(true);
    setActionError(null);
    try {
      await onRemoveAvatar();
      stopCamera();
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove profile photo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={pickText('የመገለጫ ፎቶ አዘምን', 'Update Profile Photo', lang)}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-md w-full overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {pickText('የመገለጫ ፎቶ አዘምን', 'Update Profile Photo', lang)}
            </h3>
            <p className="text-[11px] text-slate-500">{userName}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="px-5 pt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPreviewDataUrl(null);
              setActionError(null);
              setMode('camera');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              mode === 'camera'
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{pickText('በካሜራ አንሳ', 'Take Photo', lang)}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewDataUrl(null);
              setActionError(null);
              setMode('upload');
            }}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              mode === 'upload'
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{pickText('ፋይል ጫን', 'Upload Image', lang)}</span>
          </button>
        </div>

        {/* Viewport */}
        <div className="p-5 space-y-4">
          {actionError && (
            <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {actionError}
            </div>
          )}

          {previewDataUrl ? (
            <div className="space-y-3 text-center">
              <div className="w-64 h-64 mx-auto rounded-xl overflow-hidden border-2 border-emerald-700 bg-slate-100 dark:bg-slate-800">
                <img
                  src={previewDataUrl}
                  alt="Avatar preview"
                  className="w-full h-full object-cover"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                {pickText(
                  'ፎቶው ወደ ካሬ (320×320) ተስተካክሏል። ለማስቀመጥ ይጫኑ ወይም እንደገና ያንሱ።',
                  'Center-cropped to 320×320. Save as your avatar or retake.',
                  lang
                )}
              </p>
            </div>
          ) : mode === 'camera' ? (
            <div className="space-y-3">
              <div className="relative w-64 h-64 mx-auto rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 flex items-center justify-center">
                {cameraError ? (
                  <div className="p-5 text-center space-y-2.5 text-slate-300">
                    <VideoOff className="w-8 h-8 mx-auto text-slate-400" />
                    <p className="text-xs leading-relaxed">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-white border border-slate-600"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{pickText('እንደገና ሞክር', 'Retry Camera', lang)}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`w-full h-full object-cover ${
                        facingMode === 'user' ? 'scale-x-[-1]' : ''
                      }`}
                    />
                    {!cameraReady && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70">
                        <div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-3 rounded-full border border-white/40"
                    />
                  </>
                )}
              </div>

              {!cameraError && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-700"
                    title={pickText('ካሜራ ቀይር', 'Switch camera', lang)}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{pickText('ካሜራ ቀይር', 'Flip', lang)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!cameraReady}
                    onClick={handleCapture}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-40"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{pickText('ፎቶ አንሳ', 'Capture Photo', lang)}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-56 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-700 bg-slate-50 dark:bg-slate-800/40 flex flex-col items-center justify-center gap-2 p-6 text-center transition-colors"
              >
                <Upload className="w-7 h-7 text-emerald-700 dark:text-emerald-400" />
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {pickText('የመገለጫ ፎቶ ይምረጡ', 'Click to choose a photo', lang)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {pickText(
                    'PNG፣ JPEG ወይም WebP (በራስ-ሰር ወደ 320×320 ይስተካከላል)',
                    'PNG, JPEG, or WebP · automatically center-cropped & optimized',
                    lang
                  )}
                </div>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900">
          <div>
            {currentAvatarUrl && onRemoveAvatar && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRemove()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{pickText('አስወግድ', 'Remove', lang)}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {previewDataUrl && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setPreviewDataUrl(null);
                  setActionError(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{pickText('እንደገና', 'Retake', lang)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {pickText('ዝጋ', 'Cancel', lang)}
            </button>
            {previewDataUrl && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? pickText('በማስቀመጥ ላይ...', 'Saving...', lang)
                    : pickText('ፎቶ አስቀምጥ', 'Set as Avatar', lang)}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
