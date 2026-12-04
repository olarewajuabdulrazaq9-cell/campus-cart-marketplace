import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream';

const uploadRoot = process.env.VERCEL === '1'
  ? path.join(os.tmpdir(), 'campus-cart')
  : path.resolve('.');
const publicDir = path.join(uploadRoot, 'public-uploads');
const privateDir = path.join(uploadRoot, 'private-uploads');
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(privateDir, { recursive: true });

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const receiptTypes = new Set([...imageTypes, 'application/pdf']);
const extensions = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf'
};
const uploadFields = {
  images: { directory: publicDir, prefix: 'image', allowedTypes: imageTypes },
  receipt: { directory: privateDir, prefix: 'receipt', allowedTypes: receiptTypes }
};

const storage = {
  _handleFile(_req, file, callback) {
    const target = uploadFields[file.fieldname];
    if (!target) return callback(new Error('Unsupported upload field'));

    const filename = `${target.prefix}-${randomUUID()}${extensions[file.mimetype]}`;
    const filePath = path.join(target.directory, filename);
    fs.open(filePath, 'wx', (openError, descriptor) => {
      if (openError) return callback(openError);

      const output = fs.createWriteStream(filePath, { fd: descriptor, autoClose: true });
      pipeline(file.stream, output, error => {
        if (error) {
          return fs.unlink(filePath, unlinkError => {
            if (unlinkError && unlinkError.code !== 'ENOENT') {
              return callback(new AggregateError([error, unlinkError], 'Upload write and cleanup failed'));
            }
            callback(error);
          });
        }
        callback(null, {
          destination: target.directory,
          filename,
          path: filePath,
          size: output.bytesWritten
        });
      });
    });
  },
  _removeFile(_req, file, callback) {
    if (!file.path) return callback(null);
    fs.unlink(file.path, error => callback(error?.code === 'ENOENT' ? null : error));
  }
};

const fileFilter = (_req, file, callback) => {
  const field = uploadFields[file.fieldname];
  if (!field || !field.allowedTypes.has(file.mimetype)) {
    const error = new Error('Unsupported upload file type');
    error.status = 400;
    return callback(error);
  }
  callback(null, true);
};

const createUploader = fields => multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter
}).fields(fields);

export const sellerListingUploads = createUploader([
  { name: 'images', maxCount: 4 },
  { name: 'receipt', maxCount: 1 }
]);

export const adminProductImageUploads = createUploader([
  { name: 'images', maxCount: 4 }
]);

export function isSafeUploadFilename(filename) {
  return typeof filename === 'string'
    && /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(filename)
    && filename !== '.'
    && filename !== '..';
}

export function getSafeUploadFilename(requestPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    return null;
  }

  if (!decodedPath.startsWith('/')) return null;
  const filename = decodedPath.slice(1);
  if (filename.includes('/') || filename.includes('\\') || !isSafeUploadFilename(filename)) return null;
  return filename;
}

export function resolveStoredUpload(directory, filename) {
  if (!isSafeUploadFilename(filename)) return null;

  const baseDirectory = path.resolve(directory);
  const filePath = path.resolve(baseDirectory, filename);
  const relativePath = path.relative(baseDirectory, filePath);
  if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    return null;
  }

  try {
    const fileInfo = fs.lstatSync(filePath);
    return fileInfo.isFile() && !fileInfo.isSymbolicLink() ? filePath : null;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function resolveReceiptFilePath(filename) {
  return resolveStoredUpload(privateDir, filename) ?? resolveStoredUpload(publicDir, filename);
}

export { publicDir, privateDir };
