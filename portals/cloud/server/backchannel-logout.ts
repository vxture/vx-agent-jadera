import {CloudError} from '../../../agent-server/dist/errors.js';

// OpenID Back-Channel Logout 1.0 section 2.4: an exact JSON claim key, never fetched.
const event='http://schemas.openid.net/event/backchannel-logout'; // NOSONAR S5332: protocol identifier, not an HTTP transport; HTTPS would break verification.
export async function receiveLogout(request:Request,verify:(token:string,audience:string)=>Promise<Record<string,unknown>>,revoke:(sid:string)=>Promise<unknown>,now=Date.now()){
 if(request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/x-www-form-urlencoded')throw new CloudError('CONTRACT_INVALID');
 const reader=request.body?.getReader();if(!reader)throw new CloudError('CONTRACT_INVALID');
 const chunks:Uint8Array[]=[];let length=0;
 try{for(;;){const chunk=await reader.read();if(chunk.done)break;length+=chunk.value.length;if(length>70000){await reader.cancel();throw new CloudError('CONTRACT_INVALID');}chunks.push(chunk.value);}}finally{reader.releaseLock();}
 const form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
 if([...form.keys()].length!==1||!form.get('logout_token'))throw new CloudError('CONTRACT_INVALID');
 const claims=await verify(form.get('logout_token')!,'jadera'),seconds=Math.floor(now/1000),events=claims.events;
 // Platform identity/080 2.7: signed 120-second notification, not an access token.
 if(typeof claims.sid!=='string'||!claims.sid||claims.sid.length>256||typeof claims.jti!=='string'||!claims.jti||claims.jti.length>256
  ||!Number.isSafeInteger(claims.iat)||Number(claims.iat)>seconds+30||Number(claims.iat)<seconds-180
  ||Number(claims.exp)-Number(claims.iat)>180||claims.nonce!==undefined
  ||!events||typeof events!=='object'||Array.isArray(events)||!Object.hasOwn(events,event)
  ||!((events as Record<string,unknown>)[event])||typeof (events as Record<string,unknown>)[event]!=='object'||Array.isArray((events as Record<string,unknown>)[event]))throw new CloudError('SCOPE_INVALID');
 await revoke(claims.sid);
}
