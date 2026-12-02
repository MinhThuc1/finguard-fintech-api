# FinGuard — Architectural Decision Records (ADRs)

> **Parent**: [SRS Index](./README.md) | **Captured Via**: `/grill-with-docs` stakeholder alignment (2026-11-30)

These ADRs lock the product, domain, and architectural decisions that shape Phase 1 (SRS) and Phase 2 (Basic Design).

---

## ADR-001: v1 Functional Scope Grounded in FinGuard Schema + Minimal Extensions
- **Status**: Accepted
- **Context**: MoMo includes dozens of super-app features (bill pay, telecom top-up, merchant QR, cash-out, loans), whereas FinGuard's existing Prisma schema defines `User`, `Wallet`, `Payment` (SePay), `Transfer`, `WalletTransaction`, and `ProcessedWebhook`.
- **Decision**: Scope v1 to **Core FinGuard + Personal QR Suite + Minimal Admin Console**: Authentication, Wallet Home, SePay VA/QR Top-Up, P2P Transfer + Personal Receive/Scan QR, Immutable Ledger History & Top-Up Orders, Transaction Receipts, Security/Limits & Optional PIN, Frozen/Suspended/Error states, and a Minimal Admin Console. Exclude bill pay, merchant checkout, bank cash-out, and phone-number auth from v1.
- **Consequences**: Every core user journey maps cleanly onto existing tables with minimal, explicitly flagged BE deltas; keeps the system tight and verifiable for P2S security testing.

---

## ADR-002: P2P Recipient Identification via Email & Personal QR with Pre-Transfer Lookup
- **Status**: Accepted
- **Context**: `User` has `email` and `fullName`, with no `phoneNumber` column. MoMo-style transfers require senders to verify the recipient's name before sending money to prevent misdirected transfers.
- **Decision**: Identify recipients by **registered email** or **FinGuard Personal QR** (encoding `walletId` / `email`). Provide an authenticated pre-transfer recipient lookup endpoint returning minimal confirmation fields (`walletId`, `fullName`, `walletStatus`) before the Review & Confirm step.
- **Consequences**:
  - Preserves existing `User` schema and auth flow with zero breaking changes.
  - Introduces an account-enumeration surface that MUST be mitigated with strict rate limiting, authentication requirement, and never exposing `balance`, `role`, `createdAt`, or `SUSPENDED` account internals (see `NFR-SEC-04`).

---

## ADR-003: Layered Transaction Security (Review-and-Confirm + Configurable Limits + Optional 6-Digit PIN + P2S Invariants)
- **Status**: Accepted
- **Context**: FinGuard needs authentic MoMo-style transaction safeguards while remaining practical for both human users and automated P2S security testing.
- **Decision**:
  1. Require an explicit **Review & Confirm** step before executing any P2P transfer.
  2. Enforce server-side configurable VND per-transaction min/max and daily outgoing transfer limits.
  3. Support an **optional 6-digit Transaction PIN** (disabled by default on new accounts; once enabled by the user, enforced server-side on every P2P transfer and PIN change, with brute-force lockout).
  4. Document and enforce P2S security invariants (IDOR prevention, atomic double-spend protection, idempotency replay checks, `FROZEN`/`SUSPENDED` server-side enforcement).
- **Consequences**: Automated P2S flows can run against default accounts without mandatory PIN friction, while PIN-enabled flows and lockout/bypass defenses can also be explicitly tested. Requires `[NEW-BE-PROPOSED]` PIN fields and limit configuration.

---

## ADR-004: HTTP Polling + Manual Refresh + Explicit Cancel for SePay Top-Up Tracking
- **Status**: Accepted
- **Context**: [PART_1_WORKLOG.md](../PART_1_WORKLOG.md) intentionally removed Redis and WebSocket dependencies to keep FinGuard minimal and self-contained. SePay settles bank transfers asynchronously via inbound webhooks.
- **Decision**: Track active `CREATED`/`PENDING` top-up orders on the frontend using **short-interval HTTP polling (every 3–5 seconds)** paired with a live client-side countdown timer (derived from server `expiresAt`), a manual **"Check status"** refresh action, and an explicit **"Cancel order"** action. Stop polling immediately upon any terminal state (`PAID`, `FAILED`, `CANCELLED`, `EXPIRED`), navigation away, or hidden-tab backoff.
- **Consequences**: Zero new real-time infrastructure needed. BE must support idempotent `GET /payments/:id` reads and safe `POST /payments/:id/cancel` (which returns a conflict or current `PAID` state if the SePay webhook won the race).

---

## ADR-005: Include Minimal Admin Web Console in v1
- **Status**: Accepted
- **Context**: `prisma/schema.prisma` defines `UserRole.ADMIN`, `UserStatus.SUSPENDED`, `WalletStatus.FROZEN`, and `WalletTransactionType.REFUND` / `ADJUSTMENT`.
- **Decision**: Include a **Minimal Admin Web Console** within `finguard-web`, gated strictly by `user.role === 'ADMIN'` in UI routing and enforced server-side via an Admin RBAC guard on all `/admin/*` APIs. Scope is strictly limited to: user/wallet lookup, wallet freeze/unfreeze, user suspend/reactivate, manual `ADJUSTMENT`/`REFUND` posting with mandatory audit reason + idempotency key, and viewing a target wallet's ledger.
- **Consequences**: Both Admin operations and User-facing reactions to admin actions (`FROZEN` lock banner, `SUSPENDED` forced logout, `REFUND`/`ADJUSTMENT` ledger rows) become end-to-end testable in the web UI and valuable RBAC/privilege-escalation test targets for P2S.

---

## ADR-006: Optional P2P Transfer Memo and Configurable VND Bounds
- **Status**: Accepted
- **Context**: `Transfer` currently lacks a `note` column, while `WalletTransaction.description` already exists. Users expect to attach a short memo (e.g., *"Lunch split"*) in MoMo-style transfers and see clear VND limits before submitting.
- **Decision**:
  1. Allow an optional transfer memo (max 140 characters, trimmed, plain text) stored in `WalletTransaction.description` for both `TRANSFER_OUT` and `TRANSFER_IN` entries (and optionally a nullable `Transfer.note` column — `[NEW-BE-PROPOSED]`).
  2. Define configurable BE VND limits with sensible defaults:
     - **Top-Up**: min `10,000 VND`, max `50,000,000 VND` per order.
     - **P2P Transfer**: min `1,000 VND`, max `20,000,000 VND` per transfer, max `100,000,000 VND` daily outgoing total.
- **Consequences**: All amounts remain exact integer `BigInt` VND; limits are enforced authoritatively by BE and mirrored read-only in FE for instant validation feedback.

---

## ADR-007: Web-Friendly QR Suite (Single-Identifier `walletId` Receive QR + Multi-Mode Scanner)
- **Status**: Accepted (Tightened during BD Audit)
- **Context**: FinGuard is a responsive web application accessed from both desktop browsers (often without webcams or camera permissions) and mobile browsers. Encoding both `walletId` and `email` in a QR payload creates a spoofing vector if an attacker pairs their own `walletId` with a trusted friend's `email`.
- **Decision**: Support two complementary QR flows:
  1. **My Receive QR**: Generates a single-identifier FinGuard P2P QR payload `finguard://pay?v=1&walletId=<uuid>[&amount=<int>][&note=<text>]` (never embedding a redundant unverified email or name), downloadable as PNG and copyable as text/code.
  2. **Scan-to-Pay**: Supports live browser camera scanning (`getUserMedia`), **plus** QR image file upload (PNG/JPG/WebP) and manual FinGuard QR code / email fallback so desktop users and automated test suites are never blocked. Always resolves authoritative `fullName` and `email` via server `recipient-lookup`.
  3. **Dynamic QR Amount**: Pre-fills `amount` and `note` in Transfer Step 2 as **editable** (MoMo P2P personal request style) with inline balance/limit validation.
- **Consequences**: Eliminates QR dual-identifier spoofing while keeping QR flows 100% functional across desktop, mobile, denied-camera, and headless-browser environments.

---

## ADR-008: English Specifications & English UI Copy with FinGuard Warm-Black-Gold Identity
- **Status**: Accepted
- **Context**: Existing `frontend/src/App.tsx` uses Vietnamese copy while backend docs/errors are in English; `frontend/DESIGN_PLAN.md` defines FinGuard's dark warm-black-gold aesthetic (`#0c0a08`, `#181512`, `#c9a45a`).
- **Decision**: Author all SRS and Basic Design documents in **English**, standardize all FinGuard web UI copy in **English**, and preserve FinGuard's warm-black-gold design system while adopting MoMo-style mobile-first wallet flows and information hierarchy.
- **Consequences**: Eliminates mixed-language friction between NestJS error messages, Swagger docs, and React UI copy; keeps brand identity cohesive with [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md).

---

## ADR-009: Preserve `GET /auth/me` & Use `GET /wallet` as Single Wallet/Security Source of Truth
- **Status**: Accepted (Added during BD Audit)
- **Context**: `GET /auth/me` is already implemented and covered by `test/auth-flow.cjs`. Duplicating wallet/security fields across `GET /auth/me` and `GET /wallet` risks stale `ActiveWalletGuard` state in the frontend store.
- **Decision**: Keep `GET /auth/me` untouched (`[EXISTS-BE]`). Designate `GET /wallet` as the single authoritative endpoint for live `wallet`, `limits`, `security` (`hasTransactionPin`, `pinLockedUntil`), and `activePendingPayment`, synchronizing `useAuthStore.user.wallet` whenever `GET /wallet` or any balance-mutating endpoint resolves.
- **Consequences**: Zero breaking changes to existing auth integration tests and no stale dual-cache bugs across protected screens.

---

## ADR-010: Failure Persistence & Idempotency Retry Semantics
- **Status**: Accepted (Added during BD Audit)
- **Context**: `prisma/schema.prisma` models `PaymentStatus.FAILED`, `TransferStatus.FAILED`, and `WalletTransaction` (`@@unique([walletId, type, referenceType, referenceId])`), requiring unambiguous retry behavior across FE and BE.
- **Decision**:
  1. **P2P Transfers**: Pre-flight validation/business rejections (`400`/`401`/`403`/`422`/`423`) are rejected **before** inserting a `Transfer` row (no `FAILED` row blocking `idempotencyKey`). `TransferStatus.FAILED` is reserved for unexpected post-creation/runtime settlement failures. FE reuses `idempotencyKey` strictly on uncertain network timeouts/`5xx`; FE mints a new key after any edit or definitive `4xx` error.
  2. **SePay Top-Up**: If SePay upstream returns an error during order creation (`502 SEPAY_UPSTREAM_ERROR`), BE marks the `Payment` `FAILED` and FE mints a **new `idempotencyKey`** to retry; FE reuses the same `idempotencyKey` **only** on client network timeouts where server outcome is unknown.
  3. **Ledger Sign & Admin Idempotency**: `WalletTransaction.amount` is ALWAYS a positive integer `BigInt > 0` (direction derived from `balanceAfter - balanceBefore`). Add nullable `idempotencyKey String? @unique` to `WalletTransaction` and scope admin postings so multiple partial adjustments/refunds referencing one support ticket never collide.
- **Consequences**: Eliminates idempotency key deadlocks on retries and removes sign ambiguity for debit `ADJUSTMENT` rows.

---

## ADR-011: Forgotten PIN Recovery & Admin Segregation of Duties
- **Status**: Accepted (Added during BD Audit)
- **Context**: Requiring `currentPin` to disable or reset an optional Transaction PIN deadlocks users who forget their PIN. Additionally, allowing an `ADMIN` to credit/freeze their own wallet or suspend another `ADMIN` creates a privilege-abuse gap in P2S testing.
- **Decision**:
  1. **PIN Recovery**: Allow authenticated users to **Disable** or **Reset** their optional 6-digit PIN using their **current account password** (no current PIN required, clearing any PIN lockout), AND provide an audited **Admin Reset User PIN** action on `SCR-10`.
  2. **Admin Segregation of Duties**: Block Admins from performing **self-adjustment**, **self-freeze**, **self-suspend**, or **Admin-on-Admin** freeze/suspend/PIN-reset actions (`403 ADMIN_SELF_ACTION_FORBIDDEN` / `403 ADMIN_TARGET_FORBIDDEN`).
- **Consequences**: Eliminates permanent user PIN lockout while strengthening RBAC and P2S privilege-escalation invariants.

---

## ADR-012: Dual Dark/Light Theme Toggle, React Router & Phased BE-Backed Frontend Delivery
- **Status**: Accepted (Captured via `/grill-with-docs` 2026-11-30)
- **Context**: `src/auth` (`POST /auth/register`, `POST /auth/login`, `GET /auth/me`) is live while `src/wallet`, `src/payments`, `src/transfers`, `src/security`, and `src/admin` remain in-progress. Meanwhile, users benefit from an accessible Light Mode option alongside FinGuard's default Obsidian Dark aesthetic without sacrificing WCAG contrast.
- **Decision**:
  1. **Dual Theme (Dark Default + Light Toggle)**: Retain **Obsidian Dark + Champagne Gold** (`#09090b` / `#131316` / `#dfb45f`) as the default theme and provide a persistent **Warm Alabaster Light** (`#f6f5f1` / `#ffffff` / `#171512` primary CTA + `#8f6414` burnished gold accents, `>= 5.0:1` WCAG AA+ contrast) toggle persisted via `localStorage` (`finguard-theme`) and applied through `[data-theme]` CSS tokens in `frontend/src/styles.css`.
  2. **Client-Side Routing**: Adopt `react-router-dom` with `PublicOnlyGuard` (`/auth`, `/login`, `/register`) and `AuthGuard` (`/`, `/qr/receive`, `/security`) plus `?reason=session_expired` and validated internal `?returnUrl`.
  3. **Phased BE-Backed Rollout**: Ship production React UI only for flows backed by live endpoints or client-side identity (`SCR-01` Auth, `SCR-02` Wallet Home balance/sync via `GET /auth/me`, `SCR-06` My Receive QR via `qrcode` + `user.wallet.id`, and `SCR-09` Identity/Theme/Sign Out). Clearly mark unbuilt BE capabilities (`Add Money`, `Send Money`, `Scan QR`, `Activity`, `PIN`, `Admin`) as `BE pending` so no broken 404 API calls occur while backend modules are developed.
- **Consequences**: `frontend/` stays 100% live-API functional at every milestone while keeping full 10-screen design fidelity verified in `scrap/finguard-prototype.html`.

---

## ADR-013: Consumer Wallet UX Parity Enhancements & Account Password Change
- **Status**: Accepted (Captured via `/grill-with-docs` UX parity review 2026-11-30)
- **Context**: Benchmarking FinGuard's 10-screen Basic Design against mainstream digital wallets (MoMo, ZaloPay, Wise, Revolut, Mercury) identified six high-frequency consumer UX loops missing from v1 specs: receipt re-send & PNG export, preserving transfer drafts across top-up shortfalls, 1-tap Home Quick Send contacts, shareable Web Payment Links + bidirectional QR switching, new-wallet onboarding & proactive JWT expiry warning, and authenticated account password rotation.
- **Decision**:
  1. **Receipt Action Loop (`SCR-05` & `SCR-08`, FE-only)**: Add **Send Again** (pre-fills `SCR-05` Step 2 via fresh server `recipient-lookup`) and **Save Receipt PNG** (client-side rendered PNG image) on transfer receipts.
  2. **Shortfall Top-Up → Transfer Resume (`SCR-05 → SCR-03 → SCR-04 → SCR-05`, FE-only)**: Persist the transfer draft (`recipient`, `amount`, `note`) in session state when navigating from `SCR-05` insufficient balance to `SCR-03`; once `SCR-04` reaches `PAID`, surface a primary **Continue Transfer to {fullName} →** CTA returning directly to `SCR-05` Step 3 (Review & Confirm) with a fresh `idempotencyKey`.
  3. **Home Quick Send & Cashflow Summary (`SCR-02`, FE-only)**: Formalize the 2-column desktop workspace featuring 1-tap **Quick Send** recent contacts (jumping to `SCR-05` Step 2) and an honest **Wallet Summary** (Money In / Money Out derived from ledger rows + Daily Transfer Limit bar).
  4. **Web Payment Link & Bidirectional QR Hub (`SCR-06 ↔ SCR-07`, FE-only)**: Support shareable web URLs `/transfer?walletId=<uuid>[&amount=<int>][&note=<uri>]` (routed through `AuthGuard` and authoritative `GET /transfers/recipient-lookup`) alongside `finguard://pay?v=1&...`, plus 1-tap bidirectional switching between `SCR-06` and `SCR-07`.
  5. **First-Time Onboarding & Proactive JWT Expiry Warning (FE-only)**: Display a dismissible **Get Started** card on `SCR-02` for `0 VND` wallets, and decode the client JWT `exp` claim to show a non-blocking warning banner when `< 5 minutes` remain before the 1-hour session expires.
  6. **Account Password Change (`SCR-09`, `[NEW-BE-PROPOSED]`)**: Add `PATCH /auth/password` (`{ currentPassword, newPassword }`) verifying `currentPassword` via bcrypt, enforcing `RegisterDto` password strength, rejecting identical passwords, and returning a fresh Bearer JWT (also expanding P2S authentication security testing coverage).
- **Consequences**: Brings FinGuard's everyday wallet ergonomics up to consumer-grade parity with only one small optional backend endpoint (`PATCH /auth/password`) while keeping all security and idempotency invariants intact.

---

## ADR-014: MoMo-Aligned 5-Tab Wallet Architecture, Unified QR Hub & "Me" Profile Center
- **Status**: Accepted (Captured via `/grill-with-docs` MoMo UI research 2026-11-30)
- **Context**: Primary-source research on the **MoMo app UI (2024–2026)** ([scrap/momo-ui-research.md](../../scrap/momo-ui-research.md)) showed that MoMo maximizes daily usability through a fixed 5-slot thumb-zone bar (centered on an elevated Scan QR button), an iconic 4-column core action strip on Home, a unified QR Hub (`Scan QR ↔ My Receive QR`), quick-memo transfer Ergonomics, a period cashflow bar on History, and a 4-block **`Me / My Wallet` (`Tôi`)** hub rather than a flat numbered security settings page. Meanwhile, `src/wallet`, `src/payments`, `src/transfers`, `src/security`, and `src/admin` remain pending on the backend.
- **Decision**:
  1. **5-Tab MoMo Wallet Navigation**: Standardize mobile bottom navigation and desktop architectural rail around **Home (`/`)**, **Transfer (`/transfer`)**, **Scan QR (`/qr/scan`, elevated center action on mobile)**, **Activity (`/activity`)**, and **Me (`/me`, with `/security` retained as a backward-compatible alias)**.
  2. **Contextual My Receive QR (`SCR-06`)**: Keep `My Receive QR` (`/qr/receive`) out of the primary bottom tab bar — mirroring MoMo — and expose it via 1-tap from the **Home 4-Tile Core Action Strip** + Home header icon, the **Unified QR Hub segmented switcher (`Scan QR ↔ My Receive QR`)**, the **`Me` Profile Identity Header**, and the desktop rail quick strip.
  3. **MoMo Page Arrangement with FinGuard Brand Tokens**: Adopt MoMo's vertical section hierarchy across `SCR-02`, `SCR-03`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-08`, and `SCR-09` while preserving FinGuard's **Obsidian Dark / Warm Alabaster Light + Champagne Gold** palette (`ADR-008`, `ADR-012`) and strictly excluding out-of-scope super-app promos, bill pay, and AI chatbots (`ADR-001`, `docs/PROJECT_CONTEXT.md`).
  4. **Navigable Full-Shell Delivery with Honest BE Pending Gates**: Render all core MoMo-arranged routes cleanly in `frontend/src/` right away so users and reviewers can inspect the full IA and client-side workflows (`Auth`, live balance sync, `My Receive QR`, `BigInt` validation, shortfall deep-links, `finguard://pay` / VietQR parser, `Me` Profile & Security Center), while gating actions backed by unbuilt backend endpoints with explicit, non-alarmist **BE Pending** notices instead of firing broken `404` requests.
- **Consequences**: Aligns FinGuard's screen specs and live React web app with familiar Vietnamese e-wallet ergonomics while staying 100% honest about current backend API readiness and P2S scope boundaries.

---

## ADR-015: Living Release Versioning (`v1.0` / `v1.1` / `v2.0`) & Complete Screen Catalog
- **Status**: Accepted (Captured via `/grill-with-docs` Master Plan alignment 2026-12-02)
- **Context**: With the MoMo Tech Contest timeline approaching (qualifying round Dec 3 / final round Dec 11, 2026), shipping every proposed Tier B extension simultaneously risks delaying the core money flows and P2S integration. At the same time, the team needs a complete inventory of every possible screen (including guard/error screens and future roadmap screens) structured for clean versioned updates.
- **Decision**:
  1. **Release Tiering**: Lock **`v1.0`** to Tier A Core Wallet (`Auth`, `Wallet/Ledger`, `SePay Top-Up + Cancel`, `P2P Transfer + Recipient Lookup + Optional Memo`, `My QR + Scan QR`, `Activity + Receipt`) + **Minimal Admin Console** (`Search`, `Inspect`, `Freeze/Unfreeze`, `Suspend/Reactivate`, audited `REFUND`/`ADJUSTMENT`) + **All 6 System/Guard Screens** + **P2S `test-support`** + **Deployment & Contest Handoff**. Defer **6-digit Transaction PIN**, **Account Password Change/Reset**, **Profile Edit**, and **HttpOnly Cookie + Refresh Token Rotation** to **`v1.1`**, and defer **User Refund/Dispute Requests**, **Notifications Center**, and **Bank Cash-Out** to **`v2.0`**.
  2. **Lean Public Entry**: Unauthenticated `/` redirects directly to `/auth` (no standalone marketing landing page in `v1.0`).
  3. **Complete 23-Screen Catalog**: Track all 10 Core Product screens (`SCR-01`–`SCR-10`), 6 System/Guard screens (`SCR-SYS-01`–`SCR-SYS-06`: Splash, `404`, `403`, `500`/Offline, Frozen Lock, Session Expiry/Suspended), and 7 Planned Future screens (`SCR-FUT-01`–`SCR-FUT-07`) inside a single living document ([docs/plans/MASTER_PLAN_v1.md](../plans/MASTER_PLAN_v1.md)) governed by semantic versioning and a Changelog.
- **Consequences**: Focuses engineering effort on an end-to-end testable contest release while preserving an explicit, conflict-free upgrade path for `v1.1` and `v2.0`.

---

## ADR-016: Minimal `v1.0` Prisma Schema Delta & Switch to Versioned Migrations
- **Status**: Accepted (Captured via `/grill-with-docs` Master Plan alignment 2026-12-02)
- **Context**: `prisma/schema.prisma` currently has 6 core tables managed with `prisma db push` (no migration history). Shipping Minimal Admin (`SCR-10`) and optional transfer memos in `v1.0` requires immutable audit logging and collision-free admin adjustment idempotency, while deployed environments require repeatable migrations.
- **Decision**:
  1. **Versioned Migrations**: Transition from `prisma db push` to versioned `prisma/migrations/` (`0001_init_finguard_core` baseline + `0002_v1_admin_audit_and_transfer_note`), using `prisma migrate deploy` in deployed environments.
  2. **Minimal `v1.0` Schema Delta**: Add only `model AdminAuditLog`, `WalletTransaction.idempotencyKey String? @unique`, and `Transfer.note String?`. Keep `User.{transactionPinHash, pinFailedAttempts, pinLockedUntil}` deferred to `v1.1`.
  3. **Refund Boundary**: Support Admin-issued atomic `REFUND` and `ADJUSTMENT` postings in `v1.0`; defer user-initiated dispute/refund request workflows and tables to `v2.0`.
- **Consequences**: Keeps the `v1.0` database footprint tight and production-safe while guaranteeing auditability and idempotent admin adjustments from day one.

---

## ADR-017: Dual-Mode SePay Sandbox + Webhook Simulator & Separated Demo vs. P2S Deployment
- **Status**: Accepted (Captured via `/grill-with-docs` Master Plan alignment 2026-12-02)
- **Context**: Reviewers testing FinGuard online need a reliable, uncorrupted demo environment, while Hùng's P2S testing pipeline requires destructive database resets, deterministic seeded personas, and repeatable webhook settlement. Additionally, `Dockerfile` sets `ENV NODE_ENV=production`, which can conflict with naive `NODE_ENV`-only guards if staging containers run production builds.
- **Decision**:
  1. **SePay Integration + Non-Prod Simulator**: Implement real SePay Sandbox VA/VietQR creation and HMAC-verified `POST /webhooks/sepay` (`rawBody` + `ProcessedWebhook` dedup) as the primary settlement flow, paired with a sandbox-only `POST /test-support/webhooks/sepay/simulate` endpoint routed through the exact same settlement service for deterministic P2S and local testing.
  2. **Canonical P2S `test-support` Contract**: Expose `POST /test-support/reset`, `POST /test-support/seed` (5 canonical personas: Active User A `5,000,000 VND`, Active User B `1,000,000 VND`, Frozen User C `2,000,000 VND`, Suspended User D `500,000 VND`, Admin `0 VND`), and webhook simulation strictly behind **three simultaneous gates**: `APP_ENV !== 'production'` AND `ENABLE_TEST_SUPPORT=true` AND `X-Test-Support-Key`.
  3. **Dual Cloud-Agnostic Environments**: Deploy containerized API (`Dockerfile`) + managed PostgreSQL 16 + static SPA frontend across two isolated environments — a public **Reviewer Demo** (`APP_ENV=production`, `ENABLE_TEST_SUPPORT=false`, no public reset) and a controlled **P2S Sandbox** (`APP_ENV=staging`, `ENABLE_TEST_SUPPORT=true`) — keeping Bearer JWT for `v1.0` compatibility across web and P2S traces (with HttpOnly cookies + refresh rotation tracked for `v1.1`).
- **Consequences**: Prevents P2S automated resets from breaking live contest reviewer demos, eliminates demo/testing bottlenecks around external bank transfers, and guarantees `test-support` is unreachable in production builds.
