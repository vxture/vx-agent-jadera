import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {readDdlPlan,readModel,repositoryRoot} from '../../agent-server/scripts/data-model.mjs';
import {inspectContentLinks} from '../../agent-server/scripts/check-content-links.mjs';

assert.equal(process.argv.length,2,'This fixed bundle generator takes no paths');
const directory=path.join(repositoryRoot,'out'),output=path.join(directory,'content-foundation-release.json');
fs.mkdirSync(directory,{recursive:true});assert(!fs.lstatSync(directory).isSymbolicLink(),'Bundle directory must be owned');
let links;await inspectContentLinks({async query(sql){if(sql.startsWith('SELECT current_user'))return {rows:[{role:'operator'}]};links=sql;return {rows:[]};}});
const ddl=readDdlPlan(),model=readModel();assert.equal(ddl.at(-1).name,'incr/0017_jadera_content_foundation.sql');
const content=JSON.stringify({schema:'jadera-schema17-release/1',database:'vxturebiz_jadera_prod',container:'jadera-candidate-db',ddl:ddl.map(f=>({name:f.name,sha256:f.sha256})),links,expected:{tables:model.tables.length,columns:model.tables.reduce((n,t)=>n+t.columns.length,0),foreignKeys:model.tables.reduce((n,t)=>n+t.foreignKeys.length,0),checks:model.tables.reduce((n,t)=>n+t.checks.length,0)}},null,2)+'\n';
if(fs.existsSync(output)){
 const stat=fs.lstatSync(output);assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'Bundle must be a regular owned file');assert.equal(fs.readFileSync(output,'utf8'),content,'Stale bundle must not be overwritten');
}else fs.writeFileSync(output,content,{flag:'wx',mode:0o600});
