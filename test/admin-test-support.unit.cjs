const test = require('node:test');
const assert = require('node:assert/strict');

const { AdminRoleGuard } = require('../dist/admin/admin-role.guard');
const { AdminService } = require('../dist/admin/admin.service');
const { TestSupportGuard } = require('../dist/test-support/test-support.guard');

function makeExecutionContext(user, headers = {}) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user, headers }),
    }),
  };
}

function makeConfigService(values) {
  return {
    get: (key, defaultValue) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : defaultValue,
  };
}

test('AdminRoleGuard blocks non-ADMIN users with 403 ADMIN_REQUIRED', () => {
  const guard = new AdminRoleGuard();

  assert.throws(
    () => guard.canActivate(makeExecutionContext({ id: 'u1', role: 'USER' })),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'ADMIN_REQUIRED',
  );

  assert.equal(
    guard.canActivate(makeExecutionContext({ id: 'a1', role: 'ADMIN' })),
    true,
  );
});

test('AdminService enforces segregation of duties on wallet status mutation', async () => {
  const prisma = {
    wallet: {
      findUnique: async ({ where }) => {
        if (where.id === 'w-self') {
          return { id: 'w-self', status: 'ACTIVE', user: { id: 'admin-1', role: 'ADMIN' } };
        }
        if (where.id === 'w-other-admin') {
          return { id: 'w-other-admin', status: 'ACTIVE', user: { id: 'admin-2', role: 'ADMIN' } };
        }
        return null;
      },
    },
  };

  const service = new AdminService(prisma);

  await assert.rejects(
    () => service.updateWalletStatus('admin-1', 'w-self', { status: 'FROZEN', reason: 'self test' }),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'ADMIN_SELF_ACTION_FORBIDDEN',
  );

  await assert.rejects(
    () => service.updateWalletStatus('admin-1', 'w-other-admin', { status: 'FROZEN', reason: 'admin test' }),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'ADMIN_TARGET_FORBIDDEN',
  );
});

test('AdminService.createWalletAdjustment handles atomic credit, insufficient debit, and idempotent replay', async () => {
  let walletBalance = 100000n;
  let storedTx = null;
  let auditLogged = null;

  const prisma = {
    walletTransaction: {
      findUnique: async ({ where }) =>
        storedTx && storedTx.idempotencyKey === where.idempotencyKey ? storedTx : null,
    },
    $transaction: async (fn) => {
      const tx = {
        $queryRaw: async () => [{ id: 'w-user', userId: 'user-1', balance: walletBalance }],
        user: {
          findUnique: async () => ({ id: 'user-1', role: 'USER' }),
        },
        wallet: {
          update: async ({ data }) => {
            walletBalance = data.balance;
            return { id: 'w-user', balance: walletBalance };
          },
        },
        walletTransaction: {
          create: async ({ data }) => {
            storedTx = { id: 'tx-1', ...data };
            return storedTx;
          },
        },
        adminAuditLog: {
          create: async ({ data }) => {
            auditLogged = data;
            return data;
          },
        },
      };
      return fn(tx);
    },
  };

  const service = new AdminService(prisma);

  const created = await service.createWalletAdjustment('admin-1', 'w-user', {
    type: 'REFUND',
    direction: 'CREDIT',
    amount: '50000',
    referenceType: 'SUPPORT_TICKET',
    referenceId: 'TICKET-1',
    reason: 'Manual refund for duplicate charge',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
  });

  assert.equal(created.idempotentReplay, false);
  assert.equal(walletBalance, 150000n);
  assert.equal(auditLogged.action, 'MANUAL_REFUND');

  const replay = await service.createWalletAdjustment('admin-1', 'w-user', {
    type: 'REFUND',
    direction: 'CREDIT',
    amount: '50000',
    referenceType: 'SUPPORT_TICKET',
    referenceId: 'TICKET-1',
    reason: 'Manual refund for duplicate charge',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
  });
  assert.equal(replay.idempotentReplay, true);

  await assert.rejects(
    () =>
      service.createWalletAdjustment('admin-1', 'w-user', {
        type: 'REFUND',
        direction: 'CREDIT',
        amount: '60000',
        referenceType: 'SUPPORT_TICKET',
        referenceId: 'TICKET-1',
        reason: 'Tampered replay',
        idempotencyKey: '11111111-1111-4111-8111-111111111111',
      }),
    (err) => err.getStatus() === 409 && err.getResponse().code === 'IDEMPOTENCY_KEY_CONFLICT',
  );

  await assert.rejects(
    () =>
      service.createWalletAdjustment('admin-1', 'w-user', {
        type: 'ADJUSTMENT',
        direction: 'DEBIT',
        amount: '999999',
        referenceType: 'CORRECTION',
        referenceId: 'CORR-1',
        reason: 'Overdraw test',
        idempotencyKey: '22222222-2222-4222-8222-222222222222',
      }),
    (err) => err.getStatus() === 422 && err.getResponse().code === 'INSUFFICIENT_BALANCE',
  );
});

test('TestSupportGuard enforces APP_ENV, ENABLE_TEST_SUPPORT, and X-Test-Support-Key', () => {
  const prodGuard = new TestSupportGuard(
    makeConfigService({
      APP_ENV: 'production',
      ENABLE_TEST_SUPPORT: 'true',
      TEST_SUPPORT_KEY: 'secret-key',
    }),
  );
  assert.throws(
    () => prodGuard.canActivate(makeExecutionContext(null, { 'x-test-support-key': 'secret-key' })),
    (err) => err.getStatus() === 404,
  );

  const disabledGuard = new TestSupportGuard(
    makeConfigService({
      APP_ENV: 'staging',
      ENABLE_TEST_SUPPORT: 'false',
      TEST_SUPPORT_KEY: 'secret-key',
    }),
  );
  assert.throws(
    () => disabledGuard.canActivate(makeExecutionContext(null, { 'x-test-support-key': 'secret-key' })),
    (err) => err.getStatus() === 404,
  );

  const stagingGuard = new TestSupportGuard(
    makeConfigService({
      APP_ENV: 'staging',
      ENABLE_TEST_SUPPORT: 'true',
      TEST_SUPPORT_KEY: 'secret-key',
    }),
  );
  assert.throws(
    () => stagingGuard.canActivate(makeExecutionContext(null, { 'x-test-support-key': 'wrong-key' })),
    (err) => err.getStatus() === 401 && err.getResponse().code === 'INVALID_TEST_SUPPORT_KEY',
  );
  assert.equal(
    stagingGuard.canActivate(makeExecutionContext(null, { 'x-test-support-key': 'secret-key' })),
    true,
  );
});
