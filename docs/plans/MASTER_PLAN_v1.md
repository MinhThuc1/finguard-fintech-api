# FinGuard — Master Project Plan (Start-to-End)

> **Document ID**: `FG-PLAN-001`
> **Version**: `v1.0` (Living Document — structured for incremental updates across `v1.0` → `v1.1` → `v2.0`)
> **Status**: Baseline Approved via `/grill-with-docs`
> **Created**: `2026-12-02`
> **Last Updated**: `2026-12-02`
> **Repository**: `finguard-fintech-api` (`src/` NestJS API + `frontend/` React 19 Web App)
> **Source Context**: [docs/PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) · [docs/SRS/README.md](../SRS/README.md) · [docs/basic-design/README.md](../basic-design/README.md) · [prisma/schema.prisma](../../prisma/schema.prisma)

---

## Document Control & Update Protocol

This Master Plan is the single end-to-end execution blueprint for **FinGuard** — from the verified current codebase through full backend/frontend implementation, SePay sandbox integration, P2S security testability, public deployment, and MoMo Tech Contest submission.

### How to Update This Plan in Future Versions

| Update Type | Version Bump | Required Actions |
| :--- | :--- | :--- |
| Clarifications, task checkboxes, bugfixes, date adjustments | `v1.0.x` (patch) | Update inline checkboxes/status + append a row to the **Changelog** below. |
| Shipping `v1.1` features (Transaction PIN, Password Change/Reset, HttpOnly cookies) or adding/modifying an endpoint/screen | `v1.1` (minor) | Promote tagged items from `[v1.1]` to `[v1.0 → Shipped]` / `[v1.1 → Active]`, record a new ADR in [docs/SRS/ADRs.md](../SRS/ADRs.md), update [docs/basic-design/ApiContracts.md](../basic-design/ApiContracts.md), and log in Changelog. |
| Expanding into `v2.0` product capabilities (Disputes/Refund requests, Notifications, Cash-Out) | `v2.0` (major) | Fork or bump to `MASTER_PLAN_v2.md` (or promote `[v2.0]` catalog rows into active execution phases) and add corresponding SRS Use Cases & Screen Specs. |

### Changelog

| Version | Date | Author / Session | Summary of Changes |
| :--- | :--- | :--- | :--- |
| **`v1.0`** | `2026-12-02` | `/grill-with-docs` alignment | Initial start-to-end Master Plan reconciling [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), SRS `v1.0`, and Basic Design `v1.0`. Locked phased release scope (`v1.0` / `v1.1` / `v2.0`), full 23-screen catalog (10 core + 6 system/guard + 7 future), complete function/API matrix, minimal `v1.0` Prisma schema delta, dual-mode SePay sandbox + webhook simulator, P2S `test-support` 5-persona contract, deployment topology, and contest deliverables. Captured `ADR-015`–`ADR-017`. |

---

## 1. Executive Summary & System Boundary

The team is delivering two connected components for **MoMo Tech Contest 2026** (*"Imagine the Future Workspace — Human Centered. AI Powered"*, theme: Cybersecurity):

1. **P2S (External Repository — Owned by Hùng)**: The AI-enabled cybersecurity testing product (recorder, OpenAPI grounding, state replay, LLM mutation engine, semantic adjudication). **Out of code scope for this repository**, but this repo must expose a clean OpenAPI contract (`/api-json`), realistic stateful money transitions, canonical seeded personas, deterministic reset/seed endpoints (sandbox only), and reproducible E2E traces.
2. **FinGuard (This Repository — Owned by Thức & Khang)**: A realistic, browser-usable Vietnamese digital wallet (`finguard-web`) and stateful REST API (`finguard-fintech-api`) providing correct, atomic VND money and account workflows.

```mermaid
flowchart LR
  Reviewers["Contest Reviewers & End Users"] --> DemoWeb["FinGuard Web (Demo SPA)"]
  DemoWeb --> DemoAPI["FinGuard API (Demo Env, no public reset)"]
  DemoAPI --> DemoDB[("PostgreSQL 16 (Demo)")]
  DemoAPI <-->|"SePay Sandbox VA/VietQR + HMAC Webhook"| SePay["SePay Sandbox"]

  P2S["P2S AI Testing Pipeline (Hung)"] -->|"OpenAPI + Authenticated Traces + Reset/Seed"| SandboxAPI["FinGuard API (P2S Sandbox Env)"]
  SandboxAPI --> SandboxDB[("PostgreSQL 16 (Resettable)")]
  SandboxAPI -.->|"Non-prod Webhook Simulator"| SandboxAPI
```

### Hard Scope Guardrails (Never Violate)
- **No fake AI inside FinGuard**: AI value lives in P2S. Do not add simulated AI chatbots, fraud-score mocks, or anti-scam widgets to FinGuard.
- **No AITasker marketplace artifacts**: No `CLIENT`/`EXPERT` roles, engagements, milestones, Redis, or WebSockets.
- **No real-money production banking**: External provider integration targets **SePay Sandbox** only.
- **Plain end-user UI copy**: Never expose developer jargon (`JWT`, `bcrypt`, `BigInt`, `ADR-XXX`, `GET/POST`, `src/*`, or raw `BE Pending`) in user-facing UI text once a feature is wired; keep unbuilt screens clearly communicated in friendly plain language.

---

## 2. Release Versioning & Scope Matrix (`v1.0` → `v1.1` → `v2.0`)

Every screen, function, API endpoint, and schema change in this plan carries one of three release tags:

| Release Tag | Target Milestone | Scope Summary |
| :--- | :--- | :--- |
| **`[v1.0]`** | **Contest Baseline (Build Now)** | Tier A Core Wallet (`Auth`, `Wallet/Ledger`, `SePay VA/VietQR Top-Up + Cancel`, `P2P Transfer + Recipient Lookup + Optional Memo`, `My QR + Scan QR`, `Activity + Receipt`) + **Minimal Admin Console** (`Search`, `Inspect`, `Freeze/Unfreeze`, `Suspend/Reactivate`, audited `REFUND`/`ADJUSTMENT`) + **All 6 System/Guard Screens** + **P2S `test-support`** (`reset`, `seed` 5 personas, `webhook simulator`) + **Versioned Prisma Migrations** + **E2E Trace Scripts** + **Public Deployment & Contest Submission Package**. |
| **`[v1.1]`** | **Post-Launch Hardening & User Security** | Optional **6-digit Transaction PIN** (`setup`/`change`/`reset`/`disable`, step-up challenge on P2P transfer, 5-failure 15m lockout, Admin Reset PIN), **Account Password Change** (`PATCH /auth/password`), **Forgot / Reset Password** flow, **Profile Edit** (`fullName`), **HttpOnly Cookie + Refresh Token Rotation** for web sessions (retaining Bearer JWT for P2S API traces). |
| **`[v2.0]`** | **Extended Fintech Product Flows** | **User-Initiated Refund / Dispute Request** & settlement lifecycle, **In-App Notifications / Alerts Center**, **Bank Cash-Out / Settlement Withdrawal**, **Saved Beneficiary Contacts / Split Requests**, and multi-locale (`EN`/`VI`) switching. |

---

## 3. Verified Starting Baseline (As of `2026-12-02`)

Before executing Phase 1, the following repository state is verified on branch `ui/homepage` (merged with `feat/auth-integration`):

| Layer | Verified Implemented (`[EXISTS]`) | Pending / Gaps to Close in `v1.0` |
| :--- | :--- | :--- |
| **Database (`prisma/schema.prisma`)** | 6 tables (`User`, `Wallet`, `Payment`, `WalletTransaction`, `Transfer`, `ProcessedWebhook`), 6 enums, `BigInt` VND fields. Uses `prisma db push`. | Add `AdminAuditLog`, `WalletTransaction.idempotencyKey`, `Transfer.note`; initialize versioned `prisma/migrations/`. |
| **Backend (`src/`)** | `GET /health`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, Swagger `/api`, OpenAPI `/api-json`, `BigInt.prototype.toJSON`, smoke & auth integration tests (`npm test`). | Implement `src/wallet`, `src/payments`, `src/sepay`, `src/transfers`, `src/admin`, `src/test-support`, global standardized error code envelope, rate limiting, and `rawBody` capture for SePay HMAC. |
| **Frontend (`frontend/src/`)** | React 19 + Vite 7 + Tailwind CSS 4 + React Router + Zustand 5 + Axios Bearer interceptor. Live Auth (`SCR-01`), Home shell (`SCR-02`), Top-Up draft UI (`SCR-03`), Transfer shell (`SCR-05`), My QR (`SCR-06`), Scan QR parser (`SCR-07`), Activity shell (`SCR-08`), Me/Security shell (`SCR-09`), Dual Dark/Light theme, BrandSplash (`SCR-SYS-01`). | Wire real API calls (remove stub/`PendingBeBanner` gates for `v1.0` features); build **missing routes**: `/top-up/:paymentId` (`SCR-04`), `/admin` & `/admin/users/:userId` (`SCR-10`), `404` (`SCR-SYS-02`), `403` (`SCR-SYS-03`), Error Boundary + Offline (`SCR-SYS-04`), full `ActiveWalletGuard` lock view (`SCR-SYS-05`), proactive JWT expiry banner (`SCR-SYS-06`). |
| **Docs (`docs/`)** | `PROJECT_CONTEXT.md`, SRS `v1.0` (`UC-01`–`UC-16`, `ADR-001`–`ADR-014`), Basic Design `v1.0` (`SCR-01`–`SCR-10`, `Screenflow.md`, `ApiContracts.md`), 4 visual diagrams (`docs/diagrams/`). | Add this `MASTER_PLAN_v1.md`, `ADR-015`–`ADR-017`, Glossary terms, P2S Scenario & Trace Playbook, E2E test scripts, and Contest Deliverables (1-page PDF guide, 10-slide deck, 3-min video). |
| **Deployment** | Multi-stage Node 20 `Dockerfile` (port `3001`) + `docker-compose.yml` (PostgreSQL 16 on `5433`). | Separate `APP_ENV` from `NODE_ENV` (so `test-support` never leaks into Reviewer Demo), deploy API + DB + SPA publicly with HTTPS, configure SePay sandbox webhook URL. |

---

## 4. Complete Screen Catalog (All Possible Screens, States & Future Views)

Every screen that can happen across authenticated, unauthenticated, admin, error/guard, and planned future journeys is cataloged below (**23 screens total**: 10 Core Product + 6 System/Guard + 7 Planned Future).

### 4.1 Core Product Screens (`SCR-01` – `SCR-10`) — All in `[v1.0]`

| ID | Screen Name | Route(s) | Guard / Actor | Release | Detailed States, Modals & Interactions | Spec Link |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **SCR-01** | **Authentication (Sign In & Create Account)** | `/auth` (aliases `/login`, `/register`; unauthenticated `/` redirects here) | `PublicOnlyGuard` (Guest) | `[v1.0]` *(Live)* | Sign In tab, Create Account tab (atomic User + `0 VND` Wallet), inline password policy feedback, `?reason=session_expired` / suspended alert banner, safe internal `?returnUrl` preservation, `401` / `409` inline errors. | [SCR-01](../basic-design/Screens/SCR-01-Auth.md) |
| **SCR-02** | **Wallet Home Dashboard** | `/` | `AuthGuard` (`ACTIVE` User/Admin) | `[v1.0]` | VND Balance Hero Card with eye privacy mask toggle (`localStorage`), wallet status pill (`ACTIVE`/`FROZEN`), 4-tile core action strip (**Top Up**, **Transfer**, **Scan QR**, **My QR**), **Pending Top-Up Resume Banner** (live countdown), dismissible **Get Started** card (`0 VND` wallets), 1-tap **Quick Send** recent recipients, honest **Wallet Summary** (Money In / Money Out + Daily Limit progress bar), **Recent Activity** preview (5–10 rows) with empty/loading/error states. | [SCR-02](../basic-design/Screens/SCR-02-WalletHome.md) |
| **SCR-03** | **Top-Up Initiate (Amount Selection)** | `/top-up` (supports `?suggestedAmount=<int>`) | `AuthGuard` + `ActiveWalletGuard` | `[v1.0]` | Preset VND chips (`50k`–`2M`), custom integer VND input (`BigInt` safe), live configured bounds display (`10,000`–`50,000,000 VND`), shortfall prefill when arriving from Transfer insufficient balance, fresh UUID `idempotencyKey` per submission, `409 CONCURRENT_PENDING_LIMIT` prompt with resume link, `502` retry (new key) vs timeout retry (same key). | [SCR-03](../basic-design/Screens/SCR-03-TopUpInitiate.md) |
| **SCR-04** | **Top-Up Checkout & Status Tracker** | `/top-up/:paymentId` | `AuthGuard` (BE verifies ownership; `404` for non-owner) | `[v1.0]` *(New Route)* | **Active View (`CREATED`/`PENDING`)**: SePay VietQR image + Download PNG, copyable `vaNumber` / exact `amount` / `orderCode`, live server-derived `expiresAt` countdown, 4s HTTP polling (15s hidden-tab backoff), throttled **Check Status Now**, **Cancel Order** confirmation modal (handles race if webhook settled `PAID`). **4 Terminal Views**: `PAID` Receipt (with **Continue Transfer to {fullName} →** if shortfall draft exists), `CANCELLED`, `EXPIRED` (final verification before expiring + warning not to pay old VA), `FAILED`. | [SCR-04](../basic-design/Screens/SCR-04-TopUpCheckout.md) |
| **SCR-05** | **P2P Wallet Transfer Flow** | `/transfer` (supports `?walletId=...&amount=...&note=...`) | `AuthGuard` + `ActiveWalletGuard` | `[v1.0]` | **Step 1 (Recipient)**: Email input, Recent Recipients chips, or QR/Web-link deep-link → authoritative server lookup (`fullName`, `walletStatus`), self-transfer/not-found/frozen/rate-limit handling. **Step 2 (Amount & Memo)**: Live balance, remaining daily cap, quick chips, integer VND input, optional 140-char memo + quick-memo chips, **Shortfall → Save Draft & Top Up** bridge. **Step 3 (Review & Confirm)**: Recipient, amount, `0 VND` fee, memo, estimated post-balance, locked `idempotencyKey`. *(In `[v1.1]`: Step 3b PIN Modal if enabled.)* **Outcome Views**: `COMPLETED` Receipt (**Send Again**, **Save Receipt PNG**, copy Transfer ID, Back to Home), **Uncertain Timeout Recovery** (reuses exact `idempotencyKey` + link to Activity), **Failed / Rejected** view. | [SCR-05](../basic-design/Screens/SCR-05-TransferFlow.md) |
| **SCR-06** | **My Receive QR (QR Hub)** | `/qr/receive` | `AuthGuard` | `[v1.0]` *(Live)* | Segmented QR Hub toggle (`Scan QR ↔ My QR`), high-contrast single-identifier QR (`finguard://pay?v=1&walletId=<uuid>[&amount=<int>][&note=<uri>]`) on `#ffffff` quiet zone, optional **Set Amount & Memo** dynamic request panel + Reset, **Download QR (PNG)**, **Copy Web Payment Link** (`/transfer?walletId=...`), **Copy Email / Wallet ID**, Frozen wallet incoming-transfer warning banner. | [SCR-06](../basic-design/Screens/SCR-06-MyQr.md) |
| **SCR-07** | **Scan-to-Pay QR (QR Hub)** | `/qr/scan` | `AuthGuard` + `ActiveWalletGuard` | `[v1.0]` | Segmented QR Hub toggle (`Scan QR ↔ My QR`), 3 web-friendly input modes: **Live Camera** (`getUserMedia` + permission-denied recovery), **Upload QR Image** (PNG/JPG/WebP), and **Manual FinGuard Link / Email Fallback**. Validates `finguard://pay?v=1&...`, rejects external bank VietQR / self-QR / malformed URLs with targeted inline guidance, resolves recipient via server lookup before routing to `SCR-05` Step 2. | [SCR-07](../basic-design/Screens/SCR-07-ScanQr.md) |
| **SCR-08** | **Activity (Ledger & Top-Up Orders) + Receipt Drawer** | `/activity` (query `?tab=ledger\|orders&tx=:id`) | `AuthGuard` | `[v1.0]` | **Tab 1 — Ledger History (`WalletTransaction`)**: Period cashflow summary (Money In / Money Out), filters by type (`TOP_UP`, `TRANSFER_IN`, `TRANSFER_OUT`, `REFUND`, `ADJUSTMENT`), date range, and pagination. **Tab 2 — Top-Up Orders (`Payment`)**: Filter by status (`PENDING`, `PAID`, `EXPIRED`, `CANCELLED`, `FAILED`), **Resume Payment** CTA on active orders. **Receipt Drawer/Modal (`?tx=:id`)**: Reference ID, counterparty, memo, `balanceBefore`, `amount`, `balanceAfter`, timestamp, **Send Again** (`TRANSFER_OUT`), **Save Receipt PNG**. | [SCR-08](../basic-design/Screens/SCR-08-ActivityAndReceipt.md) |
| **SCR-09** | **Me / My Wallet (Profile, Limits & Security Center)** | `/me` (alias `/security`) | `AuthGuard` | `[v1.0]` *(PIN & Password in `[v1.1]`)* | 4-block MoMo-style hub: (1) **Profile Identity Header** (`fullName`, `email`, `walletId` copy, status pill, 1-tap My QR shortcut, mobile Admin shortcut for `ADMIN`), (2) **Transaction Limits Card** (live read-only Top-Up & P2P min/max + Daily Used/Remaining progress bar from `GET /wallet`), (3) **Security & Preferences** (Dark/Light theme toggle, balance mask default; `[v1.1]` placeholders for Transaction PIN & Change Password cleanly marked as upcoming), (4) **Session & Sign Out** action. | [SCR-09](../basic-design/Screens/SCR-09-SecurityAndLimits.md) |
| **SCR-10** | **Minimal Admin Web Console** | `/admin`, `/admin/users/:userId` | `AuthGuard` + `AdminRoleGuard` (`ADMIN` only) | `[v1.0]` *(New Route)* | **Directory (`/admin`)**: Search users by email/name/walletId, filter by `UserStatus` / `WalletStatus` / `UserRole`, paginated user+wallet table. **User & Wallet Inspector (`/admin/users/:userId`)**: Profile & live balance summary, **Freeze / Unfreeze Wallet** modal (mandatory reason), **Suspend / Reactivate User** modal (mandatory reason), **Post Manual `REFUND` or `ADJUSTMENT`** modal (type, direction credit/debit, amount, referenceType/referenceId, mandatory reason, UUID `idempotencyKey`), tabs for **Target Ledger**, **Target Top-Up Orders**, and **Admin Audit Log**. Enforces segregation-of-duties (blocks self-action and Admin-on-Admin actions). *(Admin Reset User PIN added in `[v1.1]`.)* | [SCR-10](../basic-design/Screens/SCR-10-AdminConsole.md) |

### 4.2 System, Guard & Error Screens (`SCR-SYS-01` – `SCR-SYS-06`) — All in `[v1.0]`

| ID | Screen / Overlay Name | Trigger / Route | Release | User Experience & Recovery Action |
| :--- | :--- | :--- | :---: | :--- |
| **SCR-SYS-01** | **App Boot / Session Hydration Splash** | Cold load when stored `accessToken` is verifying `GET /auth/me` | `[v1.0]` *(Live)* | Centered FinGuard `BrandSplash` preventing flash of unauthenticated content; transitions smoothly to target route or `/auth`. |
| **SCR-SYS-02** | **404 Not Found Screen** | Unmatched route `*` (authenticated or public) | `[v1.0]` *(New)* | Clean FinGuard-styled 404 screen (replaces silent `<Navigate to="/" />`), stating the page does not exist with **Back to Wallet Home** (or **Go to Sign In**) CTA. |
| **SCR-SYS-03** | **403 Access Denied Screen** | Standard `USER` navigates directly to `/admin*` or receives `403 ADMIN_REQUIRED` | `[v1.0]` *(New)* | Clear permission notice explaining restricted access with **Back to Wallet Home** CTA; never leaks admin data. |
| **SCR-SYS-04** | **500 Error Boundary & API Offline Banner/View** | Uncaught React render crash OR network unreachable (no HTTP response) | `[v1.0]` *(New)* | React Error Boundary fallback with **Reload App** + **Back to Home**; non-blocking top **Connection Unavailable** banner with **Retry** button when API is unreachable. |
| **SCR-SYS-05** | **Frozen Wallet Read-Only Lock State** | `wallet.status === 'FROZEN'` globally (banner) and on `/top-up`, `/transfer`, `/qr/scan` (guard view) | `[v1.0]` *(New)* | Global amber/coral top banner across all authenticated screens + dedicated read-only lock card on blocked write routes explaining funds are safe and balance/history remain viewable, with links to `/` and `/activity`. |
| **SCR-SYS-06** | **Session Expiry Warning & Forced Logout Interstitial** | `< 5m` remaining on JWT `exp` (proactive warning) OR any `401` (expired token / `SUSPENDED` account) | `[v1.0]` *(New)* | Non-blocking amber countdown strip with **Sign In Again** CTA at `< 5m`; on `401`, stops all pollers, purges Zustand session/cache, and redirects to `/auth?reason=session_expired` with clear explanation banner. |

### 4.3 Planned Future Screens (`SCR-FUT-01` – `SCR-FUT-07`) — Reserved for `[v1.1]` / `[v2.0]`

Cataloged upfront so routing, IA, and backend modules remain cleanly extensible without breaking `v1.0`:

| ID | Screen Name | Planned Route(s) | Target Release | Purpose & Backend Dependency |
| :--- | :--- | :--- | :---: | :--- |
| **SCR-FUT-01** | **Forgot Password & Reset Password** | `/auth/forgot-password`, `/auth/reset-password` | `[v1.1]` | Self-service password recovery via time-limited reset token (requires email/token delivery service + `PasswordResetToken` model). |
| **SCR-FUT-02** | **Transaction PIN Management & Challenge** | `/me/pin` (or modal on `SCR-09` & `SCR-05` Step 3b) | `[v1.1]` | Setup, change, password-verified reset/disable of optional 6-digit PIN + 5-attempt lockout countdown + Admin Reset PIN on `SCR-10`. |
| **SCR-FUT-03** | **Account Password Change & Session Hygiene** | `/me/password` (section on `SCR-09`) | `[v1.1]` | Authenticated `PATCH /auth/password` verifying `currentPassword`, enforcing strength, issuing fresh token; pairs with HttpOnly cookie + refresh token migration. |
| **SCR-FUT-04** | **Edit Profile & Account Details** | `/me/profile` | `[v1.1]` | Allow updating display `fullName` (`PATCH /auth/profile`) and viewing account creation/verification details. |
| **SCR-FUT-05** | **Notifications & Alerts Center** | `/notifications` | `[v2.0]` | Persistent inbox for incoming transfers, settled top-ups, admin wallet status changes, and security events (`Notification` model). |
| **SCR-FUT-06** | **User Refund / Dispute Request & Tracker** | `/disputes`, `/disputes/:disputeId` | `[v2.0]` | Allow end-users to open structured refund/dispute tickets on a `Payment` or `Transfer` and track Admin review/resolution states (`OPEN` → `APPROVED`/`REJECTED` → `REFUNDED`). |
| **SCR-FUT-07** | **Bank Cash-Out / Settlement Withdrawal** | `/withdraw`, `/withdraw/:withdrawalId` | `[v2.0]` | Outbound bank account linking and wallet-to-bank settlement withdrawal workflow (requires external payout provider integration). |

---

## 5. Complete Function & API Matrix (All Modules)

Every backend capability and frontend function is mapped below with its release tag, auth/guard requirement, and key invariants. Detailed JSON payload schemas remain anchored in [docs/basic-design/ApiContracts.md](../basic-design/ApiContracts.md).

### 5.1 Backend API & Business Functions

| Module | Function / Endpoint | Release | Guard / Access | Key Business Rules & Invariants |
| :--- | :--- | :---: | :--- | :--- |
| **Health** | `GET /health` | `[v1.0]` *(Live)* | Public | Returns service health + DB connectivity status. |
| **Auth** (`src/auth`) | `POST /auth/register` | `[v1.0]` *(Live)* | Public | Normalizes email, bcrypt (12 rounds), atomically creates `User(USER, ACTIVE)` + `Wallet(0 VND, ACTIVE)`, returns 1h Bearer JWT. |
| **Auth** | `POST /auth/login` | `[v1.0]` *(Live)* | Public | Verifies bcrypt password and `User.status === ACTIVE`; generic `401` on bad credentials; returns Bearer JWT. |
| **Auth** | `GET /auth/me` | `[v1.0]` *(Live)* | `JwtAuthGuard` | Rechecks active user in DB; returns safe user + wallet summary. Keep contract untouched (`ADR-009`). |
| **Auth** | `PATCH /auth/password` | `[v1.1]` | `JwtAuthGuard` | Verifies `currentPassword`, rejects identical password (`400 PASSWORD_UNCHANGED`), hashes new password, returns fresh JWT. |
| **Auth** | `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/refresh`, `POST /auth/logout` | `[v1.1]` | Public / Cookie | Self-service reset flow + HttpOnly refresh-token cookie rotation for browser hardening. |
| **Wallet** (`src/wallet`) | `GET /wallet` | `[v1.0]` | `JwtAuthGuard` | Single source of truth (`ADR-009`): live `balance`, `status`, env-configured `limits` (`topUpMin/Max`, `transferMin/Max`, `dailyTransferLimit`, `usedToday`, `remainingToday`), `security` (`hasTransactionPin: false` in `v1.0`), and `activePendingPayment` (if any). |
| **Wallet** | `GET /wallet/transactions` | `[v1.0]` | `JwtAuthGuard` | Owner-scoped paginated immutable ledger; filters (`type`, `from`, `to`, `page`, `limit`); returns `amount > 0`, signed `direction` (`CREDIT`/`DEBIT`), `balanceBefore`, `balanceAfter`, batch-resolved `counterparty` (`walletId`, `fullName`, `email` masked/safe), and period cashflow totals. |
| **Wallet** | `GET /wallet/transactions/:id` | `[v1.0]` | `JwtAuthGuard` | Owner-scoped single ledger receipt; returns `404 RESOURCE_NOT_FOUND` for missing OR non-owned IDs (anti-IDOR). |
| **Payments** (`src/payments`) | `POST /payments/top-up` | `[v1.0]` | `JwtAuthGuard` + `ACTIVE` wallet | Validates integer VND within configured min/max; enforces max concurrent `PENDING` orders (default `3`); persists `Payment` + calls SePay sandbox server-side to get `vaNumber`/`qrCodeUrl`/`expiresAt`; idempotent via `idempotencyKey` (`409` on payload conflict; `502` marks `FAILED`). |
| **Payments** | `GET /payments` | `[v1.0]` | `JwtAuthGuard` | Owner-scoped paginated Top-Up Orders; filter by `status`; lazily transitions past-due `CREATED`/`PENDING` orders to `EXPIRED`. |
| **Payments** | `GET /payments/:id` | `[v1.0]` | `JwtAuthGuard` | Owner-scoped order status for 4s polling; lazily marks `EXPIRED` when `now() > expiresAt`; `404` for non-owners. |
| **Payments** | `POST /payments/:id/cancel` | `[v1.0]` | `JwtAuthGuard` | Row-locked transition `CREATED`/`PENDING` → `CANCELLED`. If SePay webhook already settled `PAID`, returns `409 PAYMENT_ALREADY_PAID` with current `payment` object (never cancels paid order). |
| **SePay** (`src/sepay`) | `POST /webhooks/sepay` | `[v1.0]` | SePay HMAC / API Key verify on `rawBody` | Verifies signature/secret strictly server-side; deduplicates via `ProcessedWebhook(provider, providerEventId)`; matches `orderCode`/`amount`; atomically transitions `Payment` → `PAID`, credits `Wallet.balance`, writes `TOP_UP` `WalletTransaction`. Duplicate/late/invalid callbacks never double-credit. |
| **SePay** | SePay Sandbox API Client | `[v1.0]` | Server-internal only | Encapsulates SePay VA/VietQR creation and credentials (`SEPAY_API_TOKEN`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_BASE_URL`). Never exposed to browser or P2S. |
| **Transfers** (`src/transfers`) | `GET /transfers/recipient-lookup` | `[v1.0]` | `JwtAuthGuard` + Rate Limit | Accepts `?email=...` OR `?walletId=...`. Rejects self (`400 SELF_TRANSFER_NOT_ALLOWED`), inactive/frozen receiver (`422 RECIPIENT_UNAVAILABLE`), unknown (`404 RECIPIENT_NOT_FOUND`). Returns minimal fields only (`walletId`, `fullName`, `walletStatus`) to prevent enumeration. |
| **Transfers** | `POST /transfers` | `[v1.0]` | `JwtAuthGuard` + `ACTIVE` wallet | Atomic Prisma `$transaction`: deterministic sorted row-locks (`SELECT ... FOR UPDATE` on smaller UUID first to prevent deadlocks), checks sender/receiver `ACTIVE`, sender `balance >= amount`, per-tx & UTC+7 daily limit, `idempotencyKey` replay/conflict, debits sender, credits receiver, creates `Transfer(COMPLETED, note?)` + paired `TRANSFER_OUT` & `TRANSFER_IN` `WalletTransaction` rows (`description = note`). |
| **Transfers** | `GET /transfers/:id` | `[v1.0]` | `JwtAuthGuard` | Returns transfer detail only if caller is sender OR receiver (`404` otherwise). |
| **Security** (`src/security`) | `POST /security/pin/{setup,change,reset,disable}` | `[v1.1]` | `JwtAuthGuard` | Optional 6-digit bcrypt-hashed PIN, 5-attempt 15m lockout (`423 PIN_LOCKED`), password-verified reset/disable (`ADR-011`). |
| **Admin** (`src/admin`) | `GET /admin/users`, `GET /admin/users/:userId` | `[v1.0]` | `JwtAuthGuard` + `AdminRoleGuard` | Search/filter all users & wallets (`403 ADMIN_REQUIRED` for `USER`). |
| **Admin** | `GET /admin/wallets/:walletId/transactions`, `GET /admin/wallets/:walletId/payments`, `GET /admin/users/:userId/audit-logs` | `[v1.0]` | `JwtAuthGuard` + `AdminRoleGuard` | Full read-only inspection of any target wallet's ledger, top-up orders, and admin audit trail. |
| **Admin** | `PATCH /admin/wallets/:walletId/status` | `[v1.0]` | `JwtAuthGuard` + `AdminRoleGuard` | Toggle `ACTIVE ↔ FROZEN` with mandatory `reason`; writes `AdminAuditLog`; blocks self-freeze and Admin-on-Admin freeze (`ADR-011`). |
| **Admin** | `PATCH /admin/users/:userId/status` | `[v1.0]` | `JwtAuthGuard` + `AdminRoleGuard` | Toggle `ACTIVE ↔ SUSPENDED` with mandatory `reason`; writes `AdminAuditLog`; blocks self-suspend and Admin-on-Admin suspend (`ADR-011`). |
| **Admin** | `POST /admin/wallets/:walletId/adjustments` | `[v1.0]` | `JwtAuthGuard` + `AdminRoleGuard` | Atomic `REFUND` (credit) or `ADJUSTMENT` (credit or debit, checking `balance >= amount` on debit) with mandatory `reason`, `referenceType`, `referenceId`, and `idempotencyKey`; writes `WalletTransaction` + `AdminAuditLog`; blocks self-adjustment (`ADR-011`). |
| **Admin** | `POST /admin/users/:userId/reset-pin` | `[v1.1]` | `JwtAuthGuard` + `AdminRoleGuard` | Clears user's forgotten/locked PIN with mandatory reason + audit log (`ADR-011`). |
| **Test Support** (`src/test-support`) | `POST /test-support/reset` | `[v1.0]` | `APP_ENV !== 'production'` + `ENABLE_TEST_SUPPORT=true` + `X-Test-Support-Key` | Deterministically truncates application tables (`AdminAuditLog`, `ProcessedWebhook`, `WalletTransaction`, `Transfer`, `Payment`, `Wallet`, `User`) for clean P2S episode replay. **Hard-disabled (`404`) in Reviewer Demo & Production.** |
| **Test Support** | `POST /test-support/seed` | `[v1.0]` | Same non-prod test-support guard | Seeds 5 canonical deterministic personas + known credentials & balances (see §7.1), plus optional fixture pending payment / completed transfer. |
| **Test Support** | `POST /test-support/webhooks/sepay/simulate` | `[v1.0]` | Same non-prod test-support guard | Dispatches a deterministic SePay webhook event (`PAID` or `FAILED`, with configurable `providerEventId`) through the exact same `SePayService` settlement pipeline so P2S and local/sandbox demos can verify webhook idempotency & state transitions reliably. |
| **Cross-Cutting** | Standardized Error Filter + Code Catalog | `[v1.0]` | Global NestJS Filter | Ensures all errors emit `{ statusCode, error, code, message, details? }` matching [ApiContracts.md §1.3](../basic-design/ApiContracts.md#L70-L114). |
| **Cross-Cutting** | Request Rate Limiting (`@nestjs/throttler`) | `[v1.0]` | Auth, Lookup, Write routes | Protects `POST /auth/login`, `POST /auth/register`, and `GET /transfers/recipient-lookup` against brute-force & enumeration (`429 RATE_LIMIT_EXCEEDED`). |

### 5.2 Frontend Shared Functions & Utilities (`frontend/src/`)

| Area | Capability | Release | Notes |
| :--- | :--- | :---: | :--- |
| **Money & Formatting** | `BigInt`-safe integer VND parser, input sanitizer, comma-grouped `DM Mono` formatter, signed ledger delta display | `[v1.0]` | Zero floating-point math anywhere. |
| **QR Codec** | Generator (`qrcode` PNG export + `finguard://pay?v=1&walletId=...` + shareable web link) & Multi-mode Scanner (`getUserMedia` camera + image file decode + manual fallback + VietQR rejection) | `[v1.0]` | Single-identifier `walletId` prevents spoofing (`ADR-007`). |
| **Idempotency & Draft State** | UUID v4 generator bound to Review/Submit state; timeout-safe key reuse vs edit/4xx key rotation; session transfer draft persisted across shortfall Top-Up (`ADR-010`, `ADR-013`) | `[v1.0]` | Prevents accidental double-spend on double-click or retry. |
| **Polling Engine** | Visibility-aware 4s/15s HTTP poller for `SCR-04`, throttled manual refresh (2s), unmount cleanup, clock-skew-safe final expiry check (`ADR-004`) | `[v1.0]` | Zero WebSocket/Redis overhead. |
| **Receipt Exporter** | Client-side Canvas/SVG → PNG receipt generator for `SCR-05` & `SCR-08` + **Send Again** quick loop (`ADR-013`) | `[v1.0]` | Consumer wallet UX parity. |
| **Session & Theme** | Zustand auth store synchronized on `GET /wallet` (`ADR-009`), JWT `exp` `< 5m` watcher, `401` interceptor cleanup, Dark/Light theme toggle (`ADR-012`) | `[v1.0]` | Plain end-user wording across all banners/toasts. |

---

## 6. Data Model & Prisma Migration Plan (`v1.0`)

### 6.1 Switching to Versioned Migrations
Currently the repo uses `prisma db push` without migration history. Before implementing `v1.0` schema changes:
1. Baseline the existing 6-table schema as `0001_init_finguard_core` using `prisma migrate dev`.
2. Add `0002_v1_admin_audit_and_transfer_note` for the minimal `v1.0` delta below.
3. Use `npx prisma migrate deploy` in deployment startup/CI scripts (never `db push` in deployed environments).

### 6.2 Minimal `v1.0` Prisma Schema Delta (Confirmed via `ADR-016`)

Existing 6 models remain intact (`User`, `Wallet`, `Payment`, `WalletTransaction`, `Transfer`, `ProcessedWebhook`). Three focused additions land in `v1.0`:

```prisma
// 1. Transfer — add optional memo for symmetry on PENDING/FAILED/COMPLETED rows
model Transfer {
  // ... existing fields ...
  note String?
}

// 2. WalletTransaction — optional unique idempotencyKey for Admin REFUND/ADJUSTMENT
model WalletTransaction {
  // ... existing fields ...
  idempotencyKey String? @unique
}

// 3. New immutable AdminAuditLog table for mandatory governance trail
model AdminAuditLog {
  id           String   @id @default(uuid())
  adminUserId  String
  targetUserId String
  action       String   // WALLET_FREEZE | WALLET_UNFREEZE | USER_SUSPEND | USER_REACTIVATE | MANUAL_REFUND | MANUAL_ADJUSTMENT
  reason       String
  metadata     Json?
  createdAt    DateTime @default(now())

  @@index([targetUserId, createdAt])
  @@index([adminUserId, createdAt])
}
```

### 6.3 Deferred Schema Deltas (`[v1.1]` / `[v2.0]`)
- **`[v1.1]`**: `User.transactionPinHash String?`, `User.pinFailedAttempts Int @default(0)`, `User.pinLockedUntil DateTime?`; `PasswordResetToken` table; `RefreshToken` table (for HttpOnly cookie rotation).
- **`[v2.0]`**: `Dispute` / `RefundRequest` table, `Notification` table, `Withdrawal` table.

---

## 7. P2S Security Testability, Seed Personas & E2E Trace Plan

FinGuard exists to give **P2S** a rich, realistic stateful fintech API target. Every `v1.0` endpoint must be documented in Swagger (`/api` and `/api-json`) with explicit request/response DTOs, status codes, and security annotations (`@ApiBearerAuth()`).

### 7.1 Canonical Seed Personas (`POST /test-support/seed`)

| Persona | Email (Sandbox Seed) | Role | User Status | Wallet Status | Initial Balance | Primary P2S Test Role |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **User A (Primary)** | `user.a@finguard.test` | `USER` | `ACTIVE` | `ACTIVE` | `5,000,000 VND` | Happy-path sender, top-up initiator, victim/owner in IDOR tests |
| **User B (Peer / Attacker)** | `user.b@finguard.test` | `USER` | `ACTIVE` | `ACTIVE` | `1,000,000 VND` | P2P recipient, cross-user IDOR attacker probing User A's wallet/payments/transfers |
| **User C (Frozen Wallet)** | `user.frozen@finguard.test` | `USER` | `ACTIVE` | `FROZEN` | `2,000,000 VND` | Read-only access ok; blocked from top-up, sending, or receiving transfers (`403`/`422`) |
| **User D (Suspended)** | `user.suspended@finguard.test` | `USER` | `SUSPENDED` | `ACTIVE` | `500,000 VND` | Blocked at login and on all Bearer endpoints (`401`) |
| **Admin** | `admin@finguard.test` | `ADMIN` | `ACTIVE` | `ACTIVE` | `0 VND` | Admin console operations, RBAC privilege-escalation contrast vs `USER`, self-action blocks |

*(Sandbox seed passwords are read from env or deterministic non-prod test defaults, never reused as real credentials, and documented only for sandbox test runs.)*

### 7.2 High-Value P2S Security & Stateful Mutation Scenarios

Every scenario below will have a deterministic API E2E script under `test/` so Hùng's P2S pipeline can record valid prefixes and test mutations reproducibly:

| Category | Scenario | Expected Authoritative Outcome |
| :--- | :--- | :--- |
| **IDOR / Ownership** | User B calls `GET /wallet/transactions/:id`, `GET /payments/:id`, `POST /payments/:id/cancel`, or `GET /transfers/:id` belonging to User A | `404 RESOURCE_NOT_FOUND` (no existence leak, zero mutation) |
| **Privilege Escalation (RBAC)** | Standard `USER` calls any `/admin/*` endpoint | `403 ADMIN_REQUIRED` |
| **Admin Segregation of Duties** | Admin attempts self-adjustment, self-freeze, self-suspend, or freezing/suspending another Admin | `403 ADMIN_SELF_ACTION_FORBIDDEN` / `403 ADMIN_TARGET_FORBIDDEN` |
| **Lifecycle / State Machine** | Cancel an already `PAID` / `EXPIRED` / `CANCELLED` payment; pay an `EXPIRED` payment; transfer from/to a `FROZEN` wallet | `409 PAYMENT_ALREADY_PAID` / `409 PAYMENT_NOT_CANCELLABLE` / `403 WALLET_FROZEN` / `422 RECIPIENT_UNAVAILABLE` |
| **Idempotency & Replay** | Re-submit `POST /transfers` or `POST /payments/top-up` with same `idempotencyKey` (same payload vs tampered amount/recipient); replay identical SePay webhook event ID twice | Same payload → original response (credited/debited **once**); tampered payload → `409 IDEMPOTENCY_KEY_CONFLICT`; duplicate webhook → `200` no-op via `ProcessedWebhook` |
| **Concurrency / Double-Spend** | Fire 5 parallel `POST /transfers` requests with distinct keys totaling `> balance` simultaneously | Sorted `SELECT ... FOR UPDATE` serializes locks; balance never goes negative; exact sum of ledger deltas equals `balanceAfter - balanceBefore` |
| **Webhook Integrity** | Call `POST /webhooks/sepay` with invalid/missing HMAC signature, wrong amount, or unknown `orderCode` | `401`/`403` rejected; zero balance mutation |
| **Input & Money Safety** | Negative, zero, float (`"100.5"`), overflow, or non-numeric VND amounts; self-transfer; extra unwhitelisted DTO fields | `400 VALIDATION_ERROR` / `400 SELF_TRANSFER_NOT_ALLOWED` / `422 AMOUNT_OUT_OF_BOUNDS` |
| **Account Suspension** | Admin suspends User A mid-session; User A replays previously valid JWT | `401 SESSION_INVALID` on every subsequent request |
| **Production Harness Safety** | Call `/test-support/*` when `APP_ENV=production` or `ENABLE_TEST_SUPPORT !== 'true'` | `404 Not Found` (routes unmounted or hard-blocked) |

---

## 8. Start-to-End Execution Roadmap & Team Ownership

Aligned with team strengths in [PROJECT_CONTEXT.md §2 & §9](../PROJECT_CONTEXT.md) (**Thức**: Backend & SePay, **Khang**: Frontend, UX & BA/PM, **Hùng**: P2S Integration & Trace Spec) and the **MoMo Tech Contest 2026** timeline (Qualifying ending ~Dec 3, Final Round ~Dec 11 — verify live contest portal dates):

### Phase 0 — Alignment, Baseline & Database Migrations *(Day 1)*
- **Owner**: Thức + Khang + Hùng (Shared sign-off)
- **Tasks**:
  - [ ] Confirm this `MASTER_PLAN_v1.md` and `ApiContracts.md` error code catalog across Thức, Khang, and Hùng.
  - [ ] Confirm SePay Sandbox account ownership, API credentials, VA/VietQR endpoint shape, and webhook signing format.
  - [ ] Baseline `prisma/migrations/0001_init_finguard_core` and apply `0002_v1_admin_audit_and_transfer_note` (`AdminAuditLog`, `WalletTransaction.idempotencyKey`, `Transfer.note`).
  - [ ] Add global NestJS Exception Filter emitting `{ statusCode, error, code, message, details? }` + enable raw request body buffering for `/webhooks/sepay` + configure `@nestjs/throttler`.
- **Exit Criteria**: `npx prisma migrate status` clean; existing `npm test` (health + auth flow) passes 100%; OpenAPI `/api-json` compiles cleanly.

### Phase 1 — Wallet, Immutable Ledger & SePay Top-Up Slice *(Vertical Slice 1)*
- **Backend (Thức)**:
  - [ ] Implement `src/wallet`: `GET /wallet` (balance, status, limits, daily usage, `activePendingPayment`), `GET /wallet/transactions` (filters, pagination, counterparty batch resolution, cashflow totals), `GET /wallet/transactions/:id`.
  - [ ] Implement `src/sepay`: server-side SePay Sandbox API client + HMAC/secret verifier + `POST /webhooks/sepay` (`ProcessedWebhook` dedup + atomic `Payment → PAID` + `Wallet.balance += amount` + `TOP_UP` `WalletTransaction`).
  - [ ] Implement `src/payments`: `POST /payments/top-up`, `GET /payments`, `GET /payments/:id` (lazy `EXPIRED` check), `POST /payments/:id/cancel` (row-locked race check against `PAID`).
  - [ ] Annotate all DTOs/controllers with `@nestjs/swagger`.
- **Frontend (Khang)**:
  - [ ] Wire `SCR-02` (`WalletHomePage`) to live `GET /wallet` + `GET /wallet/transactions?limit=5` (sync `useAuthStore.user.wallet`, enable Pending Top-Up Resume Banner, Quick Send contacts, Wallet Summary, and Get Started card).
  - [ ] Wire `SCR-03` (`TopUpPage`) to `POST /payments/top-up` with `BigInt` validation, preset chips, shortfall `?suggestedAmount`, and idempotency key lifecycle.
  - [ ] Build `SCR-04` (`TopUpCheckoutPage` at `/top-up/:paymentId`) with VietQR display/download, copyable VA/amount/orderCode, `expiresAt` countdown, 4s/15s visibility polling, manual refresh, Cancel Order modal, and all 4 terminal views (`PAID` + shortfall transfer resume CTA, `CANCELLED`, `EXPIRED`, `FAILED`).
- **Acceptance Gate**: User registers → creates top-up → receives SePay VA/QR → webhook credits wallet exactly once (duplicate webhook is a no-op) → balance and `TOP_UP` ledger update atomically → cancel vs. webhook race behaves safely.

### Phase 2 — Atomic P2P Transfers, QR Suite & Activity Receipts *(Vertical Slice 2)*
- **Backend (Thức)**:
  - [ ] Implement `src/transfers`: rate-limited `GET /transfers/recipient-lookup` (email or `walletId`), atomic `POST /transfers` (deterministic sorted `SELECT ... FOR UPDATE`, limits, daily UTC+7 cap, idempotency replay/conflict, `TRANSFER_OUT` + `TRANSFER_IN` rows), and `GET /transfers/:id`.
- **Frontend (Khang)**:
  - [ ] Wire `SCR-05` (`TransferPage`) full 3-step wizard (`Recipient → Amount/Memo → Review & Confirm → Receipt`), deep-link support (`/transfer?walletId=...&amount=...&note=...`), shortfall draft persistence (`SCR-05 → SCR-03 → SCR-04 → SCR-05`), uncertain-timeout retry reusing exact `idempotencyKey`, **Send Again**, and **Save Receipt PNG**.
  - [ ] Wire `SCR-07` (`ScanQrPage`) server recipient lookup after decoding `finguard://pay?v=1&...` (camera + image upload + manual fallback) and verify seamless `SCR-06 ↔ SCR-07` QR Hub switching.
  - [ ] Wire `SCR-08` (`ActivityPage`) to live `GET /wallet/transactions` (Ledger tab) + `GET /payments` (Top-Up Orders tab with Resume CTA) + live Receipt Drawer (`?tx=:id`) with `balanceBefore`/`balanceAfter`, Send Again, and Save PNG.
  - [ ] Wire `SCR-09` (`SecurityPage` / `/me`) live limits & daily usage bar from `GET /wallet`; clearly label deferred `v1.1` controls (Transaction PIN & Change Password) in friendly end-user copy without broken buttons.
- **Acceptance Gate**: User A transfers to User B via email and via scanned My QR → balances and both ledgers update atomically → concurrent double-spend, self-transfer, frozen wallet, insufficient balance, and duplicate idempotency key all match spec.

### Phase 3 — Minimal Admin Console & System/Guard Screens *(Vertical Slice 3)*
- **Backend (Thức)**:
  - [ ] Implement `src/admin` guarded by `AdminRoleGuard`: `GET /admin/users`, `GET /admin/users/:userId`, `GET /admin/wallets/:walletId/{transactions,payments}`, `GET /admin/users/:userId/audit-logs`, `PATCH /admin/wallets/:walletId/status`, `PATCH /admin/users/:userId/status`, `POST /admin/wallets/:walletId/adjustments` (`REFUND`/`ADJUSTMENT` with idempotency + `AdminAuditLog` + segregation-of-duties checks).
- **Frontend (Khang)**:
  - [ ] Build `SCR-10` (`AdminConsolePage` at `/admin` and `AdminUserDetailPage` at `/admin/users/:userId`) behind `AdminRoleGuard`, including search, Freeze/Unfreeze modal, Suspend/Reactivate modal, Manual `REFUND`/`ADJUSTMENT` modal, Target Ledger/Orders tabs, and Audit Log view.
  - [ ] Implement all missing System/Guard screens (`SCR-SYS-02` 404, `SCR-SYS-03` 403, `SCR-SYS-04` Error Boundary & Offline recovery, `SCR-SYS-05` Frozen Wallet lock view + global banner, `SCR-SYS-06` `< 5m` JWT expiry warning strip + `401` forced-logout redirect).
  - [ ] Run visual polish & browser verification pass across Desktop (`>= 768px`) and Mobile (`< 768px`), both Obsidian Dark and Warm Alabaster Light themes, ensuring zero plain-copy violations and zero icon-in-box violations.
- **Acceptance Gate**: Admin freezes User A → User A immediately hits read-only lock on `/transfer` & `/top-up`; Admin suspends User A → User A is logged out on next request; Admin posts `REFUND`/`ADJUSTMENT` → atomic ledger entry + audit log appear; regular `USER` hitting `/admin` sees `403`.

### Phase 4 — P2S `test-support`, OpenAPI Finalization & Automated E2E Traces
- **Backend (Thức) + P2S Lead (Hùng)**:
  - [ ] Implement `src/test-support` strictly gated by `APP_ENV !== 'production'` AND `ENABLE_TEST_SUPPORT=true` AND `X-Test-Support-Key`: `POST /test-support/reset`, `POST /test-support/seed` (5 canonical personas), `POST /test-support/webhooks/sepay/simulate`.
  - [ ] Verify `/api-json` OpenAPI 3.0 schema completeness (every endpoint, DTO constraint, enum, error response, and Bearer auth scheme accurately described for P2S grounding).
  - [ ] Write deterministic API E2E test suite (`test/`) covering every happy path + all 10 security/mutation categories in §7.2, plus trace-recording flow documentation (`docs/flows/` or `docs/p2s-scenarios.md`) agreed with Hùng.
  - [ ] Run P2S smoke integration against the resettable sandbox target and confirm reproducible prefix replay + reset.
- **Acceptance Gate**: `npm test` + E2E security suite + `npm run frontend:build` all pass 100%; P2S successfully consumes `/api-json`, resets state, and replays recorded authenticated traces.

### Phase 5 — Dual-Environment Deployment & Verification
- **Owner**: Thức + Khang + Hùng
- **Architecture & Safety Rules**:
  - **Environment 1 — Reviewer Demo (Public)**:
    - Backend API container (`Dockerfile`, HTTPS) + Managed PostgreSQL 16 + Static SPA Frontend (Vercel/Netlify/CloudFront).
    - `APP_ENV=production`, `ENABLE_TEST_SUPPORT=false` → `/test-support/*` strictly unreachable (`404`).
    - Pre-seeded via one-time CLI seed script with clean demo accounts (no real personal data, no exposed secrets).
    - SePay Sandbox webhook pointed to `https://<demo-api-domain>/webhooks/sepay`.
  - **Environment 2 — P2S Resettable Sandbox (Controlled Access)**:
    - Separate DB instance + API deployment (or dedicated staging container) with `APP_ENV=staging`, `ENABLE_TEST_SUPPORT=true`, and strong `TEST_SUPPORT_KEY`.
    - Allows Hùng's P2S pipeline to reset/seed/replay freely without corrupting the live reviewer demo!
- **Tasks**:
  - [ ] Update `Dockerfile` / startup script to support `APP_ENV` separation and `npx prisma migrate deploy`.
  - [ ] Configure CORS (`FRONTEND_ORIGIN`), `JWT_SECRET`, `DATABASE_URL`, and SePay sandbox env vars securely on the host platform.
  - [ ] Execute full browser smoke checklist on the live public URL (Register, Login, Top-Up, Transfer, QR, Activity, Admin, Dark/Light, Mobile viewport).
- **Acceptance Gate**: Public HTTPS web URL + API `/health` + Swagger `/api` work cleanly from a clean browser with zero local setup.

### Phase 6 — MoMo Tech Contest Submission Handoff
- **Owner**: Khang (lead) + Hùng (P2S slides/demo) + Thức (architecture/README verification)
- **Deliverables Checklist** (verify exact rules/deadlines on live contest portal before upload):
  - [ ] **Live Online Product**: Accessible Reviewer Demo URL + P2S demo access/evidence.
  - [ ] **Product Guide (PDF, ≤ 1 A4 page)**: Public product link, reviewer test credentials (non-sensitive demo User A, User B, Admin), 3-step quick walkthrough, and clear note that FinGuard runs on SePay Sandbox.
  - [ ] **Product Description Deck (PDF slides, ≤ 10 pages)**: Problem framing, P2S AI cybersecurity value (grounded in paper — clearly separating structural coverage, server faults, and semantically adjudicated findings), FinGuard stateful target architecture, live demo highlights, and evaluation results.
  - [ ] **Intro Video (MP4, ≤ 3 minutes)**: Crisp end-to-end walkthrough showing FinGuard wallet flows + P2S recording, replaying, mutating, and analyzing real security behaviors on the live target.
  - [ ] **Source Code ZIP + Clean `README.md`**: Full source (strictly excluding `.env`, secrets, `node_modules`, build caches), run instructions, tech stack, open-source libraries, and AI tools disclosure.

---

## 9. Risk Register & Mitigations

| Risk | Severity | Mitigation |
| :--- | :---: | :--- |
| **SePay Sandbox credentials / webhook approval delay** | High | Build `src/sepay` behind a clean provider interface + ship `POST /test-support/webhooks/sepay/simulate` in Phase 1/4 so P2S, FE polling, and ledger accounting are never blocked while SePay sandbox credentials are finalized. |
| **Tight contest deadline (Qualifying Dec 3 / Final Dec 11)** | High | Strict `v1.0` scope fence (`ADR-015`): ship core wallet + minimal admin + P2S harness first; defer PIN, password reset, and HttpOnly cookies to `v1.1`. |
| **`Dockerfile` sets `NODE_ENV=production` breaking staging `test-support`** | Medium | Gate `src/test-support` on explicit `APP_ENV !== 'production'` + `ENABLE_TEST_SUPPORT=true` + `X-Test-Support-Key` (never relying solely on `NODE_ENV`), while keeping `APP_ENV=production` mandatory on the public Reviewer Demo. |
| **Race conditions / double-spend under P2S concurrent fuzzing** | High | Enforce sorted `SELECT ... FOR UPDATE` wallet row locks inside Prisma `$transaction`, DB-level `@unique` constraints (`idempotencyKey`, `ProcessedWebhook`, `WalletTransaction`), and automated concurrency tests in Phase 4. |
| **Frontend/Backend contract drift between Khang & Thức** | Medium | Treat [docs/basic-design/ApiContracts.md](../basic-design/ApiContracts.md) and live Swagger `/api-json` as the single contract; run FE/BE integration checks at the end of every vertical slice (Phases 1, 2, 3). |

---

## 10. Post-`v1.0` Backlog (Tracked for Future Plan Updates)

When ready to plan **`v1.1`** and **`v2.0`**, promote items directly from here into new execution phases:

- **`v1.1` Security & Account Hardening**:
  - Implement `User.{transactionPinHash, pinFailedAttempts, pinLockedUntil}` migration + `src/security` PIN endpoints (`SCR-FUT-02`) + Admin Reset PIN on `SCR-10`.
  - Implement `PATCH /auth/password` (`SCR-FUT-03`), Forgot/Reset Password (`SCR-FUT-01`), and Profile Edit (`SCR-FUT-04`).
  - Upgrade web authentication to `HttpOnly; Secure; SameSite=Lax` cookies with short-lived access tokens + rotating refresh tokens while preserving Bearer JWT compatibility for P2S API clients.
- **`v2.0` Product Expansion**:
  - User-initiated Refund / Dispute Request workflow (`SCR-FUT-06`) linked to Admin adjudication queue.
  - Persistent Notifications & Activity Alerts Center (`SCR-FUT-05`).
  - Bank Cash-Out / Withdrawal settlement workflow (`SCR-FUT-07`).
  - Multi-language (`EN`/`VI`) toggle and saved frequent beneficiaries.

---

## 11. Cross-References

- **Project Context**: [docs/PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md)
- **SRS v1.0**: [docs/SRS/README.md](../SRS/README.md) · [ADRs (`ADR-001`–`ADR-017`)](../SRS/ADRs.md) · [Glossary](../SRS/Glossary.md) · [UseCases](../SRS/UseCases.md)
- **Basic Design v1.0**: [docs/basic-design/README.md](../basic-design/README.md) · [Screenflow](../basic-design/Screenflow.md) · [ApiContracts](../basic-design/ApiContracts.md)
- **Diagrams**: [01 Architecture](../diagrams/01-system-architecture.png) · [02 Screenflow](../diagrams/02-wallet-screenflow.png) · [03 SePay Lifecycle](../diagrams/03-sepay-topup-lifecycle.png) · [04 P2P Sequence](../diagrams/04-p2p-transfer-sequence.png)
