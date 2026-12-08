import { createHash } from "node:crypto";
import { CloudError } from "../errors.js";

export const MAX_FILE_BYTES = 64 * 1024 * 1024;
export async function collectBytes(content: AsyncIterable<Uint8Array>, size: number, sha256: string, idleMs = 30_000): Promise<Buffer> {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES || !/^[0-9a-f]{64}$/.test(sha256)) throw new CloudError("CONTRACT_INVALID");
  const hash = createHash("sha256"), chunks: Buffer[] = [];
  let bytes = 0;
  const iterator = content[Symbol.asyncIterator]();
  let completed = false;
  try {
    while (true) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const next = await Promise.race([iterator.next(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new CloudError("OBJECT_FAILED")), idleMs); })]).finally(() => clearTimeout(timer));
      if (next.done) { completed = true; break; }
      const chunk = next.value;
      if (!(chunk instanceof Uint8Array)) throw new CloudError("FILE_INTEGRITY_FAILED");
      bytes += chunk.byteLength;
      if (bytes > size || bytes > MAX_FILE_BYTES) throw new CloudError("FILE_INTEGRITY_FAILED");
      const copy = Buffer.from(chunk); hash.update(copy); chunks.push(copy);
    }
  } catch (error) { if (error instanceof CloudError) {throw error;} throw new CloudError("OBJECT_FAILED"); }
  finally { if (!completed && iterator.return) {void Promise.resolve(iterator.return()).catch(() => {});} }
  if (bytes !== size || hash.digest("hex") !== sha256) throw new CloudError("FILE_INTEGRITY_FAILED");
  return Buffer.concat(chunks, bytes);
}
export async function* bytesContent(bytes: Uint8Array): AsyncIterable<Uint8Array> { yield bytes; }
