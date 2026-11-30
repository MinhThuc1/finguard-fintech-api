# FinGuard — Screenflow & State Transition Specification

> **Parent**: [Basic Design Index](./README.md) | **Related**: [ApiContracts](./ApiContracts.md) · [UseCases](../SRS/UseCases.md) · [Actors](../SRS/Actors.md)

This document defines all user navigation paths, entry/exit guards, transaction state machines, and edge/error/retry playbooks for `finguard-web`.

---

## 1. Global Application Screenflow

![FinGuard Wallet Application Screenflow](../diagrams/02-wallet-screenflow.png)

> Visual Sources: [HTML](../diagrams/02-wallet-screenflow.html) · [SVG](../diagrams/02-wallet-screenflow.svg) · [PNG](../diagrams/02-wallet-screenflow.png)

<details>
<summary>Detailed Mermaid Navigation Graph (text-searchable source)</summary>

```mermaid
flowchart TD
    Boot["App Boot / Session Hydrate<br/>GET /auth/me"] -->|No token or 401| SCR01["SCR-01: Auth<br/>/auth (Sign In / Register)"]
    Boot -->|200 OK Active User| SCR02["SCR-02: Wallet Home<br/>/"]

    SCR01 -->|Login / Register 200/201| SCR02
    SCR01 -.->|Return URL preserved| DeepLink["Original Protected Route"]

    SCR02 -->|Quick Action: Top Up| GuardTopUp{"Wallet ACTIVE?"}
    GuardTopUp -->|Yes| SCR03["SCR-03: Top-Up Initiate<br/>/top-up"]
    GuardTopUp -->|FROZEN| FrozenBlock["Frozen Wallet Guard<br/>Inline Banner / Disabled"]

    SCR02 -->|Resume Pending Banner| SCR04["SCR-04: Top-Up Checkout<br/>/top-up/:paymentId"]
    SCR03 -->|POST /payments/top-up 201| SCR04
    SCR04 -->|PAID / Done / Back| SCR02
    SCR04 -->|PAID + Saved Transfer Draft| SCR05
    SCR04 -->|Create New Top-Up| SCR03

    SCR02 -->|Quick Action: Transfer / Quick Send Contact| GuardTrf{"Wallet ACTIVE?"}
    GuardTrf -->|Yes| SCR05["SCR-05: P2P Transfer Flow<br/>/transfer"]
    GuardTrf -->|FROZEN| FrozenBlock
    SCR05 -->|Insufficient Balance CTA + Save Draft| SCR03
    SCR05 -->|Done / Back to Home| SCR02

    SCR02 -->|Quick Action: My QR| SCR06["SCR-06: My Receive QR<br/>/qr/receive"]
    SCR02 -->|Quick Action: Scan QR| GuardScan{"Wallet ACTIVE?"}
    GuardScan -->|Yes| SCR07["SCR-07: Scan-to-Pay QR<br/>/qr/scan"]
    GuardScan -->|FROZEN| FrozenBlock
    SCR06 <-->|1-Tap QR Hub Toggle| SCR07
    SCR07 -->|Valid FinGuard QR + Server Lookup OK| SCR05
    SCR07 -->|Enter Email Manually| SCR05
    WebLink["Web Payment Link<br/>/transfer?walletId=..."] -->|AuthGuard + Lookup OK| SCR05

    SCR02 -->|Nav / View All| SCR08["SCR-08: Activity & Receipt<br/>/activity"]
    SCR08 -->|Resume Pending Top-Up| SCR04
    SCR08 -->|Click Ledger Row| Receipt["Receipt Drawer<br/>/activity?tx=:id"]
    Receipt -->|Send Again CTA| SCR05

    SCR02 -->|Nav: Me| SCR09["SCR-09: Me / My Wallet & Security<br/>/me (alias /security)"]
    SCR09 -->|1-Tap Profile My QR| SCR06
    SCR09 -->|Sign Out| SCR01

    SCR02 -->|Nav: Admin Console<br/>role == ADMIN| GuardAdmin{"Role == ADMIN?"}
    GuardAdmin -->|Yes| SCR10["SCR-10: Admin Console<br/>/admin & /admin/users/:userId"]
    GuardAdmin -->|No 403| Denied["403 Access Denied View"]

    AnyScreen["Any Authenticated Screen"] -.->|Any API 401<br/>Expired JWT / SUSPENDED| Purge["Clear Session + Stop Pollers"] --> SCR01
```

</details>

---

## 2. Route Entry & Exit Guard Rules

| Guard | Applies To | Entry Condition | On Failure Behavior |
| :--- | :--- | :--- | :--- |
| **Session Hydrate Guard** | All routes on cold load | If `accessToken` exists in `useAuthStore`, call `GET /auth/me` before rendering protected content | Render centered brand loader (`Checking session…`); on `401` or network auth failure, `clearSession()` and redirect to `/auth?reason=session_expired` |
| **PublicOnlyGuard** | `/auth` | `accessToken === null` | Redirect immediately to preserved `returnUrl` (validated internal relative path only, preventing open-redirect) or `/` |
| **AuthGuard** | `/`, `/top-up*`, `/transfer`, `/qr/*`, `/activity`, `/me`, `/security`, `/admin*` | Valid hydrated `accessToken` and `user` | Save relative `location.pathname + search` as `returnUrl` and redirect to `/auth` |
| **ActiveWalletGuard** | `/top-up`, `/transfer`, `/qr/scan` | Live `wallet.status === 'ACTIVE'` (sourced authoritatively from `GET /wallet` synced into `useAuthStore`, per `ADR-009`) | Do **not** hide the route with a dead 404; render the route's **Frozen Wallet Lock State** (clear alert explaining read-only mode + link back to `/` or `/activity`). Backend independently enforces `403 WALLET_FROZEN` |
| **AdminRoleGuard** | `/admin`, `/admin/users/:userId` | `user.role === 'ADMIN'` | Render **403 Access Denied** screen with **Back to Wallet Home** CTA. Backend independently enforces `403 ADMIN_REQUIRED` |
| **Unsaved / Active-Checkout Exit Guard** | `/top-up/:paymentId` (`PENDING`), `/transfer` (`SUBMITTING`) | User clicks Back / navigates away | On `SCR-04`: stop polling timer immediately on unmount (order remains resumable from Home & Activity — no blocking modal needed). On `SCR-05` while `SUBMITTING`: disable navigation controls until response or timeout settles |

---

## 3. Critical State Machines

### 3.1 Session, User Status & Wallet Status State Machine

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated
    Unauthenticated --> Authenticating: Submit Sign In / Register
    Authenticating --> Unauthenticated: 400 / 401 / 409 Error
    Authenticating --> Hydrating: 200 / 201 Token Issued

    Unauthenticated --> Hydrating: Stored Token Found on Boot
    Hydrating --> Unauthenticated: 401 Expired or SUSPENDED
    Hydrating --> ActiveWallet: 200 user.wallet.status == ACTIVE
    Hydrating --> FrozenWallet: 200 user.wallet.status == FROZEN

    ActiveWallet --> FrozenWallet: Refetch or 403 WALLET_FROZEN
    FrozenWallet --> ActiveWallet: Admin Unfreezes + Refetch

    ActiveWallet --> Unauthenticated: Sign Out or Any 401 (Expired/SUSPENDED)
    FrozenWallet --> Unauthenticated: Sign Out or Any 401 (Expired/SUSPENDED)
```

### 3.2 SePay Top-Up Order Lifecycle & Polling State Machine (`SCR-03` → `SCR-04`)

![SePay Top-Up Payment State Machine](../diagrams/03-sepay-topup-lifecycle.png)

> Visual Sources: [HTML](../diagrams/03-sepay-topup-lifecycle.html) · [SVG](../diagrams/03-sepay-topup-lifecycle.svg) · [PNG](../diagrams/03-sepay-topup-lifecycle.png)

<details>
<summary>Detailed Mermaid State Machine (polling & visibility backoff details)</summary>

```mermaid
stateDiagram-v2
    [*] --> AmountDraft: Open SCR-03 (/top-up)
    AmountDraft --> CreatingOrder: Submit with UUID idempotencyKey
    CreatingOrder --> AmountDraft: 400 / 403 / 422 / 502 (502 mints new key; timeout reuses key)
    CreatingOrder --> ActiveCheckout: 201 Payment (CREATED or PENDING)

    state ActiveCheckout {
        [*] --> PollingVisible: Tab Visible (poll every 4s)
        PollingVisible --> PollingHidden: document.hidden == true (backoff 15s)
        PollingHidden --> PollingVisible: Tab Visible (immediate check + resume 4s)
        PollingVisible --> ManualRefresh: Click "Check Status Now" (2s throttle)
        ManualRefresh --> PollingVisible: Still CREATED/PENDING
        PollingVisible --> Cancelling: Click "Cancel Order" + Confirm
        Cancelling --> PollingVisible: Network Error (order still pending)
    }

    ActiveCheckout --> PaidReceipt: Poll/Refresh/Cancel Race returns PAID
    ActiveCheckout --> CancelledView: POST /cancel returns CANCELLED
    ActiveCheckout --> ExpiredView: Server returns EXPIRED (or timer=0 final check EXPIRED)
    ActiveCheckout --> FailedView: Server returns FAILED

    PaidReceipt --> [*]: Refresh Wallet Balance -> Home
    CancelledView --> AmountDraft: Start New Top-Up
    ExpiredView --> AmountDraft: Create New Top-Up
    FailedView --> AmountDraft: Try Again
```

</details>

### 3.3 P2P Transfer Multi-Step & Idempotent Retry State Machine (`SCR-05`)

```mermaid
stateDiagram-v2
    [*] --> Step1_Recipient: Open /transfer (or pre-filled from SCR-07)
    Step1_Recipient --> LookingUp: Enter Email / Select Recent / QR Payload
    LookingUp --> Step1_Recipient: 404 Not Found / 400 Self / 422 Inactive / 429 Rate Limit
    LookingUp --> Step2_AmountMemo: 200 Verified Recipient (walletId + fullName)

    Step2_AmountMemo --> Step1_Recipient: Change Recipient
    Step2_AmountMemo --> Step3_Review: Valid Amount <= Balance & Limits

    Step3_Review --> Step2_AmountMemo: Edit Amount / Memo
    Step3_Review --> PinChallenge: Click Confirm (if hasTransactionPin == true)
    Step3_Review --> Submitting: Click Confirm (if PIN disabled; lock idempotencyKey)

    PinChallenge --> Step3_Review: Cancel Modal
    PinChallenge --> Submitting: Submit 6-digit PIN (lock idempotencyKey)

    Submitting --> CompletedReceipt: 201 COMPLETED (Refresh Balance)
    Submitting --> PinChallenge: 401 INVALID_PIN (decrement attempts; fresh idempotencyKey)
    Submitting --> FailedOutcome: 403 / 409 / 422 / 423 (Frozen, Insufficient, Limit, PIN Locked)
    Submitting --> UncertainTimeout: Network Timeout / 502 / 503 / 504 (NO definitive outcome)

    UncertainTimeout --> Submitting: Click "Retry Safely" (REUSE exact same idempotencyKey)
    UncertainTimeout --> [*]: Click "Check Activity History" -> /activity

    FailedOutcome --> Step2_AmountMemo: Edit & Retry (generate new idempotencyKey)
    CompletedReceipt --> Step1_Recipient: Send Another
    CompletedReceipt --> [*]: Back to Home
```

---

## 4. Edge, Error & Recovery Playbooks

| Scenario | Trigger | Exact Frontend Behavior | Backend Contract Expectation |
| :--- | :--- | :--- | :--- |
| **1. Pending Top-Up Resume** | User closes tab or navigates away while a SePay `PENDING` order is active | `SCR-02` calls `GET /payments?status=PENDING&limit=1` (or receives `activePendingPayment` in `GET /wallet`). Shows Resume banner with countdown; clicking opens `SCR-04` and restarts polling. | `GET /payments` and `GET /payments/:id` return full VA/QR/expiry data for owned orders. |
| **2. Top-Up Cancel vs. Webhook Race** | User clicks **Cancel Order** at the exact second SePay webhook marks the order `PAID` | `POST /payments/:id/cancel` returns `409 PAYMENT_ALREADY_PAID` (with current `payment` object) or `200` with `status: "PAID"`. FE immediately transitions to **Paid Receipt** and refreshes balance—never showing "Cancelled" for a paid order. | BE checks status under row lock inside DB transaction before setting `CANCELLED`. |
| **3. Countdown Hits `00:00`** | Client clock reaches `expiresAt` | Do not mark expired blindly from client clock skew! Stop interval polling, show *"Verifying final status…"*, and trigger one authoritative `GET /payments/:id`. If still `PENDING` due to clock drift, wait 2s and re-check once; once BE returns `EXPIRED`, display Expired screen warning not to pay the expired VA. | BE compares `now() > expiresAt` authoritatively and lazily marks `EXPIRED` on read/poll if unpaid. |
| **4. Transfer Network Timeout** | `POST /transfers` times out (`10s`) or loses connection after leaving browser | **Never** tell the user "Transfer failed" (it might have committed server-side!). Show **Uncertain Outcome** state keeping the exact same `idempotencyKey` in component state: offer **Retry Safely (same reference)** and **Check Activity History**. | BE idempotency layer recognizes `Transfer.idempotencyKey` and returns the original `COMPLETED` transfer (or executes it once if the first request never arrived). |
| **5. Insufficient Balance During Transfer** | Entered amount > `wallet.balance` (client pre-check or concurrent `422 INSUFFICIENT_BALANCE`) | Show exact shortfall (`Need X more VND`), disable confirm on client check, and display a **Top Up Wallet** link carrying `?suggestedAmount=<shortfall>` to `SCR-03` while saving the transfer draft (`recipient`, `amount`, `note`) in session state. Once `SCR-04` settles to `PAID`, surface a primary **Continue Transfer to {fullName} →** CTA returning directly to `SCR-05` Step 3 (`ADR-013`). | BE enforces `balance >= amount` under row lock (`SELECT ... FOR UPDATE`), returning `422 INSUFFICIENT_BALANCE` with current balance. |
| **6. Concurrent Double-Submit** | Rapid double-click on **Confirm Transfer** or **Create Top-Up** | Disable CTA synchronously via ref/state lock on first click; bind a single `idempotencyKey` to the review state. | BE enforces `@unique idempotencyKey` and serializes wallet row locks. |
| **7. Wallet Frozen Mid-Session** | Admin freezes wallet while user has `/transfer` or `/top-up` open | Write API returns `403 WALLET_FROZEN`. FE immediately updates `useAuthStore` wallet status to `FROZEN` (or refetches `/auth/me`), displays the global Frozen Wallet banner, and switches screen to read-only lock messaging. | BE checks `wallet.status === ACTIVE` inside transaction before any top-up/transfer write. |
| **8. User Suspended / JWT Expired Mid-Session** | Admin suspends account or 1h JWT lapses | Axios response interceptor catches `401` on any non-`/auth/*` call, clears store, stops all pollers, and redirects to `/auth?reason=session_expired` showing *"Your session expired or your account is no longer active. Please sign in again."* | `JwtStrategy` / `AuthService.findActiveUser` verifies `User.status === ACTIVE` on every request. |
| **9. Invalid / Non-FinGuard QR Scanned** | User scans a random URL, SePay bank VietQR, or their own FinGuard QR in `SCR-07` | Stay on `SCR-07`, pause scanner briefly, display targeted inline alert (e.g., *"Bank VietQR codes cannot be scanned here. To fund your wallet, go to Top Up."* or *"You cannot transfer to your own wallet."*), and provide **Scan Again**. | If a malformed `walletId` bypasses FE, `GET /transfers/recipient-lookup` returns `400`/`404`. |
| **10. PIN Lockout (`423`)** | User enters wrong 6-digit PIN `5` times consecutively | Close/lock PIN input, display countdown until `lockedUntil`, disable transfer submission until cooldown expires, and surface **Forgot PIN? Reset with Password** link to `/security` (while still allowing Balance, Top-Up, History, and Sign Out). | BE increments `pinFailedAttempts`, sets `pinLockedUntil = now + 15m` at 5 failures, resets counter to `0` on valid PIN or password-verified PIN reset/disable (`ADR-011`). |
| **11. SePay `502` vs. Network Timeout (`SCR-03`)** | `POST /payments/top-up` returns explicit `502 SEPAY_UPSTREAM_ERROR` vs. client timeout with no HTTP response | On explicit `502`: BE persisted `Payment(status=FAILED)` under that `idempotencyKey`, so FE shows retry alert and mints a **fresh `idempotencyKey`** on next click. On client network timeout (no HTTP response): FE **reuses the exact same `idempotencyKey`** so if SePay actually succeeded, BE returns the created `PENDING` order idempotently (`ADR-010`). | BE marks `Payment(status=FAILED)` on explicit SePay error; idempotency replay returns existing `PENDING` order if first request actually succeeded. |
| **12. Proactive JWT Expiry Warning (`< 5m` remaining)** | Client decodes JWT `exp` claim and detects `< 300s` remaining before 1h token lapses (`ADR-013`) | Display a non-blocking top amber warning strip (*"Your session expires in Xm Ys — sign in again soon to avoid losing unsaved work."*) with a quick **Sign In Again** action; if timer reaches `00:00`, trigger standard `clearSession(true)` → `/auth?reason=session_expired`. | Backend `JwtAuthGuard` remains authoritative and rejects any expired token with `401`. |
