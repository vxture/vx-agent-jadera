import {createPostgresPersistence} from '../dist/persistence/postgres.js';
import {createHttpPort} from '../dist/platform/http.js';
import {createJwtVerifier} from '../dist/platform/jwt.js';
import {createPlatformIdentity,createTokenExchange} from '../dist/platform/identity.js';
import {createSessionPolicy} from '../dist/platform/policy.js';
import {authorizeScope} from '../dist/scope.js';
import {createAtlas} from '../dist/capabilities/atlas.js';
import {createRunos} from '../dist/capabilities/runos.js';
import {createCallLedger} from '../dist/execution/calls.js';
import {createCapabilityProvider} from '../dist/capabilities/provider.js';
import {createExecutionWorker} from '../dist/execution/worker.js';
import {tool,outputSchema} from './r22-protocol-fixture.mjs';
const pending=new Map();let sequence=0;
process.on('message',async message=>{
 if(message.kind==='store-result'){const p=pending.get(message.id);if(p){pending.delete(message.id);message.failed?p.reject(Error('Store failed')):p.resolve(message.value);}return;}
 if(message.kind!=='init')return;
 const c=message,db=createPostgresPersistence({connectionString:c.url});
 try{
 const http=createHttpPort(c.origin,{loopbackTest:true}),verify=createJwtVerifier(http,c.origin,'/jwks');
 const actions=['execution.read','execution.control','execution.work','execution.delegate','capability.invoke','file.read','file.write'];
 const identity=createPlatformIdentity(verify,'bidproposal',createSessionPolicy(http,{id:'bidproposal',secret:c.secret},async()=>({...c.binding,orgId:null,memberActive:true,accountActive:true,authzRevision:1,actions,validUntil:Date.now()+60000})));
 const getScope=()=>authorizeScope(identity,{value:c.proof},{workspaceId:c.binding.workspaceId,productId:c.binding.productId,action:'execution.work'});
 const mint=createTokenExchange(http,{clientId:'bidproposal',clientSecret:c.secret,productCode:'bidproposal'},verify);
 const rpc=(operation,args)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});process.send({kind:'store',id,operation,args});});
 const store={save:(_scope,id,value)=>rpc('save',[id,value]),load:(_scope,id,hash)=>rpc('load',[id,hash])};
 const ledger=createCallLedger(db,getScope,store,{calls:3,input:16000,output:1024},{boundary:async stage=>{if(c.barrier===stage){process.send({kind:'boundary',stage});await new Promise(()=>{});}}});
 const provider=createCapabilityProvider(getScope,ledger,{atlas:createAtlas(http),runos:createRunos(http),token:async(aud,scope,signal)=>(await mint(aud,{scope,mode:'obo',subjectToken:c.proof},signal)).value},
 {endpointCode:'chat/default',version:'atlas854e3fd9',maxTokens:512,maxRounds:2,outputSchema,tools:[tool],purpose:'acceptance'},
 async(_request,scope)=>[{role:'system',content:'Use the provided read-only tool and return the strict JSON result.'},{role:'user',content:String((await store.load(scope,c.sourceId,c.sourceHash)).text)}],async()=>{});
 const worker=createExecutionWorker(db,provider,{synthetic:{version:'1',validatorVersion:'1',verify:v=>v.verified===true}},
 {leaseMs:1000,heartbeatMs:100,pollMs:20,idleMs:5000,firstDataMs:5000,maxConcurrentPerScope:2,retryBaseMs:10},{refreshScope:getScope},store);
 await worker.tick(await getScope(),'r22_process_'+process.pid);process.send({kind:'done'});
 }catch(error){process.send({kind:'failed',code:error.code??'UNEXPECTED'});process.exitCode=1;}
 finally{await db.close();process.disconnect();}
});
