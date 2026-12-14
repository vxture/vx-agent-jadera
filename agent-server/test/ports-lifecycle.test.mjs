import test from "node:test";
import assert from "node:assert/strict";
import { createUnconfiguredPorts } from "../dist/ports.js";
import { authorizeScope } from "../dist/scope.js";
import { createCandidate } from "../dist/lifecycle.js";
import { credential, request, code, scope, resource, command } from "./fixtures.mjs";

test("default composition refuses identity and never produces a scope", async () => {
  await assert.rejects(authorizeScope(createUnconfiguredPorts().identity, credential, request), error =>
    error.code === "DEPENDENCY_UNAVAILABLE" && error.port === "identity");
});
test("unavailable ports never run transactions, consume bytes or fabricate provider results", async () => {
  const ports = createUnconfiguredPorts();
  const authorized = await scope();
  let work = 0, reads = 0;
  const bytes = { async *[Symbol.asyncIterator]() { reads++; yield new Uint8Array([1]); } };
  const cases = [
    ["persistence", () => ports.persistence.transaction(authorized, "project.write", async () => { work++; return "success"; })],
    ["objects", () => ports.objects.read(authorized, resource)],
    ["objects", () => ports.objects.write(authorized, resource, bytes)],
    ["capabilities", () => ports.capabilities.execute(authorized, command())],
    ["documents", () => ports.documents.execute(authorized, "edit", resource)],
  ];
  for (const [port, invoke] of cases) await assert.rejects(invoke(), error => error.code === "DEPENDENCY_UNAVAILABLE" && error.port === port);
  assert.equal(work, 0);
  assert.equal(reads, 0);
});
test("port authorization rejects invalid scope/action/resource before readiness errors", async () => {
  const ports = createUnconfiguredPorts();
  const readOnly = await scope({ allowedActions: ["project.read"] });
  await assert.rejects(ports.capabilities.execute(readOnly, command()), code("FORBIDDEN"));
  await assert.rejects(ports.objects.read({}, resource), code("SCOPE_INVALID"));
  await assert.rejects(ports.objects.read(await scope(), { ...resource, tenantId: "tenant-b" }), code("SCOPE_MISMATCH"));
  await assert.rejects(ports.documents.execute(await scope(), "unsupported", resource), code("CONTRACT_INVALID"));
});
test("liveness never implies readiness or a running scheduler", () => {
  const candidate = createCandidate();
  assert.equal(candidate.status().state, "created");
  assert.equal(candidate.status().live, false);
  assert.throws(() => candidate.assertReady(), code("NOT_READY"));
  const started = candidate.start();
  assert.equal(started.live, true);
  assert.equal(started.ready, false);
  assert.equal(started.scheduler, "disabled");
  assert.deepEqual(started.unavailable, ["identity", "persistence", "objects", "capabilities", "documents"]);
  assert.deepEqual(candidate.start(), started);
  assert.throws(() => candidate.assertReady(), code("NOT_READY"));
  assert.equal(candidate.stop().state, "stopped");
  assert.equal(candidate.stop().live, false);
  assert.throws(() => candidate.start(), code("LIFECYCLE_INVALID"));
});
