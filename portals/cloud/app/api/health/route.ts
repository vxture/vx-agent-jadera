import {NextResponse} from 'next/server';
import {liveness} from '../../../server/readiness';
export const dynamic='force-dynamic';
export function GET(){return NextResponse.json(liveness(),{headers:{'cache-control':'no-store'}});}
export function HEAD(){return new Response(null,{status:200,headers:{'cache-control':'no-store'}});}
