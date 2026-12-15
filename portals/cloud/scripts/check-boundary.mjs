import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url)),repository=path.resolve(root,'../..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const allowed=['@vxture/design-system','ali-oss','ioredis','next','react','react-dom','pdfjs-dist','react-markdown','remark-gfm'];assert.deepEqual(Object.keys(manifest.dependencies).sort((a,b)=>a.localeCompare(b,"en")),allowed.sort((a,b)=>a.localeCompare(b,"en")));
const lock=fs.readFileSync(path.join(root,'pnpm-lock.yaml'),'utf8');assert(!/ruyin|sqlite|@bidproposal|link:|workspace:/.test(lock));
const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
const sources=['app','server','ui'].flatMap(dir=>walk(path.join(root,dir))).concat(path.join(root,'instrumentation.ts'),path.join(root,'middleware.ts')).filter(p=>/\.(ts|tsx)$/.test(p));
for(const file of sources){const source=fs.readFileSync(file,'utf8');assert(!/@vxture\/ruyin|@bidproposal|sqlite|local-host|execute_script/.test(source));
 for(const match of source.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)){
  const name=match[1];if(!name.startsWith('.'))continue;const resolved=path.resolve(path.dirname(file),name),relative=path.relative(root,resolved).replaceAll('\\','/');
  if(relative.startsWith('..'))assert(resolved.startsWith(path.join(repository,'agent-server','dist')+path.sep),'Cloud import escapes reviewed backend');
 }
}
const built=path.join(root,'.next');assert(fs.existsSync(path.join(built,'BUILD_ID')),'Production build missing');
for(const file of walk(path.join(built,'static')).filter(f=>f.endsWith('.js'))){const body=fs.readFileSync(file,'utf8');assert(!/JADERA_CLOUD_(?:CLIENT_SECRET|DATABASE_URL|SESSION_KEY)|private_locator/.test(body),'Server secret path reached a browser bundle');}
const serverEntries=walk(path.join(built,'server')).filter(f=>f.endsWith('.js'));
const entry=path.join(built,'server','app','api','jadera','[...path]','route.js');
assert(serverEntries.includes(entry),'Business API build is missing');
for(const file of serverEntries){
 const body=fs.readFileSync(file,'utf8');
 assert(!/\b(?:getStandardRegion|OSSClientError)\b/.test(body),'The Node OSS SDK was bundled into Next.js');
}
const requireSdk=/require\(["']ali-oss["']\)/;
assert(requireSdk.test(fs.readFileSync(entry,'utf8')),'The business API must load the external Node OSS SDK');
let traced=0;
for(const file of walk(path.join(built,'server')).filter(f=>f.endsWith('.nft.json'))){
 for(const ref of JSON.parse(fs.readFileSync(file,'utf8')).files){
  const resolved=path.resolve(path.dirname(file),ref),name=path.relative(repository,resolved).replaceAll('\\','/');
  assert(!/(?:@vxture\+ruyin|better-sqlite3|portals\/(app|desktop|packages)\/|products\/)/.test(name),'Legacy dependency in deployment trace');traced++;
 }
}
if(process.platform!=='win32')assert(fs.existsSync(path.join(built,'standalone','portals','cloud','server.js')),'Standalone entry missing');
console.log(JSON.stringify({status:'passed',sources:sources.length,traced,standalone:process.platform!=='win32',lockSha256:createHash('sha256').update(lock).digest('hex')}));
