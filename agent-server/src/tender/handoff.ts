import { data, digest, type Data } from '../execution/contracts.js';
import { CloudError } from '../errors.js';
import { coverageQuality, pageFeasibility, type QualityNode } from './plan-quality.js';
import { planningFingerprint, textHash } from './rules.js';
import type { Scope } from '../scope.js';
import type { createTenderService } from './service.js';
import {writingGap} from './prerequisites.js';

type View = Awaited<ReturnType<ReturnType<typeof createTenderService>['read']>>;
/** Pure, deterministic R3.4 boundary. No inference, writes, task creation or pointer changes. */
export function writingHandoff(scope: Scope, view: View) {
    const w = view.workflow;
    const requirements = view.requirements.filter(r => r.status === 'adopted');
    const nodes: QualityNode[] = view.nodes.map(n => {
        const s = data(n.section_spec);
        return { key: String(s.logicalKey), parent: view.nodes.find(p => p.id === n.parent_node_id)?.section_spec.logicalKey ?? null, title: String(n.title), pages: Number(s.pages), purpose: String(s.purpose), requirements: view.links.filter(l => l.outline_node_id === n.id).map(l => String(l.requirement_revision_id)), role: s.role ?? 'legacy', minPages: s.minPages ?? 0, responses: s.responses ?? [], gaps: s.gaps ?? [] } as unknown as QualityNode;
    });
    const obligations=requirements.map(r=>({id:String(r.id),category:String(r.category),text:String(r.text_content)}));
    for(const node of nodes)node.gaps=node.gaps.map(g=>writingGap(g,obligations));
    const invalidCitations = view.citations.filter(q => { const u = view.units.find(u => u.id === q.source_unit_id); return !u || u.hash !== textHash(u.text) || u.text.slice(Number(q.span.start), Number(q.span.end)) !== q.quote || textHash(q.quote) !== q.quote_hash; });
    const coverage = coverageQuality(nodes, requirements.map(r => ({ id: r.id, category: String(r.category), text:String(r.text_content) })));
    const feasibility = pageFeasibility(nodes, Number(data(view.config.requirements).targetPages));
    const outline = view.history?.outlines.find(o => o.id === w?.outline_revision_id);
    const summary = data(outline?.coverage_summary ?? {});
    const set = view.members.map(m=>({requirementId:m.requirement_id,revisionId:m.requirement_revision_id,disposition:m.disposition})).sort((a,b)=>String(a.requirementId).localeCompare(String(b.requirementId),'en'));
    const baselineInvalid = !view.baseline || digest(set)!==view.baseline.set_hash || view.members.filter(m=>m.disposition==='included').some(m=>!requirements.some(r=>r.id===m.requirement_revision_id));
    const stale = view.sourceWarnings.length>0 || baselineInvalid || view.stale || !view.baseline || !outline || summary.baselineId !== view.baseline.id || summary.planningFingerprint !== planningFingerprint(view.config) || invalidCitations.length > 0;
    const payload = data({ schemaVersion: 1, contract: 'jadera-writing-handoff-1', scope: { tenantId: scope.tenantId, workspaceId: scope.workspaceId, productId: scope.productId }, projectId: view.project.id, versionId: view.version.id, workflowRevision: w?.rev ?? null, basisRevisionId: w?.basis_revision_id ?? null, sourceWarnings:view.sourceWarnings,materials:view.materials.filter(m=>nodes.some(n=>n.gaps.some(g=>g.materialVersionId===m.file_version_id||g.materialVersionId===m.current_file_version_id))).map(m=>({fileVersionId:m.file_version_id,hash:m.sha256,currentFileVersionId:m.current_file_version_id,currentHash:m.current_hash})), basisEntries:view.basisEntries.map(e=>({sourceVersionId:e.source_version_id,role:e.adoption_role,scope:e.effective_scope})), sourceRelations:view.sourceRelations.map(e=>({from:e.from_source_version_id,to:e.to_source_version_id,kind:e.relation})), sources: view.sources.map(s => ({ sourceVersionId: s.source_version_id, fileVersionId: s.file_version_id, hash: s.sha256, purpose: s.purpose })), baseline: view.baseline ? { id: view.baseline.id, setHash: view.baseline.set_hash, members:set, policy: view.baseline.policy } : null, requirements: requirements.map(r => ({ id: r.requirement_id, revisionId: r.id, text: r.text_content, category: r.category, scope: r.response_scope, citations: view.citations.filter(q => q.requirement_revision_id === r.id).map(q => ({ unitId: q.source_unit_id, quote: q.quote, span: q.span, hash: q.quote_hash, anchor: view.units.find(u => u.id === q.source_unit_id)?.anchor })) })), decisions: view.issues.map(i => ({ id: i.id, title: i.title, affectedKeys: i.affected_keys, rootHash:i.rootHash??null, applicable: !!i.decision_id, choice: i.choice, kind: i.resolution_kind, evidence: i.evidence, note: i.note, actor: { kind: i.actor_kind, ref: i.actor_ref } })), relations: view.relations.map(r=>({id:r.id,from:r.from_revision_id,to:r.to_revision_id,kind:r.relation_kind,event:r.event_kind,prior:r.prior_relation_id,conditionHash:r.condition_hash,applicable:!view.stale&&r.event_kind==='link'&&!view.relations.some(u=>u.prior_relation_id===r.id)&&requirements.some(q=>q.id===r.from_revision_id)&&requirements.some(q=>q.id===r.to_revision_id),reason:r.reason,actor:{kind:r.actor_kind,ref:r.actor_ref}})), outlineRevisionId: w?.outline_revision_id ?? null, nodes, lineage: view.lineage.map(e=>({fromOutlineId:e.from_outline_id,fromNodeId:e.from_node_id,toOutlineId:e.to_outline_id,toNodeId:e.to_node_id,operation:e.operation,actor:{kind:e.actor_kind,ref:e.actor_ref}})), coverage, feasibility, stale },4194304);
    const preflight = nodes.filter(n => n.role !== 'container').map(n => {
        const reasons: string[] = [];
        if (stale) reasons.push('依据、需求或目录已变化，需重新核对');
        if (n.role === 'legacy') reasons.push('历史规划未声明正文角色与响应用途');
        if (!feasibility.feasible) reasons.push('篇幅目标不可行');
        if (coverage.some(g => n.requirements.includes(g.requirementId))) reasons.push('缺少具体响应方式');
        if (view.issues.some(i => !i.decision_id && requirements.some(r => n.requirements.includes(r.id) && i.affected_keys.includes(r.response_scope.key)))) reasons.push('存在影响本章的实质决定');
        if(n.gaps.some(g=>g.materialVersionId!==null&&!view.materials.some(m=>m.current_file_version_id===g.materialVersionId)))reasons.push('引用资料版本已变化或不再属于本版，请重新核对');
        reasons.push(...n.gaps.filter(g => g.blockingStage === 'writing').map(g => g.detail));
        return { key: n.key, state: stale ? 'stale' : reasons.length ? 'waiting' : 'writable', reasons, releaseGaps: n.gaps.filter(g => g.blockingStage === 'release') };
    });
    return { payload, hash: digest({payload,preflight}), preflight };
}
/** Read-only consumer fixture repeats trust checks; a matching hash alone grants no authority. */
export function verifyWritingHandoff(envelope: ReturnType<typeof writingHandoff>, expected: { scope: Data; projectId: string; versionId: string; basisRevisionId: string; baselineId: string; outlineRevisionId: string; hash:string }) {
    const p = envelope.payload;
    if (digest({payload:p,preflight:envelope.preflight}) !== envelope.hash || p.contract !== 'jadera-writing-handoff-1' || p.schemaVersion !== 1 || envelope.hash!==expected.hash || digest(p.scope) !== digest(expected.scope) || p.projectId !== expected.projectId || p.versionId !== expected.versionId || p.basisRevisionId !== expected.basisRevisionId || data(p.baseline).id !== expected.baselineId || p.outlineRevisionId !== expected.outlineRevisionId) throw new CloudError('INPUT_STALE');
    return envelope.preflight;
}
