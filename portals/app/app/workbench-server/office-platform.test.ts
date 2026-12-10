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
import { createHash, generateKeyPairSync } from "node:crypto";
import { createLocalJWKSet, SignJWT } from "jose";
import {
  boundedOfficeBody,
  createProductOffice,
  saveProductOffice,
} from "./office-platform";
import { sealOfficeTicket } from "./office-session";
import type { BidRuntime } from "./service";
import type { WorkbenchAccess } from "./identity";

const eventKey = generateKeyPairSync("ed25519");
const eventVerification = {
  keys: createLocalJWKSet({
    keys: [
      {
        ...eventKey.publicKey.export({ format: "jwk" }),
        kty: "OKP",
        alg: "EdDSA",
        use: "sig",
        kid: "documents-test",
      },
    ],
  }),
};
const master = "ab".repeat(32);
const ticket = {
  scope: { sub: "member", orgId: "tenant", workspaceId: "workspace" },
  grantId: "11111111-1111-4111-8111-111111111111",
  resourceId: "resource",
  version: 1,
  hash: "cd".repeat(32),
  editable: true,
};
async function signedRequest(
  token: string,
  overrides: Record<string, unknown> = {},
) {
  const body = JSON.stringify({
    type: "office.document.save",
    id: "save-1",
    sessionId: "session-1",
    documentKey: "ef".repeat(32),
    resourceId: "resource",
    version: "1",
    status: 6,
    saveUrl: "https://documents.vxture.com/cache/file.xlsx",
    workspace_id: "workspace",
    tenant_id: "tenant",
    product: "bidproposal",
    release_channel: "stable",
    occurred_at: Date.now(),
    ...overrides,
  });
  const ts = Math.floor(Date.now() / 1000);
  const sig = await new SignJWT({
    iss: "https://documents.vxture.com",
    aud: "bidproposal",
    scope: "event:documents.save",
    event_id: JSON.parse(body).id,
    body_sha256: createHash("sha256").update(body).digest("hex"),
    iat: ts,
    exp: ts + 300,
  })
    .setProtectedHeader({
      alg: "EdDSA",
      typ: "vxture-service-event+jwt",
      kid: "documents-test",
    })
    .sign(eventKey.privateKey);
  return new Request(
    "https://product.test/api/office/save?ticket=" + encodeURIComponent(token),
    {
      method: "POST",
      headers: { "x-vxture-signature": sig },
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
    serverOrigin: "https://documents.vxture.com",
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
// ============================================================================
// Service saves keep durable product grants and never depend on live RP sessions.
// ============================================================================
test("a saved retry is acknowledged without fetching an expired temporary URL or checking the user session", async () => {
  const previous = process.env.BID_RUNTIME_MASTER_KEY;
  process.env.BID_RUNTIME_MASTER_KEY = master;
  try {
    const token = await sealOfficeTicket(ticket, master, "save");
    let requests = 0;
    const result = await saveProductOffice(await signedRequest(token), {
      runtime: runtime,
      eventVerification,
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
      saveProductOffice(
        await signedRequest(token, { workspace_id: "foreign" }),
        { runtime, eventVerification },
      ),
    );
  } finally {
    if (previous === undefined) delete process.env.BID_RUNTIME_MASTER_KEY;
    else process.env.BID_RUNTIME_MASTER_KEY = previous;
  }
});
test("Office callback input is bounded before parsing", async () => {
  const request = new Request("https://product.test/api/office/save", {
    method: "POST",
    body: "x".repeat(65),
  });
  await assert.rejects(boundedOfficeBody(request, 64));
});

// ============================================================================
// Admission exercises the actual product grant adapter over an isolated store.
// ============================================================================
function admissionRuntime() {
  const item = {
    id: "resource",
    category: "document",
    versions: [
      { version: 1, name: "file.xlsx", hash: ticket.hash, bytes: 100 },
    ],
  };
  const records = new Map<
    string,
    { id: string; revision: number; markdown: string }
  >([
    [
      "library_item_resource",
      {
        id: "library_item_resource",
        revision: 1,
        markdown: JSON.stringify({
          resourceNumber: "DOC-20261210-0001",
          versions: item.versions,
        }),
      },
    ],
  ]);
  const store = {
    getProductDocument: (_product: string, id: string) => records.get(id),
    putProductDocument: (
      _product: string,
      id: string,
      markdown: string,
      revision: number,
    ) => {
      const prior = records.get(id);
      if ((prior?.revision ?? 0) !== revision) return false;
      records.set(id, { id, markdown, revision: revision + 1 });
      return true;
    },
  };
  const service = {
    scope: () => ({ workspaceId: "workspace", productId: "bidproposal" }),
    library: { get: () => item, list: () => [item] },
    storage: { openLibraryStore: () => ({ store }) },
    run: async (_access: unknown, fn: () => Promise<unknown>) => fn(),
    configurationMutation: async (fn: () => unknown) => fn(),
  } as unknown as BidRuntime;
  return { service, records };
}
test("admission uses the private shared API and existing product identity without platform fallback", async () => {
  const saved = {
    master: process.env.BID_RUNTIME_MASTER_KEY,
    shared: process.env.SHARED_SERVICES_API_URL,
    platform: process.env.PLATFORM_API_URL,
    origin: process.env.NEXT_PUBLIC_APP_URL,
  };
  process.env.BID_RUNTIME_MASTER_KEY = master;
  process.env.SHARED_SERVICES_API_URL = "http://worker-01:8080";
  process.env.PLATFORM_API_URL = "http://old-platform:8080";
  process.env.NEXT_PUBLIC_APP_URL = "https://product.test";
  try {
    const { service, records } = admissionRuntime();
    const access = {
      principal: { ...ticket.scope, sessionId: "rp-session" },
      caller: { mint: {} },
    } as unknown as WorkbenchAccess;
    let calls = 0;
    let minted = 0;
    const ports = {
      runtime: () => service,
      token: async (audience: string) => {
        minted++;
        assert.equal(audience, "office");
        return "existing-product-obo";
      },
      fetch: (async (url, init) => {
        calls++;
        assert.equal(
          String(url),
          "http://worker-01:8080/capabilities/v1/documents/sessions",
        );
        assert.equal(init?.redirect, "error");
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          "Bearer existing-product-obo",
        );
        const request = JSON.parse(String(init?.body));
        assert.equal(request.mode, "edit");
        assert.equal(
          new URL(request.downloadUrl).origin,
          "https://product.test",
        );
        assert.equal(
          new URL(request.saveCallbackUrl).origin,
          "https://product.test",
        );
        return Response.json({
          sessionId: "session-1",
          resourceId: "resource",
          version: "1",
          documentServerOrigin: "https://documents.vxture.com",
          editorConfig: {
            token: "native-engine-configuration",
            document: { key: "ef".repeat(32), permissions: { edit: true } },
            editorConfig: { mode: "edit" },
          },
        });
      }) as typeof fetch,
    };
    const result = await createProductOffice(
      access,
      { id: "resource", version: 1, editable: true },
      ports,
    );
    assert.equal(result.serverUrl, "https://documents.vxture.com");
    assert.equal(calls, 1);
    const grants = [...records.values()].filter((value) =>
      value.id.startsWith("office_grant_"),
    );
    assert.equal(grants.length, 1);
    assert.equal(
      JSON.parse(grants[0]!.markdown).serverOrigin,
      "https://documents.vxture.com",
    );
    delete process.env.SHARED_SERVICES_API_URL;
    await assert.rejects(
      createProductOffice(
        access,
        { id: "resource", version: 1, editable: true },
        ports,
      ),
    );
    for (const base of [
      "http://public.example",
      "https://services.vxture.com",
      "https://external.example",
    ]) {
      process.env.SHARED_SERVICES_API_URL = base;
      await assert.rejects(
        createProductOffice(
          access,
          { id: "resource", version: 1, editable: true },
          ports,
        ),
      );
    }
    assert.equal(calls, 1);
    assert.equal(minted, 1);
  } finally {
    for (const [name, value] of Object.entries({
      BID_RUNTIME_MASTER_KEY: saved.master,
      SHARED_SERVICES_API_URL: saved.shared,
      PLATFORM_API_URL: saved.platform,
      NEXT_PUBLIC_APP_URL: saved.origin,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
