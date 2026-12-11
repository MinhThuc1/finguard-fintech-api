# 07 — Scenario paths, actor journeys and acceptance scenarios

**Audience:** frontend engineer, backend engineer, integration QA, P2S lead. This document describes screen behavior and testable paths for the proposed platform. `04` is canonical for API IDs and payloads, `05` for use cases, `02` for status transitions, `03` for invariants. Use local synthetic users and official SePay sandbox accounts; never perform adversarial testing against provider APIs. The demo can show supported live collection on the team's own account only after G7. `TEST / SANDBOX` is always visible in the simulated product experience.

## 7.1 Navigation and interface shell

The merchant console is a desktop-first responsive workspace. Global header: workspace, persistent mode switch, role, connection health, last successful sync, notifications. Mode switching clears TanStack Query cache, closes realtime streams, cancels unsent forms and reloads all data in new scope. Unsaved changes prompt before switch. Deep links include workspace and mode, and must not preserve a resource ID across modes. Customer checkout is independent of this shell: only public token, beneficiary/payment information and status. No provider token in client, no PII in analytics. Use VN locale (`vi-VN`, currency VND) with English alternative and local time display; preserve UTC on wire.

| Screen ID | Suggested client route (relative to `/w/:wid/:mode`) | Actors | API IDs | UI contents and decisions |
|---|---|---|---|---|
| S01 | `/login`, `/register`, `/verify` (global) | Guest | AUTH-01–06, AUTH-11 | Email verification, login, loading/error, session recovery |
| S02 | `/workspaces`, `/members` | OWNER/Member | AUTH-07–10, AUTH-12 | Create, accept invitation, assign roles, member revocation |
| S03 | `/setup` | OWNER | CFG-01–07 | Provider product cards, eligibility receipts, mode-specific connection status, secure setup instructions |
| S04 | `/overview` | OWNER/FINANCE/AUDITOR | REP-01–04 | Confirmed cash flow, receivables/payables, exceptions, sandbox badge; balances unknown vs zero |
| S05 | `/catalog`, `/customers` | FINANCE/CASHIER (read) | SALE-01–06 | SKU/customer tables, edit/archive, role-gated actions |
| S06 | `/sales/new` | CASHIER/FINANCE | SALE-04, SALE-08, SALE-10 | Item editor, server totals, draft version, issue |
| S07 | `/sales`, `/sales/:id` | CASHIER/FINANCE/AUDITOR | SALE-07,09,11,12; COL-01–04,08 | Timeline, order balance, payment rail selection, amount and mode, retry status, cancellation |
| S08 | `/checkout/:token` (public global) | CUSTOMER | PUB-01–03 | Direct QR/VA or hosted form; sandbox simulation instructions, expiry, waiting state, verified paid status |
| S09 | `/banking/accounts` | OWNER/FINANCE/AUDITOR | BANK-01–03,06, COL-07 | Account card, source, masked ID, balance freshness, provider options |
| S10 | `/banking/link`, `/banking/link/:id` | OWNER | HUB-01–06,08 | Company setup, hosted link, exit/expiry, verify or reconnect |
| S11 | `/banking/transactions`, `/banking/transactions/:id` | FINANCE/AUDITOR | BANK-04,05, REC-01, OPS-07 | Filters, canonical movement and verified source history, sync receipt |
| S12 | `/reconciliation`, `/reconciliation/:id` | FINANCE/AUDITOR | REC-02–07 | Exceptions, evidence, reviewed allocation/reversal, audit |
| S13 | `/finance/refunds`, `/finance/refunds/:id` | FINANCE/APPROVER/AUDITOR | REF-01–05, REQ-01–07 | Original payment, amount cap, approval, pending provider status, void distinct |
| S14 | `/suppliers`, `/bills`, `/bills/:id` | FINANCE/APPROVER/AUDITOR | BILL-01–09 | Supplier details, versioned beneficiary, bill due, approval, observed debit evidence |
| S15 | `/approvals`, `/approvals/:id` | APPROVER/FINANCE | REQ-01–07 | Frozen request revision, maker/checker decision, status and audit |
| S16 | `/sandbox/transactions` | OWNER/FINANCE | HUB-07, BANK-05, OPS-04 | Official Bank Hub test-event simulator; label “not a payout” |
| S17 | `/invoices`, `/invoices/new`, `/invoices/:id` | FINANCE/APPROVER/AUDITOR | INV-01–16 | Account/series discovery, draft/create/approve/issue, status, corrections and download |
| S18 | `/reports`, `/ledger/:id` | FINANCE/AUDITOR | REP-01–07 | Cash flow, outstanding, journal drilldown, export |
| S19 | `/operations`, `/audit`, `/notifications` | Role-scoped | OPS-01–07 | Provider operations, retry of verified events, health, audit and redacted notifications |
| S20 | separate lab console `/lab` | SECURITY_ANALYST | LAB-01–03 | Run synthetic workflow review, evidence and regression; no production credentials |

OWNER can perform only explicitly authorized commands; APPROVER has no right to edit request or perform finance commands unless separately assigned, and still cannot self-approve. AUDITOR has read-only privileges (export creates audit event). Use one permissions service, but always enforce server-side. S04 not available to CASHIER; their home is S07 sales list. All async jobs use a shared operation-state panel (`QUEUED`, `IN_FLIGHT`, `UNKNOWN`, etc.) with poll URL and safe retry instructions. No fake success on accepted jobs.

## 7.2 OWNER journeys

### OWN-01 — First-time workspace and sandbox activation
- Entry S01→S02, register, verify email, log in, create workspace. `AUTH-01/02/03/07`. Owner invites finance and approver identities. Accept invitations with authenticated intended recipient `AUTH-09/12`. DB `users`, `identity_challenges`, `memberships`. Verify last owner protection.
- S03 select sandbox. Provision Banking sandbox credential securely on server (not through general client form). `CFG-04`→`CFG-05`→`CFG-07`; read provider list and scopes, record actual receipt. If denied/expired/unknown, UI displays blocked/degraded; no fake account.
- Repeat with Payment Gateway merchant credential, Bank Hub partner credential, eInvoice client credential independently. Do not reuse one key or assume personal plan includes all services. Link to official docs S01–S19 in master. Verify receipts in S19.
- Exit: sandbox connection matrix populated for verified products; no live credential, no live enabled by default. Test initial dashboard shows empty data rather than invented balances. Gate G0/G1.

### OWN-02 — Live collection enablement
- S03 show live mode disabled. Owner supplies approved own-account credentials through vault setup; read account/feature evidence `CFG-04/05`, `BANK-02/03/06`. Operator reviews enrollment, bank account type, supported QR/VA channels, limits and webhook verification. `CFG-02` enables only approved collection cap and actual verified capability. Default no outbound live capability.
- Separate live database starts with no sandbox orders/receipts. If personal bank does not support order VA, show live direct QR only and separate sandbox VA journey. Verify UI never switches active payment mode silently.
- Gate G7: capped team-owned normal payment only; compare receipt in provider dashboard and account history. After demo revoke/disable connection if no continuing use; retain audit. No public checkout distribution to unrelated customers.

### OWN-03 — Membership and access revocation
- S02 list members, invite CASHIER, FINANCE, APPROVER, AUDITOR. Test role change using version and valid invitation. Revoke member → stale session denied next API request; FE resets on 403/404.
- Deny remove final owner; multi-role owner/finance still cannot approve own request. No role change from public checkout or provider callback. Test with separate sessions A/B; compare response and DB.

### OWN-04 — Bank Hub hosted link lifecycle
- S10 `HUB-01/02` create synthetic company in real sandbox. `HUB-03` purpose `LINK_BANK_ACCOUNT`, poll `HUB-04`, load official hosted SDK/URL. User completes provider sandbox bank journey. On success callback, show VERIFYING, call `HUB-05`, wait for authenticated event and provider detail. Only COMPLETED permits S09 account display/sync.
- Exit or expiry path: EXITED/EXPIRED, don't mark linked; explicit retry creates new session. If authoritative late completion arrives, reconcile and notify rather than accepting stale browser result.
- Unlink: new hosted session purpose UNLINK, target same account; disable local sync on request, provider confirms DEACTIVATED. Reactivate with fresh token and provider confirmation. Test no old link token reuse, no account reassignment across companies.
- Gate G4 requires actual sandbox event and account detail receipts. If no partner access, screen remains BLOCKED; do not use mock banking modal.

## 7.3 CASHIER and CUSTOMER journeys

### CASH-01 — Create and issue sale
- S05 select existing catalog products/customer (cashier read-only). S06 `SALE-08` draft, `SALE-10` edits. Display server-computed amount; do not calculate authority in browser. `SALE-11` issue transitions OPEN; S07 read via `SALE-09`.
- Alternative: stale draft edit → 409 reload; missing SKU/archived product → validation; cashier accesses only own order. After issue items immutable, price changes cannot change payment.
- DB: one sales order and item snapshots; journal SALE_ISSUE Dr AR / Cr sales (assuming no tax); duplicate submit same key returns same result. Gate G1.

### CASH-02 — Direct transfer collection
- S07 `COL-01` DIRECT_QR, select authorized account, wait READY from `COL-02`, `COL-03` token. S08 displays verified masked/necessary payment destination, reference and amount, countdown. Sandbox shows official provider simulator workflow, no payable live QR. Customer completes normal transfer through official bank/sandbox, app waits.
- Callback WH-01 accepted durably; worker validates exact movement and matches. S08 status refresh PUB-02 → confirmed; S07 sale projection PAID, notification. Test sale remains OPEN when only QR generated. Duplicate IPN/poll does not increase cash. See MF-04.
- Wrong amount, missing reference, late receipt: show pending/manual review, not automatic paid. Customer must not be prompted to pay twice solely because status delayed; provide reference for finance support.

### CASH-03 — Unique order VA
- S07 eligible rail ORDER_VA, bank options from BANK-06; worker creates provider order. UI displays returned VA and expiry, not generated number. Sandbox normal payment simulation. Payment and provider order detail reconciled; same order amount paid.
- Sacombank exact amount route only when enabled; other bank-specific behavior from G0 receipt. If additional VA supported use COL-05 as finance; aliases point to same order and allocation cap. Test local expiry retains history. If no bank eligibility, button disabled with reason.

### CASH-04 — Hosted gateway checkout
- S07 select PG_BANK_TRANSFER (or eligible NAPAS/CARD sandbox). `COL-01/03`; public S08 `PUB-03` returns signed form and allowlisted provider action; submit form to hosted checkout. Provider handles user/card inputs. App return page displays status from PUB-02, not URL query params. PG IPN plus detail reconciliation confirms eligible capture. If settlement pending show clearing, not final bank cash.
- Error/cancel redirect: remains awaiting, poll; user can resume only when same intent valid. If expired/cancelled and no confirmed provider outcome, explicit retry after authoritative reconciliation. Gate G3 requires method-specific sandbox receipt.

### CUSTOMER-01 — Token expiry and delayed provider event
- Public checkout expired returns 410 and minimal details. No other order lookup. Finance sees late confirmed incoming event as exception with original code/VA, reviews it instead of deleting it.
- Changing amount in browser state does not alter actual signed checkout/expected amount. Local test harness verifies server DTO rejects unexpected mutation fields; provider receives only legitimate supported sandbox requests.

## 7.4 FINANCE / APPROVER journeys

### FIN-01 — Import and reconcile transactions
- S09 choose account, S11 call BANK-05 with bounded date range. Poll OPS-07 status; list actual normalized canonical movements. Drill into receipt sources REC-01 (redacted, no secrets). If identical bank notification also arrived, movement remains one. If independent PG and Bank API data ambiguous, show separate observations pending verified correlation, do not auto-merge by amount/time alone.
- S12 open cases, filter by amount mismatch/late/unknown. Assign with REC-04; inspect original sale, confirmed transaction, prior allocations; REC-05 reviewed allocation. DB transaction enforces sums; one posting event. Dismiss with REC-06 leaves unapplied cash visible. Reverse wrong allocation REC-07 append correction; order status recomputed, history retained.
- Test concurrency in isolated app integration: two workers competing for same receipt cannot over-allocate. Use synthetic evidence fixtures for negative application cases only, actual SePay sandbox normal paths for vendor contract proof.

### FIN-02 — Refund via real official Banking sandbox
- S13 from eligible same-mode confirmed transaction `REF-01` DRAFT. UI shows available refund amount, original receipt and destination implied by provider (no arbitrary recipient). `REQ-04` submitted immutable revision.
- S15 different approver sees exact frozen payload; approves REQ-05. Worker locks and reserves amount, persists provider idempotency key, sends official documented refund request. REF-03/04 displays pending/unknown/final state; successful provider outcome posts correction; rejected releases cap. No success on HTTP acceptance alone.
- Failure branches: excessive amount, unapproved, wrong mode/source, stale policy rejected before dispatch; timeout retains reservation, same-key safe reconciliation only. Personal LIVE refund unavailable by default; do not create a sandbox refund of a live source. Gate G5.

### FIN-03 — Card void where eligible
- From S07 card capture choose REF-05 only if provider confirms eligible pre-settlement state. Review/approve through S15; worker `order.voidTransaction`, read-back/IPN. UI distinguishes void vs cancel vs refund. If settled or method unavailable, action blocked pending documented contract; no fallback to Banking refund unless original eligible Banking receipt and separately authorized operation.

### FIN-04 — Supplier bills and approval (no invented chi hộ)
- S14 create supplier and versioned beneficiary, draft/issue bill (BILL-02/03/05/06). Show payable due, not an app wallet. BILL-07 creates request, submit and independent approval via S15. General provider payout capability presently BLOCKED, approved request explicitly reports execution unavailable; no outbound request to unverified endpoint.
- S16 separate official sandbox transaction simulator for linked synthetic Hub account. Use normal documented debit event, ingest WH-04 and sync BANK-05. S14 BILL-08 matches **observed simulated debit** with bill under caps, records source SANDBOX_OBSERVATION, updates payable. It is not the payout request's execution receipt. Do not mark blocked request completed. This demonstrates reconciliation/approval business workflow while accurately reporting limits.
- In LIVE, only reconcile genuinely authorized externally performed debit with evidence when enabled; do not simulate or initiate supplier transfer from personal account. If no official sandbox payout later, keep button blocked and use documented refund capability to show actual provider money-out simulation.

### FIN-05 — eInvoice lifecycle
- S17 sync actual sandbox provider accounts/locations, available series/template/quota via INV-01–03,15. Pick paid sandbox sale and buyer, compute validated invoice lines. INV-04/05 local draft, INV-06 provider draft, INV-09/10 poll. DRAFT and PROVIDER_DRAFT visually distinct from ISSUED.
- Finance INV-16 creates issue approval request; submit via REQ-04, distinct approver REQ-05; INV-07 dispatches matching approved snapshot, polls authoritative provider result. Show issued sandbox document label and download INV-14. Provider failure/timeout → UNKNOWN or FAILED, no fresh duplicate invoice ref.
- Draft deletion INV-11 only if provider state allows; issued immutable. Adjustment/replacement INV-12/13 child + approval, provider-specific async contract; original preserved. Never present sandbox document as a legal invoice. Gate G5, optional correction receipts separate.

### APP-01 — Independent approvals
- Approver opens S15 queue REQ-01, detail REQ-02. Verify maker, immutable subject, amount, revision, expiry, policy version and source evidence. REQ-05/06 with revision hash/reason; output approved/rejected, not provider paid. Refresh on conflict.
- Negative application test: same member with finance+approver role cannot approve own; edits after submission disallowed; double approval of same revision idempotent; policy changed before dispatch causes blocked/reapproval. Invoice approval not cash debit. Backend rechecks all guards.

## 7.5 AUDITOR and SYSTEM journeys

### AUD-01 — Traceable reports
- S04/18 select date interval and mode; confirmed cash in/out, receipts, open AR, AP, pending refunds and unmatched shown separately. REP-05/06 journal and source references; totals equal posted lines. REP-07 redacted bounded export with persistent mode marker. No raw tokens or full bank account data.
- Auditor can inspect S19 audit and provider operation metadata but cannot replay callbacks, issue sale or approve/refund. Account balance unavailable shown as unknown, not inferred from local cash flow.

### SYS-01 — Verified callback and durable replay
- Each provider family separate webhook binding and auth. Verify configured secret and payload structure before durable inbox; respond within documented timing. Queue processes only accepted record. If DB unavailable, non-success; legitimate retry is supported. If worker dies after transaction, event key/unique journal prevent duplicate.
- Same event twice → exact duplicate acknowledgement, no extra effect. Conflicting event ID/content → conflict case, do not post conflicting amount. Negative tests on local ingress only using synthetic fixtures; do not send fake callbacks to provider.

### SYS-02 — Provider operation recovery
- Queue dispatch scope and receipt stored before I/O. Failure after external acceptance → UNKNOWN; OPS-04 details display safe status and correlation. Authorized reconciliation/read-back resolves without duplicate create. Rate limit backoff respects vendor limits. UI cannot make arbitrary network request.

### SYS-03 — Notification delivery
- Outbox committed with domain changes; consumers idempotent; notification/SSE only invalidates appropriate scoped views. Reconnect refreshes canonical HTTP; don't trust stale pushed status. Revoked user stream disconnected and cache cleared. Optional SoundBox is separate verified device capability; payment success independent of speaker.

## 7.6 SECURITY_ANALYST journey (your workstream)

### LAB-01 — Record and inspect isolated workflow
- Deploy separate synthetic clone with owned local fixtures, local database, no actual provider credentials, no egress to SePay or financial services. Use domain evidence fixtures that are explicitly labeled synthetic, not provider integration receipts. Reset to reproducible initial state before each lab run.
- Select valid normal workflow from MF catalog. Record legitimate app OpenAPI/flow through P2S, verify expected state and DB oracle. Run approved local application test suite and collect evidence. Human reviews observed invariant failures before labeling confirmed. No P2S execution against live API, no data from real financial accounts or third-party endpoints, no replaying actual provider credentials.
- Export redacted evidence with stable fixture hash, build commit, scenario ID, local run ID, observed vs expected invariant. Link regression test to domain fix. Lab is a separate product/workspace; cannot affect merchant production state.

## 7.7 Integration acceptance matrix

| Test ID | Journey / condition | Expected observable evidence | Environment |
|---|---|---|---|
| T01 | OWN-01 provider reads | Actual account/capability receipt per family; no secrets returned | Official sandbox |
| T02 | CASH-02 normal transfer | Authenticated bank notification, same movement in sync, one journal and exact allocation | Official sandbox |
| T03 | CASH-03 normal order VA | Provider-issued order ID/VA, expiry, verified payment; no invented IDs | Official sandbox |
| T04 | CASH-04 hosted QR | Signed server form, provider IPN, read-back, correct order status | Official sandbox |
| T05 | CASH-04 NAPAS/card | Separate receipt per supported method, settlement distinction; unsupported disabled | Official sandbox conditional |
| T06 | OWN-04 link/unlink/reactivate | Hosted session + actual event + read-back, sync stops on unlink | Official Hub sandbox |
| T07 | FIN-02 refund | Original sandbox receipt, approved revision, actual provider refund ID/status, exact journal | Official Banking refund sandbox |
| T08 | FIN-04 debit observation | Actual sandbox simulation ID/transaction and event, bill matched, payout still blocked | Official Hub sandbox |
| T09 | FIN-05 invoice draft/issue | Actual provider draft/tracking/issued status and available PDF/XML, TEST label | Official eInvoice sandbox |
| T10 | FIN-05 correction/delete | Draft deletion and child adjustment/replacement receipts when available | Official sandbox conditional |
| T11 | FIN-03 card void | Approved eligible pre-settlement void receipt; no generic refund | Official gateway sandbox conditional |
| T12 | OWN-02 own authorized small collection | Approved live cap, matching bank/dashboard/ledger receipt | Live normal only |
| T13 | Role/mode ownership & self-approval | Scoped rejection, unchanged DB snapshot | Isolated app tests |
| T14 | Duplicate/late/conflicting evidence | One canonical movement; no duplicate posting; review case | Isolated app tests |
| T15 | Concurrent allocation/refund reservation | Caps enforced, balanced immutable journal | Isolated app tests |
| T16 | Ambiguous provider operation | Unknown + reconciliation, no second dispatch | Isolated fault-injection tests (no provider attack) |
| T17 | Reports/exports | Matching journal totals, mode-separated and redacted | Sandbox and isolated app |
| T18 | LAB-01 boundary | Refusal for non-lab destination; synthetic-only evidence | Isolated lab |

Conditional tests are **BLOCKED** until documented entitlement and credentials exist; they are not pass. QA must record `PASS/FAIL/BLOCKED`, actual receipt ID, date, scope, build hash, steps, DB assertions, screenshots with masked identifiers. The frontend engineer owns UI/video evidence; backend owns authoritative receipts and DB assertions; security lead owns isolated lab boundary and invariant regression. See MF index in `08` for sequencing.
