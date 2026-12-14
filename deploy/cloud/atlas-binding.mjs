import {createHash} from 'node:crypto';
const sourceCode='bidproposal',targetCode='jadera',productId='0b08ade1-a81b-4a82-b70f-99ca90df077f';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=code=>{throw Object.assign(new Error(code),{code});};
async function snapshot(client,lock=false){
 const database=(await client.query("SELECT current_database() AS database,coalesce(inet_server_addr()::text,'local') AS address,coalesce(inet_server_port(),0) AS port")).rows[0];
 const rows=(await client.query("SELECT to_jsonb(g) AS value FROM model.product_endpoint_grants g WHERE product_code IN ($1,$2) AND is_active AND deleted_at IS NULL ORDER BY id"+(lock?' FOR UPDATE':''),[sourceCode,targetCode])).rows.map(r=>r.value);
 return {database,rows};
}
/** Fixed Atlas configuration repair, no capability invocation or historical
 * usage rewrite. Production application requires the separately reviewed plan. */
export async function planAtlasBinding(client,productReceiptHash){
 if(!/^[a-f0-9]{64}$/.test(productReceiptHash))fail('ATLAS_IDENTITY_RECEIPT_REQUIRED');
 const source=await snapshot(client);if(source.rows.length!==12||source.rows.some(r=>r.product_code!==sourceCode))fail('ATLAS_BINDING_SCOPE_CHANGED');
 const body={schema:'jadera-atlas-binding-plan/1',productId,sourceCode,targetCode,productReceiptHash,databaseHash:digest(source.database),sourceHash:digest(source.rows),rows:source.rows,invoke:false};return {...body,planHash:digest(body)};
}
const permissions=rows=>rows.map(r=>Object.fromEntries(Object.keys(r).filter(k=>!['product_code','updated_at'].includes(k)).sort((a,b)=>a.localeCompare(b)).map(k=>[k,r[k]])));
export async function applyAtlasBinding(client,plan,expectedPlanHash){
 const {planHash,...body}=plan;if(expectedPlanHash!==planHash||digest(body)!==planHash||plan.productId!==productId||plan.sourceCode!==sourceCode||plan.targetCode!==targetCode||plan.rows.length!==12)fail('ATLAS_BINDING_PLAN_CHANGED');
 await client.query('BEGIN');
 try{
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('jadera-atlas-binding',0))");const current=await snapshot(client,true);if(digest(current.database)!==plan.databaseHash)fail('ATLAS_DATABASE_CHANGED');
  const already=current.rows.every(r=>r.product_code===targetCode)&&digest(permissions(current.rows))===digest(permissions(plan.rows));
  if(!already){
   if(digest(current.rows)!==plan.sourceHash)fail('ATLAS_BINDING_SOURCE_CHANGED');
   const result=await client.query('UPDATE model.product_endpoint_grants SET product_code=$1 WHERE id=ANY($2::uuid[]) AND product_code=$3 AND is_active AND deleted_at IS NULL',[targetCode,plan.rows.map(r=>r.id),sourceCode]);if(result.rowCount!==12)fail('ATLAS_BINDING_SCOPE_CHANGED');
  }
  const after=await snapshot(client);if(after.rows.length!==12||after.rows.some(r=>r.product_code!==targetCode)||digest(permissions(after.rows))!==digest(permissions(plan.rows)))fail('ATLAS_PERMISSION_CHANGED');await client.query('COMMIT');
  return {schema:'jadera-atlas-binding-receipt/1',planHash,productId,activeBindings:12,permissionsHash:digest(permissions(after.rows)),invoke:false};
 }catch(error){await client.query('ROLLBACK');throw error;}
}
