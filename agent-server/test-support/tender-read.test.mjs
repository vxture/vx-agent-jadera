import test from 'node:test';import assert from 'node:assert/strict';
import {r31Environment} from './r31-fixtures.mjs';
import {syntheticServices} from './r33-fixtures.mjs';
import {createTenderWorkflow} from '../dist/tender/workflow.js';
import {METHOD} from '../dist/tender/rules.js';import {settings} from './r21-fixtures.mjs';

test('A completed tender snapshot includes business revisions committed while reading its execution state',{timeout:90000},async t=>{
 const env=await r31Environment();t.after(()=>env.close());const f=await env.fixture(),project=await f.start(),services=syntheticServices();
 const options={persistence:f.persistence,files:f.files,getScope:f.getScope,services,endpointCode:'fixture',providerVersion:'fixture-1',purpose:'acceptance',worker:settings,authorizeCost:async()=>{}};
 const workflow=createTenderWorkflow(options);await workflow.start(project.projectId,project.versionId,{method:METHOD,autoConfirm:true,autoPlan:true},'0');for(let i=0;i<4;i++)await workflow.tick('snapshot-test');
 let interleaved=false;
 const persistence={...f.persistence,async transaction(scope,action,work){const value=await f.persistence.transaction(scope,action,work);if(!interleaved&&action==='project.read'&&value?.workflow?.rev){interleaved=true;await env.admin.query('UPDATE proposal.tender_workflows SET revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',[project.projectId,project.versionId]);}return value;}};
 const read=await createTenderWorkflow({...options,persistence}).read(project.projectId,project.versionId),current=(await env.admin.query('SELECT revision::text rev FROM proposal.tender_workflows WHERE project_id=$1 AND compilation_version_id=$2',[project.projectId,project.versionId])).rows[0];
 assert(interleaved);assert.equal(read.execution.state,'succeeded');assert.equal(read.workflow.rev,current.rev);assert.equal(services.calls.model,2);
});
