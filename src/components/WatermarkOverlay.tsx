import React from 'react';
import {
  isWatermarkActiveForDoc,
  resolveWatermarkLines,
  shouldApplyWatermarkOnPage,
} from '../lib/watermarkHelper';
import type {
  DocumentRecord,
  DocumentWatermarkSettings,
  LanguageMode,
  SystemSettings,
  UserAccount,
} from '../types/dms';

interface WatermarkOverlayProps {
  watermark: DocumentWatermarkSettings;
  doc?: (Pick<DocumentRecord, 'refNumber' | 'classification' | 'departmentEn' | 'departmentAm'> & {
    status?: DocumentRecord['status'];
    version?: string;
  }) | null;
  user: Pick<UserAccount, 'id' | 'username' | 'nameEn' | 'nameAm' | 'departmentEn' | 'roleId'>;
  settings: Pick<SystemSettings, 'organizationNameEn' | 'organizationNameAm' | 'useEthiopicNumerals'>;
  lang: LanguageMode;
  surface: 'preview' | 'download' | 'report' | 'print';
  pageNumber?: number;
  forceShow?: boolean;
  className?: string;
}

export const WatermarkOverlay: React.FC<WatermarkOverlayProps> = ({
  watermark,
  doc,
  user,
  settings,
  lang,
  surface,
  pageNumber = 1,
  forceShow = false,
  className = '',
}) => {
  const classification = doc?.classification || 'Internal';
  const active =
    forceShow || isWatermarkActiveForDoc(watermark, classification, user.roleId, surface);

  if (!active || !shouldApplyWatermarkOnPage(watermark, pageNumber)) {
    return null;
  }

  const lines = resolveWatermarkLines(watermark, {
    doc,
    user,
    settings,
    lang,
  });

  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(watermark.colorHex || '')
    ? watermark.colorHex
    : '#1e293b';

  const sharedStyle: React.CSSProperties = {
    color: safeColor,
    opacity: Math.max(0.04, Math.min(0.85, Number(watermark.opacity) || 0.14)),
    fontSize: `${Math.max(10, Math.min(64, Number(watermark.fontSizePx) || 24))}px`,
    transform: `rotate(${Math.max(-90, Math.min(90, Number(watermark.rotationDeg) || -32))}deg)`,
  };

  if (watermark.repeatTile) {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 overflow-hidden pointer-events-none select-none z-10 grid grid-cols-2 grid-rows-3 place-items-center p-4 ${className}`}
      >
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} style={sharedStyle} className="text-center font-display font-bold tracking-wider leading-tight max-w-[260px]">
            <div className="ethiopic-text break-words">{lines.primary}</div>
            {lines.secondary && (
              <div className="mt-0.5 text-[0.42em] font-mono-tabular font-semibold tracking-normal break-words">
                {lines.secondary}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  const positionClassMap: Record<DocumentWatermarkSettings['position'], string> = {
    diagonal: 'inset-0 flex items-center justify-center',
    center: 'inset-0 flex items-center justify-center',
    'top-left': 'top-6 left-6',
    'top-right': 'top-6 right-6 text-right',
    'bottom-left': 'bottom-10 left-6',
    'bottom-right': 'bottom-10 right-6 text-right',
  };

  return (
    <div
      aria-hidden="true"
      className={`absolute pointer-events-none select-none z-10 overflow-hidden ${positionClassMap[watermark.position]} ${className}`}
    >
      <div style={sharedStyle} className="text-center font-display font-bold tracking-wider leading-tight px-4 max-w-full">
        <div className="ethiopic-text break-words">{lines.primary}</div>
        {lines.secondary && (
          <div className="mt-1 text-[0.42em] font-mono-tabular font-semibold tracking-normal break-words">
            {lines.secondary}
          </div>
        )}
      </div>
    </div>
  );
};
