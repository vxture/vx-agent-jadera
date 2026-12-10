/**
 * Product-owned Office admission, restricted retrieval and durable save adapter.
 * @package @bidproposal/app
 * @layer Application
 * @category DocumentServiceAdapter
 * @author AI-Generated
 * @date 2026-12-09
 */
import { randomUUID } from "node:crypto";
import { getOidcConfig } from "../auth/lib/config";
import { BRAND } from "@bidproposal/shared/brand";
import { assertInternalTarget } from "../lib/internal-target";
import { mintS2SToken } from "../lib/s2s-token";
import { WorkbenchError, type WorkbenchAccess } from "./identity";
import { runtimeFor } from "./host";
import {
  officeAdmission,
  verifiedOfficeDelivery,
  type OfficeEventVerification,
} from "./office-contract";
import {
  sealOfficeTicket,
  openOfficeTicket,
  officePrincipal,
  type OfficeTicket,
} from "./office-session";
import {
  managedResource,
  createOfficeGrant,
  bindOfficeGrant,
  readOfficeGrant,
  officeFile,
  officeSaveReceipt,
  saveOfficeResource,
} from "./resource-management";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_EVENT_BYTES = 64 * 1024;
interface OfficePorts {
  fetch?: typeof fetch;
  token?: typeof mintS2SToken;
  runtime?: typeof runtimeFor;
  eventVerification?: OfficeEventVerification;
}
function productSecret(): string {
  const key = process.env.BID_RUNTIME_MASTER_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key))
    throw new WorkbenchError(
      503,
      "RUNTIME_NOT_CONFIGURED",
      "Product file encryption is unavailable",
    );
  return key;
}
function ticketUrl(
  base: string,
  operation: "download" | "save",
  ticket: string,
) {
  const url = new URL("/api/office/" + operation, base);
  url.searchParams.set("ticket", ticket);
  return url.href;
}
function productOrigin(): string {
  const url = new URL(getOidcConfig().appOrigin);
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
      "Product origin is unavailable",
    );
  return url.origin;
}
/**
 * Read a bounded request body before parsing.
 * @param request Incoming Office request.
 * @param limit Maximum accepted bytes.
 * @returns The complete body bytes.
 * @throws {WorkbenchError} When the body exceeds the limit.
 */
export async function boundedOfficeBody(
  request: Request,
  limit = MAX_EVENT_BYTES,
): Promise<Buffer> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new WorkbenchError(
          413,
          "OFFICE_REQUEST_TOO_LARGE",
          "Office request is too large",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

// --- Admission: only the product performs business authorization ---------
/**
 * Create an editor configuration after product authorization.
 * @param access Existing authorized product context.
 * @param raw Requested resource version and editing mode.
 * @param ports Optional transport and runtime adapters.
 * @returns The bound native editor configuration.
 * @throws {WorkbenchError} When the resource or Office service is unavailable.
 */
export async function createProductOffice(
  access: WorkbenchAccess,
  raw: unknown,
  ports: OfficePorts = {},
) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new WorkbenchError(
      400,
      "OFFICE_REQUEST_INVALID",
      "Invalid Office request",
    );
  const input = raw as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) => !["id", "version", "editable"].includes(key),
    ) ||
    typeof input.id !== "string" ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(input.id) ||
    !Number.isSafeInteger(input.version) ||
    Number(input.version) < 1 ||
    typeof input.editable !== "boolean"
  )
    throw new WorkbenchError(
      400,
      "OFFICE_REQUEST_INVALID",
      "Invalid Office request",
    );
  const service = (ports.runtime ?? runtimeFor)(access.principal),
    versionNumber = Number(input.version),
    resourceId = input.id,
    editable = input.editable;
  return service.run(access, async () => {
    const item = managedResource(service, resourceId);
    const source = item.versions.find(
      (version) => version.version === versionNumber,
    );
    if (
      !source ||
      (editable && item.versions.at(-1)?.version !== versionNumber)
    )
      throw new WorkbenchError(
        409,
        "RESOURCE_CONFLICT",
        "Reload the current document before editing",
      );
    const ticket: OfficeTicket = {
      grantId: randomUUID(),
      scope: {
        sub: access.principal.sub,
        orgId: access.principal.orgId,
        workspaceId: access.principal.workspaceId,
      },
      resourceId,
      version: versionNumber,
      hash: source.hash,
      editable,
    };
    const secret = productSecret(),
      origin = productOrigin();
    const grant = await service.configurationMutation(async () =>
      createOfficeGrant(service, ticket),
    );
    const download = await sealOfficeTicket(ticket, secret, "download"),
      save = await sealOfficeTicket(ticket, secret, "save");
    const base = process.env.SHARED_SERVICES_API_URL;
    if (!base)
      throw new WorkbenchError(
        503,
        "OFFICE_UNAVAILABLE",
        "Document service is unavailable",
      );
    const target = assertInternalTarget(base, { privateOnly: true });
    if (
      target.username ||
      target.password ||
      target.pathname !== "/" ||
      target.search ||
      target.hash
    )
      throw new WorkbenchError(
        503,
        "OFFICE_CONFIGURATION_INVALID",
        "Shared service address must be a trusted base URL",
      );
    target.pathname = "/capabilities/v1/documents/sessions";
    const token = await (ports.token ?? mintS2SToken)(
      "office",
      access.caller.mint,
    );
    const response = await (ports.fetch ?? fetch)(target, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        resourceId,
        version: String(versionNumber),
        title: grant.name,
        fileType: grant.name.split(".").at(-1)!.toLowerCase(),
        mode: editable ? "edit" : "view",
        downloadUrl: ticketUrl(origin, "download", download),
        saveCallbackUrl: ticketUrl(origin, "save", save),
        permissions: { download: true, print: true, copy: true },
      }),
    });
    if (!response.ok)
      throw new WorkbenchError(
        response.status >= 500 ? 503 : response.status,
        "OFFICE_UNAVAILABLE",
        "Office document service is unavailable",
      );
    const admission = officeAdmission(await response.json(), {
      resourceId,
      version: versionNumber,
      editable,
    });
    const document = admission.editorConfig.document as { key: string };
    await service.configurationMutation(async () =>
      bindOfficeGrant(service, ticket, {
        sessionId: admission.sessionId,
        documentKey: document.key,
        serverOrigin: admission.documentServerOrigin,
      }),
    );
    return {
      sessionId: admission.sessionId,
      serverUrl: admission.documentServerOrigin,
      config: admission.editorConfig,
    };
  });
}

// --- Retrieval and save capabilities outlive the original login ----------
async function productTicket(request: Request, purpose: "download" | "save") {
  const value = new URL(request.url).searchParams.get("ticket");
  if (!value)
    throw new WorkbenchError(
      401,
      "OFFICE_TICKET_REQUIRED",
      "Office file ticket is required",
    );
  try {
    return await openOfficeTicket(value, productSecret(), purpose);
  } catch {
    throw new WorkbenchError(
      401,
      "OFFICE_TICKET_INVALID",
      "Office file ticket is invalid",
    );
  }
}
/**
 * Retrieve the immutable file bound to a product download ticket.
 * @param request Request containing the purpose-bound ticket.
 * @param ports Optional transport and runtime adapters.
 * @returns The original verified file response.
 * @throws {WorkbenchError} When the ticket, binding or file is invalid.
 */
export async function downloadProductOffice(
  request: Request,
  ports: OfficePorts = {},
): Promise<Response> {
  const ticket = await productTicket(request, "download"),
    service = (ports.runtime ?? runtimeFor)(officePrincipal(ticket));
  const { grant, bytes } = await officeFile(service, ticket);
  return new Response(Uint8Array.from(bytes), {
    headers: {
      "content-type": grant.mediaType,
      "content-disposition":
        "attachment; filename*=UTF-8''" + encodeURIComponent(grant.name),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
async function savedBytes(
  url: string,
  expectedOrigin: string,
  send: typeof fetch,
) {
  const target = new URL(url);
  if (
    target.origin !== expectedOrigin ||
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    target.hash
  )
    throw new WorkbenchError(
      400,
      "OFFICE_SAVE_SOURCE_INVALID",
      "Office save source is invalid",
    );
  const response = await send(target, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!response.ok || !response.body)
    throw new WorkbenchError(
      503,
      "OFFICE_SAVE_DOWNLOAD_FAILED",
      "Office result could not be retrieved",
    );
  if (Number(response.headers.get("content-length")) > MAX_FILE_BYTES)
    throw new WorkbenchError(
      413,
      "OFFICE_FILE_TOO_LARGE",
      "Office result is too large",
    );
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > MAX_FILE_BYTES) {
        await reader.cancel();
        throw new WorkbenchError(
          413,
          "OFFICE_FILE_TOO_LARGE",
          "Office result is too large",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}
/**
 * Persist a signed Office result using the product's durable resource binding.
 * @param request Signed document-service event and purpose-bound save ticket.
 * @param ports Optional transport and runtime adapters.
 * @returns A durable save receipt or non-save event acknowledgment.
 * @throws {WorkbenchError} When verification, retrieval or persistence fails.
 */
export async function saveProductOffice(
  request: Request,
  ports: OfficePorts = {},
) {
  const raw = await boundedOfficeBody(request);
  const event = await verifiedOfficeDelivery(
    raw,
    request.headers.get("x-vxture-signature"),
    ports.eventVerification,
  );
  const ticket = await productTicket(request, "save"),
    service = (ports.runtime ?? runtimeFor)(officePrincipal(ticket));
  const grant = readOfficeGrant(service, ticket);
  if (
    event.resourceId !== ticket.resourceId ||
    event.version !== String(ticket.version) ||
    event.workspace_id !== ticket.scope.workspaceId ||
    event.tenant_id !== ticket.scope.orgId ||
    event.product !== BRAND.productCode ||
    event.sessionId !== grant.sessionId ||
    event.documentKey !== grant.documentKey
  )
    throw new WorkbenchError(
      403,
      "OFFICE_SAVE_SCOPE_INVALID",
      "Office result does not match the product file",
    );
  if (![2, 6].includes(event.status))
    return { received: true, eventId: event.id };
  const receipt = officeSaveReceipt(service, ticket, event);
  if (receipt) return receipt;
  const bytes = await savedBytes(
    event.saveUrl!,
    grant.serverOrigin!,
    ports.fetch ?? fetch,
  );
  return service.configurationMutation(() =>
    saveOfficeResource(service, ticket, event, bytes),
  );
}
