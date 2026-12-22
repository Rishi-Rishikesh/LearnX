import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { MultipartUploadStatus, StorageScope } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { deleteStoredFile, ensureUploadRoot, resolveSafeFilePath } from '../../config/storage';
import { AppError } from '../../utils/apiResponse';
import { buildSafeStorageKey, validateFileMetadata, verifyFileMagicBytes } from './filePolicy';
import {
  b2AbortMultipartUpload,
  b2DeleteObject,
  b2PresignDownloadUrl,
  b2UploadStream,
  isB2DriverEnabled,
} from './b2Client';
import {
  isR2DriverEnabled,
  r2AbortMultipartUpload,
  r2DeleteObject,
  r2PresignDownloadUrl,
  r2PutObject,
} from './r2S3Client';

export function isCloudStorageEnabled(): boolean {
  return isB2DriverEnabled() || isR2DriverEnabled();
}

export function getActiveStorageDriverName(): 'b2' | 'r2' | 's3' | 'local' {
  if (isB2DriverEnabled()) return 'b2';
  if (env.STORAGE_DRIVER === 'r2') return 'r2';
  if (env.STORAGE_DRIVER === 's3') return 's3';
  return 'local';
}

export function getActiveMultipartThresholdBytes(): number {
  const mb = isB2DriverEnabled() ? env.B2_MULTIPART_THRESHOLD_MB : env.MULTIPART_THRESHOLD_MB;
  return mb * 1024 * 1024;
}

export function getActiveSignedUrlTtlSeconds(): number {
  return isB2DriverEnabled() ? env.B2_SIGNED_URL_TTL_SECONDS : env.R2_SIGNED_URL_TTL_SECONDS;
}

export function getActiveMaxFileSizeMb(): number {
  return isB2DriverEnabled() ? env.B2_MAX_FILE_SIZE_MB : env.MAX_UPLOAD_SIZE_MB;
}

export function computeMultipartPlan(totalSizeBytes: number): { partSizeBytes: number; totalParts: number } {
  const minPartSize = 5 * 1024 * 1024;
  let partSizeBytes = Math.max(minPartSize, env.MULTIPART_PART_SIZE_MB * 1024 * 1024);
  const maxParts = 9500;
  if (Math.ceil(totalSizeBytes / partSizeBytes) > maxParts) {
    partSizeBytes = Math.ceil(totalSizeBytes / maxParts);
  }
  const totalParts = Math.max(1, Math.ceil(totalSizeBytes / partSizeBytes));
  return { partSizeBytes, totalParts };
}

export interface LocalTokenPayload {
  op: 'upload' | 'part' | 'download';
  storageKey: string;
  sessionId?: string;
  partNumber?: number;
  mimeType?: string;
  originalName?: string;
  disposition?: 'inline' | 'attachment';
  maxBytes?: number;
  exp: number; // unix seconds
}

function getTokenSecret(): string {
  return env.JWT_ACCESS_SECRET;
}

export function signLocalFileToken(payload: Omit<LocalTokenPayload, 'exp'>, ttlSeconds?: number): string {
  const exp = Math.floor(Date.now() / 1000) + (ttlSeconds ?? env.R2_SIGNED_URL_TTL_SECONDS);
  const fullPayload: LocalTokenPayload = { ...payload, exp };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(encoded, 'utf8').digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyLocalFileToken(token: string, expectedOp: LocalTokenPayload['op']): LocalTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid signed file token');
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(encoded, 'utf8').digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid signed file signature');
  }
  let payload: LocalTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LocalTokenPayload;
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed signed file token');
  }
  if (payload.op !== expectedOp) {
    throw new AppError(403, 'FORBIDDEN', 'Signed file token operation mismatch');
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Signed file URL has expired');
  }
  return payload;
}

export function getLocalMultipartDir(sessionId: string): string {
  const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(ensureUploadRoot(), '.multipart', safeId);
}

export async function removeLocalMultipartDir(sessionId: string): Promise<void> {
  const dir = getLocalMultipartDir(sessionId);
  await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
}

async function readFirstBytes(filePath: string, length = 64): Promise<Buffer> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function storeUploadedFile(opts: {
  filePath?: string;
  buffer?: Buffer;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scope: StorageScope;
  uploadedByUserId: string;
  gradeId?: string | null;
  subjectId?: string | null;
  moduleId?: string | null;
  topicId?: string | null;
  visibility?: string;
}) {
  const meta = validateFileMetadata({
    originalName: opts.originalName,
    mimeType: opts.mimeType,
    sizeBytes: opts.sizeBytes,
    scope: opts.scope,
    allowGenericMimeForBinaryCheck: true,
  });

  const header = opts.buffer
    ? opts.buffer.subarray(0, 64)
    : opts.filePath
      ? await readFirstBytes(opts.filePath, 64)
      : Buffer.alloc(0);
  verifyFileMagicBytes(header, meta.extension);

  const storageKey = buildSafeStorageKey(opts.scope, meta.extension, opts.gradeId);
  const driver = getActiveStorageDriverName();
  let etag: string | null = null;
  let bucket: string | null = null;

  if (driver === 'b2') {
    const body = opts.buffer ?? fs.createReadStream(opts.filePath!);
    const upRes = await b2UploadStream({
      storageKey,
      body,
      contentType: meta.mimeType,
    });
    etag = upRes.etag;
    bucket = upRes.bucket;
  } else if (driver === 'r2' || driver === 's3') {
    const payload = opts.buffer ?? (await fs.promises.readFile(opts.filePath!));
    const putRes = await r2PutObject(storageKey, payload, meta.mimeType);
    etag = putRes.etag;
    bucket = env.R2_BUCKET_NAME || null;
  } else {
    const destPath = resolveSafeFilePath(storageKey);
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    if (opts.buffer) {
      await fs.promises.writeFile(destPath, opts.buffer);
      etag = crypto.createHash('md5').update(opts.buffer).digest('hex');
    } else if (opts.filePath) {
      await fs.promises.copyFile(opts.filePath, destPath);
      const fileData = await fs.promises.readFile(destPath);
      etag = crypto.createHash('md5').update(fileData).digest('hex');
    } else {
      throw new AppError(400, 'VALIDATION_ERROR', 'No file content provided');
    }
  }

  const storedObject = await prisma.storedObject.create({
    data: {
      driver,
      bucket,
      storageKey,
      originalName: meta.sanitizedName,
      mimeType: meta.mimeType,
      extension: meta.extension,
      sizeBytes: BigInt(opts.sizeBytes),
      etag,
      scope: opts.scope,
      uploadedByUserId: opts.uploadedByUserId,
      gradeId: opts.gradeId ?? null,
      subjectId: opts.subjectId ?? null,
      moduleId: opts.moduleId ?? null,
      topicId: opts.topicId ?? null,
      visibility: opts.visibility ?? 'PRIVATE',
    },
  });

  return { storedObject, materialFileType: meta.materialFileType };
}

export async function getAuthorizedDownloadUrl(
  reqBaseUrl: string,
  storedObject: {
    id: string;
    driver: string;
    storageKey: string;
    originalName: string;
    mimeType: string;
    sizeBytes: bigint | number;
  },
  disposition: 'inline' | 'attachment' = 'attachment',
): Promise<{ url: string; expiresInSeconds: number }> {
  const expiresInSeconds = getActiveSignedUrlTtlSeconds();
  if (storedObject.driver === 'b2') {
    const url = await b2PresignDownloadUrl(storedObject.storageKey, {
      originalName: storedObject.originalName,
      mimeType: storedObject.mimeType,
      disposition,
      expiresInSeconds,
    });
    return { url, expiresInSeconds };
  }
  if (storedObject.driver === 'r2' || storedObject.driver === 's3') {
    const url = r2PresignDownloadUrl(storedObject.storageKey, {
      originalName: storedObject.originalName,
      mimeType: storedObject.mimeType,
      disposition,
      expiresInSeconds,
    });
    return { url, expiresInSeconds };
  }

  const token = signLocalFileToken(
    {
      op: 'download',
      storageKey: storedObject.storageKey,
      originalName: storedObject.originalName,
      mimeType: storedObject.mimeType,
      disposition,
    },
    expiresInSeconds,
  );
  return {
    url: `${reqBaseUrl}/api/v1/files/local-download/${token}`,
    expiresInSeconds,
  };
}

export async function deleteStoredObject(
  storedObjectId?: string | null,
  legacyStorageKey?: string | null,
): Promise<void> {
  if (storedObjectId) {
    const obj = await prisma.storedObject.findUnique({ where: { id: storedObjectId } });
    if (obj) {
      if (obj.driver === 'b2') {
        await b2DeleteObject(obj.storageKey).catch(() => {});
      } else if (obj.driver === 'r2' || obj.driver === 's3') {
        await r2DeleteObject(obj.storageKey).catch(() => {});
      } else {
        await deleteStoredFile(obj.storageKey);
      }
      await prisma.storedObject.update({ where: { id: obj.id }, data: { isDeleted: true } });
      return;
    }
  }
  if (legacyStorageKey) {
    if (isB2DriverEnabled()) {
      await b2DeleteObject(legacyStorageKey).catch(() => {});
    } else if (isR2DriverEnabled()) {
      await r2DeleteObject(legacyStorageKey).catch(() => {});
    } else {
      await deleteStoredFile(legacyStorageKey);
    }
  }
}

export async function cleanupExpiredMultipartSessions(): Promise<{ abortedCount: number }> {
  const expired = await prisma.multipartUploadSession.findMany({
    where: {
      status: MultipartUploadStatus.INITIATED,
      expiresAt: { lt: new Date() },
    },
  });

  let abortedCount = 0;
  for (const session of expired) {
    try {
      if (session.bucket !== 'local') {
        if (isB2DriverEnabled()) {
          await b2AbortMultipartUpload(session.storageKey, session.uploadId).catch(() => {});
        } else if (isR2DriverEnabled()) {
          await r2AbortMultipartUpload(session.storageKey, session.uploadId).catch(() => {});
        }
      } else {
        await removeLocalMultipartDir(session.id);
      }
      await prisma.multipartUploadSession.update({
        where: { id: session.id },
        data: { status: MultipartUploadStatus.ABORTED },
      });
      abortedCount++;
    } catch {
      // continue cleaning up remaining sessions
    }
  }
  return { abortedCount };
}
