"""Owner-approved R3.2 document bindings and recoverable editor operations."""
from pathlib import Path
import copy,json,sys
R=Path(__file__).resolve().parents[2]
m=copy.deepcopy(json.loads((R/'docs/30-design/assets/r31-physical-model-2026-12-08.json').read_text()))
m.update(schema='jadera-r32-physical-model/1',date='2026-12-08',status='owner-approved R3.2 file workspace')
m['extends']='r31-physical-model-2026-12-08.json'
m['ddlAuthority'].append('deploy/database/ddl/incr/0009_jadera_document_workspace.sql')
s=m['scopeColumns'];tabs={t['schema']+'.'+t['name']:t for t in m['tables']};sql=['-- R3.2 additive document workspace; never auto-run in application startup.','BEGIN;']
def col(n,t='text',nullable=False,default=None,mutable=False):return dict(name=n,type=t,nullable=nullable,default=default,mutable=mutable)
def con(t,name,value):sql.append("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='document."+t+"'::regclass AND conname='"+name+"') THEN ALTER TABLE document."+t+' ADD CONSTRAINT '+name+' '+value+'; END IF; END $$;')
def addcol(name,c):
 tabs['document.'+name]['columns'].append(c);sql.append('ALTER TABLE document.'+name+' ADD COLUMN IF NOT EXISTS '+c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] else '')+';')
def check(name,expr):
 t=tabs['document.'+name];t['checks'].append({'expression':expr});con(name,'chk_'+name+'_'+str(len(t['checks'])-1),'CHECK('+expr+')')
def unique(name,cols):
 t=tabs['document.'+name];t['unique'].append(cols);con(name,'uidx_'+name+'_'+str(len(t['unique'])-1),'UNIQUE('+','.join(cols)+')')
def fk(name,cols,target,refs):
 t=tabs['document.'+name];t['foreignKeys'].append(dict(columns=cols,target=target,targetColumns=refs,onDelete='NO ACTION',deferrable=True));con(name,'fk_'+name+'_'+str(len(t['foreignKeys'])-1),'FOREIGN KEY('+','.join(cols)+') REFERENCES '+target+'('+','.join(refs)+') DEFERRABLE INITIALLY DEFERRED')
def create(name,cols,actor=False,draft=False):
 base=copy.deepcopy(tabs['proposal.projects']['columns'][:8]);t=dict(schema='document',name=name,kind='P',columns=base+cols,unique=[s+['id']],foreignKeys=[],checks=[],indexes=[s],policies=['scope_read','scope_insert','scope_update'],owner=m['ownerRole'],serviceRole=m['runtimeRole'])
 if actor:t['actorScoped']=True
 if draft:t['draftActorScoped']=True
 tabs['document.'+name]=t;m['tables'].append(t)
 definition=[c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] else '') for c in t['columns']]
 definition+=['CONSTRAINT pk_'+name+' PRIMARY KEY(id)','CONSTRAINT uidx_'+name+'_0 UNIQUE('+','.join(s+['id'])+')']
 sql.append('CREATE TABLE IF NOT EXISTS document.'+name+'('+','.join(definition)+');')
actor=[col('actor_kind','character varying(32)',default="'user'::character varying"),col('actor_ref','character varying(200)',default="nullif(current_setting('jadera.actor_ref',true),'')")]
create('asset_bindings',[col('asset_id','uuid'),col('initial_file_version_id','uuid'),col('context_hash','character varying(64)',mutable=True),col('project_id','uuid',True,mutable=True),col('compilation_version_id','uuid',True,mutable=True),col('draft_id','uuid',True,mutable=True),col('edit_owner_session_id','uuid',True,mutable=True),col('edit_lease_expires_at','timestamp with time zone',True,mutable=True),col('edit_fence','bigint',default='0',mutable=True)]+copy.deepcopy(actor),draft=True)
create('document_operations',[col('binding_id','uuid'),col('office_session_id','uuid',True),col('kind','character varying(32)'),col('idempotency_key','character varying(200)'),col('request_hash','character varying(64)'),col('base_file_version_id','uuid'),col('expected_revision','bigint',default='0'),col('candidate_file_version_id','uuid',True,mutable=True),col('asset_version_id','uuid',True,mutable=True),col('run_id','uuid',True,mutable=True),col('status','character varying(32)',default="'queued'::character varying",mutable=True),col('error_code','character varying(64)',True,mutable=True)]+copy.deepcopy(actor),actor=True)
create('file_derivations',[col('input_file_version_id','uuid'),col('operation_id','uuid'),col('output_file_version_id','uuid'),col('output_format','character varying(32)'),col('input_hash','character varying(64)'),col('output_hash','character varying(64)')])
# Existing unbound legacy sessions must remain inaccessible after upgrade, even
# when the migration runs without an actor GUC. New sessions set their actor.
legacy_actor=[col('actor_kind','character varying(32)',default="'user'::character varying"),col('actor_ref','character varying(200)',default="'legacy-unbound'::character varying")]
for c in legacy_actor+[col('project_id','uuid',True),col('compilation_version_id','uuid',True),col('draft_id','uuid',True),col('binding_id','uuid',True),col('credential_ref','character varying(200)',True,mutable=True),col('acl_hash','character varying(64)',True),col('fetch_digest','character varying(64)',True),col('remote_session_id','uuid',True,mutable=True),col('lease_expires_at','timestamp with time zone',True,mutable=True),col('edit_deadline','timestamp with time zone',True,mutable=True),col('provider_expires_at','timestamp with time zone',True,mutable=True),col('editor_config_ref','character varying(200)',True),col('edit_fence','bigint',default='0'),col('closing_at','timestamp with time zone',True,mutable=True)]:addcol('office_sessions',c)
tabs['document.office_sessions']['actorScoped']=True
# Local session status from the old frozen enum is retained; fine-grained state lives in operations.
for name in ['asset_bindings','document_operations','file_derivations']:
 check(name,'revision >= 0')
for name in ['asset_bindings','document_operations','office_sessions']:check(name,"actor_kind IN ('user','service')")
check('asset_bindings',"(draft_id IS NOT NULL AND project_id IS NULL AND compilation_version_id IS NULL) OR (draft_id IS NULL AND project_id IS NOT NULL)")
unique('asset_bindings',s+['asset_id']);unique('asset_bindings',s+['context_hash','initial_file_version_id'])
fk('asset_bindings',s+['asset_id'],'document.assets',s+['id']);fk('asset_bindings',s+['initial_file_version_id'],'document.file_versions',s+['id'])
fk('asset_bindings',s+['draft_id'],'proposal.setup_drafts',s+['id']);fk('asset_bindings',s+['project_id'],'proposal.projects',s+['id']);fk('asset_bindings',s+['project_id','compilation_version_id'],'proposal.compilation_versions',s+['project_id','id'])
fk('document_operations',s+['binding_id'],'document.asset_bindings',s+['id']);fk('document_operations',s+['office_session_id'],'document.office_sessions',s+['id'])
for c in ['base_file_version_id','candidate_file_version_id']:fk('document_operations',s+[c],'document.file_versions',s+['id'])
fk('document_operations',s+['asset_version_id'],'document.asset_versions',s+['id']);fk('document_operations',s+['run_id'],'execution.runs',s+['id'])
unique('document_operations',s+['actor_kind','actor_ref','kind','idempotency_key'])
check('document_operations',"kind IN ('text_save','office_create','office_save','conversion')");check('document_operations',"status IN ('queued','receiving','candidate','succeeded','conflict','failed','unknown')");check('document_operations','expected_revision >= 0');check('document_operations',"status <> 'succeeded' OR asset_version_id IS NOT NULL OR kind='office_create'")
fk('office_sessions',s+['binding_id'],'document.asset_bindings',s+['id'])
unique('office_sessions',s+['remote_session_id']);unique('office_sessions',s+['actor_kind','actor_ref','provider_session_ref'])
fk('office_sessions',s+['project_id'],'proposal.projects',s+['id']);fk('office_sessions',s+['project_id','compilation_version_id'],'proposal.compilation_versions',s+['project_id','id']);fk('office_sessions',s+['draft_id'],'proposal.setup_drafts',s+['id'])
fk('asset_bindings',s+['edit_owner_session_id'],'document.office_sessions',s+['id'])
check('asset_bindings','edit_fence >= 0')
check('office_sessions',"credential_ref IS NULL OR ((draft_id IS NOT NULL AND project_id IS NULL AND compilation_version_id IS NULL) OR (draft_id IS NULL AND project_id IS NOT NULL))")
for c in ['input_file_version_id','output_file_version_id']:fk('file_derivations',s+[c],'document.file_versions',s+['id'])
fk('file_derivations',s+['operation_id'],'document.document_operations',s+['id']);unique('file_derivations',s+['operation_id'])
for name,cols in [('asset_bindings',['context_hash']),('document_operations',['request_hash']),('file_derivations',['input_hash','output_hash'])]:
 for c in cols:check(name,c+" ~ '^[0-9a-f]{64}$'")
for name in ['asset_bindings','document_operations','file_derivations','office_sessions']:
 t=tabs['document.'+name];full='document.'+name;w=','.join(c['name'] for c in t['columns'] if c['mutable'])
 if name!='office_sessions':
  sql+=['ALTER TABLE '+full+' OWNER TO bidproposal_domain_owner;']
  for i,cols in enumerate(t['indexes']):sql.append('CREATE INDEX IF NOT EXISTS idx_'+name+'_'+str(i)+' ON '+full+'('+','.join(cols)+');')
 pred=' AND '.join(c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid" for c in s)
 actorpred="actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')"
 if t.get('actorScoped'):pred+=' AND '+actorpred
 if t.get('draftActorScoped'):pred+=' AND (draft_id IS NULL OR ('+actorpred+'))'
 for n,cmd,expr in [('scope_read','SELECT','USING('+pred+')'),('scope_insert','INSERT','WITH CHECK('+pred+')'),('scope_update','UPDATE','USING('+pred+') WITH CHECK('+pred+')')]:sql+=['DROP POLICY IF EXISTS '+n+' ON '+full+';','CREATE POLICY '+n+' ON '+full+' FOR '+cmd+' TO bidproposal_svc '+expr+';']
 sql+=['ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,bidproposal_svc;','GRANT SELECT,INSERT ON '+full+' TO bidproposal_svc;']
 if w:sql.append('GRANT UPDATE('+w+') ON '+full+' TO bidproposal_svc;')
 sql+=['DROP TRIGGER IF EXISTS protect_row ON '+full+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+full+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('"+t['kind']+"','"+w+"');"]
sql.append("""CREATE OR REPLACE FUNCTION document.protect_document_operation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$ BEGIN
 IF TG_TABLE_NAME='document_operations' AND OLD.status IN ('succeeded','conflict') THEN RAISE EXCEPTION 'Document operation is terminal' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='office_sessions' THEN IF OLD.remote_session_id IS NOT NULL AND (NEW.remote_session_id IS DISTINCT FROM OLD.remote_session_id OR NEW.edit_deadline IS DISTINCT FROM OLD.edit_deadline OR NEW.provider_expires_at IS DISTINCT FROM OLD.provider_expires_at) THEN RAISE EXCEPTION 'Editor identity is immutable' USING ERRCODE='23514'; END IF; END IF;
 RETURN NEW; END $$;
ALTER FUNCTION document.protect_document_operation() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION document.protect_document_operation() FROM PUBLIC;""")
for n in ['document_operations','office_sessions']:sql+=['DROP TRIGGER IF EXISTS protect_document_operation ON document.'+n+';','CREATE TRIGGER protect_document_operation BEFORE UPDATE ON document.'+n+' FOR EACH ROW EXECUTE FUNCTION document.protect_document_operation();']
sql.append('COMMIT;')
for p,value in [(R/'docs/30-design/assets/r32-physical-model-2026-12-08.json',json.dumps(m,indent=2)+'\n'),(R/'deploy/database/ddl/incr/0009_jadera_document_workspace.sql','\n\n'.join(sql)+'\n')]:
 if '--write' in sys.argv:p.write_text(value,encoding='utf-8',newline='\n')
 else:assert '--check' in sys.argv and p.read_text()==value,'R3.2 model/DDL drift'
print(json.dumps({'tables':len(m['tables']),'columns':sum(len(t['columns']) for t in m['tables'])}))
