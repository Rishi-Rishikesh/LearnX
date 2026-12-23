import { MaterialFileType, StorageScope } from '@prisma/client';
import { env } from '../../src/config/env';
import {
  buildSafeStorageKey,
  sanitizeOriginalFilename,
  validateFileMetadata,
  verifyFileMagicBytes,
} from '../../src/modules/storage/filePolicy';
import {
  encodeRfc3986,
  normalizeR2Endpoint,
  presignR2Url,
  R2Config,
  r2PresignDownloadUrl,
  r2PresignUploadPart,
} from '../../src/modules/storage/r2S3Client';

describe('Cloudflare R2 SigV4 Client & File Policy (Phase 2)', () => {
  const originalEnv = { ...env };
  const testR2Config: R2Config = {
    endpoint: 'https://test-account.r2.cloudflarestorage.com',
    bucket: 'selva-edu-bucket',
    accessKeyId: 'TEST_R2_ACCESS_KEY',
    secretAccessKey: 'TEST_R2_SECRET_KEY_NEVER_EXPOSE',
    region: 'auto',
    signedUrlTtlSeconds: 900,
  };

  beforeEach(() => {
    (env as Record<string, unknown>).MAX_PDF_SIZE_MB = 100;
    (env as Record<string, unknown>).MAX_DOC_SIZE_MB = 100;
    (env as Record<string, unknown>).MAX_DOCX_SIZE_MB = 100;
    (env as Record<string, unknown>).MAX_PPT_SIZE_MB = 150;
    (env as Record<string, unknown>).MAX_IMAGE_SIZE_MB = 20;
    (env as Record<string, unknown>).MAX_VIDEO_SIZE_MB = 500;
    (env as Record<string, unknown>).MAX_UPLOAD_SIZE_MB = 500;
  });

  afterAll(() => {
    Object.assign(env, originalEnv);
  });

  it('normalizes R2 endpoint URLs cleanly without duplicate bucket suffix', () => {
    expect(normalizeR2Endpoint('https://acct.r2.cloudflarestorage.com/selva-edu-bucket/', 'selva-edu-bucket')).toBe(
      'https://acct.r2.cloudflarestorage.com',
    );
    expect(normalizeR2Endpoint('https://acct.r2.cloudflarestorage.com///', 'selva-edu-bucket')).toBe(
      'https://acct.r2.cloudflarestorage.com',
    );
    expect(normalizeR2Endpoint('acct.r2.cloudflarestorage.com', 'selva-edu-bucket')).toBe(
      'https://acct.r2.cloudflarestorage.com',
    );
    expect(normalizeR2Endpoint('"https://acct.r2.cloudflarestorage.com/"', 'selva-edu-bucket')).toBe(
      'https://acct.r2.cloudflarestorage.com',
    );
    expect(normalizeR2Endpoint("'acct.r2.cloudflarestorage.com/selva-edu-bucket'", 'selva-edu-bucket')).toBe(
      'https://acct.r2.cloudflarestorage.com',
    );
  });

  it('throws 503 STORAGE_CONFIG_INVALID instead of TypeError: Invalid URL on malformed endpoint and never leaks secret', () => {
    for (const badEndpoint of ['https://<account-id>.r2.cloudflarestorage.com', 'not a valid url', 'ftp://invalid.example', 's3://bucket']) {
      let caught: any = null;
      try {
        presignR2Url({
          method: 'PUT',
          storageKey: 'material/grade-10/test.pdf',
          config: { ...testR2Config, endpoint: badEndpoint },
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).not.toBeNull();
      expect(caught.statusCode).toBe(503);
      expect(caught.code).toBe('STORAGE_CONFIG_INVALID');
      expect(caught.message).not.toContain(testR2Config.secretAccessKey);
    }
  });

  it('generates deterministic AWS SigV4 presigned URLs without exposing secret key', () => {
    const fixedNow = new Date('2026-12-22T05:00:00.000Z');
    const url1 = presignR2Url({
      method: 'GET',
      storageKey: 'material/grade-10/2026-12/test file (1).pdf',
      now: fixedNow,
      config: testR2Config,
    });
    const url2 = presignR2Url({
      method: 'GET',
      storageKey: 'material/grade-10/2026-12/test file (1).pdf',
      now: fixedNow,
      config: testR2Config,
    });

    expect(url1).toBe(url2);
    expect(url1).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
    expect(url1).toContain(encodeRfc3986('TEST_R2_ACCESS_KEY/20261222/auto/s3/aws4_request'));
    expect(url1).toContain('X-Amz-Signature=');
    expect(url1).not.toContain(testR2Config.secretAccessKey);
  });

  it('sorts multipart query parameters and includes response-content-disposition on download URLs', () => {
    const partUrl = r2PresignUploadPart('material/g10/video.mp4', 'upload-123', 2, 900, testR2Config);
    expect(partUrl).toContain('partNumber=2');
    expect(partUrl).toContain('uploadId=upload-123');
    expect(partUrl.indexOf('X-Amz-Algorithm')).toBeLessThan(partUrl.indexOf('partNumber=2'));

    const dlUrl = r2PresignDownloadUrl('material/g10/notes.pdf', {
      originalName: 'Algebra Notes.pdf',
      mimeType: 'application/pdf',
      disposition: 'attachment',
      config: testR2Config,
    });
    expect(dlUrl).toContain('response-content-disposition=');
    expect(dlUrl).toContain('response-content-type=application%2Fpdf');
  });

  it('accepts >10 MB PDF, DOC, DOCX, PPT, PPTX, images, and video formats', () => {
    const pdf45mb = validateFileMetadata({
      originalName: 'Grade 10 Past Papers.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 45 * 1024 * 1024,
      scope: StorageScope.MATERIAL,
    });
    expect(pdf45mb.materialFileType).toBe(MaterialFileType.PDF);

    const pptx90mb = validateFileMetadata({
      originalName: 'Optics Lecture.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      sizeBytes: 90 * 1024 * 1024,
      scope: StorageScope.MATERIAL,
    });
    expect(pptx90mb.materialFileType).toBe(MaterialFileType.PRESENTATION);

    const docx25mb = validateFileMetadata({
      originalName: 'Lab Manual.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 25 * 1024 * 1024,
      scope: StorageScope.ASSIGNMENT_ATTACHMENT,
    });
    expect(docx25mb.materialFileType).toBe(MaterialFileType.DOCUMENT);

    const video250mb = validateFileMetadata({
      originalName: 'Quadratic Graph Lesson.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 250 * 1024 * 1024,
      scope: StorageScope.MATERIAL,
    });
    expect(video250mb.materialFileType).toBe(MaterialFileType.VIDEO_FILE);
  });

  it('rejects mismatched MIME types, unsupported extensions, disallowed scopes, and oversized files', () => {
    expect(() =>
      validateFileMetadata({
        originalName: 'malware.exe',
        mimeType: 'application/x-msdownload',
        sizeBytes: 1024,
        scope: StorageScope.MATERIAL,
      }),
    ).toThrow(/Unsupported file extension/);

    expect(() =>
      validateFileMetadata({
        originalName: 'fake.pdf',
        mimeType: 'image/png',
        sizeBytes: 1024,
        scope: StorageScope.MATERIAL,
      }),
    ).toThrow(/MIME type/);

    expect(() =>
      validateFileMetadata({
        originalName: 'video.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 5 * 1024 * 1024,
        scope: StorageScope.QUESTION_DIAGRAM,
      }),
    ).toThrow(/not allowed for scope/);

    expect(() =>
      validateFileMetadata({
        originalName: 'huge.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 600 * 1024 * 1024,
        scope: StorageScope.MATERIAL,
      }),
    ).toThrow(/exceeds maximum allowed size/);
  });

  it('verifies binary magic bytes and rejects spoofed executables', () => {
    expect(() => verifyFileMagicBytes(Buffer.from('%PDF-1.7\n...'), '.pdf')).not.toThrow();
    expect(() =>
      verifyFileMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'),
    ).not.toThrow();
    expect(() => verifyFileMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), '.jpg')).not.toThrow();
    expect(() =>
      verifyFileMagicBytes(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), '.docx'),
    ).not.toThrow();
    expect(() =>
      verifyFileMagicBytes(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), '.ppt'),
    ).not.toThrow();
    expect(() =>
      verifyFileMagicBytes(Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]), '.mp4'),
    ).not.toThrow();
    expect(() =>
      verifyFileMagicBytes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]), '.webm'),
    ).not.toThrow();

    // Spoofed Windows MZ executable renamed to .pdf must fail
    expect(() => verifyFileMagicBytes(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]), '.pdf')).toThrow(
      /binary signature/,
    );
  });

  it('sanitizes filenames and builds safe scoped storage keys', () => {
    expect(sanitizeOriginalFilename('../../etc/passwd')).toBe('passwd');
    const key = buildSafeStorageKey(StorageScope.MATERIAL, '.pdf', 'grade-10');
    expect(key).toMatch(/^material\/grade-10\/\d{4}-\d{2}\/[0-9a-f-]{36}\.pdf$/);
  });
});
