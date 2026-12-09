const definitions = {
    workflow: ['tender_workflows', 'project_id,compilation_version_id,input_fingerprint,analysis_id,basis_revision_id,run_id,policy'],
    unit: ['source_units', 'project_id,source_version_id,parse_revision,anchor,text_hash,text_content'],
    requirement: ['requirements', 'project_id,compilation_version_id,current_revision_id,status'],
    requirementRevision: ['requirement_revisions', 'project_id,compilation_version_id,requirement_id,basis_revision_id,text_content,category,response_scope,input_fingerprint'],
    citation: ['citations', 'project_id,compilation_version_id,requirement_id,requirement_revision_id,source_unit_id,quote,span,quote_hash'],
    issue: ['tender_issues', 'project_id,compilation_version_id,analysis_id,root_key,title,detail,affected_keys,options'],
    decision: ['tender_decisions', 'project_id,compilation_version_id,issue_id,choice,resolution_kind,evidence,note,effects,input_fingerprint,actor_kind,actor_ref'],
    baseline: ['requirement_baselines', 'project_id,compilation_version_id,basis_revision_id,analysis_id,input_fingerprint,set_hash,policy,actor_kind,actor_ref'],
    member: ['baseline_members', 'project_id,compilation_version_id,baseline_id,requirement_id,requirement_revision_id,disposition'],
    outline: ['outline_revisions', 'project_id,compilation_version_id,basis_revision_id,input_fingerprint,coverage_summary'],
    node: ['outline_nodes', 'project_id,compilation_version_id,outline_revision_id,parent_node_id,title,rank,section_spec'],
    link: ['requirement_links', 'project_id,compilation_version_id,outline_revision_id,outline_node_id,requirement_id,requirement_revision_id,relation_kind'],
} as const;
export const tenderSql: Readonly<Record<string, string>> = Object.freeze({
    ...Object.fromEntries(Object.entries(definitions).map(([key, [table, columns]]) => {
        const fields = 'id,tenant_id,workspace_id,product_id,org_id,' + columns;
        return ['tdInsert_' + key, 'INSERT INTO proposal.' + table + '(' + fields + ') SELECT ' + fields + ' FROM jsonb_populate_record(NULL::proposal.' + table + ',$1::jsonb) RETURNING *'];
    })),
    tdWorkflow: 'SELECT *,revision::text AS rev FROM proposal.tender_workflows WHERE project_id=$1 AND compilation_version_id=$2',
    tdLock: 'SELECT *,revision::text AS rev FROM proposal.tender_workflows WHERE project_id=$1 AND compilation_version_id=$2 FOR UPDATE',
    tdWorkflowSet: 'UPDATE proposal.tender_workflows SET run_id=$3,revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',
    tdWorkflowReset: 'UPDATE proposal.tender_workflows SET input_fingerprint=$3,analysis_id=$4,basis_revision_id=$5,run_id=NULL,baseline_id=NULL,outline_revision_id=NULL,policy=$6::jsonb,revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',
    tdBaselineSet: 'UPDATE proposal.tender_workflows SET baseline_id=$3,revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',
    tdOutlineSet: 'UPDATE proposal.tender_workflows SET outline_revision_id=$3,revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',
    tdVersionOutline: 'UPDATE proposal.compilation_versions SET current_outline_revision_id=$3,revision=revision+1 WHERE project_id=$1 AND id=$2',
    tdInvalidateSet: 'UPDATE proposal.tender_workflows SET baseline_id=NULL,outline_revision_id=NULL,revision=revision+1 WHERE project_id=$1 AND compilation_version_id=$2',
    tdHistoryBaselines: 'SELECT id,set_hash,created_at FROM proposal.requirement_baselines WHERE project_id=$1 AND compilation_version_id=$2 ORDER BY created_at DESC',
    tdHistoryOutlines: 'SELECT id,revision_no::text,coverage_summary,created_at FROM proposal.outline_revisions WHERE project_id=$1 AND compilation_version_id=$2 ORDER BY revision_no DESC',
    tdHistoryRequirements: 'SELECT * FROM proposal.requirement_revisions WHERE project_id=$1 AND compilation_version_id=$2 AND id=ANY($3::uuid[]) ORDER BY id',
    tdHistoryCitations: 'SELECT c.*,u.anchor,u.text_content AS source_text,sv.file_version_id FROM proposal.citations c JOIN proposal.source_units u ON u.id=c.source_unit_id JOIN proposal.source_versions sv ON sv.id=u.source_version_id WHERE c.project_id=$1 AND c.compilation_version_id=$2 AND c.requirement_revision_id=ANY($3::uuid[]) ORDER BY c.id',
    tdPending: "SELECT r.id FROM execution.runs r JOIN proposal.tender_workflows w ON w.run_id=r.id JOIN execution.goals g ON g.id=r.goal_id JOIN execution.authorizations a ON a.id=g.authorization_id WHERE a.subject_kind=current_setting('jadera.actor_kind') AND a.subject_ref=current_setting('jadera.actor_ref') AND r.active_slot AND r.observed_state IN ('queued','running','verifying','waiting_retry','reconciling') LIMIT 1",
    tdConfirmedStatus: "UPDATE proposal.compilation_versions SET status='requirements_confirmed',revision=revision+1 WHERE project_id=$1 AND id=$2",
    tdUnits: 'SELECT * FROM proposal.source_units WHERE project_id=$1 AND source_version_id=$2 AND parse_revision=1 ORDER BY unit_no',
    tdRequirements: "SELECT r.id AS requirement_id,r.status,rr.* FROM proposal.requirements r JOIN proposal.requirement_revisions rr ON rr.id=r.current_revision_id WHERE r.project_id=$1 AND r.compilation_version_id=$2 AND rr.response_scope->>'analysisId'=$3 ORDER BY r.requirement_no",
    tdCitations: "SELECT c.* FROM proposal.citations c JOIN proposal.requirement_revisions rr ON rr.id=c.requirement_revision_id WHERE c.project_id=$1 AND c.compilation_version_id=$2 AND rr.response_scope->>'analysisId'=$3",
    tdIssues: 'SELECT i.*,d.id AS decision_id,d.choice,d.resolution_kind,d.evidence,d.note,d.effects,d.actor_kind,d.actor_ref FROM proposal.tender_issues i LEFT JOIN proposal.tender_decisions d ON d.issue_id=i.id WHERE i.project_id=$1 AND i.compilation_version_id=$2 AND i.analysis_id=$3 ORDER BY i.created_at,i.id',
    tdBaseline: 'SELECT * FROM proposal.requirement_baselines WHERE project_id=$1 AND compilation_version_id=$2 AND id=$3',
    tdMembers: 'SELECT * FROM proposal.baseline_members WHERE project_id=$1 AND compilation_version_id=$2 AND baseline_id=$3',
    tdNodes: 'SELECT * FROM proposal.outline_nodes WHERE project_id=$1 AND compilation_version_id=$2 AND outline_revision_id=$3 ORDER BY rank,id',
    tdLinks: 'SELECT * FROM proposal.requirement_links WHERE project_id=$1 AND compilation_version_id=$2 AND outline_revision_id=$3',
    tdRequirementUpdate: 'UPDATE proposal.requirements SET current_revision_id=$3,status=$4,revision=revision+1 WHERE project_id=$1 AND id=$2',
});
export function tenderAction(key: string): string | undefined {
    return Object.hasOwn(tenderSql, key) ? (/^tdInsert_|Set$|Reset$|Update$|tdVersionOutline|tdConfirmedStatus/.test(key) ? 'project.write' : 'project.read') : undefined;
}
