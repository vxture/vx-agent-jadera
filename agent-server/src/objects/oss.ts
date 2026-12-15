import type OSS from "ali-oss";
import { CloudError } from "../errors.js";
import { assertScope, type Scope } from "../scope.js";
import { isDatabaseUuid } from "../persistence/postgres.js";

export interface PrivateObjectStore {
  key(scope: Scope, id: string): string;
  put(scope: Scope, id: string, bytes: Uint8Array, mime: string): Promise<void>;
  read(scope: Scope, id: string): Promise<AsyncIterable<Uint8Array>>;
  head(scope: Scope, id: string): Promise<{ readonly size: number }>;
  remove(scope: Scope, id: string): Promise<void>;
}
export interface OssOptions {
  readonly region: string;
  readonly bucket: string;
  readonly prefix: string;
  readonly credentials: { readonly accessKeyId: string; readonly accessKeySecret: string; readonly stsToken?: string };
  readonly timeoutMs?: number;
}
function status(error: unknown): number | undefined {
  return error && typeof error === "object" ? Object.getOwnPropertyDescriptor(error, "status")?.value as number | undefined : undefined;
}
/** The host supplies the Node SDK so its package stays outside frontend bundles. */
export function createOssStore(options: OssOptions, Client: typeof OSS): PrivateObjectStore {
  if (!options || !/^oss-cn-[a-z]+-?\d*$/.test(options.region) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(options.bucket)
    || !/^[a-z0-9][a-z0-9/_-]{0,160}\/$/.test(options.prefix) || options.prefix.includes("//")
    || !options.credentials?.accessKeyId || !options.credentials?.accessKeySecret) throw new CloudError("CONTRACT_INVALID");
  const timeout = options.timeoutMs ?? 30_000;
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120_000) throw new CloudError("CONTRACT_INVALID");
  const sdk = new Client({ region: options.region, bucket: options.bucket, secure: true, authorizationV4: true, timeout,
    accessKeyId: options.credentials.accessKeyId, accessKeySecret: options.credentials.accessKeySecret,
    ...(options.credentials.stsToken ? { stsToken: options.credentials.stsToken } : {}),
  });
  return createStoreWithClient(sdk, options.prefix);
}

/** Trusted test/composition seam. No endpoint, client or object key is accepted over a wire. */
export function createStoreWithClient(client: Pick<OSS, "put" | "getStream" | "head" | "delete">, prefix: string): PrivateObjectStore {
  const root = prefix;
  const key = (scope: Scope, id: string): string => {
    if (![scope.tenantId, scope.workspaceId, scope.productId, id].every(isDatabaseUuid)) throw new CloudError("CONTRACT_INVALID");
    return root + [scope.tenantId, scope.workspaceId, scope.productId, id].map(x => x.toLowerCase()).join("/") + "/original";
  };
  return Object.freeze<PrivateObjectStore>({ key,
    async put(scope, id, bytes, mime) {
      assertScope(scope, "file.write");
      try { await client.put(key(scope, id), Buffer.from(bytes), { mime, headers: { "x-oss-forbid-overwrite": "true", "x-oss-object-acl": "private" } }); }
      catch (error) { if (status(error) === 409) {throw new CloudError("FILE_STATE_INVALID");} throw new CloudError("OBJECT_FAILED"); }
    },
    async read(scope, id) {
      assertScope(scope, "file.read");
      try { const result = await client.getStream(key(scope, id)); return result.stream as AsyncIterable<Uint8Array>; }
      catch (error) { if (status(error) === 404) {throw new CloudError("FILE_NOT_FOUND");} throw new CloudError("OBJECT_FAILED"); }
    },
    async head(scope, id) {
      assertScope(scope, "file.read");
      try {
        const result = await client.head(key(scope, id));
        const length = (result.res.headers as Record<string, unknown>)["content-length"];
        if (typeof length !== "string" || !/^(0|[1-9][0-9]*)$/.test(length) || !Number.isSafeInteger(Number(length))) throw new CloudError("OBJECT_FAILED");
        return Object.freeze({ size: Number(length) });
      } catch (error) { if (status(error) === 404) {throw new CloudError("FILE_NOT_FOUND");} throw new CloudError("OBJECT_FAILED"); }
    },
    async remove(scope, id) {
      assertScope(scope, "file.cleanup");
      try { await client.delete(key(scope, id)); } catch (error) { if (status(error) !== 404) {throw new CloudError("OBJECT_FAILED");} }
    },
  });
}
