import http from 'node:http';
import {generateKeyPairSync,sign,randomBytes,randomUUID,createHash} from 'node:crypto';
/** Actual signed, one-use code/PKCE/refresh protocol. Loopback test only. */
export async function oidcFixture(binding,options={}){
 const office=options.officeOrigin?new URL(options.officeOrigin):null;
 if(office&&(office.protocol!=='http:'||office.hostname!=='127.0.0.1'||office.pathname!=='/'||office.search||office.hash||office.username||office.password))throw new Error('Invalid loopback Office fixture');
 const pair=generateKeyPairSync('rsa',{modulusLength:2048}),kid=randomUUID(),codes=new Map(),refreshes=new Set();let origin;
 const flags={valid:true,sessionStatus:200,entitled:true,roles:['workspace:owner'],account:'active',nonceWrong:false,subjectWrong:false,refreshHold:/** @type {null|{started:()=>void,release:Promise<void>}} */(null)};
 const counts={codes:0,refresh:0,exchanges:0,rejectedClient:0,rejectedCode:0},secret=randomBytes(24).toString('hex');
 const jwt=(claims={},aud='bidproposal')=>{const h=Buffer.from(JSON.stringify({alg:'RS256',kid})).toString('base64url'),p=Buffer.from(JSON.stringify({iss:origin,aud,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,sub:options.subject??'usr_fixture',sid:'fixture-session',active_workspace:binding.workspaceId,active_org:null,roles:flags.roles,account_status:flags.account,...claims})).toString('base64url');return h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),pair.privateKey).toString('base64url');};
 const tokens=nonce=>{const refresh=randomUUID();refreshes.add(refresh);return {access_token:jwt(),id_token:jwt({nonce:flags.nonceWrong?'wrong':nonce,name:'开发验收用户',...(flags.subjectWrong?{sub:'usr_other'}:{})}),refresh_token:refresh,expires_in:3600};};
 const server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,origin),json=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};let raw='';for await(const c of req)raw+=c;
  if(u.pathname.startsWith('/platform/office/sessions')&&office){
   if(u.search||!/^\/platform\/office\/sessions(?:\/[a-f0-9-]{36}(?:\/renew)?)?$/.test(u.pathname)||!['GET','POST'].includes(req.method))return json({},400);
   const response=await new Promise((resolve,reject)=>{
    const outgoing=http.request({hostname:office.hostname,port:office.port,path:u.pathname,method:req.method,headers:{authorization:'Bearer office-fixture','content-type':'application/json'}},response=>{let body='';response.on('data',c=>{body+=c;if(body.length>1048576)response.destroy();});response.on('end',()=>resolve({status:response.statusCode,body}));response.on('error',reject);});outgoing.on('error',reject);outgoing.end(req.method==='POST'?raw:undefined);
   });return json(JSON.parse(response.body),response.status);
  }
  if(u.pathname==='/oidc/jwks')return json({keys:[{...pair.publicKey.export({format:'jwk'}),kid,use:'sig',alg:'RS256'}]});
  if(u.pathname==='/oidc/authorize'){
   const redirect=new URL(u.searchParams.get('redirect_uri'));if(redirect.hostname!=='127.0.0.1'||redirect.pathname!=='/auth/callback'||u.searchParams.get('code_challenge_method')!=='S256')return json({},400);
   const code=randomUUID();codes.set(code,{redirect:redirect.href,challenge:u.searchParams.get('code_challenge'),nonce:u.searchParams.get('nonce')});redirect.searchParams.set('state',u.searchParams.get('state'));redirect.searchParams.set('code',code);res.writeHead(302,{location:redirect.href});res.end();return;
  }
  if(u.pathname==='/oidc/session/status')return json(flags.valid?{valid:true,next_check_at:Math.floor(Date.now()/1000)+60}:{valid:false},flags.sessionStatus);
  if(u.pathname==='/platform/entitlements')return json({workspace_id:binding.workspaceId,product:'bidproposal',status:flags.entitled?'active':'expired',tier:'starter',bundled:false});
  if(u.pathname==='/oidc/token'){
   if(req.headers.authorization!=='Basic '+Buffer.from('bidproposal:'+secret).toString('base64')){counts.rejectedClient++;return json({},401);}
   const f=new URLSearchParams(raw),grant=f.get('grant_type');
   if(grant==='authorization_code'){const saved=codes.get(f.get('code'));codes.delete(f.get('code'));if(!saved||saved.redirect!==f.get('redirect_uri')||saved.challenge!==createHash('sha256').update(f.get('code_verifier')??'').digest('base64url'))return json({},400);counts.codes++;return json(tokens(saved.nonce));}
   if(grant==='refresh_token'){if(!refreshes.delete(f.get('refresh_token')))return json({},400);counts.refresh++;if(flags.refreshHold){const hold=flags.refreshHold;flags.refreshHold=null;hold.started();await hold.release;}return json(tokens());}
   if(grant==='urn:ietf:params:oauth:grant-type:token-exchange'&&f.get('subject_token')){counts.exchanges++;return json({access_token:jwt({mode:'obo',act:{sub:'bidproposal'},tenant_id:binding.tenantId,workspace_id:binding.workspaceId,org_id:null,scope:'tool:'+f.get('audience'),...(f.get('audience')==='office'?{client_id:'bidproposal',release_channel:'stable',realm:'customer'}:{})},f.get('audience'))});}
  }
  return json({},404);
 }catch{res.writeHead(500);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 return {origin,flags,counts,secret,jwt,async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
