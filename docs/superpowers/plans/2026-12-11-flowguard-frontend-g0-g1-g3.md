# FlowGuard Finance Frontend (Gates G0, G1, G3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transition the React/Vite frontend (`frontend/`) from the legacy consumer e-wallet MVP to the **FlowGuard Finance** merchant workspace covering every available and unit-tested backend module: **Gate G0** (Provider Capabilities), **Gate G1** (Auth v1, Refresh Sessions, Workspaces, Team & Roles), and **Gate G3** (Payment Gateway Intents & Public Customer Checkout).

**Architecture:** React 19 + TypeScript + Vite + Tailwind CSS 4 + Zustand + Axios. A single-flight refresh coordinator handles `401` refresh-token rotation against `/api/v1/auth/refresh`, a scoped client storage layer isolates recent payment intents by `(workspaceId, environmentMode)`, and role/capability policy helpers keep all UI states honest without modifying any backend code.

**Tech Stack:** React 19, TypeScript 5.9, Vite 7, Tailwind CSS 4, Zustand 5, Axios, React Router 7, Lucide React, Motion (`motion/react`), Node 24 built-in test runner (`node --test`).

**Spec:** [docs/superpowers/specs/2026-12-11-flowguard-frontend-g0-g1-g3-design.md](../../specs/2026-12-11-flowguard-frontend-g0-g1-g3-design.md)

## Global Constraints

- **Frontend-only:** Do not modify any files under `backend/`.
- **Brand identity:** User-facing copy uses **FlowGuard** (`FlowGuard Finance` in page `<title>`), keeping the four-rail geometric `BrandMark` SVG and existing warm-black-gold / warm-alabaster tokens in `frontend/src/styles.css`.
- **Typography & radius:** `Instrument Sans` for UI copy/headings, `DM Mono` (`tabular-mono`) strictly for VND amounts, invoice/reference codes, timestamps, and timers; sharp radius (`rounded-md` / `rounded-lg`, max 8px, no `rounded-2xl` bloat).
- **Bare icons only (`AGENTS.md`):** Never wrap Lucide icons inside rounded/bordered background boxes, pills, or square/circular medallions. Render all icons directly as bare glyphs with crisp sizing and semantic color.
- **Plain end-user copy (`AGENTS.md`):** Never show developer jargon (`JWT`, `bcrypt`, `Swagger`, `OpenAPI`, `BigInt`, `ADR-XXX`, `URI`, `GET/POST/PATCH`, `src/*`, `BE Pending`, `UUID`, or raw backend error codes) in user-visible text.
- **Strict environment isolation:** Default mode is `SANDBOX`; switching to `LIVE` requires explicit user confirmation; never show `SANDBOX` records in `LIVE` mode or across workspaces.
- **Zero browser payment authority:** `/checkout/result` must never display "Paid" from `?outcome=success` alone—only when `GET /api/v1/checkout/:token/status` confirms `CONFIRMED`.
- **Hosted checkout safety:** `PublicCheckoutPage` must validate the form `action` URL against allowlisted SePay HTTPS origins (`pay-sandbox.sepay.vn`, `pay.sepay.vn`) before posting.

## Review Focus

1. **Concurrent `401` refresh-token reuse revocation:** Two parallel API calls hitting `401` simultaneously must share one in-flight `POST /api/v1/auth/refresh` call; calling refresh twice with the same token triggers backend `REFRESH_TOKEN_REUSED` and revokes every session. *(Pinned in Task 2 test)*
2. **Unprobed / `UNVERIFIED` Payment Gateway capabilities locking out G3:** Because current BE `probe` leaves `PG_BANK_TRANSFER` and `PG_NAPAS` as `UNVERIFIED`, strict `ENABLED`-only gating would block all payment creation, while `PG_CARD` must stay disabled unless `ENABLED`. *(Pinned in Task 1 test)*
3. **Spoofed or premature `?outcome=success` on `/checkout/result`:** Returning from hosted checkout with `?outcome=success` while backend status is still `AWAITING_CONFIRMATION` must render a waiting/verifying state, never "Payment confirmed". *(Pinned in Task 1 test)*
4. **Untrusted hosted checkout `action` URL:** Malformed, non-HTTPS, or non-SePay `action` URLs returned by `start` must be rejected before creating or submitting a `<form>`. *(Pinned in Task 1 test)*
5. **Cross-workspace / cross-mode intent leakage in `localStorage`:** Switching workspace or toggling `SANDBOX` ↔ `LIVE` must never show intents created under another workspace or environment. *(Pinned in Task 1 test)*

---

## File Structure

- **Create:**
  - `frontend/src/lib/flowguard-domain.ts` — pure domain mappers (plain error messages, capability/status/role labels), role & rail policy guards, checkout URL validator, checkout result view-state resolver, and `(workspaceId, mode)`-scoped intent storage helpers.
  - `frontend/src/lib/flowguard-domain.test.ts` — Node unit tests for `flowguard-domain.ts`.
  - `frontend/src/lib/refresh-coordinator.ts` — pure single-flight refresh-token coordinator (framework-independent for deterministic concurrency testing).
  - `frontend/src/lib/refresh-coordinator.test.ts` — Node unit tests for concurrent `401` single-flight refresh rotation.
  - `frontend/src/lib/flowguard-api.ts` — typed API functions for G0, G1, G3, and password change.
  - `frontend/src/pages/WorkspaceOverviewPage.tsx` — first-workspace onboarding, pending invitation banner, workspace overview & quick actions (`/`).
  - `frontend/src/pages/TeamPage.tsx` — member roster, invite modal/form with dev token helper, inline role editing, revocation, and invite redemption (`/team`).
  - `frontend/src/pages/IntegrationsPage.tsx` — redacted SePay connections, capability matrix, and admin-only connection check (`/integrations`).
  - `frontend/src/pages/CollectionsPage.tsx` — create hosted payment requests, scoped recent list, intent lookup, checkout link issuance, refresh, and cancel (`/collections`).
  - `frontend/src/pages/PublicCheckoutPage.tsx` — unauthenticated customer payment view and allowlisted SePay POST form launcher (`/checkout/:token`).
  - `frontend/src/pages/CheckoutResultPage.tsx` — return-URL handler polling authoritative status (`/checkout/result`).
  - `frontend/src/pages/AccountPage.tsx` — user profile, active roles, change password, theme toggle, and explicit session sign out (`/account`).
- **Modify:**
  - `frontend/src/types.ts` — replace legacy wallet types with FlowGuard G0/G1/G3 TypeScript contracts.
  - `frontend/src/store/auth.store.ts` — add `refreshToken`, `activeWorkspaceId`, `environmentMode`, and V1 user membership state.
  - `frontend/src/lib/api-client.ts` — wire single-flight `401` refresh rotation and public-checkout auth bypass.
  - `frontend/src/lib/format.ts` — keep `formatVndNumber`, `formatVnd`, `getInitials`, `getSafeReturnUrl`, `getJwtSecondsRemaining`; remove legacy P2P QR link builders and add `formatCountdown` / `formatDateTime`.
  - `frontend/index.html` — update `<title>` and meta description to `FlowGuard Finance`.
  - `frontend/src/components/BrandMark.tsx` — rename visible wordmark from `FinGuard` to `FlowGuard`.
  - `frontend/src/components/AppShell.tsx` — rebuild shell around workspace switcher, Sandbox/Live banner + confirmation switch, role-aware nav, and bare icons.
  - `frontend/src/pages/AuthPage.tsx` — switch to `/api/v1/auth/*` with email verification step, dev token helper, resend, and invite handoff.
  - `frontend/src/App.tsx` — wire public checkout routes, `/auth`, and protected FlowGuard routes; hydrate session with `GET /api/v1/me`.
- **Delete (after nothing imports them):**
  - `frontend/src/lib/finguard-api.ts`, `frontend/src/lib/qr-parser.ts`, `frontend/src/components/QrHubHeader.tsx`, `frontend/src/pages/WalletHomePage.tsx`, `frontend/src/pages/TopUpPage.tsx`, `frontend/src/pages/TransferPage.tsx`, `frontend/src/pages/ScanQrPage.tsx`, `frontend/src/pages/MyQrPage.tsx`, `frontend/src/pages/ActivityPage.tsx`, `frontend/src/pages/SecurityPage.tsx`.

---

### Task 1: Domain Types, Policy Guards, Plain-Copy Mappers & Scoped Storage

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/lib/format.ts`
- Create: `frontend/src/lib/flowguard-domain.ts`
- Test: `frontend/src/lib/flowguard-domain.test.ts`

**Interfaces:**
- Produces (`frontend/src/types.ts`): `EnvironmentMode`, `WorkspaceRole`, `MembershipStatus`, `ProviderFamily`, `CapabilityStatus`, `ConnectionStatus`, `PaymentRail`, `IntentStatus`, `WorkspaceSummary`, `WorkspaceMembership`, `V1UserProfile`, `ProviderConnectionItem`, `ProviderCapabilityItem`, `GatewayPaymentIntent`, `ScopedIntentRecord`, `PublicCheckoutDetails`, `HostedCheckoutFormPayload`.
- Produces (`frontend/src/lib/flowguard-domain.ts`):
  - `toFriendlyErrorMessage(error: unknown, fallback: string): string`
  - `getCapabilityPresentation(code: string): { label: string; group: string }`
  - `getIntentStatusPresentation(status: IntentStatus): { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }`
  - `getRoleLabel(role: WorkspaceRole): string`
  - `getRolePermissions(roles: WorkspaceRole[], platformRole?: string): { canViewTeam: boolean; canManageTeam: boolean; canCreateIntent: boolean; canViewCollections: boolean; canManageIntent: boolean; canRunProviderProbe: boolean }`
  - `getPaymentRailAvailability(rail: PaymentRail, capabilities: ProviderCapabilityItem[]): { selectable: boolean; status: CapabilityStatus | 'UNKNOWN'; note: string | null }`
  - `isAllowedSePayCheckoutUrl(rawUrl: string): boolean`
  - `resolveCheckoutResultViewState(status: IntentStatus | null, outcomeParam: string | null, pollTimedOut: boolean): { state: 'confirmed' | 'waiting' | 'cancelled' | 'expired' | 'failed'; headline: string; detail: string }`
  - `readScopedIntents(storage: Pick<Storage, 'getItem'>, workspaceId: string, mode: EnvironmentMode): ScopedIntentRecord[]`
  - `upsertScopedIntent(storage: Pick<Storage, 'getItem' | 'setItem'>, workspaceId: string, mode: EnvironmentMode, record: ScopedIntentRecord): ScopedIntentRecord[]`

- [ ] **Step 1: Write the failing test in `frontend/src/lib/flowguard-domain.test.ts`**

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPaymentRailAvailability,
  getRolePermissions,
  isAllowedSePayCheckoutUrl,
  readScopedIntents,
  resolveCheckoutResultViewState,
  toFriendlyErrorMessage,
  upsertScopedIntent,
} from './flowguard-domain.ts';

test('getPaymentRailAvailability allows PG_BANK_TRANSFER and PG_NAPAS when UNVERIFIED or empty, blocks BLOCKED, and disables PG_CARD unless ENABLED', () => {
  const emptyBank = getPaymentRailAvailability('PG_BANK_TRANSFER', []);
  assert.equal(emptyBank.selectable, true);
  assert.ok(emptyBank.note?.includes('Not yet verified'));

  const unverifiedNapas = getPaymentRailAvailability('PG_NAPAS', [
    { capability: 'PG_NAPAS', availability: 'UNVERIFIED', environment: 'SANDBOX' } as never,
  ]);
  assert.equal(unverifiedNapas.selectable, true);

  const blockedBank = getPaymentRailAvailability('PG_BANK_TRANSFER', [
    { capability: 'PG_BANK_TRANSFER', availability: 'BLOCKED', environment: 'SANDBOX' } as never,
  ]);
  assert.equal(blockedBank.selectable, false);

  const unverifiedCard = getPaymentRailAvailability('PG_CARD', [
    { capability: 'PG_CARD', availability: 'UNVERIFIED', environment: 'SANDBOX' } as never,
  ]);
  assert.equal(unverifiedCard.selectable, false);

  const enabledCard = getPaymentRailAvailability('PG_CARD', [
    { capability: 'PG_CARD', availability: 'ENABLED', environment: 'SANDBOX' } as never,
  ]);
  assert.equal(enabledCard.selectable, true);
  assert.equal(enabledCard.note, null);
});

test('isAllowedSePayCheckoutUrl accepts only official SePay HTTPS origins', () => {
  assert.equal(isAllowedSePayCheckoutUrl('https://pay-sandbox.sepay.vn/v1/checkout/init'), true);
  assert.equal(isAllowedSePayCheckoutUrl('https://pay.sepay.vn/v1/checkout/init'), true);
  assert.equal(isAllowedSePayCheckoutUrl('http://pay-sandbox.sepay.vn/v1/checkout/init'), false);
  assert.equal(isAllowedSePayCheckoutUrl('https://evil.example.com/pay'), false);
  assert.equal(isAllowedSePayCheckoutUrl('javascript:alert(1)'), false);
});

test('resolveCheckoutResultViewState never marks payment confirmed from ?outcome=success alone', () => {
  const waiting = resolveCheckoutResultViewState('AWAITING_CONFIRMATION', 'success', false);
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.headline.toLowerCase().includes('confirmed'), false);

  const confirmed = resolveCheckoutResultViewState('CONFIRMED', 'success', false);
  assert.equal(confirmed.state, 'confirmed');

  const expired = resolveCheckoutResultViewState('EXPIRED', 'success', false);
  assert.equal(expired.state, 'expired');
});

test('scoped intent storage isolates records by (workspaceId, environmentMode)', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
  upsertScopedIntent(storage, 'ws-1', 'SANDBOX', {
    id: 'int-1',
    orderId: 'ord-1',
    invoiceNumber: 'FGPG1',
    amountVnd: '150000',
    rail: 'PG_BANK_TRANSFER',
    status: 'READY',
    description: 'Order 1',
    createdAt: '2026-12-11T10:00:00Z',
  });
  assert.equal(readScopedIntents(storage, 'ws-1', 'SANDBOX').length, 1);
  assert.equal(readScopedIntents(storage, 'ws-1', 'LIVE').length, 0);
  assert.equal(readScopedIntents(storage, 'ws-2', 'SANDBOX').length, 0);
});

test('toFriendlyErrorMessage translates raw backend codes to plain end-user copy without jargon', () => {
  const envErr = toFriendlyErrorMessage(
    { response: { data: { errorCode: 'ENVIRONMENT_MISMATCH', message: 'Gateway environment LIVE does not match process SEPAY_ENV (sandbox)' } } },
    'Fallback',
  );
  assert.ok(envErr.includes('Sandbox') || envErr.includes('mode'));
  assert.equal(envErr.includes('SEPAY_ENV'), false);

  const ownerErr = toFriendlyErrorMessage(
    { response: { data: { errorCode: 'LAST_OWNER_REQUIRED' } } },
    'Fallback',
  );
  assert.ok(ownerErr.toLowerCase().includes('owner'));
  assert.equal(ownerErr.includes('LAST_OWNER_REQUIRED'), false);
});

test('getRolePermissions enforces workspace role boundaries and platform admin probe', () => {
  const cashier = getRolePermissions(['CASHIER'], 'USER');
  assert.equal(cashier.canCreateIntent, true);
  assert.equal(cashier.canManageIntent, false);
  assert.equal(cashier.canViewTeam, false);
  assert.equal(cashier.canRunProviderProbe, false);

  const ownerAdmin = getRolePermissions(['OWNER'], 'ADMIN');
  assert.equal(ownerAdmin.canManageTeam, true);
  assert.equal(ownerAdmin.canManageIntent, true);
  assert.equal(ownerAdmin.canRunProviderProbe, true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test frontend/src/lib/flowguard-domain.test.ts`
Expected: FAIL (`Cannot find module './flowguard-domain.ts'`)

- [ ] **Step 3: Implement `frontend/src/types.ts`, update `frontend/src/lib/format.ts`, and implement `frontend/src/lib/flowguard-domain.ts`**

- Replace `frontend/src/types.ts` with the exact G0/G1/G3 interfaces matching `identity-workspace.service.ts`, `provider-capabilities.service.ts`, and `gateway.service.ts`.
- In `frontend/src/lib/format.ts`, remove legacy `buildReceiveQrPayload`, `buildWebPaymentLink`, and `DEFAULT_VND_LIMITS`; add `formatCountdown(expiresAtIso: string | null, nowMs?: number): string` and `formatDateTime(iso: string | null | undefined): string`.
- Implement `frontend/src/lib/flowguard-domain.ts` exporting every function listed in Interfaces above, ensuring all user-facing messages obey the Plain End-User Copy Rule (zero raw error codes or developer terms).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test frontend/src/lib/flowguard-domain.test.ts`
Expected: PASS (all 6 tests passing, 0 failures)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/types.ts frontend/src/lib/format.ts frontend/src/lib/flowguard-domain.ts frontend/src/lib/flowguard-domain.test.ts
git commit -m "feat(frontend): add FlowGuard G0/G1/G3 types, policy guards, and scoped intent store"
```

---

### Task 2: Single-Flight Refresh Coordinator, Auth/Workspace Store & FlowGuard API Layer

**Files:**
- Create: `frontend/src/lib/refresh-coordinator.ts`
- Test: `frontend/src/lib/refresh-coordinator.test.ts`
- Modify: `frontend/src/store/auth.store.ts`
- Modify: `frontend/src/lib/api-client.ts`
- Create: `frontend/src/lib/flowguard-api.ts`

**Interfaces:**
- Consumes: `frontend/src/types.ts`, `frontend/src/lib/flowguard-domain.ts`.
- Produces (`frontend/src/lib/refresh-coordinator.ts`):
  - `createSingleFlightRefresher<T>(refreshFn: () => Promise<T>): () => Promise<T>`
- Produces (`frontend/src/store/auth.store.ts`):
  - `useAuthStore` with `accessToken`, `refreshToken`, `user`, `activeWorkspaceId`, `environmentMode`, `sessionExpired`, `setTokens(accessToken, refreshToken)`, `setSession(accessToken, refreshToken, user)`, `setUser(user)`, `setActiveWorkspaceId(workspaceId)`, `setEnvironmentMode(mode)`, `clearSession(expired?)`, `acknowledgeSessionExpired()`.
- Produces (`frontend/src/lib/flowguard-api.ts`):
  - Auth & Identity: `v1Register`, `v1VerifyEmail`, `v1ResendVerification`, `v1Login`, `v1Refresh`, `v1Logout`, `v1FetchMe`, `changeAccountPassword`
  - Workspaces & Team: `v1CreateWorkspace`, `v1ListMembers`, `v1InviteMember`, `v1RedeemInvitation`, `v1UpdateMember`
  - Provider Capabilities (G0): `fetchProviderCapabilities`, `fetchProviderConnections`, `probeProviderCapabilities`
  - Payment Gateway (G3): `createGatewayPaymentIntent`, `fetchGatewayPaymentIntent`, `issueCheckoutLink`, `cancelGatewayPaymentIntent`, `refreshGatewayPaymentIntent`, `fetchPublicCheckout`, `fetchPublicCheckoutStatus`, `startPublicCheckout`

- [ ] **Step 1: Write the failing test in `frontend/src/lib/refresh-coordinator.test.ts`**

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSingleFlightRefresher } from './refresh-coordinator.ts';

test('createSingleFlightRefresher shares one refresh call across concurrent 401 failures', async () => {
  let calls = 0;
  const refresh = createSingleFlightRefresher(async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return `token-${calls}`;
  });

  const [a, b, c] = await Promise.all([refresh(), refresh(), refresh()]);
  assert.equal(calls, 1);
  assert.equal(a, 'token-1');
  assert.equal(b, 'token-1');
  assert.equal(c, 'token-1');

  const d = await refresh();
  assert.equal(calls, 2);
  assert.equal(d, 'token-2');
});

test('createSingleFlightRefresher clears in-flight promise after rejection so next login can refresh cleanly', async () => {
  let calls = 0;
  const refresh = createSingleFlightRefresher(async () => {
    calls += 1;
    if (calls === 1) throw new Error('expired');
    return 'recovered';
  });

  await assert.rejects(() => Promise.all([refresh(), refresh()]), /expired/);
  assert.equal(calls, 1);
  assert.equal(await refresh(), 'recovered');
  assert.equal(calls, 2);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test frontend/src/lib/refresh-coordinator.test.ts`
Expected: FAIL (`Cannot find module './refresh-coordinator.ts'`)

- [ ] **Step 3: Implement `refresh-coordinator.ts`, `auth.store.ts`, `api-client.ts`, and `flowguard-api.ts`**

- Implement `createSingleFlightRefresher` in `frontend/src/lib/refresh-coordinator.ts`.
- Update `frontend/src/store/auth.store.ts` (storage key `'flowguard-auth'`); when `setUser(user)` runs, preserve `activeWorkspaceId` if it matches an `ACTIVE` membership, otherwise select the first `ACTIVE` membership (or `null` if none).
- Update `frontend/src/lib/api-client.ts`:
  - Skip attaching `Authorization` on `/api/v1/checkout/` and public `/api/v1/auth/` routes.
  - On `401` for authenticated routes when `!config._retry` and a `refreshToken` exists, run the shared `singleFlightRefresh` calling `POST /api/v1/auth/refresh` (with raw `axios.post` to avoid interceptor recursion), update `useAuthStore.getState().setTokens(...)`, and retry the original request with the rotated token. On failure, call `clearSession(true)`.
- Implement `frontend/src/lib/flowguard-api.ts` wrapping every stable BE endpoint in G0, G1, G3, and `PATCH /auth/password`, unwrapping `{ data, meta }` on `/api/v1/*` routes and returning flat responses on `/provider-capabilities/*` and `/auth/password`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test frontend/src/lib/refresh-coordinator.test.ts frontend/src/lib/flowguard-domain.test.ts`
Expected: PASS (all 8 tests passing)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/refresh-coordinator.ts frontend/src/lib/refresh-coordinator.test.ts frontend/src/store/auth.store.ts frontend/src/lib/api-client.ts frontend/src/lib/flowguard-api.ts
git commit -m "feat(frontend): add single-flight refresh rotation, workspace auth store, and FlowGuard API client"
```

---

### Task 3: Brand Update & FlowGuard Workspace AppShell

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/components/BrandMark.tsx`
- Modify: `frontend/src/components/AppShell.tsx`

**Interfaces:**
- Consumes: `useAuthStore`, `useUiStore`, `getRolePermissions`, `getRoleLabel`, `v1Logout`.
- Produces: `AppShell`, `ThemeToggleButton`, `GlobalToast`, `EnvironmentBanner`, `BrandMark`, `BrandLockup`, `BrandSplash`.

- [ ] **Step 1: Update `frontend/index.html` and `frontend/src/components/BrandMark.tsx`**

- Update `<title>` in `frontend/index.html` to `FlowGuard Finance` and `<meta name="description">` to plain merchant workspace copy.
- Update visible wordmark text in `frontend/src/components/BrandMark.tsx` (`BrandLockup` and `BrandSplash`) from `FinGuard` to `FlowGuard` while preserving the four-rail geometric SVG mark and motion primitives.

- [ ] **Step 2: Rebuild `frontend/src/components/AppShell.tsx` for FlowGuard Workspace**

- Left collapsible sidebar (`256px` ↔ `72px`) + mobile bottom bar (`< md`):
  - Brand lockup (`FlowGuard`) + collapse & theme toggle.
  - **Workspace Switcher:** displays active workspace name + slug (or `"No workspace yet"` if onboarding), allows switching between all `ACTIVE` memberships, and links to create a workspace on `/`.
  - **Sandbox / Live Environment Switcher:** segmented toggle (`Sandbox` / `Live`); switching to `Live` opens an inline confirmation modal (*"Switch to Live mode? Live mode connects to real bank accounts and real money."*).
  - **Role-Aware Navigation:** `Overview` (`/`), `Collections` (`/collections`), `Team` (`/team`), `Integrations` (`/integrations`), `Account` (`/account`) — bare Lucide icons only (zero icon-in-a-box medallions).
  - **Persistent Environment Banner** at top of `<main>`: subtle amber/gold hairline bar in `SANDBOX` (*"Sandbox Mode — Test payments only. No real money moves here."*) and crisp crimson hairline bar in `LIVE` (*"Live Mode — Connected to real bank accounts."*).
  - Sign Out calls `v1Logout(refreshToken)` best-effort before `clearSession(false)` and redirects to `/auth`.

- [ ] **Step 3: Verify TypeScript compilation for Shell & Brand components**

Run: `npx --prefix frontend tsc --noEmit` (expected to note legacy page imports until Task 7 cleans up `App.tsx`, or zero errors inside `AppShell.tsx` and `BrandMark.tsx`).

- [ ] **Step 4: Commit**

```bash
git add frontend/index.html frontend/src/components/BrandMark.tsx frontend/src/components/AppShell.tsx
git commit -m "feat(frontend): rebuild AppShell with workspace switcher, Sandbox/Live banner, and FlowGuard brand"
```

---

### Task 4: Auth v1 Page (Sign In, Register, Email Verification & Invite Handoff)

**Files:**
- Modify: `frontend/src/pages/AuthPage.tsx`

**Interfaces:**
- Consumes: `v1Login`, `v1Register`, `v1VerifyEmail`, `v1ResendVerification`, `v1FetchMe`, `toFriendlyErrorMessage`, `useAuthStore`, `useUiStore`.
- Produces: `AuthPage` supporting modes `'login' | 'register' | 'verify'`.

- [ ] **Step 1: Update `frontend/src/pages/AuthPage.tsx` to use `/api/v1/auth/*`**

- Keep the existing `design-taste-frontend` 7/5 desktop split (`AuthHaloBackground`, `BrandLockup`, sharp radius, warm-black-gold / alabaster dual theme, bare icons only, plain end-user copy).
- **Sign In (`login`):** Calls `v1Login({ email, password })` → stores `accessToken` + `refreshToken` → immediately fetches `v1FetchMe()` so memberships & active workspace are hydrated → navigates to safe `returnUrl` (or `/team` if `?inviteWorkspace=&inviteToken=` is present in query params). If backend returns `ACCOUNT_NOT_ACTIVE`, transition smoothly to the `verify` view pre-filled with the user's email and a "Resend verification code" button.
- **Create Account (`register`):** Calls `v1Register({ fullName, email, password })` → transitions to the **Verify your email** (`verify`) step. If the backend returns `devVerificationToken` (non-prod development mode), display a helpful test-mode notice with a one-click **"Fill test code"** button while also allowing manual token entry.
- **Verify Email (`verify`):** Calls `v1VerifyEmail({ token })` → confirms account activation and routes straight back to Sign In with email pre-filled and a friendly confirmation toast; supports `v1ResendVerification({ email })` with rate-limit-friendly feedback.

- [ ] **Step 2: Commit**

```bash
git add frontend/src/pages/AuthPage.tsx
git commit -m "feat(frontend): wire AuthPage to v1 auth with email verification and refresh sessions"
```

---

### Task 5: Workspace Overview, Onboarding & Team Management (`/` & `/team`)

**Files:**
- Create: `frontend/src/pages/WorkspaceOverviewPage.tsx`
- Create: `frontend/src/pages/TeamPage.tsx`

**Interfaces:**
- Consumes: `v1FetchMe`, `v1CreateWorkspace`, `v1ListMembers`, `v1InviteMember`, `v1RedeemInvitation`, `v1UpdateMember`, `fetchProviderCapabilities`, `getRolePermissions`, `getRoleLabel`, `toFriendlyErrorMessage`, `useAuthStore`, `useUiStore`.
- Produces: `WorkspaceOverviewPage`, `TeamPage`.

- [ ] **Step 1: Create `frontend/src/pages/WorkspaceOverviewPage.tsx`**

- **Zero active workspaces state (First-Run Onboarding):** Focused, calm workspace creation card (`Workspace name`, optional `Workspace URL handle`, `Timezone` defaulting to `Asia/Ho_Chi_Minh`) calling `v1CreateWorkspace`, refreshing `v1FetchMe()`, selecting the new workspace, and showing a confirmation toast. Also renders any `INVITED` memberships from `user.memberships` with an inline invitation code redemption input.
- **Active workspace state:**
  - Workspace header with name, active roles badges, and quick button to create an additional workspace.
  - Asymmetric summary strip (`grid-cols` with varied visual weight, crisp 1px borders, zero shadows, bare icons) showing:
    1. **Active Environment & SePay Status:** live summary count of `Enabled` / `Needs Verification` / `Unavailable` capabilities from `fetchProviderCapabilities(environmentMode)` with link to `/integrations`.
    2. **Your Access:** active workspace role labels in plain language.
    3. **Next Actions:** quick links to **Create payment request** (`/collections`), **Manage team** (`/team`), and **Check connections** (`/integrations`).
  - Pending invitation notice if the user has any `INVITED` workspaces to join.

- [ ] **Step 2: Create `frontend/src/pages/TeamPage.tsx`**

- If active workspace exists and user has `canViewTeam` (`OWNER` or `AUDITOR`), load `v1ListMembers(activeWorkspaceId)`.
- Display member table/list with name, email, role chips (plain labels), and status (`Active`, `Invited`, `Revoked`).
- For `OWNER` (`canManageTeam`):
  - **Invite team member** panel: email input + role checkboxes (`Owner`, `Cashier`, `Finance`, `Approver`, `Auditor`) → calls `v1InviteMember`. When `devInvitationToken` is returned in non-prod, display a copyable invite code and direct invite URL (`/team?inviteWorkspace=<wid>&inviteToken=<token>`).
  - **Edit roles / Revoke** inline actions per member calling `v1UpdateMember`, with confirmation before revoking and plain-language handling when attempting to remove the last active owner.
- For all signed-in users: **Accept a workspace invitation** panel (auto-pre-filled if `?inviteWorkspace=&inviteToken=` is in the URL, or selectable from `INVITED` memberships) calling `v1RedeemInvitation`, then refreshing `v1FetchMe()`.
- For non-`OWNER`/non-`AUDITOR` members: calm access-notice card explaining that team management is restricted to Workspace Owners and Auditors, while still allowing them to accept pending invitations.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/WorkspaceOverviewPage.tsx frontend/src/pages/TeamPage.tsx
git commit -m "feat(frontend): add WorkspaceOverviewPage onboarding and TeamPage RBAC management"
```

---

### Task 6: Provider Integrations (`/integrations`) & Collections Workspace (`/collections`)

**Files:**
- Create: `frontend/src/pages/IntegrationsPage.tsx`
- Create: `frontend/src/pages/CollectionsPage.tsx`

**Interfaces:**
- Consumes: `fetchProviderCapabilities`, `fetchProviderConnections`, `probeProviderCapabilities`, `createGatewayPaymentIntent`, `fetchGatewayPaymentIntent`, `issueCheckoutLink`, `cancelGatewayPaymentIntent`, `refreshGatewayPaymentIntent`, `getCapabilityPresentation`, `getPaymentRailAvailability`, `getIntentStatusPresentation`, `getRolePermissions`, `readScopedIntents`, `upsertScopedIntent`, `toFriendlyErrorMessage`, `formatVnd`, `formatDateTime`.
- Produces: `IntegrationsPage`, `CollectionsPage`.

- [ ] **Step 1: Create `frontend/src/pages/IntegrationsPage.tsx`**

- Loads `fetchProviderConnections(environmentMode)` and `fetchProviderCapabilities(environmentMode)` in parallel whenever `environmentMode` changes.
- Top bar shows active environment badge (`Sandbox` / `Live`), last checked timestamp, and — only when `canRunProviderProbe` (`user.role === 'ADMIN'`) — a **"Run connection check"** button calling `probeProviderCapabilities(environmentMode)` with loading state and friendly summary toast.
- **Connections section:** Clean hairline-bordered list of SePay product connections (`Banking & QR`, `Hosted Checkout`, `Bank Hub`, `Electronic Invoices`, etc.) showing redacted label, status (`Verified`, `Pending`, `Needs Attention`), and last verified time—zero raw secrets or env variable names exposed.
- **Capabilities matrix:** Grouped list with friendly capability names, bank/account type metadata if detected, status pill (`Enabled`, `Needs Verification`, `Unavailable`), and plain-language explanation of why unavailable capabilities (e.g., general supplier payouts, payment speaker) are turned off. Empty state encourages an administrator to run the initial connection check.

- [ ] **Step 2: Create `frontend/src/pages/CollectionsPage.tsx`**

- Guards cleanly if no active workspace exists (prompt to create/select one on `/`) or if role lacks `canViewCollections` (`APPROVER` sees a calm role-scope message).
- Loads `fetchProviderCapabilities(environmentMode)` on mount/mode switch to evaluate payment rail availability via `getPaymentRailAvailability`.
- **Create Payment Request form** (for `canCreateIntent`: `OWNER`, `FINANCE`, `CASHIER`):
  - VND amount input (exact integer validation, quick amount presets like `50,000`, `100,000`, `250,000` VND, formatted preview).
  - Plain description input (e.g., `"Invoice #1042 — Coffee beans"`).
  - Payment method selector (`Bank Transfer Checkout`, `NAPAS Bank Checkout`, `Card Checkout`) honoring `getPaymentRailAvailability` — disables `Card Checkout` unless `ENABLED` and disables any `BLOCKED` rail; shows calm *"Not yet verified on this server"* hint on `UNVERIFIED`/unprobed selectable rails.
  - Internally generates a fresh `orderId` (`crypto.randomUUID()`) and `idempotencyKey` (`crypto.randomUUID()`) so staff never type raw UUIDs.
  - Submitting calls `createGatewayPaymentIntent`, saves into `upsertScopedIntent(localStorage, activeWorkspaceId, environmentMode, ...)`, and selects the new request in the detail pane.
- **Recent Requests & Lookup panel:**
  - Lists recent requests strictly for `(activeWorkspaceId, environmentMode)` via `readScopedIntents`.
  - Includes a clean **"Find request by reference ID"** input calling `fetchGatewayPaymentIntent` so staff (including read-only `AUDITOR`s) can inspect any intent in the active workspace + mode.
- **Request Detail & Actions pane:**
  - Displays invoice number (`DM Mono`), VND amount, payment method, authoritative status pill, expiry time, and description.
  - **Create customer payment link** (`canCreateIntent` when status is `READY`): calls `issueCheckoutLink`, builds `${window.location.origin}/checkout/${checkoutToken}`, saves link in scoped intent record, and provides **Copy link** and **Open checkout page** actions.
  - **Refresh status** (`canManageIntent`: `OWNER`/`FINANCE`): calls `refreshGatewayPaymentIntent` to query SePay authoritatively and updates local status.
  - **Cancel request** (`canManageIntent`, when not `CONFIRMED`/`CANCELLED`): calls `cancelGatewayPaymentIntent` after inline confirmation.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/IntegrationsPage.tsx frontend/src/pages/CollectionsPage.tsx
git commit -m "feat(frontend): add IntegrationsPage (G0) and CollectionsPage (G3)"
```

---

### Task 7: Public Checkout (`/checkout/:token`), Checkout Result (`/checkout/result`), Account Page, Router Wiring & Legacy Cleanup

**Files:**
- Create: `frontend/src/pages/PublicCheckoutPage.tsx`
- Create: `frontend/src/pages/CheckoutResultPage.tsx`
- Create: `frontend/src/pages/AccountPage.tsx`
- Modify: `frontend/src/App.tsx`
- Delete: `frontend/src/lib/finguard-api.ts`, `frontend/src/lib/qr-parser.ts`, `frontend/src/components/QrHubHeader.tsx`, `frontend/src/pages/WalletHomePage.tsx`, `frontend/src/pages/TopUpPage.tsx`, `frontend/src/pages/TransferPage.tsx`, `frontend/src/pages/ScanQrPage.tsx`, `frontend/src/pages/MyQrPage.tsx`, `frontend/src/pages/ActivityPage.tsx`, `frontend/src/pages/SecurityPage.tsx`

**Interfaces:**
- Consumes: `fetchPublicCheckout`, `fetchPublicCheckoutStatus`, `startPublicCheckout`, `isAllowedSePayCheckoutUrl`, `resolveCheckoutResultViewState`, `changeAccountPassword`, `v1Logout`, `v1FetchMe`, `formatVnd`, `formatCountdown`, `toFriendlyErrorMessage`.
- Produces: Complete routed FlowGuard application in `frontend/src/App.tsx`.

- [ ] **Step 1: Create `frontend/src/pages/PublicCheckoutPage.tsx`**

- Unauthenticated, centered, distraction-free checkout layout with `BrandLockup`, `ThemeToggleButton`, and prominent **Sandbox Test Payment** banner whenever `meta.environment === 'SANDBOX'`.
- Fetches `fetchPublicCheckout(token)` on load; displays VND amount (`DM Mono`), invoice number, description, payment method, status pill, and a live 1-second expiry countdown (`formatCountdown`).
- When `status` is `READY` or `AWAITING_CONFIRMATION` (and not expired): renders **"Continue to SePay Checkout"** primary button:
  - Calls `startPublicCheckout(token)`.
  - Validates `isAllowedSePayCheckoutUrl(form.action)`; if invalid, shows a plain error and refuses to submit.
  - Dynamically builds a hidden `<form method="POST" action={form.action}>` with hidden `<input>` fields for `form.fields`, appends to `document.body`, and calls `form.submit()`.
- When `status` is `CONFIRMED`, `CANCELLED`, or `EXPIRED`, renders the corresponding terminal status view cleanly with zero pay button.

- [ ] **Step 2: Create `frontend/src/pages/CheckoutResultPage.tsx`**

- Reads `token` and `outcome` from `useSearchParams()`. If `token` is missing, shows a plain "Payment link is incomplete" state.
- Polls `fetchPublicCheckoutStatus(token)` immediately on mount and every `3000ms` while status is non-terminal (`READY`, `AWAITING_CONFIRMATION`, `CREATED`, `PROVISIONING`), stopping immediately on `CONFIRMED`, `CANCELLED`, or `EXPIRED`, or after 40 polls (~2 minutes) where it offers a **"Check status again"** button.
- Computes display copy exclusively via `resolveCheckoutResultViewState(status, outcome, timedOut)` — **never** displays "Payment confirmed" from `outcome=success` alone.
- Displays prominent **Sandbox Test Mode** indicator when `environment === 'SANDBOX'`, plus invoice number and VND amount once loaded.

- [ ] **Step 3: Create `frontend/src/pages/AccountPage.tsx`**

- Displays signed-in profile (name, email, verification badge, platform role if admin, list of workspace memberships & roles), theme preference switch, inline **Change password** form wired to `changeAccountPassword` (updating `accessToken` in store on success), and **Sign out** button calling `v1Logout` + `clearSession(false)`.

- [ ] **Step 4: Wire `frontend/src/App.tsx` and delete unused legacy wallet files**

- Hydrate active session in `App.tsx` via `v1FetchMe()` instead of legacy `/auth/me`.
- Mount public routes: `/auth`, `/login`, `/register`, `/checkout/:token`, `/checkout/result`.
- Mount protected routes inside `AuthGuard` + `AppShell`: `/`, `/collections`, `/team`, `/integrations`, `/account`.
- Delete unused legacy files listed in File Structure after verifying zero remaining imports across `frontend/src/`.

- [ ] **Step 5: Run full verification suite (tests, TypeScript + Vite build, copy/icon audit, live browser check)**

- Run unit tests: `node --test frontend/src/lib/flowguard-domain.test.ts frontend/src/lib/refresh-coordinator.test.ts` → Expected: all tests PASS.
- Run production build: `npm --prefix frontend run build` → Expected: `tsc -b && vite build` exits 0 with zero errors.
- Audit `frontend/src/` for banned technical jargon in user-visible strings and icon-in-a-box patterns.
- Launch frontend dev server (or preview) and verify desktop (`1440px`) + mobile (`390px`) rendering, console errors (0), and interactive flows in Chrome.

- [ ] **Step 6: Commit**

```bash
git add -A frontend/
git commit -m "feat(frontend): complete FlowGuard G0/G1/G3 checkout, account, routing, and retire legacy wallet views"
```
