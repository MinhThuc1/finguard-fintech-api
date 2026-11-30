# FinGuard — Actors & Access Control Matrix

> **Parent**: [SRS Index](./README.md) | **Related**: [Overview](./Overview.md) · [Glossary](./Glossary.md) · [UseCases](./UseCases.md)

---

## 1. Actor Definitions

| Actor ID | Actor Name | Type | Authentication / Trust Boundary | Primary Goals |
| :--- | :--- | :--- | :--- | :--- |
| **ACT-01** | **Guest (Unauthenticated Visitor)** | Human | None (Public routes only) | Register a new FinGuard account + VND wallet, or sign in to an existing account. |
| **ACT-02** | **Standard User (`USER`)** | Human | Valid Bearer JWT (`role = USER`, `status = ACTIVE`) | Check VND balance, top up via SePay VA/VietQR, send/receive P2P transfers (by email or FinGuard QR), inspect ledger & receipts, manage optional Transaction PIN and session. |
| **ACT-03** | **Administrator (`ADMIN`)** | Human | Valid Bearer JWT (`role = ADMIN`, `status = ACTIVE`) | Access the Minimal Admin Web Console to look up users/wallets, freeze/unfreeze wallets, suspend/reactivate user accounts, post audited `ADJUSTMENT`/`REFUND` entries, and inspect target wallet ledgers. |
| **ACT-04** | **SePay Payment Gateway** | External System | Inbound webhook signed/authenticated with `SEPAY_WEBHOOK_SECRET` (HMAC/token verified by `src/sepay`) | Provision Virtual Account / VietQR top-up instructions on outbound API call and deliver asynchronous payment settlement webhooks to FinGuard. Never interacts with the frontend directly. |
| **ACT-05** | **P2S Security Test Harness** | Automated System | Non-production `test-support` API + standard public/user/admin HTTP APIs | Reset/seed deterministic test state (non-prod only) and exercise authentication, RBAC/IDOR, idempotency, race-condition, and business-logic invariants against the live app. |

---

## 2. Capability & RBAC Matrix

Legend: **Allow** = permitted (subject to ownership & wallet state) | **Deny (401)** = unauthenticated rejected | **Deny (403)** = authenticated but forbidden by role or state | **N/A** = not applicable.

| Capability / Area | ACT-01 Guest | ACT-02 `USER` (`ACTIVE` Wallet) | ACT-02 `USER` (`FROZEN` Wallet) | ACT-03 `ADMIN` | ACT-04 SePay |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Register / Login (`/auth/register`, `/auth/login`) | Allow | Allow | Allow | Allow | N/A |
| View own profile & wallet summary (`/auth/me`, `/wallet`) | Deny (401) | Allow | Allow (read-only banner) | Allow | N/A |
| Initiate SePay Top-Up (`POST /payments/top-up`) | Deny (401) | Allow | **Deny (403)** | Allow (own wallet) | N/A |
| Poll / view / cancel own Top-Up order | Deny (401) | Allow (owner only) | View/Cancel existing only | Allow (owner only) | N/A |
| Lookup P2P recipient (`email` / `walletId`) | Deny (401) | Allow (rate-limited) | Allow (read-only) | Allow | N/A |
| Execute P2P Transfer (`POST /transfers`) | Deny (401) | Allow (own active wallet → active receiver) | **Deny (403)** | Allow (own active wallet) | N/A |
| Generate own Receive QR / open Scan-to-Pay | Deny (401) | Allow | View own QR blocked/warned for receiving | Allow | N/A |
| View own Ledger (`WalletTransaction`) & Receipts | Deny (401) | Allow (owner only) | Allow (owner only) | Allow (owner only) | N/A |
| Configure optional 6-digit Transaction PIN | Deny (401) | Allow | Allow | Allow | N/A |
| Access Admin Console (`/admin/*`) | Deny (401) | **Deny (403)** | **Deny (403)** | **Allow** | N/A |
| Freeze / Unfreeze target Wallet | Deny (401) | **Deny (403)** | **Deny (403)** | **Allow** | N/A |
| Suspend / Reactivate target User | Deny (401) | **Deny (403)** | **Deny (403)** | **Allow** (cannot self-suspend) | N/A |
| Post manual `REFUND` / `ADJUSTMENT` | Deny (401) | **Deny (403)** | **Deny (403)** | **Allow** (with audit reason) | N/A |
| Deliver SePay settlement webhook | N/A | Deny (401/403) | Deny (401/403) | Deny (401/403) | **Allow** (HMAC verified) |

---

## 3. Account & Wallet State Interaction Matrix

Because `User.status` and `Wallet.status` are independent columns in `prisma/schema.prisma`, the system enforces the following deterministic matrix:

| `User.status` | `Wallet.status` | Login & Session | Read Balance & Ledger | Initiate Top-Up | Send P2P Transfer | Receive P2P Transfer | Admin `REFUND`/`ADJUSTMENT` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`ACTIVE`** | **`ACTIVE`** | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed |
| **`ACTIVE`** | **`FROZEN`** | Allowed | Allowed (prominent Frozen Wallet alert banner) | **Blocked (403)** | **Blocked (403)** | **Blocked (403)** (sender sees recipient unavailable error) | Allowed for `ADMIN` reconciliation/refund (logged in ledger) |
| **`SUSPENDED`** | **`ACTIVE`** | **Blocked (401)** (existing JWT rejected on next call) | **Blocked (401)** | **Blocked (401)** | **Blocked (401)** | **Blocked (403)** (cannot transfer to suspended user) | Allowed for `ADMIN` reconciliation/refund |
| **`SUSPENDED`** | **`FROZEN`** | **Blocked (401)** | **Blocked (401)** | **Blocked (401)** | **Blocked (401)** | **Blocked (403)** | Allowed for `ADMIN` reconciliation/refund |

> **Note on Concurrent SePay Webhook vs. Frozen Wallet**: If a `PENDING` SePay top-up was already paid by the user at their bank before an admin froze the wallet, the backend MUST NOT silently drop settled bank funds — SePay webhook reconciliation policy (crediting the `TOP_UP` while keeping wallet `FROZEN`, or flagging for admin review) must be finalized explicitly in Phase 2 (`ApiContracts.md`).
