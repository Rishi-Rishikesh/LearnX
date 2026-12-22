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
  STORAGE_DRIVER: z.enum(['local', 's3', 'r2']).default('local'),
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
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed. Check .env against .env.example.');
}

export const env = parsed.data;
