# SCR-08: Activity (Ledger History & Top-Up Orders) and Receipt Drawer

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.2 & §2.3](../ApiContracts.md#22-wallet--ledger-module-srcwallet--schema-ready--new-be-proposed)
> **SRS Traceability**: `UC-06`, `UC-10` · `FR-HIS-01`–`05`

---

## 1. Route & Access Guards
- **Route**: `/activity`
- **Query Params**:
  - `?tab=ledger|payments` (default: `ledger`)
  - `?tx=<transactionId>` (auto-opens the **Transaction Receipt Drawer** for deep-linked receipts)
  - `?type=TOP_UP|TRANSFER_IN|TRANSFER_OUT|REFUND|ADJUSTMENT` (optional filter)
  - `?status=CREATED|PENDING|PAID|FAILED|CANCELLED|EXPIRED` (optional filter on `payments` tab)
- **Entry Guard**: `AuthGuard` (fully readable even when `wallet.status === 'FROZEN'`).

---

## 2. Layout & UI Components

### 2.1 Main Activity View (`max-width: 960px`)

| Component | Description |
| :--- | :--- |
| **Header & Primary Tabs** | Page title **Activity** + segmented tabs: **Wallet Ledger** (`WalletTransaction` — all balance-affecting entries) and **Top-Up Orders** (`Payment` — all SePay attempts including `PENDING`, `EXPIRED`, `CANCELLED`, `FAILED`). |
| **Period Cashflow Summary Strip** | MoMo-style horizontal summary bar displaying **Money In** (`+X VND`, emerald), **Money Out** (`-Y VND`, neutral/danger), and **Net** for the active ledger view (`ADR-014`). |
| **Filter Bar (Ledger Tab)** | Type filter chips (`All`, `Top-Up`, `Received`, `Sent`, `Refund`, `Adjustment`), Date Range picker (`From` / `To`), Search box (matches `referenceId` or memo/description, 300ms debounce), and **Clear Filters** button. |
| **Filter Bar (Top-Up Orders Tab)** | Status filter chips (`All`, `Pending`, `Paid`, `Expired`, `Cancelled`, `Failed`). |
| **Date-Grouped Ledger List** | Chronological list grouped under sticky date headers (`Today`, `Yesterday`, `Nov 28, 2026`). Each row displays: type icon, title (`Top-Up via SePay`, `Sent to Minh Tran`, `Received from Alex`, `Admin Refund`, `Balance Adjustment`), memo snippet, time (`HH:mm`), signed `DM Mono` VND amount (`+500,000 VND` / `-250,000 VND`), and subtle `Bal: 1,250,000 VND`. |
| **Top-Up Orders List** | Each card/row shows `orderCode` (`DM Mono`), VND amount, `PaymentStatus` pill badge, `createdAt` / `paidAt` / `expiresAt`, and an inline **Resume Payment →** CTA on unexpired `CREATED`/`PENDING` rows (navigating to `SCR-04`) or **View Details** on terminal rows. |
| **Pagination Controls** | Page info (`Showing 1–20 of 42`) + **Previous** / **Next** buttons (`limit = 20`). |

### 2.2 Transaction Receipt Drawer / Modal (`?tx=:id`)

Slide-over right drawer on desktop (`>= 860px`) / bottom sheet or full modal on mobile (`< 860px`):

| Field | Display Format |
| :--- | :--- |
| **Status & Type Header** | Type badge (`TOP_UP`, `TRANSFER_IN`, `TRANSFER_OUT`, `REFUND`, `ADJUSTMENT`) + large signed `DM Mono` VND amount |
| **Counterparty / Source** | For `TRANSFER_IN`/`TRANSFER_OUT`: Counterparty `fullName` + `email`; for `TOP_UP`: `SePay Bank Transfer` + `orderCode`; for `REFUND`/`ADJUSTMENT`: `FinGuard Administration` |
| **Balance Audit Block** | Three tabular rows: **Balance Before** (`balanceBefore`), **Transaction Amount** (`+amount` when `direction === 'CREDIT'`, `-amount` when `direction === 'DEBIT'`; wire `amount` is always positive `> 0` per `ADR-010`), **Balance After** (`balanceAfter`) — visually demonstrating ledger immutability |
| **Reference & Metadata** | **Transaction ID** (`id`, copyable), **Reference Type** (`referenceType`), **Reference ID** (`referenceId`, copyable), **Timestamp** (`createdAt`), and **Memo / Description** (`description` or `—`) |
| **Actions** | **Save Receipt PNG** (exports clean client-side PNG receipt per `ADR-013`) + **Send Again** (shown on `TRANSFER_OUT`/`TRANSFER_IN` entries when wallet is `ACTIVE`, jumping to `SCR-05` Step 2 via fresh `recipient-lookup`) + **Copy Receipt Reference** (copies Transaction ID + Reference ID) + **Close** (`Esc` key supported) |

---

## 3. Validation Rules
- Date filter: `from <= to`; invalid range shows inline helper text and blocks malformed query.
- Search keyword trimmed; max `100` chars.
- Receipt `:id` must belong to caller's wallet (enforced server-side; `404` renders clean *"Receipt not found"* inside drawer).

---

## 4. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **Loading (List / Filter Change)** | Row skeletons matching list item height; filter controls remain interactive |
| **Empty (No Transactions Ever)** | Ledger tab: *"No ledger entries yet."* + **Top Up Wallet** CTA. Top-Up tab: *"No top-up orders yet."* + **Create Top-Up** CTA |
| **Empty (Filter Zero Match)** | *"No records match your current filters."* + **Reset Filters** button |
| **Error (API Failure)** | Inline error alert + **Retry** button |
| **Receipt Drawer Loading / Error** | Instant drawer open with skeleton while fetching `GET /wallet/transactions/:id`; `404` shows clean error + **Close** |

---

## 5. Backend API Contract Bindings

| Call | Endpoint | Tag | Query / Params | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| List Ledger Entries | `GET /wallet/transactions` | `[SCHEMA-READY]` | `page`, `limit`, `type?`, `from?`, `to?`, `search?` | `200 { items, pagination }`; `400`; `401` |
| Get Ledger Receipt | `GET /wallet/transactions/:id` | `[SCHEMA-READY]` | `:id` (UUID) | `200 { ...transaction, orderCode? }`; `401`; `404 RESOURCE_NOT_FOUND` |
| List Top-Up Orders | `GET /payments` | `[SCHEMA-READY]` | `page`, `limit`, `status?` | `200 { items, pagination }`; `400`; `401` |
