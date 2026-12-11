require('reflect-metadata');

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ConfigService } = require('@nestjs/config');

const { WalletService } = require('../dist/wallet/wallet.service.js');
const { SepayService } = require('../dist/sepay/sepay.service.js');
const { PaymentsService } = require('../dist/payments/payments.service.js');
const { TransfersService } = require('../dist/transfers/transfers.service.js');

function createConfigService(overrides = {}) {
  return new ConfigService({
    WALLET_TOPUP_MIN: '10000',
    WALLET_TOPUP_MAX: '50000000',
    WALLET_TRANSFER_MIN: '1000',
    WALLET_TRANSFER_MAX_PER_TX: '20000000',
    WALLET_TRANSFER_DAILY_LIMIT: '100000000',
    SEPAY_WEBHOOK_SECRET: 'test-webhook-secret-123456',
    SEPAY_BANK_NAME: 'MB Bank',
    SEPAY_BANK_CODE: 'MB',
    SEPAY_ACCOUNT_NUMBER: '0123456789',
    SEPAY_ACCOUNT_NAME: 'FINGUARD JSC',
    ...overrides,
  });
}

test('WalletService.getWalletSummary returns balance as string, env limits, and daily remaining', async () => {
  const wallet = {
    id: 'w-1',
    userId: 'u-1',
    balance: 1500000n,
    currency: 'VND',
    status: 'ACTIVE',
    createdAt: new Date('2026-11-30T00:00:00.000Z'),
  };

  const prisma = {
    wallet: { findUnique: async () => wallet },
    payment: {
      updateMany: async () => ({ count: 0 }),
      findFirst: async () => null,
    },
    walletTransaction: {
      aggregate: async () => ({ _sum: { amount: 250000n } }),
    },
  };

  const service = new WalletService(prisma, createConfigService());
  const summary = await service.getWalletSummary('u-1');

  assert.equal(summary.wallet.balance, '1500000');
  assert.equal(summary.wallet.currency, 'VND');
  assert.equal(summary.wallet.status, 'ACTIVE');
  assert.equal(summary.limits.topUpMin, '10000');
  assert.equal(summary.limits.transferDailyUsed, '250000');
  assert.equal(summary.limits.transferDailyRemaining, '99750000');
  assert.equal(summary.activePendingPayment, null);
});

test('WalletService.getTransactions formats positive amount, direction, and counterparty', async () => {
  const prisma = {
    wallet: {
      findUnique: async () => ({ id: 'w-1', userId: 'u-1', currency: 'VND' }),
    },
    walletTransaction: {
      findMany: async () => [
        {
          id: 'tx-1',
          walletId: 'w-1',
          type: 'TRANSFER_OUT',
          amount: 200000n,
          balanceBefore: 500000n,
          balanceAfter: 300000n,
          referenceType: 'TRANSFER',
          referenceId: 'tr-1',
          description: 'Coffee',
          createdAt: new Date('2026-11-30T01:00:00.000Z'),
        },
        {
          id: 'tx-2',
          walletId: 'w-1',
          type: 'TOP_UP',
          amount: 500000n,
          balanceBefore: 0n,
          balanceAfter: 500000n,
          referenceType: 'PAYMENT',
          referenceId: 'pay-1',
          description: 'SePay top-up',
          createdAt: new Date('2026-11-30T00:30:00.000Z'),
        },
      ],
      count: async () => 2,
    },
    transfer: {
      findMany: async () => [
        {
          id: 'tr-1',
          senderWalletId: 'w-1',
          receiverWalletId: 'w-2',
          senderWallet: { id: 'w-1', user: { fullName: 'Alice', email: 'alice@example.com' } },
          receiverWallet: { id: 'w-2', user: { fullName: 'Bob', email: 'bob@example.com' } },
        },
      ],
    },
  };

  const service = new WalletService(prisma, createConfigService());
  const result = await service.getTransactions('u-1', { page: 1, limit: 20 });

  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].direction, 'DEBIT');
  assert.equal(result.items[0].amount, '200000');
  assert.deepEqual(result.items[0].counterparty, {
    walletId: 'w-2',
    fullName: 'Bob',
    email: 'bob@example.com',
  });
  assert.equal(result.items[1].direction, 'CREDIT');
  assert.equal(result.items[1].counterparty, null);
  assert.equal(result.pagination.total, 2);
});

test('WalletService.getTransactionById throws 404 when transaction is not owned by caller (IDOR protection)', async () => {
  const prisma = {
    wallet: {
      findUnique: async () => ({ id: 'w-1', userId: 'u-1', currency: 'VND' }),
    },
    walletTransaction: {
      findFirst: async () => null,
    },
  };

  const service = new WalletService(prisma, createConfigService());
  await assert.rejects(
    () => service.getTransactionById('u-1', 'tx-other'),
    (err) => err.getStatus() === 404 && err.getResponse().code === 'RESOURCE_NOT_FOUND',
  );
});

test('SepayService.verifyWebhookAuth validates HMAC-SHA256 rawBody and Apikey header in constant time', () => {
  const sepay = new SepayService(createConfigService());
  const rawBody = Buffer.from(JSON.stringify({ id: 'evt-1', transferAmount: 50000 }));
  const sig = crypto
    .createHmac('sha256', 'test-webhook-secret-123456')
    .update(rawBody)
    .digest('hex');

  assert.equal(sepay.verifyWebhookAuth({ 'x-sepay-signature': sig }, rawBody), true);
  assert.equal(sepay.verifyWebhookAuth({ 'x-sepay-signature': `sha256=${sig}` }, rawBody), true);
  assert.equal(
    sepay.verifyWebhookAuth({ authorization: 'Apikey test-webhook-secret-123456' }, rawBody),
    true,
  );
  assert.equal(sepay.verifyWebhookAuth({ 'x-sepay-signature': '0'.repeat(64) }, rawBody), false);
  assert.equal(sepay.verifyWebhookAuth({}, rawBody), false);
});

test('PaymentsService.createTopUp handles idempotent replay and idempotency key conflicts', async () => {
  const existingPayment = {
    id: 'pay-1',
    userId: 'u-1',
    walletId: 'w-1',
    orderCode: 'FG20261130AABBCC',
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
    amount: 500000n,
    currency: 'VND',
    status: 'PENDING',
    provider: 'SEPAY',
    providerOrderId: 'sp_FG20261130AABBCC',
    vaNumber: 'VQRFG20261130AABBCC',
    qrCodeUrl: 'https://qr.sepay.vn/img?...',
    expiresAt: new Date('2026-11-30T03:30:00.000Z'),
    paidAt: null,
    createdAt: new Date('2026-11-30T03:15:00.000Z'),
  };

  const prisma = {
    payment: {
      findUnique: async () => existingPayment,
    },
  };

  const config = createConfigService();
  const service = new PaymentsService(prisma, config, new SepayService(config));

  const replay = await service.createTopUp('u-1', {
    amount: '500000',
    idempotencyKey: existingPayment.idempotencyKey,
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.payment.id, 'pay-1');

  await assert.rejects(
    () =>
      service.createTopUp('u-1', {
        amount: '600000',
        idempotencyKey: existingPayment.idempotencyKey,
      }),
    (err) => err.getStatus() === 409 && err.getResponse().code === 'IDEMPOTENCY_KEY_CONFLICT',
  );
});

test('PaymentsService.handleSepayWebhook deduplicates ProcessedWebhook and atomically credits wallet once', async () => {
  const processedEvents = new Set();
  const state = {
    paymentStatus: 'PENDING',
    walletBalance: 100000n,
    transactions: [],
  };

  const txMock = {
    processedWebhook: {
      findUnique: async ({ where }) =>
        processedEvents.has(where.provider_providerEventId.providerEventId)
          ? { id: 'pw-1' }
          : null,
      create: async ({ data }) => {
        processedEvents.add(data.providerEventId);
        return { id: 'pw-1', ...data };
      },
    },
    $queryRaw: async (strings) => {
      const sql = strings.join('');
      if (sql.includes('FROM "Payment"')) {
        return [
          {
            id: 'pay-1',
            walletId: 'w-1',
            orderCode: 'FG20261130AABBCC',
            amount: 250000n,
            status: state.paymentStatus,
          },
        ];
      }
      if (sql.includes('FROM "Wallet"')) {
        return [{ id: 'w-1', balance: state.walletBalance }];
      }
      return [];
    },
    payment: {
      update: async ({ data }) => {
        state.paymentStatus = data.status;
        return { id: 'pay-1', status: data.status };
      },
    },
    wallet: {
      update: async ({ data }) => {
        state.walletBalance = data.balance;
        return { id: 'w-1', balance: data.balance };
      },
    },
    walletTransaction: {
      create: async ({ data }) => {
        state.transactions.push(data);
        return { id: 'tx-1', ...data };
      },
    },
  };

  const prisma = {
    $transaction: async (fn) => fn(txMock),
  };

  const config = createConfigService();
  const service = new PaymentsService(prisma, config, new SepayService(config));

  const payload = {
    id: 'sepay-evt-999',
    orderCode: 'FG20261130AABBCC',
    transferAmount: 250000,
    transferType: 'in',
  };
  const rawBody = Buffer.from(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', 'test-webhook-secret-123456')
    .update(rawBody)
    .digest('hex');

  const first = await service.handleSepayWebhook(
    { 'x-sepay-signature': sig },
    rawBody,
    payload,
  );
  assert.equal(first.status, 'processed');
  assert.equal(state.paymentStatus, 'PAID');
  assert.equal(state.walletBalance, 350000n);
  assert.equal(state.transactions.length, 1);
  assert.equal(state.transactions[0].type, 'TOP_UP');
  assert.equal(state.transactions[0].balanceBefore, 100000n);
  assert.equal(state.transactions[0].balanceAfter, 350000n);

  const duplicate = await service.handleSepayWebhook(
    { 'x-sepay-signature': sig },
    rawBody,
    payload,
  );
  assert.equal(duplicate.status, 'duplicate_ignored');
  assert.equal(state.walletBalance, 350000n);
  assert.equal(state.transactions.length, 1);
});

test('TransfersService.recipientLookup blocks self-transfer and frozen recipients', async () => {
  const prisma = {
    wallet: {
      findUnique: async ({ where }) => {
        if (where.userId === 'u-1') return { id: 'w-1' };
        if (where.id === 'w-1') {
          return {
            id: 'w-1',
            status: 'ACTIVE',
            user: { id: 'u-1', email: 'a@example.com', fullName: 'A', status: 'ACTIVE' },
          };
        }
        if (where.id === 'w-2') {
          return {
            id: 'w-2',
            status: 'FROZEN',
            user: { id: 'u-2', email: 'b@example.com', fullName: 'B', status: 'ACTIVE' },
          };
        }
        return null;
      },
      findFirst: async () => ({
        id: 'w-3',
        status: 'ACTIVE',
        user: { id: 'u-3', email: 'c@example.com', fullName: 'C', status: 'ACTIVE' },
      }),
    },
  };

  const service = new TransfersService(prisma, createConfigService());

  await assert.rejects(
    () => service.recipientLookup('u-1', { walletId: 'w-1' }),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'SELF_TRANSFER_NOT_ALLOWED',
  );

  await assert.rejects(
    () => service.recipientLookup('u-1', { walletId: 'w-2' }),
    (err) => err.getStatus() === 422 && err.getResponse().code === 'RECIPIENT_UNAVAILABLE',
  );

  const ok = await service.recipientLookup('u-1', { email: 'c@example.com' });
  assert.equal(ok.recipient.walletId, 'w-3');
  assert.equal(ok.recipient.fullName, 'C');
});

test('TransfersService.createTransfer atomically debits sender, credits receiver, and writes both ledgers', async () => {
  const state = {
    senderBalance: 500000n,
    receiverBalance: 100000n,
    ledgerEntries: [],
  };

  const txMock = {
    $queryRaw: async () => [
      { id: 'w-1', userId: 'u-1', balance: state.senderBalance, currency: 'VND', status: 'ACTIVE' },
      { id: 'w-2', userId: 'u-2', balance: state.receiverBalance, currency: 'VND', status: 'ACTIVE' },
    ],
    user: {
      findUnique: async ({ where }) =>
        where.id === 'u-1'
          ? { id: 'u-1', status: 'ACTIVE' }
          : { id: 'u-2', fullName: 'Bob', email: 'bob@example.com', status: 'ACTIVE' },
    },
    walletTransaction: {
      aggregate: async () => ({ _sum: { amount: 0n } }),
      createMany: async ({ data }) => {
        state.ledgerEntries.push(...data);
        return { count: data.length };
      },
    },
    wallet: {
      update: async ({ where, data }) => {
        if (where.id === 'w-1') state.senderBalance = data.balance;
        if (where.id === 'w-2') state.receiverBalance = data.balance;
        return { id: where.id, balance: data.balance };
      },
    },
    transfer: {
      create: async ({ data }) => ({
        id: 'tr-1',
        ...data,
        createdAt: new Date('2026-12-01T12:00:00.000Z'),
      }),
    },
  };

  const prisma = {
    wallet: {
      findUnique: async () => ({
        id: 'w-1',
        balance: state.senderBalance,
        currency: 'VND',
        status: 'ACTIVE',
      }),
    },
    transfer: { findUnique: async () => null },
    $transaction: async (fn) => fn(txMock),
  };

  const service = new TransfersService(prisma, createConfigService());
  const res = await service.createTransfer('u-1', {
    receiverWalletId: 'w-2',
    amount: '150000',
    note: 'Lunch split',
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
  });

  assert.equal(res.idempotentReplay, false);
  assert.equal(res.transfer.status, 'COMPLETED');
  assert.equal(res.transfer.balanceAfter, '350000');
  assert.equal(state.senderBalance, 350000n);
  assert.equal(state.receiverBalance, 250000n);
  assert.equal(state.ledgerEntries.length, 2);
  assert.equal(state.ledgerEntries[0].type, 'TRANSFER_OUT');
  assert.equal(state.ledgerEntries[1].type, 'TRANSFER_IN');
});
