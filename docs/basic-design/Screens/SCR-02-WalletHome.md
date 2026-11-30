# SCR-02: Wallet Home Dashboard

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.2](../ApiContracts.md#22-wallet--ledger-module-srcwallet--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-04`, `UC-06`, `UC-12` · `FR-WAL-01`–`06` · `FR-ERR-01`

---

## 1. Route & Access Guards
- **Route**: `/`
- **Entry Guard**: `AuthGuard` (requires active authenticated session).
- **Data Hydration on Mount**: Fetches `GET /wallet` (authoritative source per `ADR-009`, syncing live `wallet` status/balance back into `useAuthStore`) and `GET /wallet/transactions?page=1&limit=8` in parallel.

---

## 2. Layout & UI Components

MoMo-style single-glance hierarchy rendered in FinGuard's warm-black-gold design system:

| Component | Description |
| :--- | :--- |
| **Greeting Header** | Displays `"Welcome back, {fullName}"`, masked/plain email subtitle, manual **Refresh** icon button, and (on mobile for `ADMIN` users) an **Admin Console** badge link. |
| **Frozen Wallet Alert Banner** *(conditional)* | Full-width high-contrast `--danger` / amber-tinted banner when `wallet.status === 'FROZEN'`: *"Your wallet is currently frozen. You can view your balance and transaction history, but top-ups and transfers are disabled."* |
| **VND Balance Hero Card** | Primary elevated surface (`--surface` with subtle gold accent border) displaying: **Available Balance** label, **Eye Mask Toggle** (`aria-pressed`), exact formatted integer VND balance in large `DM Mono` tabular numerals (or `•••••• VND` when hidden), `VND` currency pill, `ACTIVE` / `FROZEN` status badge, and compact daily outgoing transfer usage subtitle (*"Daily transfer remaining: 99,500,000 VND"*). |
| **Quick Action Strip** | Inline pill/grid actions inside Balance Hero (**Add Money**, **Send**, **Scan QR**, **My QR**). When `FROZEN`, **Add Money**, **Send**, and **Scan QR** display locked visual state + helper tooltip while **My QR** stays openable (showing receive-blocked warning inside `SCR-06`). |
| **Quick Send Contacts & Wallet Summary** *(right column on desktop `>= 1040px`, stacked below on mobile)* | 1-tap **Quick Send** recent contact avatars (clicking jumps straight to `SCR-05` Step 2 with fresh server `recipient-lookup`) + honest **Wallet Summary** showing Money In / Money Out (computed from ledger rows) and Daily Transfer Limit progress bar (`ADR-013`). |
| **Get Started Checklist** *(conditional — new `0 VND` wallet)* | Compact dismissible onboarding card for brand-new empty wallets guiding two actions: **Add your first VND via VietQR** (`SCR-03`) and **Set up optional 6-digit Transfer PIN** (`SCR-09`) (`ADR-013`). |
| **Pending Top-Up Resume Banner** *(conditional)* | Shown when `activePendingPayment !== null` and unexpired: gold-tinted surface displaying order amount (`500,000 VND`), `orderCode`, live countdown (`11:42 left`), and a **Resume Payment →** CTA navigating to `SCR-04`. |
| **Recent Activity Section** | Section header (**Recent Activity** + **View All →** link to `/activity`) followed by up to `8` compact `WalletTransaction` rows (type icon, label, counterparty/description, relative/formatted timestamp, signed `DM Mono` VND amount, and `balanceAfter`). Clicking any row opens the **Transaction Receipt Drawer** (`SCR-08`). |

---

## 3. Displayed Data & Formatting

| Data Field | Source | Formatting Rule |
| :--- | :--- | :--- |
| `wallet.balance` | `GET /wallet` | Base-10 integer string → comma-grouped integer + `VND` (`0 VND`, `1,250,000 VND`), masked as `•••••• VND` when hidden (`localStorage` key `finguard-hide-balance`) |
| `wallet.status` | `GET /wallet` | Pill badge: `ACTIVE` (emerald/gold muted) vs. `FROZEN` (`--danger`) |
| `limits.transferDailyRemaining` | `GET /wallet` | Compact mono string below balance card |
| `activePendingPayment` | `GET /wallet` | Amount + `orderCode` + live `mm:ss` countdown against `expiresAt` |
| `items[]` (recent ledger) | `GET /wallet/transactions?limit=8` | `CREDIT` → `+X VND` (`--success`); `DEBIT` → `-X VND` (`--ink` / `--danger`) |

---

## 4. User Actions & Navigation

| Action | Trigger | Destination / Effect |
| :--- | :--- | :--- |
| **Toggle Balance Visibility** | Click Eye icon on Balance Card | Persists boolean in `localStorage`; masks/unmasks balance immediately |
| **Refresh Dashboard** | Click Refresh icon | Re-fetches `GET /wallet` and `GET /wallet/transactions?limit=8` |
| **Top Up** | Click Top Up tile (`ACTIVE` wallet) | Navigate to `SCR-03` (`/top-up`) |
| **Transfer** | Click Transfer tile (`ACTIVE` wallet) | Navigate to `SCR-05` (`/transfer`) |
| **Scan QR** | Click Scan QR tile (`ACTIVE` wallet) | Navigate to `SCR-07` (`/qr/scan`) |
| **My QR** | Click My QR tile | Navigate to `SCR-06` (`/qr/receive`) |
| **Resume Payment** | Click Resume CTA on Pending Banner | Navigate to `SCR-04` (`/top-up/:paymentId`) |
| **View All Activity** | Click **View All** link | Navigate to `SCR-08` (`/activity`) |
| **Open Receipt** | Click any Recent Activity row | Open Receipt Drawer (`GET /wallet/transactions/:id`) or navigate to `/activity?tx=:id` |

---

## 5. Validation Rules
- Read-only dashboard screen; no form inputs.
- Wallet status guard: UI disables money-moving quick actions if `wallet.status === 'FROZEN'` (backend still enforces `403 WALLET_FROZEN` authoritatively).

---

## 6. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading (Initial)** | Skeleton placeholders matching Balance Card height, 4 quick action tiles, and 5 ledger rows (zero layout shift) |
| **Empty (New Wallet)** | Balance displays `0 VND`; Recent Activity shows clean empty card (*"No transactions yet. Top up your VND wallet to get started."*) with **Top Up Now** primary button |
| **Error (API Failure)** | Partial-failure tolerant: if `/wallet` fails, render error card with **Retry** button; if only recent transactions fail, keep Balance Card live and show inline retry card inside Recent Activity |
| **Success (Active)** | Full interactive dashboard; shows Pending Top-Up Banner if applicable |
| **Special (`FROZEN`)** | Persistent Frozen Wallet Alert Banner; Top Up, Transfer, Scan QR show locked state; Balance & Activity remain fully readable |

---

## 7. Backend API Contract Bindings

| Call | Endpoint | Tag | Expected Responses |
| :--- | :--- | :--- | :--- |
| Wallet Summary & Limits | `GET /wallet` | `[SCHEMA-READY]` + `[NEW-BE-PROPOSED]` | `200 { wallet, limits, security, activePendingPayment }`; `401` |
| Recent Ledger Preview | `GET /wallet/transactions?page=1&limit=8` | `[SCHEMA-READY]` | `200 { items, pagination }`; `401` |
| Receipt Detail *(on row tap)* | `GET /wallet/transactions/:id` | `[SCHEMA-READY]` | `200 { ...transaction }`; `401`; `404` |
