# FinGuard — Backend API Contracts & Schema Handoff (v1.0)

> **Parent**: [Basic Design Index](./README.md) | **Related**: [Screenflow](./Screenflow.md) · [FunctionalRequirements](../srs/FunctionalRequirements.md) · [NonFunctionalRequirements](../srs/NonFunctionalRequirements.md) · [prisma/schema.prisma](../../prisma/schema.prisma)
> **Contract Version**: `v1.0` (Preliminary Baseline — Ready for BE Sign-Off & Tier A Implementation)

This document is the authoritative **Frontend ↔ Backend handoff contract** for FinGuard (`Safe Fintech API Sandbox`). Every endpoint is explicitly tagged with its repository baseline status (`[EXISTS-BE]`, `[SCHEMA-READY]`, or `[NEW-BE-PROPOSED]`), and all assumptions requiring BE sign-off are explicitly flagged.

---

## 0. BE Sign-Off Checklist (Tier A: Core 6-Table MVP vs. Tier B: Proposed v1 Extensions)

To avoid blocking Backend development or P2S E2E simulation while extensions are reviewed, endpoints are split into two delivery tiers. **Tier A runs 100% on the existing 6 Prisma tables (`User`, `Wallet`, `Payment`, `WalletTransaction`, `Transfer`, `ProcessedWebhook`) with zero schema migration required.**

### Tier A — Core 6-Table Sandbox MVP (Build First — Zero Schema Change Required)

| # | Module | Endpoint | Tag | Sign-Off | Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| A1 | `auth` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | `[EXISTS-BE]` | [x] Live | Covered by `test/auth-flow.cjs`; keep untouched (`ADR-009`) |
| A2 | `wallet` | `GET /wallet` | `[SCHEMA-READY]` | [ ] BE | Single source of truth for balance, status, limits (env-config), active pending top-up |
| A3 | `wallet` | `GET /wallet/transactions`, `GET /wallet/transactions/:id` | `[SCHEMA-READY]` | [ ] BE | Immutable ledger (`amount > 0` + `direction` + batch-resolved `counterparty.walletId`) |
| A4 | `payments` | `POST /payments/top-up`, `GET /payments`, `GET /payments/:id` | `[SCHEMA-READY]` | [ ] BE | SePay VA/VietQR creation, idempotency, lazy `EXPIRED` transition on poll |
| A5 | `payments` | `POST /payments/:id/cancel` | `[NEW-BE-PROPOSED]` | [ ] BE | Uses existing `PaymentStatus.CANCELLED` enum; row-lock race guard vs. webhook `PAID` |
| A6 | `sepay` | `POST /webhooks/sepay` | `[SCHEMA-READY]` | [ ] BE | HMAC verify on `rawBody` + `ProcessedWebhook` dedup + atomic `TOP_UP` credit |
| A7 | `transfers` | `GET /transfers/recipient-lookup` | `[NEW-BE-PROPOSED]` | [ ] BE | Rate-limited email/`walletId` lookup on existing `User`+`Wallet` tables |
| A8 | `transfers` | `POST /transfers`, `GET /transfers/:id` | `[SCHEMA-READY]` | [ ] BE | Atomic sorted row-lock (`SELECT ... FOR UPDATE`), `TRANSFER_OUT`+`TRANSFER_IN` (`note` -> `WalletTransaction.description` works even before `Transfer.note`) |

### Tier B — Proposed v1 Extensions (Requires Small Prisma Delta in §3)

| # | Module | Endpoint / Capability | Prisma Delta | Sign-Off | Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| B1 | `transfers` | Persist `Transfer.note` symmetrically on `Transfer` | `Transfer.note String?` | [ ] BE | Optional; Tier A can store memo in `WalletTransaction.description` |
| B2 | `security` | `POST /security/pin/{setup,change,reset,disable}` + PIN check in `POST /transfers` | `User.{transactionPinHash, pinFailedAttempts, pinLockedUntil}` | [ ] BE | Optional per-user (disabled by default; zero friction for P2S default accounts) |
| B3 | `admin` | `GET /admin/users`, `GET /admin/users/:userId`, `GET /admin/wallets/:id/{transactions,payments}` | None | [ ] BE | Read-only inspection guarded by `AdminRoleGuard` (`403 ADMIN_REQUIRED`) |
| B4 | `admin` | `PATCH /admin/wallets/:id/status`, `PATCH /admin/users/:id/status`, `POST /admin/users/:id/reset-pin` | `model AdminAuditLog` | [ ] BE | Freeze/Suspend/PIN-reset with segregation-of-duties guards (`ADR-011`) |
| B5 | `admin` | `POST /admin/wallets/:id/adjustments`, `GET /admin/users/:id/audit-logs` | `WalletTransaction.idempotencyKey?` + `AdminAuditLog` | [ ] BE | Audited manual `REFUND`/`ADJUSTMENT` without multi-ticket unique collisions |
| B6 | `test-support` | Deterministic P2S seed/reset endpoints *(non-prod only)* | None | [ ] BE + P2S | Disabled when `NODE_ENV === 'production'`; contract owned by P2S team |

---

## 1. Global API Conventions

### 1.1 Base URL, Auth & Headers
- **Local Base URL**: `http://localhost:3001` (configured in `frontend/.env` via `VITE_API_BASE_URL`).
- **OpenAPI / Swagger**: All endpoints MUST be documented with `@nestjs/swagger` at `/api` and `/api-json`.
- **Authentication**: `Authorization: Bearer <accessToken>` on all protected routes (`JwtAuthGuard`, `1h` default expiry).
- **Idempotency Header / Field**: All money-moving write requests (`POST /payments/top-up`, `POST /transfers`, `POST /admin/wallets/:walletId/adjustments`) MUST accept a client-generated UUID v4 `idempotencyKey`.
  - **Contract Standard (`[PROPOSED — CONFIRM WITH BE]`)**: Accept `Idempotency-Key: <uuid>` HTTP header **and/or** `idempotencyKey` in JSON body (recommended: canonical `Idempotency-Key` header, or required body field `idempotencyKey` matching existing `class-validator` DTO pattern — **this spec uses body field `idempotencyKey` as canonical for NestJS `ValidationPipe` simplicity, with optional `Idempotency-Key` header mirror**; BE may standardize on either before Sprint 1).
  - **Replay Semantics**:
    - Same `idempotencyKey` + same `userId` + same semantic payload → return original status/body (`200` or `201`) with `"idempotentReplay": true` (optional header `X-Idempotent-Replay: true`).
    - Same `idempotencyKey` + different payload (or owned by another user) → `409 Conflict` (`code: "IDEMPOTENCY_KEY_CONFLICT"`).

### 1.2 Data Formats
- **Money (`VND`)**: Serialized as **base-10 positive/signed integer string** (e.g., `"250000"`, `"0"`), backed by PostgreSQL `BIGINT` (`BigInt.prototype.toJSON` in [src/main.ts](../../src/main.ts)). Zero decimal places; reject floats, negatives (unless debit direction flag), or non-numeric strings (`400`).
- **Timestamps**: ISO-8601 UTC (`"2026-11-30T03:15:00.000Z"`).
- **Pagination Envelope** (for all list endpoints):
  ```json
  {
    "items": [],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 42,
      "totalPages": 3,
      "hasNext": true
    }
  }
  ```
  *(Default `page = 1`, `limit = 20`, max `limit = 100`.)*

### 1.3 Standard Error Envelope
Existing NestJS exceptions return `{ statusCode, message, error }`. For clean FE error-state mapping across fintech edge cases, BE is requested to include an optional machine-readable `code` (and `details` when relevant):
```json
{
  "statusCode": 422,
  "error": "Unprocessable Entity",
  "code": "INSUFFICIENT_BALANCE",
  "message": "Insufficient wallet balance for this transfer",
  "details": {
    "availableBalance": "150000",
    "requestedAmount": "200000"
  }
}
```

#### Machine-Readable Error Code Catalog (`[NEW-BE-PROPOSED]`)

| HTTP | `code` | Trigger / Meaning |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | DTO `class-validator` failure (invalid email, non-integer VND, memo > 140 chars, extra fields) |
| `400` | `SELF_TRANSFER_NOT_ALLOWED` | Sender attempted lookup or transfer to own wallet/email |
| `400` | `PASSWORD_UNCHANGED` | `newPassword` matches `currentPassword` on `PATCH /auth/password` (`ADR-013`) |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password on login or PIN setup/reset/disable |
| `401` | `SESSION_INVALID` | Missing/expired JWT or `User.status === SUSPENDED` |
| `401` | `INVALID_TRANSACTION_PIN` | Incorrect 6-digit PIN (`details.remainingAttempts`) |
| `403` | `WALLET_FROZEN` | Authenticated user's wallet has `status === FROZEN` |
| `403` | `ADMIN_REQUIRED` | Non-`ADMIN` user called `/admin/*` |
| `403` | `ADMIN_SELF_ACTION_FORBIDDEN` | Admin attempted self-suspend, self-freeze, self-adjustment, or self-PIN-reset (`ADR-011`) |
| `403` | `ADMIN_TARGET_FORBIDDEN` | Admin attempted freeze, suspend, or PIN-reset on another `ADMIN` user (`ADR-011`) |
| `404` | `RESOURCE_NOT_FOUND` | Payment, transfer, transaction, or user not found (or not owned by caller — prevents IDOR existence leak) |
| `404` | `RECIPIENT_NOT_FOUND` | Recipient email or `walletId` not found or ineligible |
| `409` | `EMAIL_ALREADY_EXISTS` | Duplicate email on `POST /auth/register` |
| `409` | `IDEMPOTENCY_KEY_CONFLICT` | Same `idempotencyKey` reused with different request parameters |
| `409` | `PAYMENT_ALREADY_PAID` | Cancel attempted on a `Payment` already settled via SePay webhook (returns current `payment`) |
| `409` | `PAYMENT_NOT_CANCELLABLE` | Cancel attempted on an already `EXPIRED` / `CANCELLED` / `FAILED` payment |
| `409` | `CONCURRENT_PENDING_LIMIT` | User exceeded max active `PENDING` top-up orders |
| `422` | `INSUFFICIENT_BALANCE` | Transfer or debit adjustment exceeds available `Wallet.balance` |
| `422` | `AMOUNT_OUT_OF_BOUNDS` | Amount below min or above max per-tx VND limit (`details: { min, max }`) |
| `422` | `DAILY_LIMIT_EXCEEDED` | Transfer exceeds remaining daily outgoing VND cap (`details: { dailyLimit, usedToday, remainingToday }`) |
| `422` | `RECIPIENT_UNAVAILABLE` | Receiver wallet is `FROZEN` or receiver user is `SUSPENDED` |
| `422` | `PIN_REQUIRED` | User has Transaction PIN enabled, but `transactionPin` was omitted |
| `423` | `PIN_LOCKED` | Too many failed PIN attempts (`details: { lockedUntil }`) |
| `429` | `RATE_LIMIT_EXCEEDED` | Recipient lookup or sensitive endpoint throttled (`Retry-After` header) |
| `502` | `SEPAY_UPSTREAM_ERROR` | SePay sandbox/prod API failed or timed out during VA/QR creation |

---

## 2. Endpoint Contracts by Module

### 2.1 Auth Module (`src/auth`) — `[EXISTS-BE]`

| Method & Path | Tag | Guard | Summary |
| :--- | :--- | :--- | :--- |
| `POST /auth/register` | `[EXISTS-BE]` | Public | Atomically creates `User` (`USER`, `ACTIVE`) + `Wallet` (`0 VND`, `ACTIVE`) and returns JWT |
| `POST /auth/login` | `[EXISTS-BE]` | Public | Authenticates `ACTIVE` user and returns JWT |
| `GET /auth/me` | `[EXISTS-BE]` | `JwtAuthGuard` | Returns active user profile + wallet summary |
| `PATCH /auth/password` | `[NEW-BE-PROPOSED]` | `JwtAuthGuard` | Changes authenticated user's password after verifying `currentPassword` (`ADR-013`) |

- **`POST /auth/register`** → `201 Created` | `400` | `409 EMAIL_ALREADY_EXISTS`
  - Request: `{ "fullName": "Alex Nguyen", "email": "alex@example.com", "password": "FinGuard@2026" }`
  - Response (`201`):
    ```json
    {
      "accessToken": "<jwt>",
      "tokenType": "Bearer",
      "user": { "id": "<uuid>", "email": "alex@example.com", "fullName": "Alex Nguyen", "role": "USER" }
    }
    ```
- **`POST /auth/login`** → `200 OK` | `400` | `401`
  - Request: `{ "email": "alex@example.com", "password": "FinGuard@2026" }`
  - Response (`200`): Same shape as register.
- **`GET /auth/me`** → `200 OK` | `401` (**Unchanged `[EXISTS-BE]`** — preserved 1:1 for `test/auth-flow.cjs` compatibility per `ADR-009`)
  - Response (`200`):
    ```json
    {
      "user": {
        "id": "<uuid>",
        "email": "alex@example.com",
        "fullName": "Alex Nguyen",
        "role": "USER",
        "wallet": {
          "id": "<uuid>",
          "balance": "0",
          "currency": "VND",
          "status": "ACTIVE"
        }
      }
    }
    ```
    > **State Sync Rule (`ADR-009`)**: `GET /auth/me` is used strictly for session boot & role verification. **`GET /wallet` is the single authoritative source** for live `wallet` state, `limits`, `security` (`hasTransactionPin`, `pinLockedUntil`), and `activePendingPayment`; FE syncs `useAuthStore.user.wallet` whenever `GET /wallet` or any wallet-mutating endpoint returns.
- **`PATCH /auth/password`** (`[NEW-BE-PROPOSED]` — `ADR-013`) → `200 OK` | `400 VALIDATION_ERROR` / `PASSWORD_UNCHANGED` | `401 INVALID_CREDENTIALS` | `429 RATE_LIMIT_EXCEEDED`
  - Request: `{ "currentPassword": "OldPassword@2026", "newPassword": "NewPassword@2026" }` (`newPassword` enforces identical `RegisterDto` 8–72 char complexity regex)
  - Response (`200`): `{ "accessToken": "<fresh-jwt>", "tokenType": "Bearer", "passwordUpdatedAt": "2026-11-30T14:00:00.000Z" }`
  - Backend replaces `passwordHash` (bcrypt 12 rounds) and issues a fresh 1h Bearer JWT so the active session continues uninterrupted.

---

### 2.2 Wallet & Ledger Module (`src/wallet`) — `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]`

#### `GET /wallet` (`[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` limits & active pending summary)
- **Guard**: `JwtAuthGuard`
- **Used by**: `SCR-02`, `SCR-03`, `SCR-05`, `SCR-09`
- **Response (`200 OK`)**:
  ```json
  {
    "wallet": {
      "id": "<uuid>",
      "balance": "1250000",
      "currency": "VND",
      "status": "ACTIVE",
      "createdAt": "2026-11-30T02:00:00.000Z"
    },
    "limits": {
      "topUpMin": "10000",
      "topUpMax": "50000000",
      "transferMin": "1000",
      "transferMaxPerTx": "20000000",
      "transferDailyLimit": "100000000",
      "transferDailyUsed": "500000",
      "transferDailyRemaining": "99500000",
      "dailyResetTimezone": "Asia/Ho_Chi_Minh"
    },
    "security": {
      "hasTransactionPin": false,
      "pinLockedUntil": null
    },
    "activePendingPayment": {
      "id": "<uuid>",
      "orderCode": "FG20261130A1B2C3",
      "amount": "500000",
      "status": "PENDING",
      "expiresAt": "2026-11-30T03:30:00.000Z"
    }
  }
  ```
  *(Set `activePendingPayment` to `null` when no unexpired `CREATED`/`PENDING` top-up exists.)*

#### `GET /wallet/transactions` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (strictly scoped to caller's `walletId`)
- **Used by**: `SCR-02` (`limit=8`), `SCR-08`
- **Query Params**:
  - `page` (int `>= 1`, default `1`), `limit` (int `1..100`, default `20`)
  - `type` (optional enum: `TOP_UP | TRANSFER_IN | TRANSFER_OUT | REFUND | ADJUSTMENT`)
  - `from` / `to` (optional ISO-8601 UTC date strings filtering `createdAt`)
  - `search` (optional string matching `referenceId` or `description`, case-insensitive)
- **Response (`200 OK`)**:
  ```json
  {
    "items": [
      {
        "id": "<uuid>",
        "type": "TRANSFER_OUT",
        "direction": "DEBIT",
        "amount": "250000",
        "balanceBefore": "1500000",
        "balanceAfter": "1250000",
        "referenceType": "TRANSFER",
        "referenceId": "<transfer-uuid>",
        "description": "Lunch split",
        "counterparty": {
          "walletId": "<receiver-wallet-uuid>",
          "fullName": "Minh Tran",
          "email": "minh@example.com"
        },
        "createdAt": "2026-11-30T03:10:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1, "hasNext": false }
  }
  ```
  - **Amount Sign Invariant (`ADR-010`)**: `WalletTransaction.amount` is **ALWAYS a strictly positive integer string (`> 0`)** for every transaction type (including `TRANSFER_OUT` and debit `ADJUSTMENT`). `direction` is computed deterministically as `"CREDIT"` when `balanceAfter > balanceBefore` and `"DEBIT"` when `balanceAfter < balanceBefore`.
  - `counterparty` (`walletId`, `fullName`, `email`) is batch-resolved by BE from `Transfer` rows for `TRANSFER_IN` / `TRANSFER_OUT` (since `WalletTransaction` has no FK to `Transfer`) and `null` for `TOP_UP`, `REFUND`, `ADJUSTMENT`. Including `walletId` allows `SCR-05` Recent Recipients to call `recipient-lookup?walletId=...` cleanly.

#### `GET /wallet/transactions/:id` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (ownership check: `transaction.walletId === caller.wallet.id`; else `404 RESOURCE_NOT_FOUND`)
- **Used by**: `SCR-02`, `SCR-08` (Receipt Drawer)
- **Response (`200 OK`)**: Same item shape as above plus optional `orderCode` (when `referenceType === "PAYMENT"`) and `currency: "VND"`.

---

### 2.3 Payments & SePay Module (`src/payments`, `src/sepay`) — `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]`

#### `POST /payments/top-up` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (server verifies `wallet.status === ACTIVE`; else `403 WALLET_FROZEN`)
- **Used by**: `SCR-03`
- **Request Body**:
  ```json
  {
    "amount": "500000",
    "idempotencyKey": "550e8400-e29b-41d4-a716-446655440000"
  }
  ```
- **Validation & Business Rules**:
  - `amount`: integer VND string, `topUpMin <= amount <= topUpMax` (`422 AMOUNT_OUT_OF_BOUNDS`).
  - `idempotencyKey`: valid UUID v4; replay with same `amount` returns existing `Payment`; replay with different `amount` returns `409 IDEMPOTENCY_KEY_CONFLICT`.
  - **SePay Failure & Retry Rule (`ADR-010`)**: If SePay upstream returns an error during provisioning, BE transitions the `Payment` row to `status = FAILED` and responds `502 SEPAY_UPSTREAM_ERROR`; FE MUST mint a **new `idempotencyKey`** to retry. FE reuses the same `idempotencyKey` **only** on client network timeouts (no HTTP response received) so an already-created `PENDING` order is returned idempotently.
  - Server enforces max concurrent pending orders (proposed cap: `3` active `PENDING` orders per wallet → `409 CONCURRENT_PENDING_LIMIT`).
  - Server invokes SePay API using server-only env vars (`SEPAY_API_TOKEN`, `SEPAY_BANK_ACCOUNT_XID`) to provision VA/VietQR.
- **Response (`201 Created`, or `200 OK` on idempotent replay)**:
  ```json
  {
    "payment": {
      "id": "<uuid>",
      "orderCode": "FG20261130A1B2C3",
      "amount": "500000",
      "currency": "VND",
      "status": "PENDING",
      "provider": "SEPAY",
      "vaNumber": "VQRQ000123456",
      "bankName": "MB Bank",
      "accountName": "FINGUARD JSC",
      "qrCodeUrl": "https://qr.sepay.vn/img?...",
      "expiresAt": "2026-11-30T03:30:00.000Z",
      "paidAt": null,
      "createdAt": "2026-11-30T03:15:00.000Z"
    }
  }
  ```
  > **Note**: `bankName` and `accountName` are display-only provider metadata returned from SePay config/response (not secrets); omit or set `null` if unavailable in sandbox.

#### `GET /payments` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (strictly scoped to caller's `userId`)
- **Used by**: `SCR-08` (Top-Up Orders tab), `SCR-02` (fallback if `activePendingPayment` not embedded in `/wallet`)
- **Query Params**: `page`, `limit`, `status` (optional `PaymentStatus` enum)
- **Response (`200 OK`)**: Standard pagination envelope of `payment` objects sorted `createdAt DESC`. Lazily marks expired `CREATED`/`PENDING` records whose `expiresAt < now()` as `EXPIRED`.

#### `GET /payments/:id` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (ownership check: `payment.userId === caller.id`; else `404 RESOURCE_NOT_FOUND`)
- **Used by**: `SCR-04` (polling every 3–5s + manual Refresh)
- **Behavior**: If `status ∈ {CREATED, PENDING}` and `now() > expiresAt`, atomically transitions to `EXPIRED` before returning.
- **Response (`200 OK`)**: `{ "payment": { ... }, "serverTime": "2026-11-30T03:18:00.000Z" }` *(including `serverTime` lets FE calculate skew-free countdown timers)*.

#### `POST /payments/:id/cancel` (`[NEW-BE-PROPOSED]`)
- **Guard**: `JwtAuthGuard` (ownership check)
- **Used by**: `SCR-04`
- **Behavior**: Inside a DB transaction locking the `Payment` row:
  - If `status ∈ {CREATED, PENDING}` and unexpired → update `status = CANCELLED`, return `200 OK` `{ "payment": { ...status: "CANCELLED" } }`.
  - If `status === PAID` (webhook race!) → return `409 Conflict` with `code: "PAYMENT_ALREADY_PAID"` and `details: { payment }` so FE immediately displays the **Paid Receipt**.
  - If `status ∈ {EXPIRED, CANCELLED, FAILED}` → return `409 PAYMENT_NOT_CANCELLABLE` with `details: { payment }`.

#### `POST /webhooks/sepay` (`[SCHEMA-READY]` — Backend ↔ SePay Only)
- **Guard**: Public route protected by cryptographic HMAC / webhook-secret verification on `req.rawBody` (`SEPAY_WEBHOOK_SECRET`, constant-time compare). **Never called by Frontend.**
- **Atomicity & Idempotency**:
  1. Verify signature/auth header; reject invalid signatures with `401`.
  2. Extract `providerEventId` and `orderCode` / `amount`.
  3. Inside `prisma.$transaction`:
     - Attempt insert into `ProcessedWebhook(provider: "SEPAY", providerEventId, payload)`. If unique violation → return `200 OK { "status": "duplicate_ignored" }`.
     - Lock `Payment` by `orderCode`; verify `amount` matches and `status ∈ {CREATED, PENDING}` (if already `PAID`, return `200 OK`).
     - Update `Payment` (`status = PAID`, `paidAt = now()`).
     - Lock & credit `Wallet.balance += payment.amount`.
     - Insert immutable `WalletTransaction` (`type = TOP_UP`, `referenceType = "PAYMENT"`, `referenceId = payment.id`).

---

### 2.4 P2P Transfers Module (`src/transfers`) — `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]`

![Atomic P2P Transfer and Idempotent Retry Sequence](../diagrams/04-p2p-transfer-sequence.png)

> Visual Sources: [HTML](../diagrams/04-p2p-transfer-sequence.html) · [SVG](../diagrams/04-p2p-transfer-sequence.svg) · [PNG](../diagrams/04-p2p-transfer-sequence.png)

#### `GET /transfers/recipient-lookup` (`[NEW-BE-PROPOSED]`)
- **Guard**: `JwtAuthGuard` + Rate Limiter (`<= 20 req/min` per user)
- **Used by**: `SCR-05` (Step 1), `SCR-07` (after QR decode)
- **Query Params**: Exactly one of `email` (trimmed lowercase) OR `walletId` (UUID)
- **Validation & Security Rules**:
  - If target resolves to caller's own `userId`/`walletId` → `400 SELF_TRANSFER_NOT_ALLOWED`.
  - If user does not exist or `user.status !== ACTIVE` → `404 RECIPIENT_NOT_FOUND` (do not distinguish `SUSPENDED` from non-existent to reduce enumeration signal).
  - If target `wallet.status === FROZEN` → `422 RECIPIENT_UNAVAILABLE` (*"Recipient wallet cannot receive transfers right now"*).
  - Never expose `balance`, `role`, `createdAt`, or `passwordHash`.
- **Response (`200 OK`)**:
  ```json
  {
    "recipient": {
      "walletId": "<uuid>",
      "fullName": "Minh Tran",
      "email": "minh@example.com",
      "walletStatus": "ACTIVE"
    }
  }
  ```

#### `POST /transfers` (`[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` note, limits, optional PIN)
- **Guard**: `JwtAuthGuard`
- **Used by**: `SCR-05` (Step 3 / PIN Confirm)
- **Request Body**:
  ```json
  {
    "receiverWalletId": "<uuid>",
    "amount": "250000",
    "note": "Lunch split",
    "idempotencyKey": "550e8400-e29b-41d4-a716-446655440000",
    "transactionPin": "123456"
  }
  ```
  *(Notes: `note` is optional, trimmed plain text max `140` chars; `transactionPin` is optional unless caller has PIN enabled, in which case omitting returns `422 PIN_REQUIRED`.)*
- **Atomic Execution & Failure Persistence Sequence (`ADR-010`)**:
  1. **Pre-Flight Rejection (No `Transfer` Row Created)**: All validation, PIN, frozen-wallet, recipient-unavailable, limit, and insufficient-balance rejections (`400`/`401`/`403`/`422`/`423`) abort **before** persisting a `Transfer` row so failed attempts never lock out retries or pollute `Transfer`. `TransferStatus.FAILED` + `failureReason` are reserved for unexpected post-creation/runtime settlement failures.
  2. **Idempotency Check**: Check existing `Transfer` by `idempotencyKey`. If found: verify caller owns `senderWalletId` and `(receiverWalletId, amount, note)` match; if match return existing transfer (`200 OK`); else `409 IDEMPOTENCY_KEY_CONFLICT`.
  3. **PIN Verification** *(if caller has `transactionPinHash`)*: check `pinLockedUntil > now()` (`423 PIN_LOCKED`), bcrypt-compare `transactionPin`; on failure increment `pinFailedAttempts` (locking for 15m at 5 failures) and return `401 INVALID_TRANSACTION_PIN` with `details.remainingAttempts`. On success reset `pinFailedAttempts = 0`.
  4. **Atomic DB Transaction (`prisma.$transaction`)**:
     - Lock both `Wallet` rows (`SELECT ... FOR UPDATE`) in deterministic ascending `id` order to eliminate deadlocks.
     - Verify `senderWalletId !== receiverWalletId` (`400 SELF_TRANSFER_NOT_ALLOWED`).
     - Verify sender `User.status === ACTIVE` and `Wallet.status === ACTIVE` (`403 WALLET_FROZEN`).
     - Verify receiver `User.status === ACTIVE` and `Wallet.status === ACTIVE` (`422 RECIPIENT_UNAVAILABLE`).
     - Verify `transferMin <= amount <= transferMaxPerTx` (`422 AMOUNT_OUT_OF_BOUNDS`).
     - Aggregate today's outgoing `TRANSFER_OUT` sum for sender; verify `usedToday + amount <= transferDailyLimit` (`422 DAILY_LIMIT_EXCEEDED`).
     - Verify `senderWallet.balance >= amount` (`422 INSUFFICIENT_BALANCE`).
     - Update `senderWallet.balance -= amount` and `receiverWallet.balance += amount`.
     - Create `Transfer` (`status = COMPLETED`, `completedAt = now()`, `idempotencyKey`, optional `note`).
     - Create `WalletTransaction` (`TRANSFER_OUT` for sender) and `WalletTransaction` (`TRANSFER_IN` for receiver) with `balanceBefore`, `balanceAfter`, `referenceType = "TRANSFER"`, `referenceId = transfer.id`, `description = note || null`.
- **Response (`201 Created`)**:
  ```json
  {
    "transfer": {
      "id": "<uuid>",
      "senderWalletId": "<uuid>",
      "receiverWalletId": "<uuid>",
      "receiver": { "fullName": "Minh Tran", "email": "minh@example.com" },
      "amount": "250000",
      "currency": "VND",
      "note": "Lunch split",
      "status": "COMPLETED",
      "balanceAfter": "1000000",
      "completedAt": "2026-11-30T03:20:00.000Z",
      "createdAt": "2026-11-30T03:20:00.000Z"
    }
  }
  ```

#### `GET /transfers/:id` (`[SCHEMA-READY]`)
- **Guard**: `JwtAuthGuard` (caller must own either `senderWalletId` or `receiverWalletId`; else `404 RESOURCE_NOT_FOUND`)
- **Used by**: `SCR-05` / `SCR-08` (receipt lookup fallback)
- **Response (`200 OK`)**: `{ "transfer": { ... } }` (omitting the other party's `balanceAfter`).

---

### 2.5 Security / Transaction PIN Module (`src/security`) — `[NEW-BE-PROPOSED]`

| Method & Path | Request Body | Success Response | Error Codes |
| :--- | :--- | :--- | :--- |
| `POST /security/pin/setup` | `{ "currentPassword": "...", "pin": "123456" }` | `200 OK` `{ "hasTransactionPin": true, "pinLockedUntil": null }` | `400`, `401 INVALID_CREDENTIALS`, `409` (already set) |
| `POST /security/pin/change` | `{ "currentPin": "123456", "newPin": "654321" }` | `200 OK` `{ "hasTransactionPin": true, "pinLockedUntil": null }` | `400`, `401 INVALID_TRANSACTION_PIN`, `423 PIN_LOCKED` |
| `POST /security/pin/reset` | `{ "currentPassword": "...", "newPin": "654321" }` | `200 OK` `{ "hasTransactionPin": true, "pinLockedUntil": null }` | `400`, `401 INVALID_CREDENTIALS` *(forgot-PIN recovery; clears lockout — `ADR-011`)* |
| `POST /security/pin/disable` | `{ "currentPassword": "..." }` | `200 OK` `{ "hasTransactionPin": false, "pinLockedUntil": null }` | `400`, `401 INVALID_CREDENTIALS` *(password-only disable; clears lockout — `ADR-011`)* |

- **PIN Validation**: Strictly 6 ASCII digits (`/^\d{6}$/`), hashed with bcrypt (12 rounds). Never returned in any response or log. Password-verified `reset` and `disable` clear `pinFailedAttempts = 0` and `pinLockedUntil = null` so forgotten PINs never deadlock the user.

---

### 2.6 Minimal Admin Console Module (`src/admin`) — `[NEW-BE-PROPOSED]`

All endpoints require `JwtAuthGuard` + `AdminRoleGuard` (`user.role === 'ADMIN'`; non-admin returns `403 ADMIN_REQUIRED`).
**Segregation-of-Duties Guards (`ADR-011`)**:
- Reject any mutating action where `targetUser.id === currentAdmin.id` with `403 ADMIN_SELF_ACTION_FORBIDDEN` (blocks self-suspend, self-freeze, self-adjustment, self-PIN-reset).
- Reject freeze, suspend, or PIN-reset where `targetUser.role === 'ADMIN'` with `403 ADMIN_TARGET_FORBIDDEN`.

#### `GET /admin/users`
- **Query Params**: `page`, `limit`, `search` (matches email, fullName, or `wallet.id`), `userStatus` (`ACTIVE|SUSPENDED`), `walletStatus` (`ACTIVE|FROZEN`)
- **Response (`200 OK`)**: Paginated list of `{ id, email, fullName, role, status, hasTransactionPin, pinLockedUntil, createdAt, wallet: { id, balance, currency, status } }`.

#### `GET /admin/users/:userId`
- **Response (`200 OK`)**: Target `{ user, wallet }` summary (including `hasTransactionPin`, `pinLockedUntil`, `status`, `balance`).

#### `GET /admin/wallets/:walletId/transactions`
- **Query Params**: Standard `page`, `limit`, `type?`, `from?`, `to?`, `search?`
- **Response (`200 OK`)**: Standard pagination envelope of target wallet's `WalletTransaction` entries (same item shape as `GET /wallet/transactions`).

#### `GET /admin/wallets/:walletId/payments`
- **Query Params**: Standard `page`, `limit`, `status?`
- **Response (`200 OK`)**: Standard pagination envelope of target wallet's SePay `Payment` orders.

#### `GET /admin/users/:userId/audit-logs`
- **Query Params**: Standard `page`, `limit`
- **Response (`200 OK`)**: Paginated `AdminAuditLog` records targeting this user or their wallet (`id`, `adminUser: { id, fullName, email }`, `action`, `targetType`, `targetId`, `reason`, `metadata`, `createdAt`).

#### `PATCH /admin/wallets/:walletId/status`
- **Request Body**: `{ "status": "FROZEN", "reason": "Suspected unauthorized transfer activity" }` (`reason`: `10..250` chars)
- **Guards**: `ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`. Writes `AdminAuditLog` in same transaction.
- **Response (`200 OK`)**: `{ "wallet": { "id": "<uuid>", "status": "FROZEN", "balance": "1250000", "updatedAt": "..." } }`

#### `PATCH /admin/users/:userId/status`
- **Request Body**: `{ "status": "SUSPENDED", "reason": "Account compromise reported by user" }` (`reason`: `10..250` chars)
- **Guards**: `ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`. Writes `AdminAuditLog` in same transaction.
- **Response (`200 OK`)**: `{ "user": { "id": "<uuid>", "status": "SUSPENDED", "updatedAt": "..." } }`

#### `POST /admin/users/:userId/reset-pin` (`ADR-011`)
- **Request Body**: `{ "reason": "User requested PIN unlock via support ticket #512" }` (`reason`: `10..250` chars)
- **Guards**: `ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`. Clears `transactionPinHash = null`, `pinFailedAttempts = 0`, `pinLockedUntil = null`, and writes `AdminAuditLog(action = "USER_PIN_RESET")` in the same DB transaction.
- **Response (`200 OK`)**: `{ "user": { "id": "<uuid>", "hasTransactionPin": false, "pinLockedUntil": null } }`

#### `POST /admin/wallets/:walletId/adjustments`
- **Request Body**:
  ```json
  {
    "type": "REFUND",
    "direction": "CREDIT",
    "amount": "100000",
    "referenceType": "PAYMENT",
    "referenceId": "<payment-or-ticket-id>",
    "description": "Refund for duplicate settlement ticket #402",
    "idempotencyKey": "550e8400-e29b-41d4-a716-446655440000"
  }
  ```
- **Rules**:
  - Guard: `ADMIN_SELF_ACTION_FORBIDDEN` (admin cannot adjust own wallet).
  - `type`: `REFUND | ADJUSTMENT`. When `type === REFUND`, `direction` MUST be `CREDIT` (`400` otherwise).
  - `amount`: positive integer VND string (`> 0`), stored strictly positive in `WalletTransaction.amount` (`ADR-010`).
  - `description`: mandatory `10..250` chars.
  - Inside `prisma.$transaction` with row lock on target `Wallet`: deduplicate by `WalletTransaction.idempotencyKey` (replay with same payload returns `200`; mismatched payload returns `409 IDEMPOTENCY_KEY_CONFLICT`), enforce `balanceAfter >= 0` on `DEBIT` (`422 INSUFFICIENT_BALANCE`), update `Wallet.balance`, insert immutable `WalletTransaction`, and insert `AdminAuditLog`.
- **Response (`201 Created`)**: `{ "wallet": { "id": "...", "balance": "..." }, "transaction": { ...WalletTransaction } }`

---

## 3. Proposed Prisma Schema Delta (`[NEW-BE-PROPOSED]`)

Current [prisma/schema.prisma](../../prisma/schema.prisma) already covers 100% of core `User`, `Wallet`, `Payment`, `WalletTransaction`, `Transfer`, and `ProcessedWebhook`. The following minimal additions are proposed for BE confirmation:

```prisma
// 1. Add to model User (for optional 6-digit Transaction PIN — ADR-003, ADR-011)
model User {
  // ...existing fields...
  transactionPinHash String?
  pinFailedAttempts  Int       @default(0)
  pinLockedUntil     DateTime?
}

// 2. Add to model Transfer (for optional P2P memo symmetry — ADR-006)
model Transfer {
  // ...existing fields...
  note String?
}

// 3. Add to model WalletTransaction (for Admin adjustment idempotency without colliding on multi-adjustment tickets — ADR-010)
model WalletTransaction {
  // ...existing fields...
  idempotencyKey String? @unique
  // Note for BE: keep @@unique([walletId, type, referenceType, referenceId]) for TOP_UP/TRANSFER_IN/TRANSFER_OUT
  // OR replace with a partial unique index WHERE type IN ('TOP_UP','TRANSFER_IN','TRANSFER_OUT') so multiple
  // admin REFUND/ADJUSTMENT postings citing the same SUPPORT_TICKET referenceId do not collide.
}

// 4. Add model AdminAuditLog (for ADR-005, ADR-011, NFR-OPS-02 & SCR-10 Audit History tab)
model AdminAuditLog {
  id           String   @id @default(uuid())
  adminUserId  String
  action       String   // WALLET_FREEZE | WALLET_UNFREEZE | USER_SUSPEND | USER_REACTIVATE | USER_PIN_RESET | MANUAL_REFUND | MANUAL_ADJUSTMENT
  targetType   String   // USER | WALLET
  targetId     String
  reason       String
  metadata     Json?
  createdAt    DateTime @default(now())

  @@index([targetType, targetId, createdAt])
}
```

---

## 4. Proposed Resolutions for Phase 1 Open BE Items (`[PROPOSED — CONFIRM WITH BE]`)

| # | Open Item from SRS | Proposed Default for BE Handoff |
| :--- | :--- | :--- |
| 1 | **Daily limit reset window** | Calendar day in `Asia/Ho_Chi_Minh` (`UTC+7`, 00:00–23:59:59) matching VND/SePay locale; returned explicitly as `limits.dailyResetTimezone`. |
| 2 | **SePay webhook arriving on `FROZEN` wallet** | **Credit `TOP_UP` ledger entry while keeping `Wallet.status = FROZEN`** so settled external bank funds are never silently dropped, while outgoing/new activity stays locked. |
| 3 | **Admin audit reason storage** | Persist in `AdminAuditLog` table (proposed above) so freeze/suspend actions are queryable for P2S & audit verification. |
| 4 | **Max concurrent `PENDING` top-up orders** | Cap at `3` active unexpired `PENDING` orders per wallet (`409 CONCURRENT_PENDING_LIMIT`) to prevent VA abuse while allowing a user to retry if they mistyped an amount before cancelling. |
| 5 | **Transaction PIN submission** | Inline `transactionPin` field in `POST /transfers` body (verified over HTTPS/TLS in prod; keeps FE flow single-round-trip and avoids stateful temp PIN tokens). |
