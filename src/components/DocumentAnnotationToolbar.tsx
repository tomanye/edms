import React from 'react';
import {
  MousePointer,
  StickyNote,
  MessageSquarePlus,
  Highlighter,
  Underline,
  Strikethrough,
  Pencil,
  Type,
  Square,
  Circle,
  ArrowUpRight,
  Lock,
  Users,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { pickText } from '../lib/i18n';
import type {
  AnnotationShapeType,
  AnnotationToolType,
  AnnotationVisibility,
  LanguageMode,
} from '../types/dms';

export type ActiveCanvasTool = 'cursor' | AnnotationToolType;

export const ANNOTATION_COLORS = [
  { hex: '#FEF08A', label: 'Amber' },
  { hex: '#BBF7D0', label: 'Emerald' },
  { hex: '#BAE6FD', label: 'Sky' },
  { hex: '#FECDD3', label: 'Rose' },
  { hex: '#E9D5FF', label: 'Violet' },
];

interface DocumentAnnotationToolbarProps {
  activeTool: ActiveCanvasTool;
  onSelectTool: (tool: ActiveCanvasTool) => void;
  shapeType: AnnotationShapeType;
  onChangeShapeType: (shape: AnnotationShapeType) => void;
  color: string;
  onChangeColor: (hex: string) => void;
  visibility: AnnotationVisibility;
  onChangeVisibility: (vis: AnnotationVisibility) => void;
  canCommentShared: boolean;
  zoomPercent: number;
  onChangeZoom: (zoom: number) => void;
  currentPage: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  lang: LanguageMode;
}

export const DocumentAnnotationToolbar: React.FC<DocumentAnnotationToolbarProps> = ({
  activeTool,
  onSelectTool,
  shapeType,
  onChangeShapeType,
  color,
  onChangeColor,
  visibility,
  onChangeVisibility,
  canCommentShared,
  zoomPercent,
  onChangeZoom,
  currentPage,
  totalPages,
  onChangePage,
  lang,
}) => {
  const tools: {
    id: ActiveCanvasTool;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'cursor', label: pickText('መምረጫ', 'Select', lang), icon: MousePointer },
    { id: 'sticky_note', label: pickText('ማስታወሻ', 'Sticky Note', lang), icon: StickyNote },
    { id: 'text_comment', label: pickText('አስተያየት', 'Comment', lang), icon: MessageSquarePlus },
    { id: 'highlight', label: pickText('አድምቅ', 'Highlight', lang), icon: Highlighter },
    { id: 'underline', label: pickText('አስምር', 'Underline', lang), icon: Underline },
    { id: 'strikethrough', label: pickText('ሰርዝ', 'Strikethrough', lang), icon: Strikethrough },
    { id: 'drawing', label: pickText('ስዕል', 'Draw', lang), icon: Pencil },
    { id: 'text_box', label: pickText('ጽሑፍ ሳጥን', 'Text Box', lang), icon: Type },
    { id: 'shape', label: pickText('ቅርጽ', 'Shape', lang), icon: Square },
  ];

  return (
    <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm space-y-2">
      {/* Primary Tool Buttons */}
      <div className="flex flex-wrap items-center gap-1">
        {tools.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={tool.label}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{tool.label}</span>
            </button>
          );
        })}

        {/* Shape Variant Selector */}
        {activeTool === 'shape' && (
          <div className="inline-flex items-center gap-0.5 pl-1 ml-1 border-l border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => onChangeShapeType('arrow')}
              title="Arrow"
              className={`p-1 rounded ${shapeType === 'arrow' ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeShapeType('rectangle')}
              title="Rectangle"
              className={`p-1 rounded ${shapeType === 'rectangle' ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              <Square className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeShapeType('circle')}
              title="Circle"
              className={`p-1 rounded ${shapeType === 'circle' ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              <Circle className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Color Swatches, Visibility, Zoom, Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Annotation color">
            {ANNOTATION_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() => onChangeColor(c.hex)}
                style={{ backgroundColor: c.hex }}
                className={`w-4 h-4 rounded border transition-transform ${
                  color === c.hex
                    ? 'border-slate-900 dark:border-white scale-110 ring-1 ring-emerald-700'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              />
            ))}
          </div>

          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>

          <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
            <button
              type="button"
              disabled={!canCommentShared}
              onClick={() => onChangeVisibility('shared')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 whitespace-nowrap ${
                visibility === 'shared' && canCommentShared
                  ? 'bg-emerald-800 text-white font-semibold'
                  : 'text-slate-600 dark:text-slate-300 disabled:opacity-40'
              }`}
              title={
                canCommentShared
                  ? 'Visible to all shared document collaborators'
                  : 'Commenter or higher role needed for shared annotations'
              }
            >
              <Users className="w-3 h-3" />
              <span>{pickText('የጋራ', 'Shared', lang)}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeVisibility('private')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 whitespace-nowrap ${
                visibility === 'private' || !canCommentShared
                  ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 font-semibold'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Visible only to you"
            >
              <Lock className="w-3 h-3" />
              <span>{pickText('የግል', 'Private', lang)}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => onChangeZoom(Math.max(75, zoomPercent - 25))}
              disabled={zoomPercent <= 75}
              className="text-slate-600 dark:text-slate-300 disabled:opacity-30"
              title="Zoom Out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="font-mono-tabular w-9 text-center text-slate-700 dark:text-slate-200">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => onChangeZoom(Math.min(150, zoomPercent + 25))}
              disabled={zoomPercent >= 150}
              className="text-slate-600 dark:text-slate-300 disabled:opacity-30"
              title="Zoom In"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <div className="inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => onChangePage(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              className="text-slate-600 dark:text-slate-300 disabled:opacity-30"
              title="Previous Page"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span className="font-mono-tabular text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {currentPage}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => onChangePage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages}
              className="text-slate-600 dark:text-slate-300 disabled:opacity-30"
              title="Next Page"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
