import {receiveProvisioning} from '../../../../../../agent-server/dist/persistence/provisioning.js';
import {businessWritesAllowed} from '../../../../server/release-mode';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if (!businessWritesAllowed()) {
  return Response.json({ok:false,reason:'BUSINESS_READ_ONLY'},{status:503,headers:{'cache-control':'no-store','retry-after':'60'}});
 }
 const reader=request.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
 if(reader){try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>65536){await reader.cancel();return Response.json({ok:false,reason:'DELIVERY_TOO_LARGE'},{status:413});}chunks.push(next.value);}}catch{return Response.json({ok:false,reason:'DELIVERY_READ_FAILED'},{status:400});}finally{reader.releaseLock();}}
 const secrets=[process.env.JADERA_CLOUD_PROVISION_WEBHOOK_SECRET,process.env.JADERA_CLOUD_PROVISION_WEBHOOK_SECRET_NEXT].filter((v):v is string=>!!v);
 const result=await receiveProvisioning({connectionString:process.env.JADERA_CLOUD_DATABASE_URL??'',secrets},Buffer.concat(chunks),request.headers.get('x-vxture-signature'),{id:request.headers.get('x-vxture-delivery'),type:request.headers.get('x-vxture-event')});
 return Response.json(result.body,{status:result.status,headers:{'cache-control':'no-store'}});
}
