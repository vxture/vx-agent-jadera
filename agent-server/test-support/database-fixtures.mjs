import {randomUUID} from 'node:crypto';
import {authorizeScope} from '../dist/scope.js';
export const A={tenantId:'10000000-0000-4000-a000-000000000001',workspaceId:'20000000-0000-4000-a000-000000000001',productId:'30000000-0000-4000-a000-000000000001'};
export const B={tenantId:'10000000-0000-4000-a000-000000000002',workspaceId:'20000000-0000-4000-a000-000000000002',productId:'30000000-0000-4000-a000-000000000001'};
export async function scope(binding=A,overrides={}){
 const grant={...binding,orgId:null,actor:{kind:'user',id:'usr_fixture'},mode:'obo',allowedActions:['project.read','project.write'],authzRevision:1,expiresAtMs:Date.now()+120_000,...overrides};
 return authorizeScope({configured:true,async authenticate(){return grant;}},{value:'synthetic-proof'},{workspaceId:binding.workspaceId,productId:binding.productId,action:grant.allowedActions[0]});
}
export const args=s=>[s.tenantId,s.workspaceId,s.productId];
export async function sqlScope(client,s){
 await client.query("SELECT set_config('jadera.tenant_id',$1,true),set_config('jadera.workspace_id',$2,true),set_config('jadera.product_id',$3,true)",args(s));
 await client.query("SELECT set_config('jadera.actor_kind',$1,true),set_config('jadera.actor_ref',$2,true)",[s.actor?.kind??'user',s.actor?.id??'usr_fixture']);
}
export async function scoped(client,s,work){
 await client.query('BEGIN');
 try{await sqlScope(client,s);const result=await work();await client.query('COMMIT');return result;}
 catch(error){await client.query('ROLLBACK');throw error;}
}
export async function seedAll(client,model,s=A){
 const ids=new Map(model.tables.map(t=>[t.schema+'.'+t.name,randomUUID()]));
 const project=ids.get('proposal.projects'),version=ids.get('proposal.compilation_versions');
 const rows=new Map();
 for(const t of model.tables){
  const full=t.schema+'.'+t.name,row={};
  for(const c of t.columns){
   const n=c.name;
   if(n==='id')row[n]=ids.get(full);
   else if(n==='tenant_id')row[n]=s.tenantId;
   else if(n==='workspace_id')row[n]=s.workspaceId;
   else if(n==='product_id')row[n]=s.productId;
   else if(n==='project_id')row[n]=project;
   else if(n==='compilation_version_id')row[n]=version;
   else if(c.nullable)row[n]=null;
   else if(c.default!==null)continue;
   else if(c.type==='uuid')row[n]=randomUUID();
   else if(n.endsWith('_no'))continue;
   else if(c.type==='timestamp with time zone')row[n]=new Date(Date.now()+60_000);
   else if(c.type==='jsonb')row[n]={};
   else if(c.type==='integer')row[n]=0;
   else if(c.type==='bigint')row[n]='1';
   else if(c.type==='character varying(64)')row[n]='a'.repeat(64);
   else row[n]='fixture';
  }
  for(const f of t.foreignKeys){
   const local=f.columns.at(-1),c=t.columns.find(x=>x.name===local);
   if(!c.nullable&&local!=='project_id'&&local!=='compilation_version_id')row[local]=ids.get(f.target);
  }
  for(const ck of t.checks){
   const m=/^(\w+) IN \('([^']+)'/.exec(ck.expression);
   if(m&&row[m[1]]!==null)row[m[1]]=m[2];
  }
  if(t.actorScoped||t.draftActorScoped){row.actor_kind=s.actor?.kind??'user';row.actor_ref=s.actor?.id??'usr_fixture';}
  if(full==='execution.artifacts'){row.inline_result={fixture:true};row.file_version_id=null;}
  if(full==='execution.manifest_entries'){row.entry_kind='source';row.source_version_id=ids.get('proposal.source_versions');}
  if(full==='execution.leases'){row.fence='1';row.owner_ref='fixture';}
  if(['proposal.tender_decisions','proposal.tender_decision_revisions'].includes(full)){row.choice=0;}
  if(full==='proposal.writing_candidates'){row.unit_index=0;row.unit_count=1;}
  if(full==='proposal.writing_evidence'){row.fact_id=null;row.source_unit_id=ids.get('proposal.source_units');}
  if(full==='execution.step_dependencies')row.depends_on_step_id=null; // Insert after a distinct dependency step is created.
  rows.set(full,row);
 }
 for(let pass=0;pass<4;pass++)for(const t of model.tables){
  const row=rows.get(t.schema+'.'+t.name);
  for(const f of t.foreignKeys){
   if(row[f.columns.at(-1)]==null)continue;
   const target=rows.get(f.target);
   f.columns.forEach((local,i)=>{
    if(!['id','tenant_id','workspace_id','product_id','project_id','compilation_version_id'].includes(local)&&target[f.targetColumns[i]]!==undefined)row[local]=target[f.targetColumns[i]];
   });
  }
 }
 await scoped(client,s,async()=>{
  const insert=async(full,row)=>{const names=Object.keys(row);return client.query('INSERT INTO '+full+' ('+names.join(',')+') VALUES ('+names.map((_,i)=>'$'+(i+1)).join(',')+')',names.map(n=>row[n]));};
  const early=['proposal.projects','proposal.compilation_versions','proposal.sources','document.file_objects','document.file_versions','proposal.source_versions'];
  for(const full of early)await insert(full,rows.get(full));
  if(rows.has('proposal.source_relations')){
   const other={...rows.get('proposal.source_versions'),id:randomUUID(),revision_no:'999'};
   await insert('proposal.source_versions',other);rows.get('proposal.source_relations').to_source_version_id=other.id;
  }
  await client.query('UPDATE proposal.projects SET current_main_source_version_id=$1,revision=revision+1 WHERE id=$2',[ids.get('proposal.source_versions'),project]);
  if(rows.has('proposal.requirement_relations')){
   const other={...rows.get('proposal.requirement_revisions'),id:randomUUID(),revision_no:'999'};
   await insert('proposal.requirement_revisions',other);rows.get('proposal.requirement_relations').to_revision_id=other.id;
  }
  if(rows.has('proposal.outline_lineage')){
   const outline={...rows.get('proposal.outline_revisions'),id:randomUUID(),revision_no:'999'};
   const node={...rows.get('proposal.outline_nodes'),id:randomUUID(),outline_revision_id:outline.id,node_no:'999'};
   await insert('proposal.outline_revisions',outline);await insert('proposal.outline_nodes',node);
   Object.assign(rows.get('proposal.outline_lineage'),{to_outline_id:outline.id,to_node_id:node.id});
  }
  for(const t of model.tables){const full=t.schema+'.'+t.name;if(early.includes(full)||full==='execution.step_dependencies'){continue;}await insert(full,rows.get(full));}
  const dep={...rows.get('execution.steps'),id:randomUUID(),step_no:'999'};await insert('execution.steps',dep);
  const edge=rows.get('execution.step_dependencies');edge.depends_on_step_id=dep.id;await insert('execution.step_dependencies',edge);
 });
 return {ids,rows,project,version};
}
