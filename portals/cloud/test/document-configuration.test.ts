import test from 'node:test';import assert from 'node:assert/strict';
import {documentServiceOrigin} from '../server/document-configuration';
import {inspectReadiness} from '../server/readiness';
test('Shared documents configuration selects one validated runtime origin for CSP, client and readiness',async()=>{
 const current={JADERA_CLOUD_DOCUMENTS_ORIGIN:'https://documents.vxture.com',JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN:'https://retired.invalid'};
 assert.equal(documentServiceOrigin(current),'https://documents.vxture.com');assert.equal(documentServiceOrigin({JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN:current.JADERA_CLOUD_DOCUMENTS_ORIGIN}),'https://documents.vxture.com');assert.equal(documentServiceOrigin({}),null);
 for(const origin of ['', 'https://user:secret@documents.vxture.com','https://documents.vxture.com/path','http://documents.vxture.com','ftp://127.0.0.1'])assert.throws(()=>documentServiceOrigin({...current,JADERA_CLOUD_DOCUMENTS_ORIGIN:origin}));
 assert.equal(documentServiceOrigin({JADERA_CLOUD_DOCUMENTS_ORIGIN:'http://127.0.0.1:3130'}),'http://127.0.0.1:3130');
 const probes={postgres:async()=>{},redis:async()=>{},objects:async()=>{}};assert.equal((await inspectReadiness(current,probes)).capabilities.office,'configured_not_attested');assert.equal((await inspectReadiness({...current,JADERA_CLOUD_DOCUMENTS_ORIGIN:'bad'},probes)).capabilities.office,'invalid');
});
