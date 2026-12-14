import test from "node:test";
import assert from "node:assert/strict";
import { authorizeScope, assertScope, assertResourceScope } from "../dist/scope.js";
import { grant, identity, credential, request, code, scope, resource } from "./fixtures.mjs";

test("personal tenant retains a verified tenant with absent/null organization", async () => {
  for (const orgId of [undefined, null]) {
    const result = await scope({ orgId });
    assert.equal(result.tenantId, "tenant-a");
    assert.equal(result.orgId, undefined);
    assertScope(result, "project.read");
  }
});

for (const [label, change] of [
  ["missing tenant with valid org", { tenantId: undefined, orgId: "org-a" }],
  ["missing workspace", { workspaceId: "" }],
  ["missing product", { productId: null }],
  ["invalid organization", { orgId: " " }],
  ["service mode with a user actor", { mode: "service" }],
  ["user mode with a service actor", { actor: { kind: "service", id: "service-a" } }],
  ["wildcard actions", { allowedActions: ["*"] }],
  ["duplicate actions", { allowedActions: ["project.read", "project.read"] }],
  ["invalid authorization revision", { authzRevision: -1 }],
  ["invalid expiry", { expiresAtMs: Infinity }],
]) test(`rejects ${label}`, async () => {
  await assert.rejects(scope(change), code("SCOPE_INVALID"));
});

test("service authority preserves its actor and original requester separately", async () => {
  const result = await scope({ mode: "service", actor: { kind: "service", id: "jadera-job" }, requestedBy: { kind: "user", id: "user-a" } });
  assert.equal(result.actor.kind, "service");
  assert.equal(result.requestedBy.kind, "user");
  assert.equal(result.actor.id, "jadera-job");
});

for (const dimension of ["workspaceId", "productId"]) test(`rejects mismatched requested ${dimension}`, async () => {
  await assert.rejects(authorizeScope(identity(), credential, { ...request, [dimension]: "other" }), code("SCOPE_MISMATCH"));
});
for (const dimension of ["tenantId", "workspaceId", "productId"]) test(`rejects cross-${dimension} resource access`, async () => {
  const result = await scope();
  assert.throws(() => assertResourceScope(result, "file.read", { ...resource, [dimension]: "other" }), code("SCOPE_MISMATCH"));
});

test("raw flags, copied scopes and serialized scopes cannot create authority", async () => {
  const result = await scope();
  for (const forged of [{ ...grant(), verified: true }, { ...result }, JSON.parse(JSON.stringify(result)), null]) {
    assert.throws(() => assertScope(forged, "project.read"), code("SCOPE_INVALID"));
  }
});
test("a grant cannot acquire an action from request or object mutation", async () => {
  const source = grant({ allowedActions: ["project.read"] });
  const result = await authorizeScope(identity(source), credential, request);
  source.allowedActions.push("project.write");
  source.actor.id = "another-user";
  assert.equal(result.actor.id, "user-a");
  assert.throws(() => assertScope(result, "project.write"), code("FORBIDDEN"));
  assert.throws(() => result.allowedActions.push("project.write"), TypeError);
  await assert.rejects(authorizeScope(identity(source), credential, { ...request, action: "file.read" }), code("FORBIDDEN"));
});
test("expiry is checked when issuing and when using a scope", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  await assert.rejects(scope({ expiresAtMs: 1000 }), code("AUTH_EXPIRED"));
  const result = await scope({ expiresAtMs: 2000 });
  now = 2000;
  assert.throws(() => assertScope(result, "project.read"), code("AUTH_EXPIRED"));
});
test("invalid request/credential is rejected before identity is contacted", async () => {
  let calls = 0;
  const port = { configured: true, async authenticate() { calls++; return grant(); } };
  await assert.rejects(authorizeScope(port, { value: "" }, request), code("SCOPE_INVALID"));
  await assert.rejects(authorizeScope(port, credential, { ...request, action: "*" }), code("SCOPE_INVALID"));
  assert.equal(calls, 0);
});
test("an async identity response cannot authorize a mutated request", async () => {
  const mutable = { ...request, action: "project.write" };
  const proof = { ...credential };
  const port = {
    configured: true,
    async authenticate(received) {
      mutable.action = "project.read";
      proof.value = "changed-proof";
      assert.equal(received.value, credential.value);
      assert(Object.isFrozen(received));
      return grant({ allowedActions: ["project.read"] });
    },
  };
  await assert.rejects(authorizeScope(port, proof, mutable), code("FORBIDDEN"));
});
test("scope whitelists actor fields and excludes incidental adapter data", async () => {
  const result = await scope({
    actor: { kind: "user", id: "user-a", incidental: "private-adapter-data" },
    requestedBy: { kind: "user", id: "user-a", incidental: "private-adapter-data" },
  });
  assert.deepEqual(result.actor, { kind: "user", id: "user-a" });
  assert(!JSON.stringify(result).includes("private-adapter-data"));
});
