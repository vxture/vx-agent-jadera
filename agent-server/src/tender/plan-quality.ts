import { CloudError } from '../errors.js';
import { data, type Data } from '../execution/contracts.js';
import { planning, type Node } from './rules.js';

export const RESPONSE_KINDS = ['method', 'proof', 'declaration', 'form', 'commitment', 'price'] as const;
export type ResponseKind = typeof RESPONSE_KINDS[number];
export interface Response { requirementId: string; kind: ResponseKind; detail: string }
export interface Gap { key: string; detail: string; kind: 'fact' | 'decision'; blockingStage: 'writing' | 'release'; requirements: string[]; materialVersionId: string | null; classification?:'implementation_prerequisite' }
export interface QualityNode extends Node { role: 'container' | 'content' | 'legacy'; minPages: number; responses: Response[]; gaps: Gap[] }
export interface PlanRequirement { id: string; category?: string; text?: string }
const fail = (): never => { throw new CloudError('CONTRACT_INVALID'); };
const exact = (v: Data, keys: string) => { if (Object.keys(v).sort((a, b) => a.localeCompare(b, 'en')).join() !== keys) fail(); };
const short = (x: unknown, max = 800): string => typeof x === 'string' && !!x.trim() && x.length <= max ? x.trim() : fail();
const array = (x: unknown, max: number): unknown[] => Array.isArray(x) && x.length <= max ? x : fail();
export function qualityPlan(raw: unknown, requirements: readonly PlanRequirement[], targetPages: number): QualityNode[] {
    const value = data(raw);
    if (value.schemaVersion !== 2) return planning(raw, requirements, targetPages).map(n => ({ ...n, role: 'legacy', minPages: 0, responses: [], gaps: [] }));
    exact(value, 'nodes,schemaVersion');
    const nodes = array(value.nodes, 100).map(v => {
        const n = data(v); exact(n, 'gaps,key,minPages,pages,parent,purpose,requirements,responses,role,title');
        if (!['container', 'content'].includes(String(n.role)) || !Number.isSafeInteger(n.minPages) || Number(n.minPages)>10000 || Number(n.minPages) < (n.role === 'content' ? 1 : 0)) fail();
        const refs = array(n.requirements, 200).map(x => short(x, 64));
        const responses = array(n.responses, 200).map(v => { const r = data(v); exact(r, 'detail,kind,requirementId'); if (!RESPONSE_KINDS.includes(r.kind as ResponseKind) || !refs.includes(String(r.requirementId))) fail(); return { requirementId: short(r.requirementId, 64), kind: r.kind as ResponseKind, detail: short(r.detail) }; });
        const gaps = array(n.gaps, 50).map(v => { const g = data(v); exact(g, 'blockingStage,detail,key,kind,materialVersionId,requirements'); if (!['fact', 'decision'].includes(String(g.kind)) || !['writing', 'release'].includes(String(g.blockingStage)) || g.materialVersionId !== null && !/^[0-9a-f-]{36}$/.test(String(g.materialVersionId))) fail(); const affected = array(g.requirements, 200).map(x => short(x, 64)); if (!affected.length || affected.some(x => !refs.includes(x))) fail(); return { key: short(g.key, 64), detail: short(g.detail), kind: g.kind as Gap['kind'], blockingStage: g.blockingStage as Gap['blockingStage'], requirements: affected, materialVersionId: g.materialVersionId as string | null }; });
        if (new Set(gaps.map(g => g.key)).size !== gaps.length || new Set(responses.map(r => r.requirementId + ':' + r.kind)).size !== responses.length) fail();
        return { key:n.key,parent:n.parent,title:n.title,purpose:n.purpose,pages:n.pages,role:n.role,minPages:n.minPages,requirements: refs, responses, gaps };
    });
    const base = planning({ nodes: nodes.map(n => ({ key: n.key, parent: n.parent, title: n.title, purpose: n.purpose, requirements: n.requirements, pages: n.pages })) }, requirements, targetPages);
    return base.map((n, i) => {
        const q = nodes[i]!;
        if (q.role === 'container' ? n.pages !== 0 || q.minPages !== 0 || n.requirements.length !== 0 || q.responses.length !== 0 || q.gaps.length !== 0 || !base.some(c => c.parent === n.key) : false) fail();
        return { ...n, role: q.role as QualityNode['role'], minPages: Number(q.minPages), responses: q.responses, gaps: q.gaps };
    });
}
const allowed: Readonly<Record<string, readonly ResponseKind[]>> = { technical: ['method', 'proof', 'commitment'], qualification: ['proof', 'declaration', 'form'], business: ['commitment', 'declaration', 'proof'], scoring: ['method', 'proof', 'price'], delivery: ['method', 'commitment'], format: ['form', 'declaration'], other: RESPONSE_KINDS };
export function coverageQuality(nodes: readonly QualityNode[], requirements: readonly PlanRequirement[]) {
    const gaps: { requirementId: string; reason: string }[] = [];
    for (const r of requirements) {
        const expected = /价格|报价|计价/.test(r.text??'') ? ['price'] : allowed[r.category??'other']??[];
        const links = nodes.flatMap(n => n.responses.filter(x => x.requirementId === r.id).map(response => ({ n, response })));
        if (!links.some(({ n, response }) => n.role === 'content' && expected.includes(response.kind) && response.detail.length >= 6 && !/^(响应要求|满足要求|见技术方案|响应已确认要求|同上)[。.!！\s]*$/.test(response.detail))) gaps.push({ requirementId: r.id, reason: '尚缺与条款类别匹配的具体响应用途' });
        const meanings=links.map(x=>x.response.kind+':'+x.response.detail.replace(/\s+/g,''));
        if(new Set(meanings).size!==meanings.length)gaps.push({requirementId:r.id,reason:'多章节重复同一响应说明，需说明各自响应位置与职责'});
    }
    return gaps;
}
export function pageFeasibility(nodes: readonly QualityNode[], target: number) {
    const minimum = nodes.reduce((s, n) => s + n.minPages, 0), allocated = nodes.reduce((s, n) => s + n.pages, 0);
    return { minimum, target, allocated, feasible: Number.isSafeInteger(target) && target >= minimum && allocated === target && nodes.every(n=>n.pages>=n.minPages), choices: target < minimum ? ['增加目标篇幅', '调整兼容章节结构并保留全部义务'] : [] };
}
export interface Lineage { from: string; to: string; operation: 'split' | 'merge' }
/** New identities are mandatory for real split/merge. Every removed/new identity participates. */
export function validateLineage(raw: unknown, prior: readonly string[], next: readonly string[]): Lineage[] {
    const edges = array(raw ?? [], 200).map(v => { const e = data(v); exact(e, 'from,operation,to'); const from = short(e.from, 64), to = short(e.to, 64); if (!['split', 'merge'].includes(String(e.operation)) || !prior.includes(from) || next.includes(from) || !next.includes(to) || prior.includes(to)) fail(); return { from, to, operation: e.operation as Lineage['operation'] }; });
    if (new Set(edges.map(e => e.from + ':' + e.to)).size !== edges.length) fail();
    if (prior.some(k => !next.includes(k) && !edges.some(e => e.from === k)) || next.some(k => !prior.includes(k) && !edges.some(e => e.to === k))) throw new CloudError('INPUT_STALE');
    for (const e of edges) {
        if (e.operation === 'split' ? edges.filter(x => x.from === e.from).length < 2 || edges.filter(x => x.to === e.to).length !== 1 : edges.filter(x => x.to === e.to).length < 2 || edges.filter(x => x.from === e.from).length !== 1) fail();
        if (edges.some(x => (x.from === e.from || x.to === e.to) && x.operation !== e.operation)) fail();
    }
    return edges;
}
