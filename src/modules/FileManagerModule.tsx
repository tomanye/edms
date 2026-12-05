import React, { useMemo, useState } from 'react';
import {
  HardDrive,
  CloudOff,
  Cloud,
  Upload,
  FolderPlus,
  Folder,
  FileText,
  Star,
  MoreVertical,
  CornerUpRight,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CONTEXT_ICONS, DriveContextMenu, type ContextMenuItem } from '../components/DriveContextMenu';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { amharicIncludes } from '../lib/amharic';
import { pickText } from '../lib/i18n';
import type { DmsState, FileNode, LanguageMode, RolePermissionMatrix } from '../types/dms';

interface FileManagerModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onUploadFile: (payload: Partial<FileNode>) => Promise<void>;
  onUpdateFile: (
    id: string,
    patch: {
      offlineSynced?: boolean;
      starred?: boolean;
      nameEn?: string;
      nameAm?: string;
      folderPath?: string;
    }
  ) => Promise<void>;
  onCopyFile: (id: string, folderPath?: string) => Promise<void>;
  onShortcutFile: (id: string, folderPath?: string) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
}

export const FileManagerModule: React.FC<FileManagerModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onUploadFile,
  onUpdateFile,
  onCopyFile,
  onShortcutFile,
  onDeleteFile,
}) => {
  const [newFileName, setNewFileName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; file: FileNode } | null>(null);
  const [modalAction, setModalAction] = useState<{
    type: 'rename' | 'move';
    file: FileNode;
  } | null>(null);
  const [inputVal, setInputVal] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileNode | null>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);

  const storageConf = state.settings.storage;
  const canEdit = rolePerms.moduleMatrix.documentManagement.edit || rolePerms.roleId === 'super_admin';
  const canDelete = rolePerms.moduleMatrix.documentManagement.delete || rolePerms.roleId === 'super_admin';

  const files = useMemo(() => {
    return state.files
      .filter((f) => {
        if (subItem === 'my_drive') return f.drive === 'My Drive';
        if (subItem === 'shared_drives') return f.drive === 'Shared Drives';
        if (subItem === 'computers') return f.drive === 'Computers';
        if (subItem === 'sop_repo') return f.drive === 'SOP Repository';
        if (subItem === 'offline') return f.offlineSynced;
        return true;
      })
      .filter(
        (f) =>
          amharicIncludes(f.nameAm, searchQuery) ||
          amharicIncludes(f.nameEn, searchQuery) ||
          amharicIncludes(f.folderPath, searchQuery)
      );
  }, [state.files, subItem, searchQuery]);

  const totalBytes = state.files.reduce((sum, f) => sum + f.sizeBytes, 0);
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);

  const buildFileContextItems = (file: FileNode): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [
      {
        id: 'offline',
        label: file.offlineSynced
          ? pickText('ከመስመር ውጭ ማመሳሰል አቋርጥ', 'Remove Offline Sync', lang)
          : pickText('ከመስመር ውጭ አመሳስል', 'Pin for Offline Access', lang),
        icon: CONTEXT_ICONS.Download,
        onSelect: () => void onUpdateFile(file.id, { offlineSynced: !file.offlineSynced }),
      },
      {
        id: 'star',
        label: file.starred
          ? pickText('ከተወዳጆች አስወግድ', 'Remove from Favorites', lang)
          : pickText('ወደ ተወዳጆች ጨምር', 'Add to Favorites', lang),
        icon: CONTEXT_ICONS.Star,
        onSelect: () => void onUpdateFile(file.id, { starred: !file.starred }),
      },
    ];

    if (canEdit) {
      items.push(
        {
          id: 'rename',
          label: pickText('ስም ቀይር', 'Rename', lang),
          icon: CONTEXT_ICONS.Pencil,
          dividerBefore: true,
          onSelect: () => {
            setInputVal(file.nameEn);
            setModalAction({ type: 'rename', file });
          },
        },
        {
          id: 'move',
          label: pickText('ወደ አቃፊ አዛውር', 'Move To', lang),
          icon: CONTEXT_ICONS.FolderInput,
          onSelect: () => {
            setInputVal(file.folderPath);
            setModalAction({ type: 'move', file });
          },
        }
      );
    }

    items.push(
      {
        id: 'copy',
        label: pickText('ቅጂ ፍጠር', 'Copy To', lang),
        icon: CONTEXT_ICONS.Copy,
        dividerBefore: !canEdit,
        onSelect: () => void onCopyFile(file.id),
      },
      {
        id: 'shortcut',
        label: pickText('አቋራጭ ጨምር', 'Add Shortcut', lang),
        icon: CONTEXT_ICONS.CornerUpRight,
        onSelect: () => void onShortcutFile(file.id, '/Shortcuts'),
      }
    );

    if (canDelete) {
      items.push({
        id: 'delete',
        label: pickText('ሰርዝ', 'Delete / Remove', lang),
        icon: CONTEXT_ICONS.Trash2,
        danger: true,
        dividerBefore: true,
        onSelect: () => setDeleteTarget(file),
      });
    }

    return items;
  };

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      {/* Storage, Folder & Upload Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HardDrive className="w-5 h-5 text-emerald-800 dark:text-emerald-400" />
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {storageConf.providerName}
              </div>
              <div className="text-xs font-mono-tabular text-slate-500">
                {totalMb} MB / {storageConf.quotaGb} GB {pickText('ጥቅም ላይ የዋለ', 'used', lang)} · Max {storageConf.maxFileSizeMb} MB · {storageConf.allowedExtensions.join(', ')}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                setUploadError(null);
                try {
                  await onUploadFile({
                    nameEn: newFolderName.trim(),
                    nameAm: newFolderName.trim(),
                    drive: subItem === 'shared_drives' ? 'Shared Drives' : 'My Drive',
                    folderPath: `/${newFolderName.trim()}`,
                    sizeBytes: 0,
                    isFolder: true,
                    mimeType: 'inode/directory',
                    offlineSynced: false,
                  });
                  setNewFolderName('');
                } catch (err) {
                  setUploadError(err instanceof Error ? err.message : 'Unable to create folder');
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={pickText('አዲስ አቃፊ...', 'New folder name', lang)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-400" />
                <span>{pickText('አቃፊ', 'New Folder', lang)}</span>
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newFileName.trim()) return;
                setUploadError(null);
                try {
                  await onUploadFile({
                    nameEn: newFileName,
                    nameAm: newFileName,
                    drive: subItem === 'shared_drives' ? 'Shared Drives' : 'My Drive',
                    offlineSynced: storageConf.enableOfflineSync,
                  });
                  setNewFileName('');
                } catch (err) {
                  setUploadError(err instanceof Error ? err.message : 'Upload rejected by storage policy');
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder={pickText('የፋይል ስም (ለምሳሌ፡ መመሪያ.pdf)', 'File name (e.g. Directive.pdf)', lang)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{pickText('ጫን', 'Upload', lang)}</span>
              </button>
            </form>
          </div>
        </div>

        {uploadError && (
          <div className="px-3 py-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
            <span>{uploadError}</span>
            <button type="button" onClick={() => setUploadError(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* File & Folder Table with Right-Click Context Menu */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
              <th className="py-2.5 px-4">{pickText('የፋይል/አቃፊ ስም እና መንገድ', 'File / Folder & Path', lang)}</th>
              <th className="py-2.5 px-3">{pickText('ድራይቭ', 'Drive', lang)}</th>
              <th className="py-2.5 px-3">{pickText('መጠን', 'Size', lang)}</th>
              <th className="py-2.5 px-3">{pickText('የተሻሻለበት ቀን', 'Modified', lang)}</th>
              <th className="py-2.5 px-4 text-right">{pickText('እርምጃ', 'Actions', lang)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {files.map((f) => (
              <tr
                key={f.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({ x: e.clientX, y: e.clientY, file: f });
                }}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-context-menu"
              >
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                    {f.isFolder ? (
                      <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : f.shortcutToId ? (
                      <CornerUpRight className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>{pickText(f.nameAm, f.nameEn, lang)}</span>
                    {f.starred && <Star className="w-3 h-3 text-amber-500 shrink-0" fill="currentColor" />}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 pl-6">{f.folderPath}</div>
                </td>
                <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{f.drive}</td>
                <td className="py-3 px-3 font-mono-tabular text-slate-600 dark:text-slate-300">
                  {f.isFolder ? 'Folder' : `${(f.sizeBytes / 1024).toFixed(0)} KB`}
                </td>
                <td className="py-3 px-3">
                  <DualDateDisplay iso={f.updatedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                </td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onUpdateFile(f.id, { offlineSynced: !f.offlineSynced })}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors ${
                        f.offlineSynced
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {f.offlineSynced ? <Cloud className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
                      <span>{f.offlineSynced ? pickText('ተመሳስሏል', 'Synced', lang) : pickText('አመሳስል', 'Pin Offline', lang)}</span>
                    </button>

                    <button
                      type="button"
                      aria-label="File context menu"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setContextMenu({ x: rect.left - 190, y: rect.bottom + 4, file: f });
                      }}
                      className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {contextMenu && (
        <DriveContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildFileContextItems(contextMenu.file)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {modalAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!inputVal.trim()) return;
              if (modalAction.type === 'rename') {
                await onUpdateFile(modalAction.file.id, { nameEn: inputVal.trim(), nameAm: inputVal.trim() });
              } else {
                await onUpdateFile(modalAction.file.id, { folderPath: inputVal.trim() });
              }
              setModalAction(null);
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4 text-xs"
          >
            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              {modalAction.type === 'rename'
                ? pickText('ስም ቀይር', 'Rename File / Folder', lang)
                : pickText('ወደ አቃፊ አዛውር', 'Move To Folder Path', lang)}
            </div>
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalAction(null)} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-md">
                {pickText('ተወው', 'Cancel', lang)}
              </button>
              <button type="submit" className="px-4 py-1.5 bg-emerald-800 text-white font-semibold rounded-md">
                {pickText('አስቀምጥ', 'Apply', lang)}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        lang={lang}
        titleEn="Delete File or Folder"
        titleAm="ፋይል ወይም አቃፊ ሰርዝ"
        messageEn={`Permanently remove "${deleteTarget?.nameEn || ''}" from ${deleteTarget?.drive || 'storage'}?`}
        messageAm={`"${deleteTarget?.nameAm || ''}"ን ከ${deleteTarget?.drive || 'ማከማቻ'} በቋሚነት ማስወገድ ይፈልጋሉ?`}
        confirmLabelEn="Delete"
        confirmLabelAm="ሰርዝ"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await onDeleteFile(deleteTarget.id);
            setFeedback({ type: 'success', text: pickText('ፋይሉ ተሰርዟል።', 'Item deleted from File Manager.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete item.' });
            throw err;
          }
        }}
      />
    </div>
  );
};
