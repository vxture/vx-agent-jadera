import http from 'node:http';
import {generateKeyPairSync,sign,randomBytes,randomUUID} from 'node:crypto';
export const inputSchema={type:'object',properties:{text:{type:'string',maxLength:100}},required:['text'],additionalProperties:false};
export const outputSchema={type:'object',properties:{verified:{type:'boolean'},answer:{type:'string',maxLength:100}},required:['verified','answer'],additionalProperties:false};
export const tool={name:'check_text',capabilityId:'fixture.text',version:'1.0.0',operation:'inspect',inputSchema,outputSchema,description:'Inspect synthetic text without effects'};
export async function protocolFixture(binding){
 let pair=generateKeyPairSync('rsa',{modulusLength:2048}),kid=randomUUID();
 const flags={valid:true,nextCheck:Math.floor(Date.now()/1000)+60,sessionStatus:200,entitlement:{workspace_id:binding.workspaceId,product:'bidproposal',status:'active',tier:'starter',bundled:false},incomplete:false,noUsage:false,tool:false,malformed:false,drop:false,slow:false,runosError:false,wrongVersion:false};
 const counts={atlas:0,runos:0,resolve:0,tokens:0,sessions:0,entitlements:0,outcomes:0},requests=[];
 let origin;
 const jwt=(claims={},aud='bidproposal',header={})=>{
  const h=Buffer.from(JSON.stringify({alg:'RS256',kid,...header})).toString('base64url');
  const p=Buffer.from(JSON.stringify({iss:origin,aud,exp:Math.floor(Date.now()/1000)+3600,sub:'usr_fixture',sid:'fixture-session',active_workspace:binding.workspaceId,active_org:null,...claims})).toString('base64url');
  return h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),pair.privateKey).toString('base64url');
 };
 const server=http.createServer(async(req,res)=>{
 try{
  let raw='';for await(const c of req)raw+=c;
  const json=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
  if(req.url==='/jwks')return json({keys:[{...pair.publicKey.export({format:'jwk'}),kid,use:'sig',alg:'RS256'}]});
  if(req.url==='/oidc/session/status'){counts.sessions++;const x=JSON.parse(raw);if(Object.keys(x).sort((a,b)=>a.localeCompare(b,'en')).join()!=='active,sid'||x.active!==false){return json({},400);}return json(flags.valid?{valid:true,next_check_at:flags.nextCheck}:{valid:false},flags.sessionStatus);}
  if(req.url?.startsWith('/platform/entitlements?')){counts.entitlements++;requests.push({path:req.url});return json(flags.entitlement);}
  if(req.url==='/oidc/token'){
   counts.tokens++;const f=new URLSearchParams(raw);
   if(f.get('grant_type')==='refresh_token')return json({access_token:jwt(),refresh_token:randomUUID(),expires_in:3600});
   const aud=f.get('audience'),mode=f.has('subject_token')?'obo':'service';
   return json({access_token:jwt({sub:mode==='obo'?'usr_fixture':undefined,mode,act:{sub:'bidproposal'},tenant_id:binding.tenantId,workspace_id:binding.workspaceId,org_id:null,scope:'tool:'+aud,...flags.tokenClaims},aud),expires_in:300});
  }
  if(req.url==='/v1/chat'){
   counts.atlas++;const body=JSON.parse(raw);requests.push({path:req.url,body});
   if(body.usageType!=='normal')return json({code:'USAGE_TYPE_INVALID'},400);
   if(!Array.isArray(body.tools)||body.tools.some(t=>t.type||t.function)||body.tenantId!==binding.tenantId)return json({},400);
   if(flags.drop){req.socket.destroy();return;}
   res.writeHead(200,{'content-type':'text/event-stream'});
   if(flags.malformed){res.end('data: {bad}\n\n');return;}
   const event=x=>res.write('data: '+JSON.stringify(x)+'\n\n');
   event({type:'reasoning',delta:'合成思考😀'});
   if(flags.slow)await new Promise(resolve=>{flags.release=resolve;});
   if(flags.tool&&!body.messages.some(m=>m.role==='tool'))event({type:'tool_call',toolCall:{id:'tc_fixture',name:tool.name,arguments:{text:'sample'}}});
   else event({type:'text',delta:JSON.stringify({verified:true,answer:'合成结果😀'})});
   if(!flags.incomplete){event({type:'done',modelCode:'fixture-model',finishReason:flags.tool&&!body.messages.some(m=>m.role==='tool')?'tool_calls':'stop',reasoning:{opaque:'synthetic-signed-state',signature:'preserve-fixture'},...(!flags.noUsage?{usage:{promptTokens:80,completionTokens:20,totalTokens:100}}:{})});res.write('data: [DONE]\n\n');}
   res.end();return;
  }
  if(req.url==='/v1/mcp'){
   const rpc=JSON.parse(raw),name=rpc.params.name,args=rpc.params.arguments;
   if(!rpc.params._meta?.vxture?.task_id||args._meta)return json({},400);
   const wrap=result=>json({jsonrpc:'2.0',id:rpc.id,result});
   if(name==='runos_resolve'){counts.resolve++;return wrap({structuredContent:{capability_id:tool.capabilityId,version:tool.version,contract:{operations:[{operation:tool.operation,interactionMode:'sync',riskLevel:'read',inputSchema,outputSchema}]}}});}
   if(name==='runos_invoke'){
    counts.runos++;if(flags.runosError)return wrap({isError:true,structuredContent:{code:'RATE_LIMITED',message:'synthetic refusal',retryable:true}});
    return wrap({structuredContent:{verified:true,answer:'checked',_meta:{vxture:{call_id:randomUUID(),version_resolved:flags.wrongVersion?'2.0.0':tool.version}}}});
   }
   if(name==='runos_report_outcome'){counts.outcomes++;return wrap({structuredContent:{recorded:true}});}
   return wrap({structuredContent:{capabilities:[]}});
  }
  json({},404);
 }catch{res.writeHead(500);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
 return {origin,flags,counts,requests,jwt,secret:randomBytes(24).toString('hex'),rotate(){pair=generateKeyPairSync('rsa',{modulusLength:2048});kid=randomUUID();},async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
