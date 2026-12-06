import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

export const authRouter = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(72),
  whatsapp: z.string().trim().regex(/^\+?[0-9]{8,15}$/)
});

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

function sessionUser(user) {
  return { id: user.id, fullName: user.fullName, email: user.email, role: user.role, accountStatus: user.accountStatus };
}

authRouter.post('/register', loginLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid registration details', issues: parsed.error.flatten() });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        whatsapp: parsed.data.whatsapp,
        passwordHash,
        role: 'STUDENT'
      }
    });
    req.session.user = sessionUser(user);
    res.status(201).json({ user: req.session.user });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Email already registered' });
    throw error;
  }
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid login details' });
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: 'Invalid email or password' });
  if (user.role !== 'STUDENT') return res.status(403).json({ error: 'Use the administrator login' });
  if (user.accountStatus === 'SUSPENDED') return res.status(403).json({ error: 'Account suspended' });
  req.session.user = sessionUser(user);
  res.json({ user: req.session.user });
});

authRouter.post('/admin/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid login details' });
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || user.role !== 'ADMIN' || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: 'Invalid administrator credentials' });
  if (user.accountStatus === 'SUSPENDED') return res.status(403).json({ error: 'Account suspended' });
  req.session.user = sessionUser(user);
  res.json({ user: req.session.user });
});

authRouter.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('campus_cart_sid', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    });
    res.json({ success: true });
  });
});
authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.session.user }));
