# SCR-03: Top-Up Amount Selection (SePay Initiate)

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.3](../ApiContracts.md#23-payments--sepay-module-srcpayments-srcsepay--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-05`, `UC-12` · `FR-TOP-01`–`03`, `FR-WAL-06`, `FR-ERR-02` · `ADR-006`

---

## 1. Route & Access Guards
- **Route**: `/top-up`
- **Optional Query Param**: `?suggestedAmount=<int>` (e.g., passed from `SCR-05` insufficient-balance shortfall; pre-fills input if valid integer, clamped cleanly with notice if below `topUpMin`)
- **Entry Guards**:
  - `AuthGuard`
  - `ActiveWalletGuard` — if `wallet.status === 'FROZEN'`, display **Frozen Wallet Lock View** cleanly beneath the `← Home` header (no duplicate Back to Home button).
- **Exit Conditions**: Successful `POST /payments/top-up` (`201`/`200`) → navigate immediately to `SCR-04` (`/top-up/:paymentId`), passing the returned `payment` in router state for instant render.

---

## 2. Layout & UI Components

Centered single-column transaction card (`max-width: 560px`) with Back header:

| Component | Description |
| :--- | :--- |
| **Top Header** | Back button (`← Home`) + title **Top Up Wallet** + subtle badge **SePay Bank Transfer / VietQR**. |
| **Funding Channel & Current Balance Card** | MoMo-style funding source row displaying **SePay Virtual Account / VietQR** (`0 VND fee`), current live VND balance (`Current balance: 1,250,000 VND`), and wallet status badge. |
| **Amount Input Box** | Large centered `DM Mono` formatted integer input (`inputMode="numeric"`) with `VND` suffix and inline **Clear** button. Strips non-digits automatically; formats thousands separators as user types. |
| **Quick Amount Chips Grid (3×2)** | One-tap chips: `50,000`, `100,000`, `200,000`, `500,000`, `1,000,000`, `2,000,000` VND. Active chip gets gold outline/fill. |
| **Limits & Projected Balance Summary** | Displays server-configured bounds (`Min 10,000 VND · Max 50,000,000 VND`), processing fee (`0 VND`), and projected balance after top-up (`BigInt(balance) + BigInt(amount)`). |
| **Active Pending Notice** *(conditional)* | If `activePendingPayment` already exists, shows an info strip (*"You already have an active pending top-up for 500,000 VND."*) with a **Resume Existing Order** link so users don't accidentally create duplicates. |
| **Error Alert** | `role="alert"` container for validation, limit, concurrent-cap (`409`), or SePay upstream (`502`) errors. |
| **Primary CTA** | Full-width gold button **Continue to Payment Instructions** (disabled until amount is valid; shows `Creating SePay order…` during flight). |

---

## 3. Displayed Data & Formatting
- `wallet.balance`, `limits.topUpMin`, `limits.topUpMax` fetched from `GET /wallet` (reused from store if fresh, refetched in background).
- Projected balance computed using exact `BigInt(wallet.balance) + BigInt(enteredAmount)`.

---

## 4. User Actions & Navigation

| Action | Trigger | Behavior |
| :--- | :--- | :--- |
| **Select Quick Chip** | Click amount chip | Sets amount input to chip value; regenerates draft `idempotencyKey` if amount changed |
| **Edit Custom Amount** | Type digits | Formats integer VND; clears chip highlight if custom; invalidates prior draft `idempotencyKey` |
| **Resume Existing Pending** | Click link on Pending Notice | Navigate to `SCR-04` (`/top-up/:existingPaymentId`) |
| **Create Top-Up Order** | Click **Continue to Payment Instructions** | Locks CTA, generates/uses UUID v4 `idempotencyKey` bound to current amount submission, calls `POST /payments/top-up`, navigates to `SCR-04` |

---

## 5. Validation Rules

| Field | Client Validation | Backend Validation (`[SCHEMA-READY]`) |
| :--- | :--- | :--- |
| `amount` | Required; integer digits only (no decimals/signs); `BigInt(amount) >= BigInt(topUpMin)` and `<= BigInt(topUpMax)` | Positive integer VND string; `topUpMin <= amount <= topUpMax` (`422 AMOUNT_OUT_OF_BOUNDS`) |
| `idempotencyKey` | Auto-generated UUID v4 (`crypto.randomUUID()`): **reused ONLY** when retrying after a client network timeout (no HTTP response received); **regenerated** whenever user edits `amount` OR after an explicit `502 SEPAY_UPSTREAM_ERROR` (`ADR-010`) | Required UUID v4, `@unique` on `Payment` (`409 IDEMPOTENCY_KEY_CONFLICT` if reused with different amount; explicit `502` marks row `FAILED`) |

---

## 6. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading Limits** | Skeleton inside balance/limits strip; CTA disabled until `topUpMin`/`topUpMax` load |
| **Default (Ready)** | Empty amount input (or `?suggestedAmount` pre-filled); CTA disabled until valid amount entered |
| **Validation Error (Inline)** | Immediate inline message below amount input (e.g., *"Minimum top-up amount is 10,000 VND"* / *"Maximum top-up amount is 50,000,000 VND"*) |
| **Submitting (Loading)** | CTA disabled with spinner (`Creating SePay order…`); inputs read-only |
| **Error (`403` / `409` / `502` / Timeout)** | `403 WALLET_FROZEN` → syncs `FROZEN` state & switches to Frozen Lock view; `409 CONCURRENT_PENDING_LIMIT` → alert with link to `/activity?tab=payments` to resume or cancel existing orders; explicit `502 SEPAY_UPSTREAM_ERROR` → alert (*"SePay failed to generate payment instructions. Click Continue to try again."*) and **mint a fresh `idempotencyKey`** (`ADR-010`); **client network timeout** (no HTTP response) → alert (*"Request timed out. Retry safely using the same reference."*) **preserving the same `idempotencyKey`** |
| **Success (`201`)** | Navigates to `SCR-04` (`/top-up/:paymentId`) |

---

## 7. Backend API Contract Bindings

| Call | Endpoint | Tag | Request | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Fetch Bounds & Balance | `GET /wallet` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | Bearer JWT | `200 { wallet, limits, activePendingPayment }`; `401` |
| Create Top-Up Order | `POST /payments/top-up` | `[SCHEMA-READY]` | `{ amount, idempotencyKey }` | `201 { payment }` (or `200` replay); `400`; `401`; `403 WALLET_FROZEN`; `409 CONCURRENT_PENDING_LIMIT` / `IDEMPOTENCY_KEY_CONFLICT`; `422 AMOUNT_OUT_OF_BOUNDS`; `502 SEPAY_UPSTREAM_ERROR` |
