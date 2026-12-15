import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const provisioningDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tables={app_instance:['id','workspace_id','tenant_id','product_code','status','env','provisioned_at','created_at','updated_at'],provision_seq:['id','workspace_id','product_code','last_seq','updated_at'],webhook_delivery:['id','delivery_id','type','occurred_at','result','created_at']};
const stable=rows=>rows.map(r=>Object.fromEntries(Object.keys(r).sort((a,b)=>a.localeCompare(b)).map(k=>[k,r[k]]))).sort((a,b)=>a.id.localeCompare(b.id));
const fail=code=>{throw Object.assign(new Error(code),{code});};
/** Fixed original source only. This operator tool is not an entitlement source
 * and cannot be reached through the product's HTTP or ordinary runtime role. */
export function planProvisioning(value,mapping){
 if(value?.schema!=='jadera-provisioning-export/1'||!Array.isArray(mapping?.workspaces)||!uuid.test(mapping.productId)||typeof mapping.sourceProductCode!=='string'||mapping.targetProductCode!=='jadera'||!/^[a-f0-9]{64}$/.test(mapping.authorityHash))fail('PROVISIONING_MAPPING_INVALID');
 // tenantId describes the original nullable rollup, not an entitlement or a
 // business-data Scope. Preserve explicit nulls; never infer or fill a tenant.
 const allowed=new Map(mapping.workspaces.map(s=>[s.workspaceId,s.tenantId]));if(allowed.size!==mapping.workspaces.length||[...allowed].some(([w,t])=>typeof w!=='string'||!uuid.test(w)||t!==null&&(typeof t!=='string'||!uuid.test(t))))fail('PROVISIONING_MAPPING_INVALID');
 const target={};
 for(const [table,fields]of Object.entries(tables)){
  const rows=value.rows?.[table];if(!Array.isArray(rows)||rows.length>100000||new Set(rows.map(r=>r.id)).size!==rows.length)fail('PROVISIONING_SOURCE_INVALID');
  for(const row of rows){if(!uuid.test(row.id)||Object.keys(row).sort((a,b)=>a.localeCompare(b)).join()!==[...fields].sort((a,b)=>a.localeCompare(b)).join())fail('PROVISIONING_SOURCE_INVALID');
   if(table!=='webhook_delivery'&&(row.product_code!==mapping.sourceProductCode||!allowed.has(row.workspace_id)))fail('PROVISIONING_SCOPE_MISMATCH');
   if(table==='app_instance'&&row.tenant_id!==allowed.get(row.workspace_id))fail('PROVISIONING_SCOPE_MISMATCH');
   if(table==='provision_seq'&&(!/^(0|[1-9][0-9]*)$/.test(String(row.last_seq))||BigInt(row.last_seq)>9223372036854775807n))fail('PROVISIONING_SEQUENCE_INVALID');
  }
  target[table]=stable(rows.map(r=>({...r,...(table==='webhook_delivery'?{}:{product_code:'jadera',...(table==='provision_seq'?{last_seq:String(r.last_seq)}:{})})})));
 }
 if(target.provision_seq.some(s=>!target.app_instance.some(a=>a.workspace_id===s.workspace_id)))fail('PROVISIONING_SOURCE_INVALID');
 const body={schema:'jadera-provisioning-plan/1',sourceHash:provisioningDigest(value),mapping,target,automaticDispatch:false};return {...body,planHash:provisioningDigest(body)};
}
export async function provisioningTarget(client){return (await client.query("SELECT current_database() AS database,coalesce(inet_server_addr()::text,'local') AS address,coalesce(inet_server_port(),0) AS port")).rows[0];}
/** One reviewed explicit target; never deletes, resets seq or emits C3 events. */
export async function importProvisioning({client,source,plan,expectedPlanHash,expectedTarget}){
 const {planHash,...body}=plan;if(expectedPlanHash!==planHash||provisioningDigest(body)!==planHash||provisioningDigest(source)!==plan.sourceHash)fail('PROVISIONING_PLAN_CHANGED');
 if(JSON.stringify(await provisioningTarget(client))!==JSON.stringify(expectedTarget))fail('PROVISIONING_TARGET_CHANGED');
 await client.query('BEGIN');
 try{
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('jadera-provisioning-import',0))");
  for(const [table,fields]of Object.entries(tables)){
   const expected=plan.target[table];
   // Compare native PG values. Reading timestamptz through a JS Date would
   // truncate microseconds and falsely reject an unchanged real-source replay.
   const relation='vx_provision.'+table,columns=fields.join(',');
   const current=(await client.query('WITH current_records AS (SELECT '+columns+' FROM '+relation+'), expected_records AS (SELECT '+columns+' FROM jsonb_populate_recordset(NULL::'+relation+',$1::jsonb)) SELECT (SELECT count(*)::int FROM current_records) AS count,EXISTS((SELECT * FROM current_records EXCEPT SELECT * FROM expected_records) UNION ALL (SELECT * FROM expected_records EXCEPT SELECT * FROM current_records)) AS modified',[JSON.stringify(expected)])).rows[0];
   if(current.count){
    if(current.modified){fail('PROVISIONING_TARGET_MODIFIED');}
    continue;
   }
   for(const row of expected)await client.query('INSERT INTO vx_provision.'+table+'('+fields.join(',')+') VALUES('+fields.map((_,i)=>'$'+(i+1)).join(',')+')',fields.map(k=>row[k]));
  }
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}
 return {schema:'jadera-provisioning-receipt/1',planHash,sourceHash:plan.sourceHash,targetHash:provisioningDigest(plan.target),counts:Object.fromEntries(Object.entries(plan.target).map(([k,r])=>[k,r.length])),automaticDispatch:false};
}
