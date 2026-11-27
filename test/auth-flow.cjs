require('reflect-metadata');

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5433/finguard?schema=public';
process.env.JWT_SECRET ??= 'integration-test-secret-with-at-least-32-characters';
process.env.JWT_EXPIRES_IN ??= '1h';

const { ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { PrismaClient } = require('@prisma/client');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');

async function main() {
  const prisma = new PrismaClient();
  const email = `auth-test-${Date.now()}@example.com`;
  const password = 'FinGuard@2026';
  const app = await NestFactory.create(AppModule, { logger: false });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  try {
    const registration = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, fullName: 'Auth Test User' })
      .expect(201);

    if (!registration.body.accessToken || registration.body.user.email !== email) {
      throw new Error('Registration did not return the expected session');
    }
    if ('passwordHash' in registration.body.user) {
      throw new Error('Registration exposed passwordHash');
    }

    const databaseUser = await prisma.user.findUnique({
      where: { email },
      include: { wallet: true },
    });
    if (!databaseUser?.wallet || databaseUser.wallet.currency !== 'VND') {
      throw new Error('Registration did not create a VND wallet');
    }
    if (databaseUser.passwordHash === password) {
      throw new Error('Password was stored without hashing');
    }

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, fullName: 'Duplicate User' })
      .expect(409);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'WrongPassword@2026' })
      .expect(401);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);

    const profile = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);

    if (profile.body.user.wallet.id !== databaseUser.wallet.id) {
      throw new Error('Protected profile returned the wrong wallet');
    }
    if ('passwordHash' in profile.body.user) {
      throw new Error('Protected profile exposed passwordHash');
    }

    await request(app.getHttpServer()).get('/auth/me').expect(401);

    process.stdout.write(
      'Auth integration passed: register -> wallet -> login -> protected profile\n',
    );
  } finally {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
    await app.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
