import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PenTool,
  ShieldCheck,
  Check,
  X,
  Eraser,
  QrCode,
  Lock,
  Sparkles,
  MessageSquare,
  StickyNote,
  Users,
  Reply,
  Trash2,
  CheckCircle2,
  RotateCcw,
  Pencil,
  UserPlus,
  Highlighter,
  Underline,
  Strikethrough,
  Type,
  Square,
  Copy,
} from 'lucide-react';
import {
  ANNOTATION_COLORS,
  DocumentAnnotationToolbar,
  type ActiveCanvasTool,
} from './DocumentAnnotationToolbar';
import { DriveContextMenu, type ContextMenuItem } from './DriveContextMenu';
import { DualDateDisplay } from './DualDateDisplay';
import { WatermarkOverlay } from './WatermarkOverlay';
import { canCommentOnDoc, canModifyAnnotation } from '../lib/docPermissions';
import { pickText } from '../lib/i18n';
import { buildDocumentQrPayload, renderQrDataUrl } from '../lib/qrHelper';
import type {
  AnnotationShapeType,
  AnnotationToolType,
  AnnotationVisibility,
  DocumentAnnotation,
  DocumentPermissionLevel,
  DocumentRecord,
  DocumentSignature,
  LanguageMode,
  RolePermissionMatrix,
  SystemSettings,
  UserAccount,
} from '../types/dms';

interface PdfSignaturePreviewProps {
  document: DocumentRecord;
  activeUser: UserAccount;
  users: UserAccount[];
  onlineCollaborators: UserAccount[];
  docPermission: DocumentPermissionLevel | null;
  rolePerms: RolePermissionMatrix;
  settings: SystemSettings;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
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
  onOpenQrModal: () => void;
  onOpenShareModal?: () => void;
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
}

interface TextSelectionDraft {
  text: string;
  lang: 'am' | 'en';
  start: number;
  end: number;
  xPct: number;
  yPct: number;
}

interface ComposerDraft {
  type: AnnotationToolType;
  posXPercent: number;
  posYPercent: number;
  pageNumber: number;
  selectedText?: string;
  selectionStart?: number;
  selectionEnd?: number;
  selectionLang?: 'am' | 'en';
  title: string;
  content: string;
  color: string;
  visibility: AnnotationVisibility;
}

export const PdfSignaturePreview: React.FC<PdfSignaturePreviewProps> = ({
  document: doc,
  activeUser,
  users,
  onlineCollaborators,
  docPermission,
  rolePerms,
  settings,
  lang,
  useEthiopicNumerals,
  onSignDocument,
  onUpdateProfileSignature,
  onOpenQrModal,
  onOpenShareModal,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onReplyAnnotation,
}) => {
  // Signature states
  const [placingMode, setPlacingMode] = useState(false);
  const [draftPos, setDraftPos] = useState<{ x: number; y: number }>({ x: 64, y: 74 });
  const [submittingSign, setSubmittingSign] = useState(false);
  const [selectedSig, setSelectedSig] = useState<DocumentSignature | null>(null);
  const [showSigPad, setShowSigPad] = useState(false);
  const [qrThumbUrl, setQrThumbUrl] = useState<string>('');
  const [drawingSigPad, setDrawingSigPad] = useState(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);

  // Collaborative annotation states
  const [annotationMode, setAnnotationMode] = useState(false);
  const [activeTool, setActiveTool] = useState<ActiveCanvasTool>('cursor');
  const [shapeType, setShapeType] = useState<AnnotationShapeType>('rectangle');
  const [activeColor, setActiveColor] = useState<string>(ANNOTATION_COLORS[0].hex);
  const canCommentShared = canCommentOnDoc(docPermission);
  const allowPrivateAnns = settings.repository.allowPrivateAnnotations;
  const initialVisibility: AnnotationVisibility =
    canCommentShared && (settings.repository.annotationDefaultVisibility === 'shared' || !allowPrivateAnns)
      ? 'shared'
      : 'private';
  const [visibility, setVisibility] = useState<AnnotationVisibility>(initialVisibility);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const totalPages = 2;

  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [threadFilter, setThreadFilter] = useState<'all' | 'open' | 'resolved' | 'private'>('all');
  const [textSelection, setTextSelection] = useState<TextSelectionDraft | null>(null);
  const [composer, setComposer] = useState<ComposerDraft | null>(null);
  const [viewerMenu, setViewerMenu] = useState<{ x: number; y: number; xPct: number; yPct: number } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Dragging sticky notes
  const [draggingNote, setDraggingNote] = useState<{ id: string; x: number; y: number } | null>(null);

  // Freehand drawing & shape dragging on page
  const [liveStroke, setLiveStroke] = useState<{ x: number; y: number }[] | null>(null);
  const [liveShape, setLiveShape] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  // Thread editing & replies
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingContent, setEditingContent] = useState('');

  const pageRef = useRef<HTMLDivElement | null>(null);
  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isPdf = doc.mimeType.includes('pdf');
  const canSign = Boolean(
    settings.repository.enableVisualSignatures &&
      (rolePerms.moduleMatrix.documentManagement.approve ||
        rolePerms.moduleMatrix.documentManagement.manage ||
        rolePerms.permissions.correspondenceApprove)
  );
  const signatures = doc.signatures || [];
  const allAnnotations = doc.annotations || [];
  const pageAnnotations = allAnnotations.filter((a) => a.pageNumber === currentPage);
  const pageSignatures = signatures.filter((s) => (s.pageNumber || 1) === currentPage);

  useEffect(() => {
    setVisibility(
      canCommentShared && (settings.repository.annotationDefaultVisibility === 'shared' || !allowPrivateAnns)
        ? 'shared'
        : 'private'
    );
  }, [canCommentShared, allowPrivateAnns, settings.repository.annotationDefaultVisibility, doc.id]);

  useEffect(() => {
    setPlacingMode(false);
    setSelectedSig(null);
    setSelectedAnnId(null);
    setComposer(null);
    setTextSelection(null);
    setViewerMenu(null);
    setActionError(null);
    setCurrentPage(1);
    let mounted = true;
    renderQrDataUrl(buildDocumentQrPayload(doc), 96).then((url) => {
      if (mounted) setQrThumbUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [doc.id, doc.refNumber, doc.trackingCode]);

  const filteredThreadAnnotations = useMemo(() => {
    return allAnnotations.filter((a) => {
      if (threadFilter === 'open') return a.status === 'Open';
      if (threadFilter === 'resolved') return a.status === 'Resolved';
      if (threadFilter === 'private') return a.visibility === 'private';
      return true;
    });
  }, [allAnnotations, threadFilter]);

  const getRelativePercent = (clientX: number, clientY: number) => {
    if (!pageRef.current) return { x: 50, y: 50 };
    const rect = pageRef.current.getBoundingClientRect();
    const x = Math.min(94, Math.max(3, Math.round(((clientX - rect.left) / rect.width) * 1000) / 10));
    const y = Math.min(94, Math.max(3, Math.round(((clientY - rect.top) / rect.height) * 1000) / 10));
    return { x, y };
  };

  const handleConfirmSign = async () => {
    if (!canSign || !activeUser.storedSignatureDataUrl) return;
    setSubmittingSign(true);
    try {
      await onSignDocument(doc.id, {
        posXPercent: draftPos.x,
        posYPercent: draftPos.y,
        pageNumber: currentPage,
        signatureDataUrl: activeUser.storedSignatureDataUrl,
      });
      setPlacingMode(false);
    } finally {
      setSubmittingSign(false);
    }
  };

  // Signature Pad drawing handlers
  const startSigPadDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setDrawingSigPad(true);
    setHasDrawnStroke(true);
  };

  const moveSigPadDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingSigPad || !padCanvasRef.current) return;
    const canvas = padCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endSigPadDraw = () => setDrawingSigPad(false);

  const clearPad = () => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  };

  const saveDrawnSignature = async () => {
    if (!padCanvasRef.current || !hasDrawnStroke) return;
    const dataUrl = padCanvasRef.current.toDataURL('image/png');
    await onUpdateProfileSignature(activeUser.id, dataUrl);
    setShowSigPad(false);
  };

  // Detect text selection in document paragraphs for contextual Google Docs toolbar
  const handleParagraphMouseUp = (paraLang: 'am' | 'en', fullText: string) => {
    if (placingMode || activeTool === 'drawing' || activeTool === 'shape') return;
    const sel = window.getSelection();
    const rawText = sel ? sel.toString().trim() : '';
    if (!rawText || rawText.length < 2) {
      return;
    }
    const idx = fullText.indexOf(rawText);
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    const rect = range?.getBoundingClientRect();
    const coords = rect ? getRelativePercent(rect.left + rect.width / 2, rect.top) : { x: 50, y: 35 };

    const draftSel: TextSelectionDraft = {
      text: rawText.slice(0, 500),
      lang: paraLang,
      start: idx >= 0 ? idx : 0,
      end: idx >= 0 ? idx + rawText.length : rawText.length,
      xPct: coords.x,
      yPct: coords.y,
    };
    setTextSelection(draftSel);

    // If a markup tool is already active, apply or open composer immediately
    if (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikethrough') {
      void createInlineTextMarkup(activeTool, draftSel);
    } else if (activeTool === 'text_comment') {
      setComposer({
        type: 'text_comment',
        posXPercent: coords.x,
        posYPercent: coords.y,
        pageNumber: currentPage,
        selectedText: draftSel.text,
        selectionStart: draftSel.start,
        selectionEnd: draftSel.end,
        selectionLang: draftSel.lang,
        title: '',
        content: '',
        color: activeColor,
        visibility: canCommentShared ? visibility : 'private',
      });
    }
  };

  const createInlineTextMarkup = async (
    markupType: 'highlight' | 'underline' | 'strikethrough',
    sel: TextSelectionDraft
  ) => {
    setActionError(null);
    try {
      await onAddAnnotation(doc.id, {
        type: markupType,
        pageNumber: currentPage,
        posXPercent: sel.xPct,
        posYPercent: sel.yPct,
        color: activeColor,
        content: `${markupType.toUpperCase()}: "${sel.text.slice(0, 80)}"`,
        selectedText: sel.text,
        selectionStart: sel.start,
        selectionEnd: sel.end,
        selectionLang: sel.lang,
        visibility: canCommentShared ? visibility : 'private',
      });
      setTextSelection(null);
      window.getSelection()?.removeAllRanges();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save annotation');
    }
  };

  // Page canvas pointer & click interactions
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const coords = getRelativePercent(e.clientX, e.clientY);
    if (placingMode) {
      setDraftPos({
        x: Math.min(82, Math.max(8, Math.round(coords.x))),
        y: Math.min(88, Math.max(12, Math.round(coords.y))),
      });
      return;
    }
    if (activeTool === 'sticky_note' || activeTool === 'text_box' || activeTool === 'text_comment') {
      setComposer({
        type: activeTool,
        posXPercent: coords.x,
        posYPercent: coords.y,
        pageNumber: currentPage,
        selectedText: textSelection?.text,
        selectionStart: textSelection?.start,
        selectionEnd: textSelection?.end,
        selectionLang: textSelection?.lang,
        title: activeTool === 'sticky_note' ? pickText('የግምገማ ማስታወሻ', 'Review Sticky Note', lang) : '',
        content: '',
        color: activeColor,
        visibility: canCommentShared ? visibility : 'private',
      });
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (activeTool === 'drawing') {
      const pt = getRelativePercent(e.clientX, e.clientY);
      setLiveStroke([pt]);
    } else if (activeTool === 'shape') {
      const pt = getRelativePercent(e.clientX, e.clientY);
      setLiveShape({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingNote) {
      const pt = getRelativePercent(e.clientX, e.clientY);
      setDraggingNote({
        id: draggingNote.id,
        x: Math.min(88, Math.max(4, pt.x)),
        y: Math.min(88, Math.max(4, pt.y)),
      });
      return;
    }
    if (liveStroke && activeTool === 'drawing') {
      const pt = getRelativePercent(e.clientX, e.clientY);
      setLiveStroke((prev) => (prev ? [...prev, pt] : [pt]));
    } else if (liveShape && activeTool === 'shape') {
      const pt = getRelativePercent(e.clientX, e.clientY);
      setLiveShape((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
    }
  };

  const handleCanvasPointerUp = async () => {
    if (draggingNote) {
      const dropped = draggingNote;
      setDraggingNote(null);
      try {
        await onUpdateAnnotation(doc.id, dropped.id, {
          posXPercent: dropped.x,
          posYPercent: dropped.y,
        });
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to move sticky note');
      }
      return;
    }

    if (liveStroke && activeTool === 'drawing') {
      const points = liveStroke;
      setLiveStroke(null);
      if (points.length >= 2) {
        try {
          await onAddAnnotation(doc.id, {
            type: 'drawing',
            pageNumber: currentPage,
            posXPercent: points[0].x,
            posYPercent: points[0].y,
            strokePoints: points,
            color: activeColor,
            content: pickText('የእጅ ስዕል ማስታወሻ', 'Freehand drawing annotation', lang),
            visibility: canCommentShared ? visibility : 'private',
          });
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Unable to save drawing');
        }
      }
    } else if (liveShape && activeTool === 'shape') {
      const sh = liveShape;
      setLiveShape(null);
      const width = Math.abs(sh.x2 - sh.x1);
      const height = Math.abs(sh.y2 - sh.y1);
      if (width >= 2 || height >= 2) {
        try {
          await onAddAnnotation(doc.id, {
            type: 'shape',
            shapeType,
            pageNumber: currentPage,
            posXPercent: shapeType === 'arrow' ? sh.x1 : Math.min(sh.x1, sh.x2),
            posYPercent: shapeType === 'arrow' ? sh.y1 : Math.min(sh.y1, sh.y2),
            endXPercent: sh.x2,
            endYPercent: sh.y2,
            widthPercent: Math.max(4, width),
            heightPercent: Math.max(4, height),
            color: activeColor,
            content: `${shapeType.toUpperCase()} annotation on page ${currentPage}`,
            visibility: canCommentShared ? visibility : 'private',
          });
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Unable to add shape');
        }
      }
    }
  };

  const handleSubmitComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composer || !composer.content.trim()) return;
    setActionError(null);
    try {
      await onAddAnnotation(doc.id, {
        type: composer.type,
        pageNumber: composer.pageNumber,
        posXPercent: composer.posXPercent,
        posYPercent: composer.posYPercent,
        color: composer.color,
        title: composer.title.trim() || undefined,
        content: composer.content.trim(),
        selectedText: composer.selectedText,
        selectionStart: composer.selectionStart,
        selectionEnd: composer.selectionEnd,
        selectionLang: composer.selectionLang,
        visibility: composer.visibility,
      });
      setComposer(null);
      setTextSelection(null);
      window.getSelection()?.removeAllRanges();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save annotation');
    }
  };

  // Safe React rendering of inline text annotations without HTML injection
  const renderAnnotatedText = (text: string, paraLang: 'am' | 'en') => {
    const inlineAnns = pageAnnotations.filter(
      (a) =>
        (a.type === 'highlight' ||
          a.type === 'underline' ||
          a.type === 'strikethrough' ||
          a.type === 'text_comment') &&
        a.selectedText &&
        (!a.selectionLang || a.selectionLang === paraLang)
    );

    if (inlineAnns.length === 0 || !text) return text;

    // Locate first matching occurrence per annotation cleanly
    const segments: { start: number; end: number; ann: DocumentAnnotation }[] = [];
    for (const ann of inlineAnns) {
      const needle = ann.selectedText!;
      let startIdx =
        typeof ann.selectionStart === 'number' &&
        text.slice(ann.selectionStart, ann.selectionStart + needle.length) === needle
          ? ann.selectionStart
          : text.indexOf(needle);
      if (startIdx >= 0) {
        const endIdx = startIdx + needle.length;
        const overlaps = segments.some((s) => !(endIdx <= s.start || startIdx >= s.end));
        if (!overlaps) {
          segments.push({ start: startIdx, end: endIdx, ann });
        }
      }
    }

    if (segments.length === 0) return text;
    segments.sort((a, b) => a.start - b.start);

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    segments.forEach((seg, idx) => {
      if (seg.start > cursor) {
        nodes.push(text.slice(cursor, seg.start));
      }
      const snippet = text.slice(seg.start, seg.end);
      const isSelected = selectedAnnId === seg.ann.id;
      const baseTitle = `${seg.ann.authorNameEn}: ${seg.ann.content}`;
      if (seg.ann.type === 'highlight') {
        nodes.push(
          <mark
            key={`${seg.ann.id}-${idx}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedAnnId(seg.ann.id);
            }}
            title={baseTitle}
            style={{ backgroundColor: seg.ann.color }}
            className={`px-0.5 rounded cursor-pointer text-slate-900 ${
              isSelected ? 'ring-2 ring-emerald-700' : ''
            }`}
          >
            {snippet}
          </mark>
        );
      } else if (seg.ann.type === 'underline') {
        nodes.push(
          <u
            key={`${seg.ann.id}-${idx}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedAnnId(seg.ann.id);
            }}
            title={baseTitle}
            style={{ textDecorationColor: '#047857', textDecorationThickness: '2px' }}
            className={`cursor-pointer underline-offset-2 ${
              isSelected ? 'bg-emerald-50 ring-1 ring-emerald-700 rounded' : ''
            }`}
          >
            {snippet}
          </u>
        );
      } else if (seg.ann.type === 'strikethrough') {
        nodes.push(
          <s
            key={`${seg.ann.id}-${idx}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedAnnId(seg.ann.id);
            }}
            title={baseTitle}
            className={`cursor-pointer text-red-700 decoration-red-600 decoration-2 ${
              isSelected ? 'bg-red-50 ring-1 ring-red-600 rounded' : ''
            }`}
          >
            {snippet}
          </s>
        );
      } else {
        nodes.push(
          <span
            key={`${seg.ann.id}-${idx}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedAnnId(seg.ann.id);
            }}
            title={baseTitle}
            className={`cursor-pointer border-b-2 border-amber-500 bg-amber-100/60 px-0.5 rounded-t ${
              isSelected ? 'ring-2 ring-amber-600' : ''
            }`}
          >
            {snippet}
          </span>
        );
      }
      cursor = seg.end;
    });
    if (cursor < text.length) {
      nodes.push(text.slice(cursor));
    }
    return nodes;
  };

  const viewerMenuItems: ContextMenuItem[] = viewerMenu
    ? [
        {
          id: 'ctx-sticky',
          label: pickText('ተለጣፊ ማስታወሻ ጨምር', 'Add Sticky Note Here', lang),
          icon: StickyNote,
          onSelect: () => {
            setAnnotationMode(true);
            setActiveTool('sticky_note');
            setComposer({
              type: 'sticky_note',
              posXPercent: viewerMenu.xPct,
              posYPercent: viewerMenu.yPct,
              pageNumber: currentPage,
              title: pickText('አዲስ ማስታወሻ', 'Review Note', lang),
              content: '',
              color: activeColor,
              visibility: canCommentShared ? visibility : 'private',
            });
          },
        },
        {
          id: 'ctx-textbox',
          label: pickText('የጽሑፍ ሳጥን ጨምር', 'Add Text Box Here', lang),
          icon: Type,
          onSelect: () => {
            setAnnotationMode(true);
            setActiveTool('text_box');
            setComposer({
              type: 'text_box',
              posXPercent: viewerMenu.xPct,
              posYPercent: viewerMenu.yPct,
              pageNumber: currentPage,
              title: '',
              content: '',
              color: activeColor,
              visibility: canCommentShared ? visibility : 'private',
            });
          },
        },
        ...(textSelection
          ? [
              {
                id: 'ctx-highlight',
                label: pickText('የተመረጠውን ጽሑፍ አድምቅ', 'Highlight Selected Text', lang),
                icon: Highlighter,
                dividerBefore: true,
                onSelect: () => {
                  setAnnotationMode(true);
                  void createInlineTextMarkup('highlight', textSelection);
                },
              },
              {
                id: 'ctx-underline',
                label: pickText('ከስር አስምር', 'Underline Selected Text', lang),
                icon: Underline,
                onSelect: () => {
                  setAnnotationMode(true);
                  void createInlineTextMarkup('underline', textSelection);
                },
              },
              {
                id: 'ctx-strike',
                label: pickText('ሰርዝ ምልክት አድርግ', 'Strikethrough Selection', lang),
                icon: Strikethrough,
                onSelect: () => {
                  setAnnotationMode(true);
                  void createInlineTextMarkup('strikethrough', textSelection);
                },
              },
              {
                id: 'ctx-comment',
                label: pickText('በተመረጠው ላይ አስተያየት ስጥ', 'Comment on Selection', lang),
                icon: MessageSquare,
                onSelect: () => {
                  setAnnotationMode(true);
                  setActiveTool('text_comment');
                  setComposer({
                    type: 'text_comment',
                    posXPercent: textSelection.xPct,
                    posYPercent: textSelection.yPct,
                    pageNumber: currentPage,
                    selectedText: textSelection.text,
                    selectionStart: textSelection.start,
                    selectionEnd: textSelection.end,
                    selectionLang: textSelection.lang,
                    title: '',
                    content: '',
                    color: activeColor,
                    visibility: canCommentShared ? visibility : 'private',
                  });
                },
              },
              {
                id: 'ctx-copy-text',
                label: pickText('የተመረጠውን ቅዳ', 'Copy Selected Text', lang),
                icon: Copy,
                onSelect: () => {
                  void navigator.clipboard?.writeText(textSelection.text);
                },
              },
            ]
          : []),
        {
          id: 'ctx-draw',
          label: pickText('በነጻ እጅ ሳል', 'Draw Freehand Mode', lang),
          icon: Pencil,
          dividerBefore: true,
          onSelect: () => {
            setAnnotationMode(true);
            setActiveTool('drawing');
          },
        },
        {
          id: 'ctx-shape',
          label: pickText('ቅርጽ ጨምር (ቀስት/ሳጥን)', 'Insert Shape Mode', lang),
          icon: Square,
          onSelect: () => {
            setAnnotationMode(true);
            setActiveTool('shape');
          },
        },
        ...(canSign && activeUser.storedSignatureDataUrl
          ? [
              {
                id: 'ctx-sign',
                label: pickText('እዚህ ላይ PDF ፈርም', 'Place PDF Signature Here', lang),
                icon: PenTool,
                dividerBefore: true,
                onSelect: () => {
                  setDraftPos({
                    x: Math.min(82, Math.max(8, Math.round(viewerMenu.xPct))),
                    y: Math.min(88, Math.max(12, Math.round(viewerMenu.yPct))),
                  });
                  setPlacingMode(true);
                },
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-3">
      {/* Live Collaboration & Permission Strip */}
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-emerald-800 dark:text-emerald-400">
            {docPermission || 'Viewer'}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span className="inline-flex items-center gap-1 font-mono-tabular">
            <Users className="w-3.5 h-3.5 text-slate-500" />
            {Math.max(1, onlineCollaborators.length)} {pickText('በመስመር ላይ', 'active', lang)}
          </span>
          {onlineCollaborators.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="text-[11px] truncate max-w-[160px]">
                {onlineCollaborators.map((u) => u.nameEn.split(' ')[0]).join(', ')}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenShareModal && (
            <button
              type="button"
              onClick={onOpenShareModal}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:border-emerald-700 whitespace-nowrap"
            >
              <UserPlus className="w-3 h-3 text-emerald-800 dark:text-emerald-400" />
              <span>{pickText('አጋራ', 'Share', lang)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAnnotationMode((prev) => {
                const next = !prev;
                if (!next) setActiveTool('cursor');
                else if (activeTool === 'cursor') setActiveTool('sticky_note');
                return next;
              });
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border whitespace-nowrap transition-colors ${
              annotationMode
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <StickyNote className="w-3 h-3" />
            <span>
              {annotationMode
                ? pickText('ማስታወሻ ሁነታ ንቁ', 'Annotate On', lang)
                : pickText('ማስታወሻ ሁነታ', 'Annotate', lang)}
            </span>
          </button>
        </div>
      </div>

      {/* Contextual Floating Annotation Toolbar (on selection OR when annotation mode is active) */}
      {(annotationMode || textSelection) && (
        <div className="space-y-1.5">
          {textSelection && !annotationMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded text-[11px]">
              <span className="truncate max-w-[210px] text-amber-900 dark:text-amber-200">
                "{textSelection.text}"
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void createInlineTextMarkup('highlight', textSelection)}
                  className="px-2 py-0.5 bg-yellow-200 text-slate-900 rounded font-medium"
                >
                  Highlight
                </button>
                <button
                  type="button"
                  onClick={() => void createInlineTextMarkup('underline', textSelection)}
                  className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-medium"
                >
                  Underline
                </button>
                <button
                  type="button"
                  onClick={() => void createInlineTextMarkup('strikethrough', textSelection)}
                  className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-medium"
                >
                  Strike
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setComposer({
                      type: 'text_comment',
                      posXPercent: textSelection.xPct,
                      posYPercent: textSelection.yPct,
                      pageNumber: currentPage,
                      selectedText: textSelection.text,
                      selectionStart: textSelection.start,
                      selectionEnd: textSelection.end,
                      selectionLang: textSelection.lang,
                      title: '',
                      content: '',
                      color: activeColor,
                      visibility: canCommentShared ? visibility : 'private',
                    })
                  }
                  className="px-2 py-0.5 bg-emerald-800 text-white rounded font-medium"
                >
                  Comment
                </button>
                <button
                  type="button"
                  onClick={() => setTextSelection(null)}
                  className="p-0.5 text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {annotationMode && (
            <DocumentAnnotationToolbar
              activeTool={activeTool}
              onSelectTool={(t) => {
                setActiveTool(t);
                setPlacingMode(false);
              }}
              shapeType={shapeType}
              onChangeShapeType={setShapeType}
              color={activeColor}
              onChangeColor={setActiveColor}
              visibility={visibility}
              onChangeVisibility={setVisibility}
              canCommentShared={canCommentShared}
              zoomPercent={zoomPercent}
              onChangeZoom={setZoomPercent}
              currentPage={currentPage}
              totalPages={totalPages}
              onChangePage={setCurrentPage}
              lang={lang}
            />
          )}
        </div>
      )}

      {/* Digital Signature Action & Stored Profile Bar */}
      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <PenTool className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {pickText('የPDF ዲጂታል ፊርማ መደራረቢያ', 'PDF Visual Signature Overlay', lang)}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono-tabular text-slate-500">
              {signatures.length} {pickText('ፊርማዎች', 'signed', lang)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {canSign ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowSigPad((s) => !s)}
                  className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:border-emerald-700 whitespace-nowrap"
                >
                  {pickText('የመገለጫ ፊርማ', 'Profile Signature', lang)}
                </button>
                {!placingMode ? (
                  <button
                    type="button"
                    disabled={!activeUser.storedSignatureDataUrl}
                    onClick={() => {
                      setActiveTool('cursor');
                      setPlacingMode(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900 disabled:opacity-40 whitespace-nowrap"
                  >
                    <PenTool className="w-3 h-3" />
                    <span>{pickText('PDF ፈርም', 'Sign PDF', lang)}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submittingSign}
                      onClick={handleConfirmSign}
                      className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Check className="w-3 h-3" />
                      <span>{submittingSign ? 'Signing...' : pickText('ፊርማውን አረጋግጥ', 'Apply Signature', lang)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlacingMode(false)}
                      className="p-1 text-slate-500 hover:text-red-700"
                      title="Cancel placement"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                <Lock className="w-3 h-3" />
                {!settings.repository.enableVisualSignatures
                  ? pickText('ዲጂታል ፊርማ በአስተዳዳሪ ፖሊሲ ታግዷል', 'Visual PDF signing disabled by Admin Policy', lang)
                  : pickText('ለመፈረም የማጽደቅ ፈቃድ ያስፈልጋል', 'Approve/Manage permission required to sign', lang)}
              </span>
            )}
          </div>
        </div>

        {canSign && activeUser.storedSignatureDataUrl && (
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
            <div className="text-slate-600 dark:text-slate-300">
              <span className="font-medium">{pickText('የተቀመጠ ፊርማ፡ ', 'Stored Profile Signature: ', lang)}</span>
              <span className="ethiopic-text">{pickText(activeUser.nameAm, activeUser.nameEn, lang)}</span>
            </div>
            <img
              src={activeUser.storedSignatureDataUrl}
              alt={`${activeUser.nameEn} stored signature`}
              className="h-8 bg-white px-2 py-0.5 rounded border border-slate-200 object-contain"
            />
          </div>
        )}

        {placingMode && (
          <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
            {pickText(
              'ፊርማዎን ለማስቀመጥ ከታች በPDF ገጹ ላይ የፈለጉትን ቦታ ይጫኑ፤ ከዚያ "ፊርማውን አረጋግጥ" የሚለውን ይጫኑ።',
              'Click anywhere on the document canvas below to position your signature overlay, then click Apply Signature.',
              lang
            )}
          </div>
        )}

        {showSigPad && (
          <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {pickText('አዲስ የመገለጫ ፊርማ ይሳሉ', 'Draw & Store Profile Signature', lang)}
              </span>
              <button type="button" onClick={() => setShowSigPad(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <canvas
              ref={padCanvasRef}
              width={360}
              height={110}
              onPointerDown={startSigPadDraw}
              onPointerMove={moveSigPadDraw}
              onPointerUp={endSigPadDraw}
              onPointerLeave={endSigPadDraw}
              className="w-full h-28 bg-slate-50 border border-slate-200 rounded cursor-crosshair touch-none"
            />
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={clearPad}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300"
              >
                <Eraser className="w-3 h-3" /> {pickText('አጽዳ', 'Clear', lang)}
              </button>
              <button
                type="button"
                disabled={!hasDrawnStroke}
                onClick={saveDrawnSignature}
                className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-800 text-white font-semibold rounded disabled:opacity-40"
              >
                <Sparkles className="w-3 h-3" /> {pickText('በመገለጫ አስቀምጥ', 'Save to Profile', lang)}
              </button>
            </div>
          </div>
        )}
      </div>

      {actionError && (
        <div className="px-3 py-2 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Composer Card for Sticky Note / Text Comment / Text Box */}
      {composer && (
        <form
          onSubmit={handleSubmitComposer}
          className="p-3.5 bg-white dark:bg-slate-900 border border-emerald-700 rounded-lg shadow-sm space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
              <StickyNote className="w-3.5 h-3.5" />
              <span>
                {composer.type === 'sticky_note'
                  ? pickText('ተለጣፊ ማስታወሻ ጨምር', 'New Sticky Note', lang)
                  : composer.type === 'text_box'
                  ? pickText('የጽሑፍ ሳጥን ጨምር', 'New Text Box', lang)
                  : pickText('በተመረጠው ላይ አስተያየት', 'New Text Comment', lang)}
                {' · '}Page {composer.pageNumber}
              </span>
            </span>
            <button type="button" onClick={() => setComposer(null)} className="text-slate-400 hover:text-slate-700">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {composer.selectedText && (
            <div className="px-2.5 py-1.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded text-[11px] italic text-slate-700 dark:text-slate-300">
              "{composer.selectedText}"
            </div>
          )}

          {composer.type === 'sticky_note' && (
            <input
              type="text"
              value={composer.title}
              onChange={(e) => setComposer({ ...composer, title: e.target.value })}
              placeholder={pickText('የማስታወሻ ርዕስ...', 'Sticky note title...', lang)}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
            />
          )}

          <textarea
            rows={2}
            required
            value={composer.content}
            onChange={(e) => setComposer({ ...composer, content: e.target.value })}
            placeholder={pickText('አስተያየት ይጻፉ (@username በመጠቀም ተጠቃሚን ይጥቀሱ)...', 'Write note or comment (use @username to mention)...', lang)}
            className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded ethiopic-text"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-slate-500">@mention:</span>
              {users.slice(0, 4).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() =>
                    setComposer((c) =>
                      c ? { ...c, content: `${c.content}${c.content && !c.content.endsWith(' ') ? ' ' : ''}@${u.username} ` } : c
                    )
                  }
                  className="px-1.5 py-0.5 text-[10px] font-mono-tabular bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 rounded text-slate-700 dark:text-slate-300"
                >
                  @{u.username}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={composer.visibility}
                disabled={!canCommentShared}
                onChange={(e) =>
                  setComposer({ ...composer, visibility: e.target.value as AnnotationVisibility })
                }
                className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
              >
                {canCommentShared && <option value="shared">Shared</option>}
                <option value="private">Private (Only Me)</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1 bg-emerald-800 text-white font-semibold rounded hover:bg-emerald-900"
              >
                {pickText('አስቀምጥ', 'Post Note', lang)}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Zoomable Document Page Container */}
      <div className="overflow-x-auto pb-1">
        <div
          style={{ width: `${zoomPercent}%`, minWidth: '100%' }}
          className="transition-[width] duration-150"
        >
          <div
            ref={pageRef}
            onClick={handleCanvasClick}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onContextMenu={(e) => {
              e.preventDefault();
              const pt = getRelativePercent(e.clientX, e.clientY);
              setViewerMenu({ x: e.clientX, y: e.clientY, xPct: pt.x, yPct: pt.y });
            }}
            className={`relative bg-white text-slate-900 border rounded-lg p-6 min-h-[440px] flex flex-col justify-between shadow-sm ${
              placingMode || activeTool === 'drawing' || activeTool === 'shape'
                ? 'border-emerald-700 ring-2 ring-emerald-700/20 cursor-crosshair select-none'
                : activeTool !== 'cursor'
                ? 'border-emerald-700 cursor-copy'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            {/* Dynamic / Bilingual Enterprise Watermark Layer */}
            <WatermarkOverlay
              watermark={settings.watermark}
              doc={doc}
              user={activeUser}
              settings={settings}
              lang={lang}
              surface="preview"
              pageNumber={currentPage}
            />

            {/* Page Content */}
            {currentPage === 1 ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-[10px] font-semibold tracking-wider text-emerald-800 uppercase">
                      {isPdf ? 'PDF · Controlled Ministerial Record' : 'Controlled Record Preview'} · {doc.classification}
                    </div>
                    <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                      {doc.refNumber} · {doc.version} · {doc.folderPath || '/Executive Directives'}
                    </div>
                    <h4 className="mt-1 text-sm font-display font-bold text-slate-900 ethiopic-text">
                      {pickText(doc.titleAm, doc.titleEn, lang)}
                    </h4>
                  </div>

                  {qrThumbUrl && settings.repository.enableQrTracking && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenQrModal();
                      }}
                      title="View Physical Document QR Label"
                      className="shrink-0 p-1.5 border border-slate-200 rounded bg-white hover:border-emerald-700 flex flex-col items-center"
                    >
                      <img src={qrThumbUrl} alt={`QR ${doc.refNumber}`} className="w-14 h-14" />
                      <span className="text-[9px] font-mono-tabular text-slate-500 mt-0.5 flex items-center gap-0.5">
                        <QrCode className="w-2.5 h-2.5" /> {doc.refNumber}
                      </span>
                    </button>
                  )}
                </div>

                <div className="space-y-3 text-xs leading-relaxed">
                  {(lang === 'am' || lang === 'bilingual') && (
                    <p
                      onMouseUp={() => handleParagraphMouseUp('am', doc.bodyAm || doc.summaryAm)}
                      className="text-slate-800 ethiopic-text whitespace-pre-wrap select-text"
                    >
                      {renderAnnotatedText(doc.bodyAm || doc.summaryAm, 'am')}
                    </p>
                  )}
                  {(lang === 'en' || lang === 'bilingual') && (
                    <p
                      onMouseUp={() => handleParagraphMouseUp('en', doc.bodyEn || doc.summaryEn)}
                      className="text-slate-700 whitespace-pre-wrap border-t border-slate-100 pt-2.5 select-text"
                    >
                      {renderAnnotatedText(doc.bodyEn || doc.summaryEn, 'en')}
                    </p>
                  )}
                  {doc.ocrExtractedText && (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] space-y-1">
                      <div className="font-semibold text-emerald-800">
                        OCR Indexed Text ({doc.ocrLanguage || 'Bilingual'})
                      </div>
                      <p
                        onMouseUp={() => handleParagraphMouseUp('en', doc.ocrExtractedText || '')}
                        className="text-slate-700 whitespace-pre-wrap ethiopic-text select-text"
                      >
                        {doc.ocrExtractedText}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                      Controlled Annex & Custody Ledger · Page 2
                    </div>
                    <h4 className="text-sm font-display font-bold text-slate-900 ethiopic-text">
                      {doc.refNumber} · {pickText(doc.titleAm, doc.titleEn, lang)}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono-tabular text-slate-500">{doc.classification}</span>
                </div>

                <div className="space-y-2.5 text-xs text-slate-700">
                  <p
                    onMouseUp={() => handleParagraphMouseUp('en', doc.summaryEn)}
                    className="whitespace-pre-wrap select-text"
                  >
                    {renderAnnotatedText(
                      `Summary Annex: ${doc.summaryEn}\nRetention Policy: ${doc.retentionYears} Years (${doc.legalHold ? 'Legal Hold Active' : 'Standard Schedule'})`,
                      'en'
                    )}
                  </p>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1">
                    <div className="font-semibold text-slate-800">Physical Vault & Signature Attestation</div>
                    <div>
                      Custodian: {doc.physicalCustody?.custodianEn || doc.ownerNameEn} ({doc.physicalCustody?.status || 'Digital Master'})
                    </div>
                    <div>
                      Location: {doc.physicalCustody?.locationEn || doc.departmentEn}
                    </div>
                    <div>
                      Authorized Signatories Recorded: {signatures.length}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Strip */}
            <div className="mt-10 pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] font-mono-tabular text-slate-500">
              <span>{pickText(doc.departmentAm, doc.departmentEn, lang)}</span>
              <span>Page {currentPage} of {totalPages} · {doc.trackingCode || doc.refNumber}</span>
            </div>

            {/* SVG Freehand Drawing & Shapes Layer */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
            >
              <defs>
                <marker id="dms-arrow" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
                  <path d="M0,0 L4,2 L0,4 Z" fill="#047857" />
                </marker>
              </defs>

              {pageAnnotations
                .filter((a) => a.type === 'drawing' && a.strokePoints && a.strokePoints.length > 1)
                .map((ann) => (
                  <polyline
                    key={ann.id}
                    fill="none"
                    stroke={ann.color === '#FEF08A' ? '#047857' : ann.color}
                    strokeWidth="0.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={ann.status === 'Resolved' ? 0.35 : 0.9}
                    points={ann.strokePoints!.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                ))}

              {liveStroke && liveStroke.length > 1 && (
                <polyline
                  fill="none"
                  stroke={activeColor === '#FEF08A' ? '#047857' : activeColor}
                  strokeWidth="0.6"
                  strokeLinecap="round"
                  points={liveStroke.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              )}

              {pageAnnotations
                .filter((a) => a.type === 'shape')
                .map((ann) => {
                  const strokeCol = ann.color === '#FEF08A' ? '#047857' : ann.color;
                  if (ann.shapeType === 'arrow') {
                    return (
                      <line
                        key={ann.id}
                        x1={ann.posXPercent}
                        y1={ann.posYPercent}
                        x2={ann.endXPercent ?? ann.posXPercent + 12}
                        y2={ann.endYPercent ?? ann.posYPercent + 10}
                        stroke={strokeCol}
                        strokeWidth="0.7"
                        markerEnd="url(#dms-arrow)"
                        opacity={ann.status === 'Resolved' ? 0.35 : 0.9}
                      />
                    );
                  }
                  if (ann.shapeType === 'circle') {
                    const rx = (ann.widthPercent ?? 14) / 2;
                    const ry = (ann.heightPercent ?? 10) / 2;
                    return (
                      <ellipse
                        key={ann.id}
                        cx={ann.posXPercent + rx}
                        cy={ann.posYPercent + ry}
                        rx={rx}
                        ry={ry}
                        fill="none"
                        stroke={strokeCol}
                        strokeWidth="0.6"
                        opacity={ann.status === 'Resolved' ? 0.35 : 0.9}
                      />
                    );
                  }
                  return (
                    <rect
                      key={ann.id}
                      x={ann.posXPercent}
                      y={ann.posYPercent}
                      width={ann.widthPercent ?? 18}
                      height={ann.heightPercent ?? 10}
                      fill={ann.color}
                      fillOpacity="0.16"
                      stroke={strokeCol}
                      strokeWidth="0.6"
                      opacity={ann.status === 'Resolved' ? 0.35 : 0.9}
                    />
                  );
                })}

              {liveShape && (
                shapeType === 'arrow' ? (
                  <line
                    x1={liveShape.x1}
                    y1={liveShape.y1}
                    x2={liveShape.x2}
                    y2={liveShape.y2}
                    stroke="#047857"
                    strokeWidth="0.7"
                    markerEnd="url(#dms-arrow)"
                  />
                ) : shapeType === 'circle' ? (
                  <ellipse
                    cx={Math.min(liveShape.x1, liveShape.x2) + Math.abs(liveShape.x2 - liveShape.x1) / 2}
                    cy={Math.min(liveShape.y1, liveShape.y2) + Math.abs(liveShape.y2 - liveShape.y1) / 2}
                    rx={Math.abs(liveShape.x2 - liveShape.x1) / 2}
                    ry={Math.abs(liveShape.y2 - liveShape.y1) / 2}
                    fill="none"
                    stroke="#047857"
                    strokeWidth="0.6"
                  />
                ) : (
                  <rect
                    x={Math.min(liveShape.x1, liveShape.x2)}
                    y={Math.min(liveShape.y1, liveShape.y2)}
                    width={Math.abs(liveShape.x2 - liveShape.x1)}
                    height={Math.abs(liveShape.y2 - liveShape.y1)}
                    fill={activeColor}
                    fillOpacity="0.2"
                    stroke="#047857"
                    strokeWidth="0.6"
                  />
                )
              )}
            </svg>

            {/* Text Box Overlays */}
            {pageAnnotations
              .filter((a) => a.type === 'text_box')
              .map((ann) => (
                <button
                  key={ann.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedAnnId(ann.id);
                  }}
                  style={{
                    left: `${ann.posXPercent}%`,
                    top: `${ann.posYPercent}%`,
                    borderColor: ann.color === '#FEF08A' ? '#047857' : ann.color,
                  }}
                  className={`absolute z-20 max-w-[180px] px-2 py-1 rounded border bg-white/95 text-left text-[11px] shadow-sm ${
                    selectedAnnId === ann.id ? 'ring-2 ring-emerald-700' : ''
                  } ${ann.status === 'Resolved' ? 'opacity-50' : ''}`}
                >
                  <div className="text-[9px] font-semibold text-slate-500 flex items-center gap-1">
                    {ann.visibility === 'private' && <Lock className="w-2.5 h-2.5" />}
                    <span>{ann.authorNameEn.split(' ')[0]}</span>
                  </div>
                  <div className="text-slate-900 ethiopic-text leading-snug">{ann.content}</div>
                </button>
              ))}

            {/* Draggable Sticky Note Overlays */}
            {pageAnnotations
              .filter((a) => a.type === 'sticky_note')
              .map((note) => {
                const posX = draggingNote?.id === note.id ? draggingNote.x : note.posXPercent;
                const posY = draggingNote?.id === note.id ? draggingNote.y : note.posYPercent;
                const editable = canModifyAnnotation(note, activeUser, docPermission);
                return (
                  <div
                    key={note.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedAnnId(note.id);
                    }}
                    onPointerDown={(e) => {
                      if (!editable) return;
                      e.stopPropagation();
                      setDraggingNote({ id: note.id, x: posX, y: posY });
                    }}
                    style={{
                      left: `${posX}%`,
                      top: `${posY}%`,
                      backgroundColor: note.color || '#FEF08A',
                    }}
                    className={`absolute z-20 w-40 rounded border shadow-md p-2 text-left text-[10px] text-slate-900 transition-shadow ${
                      editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                    } ${
                      selectedAnnId === note.id
                        ? 'border-emerald-800 ring-2 ring-emerald-700/40'
                        : 'border-slate-400/60'
                    } ${note.status === 'Resolved' ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 font-semibold border-b border-black/10 pb-1 mb-1">
                      <span className="truncate">{note.title || 'Sticky Note'}</span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        {note.visibility === 'private' && <Lock className="w-2.5 h-2.5" />}
                        {note.status === 'Resolved' && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-800" />}
                      </span>
                    </div>
                    <p className="line-clamp-3 leading-snug ethiopic-text">{note.content}</p>
                    <div className="mt-1 flex items-center justify-between text-[9px] text-slate-700">
                      <span className="truncate">{note.authorNameEn.split(' ')[0]}</span>
                      {note.replies.length > 0 && (
                        <span className="font-mono-tabular">{note.replies.length} replies</span>
                      )}
                    </div>
                  </div>
                );
              })}

            {/* Visual Signature Overlays */}
            {pageSignatures.map((sig) => (
              <button
                key={sig.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedSig(sig);
                }}
                style={{
                  left: `${sig.posXPercent}%`,
                  top: `${sig.posYPercent}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute z-20 w-44 p-2 rounded border text-left bg-white/95 backdrop-blur-sm transition-shadow hover:shadow-md ${
                  selectedSig?.id === sig.id
                    ? 'border-emerald-700 ring-2 ring-emerald-700/25'
                    : 'border-emerald-800/40'
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-mono-tabular text-emerald-800 font-semibold">
                  <span className="inline-flex items-center gap-0.5">
                    <ShieldCheck className="w-2.5 h-2.5" /> DIGITALLY SIGNED
                  </span>
                  <span>{sig.versionNumber}</span>
                </div>
                <img
                  src={sig.signatureDataUrl}
                  alt={`${sig.signerNameEn} signature`}
                  className="h-9 w-full object-contain my-0.5 pointer-events-none"
                />
                <div className="text-[10px] font-semibold text-slate-900 truncate ethiopic-text">
                  {pickText(sig.signerNameAm, sig.signerNameEn, lang)}
                </div>
                <div className="text-[9px] text-slate-500 truncate ethiopic-text">
                  {pickText(sig.signerTitleAm, sig.signerTitleEn, lang)}
                </div>
              </button>
            ))}

            {/* Draft Floating Signature Preview */}
            {placingMode && activeUser.storedSignatureDataUrl && (
              <div
                style={{
                  left: `${draftPos.x}%`,
                  top: `${draftPos.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="absolute z-30 w-44 p-2 rounded border-2 border-dashed border-emerald-700 bg-emerald-50/90 pointer-events-none"
              >
                <div className="text-[9px] font-mono-tabular font-bold text-emerald-800">
                  NEW SIGNATURE PREVIEW
                </div>
                <img
                  src={activeUser.storedSignatureDataUrl}
                  alt="Draft signature preview"
                  className="h-9 w-full object-contain my-0.5"
                />
                <div className="text-[10px] font-semibold text-slate-900 truncate ethiopic-text">
                  {pickText(activeUser.nameAm, activeUser.nameEn, lang)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Selected Signature Verification Details Strip */}
      {selectedSig && (
        <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{pickText(selectedSig.signerNameAm, selectedSig.signerNameEn, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{pickText(selectedSig.signerTitleAm, selectedSig.signerTitleEn, lang)}</span>
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
              {selectedSig.verificationHash} ·{' '}
              <DualDateDisplay iso={selectedSig.signedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
            </div>
          </div>
          <button type="button" onClick={() => setSelectedSig(null)} className="text-slate-500 hover:text-slate-800">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Comments, Sticky Notes & Threaded Discussions Panel */}
      <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <MessageSquare className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
            <span>{pickText('ማስታወሻዎች እና ውይይቶች', 'Annotations & Threaded Discussions', lang)}</span>
            <span className="font-mono-tabular text-slate-500">({allAnnotations.length})</span>
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            {(['all', 'open', 'resolved', 'private'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setThreadFilter(tab)}
                className={`px-2 py-0.5 rounded capitalize ${
                  threadFilter === tab
                    ? 'bg-emerald-800 text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredThreadAnnotations.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-500">
            {pickText('ምንም ማስታወሻ የለም። የማስታወሻ ሁነታን ያብሩ ወይም ቀኝ-ጠቅ ያድርጉ።', 'No annotations yet. Enable Annotate mode, select text, or right-click inside the document.', lang)}
          </div>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {filteredThreadAnnotations.map((ann) => {
              const editable = canModifyAnnotation(ann, activeUser, docPermission);
              const canReply = ann.visibility === 'private' ? ann.authorId === activeUser.id : canCommentShared;
              const isSelected = selectedAnnId === ann.id;
              const isEditing = editingAnnId === ann.id;

              return (
                <div
                  key={ann.id}
                  onClick={() => {
                    setSelectedAnnId(ann.id);
                    setCurrentPage(ann.pageNumber);
                  }}
                  className={`p-3 rounded-md border bg-white dark:bg-slate-900 text-xs space-y-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-emerald-700 ring-1 ring-emerald-700/30'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          style={{ backgroundColor: ann.color }}
                          className="inline-block w-2.5 h-2.5 rounded-sm border border-slate-400/50 shrink-0"
                        />
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {ann.title || ann.type.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono-tabular text-slate-500">P.{ann.pageNumber}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={ann.status === 'Resolved' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                          {ann.status}
                        </span>
                        {ann.visibility === 'private' && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-0.5 text-slate-500">
                              <Lock className="w-2.5 h-2.5" /> Private
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {pickText(ann.authorNameAm, ann.authorNameEn, lang)} ·{' '}
                        <DualDateDisplay iso={ann.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                      </div>
                    </div>

                    {editable && (
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          title="Edit annotation"
                          onClick={() => {
                            setEditingAnnId(ann.id);
                            setEditingTitle(ann.title || '');
                            setEditingContent(ann.content);
                          }}
                          className="p-1 text-slate-400 hover:text-emerald-800 rounded"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title={ann.status === 'Open' ? 'Resolve' : 'Reopen'}
                          onClick={() =>
                            void onUpdateAnnotation(doc.id, ann.id, {
                              status: ann.status === 'Open' ? 'Resolved' : 'Open',
                            })
                          }
                          className="p-1 text-slate-400 hover:text-emerald-800 rounded"
                        >
                          {ann.status === 'Open' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          title="Delete annotation"
                          onClick={() => void onDeleteAnnotation(doc.id, ann.id)}
                          className="p-1 text-slate-400 hover:text-red-700 rounded"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {ann.selectedText && (
                    <div className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[11px] italic text-slate-600 dark:text-slate-300">
                      "{ann.selectedText}"
                    </div>
                  )}

                  {isEditing ? (
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await onUpdateAnnotation(doc.id, ann.id, {
                          title: editingTitle || undefined,
                          content: editingContent,
                        });
                        setEditingAnnId(null);
                      }}
                      className="space-y-1.5"
                    >
                      {ann.type === 'sticky_note' && (
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          placeholder="Title"
                          className="w-full px-2 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded"
                        />
                      )}
                      <textarea
                        rows={2}
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        className="w-full px-2 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setEditingAnnId(null)} className="px-2 py-0.5 border border-slate-200 dark:border-slate-700 rounded">
                          Cancel
                        </button>
                        <button type="submit" className="px-2.5 py-0.5 bg-emerald-800 text-white rounded font-semibold">
                          Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-slate-800 dark:text-slate-200 ethiopic-text whitespace-pre-wrap">
                      {ann.content}
                    </p>
                  )}

                  {/* Threaded Replies */}
                  {ann.replies.length > 0 && (
                    <div className="pl-3 border-l border-slate-200 dark:border-slate-700 space-y-1.5">
                      {ann.replies.map((rep) => (
                        <div key={rep.id} className="text-[11px] space-y-0.5">
                          <div className="font-semibold text-slate-700 dark:text-slate-300">
                            {pickText(rep.authorNameAm, rep.authorNameEn, lang)}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 ethiopic-text">{rep.text}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {canReply && (
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const text = (replyDrafts[ann.id] || '').trim();
                        if (!text) return;
                        try {
                          await onReplyAnnotation(doc.id, ann.id, text);
                          setReplyDrafts((prev) => ({ ...prev, [ann.id]: '' }));
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to post reply');
                        }
                      }}
                      className="flex items-center gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        value={replyDrafts[ann.id] || ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [ann.id]: e.target.value }))}
                        placeholder={pickText('መልስ ይጻፉ (@username)...', 'Reply to thread (@username)...', lang)}
                        className="flex-1 px-2.5 py-1 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900"
                      >
                        <Reply className="w-3 h-3" />
                        <span>{pickText('መልስ', 'Reply', lang)}</span>
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Viewer Right-Click Context Menu */}
      {viewerMenu && (
        <DriveContextMenu
          x={viewerMenu.x}
          y={viewerMenu.y}
          items={viewerMenuItems}
          onClose={() => setViewerMenu(null)}
        />
      )}
    </div>
  );
};
