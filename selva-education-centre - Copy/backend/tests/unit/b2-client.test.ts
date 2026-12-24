import { env } from '../../src/config/env';
import {
  b2PresignDownloadUrl,
  b2PresignPutUrl,
  createB2S3Client,
  getB2Config,
  normalizeB2Endpoint,
  resetB2ClientCache,
} from '../../src/modules/storage/b2Client';

describe('Backblaze B2 Client (Phase 1)', () => {
  const originalEnv = { ...env };

  beforeEach(() => {
    resetB2ClientCache();
    env.B2_BUCKET_NAME = 'selva-test-bucket';
    env.B2_ENDPOINT = 's3.us-west-004.backblazeb2.com';
    env.B2_REGION = 'us-west-004';
    env.B2_KEY_ID = '004testkeyid0000000001';
    env.B2_APPLICATION_KEY = 'K004testappkeysecretvalue';
    env.B2_SIGNED_URL_TTL_SECONDS = 300;
  });

  afterAll(() => {
    resetB2ClientCache();
    Object.assign(env, originalEnv);
  });

  it('normalizes endpoints with missing scheme, trailing slashes, or bucket suffix', () => {
    expect(normalizeB2Endpoint('s3.us-west-004.backblazeb2.com/')).toBe('https://s3.us-west-004.backblazeb2.com');
    expect(normalizeB2Endpoint('https://s3.us-west-004.backblazeb2.com/selva-test-bucket/', 'selva-test-bucket')).toBe(
      'https://s3.us-west-004.backblazeb2.com',
    );
  });

  it('throws STORAGE_NOT_CONFIGURED without leaking secrets when credentials are missing', () => {
    env.B2_APPLICATION_KEY = '';
    expect(() => getB2Config()).toThrow('Backblaze B2 credentials are not configured');
  });

  it('configures AWS S3Client with forcePathStyle: true', async () => {
    const { client, config } = createB2S3Client();
    const forcePathStyle = await client.config.forcePathStyle;
    expect(forcePathStyle).toBe(true);
    expect(config.endpoint).toBe('https://s3.us-west-004.backblazeb2.com');
    expect(config.region).toBe('us-west-004');
    client.destroy();
  });

  it('generates temporary presigned PUT and GET URLs without embedding secret keys', async () => {
    const putUrl = await b2PresignPutUrl('material/grade-10/2026-12/test.pdf', 'application/pdf', 120);
    const getUrl = await b2PresignDownloadUrl('material/grade-10/2026-12/test.pdf', {
      originalName: 'algebra notes.pdf',
      mimeType: 'application/pdf',
      disposition: 'attachment',
      expiresInSeconds: 120,
    });

    expect(putUrl).toContain('selva-test-bucket');
    expect(putUrl).toContain('X-Amz-Signature=');
    expect(putUrl).toContain('X-Amz-Expires=120');
    expect(putUrl).not.toContain(env.B2_APPLICATION_KEY);

    expect(getUrl).toContain('selva-test-bucket');
    expect(getUrl).toContain('X-Amz-Signature=');
    expect(getUrl).toContain('response-content-disposition=');
    expect(getUrl).not.toContain(env.B2_APPLICATION_KEY);
  });
});
