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
  const accounts = new Map();
  const operations = [];
  const evidences = new Map();
  const settings = new Map();
  const audits = [];

  return {
    connections,
    capabilities,
    accounts,
    operations,
    evidences,
    settings,
    audits,
    providerConnection: {
      findFirst: async ({ where }) => {
        for (const c of connections.values()) {
          if (
            c.id === where.id &&
            c.workspaceId === where.workspaceId &&
            c.environment === where.environment
          ) {
            return c;
          }
        }
        return null;
      },
      update: async ({ where, data }) => {
        for (const [k, c] of connections.entries()) {
          if (c.id === where.id) {
            const updated = { ...c, ...data };
            connections.set(k, updated);
            return updated;
          }
        }
        return null;
      },
    },
    providerOperation: {
      create: async ({ data }) => {
        const op = { id: `op-${operations.length + 1}`, ...data };
        operations.push(op);
        return op;
      },
      update: async ({ where, data }) => {
        const op = operations.find((o) => o.id === where.id);
        if (op) Object.assign(op, data);
        return op;
      },
    },
    providerAccount: {
      upsert: async ({ where, update, create }) => {
        const k = JSON.stringify(where.connectionId_vendorAccountId);
        const existing = accounts.get(k);
        const rec = existing ? { ...existing, ...update } : { id: `acc-${accounts.size + 1}`, ...create };
        accounts.set(k, rec);
        return rec;
      },
    },
    evidenceObject: {
      upsert: async ({ where, update, create }) => {
        const existing = evidences.get(where.objectKey);
        const rec = existing ? { ...existing, ...update } : { id: `ev-${evidences.size + 1}`, ...create };
        evidences.set(where.objectKey, rec);
        return rec;
      },
    },
    providerCapability: {
      upsert: async ({ where, update, create }) => {
        const k = JSON.stringify(where.connectionId_capability_accountScopeKey);
        const existing = capabilities.get(k);
        const rec = existing ? { ...existing, ...update } : { id: `cap-${capabilities.size + 1}`, ...create };
        capabilities.set(k, rec);
        return rec;
      },
      findFirst: async ({ where }) => {
        const now = new Date();
        for (const cap of capabilities.values()) {
          const notExpired = !cap.expiresAt || cap.expiresAt > now;
          if (
            cap.workspaceId === where.workspaceId &&
            cap.environment === where.environment &&
            (!where.capability || cap.capability === where.capability) &&
            cap.availability === where.availability &&
            notExpired
          ) {
            return cap;
          }
        }
        return null;
      },
    },
    workspaceSettings: {
      findUnique: async ({ where }) =>
        settings.get(JSON.stringify(where.workspaceId_environment)) ?? null,
    },
    $transaction: async (fn) => fn(this),
  };
}

test('CFG-05: verifyConnection rejects LIVE pointing to sandbox host', async () => {
  const prisma = makePrismaMock();
  prisma.connections.set('c1', {
    id: 'conn-1',
    workspaceId: 'ws-1',
    environment: 'LIVE',
    family: 'BANKING_V2',
    credentialRef: 'ENV:SEPAY_API_TOKEN',
    vendorMerchantId: null,
    status: 'PENDING',
  });

  const service = new ProviderCapabilitiesService(
    prisma,
    makeConfigService({
      SEPAY_ENV: 'live',
      SEPAY_BASE_URL: 'https://userapi-sandbox.sepay.vn/v2',
    }),
  );

  await assert.rejects(
    () => service.verifyConnection('ws-1', 'live', 'conn-1', 'owner@test.local'),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'ENVIRONMENT_HOST_MISMATCH',
  );
});

test('CFG-05: never enables ORDER_VA from read probe, requires /transactions for BANK_TRANSACTION_READ, and checks active webhook', async () => {
  const prisma = makePrismaMock();
  prisma.connections.set('c1', {
    id: 'conn-1',
    workspaceId: 'ws-1',
    environment: 'SANDBOX',
    family: 'BANKING_V2',
    credentialRef: 'ENV:SEPAY_API_TOKEN',
    vendorMerchantId: '4825c3ac-f2e4-11f1-8895-0afffe87053b',
    status: 'PENDING',
  });

  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/bank-accounts')) {
      return {
        ok: true,
        status: 200,
        headers: new Map(),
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
    if (u.includes('/transactions')) {
      return {
        ok: false,
        status: 403,
        headers: new Map(),
        text: async () => JSON.stringify({ message: 'scope missing' }),
      };
    }
    if (u.endsWith('/webhooks')) {
      return {
        ok: true,
        status: 200,
        headers: new Map(),
        text: async () => JSON.stringify({ data: [{ id: 'wh-1', active: false }] }),
      };
    }
    return { ok: false, status: 404, headers: new Map(), text: async () => '' };
  };

  try {
    const service = new ProviderCapabilitiesService(
      prisma,
      makeConfigService({
        SEPAY_ENV: 'sandbox',
        SEPAY_BASE_URL: 'https://userapi-sandbox.sepay.vn/v2',
        SEPAY_PAYMENT_MODE: 'order_va',
        SEPAY_API_TOKEN: 'secret-token-never-leaked',
        SEPAY_WEBHOOK_SECRET: 'secret-webhook-never-leaked',
        SEPAY_BANK_CODE: 'VCB',
        SEPAY_TERMINAL_ID: 'SBVCBTIDJEKDOZW7',
      }),
    );

    const res = await service.verifyConnection('ws-1', 'sandbox', 'conn-1', 'owner@test.local');
    const byCap = new Map(res.data.capabilities.map((c) => [c.capability, c]));

    assert.equal(byCap.get('BANK_ACCOUNT_READ').availability, 'ENABLED');
    assert.equal(byCap.get('BANK_TRANSACTION_READ').availability, 'UNVERIFIED');
    assert.equal(byCap.get('BANK_WEBHOOK').availability, 'UNVERIFIED');
    assert.equal(byCap.get('DIRECT_QR').availability, 'ENABLED');
    assert.equal(byCap.get('ORDER_VA').availability, 'UNVERIFIED');
    assert.equal(byCap.get('GENERAL_PAYOUT').availability, 'BLOCKED');

    assert.equal(prisma.accounts.size, 1);
    assert.ok(prisma.evidences.size >= 5);
    assert.equal(JSON.stringify(res).includes('secret-token-never-leaked'), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('CFG-02 & isCapabilityEnabled: blocks enabling LIVE without non-expired LIVE receipt', async () => {
  const prisma = makePrismaMock();
  prisma.settings.set(JSON.stringify({ workspaceId: 'ws-1', environment: 'LIVE' }), {
    id: 'set-1',
    workspaceId: 'ws-1',
    environment: 'LIVE',
    policyVersion: 1,
    liveEnabled: false,
  });

  const service = new ProviderCapabilitiesService(prisma, makeConfigService({}));

  await assert.rejects(
    () =>
      service.updateSettings('ws-1', 'live', 'owner-1', {
        expectedVersion: 1,
        liveEnabled: true,
      }),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'LIVE_CAPABILITY_RECEIPT_REQUIRED',
  );

  // Expired capability must return false
  prisma.capabilities.set('expired-cap', {
    workspaceId: 'ws-1',
    environment: 'LIVE',
    capability: 'PG_BANK_TRANSFER',
    availability: 'ENABLED',
    expiresAt: new Date(Date.now() - 1000),
  });
  assert.equal(
    await service.isCapabilityEnabled('PG_BANK_TRANSFER', 'LIVE', 'ws-1'),
    false,
  );

  // Valid future capability must return true
  prisma.capabilities.set('valid-cap', {
    workspaceId: 'ws-1',
    environment: 'LIVE',
    capability: 'PG_BANK_TRANSFER',
    availability: 'ENABLED',
    expiresAt: new Date(Date.now() + 60000),
  });
  assert.equal(
    await service.isCapabilityEnabled('PG_BANK_TRANSFER', 'LIVE', 'ws-1'),
    true,
  );
});
