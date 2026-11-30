# FinGuard Project Context and Handoff

> **Purpose:** Give a new teammate enough context to understand the project, run the current app, and continue implementation without relying on chat history.
>
> **Snapshot checked:** 2026-11-30
> **Repository:** `finguard-fintech-api`
> **Current branch at this snapshot:** `feat/auth-integration` (includes the Auth implementation and the `ui/homepage` UI/specification merge)

This is a living handoff, not a claim that every product decision is final. Each section distinguishes the team's intended scope from features verified in the current repository. When facts conflict, use current source code, tests, OpenAPI output, and a recent team decision as the source of truth.

## 1. Project summary

The team is building two connected but separate things for MoMo Tech Contest:

1. **P2S**, the AI-enabled cybersecurity product. It helps QA engineers, fintech backend developers, and security engineers test REST APIs through realistic, authenticated sequences of operations.
2. **FinGuard**, this repository's fintech target application. It supplies a functioning web app and stateful API that P2S can record and test. This repo is not the P2S model, SDK, or security dashboard.

The contest brief is **“Imagine the Future Workspace (Human Centered. AI Powered)”**. The team's chosen theme is cybersecurity. AI value is centered in P2S; the fintech target should provide correct, testable money and account workflows. Do not add simulated AI features to the target unless the team changes the product scope.

## 2. Team and ownership

| Person    | Current focus                                                                         | Handoff boundary                                                                                         |
| --------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Hùng**  | Completed P2S testing work; continues the model/ML and P2S SDK work.                  | Owns the testing engine/model side. Coordinate API traces and test-support needs with the FinGuard team. |
| **Thức**  | Backend-focused; also able to support some frontend; implementing the fintech target. | Owns backend integration and the SePay VA/sandbox work currently needed for a realistic payment flow.    |
| **Khang** | Frontend and BA/PM-focused; works with Thức on the fintech target.                    | Owns user-flow/UI planning and frontend tasks, coordinating API contracts with Thức.                     |

The P2S and FinGuard repositories may evolve on separate branches. Coordinate API contracts, environment access, test data, and reachable deployment URLs before integrating them.

## 3. Problem framing and P2S

### Why this target exists

The team's product hypothesis is that endpoint and parameter breadth alone can miss security behavior that depends on identity, ownership, lifecycle state, or a sequence of earlier operations. A meaningful fintech test may need a valid user, wallet, payment, and token before it can probe questions such as:

- Can User B view or refund User A's payment?
- Can an operation run before its required payment state, or after cancellation/settlement?
- Does retrying a transfer or processing the same webhook credit money twice?
- Can a suspended user, frozen wallet, or ordinary `USER` bypass a restriction intended for them?

These are motivating test scenarios, not claims that the current app already implements refunds, settlement, or admin actions. Those flows must be added before they can be tested against this target.

### What the attached P2S paper supports

The research paper in [`P2S_FISAT2026_camera_ready_corpus_accounting_final.pdf`](P2S_FISAT2026_camera_ready_corpus_accounting_final.pdf) describes P2S as an execution-grounded, state-conditioned REST API testing pipeline. At a high level it:

1. Records valid application flows and grounds them in the target's OpenAPI description.
2. Replays the valid prefix to reconstruct the pre-state for a target operation.
3. Uses an LLM to propose a contextual mutation of that operation.
4. Executes the mutation against a resettable target and records the observed HTTP outcome.
5. Uses separate semantic adjudication for security claims.

Important interpretation: an observed `5xx` is a server fault, and an observed `2xx` by itself does not prove an authorization bypass. Execution-positive or candidate labels are not automatically verified vulnerabilities. The paper separates structural/operation coverage, server-fault diversity, and semantically adjudicated security outcomes; do not collapse these into one coverage score or describe every executed case as a confirmed finding.

The P2S implementation and model are maintained separately by Hùng. This repo's responsibility is to expose a useful OpenAPI contract, realistic state transitions, test identities/data, and reproducible user/API traces.

## 4. System boundary

```mermaid
flowchart LR
  People[QA / fintech backend / security engineers] --> P2S[P2S product: recorder, compiler, state engine, model, findings/export]
  P2S -->|OpenAPI + authenticated traces| API[FinGuard API]
  Web[FinGuard fintech web app] --> API
  API --> DB[(PostgreSQL)]
  API <-->|planned sandbox integration| SP[SePay sandbox]
```

### In scope for this repository

- A browser-usable fintech app connected to this API.
- Registration, authentication, user-owned wallets, and a useful transaction history.
- SePay sandbox virtual-account/top-up flow with server-side credentials and authenticated webhook processing.
- P2P wallet transfers with ownership checks, atomic balance/ledger updates, and idempotent retries.
- Explicit payment, transfer, user, and wallet states that can be exercised in valid and invalid sequences.
- OpenAPI and scenario documentation for P2S recording; deterministic test support only outside production.

### Out of scope unless the team explicitly adds it

- The P2S dashboard/model/SDK implementation itself.
- AITasker marketplace features: CLIENT/EXPERT workflows, engagements, milestones, marketplace profiles, notifications, Redis, or WebSockets.
- Fake AI/chatbot/anti-scam functionality inside the wallet app.
- Real-money production banking/payment use. The current intended provider connection is SePay sandbox.

## 5. User and transaction flows

### Intended end-to-end fintech journey

```text
Create account
  → receive a VND wallet
  → log in and obtain a JWT
  → view wallet and ledger
  → create a SePay top-up / VA request
  → receive and verify a SePay webhook
  → credit the wallet exactly once
  → transfer to another user
  → inspect sender/receiver ledger entries and transaction history
```

Admin/test-support operations, refund handling, and settlement-like flows are possible future scenarios, but they need an agreed scope and implementation before being treated as supported product flows.

### State already represented in the schema

- User: `ACTIVE` or `SUSPENDED`; role: `USER` or `ADMIN`.
- Wallet: `ACTIVE` or `FROZEN`.
- Payment: `CREATED`, `PENDING`, `PAID`, `FAILED`, `CANCELLED`, or `EXPIRED`.
- Transfer: `PENDING`, `COMPLETED`, or `FAILED`.
- Wallet ledger entry types: `TOP_UP`, `TRANSFER_IN`, `TRANSFER_OUT`, `REFUND`, `ADJUSTMENT`.

An enum or table is only data-model support. It does not mean the transition, endpoint, UI, or admin control is implemented. The current schema has no complete refund/settlement workflow.

## 6. Repository state (verified at the snapshot date)

### Technology

| Area           | Current stack                                                                             |
| -------------- | ----------------------------------------------------------------------------------------- |
| Backend        | NestJS 12, TypeScript, class-validator, Passport JWT, bcrypt                              |
| ORM/database   | Prisma 6.19, PostgreSQL 16                                                                |
| API docs       | Swagger UI at `/api`; OpenAPI JSON at `/api-json`                                         |
| Frontend       | React 19, TypeScript, Vite 7, Axios, Zustand 5, Lucide React                              |
| Local database | PostgreSQL Docker container mapped to host port `5433` (native PostgreSQL may use `5432`) |

### Implemented and verified in the current branch

- `GET /health`.
- `POST /auth/register`: validates and normalizes input, hashes the password with bcrypt (12 rounds), and creates the `User` plus an empty VND `Wallet` in one Prisma transaction.
- `POST /auth/login`: checks password and active account status, then returns a JWT access token.
- `GET /auth/me`: requires a Bearer JWT, rechecks the active user in the database, and returns a safe profile and wallet summary.
- Frontend login/register form, persisted Zustand session, Axios Bearer interceptor, authenticated application shell, wallet home UI, receive-QR UI, and security/settings UI.
- Frontend routes currently implemented: `/auth`, `/login`, `/register`, `/`, `/qr/receive`, and `/security`.
- Backend smoke and auth integration scripts; frontend production build.

### Present as stubs or model only

| Area                    | Current reality                                                                                  | Next work                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Wallet                  | Wallet is created at registration; dedicated wallet/ledger APIs are not implemented.             | Read balance and ledger, scoped to the authenticated owner.                                        |
| Payments                | Prisma model and module boundary exist.                                                          | SePay VA/top-up create, status, cancel/expire, and payment state rules.                            |
| SePay                   | Environment placeholders and module boundary exist; no working provider client/webhook flow yet. | Sandbox credentials, server-side API client, signature verification, idempotent webhook.           |
| Transfers               | Prisma model and module boundary exist.                                                          | Atomic P2P transfer, validation, sender/receiver ledger entries, idempotency/concurrency handling. |
| Test support            | Module boundary exists.                                                                          | Agree seed/reset needs with P2S; gate it off in production.                                        |
| Admin/refund/settlement | No complete endpoints or workflows.                                                              | Confirm whether they are in the first demo scope before implementing.                              |
| Deployment/E2E          | No deployed URL or comprehensive E2E simulation is included in this snapshot.                    | Deploy a testable environment, document scenarios, then build browser/API E2E scripts.             |

The frontend branch contains more screens than the backend currently supports. Wallet balance/history, top-up, transfer, scan QR, and admin API flows are still pending; some navigation is deliberately disabled or redirects until those screens and endpoints are implemented. A screen specification or mock state is not evidence of a working transaction API.

### Database models

`prisma/schema.prisma` defines six models: `User`, `Wallet`, `Payment`, `WalletTransaction`, `Transfer`, and `ProcessedWebhook`. VND values are whole đồng stored as `BigInt`; JSON responses serialize them as strings. The current repo setup uses `prisma db push`; versioned migration files were not present at this snapshot.

## 7. Local setup and runbook

Requirements: Node.js 20+, npm, Docker Desktop (or Docker Engine), and the repository checkout.

### First-time setup

```bash
cp .env.example .env
docker compose up -d postgres
npm install
npm run db:generate
npm run db:push
```

The checked-in `.env.example` values are for local development only. Set a private `JWT_SECRET` in `.env`; never commit `.env` or real SePay credentials.

### Start the API

```bash
npm run start:dev
```

### Start the web app in a second terminal

```bash
cp frontend/.env.example frontend/.env
npm --prefix frontend install
npm run frontend:dev
```

Local URLs:

- Web app: `http://localhost:5173`
- API health: `http://localhost:3001/health`
- Swagger: `http://localhost:3001/api`
- OpenAPI document for P2S: `http://localhost:3001/api-json`
- PostgreSQL from host tools: `localhost:5433`

Stop the local database with `docker compose down`. This keeps the named database volume. Do not use `docker compose down -v` if you want to preserve local data.

### Current checks

```bash
npm test
npm run frontend:build
```

`npm test` runs the health smoke test and the auth flow against PostgreSQL. The integration test creates and deletes a uniquely named test user. It needs the database running and a valid `DATABASE_URL`.

## 8. Security and money invariants

These apply to future implementation and review:

1. Store VND as integer đồng (`BigInt`), never floating point.
2. Keep SePay API tokens and webhook secrets in the backend environment only; never return or forward them to browser code or P2S.
3. Every balance update and its immutable ledger record must commit in the same database transaction.
4. Every money-moving request and provider webhook must be idempotent, including retries and concurrent duplicate requests.
5. Derive the acting user from the verified JWT. Enforce ownership, active-user status, wallet status, amount rules, and valid state transitions on the server.
6. Never trust client-supplied user IDs, roles, balances, payment status, or webhook identity.
7. Do not expose password hashes, secrets, or unnecessary provider data in responses/logs.
8. Seed/reset/test-support endpoints must be unavailable in production.
9. The frontend currently persists the access token via Zustand browser storage. This is a development/demo choice; production session handling needs a deliberate security review (for example, secure HttpOnly cookies and refresh-token policy).

## 9. Recommended implementation sequence and acceptance checks

1. **Wallet and ledger:** authenticated owner can read their wallet and paginated history; another user's wallet/history is inaccessible.
2. **SePay top-up:** create an owned payment request; provider credentials stay server-side; valid signed callback moves the payment to paid and credits the wallet once; duplicate/invalid callbacks do not credit it again.
3. **P2P transfer:** valid transfer debits and credits both wallets atomically and writes both ledger entries; insufficient balance, frozen wallet, self-transfer (if disallowed), invalid amount, duplicate key, and concurrent retry have defined outcomes.
4. **User-facing flow:** frontend can register/login, view wallet, top up, transfer, and inspect outcome/history through real API calls.
5. **P2S testability:** publish the OpenAPI contract, agree reusable test identities/reset behavior with Hùng, and define traceable happy paths plus negative state/ownership/retry scenarios.
6. **E2E documents/scripts:** map user flows first, then implement deterministic scripts that produce traces and can reset/replay the target safely.
7. **Deployment and demo handoff:** deploy API and web app so reviewers/team can access them without a local checkout; prepare a test account and short user guide without exposing real secrets.

For each new endpoint, document authentication, role/ownership, request/response, state preconditions, idempotency behavior, and observable ledger effects in Swagger and the flow docs.

### Suggested division of work

- **Thức:** implement backend APIs, database transaction/state rules, SePay sandbox connection, webhook verification, and API-level verification.
- **Khang:** own the user-flow and screen-flow, frontend screens/forms, and BA/PM coordination of contracts and acceptance criteria with Thức.
- **Hùng:** specify what OpenAPI fields, trace format, seeded identities/states, and reset/replay support the P2S SDK/model need; integrate P2S after the target flows are usable.
- **Shared:** agree the MVP flow and edge cases before implementation; review security-sensitive money transitions together; document decisions so API, UI, and P2S traces use the same behavior.

This is a suggested split based on current strengths, not a record that every item has already been assigned or completed.

## 10. Contest deliverables and schedule

The contest screenshots shared with the team describe these submission expectations:

- A concrete product usable online by reviewers, independent of a teammate's local machine; AI must be a core source of product value.
- Product guide: PDF, at most one A4 page, with a product link and test account if sign-in is required.
- Source: ZIP of the full source plus a README describing how to run it, technology, available assets/open-source libraries, and AI tools used.
- Product description: PDF slides, at most 10 pages.
- Intro video: MP4, at most 3 minutes, showing the product running.

The screenshot schedule showed registration Nov 13–27, qualifying Nov 20–Dec 3, AWS training Nov 25, and final round Dec 11 (year 2026 per the event context). Check the current contest portal before relying on a date or submission rule.

## 11. Decisions still to confirm with the team

The SRS is the v1.0 requirements baseline; the Basic Design index describes its v1.0 as preliminary and ready for backend sign-off. Keep the following implementation and ownership decisions visible rather than treating every contract proposal as implemented:

- Which `[NEW-BE-PROPOSED]` contracts are included in the first implementation: recipient lookup, transaction PIN, configurable limits, admin search/freeze/suspend, and refund/adjustment operations? Confirm proposed schema changes and priorities with the backend owner.
- Which exact SePay sandbox API product/flow and callback signing scheme will be used, and who owns the sandbox account/credentials?
- Which seed users and initial wallet states does P2S need? What reset mechanism is safe for the chosen environment? The proposed seed/reset flow must remain disabled in production.
- What is the desired deployment target and public test access method?
- Is browser-stored JWT acceptable for a contest demo, or should the session move to HttpOnly cookies before deployment?
- What are the final acceptance criteria and submission dates from the current contest portal? The screenshots previously shared showed qualifying round ending Dec 3 and final round Dec 11, 2026; verify the live portal before relying on these dates.

## 12. Documentation and source-of-truth notes

- [`README.md`](../README.md): local setup and API summary.
- [`PART_1_WORKLOG.md`](PART_1_WORKLOG.md): historical backend foundation log dated 2026-11-27. Its statement that Auth was not yet implemented describes that earlier point in time and is superseded by the current code/tests.
- [`SRS/README.md`](SRS/README.md): SRS v1.0 baseline, including scope, actors, use cases, functional/non-functional requirements, and architecture decisions.
- [`basic-design/README.md`](basic-design/README.md): Phase 2 screenflow, ten screen specifications, API contract draft, and handoff status. The index calls this preliminary v1.0, audited and ready for backend sign-off.
- [`diagrams/`](diagrams/): architecture, wallet screenflow, SePay lifecycle, and P2P sequence diagrams in HTML/SVG/PNG.
- [`P2S_FISAT2026_camera_ready_corpus_accounting_final.pdf`](P2S_FISAT2026_camera_ready_corpus_accounting_final.pdf): P2S research paper; use it for the research method and evaluation caveats.
- [`../prisma/schema.prisma`](../prisma/schema.prisma): current data model.
- [P2S framework](https://github.com/alberttrann/p2s-fuzzing-framework) and [P2S Hugging Face collection](https://huggingface.co/collections/minhhungg/p2s): separate P2S implementation/model references.
- [AITasker payments](https://github.com/alberttrann/AITasker/tree/dev/backend/src/payments), [wallet](https://github.com/alberttrann/AITasker/tree/dev/backend/src/wallet), and [auth](https://github.com/alberttrann/AITasker/tree/dev/backend/src/auth): reference code/patterns, not modules to copy wholesale.
- [AITasker user-flow docs](https://github.com/alberttrann/AITasker/tree/dev/docs/27_7) and [simulation scripts](https://github.com/alberttrann/AITasker/tree/feat/Hung/SWT-Main/backend/simulations): examples for future flow documentation and test scripts.

The original team note referred to `c:\Workspace\FINTECH`, which is a Windows/local alias; use the repository name and current checkout instead. The SRS and Basic Design files are now present in this branch. Their requirements include proposals beyond the current backend, so check `[EXISTS-BE]`, `[SCHEMA-READY]`, and `[NEW-BE-PROPOSED]` tags in the contracts before assuming an endpoint or security control exists. `IMG_0793.jpg` was not found in the repository when inspected; the diagrams under `docs/diagrams/` are the available visual references. Links in this file are relative to `docs/PROJECT_CONTEXT.md`.

## 13. How to continue

1. Read this file, then `README.md`, `docs/PART_1_WORKLOG.md`, and the relevant code/schema.
2. Check `git status`, branch, and remote before editing; work on a feature branch named `feat/<feature-name>`.
3. Confirm any open scope item in Section 10 with Thức/Khang/Hùng before building a feature that depends on it.
4. Implement one end-to-end slice at a time, update the API/flow docs with the code, and record test results.
5. Keep secrets local; never paste credentials or real account tokens into commits, screenshots, test logs, or P2S traces.
