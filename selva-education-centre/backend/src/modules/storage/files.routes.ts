import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, Request, Response, NextFunction } from 'express';
import { ApprovalStatus, MultipartUploadStatus, StorageScope, UserRole } from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { resolveSafeFilePath } from '../../config/storage';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertStudentRegisteredForSubject,
  assertTeacherAssigned,
  authorizeRoles,
} from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../audit/audit.service';
import { buildSafeStorageKey, validateFileMetadata } from './filePolicy';
import {
  b2AbortMultipartUpload,
  b2CompleteMultipartUpload,
  b2CreateMultipartUpload,
  b2DeleteObject,
  b2HeadObject,
  b2ListUploadedParts,
  b2PresignPutUrl,
  b2PresignUploadPart,
  getB2Config,
  isB2DriverEnabled,
} from './b2Client';
import {
  getR2Config,
  isR2DriverEnabled,
  presignR2Url,
  r2AbortMultipartUpload,
  r2CompleteMultipartUpload,
  r2CreateMultipartUpload,
  r2DeleteObject,
  r2HeadObject,
  r2ListUploadedParts,
  r2PresignUploadPart,
} from './r2S3Client';
import {
  cleanupExpiredMultipartSessions,
  computeMultipartPlan,
  deleteStoredObject,
  getActiveMultipartThresholdBytes,
  getActiveSignedUrlTtlSeconds,
  getActiveStorageDriverName,
  getAuthorizedDownloadUrl,
  getLocalMultipartDir,
  removeLocalMultipartDir,
  signLocalFileToken,
  verifyLocalFileToken,
} from './storage.service';

const router = Router();

function getBaseUrl(req: Request): string {
  return `${req.protocol}://${req.get('host')}`;
}

function readRawRequestBody(req: Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new AppError(413, 'PAYLOAD_TOO_LARGE', 'Uploaded payload exceeds maximum allowed size'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// =====================================================================
// Local Driver Signed-Token Endpoints (active only when STORAGE_DRIVER=local)
// =====================================================================
router.put('/local-upload/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (isR2DriverEnabled()) {
      throw new AppError(404, 'NOT_FOUND', 'Local upload endpoint is disabled when R2 driver is active');
    }
    const payload = verifyLocalFileToken(String(req.params.token), 'upload');
    const maxBytes = payload.maxBytes ?? env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
    const body = await readRawRequestBody(req, maxBytes);
    const fullPath = resolveSafeFilePath(payload.storageKey);
    await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.promises.writeFile(fullPath, body);
    const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
    res.setHeader('ETag', etag);
    res.status(200).json({ success: true, data: { sizeBytes: body.length, etag } });
  } catch (err) {
    next(err);
  }
});

router.put('/local-part/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (isR2DriverEnabled()) {
      throw new AppError(404, 'NOT_FOUND', 'Local part upload endpoint is disabled when R2 driver is active');
    }
    const payload = verifyLocalFileToken(String(req.params.token), 'part');
    if (!payload.sessionId || !payload.partNumber) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Missing part metadata in token');
    }
    const maxBytes = payload.maxBytes ?? env.MULTIPART_PART_SIZE_MB * 1024 * 1024 + 1024 * 1024;
    const body = await readRawRequestBody(req, maxBytes);
    const dir = getLocalMultipartDir(payload.sessionId);
    await fs.promises.mkdir(dir, { recursive: true });
    const partPath = path.join(dir, `part-${payload.partNumber}`);
    await fs.promises.writeFile(partPath, body);
    const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
    res.setHeader('ETag', etag);
    res.status(200).json({ success: true, data: { partNumber: payload.partNumber, sizeBytes: body.length, etag } });
  } catch (err) {
    next(err);
  }
});

router.get('/local-download/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = verifyLocalFileToken(String(req.params.token), 'download');
    const fullPath = resolveSafeFilePath(payload.storageKey);
    if (!fs.existsSync(fullPath)) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found');
    }
    const disp = payload.disposition === 'inline' ? 'inline' : 'attachment';
    const safeName = (payload.originalName || 'file').replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', payload.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disp}; filename="${safeName}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// =====================================================================
// Authenticated Cloudflare R2 / Multipart Upload & Signed Download APIs
// =====================================================================
router.use(authenticate);

const uploadInitSchema = z.object({
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(140),
  sizeBytes: z.number().int().positive(),
  scope: z.nativeEnum(StorageScope),
  gradeId: z.string().min(1).optional().nullable(),
  subjectId: z.string().min(1).optional().nullable(),
  forceMultipart: z.boolean().optional().default(false),
});

const partUrlsSchema = z.object({
  partNumbers: z.array(z.number().int().positive()).min(1).max(100),
});

const completeMultipartSchema = z.object({
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().positive(),
        etag: z.string().min(1).max(128),
      }),
    )
    .optional(),
});

async function assertUploadPermission(req: Request, scope: StorageScope, gradeId?: string | null, subjectId?: string | null) {
  const user = req.user!;
  if (scope === StorageScope.AVATAR) {
    return;
  }
  if (scope === StorageScope.ASSIGNMENT_SUBMISSION) {
    if (user.role !== UserRole.STUDENT) {
      throw new AppError(403, 'FORBIDDEN', 'Only students can upload assignment submissions');
    }
    if (!gradeId || !subjectId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'gradeId and subjectId are required for assignment submissions');
    }
    await assertStudentRegisteredForSubject(user, gradeId, subjectId);
    return;
  }
  // MATERIAL, ASSIGNMENT_ATTACHMENT, EXAM_DOCUMENT, QUESTION_DIAGRAM
  if (user.role !== UserRole.ADMIN && user.role !== UserRole.TEACHER) {
    throw new AppError(403, 'FORBIDDEN', 'Teacher or administrator permission required');
  }
  if (user.role === UserRole.TEACHER) {
    if (!gradeId || !subjectId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'gradeId and subjectId are required for teacher uploads');
    }
    await assertTeacherAssigned(user, gradeId, subjectId);
  }
}

router.post(
  '/upload-init',
  validateBody(uploadInitSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof uploadInitSchema>;
      await assertUploadPermission(req, data.scope, data.gradeId, data.subjectId);

      const meta = validateFileMetadata({
        originalName: data.originalName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        scope: data.scope,
      });

      const storageKey = buildSafeStorageKey(data.scope, meta.extension, data.gradeId);
      const multipartThreshold = getActiveMultipartThresholdBytes();
      const useMultipart = data.forceMultipart || data.sizeBytes > multipartThreshold;
      const expiresInSeconds = getActiveSignedUrlTtlSeconds();
      const expiresAt = new Date(Date.now() + 24 * 3600_000);
      const driver = getActiveStorageDriverName();
      const useB2 = driver === 'b2';
      const useR2 = driver === 'r2' || driver === 's3';

      // Validate cloud storage config & endpoint URL BEFORE creating any DB session row
      if (useB2) {
        getB2Config();
      } else if (useR2) {
        getR2Config();
      }

      const activeBucket = useB2 ? env.B2_BUCKET_NAME : useR2 ? env.R2_BUCKET_NAME : 'local';

      if (!useMultipart) {
        const uploadId = `single_${crypto.randomUUID()}`;
        const session = await prisma.multipartUploadSession.create({
          data: {
            uploadId,
            bucket: activeBucket,
            storageKey,
            originalName: meta.sanitizedName,
            mimeType: meta.mimeType,
            extension: meta.extension,
            totalSizeBytes: BigInt(data.sizeBytes),
            partSizeBytes: data.sizeBytes,
            totalParts: 1,
            scope: data.scope,
            status: MultipartUploadStatus.INITIATED,
            initiatedByUserId: req.user!.id,
            gradeId: data.gradeId ?? null,
            subjectId: data.subjectId ?? null,
            expiresAt,
          },
        });

        const uploadUrl = useB2
          ? await b2PresignPutUrl(storageKey, meta.mimeType, expiresInSeconds)
          : useR2
            ? presignR2Url({ method: 'PUT', storageKey, expiresInSeconds })
            : `${getBaseUrl(req)}/api/v1/files/local-upload/${signLocalFileToken(
                { op: 'upload', storageKey, sessionId: session.id, mimeType: meta.mimeType, maxBytes: meta.maxBytes },
                expiresInSeconds,
              )}`;

        return sendSuccess(
          res,
          {
            mode: 'SINGLE',
            driver,
            sessionId: session.id,
            storageKey,
            uploadUrl,
            mimeType: meta.mimeType,
            materialFileType: meta.materialFileType,
            expiresInSeconds,
            expiresAt,
          },
          201,
        );
      }

      const { partSizeBytes, totalParts } = computeMultipartPlan(data.sizeBytes);
      let uploadId: string;
      let bucket: string;

      if (useB2) {
        const initiated = await b2CreateMultipartUpload(storageKey, meta.mimeType);
        uploadId = initiated.uploadId;
        bucket = initiated.bucket;
      } else if (useR2) {
        const initiated = await r2CreateMultipartUpload(storageKey, meta.mimeType);
        uploadId = initiated.uploadId;
        bucket = env.R2_BUCKET_NAME;
      } else {
        uploadId = `local_mp_${crypto.randomUUID()}`;
        bucket = 'local';
      }

      const session = await prisma.multipartUploadSession.create({
        data: {
          uploadId,
          bucket,
          storageKey,
          originalName: meta.sanitizedName,
          mimeType: meta.mimeType,
          extension: meta.extension,
          totalSizeBytes: BigInt(data.sizeBytes),
          partSizeBytes,
          totalParts,
          scope: data.scope,
          status: MultipartUploadStatus.INITIATED,
          initiatedByUserId: req.user!.id,
          gradeId: data.gradeId ?? null,
          subjectId: data.subjectId ?? null,
          expiresAt,
        },
      });

      const initialCount = Math.min(totalParts, 50);
      const parts: Array<{ partNumber: number; uploadUrl: string }> = [];
      for (let pn = 1; pn <= initialCount; pn++) {
        const url = useB2
          ? await b2PresignUploadPart(storageKey, uploadId, pn, expiresInSeconds)
          : useR2
            ? r2PresignUploadPart(storageKey, uploadId, pn, expiresInSeconds)
            : `${getBaseUrl(req)}/api/v1/files/local-part/${signLocalFileToken(
                { op: 'part', storageKey, sessionId: session.id, partNumber: pn, maxBytes: partSizeBytes + 1024 * 1024 },
                expiresInSeconds,
              )}`;
        parts.push({ partNumber: pn, uploadUrl: url });
      }

      sendSuccess(
        res,
        {
          mode: 'MULTIPART',
          driver,
          sessionId: session.id,
          uploadId,
          storageKey,
          partSizeBytes,
          totalParts,
          mimeType: meta.mimeType,
          materialFileType: meta.materialFileType,
          expiresInSeconds,
          expiresAt,
          parts,
        },
        201,
      );
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/multipart/:sessionId/part-url',
  validateBody(partUrlsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = String(req.params.sessionId);
      const { partNumbers } = req.body as z.infer<typeof partUrlsSchema>;

      const session = await prisma.multipartUploadSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new AppError(404, 'NOT_FOUND', 'Upload session not found');
      if (req.user!.role !== UserRole.ADMIN && session.initiatedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot access another user upload session');
      }
      if (session.status !== MultipartUploadStatus.INITIATED) {
        throw new AppError(409, 'CONFLICT', `Upload session is already ${session.status}`);
      }
      if (session.expiresAt < new Date()) {
        throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Upload session has expired');
      }

      const uniqueParts = [...new Set(partNumbers)].sort((a, b) => a - b);
      const outOfRange = uniqueParts.filter((pn) => pn > session.totalParts);
      if (outOfRange.length > 0) {
        throw new AppError(400, 'VALIDATION_ERROR', `Part numbers exceed totalParts (${session.totalParts})`, {
          outOfRange,
        });
      }

      const expiresInSeconds = getActiveSignedUrlTtlSeconds();
      const useB2 = isB2DriverEnabled() && session.bucket !== 'local';
      const useR2 = isR2DriverEnabled() && session.bucket !== 'local';
      const parts = await Promise.all(
        uniqueParts.map(async (pn) => ({
          partNumber: pn,
          uploadUrl: useB2
            ? await b2PresignUploadPart(session.storageKey, session.uploadId, pn, expiresInSeconds)
            : useR2
              ? r2PresignUploadPart(session.storageKey, session.uploadId, pn, expiresInSeconds)
              : `${getBaseUrl(req)}/api/v1/files/local-part/${signLocalFileToken(
                  {
                    op: 'part',
                    storageKey: session.storageKey,
                    sessionId: session.id,
                    partNumber: pn,
                    maxBytes: session.partSizeBytes + 1024 * 1024,
                  },
                  expiresInSeconds,
                )}`,
        })),
      );

      sendSuccess(res, { sessionId: session.id, expiresInSeconds, parts });
    } catch (err) {
      next(err);
    }
  },
);

router.get('/multipart/:sessionId/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const session = await prisma.multipartUploadSession.findUnique({ where: { id: String(req.params.sessionId) } });
    if (!session) throw new AppError(404, 'NOT_FOUND', 'Upload session not found');
    if (req.user!.role !== UserRole.ADMIN && session.initiatedByUserId !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot access another user upload session');
    }

    let uploadedParts: Array<{ partNumber: number; etag: string; sizeBytes: number }> = [];
    if (session.status === MultipartUploadStatus.INITIATED && !session.uploadId.startsWith('single_')) {
      if (isB2DriverEnabled() && session.bucket !== 'local') {
        uploadedParts = await b2ListUploadedParts(session.storageKey, session.uploadId);
      } else if (isR2DriverEnabled() && session.bucket !== 'local') {
        uploadedParts = await r2ListUploadedParts(session.storageKey, session.uploadId);
      } else {
        const dir = getLocalMultipartDir(session.id);
        if (fs.existsSync(dir)) {
          const files = await fs.promises.readdir(dir);
          for (const f of files) {
            const m = f.match(/^part-(\d+)$/);
            if (!m) continue;
            const full = path.join(dir, f);
            const buf = await fs.promises.readFile(full);
            uploadedParts.push({
              partNumber: Number(m[1]),
              etag: `"${crypto.createHash('md5').update(buf).digest('hex')}"`,
              sizeBytes: buf.length,
            });
          }
          uploadedParts.sort((a, b) => a.partNumber - b.partNumber);
        }
      }
    }

    sendSuccess(res, {
      sessionId: session.id,
      status: session.status,
      storageKey: session.storageKey,
      totalSizeBytes: session.totalSizeBytes,
      partSizeBytes: session.partSizeBytes,
      totalParts: session.totalParts,
      uploadedParts,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/multipart/:sessionId/complete',
  validateBody(completeMultipartSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sessionId = String(req.params.sessionId);
      const body = req.body as z.infer<typeof completeMultipartSchema>;
      const session = await prisma.multipartUploadSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new AppError(404, 'NOT_FOUND', 'Upload session not found');
      if (req.user!.role !== UserRole.ADMIN && session.initiatedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot complete another user upload session');
      }
      if (session.status !== MultipartUploadStatus.INITIATED) {
        throw new AppError(409, 'CONFLICT', `Upload session is already ${session.status}`);
      }

      const useB2 = isB2DriverEnabled() && session.bucket !== 'local';
      const useR2 = isR2DriverEnabled() && session.bucket !== 'local';
      const isSingle = session.uploadId.startsWith('single_');
      let finalEtag: string | null = null;
      let actualSizeBytes = 0;

      if (useB2) {
        if (!isSingle) {
          const parts =
            body.parts && body.parts.length > 0
              ? body.parts
              : (await b2ListUploadedParts(session.storageKey, session.uploadId)).map((p) => ({
                  partNumber: p.partNumber,
                  etag: p.etag,
                }));
          if (parts.length !== session.totalParts) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              `Expected ${session.totalParts} parts, got ${parts.length}`,
            );
          }
          const completed = await b2CompleteMultipartUpload(session.storageKey, session.uploadId, parts);
          finalEtag = completed.etag;
        }

        const head = await b2HeadObject(session.storageKey);
        if (!head.exists) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded object was not found in Backblaze B2');
        }
        actualSizeBytes = head.contentLength;
        finalEtag = finalEtag ?? head.etag;

        if (actualSizeBytes !== Number(session.totalSizeBytes)) {
          await b2DeleteObject(session.storageKey).catch(() => {});
          await prisma.multipartUploadSession.update({
            where: { id: session.id },
            data: { status: MultipartUploadStatus.FAILED },
          });
          throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file size mismatch', {
            expectedBytes: Number(session.totalSizeBytes),
            actualBytes: actualSizeBytes,
          });
        }
      } else if (useR2) {
        if (!isSingle) {
          const parts =
            body.parts && body.parts.length > 0
              ? body.parts
              : (await r2ListUploadedParts(session.storageKey, session.uploadId)).map((p) => ({
                  partNumber: p.partNumber,
                  etag: p.etag,
                }));
          if (parts.length !== session.totalParts) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              `Expected ${session.totalParts} parts, got ${parts.length}`,
            );
          }
          const completed = await r2CompleteMultipartUpload(session.storageKey, session.uploadId, parts);
          finalEtag = completed.etag;
        }

        const head = await r2HeadObject(session.storageKey);
        if (!head.exists) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded object was not found in Cloudflare R2');
        }
        actualSizeBytes = head.sizeBytes;
        finalEtag = finalEtag ?? head.etag;

        if (actualSizeBytes !== Number(session.totalSizeBytes)) {
          await r2DeleteObject(session.storageKey).catch(() => {});
          await prisma.multipartUploadSession.update({
            where: { id: session.id },
            data: { status: MultipartUploadStatus.FAILED },
          });
          throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file size mismatch', {
            expectedBytes: Number(session.totalSizeBytes),
            actualBytes: actualSizeBytes,
          });
        }
      } else {
        const destPath = resolveSafeFilePath(session.storageKey);
        if (!isSingle) {
          const dir = getLocalMultipartDir(session.id);
          await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
          const out = fs.createWriteStream(destPath);
          const hash = crypto.createHash('md5');
          for (let pn = 1; pn <= session.totalParts; pn++) {
            const partPath = path.join(dir, `part-${pn}`);
            if (!fs.existsSync(partPath)) {
              out.destroy();
              throw new AppError(400, 'VALIDATION_ERROR', `Missing uploaded part ${pn}`);
            }
            const buf = await fs.promises.readFile(partPath);
            hash.update(buf);
            out.write(buf);
            actualSizeBytes += buf.length;
          }
          await new Promise<void>((resolve, reject) => {
            out.end(() => resolve());
            out.on('error', reject);
          });
          finalEtag = `"${hash.digest('hex')}"`;
          await removeLocalMultipartDir(session.id);
        } else {
          if (!fs.existsSync(destPath)) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file not found in local storage');
          }
          const stat = await fs.promises.stat(destPath);
          actualSizeBytes = stat.size;
        }
        if (actualSizeBytes !== Number(session.totalSizeBytes)) {
          await fs.promises.unlink(destPath).catch(() => {});
          await prisma.multipartUploadSession.update({
            where: { id: session.id },
            data: { status: MultipartUploadStatus.FAILED },
          });
          throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file size mismatch', {
            expectedBytes: Number(session.totalSizeBytes),
            actualBytes: actualSizeBytes,
          });
        }
      }

      const storedObject = await prisma.$transaction(async (tx) => {
        await tx.multipartUploadSession.update({
          where: { id: session.id },
          data: {
            status: MultipartUploadStatus.COMPLETED,
            completedAt: new Date(),
            completedPartsJson: body.parts ?? undefined,
          },
        });
        return tx.storedObject.create({
          data: {
            driver: useB2 ? 'b2' : useR2 ? env.STORAGE_DRIVER : 'local',
            bucket: useB2 ? env.B2_BUCKET_NAME : useR2 ? env.R2_BUCKET_NAME : null,
            storageKey: session.storageKey,
            originalName: session.originalName,
            mimeType: session.mimeType,
            extension: session.extension,
            sizeBytes: BigInt(actualSizeBytes),
            etag: finalEtag,
            scope: session.scope,
            uploadedByUserId: session.initiatedByUserId,
            gradeId: session.gradeId,
            subjectId: session.subjectId,
            visibility: 'PRIVATE',
          },
        });
      });

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'FILE_UPLOAD_COMPLETED',
        entityType: 'StoredObject',
        entityId: storedObject.id,
        details: { scope: storedObject.scope, sizeBytes: actualSizeBytes, driver: storedObject.driver },
        ipAddress: req.ip,
      });

      sendSuccess(res, storedObject, 201);
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/multipart/:sessionId/abort', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const session = await prisma.multipartUploadSession.findUnique({ where: { id: String(req.params.sessionId) } });
    if (!session) throw new AppError(404, 'NOT_FOUND', 'Upload session not found');
    if (req.user!.role !== UserRole.ADMIN && session.initiatedByUserId !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot abort another user upload session');
    }

    if (session.status === MultipartUploadStatus.INITIATED) {
      if (isR2DriverEnabled() && session.bucket !== 'local' && !session.uploadId.startsWith('single_')) {
        await r2AbortMultipartUpload(session.storageKey, session.uploadId).catch(() => {});
      } else {
        await removeLocalMultipartDir(session.id);
      }
      await prisma.multipartUploadSession.update({
        where: { id: session.id },
        data: { status: MultipartUploadStatus.ABORTED },
      });
    }

    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'FILE_UPLOAD_ABORTED',
      entityType: 'MultipartUploadSession',
      entityId: session.id,
      ipAddress: req.ip,
    });

    sendSuccess(res, { aborted: true, sessionId: session.id });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/multipart/cleanup-expired',
  authorizeRoles(UserRole.ADMIN),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cleanupExpiredMultipartSessions();
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

router.get('/:objectId/signed-url', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const objectId = String(req.params.objectId);
    const disposition = req.query.disposition === 'inline' ? 'inline' : 'attachment';

    const obj = await prisma.storedObject.findUnique({
      where: { id: objectId },
      include: {
        materialFiles: { include: { material: true } },
        assignmentAttachments: true,
        examAttachments: true,
        submissionFiles: { include: { assignment: true } },
      },
    });

    if (!obj || obj.isDeleted) {
      throw new AppError(404, 'NOT_FOUND', 'File not found');
    }

    const user = req.user!;
    if (user.role !== UserRole.ADMIN) {
      let authorized = false;

      if (obj.uploadedByUserId === user.id) {
        authorized = true;
      }

      if (!authorized && obj.materialFiles.length > 0) {
        for (const mf of obj.materialFiles) {
          if (user.role === UserRole.STUDENT) {
            if (mf.material.isActive && mf.material.isPublished && mf.material.approvalStatus === ApprovalStatus.APPROVED) {
              await assertStudentRegisteredForSubject(user, mf.material.gradeId, mf.material.subjectId);
              authorized = true;
              break;
            }
          } else if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, mf.material.gradeId, mf.material.subjectId);
            authorized = true;
            break;
          }
        }
      }

      if (!authorized && obj.assignmentAttachments.length > 0) {
        for (const asg of obj.assignmentAttachments) {
          if (user.role === UserRole.STUDENT && asg.isPublished) {
            await assertStudentRegisteredForSubject(user, asg.gradeId, asg.subjectId);
            authorized = true;
            break;
          } else if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, asg.gradeId, asg.subjectId);
            authorized = true;
            break;
          }
        }
      }

      if (!authorized && obj.submissionFiles.length > 0) {
        for (const sub of obj.submissionFiles) {
          if (user.role === UserRole.STUDENT && sub.studentId === user.studentId) {
            authorized = true;
            break;
          } else if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, sub.assignment.gradeId, sub.assignment.subjectId);
            authorized = true;
            break;
          }
        }
      }

      if (!authorized && obj.examAttachments.length > 0) {
        for (const ex of obj.examAttachments) {
          if (user.role === UserRole.STUDENT && ex.isPublished && ex.approvalStatus === 'PUBLISHED') {
            await assertStudentRegisteredForSubject(user, ex.gradeId, ex.subjectId);
            authorized = true;
            break;
          } else if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, ex.gradeId, ex.subjectId);
            authorized = true;
            break;
          }
        }
      }

      if (!authorized) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this file');
      }
    }

    const signed = await getAuthorizedDownloadUrl(getBaseUrl(req), obj, disposition);
    await recordAuditLog({
      actorUserId: user.id,
      action: 'FILE_DOWNLOADED',
      entityType: 'StoredObject',
      entityId: obj.id,
      details: { driver: obj.driver, scope: obj.scope, disposition },
      ipAddress: req.ip,
    });
    sendSuccess(res, {
      objectId: obj.id,
      url: signed.url,
      expiresInSeconds: signed.expiresInSeconds,
      fileName: obj.originalName,
      mimeType: obj.mimeType,
      sizeBytes: obj.sizeBytes,
    });
  } catch (err) {
    next(err);
  }
});

// File metadata lookup
router.get('/:objectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const obj = await prisma.storedObject.findUnique({
      where: { id: String(req.params.objectId) },
      include: {
        materialFiles: { include: { material: true } },
        assignmentAttachments: true,
        examAttachments: true,
        submissionFiles: { include: { assignment: true } },
      },
    });
    if (!obj || obj.isDeleted) {
      throw new AppError(404, 'NOT_FOUND', 'File not found');
    }
    const user = req.user!;
    if (user.role !== UserRole.ADMIN && obj.uploadedByUserId !== user.id) {
      let allowed = false;
      for (const mf of obj.materialFiles) {
        if (user.role === UserRole.STUDENT && mf.material.isActive && mf.material.isPublished && mf.material.approvalStatus === ApprovalStatus.APPROVED) {
          await assertStudentRegisteredForSubject(user, mf.material.gradeId, mf.material.subjectId);
          allowed = true;
          break;
        }
        if (user.role === UserRole.TEACHER) {
          await assertTeacherAssigned(user, mf.material.gradeId, mf.material.subjectId);
          allowed = true;
          break;
        }
      }
      if (!allowed) {
        for (const ex of obj.examAttachments) {
          if (user.role === UserRole.STUDENT && ex.isPublished && ex.approvalStatus === 'PUBLISHED') {
            await assertStudentRegisteredForSubject(user, ex.gradeId, ex.subjectId);
            allowed = true;
            break;
          }
          if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, ex.gradeId, ex.subjectId);
            allowed = true;
            break;
          }
        }
      }
      if (!allowed) {
        for (const asg of obj.assignmentAttachments) {
          if (user.role === UserRole.STUDENT && asg.isPublished) {
            await assertStudentRegisteredForSubject(user, asg.gradeId, asg.subjectId);
            allowed = true;
            break;
          }
          if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, asg.gradeId, asg.subjectId);
            allowed = true;
            break;
          }
        }
      }
      if (!allowed) {
        for (const sub of obj.submissionFiles) {
          if (user.role === UserRole.STUDENT && sub.studentId === user.studentId) {
            allowed = true;
            break;
          }
          if (user.role === UserRole.TEACHER) {
            await assertTeacherAssigned(user, sub.assignment.gradeId, sub.assignment.subjectId);
            allowed = true;
            break;
          }
        }
      }
      if (!allowed) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this file metadata');
      }
    }
    sendSuccess(res, {
      id: obj.id,
      driver: obj.driver,
      bucket: obj.bucket,
      originalName: obj.originalName,
      mimeType: obj.mimeType,
      extension: obj.extension,
      sizeBytes: obj.sizeBytes,
      scope: obj.scope,
      gradeId: obj.gradeId,
      subjectId: obj.subjectId,
      moduleId: obj.moduleId,
      topicId: obj.topicId,
      visibility: obj.visibility,
      uploadedByUserId: obj.uploadedByUserId,
      createdAt: obj.createdAt,
      updatedAt: obj.updatedAt,
    });
  } catch (err) {
    next(err);
  }
});

// Safe file version replacement (retains historical record & links replacedByObjectId)
router.post(
  '/:objectId/replace',
  validateBody(z.object({ replacementObjectId: z.string().min(1) })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const oldId = String(req.params.objectId);
      const { replacementObjectId } = req.body as { replacementObjectId: string };
      if (oldId === replacementObjectId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'replacementObjectId must be different from the current file');
      }
      const [oldObj, newObj] = await Promise.all([
        prisma.storedObject.findUnique({ where: { id: oldId } }),
        prisma.storedObject.findUnique({ where: { id: replacementObjectId } }),
      ]);
      if (!oldObj || oldObj.isDeleted) throw new AppError(404, 'NOT_FOUND', 'Original file not found');
      if (!newObj || newObj.isDeleted) throw new AppError(404, 'NOT_FOUND', 'Replacement file not found');
      if (req.user!.role !== UserRole.ADMIN && oldObj.uploadedByUserId !== req.user!.id) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to replace this file');
      }

      const nextVersion = (oldObj.version ?? 1) + 1;
      await prisma.$transaction([
        prisma.storedObject.update({
          where: { id: oldObj.id },
          data: { replacedByObjectId: newObj.id, visibility: 'ARCHIVED' },
        }),
        prisma.storedObject.update({
          where: { id: newObj.id },
          data: { version: nextVersion },
        }),
      ]);

      await recordAuditLog({
        actorUserId: req.user!.id,
        action: 'FILE_REPLACED',
        entityType: 'StoredObject',
        entityId: oldObj.id,
        details: { replacedByObjectId: newObj.id, version: nextVersion },
        ipAddress: req.ip,
      });

      sendSuccess(res, { replaced: true, oldObjectId: oldObj.id, newObjectId: newObj.id, version: nextVersion });
    } catch (err) {
      next(err);
    }
  },
);

// Authorized file deletion (Admin or uploader)
router.delete('/:objectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const obj = await prisma.storedObject.findUnique({ where: { id: String(req.params.objectId) } });
    if (!obj || obj.isDeleted) {
      throw new AppError(404, 'NOT_FOUND', 'File not found');
    }
    if (req.user!.role !== UserRole.ADMIN && obj.uploadedByUserId !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to delete this file');
    }
    await deleteStoredObject(obj.id);
    await recordAuditLog({
      actorUserId: req.user!.id,
      action: 'FILE_DELETED',
      entityType: 'StoredObject',
      entityId: obj.id,
      details: { driver: obj.driver, storageKey: obj.storageKey, originalName: obj.originalName },
      ipAddress: req.ip,
    });
    sendSuccess(res, { deleted: true, objectId: obj.id });
  } catch (err) {
    next(err);
  }
});

export default router;
