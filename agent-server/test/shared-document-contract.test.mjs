import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createDocumentResourceGrants} from '../dist/documents/resource-grant.js';
import {createDocumentEventVerifier} from '../dist/capabilities/document-events.js';
import {createSharedOfficeClient} from '../dist/capabilities/documents.js';
import {createHttpPort} from '../dist/platform/http.js';
import {scope} from '../test-support/database-fixtures.mjs';
import {sharedDocumentsFixture} from '../test-support/shared-documents-fixture.mjs';

test('Shared document resource grants preserve actor, fixed scope and expiry without accepting unissued grants',async()=>{
 const identity=await scope({tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()},{allowedActions:['document.edit','document.view']}),key=randomBytes(32).toString('hex');let now=Date.now();const grants=createDocumentResourceGrants(key,{now:()=>now,lifetimeMs:10000}),input={sessionId:randomUUID(),fileId:randomUUID(),hash:'a'.repeat(64),acl:'b'.repeat(64),context:{projectId:randomUUID(),versionId:randomUUID()},mode:'edit',channel:'stable'},token=grants.issue(identity,input),g=grants.open(token),s=await grants.scope(g);
 assert.equal(s.actor.id,identity.actor.id);assert.equal(s.tenantId,identity.tenantId);assert.equal(s.mode,'obo');assert(!s.allowedActions.includes('project.write'));await assert.rejects(grants.scope({...g}),{code:'AUTH_EXPIRED'});
 const view=grants.open(grants.issue(identity,{...input,mode:'view'}));assert(!(await grants.scope(view)).allowedActions.includes('file.write'));const storage=await grants.scope(view,'configuration');assert(storage.allowedActions.includes('file.write'));assert(!storage.allowedActions.includes('document.edit'));assert.equal(storage.actor.id,identity.actor.id);
 assert.throws(()=>grants.open(token.slice(0,-6)+'AAABBB'),{code:'FORBIDDEN'});assert.throws(()=>createDocumentResourceGrants(randomBytes(32).toString('hex')).open(token),{code:'FORBIDDEN'});now+=10001;assert.throws(()=>grants.open(token),{code:'AUTH_EXPIRED'});
});
test('Office grants use the same issuance instant when the clock advances during creation',async()=>{
 const identity=await scope({tenantId:randomUUID(),workspaceId:randomUUID(),productId:randomUUID()},{allowedActions:['document.view']});
 let clock=Date.now();
 const grants=createDocumentResourceGrants(randomBytes(32).toString('hex'),{now:()=>clock++});
 const grant=grants.open(grants.issue(identity,{
  sessionId:randomUUID(),fileId:randomUUID(),hash:'a'.repeat(64),acl:'b'.repeat(64),
  context:{projectId:randomUUID()},mode:'view',channel:'stable',
 }));
 assert.equal(grant.expiresAt-grant.issuedAt,9*3600000);
 assert.equal((await grants.scope(grant)).actor.id,identity.actor.id);
});
test('Document configuration ciphertext is bound to session and purpose',()=>{
 const grants=createDocumentResourceGrants(randomBytes(32).toString('hex')),sid=randomUUID(),bytes=grants.sealConfiguration(sid,{safe:'configuration'});assert.equal(grants.openConfiguration(sid,bytes).safe,'configuration');assert.throws(()=>grants.openConfiguration(randomUUID(),bytes),{code:'FORBIDDEN'});assert.throws(()=>grants.open('dg1.'+bytes.toString()),{code:'FORBIDDEN'});
});
test('Shared service admission validates its source/callback bindings and has no legacy lease contract',async t=>{
 const wire=await sharedDocumentsFixture();t.after(()=>wire.close());const http=createHttpPort(wire.origin,{loopbackTest:true}),client=createSharedOfficeClient(http,http,{documentOrigin:wire.origin,engineOrigin:wire.origin}),input={resourceId:'fixture-'+randomUUID(),version:randomUUID(),title:'Original.docx',fileType:'docx',mode:'view',downloadUrl:'https://product.invalid/source',saveCallbackUrl:'https://product.invalid/callback',permissions:{copy:false}};
 const value=await client.create('synthetic',input);assert.equal(value.saveState,'product_save_required');assert.equal(value.editorConfig.document.permissions.edit,false);assert.equal(client.renew,undefined);assert.equal(client.read,undefined);wire.flags.badBinding=true;await assert.rejects(client.create('synthetic',input),{code:'CAPABILITY_PROTOCOL'});assert.equal(wire.counts.legacy,0);
});
test('Document event proof checks cryptography, exact body, purpose, audience and lifetime',async t=>{
 const binding={tenantId:randomUUID(),workspaceId:randomUUID()},wire=await sharedDocumentsFixture({binding});t.after(()=>wire.close());const http=createHttpPort(wire.origin,{loopbackTest:true}),client=createSharedOfficeClient(http,http,{documentOrigin:wire.origin,engineOrigin:wire.origin});const row=await client.create('synthetic',{resourceId:'fixture-'+randomUUID(),version:randomUUID(),title:'Synthetic.docx',fileType:'docx',mode:'edit',downloadUrl:'https://product.invalid/source',saveCallbackUrl:'https://product.invalid/callback'}),e=wire.event(row.sessionId,2),proof=wire.signed(e),verifier=createDocumentEventVerifier({issuer:wire.origin,product:'jadera',publicKeys:client.publicKeys});
 assert.equal((await verifier.verify(proof.raw,proof.headers)).id,e.id);for(const override of [{aud:'other'},{scope:'identity'},{exp:Math.floor(Date.now()/1000)-1},{exp:Math.floor(Date.now()/1000)+3600}]){const p=wire.signed(e,override);await assert.rejects(verifier.verify(p.raw,p.headers),{code:'FORBIDDEN'});}
 await assert.rejects(verifier.verify(Buffer.from(JSON.stringify({...e,status:4})),proof.headers),{code:'FORBIDDEN'});await assert.rejects(verifier.verify(proof.raw,{...proof.headers,delivery:'wrong'}),{code:'FORBIDDEN'});assert.equal(wire.counts.download,0);
});

test('Shared document public keys rotate with coalesced bounded refresh and reject old proofs',async t=>{
 const wire=await sharedDocumentsFixture();t.after(()=>wire.close());let now=Date.now(),requests=0;const v=createDocumentEventVerifier({issuer:wire.origin,product:'jadera',now:()=>now,publicKeys:async()=>{requests++;await new Promise(r=>setTimeout(r,10));return structuredClone(wire.jwks);}});
 const client=createSharedOfficeClient(createHttpPort(wire.origin,{loopbackTest:true}),createHttpPort(wire.origin,{loopbackTest:true}),{documentOrigin:wire.origin,engineOrigin:wire.origin}),s=await client.create('synthetic',{resourceId:'fixture',version:randomUUID(),title:'Synthetic.docx',fileType:'docx',mode:'edit',downloadUrl:'https://product.invalid/source',saveCallbackUrl:'https://product.invalid/callback'}),event=wire.event(s.sessionId,2),old=wire.signed(event);
 await Promise.all(Array.from({length:6},()=>v.verify(old.raw,old.headers)));assert.equal(requests,1);wire.rotate();const rotated=wire.signed(event);
 await assert.rejects(v.verify(rotated.raw,rotated.headers),{code:'DEPENDENCY_UNAVAILABLE'});assert.equal(requests,1);now+=31000;
 await Promise.all(Array.from({length:6},()=>v.verify(rotated.raw,rotated.headers)));assert.equal(requests,2);now+=31000;await assert.rejects(v.verify(old.raw,old.headers),{code:'FORBIDDEN'});assert.equal(requests,3);
});

test('Native engine addresses are validated as configuration without product requests to that engine',async()=>{
 const sid=randomUUID(),input={resourceId:'fixture',version:randomUUID(),title:'Synthetic.docx',fileType:'docx',mode:'view',downloadUrl:'https://product.invalid/source',saveCallbackUrl:'https://product.invalid/callback'},origin='https://documents.vxture.com',base='/internal/documents/sessions/'+sid;
 const source=new URL(base+'/source?proof='+'a'.repeat(64),'https://documents-adapter:8080');source.protocol='http:';const callback=new URL(base+'/callback',source);let calls=0,mutation={};
 const admission={send:async path=>{calls++;assert.equal(path,'/capabilities/v1/documents/sessions');const value={sessionId:sid,resourceId:input.resourceId,version:input.version,documentServerOrigin:origin,saveState:'product_save_required',editorConfig:{document:{key:'b'.repeat(64),fileType:input.fileType,title:input.title,url:source.href,permissions:{edit:false}},editorConfig:{mode:'view',callbackUrl:callback.href},token:'a.b.c'}};Object.assign(value.editorConfig.document,mutation);return {status:200,headers:{},body:(async function*(){yield Buffer.from(JSON.stringify(value));})()};}},client=createSharedOfficeClient(admission,{send:async()=>assert.fail('No product request to native engine')},{documentOrigin:origin});
 assert.equal((await client.create('synthetic',input)).sessionId,sid);for(const change of [u=>{u.protocol='https:';},u=>{u.hostname='another.internal';},u=>{u.port='8081';}]){const u=new URL(source);change(u);mutation={url:u.href};await assert.rejects(client.create('synthetic',input),{code:'CAPABILITY_PROTOCOL'});}assert.equal(calls,4);
});
