# FinGuard — Domain Glossary

> **Parent**: [SRS Index](./README.md) | **Related**: [Overview](./Overview.md) · [ADRs](./ADRs.md) · [prisma/schema.prisma](../../prisma/schema.prisma)

This glossary establishes the ubiquitous language shared across SRS, Basic Design, Frontend, and Backend teams. Every core term is grounded in the existing Prisma data model or explicitly marked as a proposed extension.

---

## 1. Core Domain Entities

| Term | Schema / Origin | Definition |
| :--- | :--- | :--- |
| **User** | `model User` (`[EXISTS-BE]`) | Registered FinGuard identity authenticated by unique lowercase `email` and bcrypt-hashed `passwordHash`. Carries `fullName`, `role` (`USER` \| `ADMIN`), and `status` (`ACTIVE` \| `SUSPENDED`). |
| **Wallet** | `model Wallet` (`[EXISTS-BE]` creation, `[SCHEMA-READY]` ops) | A user's sole VND stored-value account (`userId` is `@unique`), created atomically inside the registration DB transaction with `balance = 0`, `currency = "VND"`, and `status = ACTIVE`. |
| **Payment (Top-Up Order)** | `model Payment` (`[SCHEMA-READY]`) | An external cash-in order initiated by a user to fund their Wallet via SePay (Virtual Account / VietQR). Tracks `orderCode`, `idempotencyKey`, `amount`, `vaNumber`, `qrCodeUrl`, `expiresAt`, `paidAt`, and lifecycle `status`. A `Payment` only affects wallet balance once it transitions to `PAID` and writes a `TOP_UP` ledger entry. |
| **Transfer (P2P Transfer)** | `model Transfer` (`[SCHEMA-READY]`) | An internal wallet-to-wallet VND movement from `senderWalletId` to `receiverWalletId` guarded by a unique `idempotencyKey`. Executes atomically: debits sender, credits receiver, and appends paired `TRANSFER_OUT` and `TRANSFER_IN` `WalletTransaction` rows in one DB transaction. |
| **WalletTransaction (Ledger Entry)** | `model WalletTransaction` (`[SCHEMA-READY]`) | An **immutable**, append-only accounting record of every balance mutation on a Wallet. Stores `type`, `amount`, `balanceBefore`, `balanceAfter`, `referenceType`, `referenceId`, `description`, and `createdAt`. Protected by a composite uniqueness constraint `@@unique([walletId, type, referenceType, referenceId])` to prevent duplicate postings. |
| **ProcessedWebhook** | `model ProcessedWebhook` (`[SCHEMA-READY]`) | Backend deduplication log of inbound external payment callbacks keyed by `@@unique([provider, providerEventId])`. Ensures SePay webhook retries are strictly idempotent and never double-credit a wallet. |
| **Transaction PIN** | `[NEW-BE-PROPOSED]` | An optional user-configured 6-digit numeric secret (bcrypt-hashed server-side, never stored in plaintext or client state) used as a step-up confirmation factor on P2P transfers and security changes. |

---

## 2. Domain Enums & State Values

### `UserRole` (`prisma/schema.prisma`)
- **`USER`**: Standard wallet holder with access to their own wallet, top-ups, P2P transfers, QR suite, ledger, and security settings.
- **`ADMIN`**: Privileged operator with access to the Minimal Admin Web Console (user/wallet status controls and manual `ADJUSTMENT`/`REFUND` postings), in addition to standard user endpoints if needed.

### `UserStatus` (`prisma/schema.prisma`)
- **`ACTIVE`**: Account may authenticate and use FinGuard according to its `UserRole` and `WalletStatus`.
- **`SUSPENDED`**: Account is blocked from logging in (`POST /auth/login` returns `401`) and existing tokens are invalidated on `GET /auth/me` or any authenticated endpoint (`401` — *"Session is no longer valid"*).

### `WalletStatus` (`prisma/schema.prisma`)
- **`ACTIVE`**: Wallet can receive top-ups, initiate P2P transfers, receive P2P transfers, and accept adjustments/refunds.
- **`FROZEN`**: Wallet is placed in read-only protective lock. The user may still sign in, view balance, inspect history/receipts, and view security settings, **but** cannot initiate new top-ups, send P2P transfers, or receive P2P transfers until unfrozen by an `ADMIN`. *(Admin `REFUND`/`ADJUSTMENT` policy on frozen wallets is specified in `FR-ADM-05` and `FR-ADM-06`.)*

### `PaymentStatus` (`prisma/schema.prisma`)
- **`CREATED`**: Top-up order persisted locally before or while awaiting SePay VA/QR provisioning.
- **`PENDING`**: SePay VA/VietQR instructions issued and awaiting bank transfer before `expiresAt`.
- **`PAID`**: SePay webhook confirmed funds; Wallet credited and `TOP_UP` `WalletTransaction` created atomically. Terminal state.
- **`FAILED`**: Provider provisioning or payment settlement failed. Terminal state.
- **`CANCELLED`**: User explicitly cancelled an unpaid `CREATED`/`PENDING` top-up order before settlement. Terminal state.
- **`EXPIRED`**: Current time passed `expiresAt` without settlement. Terminal state.

### `TransferStatus` (`prisma/schema.prisma`)
- **`PENDING`**: Transfer record created and awaiting/executing atomic settlement (transient in synchronous DB transactions, or visible if async processing is used).
- **`COMPLETED`**: Sender debited, receiver credited, both ledger entries written, `completedAt` set. Terminal state.
- **`FAILED`**: Transfer rejected/rolled back (e.g., insufficient balance, limit exceeded, frozen wallet) with `failureReason` recorded. Terminal state.

### `WalletTransactionType` (`prisma/schema.prisma`)
- **`TOP_UP`**: Credit (`+`) from a `PAID` SePay `Payment`.
- **`TRANSFER_IN`**: Credit (`+`) received by `receiverWalletId` from a `COMPLETED` P2P `Transfer`.
- **`TRANSFER_OUT`**: Debit (`-`) sent by `senderWalletId` in a `COMPLETED` P2P `Transfer`.
- **`REFUND`**: Credit (`+`) issued by an `ADMIN` referencing an original transaction/payment/transfer.
- **`ADJUSTMENT`**: Signed credit or debit correction issued by an `ADMIN` for reconciliation/support (UI displays sign clearly via `balanceAfter - balanceBefore`).

---

## 3. FinGuard-Specific Concepts & Distinctions

| Concept | Clarification |
| :--- | :--- |
| **SePay VietQR vs. FinGuard P2P QR** | **SePay VietQR** (`Payment.qrCodeUrl`) is an *external banking QR* scanned by the user's Vietnamese banking app to fund their FinGuard wallet. **FinGuard P2P QR** is an *in-app payload* (`finguard://pay?v=1&walletId=<uuid>[&amount=<int>][&note=<text>]`) generated on the My QR screen (encoding only `walletId` to prevent dual-identifier spoofing) and scanned inside FinGuard's Scan-to-Pay screen to pre-fill a P2P transfer after server lookup. They are **never interchangeable**; Scan-to-Pay rejects non-FinGuard QR payloads with a clear message. |
| **Ledger History vs. Top-Up Orders** | **Ledger History** (`WalletTransaction`) shows only balance-affecting posted entries (`PAID` top-ups, `COMPLETED` transfers, `REFUND`, `ADJUSTMENT`). Unpaid/abandoned top-ups (`PENDING`, `EXPIRED`, `CANCELLED`, `FAILED`) do **not** exist in `WalletTransaction` and are therefore surfaced in a dedicated **Top-Up Orders** tab/view backed by `Payment`. |
| **VND `BigInt` String Serialization** | Because PostgreSQL `BIGINT` can exceed IEEE-754 safe integer precision and floating-point causes rounding bugs, FinGuard stores VND as `BigInt` (`1 VND` = `1` unit, zero decimal places) and serializes all monetary fields in JSON as base-10 strings (e.g., `"250000"`). UI displays formatted integer VND (e.g., `250,000 VND`) using exact string/BigInt formatting. |
| **Idempotency Key** | A client-generated UUID v4 sent on every money-moving write request (`POST /payments/top-up`, `POST /transfers`, `POST /admin/wallets/:id/adjustments`, etc.) via `Idempotency-Key` header (or request body field, finalized in Phase 2). Retrying with the same key and same payload returns the original result instead of executing a duplicate transaction. |
| **Order Code (`orderCode`)** | Unique human-readable SePay transfer reference (e.g., `FG20261130XXXXXX`) that the user includes (or SePay embeds via VA/QR) in their bank transfer description so SePay matches the deposit to the `Payment` record. |
| **P2S (Pentest / Security Test Harness)** | Automated security evaluation framework targeting FinGuard to verify authentication, authorization/IDOR, race-condition/double-spend resilience, input validation, and business-logic integrity. Uses `test-support` only in non-production environments. |
| **Test Support Harness (`src/test-support`)** | Non-production backend module exposing deterministic `POST /test-support/reset`, `POST /test-support/seed`, and `POST /test-support/webhooks/sepay/simulate` endpoints for P2S replay and automated E2E suites. Hard-gated by `APP_ENV !== 'production'`, `ENABLE_TEST_SUPPORT=true`, and `X-Test-Support-Key` (`ADR-017`). |
| **Canonical Seed Personas** | The 5 deterministic sandbox test accounts provisioned by `POST /test-support/seed`: **User A** (Active, `5,000,000 VND`), **User B** (Active, `1,000,000 VND`), **User C** (Frozen wallet, `2,000,000 VND`), **User D** (Suspended account, `500,000 VND`), and **Admin** (`ADMIN` role, `0 VND`). |
| **SePay Webhook Simulator** | Sandbox-only `test-support` endpoint (`POST /test-support/webhooks/sepay/simulate`) that dispatches deterministic `PAID` or `FAILED` settlement events through the real `SePayService` pipeline (preserving `ProcessedWebhook` deduplication and atomic ledger updates) without requiring a live bank app on every automated run. |
| **System & Guard Screens (`SCR-SYS-*`)** | Non-feature lifecycle and protective UI states required for complete production coverage: Boot Splash (`SCR-SYS-01`), 404 Not Found (`SCR-SYS-02`), 403 Access Denied (`SCR-SYS-03`), 500 Error Boundary & API Offline (`SCR-SYS-04`), Frozen Wallet Lock (`SCR-SYS-05`), and Session Expiry Warning / Forced Logout (`SCR-SYS-06`). |
| **Release Tiers (`v1.0` / `v1.1` / `v2.0`)** | Living roadmap tags in [MASTER_PLAN_v1.md](../plans/MASTER_PLAN_v1.md): **`v1.0`** = Contest Baseline (Core Wallet + Minimal Admin + System Screens + P2S Harness + Deployment); **`v1.1`** = Security Hardening (6-digit PIN, Password Change/Reset, Profile Edit, HttpOnly Cookies); **`v2.0`** = Extended Fintech Flows (User Disputes/Refunds, Notifications, Cash-Out). |
