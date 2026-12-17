import { digest, data } from '../execution/contracts.js';
import type { createTenderService, Row } from '../tender/service.js';
import { writingHandoff } from '../tender/handoff.js';
import type { Scope } from '../scope.js';
import {evidenceRequests} from './evidence-gates.js';
import { citedProjectProfile } from './source-profile.js';
import { WRITING_METHOD, type Evidence, type WritingRequirement } from './content.js';
export type TenderView = Awaited<ReturnType<ReturnType<typeof createTenderService>['read']>>;
export interface UnitPlan {
    key: string;
    logicalKey: string;
    chapterId: string;
    index: number;
    count: number;
    title: string;
    outlineRevisionId: string;
    outlineNodeId: string;
    baseRevisionId: string | null;
    basisRevisionId: string;
    nodeHash: string;
    bidder: string;
    requirements: WritingRequirement[];
    evidence: Evidence[];
    purpose: string;
    fingerprint: string;
}
export function nodeHash(node: Row, links: Row[]) { const s = data(node.section_spec); return digest({ logicalKey: s.logicalKey, role: s.role, purpose: s.purpose, minPages: s.minPages, pages: s.pages, responses: s.responses, gaps: s.gaps, requirements: links.filter(l => l.outline_node_id === node.id).map(l => String(l.requirement_revision_id)).sort((a, b) => a.localeCompare(b, 'en')) }); }
export function unitFingerprint(unit: Omit<UnitPlan, 'fingerprint'> | UnitPlan) { return digest({ method: WRITING_METHOD, key: unit.key, logicalKey: unit.logicalKey, chapterId: unit.chapterId, index: unit.index, count: unit.count, baseRevisionId: unit.baseRevisionId, basisRevisionId: unit.basisRevisionId, nodeHash: unit.nodeHash, bidder: unit.bidder, requirements: unit.requirements, evidence: unit.evidence, purpose: unit.purpose }); }
/** Per-unit manifests carry exact permitted quotes, never the whole tender or a private chat. */
export function writingUnits(scope: Scope, tender: TenderView, chapters: Row[], facts: Row[], selected: readonly string[] = []) {
    const original = writingHandoff(scope, tender);
    const preflight = original.preflight.map(p => { const node = tender.nodes.find(n => n.section_spec.logicalKey === p.key), resolved = (node?.section_spec.gaps ?? []).filter((g: {
        kind: string;
        requirements: string[];
        blockingStage: string;
        materialVersionId: string | null;
    }) => g.kind === 'fact' && g.blockingStage === 'writing' && g.requirements.every(id => facts.some(f => f.live && f.subject === tender.config.bidder && Array.isArray(f.requirements) && f.requirements.includes(id) && (!g.materialVersionId || f.file_version_id === g.materialVersionId) && tender.materials.some(m => m.current_file_version_id === f.file_version_id && m.current_hash === f.file_hash)))); const reasons = p.reasons.filter(reason => !resolved.some((g: {
        detail: string;
    }) => g.detail === reason)); return { ...p, reasons, state: p.state === 'stale' ? 'stale' : reasons.length ? 'waiting' : 'writable' }; });
    const handoff = { payload: original.payload, preflight, hash: digest({ payload: original.payload, preflight }) }, out: UnitPlan[] = [];
    for (const node of tender.nodes) {
        const spec = data(node.section_spec), logicalKey = String(spec.logicalKey);
        if (spec.role === 'container' || selected.length && !selected.includes(logicalKey))
            continue;
        const chapter = chapters.find(c => c.logical_key === logicalKey);
        if (!chapter)
            continue;
        const requirements = tender.requirements.filter(r => r.status === 'adopted' && tender.links.some(l => l.outline_node_id === node.id && l.requirement_revision_id === r.id));
        const groups = Array.from({ length: Math.max(1, Math.ceil(requirements.length / 3)) }, (_, i) => requirements.slice(i * 3, (i + 1) * 3));
        for (const [index, req] of groups.entries()) {
            const evidence: Evidence[] = [];
            for (const r of req)
                for (const q of tender.citations.filter(q => q.requirement_revision_id === r.id).sort((a, b) => String(a.quote).length - String(b.quote).length).slice(0, 2)) {
                    if (evidence.some(e => e.reference === q.id))
                        continue;
                    evidence.push({ id: 'q' + (evidence.length + 1), kind: 'source', text: String(q.quote), hash: String(q.quote_hash), reference: q.id, unitId: String(q.source_unit_id), fileVersionId: null, factId: null });
                }
            for (const f of facts.filter(f => f.live && f.subject === tender.config.bidder && Array.isArray(f.requirements) && f.requirements.some((id: unknown) => req.some(r => r.id === id)) && tender.materials.some(m => m.current_file_version_id === f.file_version_id && m.current_hash === f.file_hash))) {
                evidence.push({ id: 'q' + (evidence.length + 1), kind: f.fact_kind as Evidence['kind'], text: String(f.quote), hash: String(f.quote_hash), reference: f.id, unitId: null, fileVersionId: String(f.file_version_id), factId: f.id,requirementIds:f.requirements as string[] });
            }
            for (const requirement of req) {
                const citations = tender.citations.filter(c => c.requirement_revision_id === requirement.id);
                const profiles = citations.flatMap(citation => {
                    const unit = tender.units.find(u => u.id === citation.source_unit_id);
                    const profile = citedProjectProfile(requirement, citation, unit, String(tender.binding.mainSourceVersionId));
                    return profile && unit ? [{ profile, citation, unit }] : [];
                });
                const entry = profiles[0];
                if (entry && profiles.every(other => other.profile.hash === entry.profile.hash))
                    evidence.push({ id: 'q' + (evidence.length + 1), kind: 'source', ...entry.profile,
                        reference: entry.citation.id, unitId: entry.unit.id, fileVersionId: null, factId: null,
                        sourceProfile: true, requirementIds: [requirement.id] });
            }
            const value: Omit<UnitPlan, 'fingerprint'> = { key: logicalKey + '-u' + index, logicalKey, chapterId: chapter.id, index, count: groups.length, title: String(node.title), outlineRevisionId: String(tender.workflow!.outline_revision_id), outlineNodeId: node.id, baseRevisionId: chapter.current_revision_id ?? null, basisRevisionId: String(tender.workflow!.basis_revision_id), nodeHash: nodeHash(node, tender.links), bidder: String(tender.config.bidder), requirements: req.map(r => ({ id: r.id, text: String(r.text_content), category: String(r.category) })), evidence, purpose: String(spec.purpose) };
            out.push({ ...value, fingerprint: unitFingerprint(value) });
        }
    }
    const requests=evidenceRequests(out);
    for(const p of handoff.preflight){const blocked=requests.filter(r=>r.units.some(key=>out.some(u=>u.key===key&&u.logicalKey===p.key)));if(blocked.length){p.reasons=[...p.reasons,...blocked.map(r=>r.reason)];if(p.state!=='stale')p.state='waiting';}}
    const profiles = out.flatMap(unit => unit.evidence.filter(e => e.sourceProfile).map(e => ({unit: unit.key, hash: e.hash})));
    handoff.hash=digest({payload:handoff.payload,preflight:handoff.preflight,...(profiles.length ? {profiles} : {})});
    return { handoff, units: out, evidenceRequests:requests, waiting: handoff.preflight.filter(n => n.state !== 'writable' && (!selected.length || selected.includes(n.key))) };
}
