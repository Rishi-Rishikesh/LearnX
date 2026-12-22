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
  // Cloudflare R2 (legacy optional fallback)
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

export const env = parsed.data;
