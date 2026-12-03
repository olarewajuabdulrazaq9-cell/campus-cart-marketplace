import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAdmin } from '../middleware/auth.js';
import { listingUploads, privateDir } from '../middleware/upload.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get('/dashboard', async (_req, res) => {
  const [students, listings, pending, approved, reserved, sold, enquiries, sellers, recent, recentListings, recentEnquiries] = await Promise.all([
    prisma.user.count({ where: { role: 'STUDENT' } }),
    prisma.listing.count(),
    prisma.listing.count({ where: { status: 'PENDING_REVIEW' } }),
    prisma.listing.count({ where: { status: 'APPROVED' } }),
    prisma.listing.count({ where: { status: 'RESERVED' } }),
    prisma.listing.count({ where: { status: 'SOLD' } }),
    prisma.enquiryClick.count(),
    prisma.user.count({ where: { listings: { some: {} } } }),
    prisma.adminActivityLog.findMany({ take: 10, orderBy: { createdAt: 'desc' }, include: { admin: true } }),
    prisma.listing.findMany({ take: 8, orderBy: { createdAt: 'desc' }, include: { category: true, seller: true, privateDetails: true } }),
    prisma.enquiryClick.findMany({ take: 8, orderBy: { createdAt: 'desc' }, include: { listing: { include: { seller: true } } } })
  ]);
  res.json({ stats: { students, listings, pending, approved, reserved, sold, enquiries, sellers }, recent, recentListings, recentEnquiries });
});

adminRouter.get('/products', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const listings = await prisma.listing.findMany({
    where: { ...(status ? { status } : {}), ...(search ? { OR: [{ name: { contains: search } }, { description: { contains: search } }] } : {}) },
    include: { category: true, seller: true, images: true, privateDetails: true },
    orderBy: { createdAt: 'desc' }
  });
  res.json({ products: listings });
});

adminRouter.patch('/products/:id/status', async (req, res) => {
  const parsed = z.object({ status: z.enum(['APPROVED', 'REJECTED', 'RESERVED', 'SOLD', 'ARCHIVED']), rejectionReason: z.string().max(1000).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid status update' });
  const listing = await prisma.listing.update({ where: { id: req.params.id }, data: parsed.data });
  await prisma.adminActivityLog.create({ data: { adminId: req.session.user.id, action: 'LISTING_STATUS_CHANGED', details: `${listing.id}: ${parsed.data.status}` } });
  res.json({ listing });
});

adminRouter.post('/products', listingUploads, async (req, res) => {
  const parsed = z.object({ name: z.string().min(3), categoryId: z.string().min(1), description: z.string().min(20), condition: z.enum(['NEW', 'FAIRLY_USED', 'USED']), askingPrice: z.coerce.number().positive(), location: z.string().min(2), status: z.enum(['APPROVED', 'PENDING_REVIEW']).default('APPROVED') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid inventory details' });
  const images = req.files?.images ?? [];
  if (!images.length || images.length > 4) return res.status(400).json({ error: 'Upload between 1 and 4 images' });
  const listing = await prisma.listing.create({
    data: { name: parsed.data.name, categoryId: parsed.data.categoryId, description: parsed.data.description, condition: parsed.data.condition, location: parsed.data.location, status: parsed.data.status, isCampusStock: true,
      images: { create: images.map((file, index) => ({ path: file.filename, sortOrder: index })) },
      privateDetails: { create: { askingPrice: parsed.data.askingPrice, sellerWhatsapp: process.env.OFFICIAL_WHATSAPP ?? '2348167927189' } }
    }
  });
  res.status(201).json({ listing });
});

adminRouter.get('/users', async (_req, res) => {
  const users = await prisma.user.findMany({ include: { _count: { select: { listings: true } } }, orderBy: { createdAt: 'desc' } });
  res.json({ users });
});

adminRouter.patch('/users/:id/status', async (req, res) => {
  const parsed = z.object({ accountStatus: z.enum(['ACTIVE', 'SUSPENDED']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid account status' });
  const user = await prisma.user.update({ where: { id: req.params.id }, data: parsed.data });
  res.json({ user });
});

adminRouter.get('/categories', async (_req, res) => res.json({ categories: await prisma.category.findMany({ orderBy: { name: 'asc' } }) }));
adminRouter.post('/categories', async (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2), slug: z.string().trim().regex(/^[a-z0-9-]+$/) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid category' });
  res.status(201).json({ category: await prisma.category.create({ data: parsed.data }) });
});

adminRouter.get('/transactions', async (_req, res) => res.json({ transactions: await prisma.transaction.findMany({ include: { listing: { include: { seller: true, privateDetails: true } } }, orderBy: { createdAt: 'desc' } }) }));
adminRouter.post('/transactions', async (req, res) => {
  const parsed = z.object({ listingId: z.string(), buyerName: z.string().optional(), buyerContact: z.string().optional(), negotiatedPrice: z.coerce.number().positive().optional(), negotiationStatus: z.string().optional(), paymentConfirmed: z.boolean().optional(), handoverStatus: z.string().optional(), notes: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid transaction details' });
  res.status(201).json({ transaction: await prisma.transaction.create({ data: parsed.data }) });
});

adminRouter.get('/settings', async (_req, res) => res.json({ settings: await prisma.siteSettings.findUnique({ where: { id: 'main' } }) }));
adminRouter.put('/settings', async (req, res) => {
  const fields = z.object({ displayName: z.string().optional(), parentCompanyName: z.string().optional(), registrationNumber: z.string().optional(), whatsappNumber: z.string().optional(), officialPhone: z.string().optional(), address: z.string().optional(), instagram: z.string().optional(), announcement: z.string().optional() }).safeParse(req.body);
  if (!fields.success) return res.status(400).json({ error: 'Invalid settings' });
  res.json({ settings: await prisma.siteSettings.upsert({ where: { id: 'main' }, create: { id: 'main', ...fields.data }, update: fields.data }) });
});

adminRouter.get('/products/:id/receipt', async (req, res) => {
  const listing = await prisma.listing.findUnique({ where: { id: req.params.id }, include: { privateDetails: true } });
  if (!listing?.privateDetails?.receiptPath) return res.status(404).json({ error: 'Receipt not found' });
  const receiptPath = path.resolve(privateDir, listing.privateDetails.receiptPath);
  if (!receiptPath.startsWith(path.resolve(privateDir)) || !fs.existsSync(receiptPath)) return res.status(404).json({ error: 'Receipt not found' });
  res.sendFile(receiptPath);
});
