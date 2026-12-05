import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Plus,
  Moon,
  Sun,
  Bell,
  Check,
  X,
  ExternalLink,
  AlertTriangle,
  MailCheck,
  MailWarning,
  ScanLine,
  ChevronDown,
  User,
  Settings,
  KeyRound,
  HelpCircle,
  LogOut,
  Power,
} from 'lucide-react';
import { MODULE_NAV, pickText, tLabel, UI_STRINGS } from '../lib/i18n';
import { formatDualDate, getEthiopianFiscalYear } from '../lib/ethiopianCalendar';
import type {
  LanguageMode,
  MainModule,
  NotificationCategory,
  NotificationItem,
  RolePermissionMatrix,
  UserAccount,
} from '../types/dms';

interface TopBarProps {
  activeModule: MainModule;
  activeSubItem: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  lang: LanguageMode;
  onLangChange: (lang: LanguageMode) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  useEthiopicNumerals: boolean;
  onToggleNumerals: () => void;
  canCreateCorrespondence: boolean;
  onOpenComposeCorrespondence: () => void;
  notifications: NotificationItem[];
  onNavigate: (mod: MainModule, sub: string) => void;
  onMarkNotificationRead: (id: string, read: boolean) => Promise<void>;
  onDismissNotification: (id: string) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
  onOpenQrScanner?: () => void;
  activeUser?: UserAccount;
  rolePerms?: RolePermissionMatrix;
  canChangePassword?: boolean;
  isConnected?: boolean;
  onOpenFaq?: () => void;
  onSignOut?: (mode: 'signout' | 'logout') => void;
}

const CATEGORIES: ('All' | NotificationCategory)[] = [
  'All',
  'Workflow Tasks',
  'Incoming Correspondence',
  'Document Review and Approval',
  'Deadline Reminders',
  'Overdue Tasks',
  'System Notifications',
];

export const TopBar: React.FC<TopBarProps> = ({
  activeModule,
  activeSubItem,
  searchQuery,
  onSearchChange,
  lang,
  onLangChange,
  darkMode,
  onToggleDark,
  useEthiopicNumerals,
  onToggleNumerals,
  canCreateCorrespondence,
  onOpenComposeCorrespondence,
  notifications,
  onNavigate,
  onMarkNotificationRead,
  onDismissNotification,
  onMarkAllNotificationsRead,
  onOpenQrScanner,
  activeUser,
  rolePerms,
  canChangePassword = true,
  isConnected,
  onOpenFaq,
  onSignOut,
}) => {
  const [bellOpen, setBellOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [categoryFilter, setCategoryFilter] = useState<'All' | NotificationCategory>('All');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setBellOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOnline = isConnected === undefined ? browserOnline : browserOnline && isConnected;
  const userInitials = (activeUser?.nameEn || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
  const userPosition = activeUser
    ? pickText(
        activeUser.jobTitleAm || rolePerms?.labelAm || activeUser.departmentAm,
        activeUser.jobTitleEn || rolePerms?.labelEn || activeUser.departmentEn,
        lang
      )
    : '';
  const userRoleLabel = rolePerms ? pickText(rolePerms.labelAm, rolePerms.labelEn, lang) : '';
  const showSeparateRole = Boolean(
    userRoleLabel &&
      activeUser &&
      (activeUser.jobTitleEn || activeUser.jobTitleAm) &&
      userRoleLabel !== userPosition
  );

  const mod = MODULE_NAV.find((m) => m.id === activeModule);
  const sub = mod?.subItems.find((s) => s.id === activeSubItem);
  const nowIso = new Date().toISOString();
  const fiscal = getEthiopianFiscalYear(nowIso);

  const activeNotifications = notifications.filter((n) => !n.dismissed);
  const unreadCount = activeNotifications.filter((n) => !n.read).length;
  const urgentUnread = activeNotifications.some((n) => !n.read && n.priority === 'Urgent');

  const filteredDropdown = activeNotifications.filter((n) =>
    categoryFilter === 'All' ? true : n.category === categoryFilter
  );

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
      {/* Primary Top Bar */}
      <div className="h-14 px-6 flex items-center justify-between gap-6">
        {/* Zone 1: Contextual Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
            {mod ? tLabel(mod.label, lang) : activeModule}
          </span>
          <span className="text-slate-300 dark:text-slate-600">/</span>
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            {sub ? tLabel(sub.label, lang) : activeSubItem}
          </span>
        </div>

        {/* Zone 2: Normalized Amharic + English Global Search + Quick QR Scan */}
        <div className="flex-1 max-w-md hidden md:flex items-center relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tLabel(UI_STRINGS.searchPlaceholder, lang)}
            className={`w-full pl-9 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-emerald-700 ${
              onOpenQrScanner ? 'pr-24' : 'pr-3'
            }`}
          />
          {onOpenQrScanner && (
            <button
              type="button"
              onClick={onOpenQrScanner}
              title={pickText('የሰነድ QR ኮድ ቃኝ', 'Scan Document QR Code', lang)}
              className="absolute right-1.5 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded hover:border-emerald-700 transition-colors whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{pickText('QR ቃኝ', 'Scan QR', lang)}</span>
            </button>
          )}
        </div>

        {/* Zone 3: Notification Bell & Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {onOpenQrScanner && (
            <button
              type="button"
              onClick={onOpenQrScanner}
              aria-label="Scan Document QR Code"
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors"
            >
              <ScanLine className="w-4 h-4" />
            </button>
          )}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => {
                setAccountOpen(false);
                setBellOpen((o) => !o);
              }}
              aria-label="Notifications"
              className="relative inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span
                  className={`text-[11px] font-mono-tabular font-bold px-1.5 py-0.5 rounded ${
                    urgentUnread
                      ? 'bg-red-700 text-white'
                      : 'bg-emerald-800 text-white'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 mt-2 w-[420px] max-w-[92vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {pickText('ማሳወቂያዎች', 'Notifications', lang)}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {unreadCount} {pickText('ያልተነበቡ', 'unread', lang)}
                      {urgentUnread ? ` · ${pickText('አስቸኳይ አለ', 'Urgent priority present', lang)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onMarkAllNotificationsRead()}
                      className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline whitespace-nowrap"
                    >
                      {pickText('ሁሉንም አንብብ', 'Mark all read', lang)}
                    </button>
                  </div>
                </div>

                {/* Category Filter Bar */}
                <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2 py-1 text-[11px] rounded whitespace-nowrap transition-colors ${
                        categoryFilter === cat
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Notification List */}
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDropdown.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {pickText('በዚህ ምድብ ማሳወቂያ የለም', 'No notifications in this category.', lang)}
                    </div>
                  ) : (
                    filteredDropdown.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 space-y-1.5 transition-colors ${
                          n.read
                            ? 'bg-white dark:bg-slate-900'
                            : 'bg-emerald-50/40 dark:bg-emerald-950/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium">
                            {n.priority === 'Urgent' && (
                              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-semibold">
                                <AlertTriangle className="w-3 h-3" /> Urgent
                              </span>
                            )}
                            {n.priority === 'High' && (
                              <span className="text-amber-700 dark:text-amber-400 font-semibold">High</span>
                            )}
                            {n.priority === 'Normal' && <span className="text-slate-500">Normal</span>}
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-500 truncate">{n.category}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {n.emailDeliveryStatus === 'Delivered' && (
                              <span title="Email Delivered">
                                <MailCheck className="w-3.5 h-3.5 text-emerald-700" />
                              </span>
                            )}
                            {n.emailDeliveryStatus === 'Failed' && (
                              <span title="Email Delivery Failed">
                                <MailWarning className="w-3.5 h-3.5 text-red-600" />
                              </span>
                            )}
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => onMarkNotificationRead(n.id, true)}
                                title="Mark as read"
                                className="p-1 text-slate-400 hover:text-emerald-700"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDismissNotification(n.id)}
                              title="Dismiss"
                              className="p-1 text-slate-400 hover:text-red-700"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 ethiopic-text">
                          {pickText(n.subjectAm, n.subjectEn, lang)}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 ethiopic-text">
                          {pickText(n.senderAm, n.senderEn, lang)} · <span className="font-mono-tabular">{n.targetRef}</span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] font-mono-tabular text-slate-500">
                            {formatDualDate(n.timestampIso, { useEthiopicNumerals, includeTime: true })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onMarkNotificationRead(n.id, true);
                              onNavigate(n.targetModule, n.targetSubItem);
                              setBellOpen(false);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
                          >
                            <span>{pickText('ክፈት', 'Open Record', lang)}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('notifications', 'center');
                      setBellOpen(false);
                    }}
                    className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
                  >
                    {pickText('ሁሉንም በማሳወቂያ ማዕከል ይመልከቱ', 'Open Notification Center', lang)}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('notifications', 'settings');
                      setBellOpen(false);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    {pickText('ቅንብሮች', 'Preferences', lang)}
                  </button>
                </div>
              </div>
            )}
          </div>

          {canCreateCorrespondence && (
            <button
              type="button"
              onClick={onOpenComposeCorrespondence}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{tLabel(UI_STRINGS.newCorrespondence, lang)}</span>
            </button>
          )}

          {activeUser && (
            <div className="relative" ref={accountRef}>
              <button
                type="button"
                onClick={() => {
                  setBellOpen(false);
                  setAccountOpen((o) => !o);
                }}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label={pickText('የተጠቃሚ መለያ ዝርዝር', 'User account menu', lang)}
                className={`inline-flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  accountOpen || activeModule === 'profile'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-700 text-emerald-900 dark:text-emerald-200'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-700'
                }`}
              >
                <span className="relative inline-flex shrink-0">
                  {activeUser.avatarDataUrl ? (
                    <img
                      src={activeUser.avatarDataUrl}
                      alt={activeUser.nameEn}
                      className="w-7 h-7 rounded-md object-cover"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-md bg-emerald-800 text-white text-[11px] font-bold flex items-center justify-center">
                      {userInitials}
                    </span>
                  )}
                  <span
                    title={
                      isOnline
                        ? pickText('በመስመር ላይ', 'Online', lang)
                        : pickText('ከመስመር ውጭ', 'Offline', lang)
                    }
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                      isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                </span>
                <span className="hidden xl:flex flex-col items-start leading-tight text-left max-w-[136px]">
                  <span className="text-xs font-semibold truncate w-full ethiopic-text">
                    {pickText(activeUser.nameAm, activeUser.nameEn, lang)}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate w-full">
                    {userPosition}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    accountOpen ? 'rotate-180 text-emerald-700 dark:text-emerald-400' : ''
                  }`}
                />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  aria-label={pickText('የተጠቃሚ መለያ አማራጮች', 'User account options', lang)}
                  className="absolute right-0 mt-2 w-72 max-w-[92vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50"
                >
                  {/* User Information Header */}
                  <div className="px-4 py-3.5 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-start gap-3">
                      <span className="relative inline-flex shrink-0 mt-0.5">
                        {activeUser.avatarDataUrl ? (
                          <img
                            src={activeUser.avatarDataUrl}
                            alt={activeUser.nameEn}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <span className="w-11 h-11 rounded-lg bg-emerald-800 text-white text-sm font-bold flex items-center justify-center">
                            {userInitials}
                          </span>
                        )}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-slate-50 dark:ring-slate-950 ${
                            isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate ethiopic-text">
                          {pickText(activeUser.nameAm, activeUser.nameEn, lang)}
                        </div>
                        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate ethiopic-text mt-0.5">
                          {userPosition}
                        </div>
                        {showSeparateRole && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate ethiopic-text">
                            {userRoleLabel}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {activeUser.email}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span
                          className={
                            isOnline
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {isOnline
                            ? pickText('በመስመር ላይ (ዝግጁ)', 'Online · Available', lang)
                            : pickText('ከመስመር ውጭ', 'Offline', lang)}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-slate-400 dark:text-slate-500 truncate max-w-[110px]">
                        @{activeUser.username}
                      </span>
                    </div>
                  </div>

                  {/* Primary Navigation Items */}
                  <div className="py-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigate('profile', 'overview');
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <User className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="ethiopic-text">
                        {pickText('የእኔ መገለጫ', 'My Profile', lang)}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        onNavigate('notifications', 'settings');
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="ethiopic-text">
                        {pickText('ቅንብሮች', 'Settings', lang)}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canChangePassword}
                      title={
                        canChangePassword
                          ? undefined
                          : pickText(
                              'ለዚህ መለያ ሁኔታ የይለፍ ቃል መቀየር አይፈቀድም',
                              'Password change is disabled for inactive or locked accounts',
                              lang
                            )
                      }
                      onClick={() => {
                        if (!canChangePassword) return;
                        setAccountOpen(false);
                        onNavigate('profile', 'security');
                      }}
                      className={`w-full px-4 py-2 text-left text-xs font-medium flex items-center justify-between gap-2.5 transition-colors ${
                        canChangePassword
                          ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 cursor-pointer'
                          : 'text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="ethiopic-text">
                          {pickText('የይለፍ ቃል ቀይር', 'Change Password', lang)}
                        </span>
                      </span>
                      {!canChangePassword && (
                        <span className="text-[10px] text-slate-400">
                          {pickText('የታገደ', 'Restricted', lang)}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        onOpenFaq?.();
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="ethiopic-text">
                        {pickText('ተደጋጋሚ ጥያቄዎች (FAQ)', 'FAQ', lang)}
                      </span>
                    </button>
                  </div>

                  {/* Session Termination Items */}
                  <div className="py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        onSignOut?.('signout');
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="ethiopic-text">
                        {pickText('ውጣ (Signout)', 'Signout', lang)}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        onSignOut?.('logout');
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Power className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span className="ethiopic-text">
                        {pickText('ክፍለ ጊዜ ዘግተህ ውጣ (Logout)', 'Logout', lang)}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Workspace Context Bar */}
      <div className="px-6 py-2 bg-slate-50/80 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300 font-mono-tabular">
          <span>{formatDualDate(nowIso, { useEthiopicNumerals, includeTime: true })}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            {lang === 'am'
              ? `የበጀት ዓመት ${fiscal.efy} ዓ.ም · ሩብ ${fiscal.quarter}`
              : lang === 'en'
              ? `EFY ${fiscal.efy} · Q${fiscal.quarter}`
              : `በጀት ዓመት ${fiscal.efy} (EFY ${fiscal.efy} Q${fiscal.quarter})`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleNumerals}
            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            {useEthiopicNumerals ? '፩፪፫ Ge’ez' : '123 Arabic'}
          </button>

          <div
            role="group"
            aria-label={pickText('የቋንቋ መቀየሪያ', 'Language switch', lang)}
            className="inline-flex items-center p-0.5 bg-slate-200/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            {(
              [
                { id: 'am', label: 'አማ', title: 'አማርኛ (Amharic)' },
                { id: 'en', label: 'En', title: 'English' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={lang === opt.id}
                onClick={() => onLangChange(opt.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 ${
                  lang === opt.id
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
};
