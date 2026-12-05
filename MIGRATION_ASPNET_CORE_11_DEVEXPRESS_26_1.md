# AI Development Model Implementation Instructions
## Migrating **MesobDMS** (MessB DMS) to ASP.NET Core 11 MVC, Clean Architecture, Microsoft SQL Server & DevExpress 26.1

> **Document Purpose:** Master implementation specification for an AI development model migrating the existing MesobDMS application (React 19 / TypeScript / Tailwind CSS v4 / Express / WebSocket / JSON file store) to **ASP.NET Core 11 MVC** following **Clean Architecture**, **Microsoft SQL Server**, and **DevExpress 26.1**.
>
> Grounded directly in the existing MesobDMS codebase (`src/types/dms.ts`, `server.ts`, `src/lib/*`, `src/modules/*`, `src/components/*`, `src/index.css`, and `data/dms-store.json`).

---

## 1. Mission & Non-Negotiable Ground Rules

Migrate **MesobDMS** (Ethiopian Enterprise Document Management System) to a production-ready **ASP.NET Core 11 MVC** enterprise application using:

- **Runtime & Framework:** `.NET 11` / `ASP.NET Core 11 MVC`
- **Architecture:** Clean Architecture (`Domain`, `Application`, `Infrastructure`, `Web`)
- **Primary Database:** Microsoft SQL Server (2022+) with Entity Framework Core 11 (Code-First Migrations, Fluent API)
- **Primary UI Framework:** **DevExpress 26.1** (ASP.NET Core Controls / DevExtreme MVC Wrappers, DevExpress Reporting, DevExpress BI Dashboard, DevExpress Office File API / PDF Document Processor)
- **Real-Time Communication:** ASP.NET Core SignalR (replacing raw `ws` WebSockets)
- **Background Processing:** `BackgroundService` (`IHostedService`) workers (replacing `setInterval`)

### Critical Prohibitions

1. **Do NOT replace the existing UI with a newly invented design.** Inspect the reference MesobDMS application first and preserve its visual identity, color hierarchy, typography, split-pane layouts, navigation grouping, Amharic/English switching, and user experience.
2. **Do NOT drop, simplify, or omit existing features.** Every module, sub-menu item, dialog, bulk action, workflow stage, permission rule, watermark placeholder, and background policy trigger must be migrated in full.
3. **Do NOT introduce placeholder pages, dummy functionality, `NotImplementedException`, or mock repositories** in production code paths.
4. **Do NOT mix competing UI frameworks** (avoid MudBlazor, Radzen, plain Bootstrap tables, jQuery DataTables, or Chart.js where a DevExpress 26.1 control exists).
5. **Do NOT place business logic in MVC Controllers or Razor views.** Controllers must remain thin adapters dispatching to Application layer commands/queries.
6. **Always enforce fail-closed authorization server-side.** Never trust client-supplied `actorId` or `actorRole` payloads in production; derive identity exclusively from verified `ClaimsPrincipal`.

---

## 2. Mandatory Pre-Migration Inspection Protocol (Phase 0)

Before writing any `.cs` or `.cshtml` file, inspect the existing MesobDMS repository completely and produce a 1:1 traceability matrix mapping every source artifact to its target Clean Architecture artifact:

| Reference Path | What to Inspect & Extract |
|---|---|
| `src/types/dms.ts` | All domain entities, enums, union types, value objects, RBAC matrix, and `SystemSettings` sections |
| `server.ts` | All REST endpoints (~88 routes), input validation, RBAC checks, audit log action codes, SLA & Archive Policy watchdog engines, WebSocket broadcast events |
| `src/lib/i18n.ts` | Complete 10-module navigation tree (`MODULE_NAV`), exact Amharic/English labels, and permission visibility predicates |
| `src/lib/ethiopianCalendar.ts` | 13-month Ethiopian calendar conversion (EC ↔ GC), Pagume 5/6-day leap-year rule, Ethiopic numeral formatting, EAT (`UTC+3`), fiscal year calculation, holiday-aware SLA business day math |
| `src/lib/amharic.ts` | Homophone normalization (`ሀ/ሐ/ኀ`, `ሰ/ሠ`, `አ/ዐ`, `ጸ/ፀ`) and Fidäl (`ሀ-ፐ`) collation comparator |
| `src/lib/docPermissions.ts` | Effective document permission precedence (`Owner > Editor > Commenter > Viewer`), share principals (`user`, `ad_user`, `group`, `org_unit`), link-share rules, `@mention` extraction |
| `src/lib/watermarkHelper.ts` | Surface enforcement (`preview`, `download`, `report`, `print`), classification mandatory overrides, role exemptions, dynamic placeholder formatting (`UserID`, `Username`, `DocumentStatus`, `Version`, `Date`, `Time`, `DocumentNumber`, `Department`, `Organization`) |
| `src/lib/exporters.ts` | UTF-8 BOM CSV with formula-injection neutralization, bilingual Word export, stamped printable PDF/HTML export |
| `src/index.css` | Typography (`Plus Jakarta Sans`, `Public Sans`, `JetBrains Mono`, `Noto Sans Ethiopic`), dark mode tokens, `@media print` rules, Ethiopic line-height (`1.65`) |
| `src/modules/*.tsx` & `src/modules/admin/*.tsx` | Screen layouts, split-pane geometry, toolbar actions, filters, inline forms, dialogs, and user flows |
| `src/components/*.tsx` | Reusable dialogs, integrated PDF viewer, annotation toolbar, signature canvas & multi-stage workflow panel, side-by-side version diff viewer, drag-and-drop multi-file uploader with per-file progress, QR modal & scanner, watermark config modal |
| `data/dms-store.json` & `src/data/seedDms.ts` | Seed data, default roles/RBAC matrix, Ethiopian holidays, SLA trigger rules, archive policy rules, email templates, system settings |

---

## 3. Target Clean Architecture Solution Structure

Create a single `.sln` / `.slnx` targeting **`net11.0`** with strict inward-only dependency flow (`Web → Application, Infrastructure`; `Infrastructure → Application, Domain`; `Application → Domain`; `Domain → nothing`):

```text
MesobDMS.sln
├── src/
│   ├── MesobDMS.Domain/                  # Pure C#, zero external NuGet dependencies
│   │   ├── Common/                       # BaseEntity, AuditableEntity, SoftDeletableEntity, DomainEvent
│   │   ├── Enums/                        # Strongly-typed enums (DocumentStatus, Classification, RoleScope, ArchiveTriggerType, etc.)
│   │   ├── Entities/                     # Aggregate roots & child entities grouped by bounded area
│   │   ├── ValueObjects/                 # DualDate, PhysicalCustody, LinkShareConfig, WatermarkPolicy, HexColor
│   │   ├── Services/                     # EthiopianCalendarEngine, AmharicTextEngine, DocumentPermissionResolver, WatermarkTextResolver, WordDiffEngine
│   │   └── Exceptions/                   # DomainException, ForbiddenAccessException, LegalHoldViolationException, DuplicateCodeException
│   │
│   ├── MesobDMS.Application/             # References Domain ONLY
│   │   ├── Common/
│   │   │   ├── Interfaces/               # IApplicationDbContext, ICurrentUserService, IFileStorageService, IPdfWatermarkProcessor, IOcrService, IActiveDirectoryService, IEmailSender, IRealtimeNotifier, IDateTimeProvider
│   │   │   ├── Behaviors/                # ValidationBehavior (FluentValidation), LoggingBehavior, AuditBehavior, TransactionBehavior
│   │   │   ├── Models/                   # Result<T>, PagedResult<T>, DryRunSummaryDto
│   │   │   └── Security/                 # Permission constants, authorization metadata
│   │   └── Features/                     # Vertical slices (Commands, Queries, DTOs, Validators, Handlers)
│   │       ├── Dashboard/
│   │       ├── Announcements/
│   │       ├── Documents/                # CRUD, Bulk, Multi-File Upload, Versions, Diff, Restore, Copy, Shares, LinkShare, Annotations, QR/Scan, Sign, SignatureWorkflows, OCR, Watermark
│   │       ├── Correspondence/           # CRUD, Transition, Bulk, Tracking, ProofOfDelivery
│   │       ├── Workflows/                # CRUD, Action, AuditTimeline, SlaRules, SlaEvaluation
│   │       ├── Notifications/            # Center, MarkRead, Dismiss, EmailTemplates, EmailLogs, Preferences
│   │       ├── Sops/                     # CRUD, Steps, Attestations, Exceptions
│   │       ├── Meetings/                 # Committees, Meetings, Agenda, ActionItems, Resolutions
│   │       ├── Files/                    # Drive nodes, Copy, Shortcut, Sync
│   │       ├── Reports/                  # Metrics, Exports, ExportAudit
│   │       └── Admin/                    # Users, Roles/RBAC, Departments, AD Config/Sync/Mappings, Holidays, Settings, ArchivePolicies, AuditLogs
│   │
│   ├── MesobDMS.Infrastructure/          # References Application & Domain
│   │   ├── Persistence/
│   │   │   ├── MesobDmsDbContext.cs
│   │   │   ├── Configurations/           # IEntityTypeConfiguration<T> per entity (Fluent API only)
│   │   │   ├── Interceptors/             # AuditableEntityInterceptor, ConcurrencyInterceptor
│   │   │   ├── Migrations/               # EF Core SQL Server migrations
│   │   │   └── Seeding/                  # Idempotent seeder + dms-store.json SQL migration importer
│   │   ├── Identity/                     # ASP.NET Core Identity, ActiveDirectoryLdapService, OIDC (Fayda) & SAML 2.0, ClaimsTransformation
│   │   ├── Authorization/                # Dynamic RBAC IAuthorizationPolicyProvider & IAuthorizationHandler
│   │   ├── Storage/                      # Local/UNC/AzureBlob/S3 storage with canonical path validation
│   │   ├── Documents/                    # DevExpress PdfDocumentProcessor dynamic watermarking, Word (.docx) exporter, UTF-8 BOM formula-safe CSV exporter, QR generator
│   │   ├── Ocr/                          # Configurable AI OCR provider adapter
│   │   ├── Email/                        # MailKit/SMTP sender with IDataProtector / Key Vault secret storage
│   │   ├── BackgroundJobs/               # SlaWatchdogService (60s), ArchivePolicyEngineService (60s), AdSyncSchedulerService
│   │   └── Realtime/                     # SignalR DmsHub + online document presence tracker
│   │
│   └── MesobDMS.Web/                     # References Application & Infrastructure (Composition Root)
│       ├── Controllers/                  # Thin MVC Controllers + DevExtreme DataSource API Controllers (/api/*)
│       ├── ViewModels/                   # Strongly-typed Razor ViewModels
│       ├── Views/
│       │   ├── Shared/                   # _Layout.cshtml, _SidebarNav.cshtml, _TopBar.cshtml, _DualDate.cshtml, _StatusBanner.cshtml, _ConfirmDialog.cshtml
│       │   ├── Dashboard/
│       │   ├── Documents/
│       │   ├── Correspondence/
│       │   ├── Workflows/
│       │   ├── Notifications/
│       │   ├── Sop/
│       │   ├── Meetings/
│       │   ├── Reports/
│       │   ├── Files/
│       │   └── Admin/
│       ├── Reports/                      # DevExpress XtraReport bilingual official PDF templates
│       ├── Dashboards/                   # DevExpress BI Dashboard definitions
│       ├── Middleware/                   # GlobalExceptionHandler (RFC 7807 ProblemDetails), SecurityHeadersMiddleware, LocalizationMiddleware
│       ├── Resources/                    # .resx bilingual resource files (en, am)
│       └── wwwroot/
│           ├── css/                      # DevExpress 26.1 custom theme swatches (mesob.light.css, mesob.dark.css) + print rules
│           ├── fonts/                    # Self-hosted Noto Sans Ethiopic, Plus Jakarta Sans, Public Sans, JetBrains Mono
│           └── js/                       # Thin ES modules for SignalR sync, drag-drop upload progress, signature pad, annotation overlay
│
└── tests/
    ├── MesobDMS.Domain.UnitTests/
    ├── MesobDMS.Application.UnitTests/
    ├── MesobDMS.Infrastructure.IntegrationTests/  # Testcontainers SQL Server
    └── MesobDMS.Web.FunctionalTests/              # WebApplicationFactory + Playwright UI parity tests
```

---

## 4. Visual Identity, Localization & Navigation Preservation

### 4.1 Theme & Typography (DevExpress 26.1 Custom Swatch)

Generate two custom DevExpress 26.1 ThemeBuilder swatches (`mesob.light.css` and `mesob.dark.css`) preserving the exact visual identity of MesobDMS:

- **Primary Accent:** Federal Emerald `#065F46` (hover `#064E3B`, light tint `#ECFDF5`, dark tint `#022C22`)
- **Semantic Colors:**
  - Warning / Legal Hold / SLA Approaching: Amber `#B45309`
  - Restricted / SLA Breached / Destructive: Crimson `#991B1B`
  - Neutrals: Slate scale (`#0F172A`, `#334155`, `#64748B`, `#CBD5E1`, `#F8FAFC`)
- **Typography:**
  - Display / Headings: `"Plus Jakarta Sans", "Noto Sans Ethiopic", system-ui, sans-serif`
  - Body: `"Public Sans", "Noto Sans Ethiopic", system-ui, sans-serif`
  - Monospace / Ref Numbers / KPIs: `"JetBrains Mono", "Noto Sans Ethiopic", ui-monospace, monospace` with `font-variant-numeric: tabular-nums`
  - Ethiopic Script (`lang="am"`, `.ethiopic-text`): `line-height: 1.65; font-feature-settings: "kern" 1, "liga" 1;`
- **Top-Right Header Controls:**
  - Compact **`አማ` / `En`** language switch button (**do NOT** include a third "Bilingual" toggle button on the top-right bar). Default language **must** come from `SystemSettings.Localization.DefaultInterfaceLang` and persist per session/cookie.
  - Ethiopic numeral toggle (`፩፪፫` / `123`), Light/Dark theme toggle, Notification bell with unread badge, Quick QR Scanner button, and Active User profile menu.

### 4.2 Exact Sidebar Navigation Tree (`MODULE_NAV`)

Reproduce all **10 top-level modules** and every sub-item in a collapsible DevExpress `Drawer` + `TreeView`, dynamically filtered by RBAC permissions:

1. **Dashboard** (`ዳሽቦርድ`)
   - `overview` (My Work Queue / የሥራ ወረፋዬ)
   - `sla` (SLA Overview / የSLA አፈጻጸም)
   - `activity` (Recent Activity / የቅርብ ጊዜ እንቅስቃሴ)
   - `quick_actions` (Quick Actions / ፈጣን እርምጃዎች)
   - `announcements` (Announcements / ማስታወቂያዎች)
   - `my_sop` (My SOP Compliance / የSOP ተገዢነቴ)
2. **Document Management** (`ሰነዶች`) — *requires `DocumentManagement.View`*
   - `all`, `my`, `shared`, `version_history`, `doc_audit`, `starred`, `templates`, `sop_linked`, `trash`
3. **Correspondence** (`ደብዳቤዎች እና መልዕክቶች`) — *requires `Correspondence.View`*
   - `inbox_incoming`, `inbox_outgoing`, `inbox_internal`, `my_tasks`, `pending_ack`, `drafts`, `dispatched`, `closed`, `templates`, `tracking`, `channels`, `pod`
4. **Workflow Management** (`የሥራ ፍሰቶች እና ማጽደቆች`) — *requires `WorkflowManagement.View`*
   - `pending`, `submitted`, `delegated`, `escalations`, `history`, `sop_triggered`, `routing`
5. **Notifications** (`ማሳወቂያዎች`)
   - `center`, `email_logs`, `templates`, `settings`
6. **SOP Management** (`የSOP አስተዳደር`)
   - `library`, `assigned`, `templates`, `versions`, `compliance`, `exceptions`
7. **Meetings & Committees** (`ስብሰባዎች እና ኮሚቴዎች`)
   - `my_meetings`, `calendar`, `agendas`, `minutes`, `committees`, `templates`
8. **Reports & Analytics** (`ሪፖርቶች እና ትንተና`) — *requires `ReportsAndAnalytics.View`*
   - `correspondence`, `sla`, `productivity`, `audit`, `sop_compliance`
9. **File Manager** (`የፋይል አስተዳዳሪ`)
   - `my_drive`, `shared_drives`, `computers`, `offline`, `sop_repo`
10. **Enterprise Administration** (`የኢንተርፕራይዝ አስተዳደር`) — *requires `UserManagement.View || SystemAdministration.View || AuditView`*
    - `user_directory`, `ad_integration`, `user_sync`, `users_roles`, `org_access`, `audit_monitoring`, `departments`, `sla_policies`, `archive_policies`, `system`

Inside **Admin**, preserve the searchable vertical tab rail grouping Identity/Governance tabs and all Enterprise Settings sections (`repository`, `sharing`, `pdf_watermark`, `corr_workflow`, `notifications_smtp`, `sop_meetings`, `storage`, `localization`, `security`, `archive_policies`).

---

## 5. DevExpress 26.1 Component Mapping Standard

Use DevExpress 26.1 ASP.NET Core MVC controls consistently across every view:

| Existing MesobDMS Component / UI | DevExpress 26.1 MVC Replacement | Implementation Notes |
|---|---|---|
| `SidebarNav.tsx` | `Html.DevExtreme().Drawer()` + `TreeView()` | Persistent left rail on desktop, overlay drawer on mobile; role-filtered |
| `TopBar.tsx` | `Html.DevExtreme().Toolbar()` + `TextBox()` + `ButtonGroup()` + `DropDownButton()` | Global Amharic homophone-normalized search; `አማ`/`En` `ButtonGroup` |
| Document Data Grid + Bulk Actions | `Html.DevExtreme().DataGrid()` | Server-side paging/sorting/filtering (`DataSourceLoader.LoadAsync`), `Selection(Mode.Multiple)` checkboxes, contextual bulk action `Toolbar` (`Move`, `Change Status`, `Trash`, `Restore`, `Purge`), Ethiopic collation sorting |
| `DriveContextMenu.tsx` | `Html.DevExtreme().ContextMenu()` | Right-click row menu (`Preview`, `Edit`, `Share`, `Copy`, `Move`, `Add Shortcut`, `Version History`, `Compare Versions`, `Sign`, `QR`, `Star`, `Legal Hold`, `Trash`) |
| Split-Pane Document Workspace | `Html.DevExtreme().Splitter()` | Resizable 50/50 document grid + detail/viewer pane |
| `DocumentUploadModal.tsx` | `Html.DevExtreme().Popup()` + `FileUploader()` | Drag-and-drop `DropZone`, `Multiple(true)`, chunked upload, real per-file progress bars, inline title rename, overall batch progress bar, retry failed, size check |
| `IntegratedPdfViewer.tsx` | DevExpress PDF Viewer / `PdfDocumentProcessor` page stream + annotation overlay | Serve dynamically stamped PDFs server-side on download/print so watermarks cannot be removed client-side |
| `DocumentAnnotationToolbar.tsx` | `Toolbar()` + vector overlay layer | Highlight, underline, pen, sticky note, arrow/rect/circle shapes, shared vs private visibility, threaded replies with `@mention` |
| `WatermarkConfigModal.tsx` & `WatermarkPolicyView.tsx` | `Popup()` + `Form()` + `TagBox()` + `Slider()` + `ColorBox()` + live preview | Include `DocumentStatus`, `UserID`, `Version`, `Username`, `DocumentNumber`, `Date`, `Time`, `Department`, `Organization`; hex color validation; `Preview`/`Download`/`Print`/`ReportPdf` toggles |
| `SignatureWorkflowPanel.tsx` & `PdfSignaturePreview.tsx` | `Popup()` + `Form()` + `DataGrid()` + signature pad | Sequential & parallel multi-stage signing, `Queued`/`Active`/`Signed`/`Declined`/`Cancelled` states, reminder notifications, visual stamp coordinates |
| `VersionDiffViewer.tsx` | `Popup()` + dual `SelectBox()` + side-by-side diff view | Server-computed LCS word-level diff rendered with safe Razor encoding (zero `@Html.Raw`) |
| `WorkflowAuditTimeline.tsx` | `List()` with chronological timeline item template | Status transitions, dual EC/GC timestamps, actor, role, remarks, SLA event badges |
| `FileManagerModule.tsx` | `Html.DevExtreme().FileManager()` | Custom server-side provider backed by SQL `FileNodes` + blob storage (`My Drive`, `Shared Drives`, `Copy`, `Shortcut`) |
| Departments Org Structure | `Html.DevExtreme().TreeList()` | Recursive parent-child org hierarchy with drag-reparenting |
| `MeetingsModule` Calendar | `Html.DevExtreme().Scheduler()` | Synchronized with `EthiopianCalendarEngine` displaying dual EC/GC headers and Ethiopian holidays |
| `EthiopianDatePicker.tsx` | Custom `DropDownBox()` wrapping 13-month EC calendar grid | Supports Meskerem–Pagume (5/6 days) with round-trip Gregorian ISO binding |
| `DashboardModule.tsx` | DevExpress BI Dashboard or `Chart()`, `PieChart()`, `Gauge()` + KPI cards | Work queue, SLA compliance donut, directorate throughput bar chart, recent activity, announcements |
| `ReportsModule.tsx` | **DevExpress Reporting (`XtraReport` + Web Document Viewer)** | Bilingual A4/Letter headers & footers, dynamic `XtraReport.Watermark`, native PDF/XLSX/DOCX/CSV export |
| `RolesMatrixView.tsx` | `Html.DevExtreme().DataGrid()` with banded checkbox columns | Granular CRUD + `Approve`/`Export`/`Share`/`Manage` per module + `OrgScopeLevel` |
| `ConfirmDialog.tsx` | `DevExpress.ui.dialog.confirm` / shared `_ConfirmDialog` `Popup()` | Never use `window.alert` or `window.confirm` |
| `StatusBanner.tsx` | `DevExpress.ui.notify` (Toast) + inline dismissible banner partial | Accessible `role="status"` announcements |

---

## 6. Microsoft SQL Server Database Schema Design

Configure **EF Core 11** using Fluent API (`IEntityTypeConfiguration<T>`), explicit `nvarchar` lengths, UTC `datetime2` timestamps, optimistic concurrency (`rowversion` / `byte[] RowVersion`) on mutable aggregates, and Unicode Ge'ez support (`Latin1_General_100_CI_AS_SC_UTF8` or `nvarchar` with normalized search columns).

### 6.1 Core Tables & Relationships

| Domain Area | SQL Tables | Key Columns, Indexes & Constraints |
|---|---|---|
| **Identity & Org** | `Departments`, `Users`, `Roles`, `RoleModulePermissions`, `SystemGroups`, `UserGroupMemberships` | Self-FK `Departments.ParentDepartmentId`; unique `Users.Username` & `Users.Email`; `AuthSource` (`ActiveDirectory`/`Local`), `AccountStatus`, `SignatureImagePath`; composite unique `(RoleId, ModuleKey)` |
| **Active Directory** | `ActiveDirectoryConfigs`, `AdGroupMappings`, `AdSyncHistories`, `AdSyncErrors` | Unique `AdGroupCn`; FK `AdSyncErrors.SyncHistoryId -> AdSyncHistories.Id` |
| **Documents** | `Documents`, `DocumentVersions`, `DocumentShortcutFolders`, `DocumentShares`, `DocumentLinkShares`, `DocumentAnnotations`, `DocumentAnnotationReplies`, `DocumentSignatures`, `DocumentSignatureWorkflows`, `DocumentSignatureStages`, `PhysicalCustodyLogs` | Unique `Documents.RefNumber` & `TrackingCode`; `NormalizedSearchText` (`nvarchar(max)`) with SQL Server Full-Text Index (homophone-normalized Amharic + English); `LegalHold bit NOT NULL DEFAULT 0`; `RowVersion`; filtered index `WHERE Status <> 'Trashed'`; composite index `(FolderPath, Status, Category, Classification)` |
| **Correspondence** | `CorrespondenceItems`, `CorrespondenceHistory`, `ProofOfDeliveries` | Unique `RefNumber`; direction (`Incoming`/`Outgoing`/`Internal`), stage enum, delivery channel, SLA due UTC, optional FK `DocumentId` |
| **Workflows & SLA** | `WorkflowTasks`, `WorkflowHistories`, `SlaTriggerRules` | Unique `SlaTriggerRules.Code`; index `(Status, DueDateUtc, AssigneeId)`; FK cascade delete `WorkflowHistories -> WorkflowTasks` |
| **Archive Policies** | `ArchivePolicyRules` | Unique `Code`; `TriggerType` (`Duration`/`LifecycleStage`), check `DurationValue > 0`, `DurationUnit`, `DateField`, `LifecycleCondition`, scope columns, `MoveToFolderPath`, `RespectLegalHold bit NOT NULL DEFAULT 1`, `Enabled`, `ArchivedCount`, `LastTriggeredAtUtc` |
| **Notifications** | `Notifications`, `EmailTemplates`, `EmailDeliveryLogs`, `NotificationPreferences` | Composite index `(RecipientUserId, IsRead, IsDismissed, TimestampUtc DESC)`; unique `EmailTemplates.Code` |
| **SOP & Compliance** | `Sops`, `SopSteps`, `SopAttestations`, `SopExceptions` | Unique `SopCode`; ordered `SopSteps.StepOrder`; unique `(SopId, UserId, Version)` on `SopAttestations` |
| **Meetings** | `Committees`, `CommitteeMembers`, `Meetings`, `MeetingAgendaItems`, `MeetingActionItems`, `MeetingResolutions` | Quorum check constraints; optional FK `MeetingActionItems -> WorkflowTasks` |
| **File Manager** | `FileNodes` | Self-FK `ParentId`, filtered unique `(ParentId, Name) WHERE IsDeleted = 0`, `IsShortcut`, `TargetNodeId`, `StorageKey` (never expose raw OS path) |
| **Governance & Config** | `EthiopianHolidays`, `SystemSettings`, `Announcements`, `AuditLogs` | Append-only `AuditLogs` (revoke `UPDATE`/`DELETE` at DB role level); index `(TimestampUtc DESC, Module, ActivityCategory)` |

### 6.2 Legacy Data Migration (`data/dms-store.json` → SQL Server)

Implement an idempotent `JsonStoreMigrationTool` in `MesobDMS.Infrastructure`:

1. Reads `data/dms-store.json` and maps legacy string IDs to deterministic GUIDs (retaining `LegacyId` for traceability).
2. Extracts embedded `pdfDataUrl` base64 payloads into `IFileStorageService` and stores `StorageKey`, `Sha256Hash`, and `SizeBytes` in SQL Server.
3. Populates `NormalizedSearchText` via `AmharicTextEngine.Normalize(...)`.
4. Executes inside a transaction and emits a post-migration row-count & checksum verification report.

---

## 7. Core Domain Services, Watermarking & Background Engines

### 7.1 Pure Domain Engines (`MesobDMS.Domain/Services`)

1. **`EthiopianCalendarEngine`** — Exact 13-month EC ↔ GC conversion matching `src/lib/ethiopianCalendar.ts`, Pagume 5/6-day leap rule, Ethiopic numeral conversion (`፩–፼`), EAT (`UTC+3`) formatting, fiscal year calculation, and holiday-aware SLA business-day math.
2. **`AmharicTextEngine`** — Homophone folding table + Ge'ez (`ሀ-ፐ`) collation key generator.
3. **`DocumentPermissionResolver`** — Evaluates effective access level across owner, explicit user share, AD user share, group membership, OU share, link share, and `OrgScopeLevel` (`Ministry-Wide`, `Directorate Only`, `Department Only`, `Own Records Only`).
4. **`WordDiffEngine`** — Longest Common Subsequence (LCS) word-level diff producing structured `Unchanged | Added | Removed` segments for side-by-side comparison.
5. **`WatermarkTextResolver`** — Resolves `static`, `dynamic`, and `bilingual` watermark lines across `preview`, `download`, `print`, and `report` surfaces with classification overrides, role exemptions, and placeholders: `UserID`, `Username`, `DocumentStatus`, `Version`, `Date`, `Time`, `DocumentNumber`, `Department`, `Organization`.

### 7.2 Server-Side Dynamic PDF Watermarking (`DevExpress.Pdf.PdfDocumentProcessor`)

Burn watermarks directly into exported and printed PDF bytes server-side using DevExpress Office File API (`PdfDocumentProcessor` + `PdfGraphics`):

- Respect `Mode`, `Position` (`diagonal`, `center`, `top-left`, `top-right`, `bottom-left`, `bottom-right`), `RepeatTile` (2×3 grid), `RotationDeg` (`-90..90`), `FontSizePx` (`10..64`), `Opacity` (`0.04..0.80`), validated `ColorHex` (`^#[0-9a-fA-F]{3,8}$`), and `ApplyPages` (`all`, `first`, `selected`).
- Embed `Noto Sans Ethiopic` TrueType font so Ge'ez script renders cleanly in all PDF readers.
- Log `WATERMARK_APPLIED_DOWNLOAD`, `WATERMARK_APPLIED_PDF_EXPORT`, or `WATERMARK_APPLIED_PRINT` in `AuditLogs` on every stamped export.

### 7.3 Background Watchdog Services (`IHostedService`)

Use SQL Server `sp_getapplock` (or equivalent distributed lock) so multi-instance deployments never double-process:

1. **`SlaWatchdogService` (every 60s):**
   - Evaluates active `WorkflowTasks` against enabled `SlaTriggerRules` (`minutes`, `hours`, `days`, `business_days` honoring `EthiopianHolidays`).
   - Fires warning notifications and breach actions (`notify_assignee`, `escalate`, `delegate`), appends `WorkflowHistoryEntry` + `AuditLog`, and broadcasts SignalR event `workflow:sla_triggered`.
2. **`ArchivePolicyEngineService` (every 60s + on-demand `dryRun` / live endpoint):**
   - Evaluates non-archived, non-trashed documents against enabled `ArchivePolicyRules`:
     - **`Duration`:** elapsed `days | months | years` since `CreatedAtUtc` or `UpdatedAtUtc`.
     - **`LifecycleStage`:** `SignatureWorkflowCompleted`, `WorkflowApproved`, or `RetentionElapsed`.
   - **Mandatory Legal Hold Guard:** Always skip documents with `LegalHold == true`, incrementing `SkippedLegalHold` regardless of caller flags.
   - Updates `Status = Archived`, optionally moves `FolderPath` (validated against traversal), increments `Rule.ArchivedCount`, writes `DOCUMENT_AUTO_ARCHIVED` audit log, creates a `System Notifications` entry, and broadcasts SignalR event `archive_policy:auto_archived`.

### 7.4 Real-Time Hub (`DmsHub` via SignalR)

- Broadcast authorized state-change notifications (`documents`, `workflows`, `correspondence`, `notifications`, `archive_policies`, `settings`).
- Track live viewers per `documentId` (`JoinDocument(docId)` / `LeaveDocument(docId)`) for collaborative presence indicators.

---

## 8. Complete Functional & API Endpoint Mapping

Migrate **all** backend operations from `server.ts` to Application CQRS handlers exposed via MVC Controllers and `/api/*` endpoints protected with `[Authorize]` and `[ValidateAntiForgeryToken]`:

- **System & Utility:** `/api/health`, `/api/calendar/convert`, `/api/announcements` (CRUD)
- **Documents:** CRUD, Bulk (`/api/documents/bulk` for `move`, `status`, `trash`, `restore`, `purge` with per-document RBAC & Legal Hold skip report), Multi-file drag-and-drop upload (chunked/streamed + inline PDF support with collision-free IDs), Copy, AI OCR (`/api/documents/ocr`), Shares CRUD, Link-Share config, Annotations CRUD + Threaded Replies, Versions upload / Restore / Side-by-side Diff, Audit Event logging, QR Scan Custody, Single Visual Sign, Multi-Stage Signature Workflows (sequential & parallel create, respond approve/decline, remind, delete)
- **Correspondence:** CRUD, Stage Transition, Bulk actions, Delivery Tracking, Delivery Channels, Proof of Delivery
- **Workflows & SLA:** Workflow CRUD, Actions (`Approve`, `Reject`, `Delegate`, `Escalate`), Visual Audit Timeline, SLA Rules CRUD, Manual SLA Evaluation (`POST /api/workflows/sla/evaluate`)
- **Notifications:** Mark read, Dismiss, Delete, Mark all read, Simulate test notification, Email Templates CRUD, Email Logs retry/delete, User Preferences
- **SOP Management:** SOP CRUD, Steps, Staff Attestations, SOP Exceptions CRUD
- **Meetings & Committees:** Committees CRUD, Meetings CRUD (agendas, action items, resolutions, lifecycle status transitions)
- **File Manager:** Upload / Create folder, Rename / Move, Copy, Shortcut, Delete / Restore
- **Reports:** Correspondence, SLA, Productivity, Audit, SOP Compliance (`XtraReport` + UTF-8 BOM CSV + export audit logging)
- **Enterprise Administration:** Users CRUD + Profile Signature, Active Directory Config / Sync / Group Mappings CRUD, Roles & Granular RBAC Matrix CRUD, Departments Tree CRUD, Ethiopian Holidays CRUD, Centralized Settings (`PATCH`, Reset section, Test SMTP, JSON Import/Export), Archive Policy Rules CRUD + Dry-Run / Live Evaluate

---

## 9. Security, Identity & Enterprise Hardening

1. **Authentication:**
   - Local ASP.NET Core Identity (strong password hashing, lockout, TOTP/MFA governed by `SecurityPolicySettings`)
   - Active Directory / LDAP (`System.DirectoryServices.Protocols` / Kerberos / Negotiate) with scheduled group-to-role sync (`AdGroupMappings`)
   - External SSO: **OIDC (National Digital ID / Fayda)** and **SAML 2.0 Federal Gateway**
2. **Authorization (Fail-Closed):**
   - Dynamic `IAuthorizationPolicyProvider` checking `RoleModulePermissions` (`View`, `Create`, `Edit`, `Delete`, `Approve`, `Export`, `Share`, `Manage`), `OrgScopeLevel`, and resource-based `IAuthorizationHandler` for document-level permissions.
   - Default fallback policy requires an authenticated user on every route except login and `/health`.
3. **Input, Upload & Injection Protections:**
   - FluentValidation on every Command/Query DTO.
   - File uploads: validate magic bytes (not extension alone), enforce `StorageSettings.MaxFileSizeMb`, sanitize filenames with `Path.GetFileName`, store outside `wwwroot` under random GUID storage keys, support optional antivirus scanning (`IClamAvScanner`).
   - Canonical path validation on all `FolderPath` / `MoveToFolderPath` inputs (must start with `/`, reject `..`, `\`, null bytes).
   - Parameterized EF Core queries only; zero raw SQL string interpolation.
   - Razor HTML encoding everywhere; **never** use `@Html.Raw` on user text, OCR output, annotations, or diff output.
   - Strict security headers: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `HSTS`, `HttpOnly` + `SameSite=Lax` cookies, and Anti-Forgery validation on all mutating requests.
   - CSV formula-injection neutralization (prefix values starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
4. **Secrets Management:** Store connection strings, SMTP passwords, AD bind credentials, OIDC secrets, and OCR API keys in User Secrets / Environment Variables / Azure Key Vault (encrypt admin-configured secrets at rest with ASP.NET Core Data Protection).
5. **Immutable Audit Trail:** Append-only `AuditLogs` recording UTC timestamp, actor ID/name/role, OU, IP address, correlation ID, module, category, action code, target type/ref, and bilingual detail summary.

---

## 10. Phased Migration Roadmap & Exit Gates

Execute phases strictly in sequence. Do **not** proceed to the next phase until the current phase builds cleanly and passes its exit gate.

| Phase | Scope & Deliverables | Exit Gate |
|---|---|---|
| **Phase 0** | Inspect reference codebase; produce 100% traceability matrix (entities, routes, screens, permissions) | Complete matrix signed off |
| **Phase 1** | Create Clean Architecture `.sln` (`net11.0`), DI, `ProblemDetails` exception handler, Serilog, DevExpress 26.1 registration, Mesob Emerald Light/Dark theme swatches | App boots with `_Layout`, `Drawer` sidebar, `TopBar` (`አማ`/`En` switch) |
| **Phase 2** | Implement `Domain` entities, enums, value objects, pure engines (`EthiopianCalendarEngine`, `AmharicTextEngine`, `DocumentPermissionResolver`, `WordDiffEngine`, `WatermarkTextResolver`) + unit tests | 100% domain unit tests pass |
| **Phase 3** | Implement EF Core 11 `MesobDmsDbContext`, Fluent API configs, SQL Server initial migration, idempotent seeder, and `dms-store.json` importer | Migration & JSON import verified with row counts & checksums |
| **Phase 4** | Implement Identity, RBAC policy provider, OrgScope filtering, AD LDAP sync service, and security/CSRF middleware | Integration tests confirm `401`/`403` fail-closed access across all roles |
| **Phase 5** | Migrate **Documents Module** (split pane, multi-select bulk actions, drag-and-drop multi-file uploader with per-file progress, PDF viewer, server-side watermark processor, annotations, sharing, versions + diff, QR/custody, multi-stage signatures, OCR) | All document CRUD, upload, bulk, watermark, diff & signature flows verified |
| **Phase 6** | Migrate **Operational Modules** (Correspondence, Workflows + audit timeline + `SlaWatchdogService`, Notifications + SMTP, SOPs, Meetings & Committees, File Manager) | End-to-end transitions, SLA auto-escalation, and SignalR sync verified |
| **Phase 7** | Migrate **Analytics & Admin** (Dashboard BI/charts, `XtraReport` bilingual watermarked PDFs, Admin module + `ArchivePolicyEngineService` + dry-run/live execution) | Auto-archive respects Legal Hold; all reports export cleanly |
| **Phase 8** | Full test suite, Playwright UI parity comparison against reference MesobDMS, security audit, performance tuning (indexes, N+1 check), deployment runbook | All tests green; zero regressions or omitted features |

---

## 11. Verification & Acceptance Criteria

Before declaring migration complete, execute and verify all five categories:

1. **Unit Tests (`xUnit`):** Ethiopian leap years (`Pagume 6`), Ethiopic numerals, Amharic homophone matching & `ሀ-ፐ` collation, permission resolution precedence, watermark placeholder formatting (`DocumentStatus`, `UserID`, `Version`), LCS word diff, CSV formula escaping.
2. **Integration Tests (Testcontainers SQL Server):** Every CQRS command/query, unique code `409` conflicts, `rowversion` concurrency conflicts, Legal Hold protection on delete/purge/auto-archive, path traversal `400` rejections, RBAC `403` enforcement, referential integrity.
3. **Functional & UI Parity Tests (Playwright):** All 10 modules verified in both English and Amharic (`አማ`/`En`), Light & Dark themes, desktop/tablet/mobile layouts, drag-and-drop multi-file upload with per-file progress, PDF viewer + server-stamped PDF export, bulk actions bar, sequential & parallel signature workflows, version diff modal, workflow timeline, and Admin archive policy dry-run/execute.
4. **Performance Benchmarks:** Server-side `DataGrid` paging `< 200 ms` on 50,000+ documents; zero EF Core N+1 queries; deterministic stream disposal (`using`) during PDF watermarking.
5. **Security Verification:** Zero unauthenticated protected routes, zero secrets in source control, verified file magic-byte checks, validated hex colors & watermark placeholder allowlists, append-only `AuditLogs`, verified HTTPS/CSRF/CSP headers.
