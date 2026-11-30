# FinGuard — Functional Requirements

> **Parent**: [SRS Index](./README.md) | **Related**: [UseCases](./UseCases.md) · [Actors](./Actors.md) · [ADRs](./ADRs.md) · [NonFunctionalRequirements](./NonFunctionalRequirements.md)

Every requirement carries a repo-grounding tag (`[EXISTS-BE]`, `[SCHEMA-READY]`, `[NEW-BE-PROPOSED]`, or `[FE-ONLY]`) as defined in [README.md](./README.md#2-repository-grounding-legend).

---

## 1. Authentication & Session Management (`FR-AUTH`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-AUTH-01** | `[EXISTS-BE]` | The system shall allow unauthenticated visitors to register with `fullName` (2–80 chars, whitespace-normalized), `email` (valid format, max 254 chars, trimmed lowercase), and `password` (8–72 chars containing at least one uppercase letter, lowercase letter, digit, and special character). | UC-01 |
| **FR-AUTH-02** | `[EXISTS-BE]` | Registration shall atomically create a `User` (`role = USER`, `status = ACTIVE`) with bcrypt-hashed password (12 salt rounds) and an empty `Wallet` (`balance = 0`, `currency = "VND"`, `status = ACTIVE`) inside a single database transaction. Duplicate emails shall return `409 Conflict`. | UC-01 |
| **FR-AUTH-03** | `[EXISTS-BE]` | The system shall authenticate users via `POST /auth/login` using `email` and `password`, issuing a Bearer JWT (`1h` default TTL) only when credentials match and `User.status === ACTIVE`. Invalid credentials and suspended accounts shall return `401 Unauthorized`. | UC-02 |
| **FR-AUTH-04** | `[EXISTS-BE]` | The system shall expose `GET /auth/me` protected by `JwtAuthGuard`, verifying the user still exists with `User.status === ACTIVE` and returning safe user metadata plus current `wallet` summary (`id`, `balance` as string, `currency`, `status`), never returning `passwordHash`. | UC-02, UC-03 |
| **FR-AUTH-05** | `[FE-ONLY]` | The web app shall persist the MVP session token via Zustand `persist`, re-validate via `GET /auth/me` on initial load with a non-blocking session loader, and guard all authenticated routes (redirecting unauthenticated visits to Sign In while preserving intended return path). | UC-02, UC-03 |
| **FR-AUTH-06** | `[FE-ONLY]` | Any `401 Unauthorized` response on a non-`/auth/*` request, or an explicit **Sign Out** click, shall immediately purge local session state, stop all active top-up polling timers, clear cached financial state, and route to Sign In with an explanatory notice when expired/suspended. | UC-03, UC-12 |
| **FR-AUTH-07** | `[FE-ONLY]` | All existing authentication UI strings (currently Vietnamese in `frontend/src/App.tsx`) shall be updated to consistent English copy matching [ADR-008](./ADRs.md#adr-008-english-specifications--english-ui-copy-with-finguard-warm-black-gold-identity). | UC-01, UC-02 |

---

## 2. Wallet Home & Balance Dashboard (`FR-WAL`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-WAL-01** | `[SCHEMA-READY]` | The backend shall provide a wallet summary endpoint (or enrich `GET /auth/me` + `GET /wallet`) returning the authenticated user's `walletId`, exact `balance` (decimal string from `BigInt`), `currency` (`VND`), `status` (`ACTIVE`\|`FROZEN`), and today's outgoing transfer usage against daily limits. | UC-04, UC-11 |
| **FR-WAL-02** | `[FE-ONLY]` | Wallet Home shall render a high-contrast VND Balance Hero Card with exact integer formatting (e.g., `1,250,000 VND`), tabular monospace numerals, and a client-side privacy mask toggle (`•••••• VND`) persisted in local storage. | UC-04 |
| **FR-WAL-03** | `[FE-ONLY]` | Wallet Home shall present a MoMo-style Quick Action Bar giving one-click entry to **Top Up**, **Transfer**, **Scan QR**, and **My QR**. | UC-04 |
| **FR-WAL-04** | `[SCHEMA-READY]` | Wallet Home shall surface a compact **Pending Top-Up Banner** whenever the user has an unexpired `CREATED` or `PENDING` SePay `Payment`, showing amount, remaining time, and a **Resume Payment** CTA. | UC-04, UC-06 |
| **FR-WAL-05** | `[SCHEMA-READY]` | Wallet Home shall display a **Recent Activity** list (latest 5–10 `WalletTransaction` entries) with direction-coded amounts, timestamps, a **View all** link, and click-to-open receipt detail. | UC-04, UC-10 |
| **FR-WAL-06** | `[FE-ONLY]` | When `wallet.status === FROZEN`, Wallet Home shall display a persistent top alert banner and visually disable money-moving CTAs (**Top Up**, **Transfer**) with an inline explanation while keeping Balance, Ledger, and Settings accessible. | UC-04, UC-12 |

---

## 3. SePay Top-Up / Cash-In (`FR-TOP`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-TOP-01** | `[SCHEMA-READY]` | Authenticated users with an `ACTIVE` wallet shall be able to initiate a top-up order specifying an integer VND `amount` within configured limits (default `10,000`–`50,000,000 VND`) and a client-generated UUID v4 `idempotencyKey`. | UC-05, ADR-006 |
| **FR-TOP-02** | `[FE-ONLY]` | The Top-Up initiation screen shall provide quick-select VND chips (`50,000`, `100,000`, `200,000`, `500,000`, `1,000,000`, `2,000,000`), formatted integer custom input (rejecting decimals/negatives/non-digits), and display active min/max bounds before submit. | UC-05 |
| **FR-TOP-03** | `[SCHEMA-READY]` | On top-up creation, the backend shall persist a `Payment` (`provider = "SEPAY"`, unique `orderCode`, unique `idempotencyKey`, `amount`, `currency = "VND"`), call SePay server-side to obtain `providerOrderId`, `vaNumber`, `qrCodeUrl`, and `expiresAt`, and transition status to `PENDING` without exposing any SePay credentials to the client. | UC-05 |
| **FR-TOP-04** | `[FE-ONLY]` | The Top-Up Checkout screen shall display the SePay VietQR image (`qrCodeUrl`) with a **Download QR** button, copyable fields for Virtual Account (`vaNumber`), exact `amount` (`VND`), and transfer reference (`orderCode`), a clear instruction reminding the user to transfer the exact amount and reference, and a live countdown timer based on server `expiresAt`. | UC-05 |
| **FR-TOP-05** | `[SCHEMA-READY]` | The backend shall expose an ownership-checked `GET /payments/:id` endpoint returning current `Payment` state and metadata (`status`, `paidAt`, `expiresAt`, `vaNumber`, `qrCodeUrl`, `orderCode`, `amount`). | UC-06 |
| **FR-TOP-06** | `[FE-ONLY]` | While a top-up order is `CREATED` or `PENDING` and the checkout view is visible, the frontend shall poll `GET /payments/:id` every 3–5 seconds (backing off when the browser tab is hidden) and provide a throttled **Check Status Now** button. Polling shall stop immediately upon reaching any terminal status (`PAID`, `FAILED`, `CANCELLED`, `EXPIRED`) or leaving the screen. | UC-06, ADR-004 |
| **FR-TOP-07** | `[SCHEMA-READY]` | Upon receiving a valid, HMAC-verified SePay settlement webhook, the backend shall record `(provider, providerEventId)` in `ProcessedWebhook`, transition the matching `Payment` to `PAID` with `paidAt`, credit `Wallet.balance`, and insert an immutable `TOP_UP` `WalletTransaction` inside a single atomic DB transaction. Duplicate webhooks shall return `200` idempotently without re-crediting. | UC-05, UC-06 |
| **FR-TOP-08** | `[NEW-BE-PROPOSED]` | The backend shall expose an ownership-checked `POST /payments/:id/cancel` endpoint allowing a user to cancel an unpaid `CREATED`/`PENDING` top-up order, transitioning it to `CANCELLED`. If the order already settled as `PAID` (webhook race), the backend shall refuse cancellation and return the settled `PAID` state so the UI shows the success receipt. | UC-06, ADR-004 |
| **FR-TOP-09** | `[SCHEMA-READY]` | When server time exceeds `Payment.expiresAt` without settlement, the order shall transition to `EXPIRED` (lazily on read/poll and/or via background sweep). The UI shall display an Expired state warning the user not to transfer to the expired VA/orderCode and offer a **Create New Top-Up** action. | UC-06 |
| **FR-TOP-10** | `[SCHEMA-READY]` | When polling or manual refresh observes `PAID`, the UI shall refresh the wallet balance and present a **Top-Up Success Receipt** showing credited amount, `orderCode`, `paidAt`, and updated balance. | UC-05, UC-06 |

---

## 4. P2P Wallet-to-Wallet Transfer (`FR-TRF`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-TRF-01** | `[NEW-BE-PROPOSED]` | The backend shall provide an authenticated, rate-limited recipient lookup endpoint accepting an `email` or `walletId` and returning minimal recipient verification data (`walletId`, `fullName`, `email` masked or echoed, `walletStatus === ACTIVE` eligibility) without leaking wallet balance, user role, or sensitive metadata. Self-lookup shall be rejected as invalid for transfer. | UC-07, UC-09, ADR-002 |
| **FR-TRF-02** | `[FE-ONLY]` | The Transfer Recipient step shall support entering a recipient email, selecting from recent transfer recipients (derived from the user's own `TRANSFER_OUT` history), or arriving pre-filled from Scan-to-Pay (`UC-09`). | UC-07, UC-09 |
| **FR-TRF-03** | `[FE-ONLY]` | The Transfer Amount & Memo step shall show available VND balance, remaining daily outgoing transfer allowance, quick VND chips, formatted integer VND input, and an optional plain-text memo field (max 140 chars). If entered amount exceeds available balance, UI shall show an inline warning with a **Top Up Wallet** link. | UC-07, ADR-006 |
| **FR-TRF-04** | `[FE-ONLY]` | Before submitting any P2P transfer, the UI shall display a mandatory **Review & Confirm** step summarizing verified Recipient Full Name, Recipient Email, Transfer Amount, Transfer Fee (`0 VND`), Memo (if entered), and Estimated Balance After. | UC-07, ADR-003 |
| **FR-TRF-05** | `[NEW-BE-PROPOSED]` | If the authenticated user has enabled optional Transaction PIN (`FR-SEC-02`), the Review & Confirm step shall require a 6-digit PIN entry and send it securely with the transfer execution request (or short-lived step-up challenge) for server-side verification. | UC-07, UC-11, ADR-003 |
| **FR-TRF-06** | `[SCHEMA-READY]` | Transfer execution (`POST /transfers`) shall require a unique client-generated UUID v4 `idempotencyKey`, target receiver identifier (`receiverWalletId` or `receiverEmail`), positive integer VND `amount`, and optional `note` (`[NEW-BE-PROPOSED]`, max 140 chars). | UC-07, ADR-006 |
| **FR-TRF-07** | `[SCHEMA-READY]` | Inside a single atomic DB transaction (acquiring row locks on sender and receiver wallets in deterministic ID order to prevent deadlocks and double-spends), the backend shall verify: (a) sender and receiver are distinct wallets; (b) both users are `ACTIVE` and both wallets are `ACTIVE`; (c) `amount` is within configured per-tx min/max and remaining daily limit (`[NEW-BE-PROPOSED]`); (d) Transaction PIN matches if enabled (`[NEW-BE-PROPOSED]`); and (e) `sender.balance >= amount`. | UC-07, ADR-003, ADR-006 |
| **FR-TRF-08** | `[SCHEMA-READY]` | Upon passing all checks, the backend shall decrement sender `Wallet.balance`, increment receiver `Wallet.balance`, persist `Transfer` (`status = COMPLETED`, `completedAt`), and create two immutable `WalletTransaction` rows (`TRANSFER_OUT` for sender and `TRANSFER_IN` for receiver, storing optional memo in `description` and `referenceType = "TRANSFER"`, `referenceId = transfer.id`) in the same DB transaction. | UC-07 |
| **FR-TRF-09** | `[SCHEMA-READY]` | Replaying `POST /transfers` with an existing `idempotencyKey` owned by the same user and identical parameters shall return the original transfer result without repeating the debit/credit; reusing the same `idempotencyKey` with different payload parameters shall return `409 Conflict` / `422 Unprocessable Entity`. | UC-07 |
| **FR-TRF-10** | `[FE-ONLY]` | Upon transfer success, the UI shall refresh wallet balance and display an instant **Transfer Receipt** (`transferId`, recipient `fullName`, amount, memo, `completedAt`, `balanceAfter`) with **Copy Reference**, **Send Another**, and **Back to Home** actions. On failure or timeout, the UI shall display a dedicated failure/uncertain-outcome screen preserving the `idempotencyKey` for safe retry. | UC-07, UC-12 |

---

## 5. Personal QR & Scan-to-Pay Suite (`FR-QR`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-QR-01** | `[FE-ONLY]` | The **My QR** screen shall generate a deterministic, high-contrast FinGuard P2P QR payload encoding protocol version and `walletId` only (`finguard://pay?v=1&walletId=<uuid>` — omitting unverified display fields to prevent spoofing), displayed alongside the user's `fullName`, copyable email, and copyable `walletId`. | UC-08, ADR-007 |
| **FR-QR-02** | `[FE-ONLY]` | Users on **My QR** shall be able to optionally attach a preset integer VND `amount` (within P2P limits) and short `note` (max 140 chars) to dynamically regenerate the QR code, plus a one-click **Clear Amount** reset, **Download PNG**, and **Copy Payment Payload**. | UC-08, ADR-007 |
| **FR-QR-03** | `[FE-ONLY]` | The **Scan QR** screen shall support three input modes: (a) live browser camera scanning via `navigator.mediaDevices.getUserMedia`; (b) QR image file upload (PNG/JPG/WebP decoded client-side); and (c) manual paste of a FinGuard QR payload or quick switch to email entry. | UC-09, ADR-007 |
| **FR-QR-04** | `[FE-ONLY]` | Scan-to-Pay shall strictly validate the decoded QR payload scheme (`finguard://pay?v=1&...`), rejecting arbitrary URLs, malformed payloads, self-QR codes, and external bank VietQR codes with explicit user guidance. | UC-09, Glossary |
| **FR-QR-05** | `[FE-ONLY]` | After decoding a valid FinGuard P2P QR payload, the frontend shall **always** resolve the recipient via the server lookup endpoint (`FR-TRF-01`) before entering the Transfer screen—never trusting unverified display metadata from a QR code—and pre-fill verified recipient, optional `amount`, and optional `note`. | UC-09, UC-07 |

---

## 6. Transaction History & Receipts (`FR-HIS`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-HIS-01** | `[SCHEMA-READY]` | The backend shall expose a paginated, ownership-scoped `GET /wallet/transactions` endpoint returning the authenticated user's `WalletTransaction` entries sorted newest-first, supporting filters for `type` (`TOP_UP`, `TRANSFER_IN`, `TRANSFER_OUT`, `REFUND`, `ADJUSTMENT`), date range (`from`, `to`), and keyword search (`referenceId`, `description`). | UC-10 |
| **FR-HIS-02** | `[SCHEMA-READY]` | The backend shall expose an ownership-scoped `GET /wallet/transactions/:id` receipt endpoint returning full ledger details (`id`, `type`, `amount`, `balanceBefore`, `balanceAfter`, `referenceType`, `referenceId`, `description`, `createdAt`) enriched with safe counterparty display info (for `TRANSFER_IN`/`TRANSFER_OUT`) or `orderCode` (for `TOP_UP`). | UC-10 |
| **FR-HIS-03** | `[SCHEMA-READY]` | The backend shall expose an ownership-scoped, paginated `GET /payments` endpoint returning the authenticated user's SePay `Payment` records across all statuses (`CREATED`, `PENDING`, `PAID`, `FAILED`, `CANCELLED`, `EXPIRED`) with optional status filtering. | UC-06, UC-10 |
| **FR-HIS-04** | `[FE-ONLY]` | The **Activity / History** screen shall provide two clear tabs: **Wallet Ledger** (all balance-affecting `WalletTransaction` rows grouped by date) and **Top-Up Orders** (all SePay `Payment` orders with status badges and **Resume Payment** action on unexpired `PENDING` orders). | UC-10 |
| **FR-HIS-05** | `[FE-ONLY]` | Selecting any ledger entry shall open a **Transaction Receipt** modal/drawer displaying signed amount, `balanceBefore`, `balanceAfter`, timestamp, type, counterparty/reference info, memo/description, and a **Copy Reference ID** button. | UC-10 |

---

## 7. Security, Transaction PIN & Limits (`FR-SEC`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-SEC-01** | `[NEW-BE-PROPOSED]` | The backend shall expose the active system-configured VND transaction limits and the authenticated user's current daily outgoing transfer total + remaining daily allowance (e.g., via `GET /wallet/limits` or inside `GET /wallet`), plus `hasTransactionPin: boolean` and PIN lockout status. | UC-11, ADR-003, ADR-006 |
| **FR-SEC-02** | `[NEW-BE-PROPOSED]` | The backend shall support enabling, changing, resetting, and disabling an optional 6-digit numeric Transaction PIN (`POST /security/pin/setup`, `POST /security/pin/change`, `POST /security/pin/reset`, `POST /security/pin/disable`): enabling, resetting (forgot-PIN recovery), and disabling require current account password; changing requires current PIN. PIN shall be bcrypt-hashed server-side and never returned in API responses. | UC-11, ADR-003, ADR-011 |
| **FR-SEC-03** | `[NEW-BE-PROPOSED]` | Consecutive failed Transaction PIN attempts (default threshold: `5` failures) shall temporarily lock PIN verification (default cooldown: `15 minutes`), returning `423 Locked` (or `429`) with `lockedUntil` timestamp. | UC-07, UC-11 |
| **FR-SEC-04** | `[FE-ONLY]` | The **Security & Limits** screen shall show Account & Wallet identity (`fullName`, `email`, `walletId`, `walletStatus`), live VND limit utilization bars (per-tx bounds & daily outgoing progress), Transaction PIN status & management forms, and a **Sign Out** button. | UC-11 |

---

## 8. Minimal Admin Web Console (`FR-ADM`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-ADM-01** | `[NEW-BE-PROPOSED]` | All `/admin/*` endpoints shall enforce both `JwtAuthGuard` (active session) and `AdminRoleGuard` (`user.role === 'ADMIN'`). Any request by a `USER` role shall return `403 Forbidden`. Frontend shall hide Admin navigation from non-`ADMIN` users and show an Access Denied state on direct `/admin/*` URL visits. | UC-13, ADR-005 |
| **FR-ADM-02** | `[NEW-BE-PROPOSED]` | The Admin Console shall allow searching and paginating users/wallets by email, full name, or `walletId`, filtering by `UserStatus` (`ACTIVE`\|`SUSPENDED`) and `WalletStatus` (`ACTIVE`\|`FROZEN`), and inspecting a target user's wallet summary, `WalletTransaction` ledger, and `Payment` orders. | UC-13 |
| **FR-ADM-03** | `[NEW-BE-PROPOSED]` | Admins shall be able to transition a target `USER` wallet's status between `ACTIVE` and `FROZEN` with a mandatory audit reason (`10`–`250` chars). Self-freeze and Admin-on-Admin freeze actions shall be forbidden (`403`). | UC-14, ADR-011 |
| **FR-ADM-04** | `[NEW-BE-PROPOSED]` | Admins shall be able to transition a target `USER` account's status between `ACTIVE` and `SUSPENDED` with a mandatory audit reason, and reset a locked/forgotten user Transaction PIN. Self-suspension and Admin-on-Admin suspension/PIN-reset shall be forbidden (`403`). | UC-15, ADR-011 |
| **FR-ADM-05** | `[NEW-BE-PROPOSED]` | Admins shall be able to post manual `REFUND` (credit only) or `ADJUSTMENT` (credit or debit) entries against a target non-self wallet, requiring a positive integer VND `amount`, `direction` (`CREDIT`\|`DEBIT`, where `REFUND` is strictly `CREDIT`), `referenceType`, `referenceId`, mandatory audit `description`, and a unique `idempotencyKey`. Admin self-adjustment shall be forbidden (`403`). | UC-16, ADR-005, ADR-011 |
| **FR-ADM-06** | `[NEW-BE-PROPOSED]` | Manual `REFUND`/`ADJUSTMENT` execution shall run inside an atomic DB transaction updating `Wallet.balance` and writing an immutable `WalletTransaction` row (`amount > 0` with sign reflected by `balanceAfter - balanceBefore` and deduplicated by `WalletTransaction.idempotencyKey`); debit adjustments that would result in `balanceAfter < 0` shall be rejected (`422`). | UC-16, ADR-010 |

---

## 9. Cross-Cutting Error, Guard & Resilience Requirements (`FR-ERR`)

| ID | Tag | Requirement | Traces |
| :--- | :--- | :--- | :--- |
| **FR-ERR-01** | `[FE-ONLY]` | Every screen fetching remote data shall implement explicit **Loading** (skeleton/spinner without layout shift), **Empty** (contextual message + primary CTA), **Error** (human-readable message + **Retry** button), and **Success** states. | All UCs |
| **FR-ERR-02** | `[FE-ONLY]` | All money-moving submit buttons (**Create Top-Up**, **Confirm Transfer**, **Cancel Order**, **Post Adjustment**) shall prevent double-submission while in flight and bind a stable `idempotencyKey` per user confirmation attempt so retries after network timeout cannot duplicate transactions. | UC-05, UC-07, UC-16 |
| **FR-ERR-03** | `[FE-ONLY]` | HTTP errors from the API shall map cleanly to user-facing messages (`400` validation details, `401` session expired/invalid credentials, `403` frozen wallet or forbidden role, `404` resource/recipient not found, `409` duplicate email or idempotency/state conflict, `422` insufficient balance / limit exceeded, `423`/`429` PIN locked or rate-limited, `5xx`/timeout transient failure). | UC-12 |

---

## 10. Open Items Flagged for Backend Confirmation (Phase 2 Handoff)

To avoid silently inventing backend mechanics, the following items are explicitly flagged for BE confirmation during Phase 2 (`ApiContracts.md`):
1. **Daily Limit Reset Window**: Calendar day in `Asia/Ho_Chi_Minh` (`UTC+7`) vs. rolling 24-hour window.
2. **Concurrent SePay Webhook on `FROZEN` Wallet**: Confirm whether settled SePay bank funds still post a `TOP_UP` ledger entry while keeping `Wallet.status = FROZEN` (recommended for financial reconciliation) or hold in a review queue.
3. **Admin Audit Persistence**: Confirm whether admin freeze/suspend reasons are stored in a new `AdminAuditLog` table (`[NEW-BE-PROPOSED]`) or structured application logs for v1.
4. **Concurrent `PENDING` Top-Up Limit**: Confirm whether users may hold at most `1` or up to `N` (e.g., `3`) concurrent `PENDING` SePay top-up orders to prevent VA exhaustion.
5. **PIN Submission Pattern**: Inline `transactionPin` field inside `POST /transfers` body vs. a separate short-lived PIN verification token endpoint.
