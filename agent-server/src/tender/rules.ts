import { createHash } from 'node:crypto';
import { CloudError } from '../errors.js';
import { data, digest, type Data } from '../execution/contracts.js';
export const METHOD = 'jadera-tender-1';
export interface Unit {
    id: string;
    sourceVersionId: string;
    text: string;
    hash: string;
    anchor: Data;
}
export function sourceReadability(units: readonly Unit[]) {
    return units.filter(u => u.text.includes('\uFFFD') || /^\s*!\[[^\]]*\]\([^\n]+\)\s*$/.test(u.text)).map(u => ({unitId:u.id,sourceVersionId:u.sourceVersionId,anchor:u.anchor,blockingStage:'requirements',reason:u.text.includes('\uFFFD')?'解析文本包含无法识别的字符，请核对原件并补齐可读文本':'该区间只有图片，尚无可核验文字，需要OCR能力或可读原文'}));
}
export interface Citation {
    unitId: string;
    quote: string;
    start: number;
    end: number;
    hash: string;
}
export interface Requirement {
    key: string;
    text: string;
    category: string;
    scope: 'included' | 'excluded' | 'uncertain';
    citations: Citation[];
}
export interface Issue {
    key: string;
    title: string;
    detail: string;
    requirements: string[];
    options: string[];
}
export interface Extraction {
    requirements: Requirement[];
    issues: Issue[];
}
export const textHash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const fail = (): never => {
    throw new CloudError('CAPABILITY_PROTOCOL');
};
function fields(raw: unknown, keys: string[]): Data {
    const v = data(raw);
    if (Object.keys(v).sort((a, b) => a.localeCompare(b, 'en')).join() !== keys.sort((a, b) => a.localeCompare(b, 'en')).join()) {
        fail();
    }
    return v;
}
function text(v: unknown, max: number) {
    if (typeof v !== 'string' || !v.trim() || v.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)) {
        return fail();
    }
    return v.trim();
}
function key(v: unknown) {
    const s = text(v, 64);
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(s)) {
        fail();
    }
    return s;
}
function list(v: unknown, max: number): unknown[] {
    if (!Array.isArray(v) || v.length > max) {
        fail();
    }
    return v as unknown[];
}
export function derivedUnits(sourceVersionId: string, markdown: string): Omit<Unit, 'id'>[] {
    if (!markdown.trim() || Buffer.byteLength(markdown) > 262144) {
        throw new CloudError('DOCUMENT_FORMAT_INVALID');
    }
    const lines = markdown.replaceAll('\r\n', '\n').split('\n');
    const out: Omit<Unit, 'id'>[] = [];
    let start = 0, part: string[] = [];
    const flush = () => {
        if (!part.join('\n').trim()) {
            part = [];
            return;
        }
        const value = part.join('\n');
        out.push({ sourceVersionId, text: value, hash: textHash(value), anchor: { kind: 'derived-markdown-lines', startLine: start + 1, endLine: start + part.length, parser: 'markitdown-1.0.0', originalPage: false } });
        part = [];
    };
    for (let i = 0; i < lines.length; i++) {
        if (part.length && (lines[i] === '' || part.join('\n').length + lines[i]!.length > 1800)) {
            flush();
        }
        if (!part.length) {
            start = i;
        }
        if (lines[i] !== '' || part.length) {
            part.push(lines[i]!);
        }
    }
    flush();
    if (!out.length || out.length > 500) {
        throw new CloudError('DOCUMENT_FORMAT_INVALID');
    }
    return out;
}
/** Map a rendered Markdown quote back to an unambiguous span in the stored text. */
function markdownQuoteSpan(source: string, quote: string) {
    const escapes: number[] = [];
    const rendered = source.replace(/\\([\\*_|])/g, (_escape, character: string, offset: number) => {
        escapes.push(offset - escapes.length);
        return character;
    });
    const start = rendered.indexOf(quote);
    if (start < 0 || rendered.indexOf(quote, start + 1) >= 0) return null;
    const end = start + quote.length;
    return {
        start: start + escapes.filter(offset => offset < start).length,
        end: end + escapes.filter(offset => offset < end).length,
    };
}

export function cite(raw: unknown, units: readonly Unit[]): Citation {
    const c = fields(raw, ['unitId', 'quote']), unit = units.find(u => u.id === c.unitId), quote = text(c.quote, 800);
    if (!unit || unit.hash !== textHash(unit.text)) {
        return fail();
    }
    const start = unit.text.indexOf(quote);
    const span = start >= 0 ? { start, end: start + quote.length }
        : unit.anchor.kind === 'derived-markdown-lines' ? markdownQuoteSpan(unit.text, quote) : null;
    if (!span) return fail();
    const exactQuote = text(unit.text.slice(span.start, span.end), 800);
    return { unitId: unit.id, quote: exactQuote, ...span, hash: textHash(exactQuote) };
}
/** A semantic claim is never enough: every retained requirement has an exact quote. */
export function extraction(raw: unknown, units: readonly Unit[]): Extraction {
    const v = fields(raw, ['requirements', 'issues']);
    const seen = new Set<string>();
    const requirements = list(v.requirements, 200).map(raw => {
        const r = fields(raw, ['key', 'text', 'category', 'scope', 'citations']), k = key(r.key);
        if (seen.has(k)) {
            fail();
        }
        seen.add(k);
        if (!['technical', 'business', 'qualification', 'scoring', 'delivery', 'format', 'other'].includes(String(r.category)) || !['included', 'excluded', 'uncertain'].includes(String(r.scope))) {
            fail();
        }
        const citations = list(r.citations, 8).map(c => cite(c, units));
        if (!citations.length) {
            fail();
        }
        return { key: k, text: text(r.text, 1200), category: String(r.category), scope: r.scope as Requirement['scope'], citations };
    });
    if (!requirements.length) {
        fail();
    }
    const roots = new Map<string, Issue>();
    for (const raw of list(v.issues, 30)) {
        const i = fields(raw, ['key', 'title', 'detail', 'requirements', 'options']), k = key(i.key), refs = list(i.requirements, 200).map(key), options = list(i.options, 6).map(x => text(x, 180));
        if (!refs.length || refs.some(r => !seen.has(r)) || options.length < 2 || new Set(options).size !== options.length) {
            fail();
        }
        const detail=text(i.detail,1400), title=text(i.title,160);
        const scopes=[...new Set(requirements.filter(r=>refs.includes(r.key)).map(r=>r.scope))].sort((a,b)=>a.localeCompare(b,'en'));
        const signature=digest({key:k,detail,options,scopes});
        const issue={key:k.slice(0,24)+'_'+signature.slice(0,32),title,detail,requirements:[...new Set(refs)],options};
        const old=roots.get(signature);
        if(old)old.requirements=[...new Set([...old.requirements,...refs])];
        else roots.set(signature,issue);
    }
    for (const r of requirements) {
        if (r.scope === 'uncertain' && ![...roots.values()].some(i => i.requirements.includes(r.key))) {
            fail();
        }
    }
    // Every original obligation remains addressable; grouping is an appended relation.
    return { requirements, issues: [...roots.values()] };
}
export interface Node {
    key: string;
    parent: string | null;
    title: string;
    pages: number;
    requirements: string[];
    purpose: string;
}
export function planning(raw: unknown, requirements: readonly {
    id: string;
}[], targetPages: number, priorKeys: readonly string[] = []): Node[] {
    const v = fields(raw, ['nodes']);
    const keys = new Set<string>();
    const nodes = list(v.nodes, 100).map(raw => {
        const n = fields(raw, ['key', 'parent', 'title', 'pages', 'requirements', 'purpose']), k = key(n.key);
        if (keys.has(k)) {
            fail();
        }
        keys.add(k);
        if (n.parent !== null && typeof n.parent !== 'string' || !Number.isInteger(n.pages) || Number(n.pages) < 0 || Number(n.pages) > 10000) {
            fail();
        }
        const refs = list(n.requirements, 200).map(x => text(x, 64));
        if (new Set(refs).size !== refs.length || refs.some(r => !requirements.some(x => x.id === r))) {
            fail();
        }
        return { key: k, parent: n.parent as string | null, title: text(n.title, 160), pages: Number(n.pages), requirements: refs, purpose: text(n.purpose, 800) };
    });
    if (!nodes.length || nodes.reduce((n, x) => n + x.pages, 0) !== targetPages || requirements.some(r => !nodes.some(n => n.requirements.includes(r.id)))) {
        fail();
    }
    for (const n of nodes) {
        const visited = new Set([n.key]);
        let p = n.parent;
        while (p !== null) {
            const parent = nodes.find(x => x.key === p);
            if (!parent || visited.has(p)) {
                return fail();
            }
            visited.add(p);
            p = parent.parent;
        }
    }
    // A user editing an existing plan cannot silently erase stable identities.
    if (priorKeys.length && priorKeys.some(k => !keys.has(k))) {
        throw new CloudError('INPUT_STALE');
    }
    return nodes;
}
export function basisFingerprint(binding: Data, version: Data) {
    return digest({ basis: binding.basisRevisionId, main: binding.mainSourceVersionId, scope: { mode: version.scopeMode, lot: version.lot }, method: METHOD });
}
export function planningFingerprint(config: Data) {
    return digest({ requirements: config.requirements, bidder: config.bidder, authorizedRepresentative: config.authorizedRepresentative });
}
/** Only an explicit v2 container role authorizes removing a model roll-up. */
export function reconcilePlanningBudget(raw: Data, targetPages: number) {
    if (!Array.isArray(raw.nodes)) return fail();
    const nodes = raw.nodes.map(n => data(n));
    if (nodes.some(n=>!Number.isSafeInteger(n.pages)||Number(n.pages)<0)) return fail();
    const originalTotal = nodes.reduce((sum,n)=>sum+Number(n.pages),0);
    if (originalTotal === targetPages) return {value:raw,correction:null};
    if (raw.schemaVersion !== 2 || !nodes.some(n=>n.role==='container')) return fail();
    const adjusted=nodes.map(n=>n.role==='container'?{...n,pages:0}:n);
    if(adjusted.reduce((sum,n)=>sum+Number(n.pages),0)!==targetPages)return fail();
    return { value:data({...raw,nodes:adjusted}),correction:data({kind:'explicit_container_rollup',originalTotal,targetPages,parents:nodes.filter(n=>n.role==='container'&&Number(n.pages)>0).map(n=>({key:n.key,originalPages:n.pages,allocatedPages:0}))}) };
}
export function reviewedPlanning(raw: unknown, issues: readonly {
    id: string;
}[], units: readonly Unit[], requirements: readonly {
    id: string;
}[], pages: number, aliases: ReadonlyMap<string, string>) {
    const value = fields(raw, ['reviews', 'nodes']);
    const reviews = reviewDecisions(value.reviews, issues, units, aliases);
    const nodes = planning({ nodes: value.nodes }, requirements, pages);
    return { reviews, nodes };
}
function reviewDecisions(raw: unknown, issues: readonly {
    id: string;
}[], units: readonly Unit[], aliases: ReadonlyMap<string, string>) {
    const seen = new Set<string>();
    const reviews = list(raw, 30).map(v => {
        const r = fields(v, ['issueId', 'disposition', 'reason', 'citations']), issueId = text(r.issueId, 64);
        if (seen.has(issueId) || !issues.some(i => i.id === issueId) || !['source_warning', 'deferred', 'needs_input'].includes(String(r.disposition))) {
            return fail();
        }
        seen.add(issueId);
        const citations = list(r.citations, 3).map(v => {
            const c = fields(v, ['unitId', 'quote']);
            return cite({ unitId: aliases.get(String(c.unitId)) ?? c.unitId, quote: c.quote }, units);
        });
        if (!citations.length) {
            return fail();
        }
        return { issueId, disposition: String(r.disposition), reason: text(r.reason, 320), citations };
    });
    if (issues.some(i => !seen.has(i.id))) {
        return fail();
    }
    return reviews;
}
/** Corrections append revisions; they cannot alter scope, category or business choices. */
export function reviewedRequirements(raw: unknown, issues: readonly {
    id: string;
}[], units: readonly Unit[], requirements: readonly {
    id: string;
}[], aliases: ReadonlyMap<string, string>) {
    const versioned = data(raw);
    const value = fields(raw, versioned.schemaVersion === 2 ? ['schemaVersion','repairs','reviews','relations'] : ['repairs', 'reviews']), seen = new Set<string>();
    const repairs = list(value.repairs, 8).map(v => {
        const r = fields(v, ['requirementId', 'text', 'citations']), requirementId = text(r.requirementId, 64);
        if (seen.has(requirementId) || !requirements.some(x => x.id === requirementId)) {
            return fail();
        }
        seen.add(requirementId);
        const citations = list(r.citations, 8).map(v => {
            const c = fields(v, ['unitId', 'quote']);
            return cite({ unitId: aliases.get(String(c.unitId)) ?? c.unitId, quote: c.quote }, units);
        });
        if (!citations.length) {
            return fail();
        }
        return { requirementId, text: text(r.text, 1200), citations };
    });
    const relations = value.schemaVersion===2 ? list(value.relations,30).map(v=>{const r=fields(v,['from','to','kind','reason']);if(!requirements.some(x=>x.id===r.from)||!requirements.some(x=>x.id===r.to)||!['equivalent','contains','related','conflict'].includes(String(r.kind)))return fail();return {from:text(r.from,64),to:text(r.to,64),kind:text(r.kind,32),reason:text(r.reason,800)};}):[];
    return { repairs, reviews: reviewDecisions(value.reviews, issues, units, aliases), relations };
}
