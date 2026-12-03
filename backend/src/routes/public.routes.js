import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { z } from 'zod';

export const publicRouter = Router();

function publicListing(listing) {
  return {
    id: listing.id,
    name: listing.name,
    description: listing.description,
    condition: listing.condition,
    location: listing.location,
    status: listing.status,
    featured: listing.featured,
    category: listing.category,
    images: listing.images.map(image => ({ id: image.id, url: `/uploads/${image.path}` })),
    createdAt: listing.createdAt
  };
}

publicRouter.get('/categories', async (_req, res) => {
  res.json({ categories: await prisma.category.findMany({ orderBy: { name: 'asc' } }) });
});

publicRouter.get('/products', async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const condition = typeof req.query.condition === 'string' ? req.query.condition : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const where = {
    status: { in: ['APPROVED', 'RESERVED'].includes(status) ? [status] : ['APPROVED', 'RESERVED'] },
    ...(condition ? { condition } : {}),
    ...(category ? { category: { slug: category } } : {}),
    ...(search ? { OR: [{ name: { contains: search } }, { description: { contains: search } }] } : {})
  };
  const listings = await prisma.listing.findMany({
    where,
    include: { category: true, images: { orderBy: { sortOrder: 'asc' } } },
    orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }]
  });
  res.json({ products: listings.map(publicListing) });
});

publicRouter.get('/products/:id', async (req, res) => {
  const listing = await prisma.listing.findFirst({
    where: { id: req.params.id, status: { in: ['APPROVED', 'RESERVED', 'SOLD'] } },
    include: { category: true, images: { orderBy: { sortOrder: 'asc' } } }
  });
  if (!listing) return res.status(404).json({ error: 'Product not found' });
  const similar = await prisma.listing.findMany({
    where: { id: { not: listing.id }, status: 'APPROVED', categoryId: listing.categoryId },
    take: 4,
    include: { category: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 } }
  });
  res.json({ product: publicListing(listing), similar: similar.map(publicListing) });
});

publicRouter.post('/products/:id/enquiry', async (req, res) => {
  const parsed = z.object({ buyerName: z.string().optional(), buyerPhone: z.string().optional() }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid enquiry details' });
  const listing = await prisma.listing.findUnique({ where: { id: req.params.id } });
  if (!listing || !['APPROVED', 'RESERVED', 'SOLD'].includes(listing.status)) return res.status(404).json({ error: 'Product not found' });
  await prisma.enquiryClick.create({ data: { listingId: listing.id, ...parsed.data, sourceIp: req.ip } });
  res.status(201).json({ success: true });
});

publicRouter.get('/settings', async (_req, res) => {
  const settings = await prisma.siteSettings.findUnique({ where: { id: 'main' } });
  res.json({ settings });
});
