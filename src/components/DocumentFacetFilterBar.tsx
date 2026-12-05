import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Globe,
  Lock,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { EthiopianDatePicker } from './EthiopianDatePicker';
import { pickText } from '../lib/i18n';
import type {
  DocumentFacetCriteria,
  DocumentRecord,
  EthiopianHoliday,
  LanguageMode,
  SavedDocumentFilter,
  UserAccount,
} from '../types/dms';

export const EMPTY_FACETS: DocumentFacetCriteria = {
  keyword: '',
  category: 'All',
  classification: 'All',
  status: 'All',
  department: 'All',
  legalHold: 'all',
  checkoutState: 'all',
  contentFilter: 'all',
  tag: '',
  dateFromIso: '',
  dateToIso: '',
};

export function countActiveFacets(c: DocumentFacetCriteria): number {
  let n = 0;
  if (c.keyword && c.keyword.trim()) n += 1;
  if (c.category && c.category !== 'All') n += 1;
  if (c.classification && c.classification !== 'All') n += 1;
  if (c.status && c.status !== 'All') n += 1;
  if (c.department && c.department !== 'All') n += 1;
  if (c.legalHold && c.legalHold !== 'all') n += 1;
  if (c.checkoutState && c.checkoutState !== 'all') n += 1;
  if (c.contentFilter && c.contentFilter !== 'all') n += 1;
  if (c.tag && c.tag.trim()) n += 1;
  if (c.dateFromIso) n += 1;
  if (c.dateToIso) n += 1;
  return n;
}

interface DocumentFacetFilterBarProps {
  criteria: DocumentFacetCriteria;
  onChange: (next: DocumentFacetCriteria) => void;
  onReset: () => void;
  departments: string[];
  holidays: EthiopianHoliday[];
  savedFilters: SavedDocumentFilter[];
  activeFilterId: string | null;
  onApplySavedFilter: (filter: SavedDocumentFilter) => void;
  onSaveFilter?: (payload: { nameEn: string; isShared: boolean; criteria: DocumentFacetCriteria }) => Promise<void>;
  onDeleteSavedFilter?: (id: string) => Promise<void>;
  activeUser: UserAccount;
  canShareFilter: boolean;
  canDeleteAnyFilter: boolean;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  totalBaseCount: number;
  matchedCount: number;
}

const CATEGORIES: ('All' | DocumentRecord['category'])[] = [
  'All',
  'Directive',
  'Policy',
  'Memo',
  'Contract',
  'Report',
  'SOP Artifact',
];

const CLASSIFICATIONS: ('All' | DocumentRecord['classification'])[] = [
  'All',
  'Public',
  'Internal',
  'Confidential',
  'Restricted',
];

const STATUSES: ('All' | DocumentRecord['status'])[] = [
  'All',
  'Active',
  'In Review',
  'Archived',
];

export const DocumentFacetFilterBar: React.FC<DocumentFacetFilterBarProps> = ({
  criteria,
  onChange,
  onReset,
  departments,
  holidays,
  savedFilters,
  activeFilterId,
  onApplySavedFilter,
  onSaveFilter,
  onDeleteSavedFilter,
  activeUser,
  canShareFilter,
  canDeleteAnyFilter,
  lang,
  useEthiopicNumerals,
  totalBaseCount,
  matchedCount,
}) => {
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [isShared, setIsShared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const visibleSavedFilters = useMemo(
    () => savedFilters.filter((f) => f.isShared || f.ownerId === activeUser.id),
    [savedFilters, activeUser.id]
  );

  const activeCount = countActiveFacets(criteria);

  const patch = (partial: Partial<DocumentFacetCriteria>) => {
    onChange({ ...criteria, ...partial });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveFilter) return;
    if (!filterName.trim()) {
      setSaveError(pickText('የማጣሪያ ስም ያስፈልጋል።', 'Filter name is required.', lang));
      return;
    }
    if (activeCount === 0) {
      setSaveError(pickText('ቢያንስ አንድ መስፈርት ይምረጡ።', 'Choose at least one filter before saving.', lang));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveFilter({
        nameEn: filterName.trim(),
        isShared: canShareFilter && isShared,
        criteria,
      });
      setFilterName('');
      setIsShared(false);
      setShowSaveForm(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save filter.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3.5">
      {/* Saved Filters Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mr-1">
            <Bookmark className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            {pickText('የተቀመጡ ማጣሪያዎች፡', 'Saved Filters:', lang)}
          </span>
          {visibleSavedFilters.length === 0 ? (
            <span className="text-[11px] text-slate-400">
              {pickText('ምንም የለም', 'None saved yet', lang)}
            </span>
          ) : (
            visibleSavedFilters.map((flt) => {
              const isSelected = activeFilterId === flt.id;
              const canRemove = Boolean(
                onDeleteSavedFilter && (flt.ownerId === activeUser.id || canDeleteAnyFilter)
              );
              return (
                <div
                  key={flt.id}
                  className={`inline-flex items-center rounded-md border text-[11px] transition-colors ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onApplySavedFilter(flt)}
                    className="inline-flex items-center gap-1 px-2 py-1"
                    title={
                      flt.isShared
                        ? `Shared filter by ${flt.ownerNameEn}`
                        : 'Personal saved filter'
                    }
                  >
                    {flt.isShared ? (
                      <Globe className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Lock className="w-3 h-3 text-slate-400" />
                    )}
                    <span className="ethiopic-text">{pickText(flt.nameAm, flt.nameEn, lang)}</span>
                  </button>
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedFilter?.(flt.id)}
                      aria-label={`Delete saved filter ${flt.nameEn}`}
                      className="pr-1.5 pl-0.5 py-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px]">
          <span className="text-slate-500 font-mono-tabular">
            {matchedCount} / {totalBaseCount} {pickText('ተዛማጅ', 'shown', lang)}
          </span>
          {onSaveFilter && activeCount > 0 && (
            <button
              type="button"
              onClick={() => setShowSaveForm((s) => !s)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-medium hover:bg-emerald-100"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {pickText('ማጣሪያ አስቀምጥ', 'Save Filter', lang)}
            </button>
          )}
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3 h-3" />
              {pickText('አጽዳ', 'Reset', lang)}
            </button>
          )}
        </div>
      </div>

      {/* Inline Save Filter Form */}
      {showSaveForm && (
        <form
          onSubmit={handleSave}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 px-3 py-2"
        >
          <input
            type="text"
            maxLength={80}
            value={filterName}
            onChange={(e) => {
              setFilterName(e.target.value);
              setSaveError(null);
            }}
            placeholder={pickText('የማጣሪያ ስም (ለምሳሌ፡ የሕግ መመሪያዎች)', 'Filter name (e.g. Q1 Confidential Directives)', lang)}
            className="flex-1 min-w-[200px] px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          {canShareFilter && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700"
              />
              {pickText('ለሁሉም አጋራ', 'Share with org', lang)}
            </label>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-1 rounded bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
          >
            {saving ? '...' : pickText('አስቀምጥ', 'Save', lang)}
          </button>
          <button
            type="button"
            onClick={() => setShowSaveForm(false)}
            className="p-1 text-slate-500 hover:text-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          {saveError && <div className="w-full text-[11px] text-red-600">{saveError}</div>}
        </form>
      )}

      {/* Facet Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('ቁልፍ ቃል / አቃፊ', 'Keyword (Amharic / English)', lang)}
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={criteria.keyword || ''}
              onChange={(e) => patch({ keyword: e.target.value })}
              placeholder={pickText('ርዕስ፣ ቁጥር፣ OCR...', 'Title, ref #, OCR text...', lang)}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('ምድብ', 'Category', lang)}
          </label>
          <select
            value={criteria.category || 'All'}
            onChange={(e) => patch({ category: e.target.value as 'All' | DocumentRecord['category'] })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c === 'All' ? pickText('ሁሉም ምድቦች', 'All Categories', lang) : c}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('የሚስጥራዊነት ደረጃ', 'Classification', lang)}
          </label>
          <select
            value={criteria.classification || 'All'}
            onChange={(e) => patch({ classification: e.target.value as 'All' | DocumentRecord['classification'] })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            {CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>{c === 'All' ? pickText('ሁሉም ደረጃዎች', 'All Classifications', lang) : c}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('ሁኔታ', 'Status', lang)}
          </label>
          <select
            value={criteria.status || 'All'}
            onChange={(e) => patch({ status: e.target.value as 'All' | DocumentRecord['status'] })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s === 'All' ? pickText('ሁሉም ሁኔታዎች', 'All Statuses', lang) : s}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('የሥራ ክፍል', 'Department', lang)}
          </label>
          <select
            value={criteria.department || 'All'}
            onChange={(e) => patch({ department: e.target.value })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="All">{pickText('ሁሉም ክፍሎች', 'All Departments', lang)}</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('ሕጋዊ እገዳ', 'Legal Hold', lang)}
          </label>
          <select
            value={criteria.legalHold || 'all'}
            onChange={(e) => patch({ legalHold: e.target.value as DocumentFacetCriteria['legalHold'] })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{pickText('ሁሉም', 'Any', lang)}</option>
            <option value="only">{pickText('በሕግ የታገዱ ብቻ', 'Under Legal Hold Only', lang)}</option>
            <option value="exclude">{pickText('ያልታገዱ ብቻ', 'Exclude Legal Hold', lang)}</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('የቁልፍ ሁኔታ', 'Checkout Lock', lang)}
          </label>
          <select
            value={criteria.checkoutState || 'all'}
            onChange={(e) => patch({ checkoutState: e.target.value as DocumentFacetCriteria['checkoutState'] })}
            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{pickText('ሁሉም', 'Any', lang)}</option>
            <option value="locked">{pickText('የተቆለፉ ብቻ', 'Checked Out (Any User)', lang)}</option>
            <option value="mine">{pickText('በእኔ የተቆለፉ', 'Checked Out by Me', lang)}</option>
            <option value="unlocked">{pickText('ያልተቆለፉ', 'Unlocked / Available', lang)}</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            {pickText('ፋይል / OCR / መለያ', 'Attachment / Tag', lang)}
          </label>
          <div className="flex gap-1.5">
            <select
              value={criteria.contentFilter || 'all'}
              onChange={(e) => patch({ contentFilter: e.target.value as DocumentFacetCriteria['contentFilter'] })}
              className="w-1/2 px-2 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="all">{pickText('ሁሉም', 'All Files', lang)}</option>
              <option value="pdf">Has PDF</option>
              <option value="ocr">OCR Indexed</option>
            </select>
            <input
              type="text"
              value={criteria.tag || ''}
              onChange={(e) => patch({ tag: e.target.value })}
              placeholder={pickText('መለያ/አቃፊ', 'Tag / folder', lang)}
              className="w-1/2 px-2 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Dual Ethiopian / Gregorian Date Range */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div className="flex items-end gap-1.5">
          <div className="flex-1">
            {criteria.dateFromIso ? (
              <EthiopianDatePicker
                label={pickText('ከቀን (ዓ.ም / GC)', 'Updated From (EC / GC)', lang)}
                valueIso={criteria.dateFromIso}
                onChangeIso={(iso) => patch({ dateFromIso: iso })}
                holidays={holidays}
                lang={lang}
                useEthiopicNumerals={useEthiopicNumerals}
              />
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {pickText('ከቀን (ዓ.ም / GC)', 'Updated From (EC / GC)', lang)}
                </label>
                <button
                  type="button"
                  onClick={() => patch({ dateFromIso: new Date(Date.now() - 90 * 86400_000).toISOString() })}
                  className="w-full text-left px-2.5 py-1.5 text-xs rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:border-emerald-600 hover:text-emerald-700"
                >
                  {pickText('+ የመጀመሪያ ቀን ይምረጡ...', '+ Set start date (Ethiopian / Gregorian)...', lang)}
                </button>
              </div>
            )}
          </div>
          {criteria.dateFromIso && (
            <button
              type="button"
              onClick={() => patch({ dateFromIso: '' })}
              title="Clear start date"
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-end gap-1.5">
          <div className="flex-1">
            {criteria.dateToIso ? (
              <EthiopianDatePicker
                label={pickText('እስከ ቀን (ዓ.ም / GC)', 'Updated To (EC / GC)', lang)}
                valueIso={criteria.dateToIso}
                onChangeIso={(iso) => patch({ dateToIso: iso })}
                holidays={holidays}
                lang={lang}
                useEthiopicNumerals={useEthiopicNumerals}
              />
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {pickText('እስከ ቀን (ዓ.ም / GC)', 'Updated To (EC / GC)', lang)}
                </label>
                <button
                  type="button"
                  onClick={() => patch({ dateToIso: new Date().toISOString() })}
                  className="w-full text-left px-2.5 py-1.5 text-xs rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:border-emerald-600 hover:text-emerald-700"
                >
                  {pickText('+ የመጨረሻ ቀን ይምረጡ...', '+ Set end date (Ethiopian / Gregorian)...', lang)}
                </button>
              </div>
            )}
          </div>
          {criteria.dateToIso && (
            <button
              type="button"
              onClick={() => patch({ dateToIso: '' })}
              title="Clear end date"
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
