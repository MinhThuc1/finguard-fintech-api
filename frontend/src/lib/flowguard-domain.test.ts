import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProviderServiceCards,
  evaluatePasswordStrength,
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
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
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
    {
      response: {
        data: {
          errorCode: 'ENVIRONMENT_MISMATCH',
          message: 'Gateway environment LIVE does not match process SEPAY_ENV (sandbox)',
        },
      },
    },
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

test('evaluatePasswordStrength enforces all five create-account password constraints', () => {
  const weak = evaluatePasswordStrength('abc');
  assert.equal(weak.meetsConstraints, false);
  assert.equal(weak.score, 1);

  const missingSymbol = evaluatePasswordStrength('FlowGuard2026');
  assert.equal(missingSymbol.meetsConstraints, false);
  assert.equal(missingSymbol.score, 4);
  assert.ok(missingSymbol.hint.includes('symbol'));

  const strong = evaluatePasswordStrength('FlowGuard!2026');
  assert.equal(strong.meetsConstraints, true);
  assert.equal(strong.score, 5);
  assert.equal(strong.isStrong, true);

  const tooLong = evaluatePasswordStrength(`A1!${'a'.repeat(70)}`);
  assert.equal(tooLong.meetsConstraints, false);
});

test('buildProviderServiceCards always returns all 6 SePay families with honest defaults before probe', () => {
  const sandboxCards = buildProviderServiceCards([], [], 'SANDBOX');
  assert.deepEqual(
    sandboxCards.map((c) => c.family),
    ['BANKING_V2', 'PAYMENT_GATEWAY', 'BANK_HUB', 'EINVOICE', 'OAUTH2', 'SPEAKER'],
  );

  const banking = sandboxCards.find((c) => c.family === 'BANKING_V2')!;
  const payout = banking.capabilities.find((cap) => cap.capability === 'GENERAL_PAYOUT')!;
  assert.equal(payout.availability, 'BLOCKED');

  const liveCards = buildProviderServiceCards([], [], 'LIVE');
  const liveHub = liveCards.find((c) => c.family === 'BANK_HUB')!;
  const sim = liveHub.capabilities.find((cap) => cap.capability === 'HUB_SANDBOX_SIMULATE')!;
  assert.equal(sim.availability, 'BLOCKED');

  const oauth = liveCards.find((c) => c.family === 'OAUTH2')!;
  const speaker = liveCards.find((c) => c.family === 'SPEAKER')!;
  assert.equal(oauth.connectionStatus, 'UNAVAILABLE');
  assert.equal(speaker.connectionStatus, 'UNAVAILABLE');
});
