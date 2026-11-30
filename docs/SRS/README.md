# FinGuard — Software Requirements Specification (SRS)

> **Project**: FinGuard Digital Wallet (`finguard-fintech-api` + `finguard-web`)
> **Document Phase**: Phase 1 — Software Requirements Specification (SRS) · **Version `v1.0`**
> **Status**: Approved Baseline (`v1.0`) — Downstream Phase 2 Basic Design at [docs/basic-design/README.md](../basic-design/README.md)
> **Last Updated**: 2026-11-30
> **Repository Branch**: `ui/homepage`

---

## 1. Document Index

| Document | Purpose | Key IDs / Contents |
| :--- | :--- | :--- |
| [Overview.md](./Overview.md) | Product scope, FinGuard domain context, tech stack, visual/language direction, constraints, and out-of-scope boundaries | Scope matrix, P2S context, assumptions |
| [Glossary.md](./Glossary.md) | Ubiquitous domain language mapped directly to `prisma/schema.prisma` models, enums, and FinGuard concepts | Entities, enums, QR payload distinction, `BigInt` VND rules |
| [ADRs.md](./ADRs.md) | Architectural Decision Records captured during `/grill-with-docs` alignment & BD audit | `ADR-001` – `ADR-011` |
| [Actors.md](./Actors.md) | Human & system actors, RBAC matrix, and `UserStatus` × `WalletStatus` capability rules | `ACT-01` – `ACT-05`, state permission matrix |
| [UseCases.md](./UseCases.md) | End-to-end MoMo-style digital wallet & admin user journeys with happy paths, alternate paths, and failure/recovery flows | `UC-01` – `UC-16` |
| [FunctionalRequirements.md](./FunctionalRequirements.md) | Testable functional requirements across Auth, Wallet, SePay Top-Up, P2P Transfer, QR Suite, Ledger History, Security/Limits, Admin Console, and Error States | `FR-AUTH-*` through `FR-ERR-*` with repo-grounding tags |
| [NonFunctionalRequirements.md](./NonFunctionalRequirements.md) | Security & P2S invariants, financial integrity, idempotency, performance/polling budgets, UX/accessibility, and operational rules | `NFR-SEC-*`, `NFR-FIN-*`, `NFR-PERF-*`, `NFR-UX-*`, `NFR-OPS-*` |

---

## 2. Repository Grounding Legend

Every requirement in this SRS is tagged to clearly separate implemented backend behavior, schema-ready capabilities, and newly proposed backend extensions so Backend (BE) developers never face hidden assumptions:

| Tag | Meaning |
| :--- | :--- |
| `[EXISTS-BE]` | Implemented in `src/` today (e.g., `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `GET /health`). |
| `[SCHEMA-READY]` | Database tables/enums already exist in `prisma/schema.prisma` (`Wallet`, `Payment`, `Transfer`, `WalletTransaction`, `ProcessedWebhook`), but NestJS controllers/services are currently stub modules (`src/wallet`, `src/payments`, `src/transfers`, `src/sepay`). |
| `[NEW-BE-PROPOSED]` | New schema column, config rule, or API endpoint required beyond current `prisma/schema.prisma` to fulfill agreed Phase 1 scope. Must be confirmed by BE before implementation. |
| `[FE-ONLY]` | Client-side UI/UX behavior (layout, formatting, QR generation/decoding, client-side polling orchestration, local UI preferences). |

---

## 3. Summary of Proposed Backend Deltas (`[NEW-BE-PROPOSED]`)

Compared to the current [prisma/schema.prisma](../../prisma/schema.prisma) baseline, the agreed Phase 1 scope introduces the following explicit BE additions (detailed in [ADRs.md](./ADRs.md) and [FunctionalRequirements.md](./FunctionalRequirements.md)):

1. **Recipient Lookup Endpoint** (`ADR-002`): Authenticated lookup by email (or `walletId` from FinGuard QR) returning minimal confirmation metadata (`walletId`, `fullName`, `walletStatus`) with rate limiting to balance MoMo-style pre-transfer verification against account enumeration.
2. **Optional Transfer Memo** (`ADR-006`): Optional short `note` (max 140 chars) on P2P transfers, persisted in `WalletTransaction.description` (and optionally a nullable `Transfer.note` column for symmetry on failed/pending transfer records).
3. **Configurable VND Transaction & Daily Limits** (`ADR-003`, `ADR-006`): Environment/config-driven bounds for Top-Up (default `10,000`–`50,000,000 VND`) and P2P Transfer (default `1,000`–`20,000,000 VND` per tx; `100,000,000 VND` rolling/calendar daily outgoing cap), exposed read-only to the UI so limits are displayed accurately.
4. **Optional 6-Digit Transaction PIN** (`ADR-003`): Nullable `transactionPinHash`, `pinFailedAttempts`, and `pinLockedUntil` fields on `User` (or a dedicated `UserSecurity` table), allowing users to enable/disable/change a 6-digit PIN enforced server-side on P2P transfers when enabled.
5. **Minimal Admin Console Endpoints** (`ADR-005`): Role-gated (`UserRole.ADMIN`) endpoints to search users/wallets, toggle `WalletStatus` (`ACTIVE` ↔ `FROZEN`), toggle `UserStatus` (`ACTIVE` ↔ `SUSPENDED`), and create atomic `REFUND` or `ADJUSTMENT` ledger entries with mandatory reason and idempotency key.
6. **Top-Up Order Cancellation** (`ADR-004`): Endpoint to transition an owned `CREATED`/`PENDING` `Payment` to `CANCELLED` (guarding against race conditions if a SePay webhook settles `PAID` concurrently).

---

## 4. Cross-Reference Convention (Phase 1 → Phase 2)

All requirement IDs (`UC-*`, `FR-*`, `NFR-*`, `ADR-*`) established in `\docs\srs\` will be traced directly into Phase 2 Basic Design artifacts under `\docs\basic-design\` (`Screenflow.md`, `Screens/*.md`, and `ApiContracts.md`) once Phase 1 is approved.
