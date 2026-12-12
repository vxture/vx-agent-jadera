import {NextResponse,type NextRequest} from 'next/server';
import {documentServiceOrigin} from './server/document-configuration';
/** Runtime origins must not be frozen by next build. Only server configuration,
 * never request/query/header values, can widen the document frame policy. */
export function middleware(_request:NextRequest){
 let office:URL|null;try{const origin=documentServiceOrigin(process.env);office=origin?new URL(origin):null;}catch{return new NextResponse('Office configuration is unavailable',{status:503});}
 const origin=office?.origin??'',ws=office?origin.replace(/^https:/,'wss:').replace(/^http:/,'ws:'):'';
 const response=NextResponse.next();response.headers.set('Content-Security-Policy',`default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${origin}; worker-src 'self' blob:; frame-src 'self' ${origin}; connect-src 'self' ${origin} ${ws}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`);return response;
}
export const config={matcher:['/','/projects/:path*']};
