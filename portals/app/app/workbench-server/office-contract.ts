/**
 * Product contracts for the platform-signed Office module.
 * @package @bidproposal/app
 * @layer Application
 * @category OfficeContract
 * @author AI-Generated
 * @date 2026-12-09
 */
import { BRAND } from "@bidproposal/shared/brand";
import { verifySignature } from "../provisioning/lib/verify";
import { WorkbenchError } from "./identity";

export interface OfficeAdmission {
  sessionId: string;
  resourceId: string;
  version: string;
  documentServerOrigin: string;
  editorConfig: Record<string, unknown>;
}
export interface OfficeSaveEvent {
  type: "office.document.save";
  id: string;
  sessionId: string;
  documentKey: string;
  resourceId: string;
  version: string;
  status: number;
  saveUrl: string | null;
  workspace_id: string;
  tenant_id: string;
  product: string;
  release_channel: "stable" | "beta" | "canary";
  occurred_at: number;
  forcesavetype?: number | null;
  lastsave?: number | null;
}
const id = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);

/** The configured origin comes from the authenticated platform, never the browser. */
export function officeOrigin(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new WorkbenchError(
      503,
      "OFFICE_CONFIGURATION_INVALID",
      "Office service configuration is invalid",
    );
  return url.origin;
}
/** Reject a response that changes the product's resource or requested edit mode. */
export function officeAdmission(
  value: unknown,
  expected: { resourceId: string; version: number; editable: boolean },
): OfficeAdmission {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid Office response");
  const row = value as Record<string, unknown>;
  const config = row.editorConfig as Record<string, unknown> | undefined;
  const document = config?.document as Record<string, unknown> | undefined;
  const editor = config?.editorConfig as Record<string, unknown> | undefined;
  const permissions = document?.permissions as
    | Record<string, unknown>
    | undefined;
  if (
    !id(row.sessionId) ||
    row.resourceId !== expected.resourceId ||
    row.version !== String(expected.version) ||
    typeof row.documentServerOrigin !== "string" ||
    typeof config?.token !== "string" ||
    typeof document?.key !== "string" ||
    !/^[a-f0-9]{64}$/.test(document.key) ||
    editor?.mode !== (expected.editable ? "edit" : "view") ||
    permissions?.edit !== expected.editable
  )
    throw new WorkbenchError(
      502,
      "OFFICE_RESPONSE_INVALID",
      "Office returned a mismatched document configuration",
    );
  return {
    sessionId: row.sessionId,
    resourceId: expected.resourceId,
    version: String(expected.version),
    documentServerOrigin: officeOrigin(row.documentServerOrigin),
    editorConfig: config,
  };
}

// --- Existing product webhook trust --------------------------------------
/** Verify raw bytes before parsing any save instruction. */
export function verifiedOfficeDelivery(
  raw: Uint8Array,
  signature: string | null,
  secrets: string[],
): OfficeSaveEvent {
  if (raw.byteLength > 64 * 1024 || !verifySignature(raw, signature, secrets))
    throw new WorkbenchError(
      401,
      "OFFICE_SAVE_SIGNATURE_INVALID",
      "Office save signature is invalid",
    );
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(Buffer.from(raw).toString("utf8"));
  } catch {
    throw new WorkbenchError(
      400,
      "OFFICE_SAVE_INVALID",
      "Invalid Office save event",
    );
  }
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    value.type !== "office.document.save" ||
    !id(value.id) ||
    !id(value.sessionId) ||
    !id(value.resourceId) ||
    typeof value.version !== "string" ||
    !/^[1-9][0-9]*$/.test(value.version) ||
    typeof value.documentKey !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.documentKey) ||
    ![1, 2, 3, 4, 6, 7].includes(Number(value.status)) ||
    typeof value.status !== "number" ||
    !id(value.workspace_id) ||
    !id(value.tenant_id) ||
    value.product !== BRAND.productCode ||
    !["stable", "beta", "canary"].includes(String(value.release_channel)) ||
    typeof value.occurred_at !== "number" ||
    !Number.isFinite(value.occurred_at) ||
    value.occurred_at <= 0 ||
    ([2, 6].includes(value.status)
      ? typeof value.saveUrl !== "string"
      : value.saveUrl !== null)
  )
    throw new WorkbenchError(
      400,
      "OFFICE_SAVE_INVALID",
      "Invalid Office save event",
    );
  for (const field of ["forcesavetype", "lastsave"]) {
    if (
      value[field] != null &&
      (typeof value[field] !== "number" ||
        !Number.isFinite(value[field]) ||
        Number(value[field]) < 0)
    )
      throw new WorkbenchError(
        400,
        "OFFICE_SAVE_INVALID",
        "Invalid Office save event",
      );
  }
  return value as unknown as OfficeSaveEvent;
}
