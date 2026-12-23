import crypto from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../../utils/apiResponse';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  signedUrlTtlSeconds: number;
}

export function isR2DriverEnabled(): boolean {
  return env.STORAGE_DRIVER === 'r2' || env.STORAGE_DRIVER === 's3';
}

export function stripWrappingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeR2Endpoint(rawEndpoint: string, bucket: string): string {
  let clean = stripWrappingQuotes(rawEndpoint);
  if (!clean) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  clean = clean.replace(/\/+$/, '');
  const cleanBucket = stripWrappingQuotes(bucket);
  if (cleanBucket && clean.endsWith(`/${cleanBucket}`)) {
    clean = clean.slice(0, -(cleanBucket.length + 1));
  }
  return clean;
}

export function validateStorageEndpointUrl(endpoint: string, providerLabel: string): URL {
  if (!endpoint || /[<>\s]/.test(endpoint)) {
    throw new AppError(
      503,
      'STORAGE_CONFIG_INVALID',
      `${providerLabel} endpoint URL is invalid. Verify endpoint/account configuration in backend .env (must be a valid https:// URL without quotes or placeholders).`,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new AppError(
      503,
      'STORAGE_CONFIG_INVALID',
      `${providerLabel} endpoint URL is invalid. Verify endpoint/account configuration in backend .env (must be a valid https:// URL without quotes or placeholders).`,
    );
  }
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
    throw new AppError(
      503,
      'STORAGE_CONFIG_INVALID',
      `${providerLabel} endpoint URL must use https:// (or http:// for local testing) and include a valid hostname.`,
    );
  }
  return parsed;
}

export function getR2Config(overrides?: Partial<R2Config>): R2Config {
  const bucket = stripWrappingQuotes(overrides?.bucket ?? env.R2_BUCKET_NAME);
  const accessKeyId = stripWrappingQuotes(overrides?.accessKeyId ?? env.R2_ACCESS_KEY_ID);
  const secretAccessKey = stripWrappingQuotes(overrides?.secretAccessKey ?? env.R2_SECRET_ACCESS_KEY);
  const region = stripWrappingQuotes(overrides?.region ?? env.R2_REGION ?? 'auto') || 'auto';
  const signedUrlTtlSeconds = overrides?.signedUrlTtlSeconds ?? env.R2_SIGNED_URL_TTL_SECONDS;
  const accountId = stripWrappingQuotes(env.R2_ACCOUNT_ID);
  const overrideOrEnvEndpoint = stripWrappingQuotes(overrides?.endpoint ?? env.R2_ENDPOINT);

  const rawEndpoint =
    overrideOrEnvEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  const endpoint = normalizeR2Endpoint(rawEndpoint, bucket);

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Cloudflare R2 credentials are not configured in environment variables',
    );
  }

  validateStorageEndpointUrl(endpoint, 'Cloudflare R2');

  return { endpoint, bucket, accessKeyId, secretAccessKey, region, signedUrlTtlSeconds };
}

export function encodeRfc3986(input: string): string {
  return encodeURIComponent(input).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function sha256Hex(data: Buffer | Uint8Array | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function deriveSigningKey(secretAccessKey: string, dateStamp: string, region: string, service = 's3'): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function buildCanonicalUri(bucket: string, storageKey: string): string {
  const cleanKey = storageKey.replace(/^\/+/, '');
  const segments = [bucket, ...cleanKey.split('/').filter(Boolean)];
  return `/${segments.map(encodeRfc3986).join('/')}`;
}

function buildCanonicalQueryString(params: Record<string, string>): string {
  return Object.keys(params)
    .sort((a, b) => {
      const ea = encodeRfc3986(a);
      const eb = encodeRfc3986(b);
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    })
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(params[k])}`)
    .join('&');
}

export function presignR2Url(opts: {
  method: 'GET' | 'PUT';
  storageKey: string;
  expiresInSeconds?: number;
  queryParams?: Record<string, string>;
  now?: Date;
  config?: R2Config;
}): string {
  const cfg = opts.config ?? getR2Config();
  const normalizedEndpoint = normalizeR2Endpoint(cfg.endpoint, cfg.bucket);
  const parsedEndpoint = validateStorageEndpointUrl(normalizedEndpoint, 'Cloudflare R2');
  const host = parsedEndpoint.host;
  const now = opts.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const expires = Math.max(60, Math.min(7 * 24 * 3600, opts.expiresInSeconds ?? cfg.signedUrlTtlSeconds));
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const query: Record<string, string> = {
    ...(opts.queryParams ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalUri = buildCanonicalUri(cfg.bucket, opts.storageKey);
  const canonicalQuery = buildCanonicalQueryString(query);
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    opts.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, 's3');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  return `${parsedEndpoint.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function signedR2Fetch(opts: {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  storageKey: string;
  queryParams?: Record<string, string>;
  headers?: Record<string, string>;
  body?: Buffer | Uint8Array | string;
  now?: Date;
  config?: R2Config;
}): Promise<Response> {
  const cfg = opts.config ?? getR2Config();
  const normalizedEndpoint = normalizeR2Endpoint(cfg.endpoint, cfg.bucket);
  const parsedEndpoint = validateStorageEndpointUrl(normalizedEndpoint, 'Cloudflare R2');
  const host = parsedEndpoint.host;
  const now = opts.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const payloadHash = sha256Hex(opts.body ?? '');
  const headerEntries: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  if (opts.headers) {
    for (const [k, v] of Object.entries(opts.headers)) {
      headerEntries[k.toLowerCase().trim()] = v.trim();
    }
  }

  const sortedHeaderNames = Object.keys(headerEntries).sort();
  const canonicalHeaders = sortedHeaderNames.map((k) => `${k}:${headerEntries[k]}\n`).join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalUri = buildCanonicalUri(cfg.bucket, opts.storageKey);
  const canonicalQuery = opts.queryParams ? buildCanonicalQueryString(opts.queryParams) : '';

  const canonicalRequest = [
    opts.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, 's3');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders: Record<string, string> = { ...headerEntries, Authorization: authorization };
  delete fetchHeaders.host; // let fetch set Host header cleanly

  const url = `${parsedEndpoint.origin}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
  const fetchBody =
    opts.body === undefined
      ? undefined
      : typeof opts.body === 'string'
        ? opts.body
        : new Uint8Array(opts.body);

  return fetch(url, {
    method: opts.method,
    headers: fetchHeaders,
    body: fetchBody,
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractXmlTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

export async function r2PutObject(
  storageKey: string,
  body: Buffer,
  contentType: string,
  config?: R2Config,
): Promise<{ etag: string | null }> {
  const res = await signedR2Fetch({
    method: 'PUT',
    storageKey,
    headers: { 'content-type': contentType },
    body,
    config,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AppError(502, 'STORAGE_ERROR', `R2 upload failed (HTTP ${res.status})`, { detail: errText.slice(0, 400) });
  }
  return { etag: res.headers.get('etag') };
}

export async function r2HeadObject(
  storageKey: string,
  config?: R2Config,
): Promise<{ exists: boolean; sizeBytes: number; contentType: string | null; etag: string | null }> {
  const res = await signedR2Fetch({
    method: 'HEAD',
    storageKey,
    config,
  });
  if (res.status === 404) {
    return { exists: false, sizeBytes: 0, contentType: null, etag: null };
  }
  if (!res.ok) {
    throw new AppError(502, 'STORAGE_ERROR', `R2 HEAD failed (HTTP ${res.status})`);
  }
  const lenHeader = res.headers.get('content-length');
  return {
    exists: true,
    sizeBytes: lenHeader ? Number(lenHeader) : 0,
    contentType: res.headers.get('content-type'),
    etag: res.headers.get('etag'),
  };
}

export async function r2DeleteObject(storageKey: string, config?: R2Config): Promise<void> {
  const res = await signedR2Fetch({
    method: 'DELETE',
    storageKey,
    config,
  });
  if (!res.ok && res.status !== 404 && res.status !== 204) {
    throw new AppError(502, 'STORAGE_ERROR', `R2 DELETE failed (HTTP ${res.status})`);
  }
}

export async function r2CreateMultipartUpload(
  storageKey: string,
  contentType: string,
  config?: R2Config,
): Promise<{ uploadId: string }> {
  const res = await signedR2Fetch({
    method: 'POST',
    storageKey,
    queryParams: { uploads: '' },
    headers: { 'content-type': contentType },
    config,
  });
  const xml = await res.text().catch(() => '');
  if (!res.ok) {
    throw new AppError(502, 'STORAGE_ERROR', `R2 CreateMultipartUpload failed (HTTP ${res.status})`, {
      detail: xml.slice(0, 400),
    });
  }
  const uploadId = extractXmlTag(xml, 'UploadId');
  if (!uploadId) {
    throw new AppError(502, 'STORAGE_ERROR', 'R2 did not return an UploadId');
  }
  return { uploadId };
}

export function r2PresignUploadPart(
  storageKey: string,
  uploadId: string,
  partNumber: number,
  expiresInSeconds?: number,
  config?: R2Config,
): string {
  return presignR2Url({
    method: 'PUT',
    storageKey,
    expiresInSeconds,
    queryParams: {
      partNumber: String(partNumber),
      uploadId,
    },
    config,
  });
}

export async function r2ListUploadedParts(
  storageKey: string,
  uploadId: string,
  config?: R2Config,
): Promise<Array<{ partNumber: number; etag: string; sizeBytes: number }>> {
  const res = await signedR2Fetch({
    method: 'GET',
    storageKey,
    queryParams: { uploadId },
    config,
  });
  const xml = await res.text().catch(() => '');
  if (!res.ok) {
    throw new AppError(502, 'STORAGE_ERROR', `R2 ListParts failed (HTTP ${res.status})`, {
      detail: xml.slice(0, 400),
    });
  }

  const parts: Array<{ partNumber: number; etag: string; sizeBytes: number }> = [];
  const partBlocks = xml.match(/<Part>[\s\S]*?<\/Part>/gi) ?? [];
  for (const block of partBlocks) {
    const pn = Number(extractXmlTag(block, 'PartNumber'));
    const etag = extractXmlTag(block, 'ETag') ?? '';
    const sizeBytes = Number(extractXmlTag(block, 'Size') ?? 0);
    if (Number.isInteger(pn) && pn > 0 && etag) {
      parts.push({ partNumber: pn, etag, sizeBytes });
    }
  }
  return parts.sort((a, b) => a.partNumber - b.partNumber);
}

export async function r2CompleteMultipartUpload(
  storageKey: string,
  uploadId: string,
  parts: Array<{ partNumber: number; etag: string }>,
  config?: R2Config,
): Promise<{ etag: string | null }> {
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  const xmlBody = [
    '<CompleteMultipartUpload>',
    ...sorted.map((p) => {
      const normalizedEtag = p.etag.startsWith('"') ? p.etag : `"${p.etag}"`;
      return `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${escapeXml(normalizedEtag)}</ETag></Part>`;
    }),
    '</CompleteMultipartUpload>',
  ].join('');

  const res = await signedR2Fetch({
    method: 'POST',
    storageKey,
    queryParams: { uploadId },
    headers: { 'content-type': 'application/xml' },
    body: xmlBody,
    config,
  });
  const xml = await res.text().catch(() => '');
  // S3/R2 can return HTTP 200 with an <Error> body during CompleteMultipartUpload
  if (!res.ok || /<Error>/i.test(xml)) {
    const code = extractXmlTag(xml, 'Code') ?? 'UNKNOWN';
    const message = extractXmlTag(xml, 'Message') ?? `HTTP ${res.status}`;
    throw new AppError(502, 'STORAGE_ERROR', `R2 CompleteMultipartUpload failed: ${code} - ${message}`);
  }

  return { etag: extractXmlTag(xml, 'ETag') ?? res.headers.get('etag') };
}

export async function r2AbortMultipartUpload(
  storageKey: string,
  uploadId: string,
  config?: R2Config,
): Promise<void> {
  const res = await signedR2Fetch({
    method: 'DELETE',
    storageKey,
    queryParams: { uploadId },
    config,
  });
  if (!res.ok && res.status !== 404 && res.status !== 204) {
    throw new AppError(502, 'STORAGE_ERROR', `R2 AbortMultipartUpload failed (HTTP ${res.status})`);
  }
}

export function r2PresignDownloadUrl(
  storageKey: string,
  opts: {
    originalName: string;
    mimeType: string;
    disposition?: 'inline' | 'attachment';
    expiresInSeconds?: number;
    config?: R2Config;
  },
): string {
  const disp = opts.disposition ?? 'attachment';
  const safeName = opts.originalName.replace(/["\\\r\n]/g, '_');
  return presignR2Url({
    method: 'GET',
    storageKey,
    expiresInSeconds: opts.expiresInSeconds,
    queryParams: {
      'response-content-disposition': `${disp}; filename="${safeName}"`,
      'response-content-type': opts.mimeType,
    },
    config: opts.config,
  });
}
