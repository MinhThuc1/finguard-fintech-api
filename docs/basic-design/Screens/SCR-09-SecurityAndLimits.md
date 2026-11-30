# SCR-09: Security, Transaction PIN & Limits

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.2 & §2.5](../ApiContracts.md#25-security--transaction-pin-module-srcsecurity--new-be-proposed)
> **SRS Traceability**: `UC-03`, `UC-11` · `FR-SEC-01`–`04`, `FR-AUTH-06` · `ADR-003`, `ADR-006`

---

## 1. Route & Access Guards
- **Route**: `/security`
- **Entry Guard**: `AuthGuard` (accessible regardless of `WalletStatus`).

---

## 2. Layout & UI Components

Stacked settings cards (`max-width: 720px`):

| Card / Section | Components & Displayed Data |
| :--- | :--- |
| **1. Account & Wallet Identity** | Displays `fullName`, `email`, `role` badge (`USER` / `ADMIN`), copyable `walletId` (`DM Mono`), `currency` (`VND`), and `wallet.status` pill (`ACTIVE` / `FROZEN`). If `role === 'ADMIN'`, includes a quick link button **Open Admin Console →** (`/admin`). |
| **2. Transaction Limits Card** | Server-sourced read-only limits from `GET /wallet`: **Top-Up Limits** (`10,000 – 50,000,000 VND / order`), **P2P Per-Transfer Limit** (`1,000 – 20,000,000 VND`), and **Daily Outgoing Transfer Progress Bar** showing `transferDailyUsed` / `transferDailyLimit`, `transferDailyRemaining`, and reset timezone (`Asia/Ho_Chi_Minh`). |
| **3. Optional 6-Digit Transaction PIN Card** | Status badge (`Enabled` vs. `Not Set — Optional`) + helper copy explaining that when enabled, your 6-digit PIN is required on every P2P transfer.<br/>• **When Disabled**: **Enable Transaction PIN** CTA opening Setup Form (`currentPassword`, `newPin` [6 digits], `confirmPin` [6 digits]).<br/>• **When Enabled**: **Change PIN** CTA (`currentPin`, `newPin`, `confirmPin`), **Forgot PIN? Reset with Password** CTA (`currentPassword`, `newPin`, `confirmPin` — clears any lockout per `ADR-011`), and **Disable PIN** CTA (`currentPassword` only — clears any lockout).<br/>• **When Locked (`pinLockedUntil > now`)**: Displays amber lockout banner with live countdown until unlock, disables **Change PIN**, and keeps **Reset with Password** and **Disable PIN** available so forgotten PINs never cause permanent lockout. |
| **4. Account Password Card** *(`ADR-013`, `[NEW-BE-PROPOSED]`)* | **Change Account Password** expander/form (`currentPassword`, `newPassword` with live 5-rule strength checklist matching `RegisterDto`, `confirmNewPassword`). Calls `PATCH /auth/password` and updates stored Bearer JWT without forcing logout. |
| **5. Appearance & Session Card** | Dark (default) / Light theme selector (`finguard-theme`, `ADR-012`), active session note (*"Protected by 1-hour Bearer JWT session"*), and full-width tonal danger **Sign Out** button. |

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
