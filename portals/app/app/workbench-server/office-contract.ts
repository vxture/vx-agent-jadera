/**
 * Product contracts for the independent document service.
 * @package @bidproposal/app
 * @layer Application
 * @category OfficeContract
 * @author AI-Generated
 * @date 2026-12-09
 */
import { BRAND } from "@bidproposal/shared/brand";
import { createHash } from "node:crypto";
import {
  createLocalJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
} from "jose";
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

const EVENT_ISSUER = "https://documents.vxture.com";
const EVENT_JWKS_PATH = "/.well-known/jwks.json";
const EVENT_MAX_AGE_SECONDS = 300;
const JWKS_CACHE_MS = 300_000;
const JWKS_REFRESH_INTERVAL_MS = 30_000;
const JWKS_MAX_BYTES = 16 * 1024;

export interface OfficeEventVerification {
  /** A local trusted resolver keeps unit tests offline. Production loads the pinned service JWKS. */
  keys?: JWTVerifyGetKey;
  now?: () => number;
  fetch?: typeof fetch;
}
interface EventKeyCache {
  resolver?: JWTVerifyGetKey;
  expiresAt: number;
  refreshedAt: number;
  loading?: Promise<JWTVerifyGetKey>;
}
const eventKeys: EventKeyCache = { expiresAt: 0, refreshedAt: 0 };

/** The configured origin comes from the authenticated document service, never the browser. */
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

// ============================================================================
// Service event trust is independent of product provisioning webhook secrets.
// ============================================================================
function eventSignatureError(): WorkbenchError {
  return new WorkbenchError(
    401,
    "OFFICE_SAVE_SIGNATURE_INVALID",
    "Document save signature is invalid",
  );
}
function eventJwksUrl(): URL {
  const url = new URL(
    process.env.DOCUMENTS_EVENT_JWKS_URL || EVENT_JWKS_PATH,
    EVENT_ISSUER,
  );
  if (
    url.origin !== EVENT_ISSUER ||
    url.pathname !== EVENT_JWKS_PATH ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new WorkbenchError(
      503,
      "OFFICE_CONFIGURATION_INVALID",
      "Document event trust is not configured",
    );
  return url;
}
async function loadEventKeys(
  options: OfficeEventVerification,
): Promise<JWTVerifyGetKey> {
  const response = await (options.fetch ?? fetch)(eventJwksUrl(), {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5_000),
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > JWKS_MAX_BYTES
  )
    throw Error("Document event public keys are unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > JWKS_MAX_BYTES) {
        await reader.cancel();
        throw Error("Document event public keys exceed the limit");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const keys = (value as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > 8)
    throw Error("Document event public keys are invalid");
  const seen = new Set<string>();
  for (const entry of keys as unknown[]) {
    const key = entry as Record<string, unknown> | null;
    if (
      !key ||
      typeof key !== "object" ||
      key.kty !== "OKP" ||
      key.crv !== "Ed25519" ||
      key.alg !== "EdDSA" ||
      key.use !== "sig" ||
      !id(key.kid) ||
      typeof key.x !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(key.x) ||
      key.d !== undefined ||
      seen.has(key.kid)
    )
      throw Error("Document event public keys are invalid");
    seen.add(key.kid);
  }
  return createLocalJWKSet(value as JSONWebKeySet);
}
async function cachedEventKeys(
  options: OfficeEventVerification,
  force = false,
): Promise<JWTVerifyGetKey> {
  if (options.keys) return options.keys;
  const now = (options.now ?? Date.now)();
  if (eventKeys.loading) return eventKeys.loading;
  if (eventKeys.resolver && !force && eventKeys.expiresAt > now)
    return eventKeys.resolver;
  if (
    eventKeys.refreshedAt > 0 &&
    now - eventKeys.refreshedAt < JWKS_REFRESH_INTERVAL_MS
  ) {
    if (force) throw eventSignatureError();
    throw new WorkbenchError(
      503,
      "OFFICE_EVENT_KEYS_UNAVAILABLE",
      "Document event public keys are temporarily unavailable",
    );
  }
  eventKeys.refreshedAt = now;
  eventKeys.loading = loadEventKeys(options).catch((error: unknown) => {
    if (error instanceof WorkbenchError) throw error;
    throw new WorkbenchError(
      503,
      "OFFICE_EVENT_KEYS_UNAVAILABLE",
      "Document event public keys are temporarily unavailable",
    );
  });
  try {
    eventKeys.resolver = await eventKeys.loading;
    eventKeys.expiresAt = now + JWKS_CACHE_MS;
    return eventKeys.resolver;
  } finally {
    delete eventKeys.loading;
  }
}

/**
 * Verify an event-only service token and its exact body before parsing instructions.
 * @param raw Original event bytes.
 * @param signature Event JWT from the document service.
 * @param options Trusted key, clock and transport adapters.
 * @returns A verified document save event.
 * @throws {WorkbenchError} When service trust, signature or event binding is invalid.
 */
export async function verifiedOfficeDelivery(
  raw: Uint8Array,
  signature: string | null,
  options: OfficeEventVerification = {},
): Promise<OfficeSaveEvent> {
  if (raw.byteLength > 64 * 1024 || !signature || signature.length > 8192)
    throw eventSignatureError();
  const now = (options.now ?? Date.now)();
  let eventId: string;
  try {
    const header = decodeProtectedHeader(signature);
    if (
      header.alg !== "EdDSA" ||
      header.typ !== "vxture-service-event+jwt" ||
      !id(header.kid) ||
      ["jku", "jwk", "x5u", "x5c", "crit", "b64"].some(
        (field) => header[field] !== undefined,
      )
    )
      throw eventSignatureError();
    const verification = {
      issuer: EVENT_ISSUER,
      audience: BRAND.productCode,
      algorithms: ["EdDSA"],
      requiredClaims: ["iat", "exp"],
      currentDate: new Date(now),
      maxTokenAge: EVENT_MAX_AGE_SECONDS,
    };
    const verify = async (force = false) =>
      jwtVerify(signature, await cachedEventKeys(options, force), verification);
    let verified: Awaited<ReturnType<typeof jwtVerify>>;
    try {
      verified = await verify();
    } catch (error) {
      if (
        options.keys ||
        (error as { code?: string }).code !== "ERR_JWKS_NO_MATCHING_KEY"
      )
        throw error;
      verified = await verify(true);
    }
    const claims = verified.payload;
    if (
      claims.aud !== BRAND.productCode ||
      claims.scope !== "event:documents.save" ||
      !id(claims.event_id) ||
      claims.body_sha256 !== createHash("sha256").update(raw).digest("hex") ||
      !Number.isSafeInteger(claims.iat) ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp! <= claims.iat! ||
      claims.exp! - claims.iat! > EVENT_MAX_AGE_SECONDS ||
      claims.iat! > Math.floor(now / 1000)
    )
      throw eventSignatureError();
    eventId = claims.event_id;
  } catch (error) {
    if (error instanceof WorkbenchError && error.status >= 500) throw error;
    throw eventSignatureError();
  }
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
    value.id !== eventId ||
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
