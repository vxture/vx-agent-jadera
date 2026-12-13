import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const model=JSON.parse(fs.readFileSync(path.join(root,'docs/30-design/assets/content-physical-model-2026-12-10.json'),'utf8'));
model.schema='jadera-migration-physical-model/1';model.date='2026-12-13';model.status='owner-approved plan560 canonical migration';model.extends='content-physical-model-2026-12-10.json';
model.ddlAuthority.push('deploy/database/ddl/incr/0016_jadera_canonical_migration.sql');
const scope=model.scopeColumns,sql=['-- Plan560 canonical migration. Explicit isolated db-init only.','BEGIN;'];
const col=(name,type='text',nullable=false,def=null,mutable=false)=>({name,type,nullable,default:def,mutable});
const base=kind=>structuredClone(model.tables.find(t=>t.name=== (kind==='P'?'projects':'source_units')).columns.slice(0,kind==='P'?8:6));
const table=(name,kind,columns)=>{const t={schema:'proposal',name,kind,columns:[...base(kind),...columns],unique:[...[]],foreignKeys:[],checks:[],indexes:[scope],policies:['scope_read','scope_insert','scope_update'],owner:'jadera_domain_owner',serviceRole:'jadera_svc'};model.tables.push(t);return t;};
const batches=table('migration_batches','P',[
 col('source_fingerprint','character varying(64)'),col('export_hash','character varying(64)'),col('mapping_hash','character varying(64)'),col('importer_version','character varying(64)'),col('source_namespace','character varying(64)'),col('status','character varying(32)',false,"'prepared'::character varying",true),col('actor_kind','character varying(32)',false,"'service'::character varying"),col('actor_ref','character varying(200)'),col('source_record_count','integer'),col('archive_file_version_id','uuid'),
]);
const items=table('migration_items','H',[
 col('visibility','character varying(32)',false,"'workspace'::character varying"),col('owner_actor_ref','character varying(200)',true),col('batch_id','uuid'),col('container_key','character varying(500)'),col('source_key','character varying(1000)'),col('source_hash','character varying(64)'),col('category','character varying(32)'),col('disposition','character varying(32)'),col('reason_code','character varying(100)'),col('title','character varying(500)'),col('source_time','timestamp with time zone',true),col('project_id','uuid',true),col('compilation_version_id','uuid',true),col('file_version_id','uuid',true),col('body_text','text',true),col('safe_metadata','jsonb',false,"'{}'::jsonb"),
]);
items.migrationVisibilityScoped=true;
batches.unique=[scope.concat('id'),scope.concat('source_fingerprint')];items.unique=[scope.concat('id'),scope.concat('batch_id','container_key','source_key')];
const fk=(t,columns,target,targetColumns)=>t.foreignKeys.push({columns:scope.concat(columns),target,targetColumns:scope.concat(targetColumns),onDelete:'NO ACTION',deferrable:true});
fk(batches,['archive_file_version_id'],'document.file_versions',['id']);fk(items,['batch_id'],'proposal.migration_batches',['id']);fk(items,['project_id'],'proposal.projects',['id']);fk(items,['project_id','compilation_version_id'],'proposal.compilation_versions',['project_id','id']);fk(items,['file_version_id'],'document.file_versions',['id']);
batches.checks=[{expression:'revision >= 0'},{expression:"status IN ('prepared','completed')"},{expression:"actor_kind IN ('user','service')"},{expression:'source_record_count >= 0'}];
items.checks=[{expression:"visibility IN ('workspace','private','operator')"},{expression:"category IN ('project','library','document','file','task','audit','journal','other')"},{expression:"disposition IN ('canonical','historical','quarantined','redacted')"},{expression:"jsonb_typeof(safe_metadata) = 'object' AND octet_length(safe_metadata::text) <= 8192"},{expression:'body_text IS NULL OR octet_length(body_text) <= 262144'}];
for(const t of [batches,items])for(const c of t.columns.filter(c=>c.name.endsWith('_hash')||c.name==='source_fingerprint'||c.name==='source_namespace'))t.checks.push({expression:c.name+" ~ '^[0-9a-f]{64}$'"});
items.indexes.push(scope.concat('container_key','category','created_at'),scope.concat('project_id','category','created_at'));
for(const t of [batches,items]){
 const full=t.schema+'.'+t.name;
 sql.push('CREATE TABLE IF NOT EXISTS '+full+'('+t.columns.map(c=>c.name+' '+c.type+(c.nullable?'':' NOT NULL')+(c.default===null?'':' DEFAULT '+c.default)).join(',')+',CONSTRAINT pk_'+t.name+' PRIMARY KEY(id));');
 const constraint=(name,body)=>sql.push("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='"+full+"'::regclass AND conname='"+name+"') THEN ALTER TABLE "+full+' ADD CONSTRAINT '+name+' '+body+'; END IF; END $$;');
 t.unique.forEach((u,i)=>constraint('uidx_'+t.name+'_'+i,'UNIQUE('+u.join(',')+')'));
 t.foreignKeys.forEach((f,i)=>constraint('fk_'+t.name+'_'+i,'FOREIGN KEY('+f.columns.join(',')+') REFERENCES '+f.target+'('+f.targetColumns.join(',')+') DEFERRABLE INITIALLY DEFERRED'));
 t.checks.forEach((c,i)=>constraint('chk_'+t.name+'_'+i,'CHECK('+c.expression+')'));
 sql.push('ALTER TABLE '+full+' OWNER TO jadera_domain_owner;');
 t.indexes.forEach((columns,i)=>sql.push('CREATE INDEX IF NOT EXISTS idx_'+t.name+'_'+i+' ON '+full+'('+columns.join(',')+');'));
 const predicate=scope.map(c=>c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid").join(' AND ');
 for(const [name,operation,expression]of [['scope_read','SELECT','USING('+predicate+(t===items?" AND (visibility='workspace' OR visibility='private' AND owner_actor_ref=current_setting('jadera.actor_ref',true) OR current_setting('jadera.actor_kind',true)='service')":'')+')'],['scope_insert','INSERT','WITH CHECK('+predicate+')'],['scope_update','UPDATE','USING('+predicate+') WITH CHECK('+predicate+')']])sql.push('DROP POLICY IF EXISTS '+name+' ON '+full+';','CREATE POLICY '+name+' ON '+full+' FOR '+operation+' TO jadera_svc '+expression+';');
 sql.push('ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,jadera_svc;','GRANT SELECT,INSERT ON '+full+' TO jadera_svc;');
 const mutable=t.columns.filter(c=>c.mutable).map(c=>c.name).join(',');if(mutable)sql.push('GRANT UPDATE('+mutable+') ON '+full+' TO jadera_svc;');
 sql.push('DROP TRIGGER IF EXISTS protect_row ON '+full+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+full+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('"+t.kind+"','"+mutable+"');");
}
sql.push('COMMIT;');
for(const [name,text] of [['docs/30-design/assets/migration-physical-model-2026-12-13.json',JSON.stringify(model,null,2)+'\n'],['deploy/database/ddl/incr/0016_jadera_canonical_migration.sql',sql.join('\n\n')+'\n']]){const full=path.join(root,name);if(process.argv.includes('--write'))fs.writeFileSync(full,text);else assert.equal(fs.readFileSync(full,'utf8'),text,'Migration model drift');}
console.log(JSON.stringify({tables:model.tables.length,columns:model.tables.reduce((n,t)=>n+t.columns.length,0)}));
