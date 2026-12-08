# FinGuard — SePay Sandbox & Backend Completion Plan

> **Document ID:** `FG-PLAN-SEPAY-BE`
> **Branch:** `feat/auth-integration`
> **Reference Docs:** [SePay Developer Docs](https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu) · [ApiContracts.md](../basic-design/ApiContracts.md) · [MASTER_PLAN_v1.md](./MASTER_PLAN_v1.md) · [ADRs.md](../SRS/ADRs.md)
> **Scope:** Backend (`src/sepay/`, `src/payments/`, `src/wallet/`, `src/admin/`, `src/test-support/`, `prisma/schema.prisma`, `scripts/`)

---

## 1. Current State vs. SePay Sandbox Docs

| Capability | Current Implementation (`feat/auth-integration`) | Gap / Optimization Target |
| :--- | :--- | :--- |
| **SePay API v2 (`static_qr` & `order_va`)** | `SepayService.createTopUpOrder()` supports `static_qr` (`qr.sepay.vn`) and `order_va` (`VCB`, `STB`, `BIDV`, `VIETINBANK`, `SHINHAN`) | No upstream VA cancellation on `cancelPayment`/`EXPIRED`; no `429` (`x-sepay-userapi-retry-after`) backoff; no automated sandbox config check (`sepay:doctor`) |
| **Webhooks & Retries** | `POST /webhooks/sepay` verifies `HMAC-SHA256` (hex) or `Apikey` in constant time; `ProcessedWebhook` prevents double-crediting | Missing API v2 reconciliation (`POST /payments/:id/sync`) if a webhook is missed; shared sandbox noise (`404`/`400`) triggers SePay's 7-attempt (~33m) Fibonacci retry storm |
| **Payment Snapshot Data** | `Payment` stores `orderCode`, `providerOrderId`, `vaNumber`, `qrCodeUrl`, `amount`, `status`, `expiresAt` | `bankName` and `accountName` are read dynamically from `.env` in `PaymentsService.formatPayment()`, causing historical orders to change bank label when `.env` changes |
| **Local Dev & CLI** | Manual `.env` setup + `ngrok` tunnel + `POST /test-support/webhooks/sepay/simulate` | No `sepay:doctor` CLI script or documented `sepay webhook listen` / `sepay sandbox simulate` scripts |
| **Payment Gateway (`pgapi-sandbox`)** | Not implemented | Add adapter strategy for NAPAS QR (`VietQRPay`) and international cards (`Visa/Mastercard/JCB`) via `SEPAY_PAYMENT_MODE=payment_gateway` |
| **Refunds API v2** | `AdminService.createWalletAdjustment` supports manual `REFUND` ledger entries | Optionally connect `POST /v2/refunds` for supported `order_va` banks (e.g. VietinBank) from Admin |
| **Database Migrations** | Uses `prisma db push` (`prisma/schema.prisma` only) | Switch to versioned `prisma/migrations/` (`0001_init` + `0002_sepay_snapshot_and_v1`) for safe deployment (`ADR-016`) |

---

## 2. Backend Execution Roadmap (3 Phases)

### Phase 1 — Sandbox DX, Payment Snapshot & Migrations *(Priority: High)*

#### 1.1. Automated Sandbox Config Check (`scripts/sepay-doctor.cjs`)
- **Goal:** Eliminate manual Postman checks when configuring `SEPAY_API_TOKEN`, `SEPAY_BANK_ACCOUNT_ID`, `SEPAY_TERMINAL_ID`, and `SEPAY_WEBHOOK_SECRET`.
- **Implementation:**
  - Add `npm run sepay:doctor` in `package.json`.
  - Validate required `.env` variables according to `SEPAY_PAYMENT_MODE` (`static_qr` vs `order_va`).
  - Call `GET ${SEPAY_BASE_URL}/bank-accounts` to verify `SEPAY_API_TOKEN` and locate the matching bank account UUID.
  - For `order_va`: inspect `account_type` (warn if Vietcombank is `personal` instead of `enterprise`/`household`), and call `/terminals` to verify `SEPAY_TERMINAL_ID` is a raw terminal code rather than a UUID.
  - Call `GET ${SEPAY_BASE_URL}/webhooks` (if supported by token scope) to verify active webhook URL and mask all secrets in console output.

#### 1.2. Persist `bankName` & `accountName` Snapshot on `Payment`
- **Goal:** Keep historical top-up receipts accurate even if `.env` bank settings change between `static_qr` and `order_va` banks.
- **Prisma Delta (`prisma/schema.prisma`):**
  ```prisma
  model Payment {
    // ... existing fields ...
    bankName    String?
    accountName String?
  }
  ```
- **Backend Update (`src/payments/payments.service.ts`):**
  - Save `bankName: provisioned.bankName` and `accountName: provisioned.accountName` during `createTopUp()`.
  - In `formatPayment()`, prefer `payment.bankName ?? metadata.bankName` and `payment.accountName ?? metadata.accountName`.

#### 1.3. Switch to Versioned Prisma Migrations (`ADR-016`)
- **Tasks:**
  - Create baseline migration `0001_init_finguard_core` + `0002_v1_admin_audit_payment_snapshot` (covering `AdminAuditLog`, `WalletTransaction.idempotencyKey`, `Transfer.note`, `Payment.bankName`, `Payment.accountName`).
  - Use `npx prisma migrate deploy` in container startup / deploy scripts.

#### 1.4. SePay CLI Local Dev Integration
- **Tasks:**
  - Document and optionally add npm helper scripts for SePay CLI local forwarding without `ngrok` URL churn:
    ```bash
    sepay webhook listen --forward http://localhost:3001/webhooks/sepay
    sepay sandbox simulate payment_in --bank-account <ID> --amount 50000 --code FG...
    ```
  - Keep `POST /test-support/webhooks/sepay/simulate` (`src/test-support/`) as the deterministic non-prod fallback for P2S and CI runs.

---

### Phase 2 — SePay API v2 Resilience, Cancellation & Reconciliation *(Priority: High)*

#### 2.1. Cancel Upstream Order VA on `cancelPayment` / Expiry
- **File:** `src/sepay/sepay.service.ts`, `src/payments/payments.service.ts`
- **Implementation:**
  - Add `SepayService.cancelTopUpOrder({ providerOrderId, bankAccountId })` when `SEPAY_PAYMENT_MODE === 'order_va'` and `providerOrderId` does not start with `static_`.
  - In `PaymentsService.cancelPayment()`, after locking and transitioning the DB `Payment` row to `CANCELLED`, invoke `cancelTopUpOrder()` best-effort (log warning if SePay reports already expired/closed rather than rolling back a valid user cancellation).

#### 2.2. Rate-Limit (`429`) Backoff & API v2 Reconciliation (`POST /payments/:id/sync`)
- **Files:** `src/sepay/sepay.service.ts`, `src/payments/payments.service.ts`, `src/payments/payments.controller.ts`
- **Implementation:**
  - Add a shared SePay HTTP helper in `SepayService` that respects SePay API v2 limits (`2–3 req/s`), detects HTTP `429`, reads `x-sepay-userapi-retry-after`, and performs bounded backoff retry before throwing `502 SEPAY_UPSTREAM_ERROR`.
  - Add `SepayService.fetchTransactionsByOrderCode(orderCode)` calling SePay API v2 transaction lookup.
  - Expose `POST /payments/:id/sync` (`JwtAuthGuard`, owner-scoped) in `PaymentsController`:
    - If payment is `CREATED` or `PENDING`, query SePay API v2 for matching `orderCode` + `amount`.
    - If found, normalize and pass through `PaymentsService.processSepayWebhookPayload()` so settlement is atomic and idempotent (`ProcessedWebhook` dedup guarantees a late webhook will never double-credit).

#### 2.3. Webhook Signature & Shared-Sandbox Noise Handling
- **Files:** `src/sepay/sepay.service.ts`, `src/payments/payments.service.ts`
- **Implementation:**
  - Support both **Hex** and **Base64** `HMAC-SHA256` digests in `SepayService.verifyWebhookAuth()`.
  - Handle non-FinGuard transactions on a shared sandbox bank account cleanly (e.g., if `orderCode` does not match the `FG...` prefix and strict test mode is not requested, log and acknowledge `200 OK { status: 'ignored_unmatched_reference' }` to avoid SePay's 7-attempt Fibonacci retry loop, while preserving strict `400`/`404`/`409` semantics for malformed or mismatched `FG...` orders and existing tests).

---

### Phase 3 — SePay Ecosystem Extensions *(Priority: Medium / Post-Core)*

#### 3.1. SePay Payment Gateway Adapter (`SEPAY_PAYMENT_MODE=payment_gateway`)
- **Goal:** Support **NAPAS QR (`VietQRPay`)** and **Visa/Mastercard/JCB** via `pgapi-sandbox.sepay.vn` / `pay-sandbox.sepay.vn`.
- **Implementation:**
  - Refactor `SepayService` around a clean provider strategy (`static_qr` | `order_va` | `payment_gateway`).
  - Authenticate with `SEPAY_PG_MERCHANT_ID` and `SEPAY_PG_SECRET_KEY` (Basic Auth).
  - Return `checkoutUrl` on `POST /payments/top-up` and process IPN callbacks strictly server-side (never trusting `return_url` query parameters alone to credit `Wallet.balance`).

#### 3.2. SePay Refunds API v2 Hook for Admin (`POST /v2/refunds`)
- **Goal:** Optionally trigger upstream SePay sandbox refunds when an Admin posts a `REFUND` via `POST /admin/wallets/:walletId/adjustments` referencing a `PAID` SePay `Payment` on a supported bank.

---

## 3. Verification & Regression Checklist

After each phase, verify:
1. **Build & Typecheck:** `npm run build` and `npx prisma generate` pass with zero errors.
2. **Automated Tests:**
   - `npm run test:smoke` (`GET /health -> 200`)
   - `npm run test:unit` (`test/wallet-payments.unit.cjs` + `test/admin-test-support.unit.cjs` + new unit tests for `cancelTopUpOrder`, `429` retry-after, `Base64` HMAC, and `reconcilePayment`)
   - `npm run test:auth` & `npm run test:wallet-payments` (with PostgreSQL running on `5433`)
3. **OpenAPI Contract:** Check `GET /api-json` so P2S (`Hùng`) continues to receive accurate schemas for any new endpoint (`POST /payments/:id/sync`, `Payment.bankName`/`accountName`).
