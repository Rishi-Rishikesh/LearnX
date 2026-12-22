import 'dotenv/config';
import {
  b2DeleteObject,
  b2HeadBucket,
  b2ListObjects,
  b2PresignDownloadUrl,
  b2PutObject,
  hasB2Credentials,
} from '../src/modules/storage/b2Client';

async function main() {
  if (!hasB2Credentials()) {
    console.error(
      'Backblaze B2 credentials are missing. Please set B2_BUCKET_NAME, B2_ENDPOINT, B2_REGION, B2_KEY_ID, and B2_APPLICATION_KEY in backend/.env.',
    );
    process.exit(1);
  }

  console.log('1) Checking bucket connectivity (HeadBucket)...');
  const info = await b2HeadBucket();
  console.log(`   OK: bucket="${info.bucket}" region="${info.region}" endpoint="${info.endpoint}"`);

  console.log('2) Listing objects (max 5)...');
  const list = await b2ListObjects({ maxKeys: 5 });
  console.log(`   OK: keyCount=${list.keyCount}`);

  const probeKey = `healthchecks/b2-probe-${Date.now()}.txt`;
  const payload = `Selva Education Centre B2 connectivity probe @ ${new Date().toISOString()}`;

  console.log('3) Uploading small probe object...');
  const putRes = await b2PutObject(probeKey, Buffer.from(payload, 'utf8'), 'text/plain');
  console.log(`   OK: uploaded key="${probeKey}" etag=${putRes.etag ?? 'n/a'}`);

  console.log('4) Generating signed download URL and verifying contents...');
  const signedUrl = await b2PresignDownloadUrl(probeKey, {
    originalName: 'b2-probe.txt',
    mimeType: 'text/plain',
    disposition: 'attachment',
    expiresInSeconds: 120,
  });
  const dlRes = await fetch(signedUrl);
  if (!dlRes.ok) {
    throw new Error(`Signed download failed with HTTP ${dlRes.status}`);
  }
  const downloaded = await dlRes.text();
  if (downloaded !== payload) {
    throw new Error('Downloaded probe content did not match uploaded content!');
  }
  console.log('   OK: signed download verified byte-for-byte.');

  console.log('5) Deleting probe object...');
  await b2DeleteObject(probeKey);
  console.log('   OK: probe object deleted cleanly.');
  console.log('\nBackblaze B2 Phase 1 connectivity test PASSED!');
}

main().catch((err) => {
  console.error('Backblaze B2 connectivity test FAILED:', err?.name || 'Error', err?.message || err);
  process.exit(1);
});
