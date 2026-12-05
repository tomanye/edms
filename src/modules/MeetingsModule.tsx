import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Users,
  CheckSquare,
  Plus,
  ArrowRightCircle,
  Pencil,
  Trash2,
  X,
  Save,
} from 'lucide-react';
import { AmharicTextInput } from '../components/AmharicTextInput';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DualDateDisplay } from '../components/DualDateDisplay';
import { EthiopianDatePicker } from '../components/EthiopianDatePicker';
import { StatusBanner, type StatusFeedback } from '../components/StatusBanner';
import {
  ETHIOPIAN_MONTHS_AM,
  ETHIOPIAN_MONTHS_EN,
  ETHIOPIAN_WEEKDAYS_SHORT_AM,
  ETHIOPIAN_WEEKDAYS_SHORT_EN,
  formatNum,
  getEthiopianMonthDays,
  getWeekdayForEthiopianDate,
  isoToEthiopian,
} from '../lib/ethiopianCalendar';
import { pickText } from '../lib/i18n';
import type {
  Committee,
  DmsState,
  LanguageMode,
  MeetingActionItem,
  MeetingRecord,
  RolePermissionMatrix,
} from '../types/dms';

interface MeetingsModuleProps {
  state: DmsState;
  subItem: string;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  rolePerms: RolePermissionMatrix;
  onCreateCommittee: (payload: Partial<Committee>) => Promise<void>;
  onUpdateCommittee: (id: string, patch: Partial<Committee>) => Promise<void>;
  onDeleteCommittee: (id: string) => Promise<void>;
  onCreateMeeting: (payload: {
    committeeId: string;
    titleAm: string;
    titleEn: string;
    scheduledAtIso: string;
    locationAm: string;
    locationEn: string;
  }) => Promise<void>;
  onUpdateMeeting: (
    id: string,
    payload: {
      titleEn?: string;
      titleAm?: string;
      scheduledAtIso?: string;
      locationEn?: string;
      locationAm?: string;
      quorumRequired?: number;
      status?: MeetingRecord['status'];
      attendeesPresent?: number;
      minutesSummaryAm?: string;
      minutesSummaryEn?: string;
      newAgendaItem?: { topicAm: string; topicEn: string; durationMinutes?: number };
      deleteAgendaId?: string;
      newResolution?: {
        code?: string;
        summaryEn: string;
        summaryAm: string;
        votesFor: number;
        votesAgainst: number;
        abstentions?: number;
      };
      deleteResolutionId?: string;
      newActionItem?: { descriptionAm: string; descriptionEn: string; ownerAm: string; ownerEn: string };
      updateActionItem?: { id: string; status?: MeetingActionItem['status'] };
      deleteActionId?: string;
      convertActionId?: string;
    }
  ) => Promise<void>;
  onDeleteMeeting: (id: string) => Promise<void>;
}

export const MeetingsModule: React.FC<MeetingsModuleProps> = ({
  state,
  subItem,
  lang,
  useEthiopicNumerals,
  rolePerms,
  onCreateCommittee,
  onUpdateCommittee,
  onDeleteCommittee,
  onCreateMeeting,
  onUpdateMeeting,
  onDeleteMeeting,
}) => {
  const canManageMeetings = rolePerms.permissions.meetingsManage || rolePerms.roleId === 'super_admin';
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(state.meetings[0]?.id ?? null);
  const [showNew, setShowNew] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [confirmDeleteMeeting, setConfirmDeleteMeeting] = useState<MeetingRecord | null>(null);

  // Committee CRUD state
  const [showCommitteeForm, setShowCommitteeForm] = useState(false);
  const [editingCommittee, setEditingCommittee] = useState<Committee | null>(null);
  const [confirmDeleteCommittee, setConfirmDeleteCommittee] = useState<Committee | null>(null);
  const [cmtNameAm, setCmtNameAm] = useState('');
  const [cmtNameEn, setCmtNameEn] = useState('');
  const [cmtMandateAm, setCmtMandateAm] = useState('');
  const [cmtMandateEn, setCmtMandateEn] = useState('');
  const [cmtChairEn, setCmtChairEn] = useState('');
  const [cmtChairAm, setCmtChairAm] = useState('');
  const [cmtMembers, setCmtMembers] = useState(7);
  const [cmtQuorum, setCmtQuorum] = useState(5);

  // Meeting Create/Edit state
  const [committeeId, setCommitteeId] = useState(state.committees[0]?.id ?? 'com-1');
  const [titleAm, setTitleAm] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [scheduledAtIso, setScheduledAtIso] = useState(new Date(Date.now() + 3 * 86400000).toISOString());
  const [locationAm, setLocationAm] = useState('ዋና የሥራ አስፈጻሚ አዳራሽ');
  const [locationEn, setLocationEn] = useState('Main Executive Hall');
  const [quorumRequired, setQuorumRequired] = useState(5);

  // Native Ethiopian Calendar grid view state
  const todayEc = isoToEthiopian(new Date().toISOString());
  const [calYear, setCalYear] = useState(todayEc.year);
  const [calMonth, setCalMonth] = useState(todayEc.month);

  // Detail sub-entity additions
  const [agTopicAm, setAgTopicAm] = useState('');
  const [agTopicEn, setAgTopicEn] = useState('');
  const [agDuration, setAgDuration] = useState(15);
  const [resCode, setResCode] = useState('');
  const [resSummaryAm, setResSummaryAm] = useState('');
  const [resSummaryEn, setResSummaryEn] = useState('');
  const [resVotesFor, setResVotesFor] = useState(6);
  const [resVotesAgainst, setResVotesAgainst] = useState(0);
  const [actDescAm, setActDescAm] = useState('');
  const [actDescEn, setActDescEn] = useState('');
  const [minutesDraftEn, setMinutesDraftEn] = useState<string | null>(null);
  const [minutesDraftAm, setMinutesDraftAm] = useState<string | null>(null);

  const meetings = useMemo(() => {
    return state.meetings.filter((m) => (subItem === 'templates' ? m.isTemplate : !m.isTemplate));
  }, [state.meetings, subItem]);

  const selected = meetings.find((m) => m.id === selectedId) || meetings[0] || null;

  const resetCommitteeForm = () => {
    setEditingCommittee(null);
    setCmtNameAm('');
    setCmtNameEn('');
    setCmtMandateAm('');
    setCmtMandateEn('');
    setCmtChairEn(state.users[0]?.nameEn || '');
    setCmtChairAm(state.users[0]?.nameAm || '');
    setCmtMembers(7);
    setCmtQuorum(5);
  };

  const openEditCommittee = (c: Committee) => {
    setEditingCommittee(c);
    setCmtNameAm(c.nameAm);
    setCmtNameEn(c.nameEn);
    setCmtMandateAm(c.mandateAm);
    setCmtMandateEn(c.mandateEn);
    setCmtChairEn(c.chairEn);
    setCmtChairAm(c.chairAm);
    setCmtMembers(c.memberCount);
    setCmtQuorum(c.quorumRequired);
    setShowCommitteeForm(true);
  };

  const resetMeetingForm = () => {
    setEditingMeetingId(null);
    setCommitteeId(state.committees[0]?.id ?? 'com-1');
    setTitleAm('');
    setTitleEn('');
    setScheduledAtIso(new Date(Date.now() + 3 * 86400000).toISOString());
    setLocationAm('ዋና የሥራ አስፈጻሚ አዳራሽ');
    setLocationEn('Main Executive Hall');
    setQuorumRequired(state.committees[0]?.quorumRequired ?? 5);
  };

  const openEditMeeting = (m: MeetingRecord) => {
    setEditingMeetingId(m.id);
    setCommitteeId(m.committeeId);
    setTitleAm(m.titleAm);
    setTitleEn(m.titleEn);
    setScheduledAtIso(m.scheduledAtIso);
    setLocationAm(m.locationAm);
    setLocationEn(m.locationEn);
    setQuorumRequired(m.quorumRequired);
    setShowNew(true);
  };

  if (subItem === 'calendar') {
    const days = getEthiopianMonthDays(calYear, calMonth);
    const firstWd = getWeekdayForEthiopianDate(calYear, calMonth, 1);
    const weekdays = lang === 'en' ? ETHIOPIAN_WEEKDAYS_SHORT_EN : ETHIOPIAN_WEEKDAYS_SHORT_AM;

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
              {ETHIOPIAN_MONTHS_AM[calMonth - 1]} {formatNum(calYear, useEthiopicNumerals)} ዓ.ም ·{' '}
              {ETHIOPIAN_MONTHS_EN[calMonth - 1]}
            </h2>
            <p className="text-xs text-slate-500">
              {pickText('የ13 ወር የኢትዮጵያ የስብሰባ እና በዓላት ቀን መቁጠሪያ', 'Native 13-Month Ethiopian Meeting & Holiday Calendar', lang)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={calMonth}
              onChange={(e) => setCalMonth(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              {ETHIOPIAN_MONTHS_AM.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {idx + 1}. {m} ({ETHIOPIAN_MONTHS_EN[idx]})
                </option>
              ))}
            </select>
            <input
              type="number"
              value={calYear}
              onChange={(e) => setCalYear(Number(e.target.value))}
              className="w-20 px-2.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {weekdays.map((wd) => (
            <div key={wd} className="text-center text-xs font-semibold text-slate-500 py-2">
              {wd}
            </div>
          ))}
          {Array.from({ length: firstWd }).map((_, idx) => (
            <div key={`e-${idx}`} className="min-h-[82px] bg-slate-50/50 dark:bg-slate-950/30 rounded-md" />
          ))}
          {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
            const holiday = state.holidays.find((h) => h.ecMonth === calMonth && h.ecDay === day);
            const dayMeetings = state.meetings.filter((m) => {
              if (m.isTemplate) return false;
              const ec = isoToEthiopian(m.scheduledAtIso);
              return ec.year === calYear && ec.month === calMonth && ec.day === day;
            });

            return (
              <div
                key={day}
                className={`min-h-[82px] p-2 rounded-md border text-xs ${
                  holiday
                    ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {formatNum(day, useEthiopicNumerals)}
                </div>
                {holiday && (
                  <div className="mt-1 text-[10px] font-medium text-amber-800 dark:text-amber-300 truncate">
                    {pickText(holiday.nameAm, holiday.nameEn, lang)}
                  </div>
                )}
                {dayMeetings.map((dm) => (
                  <div
                    key={dm.id}
                    className="mt-1 p-1 rounded bg-emerald-800 text-white text-[10px] truncate"
                    title={dm.titleEn}
                  >
                    {pickText(dm.titleAm, dm.titleEn, lang)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (subItem === 'committees') {
    return (
      <div className="space-y-4">
        <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{state.committees.length}</span>{' '}
            {pickText('ቋሚ ኮሚቴዎች', 'Governance Committees', lang)}
          </div>
          {canManageMeetings && (
            <button
              type="button"
              onClick={() => {
                if (showCommitteeForm) {
                  resetCommitteeForm();
                  setShowCommitteeForm(false);
                } else {
                  resetCommitteeForm();
                  setShowCommitteeForm(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{pickText('አዲስ ኮሚቴ ፍጠር', 'Create Committee', lang)}</span>
            </button>
          )}
        </div>

        {showCommitteeForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!cmtNameEn.trim() && !cmtNameAm.trim()) {
                setFeedback({ type: 'error', text: pickText('የኮሚቴ ስም ያስፈልጋል።', 'Committee name is required.', lang) });
                return;
              }
              try {
                if (editingCommittee) {
                  await onUpdateCommittee(editingCommittee.id, {
                    nameEn: cmtNameEn.trim() || cmtNameAm.trim(),
                    nameAm: cmtNameAm.trim() || cmtNameEn.trim(),
                    mandateEn: cmtMandateEn.trim(),
                    mandateAm: cmtMandateAm.trim(),
                    chairEn: cmtChairEn.trim(),
                    chairAm: cmtChairAm.trim() || cmtChairEn.trim(),
                    memberCount: cmtMembers,
                    quorumRequired: cmtQuorum,
                  });
                  setFeedback({ type: 'success', text: pickText('ኮሚቴው ተዘምኗል።', 'Committee updated.', lang) });
                } else {
                  await onCreateCommittee({
                    nameEn: cmtNameEn.trim() || cmtNameAm.trim(),
                    nameAm: cmtNameAm.trim() || cmtNameEn.trim(),
                    mandateEn: cmtMandateEn.trim() || 'Ministry oversight and governance mandate.',
                    mandateAm: cmtMandateAm.trim() || cmtMandateEn.trim() || 'የሚኒስቴር ክትትል እና አስተዳደር ኮሚቴ።',
                    chairEn: cmtChairEn.trim() || state.users[0]?.nameEn,
                    chairAm: cmtChairAm.trim() || cmtChairEn.trim() || state.users[0]?.nameAm,
                    memberCount: cmtMembers,
                    quorumRequired: cmtQuorum,
                  });
                  setFeedback({ type: 'success', text: pickText('አዲስ ኮሚቴ ተፈጥሯል።', 'Committee created.', lang) });
                }
                resetCommitteeForm();
                setShowCommitteeForm(false);
              } catch (err) {
                setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingCommittee
                  ? pickText('ኮሚቴ አርትዕ', 'Edit Committee', lang)
                  : pickText('አዲስ ኮሚቴ መመዝገቢያ', 'Register Governance Committee', lang)}
              </h3>
              <button
                type="button"
                onClick={() => {
                  resetCommitteeForm();
                  setShowCommitteeForm(false);
                }}
                className="text-slate-500"
              >
                {pickText('ዝጋ', 'Cancel', lang)}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <AmharicTextInput
                label={pickText('የኮሚቴ ስም (አማርኛ)', 'Committee Name (Amharic)', lang)}
                value={cmtNameAm}
                onChange={setCmtNameAm}
                lang={lang}
              />
              <div>
                <label className="block font-medium mb-1">{pickText('የኮሚቴ ስም (እንግሊዝኛ)', 'Committee Name (English)', lang)}</label>
                <input
                  type="text"
                  value={cmtNameEn}
                  onChange={(e) => setCmtNameEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <AmharicTextInput
                label={pickText('ተልዕኮ (አማርኛ)', 'Mandate (Amharic)', lang)}
                value={cmtMandateAm}
                onChange={setCmtMandateAm}
                lang={lang}
              />
              <div>
                <label className="block font-medium mb-1">{pickText('ተልዕኮ (እንግሊዝኛ)', 'Mandate (English)', lang)}</label>
                <input
                  type="text"
                  value={cmtMandateEn}
                  onChange={(e) => setCmtMandateEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{pickText('ሰብሳቢ (እንግሊዝኛ)', 'Chair Name (English)', lang)}</label>
                <input
                  type="text"
                  value={cmtChairEn}
                  onChange={(e) => setCmtChairEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">{pickText('አባላት ብዛት', 'Members', lang)}</label>
                  <input
                    type="number"
                    min={2}
                    value={cmtMembers}
                    onChange={(e) => setCmtMembers(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">{pickText('ምልዓተ ጉባኤ', 'Quorum', lang)}</label>
                  <input
                    type="number"
                    min={1}
                    max={cmtMembers}
                    value={cmtQuorum}
                    onChange={(e) => setCmtQuorum(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono-tabular bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-800 text-white font-semibold rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
              >
                {editingCommittee ? pickText('ለውጦችን አስቀምጥ', 'Save Committee', lang) : pickText('ኮሚቴ ፍጠር', 'Create Committee', lang)}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {state.committees.map((com) => (
            <div key={com.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <Users className="w-5 h-5 text-emerald-800 dark:text-emerald-400" />
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {pickText('ምልዓተ ጉባኤ፡ ', 'Quorum: ', lang)} {com.quorumRequired}/{com.memberCount}
                  </span>
                  {canManageMeetings && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditCommittee(com)}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-800"
                        title="Edit Committee"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCommittee(com)}
                        className="p-1 rounded border border-red-200 dark:border-red-900 text-red-700 hover:bg-red-50"
                        title="Delete Committee"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText(com.nameAm, com.nameEn, lang)}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 ethiopic-text">
                {pickText(com.mandateAm, com.mandateEn, lang)}
              </p>
              <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                {pickText('ሰብሳቢ፡ ', 'Chair: ', lang)} {pickText(com.chairAm, com.chairEn, lang)}
              </div>
            </div>
          ))}
        </div>

        <ConfirmDialog
          open={Boolean(confirmDeleteCommittee)}
          lang={lang}
          titleEn="Delete Committee"
          titleAm="ኮሚቴ ሰርዝ"
          messageEn={`Delete "${confirmDeleteCommittee?.nameEn}"? Committees with active or scheduled meetings cannot be removed until those meetings are closed or deleted.`}
          messageAm={`"${confirmDeleteCommittee?.nameAm}" ይሰረዝ? ንቁ ስብሰባ ያለው ኮሚቴ አይሰረዝም።`}
          confirmLabelEn="Delete Committee"
          confirmLabelAm="ኮሚቴ ሰርዝ"
          variant="danger"
          onCancel={() => setConfirmDeleteCommittee(null)}
          onConfirm={async () => {
            if (!confirmDeleteCommittee) return;
            try {
              await onDeleteCommittee(confirmDeleteCommittee.id);
              setFeedback({ type: 'success', text: pickText('ኮሚቴው ተሰርዟል።', 'Committee deleted.', lang) });
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{meetings.length}</span>{' '}
          {pickText('ስብሰባዎች', 'Sessions', lang)}
        </div>
        {canManageMeetings && (
          <button
            type="button"
            onClick={() => {
              if (showNew) {
                resetMeetingForm();
                setShowNew(false);
              } else {
                resetMeetingForm();
                setShowNew(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pickText('አዲስ ስብሰባ ያዝ', 'Schedule Committee Meeting', lang)}</span>
          </button>
        )}
      </div>

      {showNew && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!titleAm.trim() && !titleEn.trim()) {
              setFeedback({ type: 'error', text: pickText('የስብሰባ ርዕስ ያስፈልጋል።', 'Session title is required.', lang) });
              return;
            }
            try {
              if (editingMeetingId) {
                await onUpdateMeeting(editingMeetingId, {
                  titleAm: titleAm || titleEn,
                  titleEn: titleEn || titleAm,
                  scheduledAtIso,
                  locationAm,
                  locationEn,
                  quorumRequired,
                });
                setFeedback({ type: 'success', text: pickText('ስብሰባው ተዘምኗል።', 'Meeting updated.', lang) });
              } else {
                await onCreateMeeting({
                  committeeId,
                  titleAm: titleAm || titleEn,
                  titleEn: titleEn || titleAm,
                  scheduledAtIso,
                  locationAm,
                  locationEn,
                });
                setFeedback({ type: 'success', text: pickText('ስብሰባ ተመዝግቧል።', 'Meeting scheduled.', lang) });
              }
              resetMeetingForm();
              setShowNew(false);
            } catch (err) {
              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
            }
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingMeetingId
                ? pickText('የስብሰባ መረጃ አርትዕ', 'Edit & Reschedule Meeting', lang)
                : pickText('አዲስ የኮሚቴ ስብሰባ ማስያዣ', 'Schedule Committee Session', lang)}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetMeetingForm();
                setShowNew(false);
              }}
              className="text-xs text-slate-500"
            >
              {pickText('ዝጋ', 'Cancel', lang)}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {!editingMeetingId && (
              <div>
                <label className="block text-xs font-medium mb-1.5">{pickText('ኮሚቴ', 'Committee', lang)}</label>
                <select
                  value={committeeId}
                  onChange={(e) => setCommitteeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {state.committees.map((c) => (
                    <option key={c.id} value={c.id}>
                      {pickText(c.nameAm, c.nameEn, lang)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <EthiopianDatePicker
              label={pickText('የስብሰባ ቀን (ኢትዮጵያ)', 'Meeting Date (EC)', lang)}
              valueIso={scheduledAtIso}
              onChangeIso={setScheduledAtIso}
              holidays={state.holidays}
              lang={lang}
              useEthiopicNumerals={useEthiopicNumerals}
            />
            <div>
              <label className="block text-xs font-medium mb-1.5">{pickText('ቦታ (እንግሊዝኛ)', 'Location (English)', lang)}</label>
              <input
                type="text"
                value={locationEn}
                onChange={(e) => setLocationEn(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            {editingMeetingId && (
              <div>
                <label className="block text-xs font-medium mb-1.5">{pickText('ምልዓተ ጉባኤ', 'Quorum Required', lang)}</label>
                <input
                  type="number"
                  min={1}
                  value={quorumRequired}
                  onChange={(e) => setQuorumRequired(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AmharicTextInput
              label={pickText('የስብሰባ ርዕስ (አማርኛ)', 'Session Title (Amharic)', lang)}
              value={titleAm}
              onChange={setTitleAm}
              lang={lang}
            />
            <div>
              <label className="block text-xs font-medium mb-1.5">
                {pickText('የስብሰባ ርዕስ (እንግሊዝኛ)', 'Session Title (English)', lang)}
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetMeetingForm();
                setShowNew(false);
              }}
              className="px-3 py-1.5 text-xs text-slate-600"
            >
              {pickText('ዝጋ', 'Cancel', lang)}
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md whitespace-nowrap shrink-0">
              {editingMeetingId
                ? pickText('ለውጦችን አስቀምጥ', 'Save Meeting Changes', lang)
                : pickText('ጥሪ ላክ እና መዝግብ', 'Schedule & Send Invitations', lang)}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
          {meetings.map((mtg) => (
            <div
              key={mtg.id}
              onClick={() => {
                setSelectedId(mtg.id);
                setMinutesDraftEn(null);
                setMinutesDraftAm(null);
              }}
              className={`p-4 cursor-pointer transition-colors ${
                selected?.id === mtg.id
                  ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{mtg.status}</span>
                <span className="tabular-nums">
                  {pickText('ምልዓተ ጉባኤ', 'Quorum', lang)}: {mtg.attendeesPresent}/{mtg.quorumRequired}
                </span>
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                {pickText(mtg.titleAm, mtg.titleEn, lang)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                <DualDateDisplay iso={mtg.scheduledAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="text-xs text-emerald-800 dark:text-emerald-400 font-medium">
                    {pickText(selected.committeeNameAm, selected.committeeNameEn, lang)} ·{' '}
                    {pickText(selected.locationAm, selected.locationEn, lang)}
                  </div>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 ethiopic-text mt-0.5">
                    {pickText(selected.titleAm, selected.titleEn, lang)}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canManageMeetings && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditMeeting(selected)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{pickText('አርትዕ', 'Edit', lang)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMeeting(selected)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 rounded hover:bg-red-50 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{pickText('ሰርዝ', 'Cancel', lang)}</span>
                      </button>
                    </>
                  )}
                  <CalendarDays className="w-5 h-5 text-slate-400 ml-1" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg">
                <div>
                  <strong>{pickText('ምልዓተ ጉባኤ፡ ', 'Quorum Check: ', lang)}</strong>
                  <span className="tabular-nums">
                    {selected.attendeesPresent} / {selected.quorumRequired}{' '}
                    {selected.attendeesPresent >= selected.quorumRequired
                      ? pickText('(ተሟልቷል)', '(Met)', lang)
                      : pickText('(ገና አልተሟላም)', '(Pending)', lang)}
                  </span>
                </div>
                {canManageMeetings && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateMeeting(selected.id, {
                          attendeesPresent: selected.attendeesPresent + 1,
                          status: 'Convened',
                        }).catch((err) => setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Update failed' }))
                      }
                      className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 whitespace-nowrap shrink-0"
                    >
                      +1 {pickText('ተገኝቷል', 'Mark Present', lang)}
                    </button>
                    {selected.status !== 'Closed' && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateMeeting(selected.id, { status: 'Closed' }).catch((err) =>
                            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Close failed' })
                          )
                        }
                        className="px-2.5 py-1 bg-emerald-800 text-white rounded whitespace-nowrap shrink-0"
                      >
                        {pickText('ስብሰባውን ዝጋ', 'Close Session', lang)}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Agenda */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {pickText('አጀንዳዎች', 'Agenda Items', lang)}
                </div>
                {selected.agenda.map((ag) => (
                  <div key={ag.id} className="text-xs p-2.5 border border-slate-100 dark:border-slate-800 rounded flex items-center justify-between gap-2">
                    <span className="ethiopic-text">
                      {ag.order}. {pickText(ag.topicAm, ag.topicEn, lang)}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tabular text-slate-500">{ag.durationMinutes}m</span>
                      {canManageMeetings && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateMeeting(selected.id, { deleteAgendaId: ag.id }).catch((err) =>
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' })
                            )
                          }
                          className="text-red-600 hover:text-red-800"
                          title="Remove agenda item"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {canManageMeetings && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={agTopicAm}
                      onChange={(e) => setAgTopicAm(e.target.value)}
                      placeholder={pickText('አዲስ አጀንዳ (አማርኛ)', 'Agenda topic (Amharic)', lang)}
                      className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="text"
                      value={agTopicEn}
                      onChange={(e) => setAgTopicEn(e.target.value)}
                      placeholder={pickText('አዲስ አጀንዳ (እንግሊዝኛ)', 'Agenda topic (English)', lang)}
                      className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="number"
                      min={5}
                      value={agDuration}
                      onChange={(e) => setAgDuration(Number(e.target.value))}
                      className="sm:col-span-1 px-2 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!agTopicAm.trim() && !agTopicEn.trim()) return;
                        try {
                          await onUpdateMeeting(selected.id, {
                            newAgendaItem: {
                              topicAm: agTopicAm || agTopicEn,
                              topicEn: agTopicEn || agTopicAm,
                              durationMinutes: agDuration,
                            },
                          });
                          setAgTopicAm('');
                          setAgTopicEn('');
                        } catch (err) {
                          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' });
                        }
                      }}
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-emerald-800 hover:text-white rounded whitespace-nowrap"
                    >
                      + {pickText('አጀንዳ', 'Agenda', lang)}
                    </button>
                  </div>
                )}
              </div>

              {/* Minutes Editor */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {pickText('የስብሰባ ቃለ-ጉባኤ (Minutes)', 'Official Session Minutes', lang)}
                  </div>
                  {canManageMeetings && (minutesDraftEn !== null || minutesDraftAm !== null) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onUpdateMeeting(selected.id, {
                            minutesSummaryEn: minutesDraftEn ?? selected.minutesSummaryEn,
                            minutesSummaryAm: minutesDraftAm ?? selected.minutesSummaryAm,
                          });
                          setMinutesDraftEn(null);
                          setMinutesDraftAm(null);
                          setFeedback({ type: 'success', text: pickText('ቃለ-ጉባኤው ተቀምጧል።', 'Minutes saved.', lang) });
                        } catch (err) {
                          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-800 text-white rounded"
                    >
                      <Save className="w-3 h-3" />
                      <span>{pickText('ቃለ-ጉባኤ አስቀምጥ', 'Save Minutes', lang)}</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <textarea
                    rows={2}
                    readOnly={!canManageMeetings}
                    value={minutesDraftAm ?? selected.minutesSummaryAm}
                    onChange={(e) => setMinutesDraftAm(e.target.value)}
                    placeholder={pickText('ቃለ-ጉባኤ በአማርኛ...', 'Minutes summary in Amharic...', lang)}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded ethiopic-text"
                  />
                  <textarea
                    rows={2}
                    readOnly={!canManageMeetings}
                    value={minutesDraftEn ?? selected.minutesSummaryEn}
                    onChange={(e) => setMinutesDraftEn(e.target.value)}
                    placeholder={pickText('ቃለ-ጉባኤ በእንግሊዝኛ...', 'Minutes summary in English...', lang)}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded"
                  />
                </div>
              </div>

              {/* Resolutions */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {pickText('ውሳኔዎች (Resolutions)', 'Resolutions & Voting', lang)}
                </div>
                {selected.resolutions.map((res) => (
                  <div key={res.id} className="text-xs p-3 bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800 rounded space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono-tabular font-semibold text-emerald-900 dark:text-emerald-300">
                        {res.code} · {res.passed ? 'PASSED' : 'REJECTED'} ({res.votesFor}-{res.votesAgainst}-{res.abstentions})
                      </div>
                      {canManageMeetings && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateMeeting(selected.id, { deleteResolutionId: res.id }).catch((err) =>
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' })
                            )
                          }
                          className="text-red-600 hover:text-red-800"
                          title="Delete resolution"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="ethiopic-text text-slate-800 dark:text-slate-200">
                      {pickText(res.summaryAm, res.summaryEn, lang)}
                    </div>
                  </div>
                ))}
                {canManageMeetings && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={resCode}
                      onChange={(e) => setResCode(e.target.value)}
                      placeholder="RES-01"
                      className="sm:col-span-2 px-2 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="text"
                      value={resSummaryAm}
                      onChange={(e) => setResSummaryAm(e.target.value)}
                      placeholder={pickText('ውሳኔ (አማርኛ)', 'Resolution (Amharic)', lang)}
                      className="sm:col-span-3 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="text"
                      value={resSummaryEn}
                      onChange={(e) => setResSummaryEn(e.target.value)}
                      placeholder={pickText('ውሳኔ (እንግሊዝኛ)', 'Resolution (English)', lang)}
                      className="sm:col-span-3 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="number"
                      min={0}
                      value={resVotesFor}
                      onChange={(e) => setResVotesFor(Number(e.target.value))}
                      title="Votes For"
                      className="sm:col-span-1 px-1.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <input
                      type="number"
                      min={0}
                      value={resVotesAgainst}
                      onChange={(e) => setResVotesAgainst(Number(e.target.value))}
                      title="Votes Against"
                      className="sm:col-span-1 px-1.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!resSummaryAm.trim() && !resSummaryEn.trim()) return;
                        try {
                          await onUpdateMeeting(selected.id, {
                            newResolution: {
                              code: resCode.trim() || undefined,
                              summaryAm: resSummaryAm || resSummaryEn,
                              summaryEn: resSummaryEn || resSummaryAm,
                              votesFor: resVotesFor,
                              votesAgainst: resVotesAgainst,
                              abstentions: 0,
                            },
                          });
                          setResCode('');
                          setResSummaryAm('');
                          setResSummaryEn('');
                        } catch (err) {
                          setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' });
                        }
                      }}
                      className="sm:col-span-2 px-2 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-emerald-800 hover:text-white rounded whitespace-nowrap"
                    >
                      + {pickText('ውሳኔ', 'Resolution', lang)}
                    </button>
                  </div>
                )}
              </div>

              {/* Action Items -> Convert to Workflow Task */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {pickText('የተግባር እርምጃዎች (Action Item Tracker)', 'Action Items → Workflow Tasks', lang)}
                </div>
                {selected.actionItems.map((act) => (
                  <div key={act.id} className="text-xs p-3 border border-slate-200 dark:border-slate-800 rounded flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-medium ethiopic-text">{pickText(act.descriptionAm, act.descriptionEn, lang)}</div>
                      <div className="text-slate-500">
                        {pickText(act.ownerAm, act.ownerEn, lang)} · <DualDateDisplay iso={act.dueDateIso} compact />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {canManageMeetings && (
                        <select
                          value={act.status}
                          onChange={(e) =>
                            void onUpdateMeeting(selected.id, {
                              updateActionItem: {
                                id: act.id,
                                status: e.target.value as MeetingActionItem['status'],
                              },
                            }).catch((err) => setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' }))
                          }
                          className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                        >
                          <option value="Open">Open</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                        </select>
                      )}
                      {act.convertedToTaskId ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>{pickText('ወደ ተግባር ተቀይሯል', 'Tracked', lang)}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateMeeting(selected.id, { convertActionId: act.id }).catch((err) =>
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' })
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5" />
                          <span>{pickText('ወደ ተግባር ቀይር', 'Convert to Task', lang)}</span>
                        </button>
                      )}
                      {canManageMeetings && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateMeeting(selected.id, { deleteActionId: act.id }).catch((err) =>
                              setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' })
                            )
                          }
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                          title="Delete action item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  <input
                    type="text"
                    value={actDescAm}
                    onChange={(e) => setActDescAm(e.target.value)}
                    placeholder={pickText('አዲስ እርምጃ (አማርኛ)', 'New action (Amharic)', lang)}
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <input
                    type="text"
                    value={actDescEn}
                    onChange={(e) => setActDescEn(e.target.value)}
                    placeholder={pickText('አዲስ እርምጃ (እንግሊዝኛ)', 'New action (English)', lang)}
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!actDescAm && !actDescEn) return;
                      try {
                        await onUpdateMeeting(selected.id, {
                          newActionItem: {
                            descriptionAm: actDescAm || actDescEn,
                            descriptionEn: actDescEn || actDescAm,
                            ownerAm: 'ወ/ሮ ትዕግሥት አበበ',
                            ownerEn: 'Tigist Abebe',
                          },
                        });
                        setActDescAm('');
                        setActDescEn('');
                      } catch (err) {
                        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed' });
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-emerald-800 hover:text-white rounded transition-colors"
                  >
                    + {pickText('እርምጃ ጨምር', 'Add Action Item', lang)}
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteMeeting)}
        lang={lang}
        titleEn="Cancel & Delete Meeting"
        titleAm="ስብሰባ ሰርዝ"
        messageEn={`Cancel and remove "${confirmDeleteMeeting?.titleEn}" permanently?`}
        messageAm={`"${confirmDeleteMeeting?.titleAm}" ስብሰባ እስከመጨረሻው ይሰረዝ?`}
        confirmLabelEn="Delete Meeting"
        confirmLabelAm="ስብሰባ ሰርዝ"
        variant="danger"
        onCancel={() => setConfirmDeleteMeeting(null)}
        onConfirm={async () => {
          if (!confirmDeleteMeeting) return;
          try {
            await onDeleteMeeting(confirmDeleteMeeting.id);
            setFeedback({ type: 'success', text: pickText('ስብሰባው ተሰርዟል።', 'Meeting deleted.', lang) });
          } catch (err) {
            setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
          }
        }}
      />
    </div>
  );
};
