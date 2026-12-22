import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {canonicalFixture} from '../test-support/r41-fixture.mjs';
import {mapping} from '../test-support/r4-migration-fixture.mjs';
import {planMigration} from '../scripts/migration/manifest.mjs';
import {canonicalPlan} from '../scripts/migration/canonical.mjs';
import {createDocumentResourceGrants} from '../dist/documents/resource-grant.js';
import {scope} from '../test-support/database-fixtures.mjs';
import {readModel,repositoryRoot} from '../scripts/data-model.mjs';

test('M41 additive physical model preserves the complete pre-migration catalog',()=>{
 const previous=JSON.parse(fs.readFileSync(repositoryRoot+'/docs/30-design/assets/content-physical-model-2026-12-10.json')),current=readModel(repositoryRoot+'/docs/30-design/assets/migration-physical-model-2026-12-13.json');
 assert.deepEqual(current.tables.slice(0,77),previous.tables);assert.equal(current.tables.length,79);assert.equal(current.tables.reduce((n,t)=>n+t.columns.length,0),1225);
});
test('M41 canonical planning requires explicit original ownership and retains every container',()=>{
 const value=canonicalFixture(),source=planMigration(value,[mapping]);
 const trusted=canonicalPlan(value,source,{actors:['usr_fixture']}),untrusted=canonicalPlan(value,source);
 assert.equal(trusted.projects[0].reason,'canonical_configuration');assert.equal(trusted.projects[0].group.versionNo,null);assert.equal(trusted.projects[0].group.versionNumberRecorded,false);assert.equal(untrusted.projects[0].reason,'owner_unverified');assert.equal(untrusted.projects[0].setup,null);
 const changed=structuredClone(value);changed.containers[0].rows.kv[0].value='different';assert.throws(()=>canonicalPlan(changed,source,{actors:['usr_fixture']}),{code:'MIGRATION_EXPORT_CHANGED'});
});
test('M41 history Office grant is view-only and cannot combine project or private draft contexts',async()=>{
 const user=await scope(mapping.scope,{allowedActions:['project.read','file.read','document.view','document.edit']}),grants=createDocumentResourceGrants('a'.repeat(64)),input={sessionId:'10000000-0000-4000-a000-000000000011',fileId:'10000000-0000-4000-a000-000000000012',hash:'b'.repeat(64),acl:'c'.repeat(64),context:{historyItemId:'10000000-0000-4000-a000-000000000013'},mode:'view',channel:'stable'};
 const token=grants.issue(user,input),grant=grants.open(token);assert.deepEqual(grant.context,input.context);assert(!((await grants.scope(grant)).allowedActions).includes('document.edit'));
 for(const context of [{...input.context,projectId:input.fileId},{...input.context,draftKey:'creation'},{historyItemId:'bad'}])assert.throws(()=>grants.issue(user,{...input,context}),{code:'FORBIDDEN'});
 assert.throws(()=>grants.issue(user,{...input,mode:'edit'}),{code:'FORBIDDEN'});
});
