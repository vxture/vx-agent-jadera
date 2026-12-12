"""R3.3 additive model; previous increments and model remain frozen."""
from pathlib import Path
import copy,json,sys
R=Path(__file__).resolve().parents[2]
m=copy.deepcopy(json.loads((R/'docs/30-design/assets/r33-physical-model-2026-12-09.json').read_text()))
m.update(schema='jadera-r33-closeout-physical-model/1',date='2026-12-09',status='owner-approved plan520 closeout',extends='r33-physical-model-2026-12-09.json')
m['ddlAuthority'].append('deploy/database/ddl/incr/0011_jadera_tender_closeout.sql')
s=m['scopeColumns'];tabs={t['schema']+'.'+t['name']:t for t in m['tables']};sql=['-- R3.3 additive business domain. Explicit migration only.','BEGIN;'];new=[]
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
a=table('requirement_relations','H',[col('from_revision_id','uuid'),col('to_revision_id','uuid'),col('relation_kind','character varying(32)'),col('event_kind','character varying(32)'),col('prior_relation_id','uuid',True),col('basis_revision_id','uuid'),col('condition_hash','character varying(64)'),col('reason')]+copy.deepcopy(actor))
l=table('outline_lineage','L',[col('from_outline_id','uuid'),col('from_node_id','uuid'),col('to_outline_id','uuid'),col('to_node_id','uuid'),col('operation','character varying(32)')]+copy.deepcopy(actor))
for field in ['from_revision_id','to_revision_id']:fk(a,s+['project_id','compilation_version_id',field],'proposal.requirement_revisions',s+['project_id','compilation_version_id','id'])
fk(a,s+['project_id','compilation_version_id','basis_revision_id'],'proposal.basis_revisions',s+['project_id','compilation_version_id','id'])
fk(a,s+['project_id','compilation_version_id','prior_relation_id'],'proposal.requirement_relations',s+['project_id','compilation_version_id','id'])
check(a,"relation_kind IN ('equivalent','contains','related','conflict')")
check(a,"event_kind IN ('link','unlink')")
check(a,"(event_kind='link' AND prior_relation_id IS NULL) OR (event_kind='unlink' AND prior_relation_id IS NOT NULL)")
check(a,'from_revision_id<>to_revision_id')
for prefix in ['from','to']:
 fk(l,s+['project_id','compilation_version_id',prefix+'_outline_id',prefix+'_node_id'],'proposal.outline_nodes',s+['project_id','compilation_version_id','outline_revision_id','id'])
check(l,"operation IN ('split','merge')");check(l,'from_outline_id<>to_outline_id AND from_node_id<>to_node_id')
unique(l,s+['from_node_id','to_node_id'])
d=table('tender_decision_revisions','H',[col('issue_id','uuid'),col('choice','integer',True),col('resolution_kind','character varying(32)'),col('evidence','jsonb'),col('note'),col('effects','jsonb'),col('input_fingerprint','character varying(64)')]+copy.deepcopy(actor))
fk(d,s+['project_id','compilation_version_id','issue_id'],'proposal.tender_issues',s+['project_id','compilation_version_id','id'])
check(d,"resolution_kind IN ('selection','source_warning','deferred')")
check(d,'choice >= 0 AND choice < 6')
check(d,"(resolution_kind='selection' AND choice IS NOT NULL) OR (resolution_kind<>'selection' AND choice IS NULL)")
for t in new:
 for c in t['columns']:
  if c['name'].endswith('_hash') or c['name']=='input_fingerprint':check(t,c['name']+" ~ '^[0-9a-f]{64}$'")
  if c['type']=='jsonb':check(t,"jsonb_typeof("+c['name']+") IN ('object','array') AND octet_length("+c['name']+"::text)<=65536")
 if t in [a,l,d]:check(t,"actor_kind IN ('user','service','assistant')")
 full='proposal.'+t['name'];writable=','.join(c['name'] for c in t['columns'] if c['mutable'])
 for f in t['foreignKeys']:
  if f['columns'] not in t['indexes']:t['indexes'].append(f['columns'])
 t['indexes'].append(s+(['updated_at'] if t['kind']=='P' else ['created_at']))
 sql.append('ALTER TABLE '+full+' OWNER TO bidproposal_domain_owner;')
 for ix,cols in enumerate(t['indexes']):sql.append('CREATE INDEX IF NOT EXISTS idx_'+t['name']+'_'+str(ix)+' ON '+full+'('+','.join(cols)+');')
 pred=' AND '.join(c+"=nullif(current_setting('jadera."+c+"',true),'')::uuid" for c in s)
 for n,cmd,expr in [('scope_read','SELECT','USING('+pred+')'),('scope_insert','INSERT','WITH CHECK('+pred+')'),('scope_update','UPDATE','USING('+pred+') WITH CHECK('+pred+')')]:sql+=['DROP POLICY IF EXISTS '+n+' ON '+full+';','CREATE POLICY '+n+' ON '+full+' FOR '+cmd+' TO bidproposal_svc '+expr+';']
 sql+=['ALTER TABLE '+full+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE '+full+' FORCE ROW LEVEL SECURITY;','REVOKE ALL ON '+full+' FROM PUBLIC,bidproposal_svc;','GRANT SELECT,INSERT ON '+full+' TO bidproposal_svc;']
 if writable:sql.append('GRANT UPDATE('+writable+') ON '+full+' TO bidproposal_svc;')
 sql+=['DROP TRIGGER IF EXISTS protect_row ON '+full+';',"CREATE TRIGGER protect_row BEFORE UPDATE OR DELETE ON "+full+" FOR EACH ROW EXECUTE FUNCTION execution.protect_row('"+t['kind']+"','"+writable+"');"]
sql.append('COMMIT;')
for p,value in [(R/'docs/30-design/assets/r33-closeout-physical-model-2026-12-09.json',json.dumps(m,indent=2)+'\n'),(R/'deploy/database/ddl/incr/0011_jadera_tender_closeout.sql','\n\n'.join(sql)+'\n')]:
 if '--write' in sys.argv:p.write_text(value,encoding='utf-8',newline='\n')
 else:assert '--check' in sys.argv and p.read_text()==value,'R3.3 closeout physical contract drift'
print(json.dumps({'tables':len(m['tables']),'columns':sum(len(t['columns']) for t in m['tables'])}))
