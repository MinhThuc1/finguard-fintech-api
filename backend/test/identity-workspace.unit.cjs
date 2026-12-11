const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  IdentityWorkspaceService,
} = require('../dist/identity-workspace/identity-workspace.service');
const {
  WorkspaceRoleGuard,
} = require('../dist/identity-workspace/workspace-role.guard');

function makeConfigService(values = {}) {
  return {
    get: (key, defaultValue) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : defaultValue,
  };
}

function makeJwtService() {
  return {
    signAsync: async (payload) => `jwt.${payload.sub}`,
  };
}

test('MF-01 AUTH-01 & AUTH-02: register creates PENDING user and single-use email verification activates once', async () => {
  let storedUser = null;
  let storedChallenge = null;

  const prisma = {
    user: {
      findUnique: async () => null,
    },
    $transaction: async (fn) => {
      const tx = {
        user: {
          create: async ({ data }) => {
            storedUser = { id: 'u-1', ...data };
            return storedUser;
          },
          update: async ({ data }) => {
            storedUser = { ...storedUser, ...data };
            return storedUser;
          },
        },
        identityChallenge: {
          create: async ({ data }) => {
            storedChallenge = { id: 'ch-1', consumedAt: null, attemptCount: 0, ...data };
            return storedChallenge;
          },
          findUnique: async ({ where }) =>
            storedChallenge && storedChallenge.tokenHash === where.tokenHash
              ? storedChallenge
              : null,
          updateMany: async ({ where, data }) => {
            if (storedChallenge && storedChallenge.id === where.id && storedChallenge.consumedAt === null) {
              storedChallenge.consumedAt = data.consumedAt;
              return { count: 1 };
            }
            return { count: 0 };
          },
        },
        identityOutbox: {
          create: async ({ data }) => data,
        },
      };
      return fn(tx);
    },
  };

  const service = new IdentityWorkspaceService(
    prisma,
    makeJwtService(),
    makeConfigService({ APP_ENV: 'development' }),
  );

  const reg = await service.register({
    email: 'owner@flowguard.local',
    password: 'Password!123',
    fullName: 'Owner Test',
  });

  assert.equal(reg.data.status, 'PENDING');
  assert.ok(reg.data.devVerificationToken);

  const verified = await service.verifyEmail({ token: reg.data.devVerificationToken });
  assert.equal(verified.data.user.status, 'ACTIVE');

  await assert.rejects(
    () => service.verifyEmail({ token: reg.data.devVerificationToken }),
    (err) => err.getStatus() === 400 && err.getResponse().code === 'INVALID_OR_EXPIRED_CHALLENGE',
  );
});

test('MF-01 AUTH-04: refresh token reuse revokes all active sessions', async () => {
  const rawToken = 'r'.repeat(64);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  let revokedAll = false;

  const prisma = {
    authSession: {
      findUnique: async ({ where }) =>
        where.refreshHash === tokenHash
          ? {
              id: 'sess-1',
              userId: 'u-1',
              revokedAt: new Date(Date.now() - 1000),
              expiresAt: new Date(Date.now() + 60000),
              user: { id: 'u-1', status: 'ACTIVE' },
            }
          : null,
      updateMany: async ({ where }) => {
        if (where.userId === 'u-1') revokedAll = true;
        return { count: 1 };
      },
    },
  };

  const service = new IdentityWorkspaceService(
    prisma,
    makeJwtService(),
    makeConfigService(),
  );

  await assert.rejects(
    () => service.refreshSession({ refreshToken: rawToken }),
    (err) => err.getStatus() === 401 && err.getResponse().code === 'REFRESH_TOKEN_REUSED',
  );
  assert.equal(revokedAll, true);
});

test('MF-01 AUTH-10: updateMember prevents removing or revoking the last active OWNER', async () => {
  const prisma = {
    $transaction: async (fn) => {
      const tx = {
        membership: {
          findFirst: async () => ({
            id: 'm-owner',
            workspaceId: 'w-1',
            userId: 'u-owner',
            status: 'ACTIVE',
            roles: ['OWNER'],
          }),
          count: async () => 0,
        },
      };
      return fn(tx);
    },
  };

  const service = new IdentityWorkspaceService(
    prisma,
    makeJwtService(),
    makeConfigService(),
  );

  await assert.rejects(
    () =>
      service.updateMember('w-1', 'u-owner', 'm-owner', {
        roles: ['FINANCE'],
      }),
    (err) => err.getStatus() === 409 && err.getResponse().code === 'LAST_OWNER_REQUIRED',
  );
});

test('WorkspaceRoleGuard enforces DB membership and role intersection', async () => {
  const reflector = {
    getAllAndOverride: () => ['OWNER'],
  };

  const prisma = {
    membership: {
      findUnique: async ({ where }) => {
        if (where.workspaceId_userId.userId === 'u-cashier') {
          return { id: 'm-2', status: 'ACTIVE', roles: ['CASHIER'] };
        }
        if (where.workspaceId_userId.userId === 'u-owner') {
          return { id: 'm-1', status: 'ACTIVE', roles: ['OWNER'] };
        }
        return null;
      },
    },
    auditEvent: {
      create: async ({ data }) => data,
    },
  };

  const guard = new WorkspaceRoleGuard(reflector, prisma);

  await assert.rejects(
    () =>
      guard.canActivate({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'u-outsider' }, params: { wid: 'w-1' } }),
        }),
      }),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'WORKSPACE_ACCESS_DENIED',
  );

  await assert.rejects(
    () =>
      guard.canActivate({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'u-cashier' }, params: { wid: 'w-1' } }),
        }),
      }),
    (err) => err.getStatus() === 403 && err.getResponse().code === 'WORKSPACE_ROLE_REQUIRED',
  );

  const allowed = await guard.canActivate({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user: { id: 'u-owner' }, params: { wid: 'w-1' } }),
    }),
  });
  assert.equal(allowed, true);
});

test('MF-01 email delivery: register dispatches verification email, marks outbox published, and verifyEmail ensures wallet', async () => {
  let storedUser = null;
  let storedChallenge = null;
  let outboxPublished = false;
  let walletUpsertedFor = null;
  let mailedPayload = null;

  const prisma = {
    user: {
      findUnique: async () => null,
    },
    identityOutbox: {
      update: async ({ data }) => {
        if (data.publishedAt instanceof Date) {
          outboxPublished = true;
        }
        return data;
      },
    },
    $transaction: async (fn) => {
      const tx = {
        user: {
          create: async ({ data }) => {
            storedUser = { id: 'u-mail-1', ...data };
            return storedUser;
          },
          update: async ({ data }) => {
            storedUser = { ...storedUser, ...data };
            return storedUser;
          },
        },
        identityChallenge: {
          create: async ({ data }) => {
            storedChallenge = { id: 'ch-mail-1', consumedAt: null, attemptCount: 0, ...data };
            return storedChallenge;
          },
          findUnique: async ({ where }) =>
            storedChallenge && storedChallenge.tokenHash === where.tokenHash
              ? storedChallenge
              : null,
          updateMany: async ({ where, data }) => {
            if (storedChallenge && storedChallenge.id === where.id && storedChallenge.consumedAt === null) {
              storedChallenge.consumedAt = data.consumedAt;
              return { count: 1 };
            }
            return { count: 0 };
          },
        },
        identityOutbox: {
          create: async ({ data }) => data,
        },
        wallet: {
          upsert: async ({ where }) => {
            walletUpsertedFor = where.userId;
            return { id: 'wal-1', userId: where.userId };
          },
        },
      };
      return fn(tx);
    },
  };

  const mailService = {
    sendVerificationEmail: async (params) => {
      mailedPayload = params;
      return { delivered: true, transport: 'smtp' };
    },
  };

  const service = new IdentityWorkspaceService(
    prisma,
    makeJwtService(),
    makeConfigService({ APP_ENV: 'production' }),
    mailService,
  );

  const reg = await service.register({
    email: 'realmail@flowguard.local',
    password: 'Password!123',
    fullName: 'Mail User',
  });

  assert.equal(reg.data.status, 'PENDING');
  assert.equal(reg.data.emailDelivery, 'smtp');
  assert.equal(reg.data.devVerificationToken, undefined);
  assert.equal(outboxPublished, true);
  assert.equal(mailedPayload.to, 'realmail@flowguard.local');
  assert.ok(mailedPayload.token);

  const verified = await service.verifyEmail({ token: mailedPayload.token });
  assert.equal(verified.data.user.status, 'ACTIVE');
  assert.equal(walletUpsertedFor, 'u-mail-1');
});
