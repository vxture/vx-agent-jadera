import http from 'node:http';
import {generateKeyPairSync,sign,randomBytes,randomUUID,createHash} from 'node:crypto';
/** Actual signed, one-use code/PKCE/refresh protocol. Loopback test only. */
export async function oidcFixture(binding,options={}){
 const clientId=options.clientId??'jadera';
 const pair=generateKeyPairSync('rsa',{modulusLength:2048}),kid=randomUUID(),codes=new Map(),refreshes=new Map();let origin;
 const flags={productCode:'jadera',loginSid:randomUUID(),valid:true,sessionStatus:200,refreshStatus:200,entitled:true,entitlementStatus:'active',currentPeriodEnd:/** @type {string|null} */(null),roles:['workspace:owner'],loginSubject:options.subject??'usr_fixture',account:'active',nonceWrong:false,subjectWrong:false,refreshHold:/** @type {null|{started:()=>void,release:Promise<void>}} */(null)};
 const counts={codes:0,refresh:0,refreshAttempts:0,exchanges:0,rejectedClient:0,rejectedCode:0},secret=randomBytes(24).toString('hex');
 const jwt=(claims={},aud=clientId)=>{const h=Buffer.from(JSON.stringify({alg:'RS256',kid})).toString('base64url'),p=Buffer.from(JSON.stringify({iss:origin,aud,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,sub:options.subject??'usr_fixture',sid:flags.loginSid,active_workspace:binding.workspaceId,active_org:null,roles:flags.roles,account_status:flags.account,...claims})).toString('base64url');return h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),pair.privateKey).toString('base64url');};
 const tokens=(nonce,subject=flags.loginSubject,sid=flags.loginSid)=>{const refresh=randomUUID();refreshes.set(refresh,{subject,sid});return {access_token:jwt({sub:subject,sid}),id_token:jwt({sub:subject,sid,nonce:flags.nonceWrong?'wrong':nonce,name:'开发验收用户',...(flags.subjectWrong?{sub:'usr_other'}:{})}),refresh_token:refresh,expires_in:3600};};
 const server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,origin),json=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};let raw='';for await(const c of req)raw+=c;
  if(u.pathname==='/oidc/jwks')return json({keys:[{...pair.publicKey.export({format:'jwk'}),kid,use:'sig',alg:'RS256'}]});
  if(u.pathname==='/oidc/authorize'){
   const redirect=new URL(u.searchParams.get('redirect_uri'));if(redirect.hostname!=='127.0.0.1'||redirect.pathname!=='/auth/callback'||u.searchParams.get('code_challenge_method')!=='S256')return json({},400);
   const code=randomUUID();codes.set(code,{redirect:redirect.href,challenge:u.searchParams.get('code_challenge'),nonce:u.searchParams.get('nonce'),subject:flags.loginSubject,sid:flags.loginSid});redirect.searchParams.set('state',u.searchParams.get('state'));redirect.searchParams.set('code',code);res.writeHead(302,{location:redirect.href});res.end();return;
  }
  if(u.pathname==='/oidc/session/status')return json(flags.valid?{valid:true,next_check_at:Math.floor(Date.now()/1000)+60}:{valid:false},flags.sessionStatus);
  if(u.pathname==='/platform/entitlements')return json({workspace_id:binding.workspaceId,product:'jadera',status:flags.entitled?flags.entitlementStatus:'expired',tier:'starter',bundled:false,current_period_end:flags.currentPeriodEnd});
  if(u.pathname==='/oidc/token'){
   if(req.headers.authorization!=='Basic '+Buffer.from(clientId+':'+secret).toString('base64')){counts.rejectedClient++;return json({},401);}
   const f=new URLSearchParams(raw),grant=f.get('grant_type');
   if(grant==='authorization_code'){const saved=codes.get(f.get('code'));codes.delete(f.get('code'));if(!saved||saved.redirect!==f.get('redirect_uri')||saved.challenge!==createHash('sha256').update(f.get('code_verifier')??'').digest('base64url'))return json({},400);counts.codes++;return json(tokens(saved.nonce,saved.subject,saved.sid));}
   if(grant==='refresh_token'){counts.refreshAttempts++;if(flags.refreshStatus!==200)return json({error:'invalid_grant'},flags.refreshStatus);const saved=refreshes.get(f.get('refresh_token'));if(!saved)return json({},400);refreshes.delete(f.get('refresh_token'));counts.refresh++;if(flags.refreshHold){const hold=flags.refreshHold;flags.refreshHold=null;hold.started();await hold.release;}return json(tokens(undefined,saved.subject,saved.sid));}
   if(grant==='urn:ietf:params:oauth:grant-type:token-exchange'&&f.get('subject_token')){counts.exchanges++;return json({access_token:jwt({sub:JSON.parse(Buffer.from(f.get('subject_token').split('.')[1],'base64url').toString()).sub,mode:'obo',act:{sub:flags.productCode},tenant_id:binding.tenantId,workspace_id:binding.workspaceId,org_id:null,scope:'tool:'+f.get('audience'),...(f.get('audience')==='office'?{client_id:clientId,release_channel:'stable',realm:'customer'}:{})},f.get('audience'))});}
  }
  return json({},404);
 }catch{res.writeHead(500);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 return {origin,flags,counts,secret,jwt,async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
