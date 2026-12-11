# 04 — Application endpoints and SePay wire-contract reference

> This is the proposed application OpenAPI design, not a claim that these app routes already exist. The exact provider contracts are separated in §4.4. `00` defines product scope, `01` tables, `02` state machines, `03` invariants, `06` DTOs. Provider source IDs S01–S19 resolve to clickable primary sources in `00-master_reference.md`.

## 4.1 Route conventions

- AUTH routes: `/api/v1` + shown path. Ordinary finance routes: `/api/v1/workspaces/{wid}/{mode}` + shown path (`mode=live|sandbox`; server normalizes to enum). PUB and WH routes: `/api/v1` + shown path, no workspace selection from request body. LAB routes: separate lab host with `/api/v1` + path, no production database or provider connections. The caller supplies local UUIDs, never arbitrary provider URL/ID as authority.
- JWT/session authentication except guest, public checkout and provider callbacks. OWNER is not a magic bypass. Role checks and ownership apply before reads or side effects. Require `Idempotency-Key` on state-changing POST/PATCH, `If-Match` or body `expectedVersion` on editable aggregates. Same key+same payload returns recorded response; changed payload gives 409. Provider ingress uses provider event dedup, not user idempotency headers.
- All money in JSON is a canonical integer VND decimal string, not JS float. Return `{data,meta:{requestId,environment}}`, lists `{data:[...],meta:{nextCursor,requestId,environment}}`. 202 means accepted, never payment success; return operation ID and poll URL. Standard errors in `06`.
- Every endpoint table entry supplies read/write tables and core gate; common membership/audit/idempotency/outbox side effects may not be repeated in every row. For an asynchronous command, W lists initial writes and planned aggregate effect; final effect occurs only after worker evidence. Use OpenAPI operationId equal to ID with hyphens replaced by underscores. Provider request/response DTOs separate from app DTOs.

## 4.2 Endpoint catalogue

### AUTH

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| AUTH-01 | POST | `/auth/register` | Guest | Valid unique email; pending verification; 202 | users | users,identity_challenges |
| AUTH-02 | POST | `/auth/verify-email` | Guest | Single-use expiring challenge; 200 | users,identity_challenges | users,identity_challenges |
| AUTH-03 | POST | `/auth/login` | Guest | Verified active user; 200 | users | auth_sessions |
| AUTH-04 | POST | `/auth/refresh` | Session | Rotate refresh credential; 200 | auth_sessions | auth_sessions |
| AUTH-05 | POST | `/auth/logout` | Session | Revoke session; 204 | auth_sessions | auth_sessions |
| AUTH-06 | GET | `/me` | Member | Own identity and memberships; 200 | users,memberships | — |
| AUTH-07 | POST | `/workspaces` | Member | Create workspace and OWNER membership atomically; 201 | users | workspaces,memberships |
| AUTH-08 | GET | `/workspaces/{wid}/members` | OWNER,AUDITOR | Current workspace only; 200 | memberships,users | — |
| AUTH-09 | POST | `/workspaces/{wid}/members/invitations` | OWNER | No arbitrary grant outside workspace; 202 | memberships | memberships,identity_challenges |
| AUTH-10 | PATCH | `/workspaces/{wid}/members/{memberId}` | OWNER | Cannot remove final OWNER; 200 | memberships | memberships,audit_events |
| AUTH-11 | POST | `/auth/resend-verification` | Guest | Rate limited; generic response; 202 | users,identity_challenges | identity_challenges |
| AUTH-12 | POST | `/workspaces/{wid}/invitations/redeem` | Member | Verified intended recipient and valid one-use token; 200 | memberships,identity_challenges | memberships,identity_challenges |

### CFG

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| CFG-01 | GET | `/settings` | Member | Redacted settings for selected mode; 200 | workspace_settings | — |
| CFG-02 | PATCH | `/settings` | OWNER | Version match; cannot enable LIVE without receipt; 200 | workspace_settings,provider_capabilities | workspace_settings,audit_events |
| CFG-03 | GET | `/connections` | OWNER,FINANCE,AUDITOR | Redacted provider registry; 200 | provider_connections,provider_capabilities | — |
| CFG-04 | POST | `/connections` | OWNER | Vault credential reference; fixed family/host; 202 | workspace_settings | provider_connections,provider_operations |
| CFG-05 | POST | `/connections/{id}/verify` | OWNER | Read-only probe; rate capped; 202 | provider_connections | provider_operations,provider_capabilities |
| CFG-06 | POST | `/connections/{id}/revoke` | OWNER | Disable dispatch; preserve records; 202 | provider_connections | provider_connections,audit_events |
| CFG-07 | GET | `/capabilities` | Member | Return verified feature and mode availability; 200 | provider_capabilities | — |

### SALE

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| SALE-01 | GET | `/customers` | CASHIER,FINANCE,OWNER,AUDITOR | Scoped search; 200 | customers | — |
| SALE-02 | POST | `/customers` | FINANCE,OWNER | Validated contact details; 201 | customers | customers,audit_events |
| SALE-03 | PATCH | `/customers/{id}` | FINANCE,OWNER | Version match; 200 | customers | customers,audit_events |
| SALE-04 | GET | `/products` | CASHIER,FINANCE,OWNER,AUDITOR | Scoped active catalog; 200 | products | — |
| SALE-05 | POST | `/products` | FINANCE,OWNER | Unique SKU, nonnegative integer VND; 201 | products | products,audit_events |
| SALE-06 | PATCH | `/products/{id}` | FINANCE,OWNER | Archive instead of deleting referenced SKU; 200 | products | products,audit_events |
| SALE-07 | GET | `/sales-orders` | CASHIER,FINANCE,OWNER,AUDITOR | Cashier own orders only; 200 | sales_orders | — |
| SALE-08 | POST | `/sales-orders` | CASHIER,FINANCE,OWNER | Server computes price and totals; 201 DRAFT | products,customers | sales_orders,sales_order_items |
| SALE-09 | GET | `/sales-orders/{id}` | CASHIER,FINANCE,OWNER,AUDITOR | Ownership and mode; 200 | sales_orders,sales_order_items,payment_allocations | — |
| SALE-10 | PATCH | `/sales-orders/{id}` | CASHIER,FINANCE,OWNER | DRAFT and version match; 200 | sales_orders,products | sales_orders,sales_order_items |
| SALE-11 | POST | `/sales-orders/{id}/issue` | CASHIER,FINANCE,OWNER | DRAFT; freeze facts and journal; 200 OPEN | sales_orders,sales_order_items | sales_orders,journal_entries,journal_lines,outbox_events |
| SALE-12 | POST | `/sales-orders/{id}/cancel` | FINANCE,OWNER | No allocations; close routes first; 202 | sales_orders,payment_intents,payment_allocations | provider_operations,sales_orders,audit_events |

### COL

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| COL-01 | POST | `/sales-orders/{id}/payment-intents` | CASHIER,FINANCE,OWNER | Eligible rail and account; one active intent; 202 | sales_orders,provider_capabilities,provider_accounts | payment_intents,provider_operations |
| COL-02 | GET | `/payment-intents/{id}` | CASHIER,FINANCE,OWNER,AUDITOR | Scoped order access; 200 | payment_intents,virtual_accounts | — |
| COL-03 | POST | `/payment-intents/{id}/checkout-link` | CASHIER,FINANCE,OWNER | READY, no open prior token ambiguity; 200 | payment_intents | payment_intents,audit_events |
| COL-04 | POST | `/payment-intents/{id}/cancel` | FINANCE,OWNER | Not confirmed; provider eligibility; 202 | payment_intents,provider_capabilities | payment_intents,provider_operations |
| COL-05 | POST | `/payment-intents/{id}/additional-va` | FINANCE,OWNER | Bank-specific capability; same order; 202 | payment_intents,provider_capabilities | provider_operations,virtual_accounts |
| COL-06 | POST | `/virtual-accounts/{id}/cancel` | FINANCE,OWNER | Unpaid eligible order VA; 202 | virtual_accounts,payment_intents | provider_operations,virtual_accounts |
| COL-07 | GET | `/virtual-accounts` | FINANCE,OWNER,AUDITOR | List provider-confirmed VAs; 200 | virtual_accounts | — |
| COL-08 | POST | `/payment-intents/{id}/refresh` | FINANCE,OWNER | Rate-limited authoritative lookup; 202 | payment_intents | provider_operations |

### PUB

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| PUB-01 | GET | `/checkout/{token}` | Customer | Valid token; minimal intent display; 200 | payment_intents,sales_orders,provider_accounts | — |
| PUB-02 | GET | `/checkout/{token}/status` | Customer | Rate limited; own payment progress; 200 | payment_intents | — |
| PUB-03 | POST | `/checkout/{token}/start` | Customer | Hosted form only, fixed redirects; 200 | payment_intents | payment_intents |

### BANK

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| BANK-01 | GET | `/bank-accounts` | FINANCE,OWNER,AUDITOR | Masked account + source + freshness; 200 | provider_accounts | — |
| BANK-02 | POST | `/bank-accounts/sync` | FINANCE,OWNER | Eligible connection; 202 | provider_connections | provider_operations,reconciliation_runs |
| BANK-03 | GET | `/bank-accounts/{id}` | FINANCE,OWNER,AUDITOR | Masked account detail; 200 | provider_accounts | — |
| BANK-04 | GET | `/bank-accounts/{id}/transactions` | FINANCE,OWNER,AUDITOR | Paginated canonical transactions; 200 | bank_transactions | — |
| BANK-05 | POST | `/bank-accounts/{id}/transactions/sync` | FINANCE,OWNER | Bounded lookback, cursor; 202 | provider_accounts | reconciliation_runs,provider_operations |
| BANK-06 | GET | `/bank-accounts/{id}/va-options` | FINANCE,OWNER | Verified bank-specific terminal/prefix capabilities; 200 | provider_accounts,provider_capabilities | — |

### HUB

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| HUB-01 | POST | `/bankhub/companies` | OWNER | Bank Hub eligible; bind workspace company; 202 | provider_connections | bankhub_companies,provider_operations |
| HUB-02 | GET | `/bankhub/companies` | OWNER,FINANCE,AUDITOR | Scoped provider companies; 200 | bankhub_companies | — |
| HUB-03 | POST | `/bankhub/link-sessions` | OWNER | LINK/UNLINK/REACTIVATE; same company/account; 202 | bankhub_companies,provider_accounts | bank_link_sessions,provider_operations |
| HUB-04 | GET | `/bankhub/link-sessions/{id}` | OWNER | Only initiating authorized member; 200 | bank_link_sessions | — |
| HUB-05 | POST | `/bankhub/link-sessions/{id}/refresh` | OWNER | Browser callbacks never mark complete; 202 | bank_link_sessions | provider_operations |
| HUB-06 | POST | `/bankhub/link-sessions/{id}/revoke` | OWNER | Active token; 202 | bank_link_sessions | provider_operations |
| HUB-07 | POST | `/bankhub/sandbox-transactions` | OWNER,FINANCE | SANDBOX only; synthetic approved account; 202 | provider_accounts,provider_capabilities | provider_operations |
| HUB-08 | POST | `/bankhub/config/sync` | OWNER | Scoped merchant configuration receipt; 202 | provider_connections | provider_operations |

### REC

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| REC-01 | GET | `/transactions/{id}` | FINANCE,OWNER,AUDITOR | Canonical movement plus redacted source evidence; 200 | bank_transactions,payment_observations,payment_allocations | — |
| REC-02 | GET | `/reconciliation/cases` | FINANCE,OWNER,AUDITOR | Mode and case filters; 200 | reconciliation_cases | — |
| REC-03 | GET | `/reconciliation/cases/{id}` | FINANCE,OWNER,AUDITOR | Evidence and allocation details; 200 | reconciliation_cases,bank_transactions,payment_allocations | — |
| REC-04 | POST | `/reconciliation/cases/{id}/assign` | FINANCE,OWNER | Reason and version; 200 | reconciliation_cases | reconciliation_cases,audit_events |
| REC-05 | POST | `/reconciliation/cases/{id}/resolve` | FINANCE,OWNER | Exact match or reviewed allocation; caps + evidence; 200 | reconciliation_cases,bank_transactions,sales_orders | reconciliation_cases,payment_allocations,journal_entries,journal_lines,sales_orders |
| REC-06 | POST | `/reconciliation/cases/{id}/dismiss` | FINANCE,OWNER | No alteration of receipt; reason; 200 | reconciliation_cases | reconciliation_cases,audit_events |
| REC-07 | POST | `/allocations/{id}/reverse` | FINANCE,OWNER | Review authorization and reversal reason; 200 | payment_allocations,sales_orders | payment_allocations,journal_entries,journal_lines,sales_orders,audit_events |

### REF

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| REF-01 | POST | `/transactions/{id}/refund-requests` | FINANCE,OWNER | Original eligible transaction, cap, policy; 201 DRAFT | bank_transactions,refunds,provider_capabilities | financial_requests |
| REF-02 | GET | `/refunds` | FINANCE,APPROVER,OWNER,AUDITOR | Scoped filter; 200 | refunds,financial_requests | — |
| REF-03 | GET | `/refunds/{id}` | FINANCE,APPROVER,OWNER,AUDITOR | Authoritative provider result and reservation; 200 | refunds,financial_requests | — |
| REF-04 | POST | `/refunds/{id}/refresh` | FINANCE,OWNER | Same environment; 202 | refunds | provider_operations |
| REF-05 | POST | `/payment-intents/{id}/void-requests` | FINANCE,OWNER | Eligible gateway card operation; 201 DRAFT | payment_intents,provider_capabilities | financial_requests |

### BILL

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| BILL-01 | GET | `/suppliers` | FINANCE,OWNER,AUDITOR | Scoped list; 200 | suppliers | — |
| BILL-02 | POST | `/suppliers` | FINANCE,OWNER | Validated identity; 201 | suppliers | suppliers,audit_events |
| BILL-03 | POST | `/suppliers/{id}/beneficiaries` | FINANCE,OWNER | Encrypted bank details, review; 201 | suppliers | beneficiaries,audit_events |
| BILL-04 | GET | `/supplier-bills` | FINANCE,APPROVER,OWNER,AUDITOR | Filter statuses and due dates; 200 | supplier_bills | — |
| BILL-05 | POST | `/supplier-bills` | FINANCE,OWNER | Positive amount, supplier relation; 201 | suppliers | supplier_bills |
| BILL-06 | POST | `/supplier-bills/{id}/issue` | FINANCE,OWNER | DRAFT, valid reference; 200 | supplier_bills | supplier_bills,journal_entries,journal_lines |
| BILL-07 | POST | `/supplier-bills/{id}/payment-requests` | FINANCE,OWNER | DRAFT request; capability or blocked route; 201 | supplier_bills,beneficiaries,provider_capabilities | financial_requests |
| BILL-08 | POST | `/supplier-bills/{id}/match-outbound` | FINANCE,OWNER | Confirmed debit in same mode; no payout initiation; 200 | bank_transactions,supplier_bills | outbound_references,supplier_bills,journal_entries,journal_lines,audit_events |
| BILL-09 | GET | `/supplier-bills/{id}` | FINANCE,APPROVER,OWNER,AUDITOR | Evidence and remaining payable; 200 | supplier_bills,outbound_references | — |

### REQ

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| REQ-01 | GET | `/financial-requests` | FINANCE,APPROVER,OWNER,AUDITOR | Role-scoped inbox; 200 | financial_requests | — |
| REQ-02 | GET | `/financial-requests/{id}` | FINANCE,APPROVER,OWNER,AUDITOR | Immutable revision and evidence; 200 | financial_requests,financial_approvals | — |
| REQ-03 | PATCH | `/financial-requests/{id}` | FINANCE,OWNER | DRAFT only, new revision; 200 | financial_requests | financial_requests,audit_events |
| REQ-04 | POST | `/financial-requests/{id}/submit` | FINANCE,OWNER | Freeze revision, validate eligibility; 200 | financial_requests | financial_requests,audit_events |
| REQ-05 | POST | `/financial-requests/{id}/approve` | APPROVER | Not requester; revision hash; policy/step-up; 200 | financial_requests,financial_approvals | financial_approvals,financial_requests,outbox_events |
| REQ-06 | POST | `/financial-requests/{id}/reject` | APPROVER | Reason, distinct actor; 200 | financial_requests | financial_approvals,financial_requests,audit_events |
| REQ-07 | POST | `/financial-requests/{id}/cancel` | FINANCE,OWNER | Requester and pre-dispatch only; 200 | financial_requests | financial_requests,audit_events |

### INV

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| INV-01 | GET | `/invoice-provider-accounts` | FINANCE,OWNER,AUDITOR | Eligible mode, read local sync; 200 | invoice_provider_accounts | — |
| INV-02 | POST | `/invoice-provider-accounts/sync` | OWNER,FINANCE | Provider configured; 202 | provider_connections | provider_operations |
| INV-03 | GET | `/invoice-locations` | FINANCE,OWNER,AUDITOR | Scope and active provider mappings; 200 | invoice_locations | — |
| INV-04 | POST | `/invoices` | FINANCE,OWNER | Eligible paid sale, server validates tax snapshot; 201 DRAFT | sales_orders,invoice_provider_accounts | invoices |
| INV-05 | PATCH | `/invoices/{id}` | FINANCE,OWNER | Local DRAFT only; 200 | invoices | invoices,audit_events |
| INV-06 | POST | `/invoices/{id}/create` | FINANCE,OWNER | Provider draft, stable reference; 202 | invoices,provider_capabilities | invoice_jobs,provider_operations,invoices |
| INV-07 | POST | `/invoices/{id}/issue` | FINANCE,OWNER | Verified provider draft or eligible correction and matching independent approved request; 202 | invoices,financial_requests,financial_approvals | invoice_jobs,provider_operations,invoices |
| INV-08 | GET | `/invoices` | FINANCE,OWNER,AUDITOR | Filter status; 200 | invoices | — |
| INV-09 | GET | `/invoices/{id}` | FINANCE,OWNER,AUDITOR | Redacted status and tracking; 200 | invoices,invoice_jobs | — |
| INV-10 | POST | `/invoices/{id}/refresh` | FINANCE,OWNER | Authoritative status; 202 | invoices | invoice_jobs,provider_operations |
| INV-11 | POST | `/invoices/{id}/delete-draft` | FINANCE,OWNER | Provider draft only; 202 | invoices | invoice_jobs,provider_operations,invoices |
| INV-12 | POST | `/invoices/{id}/adjustments` | FINANCE,OWNER | Issued original, reason, approved type; 201 child draft | invoices | invoices,audit_events |
| INV-13 | POST | `/invoices/{id}/replacements` | FINANCE,OWNER | Issued original, reason, no competing correction; 201 child draft | invoices | invoices,audit_events |
| INV-14 | GET | `/invoices/{id}/documents/{type}` | FINANCE,OWNER,AUDITOR | Issued or supported draft; PDF or XML only; 200 stream | invoices,evidence_objects | — |
| INV-15 | GET | `/invoices/usage` | FINANCE,OWNER,AUDITOR | Freshness and provider quota; 200 | provider_connections,provider_operations | — |
| INV-16 | POST | `/invoices/{id}/issue-requests` | FINANCE,OWNER | Draft/correction snapshot valid; create immutable approval request; 201 | invoices | financial_requests |

### REP

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| REP-01 | GET | `/reports/overview` | FINANCE,OWNER,AUDITOR | Scope/date/mode filters; 200 | sales_orders,bank_transactions,refunds,supplier_bills | — |
| REP-02 | GET | `/reports/cash-flow` | FINANCE,OWNER,AUDITOR | Only confirmed movements; 200 | bank_transactions,journal_lines | — |
| REP-03 | GET | `/reports/receivables` | FINANCE,OWNER,AUDITOR | Outstanding amounts by order; 200 | sales_orders,payment_allocations | — |
| REP-04 | GET | `/reports/payables` | FINANCE,OWNER,AUDITOR | Confirmed bill allocations; 200 | supplier_bills,outbound_references | — |
| REP-05 | GET | `/ledger/journals` | FINANCE,OWNER,AUDITOR | Immutable balanced journal list; 200 | journal_entries,journal_lines | — |
| REP-06 | GET | `/ledger/journals/{id}` | FINANCE,OWNER,AUDITOR | Drilldown to source; 200 | journal_entries,journal_lines | — |
| REP-07 | GET | `/reports/export` | FINANCE,OWNER,AUDITOR | Bounded redacted CSV; 200 | journal_entries,journal_lines,bank_transactions | audit_events |

### OPS

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| OPS-01 | GET | `/audit` | OWNER,AUDITOR | Redacted audit trail, page; 200 | audit_events | — |
| OPS-02 | GET | `/notifications` | Member | Own scoped inbox; 200 | notifications | — |
| OPS-03 | POST | `/notifications/{id}/read` | Member | Own notification; 204 | notifications | notifications |
| OPS-04 | GET | `/provider-operations/{id}` | FINANCE,OWNER,AUDITOR | Redacted receipt and status; 200 | provider_operations | — |
| OPS-05 | GET | `/webhook-inbox` | OWNER,AUDITOR | Metadata only; 200 | webhook_inbox | — |
| OPS-06 | POST | `/webhook-inbox/{id}/retry` | OWNER | Verified existing inbox only; no forged input; 202 | webhook_inbox | webhook_inbox,outbox_events,audit_events |
| OPS-07 | GET | `/reconciliation/runs` | FINANCE,OWNER,AUDITOR | Sync health and counts; 200 | reconciliation_runs | — |

### WH

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| WH-01 | POST | `/webhooks/banking/{binding}` | Provider | Configured HMAC/auth; durable ACK; 200/201 | provider_connections | webhook_inbox,outbox_events |
| WH-02 | POST | `/webhooks/gateway/{binding}` | Provider | Configured PG IPN secret; durable ACK; 200 | provider_connections | webhook_inbox,outbox_events |
| WH-03 | POST | `/webhooks/bankhub/events/{binding}` | Provider | Exact enrolled event auth; durable ACK | provider_connections | webhook_inbox,outbox_events |
| WH-04 | POST | `/webhooks/bankhub/balance/{binding}` | Provider | Exact enrolled balance auth; durable ACK | provider_connections | webhook_inbox,outbox_events |

### LAB

| ID | Method | Path | Actor | Gate / result | R tables | W tables |
|---|---|---|---|---|---|---|
| LAB-01 | POST | `/lab/runs` | SECURITY_ANALYST | Separate laboratory service; approved local fixture only; 202 | lab_runs | lab_runs |
| LAB-02 | GET | `/lab/runs/{id}` | SECURITY_ANALYST | Redacted laboratory evidence; 200 | lab_runs,evidence_objects | — |
| LAB-03 | GET | `/lab/runs/{id}/evidence` | SECURITY_ANALYST | No live data/keys; 200 | evidence_objects | — |

## 4.3 Typed command and read contracts

Examples are **local API** payloads, not SePay vendor payloads. All IDs here are schematic. Never send API tokens from the UI.

| Command | Request | Response payload / asynchronous effect |
|---|---|---|
| AUTH-01 | `{email,password,displayName}` | `{challengeId,status:"PENDING"}`; never echo password |
| AUTH-07 | `{name,slug}` | `{id,role:"OWNER"}` |
| CFG-04 | `{family,displayLabel,credentialRef}` | `{connectionId,operationId,status:"PENDING"}`; credentialRef issued by secure server setup, not arbitrary vault locator |
| SALE-05 | `{sku,name,unit,priceVnd:"50000"}` | product UUID, version |
| SALE-08 | `{customerId,items:[{productId,quantity:2}],paymentPolicy:"EXACT"}` | `{id,orderNumber,totalVnd:"100000",status:"DRAFT",version:1}` |
| SALE-11 | `{expectedVersion:1}` | frozen order totals and `OPEN` |
| COL-01 | `{rail:"ORDER_VA",connectionId,providerAccountId}` | `{id,status:"PROVISIONING",operationId}`; amount from outstanding order |
| COL-03 | `{}` | opaque checkout URL, TTL, status |
| PUB-01 | no body | `{orderNumber,amountVnd,currency,rail,environment,status,expiresAt,qrImageUrl?,beneficiaryMasked?,paymentCode?}` |
| PUB-03 | no arbitrary amount/method | `{action,method:"POST",fields}` only server-signed fields for fixed gateway host |
| BANK-05 | `{from,to}` | operation + reconciliation run ID; bounded range |
| HUB-03 | `{companyId,purpose:"LINK_BANK_ACCOUNT",targetAccountId?}` | `{sessionId,operationId}`; poll HUB-04 until hosted URL ready |
| HUB-07 | `{providerAccountId,direction:"OUT",amountVnd:"10000",memo}` | real sandbox simulator receipt queued, never a payout |
| REC-05 | `{orderId,amountVnd:"100000",evidenceIds,reason,expectedVersion}` | reviewed allocation ID, order projection, case state |
| REF-01 | `{amountVnd:"10000",reason}` | financial request ID/revision, remaining refundable estimate |
| BILL-05 | `{supplierId,billNumber,amountVnd:"50000",dueAt}` | bill DRAFT |
| BILL-08 | `{transactionId,amountVnd:"50000",reason,evidenceIds}` | confirmed allocation and bill projection |
| REQ-05 | `{revision,revisionHash,reason}` | approval receipt, request status; actual provider completion asynchronous |
| INV-04 | `{orderId,providerAccountId,locationId?,buyer,items}` | draft with server-validated original sale/tax facts |
| INV-12/13 | `{reason,correctionLines,expectedVersion}` | new linked draft, no mutation of issued original |
| LAB-01 | `{fixtureId,workflowId,policyId}` | lab run ID; no arbitrary remote URL |

`GET` collection query: `cursor`, `limit` (default 25, max 100), allowlisted filters `status`, `from`, `to`, `q`. Sort by stable `(created_at,id)` or `(occurred_at,id)`; no cross-environment paging. Reports use `from/to` UTC instants plus display timezone. UI updates via scoped SSE/WebSocket invalidate resource cache (`order.updated`, `payment.updated`, `operation.updated`, `case.updated`, `request.updated`, `invoice.updated`); never trust push payload as authority for payment. Poll fallback.

## 4.4 Provider API integration catalogue (external; not app routes)

### A. Banking v2 + QR — S01–S06

Base LIVE `https://userapi.sepay.vn/v2`, SANDBOX `https://userapi-sandbox.sepay.vn/v2`. Bearer scoped API token from the appropriate dashboard mode. Never pass provider credentials through browser. Honor documented 3 req/s limit and account quotas; confirm actual limits. No automatic fallback to v1 or live. Provider responses normalized to our local records only after validation.

| Provider operation | Purpose and corresponding app action |
|---|---|
| `GET /bank-accounts`, `GET /bank-accounts/{ba_xid}` | BANK-02/03, enrolled accounts and capability checks |
| `GET /bank-accounts/{ba_xid}/terminals` | BANK-06, raw terminal identifier vs SePay UUID distinction |
| `GET /bank-accounts/{ba_xid}/prefixes` and prefix detail | BANK-06, Sacombank VA prefix inventory; verify detail route from S05 |
| `GET /bank-accounts/{ba_xid}/va` | COL-07, provider-confirmed VA list |
| `GET /transactions`, `GET /transactions/{transaction_id}` | BANK-05, transaction verification and catch-up |
| `POST /bank-accounts/{ba_xid}/orders`, `GET /bank-accounts/{ba_xid}/orders` | COL-01/08, create and recover order |
| `GET /orders/{order_xid}`, `DELETE /orders/{order_xid}` | COL-08/04; confirm exact cancel path and method from pinned provider contract before enabling |
| `POST /orders/{order_xid}/va`, `DELETE /orders/{order_xid}/va/{va_number}` | COL-05/06, bank-specific additional VA and cancellation; verify supported account type |
| QR utility `https://qr.sepay.vn/img` | Direct QR using real enrolled beneficiary and `acc,bank,amount,des,template` documented parameters; use official sandbox simulation instead of a payable LIVE QR for test data |

Order VA create fields documented in S05 include `order_code`, `amount`, `duration`, `with_qrcode`, `qrcode_template` and bank-specific `va_prefix` or `tid`. Exact valid duration/unit and amount bounds are per bank; record in capability receipt rather than hardcoding an unverified default. `order_code` constraints differ (6–50 general; VCB maximum 15). Use returned provider order XID/VA number, expiry, QR payload and raw status. No random-number generation of virtual accounts. Sacombank personal exact, BIDV enterprise partial/additional VA, VCB household/enterprise exact. Other supported banks require their own verified mapping. If provider creation times out, reconcile by immutable order code before dispatching again.

Bank webhook WH-01: configured HMAC scheme `X-SePay-Timestamp`, `X-SePay-Signature: sha256=<hex>` over `{timestamp}.{rawBody}`; verify raw bytes with constant-time comparison and bounded freshness per deployed configuration. Reject malformed timestamp/headers. Store authenticated original payload encrypted, dedup by provider event identity and connection, compare hash. Return HTTP 200/201 `{"success":true}` only after durable accept; target within provider 30-second deadline. Do not run full matching in request handler. Incoming fields include `id`, `gateway`, `transactionDate`, `accountNumber`, `code`, `content`, `transferType`, `transferAmount`, `referenceCode`, `subAccount` where present, `accumulated`. Parse `transferType` in/out; preserve bank timezone/format; only trust scoped account mapping and correct direction, amount and currency. Handle delayed and duplicate delivery.

### B. Gateway v1 Node SDK — S07–S09

`npm install --save-exact sepay-pg-node@1.0.0` is the inspected source version (verify package integrity and installed distribution before use). The package exposes `SePayPgClient`, `checkout` and `order`. Use Node >= supported framework version, e.g. 22 LTS. Source uses **static class base URLs**; isolate one mode per worker process, validate `env` exactly, do not construct a sandbox client beside a live client. Isolate credential scope by job/worker and never expose the secret in browser. Base URLs: `https://pgapi.sepay.vn/v1` / `https://pgapi-sandbox.sepay.vn/v1`; hosted `https://pay.sepay.vn/v1/checkout/init` / `https://pay-sandbox.sepay.vn/v1/checkout/init`.

```ts
// Server-side worker. Only after capability/amount/ownership validation.
import { SePayPgClient } from 'sepay-pg-node';
const client = new SePayPgClient({
  env: 'sandbox', merchant_id: config.merchantId, secret_key: config.secretKey,
  api_version: 'v1', checkout_version: 'v1',
});
// checkedAmount is converted from validated bigint within safe integer range.
const fields = client.checkout.initOneTimePaymentFields({
  operation: 'PURCHASE', payment_method: 'BANK_TRANSFER',
  order_invoice_number: intent.invoiceNumber, order_amount: checkedAmount,
  currency: 'VND', order_description: intent.description,
  success_url: config.successUrl, error_url: config.errorUrl,
  cancel_url: config.cancelUrl,
});
return { action: client.checkout.initCheckoutUrl(), method: 'POST', fields };
```

Use a form POST to hosted action; no merchant secret, raw card data or bank OTP on app. `signFields` uses HMAC-SHA256 base64 and SDK allowlist/order; do not invent a different canonicalization. SDK TypeScript `payment_method` only lists BANK_TRANSFER/NAPAS_BANK_TRANSFER although gateway docs also describe CARD. Enable CARD only after current official form/SDK contract and actual sandbox receipt; do not cast blindly. `order.all(queryParams)` uses GET `/order`; `order.retrieve(...)` GET `/order/detail/{identifier}` (SDK names parameter invoice number; official detail documentation may call identifier order ID; test both documented identifiers in sandbox, then pin correct one). `order.cancel(invoice_number)` POST `/order/cancel`; `order.voidTransaction(invoice_number)` POST `/order/voidTransaction`. Cancel unpaid only; void eligible card before settlement only; do not expose both as generic refund. Order list filters in SDK: `per_page,q,order_status,created_at,from_created_at,to_created_at,customer_id,sort.created_at`. Transport Basic auth merchant ID:secret. Set bounded timeouts at adapter transport, restrict redirect/egress, redact Axios error config. No arbitrary endpoint access from frontend.

WH-02: PG IPN authentication is its own configured contract (documented `X-Secret-Key`), not Banking HMAC. Store `notification_type` e.g. `ORDER_PAID`, `TRANSACTION_VOID`, timestamp, order and transaction objects. Validate order invoice number, actual provider ID, amount/currency, merchant connection, transaction status; check authoritative detail where required before posting. Browser redirect can only request refresh. Unknown type is retained, not credited. Void reversal uses original provider transaction evidence and approved request. No real settlement from local form submission.

### C. Bank Hub — S11–S15

Base `https://bankhub-api-sandbox.sepay.vn/v1` vs `https://bankhub-api.sepay.vn/v1`. Dedicated partner credentials; token `POST /token` with documented Basic client credentials then Bearer access token. Cache per environment/client with expiry. Personal login not a Bank Hub partner contract.

| Provider operation (relative) | Mapping |
|---|---|
| `GET /company`, `GET /company/{xid}`, `POST /company/create`, `POST /company/edit/{xid}`, `GET /company/counter/{xid}` | HUB-01/02, partner-company mapping and counts; edits only if needed and authorized |
| `GET /bank-account`, `GET /bank-account/{xid}` | BANK-02/03 and hosted link verification |
| `GET /transaction`, `GET /transaction/{transaction_id}` | BANK-05 sync |
| `POST /link-token/create`, `/link-token/get`, `/link-token/revoke` | HUB-03/04/06; use documented token parameters |
| `GET/POST /merchant-config`, `POST /merchant-config/logo` | HUB-08, optional merchant branding after contract verification |
| `GET /webhook`, webhook configuration write | WH-03/04 setup; docs title and examples differ, verify exact path/method in sandbox before enabling write |
| `POST /transaction/create` | HUB-07; official **sandbox-only simulated credit/debit**, not a transfer or payout |

Link request `company_xid`, `purpose` (`LINK_BANK_ACCOUNT`,`UNLINK_BANK_ACCOUNT`,`REACTIVATE_BANK_ACCOUNT`), `bank_account_xid` for unlink/reactivate, documented `completion_redirect_uri`, `is_mobile_app`, `language`. Response includes token XID, `hosted_link_url`, `link_token`, expiry. Keep token server-only where possible; send authorized session's hosted URL to frontend. Official browser SDK script `https://bankhub.sepay.vn/assets/sdk/1.0.0/bankhub.min.js`: inspect actual exported constructor from official sample/bundle (rendered docs contain ambiguous naming), pin version, use `initLink(hosted_link_url)`, `open()`, `destroy()` and documented callbacks `onSuccess/onExit/onOpen/onExpired`. Mode modal/redirect/new tab/window per SDK. No DIY bank credential input. Browser success only triggers HUB-05; verified event/provider read associates returned account with original company and session. Separate balance callback from lifecycle events, authenticate each per exact contract, never assume Banking HMAC applies.

For sandbox transaction simulator use documented `bank_account_xid`, `transfer_type` credit/debit, `amount`, `transaction_content`. Only own synthetic sandbox account. Verify webhook and transaction list. Does not authorize a supplier payout; no fabricated payout ID or status. If SePay provides a separately documented chi hộ sandbox contract later, add new adapter/capability with its own approval and status mapping.

### D. Banking refund — S10

`POST /transactions/{transaction_id}/refund` or `POST /bank-accounts/{ba_xid}/orders/{order_xid}/refund`; `X-Idempotency-Key` required, `refund_amount`, original transaction ID when needed by order variant. `GET /bank-accounts/{ba_xid}/refunds` and `GET /bank-accounts/{ba_xid}/refunds/{refund_id}` for reconciliation. Confirm exact request shape/limits with official docs and actual sandbox. Production currently documented for eligible VietinBank enterprise. Default sandbox, original source must also be sandbox. Same key/body on permitted retry; preserve reservation on ambiguous timeout/`refund_busy`/provider connection errors that might already have created record. Map `pending/succeeded/failed/rejected` into local refund states. Original receiving transaction determines refund; no arbitrary beneficiary. Never mark financial request completed until final success evidence.

### E. eInvoice — S16

Base `https://einvoice-api-sandbox.sepay.vn/v1`, live `https://einvoice-api.sepay.vn/v1`. Client credentials `POST /token` then Bearer. Provider accounts and business-location resources discovered through official API; pin current supported template, series, tax configuration; no fictitious invoice code. Provider methods below describe integration scope; where route/identifier variants exist, test and pin the current contract before enabling.

| Operation | Use |
|---|---|
| Provider account list/detail, business location list/detail | INV-01–03; select active authorized account/location |
| `POST /invoices/create` with `is_draft:true` | INV-06; draft only, immutable reference code |
| `GET /invoices/create/check/{tracking_code}` | worker polls creation |
| `POST /invoices/issue`, `GET /invoices/issue/check/{tracking_code}` | INV-07/10, authoritative issuance |
| `GET /invoices`, `GET /invoices/{reference_code}` | sync and status |
| `POST /invoices/delete/{reference_code}` | INV-11, only provider draft |
| `POST /invoices/adjust`, `POST /invoices/replace` | INV-12/13; verify child submission contract before enabling, keep original |
| `GET /invoices/{tracking_code}/download?type=pdf or xml` | INV-14; identifier differs in documentation, test sandbox; server proxies restricted download |
| `GET /usage`, `GET /email-logs` | INV-15/operations; use provider quota and actual email logs |

Use `provider_account_id`, `reference_code`, configured store (`seller_store_xid` when applicable), provider template/series, buyer, items, exact amounts and issue date per provider. Validate tax against configured provider/account, not a universal guessed tax rate. Retain request hash/tracking code and poll results. Sandbox invoice explicitly not a legal/tax invoice. Issued invoices cannot be deleted; adjustment/replacement chain only if contract supports it.

### F. Optional OAuth, SoundBox and developer tools — S17–S19

OAuth2 approved application only: authorize at `https://my.sepay.vn/oauth/authorize`, exchange at `/oauth/token`; documented resources `/api/v1/me`, `/api/v1/bank-accounts`, `/api/v1/transactions`, `/api/v1/webhooks`. Exact grant/redirect/PKCE support pinned before implementation. No verified sandbox entitlement: feature remains BLOCKED. SoundBox: documented pairing/check and transaction notification/check APIs, separate device access; do not invent hardware receipt or sandbox. CLI sandbox and webhook forwarding useful for local integration; MCP/Skills are developer tooling, never autonomous production financial commands. These optional modules are not required for G1–G6, and no UI must falsely report availability.

## 4.5 Contract acceptance checklist

Gateway capture and bank settlement follow the additional `gateway_captures` and `gateway_settlements` schema in §1.10 of `01`; worker-side writes follow that contract even though ingress routes list only initial inbox writes. Global identity audit and delivery use the global identity infrastructure, not scoped financial tables.

- Generate OpenAPI and TypeScript client; verify each operationId and request/response schema. Route tests assert 401/403/404, 409 stale/idempotency conflict, 422 invalid state, 503 provider unavailable without altering state.
- Provider contract receipts: account type, API family, environment, endpoint/method, redacted request/response schema, package version, source URL/date, successful normal sandbox smoke, known error shape, correlation IDs, actual callback authentication. Never run negative attack tests against SePay endpoints.
- Poll and retry tests verify exact-once accounting and unknown state. Integration acceptance requires real SePay sandbox receipts; local unit fixtures do not satisfy that gate. See `08` for execution sequence.
