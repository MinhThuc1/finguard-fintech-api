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

## ADR-007: Web-Friendly QR Suite (Receive QR + Camera / Image Upload / Manual Fallback Scanner)
- **Status**: Accepted
- **Context**: FinGuard is a responsive web application accessed from both desktop browsers (often without webcams or camera permissions) and mobile browsers.
- **Decision**: Support two complementary QR flows:
  1. **My Receive QR**: Generates a standard FinGuard P2P QR payload containing the user's `walletId`/`email` with optional dynamic `amount` and `note`, downloadable as PNG and copyable as text/link.
  2. **Scan-to-Pay**: Supports live browser camera scanning (`getUserMedia`), **plus** QR image file upload (PNG/JPG/WebP) and manual FinGuard QR code / email fallback so desktop users and automated test suites are never blocked.
- **Consequences**: Keeps QR flows 100% functional across desktop, mobile, denied-camera, and headless-browser environments. Strict QR payload parser prevents confusion with external SePay VietQR codes.

---

## ADR-008: English Specifications & English UI Copy with FinGuard Warm-Black-Gold Identity
- **Status**: Accepted
- **Context**: Existing `frontend/src/App.tsx` uses Vietnamese copy while backend docs/errors are in English; `frontend/DESIGN_PLAN.md` defines FinGuard's dark warm-black-gold aesthetic (`#0c0a08`, `#181512`, `#c9a45a`).
- **Decision**: Author all SRS and Basic Design documents in **English**, standardize all FinGuard web UI copy in **English**, and preserve FinGuard's warm-black-gold design system while adopting MoMo-style mobile-first wallet flows and information hierarchy.
- **Consequences**: Eliminates mixed-language friction between NestJS error messages, Swagger docs, and React UI copy; keeps brand identity cohesive with [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md).
