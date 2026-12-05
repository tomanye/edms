import React, { useMemo, useState } from 'react';
import {
  Send,
  CheckCircle2,
  FileCheck2,
  Truck,
  ShieldCheck,
  Download,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { AmharicTextInput } from '../components/AmharicTextInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay, SlaIndicator } from '../components/DualDateDisplay';
import { EthiopianDatePicker } from '../components/EthiopianDatePicker';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import { amharicIncludes } from '../lib/amharic';
import { downloadWordDocument } from '../lib/exporters';
import { pickText } from '../lib/i18n';
import type {
  CorrespondenceDirection,
  CorrespondenceItem,
  CorrespondenceStage,
  DeliveryChannel,
  DmsState,
  LanguageMode,
  RolePermissionMatrix,
} from '../types/dms';

interface CorrespondenceModuleProps {
  state: DmsState;
  subItem: string;
  searchQuery: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  composeOpen: boolean;
  onSetComposeOpen: (open: boolean) => void;
  onCreateCorrespondence: (payload: Partial<CorrespondenceItem>) => Promise<void>;
  onUpdateCorrespondence: (id: string, patch: Partial<CorrespondenceItem>) => Promise<void>;
  onDeleteCorrespondence: (id: string) => Promise<void>;
  onTransitionStage: (id: string, nextStage: CorrespondenceStage) => Promise<void>;
  onBulkTransition: (ids: string[], nextStage: CorrespondenceStage) => Promise<void>;
}

const NEXT_STAGE_MAP: Partial<Record<CorrespondenceStage, CorrespondenceStage>> = {
  Draft: 'Review',
  Review: 'Approve',
  Approve: 'Dispatch',
  Dispatch: 'Acknowledge',
  Acknowledge: 'Closed',
};

export const CorrespondenceModule: React.FC<CorrespondenceModuleProps> = ({
  state,
  subItem,
  searchQuery,
  lang,
  useEthiopicNumerals,
  rolePerms,
  composeOpen,
  onSetComposeOpen,
  onCreateCorrespondence,
  onUpdateCorrespondence,
  onDeleteCorrespondence,
  onTransitionStage,
  onBulkTransition,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(state.correspondence[0]?.id ?? null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<CorrespondenceItem | null>(null);

  // Composer / Edit state
  const [direction, setDirection] = useState<CorrespondenceDirection>('Outgoing');
  const [subjectAm, setSubjectAm] = useState('');
  const [subjectEn, setSubjectEn] = useState('');
  const [recipientAm, setRecipientAm] = useState('');
  const [recipientEn, setRecipientEn] = useState('');
  const [bodyAm, setBodyAm] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [channel, setChannel] = useState<DeliveryChannel>('Internal Portal');
  const [priority, setPriority] = useState<CorrespondenceItem['priority']>('High');
  const [dueDateIso, setDueDateIso] = useState<string>(new Date(Date.now() + 5 * 86400000).toISOString());

  const resetForm = () => {
    setEditingId(null);
    setDirection('Outgoing');
    setSubjectAm('');
    setSubjectEn('');
    setRecipientAm('');
    setRecipientEn('');
    setBodyAm('');
    setBodyEn('');
    setChannel('Internal Portal');
    setPriority('High');
    setDueDateIso(new Date(Date.now() + 5 * 86400000).toISOString());
  };

  const items = useMemo(() => {
    return state.correspondence
      .filter((c) => {
        if (subItem === 'templates') return c.isTemplate;
        if (c.isTemplate) return false;
        if (subItem === 'inbox_incoming') return c.direction === 'Incoming';
        if (subItem === 'inbox_outgoing') return c.direction === 'Outgoing';
        if (subItem === 'inbox_internal') return c.direction === 'Internal';
        if (subItem === 'my_tasks') return c.stage === 'Review' || c.stage === 'Approve';
        if (subItem === 'pending_ack') return c.stage === 'Dispatch';
        if (subItem === 'drafts') return c.stage === 'Draft';
        if (subItem === 'dispatched') return c.stage === 'Dispatch' || c.stage === 'Acknowledge';
        if (subItem === 'closed') return c.stage === 'Closed';
        if (subItem === 'pod') return Boolean(c.proofOfDelivery);
        return true;
      })
      .filter(
        (c) =>
          amharicIncludes(c.subjectAm, searchQuery) ||
          amharicIncludes(c.subjectEn, searchQuery) ||
          amharicIncludes(c.refNumber, searchQuery) ||
          amharicIncludes(c.recipientAm, searchQuery)
      );
  }, [state.correspondence, subItem, searchQuery]);

  const selected = items.find((i) => i.id === selectedId) || items[0] || null;

  const handleComposeSubmit = async (e: React.FormEvent, startStage: CorrespondenceStage) => {
    e.preventDefault();
    if (!subjectAm.trim() && !subjectEn.trim()) {
      setFeedback({ type: 'error', text: pickText('የደብዳቤው ጉዳይ ባዶ መሆን የለበትም።', 'Subject is required.', lang) });
      return;
    }
    try {
      if (editingId) {
        await onUpdateCorrespondence(editingId, {
          direction,
          subjectAm: subjectAm || subjectEn,
          subjectEn: subjectEn || subjectAm,
          recipientAm: recipientAm || recipientEn || 'ተቀባይ ተቋም',
          recipientEn: recipientEn || recipientAm || 'External Institution',
          bodyAm,
          bodyEn,
          channel,
          priority,
          dueDateIso,
        });
        setFeedback({ type: 'success', text: pickText('ደብዳቤው ተዘምኗል።', 'Correspondence updated.', lang) });
      } else {
        await onCreateCorrespondence({
          direction,
          subjectAm: subjectAm || subjectEn,
          subjectEn: subjectEn || subjectAm,
          recipientAm: recipientAm || recipientEn || 'ተቀባይ ተቋም',
          recipientEn: recipientEn || recipientAm || 'External Institution',
          bodyAm,
          bodyEn,
          channel,
          priority,
          stage: startStage,
          dueDateIso,
          isTemplate: subItem === 'templates',
        });
        setFeedback({
          type: 'success',
          text: pickText('ደብዳቤው በተሳካ ሁኔታ ተመዝግቧል።', 'Correspondence saved.', lang),
        });
      }
      resetForm();
      onSetComposeOpen(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const openEdit = (item: CorrespondenceItem) => {
    setEditingId(item.id);
    setDirection(item.direction);
    setSubjectAm(item.subjectAm);
    setSubjectEn(item.subjectEn);
    setRecipientAm(item.recipientAm);
    setRecipientEn(item.recipientEn);
    setBodyAm(item.bodyAm);
    setBodyEn(item.bodyEn);
    setChannel(item.channel);
    setPriority(item.priority);
    setDueDateIso(item.dueDateIso);
    onSetComposeOpen(true);
  };

  const applyTemplate = (tpl: CorrespondenceItem) => {
    setEditingId(null);
    setSubjectAm(tpl.subjectAm);
    setSubjectEn(tpl.subjectEn);
    setBodyAm(tpl.bodyAm);
    setBodyEn(tpl.bodyEn);
    onSetComposeOpen(true);
  };

  const canEditItem = (item: CorrespondenceItem) =>
    rolePerms.moduleMatrix.correspondence.edit &&
    (item.isTemplate || item.stage === 'Draft' || item.stage === 'Review' || item.stage === 'Approve');

  const canDeleteItem = (item: CorrespondenceItem) =>
    rolePerms.moduleMatrix.correspondence.delete && (!item.proofOfDelivery || item.isTemplate);

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {items.length} {pickText('ደብዳቤዎች', 'Correspondences', lang)}
          </span>
          {checkedIds.length > 0 && rolePerms.moduleMatrix.correspondence.manage && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-800 dark:text-emerald-400">
                {checkedIds.length} {pickText('ተመርጠዋል', 'selected', lang)}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onBulkTransition(checkedIds, 'Closed');
                    setCheckedIds([]);
                    setFeedback({
                      type: 'success',
                      text: pickText('የተመረጡ ደብዳቤዎች ተዘግተዋል።', 'Selected correspondence archived.', lang),
                    });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Bulk close failed' });
                  }
                }}
                className="px-2.5 py-1 bg-slate-900 text-white rounded text-xs font-medium whitespace-nowrap shrink-0"
              >
                {pickText('በጅምላ ዝጋ እና መዝግብ', 'Bulk Close & Archive', lang)}
              </button>
            </>
          )}
        </div>

        {rolePerms.moduleMatrix.correspondence.create && (
          <button
            type="button"
            onClick={() => {
              if (composeOpen) {
                resetForm();
                onSetComposeOpen(false);
              } else {
                resetForm();
                onSetComposeOpen(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pickText('አዲስ ደብዳቤ ጻፍ', 'Compose Official Letter', lang)}</span>
          </button>
        )}
      </div>

      {/* Delivery Channels Overview when viewing 'channels' */}
      {subItem === 'channels' && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {(['Internal Portal', 'Official Email', 'Physical Courier', 'Diplomatic Pouch'] as DeliveryChannel[]).map(
            (ch) => {
              const count = state.correspondence.filter((c) => !c.isTemplate && c.channel === ch).length;
              return (
                <div key={ch} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Truck className="w-4 h-4 text-emerald-700" />
                    <span>{ch}</span>
                  </div>
                  <div className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {count}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {pickText('የተላኩ ደብዳቤዎች', 'Active dispatches', lang)}
                  </div>
                </div>
              );
            }
          )}
        </div>
      )}

      {/* Correspondence Composer / Editor */}
      {composeOpen && (
        <form
          onSubmit={(e) => handleComposeSubmit(e, 'Review')}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingId
                  ? pickText('ደብዳቤ አርትዕ', 'Edit Correspondence Letter', lang)
                  : pickText('ኦፊሴላዊ የደብዳቤ ማዘጋጃ (የኢትዮጵያ የመንግሥት ቅጽ)', 'Official Correspondence Composer', lang)}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {editingId
                  ? pickText('የረቂቅ/ግምገማ ደረጃ ደብዳቤ ዝርዝሮችን ያዘምኑ።', 'Update metadata and bilingual letter body before dispatch.', lang)
                  : pickText(
                      `መዝገብ ቁጥር በራስ-ሰር ይፈጠራል (${state.settings.letterRefPrefix}/04/2019/...)`,
                      `Auto-numbered (${state.settings.letterRefPrefix}/04/2019/...) with dual Ethiopian/Gregorian stamp`,
                      lang
                    )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                onSetComposeOpen(false);
              }}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              {pickText('ዝጋ', 'Cancel', lang)}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {pickText('አቅጣጫ', 'Direction', lang)}
              </label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as CorrespondenceDirection)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Outgoing">Outgoing / ወጪ</option>
                <option value="Incoming">Incoming / ገቢ</option>
                <option value="Internal">Internal / ውስጣዊ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {pickText('የማድረሻ መንገድ', 'Delivery Channel', lang)}
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as DeliveryChannel)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Internal Portal">Internal Portal</option>
                <option value="Official Email">Official Email</option>
                <option value="Physical Courier">Physical Courier</option>
                <option value="Diplomatic Pouch">Diplomatic Pouch</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {pickText('ቅድሚያ', 'Priority', lang)}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as CorrespondenceItem['priority'])}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Urgent">Urgent / አስቸኳይ</option>
                <option value="High">High / ከፍተኛ</option>
                <option value="Normal">Normal / መደበኛ</option>
              </select>
            </div>
            <EthiopianDatePicker
              label={pickText('የመጨረሻ ቀን (SLA)', 'SLA Due Date (EC)', lang)}
              valueIso={dueDateIso}
              onChangeIso={setDueDateIso}
              holidays={state.holidays}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('ተቀባይ ተቋም (አማርኛ)', 'Recipient (Amharic)', lang)}
              value={recipientAm}
              onChange={setRecipientAm}
              placeholder="ለምሳሌ፡ የገንዘብ ሚኒስቴር"
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('ተቀባይ ተቋም (እንግሊዝኛ)', 'Recipient (English)', lang)}
              </label>
              <input
                type="text"
                value={recipientEn}
                onChange={(e) => setRecipientEn(e.target.value)}
                placeholder="e.g. Ministry of Finance"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('ጉዳዩ (አማርኛ)', 'Subject (Amharic)', lang)}
              value={subjectAm}
              onChange={setSubjectAm}
              placeholder="የደብዳቤው ጉዳይ በአማርኛ..."
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('ጉዳዩ (እንግሊዝኛ)', 'Subject (English)', lang)}
              </label>
              <input
                type="text"
                value={subjectEn}
                onChange={(e) => setSubjectEn(e.target.value)}
                placeholder="Official letter subject..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('የደብዳቤው ዝርዝር (አማርኛ)', 'Body (Amharic)', lang)}
              value={bodyAm}
              onChange={setBodyAm}
              multiline
              rows={4}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {pickText('የደብዳቤው ዝርዝር (እንግሊዝኛ)', 'Body (English)', lang)}
              </label>
              <textarea
                rows={5}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            {editingId ? (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{pickText('ለውጦችን አስቀምጥ', 'Save Letter Changes', lang)}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={(e) => handleComposeSubmit(e, 'Draft')}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {pickText('ረቂቅ አስቀምጥ', 'Save as Draft', lang)}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{pickText('ለግምገማ እና ማጽደቅ ላክ', 'Submit for Review & Approval', lang)}</span>
                </button>
              </>
            )}
          </div>
        </form>
      )}

      {/* List + Lifecycle Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {pickText('ምንም ደብዳቤ የለም', 'No correspondence items in this view.', lang)}
              </div>
            ) : (
              items.map((item) => {
                const isSelected = selected?.id === item.id;
                const isChecked = checkedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`p-4 flex items-start gap-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {!item.isTemplate && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          setCheckedIds((prev) =>
                            e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                          );
                        }}
                        className="mt-1 rounded border-slate-300"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-tabular font-medium text-emerald-800 dark:text-emerald-400">
                          {item.refNumber}
                        </span>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {item.stage}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 ethiopic-text">
                        {pickText(item.subjectAm, item.subjectEn, lang)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{item.direction}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.channel}</span>
                        <span aria-hidden="true">·</span>
                        <DualDateDisplay iso={item.createdAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                        {!item.isTemplate && item.stage !== 'Closed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <SlaIndicator dueDateIso={item.dueDateIso} holidays={state.holidays} lang={lang} />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Detail & Lifecycle State Machine Panel */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          {selected ? (
            <>
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
                  <span>{selected.refNumber}</span>
                  <span>{selected.direction} · {selected.priority}</span>
                </div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                  {pickText(selected.subjectAm, selected.subjectEn, lang)}
                </h3>
              </div>

              {/* Stage Progress Stepper */}
              {!selected.isTemplate && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500">
                    {pickText('የደብዳቤ የሕይወት ዑደት', 'Lifecycle State Machine', lang)}
                  </div>
                  <div className="grid grid-cols-6 gap-1 text-[10px] text-center">
                    {(['Draft', 'Review', 'Approve', 'Dispatch', 'Acknowledge', 'Closed'] as CorrespondenceStage[]).map(
                      (st) => {
                        const reached =
                          ['Draft', 'Review', 'Approve', 'Dispatch', 'Acknowledge', 'Closed'].indexOf(selected.stage) >=
                          ['Draft', 'Review', 'Approve', 'Dispatch', 'Acknowledge', 'Closed'].indexOf(st);
                        return (
                          <div
                            key={st}
                            className={`py-1.5 px-1 rounded font-medium ${
                              reached
                                ? 'bg-emerald-800 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            {st}
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <div>
                  <strong>{pickText('ላኪ፡ ', 'From: ', lang)}</strong>
                  {pickText(selected.senderAm, selected.senderEn, lang)}
                </div>
                <div>
                  <strong>{pickText('ተቀባይ፡ ', 'To: ', lang)}</strong>
                  {pickText(selected.recipientAm, selected.recipientEn, lang)}
                </div>
                <div>
                  <strong>{pickText('የተመደበለት፡ ', 'Assigned: ', lang)}</strong>
                  {pickText(selected.assignedToAm, selected.assignedToEn, lang)}
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-100 dark:border-slate-800 text-xs ethiopic-text text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {pickText(selected.bodyAm, selected.bodyEn, lang)}
              </div>

              {/* Proof of Delivery Receipt */}
              {selected.proofOfDelivery && (
                <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{pickText('የመድረስ ማረጋገጫ (Proof of Delivery)', 'Proof of Delivery Receipt', lang)}</span>
                  </div>
                  <div className="font-mono-tabular text-slate-700 dark:text-slate-300">
                    Tracking: {selected.proofOfDelivery.trackingCode} · Hash: {selected.proofOfDelivery.digitalSignatureHash}
                  </div>
                  <div>
                    {pickText('የተላከበት፡ ', 'Dispatched: ', lang)}
                    <DualDateDisplay iso={selected.proofOfDelivery.dispatchedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </div>
                  {selected.proofOfDelivery.acknowledgedAtIso && (
                    <div>
                      {pickText('የተረጋገጠበት፡ ', 'Acknowledged: ', lang)}
                      <DualDateDisplay iso={selected.proofOfDelivery.acknowledgedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {selected.isTemplate ? (
                  <button
                    type="button"
                    onClick={() => applyTemplate(selected)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>{pickText('በዚህ ቅጽ ጻፍ', 'Use This Template', lang)}</span>
                  </button>
                ) : (
                  NEXT_STAGE_MAP[selected.stage] && (
                    <button
                      type="button"
                      disabled={
                        (NEXT_STAGE_MAP[selected.stage] === 'Dispatch' &&
                          !rolePerms.permissions.correspondenceDispatch &&
                          !rolePerms.moduleMatrix.correspondence.manage) ||
                        (selected.stage === 'Approve' &&
                          !rolePerms.permissions.correspondenceApprove &&
                          !rolePerms.moduleMatrix.correspondence.approve) ||
                        (selected.stage === 'Draft' && !rolePerms.moduleMatrix.correspondence.edit)
                      }
                      onClick={async () => {
                        try {
                          await onTransitionStage(selected.id, NEXT_STAGE_MAP[selected.stage]!);
                          setFeedback({
                            type: 'success',
                            text: pickText('የደብዳቤ ደረጃ ተሸጋግሯል።', `Moved to ${NEXT_STAGE_MAP[selected.stage]}.`, lang),
                          });
                        } catch (err) {
                          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Transition failed' });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {pickText(`ወደ ${NEXT_STAGE_MAP[selected.stage]} አሸጋግር`, `Advance to ${NEXT_STAGE_MAP[selected.stage]}`, lang)}
                      </span>
                    </button>
                  )
                )}

                {canEditItem(selected) && (
                  <button
                    type="button"
                    onClick={() => openEdit(selected)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{pickText('አርትዕ', 'Edit', lang)}</span>
                  </button>
                )}

                {canDeleteItem(selected) && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteItem(selected)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{pickText('ሰርዝ', 'Delete', lang)}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    downloadWordDocument({
                      filename: selected.refNumber.replace(/\//g, '-'),
                      refNumber: selected.refNumber,
                      titleAm: selected.subjectAm,
                      titleEn: selected.subjectEn,
                      dateIso: selected.createdAtIso,
                      senderAm: selected.senderAm,
                      senderEn: selected.senderEn,
                      recipientAm: selected.recipientAm,
                      recipientEn: selected.recipientEn,
                      bodyAm: selected.bodyAm,
                      bodyEn: selected.bodyEn,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-emerald-700 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{pickText('Word (.doc)', 'Export Letter', lang)}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500 py-8 text-center">
              {pickText('ደብዳቤ ይምረጡ', 'Select a correspondence item.', lang)}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteItem)}
        lang={lang}
        titleEn="Delete Correspondence"
        titleAm="ደብዳቤ ሰርዝ"
        messageEn={`Delete "${confirmDeleteItem?.refNumber}" permanently? Letters with Proof of Delivery receipts cannot be deleted.`}
        messageAm={`"${confirmDeleteItem?.refNumber}" እስከመጨረሻው ይሰረዝ? የመድረስ ማረጋገጫ ያላቸው ደብዳቤዎች አይሰረዙም።`}
        confirmLabelEn="Delete"
        confirmLabelAm="ሰርዝ"
        variant="danger"
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={async () => {
          if (!confirmDeleteItem) return;
          try {
            await onDeleteCorrespondence(confirmDeleteItem.id);
            setFeedback({ type: 'success', text: pickText('ደብዳቤው ተሰርዟል።', 'Correspondence deleted.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
          }
        }}
      />
    </div>
  );
};
