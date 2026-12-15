// Explicit stable storage acceptance. Never imported by the application.
// Credentials arrive through stdin; no ambient environment or URL fallback.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import OSS from 'ali-oss';
import { createOssStore } from '../dist/objects/oss.js';
import { collectBytes } from '../dist/objects/integrity.js';
import { authorizeScope } from '../dist/scope.js';

const binding = { tenantId: randomUUID(), workspaceId: randomUUID(), productId: randomUUID() };
const id = randomUUID();
const report = {
  schema: 'jadera-r13-stable-oss/1', date: new Date().toISOString(), status: 'failed',
  node: process.version, prefix: 'stable/files/', binding, uploadId: id,
  checks: [], cleanupErrors: 0, productionDatabaseOperations: 0, paidModelCalls: 0,
};
let store, scope, attemptedUpload = false;
let phase = 'configuration';
const sha = value => createHash('sha256').update(value).digest('hex');
async function forbidden(operation) {
  let observed;
  try { await operation(); } catch (error) { observed = error?.status; }
  assert.equal(observed, 403, 'Expected OSS permission refusal');
}
try {
  assert.deepEqual(process.argv.slice(2), ['--config-stdin']);
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
    assert(raw.length <= 65536, 'Configuration too large');
  }
  const config = JSON.parse(raw); raw = '';
  assert.equal(config.region, 'oss-cn-beijing');
  assert.equal(config.bucket, 'agent-jadera-stable');
  assert.equal(config.prefix, 'stable/files/');
  store = createOssStore({ ...config, timeoutMs: 15000 }, OSS);
  scope = await authorizeScope({ configured: true, async authenticate() {
    return { ...binding, actor: { kind: 'service', id: 'r13-stable-acceptance' },
      mode: 'service', allowedActions: ['file.read', 'file.write', 'file.cleanup'],
      authzRevision: 1, expiresAtMs: Date.now() + 10 * 60000 };
  } }, { value: 'synthetic-acceptance' }, { ...binding, action: 'file.read' });
  const sdk = new OSS({ region: config.region, bucket: config.bucket, secure: true,
    authorizationV4: true, timeout: 15000, accessKeyId: config.credentials.accessKeyId,
    accessKeySecret: config.credentials.accessKeySecret,
    ...(config.credentials.stsToken ? { stsToken: config.credentials.stsToken } : {}),
  });
  phase = 'permission-boundaries';
  await forbidden(() => sdk.head('r13-acceptance/' + randomUUID() + '/original'));
  report.checks.push('temporary acceptance prefix access revoked (403)');
  await forbidden(() => sdk.head('outside-stable-prefix/' + randomUUID() + '/original'));
  report.checks.push('unrelated object prefix refused (403)');
  await forbidden(() => sdk.list({ prefix: 'r13-denied-list/' + randomUUID(), 'max-keys': 1 }));
  report.checks.push('bucket object listing refused (403)');
  phase = 'stable-upload';
  const bytes = Buffer.concat([Buffer.from('Jadera stable storage acceptance\r\n'), randomBytes(256)]);
  attemptedUpload = true;
  await store.put(scope, id, bytes, 'application/octet-stream');
  report.checks.push('stable V4 private upload');
  assert.equal((await store.head(scope, id)).size, bytes.length);
  assert.deepEqual(await collectBytes(await store.read(scope, id), bytes.length, sha(bytes)), bytes);
  report.checks.push('stable HEAD, original bytes and SHA256 verified');
  await assert.rejects(store.put(scope, id, Buffer.from('must not replace'), 'text/plain'),
    error => error?.code === 'FILE_STATE_INVALID');
  assert.deepEqual(await collectBytes(await store.read(scope, id), bytes.length, sha(bytes)), bytes);
  report.checks.push('original overwrite refused; bytes unchanged');
  phase = 'anonymous-access';
  const response = await fetch('https://' + config.bucket + '.' + config.region + '.aliyuncs.com/'
    + store.key(scope, id), { redirect: 'error', signal: AbortSignal.timeout(15000) });
  await response.body?.cancel();
  assert.equal(response.status, 403);
  report.checks.push('stable original anonymous access refused (403)');
  report.status = 'passed';
} catch (error) {
  report.phase = phase;
  report.errorCode = typeof error?.code === 'string' && /^[A-Z_]{1,60}$/.test(error.code)
    ? error.code : 'ACCEPTANCE_FAILED';
} finally {
  if (attemptedUpload && store && scope) {
    try {
      await store.remove(scope, id);
      await store.remove(scope, id);
      await assert.rejects(store.head(scope, id), error => error?.code === 'FILE_NOT_FOUND');
      report.checks.push('synthetic stable object deleted; idempotent retry and absence verified');
    } catch { report.cleanupErrors++; report.status = 'failed'; }
  }
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (report.status !== 'passed') process.exitCode = 1;
}
