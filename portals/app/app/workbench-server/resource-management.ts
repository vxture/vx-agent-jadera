/**
 * Existing resource metadata, versions and product-owned Office persistence.
 * @package @bidproposal/app
 * @layer Application
 * @category ResourceManagement
 * @author AI-Generated
 * @date 2026-12-09
 */
import type { BidRuntime } from "./service";
import { WorkbenchError } from "./identity";
import { isTemplate, type ResourceData, type ResourceChangeSource, type ResourceReference } from "@bidproposal/shared/resources";
import { createHash, randomUUID } from "node:crypto";
import { fileFormat } from "@bidproposal/shared/file-formats";
import { assertResourceType, resourceTypes, resourceMembers } from "./resource-configuration";
import type { OfficeTicket } from "./office-session";
import type { OfficeSaveEvent } from "./office-contract";

const UUID = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
/** Reverse the existing immutable pins; never infer use from names or text. */
export async function resourceReferences(service: BidRuntime, id: string): Promise<ResourceReference[]> {
  managedResource(service, id);
  const result: ResourceReference[] = [];
  for (const project of await service.listProjects()) {
    try { await service.checkProject(project.id); }
    catch (error) { if (error instanceof WorkbenchError && [403, 404].includes(error.status)) continue; throw error; }
    const compilations = await service.compilations.list(project.id);
    for (const entry of compilations.items.filter(item => item.state === "ready")) {
      const view = await service.checkProject(entry.id);
      const pin = service.library.selections(entry.id, "bidproposal").items.find(item => item.id === id);
      if (pin) result.push({ projectId: entry.id, projectName: project.name, compilationLabel: entry.label,
        owner: project.owner || project.creator, version: pin.version, referencedAt: pin.selectedAt,
        archived: !!view.meta.archivedAt });
    }
  }
  return result.sort((a, b) => b.referencedAt.localeCompare(a.referencedAt));
}
function allocateResourceNumber(service: BidRuntime, category: string) {
  const scope = service.scope(), store = service.storage.openLibraryStore(scope.workspaceId, scope.productId).store;
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format().replace(/\D/g, "");
  const key = "resource_sequence_" + date;
  for (let attempt = 0; attempt < 20; attempt++) {
    const saved = store.getProductDocument(scope.productId, key);
    const value = Number(saved ? JSON.parse(saved.markdown).value : 0) + 1;
    if (!store.putProductDocument(scope.productId, key, JSON.stringify({ value }), saved?.revision || 0)) continue;
    const number = `${isTemplate(category) ? "TPL" : "DOC"}-${date}-${String(value).padStart(4, "0")}`;
    if (!service.library.list(scope).some(item => (JSON.parse(store.getProductDocument(scope.productId, "library_item_" + item.id)?.markdown || "{}").resourceNumber) === number)) return number;
  }
  throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource number allocation busy; retry");
}

export async function importResource(service: BidRuntime, input: Record<string, unknown>, actorId: string, actorName?: string, context: { source?: ResourceChangeSource; avatarSrc?: string } = {}) {
  const actor = { id: actorId, ...(actorName ? { name: actorName } : {}), ...(context.avatarSrc ? { avatarSrc: context.avatarSrc } : {}) };
  const source = context.source || "upload";
  const scope = service.scope();
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const format = fileFormat(name);
  if (!format || !name || name.length > 200 || /[\x00-\x1f\\/]/.test(name))
    throw new WorkbenchError(400, "INVALID_FILE", "Unsupported file or resource type");
  assertResourceType(service,input.category);
  const old = typeof input.id === "string" ? managedResource(service, input.id) : undefined;
  if (old && (input.expectedVersion !== old.versions.length || input.revision !== old.revision || input.category !== old.category))
    throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before uploading");
  if (["docx", "pdf", "md"].includes(format.extension)) {
    const area = service.storage.openLibraryStore(scope.workspaceId, scope.productId);
    const before = old && area.store.getProductDocument(scope.productId, "library_item_" + old.id);
    const item = await service.library.import(scope, input);
    const prior = before ? JSON.parse(before.markdown) : {};
    const saved = area.store.getProductDocument(scope.productId, "library_item_" + item.id)!;
    const current = JSON.parse(saved.markdown);
    const next = { ...current, name: old?.name || current.name,
      resourceNumber: prior.resourceNumber, shortName: prior.shortName,
      description: prior.description || "", usageNotes: prior.usageNotes || "", tags: prior.tags || [],
      createdAt: prior.createdAt || current.versions[0]?.addedAt,
      createdBy: prior.createdBy || (!old ? actor : undefined), updatedBy: actor,
      createdVia: prior.createdVia || (!old ? source : undefined), updatedVia: source,
      metadataHistory: prior.metadataHistory || [],
      ...(prior.officeSaves ? { officeSaves: prior.officeSaves } : {}),
      versions: current.versions.map((entry: ResourceData["versions"][number], index: number) => ({ ...entry,
        uploadedBy: prior.versions?.[index]?.uploadedBy || (index >= (old?.versions.length || 0) ? actor : undefined),
        source: prior.versions?.[index]?.source || (index >= (old?.versions.length || 0) ? source : undefined) })) };
    if (!area.store.putProductDocument(scope.productId, "library_item_" + item.id, JSON.stringify(next), saved.revision))
      throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before uploading");
    return managedResource(service, item.id);
  }
  const bytes = Buffer.from(String(input.base64), "base64");
  if (!bytes.length || bytes.length > 20 * 1024 * 1024 || bytes.toString("base64") !== input.base64)
    throw new WorkbenchError(400, "INVALID_FILE", "Invalid file bytes");
  const valid = format.extension === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : ["jpg", "jpeg"].includes(format.extension) ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : format.extension === "gif" ? /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString())
    : format.extension === "webp" ? bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP"
    : bytes[0] === 80 && bytes[1] === 75;
  if (!valid) throw new WorkbenchError(400, "INVALID_FILE", "File contents do not match its format");
  const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
  const area = service.storage.openLibraryStore(scope.workspaceId, scope.productId);
  const stored = await area.files.putBytes(bytes);
  if (old?.versions.at(-1)?.hash === stored.hash) return old;
  const at = new Date().toISOString(), id = old?.id || randomUUID();
  const version = { ...stored, fileId: "file_" + randomUUID().replaceAll("-", ""), readingId: "", name, mediaType: mime[format.extension as keyof typeof mime], addedAt: at, uploadedBy: actor, source, version: (old?.versions.length || 0) + 1 };
  area.store.addFile({ id: version.fileId, hash: version.hash, bytes: version.bytes, name, mediaType: version.mediaType, addedAt: at });
  const saved = area.store.getProductDocument(scope.productId, "library_item_" + id);
  const prior = saved ? JSON.parse(saved.markdown) : undefined;
  const next = { ...prior, id, name: old?.name || name, category: input.category, versions: [...(old?.versions || []), version], updatedAt: at,
    createdAt: prior?.createdAt || old?.versions[0]?.addedAt || at,
    createdBy: prior?.createdBy || (!old ? actor : undefined), updatedBy: actor,
    createdVia: prior?.createdVia || (!old ? source : undefined), updatedVia: source };
  if (!area.store.putProductDocument(scope.productId, "library_item_" + id, JSON.stringify(next), saved?.revision || 0))
    throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before uploading");
  return managedResource(service, id);
}

/** Product metadata adapter over the runtime's durable resource record. */
export function managedResource(service: BidRuntime, id: string) {
  const scope = service.scope();
  const item = service.library.get(scope, id);
  if (!item) throw new WorkbenchError(404, "NOT_FOUND", "Resource unavailable");
  const store = service.storage.openLibraryStore(scope.workspaceId, scope.productId).store;
  let saved = store.getProductDocument(scope.productId, "library_item_" + id);
  if (saved) {
    const record = JSON.parse(saved.markdown);
    if (!record.resourceNumber || UUID.test(record.resourceNumber)) {
      record.resourceNumber = allocateResourceNumber(service, record.category);
      if (!store.putProductDocument(scope.productId, "library_item_" + id, JSON.stringify(record), saved.revision))
        throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before reading");
      saved = store.getProductDocument(scope.productId, "library_item_" + id);
    }
  }
  const metadata = JSON.parse(saved?.markdown || "{}") as ResourceData;
  const type=resourceTypes(service).items.find(type=>type.id===item.category);
  return { ...item, versions: item.versions.map(entry => ({ ...entry,
      uploadedBy: metadata.versions?.find(version => version.version === entry.version)?.uploadedBy,
      source: metadata.versions?.find(version => version.version === entry.version)?.source })),
    categoryLabel:type?.label,coverStyle:type?.coverStyle||"document",
    resourceNumber: metadata.resourceNumber, shortName: metadata.shortName || "", description: metadata.description || "", usageNotes: metadata.usageNotes || "", tags: metadata.tags || [],
    createdAt: metadata.createdAt, createdBy: metadata.createdBy, updatedBy: metadata.updatedBy,
    createdVia: metadata.createdVia, updatedVia: metadata.updatedVia, revision: saved?.revision || 0 };
}

export function updateResource(service: BidRuntime, id: string, input: Record<string, unknown>, actorId: string, actorName?: string, actorAvatarSrc?: string) {
  const scope = service.scope();
  const store = service.storage.openLibraryStore(scope.workspaceId, scope.productId).store;
  const saved = store.getProductDocument(scope.productId, "library_item_" + id);
  if (!saved) throw new WorkbenchError(404, "NOT_FOUND", "Resource unavailable");
  if (!Number.isSafeInteger(input.revision) || input.revision !== saved.revision)
    throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before saving");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 200 || /[\x00-\x1f\\/]/.test(name))
    throw new WorkbenchError(400, "INVALID_INPUT", "Enter a name and valid resource type");
  assertResourceType(service,input.category);
  const item = JSON.parse(saved.markdown);
  if(Object.hasOwn(input,"updatedBy")||Object.hasOwn(input,"updatedAt")||Object.hasOwn(input,"createdBy")||Object.hasOwn(input,"createdAt"))throw new WorkbenchError(400,"ACTOR_READ_ONLY","Actor records are server-managed");
  let creator=item.createdBy;
  if(Object.hasOwn(input,"createdById")){
    if(item.createdBy?.id)throw new WorkbenchError(409,"CREATOR_LOCKED","Creator is already recorded");
    creator=resourceMembers(service).items.find(member=>member.id===input.createdById);
    if(!creator)throw new WorkbenchError(400,"INVALID_CREATOR","Select a known member of this workspace");
  }
  if (isTemplate(item.category) !== isTemplate(String(input.category)))
    throw new WorkbenchError(400, "COLLECTION_MISMATCH", "Choose a type in the same collection");
  const fields = { resourceNumber: item.resourceNumber || allocateResourceNumber(service, item.category), shortName: item.shortName || "", description: item.description || "", usageNotes: item.usageNotes || "", tags: item.tags || [] };
  if (Object.hasOwn(input, "resourceNumber")) {
    const number = typeof input.resourceNumber === "string" ? input.resourceNumber.trim().toUpperCase() : "";
    if (!/^[A-Z0-9][A-Z0-9._-]{1,47}$/.test(number) || UUID.test(number))
      throw new WorkbenchError(400, "INVALID_INPUT", "Use a business number of 2-48 letters, numbers, dots, dashes or underscores");
    if (service.library.list(scope).some(other => other.id !== id && (JSON.parse(store.getProductDocument(scope.productId, "library_item_" + other.id)?.markdown || "{}").resourceNumber || "").toUpperCase() === number))
      throw new WorkbenchError(409, "NUMBER_CONFLICT", "This resource number is already in use");
    fields.resourceNumber = number;
  }
  if (Object.hasOwn(input, "shortName")) {
    if (typeof input.shortName !== "string" || input.shortName.trim().length > 60 || /[\x00-\x1f]/.test(input.shortName))
      throw new WorkbenchError(400, "INVALID_INPUT", "Use a document short name up to 60 characters");
    fields.shortName = input.shortName.trim();
  }
  for (const [key, limit] of [["description", 1000], ["usageNotes", 2000]] as const) {
    if (!Object.hasOwn(input, key)) continue;
    if (typeof input[key] !== "string" || input[key].length > limit)
      throw new WorkbenchError(400, "INVALID_INPUT", "Resource description or usage notes are too long");
    fields[key] = input[key].trim();
  }
  if (Object.hasOwn(input, "tags")) {
    if (!Array.isArray(input.tags) || input.tags.length > 10 || input.tags.some(tag => typeof tag !== "string" || !tag.trim() || tag.trim().length > 24 || /[\x00-\x1f]/.test(tag)))
      throw new WorkbenchError(400, "INVALID_INPUT", "Use up to ten tags of 24 characters each");
    fields.tags = [...new Set(input.tags.map(tag => tag.trim()))];
  }
  const previous = { name: item.name, category: item.category, resourceNumber: item.resourceNumber || "", shortName: item.shortName || "", description: item.description || "", usageNotes: item.usageNotes || "", tags: item.tags || [] };
  const changed = { name, category: input.category, ...fields };
  if (JSON.stringify(previous) === JSON.stringify(changed)&&JSON.stringify(creator)===JSON.stringify(item.createdBy)) return managedResource(service, id);
  const next = { ...item, ...changed,...(creator?{createdBy:creator}:{}), updatedAt: new Date().toISOString(), updatedBy: { id: actorId, ...(actorName ? { name: actorName } : {}), ...(actorAvatarSrc ? { avatarSrc: actorAvatarSrc } : {}) }, updatedVia: "metadata",
    metadataHistory: [...(item.metadataHistory || []), { actorId, at: new Date().toISOString(), before: {...previous,createdBy:item.createdBy}, after: {...changed,createdBy:creator} }] };
  if (!store.putProductDocument(scope.productId, "library_item_" + id, JSON.stringify(next), saved.revision))
    throw new WorkbenchError(409, "RESOURCE_CONFLICT", "Resource changed; reload before saving");
  return managedResource(service, id);
}

// --- Office grants over the existing encrypted resource store -------------
export interface OfficeGrant {
  ticket: OfficeTicket;
  name: string;
  mediaType: string;
  sessionId?: string;
  documentKey?: string;
  serverOrigin?: string;
}
export interface OfficeSaveReceipt {
  saved: true;
  eventId: string;
  resourceId: string;
  version: string;
}
interface OfficeSaveState {
  version: number;
  hash: string;
  finalized: boolean;
  lastsave: number | null;
  checkpoints: Record<
    string,
    {
      hash: string;
      bytes: number;
      name: string;
      receivedAt: string;
      lastsave: number | null;
    }
  >;
  receipts: Record<
    string,
    OfficeSaveReceipt & { hash: string; status: number }
  >;
}
function officeStore(service: BidRuntime) {
  const scope = service.scope();
  return {
    scope,
    ...service.storage.openLibraryStore(scope.workspaceId, scope.productId),
  };
}
function grantKey(grantId: string) {
  return "office_grant_" + grantId;
}
/** Ticket meaning is stable across JSON/JWE decoding and object key order. */
function sameOfficeTicket(a: OfficeTicket, b: OfficeTicket): boolean {
  return (
    a.grantId === b.grantId &&
    a.resourceId === b.resourceId &&
    a.version === b.version &&
    a.hash === b.hash &&
    a.editable === b.editable &&
    a.scope.sub === b.scope.sub &&
    a.scope.orgId === b.scope.orgId &&
    a.scope.workspaceId === b.scope.workspaceId
  );
}
function resourceConflict(): never {
  throw new WorkbenchError(
    409,
    "OFFICE_RESOURCE_CONFLICT",
    "Document changed; the Office result was retained for recovery",
  );
}

/** Product authorization has already run before creating a narrowly bound file grant. */
export function createOfficeGrant(
  service: BidRuntime,
  ticket: OfficeTicket,
): OfficeGrant {
  const { scope, store } = officeStore(service);
  const item = service.library.get(scope, ticket.resourceId);
  const version = item?.versions.find(
    (entry) => entry.version === ticket.version,
  );
  if (
    !item ||
    !version ||
    version.hash !== ticket.hash ||
    (ticket.editable && item.versions.at(-1)?.version !== ticket.version)
  )
    throw new WorkbenchError(
      409,
      "RESOURCE_CONFLICT",
      "Reload the current file before editing",
    );
  const extension = version.name.split(".").at(-1)?.toLowerCase();
  if (!["docx", "xlsx", "pptx"].includes(extension || ""))
    throw new WorkbenchError(
      400,
      "OFFICE_FORMAT_UNSUPPORTED",
      "This file format is not supported by Office",
    );
  const mediaTypes = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  const grant: OfficeGrant = {
    ticket,
    name: version.name,
    mediaType: mediaTypes[extension as keyof typeof mediaTypes],
  };
  if (
    !store.putProductDocument(
      scope.productId,
      grantKey(ticket.grantId),
      JSON.stringify(grant),
      0,
    )
  )
    throw new WorkbenchError(
      409,
      "OFFICE_GRANT_CONFLICT",
      "Office document setup conflicted; retry explicitly",
    );
  return grant;
}

/** Bind the authenticated platform result before exposing the editor to the browser. */
export function bindOfficeGrant(
  service: BidRuntime,
  ticket: OfficeTicket,
  binding: { sessionId: string; documentKey: string; serverOrigin: string },
) {
  const { scope, store } = officeStore(service);
  const row = store.getProductDocument(
    scope.productId,
    grantKey(ticket.grantId),
  );
  if (!row)
    throw new WorkbenchError(
      404,
      "OFFICE_GRANT_NOT_FOUND",
      "Office grant unavailable",
    );
  const grant = JSON.parse(row.markdown) as OfficeGrant;
  if (!sameOfficeTicket(grant.ticket, ticket) || grant.sessionId)
    throw new WorkbenchError(
      409,
      "OFFICE_GRANT_CONFLICT",
      "Office grant already bound",
    );
  if (
    !store.putProductDocument(
      scope.productId,
      row.id,
      JSON.stringify({ ...grant, ...binding }),
      row.revision,
    )
  )
    throw new WorkbenchError(
      409,
      "OFFICE_GRANT_CONFLICT",
      "Office grant changed",
    );
}

/** Tickets are resource capabilities; callbacks do not revive the original user session. */
export function readOfficeGrant(
  service: BidRuntime,
  ticket: OfficeTicket,
): OfficeGrant {
  const { scope, store } = officeStore(service);
  const row = store.getProductDocument(
    scope.productId,
    grantKey(ticket.grantId),
  );
  const grant = row ? (JSON.parse(row.markdown) as OfficeGrant) : undefined;
  if (
    !grant ||
    !sameOfficeTicket(grant.ticket, ticket) ||
    !grant.sessionId ||
    !grant.documentKey ||
    !grant.serverOrigin
  )
    throw new WorkbenchError(
      404,
      "OFFICE_GRANT_NOT_FOUND",
      "Office grant unavailable",
    );
  return grant;
}

export async function officeFile(service: BidRuntime, ticket: OfficeTicket) {
  const grant = readOfficeGrant(service, ticket),
    { files } = officeStore(service);
  const bytes = Buffer.from(await files.read(ticket.hash));
  if (createHash("sha256").update(bytes).digest("hex") !== ticket.hash)
    throw new WorkbenchError(
      409,
      "FILE_CHANGED",
      "Original file hash mismatch",
    );
  return { grant, bytes };
}

/** A retry after a lost response does not need the temporary DS URL to remain live. */
export function officeSaveReceipt(
  service: BidRuntime,
  ticket: OfficeTicket,
  event: OfficeSaveEvent,
): OfficeSaveReceipt | undefined {
  const grant = readOfficeGrant(service, ticket),
    { scope, store } = officeStore(service);
  const row = store.getProductDocument(
    scope.productId,
    "library_item_" + ticket.resourceId,
  );
  if (!row) return;
  const item = JSON.parse(row.markdown) as ResourceData & {
    officeSaves?: Record<string, OfficeSaveState>;
  };
  const receipt = item.officeSaves?.[grant.documentKey!]?.receipts[event.id];
  if (!receipt) return;
  if (
    receipt.status !== event.status ||
    event.sessionId !== grant.sessionId ||
    event.documentKey !== grant.documentKey
  )
    return resourceConflict();
  return {
    saved: true,
    eventId: receipt.eventId,
    resourceId: receipt.resourceId,
    version: receipt.version,
  };
}

async function retainOfficeConflict(
  service: BidRuntime,
  ticket: OfficeTicket,
  grant: OfficeGrant,
  event: OfficeSaveEvent,
  stored: { hash: string; bytes: number },
) {
  const { scope, store } = officeStore(service);
  const suffix = createHash("sha256")
    .update(ticket.grantId + event.id)
    .digest("hex");
  const key = "office_conflict_" + suffix,
    fileId = "file_office_conflict_" + suffix;
  if (!store.getFile(fileId))
    store.addFile({
      id: fileId,
      ...stored,
      name: grant.name,
      mediaType: grant.mediaType,
      addedAt: new Date().toISOString(),
    });
  if (!store.getProductDocument(scope.productId, key))
    store.putProductDocument(
      scope.productId,
      key,
      JSON.stringify({
        resourceId: ticket.resourceId,
        grantId: ticket.grantId,
        eventId: event.id,
        baseVersion: ticket.version,
        documentKey: grant.documentKey,
        ...stored,
        status: event.status,
        receivedAt: new Date().toISOString(),
      }),
      0,
    );
  await service.observeStorage();
}

/** Persist bytes, resource version and replay receipt in the same existing metadata CAS. */
export async function saveOfficeResource(
  service: BidRuntime,
  ticket: OfficeTicket,
  event: OfficeSaveEvent,
  bytes: Buffer,
): Promise<OfficeSaveReceipt> {
  const grant = readOfficeGrant(service, ticket);
  if (
    !ticket.editable ||
    ![2, 6].includes(event.status) ||
    event.sessionId !== grant.sessionId ||
    event.documentKey !== grant.documentKey
  )
    throw new WorkbenchError(
      403,
      "OFFICE_SAVE_SCOPE_INVALID",
      "Office result does not match the product grant",
    );
  if (
    !bytes.length ||
    bytes.length > 20 * 1024 * 1024 ||
    bytes[0] !== 80 ||
    bytes[1] !== 75
  )
    throw new WorkbenchError(
      400,
      "OFFICE_FILE_INVALID",
      "Office result has an invalid format or size",
    );
  const { scope, store, files } = officeStore(service);
  const stored = await files.putBytes(bytes);
  const row = store.getProductDocument(
    scope.productId,
    "library_item_" + ticket.resourceId,
  );
  if (!row) {
    await retainOfficeConflict(service, ticket, grant, event, stored);
    return resourceConflict();
  }
  const item = JSON.parse(row.markdown) as ResourceData & {
    officeSaves?: Record<string, OfficeSaveState>;
  };
  const state = item.officeSaves?.[grant.documentKey!] ?? {
    version: ticket.version,
    hash: ticket.hash,
    finalized: false,
    lastsave: null,
    checkpoints: {},
    receipts: {},
  };
  const previous = state.receipts[event.id];
  if (previous) {
    if (previous.hash !== stored.hash || previous.status !== event.status)
      return resourceConflict();
    return {
      saved: true,
      eventId: previous.eventId,
      resourceId: previous.resourceId,
      version: previous.version,
    };
  }
  const latest = item.versions.at(-1);
  const stale =
    latest?.version !== state.version ||
    latest.hash !== state.hash ||
    (state.finalized && (event.status === 6 || stored.hash !== state.hash));
  if (stale) {
    await retainOfficeConflict(service, ticket, grant, event, stored);
    return resourceConflict();
  }
  // Force-save snapshots have no guaranteed ordering. Persist every checkpoint,
  // but only the final native save advances the product's formal file version.
  const checkpoint = event.status === 6;
  const changed = !checkpoint && latest.hash !== stored.hash;
  const nextVersion = changed ? latest.version + 1 : latest.version;
  const at = new Date().toISOString();
  const receipt: OfficeSaveReceipt = {
    saved: true,
    eventId: event.id,
    resourceId: ticket.resourceId,
    version: String(nextVersion),
  };
  const version = {
    ...stored,
    fileId: "file_" + randomUUID().replaceAll("-", ""),
    readingId: "",
    name: grant.name,
    mediaType: grant.mediaType,
    addedAt: at,
    uploadedBy: { id: ticket.scope.sub },
    source: "office" as const,
    version: nextVersion,
  };
  if (changed || checkpoint)
    store.addFile({
      id: version.fileId,
      hash: version.hash,
      bytes: version.bytes,
      name: version.name,
      mediaType: version.mediaType,
      addedAt: at,
    });
  const nextState: OfficeSaveState = {
    version: nextVersion,
    hash: checkpoint ? state.hash : stored.hash,
    finalized: state.finalized || event.status === 2,
    lastsave:
      event.lastsave == null
        ? state.lastsave
        : Math.max(event.lastsave, state.lastsave ?? 0),
    checkpoints: {
      ...state.checkpoints,
      ...(checkpoint
        ? {
            [event.id]: {
              ...stored,
              name: grant.name,
              receivedAt: at,
              lastsave: event.lastsave ?? null,
            },
          }
        : {}),
    },
    receipts: {
      ...state.receipts,
      [event.id]: { ...receipt, hash: stored.hash, status: event.status },
    },
  };
  const next = {
    ...item,
    versions: changed ? [...item.versions, version] : item.versions,
    ...(changed
      ? {
          updatedAt: at,
          updatedBy: { id: ticket.scope.sub },
          updatedVia: "office",
        }
      : {}),
    officeSaves: { ...item.officeSaves, [grant.documentKey!]: nextState },
  };
  if (
    !store.putProductDocument(
      scope.productId,
      row.id,
      JSON.stringify(next),
      row.revision,
    )
  ) {
    await retainOfficeConflict(service, ticket, grant, event, stored);
    return resourceConflict();
  }
  await service.observeStorage();
  return receipt;
}
