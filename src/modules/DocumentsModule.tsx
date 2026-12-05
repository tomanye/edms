import React, { useEffect, useMemo, useState } from 'react';
import {
  Star,
  Lock,
  Unlock,
  ShieldAlert,
  Trash2,
  RotateCcw,
  Plus,
  Download,
  FileText,
  Printer,
  ArrowUpDown,
  History,
  QrCode,
  ScanLine,
  PenTool,
  MoreVertical,
  UserPlus,
  ScanText,
  Users,
  FileEdit,
  Eye,
  GitCompare,
  UserCheck,
  FolderInput,
  Droplets,
  UploadCloud,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AmharicTextInput } from '../components/AmharicTextInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DocumentActionModals, type DocumentModalAction, type EditDocumentPayload } from '../components/DocumentActionModals';
import { DocumentCheckInModal } from '../components/DocumentCheckInModal';
import {
  DocumentFacetFilterBar,
  EMPTY_FACETS,
  countActiveFacets,
} from '../components/DocumentFacetFilterBar';
import { DocumentOcrModal } from '../components/DocumentOcrModal';
import { DocumentQrModal } from '../components/DocumentQrModal';
import { DocumentShareModal } from '../components/DocumentShareModal';
import { DocumentUploadModal } from '../components/DocumentUploadModal';
import { DocumentVersionPanel } from '../components/DocumentVersionPanel';
import { CONTEXT_ICONS, DriveContextMenu, type ContextMenuItem } from '../components/DriveContextMenu';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { IntegratedPdfViewer } from '../components/IntegratedPdfViewer';
import { PdfSignaturePreview } from '../components/PdfSignaturePreview';
import { SignatureWorkflowPanel, type CreateSignatureWorkflowPayload } from '../components/SignatureWorkflowPanel';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { VersionDiffViewer } from '../components/VersionDiffViewer';
import { WatermarkConfigModal } from '../components/WatermarkConfigModal';
import { WatermarkOverlay } from '../components/WatermarkOverlay';
import { amharicIncludes, compareAmharic } from '../lib/amharic';
import {
  canEditDoc,
  canShareOrManageDoc,
  resolveEffectiveDocPermission,
} from '../lib/docPermissions';
import { downloadPrintableDocumentPdfHtml, downloadWordDocument } from '../lib/exporters';
import { pickText } from '../lib/i18n';
import { isWatermarkActiveForDoc, resolveWatermarkLines } from '../lib/watermarkHelper';
import type {
  AnnotationToolType,
  DmsState,
  DocumentAnnotation,
  DocumentFacetCriteria,
  DocumentLinkShareConfig,
  DocumentPermissionLevel,
  DocumentRecord,
  DocumentWatermarkSettings,
  LanguageMode,
  PhysicalCustodyStatus,
  RolePermissionMatrix,
  SavedDocumentFilter,
  SharePrincipalType,
  UserAccount,
} from '../types/dms';

interface DocumentsModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onlinePresence: Record<string, string[]>;
  onActiveDocumentChange?: (docId: string | null) => void;
  onCreateDocument: (payload: Partial<DocumentRecord>) => Promise<void>;
  onUpdateDocument: (
    id: string,
    patch: {
      starred?: boolean;
      status?: string;
      legalHold?: boolean;
      titleEn?: string;
      titleAm?: string;
      summaryEn?: string;
      summaryAm?: string;
      bodyEn?: string;
      bodyAm?: string;
      category?: DocumentRecord['category'];
      classification?: DocumentRecord['classification'];
      retentionYears?: number;
      folderPath?: string;
      addShortcutFolder?: string;
      pdfDataUrl?: string | null;
      pdfFileName?: string | null;
    }
  ) => Promise<void>;
  onDeleteDocumentPermanent: (id: string) => Promise<void>;
  onBulkDocumentAction: (payload: {
    ids: string[];
    action: 'move' | 'status' | 'trash' | 'restore' | 'purge';
    folderPath?: string;
    status?: DocumentRecord['status'];
  }) => Promise<{ processed: number; skipped: Array<{ id: string; refNumber: string; reason: string }> }>;
  onCopyDocument: (id: string, folderPath: string) => Promise<void>;
  onUploadRevision: (
    docId: string,
    payload: { versionLabelEn: string; versionLabelAm: string; changeSummaryEn: string; changeSummaryAm: string; bodyEn: string; bodyAm: string }
  ) => Promise<void>;
  onRestoreVersion: (docId: string, versionId: string) => Promise<void>;
  onLogDocumentAudit: (docId: string, action: string, detailsEn: string, detailsAm: string) => Promise<void>;
  activeUser: UserAccount;
  externalSelectedDocId?: string | null;
  onOpenQrScanner: () => void;
  onScanDocument: (
    docId: string,
    payload: {
      status: PhysicalCustodyStatus;
      locationEn: string;
      locationAm: string;
      scanMethod: string;
    }
  ) => Promise<void>;
  onSignDocument: (
    docId: string,
    payload: {
      posXPercent: number;
      posYPercent: number;
      pageNumber: number;
      signatureDataUrl?: string;
    }
  ) => Promise<void>;
  onUpdateProfileSignature: (userId: string, signatureDataUrl: string) => Promise<void>;
  onAddShare: (
    docId: string,
    payload: {
      principalType: SharePrincipalType;
      principalId: string;
      permission: DocumentPermissionLevel;
      expiresAtIso?: string;
    }
  ) => Promise<void>;
  onUpdateShare: (
    docId: string,
    shareId: string,
    patch: { permission?: DocumentPermissionLevel; status?: 'Active' | 'Expired' | 'Revoked'; expiresAtIso?: string }
  ) => Promise<void>;
  onRevokeShare: (docId: string, shareId: string) => Promise<void>;
  onUpdateLinkShare: (docId: string, patch: Partial<DocumentLinkShareConfig>) => Promise<void>;
  onAddAnnotation: (
    docId: string,
    payload: Partial<DocumentAnnotation> & { type: AnnotationToolType }
  ) => Promise<void>;
  onUpdateAnnotation: (
    docId: string,
    annId: string,
    patch: Partial<DocumentAnnotation>
  ) => Promise<void>;
  onDeleteAnnotation: (docId: string, annId: string) => Promise<void>;
  onReplyAnnotation: (docId: string, annId: string, text: string) => Promise<void>;
  onRunOcr: (payload: {
    imageDataUrl: string;
    fileName: string;
    saveAsDocument?: boolean;
    targetDocId?: string;
    classification?: DocumentRecord['classification'];
  }) => Promise<{
    ocr: {
      extractedText: string;
      detectedLanguage: string;
      titleEn: string;
      titleAm: string;
      summaryEn: string;
      summaryAm: string;
      bodyEn: string;
      bodyAm: string;
    };
    createdOrUpdatedDocId?: string;
  }>;
  onCreateSignatureWorkflow: (docId: string, payload: CreateSignatureWorkflowPayload) => Promise<void>;
  onRespondSignatureStage: (
    docId: string,
    wfId: string,
    payload: { stageId: string; decision: 'sign' | 'decline'; comment?: string },
  ) => Promise<void>;
  onRemindSignatureWorkflow: (docId: string, wfId: string) => Promise<void>;
  onDeleteSignatureWorkflow: (docId: string, wfId: string) => Promise<void>;
  onUpdateWatermark?: (watermark: DocumentWatermarkSettings) => Promise<void>;
  onStateSynced?: (nextState: DmsState) => void;
  onCheckOutDocument?: (
    docId: string,
    payload: { reasonEn?: string; durationHours?: number }
  ) => Promise<void>;
  onCheckInDocument?: (
    docId: string,
    payload: {
      commentEn?: string;
      createNewVersion?: boolean;
      versionLabelEn?: string;
      bodyEn?: string;
      bodyAm?: string;
    }
  ) => Promise<void>;
  onForceUnlockDocument?: (docId: string, reasonEn?: string) => Promise<void>;
  onSaveDocumentFilter?: (payload: {
    nameEn: string;
    isShared: boolean;
    criteria: DocumentFacetCriteria;
  }) => Promise<void>;
  onDeleteSavedDocumentFilter?: (id: string) => Promise<void>;
  onRotateLinkToken?: (docId: string) => Promise<void>;
  onPreviewShareLink?: (token: string) => void;
}

export const DocumentsModule: React.FC<DocumentsModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onlinePresence,
  onActiveDocumentChange,
  onCreateDocument,
  onUpdateDocument,
  onDeleteDocumentPermanent,
  onBulkDocumentAction,
  onCopyDocument,
  onUploadRevision,
  onRestoreVersion,
  onLogDocumentAudit,
  activeUser,
  externalSelectedDocId,
  onOpenQrScanner,
  onScanDocument,
  onSignDocument,
  onUpdateProfileSignature,
  onAddShare,
  onUpdateShare,
  onRevokeShare,
  onUpdateLinkShare,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onReplyAnnotation,
  onRunOcr,
  onCreateSignatureWorkflow,
  onRespondSignatureStage,
  onRemindSignatureWorkflow,
  onDeleteSignatureWorkflow,
  onUpdateWatermark,
  onStateSynced,
  onCheckOutDocument,
  onCheckInDocument,
  onForceUnlockDocument,
  onSaveDocumentFilter,
  onDeleteSavedDocumentFilter,
  onRotateLinkToken,
  onPreviewShareLink,
}) => {
  const repoConf = state.settings.repository;
  const [selectedDocId, setSelectedDocId] = useState<string | null>(state.documents[0]?.id ?? null);
  const [sortByAmharic, setSortByAmharic] = useState(repoConf.enableEthiopicCollation);
  const [showCreate, setShowCreate] = useState(false);
  const [inlineVersionDocId, setInlineVersionDocId] = useState<string | null>(null);
  const [compareDocId, setCompareDocId] = useState<string | null>(null);
  const [qrModalDocId, setQrModalDocId] = useState<string | null>(null);
  const [shareModalDocId, setShareModalDocId] = useState<string | null>(null);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [checkInModal, setCheckInModal] = useState<{ mode: 'checkout' | 'checkin'; doc: DocumentRecord } | null>(null);
  const [forceUnlockDoc, setForceUnlockDoc] = useState<DocumentRecord | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [facets, setFacets] = useState<DocumentFacetCriteria>(EMPTY_FACETS);
  const [activeSavedFilterId, setActiveSavedFilterId] = useState<string | null>(null);
  const [actionModal, setActionModal] = useState<DocumentModalAction | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; doc: DocumentRecord } | null>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [confirmDocAction, setConfirmDocAction] = useState<{
    mode: 'trash' | 'purge';
    doc: DocumentRecord;
  } | null>(null);
  const [previewTab, setPreviewTab] = useState<'viewer' | 'pdf' | 'sig_flow' | 'text'>('viewer');
  const [checkedDocIds, setCheckedDocIds] = useState<string[]>([]);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkMoveFolder, setBulkMoveFolder] = useState('/Executive Directives/EFY 2019');
  const [bulkStatusValue, setBulkStatusValue] = useState<DocumentRecord['status']>('In Review');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<'trash' | 'purge' | null>(null);

  const availableFolders = useMemo(() => {
    const defaults = [
      '/Executive Directives/EFY 2019',
      '/Finance & Procurement/EFY 2019',
      '/Legal & Compliance/Policies',
      '/SOP Artifacts/Approved',
      '/Scanned Physical Records/OCR Intake',
      '/Archives/Historical',
    ];
    const fromDocs = state.documents.map((d) => d.folderPath).filter((f): f is string => Boolean(f));
    return Array.from(new Set([...defaults, ...fromDocs])).sort();
  }, [state.documents]);

  useEffect(() => {
    setSortByAmharic(repoConf.enableEthiopicCollation);
  }, [repoConf.enableEthiopicCollation]);

  useEffect(() => {
    if (externalSelectedDocId) {
      setSelectedDocId(externalSelectedDocId);
      setInlineVersionDocId(null);
    }
  }, [externalSelectedDocId]);

  const [newTitleAm, setNewTitleAm] = useState('');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newBodyAm, setNewBodyAm] = useState('');
  const [newBodyEn, setNewBodyEn] = useState('');
  const [newCategory, setNewCategory] = useState<DocumentRecord['category']>('Directive');
  const [newClass, setNewClass] = useState<DocumentRecord['classification']>(repoConf.defaultClassification);

  useEffect(() => {
    setNewClass(repoConf.defaultClassification);
  }, [repoConf.defaultClassification]);

  const canCreate = rolePerms.moduleMatrix.documentManagement.create;
  const canDelete = rolePerms.moduleMatrix.documentManagement.delete;
  const canViewVersions = rolePerms.moduleMatrix.documentVersionHistory.view;

  const activeFacetCount = useMemo(() => countActiveFacets(facets), [facets]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const dep of state.departments || []) {
      if (dep.nameEn) set.add(dep.nameEn);
    }
    for (const doc of state.documents) {
      if (doc.departmentEn) set.add(doc.departmentEn);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.departments, state.documents]);

  const canShareFilter = Boolean(
    rolePerms.moduleMatrix.documentManagement.create ||
      rolePerms.moduleMatrix.documentManagement.edit ||
      rolePerms.moduleMatrix.documentManagement.approve ||
      activeUser.roleId === 'super_admin' ||
      activeUser.roleId === 'director_general'
  );

  const canDeleteAnyFilter = Boolean(
    activeUser.roleId === 'super_admin' ||
      activeUser.roleId === 'director_general' ||
      rolePerms.moduleMatrix.documentManagement.approve
  );

  const baseDocs = useMemo(() => {
    return state.documents.filter((doc) => {
      if (subItem === 'trash') return doc.status === 'Trashed';
      if (doc.status === 'Trashed') return false;
      if (subItem === 'my') return doc.ownerId === activeUser.id || doc.ownerId === 'usr-1' || doc.ownerId === 'usr-2';
      if (subItem === 'shared') return doc.sharedWithMe || (doc.shares && doc.shares.length > 0);
      if (subItem === 'starred') return doc.starred;
      if (subItem === 'templates') return doc.isTemplate;
      if (subItem === 'sop_linked') return Boolean(doc.linkedSopId);
      return true;
    });
  }, [state.documents, subItem, activeUser.id]);

  const filteredDocs = useMemo(() => {
    const nowMs = Date.now();
    const fromMs = facets.dateFromIso ? Date.parse(`${facets.dateFromIso.slice(0, 10)}T00:00:00.000Z`) : NaN;
    const toMs = facets.dateToIso ? Date.parse(`${facets.dateToIso.slice(0, 10)}T23:59:59.999Z`) : NaN;
    const kw = (facets.keyword || '').trim();
    const tagTerm = (facets.tag || '').trim();

    const searched = baseDocs.filter((doc) => {
      const matchesGlobal =
        !searchQuery.trim() ||
        amharicIncludes(doc.titleAm, searchQuery) ||
        amharicIncludes(doc.titleEn, searchQuery) ||
        amharicIncludes(doc.refNumber, searchQuery) ||
        amharicIncludes(doc.ownerNameEn, searchQuery) ||
        amharicIncludes(doc.ownerNameAm, searchQuery) ||
        amharicIncludes(doc.bodyEn, searchQuery) ||
        amharicIncludes(doc.bodyAm, searchQuery) ||
        amharicIncludes(doc.ocrExtractedText || '', searchQuery);
      if (!matchesGlobal) return false;

      if (kw) {
        const matchesLocal =
          amharicIncludes(doc.titleAm, kw) ||
          amharicIncludes(doc.titleEn, kw) ||
          amharicIncludes(doc.refNumber, kw) ||
          amharicIncludes(doc.ownerNameEn, kw) ||
          amharicIncludes(doc.ownerNameAm, kw) ||
          amharicIncludes(doc.bodyEn, kw) ||
          amharicIncludes(doc.bodyAm, kw) ||
          amharicIncludes(doc.ocrExtractedText || '', kw) ||
          amharicIncludes(doc.folderPath || '', kw);
        if (!matchesLocal) return false;
      }

      if (facets.category && facets.category !== 'All' && doc.category !== facets.category) {
        return false;
      }
      if (facets.classification && facets.classification !== 'All' && doc.classification !== facets.classification) {
        return false;
      }
      if (facets.status && facets.status !== 'All' && doc.status !== facets.status) {
        return false;
      }
      if (facets.department && facets.department !== 'All' && doc.departmentEn !== facets.department) {
        return false;
      }
      if (facets.legalHold === 'only' && !doc.legalHold) return false;
      if (facets.legalHold === 'exclude' && doc.legalHold) return false;

      if (facets.checkoutState && facets.checkoutState !== 'all') {
        const rawLock = doc.checkedOutBy;
        const expMs = rawLock?.expiresAtIso ? Date.parse(rawLock.expiresAtIso) : NaN;
        const lock = rawLock && (!Number.isFinite(expMs) || expMs > nowMs) ? rawLock : null;
        if (facets.checkoutState === 'locked' && !lock) return false;
        if (facets.checkoutState === 'mine' && lock?.lockedByUserId !== activeUser.id) return false;
        if (facets.checkoutState === 'unlocked' && lock) return false;
      }

      if (facets.contentFilter === 'pdf') {
        const hasPdf = Boolean(doc.pdfDataUrl || (doc.mimeType || '').toLowerCase().includes('pdf'));
        if (!hasPdf) return false;
      } else if (facets.contentFilter === 'ocr') {
        const hasOcr = Boolean(doc.ocrProcessedAtIso || (doc.ocrExtractedText && doc.ocrExtractedText.trim()));
        if (!hasOcr) return false;
      }

      if (tagTerm) {
        const tagHit = (doc.tags || []).some((t) => amharicIncludes(t, tagTerm));
        const folderHit = amharicIncludes(doc.folderPath || '', tagTerm);
        if (!tagHit && !folderHit) return false;
      }

      if (!Number.isNaN(fromMs) || !Number.isNaN(toMs)) {
        const updatedMs = Date.parse(doc.updatedAtIso);
        if (!Number.isNaN(fromMs) && (Number.isNaN(updatedMs) || updatedMs < fromMs)) return false;
        if (!Number.isNaN(toMs) && (Number.isNaN(updatedMs) || updatedMs > toMs)) return false;
      }

      return true;
    });

    if (sortByAmharic) {
      return [...searched].sort((a, b) => compareAmharic(a.titleAm, b.titleAm));
    }
    return searched;
  }, [baseDocs, searchQuery, facets, sortByAmharic, activeUser.id]);

  const selectedDoc = filteredDocs.find((d) => d.id === selectedDocId) || filteredDocs[0] || null;
  const selectedPermission = selectedDoc
    ? resolveEffectiveDocPermission(selectedDoc, activeUser, rolePerms, state)
    : null;

  useEffect(() => {
    onActiveDocumentChange?.(selectedDoc?.id || null);
  }, [selectedDoc?.id, onActiveDocumentChange]);

  const onlineCollaborators = useMemo(() => {
    if (!selectedDoc) return [];
    const ids = onlinePresence[selectedDoc.id] || [];
    return state.users.filter((u) => ids.includes(u.id));
  }, [onlinePresence, selectedDoc, state.users]);

  const notifyToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text: msg });
  };

  const runSafely = async (fn: () => Promise<void>, successText?: string) => {
    try {
      await fn();
      if (successText) setFeedback({ type: 'success', text: successText });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Operation failed' });
    }
  };

  const triggerDownload = (doc: DocumentRecord) => {
    const applyWm = isWatermarkActiveForDoc(
      state.settings.watermark,
      doc.classification,
      activeUser.roleId,
      'download'
    );
    const wmLines = applyWm
      ? resolveWatermarkLines(state.settings.watermark, {
          doc,
          user: activeUser,
          settings: state.settings,
          lang,
        })
      : null;

    downloadWordDocument({
      filename: doc.refNumber,
      refNumber: doc.refNumber,
      titleAm: doc.titleAm,
      titleEn: doc.titleEn,
      dateIso: doc.updatedAtIso,
      senderAm: doc.departmentAm,
      senderEn: doc.departmentEn,
      recipientAm: 'የውስጥ መዝገብ',
      recipientEn: 'Controlled Repository',
      bodyAm: doc.bodyAm || doc.summaryAm,
      bodyEn: doc.bodyEn || doc.summaryEn,
      watermarkPrimary: wmLines?.primary,
      watermarkSecondary: wmLines?.secondary,
    });

    if (applyWm && wmLines) {
      void onLogDocumentAudit(
        doc.id,
        'WATERMARK_APPLIED_DOWNLOAD',
        `Exported ${doc.refNumber} with watermark (${wmLines.primary}${wmLines.secondary ? ` · ${wmLines.secondary}` : ''})`,
        `${doc.refNumber} በዋተርማርክ (${wmLines.primary}) ወጥቷል`
      );
    }
  };

  const triggerWatermarkedPdfExport = (doc: DocumentRecord) => {
    const wm = state.settings.watermark;
    const applyWm = isWatermarkActiveForDoc(wm, doc.classification, activeUser.roleId, 'print');
    const wmLines = applyWm
      ? resolveWatermarkLines(wm, {
          doc,
          user: activeUser,
          settings: state.settings,
          lang,
        })
      : null;

    downloadPrintableDocumentPdfHtml({
      filename: doc.refNumber,
      refNumber: doc.refNumber,
      titleAm: doc.titleAm,
      titleEn: doc.titleEn,
      status: doc.status,
      classification: doc.classification,
      version: doc.version,
      departmentEn: doc.departmentEn,
      departmentAm: doc.departmentAm,
      dateIso: doc.updatedAtIso,
      bodyEn: doc.bodyEn || doc.summaryEn,
      bodyAm: doc.bodyAm || doc.summaryAm,
      exportedBy: activeUser.nameEn,
      exportedById: activeUser.id,
      organizationNameEn: state.settings.organizationNameEn,
      organizationNameAm: state.settings.organizationNameAm,
      watermarkPrimary: wmLines?.primary,
      watermarkSecondary: wmLines?.secondary,
      watermarkOpacity: wm.opacity,
      watermarkColor: wm.colorHex,
      watermarkRotationDeg: wm.rotationDeg,
      watermarkFontSizePx: wm.fontSizePx,
      watermarkRepeatTile: wm.repeatTile,
    });

    if (applyWm && wmLines) {
      void onLogDocumentAudit(
        doc.id,
        'WATERMARK_APPLIED_PDF_EXPORT',
        `Exported watermarked PDF copy of ${doc.refNumber} (${wmLines.primary}${wmLines.secondary ? ` · ${wmLines.secondary}` : ''})`,
        `${doc.refNumber} በPDF ዋተርማርክ (${wmLines.primary}) ወጥቷል`
      );
    }
  };

  const triggerPrintWithWatermark = (doc: DocumentRecord) => {
    const wm = state.settings.watermark;
    const applyWm = isWatermarkActiveForDoc(wm, doc.classification, activeUser.roleId, 'print');
    if (applyWm) {
      const wmLines = resolveWatermarkLines(wm, {
        doc,
        user: activeUser,
        settings: state.settings,
        lang,
      });
      void onLogDocumentAudit(
        doc.id,
        'WATERMARK_APPLIED_PRINT',
        `Printed ${doc.refNumber} with dynamic watermark (${wmLines.primary}${wmLines.secondary ? ` · ${wmLines.secondary}` : ''})`,
        `${doc.refNumber} በዋተርማርክ ታትሟል`
      );
    }
    window.print();
  };

  const canConfigureWatermark = Boolean(
    onUpdateWatermark &&
      (activeUser.roleId === 'super_admin' ||
        rolePerms.moduleMatrix.systemAdministration.edit ||
        rolePerms.moduleMatrix.systemAdministration.manage)
  );

  const getActiveLock = (doc: DocumentRecord) => {
    const lock = doc.checkedOutBy;
    if (!lock) return null;
    if (lock.expiresAtIso) {
      const expMs = Date.parse(lock.expiresAtIso);
      if (Number.isFinite(expMs) && expMs <= Date.now()) return null;
    }
    return lock;
  };

  const canForceUnlockDocs =
    activeUser.roleId === 'super_admin' ||
    rolePerms.moduleMatrix.documentManagement.manage ||
    rolePerms.moduleMatrix.systemAdministration.manage;

  const buildDocContextItems = (doc: DocumentRecord): ContextMenuItem[] => {
    const level = resolveEffectiveDocPermission(doc, activeUser, rolePerms, state);
    const editable = canEditDoc(level);
    const sharable = canShareOrManageDoc(level, rolePerms);
    const canRemove = level === 'Owner' || canDelete;
    const downloadBlocked = doc.linkShare?.allowDownload === false && !editable;
    const activeLock = getActiveLock(doc);
    const lockedByMe = Boolean(activeLock && activeLock.lockedByUserId === activeUser.id);
    const lockedByOther = Boolean(activeLock && activeLock.lockedByUserId !== activeUser.id);

    const items: ContextMenuItem[] = [
      {
        id: 'open',
        label: pickText('ክፈት / ቅድመ-ዕይታ', 'Open / Preview', lang),
        icon: CONTEXT_ICONS.Eye,
        onSelect: () => {
          setSelectedDocId(doc.id);
          setInlineVersionDocId(null);
        },
      },
    ];

    if (doc.status !== 'Trashed') {
      if (lockedByMe && onCheckInDocument) {
        items.push({
          id: 'checkin',
          label: pickText('መልሰህ አስገባ (Check In)', 'Check In (Release Lock)', lang),
          icon: Unlock,
          onSelect: () => setCheckInModal({ mode: 'checkin', doc }),
        });
      } else if (!activeLock && editable && onCheckOutDocument) {
        items.push({
          id: 'checkout',
          label: pickText('ቆልፈህ ውሰድ (Check Out)', 'Check Out (Lock for Edit)', lang),
          icon: Lock,
          onSelect: () => setCheckInModal({ mode: 'checkout', doc }),
        });
      } else if (lockedByOther && canForceUnlockDocs && onForceUnlockDocument) {
        items.push({
          id: 'force-unlock',
          label: pickText('በግዳጅ ክፈት (Force Unlock)', 'Force Unlock (Admin)', lang),
          icon: ShieldAlert,
          onSelect: () => setForceUnlockDoc(doc),
        });
      }
    }

    if (sharable) {
      items.push({
        id: 'share',
        label: pickText('አጋራ', 'Share', lang),
        icon: CONTEXT_ICONS.UserPlus,
        onSelect: () => setShareModalDocId(doc.id),
      });
    }

    items.push({
      id: 'copy-link',
      label: pickText('አገናኝ ቅዳ', 'Copy Link', lang),
      icon: CONTEXT_ICONS.Link2,
      onSelect: () => {
        const token = doc.linkShare?.linkToken || `midg-lnk-${doc.id}`;
        const url = `${window.location.origin}/share/${encodeURIComponent(token)}`;
        void navigator.clipboard?.writeText(url);
        notifyToast(`${pickText('አገናኝ ተቀድቷል፡ ', 'Copied link for ', lang)}${doc.refNumber}`);
      },
    });

    items.push({
      id: 'download',
      label: downloadBlocked
        ? pickText('ማውረድ ተከልክሏል', 'Download Restricted', lang)
        : pickText('አውርድ (.doc)', 'Download', lang),
      icon: CONTEXT_ICONS.Download,
      disabled: downloadBlocked,
      onSelect: () => triggerDownload(doc),
    });

    if (editable) {
      items.push(
        {
          id: 'edit',
          label: pickText('መረጃ እና ይዘት አርትዕ', 'Edit Metadata / Content', lang),
          icon: CONTEXT_ICONS.Pencil,
          dividerBefore: true,
          onSelect: () => setActionModal({ type: 'edit', doc }),
        },
        {
          id: 'rename',
          label: pickText('ስም ቀይር', 'Rename', lang),
          icon: CONTEXT_ICONS.Pencil,
          onSelect: () => setActionModal({ type: 'rename', doc }),
        },
        {
          id: 'move',
          label: pickText('ወደ አቃፊ አዛውር', 'Move To', lang),
          icon: CONTEXT_ICONS.FolderInput,
          onSelect: () => setActionModal({ type: 'move', doc }),
        }
      );
    }

    if (level) {
      items.push(
        {
          id: 'copy',
          label: pickText('ቅጂ ፍጠር', 'Copy To', lang),
          icon: CONTEXT_ICONS.Copy,
          dividerBefore: !editable,
          onSelect: () => setActionModal({ type: 'copy', doc }),
        },
        {
          id: 'shortcut',
          label: pickText('አቋራጭ ጨምር', 'Add Shortcut', lang),
          icon: CONTEXT_ICONS.CornerUpRight,
          onSelect: () => setActionModal({ type: 'shortcut', doc }),
        }
      );
    }

    items.push({
      id: 'star',
      label: doc.starred
        ? pickText('ከተወዳጆች አስወግድ', 'Remove from Favorites', lang)
        : pickText('ወደ ተወዳጆች ጨምር', 'Organize / Add to Favorites', lang),
      icon: CONTEXT_ICONS.Star,
      onSelect: () => void onUpdateDocument(doc.id, { starred: !doc.starred }),
    });

    if (sharable) {
      items.push({
        id: 'manage-access',
        label: pickText('መዳረሻ አስተዳድር', 'Manage Access', lang),
        icon: CONTEXT_ICONS.ShieldCheck,
        dividerBefore: true,
        onSelect: () => setShareModalDocId(doc.id),
      });
    }

    if (canViewVersions) {
      items.push({
        id: 'versions',
        label: pickText('የእትም ታሪክ እይ', 'View Version History', lang),
        icon: CONTEXT_ICONS.History,
        dividerBefore: !sharable,
        onSelect: () => setInlineVersionDocId(doc.id),
      });
    }

    items.push(
      {
        id: 'details',
        label: pickText('የሰነድ ዝርዝር', 'Document Details', lang),
        icon: CONTEXT_ICONS.Info,
        onSelect: () => setActionModal({ type: 'details', doc }),
      },
      {
        id: 'activity',
        label: pickText('እንቅስቃሴ / ኦዲት ታሪክ', 'Activity / Audit History', lang),
        icon: CONTEXT_ICONS.Activity,
        onSelect: () => setActionModal({ type: 'activity', doc }),
      }
    );

    if (doc.status === 'Trashed') {
      items.push({
        id: 'restore',
        label: pickText('ከመጣያ መልስ', 'Restore Document', lang),
        icon: CONTEXT_ICONS.RotateCcw,
        dividerBefore: true,
        onSelect: () =>
          void runSafely(
            () => onUpdateDocument(doc.id, { status: 'Active' }),
            pickText('ሰነዱ ከመጣያ ተመልሷል።', 'Document restored from Recycle Bin.', lang)
          ),
      });
      if (canRemove) {
        items.push({
          id: 'purge',
          label: doc.legalHold
            ? pickText('በሕጋዊ እገዳ የተጠበቀ', 'Purge Blocked (Legal Hold)', lang)
            : pickText('እስከመጨረሻው ሰርዝ', 'Delete Permanently', lang),
          icon: CONTEXT_ICONS.Trash2,
          danger: true,
          disabled: doc.legalHold,
          onSelect: () => setConfirmDocAction({ mode: 'purge', doc }),
        });
      }
    } else if (canRemove) {
      items.push({
        id: 'delete',
        label: doc.legalHold
          ? pickText('በሕጋዊ እገዳ የተጠበቀ', 'Delete Blocked (Legal Hold)', lang)
          : pickText('ወደ መጣያ አዛውር', 'Delete / Move to Recycle Bin', lang),
        icon: CONTEXT_ICONS.Trash2,
        danger: true,
        disabled: doc.legalHold,
        dividerBefore: true,
        onSelect: () => setConfirmDocAction({ mode: 'trash', doc }),
      });
    }

    return items;
  };

  // Dedicated Version History sub-page
  if (subItem === 'version_history') {
    const scopedDoc = inlineVersionDocId
      ? state.documents.find((d) => d.id === inlineVersionDocId) || null
      : null;
    return (
      <div className="space-y-4">
        {scopedDoc && (
          <button
            type="button"
            onClick={() => setInlineVersionDocId(null)}
            className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
          >
            ← {pickText('ሁሉንም ሰነዶች አሳይ', 'Show all documents', lang)}
          </button>
        )}
        <DocumentVersionPanel
          state={state}
          document={scopedDoc}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          rolePerms={rolePerms}
          onUploadRevision={onUploadRevision}
          onRestoreVersion={onRestoreVersion}
          onLogDocumentAudit={onLogDocumentAudit}
          onSelectDocument={(id) => setInlineVersionDocId(id)}
        />
      </div>
    );
  }

  // Dedicated Document Audit Trail sub-page
  if (subItem === 'doc_audit') {
    const docAudits = state.auditLogs.filter(
      (a) =>
        a.activityCategory === 'Document Access & Modification' ||
        a.activityCategory === 'Version Restoration' ||
        a.activityCategory === 'Role & Permission Changes'
    );
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pickText('የሰነድ መዳረሻ፣ ማሻሻያ፣ ማጋራት እና እትም መመለስ ኦዲት መዝገብ', 'Document Access, Sharing, Modification & Restoration Audit Trail', lang)}
          </h2>
          <span className="text-xs font-mono-tabular text-slate-500">{docAudits.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">{pickText('ሰዓት (EC/GC)', 'Timestamp', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ተጠቃሚ', 'User', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ድርጊት', 'Action', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ሰነድ', 'Reference', lang)}</th>
                <th className="py-2.5 px-3">{pickText('ዝርዝር', 'Summary', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {docAudits.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <DualDateDisplay iso={a.timestampIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </td>
                  <td className="py-3 px-3">{pickText(a.actorNameAm, a.actorNameEn, lang)}</td>
                  <td className="py-3 px-3 font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-400">
                    {a.action}
                  </td>
                  <td className="py-3 px-3 font-mono-tabular">{a.targetRef}</td>
                  <td className="py-3 px-3 ethiopic-text">{pickText(a.detailsAm, a.detailsEn, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Inline Version History drilldown for a selected document
  if (inlineVersionDocId) {
    const targetDoc = state.documents.find((d) => d.id === inlineVersionDocId) || null;
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setInlineVersionDocId(null)}
          className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
        >
          ← {pickText('ወደ ሰነዶች ዝርዝር ተመለስ', 'Back to Document Management', lang)}
        </button>
        <DocumentVersionPanel
          state={state}
          document={targetDoc}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          rolePerms={rolePerms}
          onUploadRevision={onUploadRevision}
          onRestoreVersion={onRestoreVersion}
          onLogDocumentAudit={onLogDocumentAudit}
        />
      </div>
    );
  }

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitleEn.trim() && !newTitleAm.trim()) {
      setFeedback({ type: 'error', text: pickText('የሰነድ ርዕስ ያስፈልጋል።', 'Document title is required.', lang) });
      return;
    }
    await runSafely(async () => {
      await onCreateDocument({
        titleEn: newTitleEn || newTitleAm,
        titleAm: newTitleAm || newTitleEn,
        bodyEn: newBodyEn,
        bodyAm: newBodyAm,
        summaryEn: newBodyEn.slice(0, 120),
        summaryAm: newBodyAm.slice(0, 120),
        category: newCategory,
        classification: newClass,
      });
      setNewTitleAm('');
      setNewTitleEn('');
      setNewBodyAm('');
      setNewBodyEn('');
      setShowCreate(false);
    }, pickText('አዲስ ሰነድ ተፈጥሯል።', 'Document created and saved.', lang));
  };

  const selectedDownloadBlocked = Boolean(
    selectedDoc && selectedDoc.linkShare?.allowDownload === false && !canEditDoc(selectedPermission)
  );

  return (
    <div className="space-y-4">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {filteredDocs.length} {pickText('ሰነዶች', 'Documents', lang)}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setSortByAmharic((s) => !s)}
            className="inline-flex items-center gap-1.5 hover:text-emerald-800 dark:hover:text-emerald-400 font-medium"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>
              {sortByAmharic
                ? pickText('በሀ-ፐ ተደርድሯል', 'Ethiopic Collation (ሀ-ፐ)', lang)
                : pickText('በቀን የተደረደረ', 'Chronological Order', lang)}
            </span>
          </button>
          <span aria-hidden="true" className="hidden md:inline">·</span>
          <span className="hidden md:inline text-[11px] text-slate-500">
            {pickText('ለተጨማሪ እርምጃ ቀኝ-ጠቅ ያድርጉ', 'Right-click any document row for Drive menu', lang)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {repoConf.enableOcr && (canCreate || rolePerms.moduleMatrix.documentManagement.edit) && (
            <button
              type="button"
              onClick={() => setOcrModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-700 rounded-md transition-colors whitespace-nowrap"
            >
              <ScanText className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
              <span>{pickText('AI OCR ቃኝ', 'AI OCR Scan', lang)}</span>
            </button>
          )}

          {repoConf.enableQrTracking && (
            <button
              type="button"
              onClick={onOpenQrScanner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-700 rounded-md transition-colors whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
              <span>{pickText('QR ኮድ ቃኝ', 'Scan QR Code', lang)}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              filtersOpen || activeFacetCount > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-600 dark:border-emerald-700'
                : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
            <span>
              {pickText('ማጣሪያዎች', 'Filters', lang)}
              {activeFacetCount > 0 ? ` (${activeFacetCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWatermarkModalOpen(true)}
            title={
              canConfigureWatermark
                ? 'Configure dynamic watermark overlay for exported & printed PDFs'
                : 'View active watermark policy'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Droplets className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
            <span>{pickText('የውሃ ምልክት', 'Watermark', lang)}</span>
            {state.settings.watermark.enabled && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
            )}
          </button>

          {canCreate && (
            <>
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-md transition-colors whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>{pickText('ፋይሎችን ጫን', 'Upload Files', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCreate((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{pickText('አዲስ ሰነድ ፍጠር', 'Create Document', lang)}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Advanced Faceted Search & Saved Filters */}
      {filtersOpen && (
        <DocumentFacetFilterBar
          criteria={facets}
          onChange={(next) => {
            setFacets(next);
            setActiveSavedFilterId(null);
          }}
          onReset={() => {
            setFacets(EMPTY_FACETS);
            setActiveSavedFilterId(null);
          }}
          departments={departmentOptions}
          holidays={state.holidays}
          savedFilters={state.savedDocumentFilters || []}
          activeFilterId={activeSavedFilterId}
          onApplySavedFilter={(flt: SavedDocumentFilter) => {
            setFacets({ ...EMPTY_FACETS, ...flt.criteria });
            setActiveSavedFilterId(flt.id);
          }}
          onSaveFilter={
            onSaveDocumentFilter
              ? async (payload) => {
                  await runSafely(
                    () => onSaveDocumentFilter(payload),
                    pickText(
                      `ማጣሪያ "${payload.nameEn}" ተቀምጧል።`,
                      `Saved filter "${payload.nameEn}".`,
                      lang
                    )
                  );
                }
              : undefined
          }
          onDeleteSavedFilter={
            onDeleteSavedDocumentFilter
              ? async (id) => {
                  await runSafely(async () => {
                    await onDeleteSavedDocumentFilter(id);
                    if (activeSavedFilterId === id) {
                      setActiveSavedFilterId(null);
                    }
                  }, pickText('የተቀመጠው ማጣሪያ ተሰርዟል።', 'Saved filter deleted.', lang));
                }
              : undefined
          }
          activeUser={activeUser}
          canShareFilter={canShareFilter}
          canDeleteAnyFilter={canDeleteAnyFilter}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          totalBaseCount={baseDocs.length}
          matchedCount={filteredDocs.length}
        />
      )}

      {/* Create Document Panel */}
      {showCreate && (
        <form
          onSubmit={handleSubmitNew}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pickText('አዲስ የሁለት ቋንቋ ሰነድ መፍጠሪያ', 'Create Bilingual Controlled Document', lang)}
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowCreate(false);
                  setUploadModalOpen(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {pickText('ብዙ ፋይሎችን ጎትተው ይጫኑ', 'Drag & Drop Multi-File Upload', lang)}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                {pickText('ዝጋ', 'Cancel', lang)}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('የሰነዱ ርዕስ (አማርኛ)', 'Document Title (Amharic)', lang)}
              value={newTitleAm}
              onChange={setNewTitleAm}
              placeholder="ለምሳሌ፡ የዲጂታል አሰራር መመሪያ..."
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('የሰነዱ ርዕስ (እንግሊዝኛ)', 'Document Title (English)', lang)}
              </label>
              <input
                type="text"
                value={newTitleEn}
                onChange={(e) => setNewTitleEn(e.target.value)}
                placeholder="e.g. Digital Archival Procedure Directive"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('ይዘት (አማርኛ)', 'Content (Amharic)', lang)}
              value={newBodyAm}
              onChange={setNewBodyAm}
              multiline
              rows={3}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('ይዘት (እንግሊዝኛ)', 'Content (English)', lang)}
              </label>
              <textarea
                rows={4}
                value={newBodyEn}
                onChange={(e) => setNewBodyEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as DocumentRecord['category'])}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Directive">Directive / መመሪያ</option>
                <option value="Policy">Policy / ፖሊሲ</option>
                <option value="Memo">Memo / ማስታወሻ</option>
                <option value="Contract">Contract / ውል</option>
                <option value="Report">Report / ሪፖርት</option>
              </select>
              <select
                value={newClass}
                onChange={(e) => setNewClass(e.target.value as DocumentRecord['classification'])}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Public">Public / ይፋዊ</option>
                <option value="Internal">Internal / ውስጣዊ</option>
                <option value="Confidential">Confidential / ሚስጥራዊ</option>
                <option value="Restricted">Restricted / ከፍተኛ ሚስጥር</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
            >
              {pickText('ሰነዱን አስቀምጥ', 'Save Document', lang)}
            </button>
          </div>
        </form>
      )}

      {/* Split Workspace: Document Table + Collaborative Document Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {/* Bulk Actions Contextual Bar */}
          {(() => {
            const visibleIdSet = new Set(filteredDocs.map((d) => d.id));
            const activeCheckedIds = checkedDocIds.filter((id) => visibleIdSet.has(id));
            if (activeCheckedIds.length === 0) return null;
            const inTrashView = subItem === 'trash';
            const runBulk = async (payload: {
              action: 'move' | 'status' | 'trash' | 'restore' | 'purge';
              folderPath?: string;
              status?: DocumentRecord['status'];
            }) => {
              setBulkBusy(true);
              try {
                const summary = await onBulkDocumentAction({ ids: activeCheckedIds, ...payload });
                setCheckedDocIds([]);
                setBulkMoveOpen(false);
                const skipNote =
                  summary.skipped.length > 0
                    ? ` (${summary.skipped.length} skipped: ${summary.skipped.map((s) => `${s.refNumber} - ${s.reason}`).slice(0, 2).join('; ')})`
                    : '';
                setFeedback({
                  type: 'success',
                  text: pickText(
                    `${summary.processed} ሰነድ(ዶች) ላይ የጅምላ እርምጃ ተፈጽሟል።${skipNote}`,
                    `Bulk action applied to ${summary.processed} document${summary.processed === 1 ? '' : 's'}.${skipNote}`,
                    lang,
                  ),
                });
              } catch (err) {
                setFeedback({
                  type: 'error',
                  text: err instanceof Error ? err.message : 'Bulk action failed.',
                });
              } finally {
                setBulkBusy(false);
              }
            };

            return (
              <div className="px-3.5 py-2.5 bg-emerald-50/90 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-800 text-white font-mono-tabular font-semibold text-[11px]">
                      {activeCheckedIds.length}
                    </span>
                    <span className="font-semibold text-emerald-950 dark:text-emerald-200">
                      {pickText('ተመርጠዋል', 'selected', lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckedDocIds([]);
                        setBulkMoveOpen(false);
                      }}
                      className="inline-flex items-center gap-0.5 text-[11px] text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      <X className="w-3 h-3" />
                      <span>{pickText('አጽዳ', 'Clear', lang)}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkMoveOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-emerald-700 text-slate-800 dark:text-slate-100 font-medium disabled:opacity-50"
                    >
                      <FolderInput className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>{pickText('አዛውር', 'Move', lang)}</span>
                    </button>

                    <div className="inline-flex items-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                      <select
                        value={bulkStatusValue}
                        disabled={bulkBusy}
                        onChange={(e) => setBulkStatusValue(e.target.value as DocumentRecord['status'])}
                        aria-label="Bulk target status"
                        className="px-2 py-1 text-xs bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none"
                      >
                        <option value="Active">Active</option>
                        <option value="In Review">In Review</option>
                        <option value="Archived">Archived</option>
                      </select>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => void runBulk({ action: 'status', status: bulkStatusValue })}
                        className="px-2 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 border-l border-slate-300 dark:border-slate-700 hover:bg-emerald-800 hover:text-white transition-colors disabled:opacity-50"
                      >
                        {pickText('ሁኔታ ቀይር', 'Set Status', lang)}
                      </button>
                    </div>

                    {inTrashView ? (
                      <>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void runBulk({ action: 'restore' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-800 hover:bg-emerald-900 text-white font-semibold disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{pickText('መልስ', 'Restore', lang)}</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={bulkBusy}
                            onClick={() => setConfirmBulkDelete('purge')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-800 text-white font-semibold disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{pickText('ሙሉ በሙሉ ሰርዝ', 'Purge', lang)}</span>
                          </button>
                        )}
                      </>
                    ) : (
                      canDelete && (
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => setConfirmBulkDelete('trash')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-800 text-white font-semibold disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{pickText('ሰርዝ', 'Delete', lang)}</span>
                        </button>
                      )
                    )}
                  </div>
                </div>

                {bulkMoveOpen && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-900">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {pickText('መድረሻ አቃፊ፡', 'Destination:', lang)}
                    </span>
                    <select
                      value={availableFolders.includes(bulkMoveFolder) ? bulkMoveFolder : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') setBulkMoveFolder(e.target.value);
                      }}
                      className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-xs font-mono-tabular flex-1 min-w-[180px]"
                    >
                      {availableFolders.map((fp) => (
                        <option key={fp} value={fp}>
                          {fp}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkBusy || !bulkMoveFolder.trim()}
                      onClick={() => void runBulk({ action: 'move', folderPath: bulkMoveFolder.trim() })}
                      className="px-3 py-1 rounded bg-emerald-800 hover:bg-emerald-900 text-white font-semibold disabled:opacity-50"
                    >
                      {pickText('ወደዚህ አዛውር', 'Move Here', lang)}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {pickText('ምንም ሰነድ አልተገኘም', 'No documents match your filter.', lang)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-3.5 pr-1 w-8">
                      <input
                        type="checkbox"
                        aria-label={pickText('ሁሉንም ምረጥ', 'Select all visible documents', lang)}
                        checked={
                          filteredDocs.length > 0 &&
                          filteredDocs.every((d) => checkedDocIds.includes(d.id))
                        }
                        ref={(el) => {
                          if (!el) return;
                          const count = filteredDocs.filter((d) => checkedDocIds.includes(d.id)).length;
                          el.indeterminate = count > 0 && count < filteredDocs.length;
                        }}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setCheckedDocIds(filteredDocs.map((d) => d.id));
                          } else {
                            setCheckedDocIds([]);
                          }
                        }}
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3">{pickText('ሰነድ እና ቁጥር', 'Document & Ref', lang)}</th>
                    <th className="py-2.5 px-3">{pickText('እትም', 'Ver', lang)}</th>
                    <th className="py-2.5 px-3">{pickText('ቀን (ዓ.ም)', 'Updated', lang)}</th>
                    <th className="py-2.5 px-3 text-right">{pickText('እርምጃ', 'Actions', lang)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDocs.map((doc) => {
                    const active = selectedDoc?.id === doc.id;
                    const isChecked = checkedDocIds.includes(doc.id);
                    const docPerm = resolveEffectiveDocPermission(doc, activeUser, rolePerms, state);
                    const sharable = canShareOrManageDoc(docPerm, rolePerms);
                    const activeShares = (doc.shares || []).filter((s) => s.status === 'Active').length;
                    const noteCount = (doc.annotations || []).length;

                    return (
                      <tr
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedDocId(doc.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, doc });
                        }}
                        className={`cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/45'
                            : active
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td
                          className="py-3 pl-3.5 pr-1 align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${doc.refNumber}`}
                            checked={isChecked}
                            onChange={(e) => {
                              setCheckedDocIds((prev) =>
                                e.target.checked
                                  ? [...prev, doc.id]
                                  : prev.filter((id) => id !== doc.id),
                              );
                            }}
                            className="mt-1 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text truncate">
                            {pickText(doc.titleAm, doc.titleEn, lang)}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono-tabular">{doc.refNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{doc.classification}</span>
                            {activeShares > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-emerald-800 dark:text-emerald-400">
                                  <Users className="w-3 h-3" /> {activeShares}
                                </span>
                              </>
                            )}
                            {noteCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                                  {noteCount} notes
                                </span>
                              </>
                            )}
                            {doc.ocrProcessedAtIso && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium">OCR</span>
                              </>
                            )}
                            {doc.legalHold && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                                  <Lock className="w-3 h-3" /> Legal Hold
                                </span>
                              </>
                            )}
                            {(() => {
                              const activeLock = getActiveLock(doc);
                              if (!activeLock) return null;
                              const isMine = activeLock.lockedByUserId === activeUser.id;
                              return (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    title={
                                      isMine
                                        ? 'Checked out by you for exclusive editing'
                                        : `Checked out by ${activeLock.lockedByNameEn}`
                                    }
                                    className={`font-medium inline-flex items-center gap-1 ${
                                      isMine
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    <Lock className="w-3 h-3" />
                                    {isMine
                                      ? pickText('በእርስዎ ተቆልፏል', 'Checked out (You)', lang)
                                      : `${pickText('ተቆልፏል፡', 'Locked:', lang)} ${activeLock.lockedByNameEn.split(' ')[0]}`}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                          {doc.version}
                        </td>
                        <td className="py-3 px-3">
                          <DualDateDisplay iso={doc.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                        </td>
                        <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-0.5">
                            {sharable && (
                              <button
                                type="button"
                                onClick={() => setShareModalDocId(doc.id)}
                                title={pickText('አጋራ', 'Share Document', lang)}
                                className="p-1.5 rounded text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-slate-800"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {repoConf.enableQrTracking && (
                              <button
                                type="button"
                                onClick={() => setQrModalDocId(doc.id)}
                                title={pickText('የQR መከታተያ መለያ', 'Physical QR Label', lang)}
                                className="p-1.5 rounded text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-slate-800"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canViewVersions && (
                              <button
                                type="button"
                                onClick={() => setInlineVersionDocId(doc.id)}
                                title={pickText('የእትም ታሪክ', 'Version History', lang)}
                                className="p-1.5 rounded text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-slate-800"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onUpdateDocument(doc.id, { starred: !doc.starred })}
                              title="Toggle Star"
                              className={`p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 ${
                                doc.starred ? 'text-amber-500' : 'text-slate-400'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" fill={doc.starred ? 'currentColor' : 'none'} />
                            </button>
                            {doc.status === 'Trashed' ? (
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runSafely(
                                      () => onUpdateDocument(doc.id, { status: 'Active' }),
                                      pickText('ሰነዱ ተመልሷል።', 'Document restored.', lang)
                                    )
                                  }
                                  title="Restore"
                                  className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                                {(docPerm === 'Owner' || canDelete) && (
                                  <button
                                    type="button"
                                    disabled={doc.legalHold}
                                    onClick={() => setConfirmDocAction({ mode: 'purge', doc })}
                                    title={doc.legalHold ? 'Blocked by Legal Hold' : 'Delete Permanently'}
                                    className="p-1.5 rounded text-red-700 hover:bg-red-50 disabled:opacity-30"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              canDelete && (
                                <button
                                  type="button"
                                  disabled={doc.legalHold}
                                  onClick={() => setConfirmDocAction({ mode: 'trash', doc })}
                                  title={doc.legalHold ? 'Blocked by Legal Hold' : 'Move to Trash'}
                                  className="p-1.5 rounded text-slate-400 hover:text-red-700 disabled:opacity-30"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              aria-label="More actions"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setContextMenu({ x: rect.left - 180, y: rect.bottom + 4, doc });
                              }}
                              className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Collaborative Document Viewer */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          {selectedDoc ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {selectedDoc.refNumber} · {selectedDoc.version} · {selectedDoc.category}
                  </div>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                    {pickText(selectedDoc.titleAm, selectedDoc.titleEn, lang)}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canEditDoc(selectedPermission) && (() => {
                    const selLock = getActiveLock(selectedDoc);
                    const lockedByOther = Boolean(selLock && selLock.lockedByUserId !== activeUser.id);
                    return (
                      <button
                        type="button"
                        disabled={lockedByOther}
                        title={
                          lockedByOther && selLock
                            ? `Locked by ${selLock.lockedByNameEn} until check-in`
                            : 'Edit document metadata and content'
                        }
                        onClick={() => setActionModal({ type: 'edit', doc: selectedDoc })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <FileEdit className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                        <span>{pickText('አርትዕ', 'Edit', lang)}</span>
                      </button>
                    );
                  })()}
                  {repoConf.enableQrTracking && (
                    <button
                      type="button"
                      onClick={() => setQrModalDocId(selectedDoc.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                      <span>{pickText('QR መለያ', 'QR Label', lang)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Document actions menu"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setContextMenu({ x: rect.left - 190, y: rect.bottom + 4, doc: selectedDoc });
                    }}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-700"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-medium">{pickText('ባለቤት፡ ', 'Owner: ', lang)}</span>
                  {pickText(selectedDoc.ownerNameAm, selectedDoc.ownerNameEn, lang)}
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span className="font-mono-tabular text-[11px]">{selectedDoc.folderPath || '/Executive Directives'}</span>
                </div>
                <div>
                  <span className="font-medium">{pickText('ክፍል፡ ', 'Department: ', lang)}</span>
                  {pickText(selectedDoc.departmentAm, selectedDoc.departmentEn, lang)}
                </div>
                {selectedDoc.physicalCustody && (
                  <div>
                    <span className="font-medium">{pickText('የአካል መዝገብ፡ ', 'Physical Custody: ', lang)}</span>
                    <span className="font-semibold text-emerald-800 dark:text-emerald-400">
                      {selectedDoc.physicalCustody.status}
                    </span>
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    <span className="ethiopic-text">
                      {pickText(selectedDoc.physicalCustody.locationAm, selectedDoc.physicalCustody.locationEn, lang)}
                    </span>
                  </div>
                )}
                <div>
                  <span className="font-medium">{pickText('ቀን፡ ', 'Date: ', lang)}</span>
                  <DualDateDisplay iso={selectedDoc.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                </div>
              </div>

              {/* Preview Mode Tabs */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md w-fit">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('viewer')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewTab === 'viewer'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>{pickText('PDF መመልከቻ', 'PDF Viewer', lang)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('pdf')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewTab === 'pdf'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <PenTool className="w-3 h-3" />
                    <span>{pickText('ማስታወሻ እና ፊርማ', 'Sign & Annotate', lang)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('sig_flow')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewTab === 'sig_flow'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>{pickText('የፊርማ ፍሰት', 'Signature Flow', lang)}</span>
                    {(selectedDoc.signatureWorkflows?.filter((w) => w.status === 'In Progress').length || 0) > 0 && (
                      <span className="px-1 py-0.2 text-[10px] font-mono-tabular font-semibold rounded bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                        {selectedDoc.signatureWorkflows!.filter((w) => w.status === 'In Progress').length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('text')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewTab === 'text'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>{pickText('ጽሑፍ እና OCR', 'Text & OCR', lang)}</span>
                  </button>
                </div>

                {previewTab === 'viewer' ? (
                  <IntegratedPdfViewer
                    document={selectedDoc}
                    activeUser={activeUser}
                    settings={state.settings}
                    lang={lang}
                    useEthiopicNumerals={useEthiopicNumerals}
                    canEdit={canEditDoc(selectedPermission)}
                    downloadBlocked={selectedDownloadBlocked}
                    onAttachPdf={async (pdfDataUrl, pdfFileName) => {
                      await onUpdateDocument(selectedDoc.id, { pdfDataUrl, pdfFileName });
                      setFeedback({
                        type: 'success',
                        text: pickText(
                          `PDF ፋይል "${pdfFileName}" በተሳካ ሁኔታ ተያይዟል።`,
                          `Attached PDF "${pdfFileName}" successfully.`,
                          lang,
                        ),
                      });
                    }}
                    onRemovePdf={async () => {
                      await onUpdateDocument(selectedDoc.id, { pdfDataUrl: null, pdfFileName: null });
                      setFeedback({
                        type: 'success',
                        text: pickText(
                          'የተያያዘው PDF ፋይል ተወግዷል።',
                          'Attached PDF file removed.',
                          lang,
                        ),
                      });
                    }}
                    onFallbackDownload={() => triggerDownload(selectedDoc)}
                  />
                ) : previewTab === 'pdf' ? (
                  <PdfSignaturePreview
                    document={selectedDoc}
                    activeUser={activeUser}
                    users={state.users}
                    onlineCollaborators={onlineCollaborators}
                    docPermission={selectedPermission}
                    rolePerms={rolePerms}
                    settings={state.settings}
                    lang={lang}
                    useEthiopicNumerals={useEthiopicNumerals}
                    onSignDocument={onSignDocument}
                    onUpdateProfileSignature={onUpdateProfileSignature}
                    onOpenQrModal={() => setQrModalDocId(selectedDoc.id)}
                    onOpenShareModal={
                      canShareOrManageDoc(selectedPermission, rolePerms)
                        ? () => setShareModalDocId(selectedDoc.id)
                        : undefined
                    }
                    onAddAnnotation={onAddAnnotation}
                    onUpdateAnnotation={onUpdateAnnotation}
                    onDeleteAnnotation={onDeleteAnnotation}
                    onReplyAnnotation={onReplyAnnotation}
                  />
                ) : previewTab === 'sig_flow' ? (
                  <SignatureWorkflowPanel
                    document={selectedDoc}
                    users={state.users}
                    holidays={state.holidays}
                    activeUser={activeUser}
                    canRequest={
                      canEditDoc(selectedPermission) ||
                      rolePerms.moduleMatrix.documentManagement.manage ||
                      activeUser.roleId === 'super_admin'
                    }
                    lang={lang}
                    useEthiopicNumerals={useEthiopicNumerals}
                    onCreateWorkflow={onCreateSignatureWorkflow}
                    onRespondStage={onRespondSignatureStage}
                    onRemindWorkflow={onRemindSignatureWorkflow}
                    onDeleteWorkflow={onDeleteSignatureWorkflow}
                    onNotify={(type, text) => setFeedback({ type, text })}
                  />
                ) : (
                  <div className="space-y-3">
                    {(lang === 'am' || lang === 'bilingual') && (
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1">አማርኛ</div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 ethiopic-text whitespace-pre-wrap">
                          {selectedDoc.bodyAm || selectedDoc.summaryAm}
                        </p>
                      </div>
                    )}
                    {(lang === 'en' || lang === 'bilingual') && (
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1">English</div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {selectedDoc.bodyEn || selectedDoc.summaryEn}
                        </p>
                      </div>
                    )}
                    {selectedDoc.ocrExtractedText && (
                      <div className="p-3 bg-emerald-50/40 dark:bg-emerald-950/20 rounded-lg border border-emerald-200 dark:border-emerald-800">
                        <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 mb-1">
                          AI OCR Indexed Text ({selectedDoc.ocrLanguage || 'Bilingual'})
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 ethiopic-text whitespace-pre-wrap">
                          {selectedDoc.ocrExtractedText}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Active Check-Out Lock Status Banner */}
              {(() => {
                const activeLock = getActiveLock(selectedDoc);
                if (!activeLock) return null;
                const isMine = activeLock.lockedByUserId === activeUser.id;
                return (
                  <div
                    className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      isMine
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="font-semibold">
                          {isMine
                            ? pickText('ይህ ሰነድ በእርስዎ ተቆልፏል (Checked Out)', 'Checked out by you — exclusive edit lock active', lang)
                            : pickText(
                                `በ${activeLock.lockedByNameAm} ተቆልፏል (ማርትዕ ታግዷል)`,
                                `Checked out by ${activeLock.lockedByNameEn} — editing locked`,
                                lang
                              )}
                        </div>
                        <div className="text-[11px] opacity-85 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <DualDateDisplay iso={activeLock.lockedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                          {activeLock.expiresAtIso && (
                            <span>
                              · {pickText('ያበቃል፡', 'Expires:', lang)}{' '}
                              {new Date(activeLock.expiresAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {activeLock.reasonEn && <span>· {pickText(activeLock.reasonAm || activeLock.reasonEn, activeLock.reasonEn, lang)}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isMine && onCheckInDocument && (
                        <button
                          type="button"
                          onClick={() => setCheckInModal({ mode: 'checkin', doc: selectedDoc })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-semibold"
                        >
                          <Unlock className="w-3 h-3" />
                          {pickText('መልሰህ አስገባ', 'Check In', lang)}
                        </button>
                      )}
                      {!isMine && canForceUnlockDocs && onForceUnlockDocument && (
                        <button
                          type="button"
                          onClick={() => setForceUnlockDoc(selectedDoc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          {pickText('በግዳጅ ክፈት', 'Force Unlock', lang)}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                {selectedDoc.status !== 'Trashed' && (() => {
                  const activeLock = getActiveLock(selectedDoc);
                  const isMine = Boolean(activeLock && activeLock.lockedByUserId === activeUser.id);
                  if (isMine && onCheckInDocument) {
                    return (
                      <button
                        type="button"
                        onClick={() => setCheckInModal({ mode: 'checkin', doc: selectedDoc })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>{pickText('መልሰህ አስገባ', 'Check In', lang)}</span>
                      </button>
                    );
                  }
                  if (!activeLock && canEditDoc(selectedPermission) && onCheckOutDocument) {
                    return (
                      <button
                        type="button"
                        onClick={() => setCheckInModal({ mode: 'checkout', doc: selectedDoc })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/50"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{pickText('ቆልፈህ ውሰድ', 'Check Out', lang)}</span>
                      </button>
                    );
                  }
                  return null;
                })()}
                {canViewVersions && (
                  <>
                    <button
                      type="button"
                      onClick={() => setInlineVersionDocId(selectedDoc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>{pickText('የእትም ታሪክ', 'Version History', lang)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareDocId(selectedDoc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 text-slate-700 dark:text-slate-200"
                    >
                      <GitCompare className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>{pickText('እትሞችን አነጻጽር', 'Compare Versions', lang)}</span>
                    </button>
                  </>
                )}

                {rolePerms.permissions.legalHoldOverride && (
                  <button
                    type="button"
                    onClick={() => void onUpdateDocument(selectedDoc.id, { legalHold: !selectedDoc.legalHold })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      selectedDoc.legalHold
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-800 dark:text-amber-300'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {selectedDoc.legalHold
                        ? pickText('ሕጋዊ እገዳ አንሳ', 'Release Legal Hold', lang)
                        : pickText('ሕጋዊ እገዳ ጣል', 'Apply Legal Hold', lang)}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedDownloadBlocked}
                  title={selectedDownloadBlocked ? 'Download restricted by sharing policy' : 'Export DOCX/HTML'}
                  onClick={() => triggerDownload(selectedDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{pickText('Word (.doc) አውርድ', 'Export DOCX/HTML', lang)}</span>
                </button>

                <button
                  type="button"
                  disabled={selectedDownloadBlocked}
                  title={selectedDownloadBlocked ? 'Download restricted by sharing policy' : 'Export printable watermarked PDF copy'}
                  onClick={() => triggerWatermarkedPdfExport(selectedDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>{pickText('PDF በምልክት አውርድ', 'Export Stamped PDF', lang)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerPrintWithWatermark(selectedDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 text-slate-700 dark:text-slate-200"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{pickText('PDF አትም', 'Print / PDF', lang)}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500 py-8 text-center">
              {pickText('ሰነድ ለማየት ከዝርዝሩ ይምረጡ', 'Select a document to preview.', lang)}
            </div>
          )}
        </div>
      </div>

      {/* Print-only full-page dynamic watermark overlay for browser Print / Save as PDF */}
      {selectedDoc && (
        <div className="hidden print:block fixed inset-0 pointer-events-none z-[9999]" aria-hidden="true">
          <WatermarkOverlay
            watermark={state.settings.watermark}
            doc={selectedDoc}
            user={activeUser}
            settings={state.settings}
            lang={lang}
            surface="print"
          />
        </div>
      )}

      {/* Configurable Dynamic Watermarking Modal */}
      {watermarkModalOpen && (
        <WatermarkConfigModal
          open={watermarkModalOpen}
          watermark={state.settings.watermark}
          settings={state.settings}
          activeUser={activeUser}
          sampleDoc={selectedDoc}
          lang={lang}
          canEdit={canConfigureWatermark}
          onClose={() => setWatermarkModalOpen(false)}
          onSave={async (nextWm) => {
            if (!onUpdateWatermark) return;
            await onUpdateWatermark(nextWm);
            setFeedback({
              type: 'success',
              text: pickText('የውሃ ምልክት ፖሊሲ ተዘምኗል።', 'Dynamic watermark policy updated.', lang),
            });
          }}
        />
      )}

      {/* Multi-File Drag & Drop Upload Dialog */}
      {uploadModalOpen && (
        <DocumentUploadModal
          open={uploadModalOpen}
          lang={lang}
          activeUser={activeUser}
          existingFolders={Array.from(
            new Set(state.documents.map((d) => d.folderPath).filter((f): f is string => Boolean(f)))
          )}
          defaultClassification={repoConf.defaultClassification}
          maxFileSizeMb={state.settings.storage?.maxFileSizeMb || 25}
          onClose={() => setUploadModalOpen(false)}
          onStateSynced={onStateSynced}
          onCreateDocumentFallback={onCreateDocument}
          onBatchComplete={(count) => {
            setFeedback({
              type: 'success',
              text: pickText(
                `${count} ፋይል በተሳካ ሁኔታ ተጭኗል።`,
                `${count} file${count === 1 ? '' : 's'} uploaded and registered in repository.`,
                lang
              ),
            });
          }}
        />
      )}

      {/* Check-Out / Check-In Modal */}
      {checkInModal && onCheckOutDocument && onCheckInDocument && (
        <DocumentCheckInModal
          mode={checkInModal.mode}
          doc={checkInModal.doc}
          lang={lang}
          onClose={() => setCheckInModal(null)}
          onCheckOut={async (payload) => {
            await onCheckOutDocument(checkInModal.doc.id, payload);
            setFeedback({
              type: 'success',
              text: pickText(
                `${checkInModal.doc.refNumber} ለብቸኛ አርትዖት ተቆልፏል።`,
                `${checkInModal.doc.refNumber} checked out and locked for editing.`,
                lang
              ),
            });
          }}
          onCheckIn={async (payload) => {
            await onCheckInDocument(checkInModal.doc.id, payload);
            setFeedback({
              type: 'success',
              text: pickText(
                `${checkInModal.doc.refNumber} ተመልሶ ገብቷል።`,
                `${checkInModal.doc.refNumber} checked in and unlocked${payload.createNewVersion ? ' (new version created)' : ''}.`,
                lang
              ),
            });
          }}
        />
      )}

      {/* Admin Force Unlock Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(forceUnlockDoc)}
        titleEn={`Force Unlock ${forceUnlockDoc?.refNumber || ''}?`}
        titleAm={`${forceUnlockDoc?.refNumber || ''} በግዳጅ ይከፈት?`}
        messageEn={`This will immediately release the checkout lock currently held by ${forceUnlockDoc?.checkedOutBy?.lockedByNameEn || 'another user'}. A notification and audit log entry will be recorded.`}
        messageAm={`በ${forceUnlockDoc?.checkedOutBy?.lockedByNameAm || 'ሌላ ተጠቃሚ'} የተያዘውን ቁልፍ ወዲያውኑ ይለቃል። ማሳወቂያ እና የኦዲት መዝገብ ይቀመጣል።`}
        confirmLabelEn="Force Unlock"
        confirmLabelAm="በግዳጅ ክፈት"
        variant="danger"
        lang={lang}
        onCancel={() => setForceUnlockDoc(null)}
        onConfirm={async () => {
          if (!forceUnlockDoc || !onForceUnlockDocument) return;
          const target = forceUnlockDoc;
          setForceUnlockDoc(null);
          await runSafely(
            () => onForceUnlockDocument(target.id, 'Administrative force-unlock from Documents view'),
            pickText(
              `${target.refNumber} በግዳጅ ተከፍቷል።`,
              `Checkout lock released on ${target.refNumber}.`,
              lang
            )
          );
        }}
      />

      {/* Side-by-Side Compare Versions Modal */}
      {compareDocId && (() => {
        const cmpDoc = state.documents.find((d) => d.id === compareDocId) || null;
        const cmpVersions = state.documentVersions.filter((v) => v.documentId === compareDocId);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Compare document versions"
            className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCompareDocId(null);
            }}
          >
            <VersionDiffViewer
              versions={cmpVersions}
              document={cmpDoc}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
              onClose={() => setCompareDocId(null)}
            />
          </div>
        );
      })()}

      {/* Bulk Delete / Purge Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmBulkDelete)}
        lang={lang}
        variant="danger"
        titleEn={
          confirmBulkDelete === 'purge'
            ? `Permanently Delete ${checkedDocIds.filter((id) => filteredDocs.some((d) => d.id === id)).length} Document(s)?`
            : `Move ${checkedDocIds.filter((id) => filteredDocs.some((d) => d.id === id)).length} Document(s) to Trash?`
        }
        titleAm={
          confirmBulkDelete === 'purge'
            ? `${checkedDocIds.filter((id) => filteredDocs.some((d) => d.id === id)).length} ሰነዶች ሙሉ በሙሉ ይሰረዙ?`
            : `${checkedDocIds.filter((id) => filteredDocs.some((d) => d.id === id)).length} ሰነዶች ወደ መጣያ ይላኩ?`
        }
        messageEn={
          confirmBulkDelete === 'purge'
            ? 'Selected documents and their revision histories will be permanently removed. Any document under Legal Hold will be skipped.'
            : 'Selected documents will be moved to Recycle Bin. Documents under Legal Hold will be protected and skipped.'
        }
        messageAm={
          confirmBulkDelete === 'purge'
            ? 'የተመረጡት ሰነዶች እና የእትም ታሪካቸው ለዘለቄታው ይሰረዛሉ። በሕጋዊ እገዳ ላይ ያሉ ሰነዶች አይሰረዙም።'
            : 'የተመረጡት ሰነዶች ወደ መጣያ ይላካሉ። በሕጋዊ እገዳ ላይ ያሉ ሰነዶች ይጠበቃሉ።'
        }
        confirmLabelEn={confirmBulkDelete === 'purge' ? 'Purge Permanently' : 'Move to Trash'}
        confirmLabelAm={confirmBulkDelete === 'purge' ? 'ሙሉ በሙሉ ሰርዝ' : 'ወደ መጣያ ላክ'}
        cancelLabelEn="Cancel"
        cancelLabelAm="ተው"
        onCancel={() => setConfirmBulkDelete(null)}
        onConfirm={async () => {
          const mode = confirmBulkDelete;
          setConfirmBulkDelete(null);
          if (!mode) return;
          const visibleIds = checkedDocIds.filter((id) => filteredDocs.some((d) => d.id === id));
          if (visibleIds.length === 0) return;
          setBulkBusy(true);
          try {
            const summary = await onBulkDocumentAction({ ids: visibleIds, action: mode });
            setCheckedDocIds([]);
            const skipNote =
              summary.skipped.length > 0
                ? ` (${summary.skipped.length} skipped)`
                : '';
            setFeedback({
              type: 'success',
              text: pickText(
                `${summary.processed} ሰነድ(ዶች) ተሰርዘዋል።${skipNote}`,
                mode === 'purge'
                  ? `Permanently deleted ${summary.processed} document(s).${skipNote}`
                  : `Moved ${summary.processed} document(s) to Trash.${skipNote}`,
                lang,
              ),
            });
          } catch (err) {
            setFeedback({
              type: 'error',
              text: err instanceof Error ? err.message : 'Bulk delete failed.',
            });
          } finally {
            setBulkBusy(false);
          }
        }}
      />

      {/* Right-Click Drive Context Menu */}
      {contextMenu && (
        <DriveContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildDocContextItems(contextMenu.doc)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Share & Permissions Modal */}
      {shareModalDocId && (() => {
        const shareDoc = state.documents.find((d) => d.id === shareModalDocId);
        if (!shareDoc) return null;
        return (
          <DocumentShareModal
            document={shareDoc}
            state={state}
            currentPermission={resolveEffectiveDocPermission(shareDoc, activeUser, rolePerms, state)}
            rolePerms={rolePerms}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
            onClose={() => setShareModalDocId(null)}
            onAddShare={onAddShare}
            onUpdateShare={onUpdateShare}
            onRevokeShare={onRevokeShare}
            onUpdateLinkShare={onUpdateLinkShare}
            onRotateLinkToken={onRotateLinkToken}
            onPreviewShareLink={onPreviewShareLink}
          />
        );
      })()}

      {/* Rename / Edit / Move / Copy / Shortcut / Details / Activity Modals */}
      {actionModal && (
        <DocumentActionModals
          modal={actionModal}
          auditLogs={state.auditLogs}
          lang={lang}
          useEthiopicNumerals={useEthiopicNumerals}
          onClose={() => setActionModal(null)}
          onRename={(id, titleEn, titleAm) =>
            onUpdateDocument(id, { titleEn, titleAm }).then(() =>
              setFeedback({ type: 'success', text: pickText('የሰነድ ስም ተቀይሯል።', 'Document renamed.', lang) })
            )
          }
          onEditDocument={(id, patch: EditDocumentPayload) =>
            onUpdateDocument(id, patch).then(() =>
              setFeedback({ type: 'success', text: pickText('የሰነድ መረጃ እና ይዘት ተዘምኗል።', 'Document metadata and content updated.', lang) })
            )
          }
          onMove={(id, folderPath) =>
            onUpdateDocument(id, { folderPath }).then(() =>
              setFeedback({ type: 'success', text: pickText('ሰነዱ ወደ አዲስ አቃፊ ተዛውሯል።', 'Document moved.', lang) })
            )
          }
          onCopy={(id, folderPath) =>
            onCopyDocument(id, folderPath).then(() =>
              setFeedback({ type: 'success', text: pickText('የሰነድ ቅጂ ተፈጥሯል።', 'Document copied.', lang) })
            )
          }
          onAddShortcut={(id, folderPath) =>
            onUpdateDocument(id, { addShortcutFolder: folderPath }).then(() =>
              setFeedback({ type: 'success', text: pickText('አቋራጭ ተጨምሯል።', 'Shortcut added.', lang) })
            )
          }
        />
      )}

      {/* Trash / Permanent Purge Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmDocAction)}
        lang={lang}
        titleEn={
          confirmDocAction?.mode === 'purge' ? 'Delete Document Permanently' : 'Move Document to Recycle Bin'
        }
        titleAm={
          confirmDocAction?.mode === 'purge' ? 'ሰነዱን እስከመጨረሻው ሰርዝ' : 'ሰነዱን ወደ መጣያ አዛውር'
        }
        messageEn={
          confirmDocAction?.mode === 'purge'
            ? `Permanently purge "${confirmDocAction?.doc.refNumber}" and all its version history? This cannot be undone.`
            : `Move "${confirmDocAction?.doc.refNumber}" to the Recycle Bin? You can restore it later from Trash.`
        }
        messageAm={
          confirmDocAction?.mode === 'purge'
            ? `"${confirmDocAction?.doc.refNumber}" እና የእትም ታሪኩን እስከመጨረሻው ይሰረዙ? ይህ ሊመለስ አይችልም።`
            : `"${confirmDocAction?.doc.refNumber}" ወደ መጣያ ይዛወር? በኋላ ከመጣያ መመለስ ይችላሉ።`
        }
        confirmLabelEn={confirmDocAction?.mode === 'purge' ? 'Delete Permanently' : 'Move to Trash'}
        confirmLabelAm={confirmDocAction?.mode === 'purge' ? 'እስከመጨረሻው ሰርዝ' : 'ወደ መጣያ አዛውር'}
        variant={confirmDocAction?.mode === 'purge' ? 'danger' : 'warning'}
        onCancel={() => setConfirmDocAction(null)}
        onConfirm={async () => {
          if (!confirmDocAction) return;
          if (confirmDocAction.mode === 'purge') {
            await runSafely(
              () => onDeleteDocumentPermanent(confirmDocAction.doc.id),
              pickText('ሰነዱ እስከመጨረሻው ተሰርዟል።', 'Document permanently deleted.', lang)
            );
          } else {
            await runSafely(
              () => onUpdateDocument(confirmDocAction.doc.id, { status: 'Trashed' }),
              pickText('ሰነዱ ወደ መጣያ ተዛውሯል።', 'Document moved to Recycle Bin.', lang)
            );
          }
        }}
      />

      {/* AI OCR Text Extraction Modal */}
      {ocrModalOpen && (
        <DocumentOcrModal
          selectedDoc={selectedDoc}
          canEditSelectedDoc={Boolean(selectedDoc && canEditDoc(selectedPermission))}
          lang={lang}
          onClose={() => setOcrModalOpen(false)}
          onRunOcr={onRunOcr}
          onSelectResultDocument={(docId) => setSelectedDocId(docId)}
        />
      )}

      {qrModalDocId && (() => {
        const modalDoc = state.documents.find((d) => d.id === qrModalDocId);
        if (!modalDoc) return null;
        return (
          <DocumentQrModal
            document={modalDoc}
            lang={lang}
            useEthiopicNumerals={useEthiopicNumerals}
            onClose={() => setQrModalDocId(null)}
            onLogPhysicalCustody={onScanDocument}
          />
        );
      })()}
    </div>
  );
};
