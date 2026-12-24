import { UserRole } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import { AppError } from '../../utils/apiResponse';

const ROLE_FOLDER_MAP: Record<UserRole, string> = {
  [UserRole.STUDENT]: 'profiles/students',
  [UserRole.TEACHER]: 'profiles/teachers',
  [UserRole.ADMIN]: 'profiles/admins',
};

export function getCloudinaryFolderForRole(role: UserRole): string {
  return ROLE_FOLDER_MAP[role];
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME.trim() &&
      env.CLOUDINARY_API_KEY.trim() &&
      env.CLOUDINARY_API_SECRET.trim(),
  );
}

let configuredSignature = '';

function ensureCloudinaryConfigured(): void {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'CLOUDINARY_NOT_CONFIGURED',
      'Cloudinary credentials are not configured in backend environment variables',
    );
  }
  const sig = `${env.CLOUDINARY_CLOUD_NAME.trim()}|${env.CLOUDINARY_API_KEY.trim().slice(0, 4)}`;
  if (configuredSignature !== sig) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME.trim(),
      api_key: env.CLOUDINARY_API_KEY.trim(),
      api_secret: env.CLOUDINARY_API_SECRET.trim(),
      secure: true,
    });
    configuredSignature = sig;
  }
}

export type CloudinaryMediaFolder =
  | 'exams/diagrams'
  | 'assignments/references'
  | 'assignments/submissions'
  | 'lessons/diagrams'
  | 'lessons/resources';

export interface UploadedAvatarResult {
  secureUrl: string;
  publicId: string;
  folder: string;
}

export interface UploadedAcademicImageResult {
  secureUrl: string;
  publicId: string;
  folder: CloudinaryMediaFolder;
  width?: number;
  height?: number;
  bytes?: number;
  format?: string;
}

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function assertValidImageMagicBytes(buffer: Buffer): void {
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file is not a valid JPEG, PNG, or WEBP image');
  }
}

export function validateAcademicImageBuffer(buffer: Buffer, declaredMime?: string, maxMb = 10): void {
  const maxBytes = maxMb * 1024 * 1024;
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Image file is empty');
  }
  if (buffer.length > maxBytes) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Image exceeds maximum allowed size (${maxMb} MB)`);
  }
  if (declaredMime && !ALLOWED_AVATAR_MIMES.has(declaredMime.toLowerCase())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only JPG, PNG, and WEBP images are allowed');
  }
  assertValidImageMagicBytes(buffer);
}

export function validateAvatarBuffer(buffer: Buffer, declaredMime?: string): void {
  const maxBytes = env.CLOUDINARY_MAX_AVATAR_MB * 1024 * 1024;
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Avatar image file is empty');
  }
  if (buffer.length > maxBytes) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `Avatar image exceeds maximum allowed size (${env.CLOUDINARY_MAX_AVATAR_MB} MB)`,
    );
  }
  if (declaredMime && !ALLOWED_AVATAR_MIMES.has(declaredMime.toLowerCase())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only JPG, PNG, and WEBP images are allowed for profile pictures');
  }
  assertValidImageMagicBytes(buffer);
}

export async function uploadProfileAvatarToCloudinary(
  buffer: Buffer,
  role: UserRole,
  userId: string,
): Promise<UploadedAvatarResult> {
  ensureCloudinaryConfigured();
  const folder = getCloudinaryFolderForRole(role);
  const publicIdBase = `${userId}_${Date.now()}`;

  return new Promise<UploadedAvatarResult>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicIdBase,
        resource_type: 'image',
        overwrite: false,
        transformation: [
          { width: 512, height: 512, crop: 'fill', gravity: 'face' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      },
      (error, result) => {
        if (error || !result?.secure_url || !result?.public_id) {
          reject(
            new AppError(
              502,
              'CLOUDINARY_UPLOAD_FAILED',
              error?.message || 'Failed to upload profile image to Cloudinary',
            ),
          );
          return;
        }
        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          folder,
        });
      },
    );
    uploadStream.end(buffer);
  });
}

const ACADEMIC_IMAGE_MAX_WIDTH: Record<CloudinaryMediaFolder, number> = {
  'exams/diagrams': 1600,
  'assignments/references': 1600,
  'assignments/submissions': 1800,
  'lessons/diagrams': 1600,
  'lessons/resources': 1600,
};

export async function uploadAcademicImageToCloudinary(
  buffer: Buffer,
  folder: CloudinaryMediaFolder,
  ownerId: string,
  options?: { maxWidth?: number; declaredMime?: string; maxMb?: number },
): Promise<UploadedAcademicImageResult> {
  validateAcademicImageBuffer(buffer, options?.declaredMime, options?.maxMb ?? 10);
  ensureCloudinaryConfigured();

  const maxWidth = options?.maxWidth ?? ACADEMIC_IMAGE_MAX_WIDTH[folder];
  const publicIdBase = `${ownerId}_${Date.now()}`;

  return new Promise<UploadedAcademicImageResult>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicIdBase,
        resource_type: 'image',
        overwrite: false,
        transformation: [
          { width: maxWidth, crop: 'limit' },
          { quality: 'auto:good', fetch_format: 'auto' },
        ],
      },
      (error, result) => {
        if (error || !result?.secure_url || !result?.public_id) {
          reject(
            new AppError(
              502,
              'CLOUDINARY_UPLOAD_FAILED',
              error?.message || 'Failed to upload image to Cloudinary',
            ),
          );
          return;
        }
        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          folder,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          format: result.format,
        });
      },
    );
    uploadStream.end(buffer);
  });
}

export async function destroyCloudinaryAvatar(publicId?: string | null): Promise<void> {
  if (!publicId || !isCloudinaryConfigured()) return;
  ensureCloudinaryConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  } catch {
    // Do not fail the user request if old asset cleanup fails after DB update succeeded
  }
}

export const destroyCloudinaryAsset = destroyCloudinaryAvatar;
