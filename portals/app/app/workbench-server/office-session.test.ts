/**
 * Product file tickets isolate purposes and never contain RP credentials.
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-12-09
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  sealOfficeTicket,
  openOfficeTicket,
  officePrincipal,
} from "./office-session";
const secret = "ab".repeat(32);
const value = {
  scope: { sub: "member", orgId: "org", workspaceId: "workspace" },
  grantId: "11111111-1111-4111-8111-111111111111",
  resourceId: "resource",
  version: 1,
  hash: "cd".repeat(32),
  editable: false,
};
test("Office retrieval and save tickets are purpose-bound without user-session renewal", async () => {
  const download = await sealOfficeTicket(value, secret, "download"),
    save = await sealOfficeTicket(value, secret, "save");
  assert.deepEqual(await openOfficeTicket(download, secret, "download"), value);
  assert.deepEqual(await openOfficeTicket(save, secret, "save"), value);
  await assert.rejects(openOfficeTicket(download, secret, "save"));
  await assert.rejects(openOfficeTicket(save, secret, "download"));
  await assert.rejects(openOfficeTicket(save, "cd".repeat(32), "save"));
  assert.equal(
    officePrincipal(value).sessionId,
    "office-grant:" + value.grantId,
  );
  assert.equal(
    JSON.stringify(await openOfficeTicket(save, secret, "save")).includes(
      "sessionId",
    ),
    false,
  );
  const parts = save.split(".");
  parts[3] = (parts[3]![0] === "a" ? "b" : "a") + parts[3]!.slice(1);
  await assert.rejects(openOfficeTicket(parts.join("."), secret, "save"));
});
