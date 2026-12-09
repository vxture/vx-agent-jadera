// The independent cloud candidate belongs to Jadera; the retained legacy app
// is inventoried rather than mistaken for the target or deleted before migration.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {gitCommand} from "./git-command.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const json=p=>JSON.parse(read(p));
const args=process.argv.slice(2).filter(x=>x!=="--");
assert(args.every(x=>["--local","--json"].includes(x)),"Unknown boundary check option");
assert.equal(json("package.json").name,"vx-agent-jadera");
assert.equal(json("package.json").repository.url,"https://github.com/vxture/vx-agent-jadera.git");
for(const file of ["README.md","CLAUDE.md","docs/20-specs/10-product-definition.md","docs/40-implementation/10-app-workspace.md"]){
 assert(read(file).includes("Jadera is an independent cloud agent product."),"Missing independent product entry: "+file);
}
assert(read("AGENTS.md").includes("separate products, projects and repositories"));
assert(read("AGENTS.md").includes("Current independent cloud target: agent-server"));
const manifest=json("agent-server/package.json");
assert.equal(manifest.name,"@jadera/agent-server");
assert.deepEqual(manifest.dependencies,{"@xmldom/xmldom":"0.9.12","ali-oss":"6.23.0",docx:"9.16.2",fflate:"0.8.4",pg:"8.23.1"});
assert(!/ruyin|sqlite|libreoffice/i.test(read("agent-server/pnpm-lock.yaml")),"Host dependency in candidate lock");
function files(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  assert(!entry.isSymbolicLink(),"Unexpected linked source");
  const p=path.join(dir,entry.name);return entry.isDirectory()?files(p):[p];
 });
}
const candidate=files(path.join(root,"agent-server/src")).filter(p=>p.endsWith(".ts"));
for(const file of candidate)assert(!/ruyin|sqlite|libreoffice/i.test(fs.readFileSync(file,"utf8")),"Host dependency in cloud source");
const legacy=[];
for(const file of ["portals/app/package.json","portals/desktop/package.json","portals/packages/workbench/package.json"]){
 const value=json(file);
 for(const [name,version] of Object.entries({...value.dependencies,...value.devDependencies})){
  if(/ruyin|sqlite/i.test(name))legacy.push({manifest:file,name,version,disposition:"retained legacy; migrate and verify before production cutover"});
 }
}
if(args.includes("--local")){
 const top=gitCommand(["rev-parse","--show-toplevel"],root).toString().trim();
 assert.equal(fs.realpathSync(top),fs.realpathSync(root),"Wrong checkout");
 const remote=gitCommand(["remote","get-url","origin"],root).toString().trim();
 assert(["https://github.com/vxture/vx-agent-jadera.git","git@github.com:vxture/vx-agent-jadera.git"].includes(remote),"Wrong product repository origin");
}
const result={schema:"jadera-product-boundary-check/1",product:"Jadera",repository:"vxture/vx-agent-jadera",
 separateHost:{product:"RUYIN",repository:"vxture/vxture-ruyin"},candidate:"agent-server",
 candidateSourceFiles:candidate.length,candidateDirectRuntimeDependencies:manifest.dependencies,
 candidateHostReferences:0,localCheckoutVerified:args.includes("--local"),legacyDependencies:legacy,productionCutover:false};
console.log(args.includes("--json")?JSON.stringify(result,null,2):
 "[product-boundary] OK - Jadera != RUYIN; "+candidate.length+" independent cloud sources; "+legacy.length+" retained legacy dependency entries");
