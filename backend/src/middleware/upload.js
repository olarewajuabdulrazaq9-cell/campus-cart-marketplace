import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';

const publicDir = path.resolve('public-uploads');
const privateDir = path.resolve('private-uploads');
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(privateDir, { recursive: true });

const storage = (destination) => multer.diskStorage({
  destination,
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`;
    cb(null, safeName);
  }
});

const imageFilter = (_req, file, cb) => {
  cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
};

export const listingUploads = multer({
  storage: storage(publicDir),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter
}).fields([
  { name: 'images', maxCount: 4 },
  { name: 'receipt', maxCount: 1 }
]);

export const receiptUpload = multer({
  storage: storage(privateDir),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    cb(null, allowed.includes(file.mimetype));
  }
}).single('receipt');

export { publicDir, privateDir };
