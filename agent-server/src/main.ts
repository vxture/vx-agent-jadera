import process from "node:process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { errorEnvelope, CloudError } from "./errors.js";
import { createCandidate } from "./lifecycle.js";

export function run(args: readonly string[] = process.argv.slice(2)): void {
  if (args.length > 1 || args.some(arg => arg !== "--check")) {
    process.stdout.write(JSON.stringify(errorEnvelope(new CloudError("CONTRACT_INVALID"), "candidate-start")) + "\n");
    process.exitCode = 2;
    return;
  }
  const candidate = createCandidate();
  process.stdout.write(JSON.stringify(candidate.start()) + "\n");
  if (args.includes("--check")) {
    process.exitCode = candidate.status().ready ? 0 : 1;
    candidate.stop();
    return;
  }
  // Keep the explicitly idle process alive. No queue poll, task or provider call.
  const keepAlive = setInterval(() => {}, 60_000);
  const stop = () => {
    clearInterval(keepAlive);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    process.stdout.write(JSON.stringify(candidate.stop()) + "\n");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) run();
