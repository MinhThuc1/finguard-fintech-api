const test = require('node:test');
const assert = require('node:assert/strict');

const { GatewayAdapter } = require('../dist/gateway/gateway.adapter');
const { GatewayService } = require('../dist/gateway/gateway.service');

function makeConfigService(values = {}) {
  return {
    get: (key, defaultValue) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : defaultValue,
  };
}

test('GatewayAdapter enforces single environment per process and blocks PG_CARD by default', () => {
  const adapter = new GatewayAdapter(
    makeConfigService({
      SEPAY_ENV: 'sandbox',
      SEPAY_PG_MERCHANT_ID: 'SP-TEST-123',
      SEPAY_PG_SECRET_KEY: 'spsk_test_secret_never_exposed',
    }),
  );

  assert.throws(
    () => adapter.getClient('LIVE'),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'ENVIRONMENT_MISMATCH',
  );

  assert.throws(
    () =>
      adapter.buildHostedCheckoutForm({
        environment: 'SANDBOX',
        rail: 'PG_CARD',
        invoiceNumber: 'FGPG202612110001',
        amountVnd: 150000n,
        description: 'Test card',
        checkoutToken: 'tok-1',
      }),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'PG_CARD_NOT_ENABLED',
  );
});

test('GatewayAdapter.buildHostedCheckoutForm signs fields via sepay-pg-node without leaking secret_key', () => {
  const adapter = new GatewayAdapter(
    makeConfigService({
      SEPAY_ENV: 'sandbox',
      SEPAY_PG_MERCHANT_ID: 'SP-TEST-123',
      SEPAY_PG_SECRET_KEY: 'spsk_test_secret_never_exposed',
      CORS_ORIGIN: 'http://localhost:5173',
    }),
  );

  const form = adapter.buildHostedCheckoutForm({
    environment: 'SANDBOX',
    rail: 'PG_BANK_TRANSFER',
    invoiceNumber: 'FGPG202612110002',
    amountVnd: 200000n,
    description: 'Order #2',
    checkoutToken: 'tok-2',
  });

  assert.equal(form.method, 'POST');
  assert.ok(form.action.includes('pay-sandbox.sepay.vn'));
  assert.equal(form.fields.order_invoice_number, 'FGPG202612110002');
  assert.equal(form.fields.order_amount, 200000);
  assert.ok(typeof form.fields.signature === 'string' && form.fields.signature.length > 10);
  assert.equal(JSON.stringify(form).includes('spsk_test_secret_never_exposed'), false);
});

test('GatewayService.handleGatewayIpn rejects invalid secret, deduplicates WebhookInbox, and confirms ORDER_PAID', async () => {
  const adapter = new GatewayAdapter(
    makeConfigService({
      SEPAY_ENV: 'sandbox',
      SEPAY_PG_MERCHANT_ID: 'SP-TEST-123',
      SEPAY_PG_SECRET_KEY: 'spsk_test_secret',
      SEPAY_PG_IPN_SECRET: 'ipn_secret_123',
    }),
  );

  const inboxEvents = new Set();
  let intent = {
    id: 'intent-1',
    invoiceNumber: 'FGPG202612110003',
    amountVnd: 150000n,
    status: 'AWAITING_CONFIRMATION',
    providerOrderId: null,
  };

  const prisma = {
    $transaction: async (fn) => {
      const tx = {
        webhookInbox: {
          findUnique: async ({ where }) =>
            inboxEvents.has(where.connectionId_eventKey.eventKey)
              ? { id: 'inbox-1' }
              : null,
          create: async ({ data }) => {
            inboxEvents.add(data.eventKey);
            return { id: 'inbox-1', ...data };
          },
          update: async () => ({}),
        },
        gatewayPaymentIntent: {
          findFirst: async ({ where }) =>
            where.invoiceNumber === intent.invoiceNumber ? intent : null,
          update: async ({ data }) => {
            intent = { ...intent, ...data };
            return intent;
          },
        },
      };
      return fn(tx);
    },
  };

  const service = new GatewayService(prisma, adapter);

  await assert.rejects(
    () =>
      service.handleGatewayIpn(
        'sandbox-default',
        { 'x-secret-key': 'wrong-secret' },
        undefined,
        { notification_type: 'ORDER_PAID' },
      ),
    (err) => err.getStatus() === 401 && err.getResponse().code === 'INVALID_IPN_SECRET',
  );

  const payload = {
    notification_type: 'ORDER_PAID',
    order: {
      id: 'pg-ord-999',
      order_invoice_number: 'FGPG202612110003',
      order_amount: 150000,
    },
    transaction: {
      id: 'pg-tx-001',
    },
  };

  const first = await service.handleGatewayIpn(
    'sandbox-default',
    { 'x-secret-key': 'ipn_secret_123' },
    Buffer.from(JSON.stringify(payload)),
    payload,
  );
  assert.equal(first.status, 'processed');
  assert.equal(intent.status, 'CONFIRMED');
  assert.equal(intent.providerOrderId, 'pg-ord-999');

  const second = await service.handleGatewayIpn(
    'sandbox-default',
    { 'x-secret-key': 'ipn_secret_123' },
    Buffer.from(JSON.stringify(payload)),
    payload,
  );
  assert.equal(second.status, 'duplicate_ignored');
});
