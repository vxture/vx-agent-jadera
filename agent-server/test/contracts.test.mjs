import test from "node:test";
import assert from "node:assert/strict";
import { parseCommandEnvelope, assertExpectedRevision } from "../dist/contracts.js";
import { CloudError, errorEnvelope } from "../dist/errors.js";
import { command, code } from "./fixtures.mjs";

test("commands retain an immutable detached payload and explicit first revision", () => {
  const input = command();
  const parsed = parseCommandEnvelope(input);
  input.payload.title = "changed";
  assert.equal(parsed.payload.title, "测试项目");
  assert.equal(parsed.expectedRevision, 0);
  assert.throws(() => parsed.payload.title = "changed", TypeError);
});
for (const [label, change] of [
  ["future schema", { schemaVersion: 2 }], ["missing schema", { schemaVersion: undefined }],
  ["negative revision", { expectedRevision: -1 }], ["fractional revision", { expectedRevision: 0.1 }],
  ["unsafe revision", { expectedRevision: Number.MAX_SAFE_INTEGER + 1 }],
  ["missing idempotency", { idempotencyKey: "" }], ["invalid request id", { requestId: "a\nb" }],
  ["caller-supplied scope", { scope: { tenantId: "tenant-b" } }],
  ["non-JSON payload", { payload: undefined }], ["nonfinite payload", { payload: NaN }],
  ["exotic payload", { payload: new Date() }],
]) test(`rejects ${label}`, () => {
  assert.throws(() => parseCommandEnvelope(command(change)), code("CONTRACT_INVALID"));
});
test("JSON validation is bounded and does not execute getters", () => {
  let touched = false;
  const payload = { get secret() { touched = true; throw Error("should not run"); } };
  assert.throws(() => parseCommandEnvelope(command({ payload })), code("CONTRACT_INVALID"));
  const cycle = {}; cycle.self = cycle;
  assert.throws(() => parseCommandEnvelope(command({ payload: cycle })), code("CONTRACT_INVALID"));
  assert.throws(() => parseCommandEnvelope(command({ payload: Array(10_001).fill(0) })), code("CONTRACT_INVALID"));
  assert.equal(touched, false);
});
test("same revision passes; stale or malformed revisions fail distinctly", () => {
  assertExpectedRevision(4, 4);
  assert.throws(() => assertExpectedRevision(3, 4), code("REVISION_CONFLICT"));
  assert.throws(() => assertExpectedRevision(NaN, 4), code("CONTRACT_INVALID"));
});
test("error envelopes never expose causes, credentials, or user-supplied messages", () => {
  const envelope = errorEnvelope(new Error("synthetic-confidential-value"), "request-a");
  assert.equal(envelope.error.code, "INTERNAL_ERROR");
  assert(!JSON.stringify(envelope).includes("synthetic-confidential-value"));
  const known = new CloudError("DEPENDENCY_UNAVAILABLE", "identity");
  known.message = "synthetic-confidential-value";
  const publicError = errorEnvelope(known, "invalid\nrequest");
  assert.equal(publicError.requestId, "unavailable");
  assert(!JSON.stringify(publicError).includes("synthetic-confidential-value"));
  assert.equal(publicError.error.retryable, false);
});

test("public error metadata does not trust mutable instance fields", () => {
  const error = new CloudError("DEPENDENCY_UNAVAILABLE", "identity");
  assert.equal(errorEnvelope(error, "request-a").error.port, "identity");
  error.message = "synthetic-private-adapter-value";
  error.port = "synthetic-private-adapter-value";
  error.retryable = true;
  const envelope = errorEnvelope(error, "request-a");
  assert.equal(envelope.error.code, "DEPENDENCY_UNAVAILABLE");
  assert.equal(envelope.error.retryable, false);
  assert.equal(envelope.error.port, undefined);
  assert(!JSON.stringify(envelope).includes("synthetic-private-adapter-value"));
});

test("unknown and accessor error fields fail closed without formatting failures", () => {
  for (const code of ["unrecognized-code", "constructor", "__proto__", undefined, { private: "value" }]) {
    const error = new CloudError("DEPENDENCY_UNAVAILABLE", "identity");
    error.code = code;
    const envelope = errorEnvelope(error, "request-a");
    assert.equal(envelope.error.code, "INTERNAL_ERROR");
    assert.equal(envelope.error.port, undefined);
    assert.equal(envelope.error.retryable, false);
  }
  let touched = false;
  const error = new CloudError("DEPENDENCY_UNAVAILABLE", "identity");
  Object.defineProperty(error, "code", { get() { touched = true; throw Error("must not run"); } });
  assert.equal(errorEnvelope(error, "request-a").error.code, "INTERNAL_ERROR");
  Object.defineProperty(error, "code", { value: "DEPENDENCY_UNAVAILABLE" });
  Object.defineProperty(error, "port", { get() { touched = true; throw Error("must not run"); } });
  assert.equal(errorEnvelope(error, "request-a").error.port, undefined);
  assert.equal(touched, false);
});

test("request correlation rejects non-string values without coercion or echo", () => {
  let touched = false;
  const invalid = { private: "synthetic-private-value", toString() { touched = true; return "request-a"; } };
  for (const requestId of [invalid, ["request-a"], null, 123]) {
    const envelope = errorEnvelope(new Error("failure"), requestId);
    assert.equal(envelope.requestId, "unavailable");
    assert(!JSON.stringify(envelope).includes("synthetic-private-value"));
  }
  assert.equal(touched, false);
});
