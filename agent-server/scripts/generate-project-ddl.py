"""Append R3.1 configuration/actor-private data without changing prior DDL."""
from pathlib import Path
import copy,json,sys
R=Path(__file__).resolve().parents[2]
m=copy.deepcopy(json.loads((R/'docs/30-design/assets/r22-physical-model-2026-12-08.json').read_text()))
m.update(schema='jadera-r31-physical-model/1',date='2026-12-08',status='owner-approved R3.1 project/version/source integration')
m['ddlAuthority'].append('deploy/database/ddl/incr/0008_jadera_project_configuration.sql')
s=m['scopeColumns'];tables={t['schema']+'.'+t['name']:t for t in m['tables']};sql=['-- R3.1 approved project/version/source increment; no startup migrations.','BEGIN;']
def col(n,t='text',nullable=False,default=None,mutable=False):return dict(name=n,type=t,nullable=nullable,default=default,mutable=mutable)
def constraint(t,name,definition):sql.append("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='proposal."+t+"'::regclass AND conname='"+name+"') THEN ALTER TABLE proposal."+t+' ADD CONSTRAINT '+name+' '+definition+'; END IF; END $$;')
def addcol(t,c):
 tables['proposal.'+t]['columns'].append(c);sql.append('ALTER TABLE proposal.'+t+' ADD COLUMN IF NOT EXISTS '+c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] else '')+';')
def fk(t,cols,target,refs):
 f=dict(columns=cols,target=target,targetColumns=refs,onDelete='NO ACTION',deferrable=True);tables['proposal.'+t]['foreignKeys'].append(f)
 constraint(t,'fk_'+t+'_'+str(len(tables['proposal.'+t]['foreignKeys'])-1),'FOREIGN KEY('+','.join(cols)+') REFERENCES '+target+'('+','.join(refs)+') DEFERRABLE INITIALLY DEFERRED')
def check(t,expr):
 tab=tables['proposal.'+t];tab['checks'].append({'expression':expr});constraint(t,'chk_'+t+'_'+str(len(tab['checks'])-1),'CHECK('+expr+')')
def unique(t,cols):
 tab=tables['proposal.'+t];tab['unique'].append(cols);constraint(t,'uidx_'+t+'_'+str(len(tab['unique'])-1),'UNIQUE('+','.join(cols)+')')
def create(name,kind,columns,private=False,project=True,version=False):
 base=copy.deepcopy(tables['proposal.projects']['columns'][:8] if kind=='P' else tables['proposal.source_versions']['columns'][:6])
 if project:base.append(col('project_id','uuid'))
 if version:base.append(col('compilation_version_id','uuid'))
 t=dict(schema='proposal',name=name,kind=kind,columns=base+columns,unique=[s+['id']],foreignKeys=[],checks=[],indexes=[s])
 if project:t['unique'].append(s+['project_id','id']);t['foreignKeys'].append(dict(columns=s+['project_id'],target='proposal.projects',targetColumns=s+['id'],onDelete='NO ACTION',deferrable=True))
 if version:t['foreignKeys'].append(dict(columns=s+['project_id','compilation_version_id'],target='proposal.compilation_versions',targetColumns=s+['project_id','id'],onDelete='NO ACTION',deferrable=True))
 if private:t['actorScoped']=True
 m['tables'].append(t);tables['proposal.'+name]=t
 cols=[c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] else '') for c in t['columns']]
 cols+=['CONSTRAINT pk_'+name+' PRIMARY KEY(id)']
 cols+=['CONSTRAINT uidx_'+name+'_'+str(i)+' UNIQUE('+','.join(c)+')' for i,c in enumerate(t['unique'])]
 cols+=['CONSTRAINT fk_'+name+'_'+str(i)+' FOREIGN KEY('+','.join(f['columns'])+') REFERENCES '+f['target']+'('+','.join(f['targetColumns'])+') DEFERRABLE INITIALLY DEFERRED' for i,f in enumerate(t['foreignKeys'])]
 sql.append('CREATE TABLE IF NOT EXISTS proposal.'+name+'('+',\n'.join(cols)+');');sql.append('ALTER TABLE proposal.'+name+' OWNER TO bidproposal_domain_owner;')
 return t
actor=[col('actor_kind','character varying(32)',default="'user'::character varying"),col('actor_ref','character varying(200)',default="'usr_fixture'::character varying")]
draft=create('setup_drafts','P',copy.deepcopy(actor)+[col('draft_key','character varying(200)',default="'creation'::character varying"),col('payload','jsonb',default="'{}'::jsonb",mutable=True),col('status','character varying(32)',default="'active'::character varying",mutable=True),col('submitted_project_id','uuid',True,mutable=True)],True,False)
receipt=create('setup_command_receipts','P',copy.deepcopy(actor)+[col('operation','character varying(200)',default="'create'::character varying"),col('idempotency_key','character varying(200)',default='gen_random_uuid()::text'),col('request_hash','character varying(64)',default="repeat('a'::text,64)"),col('status','character varying(32)',default="'accepted'::character varying",mutable=True),col('result_ref','jsonb',default="'{}'::jsonb",mutable=True),col('project_id','uuid',True,mutable=True)],True,False)
for name in ['project_configuration_revisions','version_configuration_revisions']:
 cols=[col('configuration','jsonb',default="'{}'::jsonb")]+copy.deepcopy(actor)
 if name.startswith('version'):cols+=[col('project_configuration_revision_id','uuid'),col('project_snapshot','jsonb',default="'{}'::jsonb")]
 create(name,'H',cols,version=name.startswith('version'))
create('source_relations','H',[col('from_source_version_id','uuid'),col('to_source_version_id','uuid'),col('relation','character varying(32)',default="'supplements'::character varying")]+copy.deepcopy(actor))
create('change_events','H',[col('compilation_version_id','uuid',True),col('kind','character varying(200)',default="'configuration'::character varying"),col('change_hash','character varying(64)',default="repeat('a'::text,64)"),col('details','jsonb',default="'{}'::jsonb")]+copy.deepcopy(actor))
for name in ['setup_drafts','setup_command_receipts','project_configuration_revisions','version_configuration_revisions','source_relations','change_events']:
 t=tables['proposal.'+name]
 if t['kind']=='P':check(name,'revision >= 0')
 check(name,"actor_kind IN ('user','service')")
 for c in t['columns']:
  if c['type']=='jsonb':check(name,"jsonb_typeof("+c['name']+") = 'object' AND octet_length("+c['name']+"::text) <= 65536")
check('setup_drafts',"status IN ('active','submitted','abandoned')");check('setup_drafts',"status <> 'submitted' OR submitted_project_id IS NOT NULL")
unique('setup_drafts',s+['actor_kind','actor_ref','draft_key'])
unique('setup_command_receipts',s+['actor_kind','actor_ref','operation','idempotency_key'])
check('setup_command_receipts',"status IN ('accepted','succeeded')");check('setup_command_receipts',"request_hash ~ '^[0-9a-f]{64}$'");check('setup_command_receipts',"status <> 'succeeded' OR project_id IS NOT NULL")
for name,c in [('setup_drafts','submitted_project_id'),('setup_command_receipts','project_id')]:fk(name,s+[c],'proposal.projects',s+['id'])
fk('version_configuration_revisions',s+['project_id','project_configuration_revision_id'],'proposal.project_configuration_revisions',s+['project_id','id'])
for c in ['from_source_version_id','to_source_version_id']:fk('source_relations',s+['project_id',c],'proposal.source_versions',s+['project_id','id'])
check('source_relations',"relation IN ('supplements','amends','supersedes')");check('source_relations','from_source_version_id <> to_source_version_id');unique('source_relations',s+['project_id','from_source_version_id','to_source_version_id','relation'])
fk('change_events',s+['project_id','compilation_version_id'],'proposal.compilation_versions',s+['project_id','id'])
addcol('projects',col('business_number','character varying(200)',True,mutable=True));addcol('projects',col('current_configuration_revision_id','uuid',True,mutable=True))
addcol('compilation_versions',col('display_version_no','bigint',True));addcol('compilation_versions',col('current_configuration_revision_id','uuid',True,mutable=True))
unique('projects',s+['business_number']);unique('compilation_versions',s+['project_id','display_version_no']);check('compilation_versions','display_version_no IS NULL OR display_version_no > 0')
fk('projects',s+['id','current_configuration_revision_id'],'proposal.project_configuration_revisions',s+['project_id','id'])
unique('version_configuration_revisions',s+['project_id','compilation_version_id','id'])
fk('compilation_versions',s+['project_id','id','current_configuration_revision_id'],'proposal.version_configuration_revisions',s+['project_id','compilation_version_id','id'])
for t in m['tables']:
 if t['name'] not in ['setup_drafts','setup_command_receipts','project_configuration_revisions','version_configuration_revisions','source_relations','change_events','projects','compilation_versions']:continue
 full='proposal.'+t['name'];w=','.join(c['name'] for c in t['columns'] if c['mutable'])
 if t['name'] not in ['projects','compilation_versions']:
  for i,cols in enumerate(t['indexes']):sql.append('CREATE INDEX IF NOT EXISTS idx_'+t['name']+'_'+str(i)+' ON '+full+'('+','.join(cols)+');')
  pred=' AND '.join(c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid" for c in s)
  if t.get('actorScoped'):pred+=" AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')"
  for n,cmd,expr in [('scope_read','SELECT','USING('+pred+')'),('scope_insert','INSERT','WITH CHECK('+pred+')'),('scope_update','UPDATE','USING('+pred+') WITH CHECK('+pred+')')]:sql+=['DROP POLICY IF EXISTS '+n+' ON '+full+';','CREATE POLICY '+n+' ON '+full+' FOR '+cmd+' TO bidproposal_svc '+expr+';']
  sql+=['ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,bidproposal_svc;','GRANT SELECT,INSERT ON '+full+' TO bidproposal_svc;']
 if w:sql.append('GRANT UPDATE('+w+') ON '+full+' TO bidproposal_svc;')
 sql+=['DROP TRIGGER IF EXISTS protect_row ON '+full+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+full+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('"+t['kind']+"','"+w+"');"]
sql.append("""CREATE OR REPLACE FUNCTION proposal.protect_setup() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='setup_drafts' AND OLD.status<>'active' THEN RAISE EXCEPTION 'Draft is terminal' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='setup_command_receipts' AND OLD.status='succeeded' THEN RAISE EXCEPTION 'Receipt is terminal' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION proposal.protect_setup() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION proposal.protect_setup() FROM PUBLIC;""")
for name in ['setup_drafts','setup_command_receipts']:sql+=['DROP TRIGGER IF EXISTS protect_setup ON proposal.'+name+';','CREATE TRIGGER protect_setup BEFORE UPDATE ON proposal.'+name+' FOR EACH ROW EXECUTE FUNCTION proposal.protect_setup();']
sql.append("""CREATE OR REPLACE FUNCTION proposal.protect_source_relation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM id FROM proposal.projects WHERE id=NEW.project_id FOR UPDATE;
 IF EXISTS(WITH RECURSIVE reached(id) AS (SELECT NEW.to_source_version_id UNION SELECT r.to_source_version_id FROM proposal.source_relations r JOIN reached x ON r.from_source_version_id=x.id WHERE r.project_id=NEW.project_id) SELECT FROM reached WHERE id=NEW.from_source_version_id) THEN RAISE EXCEPTION 'Cyclic source relation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION proposal.protect_source_relation() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION proposal.protect_source_relation() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_source_relation ON proposal.source_relations;
CREATE TRIGGER protect_source_relation BEFORE INSERT ON proposal.source_relations FOR EACH ROW EXECUTE FUNCTION proposal.protect_source_relation();""")
sql.append('COMMIT;')
for p,value in [(R/'docs/30-design/assets/r31-physical-model-2026-12-08.json',json.dumps(m,indent=2)+'\n'),(R/'deploy/database/ddl/incr/0008_jadera_project_configuration.sql','\n\n'.join(sql)+'\n')]:
 if '--write' in sys.argv:p.write_text(value,encoding='utf-8',newline='\n')
 else:assert '--check' in sys.argv and p.read_text()==value,'R3.1 DDL/model drift'
print(json.dumps({'tables':len(m['tables']),'columns':sum(len(t['columns']) for t in m['tables'])}))

