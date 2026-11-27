# Part 1 worklog - FinGuard backend skeleton

Date: 2026-11-27

## Goal

Create a standalone fintech backend foundation without carrying AITasker's
marketplace-specific modules into the new application.

## Actions completed

1. Inspected the AITasker `dev` backend, including package configuration,
   bootstrap, Prisma schema, payment IPN/HMAC code, wallet service, and tests.
2. Confirmed that copying the original services unchanged would retain unwanted
   dependencies on milestones, engagements, services, notifications, Redis, and
   WebSockets.
3. Created a new Git repository in `finguard-fintech-api`.
4. Created a clean NestJS application with Prisma, PostgreSQL, Swagger, CORS,
   DTO validation, raw request bodies, and BigInt JSON support.
5. Added isolated module boundaries for auth, wallet, payments, transfers,
   SePay, and deterministic test support.
6. Defined the first minimal fintech database schema: users, wallets, payments,
   immutable wallet transactions, wallet-to-wallet transfers, and processed
   webhook events.
7. Added Docker/PostgreSQL configuration, environment template, Dockerfile,
   README, Node version declaration, and health endpoint.
8. Installed dependencies and generated the Prisma client.
9. Audited production dependencies. The initial NestJS 10 selection had current
   security advisories, so all NestJS packages were upgraded together to the
   current stable NestJS 12 release.
10. Upgraded Prisma from 5.22 to 6.19.3 because the old schema engine was not
    compatible with the host's current Node/runtime combination.
11. Pinned patched transitive versions of `deepmerge-ts` and `effect`; npm then
    reported zero known vulnerabilities.
12. Started PostgreSQL 16 with Docker. A native PostgreSQL service already owned
    `127.0.0.1:5432`, so the FinGuard container was moved to host port `5433`.
13. Applied the Prisma schema to the live local database and verified all six
    tables were created.
14. Built the TypeScript application successfully.
15. Started the complete AppModule with a live Prisma connection.
16. Verified `GET /health` and `/api-json` over HTTP, then stopped the API process.

## Verification commands

```bash
npm install
npm run db:generate
DATABASE_URL='postgresql://postgres:postgres@localhost:5433/finguard?schema=public' npx prisma validate
npm run build
npm test
```

## Verified results

- Prisma client generation: passed
- Prisma schema validation: passed
- PostgreSQL Docker health check: passed
- Prisma database push: passed
- Database table inspection: passed (6 tables)
- NestJS build: passed
- HTTP smoke test: passed
- Production dependency audit: 0 known vulnerabilities after upgrade

## Intentionally not implemented yet

- Registration, login, JWT, and ownership guards
- Wallet query and ledger services
- Atomic transfers
- SePay API client and webhook ingestion
- Seed/reset workflow for P2S
- Versioned Prisma migration files (the local schema currently uses `db push`)

PostgreSQL is currently running in Docker and exposed on host port `5433`
because a native PostgreSQL process already owns `127.0.0.1:5432`.

## Next milestone

Implement Auth first, including registration, login, automatic wallet creation,
JWT authentication, and `/auth/me`. After Auth is stable, implement wallet reads
and the immutable ledger before adding transfers and SePay.
