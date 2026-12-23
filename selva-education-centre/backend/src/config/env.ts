import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('*'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
  STORAGE_DRIVER: z.enum(['local', 's3', 'r2', 'b2']).default('local'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_PDF_SIZE_MB: z.coerce.number().positive().default(100),
  MAX_DOC_SIZE_MB: z.coerce.number().positive().default(100),
  MAX_DOCX_SIZE_MB: z.coerce.number().positive().default(100),
  MAX_PPT_SIZE_MB: z.coerce.number().positive().default(150),
  MAX_IMAGE_SIZE_MB: z.coerce.number().positive().default(20),
  MAX_VIDEO_SIZE_MB: z.coerce.number().positive().default(500),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(500),
  MULTIPART_THRESHOLD_MB: z.coerce.number().positive().default(10),
  MULTIPART_PART_SIZE_MB: z.coerce.number().int().min(5).max(100).default(10),
  // Backblaze B2 (S3-compatible API)
  B2_BUCKET_NAME: z.string().optional().default(''),
  B2_ENDPOINT: z.string().optional().default(''),
  B2_REGION: z.string().optional().default(''),
  B2_KEY_ID: z.string().optional().default(''),
  B2_APPLICATION_KEY: z.string().optional().default(''),
  B2_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(1024),
  B2_MULTIPART_THRESHOLD_MB: z.coerce.number().positive().default(100),
  B2_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  // Cloudflare R2 (deferred by default until R2_ENABLED=true)
  R2_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET_NAME: z.string().optional().default(''),
  R2_ENDPOINT: z.string().optional().default(''),
  R2_REGION: z.string().optional().default('auto'),
  R2_PUBLIC_BASE_URL: z.string().optional().default(''),
  R2_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']).optional(),
  ENABLE_API_DOCS: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  FCM_SERVICE_ACCOUNT_PATH: z.string().optional().default(''),
  // Cloudinary (profile avatars — never expose API secret to mobile)
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_MAX_AVATAR_MB: z.coerce.number().positive().default(5),
  // SMTP & Registration Security (optional; falls back to safe dev console notice when SMTP_HOST is empty)
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('Selva Education Centre <no-reply@selvaeducation.lk>'),
  EMAIL_OTP_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  APPLICATION_TOKEN_EXPIRES_IN: z.string().default('2h'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed. Check .env against .env.example.');
}

if (parsed.data.STORAGE_DRIVER === 'b2') {
  const missing: string[] = [];
  if (!parsed.data.B2_BUCKET_NAME.trim()) missing.push('B2_BUCKET_NAME');
  if (!parsed.data.B2_ENDPOINT.trim()) missing.push('B2_ENDPOINT');
  if (!parsed.data.B2_REGION.trim()) missing.push('B2_REGION');
  if (!parsed.data.B2_KEY_ID.trim()) missing.push('B2_KEY_ID');
  if (!parsed.data.B2_APPLICATION_KEY.trim()) missing.push('B2_APPLICATION_KEY');
  if (missing.length > 0) {
    console.error('Missing required Backblaze B2 environment variables:', missing);
    throw new Error(`Backblaze B2 configuration incomplete. Missing: ${missing.join(', ')}`);
  }
}

function isValidEndpointUrl(raw: string): boolean {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return false;
  const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    if (/[<>\s]/.test(normalized)) return false;
    const url = new URL(normalized);
    return (url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

if (
  parsed.data.NODE_ENV !== 'test' &&
  (parsed.data.STORAGE_DRIVER === 'r2' || parsed.data.STORAGE_DRIVER === 's3')
) {
  if (!parsed.data.R2_ENABLED) {
    const b2Ready =
      Boolean(parsed.data.B2_BUCKET_NAME.trim()) &&
      Boolean(parsed.data.B2_REGION.trim()) &&
      Boolean(parsed.data.B2_KEY_ID.trim()) &&
      Boolean(parsed.data.B2_APPLICATION_KEY.trim()) &&
      isValidEndpointUrl(parsed.data.B2_ENDPOINT);
    const fallbackDriver = b2Ready ? 'b2' : 'local';
    console.warn(
      `Cloudflare R2 is deferred (R2_ENABLED is not true); using STORAGE_DRIVER=${fallbackDriver} instead.`,
    );
    parsed.data.STORAGE_DRIVER = fallbackDriver;
  } else {
    const missing: string[] = [];
    if (!parsed.data.R2_BUCKET_NAME.trim()) missing.push('R2_BUCKET_NAME');
    if (!parsed.data.R2_ACCESS_KEY_ID.trim()) missing.push('R2_ACCESS_KEY_ID');
    if (!parsed.data.R2_SECRET_ACCESS_KEY.trim()) missing.push('R2_SECRET_ACCESS_KEY');
    if (!parsed.data.R2_ENDPOINT.trim() && !parsed.data.R2_ACCOUNT_ID.trim()) {
      missing.push('R2_ENDPOINT or R2_ACCOUNT_ID');
    }
    if (missing.length > 0) {
      console.error('Missing required Cloudflare R2 environment variables:', missing);
      throw new Error(`Cloudflare R2 configuration incomplete. Missing: ${missing.join(', ')}`);
    }
    const rawEndpoint =
      parsed.data.R2_ENDPOINT.trim().replace(/^["']|["']$/g, '') ||
      `https://${parsed.data.R2_ACCOUNT_ID.trim().replace(/^["']|["']$/g, '')}.r2.cloudflarestorage.com`;
    if (!isValidEndpointUrl(rawEndpoint)) {
      console.error('Invalid Cloudflare R2 endpoint URL syntax (check R2_ENDPOINT / R2_ACCOUNT_ID).');
      throw new Error('Cloudflare R2 endpoint URL is invalid. Use a valid https:// URL without quotes or placeholders.');
    }
  }
}

export const env = parsed.data;
