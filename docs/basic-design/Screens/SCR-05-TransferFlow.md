# SCR-05: P2P Wallet Transfer Flow

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md §3.3](../Screenflow.md#33-p2p-transfer-multi-step--idempotent-retry-state-machine-scr-05) | **API**: [ApiContracts.md §2.4](../ApiContracts.md#24-p2p-transfers-module-srctransfers--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-07`, `UC-09`, `UC-12` · `FR-TRF-01`–`10`, `FR-ERR-02` · `ADR-002`, `ADR-003`, `ADR-006`

---

## 1. Route & Access Guards
- **Route**: `/transfer`
- **Optional Navigation State / Web Payment Link Query Params** (from `SCR-07` Scan-to-Pay, `SCR-02` Quick Send, `SCR-08` Send Again, or shareable URL `/transfer?walletId=<uuid>[&amount=<int>][&note=<uri>]` per `ADR-013`): resolves authoritative `{ walletId, fullName, email }` via `GET /transfers/recipient-lookup?walletId=...` and jumps directly to **Step 2 (Amount & Memo)** with any `amount`/`note` pre-filled as **editable** (`ADR-007`), immediately running inline balance and limit validation. When returning from a settled `SCR-04` shortfall top-up draft (`ADR-013`), restores `{ recipient, amount, note }` straight to **Step 3 (Review & Confirm)** with a newly minted `idempotencyKey`.
- **Entry Guards**:
  - `AuthGuard`
  - `ActiveWalletGuard` — if `wallet.status === 'FROZEN'`, render Frozen Wallet Lock View cleanly beneath the `← Home` header (no duplicate Back to Home button).
- **Exit Guard**: While `phase === 'SUBMITTING'`, disable Back and rail/bottom nav clicks to avoid orphaned UI state during commit.

---

## 2. Layout & UI Components (4-Step Guided Flow)

Centered single-column MoMo-style stepper (`max-width: 560px`) with subtle step indicator (`1. Recipient → 2. Amount → 3. Review → 4. Receipt`):

### Step 1 — Select Recipient (`RECIPIENT`)
| Component | Description |
| :--- | :--- |
| **Recipient Email Input + Inline Scan QR Shortcut** | Email/Wallet ID field paired with a single contextual **Scan QR** icon button (`/qr/scan`) right beside the input (no duplicate `Scan QR` button in the page header). |
| **Recent Recipients Strip** | Up to 6 unique recipients derived client-side from the user's recent `TRANSFER_OUT` entries (`GET /wallet/transactions?type=TRANSFER_OUT&limit=20`, keyed by `counterparty.walletId`). Clicking a chip triggers a fresh server lookup (`GET /transfers/recipient-lookup?walletId=...`) to confirm the recipient is still active. |
| **Lookup Error Alert** | Inline `role="alert"` for `404 RECIPIENT_NOT_FOUND`, `400 SELF_TRANSFER_NOT_ALLOWED`, `422 RECIPIENT_UNAVAILABLE`, or `429 RATE_LIMIT_EXCEEDED`. |

### Step 2 — Amount & Memo (`AMOUNT_MEMO`)
| Component | Description |
| :--- | :--- |
| **Verified Recipient Card** | Compact elevated card showing initials avatar, verified **`fullName`** (bold), `email`, green/gold verified badge, and **Change** link back to Step 1. |
| **Funding Source & Daily Limit Strip** | MoMo-style funding source row (`FinGuard VND Wallet · Available: 1,250,000 VND · Fee: 0 VND`) paired with `Daily remaining: 99,500,000 VND` in `DM Mono`. |
| **Amount Input + Quick Chips** | Large `DM Mono` integer VND input (`inputMode="numeric"`) + quick chips (`50,000`, `100,000`, `200,000`, `500,000`, `1,000,000` VND). |
| **Insufficient Balance Callout** *(conditional)* | Appears inline when `enteredAmount > wallet.balance`: *"Insufficient balance (short by X VND)."* + **Top Up Wallet →** link (`/top-up?suggestedAmount=<shortfall>`). |
| **Optional Memo Input + Quick Memo Pills** | Single-line / 2-line text input (`maxLength=140`, live counter `0/140`, placeholder `Add a note (optional)`) + MoMo-style 1-tap quick memo pills (`Lunch`, `Coffee`, `Split bill`, `Rent`) (`ADR-014`). |
| **Continue to Review CTA** | Enabled only when amount is valid (`transferMin <= amount <= transferMaxPerTx`), `<= balance`, and `<= transferDailyRemaining`. |

### Step 3 — Review & Confirm (`REVIEW_CONFIRM`) + Optional PIN Modal (`PIN_CHALLENGE`)
| Component | Description |
| :--- | :--- |
| **Transfer Summary Card** | High-contrast review table: **Recipient** (`fullName` + `email`), **Amount** (`250,000 VND`), **Fee** (`0 VND`), **Memo** (shown or `—`), **Balance After** (exact `BigInt(balance) - BigInt(amount)`). |
| **PIN Lockout Banner** *(conditional)* | If `security.pinLockedUntil > now()`, shows countdown banner, disables Confirm button, and surfaces a **Forgot PIN? Reset with Password →** link to `/security` (`ADR-011`). |
| **Actions** | **Edit Details** (back to Step 2) + primary gold **Confirm & Send** CTA (shows `Enter PIN to Confirm` if `hasTransactionPin === true`). |
| **6-Digit Transaction PIN Modal** *(conditional)* | Rendered when `hasTransactionPin === true`: 6-slot masked numeric PIN entry (`inputMode="numeric"`, `autocomplete="one-time-code"` off, never persisted to store), inline remaining attempts error on `401 INVALID_TRANSACTION_PIN`, **Cancel**, and **Verify & Send**. |

### Step 4 — Outcome Views (`COMPLETED` | `FAILED` | `UNCERTAIN_TIMEOUT`)
| Outcome | Visual & Actions |
| :--- | :--- |
| **`COMPLETED` (Success Receipt)** | Check icon, **Transfer Sent**, `-250,000 VND`, Recipient `fullName` & `email`, Transfer ID (copyable), Memo, `completedAt`, refreshed `balanceAfter`, **Save Receipt PNG** (client-side PNG export per `ADR-013`), **Send Again** (pre-fills Step 2 for the same recipient), **Send to Someone Else** (resets to Step 1), and **Back to Home** (`/`). |
| **`FAILED` (Definitive Error)** | `--danger` icon, **Transfer Not Completed**, human-readable error reason (`INSUFFICIENT_BALANCE`, `WALLET_FROZEN`, `RECIPIENT_UNAVAILABLE`, `DAILY_LIMIT_EXCEEDED`, `PIN_LOCKED`), reassurance *"Your wallet balance was not deducted"*, **Edit & Try Again** (generates fresh `idempotencyKey`), **Back to Home**. |
| **`UNCERTAIN_TIMEOUT` (Network Timeout / `502`–`504`)** | Amber alert icon, **Transfer Status Pending Confirmation**, explanation *"We did not receive a response in time. Retrying uses the exact same reference so you will never be charged twice."*, **Retry Safely** (re-sends `POST /transfers` with the **EXACT SAME `idempotencyKey`**), and **Check Activity History** (`/activity`). |

---

## 3. Idempotency & Validation Rules

| Field | Client Validation | Backend Validation (`[SCHEMA-READY]` / `[NEW-BE-PROPOSED]`) |
| :--- | :--- | :--- |
| `receiverEmail` / `receiverWalletId` | Valid email or UUID; cannot match `user.email` / `user.wallet.id` | Verified active non-self recipient (`400`, `404`, `422`) |
| `amount` | Digits only; `transferMin <= BigInt(amount) <= transferMaxPerTx`; `<= balance`; `<= transferDailyRemaining` | Authoritatively re-checked under `SELECT ... FOR UPDATE` row lock (`422`) |
| `note` | Optional; trimmed plain text `<= 140` chars | `@IsOptional() @IsString() @MaxLength(140)` |
| `transactionPin` | Required if `hasTransactionPin === true`; exactly 6 digits (`/^\d{6}$/`) | Verified against `transactionPinHash`; 5 failures → 15m lockout (`401`/`423`) |
| `idempotencyKey` | Generated once upon entering Step 3 (`REVIEW_CONFIRM`); **preserved** across network timeout retries; **regenerated** if user goes back to Step 2 and changes amount/memo/recipient, or after `401 INVALID_TRANSACTION_PIN` | Unique per transfer; identical payload replay returns original `200`/`201`; mismatched payload returns `409 IDEMPOTENCY_KEY_CONFLICT` |

---

## 4. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading Limits / Balance** | Skeleton strip on entry; form locked until `GET /wallet` resolves |
| **Looking Up Recipient** | Inline spinner inside **Find Recipient** button |
| **Submitting Transfer** | Full CTA spinner (`Sending transfer…`), modal/form inputs disabled, navigation blocked |
| **Empty Recent Recipients** | Omit Recent Recipients strip cleanly (no empty box clutter) |
| **Error / Timeout / Success** | Handled via dedicated Step 4 Outcome Views above; `403 WALLET_FROZEN` immediately refreshes wallet state & shows Frozen Banner |

---

## 5. Backend API Contract Bindings

| Call | Endpoint | Tag | Request | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Balance, Limits & PIN State | `GET /wallet` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | Bearer JWT | `200 { wallet, limits, security }` |
| Recent Recipients Source | `GET /wallet/transactions?type=TRANSFER_OUT&limit=20` | `[SCHEMA-READY]` | Bearer JWT | `200 { items, pagination }` |
| Verify Recipient | `GET /transfers/recipient-lookup?email=...` or `?walletId=...` | `[NEW-BE-PROPOSED]` | Bearer JWT | `200 { recipient }`; `400 SELF_TRANSFER_NOT_ALLOWED`; `404 RECIPIENT_NOT_FOUND`; `422 RECIPIENT_UNAVAILABLE`; `429 RATE_LIMIT_EXCEEDED` |
| Execute Atomic Transfer | `POST /transfers` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | `{ receiverWalletId, amount, note?, idempotencyKey, transactionPin? }` | `201 { transfer }` (or `200` replay); `400`; `401 INVALID_TRANSACTION_PIN`; `403 WALLET_FROZEN`; `409 IDEMPOTENCY_KEY_CONFLICT`; `422 INSUFFICIENT_BALANCE` / `AMOUNT_OUT_OF_BOUNDS` / `DAILY_LIMIT_EXCEEDED` / `RECIPIENT_UNAVAILABLE` / `PIN_REQUIRED`; `423 PIN_LOCKED` |
