import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from './env';

export interface StoredFileResult {
  storageKey: string;
  sizeBytes: number;
}

const uploadRoot = path.resolve(env.UPLOAD_DIR);

export function ensureUploadRoot(): string {
  if (!fs.existsSync(uploadRoot)) {
    fs.mkdirSync(uploadRoot, { recursive: true });
  }
  return uploadRoot;
}

export async function saveBuffer(subDir: string, ext: string, buffer: Buffer): Promise<StoredFileResult> {
  ensureUploadRoot();
  const safeSubDir = subDir.replace(/[^a-zA-Z0-9/_-]/g, '');
  const targetDir = path.join(uploadRoot, safeSubDir);
  await fs.promises.mkdir(targetDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}${ext}`;
  const storageKey = `${safeSubDir}/${fileName}`;
  const fullPath = path.join(uploadRoot, storageKey);

  await fs.promises.writeFile(fullPath, buffer);
  return { storageKey, sizeBytes: buffer.length };
}

export function resolveSafeFilePath(storageKey: string): string {
  const normalized = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(uploadRoot, normalized);
  if (!fullPath.startsWith(uploadRoot)) {
    throw new Error('Invalid storage key path traversal detected');
  }
  return fullPath;
}

export async function deleteStoredFile(storageKey?: string | null): Promise<void> {
  if (!storageKey) return;
  try {
    const fullPath = resolveSafeFilePath(storageKey);
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
    }
  } catch {
    // Ignore missing file on cleanup
  }
}
