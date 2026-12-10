/**
 * Product document-service response and event trust boundary checks.
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-12-09
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { createLocalJWKSet, SignJWT } from "jose";
import { officeAdmission, verifiedOfficeDelivery } from "./office-contract";
const key = generateKeyPairSync("ed25519");
const now = 1_800_000_000_000;
const jwk = {
  ...key.publicKey.export({ format: "jwk" }),
  kty: "OKP",
  kid: "documents-test",
  alg: "EdDSA",
  use: "sig",
};
const options = {
  keys: createLocalJWKSet({ keys: [jwk] }),
  now: () => now,
};
function event() {
  return {
    type: "office.document.save",
    id: "event-1",
    sessionId: "session-1",
    documentKey: "ab".repeat(32),
    resourceId: "resource",
    version: "1",
    status: 6,
    saveUrl: "https://documents.vxture.com/cache/document.docx",
    workspace_id: "workspace",
    tenant_id: "tenant",
    product: "bidproposal",
    release_channel: "stable",
    occurred_at: Date.now(),
  };
}
function signed(
  body: string,
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
) {
  const timestamp = Math.floor(now / 1000);
  return new SignJWT({
    iss: "https://documents.vxture.com",
    aud: "bidproposal",
    scope: "event:documents.save",
    event_id: JSON.parse(body).id,
    body_sha256: createHash("sha256").update(body).digest("hex"),
    iat: timestamp,
    exp: timestamp + 300,
    ...claims,
  })
    .setProtectedHeader({
      alg: "EdDSA",
      typ: "vxture-service-event+jwt",
      kid: jwk.kid,
      ...header,
    })
    .sign(key.privateKey);
}

// ============================================================================
// Admission preserves the product's business decision and isolated editor origin.
// ============================================================================
test("Office uses only service-signed config matching the product decision", () => {
  const value = {
    sessionId: "session-1",
    resourceId: "resource",
    version: "1",
    documentServerOrigin: "https://documents.vxture.com",
    editorConfig: {
      token: "service-native-signature",
      document: { key: "ab".repeat(32), permissions: { edit: false } },
      editorConfig: { mode: "view" },
    },
  };
  assert.equal(
    officeAdmission(value, {
      resourceId: "resource",
      version: 1,
      editable: false,
    }).editorConfig.token,
    "service-native-signature",
  );
  assert.throws(() =>
    officeAdmission(value, {
      resourceId: "resource",
      version: 1,
      editable: true,
    }),
  );
  assert.throws(() =>
    officeAdmission(
      { ...value, resourceId: "foreign" },
      { resourceId: "resource", version: 1, editable: false },
    ),
  );
  assert.throws(() =>
    officeAdmission(
      { ...value, documentServerOrigin: "http://169.254.169.254" },
      { resourceId: "resource", version: 1, editable: false },
    ),
  );
  assert.throws(() =>
    officeAdmission(
      {
        ...value,
        documentServerOrigin: "https://services.vxture.com/documents/editor/",
      },
      { resourceId: "resource", version: 1, editable: false },
    ),
  );
});

// ============================================================================
// Save signatures bind exact bytes and purpose without sharing any product secret.
// ============================================================================
test("Office saves require an event-only service signature bound to the raw body", async () => {
  const raw = JSON.stringify(event()),
    signature = await signed(raw);
  assert.equal(
    (await verifiedOfficeDelivery(Buffer.from(raw), signature, options)).status,
    6,
  );
  await assert.rejects(() =>
    verifiedOfficeDelivery(
      Buffer.from(raw.replace('"version":"1"', '"version":"2"')),
      signature,
      options,
    ),
  );
  await assert.rejects(() =>
    verifiedOfficeDelivery(
      Buffer.from(raw),
      "t=1800000000,v1=old-hmac",
      options,
    ),
  );
  const foreign = JSON.stringify({ ...event(), product: "another-product" });
  await assert.rejects(
    verifiedOfficeDelivery(
      Buffer.from(foreign),
      await signed(foreign),
      options,
    ),
  );
  const malformed = JSON.stringify({ ...event(), status: "6" });
  await assert.rejects(
    verifiedOfficeDelivery(
      Buffer.from(malformed),
      await signed(malformed),
      options,
    ),
  );
});

test("Office events reject another issuer, target, purpose, event, key or lifetime", async () => {
  const raw = JSON.stringify(event());
  for (const claims of [
    { iss: "https://accounts.vxture.com" },
    { aud: "another-product" },
    { aud: ["bidproposal", "another-product"] },
    { scope: "tool:office" },
    { event_id: "another-event" },
    { exp: Math.floor(now / 1000) + 301 },
    { exp: Math.floor(now / 1000) - 1 },
    { iat: Math.floor(now / 1000) + 1 },
  ]) {
    await assert.rejects(
      verifiedOfficeDelivery(
        Buffer.from(raw),
        await signed(raw, claims),
        options,
      ),
    );
  }
  for (const header of [
    { typ: "JWT" },
    { kid: "unknown" },
    { jku: "https://attacker.test/keys" },
    { jwk },
  ]) {
    await assert.rejects(
      verifiedOfficeDelivery(
        Buffer.from(raw),
        await signed(raw, {}, header),
        options,
      ),
    );
  }
  const foreignKey = generateKeyPairSync("ed25519");
  await assert.rejects(
    verifiedOfficeDelivery(Buffer.from(raw), await signed(raw), {
      ...options,
      keys: createLocalJWKSet({
        keys: [
          {
            ...foreignKey.publicKey.export({ format: "jwk" }),
            kty: "OKP",
            kid: jwk.kid,
          },
        ],
      }),
    }),
  );
});

test("event keys use one pinned HTTPS endpoint with bounded refresh and no redirects", async () => {
  const raw = JSON.stringify(event());
  let requests = 0;
  let time = now;
  const transport: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(
      String(url),
      "https://documents.vxture.com/.well-known/jwks.json",
    );
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    return Response.json({ keys: [jwk] });
  };
  const remote = { fetch: transport, now: () => time };
  const signature = await signed(raw);
  await verifiedOfficeDelivery(Buffer.from(raw), signature, remote);
  await verifiedOfficeDelivery(Buffer.from(raw), signature, remote);
  assert.equal(requests, 1);
  const unknown = await signed(raw, {}, { kid: "unknown" });
  await assert.rejects(
    verifiedOfficeDelivery(Buffer.from(raw), unknown, remote),
  );
  assert.equal(requests, 1);
  time += 31_000;
  await assert.rejects(
    verifiedOfficeDelivery(Buffer.from(raw), unknown, remote),
  );
  assert.equal(requests, 2);
  time += 301_000;
  await assert.rejects(
    verifiedOfficeDelivery(Buffer.from(raw), signature, {
      ...remote,
      fetch: async () =>
        Response.json({ keys: [jwk], extra: "x".repeat(17_000) }),
    }),
  );
});
