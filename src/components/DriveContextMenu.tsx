import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  UserPlus,
  Link2,
  Download,
  Pencil,
  FolderInput,
  Copy,
  CornerUpRight,
  Star,
  ShieldCheck,
  History,
  Info,
  Activity,
  Trash2,
  RotateCcw,
} from 'lucide-react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

interface DriveContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const DriveContextMenu: React.FC<DriveContextMenuProps> = ({
  x,
  y,
  items,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const clampedLeft = Math.min(x, Math.max(12, window.innerWidth - 252));
  const estimatedHeight = items.length * 34 + 24;
  const clampedTop = Math.min(y, Math.max(12, window.innerHeight - Math.min(estimatedHeight, 440)));

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = items[focusedIndex];
        if (item && !item.disabled) {
          item.onSelect();
          onClose();
        }
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [items, focusedIndex, onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Document actions"
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      className="fixed z-50 w-60 max-h-[82vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl py-1.5 text-xs select-none"
    >
      {items.map((item, idx) => {
        const Icon = item.icon;
        return (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            )}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onMouseEnter={() => setFocusedIndex(idx)}
              onClick={() => {
                if (item.disabled) return;
                item.onSelect();
                onClose();
              }}
              className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left transition-colors ${
                item.disabled
                  ? 'opacity-40 cursor-not-allowed text-slate-400'
                  : item.danger
                  ? 'text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                  : focusedIndex === idx
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const CONTEXT_ICONS = {
  Eye,
  UserPlus,
  Link2,
  Download,
  Pencil,
  FolderInput,
  Copy,
  CornerUpRight,
  Star,
  ShieldCheck,
  History,
  Info,
  Activity,
  Trash2,
  RotateCcw,
};
