import {NextResponse,type NextRequest} from 'next/server';
/** Runtime origins must not be frozen by next build. Only server configuration,
 * never request/query/header values, can widen the document frame policy. */
export function middleware(_request:NextRequest){
 const raw=process.env.JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN,office=raw?new URL(raw):null;
 if(office&&(office.pathname!=='/'||office.search||office.hash||office.username||office.password||office.protocol!=='https:'&&office.hostname!=='127.0.0.1'))return new NextResponse('Office configuration is unavailable',{status:503});
 const origin=office?.origin??'',ws=office?origin.replace(/^https:/,'wss:').replace(/^http:/,'ws:'):'';
 const response=NextResponse.next();response.headers.set('Content-Security-Policy',`default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${origin}; worker-src 'self' blob:; frame-src 'self' ${origin}; connect-src 'self' ${origin} ${ws}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`);return response;
}
export const config={matcher:['/','/projects/:path*']};
