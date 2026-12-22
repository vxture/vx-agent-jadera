import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export const repositoryRoot=fileURLToPath(new URL('../../',import.meta.url));
export const modelPath=path.join(repositoryRoot,'docs/30-design/assets/data-foundation-physical-model-2026-12-19.json');
export function readModel(filename=modelPath){
 const m=JSON.parse(fs.readFileSync(filename,'utf8'));
 assert(['jadera-data-foundation-physical-model/1','jadera-r12-physical-model/1','jadera-r13-physical-model/1','jadera-r21-physical-model/1','jadera-r22-physical-model/1','jadera-r31-physical-model/1','jadera-r32-physical-model/1','jadera-r33-physical-model/1','jadera-r33-closeout-physical-model/1','jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1','jadera-migration-physical-model/1'].includes(m.schema));
 assert.equal(m.tables.length,m.schema==='jadera-data-foundation-physical-model/1'?80:m.schema==='jadera-migration-physical-model/1'?79:['jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1'].includes(m.schema)?77:m.schema==='jadera-r33-closeout-physical-model/1'?68:m.schema==='jadera-r33-physical-model/1'?65:m.schema==='jadera-r32-physical-model/1'?60:m.schema==='jadera-r31-physical-model/1'?57:m.schema==='jadera-r22-physical-model/1'?51:50);
 assert.equal(new Set(m.tables.map(t=>t.schema+'.'+t.name)).size,m.tables.length);
 return m;
}
export function readDdlPlan(root=repositoryRoot){
 const dir=path.join(root,'deploy/database/ddl'),workflow=fs.readFileSync(path.join(root,'deploy/database/apply.sh'),'utf8');
 const sequence=['00_baseline.sql','97_service_role.sql','98_column_locks.sql'];
 assert(sequence.every((n,i)=>workflow.indexOf(`"$DDL/${n}"`)>=0&&(i===0||workflow.indexOf(`"$DDL/${n}"`)>workflow.indexOf(`"$DDL/${sequence[i-1]}"`))),'Unreviewed db-init order');
 assert(workflow.indexOf('for f in "$DDL"/incr/*.sql;')>workflow.indexOf('"$DDL/98_column_locks.sql"'),'Missing actual increment phase');
 const increments=fs.readdirSync(path.join(dir,'incr')).filter(n=>n.endsWith('.sql')).sort();
 assert(increments.length>=5,'Missing required increments');
 assert(increments.every((n,i)=>new RegExp('^'+String(i+1).padStart(4,'0')+'_').test(n)),'Missing or reordered increment');
 return [...sequence,...increments.map(n=>'incr/'+n)].map(name=>{
  const sql=fs.readFileSync(path.join(dir,name),'utf8');assert(sql.trim(),'Empty DDL');
  return {name,sql,sha256:createHash('sha256').update(sql).digest('hex')};
 });
}
