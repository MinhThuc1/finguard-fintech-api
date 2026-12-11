# 00 — FlowGuard Finance: Product, Business & Technical Master Reference

**Status:** proposed implementation specification v1.0 · consolidated edition · 2026-12-11.  
**Audience:** frontend and backend developers, product owners and integration reviewers.  
**Working name:** FlowGuard Finance (rename freely).

> Start with Part I to understand the product and find your implementation task. Part II is the technical master reference, not optional background: consult its relevant sections before implementing provider integrations, financial state changes or access controls. Part III defines delivery and validation. P2S is an independent workstream, not a dependency or delivery gate for the fintech team.

**Authority:** `00` defines scope and architecture; `01` physical data; `02` transitions; `03` invariants; `04` application/API contracts; `05` use cases; `06` enums/DTOs; `07` journeys; `08` integrations and delivery gates. Resolve inconsistencies before implementation; current provider documentation and verified sandbox behavior govern wire protocols.

## Reading map

- [Part I — Product and onboarding](#part-i--product-and-onboarding): purpose, personas, features, merchant journey, environment strategy, document navigation.
- [Part II — Technical master reference](#part-ii--technical-master-reference): precise roles, provider capability matrix, bank differences, credentials, SDK behavior, architecture, accounting and UI integration.
- [Part III — Delivery and verification](#part-iii--delivery-and-verification): team responsibilities, gates, first-day checklist and source register.

The short business explanations and detailed engineering contracts deliberately coexist in this document. No authenticated provider operations were performed when preparing the original specification; entitlements remain verification gates.

## Part I — Product and onboarding

### 0.1 What are we building?

FlowGuard Finance is a **financial operations workspace for small merchants and service businesses**. A merchant can create sales, collect payments, see money arriving in connected bank accounts, reconcile those payments against sales, handle refunds and supplier bills, manage invoices and understand their cash flow — in one place.

Think of a small online shop that currently manages orders in a spreadsheet, sends bank details manually, checks bank notifications to see whether customers have paid, and maintains another spreadsheet for invoices and suppliers. This product brings those activities together, using SePay as the financial integration provider.

The core promise is: **from a business transaction to a confirmed financial record, without manual switching between disconnected tools.**

```text
Manage customers and products
          ↓
Create and issue a sales order
          ↓
Collect payment (QR / VA / hosted checkout)
          ↓
Receive confirmed payment evidence
          ↓
Match the money to the correct order
          ↓
Maintain accounting records and reports
          ├── Issue / correct an electronic invoice
          └── Handle an approved refund if necessary

Separately: supplier bills → independent approval → outgoing movement reconciliation
```

#### What it is not

- Not a consumer e-wallet, bank, lending product or licensed money-transfer service.
- Not a marketplace that pools other merchants' funds in a team member's personal account. Money collected in a live demonstration goes directly to the team's authorized receiving account.
- Not an application that depends on P2S to work. Build a normal, secure fintech product first. The separate security workspace is outside the two fintech developers' implementation responsibility.

### 0.2 Who uses the product?

| User | What they want to accomplish | Typical screens |
|---|---|---|
| Owner | Set up the business workspace, connect supported accounts, invite staff, control permissions and approval policy | Setup, integrations, members, dashboard |
| Cashier / sales staff | Record a sale, send a payment request and check whether the customer paid | Customers, catalog, sales orders, checkout |
| Finance staff | Match incoming money, manage supplier bills, request refunds, prepare invoices and investigate discrepancies | Transactions, reconciliation, refunds, payables, invoices |
| Approver | Independently approve or reject a proposed financial action after reviewing its evidence | Approval inbox, request details |
| Auditor | Understand and inspect financial history without changing it | Reports, journal, audit history |
| Customer | Pay a specific order through an expiring checkout link | Public checkout and payment status |
| System | Receive provider notifications, synchronize transactions and update the application reliably | Background jobs and operational status |

A person may have more than one staff role, but cannot approve their own financial request. A customer does not gain access to the merchant workspace simply by opening checkout. See `03` and `04` for exact access rules; this table is the business-level explanation, not a permission specification.

### 0.3 Main product features

### A. Workspace and team management

The owner creates a business workspace, invites staff, assigns responsibilities and connects financial services. Every merchant's information is isolated. The workspace also shows which SePay features are genuinely available, which require sandbox, and which are not accessible yet.

**Outcome:** the team knows who can do what and which financial operations can actually run.

#### B. Customers, catalog and sales orders

Finance maintains customer and product/service information. A cashier builds an order from those items, reviews the amount, issues it and generates a payment request. Orders retain their commercial history even when a payment expires or needs investigation.

**Outcome:** an identifiable amount owed by a customer, ready for collection.

#### C. Payment collection

Support three collection routes where the enrolled provider allows them:

| Route | Customer experience | Merchant benefit |
|---|---|---|
| Direct bank-transfer QR | Scan a QR in a banking app and transfer to an enrolled account with payment reference | Straightforward collection on eligible personal accounts |
| Virtual account (VA) | Pay to a bank/provider-issued virtual account, including order-specific VA where supported | Easier identification of which order a transfer belongs to |
| Hosted Payment Gateway | Open SePay checkout and choose a supported payment method | Provider-managed checkout experience, including additional channels in sandbox where available |

A QR with a transfer memo is not automatically a virtual account. A success redirect is not proof of payment. The customer's payment status changes only after trusted provider evidence has been processed.

**Outcome:** a customer can pay and the merchant can see a trustworthy payment status.

#### D. Bank accounts and transaction monitoring

Staff view enrolled accounts, virtual accounts and incoming/outgoing transaction history. Bank Hub adds provider-hosted account linking, unlinking and reactivation, plus synchronized bank movement feeds, using its official sandbox if the team obtains access.

**Outcome:** finance can inspect actual provider observations without relying on screenshots or manually copied bank notifications.

#### E. Reconciliation

A bank transaction is not automatically the same thing as an order payment. The platform matches confirmed receipts to the correct order using account, reference, amount and other supported evidence. Ambiguous, late, excess or unmatched money goes to a review queue; authorized finance staff can resolve or reverse allocations with history preserved.

**Outcome:** the merchant understands what was paid, what remains owed and which receipts need investigation.

#### F. Refunds and financial approvals

Finance staff prepare a refund request tied to its original eligible payment. Another authorized person reviews the request and approves or rejects it. A supported SePay refund is submitted in the same environment as the original transaction. The platform tracks whether the provider confirmed the action or whether additional reconciliation is required.

**Outcome:** refund handling has traceable decisions and reliable financial evidence, rather than a staff member simply marking an order refunded.

#### G. Supplier finance and outgoing transactions

Maintain suppliers and beneficiaries, record supplier bills, submit payment requests and independently approve them. Reconcile an observed outgoing bank movement to a bill. Official Bank Hub sandbox simulated debits can exercise this reconciliation journey. **General chi hộ execution is blocked until SePay supplies an accessible, verified payout sandbox contract.** Approving a bill does not send money, and a simulated debit does not constitute a payout instruction.

**Outcome:** a usable accounts-payable workflow that honestly distinguishes approval, provider execution and confirmed settlement.

#### H. Electronic invoicing

Prepare invoice information from relevant business records, submit it for the required review, issue through the configured eInvoice sandbox, track provider status, download supported invoice files and handle supported corrections/replacements. Actual issuance depends on provider entitlement and required configuration. A sales order is not itself a legally issued electronic invoice.

**Outcome:** staff can track the invoice lifecycle alongside the sale without claiming unapproved live tax-invoice capability.

#### I. Reports, accounting and operational visibility

The owner and finance staff see cash movements, outstanding receivables and payables, reconciliation exceptions, journal entries and audit history. Reports distinguish confirmed amounts from pending ones and show the data's freshness and environment. Notifications bring attention to important changes; the authoritative record remains in the application.

**Outcome:** useful financial visibility with a traceable connection to underlying evidence. The internal accounting ledger is not a spendable wallet balance.

### 0.4 A day in the life of a merchant

Imagine a shop selling a service for **250,000 VND** (illustrative amount, not a required test transaction).

| Stage | What happens | What the merchant sees |
|---|---|---|
| 1. Sale | Cashier issues the customer's order | 250,000 VND owed |
| 2. Collection | Cashier creates a supported QR/VA/checkout request | Payment instructions and pending status |
| 3. Customer pays | Customer transfers through the appropriate provider environment | Waiting for confirmation until reliable evidence arrives |
| 4. Confirmation | System validates notification and/or reads provider status | Confirmed payment, or an exception needing review |
| 5. Reconciliation | Receipt is matched to the sale | Amount received and remaining amount due |
| 6. Accounting | Application records the confirmed financial effect once | Updated journal and receivables report |
| 7. Follow-up | Finance prepares an invoice or requests an eligible refund | Separate invoice/refund lifecycle and approvals |

If the customer pays late, transfers an unexpected amount or a notification is repeated, the system must handle the exception without losing the receipt or recording the same payment twice. The detailed behavior is defined in documents `02`, `03` and `08`.

### 0.5 SePay and our personal-account strategy

SePay offers several products, not one universal SDK. The Node.js payment-gateway SDK covers hosted checkout and gateway order operations. Banking/VA, Bank Hub, refunds and eInvoice use their own provider contracts and credentials.

Our development principle is **real integration, not homemade provider mocks**. Use official sandbox services during development, and use the production API only for capabilities verified on our own eligible personal accounts. Enterprise-only features are demonstrated with genuine official sandbox access when available. If access is missing, the feature remains unavailable rather than faking a provider response.

| Feature family | Intended demonstration mode |
|---|---|
| Bank-transfer QR, notifications, transaction queries | Live after personal-account eligibility and enrollment are verified; sandbox for development |
| Static/order VA | Live only for supported, actually provisioned bank/account combinations; otherwise official sandbox |
| Hosted gateway VietQR | Live only with approved merchant activation; sandbox otherwise |
| NAPAS/card checkout | Official sandbox initially; confirm available channels |
| Bank Hub linking and transaction simulation | Official partner sandbox, subject to credentials |
| Original-payment refund | Official sandbox for an eligible originating payment |
| Supplier payment requests and reconciliation | Application workflow; genuine observed debit or official sandbox simulated debit |
| General chi hộ | Blocked pending official payout sandbox contract and access |
| Electronic invoices | Official eInvoice sandbox, subject to credentials/provider setup |
| OAuth2 / SoundBox | Optional, access-gated enhancements |

**Live and sandbox are separate worlds.** An order, payment, refund or financial record belongs to its original environment. A failed live payment cannot silently be retried in sandbox, and a sandbox refund cannot refund real money. UI must clearly identify the current mode. Never combine real and simulated balances.

Start with document `08` §8.2 to establish actual access before promising a feature. Part II contains the original capability details and source links. No authenticated SePay access has been tested by the author of this specification; actual account entitlements remain a team verification task.

### 0.6 How the application fits together

```mermaid
flowchart LR
    C[Customer checkout] --> APP[Finance application]
    STAFF[Merchant staff workspace] --> APP
    APP --> DB[(Business and accounting records)]
    APP --> INTEGRATION[SePay integration layer]
    INTEGRATION --> LIVE[Authorized live services]
    INTEGRATION --> TEST[Official sandbox services]
    LIVE --> INTEGRATION
    TEST --> INTEGRATION
    DB --> REPORTS[Reports and audit history]
```

Proposed stack: React/TypeScript frontend, NestJS/TypeScript backend, PostgreSQL/Prisma and Redis/BullMQ for background processing. The backend owns business decisions and provider credentials; the browser displays status and uses hosted provider flows where appropriate. Technical choices and isolation details are retained in Part II and documents `01`, `04`, `06` and `08`.

Five concepts every developer should understand:

| Concept | Plain-language meaning |
|---|---|
| Sales order | What a customer owes for a sale |
| Payment intent | A specific attempt to collect that amount |
| Provider observation | Evidence of an actual payment or bank movement |
| Allocation | Which sale or bill the confirmed movement belongs to |
| Journal entry | Accounting record of the financial effect |

These must not be collapsed into one record or one status. In particular, a gateway confirmation and a later bank settlement observation must not double-count a collection.

### 0.7 How to navigate the nine documents

You do **not** need to memorize all nine documents before starting. Read this guide first, then consult the authoritative specification for the task at hand.

| Document | Question it answers | When to open it |
|---|---|---|
| **00 — this guide** | What product are we building, for whom and why? | First day; scope discussion |
| [01 — ER plan](01-er-plan.md) | What data exists, and how is it related and constrained? | Database design, Prisma models, migrations |
| [02 — State machines](02-state-machines.md) | What states can a record enter, and when? | Status changes, asynchronous workflows, UI actions |
| [03 — Business rules](03-business-rules.md) | What must always be true? | Service logic, permissions, validation and QA |
| [04 — Endpoints](04-endpoints.md) | Which API is called, with what contract and guard? | Backend controllers, frontend integration, SePay adapters |
| [05 — Use cases](05-use-cases.md) | How does each actor accomplish a specific task? | Feature implementation and acceptance criteria |
| [06 — Enum domains](06-enum-domains.md) | What values, DTO shapes and error codes are allowed? | Shared types, request validation, frontend status handling |
| [07 — Scenario paths](07-scenario-paths.md) | What does a user see and do across screens and exceptions? | UI/UX, navigation and end-to-end QA |
| [08 — Main flows](08-mainflows_redo.md) | How do all components cooperate end to end? | Integration setup, full workflow testing, delivery gates |

#### Feature-to-document map

Use this map to jump directly into an implementation area. UC = use case in `05`; MF = main flow in `08`. Other references are section numbers in the named document.

| Feature | Business tasks (`05`) | End-to-end (`08`) | Key rules / state sections |
|---|---|---|---|
| Workspace and members | UC001–005 | MF-01 | `02` §2.2; `03` §3.1 |
| Provider enrollment | UC006–009 | MF-02 | `02` §2.2; `04` §4.4 |
| Customers/catalog/sales | UC010–015 | MF-03 | `01` §1.3; `03` §3.2 |
| QR/VA/hosted checkout | UC016–024 | MF-04–07 | `02` §2.3; `03` §§3.2–3.3 |
| Banking / Bank Hub | UC025–031 | MF-08–11 | `02` §§2.4–2.5; `03` §3.5 |
| Reconciliation | UC032–035 | MF-08 | `02` §2.5; `03` §3.4 |
| Refunds / approvals | UC036–041 | MF-12–14 | `02` §2.6; `03` §3.6 |
| Suppliers / bills | UC042–045 | MF-15 | `01` §1.4; `03` §3.6 |
| Electronic invoices | UC046–051 | MF-16–17 | `02` §2.7; `01` §1.5 |
| Reports and operations | UC052–055 | MF-18–19 | `01` §§1.4, 1.6; `03` §§3.4, 3.7 |

#### How to implement a feature using the documents

For example, implementing QR payment collection:

1. Read UC016 and MF-04 to understand the cashier's goal and the full payment journey.
2. Inspect `07` for the order and checkout screens; agree on the pending, confirmed and exception UI states.
3. Use `01` for the data model, `02` for legal transitions and `03` for payment rules.
4. Implement the application endpoints in `04` with `06` DTOs and error codes. Consult `04` §4.4 for the external provider contract; verify it in official sandbox.
5. Run the use-case acceptance tests and the full flow in `08`, including repeated notifications and reconciliation exceptions.

The same pattern applies to every feature. `00` provides orientation, not a substitute for the detailed contracts. If documents disagree, raise the inconsistency before implementation; do not invent a contract. Current provider documentation and verified sandbox behavior govern provider wire protocols.

## Part II — Technical master reference

### 0.8 Product scope and operational boundaries

Build a credible merchant finance operating platform for small shops and service businesses: product/catalog, customers, sales orders, QR/card checkout, per-order VA, transaction feed, matching/reconciliation, refunds, supplier bills and approval workflows, electronic invoice lifecycle, multi-account connection and cash-flow reporting. This is a standalone merchant finance product with its own functional requirements. The separate P2S security workspace is an independently deployable product: learns legitimate workflows, tests application business invariants in an isolated laboratory, and reports evidence to engineers. The finance app should be valuable without P2S and should not deliberately expose flaws in any live deployment.

The platform is **not** a bank, e-wallet, money transmitter, lending system or general payout provider. Live customer funds land directly in the enrolled receiving account. Internal ledger records are accounting/receivables records, not withdrawable stored value. No pooling funds from third-party merchants in a personal bank account. No real customer data, public payment links or unapproved multi-merchant acquiring in the team demo. A live demonstration uses only your own approved account and a team member's explicitly authorized small payment; do not present this as production merchant readiness or regulatory approval. Sandbox data may demonstrate enterprise flows with conspicuous simulated labels. Before a real rollout, obtain SePay/bank approval and independent legal/compliance review.

### 0.9 Roles and ownership — normative permission model

| Role | Responsibilities | Restrictions |
|---|---|---|
| OWNER | Workspace settings, provider connection, membership, spending policy | Cannot approve own outbound request; no direct ledger editing |
| CASHIER | Catalog/customer read, create sale, publish payment request, see own sales | No bank token access, refund/payout approval or invoice issuance |
| FINANCE | Manage customers/catalog/sales, reconcile, propose refunds and supplier payment requests, draft eInvoices | Cannot approve own requests or change settled facts |
| APPROVER | Approve/reject immutable financial request revision; read supporting evidence | No self-approval; changes to request invalidate approval |
| AUDITOR | Read reports, reconciliation history and redacted audit | Read-only; exports limited by membership |
| CUSTOMER | Public, expiring checkout capability for a single payment | No workspace access; cannot modify amount, receiving account or status |
| SYSTEM | Authenticated provider receivers, jobs and outbox consumers | No interactive privileges; separate service identities |
| SECURITY_ANALYST | Separate lab/FlowGuard workspace, inspect redacted test evidence | No production credentials, no live financial actions |

Members may have multiple roles; effective permissions are union of assigned roles **subject to separation-of-duty checks**. Every member action is workspace-scoped; URL IDs and workspace claims never replace database membership/ownership checks. Platform operator can troubleshoot infrastructure but cannot read tenant financial data by default. Live workspace onboarding is single authorized receiving-account owner first; sandbox supports multiple synthetic tenants.

### 0.10 SePay product family and capability matrix

Source register IDs below are used across the nine files. Checked public documents and source on 2026-12-11; no authenticated provider API was called. Capability availability is a **deployment receipt**, never assumed from this document.

| Capability | Documented service / client | Proposed default | Live activation condition |
|---|---|---|---|
| Bank transfer QR + incoming notification | Banking Webhooks + QR utility [S01,S02,S03] | LIVE only after owner enrollment; all-sandbox dev | personal bank connection supports receiving/sync, HMAC webhook configured, real receiving account controlled by team |
| Banking transaction/account/VA read, reconcile | Banking API v2 [S04] | same rail as collection | account API token/scopes and bank support |
| Order-based VA (unique destination per order) | Banking API v2 order VA [S05] | LIVE eligible Sacombank personal; otherwise SANDBOX | real bank and eligible account/prefix, order-VA service enabled |
| Static VA (bank-issued or content-based allocation) | Dashboard, lookup API [S04,S06] | live only if already provisioned | distinguish real VA vs memo routing; verify actual provider response; no random synthetic VA in Live |
| Hosted QR checkout | Official `sepay-pg-node` and gateway v1 [S07,S08,S09] | LIVE VietQR after merchant activation | personal bank and gateway activation; verify IPN + API lookup |
| NAPAS QR / international card checkout | Gateway v1 [S07,S09] | SANDBOX | individually approved merchant channel; never collect card/PIN/OTP locally |
| Gateway list/detail/cancel/void | Node SDK gateway order API [S08] | same payment environment; cancellation/void permission gated | only eligible state/channel; void is not general-purpose refund |
| Refund original incoming payment | Banking v2 Refund API [S10] | SANDBOX (documented production restricted to enabled VietinBank enterprise) | original collection on supported enabled account, approval, refundable balance |
| Bank Hub link/unlink/reactivate + account/transaction sync | Bank Hub REST + browser Hosted Link [S11–S15] | SANDBOX | dedicated partner credentials and commercial entitlement; connecting a personal bank account does not itself grant partner access |
| Bank Hub simulated incoming/outgoing events | Bank Hub sandbox `/v1/transaction/create` [S15] | SANDBOX ONLY | never live; debit is a simulator result, not a payout order |
| General chi hộ / supplier payout | No verified public general payout sandbox contract found | BLOCKED until SePay supplies official sandbox spec/credentials | do not guess endpoint, do not fake success; sandbox debit reconciliation exercises outbound event workflow only |
| eInvoice issue/draft/adjust/replace/status/files | eInvoice API v1 [S16] | SANDBOX | eligible business/household, configured provider/account, legal review |
| OAuth2 delegated SePay account access | SePay OAuth2 [S17] | optional, BLOCKED until application approval and test environment clarified | registered app + approved scopes + consent; no fallback to broad personal token for other users |
| SoundBox | Speaker API [S18] | optional, BLOCKED until hardware/partner access and test mode confirmed | device + provider authorization; UI alerts still work without device |
| CLI / MCP / Skills | Developer tools [S19] | developer sandbox and read-only operations | not core transaction runtime; do not give an agent production write authority |

**Important:** the user's policy is to use actual production SePay APIs where a personal account supports them, and official SePay sandbox elsewhere. This is **capability-based environment selection at resource creation**, not automatic retry on a different host. Ineligible operations on an existing LIVE payment cannot become sandbox operations on that payment. A real payment cannot be refunded with a sandbox refund. The UI can offer a separate, clearly labeled sandbox journey or block the live action. No fake provider adapter. If a capability is unavailable even in official sandbox, it is explicitly blocked pending access.

### 0.11 Bank and account type distinctions

SePay Banking API v2 supports account/transaction queries and VA lookups. Order VA coverage varies by bank; the public Vietnamese overview and quickstart list Sacombank personal/household, BIDV enterprise, Vietcombank household/enterprise, VietinBank enterprise and Shinhan enterprise. Some older English pages show only the first three. Use the newer bank-specific documents and verify capabilities on the actual account before allowing actions. Sacombank order VA uses a provider-issued prefix and exact amount; no partial provider order status. BIDV enterprise supports partial collection and additional VAs; Vietcombank requires a raw terminal ID (not its SePay UUID) and exact amounts. Other banks have distinct rules; implement from their specific provider docs only after verifying Sandbox coverage. A static VA supported in the dashboard does not imply programmatic order VA creation, and a memo code is not a bank-issued VA.

For personal live collection use a bank enrolled in the team's account (do not assume which bank). If no live order VA is enabled, use a permitted live direct QR with unique payment code for receiving; demonstrate real order VA separately using sandbox. Display exact beneficiary, bank, amount, payment code and mode. A static VA is linked to an authorized receiving account, not a balance belonging to an application user.

### 0.12 Environment and credential registry

| Family | Production base | Sandbox base | Credential |
|---|---|---|---|
| BANKING_V2 | `https://userapi.sepay.vn/v2` | `https://userapi-sandbox.sepay.vn/v2` | dashboard Bearer token per company/environment |
| PAYMENT_GATEWAY | `https://pgapi.sepay.vn/v1` | `https://pgapi-sandbox.sepay.vn/v1` | merchant ID + secret, Basic |
| PAYMENT_GATEWAY hosted checkout | `https://pay.sepay.vn/v1/checkout/init` | `https://pay-sandbox.sepay.vn/v1/checkout/init` | server-signed fields, HTML POST |
| BANK_HUB | `https://bankhub-api.sepay.vn/v1` | `https://bankhub-api-sandbox.sepay.vn/v1` | Basic client ID/secret → `/token` Bearer |
| EINVOICE | `https://einvoice-api.sepay.vn/v1` | `https://einvoice-api-sandbox.sepay.vn/v1` | separate client credentials → `/token` Bearer |
| OAUTH2 | `https://my.sepay.vn` | no verified equivalent sandbox host | approved app and user consent |
| SPEAKER | use provider's documented base after approval | not verified | dedicated credentials, never banking token |

Provider connection records (DB `provider_connections`) hold secret **references** only, not key material. Credentials set in server secret store; use separate live/sandbox workers, databases or strongly isolated schemas, queue namespaces, callback paths, logs, and outbound allowlists. Use immutable `(workspace_id, environment, connection_id)` for every provider resource. UI switches an entire workspace view; never aggregate live and sandbox balances. No caller-controlled base URL, provider credential, merchant ID or environment override. No automatic `401/403/422` fallthrough to sandbox. Store effective entitlement receipt, account type, bank, feature set, verification timestamp and evidence reference. The system defaults to Sandbox and fail-closed.

**Known SDK hazard:** [S08] `src/client.ts` defines `static baseApiUrl` and `static baseCheckoutUrl`, changed by every construction; `src/api-resource.ts` and `src/checkout.ts` read those statics. Separate SDK instances within one process are not isolation. Never initialize both environments in one process; prefer isolated per-environment workers or an audited instance-scoped HTTP adapter for REST (SDK signing still tested). Reject invalid `env` before constructor; SDK's `else` branch otherwise selects production. Package manifest at examined source is 1.0.0; pin installed version and lockfile, recheck source/behavior on upgrade. `src/types.ts` supports only `BANK_TRANSFER` and `NAPAS_BANK_TRANSFER` in its TS union, despite broader product documentation. Do not fabricate a `CARD` enum or unsafe cast: follow the current gateway hosted-form API contract and verify in sandbox before enabling card checkout. The Node SDK's order methods are `all`, `retrieve`, `voidTransaction`, `cancel`; it does not implement Bank Hub or general payouts, nor independently verify business semantics.

**Implementation handoff:** use the family-specific wire contracts in [04 §4.4](04-endpoints.md), the setup and receipt template in [08 §8.2](08-mainflows_redo.md), and the normalized DTO definitions in [06](06-enum-domains.md). Do not treat the table above as a substitute for those contracts.

### 0.13 Proposed stack and service decomposition

Choose NestJS + TypeScript (Node 22 LTS or team's pinned supported Node), PostgreSQL 16, Prisma, Redis/BullMQ, React/Vite + TypeScript + TanStack Query, OpenAPI 3, Socket.io or SSE (only notifications, canonical HTTP read). Separate app API and worker, PG worker per environment, webhook receiver module, browser Bank Hub wrapper, object storage for sanitized proof/receipts. Docker Compose for development, dev and lab networks with separate databases. Tests: Jest unit/integration, Supertest e2e, Playwright UI, actual official sandbox smoke tests. Stack is a proposal based on AITasker's architectural style, not a claim of implemented software.

```mermaid
flowchart LR
  UI[Merchant console / checkout] --> API[NestJS app API]
  API --> DB[(PostgreSQL)]
  API --> Q[Transactional outbox / queue]
  Q --> W[Environment-bound provider workers]
  W --> SP[SePay APIs]
  SP --> WH[Provider-specific webhook receiver]
  WH --> DB
  DB --> Q
  API --> UI
  LAB[Separate synthetic lab clone] --> P2S[P2S workspace]
  P2S --> EV[Redacted evidence + regression review]
```

Modules: Identity/Workspace, ProviderControl, Catalog/Customer, Sales/Checkout, Banking, Reconciliation, Accounting, Refunds, Suppliers/Approvals, Invoicing, Reports/Notifications, Audit, Lab. Provider adapters `BankingV2Adapter`, `GatewayAdapter`, `BankHubAdapter`, `RefundAdapter`, `InvoiceAdapter`, optional `OAuthAdapter`, `SpeakerAdapter`, `OfficialSandboxTools` for authorized operator-only sandbox simulation. Keep DTO decoding per family. An adapter emits normalized observations; domain services own decisions and ledger posting. Workers may retry reads; writes with ambiguous outcomes reconcile first. No external request within an open DB transaction. Use `outbox_events`, durable job state, advisory/row locking and unique constraints, not in-memory idempotency.

### 0.14 Financial model and observability

An order is a commercial obligation, a payment intent is one attempt to collect, a provider transaction is observed movement, allocation assigns a confirmed movement to an order, ledger posting records the financial effect. They are not interchangeable. Use integer VND `BIGINT`, serialize amounts as decimal strings in app API, forbid float. Provider decimals such as `50000.00` are parsed exactly and reject fractional VND. UTC timestamps internally; timezone of naive provider date strings must come from product contract (bank webhook Vietnam time). Amount/receiving route immutable after presentation. Correct errors with reversals, never rewrite history. Raw events are redacted/encrypted with restricted access, retain hash and normalized evidence. `01` defines table-level ownership; `03` states financial invariants.

Recommended accounting demo (merchant collection directly to bank): sale booked Dr Accounts Receivable / Cr Sales Revenue (tax excluded in MVP or explicitly split when enabled); collection allocated Dr Bank Clearing / Cr AR; unallocated incoming Dr Bank Clearing / Cr Unapplied Receipts; later match Dr Unapplied Receipts / Cr AR; refund of sale Dr Sales Returns / Cr Bank Clearing (or liability reversal for unapplied receipt), with separate credit-note/accounting review when tax enabled. Never count a gateway IPN and bank transaction as two collections. Gateway capture and settlement, pending refund settlement and unmatched debit use separate clearing accounts and source-linked postings (see §1.10 in `01-er-plan.md`). A demo ledger's bank clearing is not a spendable balance and must be reconciled against actual provider observations. Sandbox and live ledgers never share an account.

### 0.15 UI scope and integration responsibility

Screens: onboarding/workspace membership; capability/connection status; dashboard (mode and freshness); catalog/customers; order editor/detail; checkout and payment progress; bank accounts/VA; transaction explorer; match queue; refunds/approvals; suppliers/bills; outbound simulation (SANDBOX); invoice draft/issue/download/corrections; report and journal drilldown; audit/notifications; no P2S-specific screens are required in the finance application. Build accessible states for loading, empty, failure, expired, permission denied, pending unknown, stale and sandbox. No generic "success" toast for accepted asynchronous requests. `07` maps screens to actor journeys and tests.

**Teammate A — backend:** DB + auth, routes, provider adapters, workers, real webhook callbacks, ledger + reconciliation + unit/e2e, provider access receipts. **Teammate B — frontend:** design system, screens, hosted checkout/Bank Hub, approvals, reports, typed generated client and Playwright. **You — P2S/security lead:** isolated lab fixture/workflow recording, state evidence contract and security regression integration, separate security workspace UI integration. Shared: agree OpenAPI + DB schema before implementation; each PR includes test and contract mapping; no one should paste provider keys or raw bank payloads into AI chat or Git.

## Part III — Delivery and verification

### 0.16 Who builds what?

| Responsibility | Backend teammate | Frontend teammate |
|---|---|---|
| Foundation | Database, identity, permissions, workspace isolation, OpenAPI | Shell, authentication, workspace navigation, typed API client |
| Sales and payments | Orders, provider adapters, callbacks, accounting | Sales editor, checkout, payment progress |
| Banking and reconciliation | Account sync, allocation rules, exceptions | Bank views, transaction list, reconciliation workspace |
| Financial operations | Refunds, approvals, supplier bills, invoices | Request forms, approval inbox, invoice screens |
| Quality and release | Integration/e2e tests, actual provider receipts, operational recovery | UI/e2e tests, accessibility, loading and failure states |

Both teammates agree on DTOs and state transitions before building dependent screens/services. Review each feature as a working vertical slice. P2S is not a dependency, acceptance gate or task for the fintech team; the security lead separately handles any isolated research evaluation after the app is ready.

### 0.17 Suggested build order — business milestones

| Gate | Deliverable in business terms | Completion evidence |
|---|---|---|
| G0 | Know which provider services we can actually use | Capability receipts, sandbox access, blocked features identified |
| G1 | Staff can sign in, create a workspace and issue sales | Working foundation and agreed API contracts |
| G2 | Collect and reconcile an actual official sandbox QR/VA payment where supported | Provider receipt, authenticated callback, one accounting effect, updated UI |
| G3 | Customer can use supported hosted checkout | Verified provider checkout and confirmation flow |
| G4 | Connect accounts and observe bank movements | Official Bank Hub sandbox evidence, subject to access |
| G5 | Handle the rest of the financial lifecycle | Refund, supplier approval/reconciliation and invoice journeys, subject to capability |
| G6 | Merchant can understand and operate the platform | Reports, exception handling, audit and full QA |
| G7 | Demonstrate eligible live personal-account collection | Explicit approval, authorized own-account smoke test and verified accounting |

G8 in `08` is the separate security lead's isolated laboratory handoff, not part of fintech product delivery. Detailed gates and test steps are in `08` §§8.7–8.8. Prioritize one complete payment-to-reconciliation vertical slice before expanding to every provider feature. Do not block the entire product on enterprise-only capabilities.

### 0.18 Detailed engineering delivery gates

| Gate | Exit criteria | Owner |
|---|---|---|
| G0 Provider access | Document actual available feature per bank/account and sandbox credentials; blocked features show unavailable | A + user |
| G1 Foundation | auth, isolation, migrations, money serializer, audit/outbox, CI; generated frontend contract | A+B |
| G2 Core collect | real official sandbox QR and order VA, HMAC webhook, exact-once accounting + reconciliation | A+B |
| G3 Checkout | isolated gateway clients, hosted checkout, IPN/read reconciliation; QR/NAPAS/card where sandbox supports | A+B |
| G4 Bank Hub | hosted link/unlink/reactivate, account and transaction list, real sandbox event and simulator; no fake success | A+B |
| G5 Finance | matching, supplier payable approval, original-transaction refunds in official sandbox, invoice lifecycle | A+B |
| G6 Product readiness | reports, exceptions, audit, end-to-end QA, traceable receipts; optional devices/OAuth gated | A+B |
| G7 Live smoke | owner approves capped own-account collection; verifies dashboard/API/webhook, ledger and refund-disabled UX | A + user |
| G8 Security lab (separate workstream) | synthetic DB reset + P2S test replay of only owned app, verified invariants and regression export; no provider credentials/egress | user |

Suggested sequence, not calendar promise: G0 and G1 first, G2/G3 next, G4/G5 parallel, G6–G7 last for finance; G8 separately. Core product must remain useful even if Bank Hub sandbox credentials or chi hộ contract take time.

### 0.19 First-day checklist

- Read this guide and agree on the business scope and user roles.
- Backend and frontend together: read `08` §8.2, establish the official sandbox access and record the capabilities actually available.
- Backend: review `01`, `02`, `03`; frontend: review `05`, `07`; both: review `04`, `06` for shared contracts.
- Agree on the first vertical slice, acceptance criteria and ownership.
- Build a secure application using normal test accounts, reproducible development data, accurate OpenAPI and meaningful audit logs. Do not add artificial vulnerabilities or special security-testing endpoints.

### 0.20 References / provenance register

- [AITasker 9-document pattern](https://github.com/alberttrann/AITasker/tree/dev/docs/27_7): fetched all nine via GitHub, followed their master/ER/state/rule/endpoint/use-case/enum/scenario/main-flow roles. Original documents are reference style only, not imported domain ground truth. Inspected `backend/src/payments/{ipn-handler.service.ts,hmac-verifier.service.ts,webhooks.controller.ts,bank-hub.controller.ts}` and `backend/src/wallet/withdrawals.service.ts` on `dev`; the bank linking path directly updates local account fields and the examined `virtual-accounts.service.ts` was empty, so do not treat that source as proof of a vendor VA provisioning contract. The user's confirmed AITasker live payment/VA experience is useful context, not a universal entitlement. [AITasker source](https://github.com/alberttrann/AITasker/tree/feat/Hung/SWT-Main).
- [P2S SDK](https://github.com/alberttrann/p2s-fuzzing-framework) / [research artifacts](https://huggingface.co/datasets/minhhungg/p2s-research-artifacts) / [Q8_0 GGUF](https://huggingface.co/minhhungg/p2s_gguf).
- S01 [Bank webhook integration](https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook), [authentication](https://developer.sepay.vn/en/sepay-webhooks/xac-thuc), [security](https://developer.sepay.vn/en/sepay-webhooks/bao-mat).
- S02 [QR utility](https://developer.sepay.vn/en/tien-ich-khac/tao-qr-code).
- S03 [Test mode](https://developer.sepay.vn/en/tien-ich-khac/test-mode), [limits](https://developer.sepay.vn/vi/tien-ich-khac/test-mode/han-muc), [sandbox QR](https://developer.sepay.vn/en/tien-ich-khac/test-mode/mo-phong-tao-ma-vietqr).
- S04 [Banking API v2](https://developer.sepay.vn/en/sepay-api/v2/gioi-thieu), [migration from v1](https://developer.sepay.vn/en/sepay-api/v2/nang-cap-tu-v1), [transaction list](https://developer.sepay.vn/en/sepay-api/v2/giao-dich/danh-sach), [API token](https://developer.sepay.vn/en/sepay-api/v2/tao-api-token).
- S05 [Order VA quickstart](https://developer.sepay.vn/vi/sepay-api/v2/don-hang/bat-dau-nhanh), [create order](https://developer.sepay.vn/en/sepay-api/v2/don-hang/tao-don-hang), [additional VA](https://developer.sepay.vn/en/sepay-api/v2/don-hang/tao-va), [cancel order](https://developer.sepay.vn/en/sepay-api/v2/don-hang/huy-don-hang), [cancel VA](https://developer.sepay.vn/en/sepay-api/v2/don-hang/huy-va).
- S06 [VA list](https://developer.sepay.vn/en/sepay-api/v2/tai-khoan-ao/danh-sach), [bank feature differences](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang).
- S07 [Gateway product overview](https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu), [quickstart](https://developer.sepay.vn/en/cong-thanh-toan/bat-dau), [sandbox](https://developer.sepay.vn/vi/cong-thanh-toan/sandbox).
- S08 [Node SDK](https://developer.sepay.vn/en/cong-thanh-toan/sdk/nodejs), [source client](https://github.com/sepayvn/sepay-pg-node/blob/main/src/client.ts) (blob `096f4da96c2045f163a1798e160e04a2c5810992`), [checkout](https://github.com/sepayvn/sepay-pg-node/blob/main/src/checkout.ts) (`ec6437975c8a186ab417a27ba5d724bcdd0514b3`), [order](https://github.com/sepayvn/sepay-pg-node/blob/main/src/order.ts) (`d4f6998c25a3cad04fec8cb5883e9deac8590785`), [transport](https://github.com/sepayvn/sepay-pg-node/blob/main/src/api-resource.ts) (`6543b437c544dfc78d9631687dc58bf2a3ab4320`), [types](https://github.com/sepayvn/sepay-pg-node/blob/main/src/types.ts) (`47c31c89f611b931b9388f27d148ab58a15f26bf`), [PHP SDK](https://developer.sepay.vn/vi/cong-thanh-toan/sdk/php).
- S09 [Gateway API](https://developer.sepay.vn/en/cong-thanh-toan/API/tong-quan), [IPN](https://developer.sepay.vn/en/cong-thanh-toan/IPN), [checkout fields](https://developer.sepay.vn/vi/cong-thanh-toan/API/don-hang/form-thanh-toan).
- S10 [Refund overview](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien), [by order](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/hoan-tien-don-hang), [by transaction](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/hoan-tien-giao-dich), [detail](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/chi-tiet), [idempotency](https://developer.sepay.vn/en/sepay-api/v2/hoan-tien/chong-trung-va-doi-soat).
- S11 [Bank Hub overview](https://developer.sepay.vn/en/bankhub/tong-quan), [API](https://developer.sepay.vn/en/bankhub/api/tong-quan-api).
- S12 [Bank Hub sandbox](https://developer.sepay.vn/en/bankhub/thong-tin-sandbox), [Link Token](https://developer.sepay.vn/en/bankhub/api/link-token/tao-link-token).
- S13 [Bank Hub browser SDK](https://developer.sepay.vn/en/bankhub/sdk).
- S14 [Bank Hub events](https://developer.sepay.vn/en/bankhub/webhook-event), [balance IPN](https://developer.sepay.vn/en/bankhub/thong-bao-bien-dong-so-du), [webhook configuration](https://developer.sepay.vn/vi/bankhub/api/api-webhook/cap-nhat-webhook).
- S15 [Bank Hub sandbox transaction simulator](https://developer.sepay.vn/en/bankhub/api/api-giao-dich/gia-lap-giao-dich).
- S16 [eInvoice overview](https://developer.sepay.vn/en/einvoice-api/v1/tong-quan), [quickstart](https://developer.sepay.vn/en/einvoice-api/v1/bat-dau-nhanh), [adjust](https://developer.sepay.vn/en/einvoice-api/v1/xuat-hoa-don-dieu-chinh), [replace](https://developer.sepay.vn/en/einvoice-api/v1/xuat-hoa-don-thay-the).
- S17 [OAuth2 overview](https://developer.sepay.vn/en/sepay-oauth2/tong-quan), [quickstart](https://developer.sepay.vn/en/sepay-oauth2/bat-dau-nhanh).
- S18 [SoundBox](https://developer.sepay.vn/en/speaker-api/tong-quan).
- S19 [SePay CLI](https://developer.sepay.vn/en/agents/cli), [command list](https://developer.sepay.vn/en/agents/cli/danh-sach-lenh), [MCP](https://developer.sepay.vn/en/agents/mcp), [changelog](https://developer.sepay.vn/en/changelog).

Documentation changes over time; some crawled versions disagree (e.g. Bank Hub webhook config route/title and older VA bank coverage). Treat ambiguity as a contract test/confirmation gate, not license to guess. Pin provider/API receipts in `provider_capabilities`. No secrets or live credentials are required to read these nine files.
