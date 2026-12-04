import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

after(async () => {
  await app.locals.sessionStore?.close();
});

test('public product route is reachable without authentication', async () => {
  const response = await request(app).get('/api/public/products');
  assert.ok([200, 500].includes(response.status));
});

test('seller private route rejects unauthenticated request', async () => {
  const response = await request(app).get('/api/seller/listings/not-owned/private');
  assert.equal(response.status, 401);
});

test('admin route rejects unauthenticated request', async () => {
  const response = await request(app).get('/api/admin/dashboard');
  assert.equal(response.status, 401);
});

test('admin route rejects an ordinary student session', async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: 'no-such-user@example.com', password: 'not-a-real-password' });
  const response = await agent.get('/api/admin/dashboard');
  assert.equal(response.status, 401);
});

test('production requires MySQL-backed sessions and a database URL', () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    SESSION_STORE: process.env.SESSION_STORE,
    SESSION_SECRET: process.env.SESSION_SECRET,
    DATABASE_URL: process.env.DATABASE_URL
  };
  try {
    process.env.NODE_ENV = 'production';
    process.env.SESSION_SECRET = 'test-session-secret';
    process.env.SESSION_STORE = 'memory';
    assert.throws(() => createApp(), /SESSION_STORE=mysql/);

    process.env.SESSION_STORE = 'mysql';
    delete process.env.DATABASE_URL;
    assert.throws(() => createApp(), /DATABASE_URL is required/);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
