import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { adminRouter } from '../src/routes/admin.routes.js';
import { sellerRouter } from '../src/routes/seller.routes.js';
import { prisma } from '../src/config/prisma.js';
import { createLegacyReceiptGuard } from '../src/app.js';
import {
  adminProductImageUploads,
  privateDir,
  publicDir,
  resolveStoredUpload,
  sellerListingUploads
} from '../src/middleware/upload.js';

function parseBuffer(response, callback) {
  const chunks = [];
  response.on('data', chunk => chunks.push(Buffer.from(chunk)));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

function createTestApp({ user, imageLookup, legacyLookup } = {}) {
  const app = express();
  const database = {
    listingImage: {
      findFirst: imageLookup ?? (async () => null)
    },
    listingPrivateDetails: {
      findFirst: legacyLookup ?? (async () => null)
    }
  };

  app.use('/uploads', createLegacyReceiptGuard(database));
  app.use('/uploads', express.static(publicDir, { dotfiles: 'deny' }));
  app.use((req, _res, next) => {
    if (user) req.session = { user };
    next();
  });
  app.post('/test/seller-listing-upload', sellerListingUploads, (req, res) => {
    res.status(201).json({
      images: (req.files?.images ?? []).map(file => file.filename),
      receipts: (req.files?.receipt ?? []).map(file => file.filename)
    });
  });
  app.post('/test/admin-image-upload', adminProductImageUploads, (req, res) => {
    res.status(201).json({ images: (req.files?.images ?? []).map(file => file.filename) });
  });
  app.use('/api/seller', sellerRouter);
  app.use('/api/admin', adminRouter);
  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ error: 'Unable to complete the request' });
  });
  return app;
}

async function withPrismaStubs(stubs, run) {
  const restore = [];
  for (const [delegateName, methodName, implementation] of stubs) {
    const delegate = prisma[delegateName];
    const original = delegate[methodName];
    delegate[methodName] = implementation;
    restore.push(() => {
      delegate[methodName] = original;
    });
  }

  try {
    return await run();
  } finally {
    for (const restoreMethod of restore.reverse()) restoreMethod();
  }
}

test('uploads and receipt downloads preserve privacy and authorization', async t => {
  const createdFiles = new Set();
  t.after(() => {
    for (const filePath of createdFiles) {
      try {
        fs.unlinkSync(filePath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  });

  const imageFixture = Buffer.from('public image fixture');
  const receiptFixture = Buffer.from('private receipt fixture');
  const owner = { id: 'seller-owner', role: 'STUDENT', accountStatus: 'ACTIVE' };
  const otherStudent = { id: 'seller-other', role: 'STUDENT', accountStatus: 'ACTIVE' };
  const admin = { id: 'admin-user', role: 'ADMIN', accountStatus: 'ACTIVE' };

  await t.test('new listing uploads separate public images from private receipts', async () => {
    let uploadedImageName;
    let uploadedReceiptName;

    await withPrismaStubs([
      ['listing', 'findFirst', async ({ where }) => {
        assert.equal(where.id, 'listing-new');
        if (where.sellerId === owner.id) {
          return { privateDetails: { receiptPath: uploadedReceiptName } };
        }
        assert.equal(where.sellerId, otherStudent.id);
        return null;
      }]
    ], async () => {
      const app = createTestApp({
        user: owner,
        imageLookup: async query => {
          assert.deepEqual(query, {
            where: { path: uploadedImageName },
            select: { id: true }
          });
          return { id: 'public-image' };
        },
        legacyLookup: async query => {
          assert.deepEqual(query, {
            where: { receiptPath: uploadedImageName },
            select: { id: true }
          });
          return null;
        }
      });

      const upload = await request(app)
        .post('/test/seller-listing-upload')
        .attach('images', imageFixture, { filename: '../../receipt.pdf', contentType: 'image/png' })
        .attach('receipt', receiptFixture, { filename: '../../image.png', contentType: 'application/pdf' })
        .expect(201);
      const [uploadedImage] = upload.body.images;
      const [uploadedReceipt] = upload.body.receipts;
      uploadedImageName = uploadedImage;
      uploadedReceiptName = uploadedReceipt;
      createdFiles.add(path.join(publicDir, uploadedImage));
      createdFiles.add(path.join(privateDir, uploadedReceipt));

      assert.match(uploadedImage, /^image-[0-9a-f-]+\.png$/i);
      assert.match(uploadedReceipt, /^receipt-[0-9a-f-]+\.pdf$/i);
      assert.notEqual(uploadedImage, uploadedReceipt);
      assert.ok(resolveStoredUpload(publicDir, uploadedImage));
      assert.equal(resolveStoredUpload(publicDir, uploadedReceipt), null);
      assert.ok(resolveStoredUpload(privateDir, uploadedReceipt));
      assert.equal(resolveStoredUpload(privateDir, uploadedImage), null);

      const publicImageResponse = await request(app)
        .get(`/uploads/${uploadedImage}`)
        .buffer(true)
        .parse(parseBuffer)
        .expect(200);
      assert.deepEqual(publicImageResponse.body, imageFixture);
      const publicReceiptResponse = await request(app).get(`/uploads/${uploadedReceipt}`).expect(404);
      assert.ok(!publicReceiptResponse.text.includes(uploadedReceipt));
      assert.ok(!publicReceiptResponse.text.includes(receiptFixture.toString()));

      const download = await request(app)
        .get('/api/seller/receipt/listing-new')
        .buffer(true)
        .parse(parseBuffer)
        .expect(200);
      assert.deepEqual(download.body, receiptFixture);

      const otherSellerApp = createTestApp({ user: otherStudent });
      const unauthorizedByOwnership = await request(otherSellerApp)
        .get('/api/seller/receipt/listing-new')
        .expect(404);
      assert.equal(unauthorizedByOwnership.text.includes(uploadedReceipt), false);
    });
  });

  await t.test('legacy public-directory receipts are hidden publicly and remain protected downloads', async () => {
    const legacyReceiptName = `legacy-${randomUUID()}.pdf`;
    const legacyReceiptPath = path.join(publicDir, legacyReceiptName);
    fs.writeFileSync(legacyReceiptPath, receiptFixture, { flag: 'wx' });
    createdFiles.add(legacyReceiptPath);

    await withPrismaStubs([
      ['listing', 'findFirst', async ({ where }) => {
        assert.deepEqual(where, { id: 'listing-legacy', sellerId: owner.id });
        return { privateDetails: { receiptPath: legacyReceiptName } };
      }],
      ['listing', 'findUnique', async ({ where }) => {
        assert.deepEqual(where, { id: 'listing-legacy' });
        return { privateDetails: { receiptPath: legacyReceiptName } };
      }]
    ], async () => {
      const app = createTestApp({
        user: owner,
        legacyLookup: async query => {
          assert.deepEqual(query, {
            where: { receiptPath: legacyReceiptName },
            select: { id: true }
          });
          return { id: 'legacy-receipt' };
        }
      });

      const publicResponse = await request(app).get(`/uploads/${legacyReceiptName}`).expect(404);
      assert.ok(!publicResponse.text.includes(legacyReceiptName));
      assert.ok(!publicResponse.text.includes(receiptFixture.toString()));

      const sellerDownload = await request(app)
        .get('/api/seller/receipt/listing-legacy')
        .buffer(true)
        .parse(parseBuffer)
        .expect(200);
      assert.deepEqual(sellerDownload.body, receiptFixture);
      assert.ok(fs.existsSync(legacyReceiptPath));

      const adminApp = createTestApp({ user: admin });
      const adminDownload = await request(adminApp)
        .get('/api/admin/products/listing-legacy/receipt')
        .buffer(true)
        .parse(parseBuffer)
        .expect(200);
      assert.deepEqual(adminDownload.body, receiptFixture);
    });
  });

  await t.test('unauthenticated users and ordinary students cannot download receipts', async () => {
    await withPrismaStubs([
      ['listing', 'findFirst', async ({ where }) => {
        assert.deepEqual(where, { id: 'listing-owned-by-someone-else', sellerId: otherStudent.id });
        return null;
      }],
      ['listing', 'findUnique', async () => {
        throw new Error('ordinary student must be rejected before the database lookup');
      }]
    ], async () => {
      const anonymousApp = createTestApp();
      await request(anonymousApp).get('/api/seller/receipt/listing-1').expect(401);
      await request(anonymousApp).get('/api/admin/products/listing-1/receipt').expect(401);

      const studentApp = createTestApp({ user: otherStudent });
      await request(studentApp)
        .get('/api/seller/receipt/listing-owned-by-someone-else')
        .expect(404);
      await request(studentApp)
        .get('/api/admin/products/listing-1/receipt')
        .expect(403);
    });
  });

  await t.test('legacy lookup failures fail closed without disclosing details', async () => {
    const publicImageName = `image-${randomUUID()}.png`;
    const publicImagePath = path.join(publicDir, publicImageName);
    fs.writeFileSync(publicImagePath, imageFixture, { flag: 'wx' });
    createdFiles.add(publicImagePath);

    const app = createTestApp({
      imageLookup: async query => {
        assert.deepEqual(query, {
          where: { path: publicImageName },
          select: { id: true }
        });
        return { id: 'public-image' };
      },
      legacyLookup: async () => {
        throw new Error('sensitive database failure');
      }
    });
    const response = await request(app).get(`/uploads/${publicImageName}`).expect(500);
    assert.deepEqual(response.body, { error: 'Unable to complete the request' });
    assert.ok(!response.text.includes(publicImageName));
    assert.ok(!response.text.includes('sensitive database failure'));
    assert.ok(!response.text.includes(imageFixture.toString()));
  });

  await t.test('path traversal and malformed stored receipt names are rejected', async () => {
    await withPrismaStubs([
      ['listing', 'findFirst', async () => ({
        privateDetails: { receiptPath: '../private-uploads/secret.pdf' }
      })]
    ], async () => {
      const app = createTestApp({ user: owner });
      await request(app).get('/api/seller/receipt/listing-traversal').expect(404);
      await request(app)
        .get('/uploads/%2e%2e%2fprivate-uploads%2fsecret.pdf')
        .expect(404);
    });
  });
});
