import { authorizeScope } from "../dist/scope.js";

// Synthetic identity adapter only; never included in the compiled artifact.
export const actions = ["project.read", "project.write", "file.read", "file.write", "capability.invoke", "document.view", "document.edit", "document.convert"];
export function grant(overrides = {}) {
  return {
    tenantId: "tenant-a", workspaceId: "workspace-a1", productId: "product-existing-id", orgId: null,
    actor: { kind: "user", id: "user-a" }, mode: "obo", allowedActions: [...actions],
    authzRevision: 7, expiresAtMs: Date.now() + 60_000, ...overrides,
  };
}
export function identity(value = grant()) {
  return { configured: true, async authenticate() { return value; } };
}
export const credential = { value: "synthetic-test-proof" };
export const request = { workspaceId: "workspace-a1", productId: "product-existing-id", action: "project.read" };
export const code = expected => error => error?.code === expected;
export async function scope(overrides = {}) { return authorizeScope(identity(grant(overrides)), credential, request); }
export const resource = {
  tenantId: "tenant-a", workspaceId: "workspace-a1", productId: "product-existing-id",
  resourceId: "file-a", versionId: "version-a", sha256: "a".repeat(64),
};
export function command(overrides = {}) {
  return { schemaVersion: 1, requestId: "request-a", idempotencyKey: "command-a", expectedRevision: 0, payload: { title: "测试项目" }, ...overrides };
}
