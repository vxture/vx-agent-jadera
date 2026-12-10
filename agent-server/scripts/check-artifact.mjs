import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import ts from "typescript";

const candidate = fileURLToPath(new URL("../", import.meta.url));
const allowedBuiltins = new Set(["node:process", "node:url", "node:path", "node:async_hooks", "node:crypto", "node:http", "node:https", "node:zlib"]);
const forbiddenCalls = new Set(["fetch", "WebSocket", "XMLHttpRequest", "eval", "Function", "require", "createRequire", "Worker"]);
const forbiddenNames = /ruyin|sqlite|libreoffice/i;
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    assert(!entry.isSymbolicLink(), "Artifact cannot contain symlinks");
    const name = path.join(dir, entry.name);
    return entry.isDirectory() ? files(name) : [name];
  });
}

export function inspectArtifact(root = candidate) {
  const dist = path.resolve(root, "dist");
  assert(fs.existsSync(path.join(dist, "main.js")), "Compiled entry is missing");
  const artifact = files(dist);
  const javascript = artifact.filter(name => name.endsWith(".js"));
  assert(javascript.length > 0);
  for (const name of artifact) {
    assert(/\.(?:js|d\.ts)$/.test(name), "Unexpected artifact file");
    assert(!forbiddenNames.test(fs.readFileSync(name, "utf8")), "Forbidden runtime reference");
  }
  for (const name of javascript) {
    const source = ts.createSourceFile(name, fs.readFileSync(name, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    assert.equal(source.parseDiagnostics.length, 0, "Artifact syntax error");
    const visit = node => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        assert(ts.isStringLiteral(node.moduleSpecifier));
        const specifier = node.moduleSpecifier.text;
        const relativeModule = path.relative(dist, name).replaceAll(path.sep, "/");
        assert(specifier!=="node:zlib"||relativeModule==="documents/format.js","ZIP builtin escaped document verifier");
        const adapterPg = specifier === "pg" && relativeModule === "persistence/postgres.js";
        const adapterOss = specifier === "ali-oss" && relativeModule === "objects/oss.js";
        assert(!["node:http","node:https"].includes(specifier)||relativeModule==="platform/http.js","Network builtin escaped transport adapter");
        assert(!["node:async_hooks", "node:crypto"].includes(specifier) || relativeModule.startsWith("persistence/") || relativeModule === "objects/integrity.js" || specifier==="node:crypto"&&(relativeModule==="integration.js"||relativeModule==="writing/service.js"||relativeModule==="content/workflow.js"||["execution/","platform/","capabilities/","proposals/","documents/","tender/","delivery/"].some(prefix=>relativeModule.startsWith(prefix))), "Backend-only builtin escaped adapter");
        const documentLibrary = ({docx:"delivery/assemble.js",fflate:"delivery/package.js","@xmldom/xmldom":"delivery/package.js"})[specifier] === relativeModule;
        if (!allowedBuiltins.has(specifier) && !adapterPg && !adapterOss && !documentLibrary) {
          assert(specifier.startsWith("./") || specifier.startsWith("../"), "External runtime dependency");
          const resolved = path.resolve(path.dirname(name), specifier);
          const relative = path.relative(dist, resolved);
          assert(!relative.startsWith("..") && !path.isAbsolute(relative) && resolved.endsWith(".js"), "Import escapes artifact");
          assert(fs.statSync(resolved).isFile(), "Missing runtime import");
        }
      }
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const callee = node.expression;
        assert(callee.kind !== ts.SyntaxKind.ImportKeyword, "Dynamic import is not allowed in the candidate");
        if (ts.isIdentifier(callee)) assert(!forbiddenCalls.has(callee.text), "Unexpected runtime execution/egress API");
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
        assert(node.expression.text !== "globalThis" && !(node.expression.text === "process" && ["env", "getBuiltinModule", "dlopen", "binding"].includes(node.name.text)), "Ambient runtime wiring is not allowed");
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { javascriptFiles: javascript.length, artifactFiles: artifact.length, runtimeDependencies: 5 };
}

export function inspectInstalledGraph(root = candidate) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.deepEqual(manifest.dependencies, { "@xmldom/xmldom":"0.9.12", "ali-oss": "6.23.0", docx:"9.16.2", fflate:"0.8.4", pg: "8.23.1" }, "Only reviewed SQL, OSS and OOXML libraries are allowed");
  for (const key of ["optionalDependencies", "peerDependencies"]) {
    assert.equal(Object.keys(manifest[key] ?? {}).length, 0, `Candidate ${key} must be empty`);
  }
  const expected = new Set(JSON.parse(fs.readFileSync(path.join(candidate, "scripts/reviewed-dependencies.json"), "utf8")).packages);
  const found = new Map();
  const resolvePackage = (name, parent) => {
    const resolver = createRequire(parent);
    let filename;
    try { filename = resolver.resolve(`${name}/package.json`); }
    catch (error) {
      if (error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;
      let directory = path.dirname(resolver.resolve(name));
      while (!fs.existsSync(path.join(directory, "package.json"))) {
        const ancestor = path.dirname(directory); assert.notEqual(ancestor, directory); directory = ancestor;
      }
      filename = path.join(directory, "package.json");
    }
    const real = fs.realpathSync(filename);
    const relative = path.relative(path.join(root, "node_modules"), real);
    assert(!relative.startsWith("..") && !path.isAbsolute(relative), "Resolved dependency escaped candidate node_modules");
    const value = JSON.parse(fs.readFileSync(filename, "utf8"));
    const identity = name + "@" + value.version;
    assert(expected.has(identity), "Unreviewed dependency in installed graph: " + identity);
    if (found.has(identity)) return;
    found.set(identity, value.version);
    for (const child of Object.keys({ ...value.dependencies, ...value.optionalDependencies })) resolvePackage(child, filename);
  };
  for (const name of Object.keys({ ...manifest.devDependencies, ...manifest.dependencies })) resolvePackage(name, path.join(root, "package.json"));
  const compareNames=(left,right)=>left.localeCompare(right,"en");
  assert.deepEqual([...found.keys()].sort(compareNames), [...expected].sort(compareNames));
  const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"));
  assert(!forbiddenNames.test(lock.toString()), "Forbidden package in candidate lock");
  return { installedPackages: Object.fromEntries(found), lockSha256: createHash("sha256").update(lock).digest("hex") };
}

export function verifyCandidate(root = candidate) {
  return { ...inspectArtifact(root), ...inspectInstalledGraph(root) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  console.log(JSON.stringify(verifyCandidate(), null, 2));
}
