import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { verifyCandidate } from "./check-artifact.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.resolve(root, "dist");
// Remove only this candidate's generated directory, never a source or parent path.
assert.equal(path.relative(root, output), "dist");
assert.equal(fs.realpathSync(root), path.resolve(root));
if (fs.existsSync(output)) assert(!fs.lstatSync(output).isSymbolicLink());
fs.rmSync(output, { recursive: true, force: true });
const compiler = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const result = spawnSync(process.execPath, [compiler, "--project", path.join(root, "tsconfig.json")], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(JSON.stringify(verifyCandidate(root), null, 2));
