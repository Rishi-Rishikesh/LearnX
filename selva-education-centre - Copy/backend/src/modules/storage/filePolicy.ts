import crypto from 'crypto';
import path from 'path';
import { MaterialFileType, StorageScope } from '@prisma/client';
import { env } from '../../config/env';
import { AppError } from '../../utils/apiResponse';

export interface FileTypeRule {
  extension: string;
  canonicalMime: string;
  acceptedMimes: string[];
  materialFileType: MaterialFileType;
  maxSizeMb: () => number;
}

const FILE_TYPE_RULES: Record<string, FileTypeRule> = {
  '.pdf': {
    extension: '.pdf',
    canonicalMime: 'application/pdf',
    acceptedMimes: ['application/pdf', 'application/x-pdf'],
    materialFileType: MaterialFileType.PDF,
    maxSizeMb: () => env.MAX_PDF_SIZE_MB,
  },
  '.doc': {
    extension: '.doc',
    canonicalMime: 'application/msword',
    acceptedMimes: ['application/msword', 'application/vnd.ms-word'],
    materialFileType: MaterialFileType.DOCUMENT,
    maxSizeMb: () => Math.max(env.MAX_DOC_SIZE_MB, env.MAX_DOCX_SIZE_MB),
  },
  '.docx': {
    extension: '.docx',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedMimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    materialFileType: MaterialFileType.DOCUMENT,
    maxSizeMb: () => Math.max(env.MAX_DOC_SIZE_MB, env.MAX_DOCX_SIZE_MB),
  },
  '.ppt': {
    extension: '.ppt',
    canonicalMime: 'application/vnd.ms-powerpoint',
    acceptedMimes: ['application/vnd.ms-powerpoint', 'application/mspowerpoint'],
    materialFileType: MaterialFileType.PRESENTATION,
    maxSizeMb: () => env.MAX_PPT_SIZE_MB,
  },
  '.pptx': {
    extension: '.pptx',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    acceptedMimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    materialFileType: MaterialFileType.PRESENTATION,
    maxSizeMb: () => env.MAX_PPT_SIZE_MB,
  },
  '.png': {
    extension: '.png',
    canonicalMime: 'image/png',
    acceptedMimes: ['image/png'],
    materialFileType: MaterialFileType.IMAGE,
    maxSizeMb: () => env.MAX_IMAGE_SIZE_MB,
  },
  '.jpg': {
    extension: '.jpg',
    canonicalMime: 'image/jpeg',
    acceptedMimes: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
    materialFileType: MaterialFileType.IMAGE,
    maxSizeMb: () => env.MAX_IMAGE_SIZE_MB,
  },
  '.jpeg': {
    extension: '.jpeg',
    canonicalMime: 'image/jpeg',
    acceptedMimes: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
    materialFileType: MaterialFileType.IMAGE,
    maxSizeMb: () => env.MAX_IMAGE_SIZE_MB,
  },
  '.webp': {
    extension: '.webp',
    canonicalMime: 'image/webp',
    acceptedMimes: ['image/webp'],
    materialFileType: MaterialFileType.IMAGE,
    maxSizeMb: () => env.MAX_IMAGE_SIZE_MB,
  },
  '.mp4': {
    extension: '.mp4',
    canonicalMime: 'video/mp4',
    acceptedMimes: ['video/mp4', 'application/mp4'],
    materialFileType: MaterialFileType.VIDEO_FILE,
    maxSizeMb: () => env.MAX_VIDEO_SIZE_MB,
  },
  '.webm': {
    extension: '.webm',
    canonicalMime: 'video/webm',
    acceptedMimes: ['video/webm'],
    materialFileType: MaterialFileType.VIDEO_FILE,
    maxSizeMb: () => env.MAX_VIDEO_SIZE_MB,
  },
  '.mov': {
    extension: '.mov',
    canonicalMime: 'video/quicktime',
    acceptedMimes: ['video/quicktime'],
    materialFileType: MaterialFileType.VIDEO_FILE,
    maxSizeMb: () => env.MAX_VIDEO_SIZE_MB,
  },
  '.mkv': {
    extension: '.mkv',
    canonicalMime: 'video/x-matroska',
    acceptedMimes: ['video/x-matroska'],
    materialFileType: MaterialFileType.VIDEO_FILE,
    maxSizeMb: () => env.MAX_VIDEO_SIZE_MB,
  },
};

const SCOPE_ALLOWED_KINDS: Record<StorageScope, MaterialFileType[]> = {
  [StorageScope.MATERIAL]: [
    MaterialFileType.PDF,
    MaterialFileType.DOCUMENT,
    MaterialFileType.PRESENTATION,
    MaterialFileType.IMAGE,
    MaterialFileType.VIDEO_FILE,
  ],
  [StorageScope.ASSIGNMENT_ATTACHMENT]: [
    MaterialFileType.PDF,
    MaterialFileType.DOCUMENT,
    MaterialFileType.PRESENTATION,
    MaterialFileType.IMAGE,
    MaterialFileType.VIDEO_FILE,
  ],
  [StorageScope.ASSIGNMENT_SUBMISSION]: [
    MaterialFileType.PDF,
    MaterialFileType.DOCUMENT,
    MaterialFileType.PRESENTATION,
    MaterialFileType.IMAGE,
    MaterialFileType.VIDEO_FILE,
  ],
  [StorageScope.EXAM_DOCUMENT]: [
    MaterialFileType.PDF,
    MaterialFileType.DOCUMENT,
    MaterialFileType.PRESENTATION,
    MaterialFileType.IMAGE,
  ],
  [StorageScope.QUESTION_DIAGRAM]: [MaterialFileType.IMAGE],
  [StorageScope.AVATAR]: [MaterialFileType.IMAGE],
};

export function sanitizeOriginalFilename(rawName: string): string {
  const withoutPaths = rawName.replace(/^.*[\\/]/, '');
  const cleaned = withoutPaths
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim();
  if (!cleaned) return 'file';
  if (cleaned.length <= 200) return cleaned;
  const ext = path.extname(cleaned).slice(0, 16);
  const base = cleaned.slice(0, 200 - ext.length);
  return `${base}${ext}`;
}

export function getMaterialFileTypeForExtension(ext: string): MaterialFileType {
  const rule = FILE_TYPE_RULES[ext.toLowerCase()];
  if (!rule) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported file extension: ${ext}`);
  }
  return rule.materialFileType;
}

export interface ValidatedFileMeta {
  sanitizedName: string;
  extension: string;
  mimeType: string;
  materialFileType: MaterialFileType;
  maxBytes: number;
}

export function validateFileMetadata(input: {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  scope: StorageScope;
  allowGenericMimeForBinaryCheck?: boolean;
}): ValidatedFileMeta {
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File size must be a positive number of bytes');
  }

  const sanitizedName = sanitizeOriginalFilename(input.originalName);
  const extension = path.extname(sanitizedName).toLowerCase();
  const rule = FILE_TYPE_RULES[extension];
  if (!rule) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported file extension: ${extension || '(none)'}`);
  }

  const normalizedMime = input.mimeType.split(';')[0].trim().toLowerCase();
  const mimeMatches = rule.acceptedMimes.includes(normalizedMime);
  const allowOctet = input.allowGenericMimeForBinaryCheck && normalizedMime === 'application/octet-stream';

  if (!mimeMatches && !allowOctet) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `MIME type "${normalizedMime}" does not match file extension "${extension}"`,
    );
  }

  const allowedKinds = SCOPE_ALLOWED_KINDS[input.scope];
  if (!allowedKinds.includes(rule.materialFileType)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `File type "${rule.materialFileType}" is not allowed for scope "${input.scope}"`,
    );
  }

  const globalMaxBytes =
    (env.STORAGE_DRIVER === 'b2' ? env.B2_MAX_FILE_SIZE_MB : env.MAX_UPLOAD_SIZE_MB) * 1024 * 1024;
  const kindMaxBytes =
    (env.STORAGE_DRIVER === 'b2' ? Math.max(rule.maxSizeMb(), env.B2_MAX_FILE_SIZE_MB) : rule.maxSizeMb()) *
    1024 *
    1024;
  const maxBytes = Math.min(kindMaxBytes, globalMaxBytes);

  if (input.sizeBytes > maxBytes) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB) for ${rule.materialFileType}`,
      { sizeBytes: input.sizeBytes, maxBytes, extension },
    );
  }

  return {
    sanitizedName,
    extension,
    mimeType: rule.canonicalMime,
    materialFileType: rule.materialFileType,
    maxBytes,
  };
}

function startsWithBytes(buf: Buffer, sig: number[]): boolean {
  if (buf.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[i] !== sig[i]) return false;
  }
  return true;
}

export function verifyFileMagicBytes(headerBuffer: Buffer, expectedExt: string): void {
  const ext = expectedExt.toLowerCase();
  let ok = false;

  switch (ext) {
    case '.pdf':
      // %PDF-
      ok = startsWithBytes(headerBuffer, [0x25, 0x50, 0x44, 0x46, 0x2d]);
      break;
    case '.png':
      ok = startsWithBytes(headerBuffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      break;
    case '.jpg':
    case '.jpeg':
      ok = startsWithBytes(headerBuffer, [0xff, 0xd8, 0xff]);
      break;
    case '.webp':
      ok =
        headerBuffer.length >= 12 &&
        headerBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        headerBuffer.subarray(8, 12).toString('ascii') === 'WEBP';
      break;
    case '.docx':
    case '.pptx':
      // ZIP local file header: PK\x03\x04 (or empty/spanned ZIP variants)
      ok =
        startsWithBytes(headerBuffer, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(headerBuffer, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(headerBuffer, [0x50, 0x4b, 0x07, 0x08]);
      break;
    case '.doc':
    case '.ppt':
      // OLE Compound File Binary Format (CFBF)
      ok = startsWithBytes(headerBuffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      break;
    case '.mp4':
    case '.mov': {
      if (headerBuffer.length >= 8) {
        const box = headerBuffer.subarray(4, 8).toString('ascii');
        ok = box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free';
      }
      break;
    }
    case '.webm':
    case '.mkv':
      // EBML header
      ok = startsWithBytes(headerBuffer, [0x1a, 0x45, 0xdf, 0xa3]);
      break;
    default:
      ok = false;
  }

  if (!ok) {
    throw new AppError(400, 'VALIDATION_ERROR', 'File binary signature does not match declared file extension');
  }
}

export function buildSafeStorageKey(scope: StorageScope, ext: string, gradeId?: string | null): string {
  const safeScope = scope.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const safeGrade = (gradeId || 'general').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'general';
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeExt = ext.toLowerCase().startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  return `${safeScope}/${safeGrade}/${yyyy}-${mm}/${crypto.randomUUID()}${safeExt}`;
}

export function getSupportedFileExtensions(): string[] {
  return Object.keys(FILE_TYPE_RULES);
}
