# 02 — State machines and transactional boundaries

**Scope:** application-local state, not a claim about provider enums. Preserve raw external statuses separately. See `06-enum-domains.md` and provider source IDs in `00`. All transitions require matching workspace/environment, allowed actor, current version, and audit/outbox emission on committed changes. Unknown status is quarantined; do not use catch-all success mappings.

## 2.1 General execution model

```mermaid
stateDiagram-v2
 [*] --> QUEUED
 QUEUED --> IN_FLIGHT
 IN_FLIGHT --> SUCCEEDED: confirmed response or reconciliation
 IN_FLIGHT --> FAILED: definitive rejection
 IN_FLIGHT --> UNKNOWN: ambiguous timeout/crash
 UNKNOWN --> SUCCEEDED: authoritative lookup
 UNKNOWN --> FAILED: definitive absence/rejection
 UNKNOWN --> IN_FLIGHT: same documented idempotency key only
```

Every write to a provider follows this pattern (`provider_operations`). Persist operation key and canonical request hash **before** network I/O; commit local operation + outbox, then worker calls the fixed provider adapter outside DB transaction. If provider accepted but worker failed before DB write, mark UNKNOWN. Reconcile via documented identifiers or status; if neither possible, route to manual case. Never create a new key or switch environment automatically. Reads may retry with bounded exponential backoff; writes only where product guarantees semantics. Vendor 202/200 may only mean accepted; domain state does not become final until confirmed.

`[TX]` means atomic DB commit including audit and outbox. `[IO]` means external provider call outside transaction. `[J]` means journal entry with balanced lines. `[R]` means read-back/reconciliation. For a race, lock the aggregate row (`FOR UPDATE`), then compare state/version and guard conditions. Use consistent lock order: order → intent → canonical movement → request → refund reservation → journal (when needed, sort multiple IDs); retries after serialization failure must not repeat external writes.

## 2.2 Identity, membership and provider capability

| Entity | From → to | Trigger / guard | Writes / side effect |
|---|---|---|---|
| User | PENDING → ACTIVE | verified email or controlled invitation | users, auth audit |
| User | ACTIVE → SUSPENDED | security/owner policy; cannot re-enable via session | revoke sessions, deny API |
| Membership | INVITED → ACTIVE | invitation redeemed by intended identity | membership, audit |
| Membership | ACTIVE → REVOKED | OWNER; protect last owner | revoke workspace access, invalidate cached roles |
| Connection | PENDING → VERIFIED | successful capability-scoped authenticated probe | store receipt, no live write |
| Connection | VERIFIED → DEGRADED | expired token, quota, provider mismatch | pause writes, alert |
| Connection | DEGRADED → VERIFIED | renewed credential and new probe | resume permitted reads/writes |
| Connection | any → REVOKED | disable/consent withdrawal | stop future jobs, retain history |
| Capability | UNVERIFIED → ENABLED | G0 evidence, bank/plan/environment verified | provider_capabilities; expires_at |
| Capability | any → BLOCKED | unsupported, expired, no provider contract | deny; no silent fallback |

LIVE writes require explicit activation, current entitlement and configured cap. SANDBOX simulation capability is never ENABLED in LIVE. Opening another workspace mode is not a transition of an existing resource.

## 2.3 Sales orders, payment intents, VA

```mermaid
stateDiagram-v2
 [*] --> DRAFT
 DRAFT --> OPEN: issue and post sale
 DRAFT --> CANCELLED: abandon draft
 OPEN --> PARTIALLY_PAID: eligible confirmed allocation
 OPEN --> PAID: full confirmed allocation
 PARTIALLY_PAID --> PAID: balance received
 OPEN --> CANCELLED: no allocations and provider routes closed
 PARTIALLY_PAID --> REVIEW_REQUIRED: incompatible amount or exception
 OPEN --> REVIEW_REQUIRED: late or ambiguous match
 REVIEW_REQUIRED --> OPEN: case resolved no allocation
 REVIEW_REQUIRED --> PARTIALLY_PAID: confirmed partial
 REVIEW_REQUIRED --> PAID: confirmed full
```

| From → to | Actor & condition | Writes |
|---|---|---|
| DRAFT → OPEN | CASHIER/FINANCE, server recomputes price, valid policy/customer; issue once | `[TX][J]` AR / revenue; freeze item snapshots, create event |
| DRAFT → CANCELLED | creator/FINANCE; no commercial posting | `[TX]` mark archived |
| OPEN → PARTIALLY_PAID | system, confirmed partial under policy | `[TX][J]` allocation and cash posting |
| OPEN/PARTIALLY_PAID → PAID | system, sum net confirmed allocation equals total | `[TX][J]` allocation, notifications, invoice eligibility |
| OPEN → CANCELLED | FINANCE, no confirmed allocation, all payable intents closed by provider when applicable | `[IO][R]`, `[TX][J]` reverse sale, retain late-receipt routing |
| OPEN/PARTIALLY_PAID → REVIEW_REQUIRED | system, incompatible or ambiguous observation | case; no unauthorized allocation |
| REVIEW_REQUIRED → OPEN/PARTIALLY_PAID/PAID | FINANCE confirmed resolution and guard; recompute from receipts | `[TX][J]` if needed |

Refund is tracked separately from order collection; PAID denotes originally collected, not net retained. UI displays collected/refunded/net separately. A refund does not reopen a paid sale automatically. Order with money cannot be cancelled by a simple status patch; separate accounting correction/refund workflow.

### Payment intent (per rail attempt)

| From → to | Trigger and condition | Notes |
|---|---|---|
| CREATED → PROVISIONING | choose eligible same-mode account/rail; freeze amount/code | direct QR may become READY without external write |
| PROVISIONING → READY | provider VA receipt or server-signed hosted form ready | keep provider order ID when available, not invented |
| PROVISIONING → UNKNOWN | ambiguous create timeout | lookup by immutable code; no second active intent |
| PROVISIONING → FAILED | definitive failure | may create new intent only after confirmed no live payable route |
| READY → AWAITING_CONFIRMATION | customer views/submits checkout; not proof of payment | browser signal only |
| READY/AWAITING_CONFIRMATION → CONFIRMED | authenticated/verified provider observation + valid correlation | recompute order, allocation under lock |
| READY/AWAITING_CONFIRMATION → EXPIRED | local expiry; provider status queried if possible | continue processing late payments; no money disappears |
| READY/AWAITING_CONFIRMATION/EXPIRED → CANCEL_PENDING | request eligible provider cancellation | never cancel already paid movement |
| CANCEL_PENDING → CANCELLED | provider confirms closure; direct QR token revoked locally only | underlying bank still can receive manual transfer |
| CANCEL_PENDING/UNKNOWN → CONFIRMED | authoritative receipt supersedes stale operation | log race, don't discard payment |
| EXPIRED/CANCELLED → REVIEW_REQUIRED | late receipt observed | manual case, no automatic fulfillment unless policy and evidence permit |
| UNKNOWN → READY/FAILED/CONFIRMED | reconcile authoritative provider detail | human review if uncertain |

`CONFIRMED` here means collection matched/confirmed for this intent (not entire sale if partial). For eligible BIDV partials, use intent `AWAITING_CONFIRMATION` until full or close/reconcile per bank policy; store partial allocations and vendor state independently. Prevent concurrent payable rail creation by partial unique index/transaction. Direct QR is never revocable at the bank by invalidating local checkout; keep old code as historical alias and surface late payments.

### VA lifecycle

`PROVISIONING → ACTIVE → USED / EXPIRED / CANCELLED`, with `UNKNOWN` on ambiguous create/cancel. Static account VA stays ACTIVE after receipts; order VA may become USED on payment as bank reports. Provider `Unpaid` maps to ACTIVE, `Paid` to USED only when confirmed, raw labels retained. `EXPIRED` is local expiry until verified provider state; cancellation only for eligible Unpaid/Pending; additional VA requires parent order eligible. No reuse of number after closure; uniqueness scoped to provider account and connection. Exact-amount banks do not support partial provider order transitions; app case for mismatches. Never construct provider-issued VA numbers locally.

## 2.4 Bank Hub connection/session

| Local state | Event/action | Next state | Guard/side effect |
|---|---|---|---|
| REQUESTED | server creates Link Token | TOKEN_READY | company mapped, provider xid stored, expiry; hosted URL only to authorized requester |
| TOKEN_READY | SDK open or link initialized | OPENED | visual status only; not permission to sync |
| OPENED | SDK success/finished event | VERIFYING | poll own API and provider detail; do not mark account linked from client |
| TOKEN_READY/OPENED/VERIFYING | BANK_ACCOUNT_LINKED / confirmed completion | COMPLETED | match token/session/company/account via authenticated event + provider read; persist account |
| TOKEN_READY/OPENED | onExit | EXITED | user may retry new session; subsequent authentic success handled as late event, do not discard |
| TOKEN_READY/OPENED | token/session expiry | EXPIRED | revoke if supported; generate fresh session only on explicit retry |
| any nonfinal | local revoke + provider confirmation | REVOKED | link token disabled, no account unlink assumption |
| any | unmatched/mismatching event | REVIEW_REQUIRED | store observation, never assign account based on browser data |

For UNLINK or REACTIVATE, create a **new session** with immutable purpose and target scoped account, not overwrite completed link session. `provider_accounts` ACTIVE→DEACTIVATION_PENDING→DEACTIVATED→REACTIVATION_PENDING→ACTIVE only after provider evidence; revoke local access immediately on requested consent withdrawal while external operation pending. `REVIEW_REQUIRED` on contradictory evidence. Historical transactions retained according to consent/retention policy; no new collection/sync after deactivation. Vendor Bank Hub lifecycle events (`LINK_TOKEN_CREATED`, `LINK_SESSION_INITIALIZED`, `LINK_SESSION_STATE_CHANGED`, `BANK_ACCOUNT_LINKED`, `LINK_SESSION_COMPLETED`, unlink/reactivate-specific events) are event observations, not our local states. [S11–S15].

## 2.5 Inbox, canonical transactions, reconciliation and ledger

```text
request → verify product auth + scoped connection → durable inbox ACCEPTED → ACK
                         ↓ invalid auth: reject (no domain side effect)
worker → normalize observation → canonical movement / unresolved correlation
      → [TX] allocate or unapplied accounting + journal + order projection + outbox
      → PROCESSED or REVIEW_REQUIRED
```

| Entity | Transitions | Invariant |
|---|---|---|
| Inbox | ACCEPTED → PROCESSING → PROCESSED / RETRY / DEAD_LETTER / REVIEW_REQUIRED | authenticated, unique event key, same hash duplicate ACK; conflicting duplicate case |
| Observation | immutable once accepted | exact amount/direction/currency, immutable provenance; raw status separately |
| Bank transaction | UNMATCHED → PARTIAL_MATCH / MATCHED / REVIEW_REQUIRED; PARTIAL_MATCH→MATCHED; any→REVIEW_REQUIRED when conflict | one underlying movement, no double-posted IPN and bank sync |
| Allocation | CONFIRMED → REVERSED via new linked reversal event | never overwrite amount/actor; lock aggregate, compensating journal |
| Case | OPEN → IN_REVIEW → RESOLVED / DISMISSED; RESOLVED may reopen on new evidence | reason, evidence, actor/time mandatory |
| Journal | DRAFT (transaction internal) → POSTED | balance check at commit, immutable; correction new reversal entry |
| Sync job | QUEUED→RUNNING→SUCCEEDED / FAILED / RETRY / UNKNOWN | cursor only after durable commits; overlapping lookback dedup |

Auto-match only when unique order or intent with same mode, verified account and expected code/VA/provider reference + exact or eligible partial amount. Otherwise quarantine (unmatched, ambiguous, over/under, late, wrong direction, duplicate collision). For unmatched incoming movement on own designated accounting feed, record unapplied receipt once; confirm allocations later. For conflicting cross-family event hold posting until identity can be established. A manually matched transaction must already be provider-confirmed; human may assign evidence, never type a fabricated bank transaction. System holds unmatched outgoing as separate review/suspense posting only according to accounting policy; does not infer authorized payout from debit. Reconcile gateway settlement versus direct bank clearing with explicit matching, no second collection.

## 2.6 Refund, supplier bill and outbound approval

### Financial request

```mermaid
stateDiagram-v2
 [*] --> DRAFT
 DRAFT --> SUBMITTED
 SUBMITTED --> APPROVED: independent approval of revision
 SUBMITTED --> REJECTED
 SUBMITTED --> CANCELLED
 APPROVED --> EXECUTING: entitlement and recheck
 APPROVED --> BLOCKED: provider unavailable or entitlement expired
 APPROVED --> CANCELLED: not sent
 EXECUTING --> PENDING_PROVIDER
 EXECUTING --> UNKNOWN: ambiguous response
 PENDING_PROVIDER --> COMPLETED: provider final succeeded
 PENDING_PROVIDER --> FAILED: provider final failed
 UNKNOWN --> PENDING_PROVIDER: reconcile
 UNKNOWN --> COMPLETED: reconcile
 UNKNOWN --> FAILED: definitive failure
```

All submission/approval transitions are `[TX]` with revision hash, requester identity, immutable beneficiary/source, amount and policy version. Requester cannot approve own. On edit clone revision, clear approvals. Approval expires or policy changes before execution → BLOCKED/re-submit, no stale execution. Execution worker rechecks maker/checker and current entitlement. Approval alone does not move money or post a journal. For blocked general payouts, allow drafting/approval for demonstration only if UI explicitly says execution unavailable; preferably `APPROVED→BLOCKED` and manual external evidence reconciliation, not COMPLETED. Sandbox simulator is an independent inbound observation path, not execution of that payout request.

### Refund reservation and provider states

| From → to | Trigger | Effect |
|---|---|---|
| RESERVED | approved refund worker under source lock | reserve cap across order and transaction refund APIs |
| RESERVED → SUBMITTED | operation key persisted, send once | `[IO]` original source only; no recipient override |
| SUBMITTED → PENDING | provider pending | keep reservation; poll with same environment |
| SUBMITTED → UNKNOWN | network ambiguous | keep reservation, lookup or same documented key only |
| PENDING/UNKNOWN/SUBMITTED → SUCCEEDED | authoritative final status `succeeded` | `[TX][J]` post reversal/refund once, request COMPLETED |
| PENDING/UNKNOWN/SUBMITTED → FAILED/REJECTED | authoritative final failure | release reservation; request FAILED |
| RESERVED → CANCELLED | before external dispatch | release reservation |

No release of reservation on timeout. Distinguish `refund_busy` (documented no new record) from `vietinbank_map_connection_error` (may retain pending record). Persist `refund_id` if available. Reconcile via detail/list. Do not report refund complete on HTTP status or browser event. Live refund unavailable on team's personal account unless provider confirms eligible newly supported product. No routing live refund into sandbox. [S10].

### Supplier bill

`DRAFT → OPEN → PAYMENT_REVIEW → PARTIALLY_PAID/PAID`, or `DRAFT/OPEN → CANCELLED` if no movement and reversal of bill posting as appropriate. Supplier bills are accounts payable, not bank instructions. A confirmed debit can be allocated to a bill after review and evidence; SANDBOX Bank Hub simulator debit may create `outbound_references.source=SANDBOX_OBSERVATION`, UI explicitly “simulated outgoing transaction reconciled.” No payment-provider payout completion claim. A live imported debit may reconcile an authorized externally performed payment with evidence; application must not initiate it. If SePay grants a general payout sandbox contract in future, extend with separate provider instruction ID + status machine before enabling.

## 2.7 eInvoice lifecycle

```text
DRAFT → CREATE_QUEUED → CREATING → PROVIDER_DRAFT → ISSUE_QUEUED → ISSUING → ISSUED
                           ↘ UNKNOWN / FAILED             ↘ UNKNOWN / FAILED
PROVIDER_DRAFT → DELETE_PENDING → DELETED_DRAFT (confirmed provider deletion)
ISSUED → correction CHILD (ADJUSTMENT or REPLACEMENT); original preserved
```

Store `reference_code` before first create; tracking codes for create and issue separately. Discover active provider account/template/series/current year and optional seller location. Build exact totals server-side. For direct issue (`is_draft:false`) CREATING can end ISSUED only when provider confirms; MVP default two-step draft review to prevent accidental issue. Poll create/issue/check endpoint at documented cadence, stop after bounded attempts and move UNKNOWN/reconciliation. Do not send new create because poll timed out. Only authorized finance and independent approver can request issuance under local policy. Issued invoices immutable; corrections use approved child reference, link chain, provider state and legal review. Provider final result determines child status; replacement supersession shown after child confirmed. Download PDF/XML via validated provider reference. Sandbox documents clearly simulated, not statutory invoices. [S16].

## 2.8 Optional OAuth/device and lab

OAuth grant: `PENDING_CONSENT→ACTIVE→EXPIRED/REVOKED` (approved app only); state nonce bound to user/workspace, code exchange on server, scopes explicit, rotate refresh, stop on revoke. No unverified sandbox host.

SoundBox: `UNPAIRED→PAIRING→ACTIVE→DEGRADED/REVOKED`, OTP entered directly in authorized flow, never persist OTP. Delivery `QUEUED→SENT→CONFIRMED/FAILED/UNKNOWN`; speaker failure cannot affect payment.

P2S lab run: `PLANNED→FIXTURE_READY→RECORDING→REPLAY_READY→RUNNING→REVIEW→CLOSED` or `FAILED/ABORTED`; only synthetic lab network with provider egress denied. Any run targeting a live profile must be refused before start. Security lead owns fixture reset and evidence; domain flows available in `08`. A test observation is not a production transaction and must never update the merchant platform.

## 2.9 State transition acceptance checklist

- State changes via commands only, no generic PATCH status. Stale version conflict yields 409; invalid transition 422. Terminal state cannot regress due to late or out-of-order events; late monetary evidence still recorded and reviewed.
- Concurrent callbacks, poll results and operator commands converge on same projection; duplicate no duplicate ledger/notification.
- Each provider operation captures before/after state and receipt hash, without PII in logs. State diagram implementation tests cover permitted edges and rejection of invalid edges, including crashes across external write boundaries.
- Reports derive financial status from confirmed postings/allocations; reconciliation exceptions remain visible; frontend reloads canonical state on realtime invalidation.
