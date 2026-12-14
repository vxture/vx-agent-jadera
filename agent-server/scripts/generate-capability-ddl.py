"""R2.2 provider ledger increment; no runtime migrations or edits to earlier models."""
from pathlib import Path
import copy,json,sys
R=Path(__file__).resolve().parents[2]
m=copy.deepcopy(json.loads((R/'docs/30-design/assets/r21-physical-model-2026-12-07.json').read_text()))
m['schema']='jadera-r22-physical-model/1';m['date']='2026-12-08';m['status']='owner-approved R2.2 integration'
m['ddlAuthority'].append('deploy/database/ddl/incr/0007_jadera_provider_calls.sql')
t=copy.deepcopy(next(t for t in m['tables'] if t['name']=='tool_calls'))
t['name']='provider_calls';t['columns']=t['columns'][:12]
def col(name,type,nullable=False,default=None,mutable=False):t['columns'].append(dict(name=name,type=type,nullable=nullable,default=default,mutable=mutable))
for n in ['provider','operation','binding_version','slot']:col(n,'character varying(200)',default="'fixture'::character varying")
col('query_semantics','character varying(32)',default="'local_durable_only'::character varying")
col('effect_class','character varying(32)',default="'read_or_inference'::character varying")
col('request_hash','character varying(64)',default="repeat('a'::text, 64)")
col('request_ref','uuid',default='gen_random_uuid()')
col('execution_fence','bigint',default='0',mutable=True)
col('input_limit','bigint',default='0');col('output_limit','bigint',default='0')
col('status','character varying(32)',default="'prepared'::character varying",mutable=True)
col('file_version_id','uuid',True,mutable=True);col('result_hash','character varying(64)',True,mutable=True)
col('provider_receipt_ref','character varying(200)',True,mutable=True)
col('usage','jsonb',True,mutable=True)
col('error_code','character varying(64)',True,mutable=True)
s=m['scopeColumns'];t['unique'].append(s+['attempt_id','slot'])
t['foreignKeys'].append(dict(columns=s+['file_version_id'],target='document.file_versions',targetColumns=s+['id'],onDelete='NO ACTION',deferrable=True))
t['checks']=[{'expression':x} for x in ["status IN ('prepared','sent','succeeded','not_sent','failed','unknown')",'revision >= 0','execution_fence >= 0 AND input_limit >= 0 AND output_limit >= 0',"request_hash ~ '^[0-9a-f]{64}$'","result_hash IS NULL OR result_hash ~ '^[0-9a-f]{64}$'","(status = 'succeeded') = (file_version_id IS NOT NULL AND result_hash IS NOT NULL)"]]
m['tables'].append(t)
a=next(t for t in m['tables'] if t['name']=='attempts');a['columns'].append(dict(name='tool_calls',type='bigint',nullable=False,default='0',mutable=True))
a['checks'].append({'expression':'tool_calls >= 0'})
full='execution.provider_calls';sql=['-- R2.2 scoped provider ledger. Prior migrations remain immutable.','BEGIN;']
cols=[c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] is not None else '') for c in t['columns']]
cols+=['CONSTRAINT pk_provider_calls PRIMARY KEY(id)']
cols+=['CONSTRAINT uidx_provider_calls_'+str(i)+' UNIQUE('+','.join(c)+')' for i,c in enumerate(t['unique'])]
cols+=['CONSTRAINT chk_provider_calls_'+str(i)+' CHECK('+c['expression']+')' for i,c in enumerate(t['checks'])]
sql+=['CREATE TABLE IF NOT EXISTS '+full+'('+',\n'.join(cols)+');','ALTER TABLE '+full+' OWNER TO bidproposal_domain_owner;']
for i,f in enumerate(t['foreignKeys']):
 n='fk_provider_calls_'+str(i);stmt='ALTER TABLE '+full+' ADD CONSTRAINT '+n+' FOREIGN KEY('+','.join(f['columns'])+') REFERENCES '+f['target']+'('+','.join(f['targetColumns'])+') DEFERRABLE INITIALLY DEFERRED'
 sql.append("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='"+full+"'::regclass AND conname='"+n+"') THEN "+stmt+'; END IF; END $$;')
for i,columns in enumerate(t['indexes']):sql.append('CREATE INDEX IF NOT EXISTS idx_provider_calls_'+str(i)+' ON '+full+'('+','.join(columns)+');')
predicate=' AND '.join(c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid" for c in s)
for name,cmd,expr in [('scope_read','SELECT','USING('+predicate+')'),('scope_insert','INSERT','WITH CHECK('+predicate+')'),('scope_update','UPDATE','USING('+predicate+') WITH CHECK('+predicate+')')]:sql+=['DROP POLICY IF EXISTS '+name+' ON '+full+';','CREATE POLICY '+name+' ON '+full+' FOR '+cmd+' TO bidproposal_svc '+expr+';']
sql+=['ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,bidproposal_svc;','GRANT SELECT,INSERT ON '+full+' TO bidproposal_svc;']
for table in [t,a]:
 f=table['schema']+'.'+table['name'];w=','.join(c['name'] for c in table['columns'] if c['mutable'])
 if table is a:
  sql+=['ALTER TABLE execution.attempts ADD COLUMN IF NOT EXISTS tool_calls bigint NOT NULL DEFAULT 0;',"DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='execution.attempts'::regclass AND conname='chk_attempts_"+str(len(a['checks'])-1)+"') THEN ALTER TABLE execution.attempts ADD CONSTRAINT chk_attempts_"+str(len(a['checks'])-1)+' CHECK(tool_calls >= 0); END IF; END $$;']
 sql+=['GRANT UPDATE('+w+') ON '+f+' TO bidproposal_svc;','DROP TRIGGER IF EXISTS protect_row ON '+f+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+f+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('P','"+w+"');"]
sql.append("""CREATE OR REPLACE FUNCTION execution.protect_provider_call() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.status IN ('prepared','sent') AND NEW.status=OLD.status AND (to_jsonb(NEW)-ARRAY['revision','updated_at'])=(to_jsonb(OLD)-ARRAY['revision','updated_at']) THEN RETURN NEW; END IF;
 IF OLD.status NOT IN ('prepared','sent') OR NEW.execution_fence<OLD.execution_fence THEN RAISE EXCEPTION 'Immutable provider outcome' USING ERRCODE='23514'; END IF;
 IF (OLD.status='prepared' AND NEW.status<>'sent') OR (OLD.status='sent' AND (NEW.status NOT IN ('succeeded','not_sent','failed','unknown') OR NEW.execution_fence<>OLD.execution_fence)) THEN RAISE EXCEPTION 'Invalid provider transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER FUNCTION execution.protect_provider_call() OWNER TO bidproposal_domain_owner;
REVOKE ALL ON FUNCTION execution.protect_provider_call() FROM PUBLIC;
DROP TRIGGER IF EXISTS protect_provider_call ON execution.provider_calls;
CREATE TRIGGER protect_provider_call BEFORE UPDATE ON execution.provider_calls FOR EACH ROW EXECUTE FUNCTION execution.protect_provider_call();""")
sql.append('COMMIT;');encoded=json.dumps(m,indent=2)+'\n';ddl='\n\n'.join(sql)+'\n'
for p,text in [(R/'docs/30-design/assets/r22-physical-model-2026-12-08.json',encoded),(R/'deploy/database/ddl/incr/0007_jadera_provider_calls.sql',ddl)]:
 if '--write' in sys.argv:p.write_text(text,encoding='utf-8',newline='\n')
 else:assert '--check' in sys.argv and p.read_text()==text,'R2.2 DDL/model drift'
print(json.dumps({'tables':len(m['tables']),'columns':sum(len(t['columns']) for t in m['tables'])}))
