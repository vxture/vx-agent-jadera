"""Offline R2.1 increment and final model, never runtime DDL."""
from pathlib import Path
import json,copy,sys
root=Path(__file__).resolve().parents[2]
model=copy.deepcopy(json.loads((root/'docs/30-design/assets/r13-physical-model-2026-12-06.json').read_text(encoding='utf-8')))
model['schema']='jadera-r21-physical-model/1'
model['date']='2026-12-07'
model['status']='owner-approved R2.1 execution foundation'
model['ddlAuthority'].append('deploy/database/ddl/incr/0006_jadera_durable_execution.sql')
sql=['-- R2.1 explicit execution increment. No startup migrations.','BEGIN;']
tables={t['schema']+'.'+t['name']:t for t in model['tables']}
def column(table,name,type,default=None,mutable=False,nullable=True):
 t=tables['execution.'+table]
 t['columns'].append(dict(name=name,type=type,nullable=nullable,default=default,mutable=mutable))
 sql.append('ALTER TABLE execution.'+table+' ADD COLUMN IF NOT EXISTS '+name+' '+type+('' if nullable else ' NOT NULL')+(' DEFAULT '+default if default else '')+';')
def constraint(table,name,definition):
 sql.append("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution."+table+"'::regclass AND conname='"+name+"') THEN ALTER TABLE execution."+table+' ADD CONSTRAINT '+name+' '+definition+'; END IF; END $$;')
def check(table,expression):
 t=tables['execution.'+table];name='chk_'+table+'_'+str(len(t['checks']));t['checks'].append({'expression':expression})
 constraint(table,name,'CHECK ('+expression+')')
def fk(table,local,target,remote):
 t=tables['execution.'+table];name='fk_'+table+'_'+str(len(t['foreignKeys']))
 cols=model['scopeColumns']+['project_id']+local;refs=model['scopeColumns']+['project_id']+remote
 t['foreignKeys'].append(dict(columns=cols,target='execution.'+target,targetColumns=refs,onDelete='NO ACTION',deferrable=True))
 constraint(table,name,'FOREIGN KEY('+','.join(cols)+') REFERENCES execution.'+target+'('+','.join(refs)+') DEFERRABLE INITIALLY DEFERRED')
def unique(table,cols):
 t=tables['execution.'+table];name='uidx_'+table+'_'+str(len(t['unique']));t['unique'].append(cols)
 constraint(table,name,'UNIQUE('+','.join(cols)+')')
column('runs','concurrency_key','character varying(64)')
column('runs','active_slot','boolean','false',True,False)
column('runs','control_reason','character varying(32)',mutable=True)
column('runs','control_actor_ref','character varying(200)',mutable=True)
check('runs',"concurrency_key IS NULL OR concurrency_key ~ '^[0-9a-f]{64}$'")
check('runs','NOT active_slot OR concurrency_key IS NOT NULL')
sql.append('CREATE UNIQUE INDEX IF NOT EXISTS uidx_runs_active_target ON execution.runs(tenant_id,workspace_id,product_id,project_id,concurrency_key) WHERE active_slot;')
column('steps','handler_version','character varying(32)',"'1'::character varying",False,False)
column('steps','validator_version','character varying(32)',"'1'::character varying",False,False)
column('steps','current_attempt_id','uuid',mutable=True)
column('attempts','execution_fence','bigint','0',False,False)
column('attempts','resumed_from_attempt_id','uuid')
column('attempts','text_chars','bigint','0',True,False)
column('attempts','reasoning_chars','bigint','0',True,False)
column('attempts','error_code','character varying(64)',mutable=True)
column('attempts','error_kind','character varying(32)',mutable=True)
column('attempts','ended_at','timestamp with time zone',mutable=True)
check('attempts','execution_fence >= 0 AND text_chars >= 0 AND reasoning_chars >= 0')
check('attempts',"error_kind IS NULL OR error_kind IN ('not_sent','known_failed','unknown','verification','authorization','stale')")
fk('steps',['run_id','id','current_attempt_id'],'attempts',['run_id','step_id','id'])
fk('attempts',['run_id','step_id','resumed_from_attempt_id'],'attempts',['run_id','step_id','id'])
column('artifacts','origin_attempt_id','uuid')
column('artifacts','reused_from_artifact_id','uuid')
column('human_requests','step_id','uuid')
column('human_requests','allowed_choices','jsonb')
check('human_requests',"allowed_choices IS NULL OR (jsonb_typeof(allowed_choices) = 'array' AND jsonb_array_length(allowed_choices) BETWEEN 1 AND 8)")
fk('human_requests',['run_id','step_id'],'steps',['run_id','id'])
fk('artifacts',['run_id','step_id','origin_attempt_id'],'attempts',['run_id','step_id','id'])
fk('artifacts',['reused_from_artifact_id'],'artifacts',['id'])
unique('checkpoints',model['scopeColumns']+['run_id','step_id'])
column('outbox_entries','claim_until','timestamp with time zone',mutable=True)
column('outbox_entries','claim_owner','character varying(200)',mutable=True)
for name in ['runs','steps','attempts','outbox_entries']:
 t=tables['execution.'+name];cols=[c['name'] for c in t['columns'] if c['mutable']]
 sql.extend(['DROP TRIGGER IF EXISTS protect_row ON execution.'+name+';', "CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON execution."+name+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','"+','.join(cols)+"');",'GRANT UPDATE('+','.join(cols)+') ON execution.'+name+' TO bidproposal_svc;'])
sql.append("""CREATE OR REPLACE FUNCTION execution.protect_attempt() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.text_chars<OLD.text_chars OR NEW.reasoning_chars<OLD.reasoning_chars THEN RAISE EXCEPTION 'Progress cannot decrease' USING ERRCODE='23514'; END IF;
 IF OLD.dispatch_state='applied' AND NEW.dispatch_state<>'applied' THEN RAISE EXCEPTION 'Applied attempt cannot reopen' USING ERRCODE='23514'; END IF;
 IF OLD.outcome IN ('succeeded','failed') AND NEW.outcome<>OLD.outcome THEN RAISE EXCEPTION 'Terminal outcome cannot reopen' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION execution.protect_attempt() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION execution.protect_attempt() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_attempt ON execution.attempts;
CREATE TRIGGER protect_attempt BEFORE UPDATE ON execution.attempts FOR EACH ROW EXECUTE FUNCTION execution.protect_attempt();""")
sql.append('COMMIT;')
output='\n\n'.join(sql)+'\n'
dest=root/'deploy/database/ddl/incr/0006_jadera_durable_execution.sql'
manifest=root/'docs/30-design/assets/r21-physical-model-2026-12-07.json'
encoded=json.dumps(model,indent=2)+'\n'
if '--write' in sys.argv:
 dest.write_text(output,encoding='utf-8',newline='\n');manifest.write_text(encoded,encoding='utf-8',newline='\n')
else:
 assert '--check' in sys.argv
 assert dest.read_text(encoding='utf-8')==output and manifest.read_text(encoding='utf-8')==encoded,'R2.1 DDL/model drift'
print(json.dumps({'columns':sum(len(t['columns']) for t in model['tables']),'tables':len(model['tables']),'foreignKeys':sum(len(t['foreignKeys']) for t in model['tables'])}))
