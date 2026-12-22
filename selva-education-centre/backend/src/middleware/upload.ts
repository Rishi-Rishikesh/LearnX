import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from '../utils/apiResponse';

const legacyMaxBytes = Math.max(env.MAX_PDF_SIZE_MB, env.MAX_IMAGE_SIZE_MB) * 1024 * 1024;
const largeMaxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;

export const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: legacyMaxBytes,
    files: 1,
  },
});

const tempUploadDir = path.join(os.tmpdir(), 'selva-upload-tmp');

export const diskTempUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        fs.mkdirSync(tempUploadDir, { recursive: true });
        cb(null, tempUploadDir);
      } catch (err) {
        cb(err as Error, tempUploadDir);
      }
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: largeMaxBytes,
    files: 1,
  },
});

export async function cleanupTempFile(filePath?: string | null): Promise<void> {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore missing temp file
  }
}

export interface ValidatedUpload {
  ext: string;
  mime: string;
  kind: 'PDF' | 'IMAGE';
}

const ALLOWED_SIGNATURES: Record<string, ValidatedUpload> = {
  'application/pdf': { ext: '.pdf', mime: 'application/pdf', kind: 'PDF' },
  'image/png': { ext: '.png', mime: 'image/png', kind: 'IMAGE' },
  'image/jpeg': { ext: '.jpg', mime: 'image/jpeg', kind: 'IMAGE' },
  'image/webp': { ext: '.webp', mime: 'image/webp', kind: 'IMAGE' },
};

export async function validateUploadedBuffer(
  file: Express.Multer.File,
  allowedKinds: Array<'PDF' | 'IMAGE'> = ['PDF', 'IMAGE'],
): Promise<ValidatedUpload> {
  // file-type v19 is ESM; dynamic import works cleanly in CommonJS TypeScript
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Could not verify file type from binary signature');
  }
  const spec = ALLOWED_SIGNATURES[detected.mime];
  if (!spec || !allowedKinds.includes(spec.kind)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported file type: ${detected.mime}`);
  }
  const maxAllowed =
    spec.kind === 'PDF' ? env.MAX_PDF_SIZE_MB * 1024 * 1024 : env.MAX_IMAGE_SIZE_MB * 1024 * 1024;
  if (file.size > maxAllowed) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', `File exceeds maximum size for ${spec.kind}`);
  }
  return spec;
}
