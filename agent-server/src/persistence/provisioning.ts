import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Pool} from 'pg';
import {createProvisioningPool} from './postgres.js';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Reply={status:number;body:{ok:boolean;reason:string}};
interface Event {id:string;type:string;occurred_at:number;workspace_id:string;tenant_id:string;application:'bidproposal';seq?:number}
interface Options {connectionString:string;secrets:readonly string[];nowSeconds?:number;beforeCommit?:()=>Promise<void>;observeFailure?:(sqlState:string)=>void}
const response=(status:number,reason:string):Reply=>({status,body:{ok:status===200,reason}});
/** C3 uses the platform's existing raw-body HMAC contract, never an RP cookie. */
export function verifyProvisionSignature(raw:Uint8Array,header:string|null,secrets:readonly string[],nowSeconds=Math.floor(Date.now()/1000)){
 if(!header||header.length>1024||raw.length>65536||secrets.length<1||secrets.length>2)return false;
 const times:string[]=[],signatures:string[]=[];
 for(const part of header.split(',')){const at=part.indexOf('=');if(at<1)continue;const key=part.slice(0,at).trim(),value=part.slice(at+1).trim();if(key==='t')times.push(value);else if(key==='v1'&&/^[a-f0-9]{64}$/i.test(value))signatures.push(value);}
 if(times.length!==1||!/^\d{1,12}$/.test(times[0]!)||!signatures.length||signatures.length>4)return false;
 const time=Number(times[0]);if(!Number.isSafeInteger(time)||Math.abs(nowSeconds-time)>300)return false;
 return secrets.some(secret=>!!secret&&signatures.some(signature=>timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update(String(time)+'.').update(raw).digest())));
}
function delivery(raw:Uint8Array,headers:{id:string|null;type:string|null}):Event|null{
 let value:Event;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) as Event;}catch{return null;}
 if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(value.id)||value.application!=='bidproposal'||!uuid.test(value.workspace_id)||!uuid.test(value.tenant_id)||typeof value.type!=='string'||!/^[a-z][a-z0-9_.]{0,63}$/.test(value.type)||typeof value.occurred_at!=='number'||!Number.isFinite(value.occurred_at)||value.occurred_at<=0||value.occurred_at>8640000000000)return null;
 if(headers.id!==null&&headers.id!==value.id||headers.type!==null&&headers.type!==value.type)return null;
 const lifecycle=['tenant.provisioned','tenant.deprovisioned'].includes(value.type);
 if(lifecycle? !Number.isSafeInteger(value.seq)||Number(value.seq)<0:Object.hasOwn(value,'seq'))return null;
 return value;
}
async function persist(pool:Pool,event:Event,beforeCommit?:()=>Promise<void>){
 const client=await pool.connect();let began=false,broken=false;
 try{
  await client.query('BEGIN');began=true;await client.query("SET LOCAL statement_timeout='4s'; SET LOCAL lock_timeout='3s'");
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['jadera-c3-delivery:'+event.id]);
  if((await client.query('SELECT id FROM vx_provision.webhook_delivery WHERE delivery_id=$1',[event.id])).rowCount){await client.query('COMMIT');began=false;return 'duplicate';}
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['jadera-c3-workspace:'+event.workspace_id+':bidproposal']);
  const lifecycle=event.seq!==undefined,previous=(await client.query('SELECT last_seq FROM vx_provision.provision_seq WHERE workspace_id=$1 AND product_code=$2',[event.workspace_id,'bidproposal'])).rows[0];
  const stale=lifecycle&&previous!==undefined&&BigInt(event.seq!)<=BigInt(previous.last_seq),reason=stale?'stale':lifecycle?'processed':'ignored';
  if(lifecycle&&!stale){
   const status=event.type==='tenant.provisioned'?'provisioned':'deprovisioned';
   // tenant_id is an immutable source reference. A reassignment must not silently
   // attach an existing workspace's records to another tenant.
   const existing=(await client.query('SELECT tenant_id FROM vx_provision.app_instance WHERE workspace_id=$1 AND product_code=$2 FOR UPDATE',[event.workspace_id,'bidproposal'])).rows[0];
   if(existing?.tenant_id&&existing.tenant_id!==event.tenant_id)throw new Error('C3_TENANT_MISMATCH');
   await client.query("INSERT INTO vx_provision.app_instance(workspace_id,tenant_id,product_code,status,env,provisioned_at) VALUES($1,$2,'bidproposal',$3::varchar,'prod',CASE WHEN $3::varchar='provisioned' THEN now() ELSE NULL END) ON CONFLICT(workspace_id,product_code) DO UPDATE SET status=EXCLUDED.status,updated_at=now(),provisioned_at=CASE WHEN EXCLUDED.status='provisioned' THEN coalesce(vx_provision.app_instance.provisioned_at,now()) ELSE vx_provision.app_instance.provisioned_at END",[event.workspace_id,event.tenant_id,status]);
   await client.query("INSERT INTO vx_provision.provision_seq(workspace_id,product_code,last_seq) VALUES($1,'bidproposal',$2) ON CONFLICT(workspace_id,product_code) DO UPDATE SET last_seq=EXCLUDED.last_seq,updated_at=now()",[event.workspace_id,String(event.seq)]);
  }
  await client.query('INSERT INTO vx_provision.webhook_delivery(delivery_id,type,occurred_at,result) VALUES($1,$2,$3,$4)',[event.id,event.type,new Date(event.occurred_at*1000),reason]);
  await beforeCommit?.();await client.query('COMMIT');began=false;return reason;
 }catch(error){if(began){try{await client.query('ROLLBACK');began=false;}catch{broken=true;}}throw error;}
 finally{client.release(broken||began);}
}
export async function receiveProvisioning(options:Options,raw:Uint8Array,signature:string|null,headers:{id:string|null;type:string|null}):Promise<Reply>{
 if(!options.connectionString||!options.secrets.length||options.secrets.length>2||options.secrets.some(s=>typeof s!=='string'||!s))return response(503,'PROVISION_CONFIG_UNAVAILABLE');
 if(raw.length>65536)return response(413,'DELIVERY_TOO_LARGE');
 if(!verifyProvisionSignature(raw,signature,options.secrets,options.nowSeconds))return response(401,'INVALID_SIGNATURE');
 const event=delivery(raw,headers);if(!event)return response(400,'INVALID_DELIVERY');
 let url:URL;try{url=new URL(options.connectionString);if(!['postgres:','postgresql:'].includes(url.protocol)||url.username!=='bidproposal_svc'||!url.password||!url.port||url.pathname.length<2)return response(503,'PROVISION_CONFIG_UNAVAILABLE');}catch{return response(503,'PROVISION_CONFIG_UNAVAILABLE');}
 let pool:Pool;try{pool=createProvisioningPool(url.href);}catch{return response(503,'PROVISION_CONFIG_UNAVAILABLE');}
 try{return response(200,await persist(pool,event,options.beforeCommit));}catch(error){const code=error&&typeof error==='object'?Object.getOwnPropertyDescriptor(error,'code')?.value:undefined;if(typeof code==='string'&&/^[A-Z0-9]{5}$/.test(code))options.observeFailure?.(code);return response(503,'PROVISION_RETRY_REQUIRED');}finally{await pool.end();}
}
