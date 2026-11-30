require('reflect-metadata');

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5433/finguard?schema=public';
process.env.JWT_SECRET ??= 'integration-test-secret-with-at-least-32-characters';
process.env.JWT_EXPIRES_IN ??= '1h';
process.env.SEPAY_WEBHOOK_SECRET ??= 'integration-test-sepay-webhook-secret';

const crypto = require('node:crypto');
const { ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { PrismaClient } = require('@prisma/client');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');

async function main() {
  const prisma = new PrismaClient();
  const suffix = Date.now();
  const emailA = `wallet-a-${suffix}@example.com`;
  const emailB = `wallet-b-${suffix}@example.com`;
  const password = 'FinGuard@2026';

  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  try {
    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: emailA, password, fullName: 'Wallet User A' })
      .expect(201);

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: emailB, password, fullName: 'Wallet User B' })
      .expect(201);

    const tokenA = regA.body.accessToken;
    const tokenB = regB.body.accessToken;

    const initialWallet = await request(app.getHttpServer())
      .get('/wallet')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    if (initialWallet.body.wallet.balance !== '0') {
      throw new Error('Expected initial wallet balance to be 0');
    }

    const idempotencyKey1 = crypto.randomUUID();
    const topUpRes = await request(app.getHttpServer())
      .post('/payments/top-up')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: '250000', idempotencyKey: idempotencyKey1 })
      .expect(201);

    const payment1 = topUpRes.body.payment;
    if (!payment1.orderCode || payment1.status !== 'PENDING') {
      throw new Error('Top-up did not return a PENDING payment with orderCode');
    }

    const replayRes = await request(app.getHttpServer())
      .post('/payments/top-up')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: '250000', idempotencyKey: idempotencyKey1 })
      .expect(200);

    if (replayRes.body.payment.id !== payment1.id || replayRes.body.idempotentReplay !== true) {
      throw new Error('Idempotent replay did not return original payment');
    }

    await request(app.getHttpServer())
      .post('/payments/top-up')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: '300000', idempotencyKey: idempotencyKey1 })
      .expect(409);

    // IDOR check: User B cannot view User A's payment
    await request(app.getHttpServer())
      .get(`/payments/${payment1.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Create and cancel a second top-up
    const topUpCancelRes = await request(app.getHttpServer())
      .post('/payments/top-up')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: '100000', idempotencyKey: crypto.randomUUID() })
      .expect(201);

    const cancelledRes = await request(app.getHttpServer())
      .post(`/payments/${topUpCancelRes.body.payment.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    if (cancelledRes.body.payment.status !== 'CANCELLED') {
      throw new Error('Cancel did not transition payment to CANCELLED');
    }

    // Webhook: reject invalid signature
    const webhookPayload = {
      id: `evt-${suffix}`,
      orderCode: payment1.orderCode,
      transferAmount: 250000,
      transferType: 'in',
    };
    const rawWebhook = JSON.stringify(webhookPayload);

    await request(app.getHttpServer())
      .post('/webhooks/sepay')
      .set('Content-Type', 'application/json')
      .set('x-sepay-signature', '0'.repeat(64))
      .send(rawWebhook)
      .expect(401);

    // Webhook: valid HMAC signature credits wallet once
    const validSig = crypto
      .createHmac('sha256', process.env.SEPAY_WEBHOOK_SECRET)
      .update(rawWebhook)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/webhooks/sepay')
      .set('Content-Type', 'application/json')
      .set('x-sepay-signature', validSig)
      .send(rawWebhook)
      .expect(200);

    // Duplicate webhook must be ignored without double crediting
    const dupRes = await request(app.getHttpServer())
      .post('/webhooks/sepay')
      .set('Content-Type', 'application/json')
      .set('x-sepay-signature', validSig)
      .send(rawWebhook)
      .expect(200);

    if (dupRes.body.status !== 'duplicate_ignored') {
      throw new Error('Duplicate webhook was not ignored');
    }

    // Cancel on already PAID payment -> 409 PAYMENT_ALREADY_PAID
    await request(app.getHttpServer())
      .post(`/payments/${payment1.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    const updatedWallet = await request(app.getHttpServer())
      .get('/wallet')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    if (updatedWallet.body.wallet.balance !== '250000') {
      throw new Error(`Expected balance 250000, got ${updatedWallet.body.wallet.balance}`);
    }

    const txList = await request(app.getHttpServer())
      .get('/wallet/transactions?type=TOP_UP')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    if (txList.body.items.length !== 1 || txList.body.items[0].amount !== '250000') {
      throw new Error('Expected 1 TOP_UP ledger transaction of 250000');
    }

    const txId = txList.body.items[0].id;
    await request(app.getHttpServer())
      .get(`/wallet/transactions/${txId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // IDOR check: User B cannot view User A's transaction
    await request(app.getHttpServer())
      .get(`/wallet/transactions/${txId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    process.stdout.write(
      'Wallet & SePay top-up integration passed: wallet -> top-up -> cancel -> webhook -> ledger -> IDOR checks\n',
    );
  } finally {
    await prisma.processedWebhook.deleteMany({ where: { providerEventId: `evt-${suffix}` } });
    await prisma.walletTransaction.deleteMany({
      where: { wallet: { user: { email: { in: [emailA, emailB] } } } },
    });
    await prisma.payment.deleteMany({
      where: { user: { email: { in: [emailA, emailB] } } },
    });
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await prisma.$disconnect();
    await app.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
