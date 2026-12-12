import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { inspectArtifact, inspectInstalledGraph } from "../scripts/check-artifact.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const preload = fileURLToPath(new URL("./no-egress.mjs", import.meta.url));
function artifact(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jadera-r11-"));
  // Only test-created paths under this exact temporary parent are removed.
  t.after(() => {
    assert.equal(path.dirname(dir), fs.realpathSync(os.tmpdir()));
    assert(path.basename(dir).startsWith("jadera-r11-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.cpSync(path.join(root, "dist"), path.join(dir, "dist"), { recursive: true });
  fs.copyFileSync(path.join(root, "package.json"), path.join(dir, "package.json"));
  return dir;
}
function environment() {
  const env = { ...process.env };
  delete env.NODE_PATH; delete env.NODE_OPTIONS;
  // These synthetic destinations must never be read or contacted by the candidate.
  return { ...env, DATABASE_URL: "postgresql://not-used.invalid/no-database", ATLAS_BASE_URL: "https://not-used.invalid", NODE_ENV: "production" };
}
test("installed graph contains only pinned SQL/OSS/OOXML dependencies and reviewed closure", () => {
  const result = inspectInstalledGraph(root);
  assert.equal(result.installedPackages["pg@8.23.1"], "8.23.1");
  assert.equal(result.installedPackages["ali-oss@6.23.0"], "6.23.0");
  for(const [name,version] of [["docx","9.16.2"],["fflate","0.8.4"],["@xmldom/xmldom","0.9.12"]])assert.equal(result.installedPackages[name+"@"+version],version);
  assert.equal(result.lockSha256.length, 64);
  assert.equal(inspectArtifact(root).runtimeDependencies, 5);
});

test("artifact guard rejects external, parent, network and dynamic execution regressions", t => {
  const dir = artifact(t), entry = path.join(dir, "dist/main.js");
  const original = fs.readFileSync(entry, "utf8");
  for (const injected of [
    'import "docx";', 'import "fflate";', 'import "@xmldom/xmldom";', 'import "node:fs";', 'import "outside-package";', 'import "../../outside.js";',
    'await import("node:net");', 'await fetch("https://not-used.invalid");',
    'globalThis.fetch("https://not-used.invalid");', 'process.env.DATABASE_URL;', 'process.getBuiltinModule("node:net");',
    'new Function("return 1")();',
  ]) {
    fs.writeFileSync(entry, original + "\n" + injected);
    assert.throws(() => inspectArtifact(dir), undefined, injected);
  }
  fs.writeFileSync(entry, original);
  assert.equal(inspectArtifact(dir).runtimeDependencies, 5);
});

test("standalone CLI fails readiness with no node_modules, network or filesystem writes", t => {
  const dir = artifact(t);
  assert(!fs.existsSync(path.join(dir, "node_modules")));
  const result = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, "dist/main.js", "--check"], {
    cwd: dir, env: environment(), encoding: "utf8", timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "");
  const status = JSON.parse(result.stdout);
  assert.equal(status.live, true);
  assert.equal(status.ready, false);
  assert.equal(status.scheduler, "disabled");
  assert.equal(status.unavailable.length, 5);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["dist", "package.json"]);
});

test("CLI rejects unknown flags without leaking their content", t => {
  const dir = artifact(t);
  const result = spawnSync(process.execPath, ["dist/main.js", "--synthetic-private-value"], {
    cwd: dir, env: environment(), encoding: "utf8", timeout: 5000,
  });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).error.code, "CONTRACT_INVALID");
  assert(!result.stdout.includes("synthetic-private-value"));
});

for (const signal of ["SIGINT", "SIGTERM"]) test(`standalone child starts, stays idle and shuts down through ${signal} handler`, async t => {
  const dir = artifact(t);
  // Windows kill() is forceful. This test harness emits the same Node signal
  // event through a parent-only IPC channel, then closes that test channel.
  const harness = `import {run} from './dist/main.js'; run(); process.once('message',()=>{process.emit('${signal}');process.disconnect();});`;
  const child = spawn(process.execPath, ["--import", pathToFileURL(preload).href, "--input-type=module", "--eval", harness], {
    cwd: dir, env: environment(), stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let stdout = "", stderr = "";
  const exited = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, sig) => resolve({ code, sig }));
  });
  child.stderr.setEncoding("utf8").on("data", data => { stderr += data; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Candidate did not start")), 3000);
    child.stdout.setEncoding("utf8").on("data", data => {
      stdout += data;
      if (stdout.includes("\n")) { clearTimeout(timer); resolve(); }
    });
    child.once("error", error => { clearTimeout(timer); reject(error); });
  });
  assert.equal(JSON.parse(stdout.trim()).state, "running");
  assert.equal(child.exitCode, null);
  child.send({ type: "test-shutdown" });
  let timer;
  const exit = await Promise.race([exited, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Shutdown did not settle")), 3000); })]).finally(() => clearTimeout(timer));
  assert.equal(exit.code, 0);
  assert.equal(exit.sig, null);
  const states = stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(states.map(value => value.state), ["running", "stopped"]);
  assert(states.every(value => !value.ready && value.scheduler === "disabled"));
  assert.equal(stderr, "");
});
