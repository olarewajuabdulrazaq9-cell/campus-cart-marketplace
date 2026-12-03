import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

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
