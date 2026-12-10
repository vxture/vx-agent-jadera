/**
 * Verify transport compatibility and opt-in private service boundaries.
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-12-10
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { assertInternalTarget } from "./internal-target";

// ============================================================================
// Existing callers preserve public HTTPS and private cleartext destinations.
// ============================================================================
test("https is allowed to any host", () => {
  assert.ok(assertInternalTarget("https://public.example.com/x"));
  assert.ok(assertInternalTarget("https://platform.internal/x"));
});

test("http is allowed to loopback / private / tailnet hosts", () => {
  for (const u of [
    "http://localhost:3000/x",
    "http://127.0.0.1/x",
    "http://10.1.2.3/x",
    "http://192.168.1.10/x",
    "http://172.16.5.5/x",
    "http://100.64.0.1/x",
    "http://box.ts.net/x",
    "http://svc.internal/x",
  ]) {
    assert.ok(assertInternalTarget(u), u);
  }
});

test("http is allowed to single-label hosts (container DNS / MagicDNS short names)", () => {
  for (const u of [
    "http://worker-02:3100/v1/chat", // how the platform line publishes Atlas
    "http://vx-worker-02:3120/v1/mcp",
    "http://bidproposal-db:5432/x",
  ]) {
    assert.ok(assertInternalTarget(u), u);
  }
});

test("http to a public host is refused (secret must not cross cleartext)", () => {
  assert.throws(() => assertInternalTarget("http://evil.example.com/x"));
  assert.throws(() => assertInternalTarget("http://8.8.8.8/x"));
  assert.throws(() => assertInternalTarget("http://172.32.0.1/x")); // just outside 172.16/12
});

test("a public IPv6 literal is refused despite having no dot in its hostname", () => {
  // URL.hostname yields the BRACKETED form, which contains no dot - so the
  // single-label rule would wave these through if it were not excluded first.
  assert.throws(() => assertInternalTarget("http://[2606:4700:4700::1111]/x"));
  assert.throws(() =>
    assertInternalTarget("http://[2001:db8::1]:3100/v1/chat"),
  );
  // Loopback stays allowed.
  assert.ok(assertInternalTarget("http://[::1]:3000/x"));
});

// ============================================================================
// Shared capability admission must stay private even when HTTPS is configured.
// ============================================================================
test("private-only targets reject public HTTPS without changing the default", () => {
  for (const url of [
    "https://services.vxture.com/",
    "https://external.example/",
    "https://8.8.8.8/",
    "https://[2606:4700:4700::1111]/",
  ]) {
    assert.throws(() => assertInternalTarget(url, { privateOnly: true }), url);
    assert.ok(assertInternalTarget(url), url);
    assert.ok(assertInternalTarget(url, { privateOnly: false }), url);
  }
});

test("private-only HTTPS uses the existing private host and IP rules", () => {
  for (const url of [
    "https://platform.internal/",
    "https://worker-01/",
    "https://box.ts.net/",
    "https://100.64.0.1/",
    "https://10.1.2.3/",
    "https://[::1]/",
    "http://worker-01:8080/",
  ])
    assert.ok(assertInternalTarget(url, { privateOnly: true }), url);
});
