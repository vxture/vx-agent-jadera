/**
 * Product Office response and webhook trust boundary checks.
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-12-09
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { officeAdmission, verifiedOfficeDelivery } from "./office-contract";
const secret = "test-only-existing-product-webhook-key";
function event() {
  return {
    type: "office.document.save",
    id: "event-1",
    sessionId: "session-1",
    documentKey: "ab".repeat(32),
    resourceId: "resource",
    version: "1",
    status: 6,
    saveUrl: "https://office.test/cache/document.docx",
    workspace_id: "workspace",
    tenant_id: "tenant",
    product: "bidproposal",
    release_channel: "stable",
    occurred_at: Date.now(),
  };
}
function signed(body: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const hash = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `t=${timestamp},v1=${hash}`;
}
test("Office uses only platform-signed config matching the product decision", () => {
  const value = {
    sessionId: "session-1",
    resourceId: "resource",
    version: "1",
    documentServerOrigin: "https://office.test",
    editorConfig: {
      token: "platform-native-signature",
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
    "platform-native-signature",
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
});
test("Office save uses existing raw-body webhook signatures without a provider key", () => {
  const raw = JSON.stringify(event()),
    signature = signed(raw);
  assert.equal(
    verifiedOfficeDelivery(Buffer.from(raw), signature, [secret]).status,
    6,
  );
  assert.throws(() =>
    verifiedOfficeDelivery(
      Buffer.from(raw.replace('"version":"1"', '"version":"2"')),
      signature,
      [secret],
    ),
  );
  assert.throws(() =>
    verifiedOfficeDelivery(Buffer.from(raw), signature, ["wrong"]),
  );
  const foreign = JSON.stringify({ ...event(), product: "another-product" });
  assert.throws(() =>
    verifiedOfficeDelivery(Buffer.from(foreign), signed(foreign), [secret]),
  );
  const malformed = JSON.stringify({ ...event(), status: "6" });
  assert.throws(() =>
    verifiedOfficeDelivery(Buffer.from(malformed), signed(malformed), [secret]),
  );
});
