# FinGuard — Basic Design (Screenflow, Screen Specs & BE Handoff)

> **Project**: FinGuard Digital Wallet (`finguard-fintech-api` + `finguard-web`)
> **Document Phase**: Phase 2 — Basic Design (Frontend + Backend Handoff) · **Version `v1.0`**
> **Upstream SRS**: [docs/SRS/README.md](../SRS/README.md) (`v1.0` Approved)
> **Status**: Preliminary `v1.0` Complete (Audited & Ready for BE Sign-Off)
> **Last Updated**: 2026-11-30

---

## 1. Document Index

| Document | Purpose | Audience |
| :--- | :--- | :--- |
| [Screenflow.md](./Screenflow.md) | Global navigation graph, entry/exit guards, state machines (Session, SePay Top-Up, P2P Transfer), and edge/error/retry playbooks | FE + BE + QA |
| [ApiContracts.md](./ApiContracts.md) | Complete REST API contract specification, envelopes, error codes, idempotency, polling/webhook rules, Prisma schema delta, and BE confirmation proposals | **Primary BE Handoff** + FE |
| [Screens/SCR-01-Auth.md](./Screens/SCR-01-Auth.md) | Sign In & Create Account screen | FE + BE |
| [Screens/SCR-02-WalletHome.md](./Screens/SCR-02-WalletHome.md) | Wallet Home Dashboard & Quick Actions | FE + BE |
| [Screens/SCR-03-TopUpInitiate.md](./Screens/SCR-03-TopUpInitiate.md) | SePay Top-Up Amount Selection | FE + BE |
| [Screens/SCR-04-TopUpCheckout.md](./Screens/SCR-04-TopUpCheckout.md) | SePay VA / VietQR Instructions, Polling, Cancel & Terminal Receipts | FE + BE |
| [Screens/SCR-05-TransferFlow.md](./Screens/SCR-05-TransferFlow.md) | P2P Transfer Multi-Step Flow (Recipient, Amount/Memo, Review/PIN, Receipt/Retry) | FE + BE |
| [Screens/SCR-06-MyQr.md](./Screens/SCR-06-MyQr.md) | Personal Receive QR (Static + Dynamic Amount/Memo) | FE |
| [Screens/SCR-07-ScanQr.md](./Screens/SCR-07-ScanQr.md) | Web Scan-to-Pay QR (Camera + Image Upload + Manual Fallback) | FE + BE |
| [Screens/SCR-08-ActivityAndReceipt.md](./Screens/SCR-08-ActivityAndReceipt.md) | Transaction History (Ledger + Top-Up Orders) & Receipt Drawer | FE + BE |
| [Screens/SCR-09-SecurityAndLimits.md](./Screens/SCR-09-SecurityAndLimits.md) | Me / My Wallet (Profile Identity, Limits, Security Center & Preferences) | FE + BE |
| [Screens/SCR-10-AdminConsole.md](./Screens/SCR-10-AdminConsole.md) | Minimal Admin Web Console (Search, Freeze/Suspend, Refund/Adjustment) | FE + BE |

---

## 2. Screen Catalog, Routes & SRS Traceability

| Screen ID | Screen Name | Route Path | Access Guard | SRS Use Cases | SRS Requirements |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SCR-01** | Auth (Sign In / Create Account) | `/auth` (alias `/login`, `/register`) | Public Only (redirects authed → `/`) | `UC-01`, `UC-02`, `UC-03` | `FR-AUTH-01`–`07` |
| **SCR-02** | Wallet Home Dashboard | `/` | `AuthGuard` (`ACTIVE` user) | `UC-04`, `UC-06`, `UC-12` | `FR-WAL-01`–`06`, `FR-ERR-01`–`03` |
| **SCR-03** | Top-Up Amount Selection | `/top-up` | `AuthGuard` + `ActiveWalletGuard` | `UC-05`, `UC-12` | `FR-TOP-01`–`03`, `FR-WAL-06` |
| **SCR-04** | Top-Up Checkout & Status Tracker | `/top-up/:paymentId` | `AuthGuard` (owner verified by BE) | `UC-05`, `UC-06`, `UC-12` | `FR-TOP-04`–`10` |
| **SCR-05** | P2P Wallet Transfer | `/transfer` | `AuthGuard` + `ActiveWalletGuard` | `UC-07`, `UC-09`, `UC-12` | `FR-TRF-01`–`10`, `FR-ERR-02` |
| **SCR-06** | My Receive QR *(QR Hub)* | `/qr/receive` | `AuthGuard` | `UC-08`, `UC-12` | `FR-QR-01`–`02` |
| **SCR-07** | Scan-to-Pay QR *(QR Hub)* | `/qr/scan` | `AuthGuard` + `ActiveWalletGuard` | `UC-09`, `UC-12` | `FR-QR-03`–`05`, `FR-TRF-01` |
| **SCR-08** | Activity (Ledger & Top-Up Orders) + Receipt | `/activity` (receipt query `?tx=:id`) | `AuthGuard` | `UC-06`, `UC-10` | `FR-HIS-01`–`05` |
| **SCR-09** | Me / My Wallet (Profile, Limits & Security Center) | `/me` (alias `/security`) | `AuthGuard` | `UC-03`, `UC-11` | `FR-SEC-01`–`04`, `FR-AUTH-06` |
| **SCR-10** | Minimal Admin Web Console | `/admin`, `/admin/users/:userId` | `AuthGuard` + `AdminRoleGuard` | `UC-13`–`UC-16` | `FR-ADM-01`–`06` |

---

## 3. Shared Application Shell & Responsive Navigation

Grounded in [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md), [frontend/src/styles.css](../../frontend/src/styles.css), [ADR-008](../SRS/ADRs.md), and [ADR-014](../SRS/ADRs.md):

- **Styling & Theme Tokens**: **Tailwind CSS 4** (`@tailwindcss/vite`) with dual Dark/Light `@theme` CSS tokens (`ADR-012`): **Obsidian Dark (default)** (`--bg: #09090b`, `--surface: #131316`, `--rail-bg: #0d0d10`, `--ink: #f7f6f2`, `--action: #dfb45f`, `--danger: #ff7a6b`, `--success: #4ade9a`, `--warning: #f0be59`) and **Warm Alabaster Light** (`--bg: #f6f5f1`, `--surface: #ffffff`, `--rail-bg: #eeece6`, `--ink: #161513`, `--action: #171512`, `--accent: #8f6414`, persisted in `localStorage` key `finguard-theme`).
- **Typography**: `Instrument Sans` for UI copy; `DM Mono` with `font-variant-numeric: tabular-nums` for all VND amounts, VA numbers, order codes, countdowns, and UUID/reference codes.
- **Desktop Layout (`>= 768px`)**: Persistent left architectural ledger rail (`256px`) + live balance readout + top status banners (`FROZEN` / JWT `< 5m` expiry) + centered workspace container (`max-width: 1080px` for dashboards/tables; `max-width: 560px` for focused transaction forms).
  - Rail Items (Standard User, matching MoMo's 5-tab IA): **Home** (`/`), **Transfer** (`/transfer`), **Scan QR** (`/qr/scan`), **Activity** (`/activity`), **Me** (`/me`, alias `/security`), plus a quick split footer strip for **Top Up** (`/top-up`) and **My QR** (`/qr/receive`).
  - Rail Item (`ADMIN` only): **Admin Console** (`/admin`) separated by a hairline divider with an `ADMIN` pill badge.
- **Mobile Layout (`< 768px`)**: Single-column workspace with sticky MoMo-style **5-Tab Bottom Navigation Bar**: **Home** (`/`), **Transfer** (`/transfer`), **Scan QR** (`/qr/scan`, elevated center gold button), **Activity** (`/activity`), **Me** (`/me`). **My Receive QR** (`/qr/receive`) is 1-tap accessible from Home's 4-tile action strip + header icon, inside the QR Hub toggle (`Scan QR ↔ My QR`), and on the `Me` profile header (`ADR-014`). For `ADMIN` users on mobile, an **Admin** shortcut appears in the `Me` screen.
- **Global Persistent Banners**:
  1. **Frozen Wallet Banner**: Displayed above main content across all authenticated user screens whenever `user.wallet.status === 'FROZEN'`.
  2. **Offline / API Unreachable Banner**: Non-blocking top notice when network requests fail with no HTTP response.

---

## 4. Shared Money & Formatting Rules (FE ↔ BE)

| Data Type | Wire Format (JSON) | Frontend Display Format | Example |
| :--- | :--- | :--- | :--- |
| **VND Amount / Balance** | Base-10 integer string (`BigInt.prototype.toJSON`) | Comma-grouped integer + `VND` suffix in `DM Mono` (`tabular-nums`), zero decimals | `"1250000"` → `1,250,000 VND` |
| **Signed Ledger Amount** | Positive integer string (`amount`) + `type` (or signed delta via `balanceAfter - balanceBefore` for `ADJUSTMENT`) | `+250,000 VND` (credit) / `-250,000 VND` (debit) | `TRANSFER_IN` → `+250,000 VND` |
| **Timestamps** | ISO-8601 UTC string (`createdAt`, `expiresAt`, `paidAt`, `completedAt`) | Local timezone formatted (`MMM DD, YYYY · HH:mm:ss`) | `Nov 30, 2026 · 10:15:04` |
| **Idempotency Key** | UUID v4 string (`crypto.randomUUID()`) | Not shown to users except in debug/support receipt metadata if needed | `550e8400-e29b-41d4-a716-446655440000` |
| **FinGuard P2P QR Payload** | URI string `finguard://pay?v=1&walletId=<uuid>[&amount=<int>][&note=<uri>]` (single-identifier `walletId` only — prevents spoofing) | Rendered as QR on `#ffffff` quiet zone (`padding >= 16px`) | See [SCR-06](./Screens/SCR-06-MyQr.md) |

---

## 5. Backend Handoff Readiness Summary

See [ApiContracts.md](./ApiContracts.md) for full schemas. Summary of module implementation status:

| NestJS Module | Status | Endpoints in Contract |
| :--- | :--- | :--- |
| `src/auth` | `[EXISTS-BE]` + `[NEW-BE-PROPOSED]` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/password` *(proposed)* |
| `src/wallet` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | `GET /wallet`, `GET /wallet/transactions`, `GET /wallet/transactions/:id` |
| `src/payments` + `src/sepay` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | `POST /payments/top-up`, `GET /payments`, `GET /payments/:id`, `POST /payments/:id/cancel`, `POST /webhooks/sepay` |
| `src/transfers` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | `GET /transfers/recipient-lookup`, `POST /transfers`, `GET /transfers/:id` |
| `src/security` *(new module or in `auth`/`wallet`)* | `[NEW-BE-PROPOSED]` | `POST /security/pin/setup`, `POST /security/pin/change`, `POST /security/pin/reset`, `POST /security/pin/disable` |
| `src/admin` *(new module)* | `[NEW-BE-PROPOSED]` | `GET /admin/users`, `GET /admin/users/:userId`, `GET /admin/users/:userId/audit-logs`, `GET /admin/wallets/:walletId/transactions`, `GET /admin/wallets/:walletId/payments`, `PATCH /admin/wallets/:walletId/status`, `PATCH /admin/users/:userId/status`, `POST /admin/users/:userId/reset-pin`, `POST /admin/wallets/:walletId/adjustments` |

---

## 6. Visual Diagrams (`docs/diagrams/` — FinGuard Theme)

| Diagram | Type | Embedded In | Formats |
| :--- | :--- | :--- | :--- |
| **01 · Two-Tier System Architecture** | Architecture | [docs/SRS/Overview.md](../SRS/Overview.md) | [HTML](../diagrams/01-system-architecture.html) · [SVG](../diagrams/01-system-architecture.svg) · [PNG](../diagrams/01-system-architecture.png) |
| **02 · Wallet Application Screenflow** | Flowchart | [Screenflow.md](./Screenflow.md) | [HTML](../diagrams/02-wallet-screenflow.html) · [SVG](../diagrams/02-wallet-screenflow.svg) · [PNG](../diagrams/02-wallet-screenflow.png) |
| **03 · SePay Top-Up Lifecycle** | State Machine | [Screenflow.md](./Screenflow.md) | [HTML](../diagrams/03-sepay-topup-lifecycle.html) · [SVG](../diagrams/03-sepay-topup-lifecycle.svg) · [PNG](../diagrams/03-sepay-topup-lifecycle.png) |
| **04 · Atomic P2P Transfer Sequence** | Sequence | [ApiContracts.md](./ApiContracts.md) | [HTML](../diagrams/04-p2p-transfer-sequence.html) · [SVG](../diagrams/04-p2p-transfer-sequence.svg) · [PNG](../diagrams/04-p2p-transfer-sequence.png) |
