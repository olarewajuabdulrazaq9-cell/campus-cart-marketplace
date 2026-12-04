import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import MySQLStoreFactory from 'express-mysql-session';
import helmet from 'helmet';
import cors from 'cors';
import { prisma } from './config/prisma.js';
import {
  getSafeUploadFilename,
  publicDir,
  resolveStoredUpload
} from './middleware/upload.js';
import { authRouter } from './routes/auth.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { sellerRouter } from './routes/seller.routes.js';
import { adminRouter } from './routes/admin.routes.js';

const MySQLStore = MySQLStoreFactory(session);

export function createLegacyReceiptGuard(database = prisma) {
  return (req, res, next) => {
    const filename = getSafeUploadFilename(req.path);
    if (!filename) return res.sendStatus(404);
    if (!resolveStoredUpload(publicDir, filename)) return res.sendStatus(404);

    Promise.all([
      database.listingImage.findFirst({
        where: { path: filename },
        select: { id: true }
      }),
      database.listingPrivateDetails.findFirst({
        where: { receiptPath: filename },
        select: { id: true }
      })
    ]).then(([image, receipt]) => {
      if (!image || receipt) return res.sendStatus(404);
      next();
    }, next);
  };
}

function createSessionStore() {
  const production = process.env.NODE_ENV === 'production';
  const storeType = process.env.SESSION_STORE || (production ? '' : 'memory');
  if (storeType === 'memory') {
    if (production) throw new Error('SESSION_STORE=mysql is required in production');
    return undefined;
  }
  if (storeType !== 'mysql') throw new Error('SESSION_STORE must be mysql in production');

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for MySQL session storage');
  const database = new URL(databaseUrl);
  const databaseName = decodeURIComponent(database.pathname.replace(/^\//, ''));
  if (database.protocol !== 'mysql:' || !database.hostname || !databaseName) {
    throw new Error('DATABASE_URL must be a valid MySQL connection URL');
  }

  return new MySQLStore({
    host: database.hostname,
    port: Number(database.port || 3306),
    user: decodeURIComponent(database.username),
    password: decodeURIComponent(database.password),
    database: databaseName,
    waitForConnections: true,
    connectionLimit: 1,
    maxIdle: 1,
    clearExpired: false,
    createDatabaseTable: true,
    expiration: 1000 * 60 * 60 * 24 * 7
  });
}

export function createApp() {
  const app = express();
  const production = process.env.NODE_ENV === 'production';
  const sessionSecret = process.env.SESSION_SECRET;
  if (production && !sessionSecret) throw new Error('SESSION_SECRET is required in production');

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: process.env.FRONTEND_URL?.split(',').map(v => v.trim()) ?? ['http://localhost:5173'], credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  const store = createSessionStore();
  app.locals.sessionStore = store;
  if (store) app.use((_req, _res, next) => store.onReady().then(() => next(), next));
  app.use(session({
    name: 'campus_cart_sid',
    secret: sessionSecret || 'development-only-secret-change-me',
    ...(store ? { store } : {}),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: production, sameSite: production ? 'none' : 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 }
  }));

  app.use('/uploads', createLegacyReceiptGuard());
  app.use('/uploads', express.static(publicDir, { dotfiles: 'deny' }));
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/seller', sellerRouter);
  app.use('/api/admin', adminRouter);

  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(error.status || 500).json({ error: error.code === 'P2025' ? 'Record not found' : 'Unable to complete the request' });
  });
  return app;
}
