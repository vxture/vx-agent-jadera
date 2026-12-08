import { isIdentifier, isRevision, type ScopeBinding } from "./contracts.js";
import { CloudError } from "./errors.js";

export type Actor = Readonly<{ kind: "user" | "service"; id: string }>;
export interface Credential { readonly value: string }
/** Trusted adapter output. A future adapter must verify identity, binding and grants. */
export interface IdentityGrant extends ScopeBinding {
  readonly orgId?: string | null;
  readonly actor: Actor;
  readonly mode: "obo" | "service";
  readonly requestedBy?: Actor;
  readonly allowedActions: readonly string[];
  readonly authzRevision: number;
  readonly expiresAtMs: number;
}
export interface IdentityPort {
  readonly configured: boolean;
  authenticate(credential: Credential): Promise<IdentityGrant>;
}
declare const scopeBrand: unique symbol;
export interface Scope extends IdentityGrant { readonly [scopeBrand]: true }
export interface ScopeRequest { readonly workspaceId: string; readonly productId: string; readonly action: string }

// Scope trust is process-local provenance, never a field supplied by a caller/JSON body.
const issued = new WeakSet<object>();
const actionPattern = /^[a-z][a-z0-9]*(?:[.:_-][a-z0-9]+)+$/;
function actorValid(value: Actor | undefined): value is Actor {
  return !!value && (value.kind === "user" || value.kind === "service") && isIdentifier(value.id);
}
function grantValid(grant: IdentityGrant): boolean {
  return !!grant && isIdentifier(grant.tenantId) && isIdentifier(grant.workspaceId) && isIdentifier(grant.productId)
    && (grant.orgId == null || isIdentifier(grant.orgId))
    && actorValid(grant.actor) && (grant.requestedBy === undefined || actorValid(grant.requestedBy))
    && (grant.mode === "obo" && grant.actor.kind === "user" || grant.mode === "service" && grant.actor.kind === "service")
    && Array.isArray(grant.allowedActions) && grant.allowedActions.length <= 100
    && grant.allowedActions.every(action => typeof action === "string" && action.length <= 100 && actionPattern.test(action))
    && new Set(grant.allowedActions).size === grant.allowedActions.length
    && isRevision(grant.authzRevision) && Number.isSafeInteger(grant.expiresAtMs) && grant.expiresAtMs > 0;
}

/** The adapter is wired by the trusted composition root, never selected by an HTTP request. */
export async function authorizeScope(identity: IdentityPort, credential: Credential, request: ScopeRequest): Promise<Scope> {
  if (!credential || typeof credential.value !== "string" || !credential.value || credential.value.length > 65_536
    || !request || !isIdentifier(request.workspaceId) || !isIdentifier(request.productId)
    || typeof request.action !== "string" || request.action.length > 100 || !actionPattern.test(request.action)) {
    throw new CloudError("SCOPE_INVALID");
  }
  if (!identity.configured) throw new CloudError("DEPENDENCY_UNAVAILABLE", "identity");
  const requested = Object.freeze({ workspaceId: request.workspaceId, productId: request.productId, action: request.action });
  const proof = Object.freeze({ value: credential.value });
  const grant = await identity.authenticate(proof);
  if (!grantValid(grant)) throw new CloudError("SCOPE_INVALID");
  if (grant.expiresAtMs <= Date.now()) throw new CloudError("AUTH_EXPIRED");
  if (grant.workspaceId !== requested.workspaceId || grant.productId !== requested.productId) throw new CloudError("SCOPE_MISMATCH");
  if (!grant.allowedActions.includes(requested.action)) throw new CloudError("FORBIDDEN");
  const scope = Object.freeze({
    tenantId: grant.tenantId, workspaceId: grant.workspaceId, productId: grant.productId,
    ...(grant.orgId == null ? {} : { orgId: grant.orgId }),
    actor: Object.freeze({ kind: grant.actor.kind, id: grant.actor.id }), mode: grant.mode,
    ...(grant.requestedBy === undefined ? {} : { requestedBy: Object.freeze({ kind: grant.requestedBy.kind, id: grant.requestedBy.id }) }),
    allowedActions: Object.freeze([...grant.allowedActions]), authzRevision: grant.authzRevision, expiresAtMs: grant.expiresAtMs,
  }) as Scope;
  issued.add(scope);
  return scope;
}

export function assertScope(scope: Scope, action: string): void {
  if (!scope || !issued.has(scope)) throw new CloudError("SCOPE_INVALID");
  if (scope.expiresAtMs <= Date.now()) throw new CloudError("AUTH_EXPIRED");
  if (!scope.allowedActions.includes(action)) throw new CloudError("FORBIDDEN");
}
/** Resource bindings must come from a trusted Repository, not object keys or URL IDs. */
export function assertResourceScope(scope: Scope, action: string, resource: ScopeBinding): void {
  assertScope(scope, action);
  if (!resource || scope.tenantId !== resource.tenantId || scope.workspaceId !== resource.workspaceId
    || scope.productId !== resource.productId) throw new CloudError("SCOPE_MISMATCH");
}
