import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { authRouter } from './routes/auth.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { sellerRouter } from './routes/seller.routes.js';
import { adminRouter } from './routes/admin.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: process.env.FRONTEND_URL?.split(',').map(v => v.trim()) ?? ['http://localhost:5173'], credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(session({
    name: 'campus_cart_sid',
    secret: process.env.SESSION_SECRET || 'development-only-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 }
  }));

  fs.mkdirSync(path.resolve('public-uploads'), { recursive: true });
  app.use('/uploads', express.static(path.resolve('public-uploads'), { dotfiles: 'deny' }));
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
