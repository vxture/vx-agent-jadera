"""R3.4 additive model; previous increments and model remain frozen."""
from pathlib import Path
import copy,json,sys
R=Path(__file__).resolve().parents[2]
m=copy.deepcopy(json.loads((R/'docs/30-design/assets/r33-closeout-physical-model-2026-12-09.json').read_text()))
m.update(schema='jadera-r34-physical-model/1',date='2026-12-09',status='owner-approved plan530 writing review',extends='r33-closeout-physical-model-2026-12-09.json')
m['ddlAuthority'].append('deploy/database/ddl/incr/0012_jadera_writing_review.sql')
s=m['scopeColumns'];tabs={t['schema']+'.'+t['name']:t for t in m['tables']};sql=['-- R3.4 additive writing/review domain. Explicit migration only.','BEGIN;'];new=[]
def col(n,t='text',null=False,default=None,mutable=False):return dict(name=n,type=t,nullable=null,default=default,mutable=mutable)
def constraint(t,prefix,kind,value):
 name=prefix+'_'+t['name']+'_'+str(len(t[kind])-1);full=t['schema']+'.'+t['name']
 sql.append("DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='"+full+"'::regclass AND conname='"+name+"') THEN ALTER TABLE "+full+' ADD CONSTRAINT '+name+' '+value+'; END IF; END $$;')
def unique(t,cols):t['unique'].append(cols);constraint(t,'uidx','unique','UNIQUE('+','.join(cols)+')')
def check(t,expr):t['checks'].append({'expression':expr});constraint(t,'chk','checks','CHECK('+expr+')')
def fk(t,cols,target,refs):
 t['foreignKeys'].append(dict(columns=cols,target=target,targetColumns=refs,onDelete='NO ACTION',deferrable=True));constraint(t,'fk','foreignKeys','FOREIGN KEY('+','.join(cols)+') REFERENCES '+target+'('+','.join(refs)+') DEFERRABLE INITIALLY DEFERRED')
def table(name,kind,cols):
 base=copy.deepcopy(tabs['proposal.projects']['columns'][:8] if kind=='P' else tabs['proposal.source_units']['columns'][:6])
 t=dict(schema='proposal',name=name,kind=kind,columns=base+[col('project_id','uuid'),col('compilation_version_id','uuid')]+cols,unique=[],foreignKeys=[],checks=[],indexes=[s+['project_id','compilation_version_id']],policies=['scope_read','scope_insert','scope_update'],owner=m['ownerRole'],serviceRole=m['runtimeRole'])
 tabs['proposal.'+name]=t;m['tables'].append(t);new.append(t)
 definition=[c['name']+' '+c['type']+('' if c['nullable'] else ' NOT NULL')+(' DEFAULT '+c['default'] if c['default'] else '') for c in t['columns']]
 sql.append('CREATE TABLE IF NOT EXISTS proposal.'+name+'('+','.join(definition)+',CONSTRAINT pk_'+name+' PRIMARY KEY(id));')
 unique(t,s+['id']);unique(t,s+['project_id','compilation_version_id','id'])
 fk(t,s+['project_id'],'proposal.projects',s+['id']);fk(t,s+['project_id','compilation_version_id'],'proposal.compilation_versions',s+['project_id','id'])
 if kind=='P':check(t,'revision >= 0')
 return t
actor=[col('actor_kind','character varying(32)'),col('actor_ref','character varying(200)')]
w=table('writing_workflows','P',[col('run_id','uuid',True,mutable=True),col('goal_id','uuid',True,mutable=True),col('handoff_hash','character varying(64)',mutable=True),col('basis_revision_id','uuid',mutable=True),col('window_no','integer',default='0',mutable=True),col('policy','jsonb',mutable=True),col('status','character varying(32)',default="'ready'::character varying",mutable=True)])
b=table('writing_bindings','L',[col('logical_key','character varying(64)'),col('chapter_id','uuid')])
c=table('writing_candidates','H',[col('chapter_id','uuid'),col('unit_key','character varying(100)'),col('unit_index','integer'),col('unit_count','integer'),col('outline_revision_id','uuid'),col('outline_node_id','uuid'),col('base_revision_id','uuid',True),col('artifact_id','uuid'),col('input_fingerprint','character varying(64)')]+copy.deepcopy(actor))
r=table('writing_reviews','H',[col('review_run_id','uuid'),col('candidate_id','uuid',True),col('artifact_id','uuid'),col('review_kind','character varying(32)'),col('target_hash','character varying(64)')])
f=table('writing_facts','H',[col('file_version_id','uuid'),col('fact_kind','character varying(32)'),col('subject'),col('quote'),col('quote_hash','character varying(64)'),col('file_hash','character varying(64)'),col('requirements','jsonb'),col('valid_until','timestamp with time zone',True)]+copy.deepcopy(actor))
e=table('writing_evidence','L',[col('candidate_id','uuid'),col('block_id','character varying(64)'),col('requirement_revision_id','uuid'),col('source_unit_id','uuid',True),col('fact_id','uuid',True),col('quote_hash','character varying(64)')])
d=table('writing_drafts','P',[col('chapter_id','uuid'),col('base_revision_id','uuid',True,mutable=True),col('content','jsonb',mutable=True)]+copy.deepcopy(actor));d['actorScoped']=True
u=table('writing_adoptions','H',[col('candidate_id','uuid'),col('chapter_id','uuid'),col('unit_key','character varying(100)'),col('input_fingerprint','character varying(64)'),col('chapter_revision_id','uuid',True),col('adoption_kind','character varying(32)')]+copy.deepcopy(actor))
unique(w,s+['project_id','compilation_version_id']);unique(b,s+['project_id','compilation_version_id','logical_key']);unique(b,s+['chapter_id']);unique(d,s+['project_id','compilation_version_id','chapter_id','actor_kind','actor_ref']);unique(u,s+['candidate_id'])
for t in [b,c,d,u]:fk(t,s+['project_id','compilation_version_id','chapter_id'],'proposal.chapters',s+['project_id','compilation_version_id','id'])
for t,field in [(c,'base_revision_id'),(d,'base_revision_id'),(u,'chapter_revision_id')]:fk(t,s+['project_id','compilation_version_id','chapter_id',field],'proposal.chapter_revisions',s+['project_id','compilation_version_id','chapter_id','id'])
fk(c,s+['project_id','compilation_version_id','outline_revision_id','outline_node_id'],'proposal.outline_nodes',s+['project_id','compilation_version_id','outline_revision_id','id'])
for t in [c,r]:fk(t,s+['project_id','artifact_id'],'execution.artifacts',s+['project_id','id'])
fk(w,s+['project_id','run_id'],'execution.runs',s+['project_id','id']);fk(w,s+['project_id','goal_id'],'execution.goals',s+['project_id','id'])
fk(w,s+['project_id','compilation_version_id','basis_revision_id'],'proposal.basis_revisions',s+['project_id','compilation_version_id','id'])
fk(r,s+['project_id','compilation_version_id','review_run_id'],'proposal.review_runs',s+['project_id','compilation_version_id','id'])
for t in [r,e,u]:fk(t,s+['project_id','compilation_version_id','candidate_id'],'proposal.writing_candidates',s+['project_id','compilation_version_id','id'])
fk(f,s+['file_version_id'],'document.file_versions',s+['id']);fk(e,s+['project_id','source_unit_id'],'proposal.source_units',s+['project_id','id']);fk(e,s+['project_id','compilation_version_id','fact_id'],'proposal.writing_facts',s+['project_id','compilation_version_id','id']);fk(e,s+['project_id','compilation_version_id','requirement_revision_id'],'proposal.requirement_revisions',s+['project_id','compilation_version_id','id'])
check(w,"status IN ('ready','running','waiting','completed','stale')");check(w,'window_no >= 0');check(c,'unit_index >= 0 AND unit_count > 0 AND unit_index < unit_count');check(r,"review_kind IN ('chapter','recheck','global')");check(f,"fact_kind IN ('enterprise','commitment')");check(e,'num_nonnulls(source_unit_id,fact_id)=1');check(u,"adoption_kind IN ('automatic','user')")
x=table('writing_dispositions','H',[col('finding_id','uuid'),col('action','character varying(32)'),col('basis_fingerprint','character varying(64)'),col('evidence_artifact_id','uuid',True),col('note')]+copy.deepcopy(actor))
fk(x,s+['project_id','compilation_version_id','finding_id'],'proposal.findings',s+['project_id','compilation_version_id','id']);fk(x,s+['project_id','evidence_artifact_id'],'execution.artifacts',s+['project_id','id']);check(x,"action IN ('fixed','accepted_risk','deferred','reopened')")
for t in new:
 for c in t['columns']:
  if c['name'].endswith('_hash') or c['name']=='input_fingerprint':check(t,c['name']+" ~ '^[0-9a-f]{64}$'")
  if c['type']=='jsonb':check(t,"jsonb_typeof("+c['name']+") IN ('object','array') AND octet_length("+c['name']+"::text)<=65536")
 if any(c['name']=='actor_kind' for c in t['columns']):check(t,"actor_kind IN ('user','service','assistant')")
 full='proposal.'+t['name'];writable=','.join(c['name'] for c in t['columns'] if c['mutable'])
 for f in t['foreignKeys']:
  if f['columns'] not in t['indexes']:t['indexes'].append(f['columns'])
 t['indexes'].append(s+(['updated_at'] if t['kind']=='P' else ['created_at']))
 sql.append('ALTER TABLE '+full+' OWNER TO bidproposal_domain_owner;')
 for ix,cols in enumerate(t['indexes']):sql.append('CREATE INDEX IF NOT EXISTS idx_'+t['name']+'_'+str(ix)+' ON '+full+'('+','.join(cols)+');')
 pred=' AND '.join(c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid" for c in s)
 if t.get('actorScoped'):pred+=" AND actor_kind=nullif(current_setting('jadera.actor_kind',true),'') AND actor_ref=nullif(current_setting('jadera.actor_ref',true),'')"
 for n,cmd,expr in [('scope_read','SELECT','USING('+pred+')'),('scope_insert','INSERT','WITH CHECK('+pred+')'),('scope_update','UPDATE','USING('+pred+') WITH CHECK('+pred+')')]:sql+=['DROP POLICY IF EXISTS '+n+' ON '+full+';','CREATE POLICY '+n+' ON '+full+' FOR '+cmd+' TO bidproposal_svc '+expr+';']
 sql+=['ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,bidproposal_svc;','GRANT SELECT,INSERT ON '+full+' TO bidproposal_svc;']
 if writable:sql.append('GRANT UPDATE('+writable+') ON '+full+' TO bidproposal_svc;')
 sql+=['DROP TRIGGER IF EXISTS protect_row ON '+full+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+full+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('"+t['kind']+"','"+writable+"');"]
sql.append('COMMIT;')
for p,value in [(R/'docs/30-design/assets/r34-physical-model-2026-12-09.json',json.dumps(m,indent=2)+'\n'),(R/'deploy/database/ddl/incr/0012_jadera_writing_review.sql','\n\n'.join(sql)+'\n')]:
 if '--write' in sys.argv:p.write_text(value,encoding='utf-8',newline='\n')
 else:assert '--check' in sys.argv and p.read_text()==value,'R3.4 writing physical contract drift'
print(json.dumps({'tables':len(m['tables']),'columns':sum(len(t['columns']) for t in m['tables'])}))
