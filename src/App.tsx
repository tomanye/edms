import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SidebarNav } from './components/SidebarNav';
import { TopBar } from './components/TopBar';
import { DashboardModule } from './modules/DashboardModule';
import { DocumentsModule } from './modules/DocumentsModule';
import { CorrespondenceModule } from './modules/CorrespondenceModule';
import { WorkflowsModule } from './modules/WorkflowsModule';
import { NotificationsModule } from './modules/NotificationsModule';
import { SopModule } from './modules/SopModule';
import { MeetingsModule } from './modules/MeetingsModule';
import { ReportsModule } from './modules/ReportsModule';
import { FileManagerModule } from './modules/FileManagerModule';
import { AdminModule } from './modules/AdminModule';
import { ProfileModule } from './modules/ProfileModule';
import { LogIn, ShieldCheck } from 'lucide-react';
import { QrScannerModal } from './components/QrScannerModal';
import { FaqHelpModal } from './components/FaqHelpModal';
import { ExternalShareViewer } from './components/ExternalShareViewer';
import { MODULE_NAV, pickText } from './lib/i18n';
import type {
  CorrespondenceStage,
  DmsState,
  DocumentRecord,
  LanguageMode,
  MainModule,
  PhysicalCustodyStatus,
  RoleId,
  VisualWorkflowDefinition,
  VisualWorkflowExecution,
} from './types/dms';

function extractShareTokenFromLocation(): string | null {
  const match = window.location.pathname.match(/^\/share\/([^/]+)\/?$/);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  const params = new URLSearchParams(window.location.search);
  const qToken = params.get('token');
  return qToken && qToken.trim() ? qToken.trim() : null;
}

export default function App() {
  const [shareRouteToken, setShareRouteToken] = useState<string | null>(() =>
    extractShareTokenFromLocation()
  );
  const [state, setState] = useState<DmsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<MainModule>('dashboard');
  const [activeSubItem, setActiveSubItem] = useState<string>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const normalizeInterfaceLang = useCallback(
    (mode?: LanguageMode): 'am' | 'en' => (mode === 'am' ? 'am' : 'en'),
    []
  );
  const [lang, setLang] = useState<LanguageMode>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [activeRole, setActiveRole] = useState<RoleId>('super_admin');
  const [composeCorrespondenceOpen, setComposeCorrespondenceOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [signedOutMode, setSignedOutMode] = useState<null | 'signout' | 'logout'>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [scannedDocId, setScannedDocId] = useState<string | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [onlinePresence, setOnlinePresence] = useState<Record<string, string[]>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const initializedPrefsRef = useRef(false);

  const activeUser =
    state?.users.find((u) => u.roleId === activeRole) || state?.users[0] || null;
  const activeUserId = activeUser?.id || 'usr-1';

  const fetchState = useCallback(async (userIdParam?: string) => {
    try {
      const uid = userIdParam || activeUserId;
      const res = await fetch(`/api/state?userId=${encodeURIComponent(uid)}`);
      if (!res.ok) throw new Error('Failed to load DMS state');
      const data = (await res.json()) as DmsState;
      setState(data);
      if (!initializedPrefsRef.current && data.settings?.localization) {
        initializedPrefsRef.current = true;
        setLang(normalizeInterfaceLang(data.settings.localization.defaultInterfaceLang));
        setDarkMode(data.settings.localization.defaultTheme === 'dark');
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [activeUserId, normalizeInterfaceLang]);

  useEffect(() => {
    document.documentElement.lang = lang === 'am' ? 'am' : 'en';
  }, [lang]);

  useEffect(() => {
    const onPopState = () => setShareRouteToken(extractShareTokenFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (shareRouteToken) return;
    void fetchState(activeUserId);
  }, [activeUserId, fetchState, shareRouteToken]);

  // Real-time WebSocket connection for state updates and active document presence
  useEffect(() => {
    if (shareRouteToken || signedOutMode) {
      setWsConnected(false);
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/dms`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(JSON.stringify({ type: 'identify', userId: activeUserId }));
      if (activeDocumentId) {
        ws.send(JSON.stringify({ type: 'join_document', documentId: activeDocumentId }));
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };

    ws.onerror = () => {
      setWsConnected(false);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || '{}')) as {
          type?: string;
          presence?: Record<string, string[]>;
          state?: DmsState;
        };
        if (msg.type === 'presence:sync' && msg.presence) {
          setOnlinePresence(msg.presence);
        } else if (msg.type === 'dms:state_updated' && msg.state) {
          setState(msg.state);
        }
      } catch {
        // Ignore malformed socket frames
      }
    };

    return () => {
      setWsConnected(false);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
      wsRef.current = null;
    };
  }, [activeUserId, shareRouteToken, signedOutMode]);

  // Notify WebSocket when active document changes
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (activeDocumentId) {
      ws.send(JSON.stringify({ type: 'join_document', documentId: activeDocumentId }));
    } else {
      ws.send(JSON.stringify({ type: 'leave_document' }));
    }
  }, [activeDocumentId]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const rolePerms =
    state?.rbacMatrix.find((r) => r.roleId === activeRole) || state?.rbacMatrix[0];

  // Guard active module/sub-item when RBAC role changes or permissions are edited
  useEffect(() => {
    if (!rolePerms) return;
    const currentNav = MODULE_NAV.find((m) => m.id === activeModule);
    if (currentNav?.requiredPermission && !currentNav.requiredPermission(rolePerms)) {
      setActiveModule('dashboard');
      setActiveSubItem('overview');
      return;
    }
    if (
      activeModule === 'documents' &&
      (activeSubItem === 'version_history' || activeSubItem === 'doc_audit') &&
      !rolePerms.moduleMatrix.documentVersionHistory.view
    ) {
      setActiveSubItem('all');
    }
    if (
      activeModule === 'admin' &&
      activeSubItem === 'audit_monitoring' &&
      !rolePerms.permissions.auditView &&
      !rolePerms.moduleMatrix.systemAdministration.view
    ) {
      setActiveModule('dashboard');
      setActiveSubItem('overview');
    }
  }, [rolePerms, activeModule, activeSubItem]);

  const mutateApi = async (url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) => {
    const baseActor = activeUser
      ? {
          actorId: activeUser.id,
          actorNameEn: activeUser.nameEn,
          actorNameAm: activeUser.nameAm,
          actorRole: activeRole,
        }
      : {};
    const payload =
      body && typeof body === 'object' && !Array.isArray(body)
        ? { ...baseActor, ...(body as Record<string, unknown>) }
        : body === undefined
        ? baseActor
        : body;

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Operation failed');
    }
    const updated = (await res.json()) as DmsState;
    setState(updated);
  };

  const handleNavigate = (mod: MainModule, sub: string) => {
    setActiveModule(mod);
    setActiveSubItem(sub);
    if (mod !== 'documents') {
      setActiveDocumentId(null);
    }
  };

  const handleOpenSharePreview = (token: string) => {
    const nextUrl = `/share/${encodeURIComponent(token)}`;
    window.history.pushState({ shareToken: token }, '', nextUrl);
    setShareRouteToken(token);
  };

  const handleExitShareViewer = () => {
    window.history.pushState({}, '', '/');
    setShareRouteToken(null);
    if (!state) {
      setLoading(true);
      void fetchState(activeUserId);
    }
  };

  const handleSignOut = async (mode: 'signout' | 'logout') => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(activeUser
            ? {
                actorId: activeUser.id,
                actorNameEn: activeUser.nameEn,
                actorNameAm: activeUser.nameAm,
                actorRole: activeRole,
              }
            : {}),
        }),
      });
    } catch {
      // Proceed with local session cleanup even if network call fails
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.close();
    }
    wsRef.current = null;
    setWsConnected(false);

    try {
      window.sessionStorage.clear();
    } catch {
      // Ignore storage access errors in restricted iframes
    }
    try {
      window.localStorage.clear();
    } catch {
      // Ignore storage access errors in restricted iframes
    }

    setSearchQuery('');
    setActiveDocumentId(null);
    setFaqOpen(false);
    setQrScannerOpen(false);
    setSignedOutMode(mode);
  };

  const handleSignBackIn = () => {
    setSignedOutMode(null);
    setActiveModule('dashboard');
    setActiveSubItem('overview');
    void fetchState(activeUserId);
  };

  if (shareRouteToken) {
    return (
      <ExternalShareViewer
        token={shareRouteToken}
        initialLang={lang}
        onExitToWorkspace={handleExitShareViewer}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !state || !rolePerms || !activeUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg p-6 max-w-md text-center space-y-3">
          <div className="text-sm font-semibold text-red-700 dark:text-red-400">
            {error || 'Unable to connect to MesobDMS backend'}
          </div>
          <button
            type="button"
            onClick={() => void fetchState(activeUserId)}
            className="px-4 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-md"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (signedOutMode) {
    const isLogout = signedOutMode === 'logout';
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-lg flex items-center justify-center border ${
                isLogout
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 ethiopic-text">
                {isLogout
                  ? pickText('ክፍለ ጊዜዎ በደህንነት ተቋርጧል', 'Session Securely Terminated', lang)
                  : pickText('ከስርዓቱ ወጥተዋል', 'You Have Signed Out', lang)}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                MesobDMS · {activeUser.email}
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 ethiopic-text">
            {isLogout
              ? pickText(
                  'የተረጋገጠው ክፍለ ጊዜዎ ተቋርጧል፣ የአካባቢ መረጃዎች ተጽድተዋል እንዲሁም ክስተቱ በኦዲት መዝገብ ውስጥ ተመዝግቧል።',
                  'Your authenticated session has been securely terminated, local session storage has been cleared, and the event has been recorded in the audit log.',
                  lang
                )
              : pickText(
                  'የክፍለ ጊዜ መረጃዎ ተጽድቶ ከMesobDMS በተሳካ ሁኔታ ወጥተዋል። እንደገና ለመቀጠል ከታች ይግቡ።',
                  'Your session data has been cleared and you have signed out of MesobDMS. Sign back in below when you are ready to continue.',
                  lang
                )}
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="signin-role-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              {pickText('መለያ / ሚና ይምረጡ', 'Select Account / Role', lang)}
            </label>
            <select
              id="signin-role-select"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value as RoleId)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-700"
            >
              {state.rbacMatrix.map((role) => {
                const matchedUser = state.users.find((u) => u.roleId === role.roleId);
                return (
                  <option key={role.roleId} value={role.roleId}>
                    {pickText(role.labelAm, role.labelEn, lang)}
                    {matchedUser ? ` — ${pickText(matchedUser.nameAm, matchedUser.nameEn, lang)}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSignBackIn}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span className="ethiopic-text">
              {isLogout
                ? pickText('እንደገና ይግቡ', 'Sign In', lang)
                : pickText('ተመልሰው ይግቡ', 'Sign Back In', lang)}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const actorPayload = {
    actorId: activeUser.id,
    actorNameEn: activeUser.nameEn,
    actorNameAm: activeUser.nameAm,
    actorRole: activeRole,
  };

  const badges: Record<MainModule, number> = {
    dashboard: 0,
    sop: state.sops.filter((s) => !s.isTemplate && !s.myAttested).length,
    documents: state.documents.filter((d) => d.status !== 'Trashed').length,
    correspondence: state.correspondence.filter((c) => !c.isTemplate && c.stage !== 'Closed').length,
    workflows: state.workflows.filter((w) => w.status === 'Pending' || w.status === 'Escalated').length,
    notifications: state.notifications.filter((n) => !n.dismissed && !n.read).length,
    meetings: state.meetings.filter((m) => !m.isTemplate && m.status !== 'Closed').length,
    reports: 0,
    files: state.files.length,
    profile: 0,
    admin: 0,
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <SidebarNav
        activeModule={activeModule}
        activeSubItem={activeSubItem}
        onNavigate={handleNavigate}
        lang={lang}
        activeRole={activeRole}
        rolePerms={rolePerms}
        rbacMatrix={state.rbacMatrix}
        onRoleChange={setActiveRole}
        badges={badges}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          activeSubItem={activeSubItem}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          lang={lang}
          onLangChange={setLang}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          useEthiopicNumerals={state.settings.useEthiopicNumerals}
          onToggleNumerals={() =>
            mutateApi('/api/settings', 'PATCH', {
              useEthiopicNumerals: !state.settings.useEthiopicNumerals,
            })
          }
          canCreateCorrespondence={Boolean(rolePerms.moduleMatrix.correspondence.create)}
          onOpenComposeCorrespondence={() => {
            setActiveModule('correspondence');
            setActiveSubItem('inbox_outgoing');
            setComposeCorrespondenceOpen(true);
          }}
          notifications={state.notifications}
          onNavigate={handleNavigate}
          onMarkNotificationRead={(id, read) => mutateApi(`/api/notifications/${id}`, 'PATCH', { read })}
          onDismissNotification={(id) => mutateApi(`/api/notifications/${id}`, 'PATCH', { dismissed: true })}
          onMarkAllNotificationsRead={() => mutateApi('/api/notifications/mark-all-read', 'POST')}
          onOpenQrScanner={() => setQrScannerOpen(true)}
          activeUser={activeUser}
          rolePerms={rolePerms}
          canChangePassword={activeUser.accountStatus === 'Active'}
          isConnected={wsConnected}
          onOpenFaq={() => setFaqOpen(true)}
          onSignOut={(mode) => void handleSignOut(mode)}
        />

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardModule
              state={state}
              subItem={activeSubItem}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onNavigate={handleNavigate}
              onOpenCompose={() => {
                setActiveModule('correspondence');
                setActiveSubItem('inbox_outgoing');
                setComposeCorrespondenceOpen(true);
              }}
              onAttestSop={(id) =>
                mutateApi(`/api/sops/${id}`, 'PATCH', {
                  action: 'attest',
                  ...actorPayload,
                })
              }
              onCreateAnnouncement={(payload) => mutateApi('/api/announcements', 'POST', payload)}
              onUpdateAnnouncement={(id, patch) => mutateApi(`/api/announcements/${id}`, 'PATCH', patch)}
              onDeleteAnnouncement={(id) => mutateApi(`/api/announcements/${id}`, 'DELETE')}
            />
          )}

          {activeModule === 'documents' && (
            <DocumentsModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onlinePresence={onlinePresence}
              onActiveDocumentChange={setActiveDocumentId}
              onCreateDocument={(payload) =>
                mutateApi('/api/documents', 'POST', {
                  ...payload,
                  ownerId: activeUser.id,
                  ownerNameEn: activeUser.nameEn,
                  ownerNameAm: activeUser.nameAm,
                  departmentEn: activeUser.departmentEn,
                  departmentAm: activeUser.departmentAm,
                  actorId: activeUser.id,
                  actorRole: activeRole,
                })
              }
              onUpdateDocument={(id, patch) =>
                mutateApi(`/api/documents/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteDocumentPermanent={(id) =>
                mutateApi(`/api/documents/${id}`, 'DELETE', actorPayload)
              }
              onBulkDocumentAction={async (payload) => {
                const res = await fetch('/api/documents/bulk', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...payload, ...actorPayload }),
                });
                const data = (await res.json()) as {
                  error?: string;
                  summary?: { processed: number; skipped: Array<{ id: string; refNumber: string; reason: string }> };
                  state?: DmsState;
                };
                if (!res.ok) {
                  throw new Error(data.error || 'Bulk action failed');
                }
                if (data.state) {
                  setState(data.state);
                }
                return data.summary || { processed: 0, skipped: [] };
              }}
              onCopyDocument={(id, folderPath) =>
                mutateApi(`/api/documents/${id}/copy`, 'POST', {
                  folderPath,
                  ...actorPayload,
                })
              }
              onUploadRevision={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/versions`, 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onRestoreVersion={(docId, versionId) =>
                mutateApi(`/api/documents/${docId}/versions/${versionId}/restore`, 'POST', actorPayload)
              }
              onLogDocumentAudit={(docId, action, detailsEn, detailsAm) =>
                mutateApi(`/api/documents/${docId}/audit-event`, 'POST', {
                  action,
                  detailsEn,
                  detailsAm,
                  ...actorPayload,
                })
              }
              activeUser={activeUser}
              externalSelectedDocId={scannedDocId}
              onOpenQrScanner={() => setQrScannerOpen(true)}
              onScanDocument={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/scan`, 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onSignDocument={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/sign`, 'POST', {
                  ...payload,
                  actorTitleEn: activeUser.jobTitleEn || rolePerms.labelEn,
                  actorTitleAm: activeUser.jobTitleAm || rolePerms.labelAm,
                  ...actorPayload,
                })
              }
              onCreateSignatureWorkflow={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/signature-workflows`, 'POST', payload)
              }
              onRespondSignatureStage={(docId, wfId, payload) =>
                mutateApi(`/api/documents/${docId}/signature-workflows/${wfId}/respond`, 'POST', payload)
              }
              onRemindSignatureWorkflow={(docId, wfId) =>
                mutateApi(`/api/documents/${docId}/signature-workflows/${wfId}/remind`, 'POST')
              }
              onDeleteSignatureWorkflow={(docId, wfId) =>
                mutateApi(`/api/documents/${docId}/signature-workflows/${wfId}`, 'DELETE')
              }
              onUpdateProfileSignature={(userId, signatureDataUrl) =>
                mutateApi(`/api/users/${userId}/signature`, 'PATCH', {
                  signatureDataUrl,
                  ...actorPayload,
                })
              }
              onUpdateWatermark={(watermark) =>
                mutateApi('/api/settings', 'PATCH', {
                  watermark,
                  section: 'pdf_watermark',
                })
              }
              onStateSynced={setState}
              onCheckOutDocument={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/checkout`, 'POST', payload)
              }
              onCheckInDocument={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/checkin`, 'POST', payload)
              }
              onForceUnlockDocument={(docId, reasonEn) =>
                mutateApi(`/api/documents/${docId}/force-unlock`, 'POST', { reasonEn })
              }
              onSaveDocumentFilter={(payload) =>
                mutateApi('/api/saved-filters', 'POST', payload)
              }
              onDeleteSavedDocumentFilter={(id) =>
                mutateApi(`/api/saved-filters/${id}`, 'DELETE')
              }
              onAddShare={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/shares`, 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateShare={(docId, shareId, patch) =>
                mutateApi(`/api/documents/${docId}/shares/${shareId}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onRevokeShare={(docId, shareId) =>
                mutateApi(`/api/documents/${docId}/shares/${shareId}`, 'DELETE', actorPayload)
              }
              onUpdateLinkShare={(docId, patch) =>
                mutateApi(`/api/documents/${docId}/link-share`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onRotateLinkToken={(docId) =>
                mutateApi(`/api/documents/${docId}/link-share/rotate`, 'POST', actorPayload)
              }
              onPreviewShareLink={handleOpenSharePreview}
              onAddAnnotation={(docId, payload) =>
                mutateApi(`/api/documents/${docId}/annotations`, 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateAnnotation={(docId, annId, patch) =>
                mutateApi(`/api/documents/${docId}/annotations/${annId}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteAnnotation={(docId, annId) =>
                mutateApi(`/api/documents/${docId}/annotations/${annId}`, 'DELETE', actorPayload)
              }
              onReplyAnnotation={(docId, annId, text) =>
                mutateApi(`/api/documents/${docId}/annotations/${annId}/replies`, 'POST', {
                  text,
                  ...actorPayload,
                })
              }
              onRunOcr={async (payload) => {
                const res = await fetch('/api/documents/ocr', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...payload,
                    ...actorPayload,
                  }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  throw new Error(data.error || 'OCR extraction failed');
                }
                if (data.state) {
                  setState(data.state as DmsState);
                }
                return {
                  ocr: data.ocr,
                  createdOrUpdatedDocId: data.createdOrUpdatedDocId,
                };
              }}
            />
          )}

          {activeModule === 'correspondence' && (
            <CorrespondenceModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              composeOpen={composeCorrespondenceOpen}
              onSetComposeOpen={setComposeCorrespondenceOpen}
              onCreateCorrespondence={(payload) =>
                mutateApi('/api/correspondence', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateCorrespondence={(id, patch) =>
                mutateApi(`/api/correspondence/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteCorrespondence={(id) =>
                mutateApi(`/api/correspondence/${id}`, 'DELETE', actorPayload)
              }
              onTransitionStage={(id, nextStage: CorrespondenceStage) =>
                mutateApi(`/api/correspondence/${id}/transition`, 'PATCH', {
                  nextStage,
                  ...actorPayload,
                })
              }
              onBulkTransition={(ids, nextStage: CorrespondenceStage) =>
                mutateApi('/api/correspondence/bulk', 'POST', {
                  ids,
                  nextStage,
                  ...actorPayload,
                })
              }
            />
          )}

          {activeModule === 'workflows' && (
            <WorkflowsModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onCreateWorkflow={(payload) =>
                mutateApi('/api/workflows', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateWorkflow={(id, patch) =>
                mutateApi(`/api/workflows/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteWorkflow={(id) =>
                mutateApi(`/api/workflows/${id}`, 'DELETE', actorPayload)
              }
              onWorkflowDecision={(id, decision, delegatedToId, note) =>
                mutateApi(`/api/workflows/${id}/action`, 'PATCH', {
                  decision,
                  delegatedToId,
                  note,
                  ...actorPayload,
                })
              }
              onEvaluateSla={async () => {
                const res = await fetch('/api/workflows/sla/evaluate', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(actorPayload),
                });
                const data = (await res.json()) as {
                  error?: string;
                  summary?: { checked: number; warned: number; breached: number; updatedIds: string[] };
                  state?: DmsState;
                };
                if (!res.ok) {
                  throw new Error(data.error || 'SLA evaluation failed');
                }
                if (data.state) {
                  setState(data.state);
                }
                return data.summary || { checked: 0, warned: 0, breached: 0, updatedIds: [] };
              }}
              onCreateSlaRule={(payload) =>
                mutateApi('/api/sla-rules', 'POST', payload)
              }
              onUpdateSlaRule={(id, patch) =>
                mutateApi(`/api/sla-rules/${id}`, 'PATCH', patch)
              }
              onDeleteSlaRule={(id) =>
                mutateApi(`/api/sla-rules/${id}`, 'DELETE')
              }
              onNavigate={handleNavigate}
              onCreateVisualWorkflow={async (payload) => {
                const res = await fetch('/api/visual-workflows', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...payload, ...actorPayload }),
                });
                const data = (await res.json()) as {
                  error?: string;
                  workflow?: VisualWorkflowDefinition;
                  state?: DmsState;
                };
                if (!res.ok) throw new Error(data.error || 'Failed to create workflow');
                if (data.state) setState(data.state);
                return data.workflow || null;
              }}
              onSaveVisualWorkflow={(id, patch) =>
                mutateApi(`/api/visual-workflows/${id}`, 'PATCH', patch)
              }
              onPublishVisualWorkflow={(id, payload) =>
                mutateApi(`/api/visual-workflows/${id}/publish`, 'POST', payload)
              }
              onDuplicateVisualWorkflow={async (id) => {
                const res = await fetch(`/api/visual-workflows/${id}/duplicate`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(actorPayload),
                });
                const data = (await res.json()) as {
                  error?: string;
                  workflow?: VisualWorkflowDefinition;
                  state?: DmsState;
                };
                if (!res.ok) throw new Error(data.error || 'Failed to duplicate workflow');
                if (data.state) setState(data.state);
                return data.workflow || null;
              }}
              onRestoreVisualWorkflowVersion={(id, version) =>
                mutateApi(`/api/visual-workflows/${id}/restore-version`, 'POST', { version })
              }
              onDeleteVisualWorkflow={(id) =>
                mutateApi(`/api/visual-workflows/${id}`, 'DELETE', actorPayload)
              }
              onExecuteVisualWorkflow={async (id, payload) => {
                const res = await fetch(`/api/visual-workflows/${id}/execute`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...payload, ...actorPayload }),
                });
                const data = (await res.json()) as {
                  error?: string;
                  execution?: VisualWorkflowExecution;
                  state?: DmsState;
                };
                if (!res.ok) throw new Error(data.error || 'Failed to start workflow execution');
                if (data.state) setState(data.state);
                return data.execution || null;
              }}
              onAdvanceVisualExecution={(execId, payload) =>
                mutateApi(`/api/visual-workflow-executions/${execId}/advance`, 'POST', payload)
              }
              onCancelVisualExecution={(execId, reason) =>
                mutateApi(`/api/visual-workflow-executions/${execId}/cancel`, 'POST', { reason })
              }
            />
          )}

          {activeModule === 'notifications' && (
            <NotificationsModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onNavigate={handleNavigate}
              onMarkRead={(id, read) => mutateApi(`/api/notifications/${id}`, 'PATCH', { read })}
              onDismiss={(id) => mutateApi(`/api/notifications/${id}`, 'PATCH', { dismissed: true })}
              onDeleteNotification={(id) => mutateApi(`/api/notifications/${id}`, 'DELETE')}
              onMarkAllRead={() => mutateApi('/api/notifications/mark-all-read', 'POST')}
              onSimulateNotification={(payload) => mutateApi('/api/notifications/simulate', 'POST', payload)}
              onCreateEmailTemplate={(payload) => mutateApi('/api/email-templates', 'POST', payload)}
              onUpdateEmailTemplate={(id, patch) => mutateApi(`/api/email-templates/${id}`, 'PATCH', patch)}
              onDeleteEmailTemplate={(id) => mutateApi(`/api/email-templates/${id}`, 'DELETE')}
              onRetryEmailLog={(id) => mutateApi(`/api/email-logs/${id}/retry`, 'POST')}
              onDeleteEmailLog={(id) => mutateApi(`/api/email-logs/${id}`, 'DELETE')}
              onSavePreferences={(preferences) =>
                mutateApi('/api/notification-preferences', 'PATCH', { preferences })
              }
            />
          )}

          {activeModule === 'sop' && (
            <SopModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onCreateSop={(payload) =>
                mutateApi('/api/sops', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateSop={(id, patch) =>
                mutateApi(`/api/sops/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteSop={(id) =>
                mutateApi(`/api/sops/${id}`, 'DELETE', actorPayload)
              }
              onSopAction={(id, action) =>
                mutateApi(`/api/sops/${id}`, 'PATCH', {
                  action,
                  ...actorPayload,
                })
              }
              onCreateException={(payload) =>
                mutateApi('/api/sop-exceptions', 'POST', {
                  ...payload,
                  requestedByEn: activeUser.nameEn,
                  requestedByAm: activeUser.nameAm,
                })
              }
              onUpdateException={(id, patch) =>
                mutateApi(`/api/sop-exceptions/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteException={(id) =>
                mutateApi(`/api/sop-exceptions/${id}`, 'DELETE', actorPayload)
              }
            />
          )}

          {activeModule === 'meetings' && (
            <MeetingsModule
              state={state}
              subItem={activeSubItem}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onCreateCommittee={(payload) =>
                mutateApi('/api/committees', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateCommittee={(id, patch) =>
                mutateApi(`/api/committees/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onDeleteCommittee={(id) =>
                mutateApi(`/api/committees/${id}`, 'DELETE', actorPayload)
              }
              onCreateMeeting={(payload) =>
                mutateApi('/api/meetings', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateMeeting={(id, payload) => mutateApi(`/api/meetings/${id}`, 'PATCH', payload)}
              onDeleteMeeting={(id) =>
                mutateApi(`/api/meetings/${id}`, 'DELETE', actorPayload)
              }
            />
          )}

          {activeModule === 'reports' && (
            <ReportsModule
              state={state}
              subItem={activeSubItem}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              activeUser={activeUser}
              onLogReportExport={(payload) =>
                mutateApi('/api/reports/export-audit', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
            />
          )}

          {activeModule === 'files' && (
            <FileManagerModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              onUploadFile={(payload) =>
                mutateApi('/api/files', 'POST', {
                  ...payload,
                  ...actorPayload,
                })
              }
              onUpdateFile={(id, patch) =>
                mutateApi(`/api/files/${id}`, 'PATCH', {
                  ...patch,
                  ...actorPayload,
                })
              }
              onCopyFile={(id, folderPath) =>
                mutateApi(`/api/files/${id}/copy`, 'POST', {
                  folderPath,
                  ...actorPayload,
                })
              }
              onShortcutFile={(id, folderPath) =>
                mutateApi(`/api/files/${id}/shortcut`, 'POST', {
                  folderPath,
                  ...actorPayload,
                })
              }
              onDeleteFile={(id) => mutateApi(`/api/files/${id}`, 'DELETE', actorPayload)}
            />
          )}

          {activeModule === 'admin' && (
            <AdminModule
              state={state}
              subItem={activeSubItem}
              searchQuery={searchQuery}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              rolePerms={rolePerms}
              activeUser={activeUser}
              onNavigate={handleNavigate}
              onAddHoliday={(payload) => mutateApi('/api/holidays', 'POST', payload)}
              onUpdateHoliday={(id, patch) => mutateApi(`/api/holidays/${id}`, 'PATCH', patch)}
              onDeleteHoliday={(id) => mutateApi(`/api/holidays/${id}`, 'DELETE')}
              onCreateDepartment={(payload) => mutateApi('/api/departments', 'POST', payload)}
              onUpdateDepartment={(id, patch) => mutateApi(`/api/departments/${id}`, 'PATCH', patch)}
              onDeleteDepartment={(id) => mutateApi(`/api/departments/${id}`, 'DELETE')}
              onUpdateSettings={(patch) => mutateApi('/api/settings', 'PATCH', patch)}
              onResetSettings={(section) => mutateApi('/api/settings/reset', 'POST', { section })}
              onTestSmtp={(payload) => mutateApi('/api/settings/test-smtp', 'POST', payload)}
              onImportSettings={(config) => mutateApi('/api/settings/import', 'POST', { config })}
              onSyncUiPreferences={(nextLang, nextTheme) => {
                setLang(normalizeInterfaceLang(nextLang));
                setDarkMode(nextTheme === 'dark');
              }}
              onCreateUser={(payload) => mutateApi('/api/users', 'POST', payload)}
              onUpdateUser={(id, patch) => mutateApi(`/api/users/${id}`, 'PATCH', patch)}
              onDeleteUser={(id) => mutateApi(`/api/users/${id}`, 'DELETE')}
              onUpdateAdConfig={(patch) => mutateApi('/api/ad/config', 'PATCH', patch)}
              onTriggerAdSync={() => mutateApi('/api/ad/sync', 'POST')}
              onAddAdMapping={(payload) => mutateApi('/api/ad/mappings', 'POST', payload)}
              onUpdateAdMapping={(id, patch) => mutateApi(`/api/ad/mappings/${id}`, 'PATCH', patch)}
              onDeleteAdMapping={(id) => mutateApi(`/api/ad/mappings/${id}`, 'DELETE')}
              onCreateRole={(payload) => mutateApi('/api/roles', 'POST', payload)}
              onUpdateRoleMatrix={(roleId, payload) => mutateApi(`/api/roles/${roleId}`, 'PATCH', payload)}
              onDeleteRole={(roleId) => mutateApi(`/api/roles/${roleId}`, 'DELETE')}
              onCreateArchivePolicy={(payload) => mutateApi('/api/archive-policies', 'POST', payload)}
              onUpdateArchivePolicy={(id, patch) => mutateApi(`/api/archive-policies/${id}`, 'PATCH', patch)}
              onDeleteArchivePolicy={(id) => mutateApi(`/api/archive-policies/${id}`, 'DELETE')}
              onEvaluateArchivePolicies={async (dryRun) => {
                const res = await fetch('/api/archive-policies/evaluate', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ dryRun, ...actorPayload }),
                });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Archive policy evaluation failed.');
                }
                if (data.state) {
                  setState(data.state);
                }
                return data.summary;
              }}
              onCreateDispositionRequest={(payload) =>
                mutateApi('/api/disposition/requests', 'POST', payload)
              }
              onReviewDispositionRequest={(id, payload) =>
                mutateApi(`/api/disposition/requests/${id}/review`, 'POST', payload)
              }
              onExecuteDispositionRequest={(id, payload) =>
                mutateApi(`/api/disposition/requests/${id}/execute`, 'POST', payload || {})
              }
            />
          )}

          {activeModule === 'profile' && (
            <ProfileModule
              state={state}
              activeUser={activeUser}
              rolePerms={rolePerms}
              subItem={activeSubItem}
              lang={lang}
              useEthiopicNumerals={state.settings.useEthiopicNumerals}
              onNavigate={handleNavigate}
              onUpdateProfile={(userId, payload) =>
                mutateApi(`/api/users/${userId}/profile`, 'PATCH', payload)
              }
              onUpdateSignature={(userId, signatureDataUrl) =>
                mutateApi(`/api/users/${userId}/signature`, 'PATCH', {
                  storedSignatureDataUrl: signatureDataUrl,
                })
              }
              onChangePassword={(userId, payload) =>
                mutateApi(`/api/users/${userId}/password`, 'POST', payload)
              }
            />
          )}
        </main>
      </div>

      {qrScannerOpen && (
        <QrScannerModal
          documents={state.documents}
          lang={lang}
          useEthiopicNumerals={state.settings.useEthiopicNumerals}
          onClose={() => setQrScannerOpen(false)}
          onSelectAndOpenDocument={(docId) => {
            setScannedDocId(docId);
            setActiveModule('documents');
            setActiveSubItem('all');
          }}
          onLogScanCustody={(docId, payload: { status: PhysicalCustodyStatus; locationEn: string; locationAm: string; scanMethod: string }) =>
            mutateApi(`/api/documents/${docId}/scan`, 'POST', {
              ...payload,
              ...actorPayload,
            })
          }
        />
      )}

      <FaqHelpModal open={faqOpen} lang={lang} onClose={() => setFaqOpen(false)} />
    </div>
  );
}
