import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createOfficeClient} from '../dist/capabilities/office.js';
const origin='https://office.synthetic.invalid',sessionId=randomUUID();
const input={resourceId:'synthetic',version:randomUUID(),aclRevision:'revision'};
const event=(status=2,saveUrl=origin+'/cache/files/result.docx')=>({eventId:createHash('sha256').update(JSON.stringify([sessionId,status,saveUrl])).digest('hex'),status,saveUrl,receivedAt:new Date().toISOString()});
const client=(events,status=200)=>{const http={async send(){return {status,body:(async function*(){yield Buffer.from(JSON.stringify({sessionId,...input,events,saveState:'product_cas_required'}));})()};}};return createOfficeClient(http,http,{documentOrigin:origin,callbackOrigin:origin});};
const code=c=>e=>e?.code===c;

test('Office numeric event contract cannot silently ignore a string status or non-save URL',async()=>{
 await assert.rejects(client([event('2')]).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
 await assert.rejects(client([event(4)]).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
 await assert.rejects(client([event(2,'https://untrusted.invalid/cache/files/result')]).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
 const future=event();future.receivedAt=new Date(Date.now()+60000).toISOString();await assert.rejects(client([future]).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
});

test('Office exact duplicate delivery is idempotent; a changed receipt or oversized window is rejected',async()=>{
 const e=event();assert.equal((await client([e,{...e}]).read('token',sessionId,input)).events.length,1);
 await assert.rejects(client([e,{...e,receivedAt:new Date(Date.now()-1000).toISOString()}]).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
 assert.equal((await client(Array(64).fill(e)).read('token',sessionId,input)).eventWindowFull,true);
 await assert.rejects(client(Array(65).fill(e)).read('token',sessionId,input),code('CAPABILITY_PROTOCOL'));
});

test('Office missing route is not a logout; authorization and service failures remain distinct',async()=>{
 for(const [status,error] of [[401,'AUTH_EXPIRED'],[403,'AUTH_EXPIRED'],[410,'AUTH_EXPIRED'],[404,'CAPABILITY_PROTOCOL'],[503,'DEPENDENCY_UNAVAILABLE']])await assert.rejects(client([],status).read('token',sessionId,input),code(error));
});

test('Expired Office download fails explicitly without redirects or another identity',async()=>{
 for(const status of [404,410])await assert.rejects(client([],status).fetchCandidate(origin+'/cache/files/result',new AbortController().signal),code('DOCUMENT_SAVE_UNAVAILABLE'));
 await assert.rejects(client([],302).fetchCandidate(origin+'/cache/files/result',new AbortController().signal),code('CAPABILITY_TRANSPORT'));
 await assert.rejects(client([]).fetchCandidate('not a URL',new AbortController().signal),code('CAPABILITY_PROTOCOL'));
});
