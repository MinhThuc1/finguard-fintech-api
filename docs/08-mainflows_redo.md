# 08 — Main flows and team implementation runbook

**Purpose:** executable implementation and acceptance plan for the proposed FlowGuard Finance platform, modeled after AITasker's main-flow document. This is a design handoff, not a claim of completed provider integrations. The other eight documents are normative for schema, transitions, rules, API and DTOs. `00` contains the primary-source register (S01–S19). All examples are local application contracts or documented vendor operations; no guessed vendor endpoint or fake payment status is acceptable.

**Notation:** `[TX]` database transaction (with audit and outbox when relevant), `[IO]` provider call outside DB transaction, `[R]` authenticated read-back, `[J]` balanced accounting posting, `[UI]` canonical frontend update. `APP` = our API, `W` = scoped worker, `SP` = real SePay service, `DB` = scoped database. A normal vendor sandbox path exercises provider interfaces; a local synthetic lab test is not vendor integration proof. Never use P2S to test SePay itself or a live financial service.

## 8.1 Main-flow index

| ID | Flow | Gate | Screens | Provider family / evidence |
|---|---|---|---|---|
| MF-01 | Identity, workspace, team roles | G1 | S01–02 | None |
| MF-02 | Provider enrollment and capability verification | G0 | S03,S09,S19 | Separate credentials and receipts |
| MF-03 | Order preparation and issue | G1 | S05–07 | Local sale journal |
| MF-04 | Direct QR collection and callback | G2 | S07–08,S11 | Banking webhook/read |
| MF-05 | Order VA and bank-specific expiry | G2 | S07–09 | Banking API v2 |
| MF-06 | Static/additional VA and cancellation | G2 | S07,S09 | Banking v2 conditional |
| MF-07 | Hosted QR/NAPAS/card checkout | G3 | S07–08 | Gateway SDK/IPN |
| MF-08 | Polling, canonical movement and reconciliation | G2 | S11–12 | Banking/PG/Hub read APIs |
| MF-09 | Bank Hub company + Hosted Link | G4 | S09–10 | Actual sandbox |
| MF-10 | Unlink/reactivate and consent | G4 | S10 | Actual sandbox |
| MF-11 | Official sandbox incoming/outgoing transaction simulator | G4 | S16 | Bank Hub sandbox |
| MF-12 | Maker/checker and immutable financial request | G5 | S13–15,S17 | Local approval; no funds moved |
| MF-13 | Original-transaction refund | G5 | S13,S15 | Banking refund sandbox |
| MF-14 | Gateway cancel and eligible card void | G3/G5 | S07,S13 | Gateway conditional |
| MF-15 | Supplier bill and observed debit reconciliation | G5 | S14–16 | Hub sandbox / authorized read; general payout blocked |
| MF-16 | eInvoice discovery, create and issue | G5 | S17 | eInvoice sandbox |
| MF-17 | Invoice correction/deletion/download | G5 | S17 | eInvoice sandbox conditional |
| MF-18 | Accounting, reporting and exports | G6 | S04,S18 | Confirmed movements/journals |
| MF-19 | Webhook, operation recovery and notifications | G6 | S19 | All verified provider bindings |
| MF-20 | Optional OAuth/device integration | G6 | S03,S19 | Access gated; optional |
| MF-21 | Controlled own-account live smoke | G7 | S03,S07–08,S11 | Authorized personal collection |
| MF-22 | P2S laboratory handoff | G8 | S20 | Local synthetic app only |

## 8.2 Environment provisioning: do this before implementation promises

### MF-01 — Identity, workspace and roles

**Trigger:** teammate opens app for first time. **Preconditions:** no financial workspace needed. **Postcondition:** active member, isolated sandbox workspace, no provider money state.

| Step | Actor | Action / route | Data / gate |
|---|---|---|---|
| 1 | User | AUTH-01 register | `[TX] users(PENDING), identity_challenges`; generic response, challenge email queued |
| 2 | User | AUTH-02 verify; AUTH-11 resend if needed | Consume hash once, activate user |
| 3 | User | AUTH-03 login; AUTH-06 identity | auth_sessions; refresh rotation AUTH-04 |
| 4 | User | AUTH-07 workspace creation | `[TX] workspaces,memberships(OWNER)`; provision SANDBOX settings and ledger idempotently |
| 5 | OWNER | AUTH-09 invite FINANCE/CASHIER/APPROVER/AUDITOR | Challenge tied to identity/workspace; invitation not activated until redemption |
| 6 | Invitee | AUTH-12 redeem; member list AUTH-08 | Membership ACTIVE; enforce roles |
| 7 | OWNER | AUTH-10 changes/revokes roles | Last owner cannot be removed; revoked user requests denied |

QA: run two tenants and distinct maker/checker users; no access on wrong scope; no provider call until connection verified. Owner membership doesn't override all guard checks. Backend owns challenge/role/DB enforcement; FE owns login flows and cache isolation.

### MF-02 — Provider enrollment and capability verification

This is the most important real-world integration gate. Each team member may have personal accounts; personal eligibility does **not** imply blanket partner access. Ask SePay for official sandbox credentials where required. The teammate implementing payments should record the exact plan/bank supported before enabling controls.

**A. Banking direct transfer and VA:**

1. Create/identify the team's SePay account on its official dashboard `https://my.sepay.vn/`. Read Banking v2 introduction/token creation S04 and Test Mode S03. Choose test mode for development; create a provider sandbox receiving bank account, API token with necessary least-privilege permissions, webhook binding; configure HMAC where supported. Verify callback is reachable via authorized HTTPS or documented sandbox forwarding, not arbitrary production endpoints. Keep token/secret in vault. Confirm actual sandbox limits/permissions; rate cap workers. SePay docs list test-mode quotas for simulated transactions, bank accounts, VAs, webhooks and API accesses; dashboard actual limits govern.
2. `CFG-04` create connection BANKING_V2, `CFG-05` verifies authenticated `GET /bank-accounts` on sandbox host and only enrolled account. Record masked identity, status, `ba_xid`, bank code and account type. `BANK-06` discovers VA options for that bank. Capture read result and capability-specific write smoke later; never mark ORDER_VA enabled just because list read worked.
3. Confirm real sandbox test transfer from official dashboard/CLI per S03/S19; if official CLI installed, check its current help before use (documented commands include `sepay sandbox simulate payment_in` and `sepay webhook listen`). Use provider-designated test account, synthetic amount and payment reference. Do not use real transfer credentials in simulator.
4. For LIVE, later separately connect only own eligible personal account and create independent live token/webhook. Test QR/VA scope with G7. Sacombank personal order VA support depends on actual account/prefix. Other personal banks may support direct QR plus webhook but not order VA. Do not infer VA creation permission from an arbitrary memo in AITasker.

**B. Payment Gateway:**

1. Read S07–S09, activate or request sandbox gateway merchant in official dashboard. Obtain sandbox merchant ID/secret and IPN settings. Configure return URLs on fixed owned HTTPS origins. Document enabled BANK_TRANSFER, NAPAS, CARD independently. Personal live bank transfer availability depends on merchant approval; card/NAPAS separately approved. Do not use a live card for sandbox.
2. Install and lock official `sepay-pg-node` inspected version 1.0.0 (or verify later release diff). One worker process per environment because SDK static base URLs; no live/sandbox client mixing. Server signs checkout form, browser posts only to allowlisted hosted URL. Check vendor order detail identifier and actual field support in sandbox before enabling card/void.
3. Run legitimate sandbox checkout with provider instructions. Capture provider order/transaction ID, IPN receipt, authenticated order detail and normalized application status. Checkout success URL alone is not acceptance.

**C. Bank Hub:**

1. Request actual Bank Hub sandbox partner access via S11/S12. Dedicated client credentials, token exchange on sandbox base, not personal Banking token. Create or select assigned synthetic company. Register lifecycle and balance IPN endpoints with exact documented auth for each; if documentation routes disagree, confirm with provider and record verified method. No assumption of enterprise rights from linking a personal account.
2. Verify company list/create response, hosted link token lifecycle and bank account list. Use provider sample sandbox bank login/test data only as officially instructed, not real credentials. Check actual browser SDK export from official sample/bundle and pin. Link/unlink/reactivate accepted only after callback + read-back.
3. Verify `POST /transaction/create` on official Hub sandbox for a normal test credit and debit. Capture transaction IDs and read-back. This is a simulation of bank movements, **not a chi hộ transfer endpoint**.

**D. Refunds and general payout:**

1. Use S10 Banking v2 refund sandbox and eligible sandbox account/order; confirm service available, supported originating transaction, required idempotency header, request fields and final status. If access not granted, mark BLOCKED. Real live refund currently documented for enabled VietinBank enterprise; no personal live refund entitlement assumed.
2. Ask SePay support specifically for *general disbursement/chi hộ sandbox*: product name, base URL, auth, required onboarding, supported banks, beneficiary validation, create/idempotency/cancel/read/status/webhook contracts, sandbox funding semantics and limits. Do not substitute refund or simulator as payout. Until provider supplies and team validates this contract, general payout remains BLOCKED, no adapter or fake success. Approval, supplier payable and observed debit reconciliation can be demonstrated honestly.

**E. eInvoice:**

1. Read S16, obtain dedicated sandbox client ID/secret and provider account configured for test invoicing. Verify token exchange on `https://einvoice-api-sandbox.sepay.vn/v1`, list accounts, provider templates/series, location and quota. Need provider sandbox access, not merely personal Banking login.
2. Use synthetic seller/buyer/item data according to provider's sample requirements. Perform legitimate draft → issue → status → file download workflow. Test corrections only if account/provider supports it. No real tax issuance, no real personal data. Live eInvoice requires separate approved business eligibility and legal review.

**F. Optional interfaces:** OAuth2 and SoundBox require their own registration and confirmed supported environment. Keep disabled if sandbox unverified. Developer CLI/MCP may assist the team with sandbox queries but are not app transaction authority.

### G0 receipt template (store redacted, one per capability)

```yaml
family: BANKING_V2
capability: ORDER_VA
environment: SANDBOX
account_type: verified-provider-value
bank_code: verified-provider-value
credential_scope: least-privilege-description
source: official-doc-URL-and-version
operation: documented-endpoint-and-method
actual_receipt_ref: redacted-evidence-object
actual_response_contract_hash: sha256
webhook_auth_contract: verified-family-specific-scheme
verified_at: actual-timestamp
verified_by: team-member
limits: actual-provider-values
status: UNVERIFIED # change only with real receipt
reason: pending-normal-sandbox-smoke
```

The placeholders above intentionally identify required evidence; they are not asserted credentials or successful provider results. Store secret refs separately. `ENABLED` means verified capability; `BLOCKED` means known unsupported, no access, or unresolved contract. Verify source revision, actual npm installed version, tenant/account identity and allowed environment; no fabricated test pass. A G0 receipt can establish read entitlement first, write entitlement only with documented normal smoke. Conditional features do not block unrelated core collection work.

## 8.3 Commerce and collection flows

### MF-03 — Prepare and issue order

```text
CASHIER             APP                     DB
 select items  --> SALE-08  -------------> draft + item snapshots
 edit draft    --> SALE-10  -------------> checked version and totals
 issue         --> SALE-11  -------------> [TX] OPEN + [J] receivable/sale
 refresh       <-- canonical SALE-09 <--- outbox invalidation
```

`SALE-04` read catalog; FINANCE creates products/customers via SALE-02/05. App uses actual persisted price and quantity; draft can edit only allowed fields. When issued, freeze order number/total and post Dr AR / Cr Sales Revenue; if tax enabled use verified split, not guessed rate. No payment yet. Duplicate issue returns idempotent result, no second journal. Cancel draft or unpaid order only under BR-SALE-03 (MF-06). For the example flows below use a synthetic sale of 100,000 VND, two items at 50,000 VND, no tax unless verified tax configuration enabled.

### MF-04 — Direct QR transfer and confirmed payment

```text
CASHIER/CUSTOMER        APP / W                    SEPAY BANKING                 DB
COL-01 DIRECT_QR  ---> reserve route -----------------------------------------> intent CREATED
                    -> server builds QR/code --------------------------------> READY
PUB-01 displays  <--- verified account + amount + unique reference
normal sandbox transfer --------------------------> official simulator/bank
                    <-- WH-01 signed callback ---- provider
                    -> verify raw auth --------------------------------------> durable inbox [TX]
                    --> ACK 200/201 -------------> provider
                    -> worker normalize ------------------------------------> observation
                    -> [R] bank lookup / dedup ------------------------------> canonical movement
                    -> match and allocate -----------------------------------> order PAID + [J] + outbox
PUB-02 status     <--- canonical projection
```

| Step | Trigger / route | Critical guard and outcome |
|---|---|---|
| 1 | COL-01 | OPEN order, outstanding>0, eligible same-mode account, one active intent, server reference and amount; idempotent |
| 2 | COL-02/03 and PUB-01 | QR utility uses enrolled account and server-selected code, checkout token hashed and expiring; sandbox instructions not payable real QR |
| 3 | Customer completes normal supported payment | Actual provider simulator or approved bank journey; not self-asserted payment |
| 4 | WH-01 | Verify connection-specific auth on original bytes, validate timestamp, durable inbox and ACK; duplicates same hash handled |
| 5 | Worker | Normalize, dedup, validate account/direction/currency/reference/amount. Matched 100,000 incoming → one canonical movement, 100,000 allocation and Dr bank clearing / Cr AR |
| 6 | PUB-02, SALE-09 | Status confirmed/paid only after evidence; UI mode/freshness preserved |

If confirmed 90,000 or 110,000 against exact intent, record cash but open amount-mismatch case, don't auto-fulfill exact policy. If missing code, unallocated receipt. If duplicate webhook plus poll, one movement. For gateway use MF-07 clearing distinction. Acceptance T02, MF-08. This is the first real integrated vertical slice to build; proves provider, DB, FE and callback architecture.

### MF-05 — Bank-issued order VA

**Trigger:** eligible receiving account selected, app order OPEN. **Provider:** Banking v2 S05. `BANK-06` lists verified options; worker constructs bank-specific `order_code`, `amount`, `duration` and optional QR request. Use returned VA only.

1. `COL-01 ORDER_VA` under BR-COL-01–04 reserves one intent and `provider_operations` row `[TX]`.
2. `[IO]` `POST /bank-accounts/{ba_xid}/orders` on proper host. Sacombank personal/household requires actual active `va_prefix`; VCB household/enterprise raw terminal `tid` and code length limit; BIDV enterprise supports partial/additional routes subject to confirmed contract. Use exact current provider fields, not one common guessed body. Record returned `order_xid`, number, expiry, status, QR and receipt hash.
3. `[TX]` intent READY and `virtual_accounts.ACTIVE`; `COL-02` returns display projection. If response timeout UNKNOWN, hold intent and read back by documented immutable order identifier; do not issue another VA automatically.
4. Normal sandbox transfer uses provider actual simulation; signed webhook and order/transaction detail `[R]` confirm money. Allocation under lock, VA state maps to USED only if provider confirms. Exact/partial policy per bank, no double allocation.
5. Expiry: mark local route expired, keep identifiers. Poll provider status; if late payment observed, case review. Never delete history or prompt a second payment without resolving first.

QA: actual provider order/VA receipt, actual sandbox payment, matched transaction, one journal; compare amount, account, provider ID and code. Optional additional VA only when bank supports. T03.

### MF-06 — Static VA, additional VA and collection cancellation

- **Static:** `COL-07` returns actual provider VA list; select eligible static VA, `COL-01 STATIC_VA` binds order and unique payment reference. Static VA stays active after one transfer. Content-based allocation is explicitly labeled; not new VA issuance.
- **Additional:** `COL-05` same provider order, bank supports extra VA; `[IO] POST /orders/{order_xid}/va`; persist alias in `virtual_accounts`. Same order obligation, shared allocation cap; not a new sale. Cancel additional VA via COL-06 only after provider confirms it can be cancelled. Use provider documented routes and eligible states.
- **Cancel:** `COL-04` local cancellation request, adapter-specific provider order/VA cancellation if applicable. `[R]` confirms closure, state CANCELLED. Direct QR revokes local checkout link, does not block external manual transfer. SALE-12 reverses receivable only when no allocated payment and payable routes resolved. Race with payment → confirmed cash recorded and reviewed, not overwritten by cancellation. Paid sale uses refund workflow, not cancel.

### MF-07 — Hosted gateway QR, NAPAS and card

```text
APP create immutable intent --> PG worker sign fields (one env per process)
CUSTOMER browser POST signed fields --> official hosted checkout
provider return URL --> app shows WAITING (not payment proof)
provider IPN --> authenticated inbox --> detail lookup --> confirmed capture
settlement/bank observation --> match verified clearing movement --> reconciled report
```

1. `COL-01` choose PG_BANK_TRANSFER / PG_NAPAS / PG_CARD only after capability enabled. Unique invoice number, server amount and callback URLs. `COL-03` public token.
2. `PUB-03` uses server SDK `checkout.initOneTimePaymentFields` + `initCheckoutUrl`. Guard allowed env at startup, actual gateway checkout host, integer VND safe for SDK number, same merchant instance/secret. Gateway's internal order may not exist until checkout; local intent does. No merchant secret or card details passed to app UI. CARD absent from inspected SDK type union, verify official form support before enabling (see `04`).
3. Frontend submits form to hosted checkout, not JSON to arbitrary endpoint; use provider's sandbox journey. Cancel/error routes show waiting/failed only according to actual provider state. User can close browser and still receive notification.
4. WH-02 verifies PG-specific configured secret; durable inbox. Worker uses documented `order.retrieve`/list read to verify invoice ID, amount/currency, transaction status and provider identity; unknown order identifier contract resolved in sandbox first. `ORDER_PAID` after verification updates payment capture and order projection. For bank transfer, correlate underlying movement before double posting. For card, show provider clearing/settlement pending; record bank settlement separately with verified source link. See `01` addendum for clearing accounts.
5. Cancellation/void follow MF-14; no generic transfer out.

**Receipt:** signed form fields redacted, official checkout environment and enabled method, real sandbox PG order/transaction ID, IPN hash, detail response, journal/settlement evidence. T04/T05. No mock gateway or simulated success page.

### MF-08 — Catch-up sync and reconciliation

```text
FINANCE -> BANK-05 -> sync run QUEUED -> worker pages source
 -> durable observations + cursor -> dedup / verified cross-source correlation
 -> exact match OR review case -> allocation [TX][J]
FINANCE -> REC-02/03 -> inspect -> REC-05 resolve or REC-06 dismiss
 -> REC-07 reverse allocation if needed (new compensating posting)
```

Worker polls only fixed connection/approved account, bounded time window and page size; use overlap lookback to catch delayed updates. Advance cursor only after durable commit. Distinct source observations may describe same movement: identity/link verification required, not automatic matching by amount/timestamp. For same source duplicate use scoped transaction/event identifier. On confirmed unmatched 100,000 incoming, Dr Bank Clearing / Cr Unapplied Receipts. Reviewed matching against outstanding order then Dr Unapplied Receipts / Cr AR. Reversal posts inverse allocation and retains immutable source. Lock movement/order and enforce caps. Dismissal leaves unapplied balance visible. Gateway capture not assumed bank settlement. Outgoing confirmed movements flow to unmatched outbound/bill matching, MF-15. Report freshness and pending separate. T02/T14/T15.

## 8.4 Bank Hub and supplier finance

### MF-09 — Bank Hub company and Hosted Link

```text
OWNER -> APP HUB-01 -> W POST company/create --> SP sandbox
                       [TX] actual company_xid
OWNER -> HUB-03 -> W POST link-token/create (company, purpose)
                       [TX] token xid/URL/expiry
BROWSER -> HUB-04 -> official SDK initLink/open -> provider hosted flow
callback onSuccess -> HUB-05 refresh (VERIFYING)
SP lifecycle event -> WH-03 -> durable inbox -> W account detail/read
                       [TX] session COMPLETED, provider_accounts ACTIVE
OWNER <- BANK-01 account view, scoped transactions
```

Use official sandbox account and partner credentials. Link request scope fixed by server; do not accept arbitrary company XID. SDK callbacks are UX only; `destroy()` on exit/unmount, revoke or expiry handling according to contract. Check token/session/company association and authorized account read. Store vendor identifiers separate from app IDs; do not expose secret, full credentials or arbitrary hosted link. If event arrives out of order, verify and reconcile. No fake bank UI. T06.

### MF-10 — Unlink/reactivate and consent

OWNER requests new `HUB-03` with UNLINK_BANK_ACCOUNT or REACTIVATE_BANK_ACCOUNT and existing local account ID. Local withdrawal of consent immediately stops new synchronization; account DEACTIVATION_PENDING; provider Hosted Link completes, WH-03 event + detail confirms DEACTIVATED. Reactivate creates new token and verifies provider; only then ACTIVE. Old token cannot change fresh session; preserve transaction history consistent with retention/consent. If provider event contradicts local state, REVIEW_REQUIRED, no background retry of financial writes. Test link, unlink, reactivate normally in sandbox; do not revoke a teammate's real personal account without consent.

### MF-11 — Official sandbox transaction simulation

1. S16 `HUB-07` requires sandbox mode, eligible linked synthetic account and operator role. Worker persists provider operation key and validates amount/transfer direction against documented bounds. No live dispatch path.
2. `[IO]` Bank Hub sandbox `POST /transaction/create` with actual `bank_account_xid`, transfer_type credit/debit, amount, transaction_content. Record response and transaction identity. This produces an official test event rather than a mocked response.
3. `[R]` `GET /transaction`/detail plus WH-04 authenticated balance IPN as configured. Normalize actual source into observation; canonical direction IN/OUT. Use MF-08 reconciliation, no extra posting due to callback and sync duplication.
4. Show synthetic event label, provider sandbox, amount, direction and actual evidence. For debit, can match supplier bill in MF-15. Never call `credit/debit` simulator a bank transfer, actual payout or confirmation of an approved payout request. User's no-mock constraint is satisfied for supported simulation, not as proof of absent general payout contract.

### MF-12 — Independent approval and revision

```text
MAKER (FINANCE)       APP/DB                     CHECKER (APPROVER)          WORKER
create DRAFT -------> immutable subject/amount candidate
REQ-04 submit ------> hash revision/policy; SUBMITTED
                      REQ-01/02 ------------------> review exact snapshot
                      <---------------------------- REQ-05 approve (distinct actor)
                      [TX] approval receipt + APPROVED + outbox -------> recheck
                                                                         eligible -> dispatch
                                                                         unavailable -> BLOCKED
                      canonical status <------------------------------- confirmed result
```

Use REF-01 for original refund, REF-05 void, BILL-07 supplier request, INV-16 invoice issue/correction. REQ-03 draft edit resets revision hash; submit freezes source, beneficiary revision if relevant, amount and policy version. Distinct actor, current membership/role, threshold and step-up where configured. REQ-06 rejects; REQ-07 cancels only pre-dispatch; once provider result unknown, reconcile. Approval does not post money. Invoice issue approval binds invoice snapshot, not payout. Worker checks capability and approval again before I/O. Replayed approval cannot enqueue a second operation. See BR-ID-05, BR-OUT-03 and BR-INV-03.

### MF-13 — Original-transaction Banking refund (official sandbox)

| Step | Actor/API | Data and result |
|---|---|---|
| 1 | FINANCE REF-01 | Eligible original confirmed sandbox incoming movement; amount <= refundable balance; request DRAFT |
| 2 | Maker REQ-04 / checker REQ-05 | Freeze original transaction, amount, policy; distinct approval |
| 3 | Worker `[TX]` | Lock original source and reserve pending+succeeded total; create refund RESERVED + immutable operation key, unique X-Idempotency-Key |
| 4 | Worker `[IO]` | Documented `POST /transactions/{transaction_id}/refund` or order refund variant from S10, same sandbox account/original receipt, same immutable key/body; no arbitrary destination |
| 5 | Worker `[R]` | Record provider refund ID/state; poll documented detail/list; pending/unknown reserve held |
| 6 | Authoritative success `[TX][J]` | refund SUCCEEDED and request COMPLETED, one refund journal; for confirmed sale use refund clearing until bank settlement is verified, or post direct bank clearing only when already matched in the same transaction (see §1.10); tax/credit-note policy separately; link outgoing observation without second posting |
| 7 | Final failure `[TX]` | FAILED/REJECTED, release reservation; preserve receipts |

Example: original confirmed 100,000 VND, approved sandbox refund 20,000; pending reserve=20,000, refundable remaining <=80,000 before final success; never reserve more than remaining. API accepted does not complete. Timeout UNKNOWN, keep cap and reconcile via stable identifiers/documented same-key retry. `refund_busy` versus potentially pending connection failure treated per verified provider semantics. `REF-02/03/04` UI shows authoritative status. No live-personal fallback. If original transaction live and refunds ineligible, don't create sandbox refund; demonstrate separate sandbox transaction. T07.

### MF-14 — Gateway cancel and eligible card void

Unpaid gateway order cancellation: COL-04, provider state read, SDK `order.cancel(invoice_number)`, verify outcome; no debit. Eligible card pre-settlement void: REF-05 creates request, MF-12 approval, SDK `order.voidTransaction(invoice_number)`, read-back/IPN `TRANSACTION_VOID`; reverse original clearing capture using balanced journal only when confirmed. Do not assume generic refund from this method. Settled card or unsupported eligibility stays blocked pending documented official route. T11 only with supported actual sandbox card.

### MF-15 — Supplier bill and observed outbound reconciliation

1. FINANCE BILL-02 creates supplier, BILL-03 versioned beneficiary (encrypted details), BILL-05 draft bill for 50,000 VND, BILL-06 issue `[TX][J]` Dr Operating Expense / Cr AP. Bill OPEN. No money moved.
2. BILL-07 request and MF-12 independent approval. Current general payout contract **BLOCKED**, no external write. UI explicitly distinguishes approval from transfer. No fake `payoutId`, no synthetic payout success, no provider endpoint invented.
3. For actual sandbox demonstration, use MF-11 separate authorized synthetic Hub debit of 50,000 VND (actual simulator operation and source event). That event is not linked as execution receipt for blocked request. `[TX][J]` imported debit posts Dr Unmatched Outbound / Cr Bank Clearing. Finance examines existing verified same-mode debit and bill, BILL-08 allocates under cap, Dr AP / Cr Unmatched Outbound, records outbound_references SANDBOX_OBSERVATION. Bill PAID from matched observation; blocked payout request remains blocked, explained in UI. Partial amount → PARTIALLY_PAID; unmatched remains review.
4. LIVE app may reconcile legitimately performed own-account external debit with authorized evidence only if eligible, not initiate payment through nonexistent personal-account payout. When general payout sandbox contract is officially supplied, extend request lifecycle with actual instruction id, beneficiary confirmation, send-once semantics, provider status and independent final evidence; require new G0 receipt before enabling. No mock fallback. T08.

## 8.5 Invoice, reporting and operations

### MF-16 — eInvoice provider discovery, draft and issue

```text
FINANCE -> INV-02 -> actual provider account/template/series/location sync
paid sandbox order -> INV-04 local draft -> INV-06 provider draft job
W -> POST invoices/create (is_draft=true) -> tracking code -> create/check
DB PROVIDER_DRAFT -> INV-16 + REQ-04 -> independent REQ-05 approval
FINANCE INV-07 -> W issue API -> issue/check -> provider confirmed ISSUED
UI INV-09/14 -> actual sandbox PDF/XML, clearly TEST
```

1. Read verified provider account and template/series/current-year/location/quota, INV-01–03/15. Never fabricate tax code/series. Paid order and exact item/tax snapshot, synthetic buyer and seller information per provider sandbox contract. INV-04 creates local immutable reference. INV-05 edits draft only.
2. INV-06 stores job before `[IO]` `POST /invoices/create` with is_draft true; store tracking code, `[R]` documented `create/check/{tracking_code}` until provider confirms draft. If provider returns acceptance not final, show pending. Timeout UNKNOWN, no new reference; reconcile.
3. INV-16 approval request binds exact snapshot; REQ-04/05 maker/checker, matching policy. INV-07 validates approved request, persists unique issue job, `[IO] POST /invoices/issue` using pinned provider contract; poll `issue/check/{tracking_code}`. Only final result ISSUED with actual number/document refs. Invoice issuance is not a financial movement or refund.
4. UI renders issued sandbox status, no claim of statutory valid invoice. INV-14 download via server validated reference and provider type. Store receipt/hash and metadata. T09.

### MF-17 — Invoice correction, draft deletion and documents

- Provider draft deletion: INV-11, check PROVIDER_DRAFT and no issue job, documented `POST /invoices/delete/{reference_code}`, confirm read-back, local DELETED_DRAFT; keep history. Issued cannot delete.
- Adjustment/replacement: INV-12/13 new child draft with immutable original reference, reason and corrected lines, no mutation of original. Approval via INV-16 + MF-12. INV-07 dispatch action selected by child kind (provider `adjust`/`replace`, not blindly original issue route). Only verified provider result closes job. Track parent chain and final replacement status as projection; original unchanged. Provider-specific capability required. Sandbox only by default; live requires legal/authorized eligibility.
- Download: INV-14 uses documented PDF/XML endpoint, verify tracking vs reference identifier in sandbox. Validate content type/size and filename, authorized app read; no arbitrary URL proxy. Usage/email logs optional provider read, show actual freshness and quota. T10 conditional.

### MF-18 — Cash flow and reports

REP-01 shows order counts and paid receivables, actual confirmed cash in/out, open exceptions, pending refunds, provider freshness and mode. REP-02 cashflow only authoritative bank movements, not orders/capture/approval; separate gateway clearing outstanding. REP-03 AR = issued sale less confirmed net allocations and applicable cancellation/credit accounting; REP-04 AP = issued bills less confirmed debit allocations. REP-05/06 journals with source trace. REP-07 bounded CSV redacted with audit. Mode filters mandatory, no aggregate sandbox + live cash. Example (synthetic): sale 100,000 posted; receive 100,000 → AR 0, confirmed cash in 100,000; supplier bill 50,000 → AP 50,000; simulated debit 50,000 matched → AP 0, cash out 50,000 in sandbox; refund success 20,000 → cash out total 70,000 if confirmed bank movement observed, sales returns 20,000; net movement 30,000 VND, not “wallet balance”. If refund provider result confirmed but bank debit not yet observed, show pending reconciliation rather than counting twice. Validate exact sums and balanced journals. T17.

### MF-19 — Ingress, queue recovery and notifications

| Boundary | Rule |
|---|---|
| Callback | Fixed binding → correct connection/product/mode. Authenticate configured contract, validate DTO, durable inbox + outbox before success ACK. Different provider families use separate auth; no generic HMAC assumption. |
| Worker | Claim idempotent event; immutable observation; canonical dedup; scoped allocation/reservation and journal transaction; after commit mark processed. |
| Duplicate | Same ID/hash ACK no extra side effect. Same ID different hash → conflict case and alert, no conflicting credit. |
| Retry | Authorized OPS-06 only requeues existing authenticated record. No endpoint to submit arbitrary fake provider event. |
| Crash/timeout | Persist operation before I/O; on uncertain write UNKNOWN and lookup. Bound retries/quotas and pause on unavailable credentials. |
| UI | Outbox publishes scoped invalidation event; notify appropriate members, refresh canonical state. No status from socket alone. |

Run application concurrency/recovery tests locally with synthetic fixtures: duplicate callback, delayed event, unknown provider state, worker interruption after accept, concurrent allocation/refund cap, cross-tenant and role enforcement, expired token. Never deliberately attack provider; real sandbox integration tests use normal documented paths. T13–T16. Operations page shows correlation/receipt IDs and safe error code, no raw auth or financial PII.

### MF-20 — Optional OAuth and SoundBox

Only if actual official credentials and sandbox entitlement obtained. OAuth delegated app: bind state/redirect to initiating authenticated user and workspace; provider consent and server token exchange; persist encrypted token reference/scopes; read allowed resources; revoke and stop sync. Do not bypass consent using team's personal key. SoundBox: eligible actual device/partner credentials, official pair/check and notify/check receipt, no stored OTP, failure independent of transaction status. If no verified sandbox, remain blocked; product UI notifications still provide value. Add routes and schema only after provider contract evidence, not assumed in core route count.

## 8.6 Live smoke and P2S boundary

### MF-21 — Real own-account personal collection demonstration

**Never begin until G0–G6 core controls pass**. Owner explicitly approves one capped small team-owned payment; verify legal/account terms, no unrelated customer's funds. Use dedicated LIVE database, keys, allowlisted provider worker and registered callback bindings; default live disabled. Confirm current account type/permissions and per-capability receipt. Use normal eligible direct QR/VA or hosted bank-transfer checkout as available. Verify actual provider dashboard, callback and transaction read, exact amount and one journal. No automated adversarial/negative tests on live, no payout, no live refund unless specifically approved and eligible (outside initial live smoke). Retain masked receipt and remove checkout exposure after demonstration. If payment lands late, reconcile; never repeat because app waiting. Display LIVE badge on all receipts/export. Keep sandbox data separate. G7 T12.

### MF-22 — P2S research/product integration

Build the fintech app as a legitimate application, not a deliberately vulnerable live target. P2S workstream deploys a separate synthetic clone with no real provider keys or network egress. Application tests use local synthetic domain evidence explicitly labeled as such; this is a lab-only fixture mechanism and not a fake implementation of SePay. Actual sandbox normal journeys are required independently for integration receipts.

| Step | Owner | Evidence |
|---|---|---|
| 1 | Backend | Freeze app build commit, OpenAPI, schema migration and local fixture hash; synthetic tenants/users/roles, independent DB and reset receipt |
| 2 | Frontend/backend | Record normal valid business flows (order create/issue/collect with synthetic evidence, reconciliation, approval, invoice); stable scenario IDs from `07` |
| 3 | Security lead | Configure P2S for owned local app only; verify isolation and approved execution scope before starting; retain run/build/config/fixture identifiers |
| 4 | Security lead | Collect reviewed invariant evidence; distinguish backend fault, candidate, confirmed business-rule violation; do not interpret 2xx or 5xx alone as vulnerability |
| 5 | Team | Human reviews redacted findings, fixes local application code, adds regression assertions, re-runs expected legitimate journey and verifies fix |
| 6 | Team | Present separate product demo + lab evaluation with honest labels; no provider test represented as security exploit and no claims against SePay or banks |

Source P2S SDK and artifacts linked in `00`. No financial data, provider credentials, real account identifiers or live network in P2S prompts/traces. No remote target URL entry in lab UI. No changes to production state from lab. P2S tests local product invariants defined in `03`; security lead can build a separate copilot workspace without coupling fintech backend to research implementation. G8.

## 8.7 Engineering delivery plan for the two teammates

### Proposed repo layout

```text
apps/
  api/                         NestJS REST controllers + auth + domain services
  worker/                      BullMQ/outbox, provider operations; deploy per mode
  web/                         React/Vite UI + typed API client
  lab-api/                     separate owned synthetic clone, no provider egress
packages/
  contracts/                   generated OpenAPI/types + DTO schemas
  domain/                      pure money/state/guard functions
  providers/                   banking-v2, gateway, bankhub, refund, einvoice
  testkit/                     isolated application fixtures (not provider mocks in acceptance)
prisma/                        migrations, composite FKs/partial indexes/checks
infra/                         compose, secrets refs, environment network rules
scripts/                       normal sandbox smoke, receipt checks, data reset for lab only
docs/                          these nine files
```

This is a proposed layout; no codebase has been created or deployed. `lab-api` may instead be same API build configured in separate synthetic environment with enforced network isolation. Never use a production fallback from lab.

| Work package | Backend teammate A | Frontend teammate B | Shared acceptance / dependency |
|---|---|---|---|
| WP0 G0 | actual SePay docs/access receipts, lock versions, secret refs | provider availability UX, sandbox labels | capability matrix before promising features |
| WP1 G1 | auth, challenges, membership, scoped data layer/migrations, money, audit/outbox, OpenAPI | shell, auth, role/mode switch, generated client, design system | local route/state tests and no cross-mode cache |
| WP2 G2 | catalog/sales, Banking v2 adapter, raw-auth callback, inbox/normalization/matching/ledger, direct QR & eligible VA | catalog/order/checkout, transaction explorer, progress/exception screens | actual sandbox T02/T03 and exact DB journal |
| WP3 G3 | environment-isolated PG worker, signed checkout/IPN/status lookup | hosted form submission and return UX, enabled method selection | actual supported gateway receipts T04/T05 |
| WP4 G4 | Bank Hub company/link token/events/account sync/simulator | Hosted Link SDK wrapper, link/unlink/reactivate, S16 simulator | actual sandbox T06/T08, no fake payout |
| WP5 G5 | approvals, refund cap/idempotency, supplier bill matching, eInvoice async/approval/corrections | approval inbox, refund & bill timeline, invoice workflow/download | actual sandbox T07/T09; conditional T10/T11 |
| WP6 G6 | reports, export, operations health/recovery, concurrency and integration tests | dashboards, reports, audit, accessibility, Playwright | T13–T17 and screenshots/evidence |
| WP7 G7 | live deployment profile only for approved own-account collection | live warning and cap UX; clear sandbox switch | owner + lead approve and verify normal smoke T12 |
| WP8 G8 | fixture/OpenAPI/build/reset support for security lead | app journeys and optional lab bridge | lead owns P2S isolated run and regression, T18 |

**Parallelization:** after WP1 shared schemas, A can implement provider modules while B builds screens against generated OpenAPI and local domain fixtures; frontend fixtures are not evidence of a real provider integration. WP3 and WP4 can progress independently once receipts available. WP5 approvals and accounting can be implemented before provider access; blocked operations stay blocked. Neither teammate should invent endpoints or provider statuses to get UI green. Keep PRs by vertical slice; one real working sandbox collection is better than twenty fake flows.

### Definition of done for every vertical slice

- Route(s) from `04` implemented, OpenAPI contract generated, DTO/enum values from `06`, scoped role guards and DB constraints from `01/03`.
- State transitions and before/after transaction assertions from `02`. Error/unknown states and provider eligibility in FE. No browser authority over paid/issued/linked status.
- Unit tests pure logic, PostgreSQL integration tests for constraints and transactions, API e2e role/mode/idempotency, Playwright normal and error UI. Negative/fault injection stays in local isolated tests.
- Real provider sandbox normal-path receipt when supported: redacted wire request/response, actual callback/read-back, provider ID, timestamp, contract/version, local journal and state assertions. If provider entitlement missing, explicitly BLOCKED. No mocks counted as integration. Never commit actual secret or PII.
- Evidence files and source refs recorded; review by other teammate. Product ready only when implemented paths have passed relevant gates, conditional features visibly disabled.

## 8.8 Release acceptance and demo plan

**First demo (core):** Owner enters sandbox workspace; cashier creates 100,000 VND sale, chooses real Banking sandbox direct QR/order VA, official simulator completes incoming payment, authenticated callback and transaction list agree, dashboard shows paid with ledger. Show normal hosted PG checkout separately if approved. Finance opens reconciliation and audit. This is a functioning fintech app, not a P2S-only demo.

**Second demo (breadth):** actual Bank Hub sandbox link, provider synthetic debit, supplier bill/approval and observed reconciliation (clearly not payout); real official Banking refund sandbox with original source and independent approval; eInvoice sandbox draft/issue/document. If any product access not granted, disclose blocked and show implemented safe surrounding workflow, do not simulate provider success locally.

**Third demo (security):** separate P2S workspace testing only synthetic clone, redacted evidence of app business-rule regression and human-reviewed fix. Show before/after regression outcome. Do not claim discoveries on SePay/MoMo or other live financial systems. Live personal payment demo optional, separately capped and approved; never necessary to demonstrate robustness of platform.

| Release checklist | Pass condition |
|---|---|
| Provider source contract | G0 evidence for each enabled rail, current provider scope and exact SDK version pinned |
| Data isolation | no sandbox transaction, token or checkout ID can cross to live; no mixed PG SDK env |
| Financial integrity | confirmed cash movement counted once; balanced journal; amount caps and maker/checker enforced |
| Async reliability | accepted ≠ completed; unknown reconciled, duplicate no double effect, bounded retry |
| Product breadth | collection, bank feed, matching, refund and invoice supported where actual sandbox access; no fabricated unsupported capabilities |
| UI honesty | TEST/LIVE on all screens/documents, unsupported reason, no fake balance, payout simulation distinction |
| Security and privacy | no real PII/secrets in repo/logs/model; actual provider calls only supported normal flows; P2S lab isolated |
| Reproduction | build commit, migrations, OpenAPI hash, capability receipts, test matrix T01–T18 and redacted evidence; conditional BLOCKED explicit |

The intended final project is a well-instrumented merchant-finance platform with real documented SePay integrations where available, and a separate P2S-powered assurance workspace. Full enterprise product access, especially generic disbursement, remains a dependency to resolve with SePay rather than an implementation promise. Keep these documents synchronized whenever a provider receipt changes a contract or an application schema changes.
