// Repository metadata and live links follow package.json. Historical evidence
// retains observed names and hashes; production product IDs have a separate life.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";

const root=fileURLToPath(new URL("../../",import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const pkg=JSON.parse(read("package.json"));
assert.equal(pkg.name,"vx-agent-jadera");
assert.deepEqual(pkg.repository,{type:"git",url:"https://github.com/vxture/"+pkg.name+".git"});
assert.equal(pkg.bugs.url,"https://github.com/vxture/"+pkg.name+"/issues");
assert.equal(pkg.homepage,"https://jadera.ruyin.work/");
assert(read(".gitleaks.toml").includes('title = "'+pkg.name+' secret-scan"'));
assert(read("README.md").includes("git clone "+pkg.repository.url));
assert(read("CLAUDE.md").startsWith("# "+pkg.name+" Repository Standards"));
const oldUrl=/https:\/\/github\.com\/vxture\/(?:vx-agent-bidproposal|vxture-bidproposal)(?=[/.\s"'<>)]|$)/;
const retained=new Set([
 "docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/jadera-system-architecture-2026-12-02.html",
 "docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/jadera-cloud-rebuild-2026-12-02.html",
 "docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/preservation-manifest.json",
 "docs/30-design/assets/jadera-cloud-rebuild-2026-12-02/r10-preflight-inventory.json",
 "docs/40-implementation/assets/r10-preflight-source-inventory.json",
]);
const tracked=execFileSync("git",["ls-files","-z"],{cwd:root}).toString().split("\0").filter(Boolean);
let checked=0,history=0;
for(const p of tracked){
 if(!/\.(?:md|json|html|[cm]?js|ts|ya?ml|toml)$/.test(p)||p===path.relative(root,fileURLToPath(import.meta.url)).replaceAll(path.sep,"/"))continue;
 if(retained.has(p)){history++;continue;}
 assert(!oldUrl.test(read(p)),"Stale repository URL: "+p);checked++;
}
const archive="docs/30-design/assets/jadera-cloud-rebuild-2026-12-02";
const manifest=JSON.parse(read(archive+"/archive-manifest.json"));
for(const item of manifest.files){
 const bytes=Buffer.from(read(archive+"/"+item.path).replaceAll("\r\n","\n"));
 assert.equal(bytes.length,item.bytes,"Archive byte count: "+item.path);
 assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256,"Archive hash: "+item.path);
}
assert(read(".github/workflows/ci.yml").includes("node scripts/guardrails/check-repository-identity.mjs"));
console.log("[repository-identity] OK - "+pkg.name+"; "+checked+" tracked text files, "+history+" frozen historical files, "+manifest.files.length+" archive hashes");
