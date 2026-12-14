import {randomUUID,createHash} from 'node:crypto';
import {environment} from './r21-fixtures.mjs';
import {scope} from './database-fixtures.mjs';
import {createProposalService} from '../dist/proposals/service.js';
import {emptySetup} from '../dist/proposals/contracts.js';
import {createFileService} from '../dist/files/service.js';
import {bytesContent} from '../dist/objects/integrity.js';
import {startOssFixture} from './oss-fixture.mjs';
export const actions=['project.read','project.write','file.read','file.write','file.cleanup','execution.control','execution.work','execution.read','capability.invoke','document.view','document.edit','document.convert','document.renew'];
export const cmd=(payload,expectedRevision='0',key=randomUUID())=>({schemaVersion:1,requestId:randomUUID(),idempotencyKey:key,expectedRevision,payload});
export async function r31Environment(){
 const env=await environment(),wires=[];
 return {...env,async fixture(hooks={}){
  const f=await env.fixture({grant:{allowedActions:actions}}),oss=await startOssFixture();wires.push(oss);
  const files=createFileService(f.persistence,oss.store),members=[{id:'usr_fixture',name:'开发验收用户',active:true},{id:'usr_other',name:'另一位用户',active:true}];
  const service=createProposalService(f.persistence,files,async()=>members,hooks);
  /** @param {string|Uint8Array} [text] */
  const upload=async(text='synthetic tender',name='Tender-original.md',purpose='main',identity=f.scope)=>{
   const id=randomUUID(),bytes=Buffer.from(text),sha256=createHash('sha256').update(bytes).digest('hex');
   await files.prepare(identity,{id,name,mime:name.endsWith('.docx')?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'text/markdown',sha256,size:bytes.length,purpose:purpose==='template'?'asset':purpose,origin:purpose==='template'||purpose==='asset'?'internal':'external'});
   await files.upload(identity,id,bytesContent(bytes));await files.confirm(identity,id);return {fileVersionId:id,purpose,issuer:'',sourceRef:'',publishedAt:''};
  };
  async function setup(){const value=emptySetup();value.project.name='合成标书项目';value.project.ownerId='usr_fixture';value.project.number='TEST-'+randomUUID().slice(0,8);value.version.ownerId='usr_fixture';value.files=[await upload()];return value;}
  async function create(value){const draft=await service.saveDraft(f.scope,value??await setup(),'0',randomUUID());return draft;}
  async function start(value){value??=await setup();const key=randomUUID();const draft=await service.saveDraft(f.scope,value,'0',key);const result=await service.create(f.scope,cmd({configuration:value,draftKey:key},draft.revision));return {...result,projectId:String(result.projectId),versionId:String(result.versionId),value,draftKey:key};}
  return {...f,files,oss,service,members,upload,setup,create,start,other:()=>scope(f.binding,{allowedActions:actions,actor:{kind:'user',id:'usr_other'}})};
 },async close(){for(const w of wires)await w.close();await env.close();}};
}
