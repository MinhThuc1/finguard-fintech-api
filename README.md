# FinGuard Fintech API

NestJS and React fintech application used as a stateful target for P2S security
testing. Authentication and the first wallet flow are implemented; payment,
transfer, SePay, and test-state support remain isolated modules.

## Current milestone

- NestJS 12 API and React 19 + Tailwind CSS 4 frontend
- Prisma/PostgreSQL data model
- Register, login, JWT guard, and current-user profile
- VND wallet creation in the same transaction as registration
- Swagger at `/api`
- OpenAPI JSON at `/api-json`
- Health endpoint at `/health`
- Payment and transfer modules ready for implementation

## Local setup

```bash
cp .env.example .env
docker compose up -d postgres
npm install
npm run db:generate
npm run db:push
npm run start:dev
```

In a second terminal, start the frontend:

```bash
cp frontend/.env.example frontend/.env
npm --prefix frontend install
npm run frontend:dev
```

The local PostgreSQL container is exposed on port `5433` to avoid colliding
with a native PostgreSQL service that may already use the default port `5432`.

The default service URLs are:

- API: `http://localhost:3001`
- Swagger: `http://localhost:3001/api`
- OpenAPI: `http://localhost:3001/api-json`
- Health: `http://localhost:3001/health`
- Web: `http://localhost:5173`

## Authentication endpoints

- `POST /auth/register`: creates a user and an empty VND wallet atomically
- `POST /auth/login`: verifies the bcrypt password and returns an access token
- `GET /auth/me`: requires `Authorization: Bearer <token>` and returns the user and wallet summary

The MVP stores its short-lived access token in browser storage. Before a public
production deployment, move the session to secure, HttpOnly cookies with a
refresh-token rotation policy.

Run all backend checks and the frontend production build with:

```bash
npm test
npm run frontend:build
```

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
