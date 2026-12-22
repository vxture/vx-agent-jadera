import assert from 'node:assert/strict';

const same=(a,b,fields)=>fields.map(f=>a+'.'+f+'='+b+'.'+f).join(' AND ');
const scoped=['tenant_id','workspace_id','product_id'],project=[...scoped,'project_id'];
const artifactJoin=alias=>' JOIN execution.artifacts a ON '+same(alias,'a',project)+' AND a.id='+alias+'.'+(['f','d'].includes(alias)?'evidence_artifact_id':'artifact_id')+' JOIN execution.runs r ON '+same('a','r',project)+' AND r.id=a.run_id JOIN execution.goals g ON '+same('r','g',project)+' AND g.id=r.goal_id';
const checks=[
 ...[['chapter_revision_version','proposal.chapter_revisions','c'],['candidate_version','proposal.writing_candidates','c'],['review_version','proposal.writing_reviews','c'],['finding_version','proposal.findings','f'],['disposition_version','proposal.writing_dispositions','d']].map(([key,table,alias])=>`SELECT '${key}' AS check_key,'error' AS severity,${alias}.id FROM ${table} ${alias}${artifactJoin(alias)} WHERE ${alias}.compilation_version_id<>g.compilation_version_id`),
 `SELECT 'adoption_chapter','error',d.id FROM proposal.writing_adoptions d JOIN proposal.writing_candidates c ON ${same('d','c',project)} AND c.id=d.candidate_id WHERE (d.compilation_version_id,d.chapter_id) IS DISTINCT FROM (c.compilation_version_id,c.chapter_id)`,
 `SELECT 'delivery_input','error',m.id FROM document.delivery_manifests m JOIN document.deliveries d ON ${same('m','d',project)} AND d.id=m.delivery_id WHERE m.input_manifest_id<>d.input_manifest_id`,
 `SELECT 'approval_manifest_hash','error',a.id FROM document.formal_approvals a JOIN document.delivery_manifests m ON ${same('a','m',project)} AND m.id=a.delivery_manifest_id WHERE a.manifest_hash<>m.manifest_hash`,
 `SELECT 'outline_head','error',v.id FROM proposal.compilation_versions v JOIN proposal.tender_workflows w ON ${same('v','w',project)} AND w.compilation_version_id=v.id WHERE w.basis_revision_id=v.current_basis_revision_id AND w.outline_revision_id IS DISTINCT FROM v.current_outline_revision_id`,
 `SELECT 'tender_basis_stale','warning',w.id FROM proposal.tender_workflows w JOIN proposal.compilation_versions v ON ${same('w','v',project)} AND v.id=w.compilation_version_id WHERE w.basis_revision_id IS DISTINCT FROM v.current_basis_revision_id`,
];

/** Read-only preflight over the caller's existing trusted PostgreSQL connection.
 * One SQL statement gives one MVCC snapshot even under READ COMMITTED.
 * No automatic repair, new connection, credentials or application dispatch.
 */
export async function inspectContentLinks(client){
 const access=(await client.query("SELECT current_user AS role,current_setting('jadera.tenant_id',true) AS tenant,current_setting('jadera.workspace_id',true) AS workspace,current_setting('jadera.product_id',true) AS product")).rows[0];
 if(access.role==='jadera_svc')assert([access.tenant,access.workspace,access.product].every(x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x)),'Content audit requires an explicit complete service Scope');
 const result=await client.query('WITH issues AS ('+checks.join(' UNION ALL ')+'), ranked AS (SELECT *,row_number() OVER(PARTITION BY check_key ORDER BY id) AS rank FROM issues) SELECT check_key,severity,count(*)::text AS count,(array_agg(id ORDER BY id) FILTER(WHERE rank<=20))::text[] AS ids FROM ranked GROUP BY check_key,severity ORDER BY check_key');
 return {schema:'jadera-content-links/1',scope:access.role==='jadera_svc'?'current_scope':'operator_visibility',healthy:!result.rows.some(r=>r.severity==='error'),findings:result.rows};
}
