import { Readable } from 'stream';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env';
import { AppError } from '../../utils/apiResponse';

export interface B2Config {
  bucket: string;
  endpoint: string;
  region: string;
  keyId: string;
  applicationKey: string;
  signedUrlTtlSeconds: number;
  maxFileSizeMb: number;
  multipartThresholdMb: number;
}

export function isB2DriverEnabled(): boolean {
  return env.STORAGE_DRIVER === 'b2';
}

export function hasB2Credentials(): boolean {
  return Boolean(
    env.B2_BUCKET_NAME.trim() &&
      env.B2_ENDPOINT.trim() &&
      env.B2_REGION.trim() &&
      env.B2_KEY_ID.trim() &&
      env.B2_APPLICATION_KEY.trim(),
  );
}

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeB2Endpoint(rawEndpoint: string, bucket?: string): string {
  let clean = stripQuotes(rawEndpoint).replace(/\/+$/, '');
  if (!clean) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  const cleanBucket = bucket ? stripQuotes(bucket) : '';
  if (cleanBucket && clean.endsWith(`/${cleanBucket}`)) {
    clean = clean.slice(0, -(cleanBucket.length + 1));
  }
  return clean;
}

export function getB2Config(overrides?: Partial<B2Config>): B2Config {
  const bucket = stripQuotes(overrides?.bucket ?? env.B2_BUCKET_NAME);
  const region = stripQuotes(overrides?.region ?? env.B2_REGION);
  const keyId = stripQuotes(overrides?.keyId ?? env.B2_KEY_ID);
  const applicationKey = stripQuotes(overrides?.applicationKey ?? env.B2_APPLICATION_KEY);
  const endpoint = normalizeB2Endpoint(overrides?.endpoint ?? env.B2_ENDPOINT, bucket);
  const signedUrlTtlSeconds = overrides?.signedUrlTtlSeconds ?? env.B2_SIGNED_URL_TTL_SECONDS;
  const maxFileSizeMb = overrides?.maxFileSizeMb ?? env.B2_MAX_FILE_SIZE_MB;
  const multipartThresholdMb = overrides?.multipartThresholdMb ?? env.B2_MULTIPART_THRESHOLD_MB;

  if (!bucket || !endpoint || !region || !keyId || !applicationKey) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Backblaze B2 credentials are not configured in environment variables',
    );
  }

  let parsed: URL;
  try {
    if (/[<>\s]/.test(endpoint)) throw new Error('placeholder');
    parsed = new URL(endpoint);
  } catch {
    throw new AppError(
      503,
      'STORAGE_CONFIG_INVALID',
      'Backblaze B2 endpoint URL is invalid. Verify B2_ENDPOINT in backend .env (must be a valid https:// URL without quotes or placeholders).',
    );
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
    throw new AppError(
      503,
      'STORAGE_CONFIG_INVALID',
      'Backblaze B2 endpoint URL must use https:// and include a valid hostname.',
    );
  }

  return {
    bucket,
    endpoint,
    region,
    keyId,
    applicationKey,
    signedUrlTtlSeconds,
    maxFileSizeMb,
    multipartThresholdMb,
  };
}

let cachedClient: S3Client | null = null;
let cachedSignature = '';

export function createB2S3Client(overrides?: Partial<B2Config>): { client: S3Client; config: B2Config } {
  const config = getB2Config(overrides);
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: {
      accessKeyId: config.keyId,
      secretAccessKey: config.applicationKey,
    },
    forcePathStyle: true,
    // Keep checksum headers off unless required so presigned PUT URLs from mobile work cleanly with Backblaze B2.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, config };
}

export function getB2Client(): { client: S3Client; config: B2Config } {
  const config = getB2Config();
  const signature = `${config.endpoint}|${config.region}|${config.bucket}|${config.keyId.slice(0, 6)}`;
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = createB2S3Client(config).client;
    cachedSignature = signature;
  }
  return { client: cachedClient, config };
}

export function resetB2ClientCache(): void {
  cachedClient?.destroy();
  cachedClient = null;
  cachedSignature = '';
}

function buildContentDisposition(disposition: 'inline' | 'attachment', originalName?: string): string | undefined {
  if (!originalName) return disposition;
  const safeAscii = originalName.replace(/["\\\r\n]/g, '_');
  const encoded = encodeURIComponent(originalName);
  return `${disposition}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

export async function b2HeadBucket(): Promise<{ bucket: string; endpoint: string; region: string }> {
  const { client, config } = getB2Client();
  await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
  return { bucket: config.bucket, endpoint: config.endpoint, region: config.region };
}

export async function b2ListObjects(options?: { prefix?: string; maxKeys?: number }) {
  const { client, config } = getB2Client();
  const res = await client.send(
    new ListObjectsV2Command({
      Bucket: config.bucket,
      ...(options?.prefix ? { Prefix: options.prefix } : {}),
      MaxKeys: options?.maxKeys ?? 50,
    }),
  );
  return {
    keyCount: res.KeyCount ?? 0,
    objects: (res.Contents ?? []).map((item) => ({
      key: item.Key ?? '',
      sizeBytes: item.Size ?? 0,
      lastModified: item.LastModified ?? null,
      etag: item.ETag ?? null,
    })),
  };
}

export async function b2PutObject(
  storageKey: string,
  body: Buffer | Uint8Array | string,
  contentType: string,
): Promise<{ etag: string | null; bucket: string }> {
  const { client, config } = getB2Client();
  const res = await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: storageKey,
      Body: body,
      ContentType: contentType,
    }),
  );
  return { etag: res.ETag ?? null, bucket: config.bucket };
}

/**
 * Streams a file/Buffer to Backblaze B2 using @aws-sdk/lib-storage Upload (auto-multipart for large payloads).
 */
export async function b2UploadStream(options: {
  storageKey: string;
  body: Readable | Buffer | Uint8Array;
  contentType: string;
  partSizeBytes?: number;
  queueSize?: number;
  onProgress?: (loadedBytes: number, totalBytes?: number) => void;
}): Promise<{ etag: string | null; bucket: string; location?: string }> {
  const { client, config } = getB2Client();
  const partSize = Math.max(5 * 1024 * 1024, options.partSizeBytes ?? env.MULTIPART_PART_SIZE_MB * 1024 * 1024);

  const upload = new Upload({
    client,
    params: {
      Bucket: config.bucket,
      Key: options.storageKey,
      Body: options.body,
      ContentType: options.contentType,
    },
    partSize,
    queueSize: options.queueSize ?? 3,
    leavePartsOnError: false,
  });

  if (options.onProgress) {
    upload.on('httpUploadProgress', (progress) => {
      options.onProgress?.(progress.loaded ?? 0, progress.total);
    });
  }

  const result = await upload.done();
  return {
    etag: result.ETag ?? null,
    bucket: config.bucket,
    location: result.Location,
  };
}

export async function b2HeadObject(
  storageKey: string,
): Promise<{ exists: boolean; contentLength: number; etag: string | null; contentType: string | null }> {
  const { client, config } = getB2Client();
  try {
    const res = await client.send(
      new HeadObjectCommand({
        Bucket: config.bucket,
        Key: storageKey,
      }),
    );
    return {
      exists: true,
      contentLength: res.ContentLength ?? 0,
      etag: res.ETag ?? null,
      contentType: res.ContentType ?? null,
    };
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchKey') {
      return { exists: false, contentLength: 0, etag: null, contentType: null };
    }
    throw err;
  }
}

export async function b2GetObjectStream(storageKey: string): Promise<{
  stream: Readable;
  contentType: string | null;
  contentLength: number | null;
}> {
  const { client, config } = getB2Client();
  const res = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: storageKey }));
  if (!res.Body) {
    throw new AppError(404, 'NOT_FOUND', 'Stored object body not found');
  }
  return {
    stream: res.Body as Readable,
    contentType: res.ContentType ?? null,
    contentLength: res.ContentLength ?? null,
  };
}

export async function b2DeleteObject(storageKey: string): Promise<void> {
  const { client, config } = getB2Client();
  await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: storageKey }));
}

export async function b2PresignPutUrl(
  storageKey: string,
  contentType: string,
  expiresInSeconds?: number,
): Promise<string> {
  const { client, config } = getB2Client();
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: storageKey,
    ContentType: contentType,
  });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds ?? config.signedUrlTtlSeconds });
}

export async function b2PresignDownloadUrl(
  storageKey: string,
  options?: {
    originalName?: string;
    mimeType?: string;
    disposition?: 'inline' | 'attachment';
    expiresInSeconds?: number;
  },
): Promise<string> {
  const { client, config } = getB2Client();
  const command = new GetObjectCommand({
    Bucket: config.bucket,
    Key: storageKey,
    ResponseContentDisposition: buildContentDisposition(options?.disposition ?? 'attachment', options?.originalName),
    ...(options?.mimeType ? { ResponseContentType: options.mimeType } : {}),
  });
  return getSignedUrl(client, command, { expiresIn: options?.expiresInSeconds ?? config.signedUrlTtlSeconds });
}

export async function b2CreateMultipartUpload(
  storageKey: string,
  contentType: string,
): Promise<{ uploadId: string; bucket: string }> {
  const { client, config } = getB2Client();
  const res = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: config.bucket,
      Key: storageKey,
      ContentType: contentType,
    }),
  );
  if (!res.UploadId) {
    throw new AppError(502, 'STORAGE_ERROR', 'Backblaze B2 did not return an UploadId');
  }
  return { uploadId: res.UploadId, bucket: config.bucket };
}

export async function b2PresignUploadPart(
  storageKey: string,
  uploadId: string,
  partNumber: number,
  expiresInSeconds?: number,
): Promise<string> {
  const { client, config } = getB2Client();
  const command = new UploadPartCommand({
    Bucket: config.bucket,
    Key: storageKey,
    UploadId: uploadId,
    PartNumber: partNumber,
  });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds ?? config.signedUrlTtlSeconds });
}

export async function b2ListUploadedParts(
  storageKey: string,
  uploadId: string,
): Promise<Array<{ partNumber: number; etag: string; sizeBytes: number }>> {
  const { client, config } = getB2Client();
  const parts: Array<{ partNumber: number; etag: string; sizeBytes: number }> = [];
  let marker: string | undefined;

  do {
    const res = await client.send(
      new ListPartsCommand({
        Bucket: config.bucket,
        Key: storageKey,
        UploadId: uploadId,
        ...(marker ? { PartNumberMarker: marker } : {}),
      }),
    );
    for (const p of res.Parts ?? []) {
      if (p.PartNumber != null && p.ETag) {
        parts.push({
          partNumber: p.PartNumber,
          etag: p.ETag,
          sizeBytes: p.Size ?? 0,
        });
      }
    }
    marker = res.IsTruncated && res.NextPartNumberMarker ? String(res.NextPartNumberMarker) : undefined;
  } while (marker);

  return parts;
}

export async function b2CompleteMultipartUpload(
  storageKey: string,
  uploadId: string,
  parts: Array<{ partNumber: number; etag: string }>,
): Promise<{ etag: string | null }> {
  const { client, config } = getB2Client();
  const sorted = [...parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((p) => ({
      PartNumber: p.partNumber,
      ETag: p.etag.startsWith('"') ? p.etag : `"${p.etag}"`,
    }));

  const res = await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: config.bucket,
      Key: storageKey,
      UploadId: uploadId,
      MultipartUpload: { Parts: sorted },
    }),
  );
  return { etag: res.ETag ?? null };
}

export async function b2AbortMultipartUpload(storageKey: string, uploadId: string): Promise<void> {
  const { client, config } = getB2Client();
  await client.send(
    new AbortMultipartUploadCommand({
      Bucket: config.bucket,
      Key: storageKey,
      UploadId: uploadId,
    }),
  );
}
