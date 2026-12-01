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

MoMo-style 5-zone single-glance hierarchy (`ADR-014`) rendered in FinGuard's Obsidian Dark / Warm Alabaster Light + Champagne Gold design system:

| Component | Description |
| :--- | :--- |
| **Zone 1 · Compact Profile Header** | Left: clickable user initials avatar (`/me`), `"Good day, {firstName}"` greeting, and email + live wallet status dot. Right: manual **Sync/Refresh** button and mobile Theme toggle (no duplicate `My QR` button in header since `My QR` sits in the 4-tile action strip directly below). |
| **Frozen Wallet Alert Banner** *(conditional)* | Full-width high-contrast `--danger` / amber-tinted banner when `wallet.status === 'FROZEN'`: *"Your wallet is currently frozen. You can view your balance and transaction history, but top-ups and transfers are disabled."* |
| **Zone 2 · VND Balance Hero Card** | Primary elevated surface (`SpotlightCard` with gold accent border) displaying: **Available Balance** label, **Eye Mask Toggle** (`aria-pressed`), exact formatted integer VND balance in large `DM Mono` tabular numerals (or `•••••• VND` when hidden), `VND` currency pill, `ACTIVE` / `FROZEN` status badge, and compact daily outgoing transfer cap subtitle. |
| **Zone 3 · Minimalist 4-Tile Core Action Strip** | MoMo-style equal-width **4-column core utility strip** with bare icons and short 1-line labels (**Top Up** → `/top-up`, **Send** → `/transfer`, **Scan** → `/qr/scan`, **My QR** → `/qr/receive`) — single canonical home-screen trigger for each money action (no duplicate buttons repeated in empty states or header). When `FROZEN`, `Top Up`, `Send`, and `Scan` display a bare lock indicator while remaining navigable to their `ActiveWalletGuard` lock view; `My QR` stays fully openable. |
| **Zone 4 · Financial Summary & Quick Send** *(right column on desktop `>= 1024px`, stacked below on mobile)* | **Financial Summary Card**: Wallet Identity (`Wallet ID`, `VND`, `Role`), period **Money In / Money Out** cashflow summary (derived from ledger rows), and **Daily Transfer Cap** progress bar. Plus 1-tap **Quick Send** recent contact avatars (clicking jumps straight to `SCR-05` Step 2 via server `recipient-lookup`, `ADR-013`, without duplicating a `Send Money` link). |
| **Get Started Checklist** *(conditional — new `0 VND` wallet)* | Compact dismissible onboarding card for brand-new empty wallets guiding key first actions (Share Receive QR / Top Up via VietQR / Review Limits & Security, `ADR-013`). |
| **Pending Top-Up Resume Banner** *(conditional)* | Shown when `activePendingPayment !== null` and unexpired: gold-tinted surface displaying order amount (`500,000 VND`), `orderCode`, live countdown (`11:42 left`), and a **Resume Payment →** CTA navigating to `SCR-04`. |
| **Zone 5 · Recent Activity Feed** | Section header (**Recent Transactions** + **View All →** link to `/activity`) followed by up to `8` compact `WalletTransaction` rows (type icon, label, counterparty/description, timestamp, signed `DM Mono` VND amount, and `balanceAfter`). Clicking any row opens the **Transaction Receipt Drawer** (`SCR-08`). |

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
| **Empty (New Wallet)** | Balance displays `0 VND`; Recent Activity shows clean empty card (*"No transactions yet. Your transfers and top-ups will appear here as soon as you make your first transaction."*) without duplicating the `Top Up` / `My QR` buttons from the Quick Access strip directly above |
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
