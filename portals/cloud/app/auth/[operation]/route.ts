import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {runtime,appOrigin,cookieOptions,sessionCookie,stateCookie,safeReturn,sameOrigin} from '../../../server/runtime';
import {errorEnvelope,CloudError} from '../../../../../agent-server/dist/errors.js';
export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{operation:string}>}){
 try{
  const {operation}=await context.params;
  if(operation==='login'){
   const result=await runtime().login(safeReturn(new URL(request.url).searchParams.get('returnTo'))),response=NextResponse.redirect(result.url);
   response.cookies.set(stateCookie,result.state,{...cookieOptions(),maxAge:300});return response;
  }
  if(operation==='callback'){
   const result=await runtime().callback(request),response=NextResponse.redirect(new URL(result.returnTo,appOrigin()));
   response.cookies.set(sessionCookie,result.sid,cookieOptions());response.cookies.set(stateCookie,'',{...cookieOptions(),maxAge:0});return response;
  }
  throw new CloudError('CONTRACT_INVALID');
 }catch(error){const envelope=errorEnvelope(error,'auth');return NextResponse.json(envelope,{status:error instanceof CloudError?error.status:503,headers:{'cache-control':'private, no-store'}});}
}
export async function POST(request:Request,context:{params:Promise<{operation:string}>}){
 try{
  const {operation}=await context.params;
  if(operation==='backchannel-logout'){await runtime().backchannelLogout(request);return NextResponse.json({signedOut:true},{headers:{'cache-control':'no-store'}});}
  if(operation!=='logout')throw new CloudError('CONTRACT_INVALID');
  sameOrigin(request);const session=(await cookies()).get(sessionCookie)?.value;if(session)await runtime().vault.remove('session',session);const response=NextResponse.json({signedOut:true});response.cookies.set(sessionCookie,'',{...cookieOptions(),maxAge:0});return response;
 }catch(error){return NextResponse.json(errorEnvelope(error,'signout'),{status:error instanceof CloudError?error.status:503,headers:{'cache-control':'private, no-store'}});}
}
