/**
 * Purpose-bound product file tickets without RP-session or provider credentials.
 * @package @bidproposal/app
 * @layer Application
 * @category OfficeTicket
 * @author AI-Generated
 * @date 2026-12-09
 */
import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import type { Principal } from "./identity";

export interface OfficeTicket {
  scope: Pick<Principal, "sub" | "orgId" | "workspaceId">;
  grantId: string;
  resourceId: string;
  version: number;
  hash: string;
  editable: boolean;
}
export type OfficeTicketPurpose = "download" | "save";
function key(secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(secret))
    throw Error("Product runtime encryption is not configured");
  return createHash("sha256")
    .update("jadera-office-ticket:")
    .update(secret)
    .digest();
}
/** The download ticket bounds initial retrieval; saving also requires a signed platform event. */
export async function sealOfficeTicket(
  value: OfficeTicket,
  secret: string,
  purpose: OfficeTicketPurpose,
) {
  let token = new EncryptJWT({ ...value })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer("jadera-office")
    .setAudience("office-" + purpose)
    .setIssuedAt();
  if (purpose === "download") token = token.setExpirationTime("15m");
  return token.encrypt(key(secret));
}
export async function openOfficeTicket(
  token: string,
  secret: string,
  purpose: OfficeTicketPurpose,
): Promise<OfficeTicket> {
  if (token.length > 8192) throw Error("Invalid Office ticket");
  const { payload } = await jwtDecrypt(token, key(secret), {
    issuer: "jadera-office",
    audience: "office-" + purpose,
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  const scope = payload.scope as Record<string, unknown> | undefined;
  if (
    !scope ||
    ![scope.sub, scope.orgId, scope.workspaceId].every(
      (value) =>
        typeof value === "string" && value.length > 0 && value.length <= 128,
    ) ||
    Object.keys(scope).some(
      (field) => !["sub", "orgId", "workspaceId"].includes(field),
    ) ||
    typeof payload.grantId !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(payload.grantId) ||
    typeof payload.resourceId !== "string" ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(payload.resourceId) ||
    !Number.isSafeInteger(payload.version) ||
    Number(payload.version) < 1 ||
    typeof payload.hash !== "string" ||
    !/^[a-f0-9]{64}$/.test(payload.hash) ||
    typeof payload.editable !== "boolean"
  )
    throw Error("Invalid Office ticket");
  return {
    scope: scope as unknown as OfficeTicket["scope"],
    grantId: payload.grantId,
    resourceId: payload.resourceId,
    version: Number(payload.version),
    hash: payload.hash,
    editable: payload.editable,
  };
}
/** Callbacks use their persisted product grant, never a visitor's or expired RP session. */
export function officePrincipal(ticket: OfficeTicket): Principal {
  return { ...ticket.scope, sessionId: "office-grant:" + ticket.grantId };
}
