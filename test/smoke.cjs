require('reflect-metadata');

const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const request = require('supertest');
const { AppController } = require('../dist/app.controller.js');

class TestAppModule {}
Module({ controllers: [AppController] })(TestAppModule);

async function main() {
  const app = await NestFactory.create(TestAppModule, { logger: false });
  await app.init();

  const response = await request(app.getHttpServer()).get('/health').expect(200);

  if (response.body.status !== 'ok') {
    throw new Error(`Unexpected health status: ${response.body.status}`);
  }

  if (response.body.service !== 'finguard-fintech-api') {
    throw new Error(`Unexpected service name: ${response.body.service}`);
  }

  await app.close();
  process.stdout.write('Smoke test passed: GET /health -> 200\n');
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
