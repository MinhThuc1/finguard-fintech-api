# 03 — Business rules, security invariants and acceptance requirements

**Normative proposed rules.** `[DB]` PostgreSQL constraint/transaction; `[APP]` application service; `[ROUTE]` auth/validation guard; `[WORKER]` external integration; `[UI]` explicit presentation. `BR-*` IDs are stable and referenced from routes/use cases/scenarios. Provider-specific facts use source register `00`; the platform rules below are proposed design decisions, not SePay guarantees.

## 3.1 Identity, authorization and environment

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-ID-01 | Only verified active users access workspace routes; refresh rotation and revocation enforced. | ROUTE/DB: revoked session rejected; no leaked account existence in auth errors. |
| BR-ID-02 | Every resource access resolves membership, workspace, environment and scoped relation; roles checked on every command. | ROUTE/DB: cross-tenant UUID returns 404; role denied 403. |
| BR-ID-03 | OWNER invites/removes members but cannot remove final active owner; no privilege self-promotion. | APP/DB: membership transaction and audit. |
| BR-ID-04 | Public checkout token is opaque, expiring, intent-scoped, hash stored; reveals minimal payment information only. | ROUTE: no general tenant data or mutable order amount. |
| BR-ID-05 | Maker/checker separation enforced even if one user has both FINANCE and APPROVER. | APP/DB: actor inequality on approvals; server binds revision. |
| BR-ENV-01 | Default SANDBOX; live activation requires current provider capability receipt plus OWNER consent and configured cap. | APP/WORKER: deny if not enabled; test absent or expired receipt. |
| BR-ENV-02 | Existing resource has immutable environment and connection; no auto-fallback on error; sandbox never finances live activity. | DB/WORKER: route fixed by persisted context and process allowlist. |
| BR-ENV-03 | Provider endpoints and keys are per product/environment, server-only. | WORKER: SDK isolation; deny arbitrary target URLs; no secret in logs or DTOs. |
| BR-ENV-04 | Unsupported even in official sandbox means BLOCKED; no fabricated successful provider response. | APP/UI: reason and feature status, capability receipt. |
| BR-ENV-05 | LIVE personal-account scope limited to authorized own-account collections/reads and separately approved capabilities; do not hold third-party funds. | ROUTE/APP: live demo cap, authorized account binding, no live payout. |
| BR-ENV-06 | Never promote data from SANDBOX to LIVE; mock provider prohibited for integration acceptance. | DB/UI: separate modes; unit tests may test pure logic with fixtures but are not vendor integration receipts. |
| BR-ENV-07 | Rate limits, quotas and permissions checked before work; pause and report degraded provider. | WORKER: no infinite retry; quota and time stamps; 429 handling. |

## 3.2 Sales and payment collection

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-SALE-01 | Order totals recomputed from persisted product/item snapshot, integer VND; client cannot set paid state or effective price. | APP/DB: totals checked; quantity positive; discount <= subtotal; reject tax until configured. |
| BR-SALE-02 | Issue order once; freeze items and total, journal receivable; draft is editable only. | TX: sale journal + issue state + outbox atomically. |
| BR-SALE-03 | Paid/partially paid order cannot be simple-cancelled. Unpaid cancellation closes payable routes and reverses receivable. | APP: provider cancellation receipt before final state. |
| BR-COL-01 | Intent belongs to one order, receiving account, rail and immutable amount/mode. | DB: active-intent uniqueness; confirm order OPEN/PARTIALLY_PAID. |
| BR-COL-02 | Direct VietQR uses server-selected account, unique payment code and intended amount; memo is not proof of transfer. | APP: display verified account/holder; encode QR; signed webhook or lookup verifies. |
| BR-COL-03 | Only provider-confirmed VA is presented as a bank-issued VA; static VA vs content allocation explicit. | WORKER: store response number and evidence; unsupported bank use direct QR or separate sandbox journey. |
| BR-COL-04 | Order VA creation uses bank-specific eligible account, active Sacombank prefix or raw VCB terminal; amount/expiry per provider docs. | APP/WORKER: capability-specific validation; no arbitrary prefix. |
| BR-COL-05 | Exact payment rails do not auto-allocate partial or excess amounts as paid; record confirmed movement and open case. Partial collection only on approved capable bank/rail. | APP/DB: allocate only outstanding and within movement. |
| BR-COL-06 | Additional VA belongs to same provider order, account and intent; bank-specific rules; no duplicate fulfillment. | WORKER: eligibility check and provider ID; one canonical sale allocation cap. |
| BR-COL-07 | Expired/cancelled route retains historical identifiers for late receipts. | APP: late incoming → exception; never drop cash because token expired. |
| BR-COL-08 | Gateway form fields signed only server-side; unique invoice number, immutable amount, fixed callback origin. | APP/WORKER: no secret/form tampering; return redirect is UX only. |
| BR-COL-09 | Gateway checkout card/NAPAS gated by actual merchant methods; card data only handled on hosted provider page. | APP/UI: show method unavailable if not verified; no local card capture. |
| BR-COL-10 | Gateway cancel/void/refund are distinct; void only provider-eligible card before settlement, approval required; never treat as bank payout. | APP/WORKER: status detail and actual provider outcome. |
| BR-COL-11 | For retry after an ambiguous create, reconcile by immutable order code/reference before allowing new intent. | WORKER/DB: operation UNKNOWN; no new code automatically. |

## 3.3 Webhook security and reliable ingress

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-WH-01 | Separate banking, gateway, Bank Hub lifecycle and Bank Hub IPN handlers and separate connection-specific secrets. | ROUTE: family + mode fixed at trusted route registration; no payload-selected secret. |
| BR-WH-02 | Banking HMAC verifies exact raw bytes with timestamp per S01, configured JSON; reject invalid signature/timestamp under tested policy. | ROUTE: timing-safe verification, request size limit, HTTPS; no JSON reserialization. |
| BR-WH-03 | Gateway IPN `X-Secret-Key` when SECRET_KEY enabled; Bank Hub auth per its own documented/configured contract. | ROUTE: compare constant-time; verify current configuration; no generic HMAC assumption. |
| BR-WH-04 | Durable verified inbox before success ACK; if DB unavailable, non-success so provider retries. | DB: unique event key; ACK 200 `{"success":true}` where documented; actual sandbox contract tests. |
| BR-WH-05 | Duplicate identical events ACK without additional side effect; duplicate ID with inconsistent content opens conflict case. | DB/WORKER: hashes, canonical observation keys; replay protection independent of timestamp. |
| BR-WH-06 | Authenticate then validate data type/amount/currency/account and source direction; never treat user-supplied `entityType`, memo or order ID as authority. | APP: resolve scoped provider identifiers and compare immutable intent. |
| BR-WH-07 | Out-of-order events do not regress terminal state; late evidence may require reconciliation. | APP: monotone state + recorded evidence. |
| BR-WH-08 | No raw payment payload exposed to browser, LLM or P2S production capture. | ROUTE/WORKER: redact/mask, retention and encryption, no secrets in logs. |

## 3.4 Reconciliation and ledger

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-REC-01 | Poll banking/gateway/Hub independently using correct credentials; overlap time window and dedup, persist cursor only after durable writes. | WORKER: page checkpoints, 429 backoff, fresh/stale data labels. |
| BR-REC-02 | A provider observation is not necessarily a distinct bank movement; only verified identity link can merge cross-source signals. | DB/APP: transaction_observation_links; ambiguous → manual case. |
| BR-REC-03 | Auto-match requires unique same-mode intent + receiving account + verified reference/code/VA + allowed amount/direction. | APP: no fuzzy memo-only payment confirmation. |
| BR-REC-04 | Confirmed but unmatched receipt is recorded once in unapplied account; manual match requires existing observed transaction and role. | TX/J: reclassify without double cash posting. |
| BR-REC-05 | Allocation sum <= confirmed movement, order allocation <= total outstanding; lock transaction and order before commit. | DB/APP: concurrency integration tests. |
| BR-REC-06 | No deletion of provider evidence or settled records; wrong allocation reversed with linked audit/compensating entry. | APP/DB: append-only; case reason mandatory. |
| BR-REC-07 | Reports use confirmed transactions and posted journals; pending/unknown/unmatched visible separately; gateway capture is not automatically bank settlement. | APP/UI: no double-count across sources. |
| BR-LED-01 | Journal entry has equal debit/credit, exact VND, one event key and immutable posted lines. | DB deferred balance check + unique key + immutable trigger. |
| BR-LED-02 | Only financial domain service posts entries; no direct client balance update or generic CRUD journal. | ROUTE/APP: journal read-only; compensating workflow. |
| BR-LED-03 | Sale, receipt, allocation/reclassification, bill, approved confirmed payment/refund and reversals each use deterministic posting rules. | TX: audit + outbox + postings atomically. |
| BR-LED-04 | Ledger is merchant accounting, not custodial balance. No local approval can create externally confirmed money. | UI/APP: no withdrawal/transfer from displayed balance. |

## 3.5 Bank Hub / delegated access

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-HUB-01 | Bank Hub company created/assigned by server in correct sandbox connection; never browser-supplied arbitrary company xid. | APP/DB: scoped mapping; account/merchant config read. |
| BR-HUB-02 | Link Token create binds purpose, requesting member, workspace, company, target account for unlink/reactivate, expiry and redirect. | APP: server-only token creation; no key/OTP exposure. |
| BR-HUB-03 | SDK success/exit/expiry is UX event only; verify provider webhook and read-back before assigning bank account. | WORKER: event token/session mapping; unknown event reviewed. |
| BR-HUB-04 | Consent withdrawal disables local future synchronization immediately; external unlink/reactivate via Hosted Link and provider confirmation. | APP/WORKER: separate session, preserve history. |
| BR-HUB-05 | Bank Hub simulator uses actual official sandbox endpoint and synthetic account only; `credit`/`debit` are test transactions, not arbitrary real transfers. | WORKER/UI: sandbox-only admin permission, permanent mode marker. |
| BR-HUB-06 | OAuth delegated scopes cannot be substituted with broad team API key; pending until approved app/test environment. | APP/WORKER: nonce, callback, revocation, least privilege. |
| BR-HUB-07 | Provider-synced balance may be unavailable or stale by bank; null stays unknown. | UI: last_sync/as_of, no inferred true balance. |

## 3.6 Refunds and supplier operations

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-OUT-01 | Refund request references original confirmed eligible incoming payment, no arbitrary recipient; same environment/account. | APP/DB: original source lock; prevent live→sandbox. |
| BR-OUT-02 | Refund amount positive; aggregate reservations/pending/succeeded across order and transaction refund methods cannot exceed original refundable amount. | DB/APP: row lock, reservation before I/O. |
| BR-OUT-03 | Request revision, amount, original source/beneficiary and policy version immutable once submitted; edit resets approvals. | APP/DB: hash compare, maker/checker; approval expires. |
| BR-OUT-04 | Provider documented idempotency key persisted before refund dispatch; ambiguous timeout retains cap and reconciles same operation. | WORKER: no new key; distinguish provider rejection from pending. |
| BR-OUT-05 | Only authoritative succeeded status finalizes refund and posts accounting; failed/rejected releases reservation; pending/unknown never described as paid. | TX/J: final event idempotent. |
| BR-OUT-06 | Supplier bill can be created and independently approved, but general chi hộ is blocked until verified official sandbox contract. | APP/UI: no payout endpoint guess; approved does not mean executed. |
| BR-OUT-07 | Sandbox Bank Hub debit can be reconciled as a **simulated observed outgoing transaction**, never proof of payout API. Live observed debit must correspond to documented authorized externally made payment before allocating. | APP/DB/UI: source marker; no simulator-to-live crossing. |
| BR-OUT-08 | Beneficiary modifications create versioned record; verified status alone is not authorization to transfer. | DB: request pins version, change forces new approval. |
| BR-OUT-09 | Card void/cancel and supplier request are subject to independent approval and no unsupported generic refund claim. | APP: same environment, state/method gate, audit. |

## 3.7 eInvoice, notices, operational safety

| Rule | Requirement | Enforcement / proof |
|---|---|---|
| BR-INV-01 | Invoice eligible after configured commercial policy (MVP paid order); provider account and series discovered, exact totals and buyer snapshot verified. | APP: no hardcoded template/year or real tax ID in sandbox. |
| BR-INV-02 | Create/issue asynchronous; reference and tracking codes persisted; bounded polls; UNKNOWN reconciled, never resubmit fresh without evidence. | WORKER/DB: operation key; no duplicate official issuance. |
| BR-INV-03 | Draft review and independent approval before issue; deleting draft only in provider draft state; issued immutable. | APP/DB: permission and status transitions. |
| BR-INV-04 | Adjustment/replacement creates linked child invoice, no editing issued original; live issuance only with authorized business and legal review. | APP/WORKER/UI: simulated label for sandbox. |
| BR-INV-05 | Invoice PDF/XML downloads scoped, safe size/type and sanitized filename; no arbitrary external URL fetch. | ROUTE/WORKER: audit access, no SSRF. |
| BR-OPS-01 | Every external job uses fixed scope/credentials, bounded timeout, persisted operation state and retry policy. | WORKER: crash test before/after external I/O. |
| BR-OPS-02 | Outbox emits only after successful domain commit; consumers idempotent; socket events invalidate canonical read. | DB/WORKER: queue restart tests. |
| BR-OPS-03 | Audit append-only, correlation IDs, minimal sensitive data; retention/access control. | DB/ROUTE: deny unauthorized export; evidence hash. |
| BR-OPS-04 | SoundBox optional; actual device/credential/test environment required; playback does not prove payment or change state. | APP/UI: disabled when not available; safe notifications. |
| BR-OPS-05 | Public routes rate-limited, request limits, DTO allowlists, CSRF defense as applicable; hosted redirects allowlisted and no secrets in client. | ROUTE: validation, generic errors, secure cookies/TLS. |
| BR-LAB-01 | P2S only tests an owned isolated synthetic clone, never SePay hosts or live merchant routes; outbound egress deny, no real credentials/data. | INFRA/APP: launch gate with network and fixture receipt. |
| BR-LAB-02 | Provider integration acceptance uses official sandbox normal journeys; adversarial regression tests use isolated application test harness and synthetic evidence fixtures, not external provider fuzzing. | QA: distinguish two test suites/results; no fake provider success in live/demo. |
| BR-LAB-03 | Test results distinguish candidates, server faults, confirmed invariant failures, and human-adjudicated security findings. | APP/UI: proof + state snapshot + reviewer; no model-alone verdict. |

## 3.8 Transaction patterns

### Incoming collection

1. Authenticated provider intake; persist inbox and hash then ACK. Worker resolves exact connection/account and normalizes immutable observation.
2. Start DB transaction; upsert canonical movement using scoped unique key, correlate or open case. Lock order/transaction; check amount and route policy. If no unique match, hold/apply unapplied posting per designated feed and create case.
3. Create allocation and journal entries with deterministic event keys, recompute order state, record audit/outbox. Commit. Only after commit notifications sent. If same provider observation replays, no new posting.

### Provider write and ambiguous timeout

1. Create local operation + outbox in DB, with immutable hash, approval and key. Commit.
2. Worker claims lease; validates environment/entitlement/current revision. Calls provider once; record response or UNKNOWN. No DB transaction spans network.
3. Reconciliation worker queries authoritative detail; if provider guarantees idempotency may retry same operation key. For all others, require evidence of absence before new operation. Do not retry raw POST generically.

### Money arithmetic and controls

Let C be confirmed original amount, A sum of unreversed allocations, R sum of reserved/pending/unknown/succeeded refunds. Enforce `0 <= A <= C` and `0 <= R <= C` with all concurrent operations serialized per source. For order O enforce `0 <= sum(active allocated to O) <= total(O)`. Never infer refundable capacity solely from current local net bank balance. If bank reports a stricter limit use minimum of provider and local allowable amount. Model fee/settlement separately if available. UI amount strings must parse exact integer, reject whitespace/exponents/fraction/negative and values outside configured caps. For gateway decimal-formatted status responses allow exact `.00` conversion only, not rounding.

## 3.9 QA definition of done

Each rule has one positive and at least one negative test; financial race rules require concurrent integration tests. Capture actual provider sandbox response, event ID, timestamp, normalized row and journal receipt as evidence; redact customer PII/tokens. A test suite may simulate local service failures to validate our logic, but cannot count those as official provider success. A skipped feature requires reason and capability receipt; do not report feature count as coverage without execution. `07` provides scenario IDs and `08` gives full workflows. Security lead reviews the invariants before lab replay.
