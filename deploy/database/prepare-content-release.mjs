import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {readDdlPlan,readModel,repositoryRoot} from '../../agent-server/scripts/data-model.mjs';
import {inspectContentLinks} from '../../agent-server/scripts/check-content-links.mjs';

const output=process.argv[2];assert(output&&path.isAbsolute(output),'Explicit bundle manifest path required');
let links;await inspectContentLinks({async query(sql){if(sql.startsWith('SELECT current_user'))return {rows:[{role:'operator'}]};links=sql;return {rows:[]};}});
const ddl=readDdlPlan(),model=readModel();assert.equal(ddl.at(-1).name,'incr/0017_jadera_content_foundation.sql');
fs.writeFileSync(output,JSON.stringify({schema:'jadera-schema17-release/1',database:'vxturebiz_jadera_prod',container:'jadera-candidate-db',ddl:ddl.map(f=>({name:f.name,sha256:f.sha256})),links,expected:{tables:model.tables.length,columns:model.tables.reduce((n,t)=>n+t.columns.length,0),foreignKeys:model.tables.reduce((n,t)=>n+t.foreignKeys.length,0),checks:model.tables.reduce((n,t)=>n+t.checks.length,0)}},null,2)+'\n');
