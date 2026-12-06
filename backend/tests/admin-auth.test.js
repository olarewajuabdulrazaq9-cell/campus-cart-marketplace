import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';

const previous = {
  NODE_ENV: process.env.NODE_ENV,
  SESSION_STORE: process.env.SESSION_STORE,
  SESSION_SECRET: process.env.SESSION_SECRET
};

process.env.NODE_ENV = 'test';
process.env.SESSION_STORE = 'memory';
process.env.SESSION_SECRET = 'test-admin-session-secret';

const app = createApp();

after(async () => {
  await app.locals.sessionStore?.close();
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('administrator login creates a protected session and logout destroys it', async () => {
  const password = 'local-test-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const originalFindUnique = prisma.user.findUnique;
  const originalFindMany = prisma.user.findMany;

  prisma.user.findUnique = async ({ where }) => {
    if (where.email !== 'admin@example.test') return null;
    return {
      id: 'admin-test',
      fullName: 'Local Admin',
      email: 'admin@example.test',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      passwordHash
    };
  };
  prisma.user.findMany = async () => [];

  try {
    const agent = request.agent(app);
    const unauthenticated = await agent.get('/api/admin/users');
    assert.equal(unauthenticated.status, 401);

    const login = await agent.post('/api/auth/admin/login').send({
      email: 'admin@example.test',
      password
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.role, 'ADMIN');

    const protectedRoute = await agent.get('/api/admin/users');
    assert.equal(protectedRoute.status, 200);

    const me = await agent.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.role, 'ADMIN');

    const logout = await agent.post('/api/auth/logout').send({});
    assert.equal(logout.status, 200);

    const afterLogout = await agent.get('/api/admin/users');
    assert.equal(afterLogout.status, 401);
  } finally {
    prisma.user.findUnique = originalFindUnique;
    prisma.user.findMany = originalFindMany;
  }
});
