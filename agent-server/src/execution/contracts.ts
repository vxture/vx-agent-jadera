import { createHash } from "node:crypto";
import { parseCommandEnvelope, isIdentifier, type JsonValue } from "../contracts.js";
import { CloudError } from "../errors.js";
import { isDatabaseUuid } from "../persistence/postgres.js";

export const EXECUTION_VERSION = 2 as const;
export const states = ["queued","running","verifying","needs_input","paused","cancelled","failed","unknown_outcome","succeeded","stale","waiting_retry","authorization_required","reconciling","waiting_capability"] as const;
export type State = typeof states[number];
export type Phase = "prepared"|"dispatch_intent"|"receiving"|"result_durable"|"verified"|"applied"|"unknown";
export type Outcome = "pending"|"succeeded"|"failed"|"unknown";
export type Operation = "start"|"pause"|"resume"|"cancel"|"retrySelected"|"restart"|"replan"|"decide";
export type Data = { readonly [key: string]: JsonValue };
export interface StepSpec {
  readonly key: string;
  readonly kind: string;
  readonly handlerVersion: string;
  readonly validatorVersion: string;
  readonly dependencies: readonly string[];
  readonly input: Data;
  readonly fingerprint: string;
  readonly maxAttempts: number;
}
export interface Plan {
  readonly projectId: string;
  readonly versionId: string;
  readonly target: string;
  readonly maxUnits: number;
  readonly steps: readonly StepSpec[];
}
export interface ExecutionCommand {
  readonly schemaVersion: 2; readonly requestId: string; readonly idempotencyKey: string;
  readonly expectedRevision: string; readonly operation: Operation; readonly payload: Data;
}
export interface Progress {
  readonly textChars: number; readonly reasoningChars: number;
  readonly hasData: boolean; readonly providerRequestId?: string;
  readonly toolCalls?: number;
}
export type ProviderResult =
  | { readonly kind: "success"; readonly value: Data; readonly receipt: string }
  | { readonly kind: "not_sent"|"known_failed"; readonly code: string; readonly retryAfterMs?: number }
  | { readonly kind: "unknown"; readonly code: string }
  | { readonly kind: "authorization_required"|"waiting_capability"; readonly code: string }
  | { readonly kind: "deferred";readonly code:string;readonly retryAfterMs:number }
  | { readonly kind: "needs_input"; readonly choices: readonly string[] };
export interface ProviderRequest {
  readonly attemptId: string; readonly stepId: string; readonly fingerprint: string;
  readonly spec: StepSpec; readonly providerRequestId?: string;
  readonly decision?: string;
  readonly execution?: {readonly runId:string;readonly projectId:string;readonly currentAttemptId:string;readonly fence:string};
}
export interface Provider {
  readonly querySupported: boolean;
  execute(request: ProviderRequest, progress: (value: Progress) => Promise<void>, signal: AbortSignal): Promise<ProviderResult>;
  query(request: ProviderRequest, signal: AbortSignal, progress?: (value:Progress)=>Promise<void>): Promise<ProviderResult>;
}
export interface Handler {
  readonly version: string; readonly validatorVersion: string;
  verify(value: Data, spec: StepSpec): boolean;
}
export type Registry = Readonly<Record<string, Handler>>;
export function detached(value: unknown,limit=65536): JsonValue {
  const copy = parseCommandEnvelope({schemaVersion:1,requestId:"execution",idempotencyKey:"execution",expectedRevision:0,payload:value}).payload;
  if (new TextEncoder().encode(JSON.stringify(copy)).byteLength > limit) throw new CloudError("CONTRACT_INVALID");
  return copy;
}
export function data(value: unknown,limit=65536): Data {
  const v = detached(value,limit);
  if (!v || Array.isArray(v) || typeof v !== "object") throw new CloudError("CONTRACT_INVALID");
  return v as Data;
}
export function canonical(value: unknown): string {
  const v = detached(value,4194304);
  // Ordinal ordering is deterministic across locales and preserves existing hashes.
  const compareKeys = (left:string,right:string):number => {
    if (left < right) return -1;
    return Number(left > right);
  };
  const order = (x: JsonValue): JsonValue => Array.isArray(x) ? x.map(order) : x && typeof x === "object"
    ? Object.fromEntries(Object.keys(x).sort(compareKeys).map(k => [k,order((x as Data)[k]!)])) : x;
  return JSON.stringify(order(v));
}
export const digest = (value: unknown): string => createHash("sha256").update(canonical(value)).digest("hex");
export function revision(value: unknown): string {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value)>9223372036854775807n) throw new CloudError("CONTRACT_INVALID");
  return value;
}
export function uuid(value: unknown): string {
  if (!isDatabaseUuid(value)) throw new CloudError("CONTRACT_INVALID");
  return value.toLowerCase();
}
export function parseExecutionCommand(value: unknown): ExecutionCommand {
  const v=data(value), allowed=["schemaVersion","requestId","idempotencyKey","expectedRevision","operation","payload"];
  if (Object.keys(v).length!==allowed.length || Object.keys(v).some(k=>!allowed.includes(k))
    || v.schemaVersion!==2 || !isIdentifier(v.requestId)||!isIdentifier(v.idempotencyKey)
    || !["start","pause","resume","cancel","retrySelected","restart","replan","decide"].includes(String(v.operation))) throw new CloudError("CONTRACT_INVALID");
  const fields:Readonly<Record<string,readonly string[]>>={
    start:["projectId","versionId","target","maxUnits","steps"],pause:["runId"],resume:["runId"],cancel:["runId"],
    retrySelected:["runId","stepIds"],restart:["runId"],replan:["runId","plan"],decide:["runId","requestId","fingerprint","choice"],
  };
  const payload=data(v.payload),expected=fields[String(v.operation)]!;
  if(Object.keys(payload).length!==expected.length||Object.keys(payload).some(k=>!expected.includes(k)))throw new CloudError("CONTRACT_INVALID");
  return Object.freeze({schemaVersion:2,requestId:v.requestId,idempotencyKey:v.idempotencyKey,
    expectedRevision:revision(v.expectedRevision),operation:v.operation as Operation,payload:data(v.payload)});
}
export function providerResult(value:unknown):ProviderResult {
  const v=data(value,4194304);
  if(v.kind==="success"&&isIdentifier(v.receipt))return {kind:"success",value:data(v.value,4194304),receipt:v.receipt};
  if(v.kind==="needs_input"&&Array.isArray(v.choices)&&v.choices.length>0&&v.choices.length<=8
    &&v.choices.every(isIdentifier)&&new Set(v.choices).size===v.choices.length)return {kind:"needs_input",choices:v.choices as string[]};
  if(["unknown","not_sent","known_failed","authorization_required","waiting_capability","deferred"].includes(String(v.kind))&&typeof v.code==="string"&&/^[A-Z_]{1,64}$/.test(v.code)
    &&(v.retryAfterMs===undefined||Number.isInteger(v.retryAfterMs)&&Number(v.retryAfterMs)>=0&&Number(v.retryAfterMs)<=3600000))
    return v as unknown as ProviderResult;
  throw new CloudError("CONTRACT_INVALID");
}
export function parsePlan(value: unknown, registry: Registry): Plan {
  const v=data(value);
  if (typeof v.target!=="string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(v.target)
    || !Number.isInteger(v.maxUnits)||Number(v.maxUnits)<1||Number(v.maxUnits)>1000
    || !Array.isArray(v.steps)||v.steps.length<1||v.steps.length>32) throw new CloudError("CONTRACT_INVALID");
  const keys=new Set<string>();
  const steps=v.steps.map(raw=>{
    const s=data(raw), handler=typeof s.kind==="string" ? registry[s.kind] : undefined;
    if (typeof s.key!=="string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(s.key)||keys.has(s.key)
      ||!handler||s.handlerVersion!==handler.version||s.validatorVersion!==handler.validatorVersion
      ||!Array.isArray(s.dependencies)||s.dependencies.some(d=>typeof d!=="string")
      ||new Set(s.dependencies).size!==s.dependencies.length||!Number.isInteger(s.maxAttempts)||Number(s.maxAttempts)<1||Number(s.maxAttempts)>4) throw new CloudError("CONTRACT_INVALID");
    keys.add(s.key);
    const spec={key:s.key,kind:s.kind as string,handlerVersion:handler.version,validatorVersion:handler.validatorVersion,
      dependencies:s.dependencies as readonly string[],input:data(s.input),maxAttempts:Number(s.maxAttempts)};
    // Caller-supplied fingerprint is never authoritative.
    return Object.freeze({...spec,fingerprint:digest(spec)});
  });
  const seen=new Set<string>(),visiting=new Set<string>();
  const visit=(key:string):void=>{
    if(visiting.has(key)||!keys.has(key))throw new CloudError("CONTRACT_INVALID");
    if(seen.has(key)){return;}visiting.add(key);
    steps.find(s=>s.key===key)!.dependencies.forEach(visit);visiting.delete(key);seen.add(key);
  };
  steps.forEach(s=>visit(s.key));
  // Incorporate dependency content, so a changed upstream invalidates only descendants.
  const bound=new Map<string,StepSpec>();
  const bind=(s:StepSpec):StepSpec=>{
    if(bound.has(s.key))return bound.get(s.key)!;
    const fp=digest([s.fingerprint,s.dependencies.map(k=>bind(steps.find(x=>x.key===k)!).fingerprint)]);
    const result=Object.freeze({...s,fingerprint:fp});bound.set(s.key,result);return result;
  };
  return Object.freeze({projectId:uuid(v.projectId),versionId:uuid(v.versionId),target:v.target,maxUnits:Number(v.maxUnits),steps:Object.freeze(steps.map(bind))});
}
export const isTerminal = (state: State): boolean => ["succeeded","cancelled","failed","stale"].includes(state);
export function validateProgress(v: Progress): void {
  if (!v || !Number.isSafeInteger(v.textChars)||v.textChars<0||!Number.isSafeInteger(v.reasoningChars)||v.reasoningChars<0
    ||typeof v.hasData!=="boolean"||v.providerRequestId!==undefined&&!isIdentifier(v.providerRequestId)
    ||v.toolCalls!==undefined&&(!Number.isSafeInteger(v.toolCalls)||v.toolCalls<0)) throw new CloudError("CONTRACT_INVALID");
}
export const labels: Readonly<Record<State,string>> = Object.freeze({
  queued:"等待执行",running:"正在处理",verifying:"正在核验",needs_input:"需要补充信息",paused:"已暂停",cancelled:"已取消",
  failed:"执行失败",unknown_outcome:"调用结果待核对",succeeded:"已完成",stale:"输入已变化",waiting_retry:"等待重试",
  authorization_required:"需要重新授权",reconciling:"正在核对已发调用",waiting_capability:"等待能力补齐",
});
