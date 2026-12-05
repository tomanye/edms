import React, { useMemo, useState } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileWarning,
  Lock,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DualDateDisplay } from '../../components/DualDateDisplay';
import { StatusBanner, type StatusFeedback } from '../../components/StatusBanner';
import { amharicIncludes } from '../../lib/amharic';
import { pickText } from '../../lib/i18n';
import type {
  DestructionCertificate,
  DispositionActionType,
  DispositionRequest,
  DocumentRecord,
  LanguageMode,
  UserAccount,
} from '../../types/dms';

interface RecordsDispositionViewProps {
  documents: DocumentRecord[];
  requests: DispositionRequest[];
  certificates: DestructionCertificate[];
  activeUser: UserAccount;
  canNominate: boolean;
  canApprove: boolean;
  canExecute: boolean;
  lang: LanguageMode;
  useEthiopicNumerals: boolean;
  onCreateRequest: (payload: {
    documentId: string;
    dispositionAction: DispositionActionType;
    reasonEn: string;
  }) => Promise<void>;
  onReviewRequest: (
    id: string,
    payload: { decision: 'approve' | 'reject'; commentEn?: string }
  ) => Promise<void>;
  onExecuteRequest: (id: string, payload?: { methodEn?: string }) => Promise<void>;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadCertificateHtml(cert: DestructionCertificate) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(cert.certificateNumber)} - Certificate of Records Disposition</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px; }
  .sheet { max-width: 780px; margin: 0 auto; background: #ffffff; border: 2px solid #065f46; border-radius: 8px; padding: 36px 42px; }
  .header { border-bottom: 2px solid #e2e8f0; padding-bottom: 18px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .org { font-size: 13px; font-weight: 700; color: #065f46; text-transform: uppercase; letter-spacing: 0.04em; }
  .title { font-size: 22px; font-weight: 800; margin: 6px 0 2px; color: #0f172a; }
  .sub { font-size: 12px; color: #475569; }
  .badge { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 700; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; padding: 6px 10px; border-radius: 6px; white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0 22px; font-size: 12px; }
  th, td { text-align: left; padding: 9px 12px; border: 1px solid #e2e8f0; vertical-align: top; }
  th { width: 32%; background: #f8fafc; color: #334155; font-weight: 600; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; font-size: 11px; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 28px; }
  .sig-box { border-top: 1px solid #94a3b8; padding-top: 8px; font-size: 11px; color: #334155; }
  .sig-name { font-weight: 700; color: #0f172a; font-size: 12px; }
  .hash-box { margin-top: 24px; padding: 12px 14px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11px; }
  @media print { body { background: #fff; padding: 0; } .sheet { border-width: 1px; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="org">${escapeHtml(cert.organizationNameEn)}</div>
        <div class="sub">${escapeHtml(cert.organizationNameAm)}</div>
        <div class="title">Certificate of Records Disposition</div>
        <div class="sub">Official Dual-Control Attestation · Action: ${escapeHtml(cert.dispositionAction)}</div>
      </div>
      <div class="badge">${escapeHtml(cert.certificateNumber)}</div>
    </div>

    <table>
      <tr><th>Disposition Request</th><td class="mono">${escapeHtml(cert.requestNumber)}</td></tr>
      <tr><th>Document Reference</th><td class="mono">${escapeHtml(cert.documentRefNumber)} (v${escapeHtml(cert.originalVersion)})</td></tr>
      <tr><th>Document Title (EN)</th><td>${escapeHtml(cert.documentTitleEn)}</td></tr>
      <tr><th>Document Title (AM)</th><td>${escapeHtml(cert.documentTitleAm)}</td></tr>
      <tr><th>Category / Classification</th><td>${escapeHtml(cert.category)} · ${escapeHtml(cert.classification)}</td></tr>
      <tr><th>Originating Department</th><td>${escapeHtml(cert.departmentEn)}</td></tr>
      <tr><th>Retention Schedule</th><td>${escapeHtml(String(cert.retentionYears))} year(s) (Created ${escapeHtml(cert.originalCreatedAtIso.slice(0, 10))})</td></tr>
      <tr><th>Disposition Action</th><td><strong>${escapeHtml(cert.dispositionAction)}</strong></td></tr>
      <tr><th>Execution Method</th><td>${escapeHtml(cert.methodEn)}</td></tr>
      <tr><th>Justification</th><td>${escapeHtml(cert.reasonEn)}</td></tr>
      <tr><th>Executed At (UTC)</th><td class="mono">${escapeHtml(cert.executedAtIso)}</td></tr>
      <tr><th>Original Record Checksum</th><td class="mono">${escapeHtml(cert.originalChecksum)}</td></tr>
    </table>

    <div class="sigs">
      <div class="sig-box">
        <div>Nominated By</div>
        <div class="sig-name">${escapeHtml(cert.requestedByNameEn)}</div>
      </div>
      <div class="sig-box">
        <div>Dual-Control Approved By</div>
        <div class="sig-name">${escapeHtml(cert.approvedByNameEn)}</div>
      </div>
      <div class="sig-box">
        <div>Executed &amp; Certified By</div>
        <div class="sig-name">${escapeHtml(cert.executedByNameEn)}</div>
      </div>
    </div>

    <div class="hash-box">
      <strong>Tamper-Evident Certificate Digest (SHA-256):</strong><br />
      <span class="mono">${escapeHtml(cert.certificateHash)}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cert.certificateNumber}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const RecordsDispositionView: React.FC<RecordsDispositionViewProps> = ({
  documents,
  requests,
  certificates,
  activeUser,
  canNominate,
  canApprove,
  canExecute,
  lang,
  useEthiopicNumerals,
  onCreateRequest,
  onReviewRequest,
  onExecuteRequest,
}) => {
  const [tab, setTab] = useState<'eligible' | 'queue' | 'certificates'>('eligible');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | DispositionRequest['status']>('All');
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const [busy, setBusy] = useState(false);

  // Nomination modal state
  const [nominateDoc, setNominateDoc] = useState<DocumentRecord | null>(null);
  const [nomAction, setNomAction] = useState<DispositionActionType>('Destroy');
  const [nomReason, setNomReason] = useState('');

  // Reject comment modal state
  const [rejectTarget, setRejectTarget] = useState<DispositionRequest | null>(null);
  const [rejectComment, setRejectComment] = useState('');

  // Execute confirm dialog state
  const [executeTarget, setExecuteTarget] = useState<DispositionRequest | null>(null);

  // View certificate modal state
  const [viewingCert, setViewingCert] = useState<DestructionCertificate | null>(null);

  const openRequestByDocId = useMemo(() => {
    const map = new Map<string, DispositionRequest>();
    for (const r of requests) {
      if (r.status === 'Pending Approval' || r.status === 'Approved') {
        map.set(r.documentId, r);
      }
    }
    return map;
  }, [requests]);

  const enrichedDocs = useMemo(() => {
    const nowMs = Date.now();
    return documents
      .map((doc) => {
        const createdMs = Date.parse(doc.createdAtIso || doc.updatedAtIso);
        const expiryMs = Number.isFinite(createdMs)
          ? createdMs + Math.max(1, doc.retentionYears || 1) * 365.25 * 24 * 3600 * 1000
          : nowMs;
        const daysRemaining = Math.round((expiryMs - nowMs) / (24 * 3600 * 1000));
        const lock =
          doc.checkedOutBy &&
          (!doc.checkedOutBy.expiresAtIso || Date.parse(doc.checkedOutBy.expiresAtIso) > nowMs)
            ? doc.checkedOutBy
            : null;
        const retentionState: 'expired' | 'due_soon' | 'active' =
          daysRemaining <= 0 ? 'expired' : daysRemaining <= 180 ? 'due_soon' : 'active';
        return { doc, expiryIso: new Date(expiryMs).toISOString(), daysRemaining, retentionState, lock };
      })
      .filter(({ doc }) => {
        if (!search.trim()) return true;
        return (
          amharicIncludes(doc.titleEn, search) ||
          amharicIncludes(doc.titleAm, search) ||
          amharicIncludes(doc.refNumber, search) ||
          amharicIncludes(doc.departmentEn, search)
        );
      })
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [documents, search]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!search.trim()) return true;
      return (
        amharicIncludes(r.requestNumber, search) ||
        amharicIncludes(r.documentRefNumber, search) ||
        amharicIncludes(r.documentTitleEn, search) ||
        amharicIncludes(r.documentTitleAm, search)
      );
    });
  }, [requests, statusFilter, search]);

  const filteredCerts = useMemo(() => {
    return certificates.filter((c) => {
      if (!search.trim()) return true;
      return (
        amharicIncludes(c.certificateNumber, search) ||
        amharicIncludes(c.documentRefNumber, search) ||
        amharicIncludes(c.documentTitleEn, search) ||
        amharicIncludes(c.documentTitleAm, search)
      );
    });
  }, [certificates, search]);

  const pendingCount = requests.filter((r) => r.status === 'Pending Approval').length;
  const approvedCount = requests.filter((r) => r.status === 'Approved').length;
  const expiredCount = enrichedDocs.filter((d) => d.retentionState === 'expired' && !d.doc.legalHold).length;
  const holdCount = documents.filter((d) => d.legalHold).length;

  const handleSubmitNomination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nominateDoc || !nomReason.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onCreateRequest({
        documentId: nominateDoc.id,
        dispositionAction: nomAction,
        reasonEn: nomReason.trim(),
      });
      setFeedback({
        type: 'success',
        text: pickText(
          `${nominateDoc.refNumber} ለማስወገድ ቀርቧል። ሁለተኛ አጽዳቂ ያስፈልጋል።`,
          `Nominated ${nominateDoc.refNumber} for ${nomAction}. Awaiting dual-control approval.`,
          lang
        ),
      });
      setNominateDoc(null);
      setNomReason('');
      setTab('queue');
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Nomination failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (reqRec: DispositionRequest) => {
    setBusy(true);
    setFeedback(null);
    try {
      await onReviewRequest(reqRec.id, { decision: 'approve' });
      setFeedback({
        type: 'success',
        text: pickText(
          `${reqRec.requestNumber} ጸድቋል። ለመፈጸም ዝግጁ ነው።`,
          `Approved ${reqRec.requestNumber}. Ready for execution.`,
          lang
        ),
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Approval failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onReviewRequest(rejectTarget.id, {
        decision: 'reject',
        commentEn: rejectComment.trim() || undefined,
      });
      setFeedback({
        type: 'success',
        text: pickText(
          `${rejectTarget.requestNumber} ውድቅ ተደርጓል።`,
          `Rejected disposition request ${rejectTarget.requestNumber}.`,
          lang
        ),
      });
      setRejectTarget(null);
      setRejectComment('');
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Rejection failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmExecute = async () => {
    if (!executeTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onExecuteRequest(executeTarget.id);
      setFeedback({
        type: 'success',
        text: pickText(
          `${executeTarget.requestNumber} ተፈጽሟል፤ የማስወገድ የምስክር ወረቀት ተሰጥቷል።`,
          `Executed ${executeTarget.requestNumber} and issued tamper-evident Certificate of Destruction.`,
          lang
        ),
      });
      setExecuteTarget(null);
      setTab('certificates');
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Execution failed' });
      setExecuteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {pickText(
              'የሰነዶች ማስወገድ እና የምስክር ወረቀት',
              'Records Disposition & Certificates of Destruction',
              lang
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {pickText(
              'በሁለት ኃላፊዎች ማረጋገጫ (Dual-Control) ሰነዶችን ያስወግዱ፣ ወደ ቋሚ ማህደር ያዛውሩ እና SHA-256 የተረጋገጠ የምስክር ወረቀት ይስጡ።',
              'Dual-control retention disposition workflow with mandatory Legal Hold blocks and SHA-256 tamper-evident destruction certificates.',
              lang
            )}
          </p>
        </div>
      </div>

      <StatusBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {pickText('የቆይታ ጊዜ ያለፈባቸው', 'Past Retention', lang)}
          </div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
            {expiredCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {pickText('ማረጋገጫ የሚጠብቁ / የጸደቁ', 'Pending / Approved', lang)}
          </div>
          <div className="text-xl font-bold font-mono-tabular text-amber-700 dark:text-amber-400 mt-1">
            {pendingCount} / {approvedCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {pickText('የተሰጡ የምስክር ወረቀቶች', 'Certificates Issued', lang)}
          </div>
          <div className="text-xl font-bold font-mono-tabular text-emerald-800 dark:text-emerald-400 mt-1">
            {certificates.length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {pickText('በሕግ እግድ የተጠበቁ', 'Protected (Legal Hold)', lang)}
          </div>
          <div className="text-xl font-bold font-mono-tabular text-rose-700 dark:text-rose-400 mt-1">
            {holdCount}
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('eligible')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              tab === 'eligible'
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{pickText('ሰነዶች እና ማቅረቢያ', 'Retention Schedule', lang)}</span>
            <span className="font-mono-tabular opacity-80">({documents.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              tab === 'queue'
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <FileWarning className="w-3.5 h-3.5" />
            <span>{pickText('የማረጋገጫ ወረፋ', 'Approval Queue', lang)}</span>
            <span className="font-mono-tabular opacity-80">({requests.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('certificates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              tab === 'certificates'
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-700'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>{pickText('የምስክር ወረቀቶች', 'Certificates', lang)}</span>
            <span className="font-mono-tabular opacity-80">({certificates.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'queue' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="All">{pickText('ሁሉም ሁኔታዎች', 'All Statuses', lang)}</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Executed">Executed</option>
            </select>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={pickText('ፈልግ...', 'Filter by ref or title...', lang)}
              className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md w-52"
            />
          </div>
        </div>
      </div>

      {/* TAB 1: Eligible & Retention Schedule */}
      {tab === 'eligible' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">{pickText('ሰነድ', 'Record', lang)}</th>
                <th className="px-3 py-2.5">{pickText('ክፍል / ደረጃ', 'Dept / Class', lang)}</th>
                <th className="px-3 py-2.5">{pickText('የቆይታ ጊዜ', 'Retention', lang)}</th>
                <th className="px-3 py-2.5">{pickText('ጥበቃ / ሁኔታ', 'Protection', lang)}</th>
                <th className="px-4 py-2.5 text-right">{pickText('ድርጊት', 'Action', lang)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {enrichedDocs.map(({ doc, retentionState, daysRemaining, lock }) => {
                const openReq = openRequestByDocId.get(doc.id);
                const blockedReason = doc.legalHold
                  ? pickText('በሕግ እግድ ላይ', 'Legal Hold', lang)
                  : lock
                    ? pickText('ተቆልፏል', 'Checked Out', lang)
                    : openReq
                      ? openReq.requestNumber
                      : null;

                return (
                  <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-mono-tabular text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                        {doc.refNumber} · <span className="font-sans font-normal text-slate-500">{doc.status}</span>
                      </div>
                      <div className="text-slate-900 dark:text-slate-100 font-medium truncate max-w-xs">
                        {pickText(doc.titleAm, doc.titleEn, lang)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      <div>{pickText(doc.departmentAm, doc.departmentEn, lang)}</div>
                      <div className="text-[11px] text-slate-400">{doc.category} · {doc.classification}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono-tabular text-slate-800 dark:text-slate-200">
                        {doc.retentionYears} {pickText('ዓመት', 'yr', lang)}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          retentionState === 'expired'
                            ? 'text-rose-700 dark:text-rose-400'
                            : retentionState === 'due_soon'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {retentionState === 'expired'
                          ? `${Math.abs(daysRemaining)}d overdue`
                          : `${daysRemaining}d remaining`}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {doc.legalHold ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          <ShieldAlert className="w-3 h-3" />
                          Legal Hold
                        </span>
                      ) : lock ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <Lock className="w-3 h-3" />
                          Locked
                        </span>
                      ) : openReq ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-mono-tabular">
                          {openReq.requestNumber} · {openReq.status}
                        </span>
                      ) : (
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                          {pickText('ዝግጁ', 'Eligible', lang)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={!canNominate || Boolean(blockedReason)}
                        onClick={() => {
                          setNominateDoc(doc);
                          setNomAction('Destroy');
                          setNomReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3 h-3 text-rose-700 dark:text-rose-400" />
                        <span>{pickText('ለማስወገድ አቅርብ', 'Nominate', lang)}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {enrichedDocs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    {pickText('ምንም ሰነድ አልተገኘም።', 'No documents match your filter.', lang)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Approval Queue */}
      {tab === 'queue' && (
        <div className="space-y-3">
          {filteredRequests.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center text-xs text-slate-500">
              {pickText(
                'እስካሁን የቀረበ የማስወገድ ጥያቄ የለም።',
                'No disposition requests yet. Nominate a record from the Retention Schedule tab.',
                lang
              )}
            </div>
          ) : (
            filteredRequests.map((r) => {
              const isSelfRequest = r.requestedByUserId === activeUser.id;
              const linkedCert = r.certificateId
                ? certificates.find((c) => c.id === r.certificateId)
                : undefined;

              return (
                <div
                  key={r.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                        {r.requestNumber}
                      </span>
                      <span className="font-mono-tabular text-slate-500">{r.documentRefNumber}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          r.dispositionAction === 'Destroy'
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {r.dispositionAction}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          r.status === 'Executed'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : r.status === 'Approved'
                              ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                              : r.status === 'Rejected'
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {pickText(r.documentTitleAm, r.documentTitleEn, lang)}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{r.reasonEn}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        {pickText('አቅራቢ፡', 'Requested by:', lang)} <strong>{r.requestedByNameEn}</strong>
                      </span>
                      <DualDateDisplay iso={r.requestedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                      {r.reviewedByNameEn && (
                        <span>
                          {r.status === 'Rejected' ? 'Rejected' : 'Approved'} by <strong>{r.reviewedByNameEn}</strong>
                          {r.reviewCommentEn ? ` (“${r.reviewCommentEn}”)` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {r.status === 'Pending Approval' && canApprove && (
                      <>
                        {isSelfRequest ? (
                          <span
                            title="Dual-control requires a different authorized officer to approve."
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{pickText('ሁለተኛ አጽዳቂ ያስፈልጋል', 'Awaiting 2nd Approver', lang)}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprove(r)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{pickText('አጽድቅ', 'Approve', lang)}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRejectTarget(r);
                            setRejectComment('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-rose-600 text-rose-700 dark:text-rose-400 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{pickText('ውድቅ አድርግ', 'Reject', lang)}</span>
                        </button>
                      </>
                    )}

                    {r.status === 'Approved' && canExecute && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setExecuteTarget(r)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md text-white disabled:opacity-50 ${
                          r.dispositionAction === 'Destroy'
                            ? 'bg-rose-700 hover:bg-rose-800'
                            : 'bg-emerald-800 hover:bg-emerald-900'
                        }`}
                      >
                        {r.dispositionAction === 'Destroy' ? (
                          <Trash2 className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {pickText('ፈጽም እና የምስክር ወረቀት ስጥ', 'Execute & Issue Certificate', lang)}
                        </span>
                      </button>
                    )}

                    {linkedCert && (
                      <button
                        type="button"
                        onClick={() => setViewingCert(linkedCert)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>{linkedCert.certificateNumber}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: Immutable Certificates of Destruction */}
      {tab === 'certificates' && (
        <div className="space-y-3">
          {filteredCerts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center text-xs text-slate-500">
              {pickText(
                'እስካሁን የተሰጠ የማስወገድ የምስክር ወረቀት የለም።',
                'No Certificates of Destruction have been issued yet.',
                lang
              )}
            </div>
          ) : (
            filteredCerts.map((cert) => (
              <div
                key={cert.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono-tabular font-bold">
                      <Award className="w-3 h-3" />
                      {cert.certificateNumber}
                    </span>
                    <span className="font-mono-tabular text-slate-500">{cert.documentRefNumber}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                      {cert.dispositionAction}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pickText(cert.documentTitleAm, cert.documentTitleEn, lang)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span>Approved: <strong>{cert.approvedByNameEn}</strong></span>
                    <span>Executed: <strong>{cert.executedByNameEn}</strong></span>
                    <DualDateDisplay iso={cert.executedAtIso} useEthiopicNumerals={useEthiopicNumerals} compact />
                  </div>
                  <div className="font-mono-tabular text-[10px] text-slate-400 truncate max-w-xl">
                    {cert.certificateHash}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewingCert(cert)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-700"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>{pickText('ተመልከት', 'View Certificate', lang)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadCertificateHtml(cert)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{pickText('አውርድ', 'Download', lang)}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Nomination Modal */}
      {nominateDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSubmitNomination}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pickText('ሰነድ ለማስወገድ አቅርብ', 'Nominate Record for Disposition', lang)}
                </h3>
                <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  {nominateDoc.refNumber} · {pickText(nominateDoc.titleAm, nominateDoc.titleEn, lang)}
                </p>
              </div>
              <button type="button" onClick={() => setNominateDoc(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickText('የማስወገድ ዓይነት', 'Disposition Action', lang)}
              </label>
              <select
                value={nomAction}
                onChange={(e) => setNomAction(e.target.value as DispositionActionType)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="Destroy">Destroy (Permanent Purge + Certificate)</option>
                <option value="Permanent Archive">Permanent Archive (Transfer to /Permanent-Archive)</option>
                <option value="Transfer">Inter-Agency Transfer (Move to /External-Transfer)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickText('ምክንያት / ማብራሪያ', 'Retention Justification (Required)', lang)}
              </label>
              <textarea
                required
                rows={3}
                value={nomReason}
                onChange={(e) => setNomReason(e.target.value)}
                placeholder="e.g., Retention period satisfied per Ministry Records Schedule RS-04; no pending audits or litigation."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>

            <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300">
              {pickText(
                'ማሳሰቢያ፡ በሁለት ኃላፊዎች ቁጥጥር መሠረት ሌላ የተፈቀደለት አጽዳቂ ጥያቄውን ማጽደቅ አለበት።',
                'Dual-control policy: a second authorized approver must approve this request before execution.',
                lang
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNominateDoc(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
              >
                {pickText('ሰርዝ', 'Cancel', lang)}
              </button>
              <button
                type="submit"
                disabled={busy || !nomReason.trim()}
                className="px-4 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white disabled:opacity-50"
              >
                {pickText('ጥያቄ አስገባ', 'Submit for Approval', lang)}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Comment Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleConfirmReject}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {pickText('ጥያቄ ውድቅ አድርግ', 'Reject Disposition Request', lang)} ({rejectTarget.requestNumber})
              </h3>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectComment}
              onChange={(e) => setRejectComment(e.target.value)}
              placeholder={pickText('የውድቅ ምክንያት (አማራጭ)...', 'Optional rejection note...', lang)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700"
              >
                {pickText('ሰርዝ', 'Cancel', lang)}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold rounded-md bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-50"
              >
                {pickText('ውድቅ አድርግ', 'Confirm Rejection', lang)}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Execute Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(executeTarget)}
        lang={lang}
        titleEn={
          executeTarget?.dispositionAction === 'Destroy'
            ? 'Permanently Destroy Record?'
            : 'Execute Records Disposition?'
        }
        titleAm={
          executeTarget?.dispositionAction === 'Destroy'
            ? 'ሰነዱን በቋሚነት ያጥፉ?'
            : 'ማስወገዱን ያስፈጽሙ?'
        }
        messageEn={
          executeTarget
            ? executeTarget.dispositionAction === 'Destroy'
              ? `This will permanently purge ${executeTarget.documentRefNumber} ("${executeTarget.documentTitleEn}") and all its version snapshots from the repository, and issue an immutable SHA-256 Certificate of Destruction. This action cannot be undone.`
              : `This will execute "${executeTarget.dispositionAction}" on ${executeTarget.documentRefNumber} and issue an immutable SHA-256 Certificate of Disposition.`
            : ''
        }
        messageAm={
          executeTarget
            ? executeTarget.dispositionAction === 'Destroy'
              ? `ይህ ${executeTarget.documentRefNumber} እና ሁሉንም የሰነዱን ቅጂዎች በቋሚነት ያጠፋል፤ እንዲሁም በSHA-256 የተረጋገጠ የማስወገድ የምስክር ወረቀት ይሰጣል። ይህ ድርጊት አይመለስም።`
              : `ይህ በ${executeTarget.documentRefNumber} ላይ "${executeTarget.dispositionAction}" ያስፈጽማል እና የምስክር ወረቀት ይሰጣል።`
            : ''
        }
        confirmLabelEn={
          executeTarget?.dispositionAction === 'Destroy'
            ? 'Destroy & Issue Certificate'
            : 'Execute & Certify'
        }
        confirmLabelAm={
          executeTarget?.dispositionAction === 'Destroy'
            ? 'በቋሚነት አጥፋ እና ሰርተፊኬት ስጥ'
            : 'ፈጽም'
        }
        variant={executeTarget?.dispositionAction === 'Destroy' ? 'danger' : 'warning'}
        onCancel={() => setExecuteTarget(null)}
        onConfirm={() => handleConfirmExecute()}
      />

      {/* Certificate Viewer Modal */}
      {viewingCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-slate-900 border-2 border-emerald-800 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
                  {viewingCert.organizationNameEn}
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {pickText('የሰነድ ማስወገድ የምስክር ወረቀት', 'Certificate of Records Disposition', lang)}
                </h3>
                <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                  {viewingCert.certificateNumber} · {viewingCert.requestNumber}
                </div>
              </div>
              <button type="button" onClick={() => setViewingCert(null)} className="text-slate-400 hover:text-slate-600 print:hidden">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">Document Reference</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {viewingCert.documentRefNumber} (v{viewingCert.originalVersion})
                  </div>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">Disposition Action</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {viewingCert.dispositionAction}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-700 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Title</span>
                  <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {viewingCert.documentTitleEn}
                    {viewingCert.documentTitleAm ? ` / ${viewingCert.documentTitleAm}` : ''}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Department</span>
                  <span className="text-right">{viewingCert.departmentEn}</span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Category / Classification</span>
                  <span className="text-right">{viewingCert.category} · {viewingCert.classification}</span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Execution Method</span>
                  <span className="text-right">{viewingCert.methodEn}</span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Justification</span>
                  <span className="text-right">{viewingCert.reasonEn}</span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Executed Date</span>
                  <span className="text-right">
                    <DualDateDisplay iso={viewingCert.executedAtIso} useEthiopicNumerals={useEthiopicNumerals} includeTime />
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
                  <div className="text-[10px] uppercase text-slate-400">Nominated By</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{viewingCert.requestedByNameEn}</div>
                </div>
                <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
                  <div className="text-[10px] uppercase text-slate-400">Dual-Control Approved</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{viewingCert.approvedByNameEn}</div>
                </div>
                <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
                  <div className="text-[10px] uppercase text-slate-400">Executed &amp; Certified</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{viewingCert.executedByNameEn}</div>
                </div>
              </div>

              <div className="p-3 rounded-md bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 font-mono-tabular text-[10px] break-all">
                <div>
                  <span className="font-sans font-semibold text-slate-600 dark:text-slate-300">Original Record Checksum: </span>
                  {viewingCert.originalChecksum}
                </div>
                <div>
                  <span className="font-sans font-semibold text-slate-600 dark:text-slate-300">Certificate Digest: </span>
                  {viewingCert.certificateHash}
                </div>
              </div>
            </div>

            <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{pickText('አትም', 'Print', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadCertificateHtml(viewingCert)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-emerald-800 hover:bg-emerald-900 text-white"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pickText('ሰርተፊኬት አውርድ', 'Download Certificate', lang)}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
