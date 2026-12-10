import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {parseLegacyOrm} from '../scripts/check-legacy-orm.mjs';

test('ordered DDL inputs fail closed on missing files and increment gaps',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jadera-r12-guard-'));
 t.after(()=>{assert.equal(path.dirname(dir),fs.realpathSync(os.tmpdir()));assert(path.basename(dir).startsWith('jadera-r12-guard-'));fs.rmSync(dir,{recursive:true,force:true});});
 fs.mkdirSync(path.join(dir,'.github/workflows'),{recursive:true});fs.mkdirSync(path.join(dir,'deploy/database/ddl/incr'),{recursive:true});
 fs.copyFileSync(path.join(repositoryRoot,'.github/workflows/db-init.yml'),path.join(dir,'.github/workflows/db-init.yml'));
 fs.copyFileSync(path.join(repositoryRoot,'deploy/database/apply.sh'),path.join(dir,'deploy/database/apply.sh'));
 for(const f of readDdlPlan())fs.writeFileSync(path.join(dir,'deploy/database/ddl',f.name),f.sql);
 assert.equal(readDdlPlan(dir).length,17);
 fs.unlinkSync(path.join(dir,'deploy/database/ddl/incr/0002_unbounded_score.sql'));
 assert.throws(()=>readDdlPlan(dir),/Missing .*increment/);
 assert.throws(()=>readDdlPlan(path.join(dir,'missing')));
 const child=spawnSync(process.execPath,[path.join(repositoryRoot,'scripts/guardrails/check-data-architecture.mjs'),'--strict'],{cwd:dir,encoding:'utf8'});
 assert.equal(child.status,1);assert(child.stderr.includes('required input failed'));
});

test('ORM parser maps physical names, excludes relation fields and rejects unknown declarations',()=>{
 const parsed=parseLegacyOrm('model Parent {\n key String @id @map("id") @db.Uuid\n children Child[]\n @@schema("sample")\n @@map("parents")\n}\nmodel Child {\n id String @id @db.Uuid\n @@schema("sample")\n @@map("children")\n}\n');
 assert.equal(parsed[0].columns.length,1);assert.equal(parsed[0].columns[0].name,'id');assert.equal(parsed[0].columns[0].clientDefault,false);
 assert.throws(()=>parseLegacyOrm('model A {\n id String @id @db.Unreviewed\n @@schema("a")\n @@map("as")\n}\n'),/Unsupported ORM attributes/);
 assert.throws(()=>parseLegacyOrm('model A {\n id String[]\n @@schema("a")\n @@map("as")\n}\n'),/Unsupported scalar array/);
});

test('raw-pg table registry covers each named table and full immutable Scope columns',()=>{
 const model=readModel();assert.equal(model.tables.length,77);
 for(const table of model.tables){
  for(const key of model.scopeColumns){const col=table.columns.find(c=>c.name===key);assert(col&&!col.mutable&&!col.nullable&&col.type==='uuid');}
  const uniqueKeys=table.unique.map(c=>c.join(','));assert.equal(new Set(uniqueKeys).size,uniqueKeys.length);
  for(const fk of table.foreignKeys)assert.deepEqual(fk.columns.slice(0,3),model.scopeColumns);
 }
});
