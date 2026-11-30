# SCR-10: Minimal Admin Web Console

> **Parent**: [Basic Design Index](../README.md) | **Screenflow**: [Screenflow.md](../Screenflow.md) | **API**: [ApiContracts.md §2.6](../ApiContracts.md#26-minimal-admin-console-module-srcadmin--new-be-proposed)
> **SRS Traceability**: `UC-13`, `UC-14`, `UC-15`, `UC-16` · `FR-ADM-01`–`06` · `ADR-005`

---

## 1. Routes & Access Guards
- **Routes**:
  - `/admin` — User & Wallet Directory (Search & Filter)
  - `/admin/users/:userId` — Target User & Wallet Operations Workspace
- **Entry Guards**:
  - `AuthGuard`
  - `AdminRoleGuard` (`user.role === 'ADMIN'`). Standard `USER` visiting `/admin*` sees a **403 Access Denied** screen with **Back to Wallet Home** CTA. Backend independently enforces `AdminRoleGuard` (`403 ADMIN_REQUIRED`) on every `/admin/*` endpoint.

---

## 2. Layout & UI Components

### 2.1 User & Wallet Directory (`/admin`)

| Component | Description |
| :--- | :--- |
| **Header** | Title **Admin Console** + `ADMIN` role pill + subtitle *"User governance, wallet freeze controls, and audited manual adjustments."* |
| **Search & Filter Bar** | Search input (matches `email`, `fullName`, or `walletId`, 300ms debounce) + `UserStatus` dropdown (`All`, `ACTIVE`, `SUSPENDED`) + `WalletStatus` dropdown (`All`, `ACTIVE`, `FROZEN`). |
| **Users & Wallets Table** | Responsive table (cards on mobile `< 860px`) displaying: **User** (`fullName` + `email`), **Role** (`USER`/`ADMIN`), **User Status** pill, **Wallet Balance** (`DM Mono` VND), **Wallet Status** pill, **Created At**, and **Inspect →** action link. |
| **Pagination Bar** | Standard `page` / `limit = 20` controls. |

### 2.2 Target User & Wallet Detail Workspace (`/admin/users/:userId`)

| Component | Description |
| :--- | :--- |
| **Back Breadcrumb & Summary Header** | `← All Users`, target `fullName`, `email`, `userId`, `walletId` (copyable), live VND balance (`DM Mono`), `UserStatus` pill, and `WalletStatus` pill. |
| **Governance Action Bar** | Four audited operator controls (enforcing segregation of duties per `ADR-011` — all actions disabled with tooltip when `targetUser.id === currentAdmin.id`; Freeze, Suspend, and Reset PIN also disabled when `targetUser.role === 'ADMIN'`):<br/>1. **Freeze Wallet** / **Unfreeze Wallet** (opens Freeze/Unfreeze Modal)<br/>2. **Suspend User** / **Reactivate User** (opens Suspend/Reactivate Modal)<br/>3. **Reset User PIN** (visible/enabled when `targetUser.hasTransactionPin === true`; opens Reset PIN Modal)<br/>4. **Post Refund / Adjustment** (opens Adjustment Modal) |
| **Target Inspection Tabs (Paginated)** | Three paginated tabs (`limit = 20`):<br/>1. **Wallet Ledger** (`GET /admin/wallets/:walletId/transactions`) with type/date/search filters<br/>2. **Top-Up Orders** (`GET /admin/wallets/:walletId/payments`) with status filter<br/>3. **Audit History** (`GET /admin/users/:userId/audit-logs`) showing all prior admin freeze/suspend/PIN-reset/adjustment actions, acting admin name/email, timestamp, and reason |

### 2.3 Admin Action Modals

1. **Freeze / Unfreeze Wallet Modal**:
   - Displays target user name, `walletId`, status transition (`ACTIVE → FROZEN` or `FROZEN → ACTIVE`), mandatory **Audit Reason** textarea (`10..250` chars), and confirm CTA.
2. **Suspend / Reactivate User Modal**:
   - Displays impact note (*"Suspending immediately invalidates this user's active session on their next API request."*), mandatory **Audit Reason** (`10..250` chars), and confirm CTA.
3. **Reset User PIN Modal (`ADR-011`)**:
   - Displays impact note (*"Clears the user's Transaction PIN and any active lockout so they can transfer or set a new PIN."*), mandatory **Audit Reason** (`10..250` chars), and confirm CTA.
4. **Post Manual Refund / Adjustment Modal**:
   - **Type** radio: `REFUND` (locks Direction to `CREDIT`) or `ADJUSTMENT` (allows `CREDIT` or `DEBIT`).
   - **Amount**: positive integer VND input (`DM Mono`).
   - **Projected Balance Preview**: Live calculation showing `Current Balance → Projected Balance After` (inline warning if `DEBIT` exceeds current balance).
   - **Reference Type** (select: `PAYMENT`, `TRANSFER`, `SUPPORT_TICKET`, `MANUAL`) & **Reference ID** (string `1..100` chars).
   - **Audit Description / Reason**: mandatory (`10..250` chars).
   - Binds a fresh UUID v4 `idempotencyKey` per confirmation attempt to prevent duplicate admin postings on retry.

---

## 3. Validation Rules

| Action / Field | Client Validation | Backend Validation (`[NEW-BE-PROPOSED]`) |
| :--- | :--- | :--- |
| `reason` (Freeze / Suspend / Reset PIN) | Required; trimmed `10..250` chars | `@Length(10, 250)` |
| Segregation of duties (`ADR-011`) | Disable all mutating buttons on self; disable Freeze/Suspend/Reset-PIN on fellow `ADMIN` | Reject self-target with `403 ADMIN_SELF_ACTION_FORBIDDEN`; reject Admin target with `403 ADMIN_TARGET_FORBIDDEN` |
| Adjustment `type` & `direction` | `REFUND` forces `CREDIT`; `ADJUSTMENT` allows `CREDIT \| DEBIT` | Enforced in DTO/service (`400`) |
| Adjustment `amount` | Positive integer VND (`> 0`); if `DEBIT`, `BigInt(amount) <= BigInt(targetWallet.balance)` | Authoritatively checked under row lock (`422 INSUFFICIENT_BALANCE` if `balanceAfter < 0`) |
| Adjustment `description` & `referenceId` | `description` `10..250` chars; `referenceId` `1..100` chars | Enforced in DTO (`400`) |
| Adjustment `idempotencyKey` | UUID v4 generated per submit, reused on timeout retry | Enforced unique (`409 IDEMPOTENCY_KEY_CONFLICT` on mismatched payload) |

---

## 4. UI States Matrix

| State | Behavior |
| :--- | :--- |
| **403 Access Denied (`USER` role)** | Dedicated Access Denied card (*"Administrator role required to access this workspace."*) + **Back to Wallet Home** button |
| **Loading (Directory / Detail)** | Table row skeletons / detail header skeletons |
| **Empty Search Results** | *"No users or wallets matched your search criteria."* + **Reset Filters** |
| **Submitting Governance Modal** | Modal inputs disabled, CTA spinner active, backdrop click locked |
| **Error (`400` / `403` / `404` / `409` / `422`)** | Inline `role="alert"` inside modal or page header without losing typed reason/reference |
| **Success** | Closes modal, shows confirmation toast, immediately refreshes `GET /admin/users/:userId` so updated status, balance, and new ledger row appear immediately |

---

## 5. Backend API Contract Bindings

| Call | Endpoint | Tag | Request / Query | Expected Responses |
| :--- | :--- | :--- | :--- | :--- |
| Search Users & Wallets | `GET /admin/users` | `[NEW-BE-PROPOSED]` | `page`, `limit`, `search?`, `userStatus?`, `walletStatus?` | `200 { items, pagination }`; `401`; `403 ADMIN_REQUIRED` |
| Inspect User & Wallet Summary | `GET /admin/users/:userId` | `[NEW-BE-PROPOSED]` | `:userId` (UUID) | `200 { user, wallet }`; `401`; `403`; `404` |
| Target Wallet Ledger | `GET /admin/wallets/:walletId/transactions` | `[NEW-BE-PROPOSED]` | `page`, `limit`, `type?`, `from?`, `to?`, `search?` | `200 { items, pagination }`; `401`; `403`; `404` |
| Target Top-Up Orders | `GET /admin/wallets/:walletId/payments` | `[NEW-BE-PROPOSED]` | `page`, `limit`, `status?` | `200 { items, pagination }`; `401`; `403`; `404` |
| Target Audit History | `GET /admin/users/:userId/audit-logs` | `[NEW-BE-PROPOSED]` | `page`, `limit` | `200 { items, pagination }`; `401`; `403`; `404` |
| Freeze / Unfreeze Wallet | `PATCH /admin/wallets/:walletId/status` | `[NEW-BE-PROPOSED]` | `{ status: "ACTIVE"\|"FROZEN", reason }` | `200 { wallet }`; `400`; `401`; `403 ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`; `404` |
| Suspend / Reactivate User | `PATCH /admin/users/:userId/status` | `[NEW-BE-PROPOSED]` | `{ status: "ACTIVE"\|"SUSPENDED", reason }` | `200 { user }`; `400`; `401`; `403 ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`; `404` |
| Reset User PIN | `POST /admin/users/:userId/reset-pin` | `[NEW-BE-PROPOSED]` | `{ reason }` | `200 { user: { id, hasTransactionPin: false, pinLockedUntil: null } }`; `400`; `401`; `403 ADMIN_SELF_ACTION_FORBIDDEN` / `ADMIN_TARGET_FORBIDDEN`; `404` |
| Post Refund / Adjustment | `POST /admin/wallets/:walletId/adjustments` | `[NEW-BE-PROPOSED]` | `{ type, direction, amount, referenceType, referenceId, description, idempotencyKey }` | `201 { wallet, transaction }`; `400`; `401`; `403 ADMIN_SELF_ACTION_FORBIDDEN`; `404`; `409 IDEMPOTENCY_KEY_CONFLICT`; `422 INSUFFICIENT_BALANCE` |
