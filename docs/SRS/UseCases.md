# FinGuard — Use Cases

> **Parent**: [SRS Index](./README.md) | **Related**: [Actors](./Actors.md) · [FunctionalRequirements](./FunctionalRequirements.md) · [Glossary](./Glossary.md)

Each use case defines the actor, preconditions, primary MoMo-style flow, alternate paths, and failure/recovery conditions.

---

## Use Case Index

| ID | Use Case | Primary Actor |
| :--- | :--- | :--- |
| **UC-01** | Register Account & Provision VND Wallet | ACT-01 Guest |
| **UC-02** | Sign In & Restore Protected Session | ACT-01 Guest / ACT-02 User / ACT-03 Admin |
| **UC-03** | Sign Out & Handle Session Expiry / Suspension | ACT-02 User / ACT-03 Admin |
| **UC-04** | View Wallet Home Dashboard & Quick Actions | ACT-02 User |
| **UC-05** | Top Up Wallet via SePay VA / VietQR | ACT-02 User (+ ACT-04 SePay) |
| **UC-06** | Track, Refresh, Resume, or Cancel Pending Top-Up | ACT-02 User (+ ACT-04 SePay) |
| **UC-07** | Send P2P Transfer by Email | ACT-02 User |
| **UC-08** | Generate & Share Personal Receive QR (My QR) | ACT-02 User |
| **UC-09** | Scan-to-Pay P2P Transfer (Camera / Upload / Manual) | ACT-02 User |
| **UC-10** | Browse Ledger History, Top-Up Orders & View Receipts | ACT-02 User |
| **UC-11** | Configure Optional 6-Digit Transaction PIN & View Limits | ACT-02 User |
| **UC-12** | Handle Frozen Wallet & Transaction Failure States | ACT-02 User |
| **UC-13** | Admin: Search & Inspect Users, Wallets, and Ledgers | ACT-03 Admin |
| **UC-14** | Admin: Freeze / Unfreeze Wallet | ACT-03 Admin |
| **UC-15** | Admin: Suspend / Reactivate User Account | ACT-03 Admin |
| **UC-16** | Admin: Post Manual Wallet Adjustment or Refund | ACT-03 Admin |

---

## Detailed Use Cases

### UC-01: Register Account & Provision VND Wallet
- **Actor**: ACT-01 Guest
- **Preconditions**: User is unauthenticated.
- **Main Flow**:
  1. Guest switches to **Create Account** mode on the Auth screen.
  2. Guest enters Full Name (2–80 chars), Email (valid format, max 254 chars), and Password (8–72 chars with uppercase, lowercase, number, and special character).
  3. Frontend validates formatting inline and submits `POST /auth/register`.
  4. Backend normalizes email (trimmed lowercase), hashes password with bcrypt (12 rounds), atomically creates `User` (`USER`, `ACTIVE`) and `Wallet` (`balance = 0`, `VND`, `ACTIVE`), and returns a 1h Bearer JWT + user summary.
  5. Frontend stores the session, fetches `/auth/me` to hydrate wallet summary, and redirects to Wallet Home (`UC-04`).
- **Error Flows**:
  - `409 Conflict`: Email already registered → inline error prompting user to sign in instead.
  - `400 Bad Request`: Validation error → field-level guidance without clearing Email or Full Name.

### UC-02: Sign In & Restore Protected Session
- **Actor**: ACT-01 Guest / ACT-02 User / ACT-03 Admin
- **Preconditions**: Account exists in FinGuard.
- **Main Flow**:
  1. User enters Email and Password and submits `POST /auth/login`.
  2. Backend verifies bcrypt hash and `UserStatus === ACTIVE`, returning JWT + user summary.
  3. Frontend hydrates `/auth/me` and routes to Wallet Home (or preserved deep-link target if redirected from an auth guard; `ADMIN` users also see the Admin Console navigation entry).
  4. On subsequent page reloads, frontend automatically verifies any stored token via `GET /auth/me` while rendering a non-flashing session-check loader.
- **Error Flows**:
  - `401 Unauthorized` (bad credentials): Generic message (*"Email or password is incorrect"*) to avoid credential oracle leaks.
  - `401 Unauthorized` (`SUSPENDED`): Clear notice (*"This account is not active"*).

### UC-03: Sign Out & Handle Session Expiry / Suspension
- **Actor**: ACT-02 User / ACT-03 Admin
- **Main Flow**:
  1. User clicks **Sign Out** from Security/Settings or navigation shell.
  2. Frontend clears stored JWT, user state, cached wallet/transaction data, and any active polling timers, then navigates to Sign In.
- **Alternate / Guard Flows**:
  - Any non-auth API response returning `401 Unauthorized` (expired 1h JWT or mid-session `SUSPENDED` status) clears the session immediately, cancels active top-up pollers, and redirects to Sign In with a clear *"Your session expired or is no longer active. Please sign in again."* banner.

### UC-04: View Wallet Home Dashboard & Quick Actions
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated `ACTIVE` user.
- **Main Flow**:
  1. User lands on Wallet Home.
  2. UI displays the **Balance Hero Card** showing exact formatted VND balance (`0 VND` or `2,450,000 VND`), currency badge, wallet status pill (`ACTIVE` or `FROZEN`), and a MoMo-style eye toggle to mask/reveal the balance (`•••••• VND`, persisted locally).
  3. UI displays the **Quick Action Bar**: **Top Up**, **Transfer**, **Scan QR**, and **My QR**.
  4. If the user has an active `PENDING` SePay top-up order, UI surfaces a compact **Pending Top-Up Banner** with countdown and a **Resume Payment** CTA.
  5. UI renders the **Recent Activity** preview (latest 5–10 `WalletTransaction` entries) with a **View all** link to full Transaction History (`UC-10`) and tap-to-open receipt detail.
- **Alternate / Edge Flows**:
  - Empty ledger (new wallet): Clean empty state with a primary **Top Up Wallet** CTA.
  - `FROZEN` wallet: Persistent warning banner explaining read-only mode; **Top Up** and **Transfer** quick actions show disabled/locked state with explanation tooltip/alert.

### UC-05: Top Up Wallet via SePay VA / VietQR
- **Actor**: ACT-02 User (+ ACT-04 SePay)
- **Preconditions**: Authenticated user with `WalletStatus === ACTIVE`.
- **Main Flow**:
  1. User opens **Top Up** from Home.
  2. User selects a quick amount chip (e.g., `50,000`, `100,000`, `200,000`, `500,000`, `1,000,000`, `2,000,000 VND`) or enters a custom integer VND amount within configured limits (default `10,000`–`50,000,000 VND`).
  3. Frontend generates a fresh UUID v4 `idempotencyKey` for the submission attempt and submits `POST /payments/top-up`.
  4. Backend creates a `Payment` (`CREATED` → `PENDING`), requests VA/VietQR details from SePay server-side, and returns `paymentId`, `orderCode`, `amount`, `vaNumber`, `qrCodeUrl`, `expiresAt`, and `status`.
  5. UI transitions to the **Top-Up Checkout / Payment Instructions** screen displaying:
     - Scannable SePay VietQR image (`qrCodeUrl`) + download/save QR button
     - Copyable Virtual Account number (`vaNumber`), exact Amount (`VND`), and Transfer Reference (`orderCode`)
     - Live countdown timer to `expiresAt`
     - Status indicator (*"Waiting for bank transfer…"*)
  6. User completes the bank transfer externally using their Vietnamese banking app.
  7. SePay delivers the signed webhook to FinGuard; backend verifies HMAC, deduplicates via `ProcessedWebhook`, transitions `Payment` to `PAID`, credits `Wallet.balance`, and writes a `TOP_UP` `WalletTransaction` atomically.
  8. On the next poll (`UC-06`), UI detects `PAID`, stops polling, refreshes wallet balance, and displays the **Top-Up Success Receipt**.
- **Error Flows**:
  - Amount below min or above max → inline validation before submission (and server `400` fallback).
  - Wallet is `FROZEN` → `403` error banner; creation blocked.
  - SePay upstream unavailable/timeout → `502`/`504` error with safe retry option (reusing or regenerating idempotency key per response semantics).

### UC-06: Track, Refresh, Resume, or Cancel Pending Top-Up
- **Actor**: ACT-02 User (+ ACT-04 SePay)
- **Preconditions**: A `Payment` exists in `CREATED` or `PENDING` state.
- **Main Flow**:
  1. While the user stays on the Top-Up Checkout screen, frontend polls `GET /payments/:id` every 3–5 seconds (pausing or slowing when tab is hidden).
  2. User may click **Check Status Now** at any time to trigger an immediate status fetch (throttled to prevent spam).
  3. If the user navigates away and returns to Home or Top-Up Orders before `expiresAt`, they can click **Resume Payment** to reopen the exact same VA/VietQR instructions.
  4. User may click **Cancel Order** → confirmation prompt → `POST /payments/:id/cancel` transitions `Payment` to `CANCELLED`, stops polling, and shows a cancelled summary with a **Start New Top-Up** CTA.
- **Alternate / Race Flows**:
  - Countdown reaches `00:00`: Frontend performs one final status check to confirm whether the webhook arrived at the last second; if `EXPIRED`, displays the Expired state with a warning not to transfer to the expired VA/orderCode and a **Create New Top-Up** CTA.
  - User clicks **Cancel Order** at the exact moment SePay settles `PAID`: Backend rejects cancellation (or returns the settled `PAID` state); UI immediately switches to the **Top-Up Success Receipt** so the user sees their credited funds.

### UC-07: Send P2P Transfer by Email
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated user with `WalletStatus === ACTIVE` and `balance > 0`.
- **Main Flow**:
  1. User opens **Transfer** from Home.
  2. **Step 1 — Recipient**: User enters recipient email (or selects from recent transfer recipients derived from own `TRANSFER_OUT` history) and triggers lookup. Backend verifies recipient exists, is not the sender's own wallet, and has an active account/wallet, returning confirmation metadata (`walletId`, `fullName`, `walletStatus`).
  3. **Step 2 — Amount & Memo**: User sees their current available VND balance and remaining daily limit, picks a quick amount chip or types an integer VND amount (default `1,000`–`20,000,000 VND`), and optionally adds a transfer memo (max 140 chars).
  4. **Step 3 — Review & Confirm**: UI presents a clean MoMo-style summary sheet (Recipient Full Name, Recipient Email, Amount, Fee = `0 VND`, Memo, New Estimated Balance).
  5. **Step 4 — Authorization**: If the user has enabled optional Transaction PIN (`UC-11`), UI prompts for the 6-digit PIN before submission; otherwise user clicks **Confirm Transfer**.
  6. Frontend attaches a fresh UUID v4 `idempotencyKey` (bound to this review confirmation so double-clicks or network-retry clicks reuse the exact same key) and calls `POST /transfers`.
  7. Backend executes an atomic DB transaction (locking wallets in deterministic order to avoid deadlocks), checks balance, limits, wallet statuses, and PIN (if enabled), debits sender, credits receiver, records `Transfer` (`COMPLETED`), and inserts `TRANSFER_OUT` + `TRANSFER_IN` `WalletTransaction` rows.
  8. UI refreshes wallet balance and displays the **Transfer Success Receipt** with copyable Transfer ID, timestamp, recipient details, `balanceAfter`, and actions (**Send Another**, **Back to Home**).
- **Error / Edge Flows**:
  - Self-transfer attempt → rejected inline & server-side (`400`).
  - Recipient not found or inactive/frozen → clear message before Review step (`404`/`422`).
  - Insufficient balance → inline balance warning + **Top Up Now** shortcut; server also enforces `422`.
  - Exceeds per-tx or daily limit → clear limit message showing exact remaining daily allowance (`422`).
  - Incorrect Transaction PIN → inline error showing remaining attempts before temporary lockout (`401`/`423`).
  - Network timeout during `POST /transfers`: UI shows an **Uncertain Outcome / Retry Safely** state allowing retry with the **same `idempotencyKey`** or checking Transaction History, preventing accidental double-send.

### UC-08: Generate & Share Personal Receive QR (My QR)
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated user.
- **Main Flow**:
  1. User opens **My QR** from Home quick actions.
  2. UI generates a high-contrast FinGuard P2P QR code encoding `{ v: 1, walletId, email }` (static QR), accompanied by the user's `fullName`, masked/copyable email, and `walletId`.
  3. **Optional Dynamic Request**: User clicks **Set Amount**, enters a requested VND amount and optional memo; the QR updates immediately to include `amount` and `note`, with a clear **Reset Amount** option.
  4. User can **Download QR (PNG)** or **Copy Payment Details / Link** to share via chat.
- **Alternate Flow**:
  - If `WalletStatus === FROZEN`, UI displays a warning that incoming P2P transfers are currently blocked while the wallet is frozen.

### UC-09: Scan-to-Pay P2P Transfer (Camera / Upload / Manual)
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated user with `WalletStatus === ACTIVE`.
- **Main Flow**:
  1. User opens **Scan QR** from Home.
  2. User chooses one of three web-friendly input methods:
     - **Live Camera**: Grants browser camera permission (`getUserMedia`) and scans a FinGuard P2P QR code in real time.
     - **Upload QR Image**: Selects a PNG/JPG/WebP QR image from disk (works on desktop without a camera).
     - **Paste Code / Enter Email**: Pastes a FinGuard QR payload string or switches directly to Email entry.
  3. Frontend parses and validates the FinGuard QR payload format (`finguard://pay?v=1&...`).
  4. Frontend runs the standard recipient lookup (`UC-07`) to verify the recipient's `fullName` and active status from the server (never blindly trusting unverified display text in a QR code).
  5. UI navigates directly into the Transfer flow pre-filled with the verified recipient (and pre-filled `amount` and `note` if present in the QR — editable unless user proceeds directly to Review & Confirm).
- **Error Flows**:
  - Camera permission denied or no camera device → graceful fallback message highlighting **Upload QR Image** and **Enter Email**.
  - Non-FinGuard QR scanned (e.g., random URL or external bank VietQR) → clear error (*"This QR code is not a FinGuard wallet QR. To top up from a bank app, use the Top Up flow."*).
  - Self-QR scanned → clear error (*"You cannot transfer to your own wallet."*).

### UC-10: Browse Ledger History, Top-Up Orders & View Receipts
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated user.
- **Main Flow**:
  1. User navigates to **Activity / History**.
  2. **Tab 1 — Wallet Ledger (`WalletTransaction`)**: Displays chronologically sorted (newest first) immutable entries grouped by date, showing icon, type label (`Top-Up`, `Received`, `Sent`, `Refund`, `Adjustment`), counterparty/description, signed VND amount (`+` gold/green vs. `-` neutral/red), and running `balanceAfter`.
  3. User can filter by transaction type, date range, or search by reference ID / description, and paginate through history.
  4. Clicking any row opens the **Transaction Receipt** view/drawer displaying: Transaction ID, Type, Status, Amount, `balanceBefore`, `balanceAfter`, Timestamp, `referenceType`, `referenceId`, Counterparty info (for transfers), Memo/Description, and a **Copy Receipt Reference** button.
  5. **Tab 2 — Top-Up Orders (`Payment`)**: Displays all SePay top-up attempts across every `PaymentStatus` (`CREATED`, `PENDING`, `PAID`, `FAILED`, `CANCELLED`, `EXPIRED`) with `orderCode`, amount, status badge, timestamps, and a **Resume Payment** CTA on still-active `PENDING` orders.

### UC-11: Configure Optional 6-Digit Transaction PIN & View Limits
- **Actor**: ACT-02 User
- **Preconditions**: Authenticated user.
- **Main Flow**:
  1. User opens **Security & Limits** (Settings).
  2. UI displays Account Details (`fullName`, `email`, `role`), Wallet Details (`walletId`, `currency = VND`, `status`), and current server-configured **Transaction Limits** (Top-Up min/max, P2P min/max, daily outgoing cap, and today's used/remaining transfer volume).
  3. Under **Transaction PIN** (default: Disabled):
     - **Enable PIN**: User enters current account password + new 6-digit PIN + confirm PIN → backend hashes PIN with bcrypt and enables enforcement.
     - **Change PIN**: User enters current PIN + new 6-digit PIN + confirm PIN.
     - **Reset Forgotten PIN**: User enters current account password + new 6-digit PIN + confirm PIN (clears lockout).
     - **Disable PIN**: User enters current account password to disable PIN and clear any active lockout.
- **Error Flows**:
  - Mismatched confirmation or non-6-digit format → inline validation.
  - Wrong password or wrong current PIN → `401` error with lockout counter after repeated failures.

### UC-12: Handle Frozen Wallet & Transaction Failure States
- **Actor**: ACT-02 User
- **Preconditions**: User encounters a `FROZEN` wallet, `SUSPENDED` account, network outage, or failed transfer/payment.
- **Main Flow**:
  1. **Frozen Wallet**: Home, Top-Up, Transfer, and QR screens display a consistent status banner (*"Your wallet is currently frozen. You can view your balance and history, but outgoing and incoming transactions are disabled."*). Attempting restricted actions via direct URL or stale tabs receives a `403` and cleanly updates UI state.
  2. **Suspended Account**: Next API call returns `401`; session is purged and user is returned to Sign In with explanation.
  3. **Failed Transfer / Payment**: Dedicated failure state with human-readable reason (mapped from `failureReason` or error code), clear reassurance that no balance was deducted (verified via refreshed balance), and an explicit **Try Again** or **Back to Home** action.

### UC-13: Admin — Search & Inspect Users, Wallets, and Ledgers
- **Actor**: ACT-03 Admin
- **Preconditions**: Authenticated user with `role === ADMIN`.
- **Main Flow**:
  1. Admin navigates to **Admin Console** (visible only to `ADMIN` role).
  2. Admin searches users by email, full name, or `walletId`, and filters by `UserStatus` (`ACTIVE`/`SUSPENDED`) or `WalletStatus` (`ACTIVE`/`FROZEN`).
  3. Admin opens a **User & Wallet Detail** view showing user profile, wallet balance, status badges, recent `WalletTransaction` ledger entries, and recent `Payment` orders.
- **Security Flow**:
  - Standard `USER` navigating directly to `/admin` sees an **Access Denied (403)** screen and is blocked server-side (`403 Forbidden`) from all `/admin/*` endpoints.

### UC-14: Admin — Freeze / Unfreeze Wallet
- **Actor**: ACT-03 Admin
- **Preconditions**: Admin is viewing a target user's wallet detail (`UC-13`).
- **Main Flow**:
  1. Admin clicks **Freeze Wallet** (on an `ACTIVE` wallet) or **Unfreeze Wallet** (on a `FROZEN` wallet).
  2. UI opens a confirmation modal requiring an audit reason (e.g., *"Suspected fraudulent activity"*).
  3. Backend updates `Wallet.status` atomically and returns the updated wallet summary.
  4. UI refreshes the status badge and confirms the action.

### UC-15: Admin — Suspend / Reactivate User Account
- **Actor**: ACT-03 Admin
- **Preconditions**: Admin is viewing a target user (`targetUser.id !== currentAdmin.id`).
- **Main Flow**:
  1. Admin clicks **Suspend User** (or **Reactivate User**), enters an audit reason, and confirms.
  2. Backend updates `User.status` (`ACTIVE` ↔ `SUSPENDED`); suspending a user immediately invalidates their active JWT on the user's next authenticated API call (since `AuthService.findActiveUser` checks `status === ACTIVE`).
- **Guard Flow**:
  - Admin cannot suspend their own account (`400`/`403` guard).

### UC-16: Admin — Post Manual Wallet Adjustment or Refund
- **Actor**: ACT-03 Admin
- **Preconditions**: Admin is viewing a target user's wallet detail (`UC-13`).
- **Main Flow**:
  1. Admin opens **Post Adjustment / Refund**.
  2. Admin selects entry type (`REFUND` [credit only] or `ADJUSTMENT` [credit or debit]), enters integer VND amount, optional/required `referenceType` & `referenceId` (e.g., original payment/transfer ID), and mandatory audit `description`/reason.
  3. Frontend attaches a UUID v4 `idempotencyKey` and displays a confirmation preview showing target user, signed amount, and projected `balanceAfter`.
  4. Backend atomically verifies non-negative resulting balance (for debit adjustments), updates `Wallet.balance`, and inserts an immutable `WalletTransaction` (`REFUND` or `ADJUSTMENT`) in the same DB transaction.
  5. UI refreshes the target wallet balance and immediately shows the new entry at the top of the target's ledger.
- **Error Flow**:
  - Debit adjustment exceeding current wallet balance → rejected (`422`) because FinGuard wallets cannot hold a negative balance.
