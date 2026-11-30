# FinGuard — Non-Functional Requirements

> **Parent**: [SRS Index](./README.md) | **Related**: [Overview](./Overview.md) · [FunctionalRequirements](./FunctionalRequirements.md) · [README.md](../../README.md)

These non-functional requirements encode FinGuard's mandatory safety rules from [README.md](../../README.md), P2S security testing posture, financial integrity guarantees, performance budgets, and UI/UX standards.

---

## 1. Security & P2S Invariants (`NFR-SEC`)

| ID | Requirement | Verification Target |
| :--- | :--- | :--- |
| **NFR-SEC-01 (Strict Ownership / IDOR Prevention)** | Every user-scoped resource (`Wallet`, `Payment`, `Transfer`, `WalletTransaction`) shall be queried and mutated strictly using the authenticated `user.id` derived from the verified JWT—never trusting client-supplied `userId`, `senderWalletId`, or `walletId` for ownership. Accessing another user's payment or transaction ID shall return `403` or `404` without leaking existence or data. | `src/wallet`, `src/payments`, `src/transfers` |
| **NFR-SEC-02 (Server-Side Authority)** | Client-side validation (limits, balance checks, frozen wallet disabled buttons, hidden Admin links, QR payload contents) is UX convenience only. The backend shall independently enforce `User.status`, `Wallet.status`, `User.role`, `amount` bounds, `balance >= amount`, daily caps, and Transaction PIN on every write request. | All BE controllers & services |
| **NFR-SEC-03 (Zero Secret Exposure)** | `SEPAY_API_TOKEN`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_BANK_ACCOUNT_XID` (if sensitive), `JWT_SECRET`, `passwordHash`, and `transactionPinHash` shall never appear in API responses, OpenAPI examples, error payloads, or frontend bundles. | [README.md](../../README.md) Safety Rules |
| **NFR-SEC-04 (Recipient Lookup Enumeration Control)** | The P2P recipient lookup endpoint (`FR-TRF-01`) shall require authentication, enforce strict per-user/IP rate limiting (e.g., `<= 20 req/min`), and return only minimal confirmation fields (`walletId`, `fullName`, eligibility flag)—never returning `balance`, `role`, `createdAt`, or distinguishing `SUSPENDED` vs. non-existent accounts if undesired. | `ADR-002` |
| **NFR-SEC-05 (Strict Input Whitelisting & XSS Safety)** | Backend retains global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Frontend shall render all user-supplied strings (`fullName`, `email`, transfer `note`, admin audit `description`, decoded QR strings) as escaped plain text—never via `dangerouslySetInnerHTML`. | [src/main.ts](../../src/main.ts), `frontend/` |
| **NFR-SEC-06 (Webhook Integrity)** | Inbound SePay webhooks shall verify cryptographic signature/secret against `rawBody` (`NestFactory.create(AppModule, { rawBody: true })`) using constant-time comparison before mutating any database state. | `src/sepay`, [src/main.ts](../../src/main.ts) |
| **NFR-SEC-07 (Production Safety of `test-support`)** | Any deterministic seed/reset endpoints in `src/test-support` shall be unconditionally disabled when `NODE_ENV === 'production'` (and omitted from production UI). | [README.md](../../README.md) Safety Rules |
| **NFR-SEC-08 (Session Hardening Roadmap)** | MVP uses 1h Bearer JWT stored via Zustand `persist` (`localStorage`). Before public production launch, sessions shall migrate to `HttpOnly`, `Secure`, `SameSite` cookies with refresh-token rotation and explicit token revocation. | [README.md](../../README.md) |

---

## 2. Financial Integrity & Concurrency (`NFR-FIN`)

| ID | Requirement | Verification Target |
| :--- | :--- | :--- |
| **NFR-FIN-01 (Exact `BigInt` VND Arithmetic)** | All monetary amounts and balances shall be stored as PostgreSQL `BIGINT` (`BigInt` in Prisma, `0` decimal places, `VND` only) and serialized as base-10 strings in JSON. Neither backend nor frontend shall use IEEE-754 floating-point math (`Number` arithmetic) on monetary calculations that can overflow `MAX_SAFE_INTEGER` or introduce rounding error. | [prisma/schema.prisma](../../prisma/schema.prisma), [src/main.ts](../../src/main.ts) |
| **NFR-FIN-02 (Atomic Balance + Immutable Ledger)** | Every balance mutation (`TOP_UP`, `TRANSFER_OUT`, `TRANSFER_IN`, `REFUND`, `ADJUSTMENT`) shall execute inside a single PostgreSQL transaction that updates `Wallet.balance` and inserts the corresponding `WalletTransaction` record(s) with exact `balanceBefore` and `balanceAfter`. `WalletTransaction` rows shall never be updated or deleted. | [README.md](../../README.md), `WalletTransaction` |
| **NFR-FIN-03 (Double-Spend & Deadlock Prevention)** | Concurrent P2P transfers or debit adjustments against the same wallet shall be serialized via row-level locking (`SELECT ... FOR UPDATE` in ascending `wallet.id` order for transfers) so concurrent requests can never overdraw `Wallet.balance < 0` or deadlock on reciprocal transfers (`A → B` and `B → A` simultaneously). | `src/transfers`, `src/wallet` |
| **NFR-FIN-04 (End-to-End Idempotency)** | Every external webhook (`ProcessedWebhook` unique `(provider, providerEventId)`) and every money-moving write endpoint (`Payment.idempotencyKey`, `Transfer.idempotencyKey`, Admin adjustment `idempotencyKey`) shall be strictly idempotent. Replaying the same key with identical payload returns the original outcome; replaying with a different payload returns a conflict error. | [prisma/schema.prisma](../../prisma/schema.prisma), [README.md](../../README.md) |
| **NFR-FIN-05 (Ledger Conservation Invariant)** | For every `Wallet`, the latest `WalletTransaction.balanceAfter` shall always equal `Wallet.balance` (or `0` when no transactions exist). For every `COMPLETED` `Transfer`, `TRANSFER_OUT.amount === TRANSFER_IN.amount === Transfer.amount`. | Reconciliation & P2S tests |

---

## 3. Performance & Polling Budgets (`NFR-PERF`)

| ID | Requirement | Target |
| :--- | :--- | :--- |
| **NFR-PERF-01 (Interactive API Latency)** | Standard authenticated reads (`GET /auth/me`, `GET /wallet`, `GET /wallet/transactions`, recipient lookup) shall target p95 `< 300 ms` locally; atomic P2P transfers (`POST /transfers`) shall target p95 `< 500 ms`. | Local / staging baseline |
| **NFR-PERF-02 (Axios Request Timeout)** | Frontend API client maintains a bounded timeout (`10,000 ms` default in [api-client.ts](../../frontend/src/lib/api-client.ts); up to `15,000 ms` for SePay upstream creation) and surfaces explicit timeout recovery UI rather than hanging indefinitely. | `frontend/src/lib/api-client.ts` |
| **NFR-PERF-03 (Bounded Top-Up Polling)** | Active top-up checkout polling (`FR-TOP-06`) shall run at `3–5 s` intervals only while the checkout view is mounted and `status ∈ {CREATED, PENDING}`, pause or slow to `>= 15 s` when `document.hidden === true`, stop immediately on terminal states or unmount, and prevent overlapping in-flight poll requests. | `ADR-004` |
| **NFR-PERF-04 (Pagination Ceiling)** | Ledger, Top-Up Orders, and Admin user list endpoints shall enforce bounded page sizes (default `20`, max `100` records per page) utilizing existing DB indexes (`@@index([walletId, createdAt])`, `@@index([senderWalletId, createdAt])`, `@@index([receiverWalletId, createdAt])`). | `prisma/schema.prisma` |

---

## 4. Usability, Responsive Design & Accessibility (`NFR-UX`)

| ID | Requirement | Source |
| :--- | :--- | :--- |
| **NFR-UX-01 (Visual Identity & Typography)** | Retain FinGuard's warm-black-gold dark design system via Tailwind CSS 4 `@theme` tokens and CSS variables (`--bg: #0c0a08`, `--surface: #181512`, `--surface-2: #211d19`, `--ink: #ffffff`, `--muted: #aaa49e`, `--action: #c9a45a`, `--danger: #ff8276`, `--success: #5dd39e`, `--warning: #e5b85c`, `Instrument Sans` body + `DM Mono` tabular numerals for all VND amounts, VA numbers, order codes, and IDs). | [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md), [styles.css](../../frontend/src/styles.css) |
| **NFR-UX-02 (Responsive Mobile-First + Desktop Layout)** | Support mobile viewports (`>= 320px`, bottom navigation bar, single-column stacked transaction steps, zero horizontal scroll) and desktop viewports (`>= 860px`, persistent sidebar navigation + centered transaction workspace / split review layouts). | [frontend/DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md) |
| **NFR-UX-03 (Accessibility Baseline)** | Preserve keyboard navigation, visible `:focus-visible` gold outlines, skip-to-content links, semantic landmarks (`main`, `nav`, `section`), `role="alert"` on errors, `aria-live="polite"` on top-up status transitions, and WCAG AA contrast (`>= 4.5:1`) for all primary text and interactive labels. | [frontend/src/styles.css](../../frontend/src/styles.css) |
| **NFR-UX-04 (QR Contrast Safety)** | Both SePay VietQR and FinGuard Personal QR codes shall always be rendered on a solid white quiet-zone container (`#ffffff` padding `>= 16px`) inside the dark theme so mobile camera scanners decode them reliably. | MoMo / QR usability standard |
| **NFR-UX-05 (Voice & Copy Consistency)** | All UI copy shall be in clear, concise **English**—technical and direct, exact rather than cold, zero marketing fluff or invented claims, consistent terminology matching [Glossary.md](./Glossary.md). | `ADR-008`, [DESIGN_PLAN.md](../../frontend/DESIGN_PLAN.md) |

---

## 5. Observability, Auditability & Maintainability (`NFR-OPS`)

| ID | Requirement | Source |
| :--- | :--- | :--- |
| **NFR-OPS-01 (OpenAPI / Swagger Documentation)** | Every new NestJS endpoint added for Wallet, Payments, Transfers, Security, and Admin shall carry complete `@nestjs/swagger` decorators so `/api` and `/api-json` stay authoritative for both FE and P2S consumers. | [src/main.ts](../../src/main.ts) |
| **NFR-OPS-02 (Structured Audit Trail)** | All financial events (`Payment`, `Transfer`, `WalletTransaction`, `ProcessedWebhook`) and Admin governance actions (freeze/unfreeze, suspend/reactivate, manual refund/adjustment) shall be traceable by unique UUIDs, timestamps, actor IDs, and mandatory audit reasons. | `ADR-005` |
| **NFR-OPS-03 (Clean Module Boundaries)** | Backend code shall keep isolated NestJS modules (`auth`, `wallet`, `payments`, `transfers`, `sepay`, `test-support`, plus proposed `security`/`admin`) with no circular dependencies or external infrastructure dependencies (no Redis/WebSockets required for v1). | [PART_1_WORKLOG.md](../PART_1_WORKLOG.md) |
| **NFR-OPS-04 (Automated Verification)** | Frontend shall compile cleanly with `npm run frontend:build` (`tsc -b && vite build`), and backend flows shall be covered by integration tests following the existing `test/auth-flow.cjs` pattern (`npm test`). | [package.json](../../package.json) |
