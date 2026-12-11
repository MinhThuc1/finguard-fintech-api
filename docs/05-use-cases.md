# 05 — Use-case specifications

**Design baseline:** proposed FlowGuard Finance. Use case IDs are stable implementation/QA references. For each use case, `04` defines exact route, role, guard and read/write contract; `03` defines business rules; `02` defines state transitions. The routes listed are the relevant operations, not permission to call every operation as every actor; apply each endpoint's actor restriction. SYSTEM actions are asynchronous, not frontend commands. Public provider integration receipts are required only for actual supported features; blocked features remain honest.

## 5.1 Use case map

| ID | Area | Use case | Primary actors | Route IDs |
|---|---|---|---|---|
| UC001 | Identity and setup | Register and activate | Guest | AUTH-01 AUTH-02 AUTH-11 |
| UC002 | Identity and setup | Sign in and rotate session | Member | AUTH-03 AUTH-04 AUTH-06 |
| UC003 | Identity and setup | Log out | Member | AUTH-05 |
| UC004 | Identity and setup | Create workspace | Member | AUTH-07 |
| UC005 | Identity and setup | Manage membership | OWNER | AUTH-08 AUTH-09 AUTH-10 AUTH-12 |
| UC006 | Provider setup | View capability matrix | Member | CFG-01 CFG-07 |
| UC007 | Provider setup | Register provider connection | OWNER | CFG-04 CFG-03 |
| UC008 | Provider setup | Verify and enable a capability | OWNER | CFG-05 CFG-07 CFG-02 |
| UC009 | Provider setup | Revoke connection | OWNER | CFG-06 |
| UC010 | Commerce | Maintain customers | FINANCE | SALE-01 SALE-02 SALE-03 |
| UC011 | Commerce | Maintain catalog | FINANCE | SALE-04 SALE-05 SALE-06 |
| UC012 | Commerce | Draft sale | CASHIER | SALE-08 SALE-09 SALE-10 |
| UC013 | Commerce | Issue sale | CASHIER | SALE-11 |
| UC014 | Commerce | Browse sale history | CASHIER,FINANCE,AUDITOR | SALE-07 SALE-09 |
| UC015 | Commerce | Cancel unpaid sale | FINANCE | SALE-12 COL-04 |
| UC016 | Collection | Create direct QR payment intent | CASHIER | COL-01 COL-02 COL-03 |
| UC017 | Collection | Create order virtual account | CASHIER | BANK-06 COL-01 COL-02 |
| UC018 | Collection | Browse and use static VA | FINANCE | COL-07 COL-01 COL-02 |
| UC019 | Collection | Create additional VA | FINANCE | COL-05 COL-02 |
| UC020 | Collection | Cancel/expire collection route | FINANCE,System | COL-04 COL-06 COL-08 |
| UC021 | Collection | Open hosted gateway checkout | Customer,CASHIER | COL-01 COL-03 PUB-01 PUB-03 PUB-02 |
| UC022 | Collection | Use NAPAS or CARD sandbox | Customer | COL-01 PUB-03 PUB-02 |
| UC023 | Collection | Receive authenticated bank callback | SYSTEM | WH-01 |
| UC024 | Collection | Receive gateway IPN | SYSTEM | WH-02 |
| UC025 | Banking | Discover receiving accounts and VA options | FINANCE | BANK-01 BANK-02 BANK-03 BANK-06 |
| UC026 | Banking | Sync bank transactions | FINANCE,System | BANK-04 BANK-05 OPS-07 |
| UC027 | Bank Hub | Create partner company | OWNER | HUB-01 HUB-02 |
| UC028 | Bank Hub | Link bank account | OWNER | HUB-03 HUB-04 HUB-05 WH-03 |
| UC029 | Bank Hub | Unlink or reactivate account | OWNER | HUB-03 HUB-04 HUB-05 HUB-06 |
| UC030 | Bank Hub | Configure branding and callback | OWNER | HUB-08 CFG-05 |
| UC031 | Bank Hub | Simulate incoming/outgoing sandbox transaction | OWNER,FINANCE | HUB-07 WH-04 BANK-05 |
| UC032 | Reconciliation | Auto-match confirmed receipt | SYSTEM | WH-01 WH-02 BANK-05 REC-01 |
| UC033 | Reconciliation | Review unmatched or late receipt | FINANCE | REC-02 REC-03 REC-04 REC-05 |
| UC034 | Reconciliation | Dismiss case | FINANCE | REC-06 |
| UC035 | Reconciliation | Reverse wrong allocation | FINANCE | REC-07 |
| UC036 | Refunds and approvals | Draft refund of original receipt | FINANCE | REF-01 |
| UC037 | Refunds and approvals | Submit approval request | FINANCE | REQ-03 REQ-04 REQ-02 |
| UC038 | Refunds and approvals | Approve or reject request | APPROVER | REQ-01 REQ-02 REQ-05 REQ-06 |
| UC039 | Refunds and approvals | Cancel request | FINANCE | REQ-07 |
| UC040 | Refunds and approvals | Execute and reconcile sandbox refund | SYSTEM,FINANCE | REF-02 REF-03 REF-04 OPS-04 |
| UC041 | Refunds and approvals | Request gateway void | FINANCE,APPROVER | REF-05 REQ-04 REQ-05 WH-02 |
| UC042 | Supplier finance | Maintain supplier and beneficiary | FINANCE | BILL-01 BILL-02 BILL-03 |
| UC043 | Supplier finance | Create and issue supplier bill | FINANCE | BILL-04 BILL-05 BILL-06 BILL-09 |
| UC044 | Supplier finance | Approve supplier payment request | FINANCE,APPROVER | BILL-07 REQ-04 REQ-05 |
| UC045 | Supplier finance | Reconcile observed outgoing movement | FINANCE | BILL-08 BILL-09 |
| UC046 | Invoice | Discover invoice provider and location | OWNER,FINANCE | INV-01 INV-02 INV-03 INV-15 |
| UC047 | Invoice | Draft and create invoice | FINANCE | INV-04 INV-05 INV-06 INV-09 |
| UC048 | Invoice | Review and issue invoice | FINANCE,APPROVER | INV-16 REQ-04 REQ-05 INV-07 INV-09 INV-10 |
| UC049 | Invoice | Delete provider draft | FINANCE | INV-11 INV-10 |
| UC050 | Invoice | Adjust or replace issued invoice | FINANCE,APPROVER | INV-12 INV-13 INV-16 REQ-04 REQ-05 INV-07 INV-10 |
| UC051 | Invoice | Download invoice evidence | FINANCE,AUDITOR | INV-08 INV-09 INV-14 |
| UC052 | Reports and operations | View dashboard and cash flow | FINANCE,OWNER,AUDITOR | REP-01 REP-02 REP-03 REP-04 |
| UC053 | Reports and operations | Inspect journal and export | AUDITOR,FINANCE | REP-05 REP-06 REP-07 |
| UC054 | Reports and operations | Inspect and recover provider operations | OWNER,FINANCE,AUDITOR | OPS-04 OPS-05 OPS-06 OPS-07 |
| UC055 | Reports and operations | Read notifications and audit | Member,OWNER,AUDITOR | OPS-01 OPS-02 OPS-03 |
| UC056 | Security lab | Run isolated application security review | SECURITY_ANALYST | LAB-01 LAB-02 LAB-03 |

## 5.2 Detailed use cases

### Identity and setup

#### UC001 — Register and activate

- **Actors:** Guest. **Preconditions:** No existing account.
- **Entry/API:** AUTH-01 AUTH-02 AUTH-11.
- **Main flow:** Submit profile; store pending identity; redeem single-use verification challenge; activate.
- **Alternatives:** Duplicate email or expired/reused challenge: reject; resend under rate limit.
- **Data and evidence:** users, audit_events.
- **Rules:** BR-ID-01.
- **Acceptance/postcondition:** Active only after challenge; no financial rows or provider writes.

#### UC002 — Sign in and rotate session

- **Actors:** Member. **Preconditions:** Verified active identity.
- **Entry/API:** AUTH-03 AUTH-04 AUTH-06.
- **Main flow:** Validate credentials; issue access and refresh; get memberships; rotate refresh on use.
- **Alternatives:** Revoked/suspended or reuse: invalidate chain; 401.
- **Data and evidence:** auth_sessions.
- **Rules:** BR-ID-01.
- **Acceptance/postcondition:** Old refresh unusable and suspended user denied.

#### UC003 — Log out

- **Actors:** Member. **Preconditions:** Active session.
- **Entry/API:** AUTH-05.
- **Main flow:** Revoke current session; clear client credentials and cached tenant data.
- **Alternatives:** Expired session: no new access.
- **Data and evidence:** auth_sessions.
- **Rules:** BR-ID-01.
- **Acceptance/postcondition:** No subsequent refresh succeeds.

#### UC004 — Create workspace

- **Actors:** Member. **Preconditions:** Active user.
- **Entry/API:** AUTH-07.
- **Main flow:** Create workspace and OWNER membership; initialize sandbox settings/accounting.
- **Alternatives:** Slug conflict: 409; rollback.
- **Data and evidence:** workspaces,memberships,workspace_settings,ledger_accounts.
- **Rules:** BR-ID-02 BR-ID-03.
- **Acceptance/postcondition:** No default provider key or live enablement.

#### UC005 — Manage membership

- **Actors:** OWNER. **Preconditions:** Active owner membership.
- **Entry/API:** AUTH-08 AUTH-09 AUTH-10 AUTH-12.
- **Main flow:** Invite identity and scoped roles; redeem intended invitation; change/revoke membership.
- **Alternatives:** Last owner removal or arbitrary privilege escalation: reject.
- **Data and evidence:** memberships,audit_events.
- **Rules:** BR-ID-02 BR-ID-03.
- **Acceptance/postcondition:** Revoked member cannot read previous workspace data.

### Provider setup

#### UC006 — View capability matrix

- **Actors:** Member. **Preconditions:** Workspace selected.
- **Entry/API:** CFG-01 CFG-07.
- **Main flow:** Read environment, feature status and eligibility reasons; choose allowed workflow.
- **Alternatives:** Unknown/blocked feature displays reason and separate sandbox path.
- **Data and evidence:** provider_capabilities.
- **Rules:** BR-ENV-01 BR-ENV-04.
- **Acceptance/postcondition:** No UI controls implying unavailable operations.

#### UC007 — Register provider connection

- **Actors:** OWNER. **Preconditions:** Own sandbox or authorized live credentials provisioned securely.
- **Entry/API:** CFG-04 CFG-03.
- **Main flow:** Create pending connection using server-managed secret reference; verify product-specific host.
- **Alternatives:** Invalid credentials or denied access leaves PENDING/DEGRADED.
- **Data and evidence:** provider_connections,provider_operations.
- **Rules:** BR-ENV-02 BR-ENV-03.
- **Acceptance/postcondition:** No secret in response or browser storage.

#### UC008 — Verify and enable a capability

- **Actors:** OWNER. **Preconditions:** Connection exists; approved actual account.
- **Entry/API:** CFG-05 CFG-07 CFG-02.
- **Main flow:** Run bounded authenticated read; store evidence; operator confirms capability; enable live only if receipt/cap present.
- **Alternatives:** 403/429, expired contract: BLOCKED or degraded.
- **Data and evidence:** provider_capabilities,workspace_settings.
- **Rules:** BR-ENV-01 BR-ENV-05 BR-ENV-07.
- **Acceptance/postcondition:** Capability specific to account/family/mode.

#### UC009 — Revoke connection

- **Actors:** OWNER. **Preconditions:** Existing connection.
- **Entry/API:** CFG-06.
- **Main flow:** Stop future dispatch and sync; preserve historical evidence; reconcile outstanding UNKNOWN operations via authorized process.
- **Alternatives:** No destructive delete of receipts.
- **Data and evidence:** provider_connections,audit_events.
- **Rules:** BR-ENV-02 BR-OPS-03.
- **Acceptance/postcondition:** Revoked credential cannot start new jobs.

### Commerce

#### UC010 — Maintain customers

- **Actors:** FINANCE. **Preconditions:** Workspace access.
- **Entry/API:** SALE-01 SALE-02 SALE-03.
- **Main flow:** Create minimal customer profile; update allowed fields with version.
- **Alternatives:** Foreign tenant or stale edit: reject.
- **Data and evidence:** customers.
- **Rules:** BR-ID-02.
- **Acceptance/postcondition:** No banking identity inferred from email.

#### UC011 — Maintain catalog

- **Actors:** FINANCE. **Preconditions:** Workspace access.
- **Entry/API:** SALE-04 SALE-05 SALE-06.
- **Main flow:** Create SKU and integer price; update or archive; retain item snapshots.
- **Alternatives:** Duplicate SKU or invalid price rejected.
- **Data and evidence:** products.
- **Rules:** BR-SALE-01.
- **Acceptance/postcondition:** Existing issued order unchanged after price update.

#### UC012 — Draft sale

- **Actors:** CASHIER. **Preconditions:** Valid catalog and customer.
- **Entry/API:** SALE-08 SALE-09 SALE-10.
- **Main flow:** Select items and quantities; server calculates totals; save draft; edit with version.
- **Alternatives:** Missing/foreign product or stale version rejected.
- **Data and evidence:** sales_orders,sales_order_items.
- **Rules:** BR-SALE-01.
- **Acceptance/postcondition:** Totals from server, not client.

#### UC013 — Issue sale

- **Actors:** CASHIER. **Preconditions:** DRAFT, valid totals.
- **Entry/API:** SALE-11.
- **Main flow:** Freeze item snapshot; post receivable and sales entry; mark OPEN.
- **Alternatives:** Double issue returns idempotent response; invalid state rejected.
- **Data and evidence:** sales_orders,journal_entries,journal_lines.
- **Rules:** BR-SALE-02 BR-LED-01.
- **Acceptance/postcondition:** One balanced sale journal.

#### UC014 — Browse sale history

- **Actors:** CASHIER,FINANCE,AUDITOR. **Preconditions:** Workspace mode selected.
- **Entry/API:** SALE-07 SALE-09.
- **Main flow:** Display own or role-scoped orders, paid/unpaid amounts, status, timeline.
- **Alternatives:** No cross-tenant/other cashier access.
- **Data and evidence:** sales_orders,payment_allocations.
- **Rules:** BR-ID-02.
- **Acceptance/postcondition:** Read-only and fresh projections.

#### UC015 — Cancel unpaid sale

- **Actors:** FINANCE. **Preconditions:** OPEN/DRAFT, no confirmed allocation.
- **Entry/API:** SALE-12 COL-04.
- **Main flow:** Close payable intent routes; reverse issued receivable if needed; mark CANCELLED.
- **Alternatives:** Paid/partially paid: reject; late receipt: review.
- **Data and evidence:** sales_orders,payment_intents,journal_entries.
- **Rules:** BR-SALE-03 BR-COL-07.
- **Acceptance/postcondition:** No money deleted; cancellation not refund.

### Collection

#### UC016 — Create direct QR payment intent

- **Actors:** CASHIER. **Preconditions:** OPEN sale, eligible receiving account.
- **Entry/API:** COL-01 COL-02 COL-03.
- **Main flow:** Select DIRECT_QR; bind amount/account/code; show provider QR and checkout link.
- **Alternatives:** Unsupported live rail: block and offer separate sandbox order, not migrate.
- **Data and evidence:** payment_intents.
- **Rules:** BR-COL-01 BR-COL-02 BR-ENV-02.
- **Acceptance/postcondition:** Code unique, amount and beneficiary fixed.

#### UC017 — Create order virtual account

- **Actors:** CASHIER. **Preconditions:** Eligible bank and account receipt.
- **Entry/API:** BANK-06 COL-01 COL-02.
- **Main flow:** Choose ORDER_VA; provider creates order; persist provider order/VA and expiry; READY.
- **Alternatives:** Timeout UNKNOWN; unsupported bank no fake VA.
- **Data and evidence:** payment_intents,virtual_accounts,provider_operations.
- **Rules:** BR-COL-03 BR-COL-04 BR-COL-11.
- **Acceptance/postcondition:** Returned VA and provider order identifiable.

#### UC018 — Browse and use static VA

- **Actors:** FINANCE. **Preconditions:** Provider-issued static VA available.
- **Entry/API:** COL-07 COL-01 COL-02.
- **Main flow:** Choose existing authorized static VA; bind local unique code when supported; show correct rail.
- **Alternatives:** No static VA capability: direct QR or separate sandbox journey.
- **Data and evidence:** virtual_accounts,payment_intents.
- **Rules:** BR-COL-02 BR-COL-03.
- **Acceptance/postcondition:** Static VA not falsely described as new bank-issued account.

#### UC019 — Create additional VA

- **Actors:** FINANCE. **Preconditions:** Eligible order/account, provider permits additional VA.
- **Entry/API:** COL-05 COL-02.
- **Main flow:** Queue additional VA on same provider order; preserve alias and outstanding amount.
- **Alternatives:** Unsupported exact-payment bank: 422/blocked.
- **Data and evidence:** virtual_accounts,provider_operations.
- **Rules:** BR-COL-06.
- **Acceptance/postcondition:** Same underlying order, no duplicate fulfillment.

#### UC020 — Cancel/expire collection route

- **Actors:** FINANCE,System. **Preconditions:** Unconfirmed intent or expired token.
- **Entry/API:** COL-04 COL-06 COL-08.
- **Main flow:** Queue provider cancellation; close route after receipt; retain identifiers.
- **Alternatives:** Unknown cancellation or late cash: review, not lost money.
- **Data and evidence:** payment_intents,virtual_accounts,reconciliation_cases.
- **Rules:** BR-COL-07 BR-COL-11.
- **Acceptance/postcondition:** Race handled without dropping confirmed receipt.

#### UC021 — Open hosted gateway checkout

- **Actors:** Customer,CASHIER. **Preconditions:** Eligible gateway rail and token.
- **Entry/API:** COL-01 COL-03 PUB-01 PUB-03 PUB-02.
- **Main flow:** Create intent; server signs form; customer enters provider hosted checkout; return to progress screen.
- **Alternatives:** Cancel/error redirect leaves unconfirmed; provider details reconciled.
- **Data and evidence:** payment_intents,provider_operations.
- **Rules:** BR-COL-08 BR-COL-09.
- **Acceptance/postcondition:** No browser secret or PAN; no paid on redirect.

#### UC022 — Use NAPAS or CARD sandbox

- **Actors:** Customer. **Preconditions:** Merchant sandbox channel verified.
- **Entry/API:** COL-01 PUB-03 PUB-02.
- **Main flow:** Choose eligible method; provider hosted sandbox checkout; observe IPN and lookup.
- **Alternatives:** If method not in actual contract, disable UI.
- **Data and evidence:** payment_intents,payment_observations.
- **Rules:** BR-COL-09 BR-ENV-04.
- **Acceptance/postcondition:** Actual provider sandbox receipt required.

#### UC023 — Receive authenticated bank callback

- **Actors:** SYSTEM. **Preconditions:** Registered bank binding.
- **Entry/API:** WH-01.
- **Main flow:** Verify configured auth on raw payload; persist inbox then ACK; normalize asynchronously.
- **Alternatives:** Invalid auth rejected; duplicate ACK; mismatch conflict case.
- **Data and evidence:** webhook_inbox,outbox_events,payment_observations.
- **Rules:** BR-WH-01 BR-WH-02 BR-WH-04 BR-WH-05.
- **Acceptance/postcondition:** Duplicate does not create second movement.

#### UC024 — Receive gateway IPN

- **Actors:** SYSTEM. **Preconditions:** Registered merchant binding.
- **Entry/API:** WH-02.
- **Main flow:** Verify PG-specific secret; correlate invoice and provider transaction; enqueue detail verification.
- **Alternatives:** Unknown type or mismatch quarantined; no payment from redirect.
- **Data and evidence:** webhook_inbox,payment_observations.
- **Rules:** BR-WH-03 BR-WH-06 BR-WH-07.
- **Acceptance/postcondition:** Gateway evidence separately identifies capture vs settlement.

### Banking

#### UC025 — Discover receiving accounts and VA options

- **Actors:** FINANCE. **Preconditions:** Verified Banking/Hub connection.
- **Entry/API:** BANK-01 BANK-02 BANK-03 BANK-06.
- **Main flow:** Sync actual accounts; map allowed bank options and masked identifiers.
- **Alternatives:** Absent balance unknown; no fabricated account.
- **Data and evidence:** provider_accounts,provider_capabilities.
- **Rules:** BR-ENV-07 BR-HUB-07.
- **Acceptance/postcondition:** Exact provider identity retained.

#### UC026 — Sync bank transactions

- **Actors:** FINANCE,System. **Preconditions:** Verified account and bounded range.
- **Entry/API:** BANK-04 BANK-05 OPS-07.
- **Main flow:** Page provider transactions; overlap lookback; normalize, dedup; persist cursor.
- **Alternatives:** Timeout/rate limit keeps cursor safe; retry bounded.
- **Data and evidence:** reconciliation_runs,payment_observations,bank_transactions.
- **Rules:** BR-REC-01 BR-REC-02.
- **Acceptance/postcondition:** Same event via poll and callback not counted twice.

### Bank Hub

#### UC027 — Create partner company

- **Actors:** OWNER. **Preconditions:** Official Bank Hub sandbox credentials.
- **Entry/API:** HUB-01 HUB-02.
- **Main flow:** Create/map synthetic company and store xid from response.
- **Alternatives:** No partner access: blocked, not local fake company.
- **Data and evidence:** bankhub_companies,provider_operations.
- **Rules:** BR-HUB-01.
- **Acceptance/postcondition:** Company cannot be borrowed from another workspace.

#### UC028 — Link bank account

- **Actors:** OWNER. **Preconditions:** Sandbox company mapping.
- **Entry/API:** HUB-03 HUB-04 HUB-05 WH-03.
- **Main flow:** Create token; open official Hosted Link; user completes official sandbox flow; provider event/read confirms account.
- **Alternatives:** Exit/expired token: retry via new session; late callback reviewed.
- **Data and evidence:** bank_link_sessions,provider_accounts.
- **Rules:** BR-HUB-02 BR-HUB-03.
- **Acceptance/postcondition:** No account added from SDK callback alone.

#### UC029 — Unlink or reactivate account

- **Actors:** OWNER. **Preconditions:** Own previously linked account.
- **Entry/API:** HUB-03 HUB-04 HUB-05 HUB-06.
- **Main flow:** Create purpose-bound hosted token; disable future sync on withdrawal; confirm provider state.
- **Alternatives:** Mismatched account/company rejected; failure review.
- **Data and evidence:** bank_link_sessions,provider_accounts.
- **Rules:** BR-HUB-02 BR-HUB-04.
- **Acceptance/postcondition:** No stale synchronization after local revocation.

#### UC030 — Configure branding and callback

- **Actors:** OWNER. **Preconditions:** Verified sandbox partner access.
- **Entry/API:** HUB-08 CFG-05.
- **Main flow:** Read merchant config; configure allowed branding/webhooks after contract verification.
- **Alternatives:** Ambiguous method/spec stays unavailable.
- **Data and evidence:** provider_operations,provider_capabilities.
- **Rules:** BR-ENV-03 BR-OPS-01.
- **Acceptance/postcondition:** No arbitrary callback origin.

#### UC031 — Simulate incoming/outgoing sandbox transaction

- **Actors:** OWNER,FINANCE. **Preconditions:** Actual synthetic linked sandbox account.
- **Entry/API:** HUB-07 WH-04 BANK-05.
- **Main flow:** Send authorized official simulator request; capture event and read-back; ingest actual test transaction.
- **Alternatives:** Live mode rejected; timeout UNKNOWN; never call it payout.
- **Data and evidence:** provider_operations,payment_observations,bank_transactions.
- **Rules:** BR-HUB-05 BR-OUT-07.
- **Acceptance/postcondition:** Real sandbox debit receipt, distinct from payout instruction.

### Reconciliation

#### UC032 — Auto-match confirmed receipt

- **Actors:** SYSTEM. **Preconditions:** Authenticated observation and unique intent.
- **Entry/API:** WH-01 WH-02 BANK-05 REC-01.
- **Main flow:** Resolve canonical movement; validate account/direction/amount; allocate under lock; update order and journal.
- **Alternatives:** Partial/excess/ambiguous/cancelled: case; preserve cash.
- **Data and evidence:** bank_transactions,payment_allocations,sales_orders,journal_entries.
- **Rules:** BR-REC-02 BR-REC-03 BR-REC-05.
- **Acceptance/postcondition:** Only one movement and balanced posting.

#### UC033 — Review unmatched or late receipt

- **Actors:** FINANCE. **Preconditions:** Case open; existing confirmed transaction.
- **Entry/API:** REC-02 REC-03 REC-04 REC-05.
- **Main flow:** Inspect evidence; assign; choose allowed allocation; validate outstanding cap; close with reason.
- **Alternatives:** Cannot match nonexistent money; ambiguity remains case.
- **Data and evidence:** reconciliation_cases,payment_allocations,journal_entries.
- **Rules:** BR-REC-04 BR-REC-05.
- **Acceptance/postcondition:** No direct paid status edit.

#### UC034 — Dismiss case

- **Actors:** FINANCE. **Preconditions:** Open case and evidence.
- **Entry/API:** REC-06.
- **Main flow:** Record decision/reason; preserve transaction and journal.
- **Alternatives:** No dropping confirmed unallocated receipt.
- **Data and evidence:** reconciliation_cases,audit_events.
- **Rules:** BR-REC-04 BR-REC-06.
- **Acceptance/postcondition:** Receipt remains visible in unapplied reporting.

#### UC035 — Reverse wrong allocation

- **Actors:** FINANCE. **Preconditions:** Confirmed allocation and authority.
- **Entry/API:** REC-07.
- **Main flow:** Lock transaction/order; append reversal; update projected outstanding and audit.
- **Alternatives:** Already reversed or cap conflict: reject.
- **Data and evidence:** payment_allocations,journal_entries,sales_orders.
- **Rules:** BR-REC-06 BR-LED-01.
- **Acceptance/postcondition:** Original historical allocation remains.

### Refunds and approvals

#### UC036 — Draft refund of original receipt

- **Actors:** FINANCE. **Preconditions:** Eligible confirmed same-mode incoming movement.
- **Entry/API:** REF-01.
- **Main flow:** Choose original source and amount; display refundable remaining; save DRAFT.
- **Alternatives:** Unsupported personal live refund: disabled; no sandbox transfer for live payment.
- **Data and evidence:** financial_requests.
- **Rules:** BR-OUT-01 BR-OUT-02.
- **Acceptance/postcondition:** No arbitrary recipient input.

#### UC037 — Submit approval request

- **Actors:** FINANCE. **Preconditions:** Draft immutable revision ready.
- **Entry/API:** REQ-03 REQ-04 REQ-02.
- **Main flow:** Validate source, amount, policy; compute revision hash; submit.
- **Alternatives:** Invalid/revoked source or stale revision rejected.
- **Data and evidence:** financial_requests,audit_events.
- **Rules:** BR-OUT-03.
- **Acceptance/postcondition:** Submitted subject and amount immutable.

#### UC038 — Approve or reject request

- **Actors:** APPROVER. **Preconditions:** Submitted revision, distinct actor.
- **Entry/API:** REQ-01 REQ-02 REQ-05 REQ-06.
- **Main flow:** Inspect evidence and exact revision; approve/reject; enqueue execution only if eligible.
- **Alternatives:** Self approval, stale hash, expired policy denied.
- **Data and evidence:** financial_approvals,financial_requests,outbox_events.
- **Rules:** BR-ID-05 BR-OUT-03.
- **Acceptance/postcondition:** Approval does not move money.

#### UC039 — Cancel request

- **Actors:** FINANCE. **Preconditions:** Own request, before dispatch.
- **Entry/API:** REQ-07.
- **Main flow:** Cancel and release local reservation if safe; retain audit.
- **Alternatives:** Already sent/unknown: cannot cancel blindly.
- **Data and evidence:** financial_requests,refunds.
- **Rules:** BR-OUT-04.
- **Acceptance/postcondition:** No re-dispatch of cancelled request.

#### UC040 — Execute and reconcile sandbox refund

- **Actors:** SYSTEM,FINANCE. **Preconditions:** Approved eligible original sandbox movement.
- **Entry/API:** REF-02 REF-03 REF-04 OPS-04.
- **Main flow:** Reserve under lock; send documented provider idempotency key; poll; post only final succeeded.
- **Alternatives:** Pending/unknown hold cap; final rejected releases.
- **Data and evidence:** refunds,provider_operations,journal_entries.
- **Rules:** BR-OUT-02 BR-OUT-04 BR-OUT-05.
- **Acceptance/postcondition:** No duplicate refund even under retry.

#### UC041 — Request gateway void

- **Actors:** FINANCE,APPROVER. **Preconditions:** Eligible card before settlement, provider confirms.
- **Entry/API:** REF-05 REQ-04 REQ-05 WH-02.
- **Main flow:** Create independent approval; execute documented void; verify result.
- **Alternatives:** Settled card or unsupported method: blocked; not general refund.
- **Data and evidence:** financial_requests,provider_operations,journal_entries.
- **Rules:** BR-COL-10 BR-OUT-09.
- **Acceptance/postcondition:** Provider-authoritative reversal only.

### Supplier finance

#### UC042 — Maintain supplier and beneficiary

- **Actors:** FINANCE. **Preconditions:** Workspace scope.
- **Entry/API:** BILL-01 BILL-02 BILL-03.
- **Main flow:** Create supplier; add versioned encrypted bank details; review.
- **Alternatives:** Cross-tenant or unverified beneficiary does not authorize transfer.
- **Data and evidence:** suppliers,beneficiaries.
- **Rules:** BR-OUT-08.
- **Acceptance/postcondition:** No account number logged or editable inside submitted request.

#### UC043 — Create and issue supplier bill

- **Actors:** FINANCE. **Preconditions:** Valid supplier.
- **Entry/API:** BILL-04 BILL-05 BILL-06 BILL-09.
- **Main flow:** Record payable/due date; issue and post expense/payable journal.
- **Alternatives:** Duplicate bill number rejected; no send money.
- **Data and evidence:** supplier_bills,journal_entries.
- **Rules:** BR-LED-01 BR-LED-03.
- **Acceptance/postcondition:** Payable exists without cash debit.

#### UC044 — Approve supplier payment request

- **Actors:** FINANCE,APPROVER. **Preconditions:** Open bill and distinct reviewer.
- **Entry/API:** BILL-07 REQ-04 REQ-05.
- **Main flow:** Bind immutable beneficiary and amount; approve internal intent; check payout capability.
- **Alternatives:** General payout contract unavailable → BLOCKED, no external request.
- **Data and evidence:** financial_requests,financial_approvals.
- **Rules:** BR-OUT-06 BR-OUT-08.
- **Acceptance/postcondition:** Approved is not paid.

#### UC045 — Reconcile observed outgoing movement

- **Actors:** FINANCE. **Preconditions:** Existing same-mode confirmed debit.
- **Entry/API:** BILL-08 BILL-09.
- **Main flow:** Associate authorized external debit or sandbox observed debit with bill; cap allocation; post journal.
- **Alternatives:** Wrong direction/amount/mode or missing evidence rejected.
- **Data and evidence:** outbound_references,supplier_bills,journal_entries.
- **Rules:** BR-OUT-07 BR-REC-05.
- **Acceptance/postcondition:** UI says observed debit, not payout executed.

### Invoice

#### UC046 — Discover invoice provider and location

- **Actors:** OWNER,FINANCE. **Preconditions:** Official eInvoice sandbox credential.
- **Entry/API:** INV-01 INV-02 INV-03 INV-15.
- **Main flow:** Sync provider accounts, series/template and location; read quota.
- **Alternatives:** No configured series or permission: blocked.
- **Data and evidence:** invoice_provider_accounts,invoice_locations.
- **Rules:** BR-INV-01.
- **Acceptance/postcondition:** No fake tax invoice or invented code.

#### UC047 — Draft and create invoice

- **Actors:** FINANCE. **Preconditions:** Paid sale and configured provider.
- **Entry/API:** INV-04 INV-05 INV-06 INV-09.
- **Main flow:** Validate original totals and buyer; create local draft; send provider draft with reference; poll.
- **Alternatives:** Provider timeout UNKNOWN; no new reference retry.
- **Data and evidence:** invoices,invoice_jobs.
- **Rules:** BR-INV-01 BR-INV-02.
- **Acceptance/postcondition:** Provider draft distinct from issued.

#### UC048 — Review and issue invoice

- **Actors:** FINANCE,APPROVER. **Preconditions:** Provider draft and independent approval.
- **Entry/API:** INV-16 REQ-04 REQ-05 INV-07 INV-09 INV-10.
- **Main flow:** Approve immutable snapshot under local workflow; send issue job; poll confirmation.
- **Alternatives:** Rejected or unknown remains not issued.
- **Data and evidence:** invoices,invoice_jobs,financial_approvals.
- **Rules:** BR-INV-03 BR-INV-02.
- **Acceptance/postcondition:** Only final provider issued status appears issued; sandbox label.

#### UC049 — Delete provider draft

- **Actors:** FINANCE. **Preconditions:** Unissued provider draft.
- **Entry/API:** INV-11 INV-10.
- **Main flow:** Request documented draft deletion; confirm read-back.
- **Alternatives:** Issued invoice cannot be deleted.
- **Data and evidence:** invoices,invoice_jobs.
- **Rules:** BR-INV-03.
- **Acceptance/postcondition:** Retains original audit record.

#### UC050 — Adjust or replace issued invoice

- **Actors:** FINANCE,APPROVER. **Preconditions:** Issued original; approved correction reason.
- **Entry/API:** INV-12 INV-13 INV-16 REQ-04 REQ-05 INV-07 INV-10.
- **Main flow:** Create child correction draft; validate policy/approve; provider correction; keep original and chain.
- **Alternatives:** Unsupported correction or competing replacement blocked.
- **Data and evidence:** invoices,invoice_jobs.
- **Rules:** BR-INV-04.
- **Acceptance/postcondition:** Original issued record immutable.

#### UC051 — Download invoice evidence

- **Actors:** FINANCE,AUDITOR. **Preconditions:** Scoped invoice and provider file reference.
- **Entry/API:** INV-08 INV-09 INV-14.
- **Main flow:** Request permitted PDF/XML; stream scoped file with safe filename and size cap.
- **Alternatives:** Unavailable file shows provider state; no arbitrary external URL.
- **Data and evidence:** evidence_objects.
- **Rules:** BR-INV-05.
- **Acceptance/postcondition:** Sandbox document labeled not statutory.

### Reports and operations

#### UC052 — View dashboard and cash flow

- **Actors:** FINANCE,OWNER,AUDITOR. **Preconditions:** Mode selected.
- **Entry/API:** REP-01 REP-02 REP-03 REP-04.
- **Main flow:** Query confirmed cash, receivables, payables, exceptions separately; display freshness.
- **Alternatives:** Unknown balance stays unknown; no mixing modes.
- **Data and evidence:** bank_transactions,sales_orders,supplier_bills,journal_lines.
- **Rules:** BR-REC-07 BR-LED-04.
- **Acceptance/postcondition:** Pending not counted as cash.

#### UC053 — Inspect journal and export

- **Actors:** AUDITOR,FINANCE. **Preconditions:** Scoped read permission.
- **Entry/API:** REP-05 REP-06 REP-07.
- **Main flow:** Drill down balanced journal to source; export bounded redacted CSV.
- **Alternatives:** No generic journal edits; unauthorized export denied.
- **Data and evidence:** journal_entries,journal_lines,audit_events.
- **Rules:** BR-LED-01 BR-OPS-03.
- **Acceptance/postcondition:** Export totals match filters, redacted data.

#### UC054 — Inspect and recover provider operations

- **Actors:** OWNER,FINANCE,AUDITOR. **Preconditions:** Operation/inbox visible.
- **Entry/API:** OPS-04 OPS-05 OPS-06 OPS-07.
- **Main flow:** Review receipt metadata and errors; authorized retry verified inbox; bounded polling.
- **Alternatives:** Cannot inject new payload or change provider host.
- **Data and evidence:** provider_operations,webhook_inbox,reconciliation_runs.
- **Rules:** BR-OPS-01 BR-WH-04 BR-WH-05.
- **Acceptance/postcondition:** Same event/key and no duplicate posting.

#### UC055 — Read notifications and audit

- **Actors:** Member,OWNER,AUDITOR. **Preconditions:** Role and recipient scope.
- **Entry/API:** OPS-01 OPS-02 OPS-03.
- **Main flow:** View scoped audit/events; mark own notification read; invalidate client queries.
- **Alternatives:** Read-only auditor cannot write financial state.
- **Data and evidence:** audit_events,notifications.
- **Rules:** BR-OPS-02 BR-OPS-03.
- **Acceptance/postcondition:** No secret/PII leaks.

### Security lab

#### UC056 — Run isolated application security review

- **Actors:** SECURITY_ANALYST. **Preconditions:** Synthetic owned fixture, egress denied.
- **Entry/API:** LAB-01 LAB-02 LAB-03.
- **Main flow:** Record valid application workflow; run P2S against dedicated local target; inspect evidence and reviewed invariant regression.
- **Alternatives:** Reject live target or provider network access; classify candidate vs confirmed.
- **Data and evidence:** lab_runs,evidence_objects.
- **Rules:** BR-LAB-01 BR-LAB-02 BR-LAB-03.
- **Acceptance/postcondition:** No vendor attacks or production mutation.

## 5.3 Includes, extensions and mandatory orchestration

```mermaid
flowchart TD
  Sale[Issue sale] --> Intent[Select eligible rail and create intent]
  Intent --> QR[Direct QR or VA]
  Intent --> PG[Hosted gateway checkout]
  QR --> Obs[Verified provider observation]
  PG --> Obs
  Obs --> Match[Canonical movement and allocation]
  Match -->|ambiguous| Case[Reconciliation review]
  Match -->|paid| Invoice[Eligible invoice draft]
  Match -->|eligible| Refund[Original-source refund request]
  Refund --> Approval[Independent approval]
  Approval --> Final[Provider confirmed outcome]
  Bill[Supplier bill] --> Approval
  Approval -->|general payout unavailable| Block[Blocked, no transfer]
  Sim[Official sandbox debit] --> MatchBill[Observed bill reconciliation]
```

Every mutating command includes scoped authorization and audit. Every external write includes operation persistence and reconciliation. Payment processing includes verified inbox and canonical movement dedup; checkout redirect merely extends status refresh. Invoice create includes template/series discovery; invoice issue includes independent review. Reports include freshness and scope, not external mutation. No UC requires a fake SePay provider. The test oracle for a successful UC includes the resulting durable data, not merely HTTP status.
