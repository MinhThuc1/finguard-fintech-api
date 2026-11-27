# FinGuard Fintech API

Minimal NestJS fintech backend used as a stateful target for P2S security
testing. This repository intentionally starts small: authentication, wallet,
payment, transfer, SePay, and test-state support are isolated modules.

## Current milestone

- NestJS 10 skeleton
- Prisma/PostgreSQL data model
- Swagger at `/api`
- OpenAPI JSON at `/api-json`
- Health endpoint at `/health`
- Empty domain modules ready for implementation

## Local setup

```bash
cp .env.example .env
docker compose up -d postgres
npm install
npm run db:generate
npm run db:push
npm run start:dev
```

The local PostgreSQL container is exposed on port `5433` to avoid colliding
with a native PostgreSQL service that may already use the default port `5432`.

The default service URLs are:

- API: `http://localhost:3001`
- Swagger: `http://localhost:3001/api`
- OpenAPI: `http://localhost:3001/api-json`
- Health: `http://localhost:3001/health`

## Module ownership

- `auth`: registration, login, JWT and ownership guards
- `wallet`: balances and immutable ledger entries
- `payments`: top-up lifecycle and payment state machine
- `transfers`: atomic wallet-to-wallet transfers
- `sepay`: API client, HMAC verification and webhook ingestion
- `test-support`: deterministic seed/reset support for P2S

## Safety rules

- Store VND as `BigInt`, never floating point.
- Never expose SePay credentials to the frontend or P2S.
- Every balance change must create an immutable ledger entry in the same DB transaction.
- Every external callback and write request must be idempotent.
- Test-reset functionality must never be enabled in production.
