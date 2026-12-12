import { CloudError } from "./errors.js";

export const SCHEMA_VERSION = 1 as const;
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
export interface ScopeBinding {
  readonly tenantId: string;
  readonly workspaceId: string;
  readonly productId: string;
}
export interface CommandEnvelope {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly requestId: string;
  readonly idempotencyKey: string;
  readonly expectedRevision: number;
  readonly payload: JsonValue;
}
export interface ResultEnvelope<T> {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly requestId: string;
  readonly revision: number;
  readonly data: T;
}

// Contracts only: these types neither create jobs nor implement execution/persistence.
export type JobState = "queued" | "running" | "verifying" | "needs_input" | "paused" | "cancelled"
  | "failed" | "unknown_outcome" | "succeeded" | "stale";
export interface JobSnapshot {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly scope: ScopeBinding;
  readonly jobId: string;
  readonly revision: number;
  readonly inputFingerprint: string;
  readonly state: JobState;
}
export interface AttemptSnapshot {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly scope: ScopeBinding;
  readonly jobId: string;
  readonly attemptId: string;
  readonly requestId: string;
  readonly inputFingerprint: string;
  readonly fencingToken: number;
  readonly outcome: "pending" | "succeeded" | "failed" | "unknown";
  readonly providerRequestId?: string;
}
export interface ExecutionEvent {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly scope: ScopeBinding;
  readonly eventId: string;
  readonly jobId: string;
  readonly sequence: number;
  readonly revision: number;
  readonly body:
    | { readonly kind: "job_state"; readonly state: JobState }
    | { readonly kind: "attempt_progress"; readonly attemptId: string; readonly textChars: number;
        readonly reasoningChars: number; readonly lastModelDataAtMs: number };
}

export function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value);
}
export function isRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
export function assertExpectedRevision(expected: number, actual: number): void {
  if (!isRevision(expected) || !isRevision(actual)) throw new CloudError("CONTRACT_INVALID");
  if (expected !== actual) throw new CloudError("REVISION_CONFLICT");
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

/** A bounded detached JSON snapshot; accessors, exotic objects and cycles cannot run. */
function copyJson(value: unknown, budget: { left: number }, depth = 0): JsonValue {
  if (--budget.left < 0 || depth > 32) throw new CloudError("CONTRACT_INVALID");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    if (value.length > budget.left) throw new CloudError("CONTRACT_INVALID");
    return Object.freeze(Array.from({ length: value.length }, (_, index) => {
      const item = Object.getOwnPropertyDescriptor(value, String(index));
      if (!item || !("value" in item)) throw new CloudError("CONTRACT_INVALID");
      return copyJson(item.value, budget, depth + 1);
    }));
  }
  if (!record(value)) throw new CloudError("CONTRACT_INVALID");
  const result: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") throw new CloudError("CONTRACT_INVALID");
    const item = Object.getOwnPropertyDescriptor(value, key)!;
    if (!("value" in item)) throw new CloudError("CONTRACT_INVALID");
    result[key] = copyJson(item.value, budget, depth + 1);
  }
  return Object.freeze(result);
}

export function parseCommandEnvelope(input: unknown): CommandEnvelope {
  if (!record(input)) throw new CloudError("CONTRACT_INVALID");
  const keys = ["schemaVersion", "requestId", "idempotencyKey", "expectedRevision", "payload"];
  if (Reflect.ownKeys(input).length !== keys.length || keys.some(key => {
    const item = Object.getOwnPropertyDescriptor(input, key);
    return !item || !("value" in item);
  })) throw new CloudError("CONTRACT_INVALID");
  if (input.schemaVersion !== SCHEMA_VERSION || !isIdentifier(input.requestId)
    || !isIdentifier(input.idempotencyKey) || !isRevision(input.expectedRevision)) {
    throw new CloudError("CONTRACT_INVALID");
  }
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION, requestId: input.requestId, idempotencyKey: input.idempotencyKey,
    expectedRevision: input.expectedRevision, payload: copyJson(input.payload, { left: 10_000 }),
  });
}
