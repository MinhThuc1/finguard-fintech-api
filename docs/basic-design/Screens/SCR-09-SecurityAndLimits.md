# SCR-09: Me / My Wallet (Profile, Limits & Security Center)

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.2 & §2.5](../ApiContracts.md#25-security--transaction-pin-module-srcsecurity--new-be-proposed)
> **SRS Traceability**: `UC-03`, `UC-11` · `FR-SEC-01`–`04`, `FR-AUTH-06` · `ADR-003`, `ADR-006`, `ADR-014`

---

## 1. Route & Access Guards
- **Route**: `/me` (backward-compatible alias `/security`)
- **Entry Guard**: `AuthGuard` (accessible regardless of `WalletStatus`).

---

## 2. Layout & UI Components

MoMo **`Tôi / Ví của tôi`** 4-block hub (`max-width: 760px`, `ADR-014`):

| Block / Section | Components & Displayed Data |
| :--- | :--- |
| **Block 1 · Profile Identity Hero Card** | Initials avatar, `fullName`, `email`, `ACTIVE`/`FROZEN` + `USER`/`ADMIN` badges, copyable `Wallet ID` (`DM Mono`), and a prominent **1-Tap My QR** button (`/qr/receive`) — matching MoMo's profile header shortcut. If `role === 'ADMIN'`, includes a quick link button **Open Admin Console →** (`/admin`). |
| **Block 2 · My Wallet & VND Limits Card** | Live VND balance summary (respecting `hideBalance`), funding channel (`SePay VietQR / VA`), and server-sourced limits from `GET /wallet`: **Top-Up Bounds** (`10,000 – 50,000,000 VND / order`), **P2P Per-Transfer Limit** (`1,000 – 20,000,000 VND`), and **Daily Outgoing Transfer Progress Bar** (`transferDailyUsed` / `transferDailyLimit`, reset `Asia/Ho_Chi_Minh`). |
| **Block 3 · Security Center (`Trung tâm Bảo mật`)** | Unified security posture checklist & controls:<br/>• **Password Hash & Active-User Guard**: Active verification status + **Change Account Password** expander/form (`PATCH /auth/password`, `ADR-013`).<br/>• **Live JWT Session Monitor**: Shows live remaining time on the 1-hour Bearer JWT session.<br/>• **Optional 6-Digit Transaction PIN**: Status badge (`Enabled` vs. `Not Set — Optional`) with Setup (`currentPassword`, `newPin`, `confirmPin`), Change (`currentPin`, `newPin`, `confirmPin`), **Forgot PIN? Reset with Password** (`ADR-011`), Disable (`currentPassword`), and Lockout Countdown (`pinLockedUntil > now`) states. |
| **Block 4 · Preferences & Session Card** | Dark (default) / Light theme sliding selector (`finguard-theme`, `ADR-012`), **Hide Balance on Home** privacy toggle (`finguard-hide-balance`), and tonal danger **Sign Out** button. |

---

## 3. User Actions & Validation Rules

| Action | Client Validation | Backend Validation (`[NEW-BE-PROPOSED]`) |
| :--- | :--- | :--- |
| **Setup PIN** | `currentPassword` non-empty; `pin` matches `/^\d{6}$/`; `pin === confirmPin` | Verifies account password via bcrypt; hashes PIN (12 rounds); rejects if already set (`409`) |
| **Change PIN** | `currentPin` & `newPin` match `/^\d{6}$/`; `newPin === confirmPin`; `newPin !== currentPin` | Verifies `currentPin` (counts toward 5-attempt lockout); updates `transactionPinHash` |
| **Reset PIN (Forgot PIN)** | `currentPassword` non-empty; `newPin` matches `/^\d{6}$/`; `newPin === confirmPin` | Verifies `currentPassword` via bcrypt; replaces `transactionPinHash`, resets `pinFailedAttempts = 0` & `pinLockedUntil = null` (`ADR-011`) |
| **Disable PIN** | `currentPassword` non-empty | Verifies `currentPassword` via bcrypt; clears `transactionPinHash = null`, resets `pinFailedAttempts = 0` & `pinLockedUntil = null` (`ADR-011`) |
| **Sign Out** | None | Client calls `clearSession()`, cancels pollers, clears cached data, navigates to `/auth` |

---

## 4. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading** | Skeleton placeholders in Limits and Security cards while fetching `GET /wallet` |
| **Default** | Limits bars & PIN status rendered; PIN forms collapsed into clean action modals/expanders |
| **Submitting PIN Change** | Submit CTA disabled with spinner; PIN input fields masked (`type="password" inputMode="numeric"`) and cleared immediately after success or unmount |
| **Error (`401` / `423`)** | `401 INVALID_CREDENTIALS` → *"Current account password is incorrect."* `401 INVALID_TRANSACTION_PIN` → *"Incorrect PIN. X attempts remaining."* `423 PIN_LOCKED` → switches card to Lockout Countdown state |
| **Success** | Inline success toast (*"Transaction PIN enabled"* / *"updated"* / *"disabled"*), closes form, refreshes `GET /wallet` security flags |

---

## 5. Backend API Contract Bindings

| Call | Endpoint | Tag | Request | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Load Limits & PIN Status | `GET /wallet` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | Bearer JWT | `200 { wallet, limits, security }` |
| Enable Transaction PIN | `POST /security/pin/setup` | `[NEW-BE-PROPOSED]` | `{ currentPassword, pin }` | `200 { hasTransactionPin: true, pinLockedUntil: null }`; `400`; `401 INVALID_CREDENTIALS`; `409` |
| Change Transaction PIN | `POST /security/pin/change` | `[NEW-BE-PROPOSED]` | `{ currentPin, newPin }` | `200 { hasTransactionPin: true, pinLockedUntil: null }`; `400`; `401 INVALID_TRANSACTION_PIN`; `423 PIN_LOCKED` |
| Reset Forgotten PIN | `POST /security/pin/reset` | `[NEW-BE-PROPOSED]` | `{ currentPassword, newPin }` | `200 { hasTransactionPin: true, pinLockedUntil: null }`; `400`; `401 INVALID_CREDENTIALS` |
| Disable Transaction PIN | `POST /security/pin/disable` | `[NEW-BE-PROPOSED]` | `{ currentPassword }` | `200 { hasTransactionPin: false, pinLockedUntil: null }`; `400`; `401 INVALID_CREDENTIALS` |
| Change Account Password | `PATCH /auth/password` | `[NEW-BE-PROPOSED]` | `{ currentPassword, newPassword }` | `200 { accessToken, tokenType, passwordUpdatedAt }`; `400 VALIDATION_ERROR` / `PASSWORD_UNCHANGED`; `401 INVALID_CREDENTIALS`; `429` |
