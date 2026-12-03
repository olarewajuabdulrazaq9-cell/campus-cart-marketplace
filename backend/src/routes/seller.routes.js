import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requireActiveAccount } from '../middleware/auth.js';
import { listingUploads, privateDir } from '../middleware/upload.js';

export const sellerRouter = Router();
sellerRouter.use(requireAuth, requireActiveAccount);

const listingSchema = z.object({
  name: z.string().trim().min(3).max(120),
  categoryId: z.string().min(1),
  description: z.string().trim().min(20).max(5000),
  condition: z.enum(['NEW', 'FAIRLY_USED', 'USED']),
  askingPrice: z.coerce.number().positive().max(100000000),
  whatsapp: z.string().trim().regex(/^\+?[0-9]{8,15}$/),
  location: z.string().trim().min(2).max(200)
});

sellerRouter.get('/listings', async (req, res) => {
  const listings = await prisma.listing.findMany({
    where: { sellerId: req.session.user.id },
    include: { category: true, images: { orderBy: { sortOrder: 'asc' } }, privateDetails: true },
    orderBy: { createdAt: 'desc' }
  });
  res.json({ listings });
});

sellerRouter.post('/listings', listingUploads, async (req, res) => {
  const parsed = listingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please correct the listing details', issues: parsed.error.flatten() });
  const images = req.files?.images ?? [];
  if (images.length < 1 || images.length > 4) return res.status(400).json({ error: 'Upload between 1 and 4 product images' });
  const receipt = req.files?.receipt?.[0];
  const listing = await prisma.listing.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      condition: parsed.data.condition,
      location: parsed.data.location,
      categoryId: parsed.data.categoryId,
      sellerId: req.session.user.id,
      status: 'PENDING_REVIEW',
      images: { create: images.map((file, index) => ({ path: file.filename, sortOrder: index })) },
      privateDetails: { create: { askingPrice: parsed.data.askingPrice, sellerWhatsapp: parsed.data.whatsapp, receiptPath: receipt?.filename ?? null } }
    },
    include: { category: true, images: true, privateDetails: true }
  });
  res.status(201).json({ listing });
});

sellerRouter.get('/listings/:id/private', async (req, res) => {
  const listing = await prisma.listing.findFirst({
    where: { id: req.params.id, sellerId: req.session.user.id },
    include: { privateDetails: true }
  });
  if (!listing) return res.status(404).json({ error: 'Listing not found' });
  res.json({ privateDetails: listing.privateDetails });
});

sellerRouter.get('/receipt/:listingId', async (req, res) => {
  const listing = await prisma.listing.findFirst({
    where: { id: req.params.listingId, sellerId: req.session.user.id },
    include: { privateDetails: true }
  });
  if (!listing?.privateDetails?.receiptPath) return res.status(404).json({ error: 'Receipt not found' });
  const receiptPath = path.resolve(privateDir, listing.privateDetails.receiptPath);
  if (!receiptPath.startsWith(path.resolve(privateDir)) || !fs.existsSync(receiptPath)) return res.status(404).json({ error: 'Receipt not found' });
  res.sendFile(receiptPath);
});

sellerRouter.patch('/profile', async (req, res) => {
  const parsed = z.object({ fullName: z.string().trim().min(2).max(100), whatsapp: z.string().trim().regex(/^\+?[0-9]{8,15}$/) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid profile details' });
  const user = await prisma.user.update({ where: { id: req.session.user.id }, data: parsed.data });
  req.session.user = { ...req.session.user, fullName: user.fullName, whatsapp: user.whatsapp };
  res.json({ user: req.session.user });
});
