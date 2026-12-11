const test = require('node:test');
const assert = require('node:assert/strict');

const {
  ProviderCapabilitiesService,
} = require('../dist/provider-capabilities/provider-capabilities.service');

function makeConfigService(values) {
  return {
    get: (key, defaultValue) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : defaultValue,
  };
}

function makePrismaMock() {
  const connections = new Map();
  const capabilities = new Map();

  return {
    connections,
    capabilities,
    providerConnection: {
      upsert: async ({ where, update, create }) => {
        const k = JSON.stringify(where.workspaceId_environment_family_displayLabel);
        const existing = connections.get(k);
        const record = existing
          ? { ...existing, ...update }
          : { id: `conn-${connections.size + 1}`, ...create };
        connections.set(k, record);
        return record;
      },
      findMany: async () => Array.from(connections.values()),
    },
    providerCapability: {
      upsert: async ({ where, update, create }) => {
        const k = JSON.stringify(where.connectionId_capability_accountScopeKey);
        const existing = capabilities.get(k);
        const record = existing
          ? { ...existing, ...update }
          : { id: `cap-${capabilities.size + 1}`, ...create };
        capabilities.set(k, record);
        return record;
      },
      findMany: async () => Array.from(capabilities.values()),
      findFirst: async ({ where }) => {
        for (const cap of capabilities.values()) {
          if (
            cap.workspaceId === where.workspaceId &&
            cap.environment === where.environment &&
            cap.capability === where.capability &&
            cap.availability === where.availability
          ) {
            return cap;
          }
        }
        return null;
      },
    },
  };
}

test('ProviderCapabilitiesService blocks LIVE pointing to sandbox host', async () => {
  const prisma = makePrismaMock();
  const service = new ProviderCapabilitiesService(
    prisma,
    makeConfigService({
      SEPAY_ENV: 'live',
      SEPAY_BASE_URL: 'https://userapi-sandbox.sepay.vn/v2',
    }),
  );

  await assert.rejects(
    () => service.probeAndSyncCapabilities('owner@test.local'),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'ENVIRONMENT_HOST_MISMATCH',
  );
});

test('ProviderCapabilitiesService blocks ENVIRONMENT_MISMATCH when requested env differs', async () => {
  const prisma = makePrismaMock();
  const service = new ProviderCapabilitiesService(
    prisma,
    makeConfigService({
      SEPAY_ENV: 'sandbox',
      SEPAY_BASE_URL: 'https://userapi-sandbox.sepay.vn/v2',
    }),
  );

  await assert.rejects(
    () => service.probeAndSyncCapabilities('owner@test.local', 'LIVE'),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'ENVIRONMENT_MISMATCH',
  );
});

test('ProviderCapabilitiesService marks GENERAL_PAYOUT/OAUTH/SPEAKER BLOCKED and keeps ORDER_VA UNVERIFIED in static_qr', async () => {
  const prisma = makePrismaMock();
  const originalFetch = global.fetch;

  global.fetch = async (url) => {
    if (String(url).endsWith('/bank-accounts')) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            data: [
              {
                id: '4825c3ac-f2e4-11f1-8895-0afffe87053b',
                bank_short_name: 'Vietcombank',
                account_number: '0000000003',
                account_type: 'business_household',
              },
            ],
          }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ id: 'wh-1', active: true }] }),
    };
  };

  try {
    const service = new ProviderCapabilitiesService(
      prisma,
      makeConfigService({
        SEPAY_ENV: 'sandbox',
        SEPAY_BASE_URL: 'https://userapi-sandbox.sepay.vn/v2',
        SEPAY_PAYMENT_MODE: 'static_qr',
        SEPAY_API_TOKEN: 'secret-token-never-leaked',
        SEPAY_WEBHOOK_SECRET: 'secret-webhook-never-leaked',
        SEPAY_BANK_CODE: 'VCB',
        SEPAY_ACCOUNT_NUMBER: '0000000003',
      }),
    );

    const res = await service.probeAndSyncCapabilities('admin@finguard.test');
    assert.equal(res.environment, 'SANDBOX');

    const byCap = new Map(res.capabilities.map((c) => [c.capability, c]));
    assert.equal(byCap.get('BANK_ACCOUNT_READ').availability, 'ENABLED');
    assert.equal(byCap.get('ORDER_VA').availability, 'UNVERIFIED');
    assert.equal(byCap.get('GENERAL_PAYOUT').availability, 'BLOCKED');
    assert.equal(byCap.get('OAUTH_DELEGATION').availability, 'BLOCKED');
    assert.equal(byCap.get('SPEAKER_PAIR').availability, 'BLOCKED');
    assert.equal(byCap.get('BANK_ACCOUNT_READ').receipt.accountRef, '***0003');
    assert.equal(byCap.get('BANK_ACCOUNT_READ').receipt.accountType, 'HOUSEHOLD_BUSINESS');

    const serialized = JSON.stringify(res);
    assert.equal(serialized.includes('secret-token-never-leaked'), false);
    assert.equal(serialized.includes('secret-webhook-never-leaked'), false);
  } finally {
    global.fetch = originalFetch;
  }
});
