import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {DOMAIN_SCHEMA} from '../dist/persistence/schema.js';
import fs from 'node:fs';

test('Content foundation preserves all historical columns and constraints; generated DDL/model/readiness agree',()=>{
 const old=readModel(repositoryRoot+'/docs/30-design/assets/migration-physical-model-2026-12-13.json'),current=readModel();
 assert.deepEqual(DOMAIN_SCHEMA,{tables:80,columns:1250});
 assert.equal(current.tables.length,DOMAIN_SCHEMA.tables);assert.equal(current.tables.reduce((n,t)=>n+t.columns.length,0),DOMAIN_SCHEMA.columns);
 const extras={
  'proposal.projects':{columns:4,checks:5},
  'execution.artifacts':{columns:1,foreignKeys:1,unique:1},
  'proposal.chapter_revisions':{foreignKeys:1},
  'proposal.writing_candidates':{foreignKeys:1,unique:1},
  'proposal.writing_reviews':{foreignKeys:1},
  'proposal.findings':{foreignKeys:1},
  'proposal.writing_dispositions':{foreignKeys:1},
  'proposal.writing_adoptions':{foreignKeys:1},
  'document.deliveries':{unique:1},
  'document.delivery_manifests':{foreignKeys:1,unique:1},
  'document.formal_approvals':{foreignKeys:1},
 };
 for(const before of old.tables){
  const name=before.schema+'.'+before.name,after=structuredClone(current.tables.find(t=>t.schema+'.'+t.name===name));
  for(const [key,count]of Object.entries(extras[name]??{})){assert.equal(after[key].length,before[key].length+count,name+'.'+key);after[key]=after[key].slice(0,-count);}
  assert.deepEqual(after,before,name+' history must remain unchanged');
 }
 assert.equal(current.tables.at(-1).name,'chapter_resources');assert.match(readDdlPlan().at(-1).name,/0017_jadera_content_foundation.sql$/);
 execFileSync(process.execPath,[repositoryRoot+'/agent-server/scripts/generate-content-foundation-ddl.mjs'],{cwd:repositoryRoot,windowsHide:true,stdio:'pipe'});
});

test('Release bundle generator has one fixed destination and rejects caller paths',()=>{
 const generator=repositoryRoot+'/deploy/database/prepare-content-release.mjs';
 assert.throws(()=>execFileSync(process.execPath,[generator,repositoryRoot+'/out/unrequested-bundle.json'],{cwd:repositoryRoot,windowsHide:true,stdio:'pipe'}));
 assert.equal(fs.existsSync(repositoryRoot+'/out/unrequested-bundle.json'),false);
 execFileSync(process.execPath,[generator],{cwd:repositoryRoot,windowsHide:true,stdio:'pipe'});
 const manifest=JSON.parse(fs.readFileSync(repositoryRoot+'/out/content-foundation-release.json','utf8'));
 assert.equal(manifest.database,'vxturebiz_jadera_prod');assert.equal(manifest.ddl.at(-1).name,'incr/0017_jadera_content_foundation.sql');
 assert.deepEqual(manifest.expected,{tables:80,columns:1250,foreignKeys:275,checks:307});
 execFileSync(process.execPath,[generator],{cwd:repositoryRoot,windowsHide:true,stdio:'pipe'});
});
