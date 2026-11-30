# FinGuard — System Overview

> **Parent**: [SRS Index](./README.md) | **Related**: [Glossary](./Glossary.md) · [ADRs](./ADRs.md) · [Actors](./Actors.md)

---

## 1. Purpose

This Software Requirements Specification (SRS) defines the functional, behavioral, security, and operational requirements for the **FinGuard Digital Wallet Web Application** (`finguard-web`) and its expected contract boundaries with the **FinGuard Fintech API** (`finguard-fintech-api`).

The application adapts familiar **MoMo-style digital wallet transaction ergonomics** (fast home-screen quick actions, QR-centric receive/pay, guided review-and-confirm transfers, instant visual receipts, clear pending/expired payment tracking) onto FinGuard's existing NestJS + Prisma + PostgreSQL architecture.

---

## 2. Product & Domain Context

Grounded in [README.md](../../README.md) and [PART_1_WORKLOG.md](../PART_1_WORKLOG.md):

1. **Real Stateful Fintech Core**: FinGuard models an atomic VND digital wallet backed by an append-only double-entry-style `WalletTransaction` ledger, external bank top-ups via **SePay** (Virtual Account + VietQR + HMAC-verified webhooks), and atomic internal P2P wallet-to-wallet `Transfer` operations.
2. **P2S Security Testing Target**: FinGuard also serves as a realistic, stateful application target for **P2S security testing**. Therefore, every UI flow and backend boundary must maintain strict security invariants (ownership/IDOR checks, server-side balance & limit enforcement, idempotency replay protection, concurrency safety against double-spend, and zero secret exposure) without hiding broken security behind UI-only validation.

### System Architecture Context

![FinGuard Two-Tier System Architecture](../diagrams/01-system-architecture.png)

> Sources: [HTML](../diagrams/01-system-architecture.html) · [SVG](../diagrams/01-system-architecture.svg) · [PNG](../diagrams/01-system-architecture.png)

3. **Current Repository Baseline**:
   - **Implemented**: NestJS 12 API with `POST /auth/register` (atomic user + empty VND wallet), `POST /auth/login` (bcrypt + 1h Bearer JWT), `GET /auth/me`, `GET /health`, Swagger `/api`, OpenAPI `/api-json`, and a single-screen React 19 authentication view (`frontend/src/App.tsx`).
   - **Schema-Ready Stub Modules**: `src/wallet`, `src/payments`, `src/transfers`, `src/sepay`, and `src/test-support` exist as isolated NestJS module boundaries alongside 6 verified PostgreSQL tables in [prisma/schema.prisma](../../prisma/schema.prisma).

---

## 3. Scope Boundaries

### 3.1 In Scope (v1 Release)

| Domain Area | Summary | Repo Baseline |
| :--- | :--- | :--- |
| **Authentication & Session** | Email/password registration (atomic VND wallet creation), login, protected session hydration (`/auth/me`), session-expiry guard, sign-out | `[EXISTS-BE]` |
| **Wallet Home Dashboard** | VND balance card with privacy mask toggle, MoMo-style quick-action bar (Top-Up, Transfer, Scan QR, My QR), wallet status banner (`ACTIVE`/`FROZEN`), active pending top-up resume card, recent ledger activity | `[SCHEMA-READY]` + `[FE-ONLY]` |
| **SePay Cash-In / Top-Up** | Preset & custom VND amount selection, idempotent order creation, SePay VA number & VietQR display, countdown timer, 3–5s HTTP status polling + manual Refresh + Cancel order, full terminal state views (`PAID`, `FAILED`, `CANCELLED`, `EXPIRED`) | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` (cancel) |
| **P2P Wallet Transfer** | Recipient targeting by email or scanned FinGuard QR, pre-transfer recipient lookup (`fullName` confirmation), amount + optional memo, Review & Confirm screen, optional 6-digit Transaction PIN challenge, atomic execution with idempotency key, instant receipt & retry/error handling | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` (lookup, memo, limits, PIN) |
| **Web QR Suite (Receive & Scan)** | Personal Receive QR (static FinGuard payload + optional dynamic amount/memo, download PNG, copy link/email) and Scan-to-Pay (browser camera via `getUserMedia` + QR image file upload + manual code/email fallback) | `[FE-ONLY]` + `[NEW-BE-PROPOSED]` (lookup) |
| **Transaction History & Receipts** | Filterable, paginated immutable ledger (`TOP_UP`, `TRANSFER_IN`, `TRANSFER_OUT`, `REFUND`, `ADJUSTMENT`), separate Top-Up Orders view for non-ledger `Payment` states (`PENDING`/`EXPIRED`/`CANCELLED`/`FAILED`), full receipt detail view with `balanceBefore`/`balanceAfter` | `[SCHEMA-READY]` |
| **Security, Limits & Settings** | Account & wallet summary, configured VND per-tx & daily limits display, optional 6-digit Transaction PIN setup/change/disable, session sign-out | `[NEW-BE-PROPOSED]` + `[FE-ONLY]` |
| **Minimal Admin Web Console** | Role-gated (`ADMIN`) web workspace to search users/wallets, freeze/unfreeze wallets (`ACTIVE` ↔ `FROZEN`), suspend/reactivate users (`ACTIVE` ↔ `SUSPENDED`), and issue audited manual `ADJUSTMENT`/`REFUND` ledger entries | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` |
| **Error, Guard & Edge Flows** | Insufficient balance, frozen wallet read-only lock, suspended user forced logout, expired JWT redirect, network timeout / idempotent retry, concurrent settlement race handling | `[SCHEMA-READY]` + `[FE-ONLY]` |

### 3.2 Explicitly Out of Scope (v1)

The following MoMo-ecosystem features are **excluded** from v1 to stay grounded in FinGuard's architecture and avoid unbacked scope creep:
- Utility bill payments (electricity, water, internet), mobile airtime top-ups, and external merchant checkout / VietQR merchant payments.
- Cash-out / bank withdrawal from FinGuard wallet to external bank accounts.
- Phone-number/SMS OTP registration or passwordless login (auth remains email + password per `User.email`).
- Multi-currency wallets (currency is strictly `VND` stored as `BigInt`).
- Real-time push transport (WebSockets, SSE, or Redis pub/sub — intentionally excluded in [PART_1_WORKLOG.md](../PART_1_WORKLOG.md)).
- KYC document upload, eKYC facial verification, savings/credit products, promotions/vouchers, and chat/social feeds.
- Production `test-support` UI controls (`test-support` remains a non-production backend harness API).

---

## 4. Technology Stack & Architecture Constraints

| Layer | Technology / Convention | Source |
| :--- | :--- | :--- |
| **Backend** | NestJS 12, TypeScript 5.7, Prisma 6.19, PostgreSQL 16 (Docker port `5433`), `class-validator` (`whitelist`, `forbidNonWhitelisted`, `transform`), Passport JWT (`1h` expiry), bcrypt (12 salt rounds), Swagger `/api` | [package.json](../../package.json), [src/main.ts](../../src/main.ts) |
| **Frontend** | React 19, TypeScript 5.9, Vite 7, Tailwind CSS 4 (`@tailwindcss/vite`, Dark/Light `@theme` tokens in `frontend/src/styles.css`), React Router (`react-router-dom`), Zustand 5 (`persist` in `localStorage` for MVP), Axios (`10s` default timeout), Lucide React icons, `qrcode` (client-side P2P Receive QR), `motion` + curated React Bits (`@react-bits` registry: `SpotlightCard`, `CountUp`, `BlurText`, `ClickSpark`, `ShinyText`, `Magnet`, `GlareHover`). | [frontend/package.json](../../frontend/package.json), [frontend/components.json](../../frontend/components.json), [frontend/src/styles.css](../../frontend/src/styles.css) |
| **Money Representation** | Integer `VND` stored as PostgreSQL `BIGINT` (`BigInt` in Prisma), serialized as decimal string in JSON via `BigInt.prototype.toJSON`. Frontend MUST parse/format integer VND safely (using `BigInt` or exact integer string formatting, never floating-point arithmetic). | [src/main.ts](../../src/main.ts), [README.md](../../README.md) |
| **External Provider** | SePay Sandbox/Prod API (`SEPAY_BASE_URL=https://userapi-sandbox.sepay.vn/v2`), HMAC-verified webhooks, `ProcessedWebhook` deduplication. Credentials NEVER exposed to frontend. | [.env.example](../../.env.example), [README.md](../../README.md) |

---

## 5. Language & Visual Identity Direction (`ADR-008`)

- **Documentation & UI Copy Language**: **English** across all SRS/Basic Design specifications and all web UI copy (note: existing `frontend/src/App.tsx` currently contains Vietnamese copy and will be aligned to English when the full wallet UI is built).
- **Visual Identity**: Preserve **FinGuard's warm-black-gold aesthetic** from [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md) and [frontend/src/styles.css](../../frontend/src/styles.css) (`#0c0a08` canvas, `#181512` / `#211d19` surfaces, `#c9a45a` gold primary action, `#ff8276` danger, `Instrument Sans` + `DM Mono` tabular numerals, crisp `4px`–`8px` radii).
- **UX Pattern**: Adopt **MoMo-style wallet ergonomics** — thumb-friendly mobile-first navigation & quick-action grid, high-contrast balance header with mask toggle, step-by-step amount → recipient → review → receipt transaction flows, and adaptive desktop shell (sidebar/rail on desktop, bottom nav bar on mobile viewports `< 860px`) without horizontal overflow.

---

## 6. Key Assumptions & Open Dependencies

1. **MVP Token Storage**: Per [README.md](../../README.md), MVP stores the short-lived (`1h`) JWT access token in browser storage (`localStorage` via Zustand `persist`). Migration to HttpOnly cookies + refresh-token rotation is tracked as a post-MVP production hardening item.
2. **SePay Sandbox Behavior**: Exact SePay v2 virtual-account creation fields and webhook payload shape are owned by `src/sepay` and will be confirmed during BE implementation; this SRS depends only on the fields already modeled on `Payment` (`orderCode`, `vaNumber`, `qrCodeUrl`, `expiresAt`, `status`, `paidAt`).
3. **Single Wallet per User**: `Wallet.userId` is `@unique` in `prisma/schema.prisma`, enforcing a strict 1:1 User-to-VND-Wallet relationship.
4. **Daily Limit Timezone**: Daily P2P transfer limit window is assumed to use UTC+7 (`Asia/Ho_Chi_Minh`, matching VND/SePay locale) or rolling 24h — BE should confirm exact window semantics during Phase 2 (`ApiContracts.md`).
