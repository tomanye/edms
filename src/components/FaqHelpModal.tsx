import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, HelpCircle, Mail, Phone, Search, ShieldCheck, X } from 'lucide-react';
import type { LanguageMode } from '../types/dms';
import { pickText } from '../lib/i18n';

interface FaqHelpModalProps {
  open: boolean;
  lang: LanguageMode;
  onClose: () => void;
}

interface FaqItem {
  id: string;
  categoryEn: string;
  categoryAm: string;
  questionEn: string;
  questionAm: string;
  answerEn: string;
  answerAm: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-upload-checkout',
    categoryEn: 'Documents',
    categoryAm: 'ሰነዶች',
    questionEn: 'How do I check out a document to prevent conflicting edits?',
    questionAm: 'ተጋጭተው የሚደረጉ ማሻሻያዎችን ለመከላከል ሰነድ እንዴት ቼክ-አውት አደርጋለሁ?',
    answerEn:
      'Open the document detail panel from the Documents module and select Check Out. While locked to your account, other users can still view the record according to their permissions, but version uploads and edits are blocked until you Check In or an administrator releases the lock.',
    answerAm:
      'በሰነዶች ክፍል ውስጥ የሰነዱን ዝርዝር ገጽ ከፍተው «ቼክ-አውት» ይምረጡ። ሰነዱ በእርስዎ መለያ እስከተቆለፈ ድረስ ሌሎች ተጠቃሚዎች በፈቃዳቸው መሠረት ማየት ይችላሉ፤ ነገር ግን ቼክ-ኢን እስኪያደርጉ ወይም አስተዳዳሪ ቁልፉን እስኪፈታ ድረስ አዲስ እትም መጫንና ማስተካከል አይችሉም።',
  },
  {
    id: 'faq-faceted-search',
    categoryEn: 'Search & Filters',
    categoryAm: 'ፍለጋና ማጣሪያዎች',
    questionEn: 'Can I save complex search filters for repeated use?',
    questionAm: 'ተደጋጋሚ ለመጠቀም ውስብስብ የፍለጋ ማጣሪያዎችን ማስቀመጥ እችላለሁ?',
    answerEn:
      'Yes. Use the faceted filter bar in the Documents repository to narrow by department, classification, status, lock state, tags, or date range. Click Save Filter to store it privately for your account or share it with your team if your role allows.',
    answerAm:
      'አዎ። በሰነዶች ማከማቻ ውስጥ ያለውን የማጣሪያ አሞሌ በመጠቀም በክፍል፣ በሚስጥራዊነት ደረጃ፣ በሁኔታ፣ በቁልፍ ሁኔታ፣ በመለያዎች ወይም በቀን ክልል ያጣሩ። «ማጣሪያ አስቀምጥ» የሚለውን በመጫን ለራስዎ በግል ማስቀመጥ ወይም ፈቃድ ካለዎት ለቡድንዎ ማጋራት ይችላሉ።',
  },
  {
    id: 'faq-external-share',
    categoryEn: 'Sharing & Security',
    categoryAm: 'ማጋራትና ደህንነት',
    questionEn: 'How do external share links and token rotation work?',
    questionAm: 'የውጭ ማጋሪያ አገናኞችና የቶከን ቅያሬ እንዴት ይሰራሉ?',
    answerEn:
      'Authorized users can generate time-limited external share links from the Share modal. Links use hashed access tokens and enforce optional expiry dates and download rules. If a link is exposed, use Rotate Link to immediately invalidate the old token and issue a new one.',
    answerAm:
      'ፈቃድ ያላቸው ተጠቃሚዎች ከማጋሪያ መስኮቱ ጊዜ-ገደብ ያላቸው የውጭ ማጋሪያ አገናኞችን መፍጠር ይችላሉ። አገናኞቹ የተመሰጠሩ ቶከኖችን ይጠቀማሉ፤ እንዲሁም የማብቂያ ቀንና የማውረድ ገደቦችን ያስፈጽማሉ። አገናኝ ከተጋለጠ «አገናኝ ቀይር» በመጠቀም የድሮውን ወዲያውኑ ውድቅ ማድረግ ይቻላል።',
  },
  {
    id: 'faq-watermarking',
    categoryEn: 'Sharing & Security',
    categoryAm: 'ማጋራትና ደህንነት',
    questionEn: 'Why do downloaded or previewed records display a watermark?',
    questionAm: 'የሚወርዱ ወይም የሚታዩ ሰነዶች ላይ የውሃ ምልክት (Watermark) ለምን ይታያል?',
    answerEn:
      'Dynamic watermarking embeds the viewer’s identity, timestamp, and classification stamp on protected documents to deter unauthorized distribution and support institutional traceability.',
    answerAm:
      'ተለዋዋጭ የውሃ ምልክት የተጠቃሚውን ማንነት፣ ጊዜና የደህንነት ደረጃ በተጠበቁ ሰነዶች ላይ በማካተት ያልተፈቀደ ስርጭትን ለመከላከልና ተቋማዊ ክትትልን ለማጠናከር ያገለግላል።',
  },
  {
    id: 'faq-signatures',
    categoryEn: 'Workflows',
    categoryAm: 'የሥራ ሂደቶች',
    questionEn: 'How do I configure my digital approval signature?',
    questionAm: 'የዲጂታል ማጽደቂያ ፊርማዬን እንዴት አዘጋጃለሁ?',
    answerEn:
      'Open My Profile from the top-right account menu and switch to the Signature tab. You can draw or upload a signature image once and reuse it across formal approval workflows. Removing the signature clears it immediately.',
    answerAm:
      'ከላይ በስተቀኝ ካለው የተጠቃሚ ዝርዝር «የእኔ መገለጫ» የሚለውን ከፍተው ወደ «ፊርማ» ትር ይሂዱ። ፊርማዎን በመሳል ወይም ምስል በመጫን በመደበኛ የማጽደቅ ሂደቶች ውስጥ መጠቀም ይችላሉ።',
  },
  {
    id: 'faq-dual-calendar',
    categoryEn: 'General',
    categoryAm: 'አጠቃላይ',
    questionEn: 'How does the Ethiopian & Gregorian dual calendar display work?',
    questionAm: 'የኢትዮጵያና የግሪጎሪያን ጥምር ቀን መቁጠሪያ እንዴት ይሰራል?',
    answerEn:
      'All tables, audit logs, and workflow timelines display dual Ethiopian (E.C.) and Gregorian (G.C.) dates. Use the Ge’ez / Arabic numeral switch in the top bar to toggle numeral styles.',
    answerAm:
      'ሁሉም ሠንጠረዦች፣ የኦዲት መዝገቦችና የሥራ ሂደቶች የኢትዮጵያ (ዓ.ም.) እና የግሪጎሪያን (G.C.) ቀኖችን በጥምር ያሳያሉ። በላይኛው አሞሌ የሚገኘውን የቁጥር መቀየሪያ በመጠቀም የግዕዝ ወይም የአረብኛ ቁጥሮችን መምረጥ ይችላሉ።',
  },
  {
    id: 'faq-password-security',
    categoryEn: 'Account & Access',
    categoryAm: 'መለያና መዳረሻ',
    questionEn: 'What are the password requirements when changing my password?',
    questionAm: 'የይለፍ ቃሌን ስቀይር የሚጠበቁት የደህንነት መስፈርቶች ምንድን ናቸው?',
    answerEn:
      'Passwords must meet the institutional minimum length (12 characters by default), include uppercase, lowercase, numbers, and special characters when enforced, avoid matching your username, and cannot reuse your previous password. Go to Account Menu → Change Password to update credentials.',
    answerAm:
      'የይለፍ ቃሎች ተቋማዊውን ዝቅተኛ ርዝመት (በነባሪ 12 ቁምፊዎች) ማሟላት፣ ትልቅ/ትንሽ ፊደላትን፣ ቁጥሮችንና ልዩ ምልክቶችን ማካተት፣ ከተጠቃሚ ስምዎ ጋር አለመመሳሰል እና የቀድሞውን የይለፍ ቃል አለመድገም አለባቸው። ለመቀየር የተጠቃሚ ዝርዝር → የይለፍ ቃል ቀይር ይጠቀሙ።',
  },
  {
    id: 'faq-disposition',
    categoryEn: 'Governance',
    categoryAm: 'አስተዳደርና ተገዢነት',
    questionEn: 'Why can a record not be destroyed during retention disposition?',
    questionAm: 'በማቆያ ጊዜ ማብቂያ ወቅት አንድ ሰነድ ለምን ሊወገድ አይችልም?',
    answerEn:
      'Disposition requires dual-control approval (a requester cannot approve their own request) and is automatically blocked if the record is under an active Legal Hold or currently checked out. Approved disposals generate a SHA-256 Certificate of Destruction.',
    answerAm:
      'የሰነድ ማስወገድ ድርብ-ቁጥጥር ማጽደቅ ይጠይቃል (ጠያቂው የራሱን ጥያቄ ማጽደቅ አይችልም)፤ እንዲሁም ሰነዱ በሕጋዊ እገዳ (Legal Hold) ላይ ከሆነ ወይም ቼክ-አውት ከተደረገ በራስ-ሰር ይታገዳል። የተፈጸሙ ማስወገዶች የSHA-256 የማስወገድ የምስክር ወረቀት ያመነጫሉ።',
  },
];

export const FaqHelpModal: React.FC<FaqHelpModalProps> = ({ open, lang, onClose }) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(FAQ_ITEMS[0].id);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const categories = useMemo(() => {
    const map = new Map<string, { en: string; am: string }>();
    for (const item of FAQ_ITEMS) {
      if (!map.has(item.categoryEn)) {
        map.set(item.categoryEn, { en: item.categoryEn, am: item.categoryAm });
      }
    }
    return Array.from(map.values());
  }, []);

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'ALL' && item.categoryEn !== selectedCategory) {
        return false;
      }
      if (!needle) return true;
      return (
        item.questionEn.toLowerCase().includes(needle) ||
        item.questionAm.toLowerCase().includes(needle) ||
        item.answerEn.toLowerCase().includes(needle) ||
        item.answerAm.toLowerCase().includes(needle) ||
        item.categoryEn.toLowerCase().includes(needle) ||
        item.categoryAm.toLowerCase().includes(needle)
      );
    });
  }, [query, selectedCategory]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faq-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="faq-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight ethiopic-text"
              >
                {pickText('እገዛ እና ተደጋጋሚ ጥያቄዎች', 'Help & Frequently Asked Questions', lang)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 ethiopic-text">
                {pickText(
                  'ስለ MesobDMS የሥራ ሂደቶች፣ ደህንነት እና የሰነድ አስተዳደር ፈጣን መመሪያ።',
                  'Quick guidance for MesobDMS workflows, security, and records governance.',
                  lang
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={pickText('የእገዛ መስኮቱን ዝጋ', 'Close help modal', lang)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Category Tabs */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={pickText(
                'ርዕሶችን ይፈልጉ (ለምሳሌ ቼክ-አውት፣ አገናኝ፣ የይለፍ ቃል፣ ሕጋዊ እገዳ)...',
                'Search topics (e.g. check out, share link, password, legal hold)...',
                lang
              )}
              className="w-full pl-9 pr-9 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-emerald-700 transition-colors"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={pickText('ፍለጋውን አጽዳ', 'Clear search', lang)}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {pickText('ሁሉም ርዕሶች', 'All Topics', lang)} ({FAQ_ITEMS.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.en}
                type="button"
                onClick={() => setSelectedCategory(cat.en)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  selectedCategory === cat.en
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {pickText(cat.am, cat.en, lang)}
              </button>
            ))}
          </div>
        </div>

        {/* Accordion List */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2.5">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 ethiopic-text">
                {pickText('ምንም የሚዛመድ የእገዛ ርዕስ አልተገኘም።', 'No matching help topics found.', lang)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 ethiopic-text">
                {pickText('ሌላ ቃል ይሞክሩ ወይም «ሁሉም ርዕሶች» ይምረጡ።', 'Try a different keyword or select All Topics.', lang)}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isOpen = expandedId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border transition-colors ${
                    isOpen
                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : item.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-start justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 mb-0.5">
                        {pickText(item.categoryAm, item.categoryEn, lang)}
                      </span>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug ethiopic-text">
                        {pickText(item.questionAm, item.questionEn, lang)}
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 mt-1 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-emerald-700 dark:text-emerald-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3.5 pt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 border-t border-emerald-100 dark:border-emerald-900/50 ethiopic-text">
                      <p className="pt-2.5">{pickText(item.answerAm, item.answerEn, lang)}</p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Support Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              support@mesobdms.gov.et
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              +251 11 555 0140
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            {pickText('የአይቲ ድጋፍ · ሰኞ–አርብ 2:30–11:30', 'IT Service Desk · Mon–Fri 08:30–17:30 EAT', lang)}
          </span>
        </div>
      </div>
    </div>
  );
};
