/**
 * Office transport preserves trusted sources and durable product save receipts.
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-12-09
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { boundedOfficeBody, saveProductOffice } from "./office-platform";
import { sealOfficeTicket } from "./office-session";
import type { BidRuntime } from "./service";

const secret = "test-only-product-webhook-secret";
const master = "ab".repeat(32);
const ticket = {
  scope: { sub: "member", orgId: "tenant", workspaceId: "workspace" },
  grantId: "11111111-1111-4111-8111-111111111111",
  resourceId: "resource",
  version: 1,
  hash: "cd".repeat(32),
  editable: true,
};
function signedRequest(token: string, overrides: Record<string, unknown> = {}) {
  const body = JSON.stringify({
    type: "office.document.save",
    id: "save-1",
    sessionId: "session-1",
    documentKey: "ef".repeat(32),
    resourceId: "resource",
    version: "1",
    status: 6,
    saveUrl: "https://office.test/cache/file.xlsx",
    workspace_id: "workspace",
    tenant_id: "tenant",
    product: "bidproposal",
    release_channel: "stable",
    occurred_at: Date.now(),
    ...overrides,
  });
  const ts = Math.floor(Date.now() / 1000),
    sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return new Request(
    "https://product.test/api/office/save?ticket=" + encodeURIComponent(token),
    {
      method: "POST",
      headers: { "x-vxture-signature": `t=${ts},v1=${sig}` },
      body,
    },
  );
}
function runtime() {
  const grant = {
    ticket,
    name: "file.xlsx",
    mediaType: "application/octet-stream",
    sessionId: "session-1",
    documentKey: "ef".repeat(32),
    serverOrigin: "https://office.test",
  };
  const receipt = {
    saved: true,
    eventId: "save-1",
    resourceId: "resource",
    version: "2",
    hash: "dd".repeat(32),
    status: 6,
  };
  return {
    scope: () => ({ workspaceId: "workspace", productId: "bidproposal" }),
    storage: {
      openLibraryStore: () => ({
        store: {
          getProductDocument: (_product: string, key: string) => ({
            markdown: JSON.stringify(
              key.startsWith("office_grant_")
                ? grant
                : {
                    officeSaves: {
                      [grant.documentKey]: { receipts: { "save-1": receipt } },
                    },
                  },
            ),
          }),
        },
      }),
    },
  } as unknown as BidRuntime;
}
test("a saved retry is acknowledged without fetching an expired temporary URL or checking the user session", async () => {
  const previous = {
    master: process.env.BID_RUNTIME_MASTER_KEY,
    webhook: process.env.PROVISION_WEBHOOK_SECRET,
  };
  process.env.BID_RUNTIME_MASTER_KEY = master;
  process.env.PROVISION_WEBHOOK_SECRET = secret;
  try {
    const token = await sealOfficeTicket(ticket, master, "save");
    let requests = 0;
    const result = await saveProductOffice(signedRequest(token), {
      runtime: runtime,
      fetch: (async () => {
        requests++;
        throw Error("Expired DS cache URL");
      }) as typeof fetch,
    });
    assert.deepEqual(result, {
      saved: true,
      eventId: "save-1",
      resourceId: "resource",
      version: "2",
    });
    assert.equal(requests, 0);
    await assert.rejects(
      saveProductOffice(signedRequest(token, { workspace_id: "foreign" }), {
        runtime: runtime,
      }),
    );
  } finally {
    if (previous.master === undefined)
      delete process.env.BID_RUNTIME_MASTER_KEY;
    else process.env.BID_RUNTIME_MASTER_KEY = previous.master;
    if (previous.webhook === undefined)
      delete process.env.PROVISION_WEBHOOK_SECRET;
    else process.env.PROVISION_WEBHOOK_SECRET = previous.webhook;
  }
});
test("Office callback input is bounded before parsing", async () => {
  const request = new Request("https://product.test/api/office/save", {
    method: "POST",
    body: "x".repeat(65),
  });
  await assert.rejects(boundedOfficeBody(request, 64));
});
