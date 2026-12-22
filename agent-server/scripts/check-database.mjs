import assert from 'node:assert/strict';
import {readModel,readDdlPlan} from './data-model.mjs';

const norm=s=>(s??'').toLowerCase().replaceAll('::text','').replace(/[\s()]/g,'');
const same=(a,b,label)=>assert.deepEqual(a,b,label);
const checkExpressions=new WeakMap();
async function reparsedCheck(client,table,definition){
 const name='r12_reparsed_check';
 await client.query('CREATE TEMP TABLE '+name+' ('+table.columns.map(c=>c.name+' '+c.type).concat('CONSTRAINT expected '+definition).join(',')+')');
 try{return (await client.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=$1::regclass AND conname='expected'",['pg_temp.'+name])).rows[0].definition;}
 finally{await client.query('DROP TABLE pg_temp.'+name);}
}
async function canonicalChecks(client,model){
 if(checkExpressions.has(model))return checkExpressions.get(model);
 const expected=new Map();
 for(const [i,t] of model.tables.entries()){
  const name='r12_check_'+i;
  await client.query('CREATE TEMP TABLE '+name+' ('+t.columns.map(c=>c.name+' '+c.type).concat(t.checks.map((c,i)=>'CONSTRAINT chk_'+t.name+'_'+i+' CHECK ('+c.expression+')')).join(',')+')');
  const rows=(await client.query("SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_catalog.pg_constraint WHERE conrelid=$1::regclass AND contype='c'",['pg_temp.'+name])).rows;
  for(const c of rows)expected.set(t.schema+'.'+t.name+'.'+c.conname,c.definition);
  await client.query('DROP TABLE pg_temp.'+name);
 }
 checkExpressions.set(model,expected);return expected;
}
export async function inspectDatabase(client,model=readModel()){
 const schemas=model.domainSchemas;
 const tables=(await client.query("SELECT n.nspname AS schema,c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force,r.rolname AS owner,c.oid FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_roles r ON r.oid=c.relowner WHERE n.nspname=ANY($1::text[]) AND c.relkind='r' ORDER BY 1,2",[schemas])).rows;
 same(tables.map(t=>t.schema+'.'+t.name).sort(),model.tables.map(t=>t.schema+'.'+t.name).sort(),'Physical table inventory');
 const columns=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,a.attname AS name,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS notnull,pg_get_expr(d.adbin,d.adrelid) AS def,a.attidentity AS identity FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE n.nspname=ANY($1::text[]) AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped",[schemas])).rows;
 const constraints=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,k.conname AS name,k.contype AS kind,k.condeferrable AS deferrable,k.condeferred AS deferred,k.convalidated AS valid,k.confdeltype AS del,k.confupdtype AS upd,pg_get_constraintdef(k.oid) AS definition,k.confrelid::regclass::text AS target,ARRAY(SELECT attname::text FROM unnest(k.conkey) WITH ORDINALITY x(num,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=x.num ORDER BY x.ord) AS cols,ARRAY(SELECT attname::text FROM unnest(k.confkey) WITH ORDINALITY x(num,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=x.num ORDER BY x.ord) AS refs FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1::text[])",[schemas])).rows;
 const policies=(await client.query("SELECT schemaname||'.'||tablename AS tbl,policyname AS name,cmd,roles::text[] AS roles,qual,with_check FROM pg_catalog.pg_policies WHERE schemaname=ANY($1::text[])",[schemas])).rows;
 const indexes=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,ic.relname AS name,i.indisunique AS unique,i.indisvalid AS valid,pg_get_expr(i.indpred,i.indrelid) AS predicate,ARRAY(SELECT attname::text FROM unnest(i.indkey) WITH ORDINALITY x(num,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=x.num ORDER BY x.ord) AS cols FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indrelid JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1::text[])",[schemas])).rows;
 const triggers=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,t.tgname AS name,t.tgenabled,t.tgtype,t.tgargs,t.tgdeferrable,t.tginitdeferred,p.proname,p.prosecdef FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid WHERE n.nspname=ANY($1::text[]) AND NOT t.tgisinternal",[schemas])).rows;
 const role=(await client.query("SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,pg_has_role('jadera_svc','jadera_domain_owner','MEMBER') AS owner_member FROM pg_catalog.pg_roles WHERE rolname='jadera_svc'")).rows[0];
 assert(role&&!role.rolsuper&&!role.rolbypassrls&&!role.rolcreatedb&&!role.rolcreaterole&&!role.owner_member,'Runtime role privilege boundary');
 const owner=(await client.query("SELECT rolcanlogin,rolsuper,rolbypassrls FROM pg_catalog.pg_roles WHERE rolname='jadera_domain_owner'")).rows[0];
 assert(owner&&!owner.rolcanlogin&&!owner.rolsuper&&!owner.rolbypassrls,'Domain owner is NOLOGIN/non-bypass');
 const grants=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,has_table_privilege('jadera_svc',c.oid,'SELECT') AS sel,has_table_privilege('jadera_svc',c.oid,'INSERT') AS ins,has_table_privilege('jadera_svc',c.oid,'UPDATE') AS upd,has_table_privilege('jadera_svc',c.oid,'DELETE') AS del,has_table_privilege('jadera_svc',c.oid,'TRUNCATE') AS trunc,has_table_privilege('jadera_svc',c.oid,'REFERENCES') AS refs,has_table_privilege('jadera_svc',c.oid,'TRIGGER') AS trig FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1::text[]) AND c.relkind='r'",[schemas])).rows;
 const columnGrants=(await client.query("SELECT n.nspname||'.'||c.relname AS tbl,a.attname AS name,has_column_privilege('jadera_svc',c.oid,a.attnum,'UPDATE') AS upd FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1::text[]) AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped",[schemas])).rows;
 const expectedChecks=await canonicalChecks(client,model);
 for(const t of model.tables){
  const full=t.schema+'.'+t.name,physical=tables.find(x=>x.schema===t.schema&&x.name===t.name);
  assert(physical.rls&&physical.force&&physical.owner===model.ownerRole,full+' RLS/owner');
  const cc=columns.filter(c=>c.tbl===full);same(cc.map(x=>x.name).sort(),t.columns.map(x=>x.name).sort(),full+' columns');
  for(const c of t.columns){
   const actual=cc.find(x=>x.name===c.name),label=full+'.'+c.name;
   same(actual.type,c.type,label+' type');same(actual.notnull,!c.nullable,label+' nullable');
   const identity=c.name.endsWith('_no')&&c.type==='bigint'&&c.name!=='display_version_no';
   same(actual.identity,identity?'d':'',label+' identity');
   same(norm(actual.def),norm(c.default),label+' default');
   same(columnGrants.find(x=>x.tbl===full&&x.name===c.name).upd,c.mutable,label+' column UPDATE');
  }
  const kc=constraints.filter(c=>c.tbl===full);same(kc.filter(x=>x.kind==='p').map(x=>x.cols),[['id']],full+' primary key');
  same(kc.filter(x=>x.kind==='u').map(x=>JSON.stringify(x.cols)).sort(),t.unique.map(x=>JSON.stringify(x)).sort(),full+' unique keys');
  const fks=kc.filter(x=>x.kind==='f');same(fks.length,t.foreignKeys.length,full+' FK count');
  t.foreignKeys.forEach((f,i)=>{
   const c=fks.find(x=>x.name==='fk_'+t.name+'_'+i);assert(c,full+' missing FK '+i);
   same(c.cols,f.columns,full+' FK columns');same(c.target,f.target,full+' FK parent');same(c.refs,f.targetColumns,full+' FK target columns');
   assert(c.valid&&c.deferrable&&c.deferred&&c.del==='a'&&c.upd==='a',full+' FK semantics');
  });
  const checks=kc.filter(x=>x.kind==='c');same(checks.length,t.checks.length,full+' CHECK count');
  for(const [i,c] of t.checks.entries()){
   const name='chk_'+t.name+'_'+i,actual=checks.find(x=>x.name===name);assert(actual?.valid,full+' CHECK '+i);const expected=expectedChecks.get(full+'.'+name);
   // pg_dump/reparse can move equivalent varchar-array coercions into each
   // element. Reparse BOTH server-produced definitions; never strip casts or
   // accept a different predicate by removing syntax from a string.
   if(actual.definition!==expected)same(await reparsedCheck(client,t,actual.definition),await reparsedCheck(client,t,expected),full+' CHECK semantics '+i);
  }
  const pp=policies.filter(x=>x.tbl===full);same(pp.length,3,full+' policies');
  let predicate=model.scopeColumns.map(x=>`${x}=nullif(current_setting('jadera.${x}',true),'')::uuid`).join(' AND ')
    +(t.actorScoped?" AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')":"");
  if(t.draftActorScoped)predicate+=" AND (draft_id IS NULL OR (actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')))";
  for(const [name,cmd] of [['scope_read','SELECT'],['scope_insert','INSERT'],['scope_update','UPDATE']]){
   const policy=pp.find(x=>x.name===name);assert(policy,full+' missing policy');same(policy.cmd,cmd,full+' policy operation');same(policy.roles,['jadera_svc'],full+' policy roles');
   const readPredicate=predicate+(t.migrationVisibilityScoped&&cmd==='SELECT'?" AND (visibility='workspace' OR visibility='private' AND owner_actor_ref=current_setting('jadera.actor_ref',true) OR current_setting('jadera.actor_kind',true)='service')":'');
   if(cmd!=='INSERT')same(norm(policy.qual),norm(readPredicate),full+' USING');
   if(cmd!=='SELECT')same(norm(policy.with_check),norm(predicate),full+' WITH CHECK');
  }
  const grant=grants.find(x=>x.tbl===full);assert(grant.sel&&grant.ins&&!grant.upd&&!grant.del&&!grant.trunc&&!grant.refs&&!grant.trig,full+' table privilege');
  const trigger=triggers.find(x=>x.tbl===full&&x.name==='protect_row');
  assert(trigger&&trigger.tgenabled==='O'&&trigger.tgtype===27&&trigger.proname==='protect_row'&&!trigger.prosecdef,full+' immutable trigger');
  same(trigger.tgargs.toString(),t.kind+'\0'+t.columns.filter(c=>c.mutable).map(c=>c.name).join(',')+'\0',full+' trigger column whitelist');
  t.indexes.forEach((cols,i)=>{const ix=indexes.find(x=>x.tbl===full&&x.name==='idx_'+t.name+'_'+i);assert(ix?.valid&&!ix.unique&&!ix.predicate,full+' index');same(ix.cols,cols,full+' index order');});
 }
 const main=indexes.find(i=>i.tbl==='proposal.sources'&&i.name==='uidx_sources_one_main');
 assert(main?.valid&&main.unique&&norm(main.predicate)===norm("purpose='main'"),'Single main partial unique');
 if(['jadera-r21-physical-model/1','jadera-r22-physical-model/1','jadera-r31-physical-model/1','jadera-r32-physical-model/1','jadera-r33-physical-model/1','jadera-r33-closeout-physical-model/1','jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1','jadera-migration-physical-model/1','jadera-data-foundation-physical-model/1'].includes(model.schema)){
  const active=indexes.find(i=>i.tbl==='execution.runs'&&i.name==='uidx_runs_active_target');
  assert(active?.valid&&active.unique&&norm(active.predicate)==='active_slot','Single active target');
  same(active.cols,['tenant_id','workspace_id','product_id','project_id','concurrency_key'],'Active target scope');
  assert(triggers.some(t=>t.tbl==='execution.attempts'&&t.name==='protect_attempt'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Attempt terminal/progress protection');
 }
 if(['jadera-r22-physical-model/1','jadera-r31-physical-model/1','jadera-r32-physical-model/1','jadera-r33-physical-model/1','jadera-r33-closeout-physical-model/1','jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1','jadera-migration-physical-model/1','jadera-data-foundation-physical-model/1'].includes(model.schema))assert(triggers.some(t=>t.tbl==='execution.provider_calls'&&t.name==='protect_provider_call'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Provider outcome terminal protection');
 if(['jadera-r31-physical-model/1','jadera-r32-physical-model/1','jadera-r33-physical-model/1','jadera-r33-closeout-physical-model/1','jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1','jadera-migration-physical-model/1','jadera-data-foundation-physical-model/1'].includes(model.schema)){
  for(const table of ['setup_drafts','setup_command_receipts'])assert(triggers.some(t=>t.tbl==='proposal.'+table&&t.name==='protect_setup'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Setup terminal protection');
  assert(triggers.some(t=>t.tbl==='proposal.source_relations'&&t.name==='protect_source_relation'&&t.tgenabled==='O'&&t.tgtype===7&&!t.prosecdef),'Source relation cycle protection');
 }
 if(['jadera-r32-physical-model/1','jadera-r33-physical-model/1','jadera-r33-closeout-physical-model/1','jadera-r34-physical-model/1','jadera-r4-identity-physical-model/1','jadera-markdown-physical-model/1','jadera-content-physical-model/1','jadera-migration-physical-model/1','jadera-data-foundation-physical-model/1'].includes(model.schema))for(const table of ['document_operations','office_sessions'])assert(triggers.some(t=>t.tbl==='document.'+table&&t.name==='protect_document_operation'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Document terminal/identity protection '+table);
 const schemaPriv=(await client.query("SELECT nspname,has_schema_privilege('jadera_svc',oid,'CREATE') AS runtime_create,EXISTS(SELECT FROM aclexplode(coalesce(nspacl,acldefault('n',nspowner))) a WHERE a.grantee=0 AND a.privilege_type IN ('CREATE','USAGE')) AS public_access FROM pg_catalog.pg_namespace WHERE nspname=ANY($1::text[])",[schemas])).rows;
 if(model.schema==='jadera-data-foundation-physical-model/1')assert(triggers.some(t=>t.tbl==='execution.artifacts'&&t.name==='bind_artifact_version'&&t.tgenabled==='O'&&t.tgtype===7&&!t.prosecdef),'Artifact version lineage binding');
 if(model.schema==='jadera-data-foundation-physical-model/1')assert(triggers.some(t=>t.tbl==='execution.artifacts'&&t.name==='verify_artifact_version'&&t.tgenabled==='O'&&t.tgtype===5&&t.tgdeferrable&&t.tginitdeferred&&!t.prosecdef),'Deferred artifact version lineage verification');
 assert(schemaPriv.every(p=>!p.runtime_create&&!p.public_access),'Schema access boundary');
 const functions=(await client.query("SELECT n.nspname,p.proname,p.prosrc,p.prosecdef,p.proconfig,EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_exec FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=ANY($1::text[])",[schemas])).rows;
 assert(functions.every(f=>!f.prosecdef&&!f.public_exec&&f.proconfig?.includes('search_path=pg_catalog')),'Function trust/search_path');
 const authority=new Set(model.ddlAuthority.map(p=>p.replace('deploy/database/ddl/',''))),functionDdl=readDdlPlan().filter(f=>authority.has(f.name));
 assert.equal(functionDdl.length,authority.size,'Every model function authority must exist');
 const expectedFunctions=[...functionDdl.map(f=>f.sql).join('\n').matchAll(/CREATE OR REPLACE FUNCTION (\w+)\.(\w+)\(\) RETURNS trigger[\s\S]*?AS \$\$([\s\S]*?)\$\$;/g)];
 assert.equal(functions.length,expectedFunctions.length,'Function inventory');
 for(const [,schema,name,body] of expectedFunctions)assert.equal(functions.find(f=>f.nspname===schema&&f.proname===name)?.prosrc.trim(),body.trim(),schema+'.'+name+' function body');
 for(const full of ['execution.leases','execution.authorizations'])assert(triggers.some(t=>t.tbl===full&&t.name==='protect_control'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Execution control trigger '+full);
 const sequences=(await client.query("SELECT n.nspname||'.'||c.relname AS name,has_sequence_privilege('jadera_svc',c.oid,'USAGE') AS usage,has_sequence_privilege('jadera_svc',c.oid,'SELECT') AS sel,has_sequence_privilege('jadera_svc',c.oid,'UPDATE') AS upd,EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('S',c.relowner))) a WHERE a.grantee=0) AS public FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1::text[]) AND c.relkind='S'",[schemas])).rows;
 assert(sequences.length>0&&sequences.every(s=>s.usage&&s.sel&&!s.upd&&!s.public),'Sequence least privilege');
 for(const [table,type] of [['proposal.projects',19],['proposal.basis_revisions',7],['proposal.compilation_versions',23]])assert(triggers.some(t=>t.tbl===table&&t.name==='protect_basis'&&t.tgenabled==='O'&&t.tgtype===type),'Basis protection trigger '+table);
 assert(triggers.some(t=>t.tbl==='document.upload_intents'&&t.name==='protect_upload'&&t.tgenabled==='O'&&t.tgtype===19&&!t.prosecdef),'Upload terminal-state/receipt protection');
 return {tables:tables.length,columns:columns.length,foreignKeys:constraints.filter(x=>x.kind==='f').length,checks:constraints.filter(x=>x.kind==='c').length,policies:policies.length,indexes:indexes.length,functions:functions.length,
  semantics:constraints.map(c=>({table:c.tbl,name:c.name,definition:c.definition})).sort((a,b)=>(a.table+a.name).localeCompare(b.table+b.name))};
}
