import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {startTestCluster,createTestDatabase,dropTestDatabase,assertTestTarget} from './pg-cluster.mjs';
import {readModel,readDdlPlan,repositoryRoot} from '../scripts/data-model.mjs';
import {inspectDatabase} from '../scripts/check-database.mjs';
import {inspectLegacyOrm,parseLegacyOrm} from '../scripts/check-legacy-orm.mjs';
import {A,B,args,scope,scoped,sqlScope,seedAll} from './database-fixtures.mjs';
import {createPostgresPersistence,createPersistenceWithPool} from '../dist/persistence/postgres.js';
import {createProjectRepository,readProject,createProject} from '../dist/persistence/projects.js';
import {errorEnvelope} from '../dist/errors.js';

const model=readModel(),ddl=readDdlPlan(),code=c=>e=>e?.code===c;
const count=sql=>Number(sql.rows[0].n);
test('R1.2 actual PostgreSQL16 data foundation acceptance', {timeout:180_000},async t=>{
 const cluster=await startTestCluster();
 const cleanup=[()=>cluster.close()];
 t.after(async()=>{for(const close of cleanup.reverse())await close();});
 const dbname='jadera_r12_test_'+randomBytes(5).toString('hex');
 const adminUrl=await createTestDatabase(cluster.adminUrl,dbname);
 const admin=new pg.Client({connectionString:adminUrl});await admin.connect();
 cleanup.push(async()=>{await admin.end();await dropTestDatabase(cluster.adminUrl,dbname);});
 // The test target is a newly-created isolated DB. No ambient DATABASE_URL is read.
 await admin.query("COMMENT ON DATABASE "+dbname+" IS 'jadera-r12-owned-synthetic-test'");
 for(const f of ddl.slice(0,-1))await admin.query(f.sql);
 await admin.query("INSERT INTO vx_provision.app_instance(workspace_id,product_code) VALUES($1,'jadera')",[A.workspaceId]);
 await admin.query(ddl.at(-1).sql);
 const pw=randomBytes(24).toString('hex');
 // Dedicated test instance/role only; password is generated locally and never logged.
 await admin.query("ALTER ROLE jadera_svc PASSWORD '"+pw+"'");
 const u=new URL(adminUrl);u.username='jadera_svc';u.password=pw;
 const serviceUrl=u.href;
 const service=new pg.Client({connectionString:serviceUrl});await service.connect();cleanup.push(()=>service.end());
 const fixture=await seedAll(service,model,A);
 const bFixture=await seedAll(service,model,B);
 const cases=[],foreignKeyProbes=[];
 const scopeProbes={crossScopeReads:0,crossScopeInserts:0,basisGuardInsertDenials:0,missingScopeReads:0,unfilteredReads:0,unfilteredUpdates:0,deniedDeletes:0};
 const run=async(id,title,fn)=>{await t.test(id+' '+title,async()=>{await fn();cases.push({id,title});});};
 await run('DB01','personal tenant without org uses every declared domain table',async()=>{
  await scoped(service,A,async()=>{for(const tb of model.tables){const full=tb.schema+'.'+tb.name;assert(count(await service.query('SELECT count(*) AS n FROM '+full))>=1,full);}});
 });
 await run('DB02','cross tenant/workspace/product cannot read or insert',async()=>{
  for(const s of [{...A,tenantId:B.tenantId},{...A,workspaceId:B.workspaceId},{...A,productId:randomUUID()}]){
   for(const table of model.tables){
    const full=table.schema+'.'+table.name,row=fixture.rows.get(full),keys=Object.keys(row);
    await scoped(service,s,async()=>assert.equal(count(await service.query('SELECT count(*) AS n FROM '+full+' WHERE id=$1',[row.id])),0,full));
    scopeProbes.crossScopeReads++;
    await assert.rejects(scoped(service,s,()=>service.query('INSERT INTO '+full+' ('+keys.join(',')+') VALUES ('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',keys.map(k=>row[k]))),error=>{
     // This BEFORE INSERT guard cannot see another scope's project. It
     // rejects before the RLS WITH CHECK; only this exact case permits 23514.
     if(full==='proposal.basis_revisions'&&error.code==='23514'){scopeProbes.basisGuardInsertDenials++;return true;}
     return error.code==='42501';
    },full);
    scopeProbes.crossScopeInserts++;
   }
  }
  assert.equal(scopeProbes.crossScopeReads,model.tables.length*3);assert.equal(scopeProbes.crossScopeInserts,model.tables.length*3);
 });
 await run('DB03','missing/malformed scope has no fallback and fake scopes reject',async()=>{
  for(const table of model.tables){assert.equal(count(await service.query('SELECT count(*) AS n FROM '+table.schema+'.'+table.name)),0);scopeProbes.missingScopeReads++;}
  await service.query('BEGIN');await service.query("SELECT set_config('jadera.tenant_id','invalid',true)");await assert.rejects(service.query('SELECT * FROM proposal.projects'),code('22P02'));await service.query('ROLLBACK');
  const p=createPostgresPersistence({connectionString:serviceUrl,max:1});try{await assert.rejects(p.transaction({...await scope()},'project.read',async()=>{}),code('SCOPE_INVALID'));}finally{await p.close();}
 });
 await run('DB04','queries without WHERE remain scoped and historical rows cannot change',async()=>{
  await scoped(service,A,async()=>{
   for(const table of model.tables){
    const full=table.schema+'.'+table.name,rows=(await service.query('SELECT tenant_id,workspace_id,product_id FROM '+full)).rows;
    assert(rows.length>0,full);assert(rows.every(r=>r.tenant_id===A.tenantId&&r.workspace_id===A.workspaceId&&r.product_id===A.productId),full);
    scopeProbes.unfilteredReads++;
    if(table.kind==='P'){
     const updated=await service.query('UPDATE '+full+' SET revision=revision+1 RETURNING tenant_id,workspace_id,product_id');
     assert(updated.rowCount>0,full);assert(updated.rows.every(r=>r.tenant_id===A.tenantId&&r.workspace_id===A.workspaceId&&r.product_id===A.productId),full);
     scopeProbes.unfilteredUpdates++;
    }
   }
  });
  for(const table of model.tables){await assert.rejects(scoped(service,A,()=>service.query('DELETE FROM '+table.schema+'.'+table.name)),code('42501'));scopeProbes.deniedDeletes++;}
 });
 await run('DB05','composite FKs reject cross scope/project/parent links',async()=>{
  const another=await scoped(service,A,()=>service.query("INSERT INTO proposal.projects(tenant_id,workspace_id,product_id,name,status) VALUES($1,$2,$3,'other project','draft') RETURNING id",args(A)));
  const r=fixture.rows.get('proposal.source_versions');
  for(const source of [bFixture.ids.get('proposal.sources'),fixture.ids.get('proposal.sources')]){
   const project=source===fixture.ids.get('proposal.sources')?another.rows[0].id:fixture.project;
   await assert.rejects(scoped(service,A,()=>service.query('INSERT INTO proposal.source_versions(tenant_id,workspace_id,product_id,project_id,source_id,file_version_id,revision_no,sha256) VALUES($1,$2,$3,$4,$5,$6,90,$7)',[...args(A),project,source,r.file_version_id,'b'.repeat(64)])),code('23503'));
  }
 });
 await run('DB06','deferred current-head FKs retain same entity identity',async()=>{
  await scoped(service,A,()=>service.query('UPDATE proposal.requirements SET current_revision_id=$1,revision=revision+1 WHERE id=$2',[fixture.ids.get('proposal.requirement_revisions'),fixture.ids.get('proposal.requirements')]));
  await assert.rejects(scoped(service,A,()=>service.query('UPDATE proposal.chapters SET current_revision_id=$1,revision=revision+1 WHERE id=$2',[randomUUID(),fixture.ids.get('proposal.chapters')])),code('23503'));
 });
 await run('DB07','runtime cannot update anchors or acquire owner/DDL privileges',async()=>{
  for(const column of ['id','tenant_id','workspace_id','product_id','created_at','project_no'])await assert.rejects(scoped(service,A,()=>service.query('UPDATE proposal.projects SET '+column+'='+column+',revision=revision+1')),code('42501'));
  await assert.rejects(service.query('SET ROLE jadera_domain_owner'),code('42501'));
  await assert.rejects(service.query('CREATE TABLE proposal.unapproved(id int)'),code('42501'));
 });
 await run('DB08','all history/link records and source bytes are immutable',async()=>{
  for(const tb of model.tables.filter(x=>x.kind!=='P')){
   await assert.rejects(scoped(service,A,()=>service.query('UPDATE '+tb.schema+'.'+tb.name+' SET id=id')),code('42501'));
   await assert.rejects(scoped(service,A,()=>service.query('DELETE FROM '+tb.schema+'.'+tb.name)),code('42501'));
  }
  await assert.rejects(service.query('TRUNCATE proposal.source_versions'),code('42501'));
 });
 await run('DB09','requirement confirmation locks project main and cannot undo it',async()=>{
  await scoped(service,A,()=>service.query("UPDATE proposal.compilation_versions SET status='requirements_confirmed',revision=revision+1 WHERE id=$1",[fixture.version]));
  await assert.rejects(scoped(service,A,()=>service.query('UPDATE proposal.projects SET basis_locked_at=NULL,revision=revision+1 WHERE id=$1',[fixture.project])),code('23514'));
  await assert.rejects(scoped(service,A,()=>service.query('UPDATE proposal.projects SET current_main_source_version_id=NULL,revision=revision+1 WHERE id=$1',[fixture.project])),code('23514'));
  await assert.rejects(scoped(service,A,()=>service.query("INSERT INTO proposal.sources(tenant_id,workspace_id,product_id,project_id,purpose,status) VALUES($1,$2,$3,$4,'main','active')",[...args(A),fixture.project])),code('23505'));
 });
 await run('DB10','attachment upload and adoption are distinct persisted facts',async()=>{
  await scoped(service,A,async()=>{
   const before=count(await service.query('SELECT count(*) AS n FROM proposal.basis_entries'));
   await service.query("INSERT INTO proposal.sources(tenant_id,workspace_id,product_id,project_id,purpose,status) VALUES($1,$2,$3,$4,'attachment','active')",[...args(A),fixture.project]);
   assert.equal(count(await service.query('SELECT count(*) AS n FROM proposal.basis_entries')),before);
  });
 });
 const persistence=createPostgresPersistence({connectionString:serviceUrl,max:1}),repository=createProjectRepository(persistence),sa=await scope();cleanup.push(()=>persistence.close());
 const project=await repository.create(sa,'repository project');
 await run('DB11R','release acceptance reads under FORCE RLS and PostgreSQL rejects writes',async()=>{
  const states=[];
  const fenced=createPostgresPersistence({connectionString:serviceUrl,readOnly:true,observeFailure:state=>states.push(state)});
  try{
   const repo=createProjectRepository(fenced);
   assert(await repo.read(sa,project.id));
   assert.equal(await repo.read(await scope(B),project.id),undefined);
   await assert.rejects(repo.create(sa,'blocked during release'),code('PERSISTENCE_FAILED'));
   assert.deepEqual(states,['25006']);
   assert(await repo.read(sa,project.id));
  }finally{await fenced.close();}
 });
 await run('DB11','concurrent expectedRevision allows one update',async()=>{
  const p2=createPostgresPersistence({connectionString:serviceUrl,max:1});try{
   const r2=createProjectRepository(p2);
   const result=await Promise.allSettled([repository.rename(sa,{id:project.id,name:'first',expectedRevision:'0',idempotencyKey:'rename-first'}),r2.rename(sa,{id:project.id,name:'second',expectedRevision:'0',idempotencyKey:'rename-second'})]);
   assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.equal(result.find(x=>x.status==='rejected').reason.code,'REVISION_CONFLICT');
  }finally{await p2.close();}
 });
 await run('DB12','lost-response replay returns same receipt and changed payload conflicts',async()=>{
  const p=await repository.create(sa,'idempotent');const cmd={id:p.id,name:'once',expectedRevision:'0',idempotencyKey:'same-command'};
  const once=await repository.rename(sa,cmd),twice=await repository.rename(sa,cmd);assert.deepEqual(once,twice);
  await assert.rejects(repository.rename(sa,{...cmd,name:'different'}),code('REVISION_CONFLICT'));
  await scoped(service,A,async()=>assert.equal(count(await service.query("SELECT count(*) AS n FROM execution.command_receipts WHERE idempotency_key='same-command'")),1));
 });
 await run('DB13','single connection reuses A/B/no-scope after rollback and expiry',async()=>{
  const pool=new pg.Pool({connectionString:serviceUrl,max:1});const p=createPersistenceWithPool(pool,1000);
  try{
   const sb=await scope(B);assert.equal((await createProjectRepository(p).read(sb,fixture.project)),undefined);
   assert(await createProjectRepository(p).read(sa,fixture.project));
   await assert.rejects(p.transaction(sa,'project.read',async()=>{throw Error('synthetic-abort');}),code('PERSISTENCE_FAILED'));
   const c=await pool.connect();try{assert.equal(count(await c.query('SELECT count(*) AS n FROM proposal.projects')),0);await c.query('BEGIN');await sqlScope(c,A);await assert.rejects(c.query('SELECT 1/0'),code('22012'));await c.query('ROLLBACK');assert.equal(count(await c.query('SELECT count(*) AS n FROM proposal.projects')),0);}finally{c.release();}
   assert(await createProjectRepository(p).read(sa,fixture.project));
  }finally{await p.close();}
 });
 await run('DB14','expired transaction handles and failed rollback never reuse unsafe client',async()=>{
  let leaked;
  await persistence.transaction(sa,'project.read',async tx=>{leaked=tx;assert(await readProject(tx,project.id));});
  await assert.rejects(readProject(leaked,project.id),code('TRANSACTION_INVALID'));
  await assert.rejects(persistence.transaction(sa,'project.read',()=>persistence.transaction(sa,'project.read',async()=>{})),code('TRANSACTION_INVALID'));
  const releases=[];
  const client={on(){},removeListener(){},async query(sql){if(sql.startsWith('SELECT current_user'))return {rows:[{name:'jadera_svc',rolsuper:false,rolbypassrls:false}]};if(sql==='ROLLBACK')throw Error('synthetic broken connection');return {rows:[]};},release(broken){releases.push(broken);}};
  const p=createPersistenceWithPool({async connect(){return client;},async end(){}},1000);
  await assert.rejects(p.transaction(sa,'project.read',async()=>{throw Error('abort');}),code('PERSISTENCE_FAILED'));assert.deepEqual(releases,[true]);
  const realPool=new pg.Pool({connectionString:serviceUrl,max:1});
  const real=createPersistenceWithPool(realPool,1000);
  try{
   const held=await realPool.connect(),pid=(await held.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;held.release();
   await assert.rejects(real.transaction(sa,'project.read',async tx=>{
    assert(await readProject(tx,project.id));
    const lost=new Promise(resolve=>held.once('error',resolve));
    await admin.query('SELECT pg_terminate_backend($1)',[pid]);await lost;
   }),code('PERSISTENCE_FAILED'));
   assert(await createProjectRepository(real).read(sa,project.id));
  }finally{await real.close();}
 });
 await run('DB15','row_security off errors rather than bypasses FORCE policy',async()=>{
  await service.query('BEGIN');await sqlScope(service,A);await service.query('SET LOCAL row_security=off');await assert.rejects(service.query('SELECT * FROM proposal.projects'),code('42501'));await service.query('ROLLBACK');
  const check=await inspectDatabase(admin,model);assert.equal(check.tables,model.tables.length);assert.equal(check.policies,model.tables.length*3);
  const legacy=await inspectLegacyOrm(admin);assert.equal(legacy.legacyOrmModels,11);
 });
 await run('DB16','invalid FK/check/unique values roll back and public errors are safe',async()=>{
  for(const table of model.tables){
   const full=table.schema+'.'+table.name;
   for(const [foreignKeyIndex,fk] of table.foreignKeys.entries()){
    // Isolate the actual installed FK definition from unrelated uniqueness,
    // triggers and overlapping FKs. Runtime/RLS interaction is tested above.
    // Copy source NOT NULL/CHECK/default semantics, but no indexes or data.
    const foreignKeyName='fk_'+table.name+'_'+foreignKeyIndex;
    const installed=(await admin.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=$1::regclass AND conname=$2",[full,foreignKeyName])).rows[0];
    assert(installed,full+' '+foreignKeyName);
    const row={...fixture.rows.get(full)},target=fixture.rows.get(fk.target);
    const keys=Object.keys(row),leaf=fk.columns.at(-1);
    // Include optional references omitted by defaults, keeping the positive
    // fixture valid before constructing a fully non-null invalid FK tuple.
    for(const column of fk.columns)if(!keys.includes(column)){keys.push(column);row[column]=null;}
    await admin.query('BEGIN');
    try{
     await admin.query('CREATE SCHEMA r12_probe');
     await admin.query('CREATE TABLE r12_probe.foreign_key_probe (LIKE '+full+' INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING IDENTITY INCLUDING CONSTRAINTS)');
     await admin.query('ALTER TABLE r12_probe.foreign_key_probe ADD CONSTRAINT probe_fk '+installed.definition);
     await admin.query('SET CONSTRAINTS ALL IMMEDIATE');
     const insert='INSERT INTO r12_probe.foreign_key_probe ('+keys.join(',')+') VALUES ('+keys.map((_,i)=>'$'+(i+1)).join(',')+')';
     await admin.query(insert,keys.map(k=>row[k])); // Valid/absent reference first.
     await admin.query('DELETE FROM r12_probe.foreign_key_probe');
     fk.columns.forEach((column,i)=>{row[column]=target[fk.targetColumns[i]]??row[column]??randomUUID();});
     row[leaf]=leaf==='manifest_hash'?'f'.repeat(64):randomUUID();
     if(full==='document.asset_bindings'&&leaf==='draft_id'){row.project_id=null;row.compilation_version_id=null;}
     if(full==='execution.artifacts'&&leaf==='file_version_id')row.inline_result=null;
     if(full==='proposal.writing_evidence'&&leaf==='fact_id')row.source_unit_id=null;
     if(full==='proposal.requirement_relations'&&leaf==='prior_relation_id')row.event_kind='unlink';
     if(full==='proposal.outline_lineage'&&leaf==='to_node_id')row.to_outline_id=randomUUID();
     if(full==='execution.manifest_entries'&&leaf!=='project_id'&&leaf!=='input_manifest_id'){
      for(const n of ['source_version_id','requirement_revision_id','outline_revision_id','chapter_revision_id','asset_version_id','external_resource_ref'])if(n!==leaf)row[n]=null;
      row.entry_kind={source_version_id:'source',requirement_revision_id:'requirement',outline_revision_id:'outline',chapter_revision_id:'chapter',asset_version_id:'asset'}[leaf];
     }
     await assert.rejects(admin.query(insert,keys.map(k=>row[k])),e=>e.code==='23503'&&e.constraint==='probe_fk',full+' '+fk.columns.join(','));
    }finally{await admin.query('ROLLBACK');}
    foreignKeyProbes.push({table:full,constraint:foreignKeyName});
   }
  }
  assert.equal(foreignKeyProbes.length,model.tables.reduce((sum,t)=>sum+t.foreignKeys.length,0));
  await assert.rejects(scoped(service,A,()=>service.query("INSERT INTO proposal.projects(tenant_id,workspace_id,product_id,name,status) VALUES($1,$2,$3,'invalid','invalid')",args(A))),code('23514'));
  const e=await persistence.transaction(sa,'project.write',async()=>{throw Object.assign(Error('secret SQL parameter'),{code:'23503',detail:'private table value'});}).catch(e=>e);
  assert.equal(e.code,'CONTRACT_INVALID');assert(!JSON.stringify(errorEnvelope(e,'test-request')).includes('private table'));
 });
 await run('DB17','lease uniqueness and fence records persist without starting a scheduler',async()=>{
  await scoped(service,A,async()=>{const row=(await service.query('SELECT fence::text FROM execution.leases WHERE step_id=$1',[fixture.ids.get('execution.steps')])).rows[0];assert.equal(row.fence,'1');});
  await assert.rejects(scoped(service,A,()=>service.query('INSERT INTO execution.leases(tenant_id,workspace_id,product_id,project_id,run_id,step_id,owner_ref,fence,lease_until,heartbeat_at) SELECT tenant_id,workspace_id,product_id,project_id,run_id,step_id,owner_ref,fence,lease_until,heartbeat_at FROM execution.leases WHERE id=$1',[fixture.ids.get('execution.leases')])),code('23505'));
  await scoped(service,A,()=>service.query("UPDATE execution.leases SET owner_ref='next-worker',fence=fence+1,revision=revision+1 WHERE id=$1",[fixture.ids.get('execution.leases')]));
  await assert.rejects(scoped(service,A,()=>service.query('UPDATE execution.leases SET fence=fence-1,revision=revision+1 WHERE id=$1',[fixture.ids.get('execution.leases')])),code('23514'));
  await scoped(service,A,()=>service.query('UPDATE execution.authorizations SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=$1',[fixture.ids.get('execution.authorizations')]));
  await assert.rejects(scoped(service,A,()=>service.query('UPDATE execution.authorizations SET revoked_at=NULL,revision=revision+1 WHERE id=$1',[fixture.ids.get('execution.authorizations')])),code('23514'));
 });
 await run('DB18','event/outbox and business changes roll back atomically',async()=>{
  await assert.rejects(scoped(service,A,async()=>{await service.query('UPDATE proposal.projects SET name=$1,revision=revision+1 WHERE id=$2',['must rollback',project.id]);await service.query('INSERT INTO execution.execution_events SELECT * FROM execution.execution_events WHERE id=$1',[fixture.ids.get('execution.execution_events')]);}),code('23505'));
  assert.notEqual((await repository.read(sa,project.id)).name,'must rollback');
 });
 await run('DB19','BIGINT above 2^53 is exact through driver and command repository',async()=>{
  const p=await repository.create(sa,'large revision');await admin.query('ALTER TABLE proposal.projects DISABLE TRIGGER protect_row');
  try{await admin.query('UPDATE proposal.projects SET revision=9007199254740993 WHERE id=$1',[p.id]);}finally{await admin.query('ALTER TABLE proposal.projects ENABLE TRIGGER protect_row');}
  const read=await repository.read(sa,p.id);assert.equal(read.revision,'9007199254740993');
  const updated=await repository.rename(sa,{id:p.id,name:'exact',expectedRevision:read.revision,idempotencyKey:'big-revision'});assert.equal(updated.revision,'9007199254740994');
 });
 await run('DB20','JSON schema/size and typed manifest references reject malformed data',async()=>{
  for(const payload of [[],{text:'x'.repeat(66_000)}])await assert.rejects(scoped(service,A,()=>service.query('INSERT INTO execution.input_manifests(tenant_id,workspace_id,product_id,project_id,fingerprint,configuration) VALUES($1,$2,$3,$4,$5,$6)',[...args(A),fixture.project,'a'.repeat(64),JSON.stringify(payload)])),code('23514'));
  await assert.rejects(scoped(service,A,()=>service.query("INSERT INTO execution.manifest_entries(tenant_id,workspace_id,product_id,project_id,input_manifest_id,entry_kind,content_hash) VALUES($1,$2,$3,$4,$5,'source',$6)",[...args(A),fixture.project,fixture.ids.get('execution.input_manifests'),'a'.repeat(64)])),code('23514'));
 });
 let reference;
 await run('DB21','fresh install and old-contract upgrade give equal catalogs',async()=>{
  // Roles are cluster-wide. A clean-install comparison owns a separate cluster,
  // so historical role creation cannot collide with an already migrated role.
  const freshCluster=await startTestCluster(),name='jadera_r12_test_fresh_'+randomBytes(4).toString('hex'),url=await createTestDatabase(freshCluster.adminUrl,name),c=new pg.Client({connectionString:url});await c.connect();
  try{for(const f of ddl)await c.query(f.sql);reference=await inspectDatabase(c,model);const actual=await inspectDatabase(admin,model);assert.deepEqual(actual.semantics,reference.semantics);assert.equal(count(await admin.query('SELECT count(*) AS n FROM vx_provision.app_instance')),1);}finally{await c.end();await dropTestDatabase(freshCluster.adminUrl,name);await freshCluster.close();}
 });
 await run('DB22','replay preserves data and malformed ordered DDL cannot succeed',async()=>{
  await admin.query(ddl.at(-1).sql);assert.equal(count(await admin.query('SELECT count(*) AS n FROM proposal.projects WHERE id=$1',[fixture.project])),1);
  const after=await inspectDatabase(admin,model);assert.deepEqual(after.semantics,reference.semantics);
 });
 await run('DB23','missing/invalid targets and required SQL inputs fail closed',async()=>{
  for(const url of [undefined,'postgresql://u:p@prod.invalid:5432/jadera_r12_test_a','postgresql://u:p@127.0.0.1:5432/vxturebiz_jadera_prod','postgresql://u:p@127.0.0.1:5432/platform','postgresql://u:p@127.0.0.1:5432/jadera_r12_test_a?options=x'])assert.throws(()=>assertTestTarget(url));
  assert.throws(()=>readDdlPlan(path.join(repositoryRoot,'agent-server')));
  assert.throws(()=>parseLegacyOrm('model X {\n id Unsupported @id\n @@schema("x")\n @@map("xs")\n}\n'));
 });
 const mutation=async(sql)=>{await admin.query('BEGIN');try{await admin.query(sql);await assert.rejects(inspectDatabase(admin,model));}finally{await admin.query('ROLLBACK');}};
 await run('DB24','catalog guard rejects column null/type/default/identity drift',async()=>{
  for(const sql of ["ALTER TABLE proposal.projects ALTER COLUMN name DROP NOT NULL","ALTER TABLE proposal.projects ALTER COLUMN status TYPE varchar(64)","ALTER TABLE proposal.projects ALTER COLUMN revision SET DEFAULT 99","ALTER TABLE proposal.projects ALTER COLUMN project_no DROP IDENTITY"])await mutation(sql);
  for(const sql of ["ALTER TABLE local_authz.member ALTER COLUMN display_name SET NOT NULL","ALTER TABLE local_authz.role ALTER COLUMN name TYPE varchar(512)","ALTER TABLE vx_provision.provision_seq ALTER COLUMN last_seq SET DEFAULT 100","DROP INDEX bidproposal_game.idx_run_ws_sub_started"]){
   await admin.query('BEGIN');try{await admin.query(sql);await assert.rejects(inspectLegacyOrm(admin));}finally{await admin.query('ROLLBACK');}
  }
 });
 await run('DB25','catalog guard rejects FK/CHECK/index semantics drift',async()=>{
  for(const sql of ['ALTER TABLE proposal.source_versions DROP CONSTRAINT fk_source_versions_0','DROP INDEX proposal.uidx_sources_one_main',"ALTER TABLE proposal.projects DROP CONSTRAINT chk_projects_1",'DROP INDEX execution.idx_attempts_0','ALTER TABLE execution.artifacts DISABLE TRIGGER bind_artifact_version','DROP TRIGGER verify_artifact_version ON execution.artifacts'])await mutation(sql);
 });
 await run('DB26','catalog guard rejects policy/role/table/column/function privilege expansion',async()=>{
  for(const sql of ['ALTER TABLE proposal.projects NO FORCE ROW LEVEL SECURITY','ALTER TABLE proposal.projects DISABLE ROW LEVEL SECURITY','GRANT UPDATE ON proposal.projects TO jadera_svc','GRANT UPDATE (id) ON proposal.projects TO jadera_svc','GRANT EXECUTE ON FUNCTION execution.protect_row() TO PUBLIC','ALTER ROLE jadera_svc BYPASSRLS','DROP POLICY scope_read ON proposal.projects',"CREATE OR REPLACE FUNCTION execution.protect_row() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$ BEGIN RETURN NEW; END $$;",'GRANT UPDATE ON SEQUENCE proposal.projects_project_no_seq TO jadera_svc'])await mutation(sql);
 });
 await run('DB27','adapter rejects implicit environment/admin authority; default idle remains separate',async()=>{
  assert.throws(()=>createPostgresPersistence({connectionString:'postgresql://localhost/database'}),code('CONTRACT_INVALID'));
  const p=createPostgresPersistence({connectionString:adminUrl,max:1});try{await assert.rejects(p.transaction(sa,'project.read',async()=>{}),code('FORBIDDEN'));}finally{await p.close();}
 });
 await run('DB28','required DB checks have no skip and malformed DDL rolls back',async()=>{
  await assert.rejects(admin.query('BEGIN; CREATE TABLE proposal.bad_half(id int); SELECT missing_column; COMMIT;'));
  await admin.query('ROLLBACK');assert.equal((await admin.query("SELECT to_regclass('proposal.bad_half') AS name")).rows[0].name,null);
 });
 await run('DB29','driver errors and credentials never cross public envelope',async()=>{
  const bad=new URL(serviceUrl);bad.port='1';const p=createPostgresPersistence({connectionString:bad.href,max:1});
  try{const err=await p.transaction(sa,'project.read',async()=>{}).catch(x=>x);assert.equal(err.code,'PERSISTENCE_FAILED');const publicText=JSON.stringify(errorEnvelope(err,'r12-safe'));assert(!publicText.includes(pw)&&!publicText.includes('postgresql:'));}finally{await p.close();}
 });
 await run('DB30','final scoped data and full catalog remain valid after faults',async()=>{
  const check=await inspectDatabase(admin,model);assert.equal(check.columns,model.tables.reduce((sum,t)=>sum+t.columns.length,0));assert.equal(check.foreignKeys,model.tables.reduce((sum,t)=>sum+t.foreignKeys.length,0));
  const legacy=await inspectLegacyOrm(admin);
  assert(await repository.read(sa,fixture.project));assert.equal(await repository.read(await scope(B),fixture.project),undefined);
  const {semantics,...summary}=check;
  assert.equal(cases.length,30,'Earlier database cases must have passed before evidence is complete');
  const output={schema:'jadera-r12-database-acceptance/1',date:new Date().toISOString(),environment:cluster.binaryVersion??'external dedicated PG16',ownedCluster:cluster.ownedCluster,...summary,...legacy,scopeProbes,foreignKeyIsolationProbes:{count:foreignKeyProbes.length,method:'Each installed catalog FK is tested alone in a rolled-back probe schema with a valid/absent control then a fully non-null invalid tuple; service-role RLS and combined-constraint checks are separate cases.',constraints:foreignKeyProbes},cases:[...cases,{id:'DB30',title:'final catalog'}],paidCalls:0,productionOperations:0};
  const dir=path.join(repositoryRoot,'out/r12-evidence');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'database-results.json'),JSON.stringify(output,null,2)+'\n');
 });
});
