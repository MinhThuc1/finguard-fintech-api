# SCR-04: Top-Up Checkout, Polling Tracker & Terminal Receipts

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md §3.2](../Screenflow.md#32-sepay-top-up-order-lifecycle--polling-state-machine-scr-03--scr-04) | **API**: [ApiContracts.md §2.3](../ApiContracts.md#23-payments--sepay-module-srcpayments-srcsepay--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-05`, `UC-06`, `UC-12` · `FR-TOP-04`–`10` · `NFR-PERF-03`, `NFR-UX-04` · `ADR-004`

---

## 1. Route & Access Guards
- **Route**: `/top-up/:paymentId`
- **Entry Guard**: `AuthGuard`; backend strictly verifies `payment.userId === caller.id` (`404 RESOURCE_NOT_FOUND` on non-owned or unknown ID).
- **Exit Behavior**: Unmounting `SCR-04` **immediately cancels** the polling timer and any in-flight `AbortController` poll request. Unpaid orders remain resumable from `SCR-02` and `SCR-08`.

---

## 2. Layout & UI Components

`SCR-04` renders one of two main layouts depending on `payment.status`:
1. **Active Payment Instructions View** (`CREATED` | `PENDING`)
2. **Terminal Outcome View** (`PAID` Receipt | `EXPIRED` | `CANCELLED` | `FAILED`)

### 2.1 Active Payment Instructions View (`CREATED` | `PENDING`)

| Component | Description |
| :--- | :--- |
| **Status & Countdown Header** | Pulsing status pill (*"Waiting for bank transfer…"*) with `aria-live="polite"` + large `DM Mono` countdown timer (`MM:SS remaining`) anchored to server `expiresAt` adjusted by `serverTime` offset. |
| **SePay VietQR Card** | Solid **`#ffffff` white container (`padding >= 20px`)** (`NFR-UX-04`) rendering `payment.qrCodeUrl` image with fallback skeleton, captioned *"Scan with any Vietnamese banking app"*, plus **Download QR** button. |
| **Manual Transfer Details Card** | Copyable key-value rows (each with one-click **Copy** button + *"Copied"* toast): **Bank** (`bankName`, if present), **Account Name** (`accountName`, if present), **Virtual Account Number** (`vaNumber` in `DM Mono`), **Exact Amount** (`500,000 VND`), and **Transfer Reference / Content** (`orderCode` highlighted in gold mono). |
| **Accuracy Notice** | Concise callout: *"Transfer the exact amount and reference code before the timer expires. Your FinGuard wallet updates automatically once SePay confirms receipt."* |
| **Action Bar** | **Check Status Now** (secondary tonal button, 2s cooldown throttle) + **Cancel Order** (subtle danger text button opening confirmation modal) + **Back to Home** (leaves order pending/resumable). |

### 2.2 Terminal Outcome Views

| Terminal Status | Visual & Components |
| :--- | :--- |
| **`PAID` (Success Receipt)** | Emerald/gold check mark, headline **Top-Up Completed**, credited amount (`+500,000 VND`), `orderCode`, `paidAt` timestamp, refreshed `wallet.balance`, **View in Activity** button, and **Back to Home** CTA. **If launched from a `SCR-05` transfer shortfall draft (`ADR-013`)**, surfaces a prominent primary CTA **Continue Transfer to {fullName} ({amount} VND) →** navigating directly back to `SCR-05` Step 3 (Review & Confirm) with a fresh `idempotencyKey`. |
| **`EXPIRED`** | Amber clock icon, headline **Top-Up Order Expired**, warning callout (*"Do not transfer funds to this Virtual Account or reference code."*), `orderCode` & `amount`, **Create New Top-Up** primary CTA (`/top-up`), and **Back to Home**. |
| **`CANCELLED`** | Neutral muted icon, headline **Top-Up Cancelled**, `orderCode` & `amount`, **Start New Top-Up** primary CTA, and **Back to Home**. |
| **`FAILED`** | `--danger` alert icon, headline **Top-Up Failed**, clear explanation that no wallet credit occurred, **Try Again** CTA (`/top-up`), and **Back to Home**. |

---

## 3. Polling & Synchronization Specification (`ADR-004`, `NFR-PERF-03`)

- **Poll Endpoint**: `GET /payments/:paymentId`
- **Cadence**:
  - Tab visible (`!document.hidden`): every **4,000 ms** (sequential `setTimeout` after previous response settles — never overlapping requests).
  - Tab hidden (`document.hidden`): back off to **15,000 ms**; immediately fire a fresh check when user returns to the tab (`visibilitychange`).
  - Manual **Check Status Now**: resets next scheduled tick and enforces a **2,000 ms** button throttle.
- **Countdown Zero (`00:00`)**: Pause regular timer, display *"Verifying final status…"*, perform authoritative `GET /payments/:paymentId` (with 1 retry after 2s if server clock still shows `PENDING` due to sub-second drift), then switch to `PAID` or `EXPIRED` strictly per server response.
- **Stop Conditions**: Immediately stop polling when `status ∈ {PAID, FAILED, CANCELLED, EXPIRED}`, on `401`/`404`, or on component unmount.
- **Balance Refresh**: On first transition to `PAID`, immediately re-fetch `GET /wallet` (or `/auth/me`) so global balance state is up to date before the user returns Home.

---

## 4. User Actions & Navigation

| Action | Trigger | Behavior |
| :--- | :--- | :--- |
| **Copy Field** | Click copy icon on VA, Amount, or `orderCode` | Writes raw value (unformatted digits for Amount, exact string for VA/`orderCode`) to clipboard + inline confirmation |
| **Download QR** | Click **Download QR** | Downloads VietQR image as `finguard-topup-{orderCode}.png` (fallback: opens image in new tab if cross-origin canvas restricted) |
| **Check Status Now** | Click refresh button | Fires immediate `GET /payments/:paymentId` |
| **Cancel Order** | Click **Cancel Order** → Confirm in modal | Calls `POST /payments/:paymentId/cancel`. If `200 CANCELLED` → Cancelled View; if `409 PAYMENT_ALREADY_PAID` → immediately transitions to **Paid Receipt** and refreshes balance! |
| **Create / Start New Top-Up** | Click CTA on terminal screen | Navigates to `SCR-03` (`/top-up`) |

---

## 5. Validation Rules
- `:paymentId` route param must be a valid UUID format client-side before polling (malformed ID shows clean **Order Not Found** error view).
- Cancel confirmation modal prevents accidental single-click cancellation after user may have already initiated a bank transfer.

---

## 6. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading (Direct URL Entry)** | Centered checkout skeleton while fetching `GET /payments/:paymentId` |
| **Not Found (`404`)** | Clean error card (*"Top-up order not found."*) + **View Top-Up Orders** (`/activity?tab=payments`) and **Back to Home** |
| **Transient Poll Error (Network / `5xx`)** | Do **not** destroy the QR/VA instructions! Show non-blocking subtle warning strip (*"Connection hiccup — retrying status check…"*) and continue exponential backoff (`5s → 10s → 15s`) while keeping **Check Status Now** enabled |
| **`CREATED` (VA Still Provisioning)** | Show subtle loading shimmer inside QR box while polling until `PENDING` supplies `qrCodeUrl` and `vaNumber` |
| **`PENDING` / Terminal States** | Rendered per Section 2 above |

---

## 7. Backend API Contract Bindings

| Call | Endpoint | Tag | Expected Responses |
| :--- | :--- | :--- | :--- |
| Poll / Load Payment | `GET /payments/:id` | `[SCHEMA-READY]` | `200 { payment, serverTime }`; `401`; `404 RESOURCE_NOT_FOUND` |
| Cancel Pending Order | `POST /payments/:id/cancel` | `[NEW-BE-PROPOSED]` | `200 { payment }`; `401`; `404`; `409 PAYMENT_ALREADY_PAID` (with `details.payment`); `409 PAYMENT_NOT_CANCELLABLE` |
| Refresh Balance on `PAID` | `GET /wallet` | `[SCHEMA-READY]` | `200 { wallet, limits, ... }` |
