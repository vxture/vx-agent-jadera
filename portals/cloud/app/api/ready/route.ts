import {NextResponse} from 'next/server';
import {readiness} from '../../../server/readiness';
export const dynamic='force-dynamic';
export async function GET(){const result=await readiness();return NextResponse.json(result,{status:result.status==='ready'?200:503,headers:{'cache-control':'no-store'}});}
export async function HEAD(){const result=await readiness();return new Response(null,{status:result.status==='ready'?200:503,headers:{'cache-control':'no-store'}});}
