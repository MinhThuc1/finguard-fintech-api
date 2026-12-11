# 01 — Physical ER plan and database contract

> Proposed schema, PostgreSQL 16 / Prisma. It is a build specification, not a dump of an existing database. `00` sets provider and environment scope; `02` supplies state domains/transitions; `06` supplies enum and JSON schemas. All API routes in `04` use local UUIDs unless explicitly marked vendor identifiers.

## 1.1 Conventions and non-negotiable isolation

- Use UUID PK (`gen_random_uuid()`), `timestamptz` UTC (`created_at`, `updated_at`, optional `version bigint` optimistic concurrency), `bigint` integer VND, `numeric` only for exact quantity/tax arithmetic if implemented. JSONB only for validated metadata, immutable provider receipt or DTO snapshot. Never serialize JS `BigInt` directly or compute money in `number`.
- Every business row includes `workspace_id uuid` and `environment text` (`LIVE`/`SANDBOX`) except identity and workspace membership. For strong defense in depth use **separate live and sandbox databases**, same migrations. If sharing a PostgreSQL instance, separate schemas/users and deny cross-schema privileges. Add composite unique `(id,workspace_id,environment)` and composite foreign keys for every scoped relation. `workspace_id` alone is insufficient. Identity uses common auth database with no bank data; service checks memberships before selecting DB connection. Do not trust tenant from request body.
- `connection_id` references `provider_connections` in the same scope. Vendor unique IDs are TEXT; not interchangeable between product APIs, not necessarily UUID. Key all external IDs by connection + family + environment, not just by `id` from webhook. Cross-family identity requires explicitly verified correlation. Never key by only bank memo or amount.
- Financial/approval/audit tables: RESTRICT on FK delete, no hard-delete after external interaction. Append compensating entries rather than update financial amounts. Draft-only catalog deletion may be logical archiving. Row version for command writes; uniqueness and row locks for idempotency and amount caps. All code enums have CHECK constraints or native enum; `06` defines values. `NOT NULL` unless marked `?` below. For each table, use standard scoped fields, PK, timestamps unless excluded.
- Store masked account numbers for ordinary reads; encrypted full account numbers only if indispensable, restricted to designated adapter/reconciliation roles. Never store PIN, OTP, raw card, CVV, browser bank credentials, provider key, or full token in table JSON. Encrypt retained provider evidence and sensitive customer PII; logs contain opaque references. `secret_ref` is vault reference. In sandbox, synthetic identities only. Do not copy production DB into the P2S lab.

## 1.2 Identity and provider access

| Table | Columns in addition to conventions | Keys / important constraints | Ownership / writes |
|---|---|---|---|
| `users` (global) | `email citext`, `password_hash text`, `display_name text`, `status USER_STATUS`, `email_verified_at? timestamptz` | unique normalized email; password Argon2id/bcrypt | identity only; no provider account data |
| `auth_sessions` (global) | `user_id`, `refresh_hash`, `expires_at`, `revoked_at?`, `rotated_from?` | unique token hash; rotate on use; reuse revokes chain | identity service |
| `workspaces` (global) | `name`, `slug`, `status`, `owner_user_id`, `timezone` default Asia/Ho_Chi_Minh | unique slug; owner membership created same transaction | identity service |
| `memberships` (global) | `workspace_id`, `user_id`, `status`, `roles text[]`, `invited_by?` | unique `(workspace_id,user_id)`; validate roles; last owner cannot removed | OWNER/identity |
| `workspace_settings` | `currency char(3)`, `order_expiry_seconds`, `approval_limit_vnd`, `live_collection_cap_vnd`, `live_enabled`, `require_mfa`, `policy_version` | VND only in MVP; caps positive; policy version increments; LIVE cannot self-enable via UI without operator receipt | OWNER + operator approval |
| `provider_connections` | `family PROVIDER_FAMILY`, `credential_ref text`, `vendor_merchant_id? text`, `status CONNECTION_STATUS`, `display_label`, `last_verified_at?` | unique `(workspace_id,environment,family,display_label)`; vault scope | OWNER/worker |
| `provider_capabilities` | `connection_id`, `capability CAPABILITY`, `bank_code?`, `account_type?`, `account_ref?`, `availability CAPABILITY_STATUS`, `evidence_ref?`, `verified_at?`, `expires_at?`, `reason?`, `contract_revision?` | unique `(connection_id,capability,account_scope_key)`; `account_scope_key` generated server-side non-null, receipt required for ENABLED | operator/worker |
| `provider_accounts` | `connection_id`, `vendor_account_id`, `bank_code`, `account_type`, `masked_number`, `encrypted_number?`, `holder_name_masked?`, `status ACCOUNT_STATUS`, `capabilities_json`, `last_synced_at?`, `provider_balance_vnd?`, `balance_as_of?` | unique `(connection_id,vendor_account_id)`; balance only if actually returned; null not zero | verified provider listing |
| `bankhub_companies` | `connection_id`, `company_xid`, `status`, `display_name` | unique `(connection_id,company_xid)`; mapping cannot be overwritten by browser | Bank Hub worker |
| `bank_link_sessions` | `connection_id`, `company_id`, `requested_by`, `purpose LINK_PURPOSE`, `target_account_id?`, `vendor_token_xid?`, `vendor_session_xid?`, `hosted_url_ciphertext?`, `expires_at?`, `status LINK_STATUS`, `confirmed_account_id?` | unique token xid scoped by connection; one active session per relevant target/action; short TTL; no secret exposed in list | server session + provider event |
| `oauth_grants` (optional) | `connection_id`, `user_id`, `vendor_subject`, `scope_set`, `secret_ref`, `expires_at`, `revoked_at?`, `status` | unique subject/connection; revocation stops jobs | approved OAuth only |
| `device_bindings` (optional) | `connection_id`, `device_ref`, `provider_account_id`, `status DEVICE_STATUS`, `last_notified_at?` | unique connection/device; no OTP storage | speaker pairing service |

`provider_accounts` may have distinct rows for the same bank account observed via Banking and Bank Hub. Do not merge them automatically; optional approved `account_identity_links` below is required to correlate feeds. The UI shows each source, direction/balance support and freshness. `provider_balance_vnd` is observational and must never be computed by adding local simulator transactions to live account balance.

## 1.3 Commerce and collection

| Table | Columns | Keys / constraints | Writer |
|---|---|---|---|
| `customers` | `display_name`, `email?`, `phone?`, `billing_details_ciphertext?`, `status` | optional contact uniqueness only if business requires; no banking identity inferred | FINANCE |
| `products` | `sku`, `name`, `unit`, `price_vnd bigint`, `tax_class?`, `status` | unique scoped SKU; price >=0; archive, don't delete referenced item | FINANCE |
| `sales_orders` | `order_number`, `customer_id?`, `created_by`, `status ORDER_STATUS`, `payment_policy PAYMENT_POLICY`, `currency`, `subtotal_vnd`, `discount_vnd`, `tax_vnd`, `total_vnd`, `issued_at?`, `due_at?`, `cancelled_at?` | unique scoped order_number; totals checked; immutable commercial facts after issue; optimistic version | CASHIER/FINANCE |
| `sales_order_items` | `order_id`, `product_id?`, `line_no`, `sku_snapshot`, `name_snapshot`, `quantity integer`, `unit_price_vnd`, `discount_vnd`, `tax_vnd`, `line_total_vnd` | unique `(order_id,line_no)`; quantity>0, nonnegative amounts, checked formula | draft order only |
| `payment_intents` | `order_id`, `connection_id`, `provider_account_id?`, `rail PAYMENT_RAIL`, `attempt_no`, `request_code`, `invoice_number?`, `provider_order_id?`, `status INTENT_STATUS`, `amount_vnd`, `expires_at?`, `checkout_token_hash?`, `checkout_expires_at?`, `provider_snapshot?`, `idempotency_key`, `requested_by` | unique `(order_id,attempt_no)`, `(connection_id,request_code)`, partial unique `(connection_id,provider_order_id)` when not null; one active payable intent per order by default; expiry does not erase incoming funds | collection service |
| `virtual_accounts` | `connection_id`, `provider_account_id`, `intent_id?`, `va_number`, `vendor_va_id?`, `kind VA_KIND`, `state VA_STATUS`, `amount_vnd?`, `expires_at?`, `holder_display?`, `prefix?`, `provider_raw_status?` | unique `(connection_id,provider_account_id,va_number)`; fixed order VA requires intent; static VA never reassigned across workspaces; aliases retained forever after expiry | adapter |
| `account_identity_links` | `left_account_id`, `right_account_id`, `verified_by`, `evidence_ref`, `status` | ordered pair unique; same mode and workspace; cannot infer solely from last four digits | FINANCE + reviewer |
| `payment_observations` | `connection_id`, `account_id?`, `provider_event_id?`, `provider_transaction_id?`, `source OBSERVATION_SOURCE`, `kind OBSERVATION_KIND`, `raw_status?`, `direction DIRECTION`, `amount_vnd`, `currency`, `provider_ref?`, `memo?`, `payment_code?`, `va_number?`, `occurred_at`, `received_at`, `dedup_key`, `evidence_ref`, `payload_hash` | unique `(connection_id,source,dedup_key)`; positive amount; immutable after verified intake; ambiguous events quarantined | webhook/poll |
| `bank_transactions` | `account_id`, `canonical_key`, `direction`, `amount_vnd`, `currency`, `occurred_at`, `bank_reference?`, `reconciliation_status RECON_STATUS`, `allocation_version`, `source_confirmed`, `first_observed_at` | unique `(account_id,canonical_key)`; immutable amount/direction; only trusted observations create canonical row; cross-family dedup needs proven relation | reconciliation worker |
| `transaction_observation_links` | `transaction_id`, `observation_id`, `confidence CORRELATION_STATUS`, `evidence_ref`, `linked_by?` | unique observation; one observation cannot contribute to two canonical movements; disputed links require review | matcher |
| `payment_allocations` | `transaction_id`, `order_id`, `intent_id?`, `amount_vnd`, `state ALLOCATION_STATUS`, `match_method MATCH_METHOD`, `created_by?`, `confirmed_at?`, `reversal_of_id?`, `journal_entry_id?` | positive; original/reversal pair unique; sum net allocations ≤ confirmed movement and order outstanding; locks transaction + order | reconcile service |
| `reconciliation_cases` | `transaction_id?`, `intent_id?`, `kind EXCEPTION_KIND`, `status CASE_STATUS`, `assigned_to?`, `resolution_code?`, `resolution_note?`, `closed_at?`, `evidence_ref?` | requires at least one subject; unresolved unique by subject/kind; cannot close without evidence | matcher/FINANCE |
| `reconciliation_runs` | `connection_id`, `account_id?`, `status JOB_STATUS`, `range_start`, `range_end`, `cursor?`, `started_at?`, `finished_at?`, `observed_count`, `new_count`, `error_code?` | time window valid; one active per scoped account; cursor only advances after durable records | worker |

Do not make `sales_orders.paid` a mutable boolean independent of allocations; it is a projection backed by `payment_allocations` and `payment_observations`. Use one transactional function to update its derived state. A provider order may appear only after hosted checkout payment: keep our local intent and invoice number before browser submission. Never promise provider `order_id` immediately.

## 1.4 Finance, approvals and accounting

| Table | Columns | Keys / constraints | Writer |
|---|---|---|---|
| `suppliers` | `display_name`, `external_ref?`, `status`, `contact_ciphertext?` | scoped; archived only | FINANCE |
| `beneficiaries` | `supplier_id`, `bank_code`, `encrypted_account`, `masked_account`, `holder_name_ciphertext?`, `verification_state`, `version`, `verified_by?` | edits create new version; approved request binds immutable beneficiary revision | FINANCE/APPROVER |
| `supplier_bills` | `supplier_id`, `bill_number`, `amount_vnd`, `currency`, `due_at`, `status BILL_STATUS`, `document_ref?`, `created_by` | unique `(supplier_id,bill_number)`; amount>0; no live payout capability assumed | FINANCE |
| `financial_requests` | `kind REQUEST_KIND`, `order_id?`, `transaction_id?`, `bill_id?`, `beneficiary_id?`, `amount_vnd`, `currency`, `state REQUEST_STATUS`, `requested_by`, `revision`, `revision_hash`, `reason`, `policy_version`, `expires_at?` | kind-specific subject XOR; immutable after submitted; edit creates new revision; positive amount; approvals tied to hash | FINANCE |
| `financial_approvals` | `request_id`, `revision`, `revision_hash`, `approver_user_id`, `decision APPROVAL_DECISION`, `reason?`, `decided_at` | unique `(request_id,revision,approver_user_id)`; reject requester as approver; threshold policy; append only | APPROVER |
| `refunds` | `request_id`, `connection_id`, `source_transaction_id`, `order_id?`, `provider_refund_id?`, `provider_order_id?`, `refund_amount_vnd`, `state REFUND_STATUS`, `idempotency_key`, `provider_raw_status?`, `reserved_at`, `finalized_at?`, `evidence_ref?` | unique request revision/operation; unique `(connection_id,idempotency_key)` and provider_refund_id; sum pending/reserved/succeeded <= original received funds; no recipient substitution | refund worker |
| `outbound_references` | `bill_id?`, `request_id?`, `transaction_id?`, `source OUTBOUND_SOURCE`, `state OUTBOUND_STATUS`, `amount_vnd`, `mode_marker`, `evidence_ref?` | `SANDBOX_OBSERVATION` requires sandbox and confirmed debit; optional `PROVIDER_PAYOUT` forbidden until verified adapter; never label simulated debit as transfer instruction | reconciliation service |
| `ledger_accounts` | `code LEDGER_ACCOUNT_CODE`, `currency`, `kind ACCOUNT_KIND`, `name`, `account_id?` | unique `(workspace_id,environment,code,account_scope_key)`; merchant accounting only | seed/migration |
| `journal_entries` | `event_key`, `source_type`, `source_id`, `entry_type JOURNAL_TYPE`, `occurred_at`, `reversal_of_id?`, `status JOURNAL_STATUS` | unique scoped event_key; reverse at most once; append only POSTED; deferred balanced-entry constraint | ledger service |
| `journal_lines` | `entry_id`, `ledger_account_id`, `line_no`, `debit_vnd`, `credit_vnd`, `memo?` | unique entry line; exactly one positive side; total debit = total credit per entry at commit; no UPDATE/DELETE after posted | ledger service |

### Accounting rules for implementation

A receivable is settled by allocation, not by checkout intent. For an exact paid sale 100,000 VND (no tax): issue posts AR debit 100,000 / revenue credit 100,000; collection posts bank clearing debit / AR credit 100,000. For unmatched receipt post bank clearing debit / unapplied receipts credit, then match moves from unapplied receipts to AR. If an observation is later proven duplicate, resolve reconciliation and append compensating posting only if incorrectly posted; never delete history. Supplier bill: expense/asset debit / AP credit, approved **actual observed** outgoing payment allocation AP debit / bank clearing credit; no journal for approval alone. Refund: separate returns or unapplied-receipts reversal and bank clearing credit after provider confirms succeeded; appropriate tax correction is separate. The MVP may reject tax-bearing orders until exact rounding policy is signed off. See `03` for locks and consistency.

## 1.5 Invoice lifecycle

| Table | Columns | Keys / constraints | Writer |
|---|---|---|---|
| `invoice_provider_accounts` | `connection_id`, `vendor_provider_id`, `active`, `templates_json`, `series_json`, `quota_remaining?`, `last_synced_at` | unique scoped vendor ID; only provider discovery fills allowed series | invoice worker |
| `invoice_locations` | `provider_account_id`, `vendor_location_xid`, `code`, `name`, `active` | unique provider location ID; bind to account; no invented tax ID | invoice worker |
| `invoices` | `order_id`, `provider_account_id`, `location_id?`, `reference_code`, `parent_invoice_id?`, `kind INVOICE_KIND`, `status INVOICE_STATUS`, `template_code`, `invoice_series`, `issue_date?`, `buyer_snapshot_ciphertext`, `lines_snapshot`, `total_vnd`, `vendor_invoice_number?`, `pdf_ref?`, `xml_ref?`, `provider_raw_status?` | unique `(provider_account_id,reference_code)`; original invoice unique per sale subject to approved policy; child corrections link parent; immutable issued data | invoice service |
| `invoice_jobs` | `invoice_id`, `action INVOICE_ACTION`, `tracking_code?`, `status JOB_STATUS`, `idempotency_key`, `attempt_count`, `next_poll_at?`, `last_error?` | unique operation key; unique provider tracking code in connection; one active create/issue per invoice | worker |

Payment receipt is not legal invoice. Sandbox invoice shown with simulated badge; no actual tax filing. Keep downloads server-mediated, authorization checked, use short-lived signed links for object store rather than arbitrary provider URL. Validate remote hosts or use known provider download endpoint; no SSRF.

## 1.6 Infrastructure, evidence and notifications

| Table | Columns | Constraints / behavior |
|---|---|---|
| `webhook_inbox` | `connection_id`, `family`, `event_key`, `received_at`, `auth_result`, `payload_hash`, `payload_ref?`, `state INBOX_STATUS`, `attempt_count`, `last_error?` | unique `(connection_id,event_key)`; durable authenticated intake before ACK; invalid auth metadata separately, no untrusted raw body retained unnecessarily |
| `provider_operations` | `connection_id`, `operation_code`, `subject_type`, `subject_id`, `operation_key`, `request_hash`, `provider_id?`, `status OPERATION_STATUS`, `last_http_status?`, `next_retry_at?`, `receipt_ref?` | unique `(connection_id,operation_key)`; immutable request hash, retry same intent only where allowed; ambiguous writes go to UNKNOWN |
| `idempotency_keys` | `user_id`, `route_key`, `client_key`, `request_hash`, `response_ref?`, `subject_id?`, `state`, `expires_at?` | unique scoped actor/route/key; same hash returns previous result, different hash conflict |
| `outbox_events` | `event_id`, `aggregate_type`, `aggregate_id`, `event_type`, `payload_json`, `published_at?`, `attempt_count`, `next_attempt_at?` | unique event_id; insert with domain transaction; at-least-once deliver; consumer dedup |
| `audit_events` | `actor_type`, `actor_id?`, `action`, `subject_type`, `subject_id?`, `request_id`, `decision`, `reason_code?`, `before_hash?`, `after_hash?`, `redacted_metadata`, `occurred_at` | append-only; write access restricted; no bank secrets; denied decisions logged without sensitive payload |
| `notifications` | `recipient_id`, `event_id`, `type`, `subject_id?`, `redacted_payload`, `read_at?` | unique recipient/event/type; async; no money side effect |
| `evidence_objects` | `object_key`, `sha256`, `media_type`, `classification`, `retention_until?`, `created_by?` | unique object key, encrypted store; access checks per workspace/environment; deletion policy separate |
| `lab_runs` (lab DB only) | `target_build`, `fixture_hash`, `workflow_id`, `run_id`, `config_hash`, `status`, `evidence_ref?` | sandbox/synthetic only; references no live rows; unique run ID |

Use migration ordering: identity → workspace/provider/capabilities → account/link → catalog/orders → intents/VA → observations/transactions → allocations/cases → finance requests/approvals/refunds → ledger (or pre-create ledger before allocations FK) → invoice → infrastructure. Circular optional FK add after creation. Partition webhook/observation/audit tables only after measurement; index `(workspace_id,environment,created_at desc)`, `(connection_id,status,next_retry_at)`, transaction account/time, pending reconciliation cases, order customer/status, membership lookup. Cursor-based app pagination stable `(occurred_at,id)`.

## 1.7 Conceptual ER drawing guide

```mermaid
erDiagram
 USERS ||--o{ MEMBERSHIPS : belongs
 WORKSPACES ||--o{ MEMBERSHIPS : has
 WORKSPACES ||--o{ PROVIDER_CONNECTIONS : configures
 PROVIDER_CONNECTIONS ||--o{ PROVIDER_CAPABILITIES : enables
 PROVIDER_CONNECTIONS ||--o{ PROVIDER_ACCOUNTS : observes
 PROVIDER_CONNECTIONS ||--o{ BANKHUB_COMPANIES : maps
 BANKHUB_COMPANIES ||--o{ BANK_LINK_SESSIONS : opens
 CUSTOMERS ||--o{ SALES_ORDERS : places
 SALES_ORDERS ||--|{ SALES_ORDER_ITEMS : contains
 SALES_ORDERS ||--o{ PAYMENT_INTENTS : attempts
 PAYMENT_INTENTS ||--o{ VIRTUAL_ACCOUNTS : assigns
 PROVIDER_ACCOUNTS ||--o{ BANK_TRANSACTIONS : owns
 BANK_TRANSACTIONS ||--o{ TRANSACTION_OBSERVATION_LINKS : evidenced_by
 PAYMENT_OBSERVATIONS ||--o| TRANSACTION_OBSERVATION_LINKS : maps
 BANK_TRANSACTIONS ||--o{ PAYMENT_ALLOCATIONS : distributes
 SALES_ORDERS ||--o{ PAYMENT_ALLOCATIONS : settles
 SUPPLIERS ||--o{ SUPPLIER_BILLS : bills
 FINANCIAL_REQUESTS ||--o{ FINANCIAL_APPROVALS : reviewed_by
 FINANCIAL_REQUESTS ||--o| REFUNDS : executes
 JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : posts
 LEDGER_ACCOUNTS ||--o{ JOURNAL_LINES : classifies
 SALES_ORDERS ||--o{ INVOICES : documents
 INVOICES ||--o{ INVOICE_JOBS : processes
```

### 1.8 Critical physical test requirements

1. Insert duplicate provider observation concurrently → one durable row; distinct observations correlated to same underlying movement → one movement and one net financial effect.
2. Attempt composite FK linking another tenant or mode → database rejection. Try same UUID in separate sandbox database → no live visibility.
3. Race two allocation writers → lock and enforce aggregate cap; retry transaction on serialization conflict only before external I/O.
4. Race two refunds and approvals → total pending + succeeded cannot exceed original; self approval impossible. Approval hash mismatch → reject.
5. Kill worker immediately after provider accepts request → operation UNKNOWN, reconcile by provider ID or documented idempotency; no duplicate write.
6. Attempt modifying or deleting posted journal line → reject; unbalanced transaction → reject on commit. Invoice/reference collisions fail, not overwritten.
7. Test-mode rows never query live credential ref or appear in live cashflow reports. Raw provider files encrypted; trace exports redact secrets and customer identifiers.

**Implementation caution:** Prisma alone cannot enforce every aggregate invariant. Add raw SQL migrations for composite FKs, partial indexes, immutable-posting triggers, balanced journal deferred trigger, row locks and CHECKs. Use integration tests against actual PostgreSQL, not SQLite substitutes. See `02`, `03` and `08` for transactional ordering.

## 1.9 Implementation addendum — identity challenges and invoice approval subjects

Add `identity_challenges` (global: UUID PK, `user_id`, `purpose EMAIL_VERIFY/WORKSPACE_INVITE`, `token_hash`, `workspace_id?`, `expires_at`, `consumed_at?`, `attempt_count`, timestamps; one-time consumption under lock, rate limit). Verification/invite email delivery uses a dedicated identity queue/outbox (global, without financial scope): `identity_outbox` and `identity_audit` with UUID event IDs, user/workspace context, safe event metadata and timestamps; no secret in payload, not sandbox/live financial `outbox_events`. Registration creates challenge, not a provider account. Workspace settings and seeded ledger accounts initialize in each mode idempotently only when that mode is provisioned; sandbox by default.

Extend `financial_requests` with `invoice_id?`, `payment_intent_id?`, `beneficiary_revision?` and `subject_snapshot_hash` (immutable after submission). Add scoped composite FKs after invoice table created. The primary subject varies by kind: BANK_REFUND → transaction, GATEWAY_VOID → payment intent with original verified capture, SUPPLIER_PAYMENT → bill + beneficiary revision, INVOICE_ISSUE/INVOICE_CORRECTION → invoice snapshot. Contextual foreign keys (order etc.) are not alternative funding sources. Invoice approval is non-monetary even though the snapshot amount is bound to approval; invoice dispatch requires matching approved revision and unique active job. No second issue on approval replay.

## 1.10 Accounting addendum — gateway capture versus bank settlement

Add `gateway_captures` (scoped: `connection_id`, `intent_id`, `provider_transaction_id`, `provider_order_id`, `amount_vnd`, `currency`, `status CAPTURE_STATUS`, `observation_id`, `captured_at`, `voided_at?`, `evidence_ref`; unique `(connection_id,provider_transaction_id)`, immutable capture facts, authoritative status only). Add `gateway_settlements` (scoped: `capture_id`, `bank_transaction_id`, `amount_vnd`, `evidence_ref`, `verified_by?`, `state ALLOCATION_STATUS`; unique source pair, aggregate cap on capture and movement). A bank deposit may combine multiple captures; any fees or netting stay in reconciliation review until an explicit fee/settlement contract is supported. Never force match by amount/time.

Extend `payment_allocations` with nullable `capture_id`; make `transaction_id` nullable for capture allocations, enforce exactly one financial source (canonical bank transaction or confirmed gateway capture), retain same order cap and source cap. Gateway paid capture posts Dr GATEWAY_CLEARING / Cr AR for allocated capture (or unapplied receipt liability if not matched); a verified later bank settlement posts Dr BANK_CLEARING / Cr GATEWAY_CLEARING once. A bank transfer already allocated directly must not also allocate its correlated PG capture. Mark the redundant observation link with verified provenance, not a second journal. For unresolved netting, keep balance in clearing and open reconciliation case; no guessed fees. Confirmed eligible card void reverses its original capture effect once and recomputes order projection. Banking refunds require a confirmed eligible original bank receipt, never a gateway capture ID. For refund successful before bank debit observation, book via REFUND_CLEARING (Dr SALES_RETURNS or UNAPPLIED_RECEIPTS / Cr REFUND_CLEARING), then settle Dr REFUND_CLEARING / Cr BANK_CLEARING upon verified bank debit, or use direct bank posting if already reconciled atomically; never both. For unmatched confirmed debit post Dr UNMATCHED_OUTBOUND / Cr BANK_CLEARING, then allocation Dr ACCOUNTS_PAYABLE / Cr UNMATCHED_OUTBOUND. These entries supersede abbreviated one-step examples when asynchronous cash/settlement evidence is separate.
