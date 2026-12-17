import { CloudError } from '../errors.js';
import { data, digest, type Data } from '../execution/contracts.js';
import { hardConstraints } from '../tender/semantics.js';
export const WRITING_METHOD = 'jadera-writing-1';
export type Claim = 'proposal' | 'source' | 'enterprise' | 'commitment';
export interface Evidence {
    id: string;
    kind: 'source' | 'enterprise' | 'commitment';
    text: string;
    hash: string;
    reference: string;
    unitId: string | null;
    fileVersionId: string | null;
    factId: string | null;
    requirementIds?: readonly string[];
    sourceProfile?: true;
}
export interface WritingRequirement {
    id: string;
    text: string;
    category: string;
}
export interface Block {
    id: string;
    kind: 'heading' | 'paragraph' | 'list' | 'table';
    claim: Claim;
    requirements: string[];
    evidence: string[];
    text?: string;
    level?: number;
    items?: string[];
    columns?: string[];
    rows?: string[][];
}
export interface ChapterContent {
    schemaVersion: 1;
    blocks: Block[];
}
export interface Finding {
    key: string;
    category: 'structure' | 'coverage' | 'evidence' | 'fact' | 'decision' | 'consistency';
    severity: 'info' | 'warning' | 'error' | 'blocking';
    blocks: string[];
    requirements: string[];
    description: string;
}
const fail = (): never => { throw new CloudError('CAPABILITY_PROTOCOL'); };
export function exact(v: Data, keys: readonly string[]) { if (Object.keys(v).sort((a, b) => a.localeCompare(b, 'en')).join() !== [...keys].sort((a, b) => a.localeCompare(b, 'en')).join())
    fail(); }
export const text = (v: unknown, max = 4000): string => typeof v === 'string' && !!v.trim() && v.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]|<\/?(?:script|iframe|object|img)\b/i.test(v) ? v.trim() : fail();
export const list = (v: unknown, max: number): unknown[] => Array.isArray(v) && v.length <= max ? v : fail();
const refs = (v: unknown, allowed: readonly string[]) => { const a = list(v, 200).map(x => text(x, 100)); if (new Set(a).size !== a.length || a.some(x => !allowed.includes(x)))
    fail(); return a; };
export function blockText(b: Block) { return [b.text, ...b.items ?? [], b.columns?.join(' | '), ...b.rows?.map(r => r.join(' | ')) ?? []].filter(Boolean).join('\n'); }
/** Structural input is bounded and detached; source text never supplies executable markup. */
export function chapterContent(raw: unknown, requirements: readonly WritingRequirement[], evidence: readonly Evidence[]): ChapterContent {
    const v = data(raw);
    exact(v, ['schemaVersion', 'blocks']);
    if (v.schemaVersion !== 1)
        fail();
    const ids = new Set<string>();
    const blocks = list(v.blocks, 100).map(raw => {
        const b = data(raw), kind = String(b.kind);
        const fields = ({ heading: ['text', 'level'], paragraph: ['text'], list: ['items'], table: ['columns', 'rows'] } as Record<string, string[]>)[kind];
        if (!fields)
            fail();
        const caption = ['list', 'table'].includes(kind) && b.text !== undefined ? { text: text(b.text, 160) } : {};
        exact(b, ['id', 'kind', 'claim', 'requirements', 'evidence', ...fields!, ...Object.keys(caption)]);
        const id = text(b.id, 64);
        if (!/^[a-z0-9][a-z0-9_-]*$/.test(id) || ids.has(id))
            fail();
        ids.add(id);
        if (!['proposal', 'source', 'enterprise', 'commitment'].includes(String(b.claim)))
            fail();
        const common = { id, kind: kind as Block['kind'], claim: b.claim as Claim, requirements: refs(b.requirements, requirements.map(r => r.id)), evidence: refs(b.evidence, evidence.map(e => e.id)) };
        if (kind === 'heading') {
            if (!Number.isInteger(b.level) || Number(b.level) < 1 || Number(b.level) > 4)
                fail();
            return { ...common, text: text(b.text, 160), level: Number(b.level) };
        }
        if (kind === 'paragraph')
            return { ...common, text: text(b.text) };
        if (kind === 'list') {
            const items = list(b.items, 40).map(x => text(x, 1000));
            if (!items.length)
                fail();
            return { ...common, ...caption, items };
        }
        const columns = list(b.columns, 12).map(x => text(x, 160)), rows = list(b.rows, 80).map(r => list(r, 12).map(x => text(x, 1000)));
        if (!columns.length || !rows.length || rows.some(r => r.length !== columns.length))
            fail();
        return { ...common, ...caption, columns, rows };
    });
    if (!blocks.length || !blocks.some(b => b.kind !== 'heading') || Buffer.byteLength(JSON.stringify(blocks)) > 60000)
        fail();
    return { schemaVersion: 1, blocks };
}
const proceduralClause = /^(?:(?:服务商|供应商|投标人)自行承担|确定成交(?:服务商|供应商)后[，,]|采购性质[：:])/u;
const bidderStatement = /我方|我司|我单位|本公司|本企业|本单位|承诺|保证|第一人称/u;
const asClause = (clause: string) => clause.trim().replace(/[。；;]+$/u, '').replace(/^采购性质为/u, '采购性质：');

/** Reclassify only unchanged, independently cited tender procedure clauses. */
export function normalizeSourceClaims(content: ChapterContent, title: string, evidence: readonly Evidence[]): ChapterContent {
    const blocks = content.blocks.map(block => {
        if (block.kind === 'heading' && block.claim === 'source' && !block.evidence.length && block.text === title)
            return { ...block, claim: 'proposal' as const };
        if (block.kind !== 'paragraph' || block.claim !== 'commitment' || !block.evidence.length || bidderStatement.test(block.text!))
            return block;

        const quotes = block.evidence.map(id => evidence.find(entry => entry.id === id));
        if (quotes.some(quote => quote?.kind !== 'source'))
            return block;
        const source = quotes.map(quote => asClause(quote!.text.replace(/^\s*\d+[.、][ \t]+/u, ''))).sort();
        const body = block.text!.replace(/^(?:响应编制、递交相关费用|成交与合同)[：:]\s*/u, '');
        const clauses = body.split(/[；;\n]/u).map(asClause).sort();
        if (clauses.length !== source.length || !clauses.every((clause, index) => proceduralClause.test(clause) && clause === source[index]))
            return block;
        return { ...block, claim: 'source' as const };
    });
    return blocks.some((block, index) => block !== content.blocks[index]) ? { ...content, blocks } : content;
}

export function deterministicReview(content: ChapterContent, requirements: readonly WritingRequirement[], evidence: readonly Evidence[]): Finding[] {
    const findings: Finding[] = [];
    const add = (category: Finding['category'], description: string, blocks: string[], refs: string[], severity: Finding['severity'] = 'blocking') => findings.push({ key: digest({ category, description, blocks, refs }).slice(0, 32), category, severity, blocks, requirements: refs, description });
    for (const r of requirements) {
        const blocks = content.blocks.filter(b => b.requirements.includes(r.id) && b.kind !== 'heading');
        if (!blocks.length || blocks.every(b => blockText(b).length < 12))
            add('coverage', '缺少该需求的具体正文响应', blocks.map(b => b.id), [r.id]);
        if (r.category === 'format' && !blocks.some(b => b.kind === 'table' || b.claim === 'source'))
            add('coverage', '格式要求尚缺可核对的表格或原文响应', blocks.map(b => b.id), [r.id]);
    }
    for (const b of content.blocks) {
        const value = blockText(b), proof = evidence.filter(e => b.evidence.includes(e.id));
        if (/待补(?:充|齐|材料|信息)|待填写|占位(?:文字|内容|待)|\bTODO\b|\bTBD\b|\[填写/.test(value))
            add('fact', '正文仍含未解决占位', [b.id], b.requirements);
        if (b.claim !== 'proposal' && !proof.some(e => e.kind === b.claim))
            add(b.claim === 'source' ? 'evidence' : 'fact', '事实或承诺缺少对应类型的已授权证据', [b.id], b.requirements);
        if (b.claim === 'proposal' && /我司已|本公司已|具有.{0,12}(资质|认证|业绩)|已完成.{0,12}项目|我方承诺|投标报价为|员工\d+人/.test(value))
            add('fact', '技术建议中混入企业事实或实质承诺', [b.id], b.requirements);
        if (b.claim !== 'proposal') {
            const tokens = new Set(proof.flatMap(e => hardConstraints(e.text)));
            const unsupported = hardConstraints(value).filter(x => !tokens.has(x));
            if (unsupported.length)
                add('evidence', '存在证据未支持的数字、条件或主体：' + unsupported.join('、'), [b.id], b.requirements);
        }
    }
    const seen = new Map<string, string>();
    for (const b of content.blocks) {
        if (b.kind === 'heading')
            continue;
        const h = digest(blockText(b));
        if (seen.has(h))
            add('structure', '正文出现完全重复的块', [seen.get(h)!, b.id], b.requirements, 'error');
        else
            seen.set(h, b.id);
    }
    return findings;
}
export function semanticReview(raw: unknown, content: ChapterContent, requirements: readonly WritingRequirement[]): Finding[] {
    const v = data(raw);
    exact(v, ['coverage', 'findings']);
    const coverage = list(v.coverage, 200).map(x => { const c = data(x); exact(c, ['requirementId', 'result', 'blocks', 'reason']); const id = text(c.requirementId, 100); if (!requirements.some(r => r.id === id) || !['satisfied', 'partial', 'missing'].includes(String(c.result)))
        fail(); return { id, result: String(c.result), blocks: refs(c.blocks, content.blocks.map(b => b.id)), reason: text(c.reason, 600) }; });
    if (coverage.length !== requirements.length || new Set(coverage.map(c => c.id)).size !== coverage.length)
        fail();
    const findings = list(v.findings, 60).map(x => { const f = data(x); exact(f, ['key', 'category', 'severity', 'blocks', 'requirements', 'description']); if (!['structure', 'coverage', 'evidence', 'fact', 'decision', 'consistency'].includes(String(f.category)) || !['info', 'warning', 'error', 'blocking'].includes(String(f.severity)))
        fail(); return { key: text(f.key, 64), category: f.category as Finding['category'], severity: f.severity as Finding['severity'], blocks: refs(f.blocks, content.blocks.map(b => b.id)), requirements: refs(f.requirements, requirements.map(r => r.id)), description: text(f.description, 1200) }; });
    if (new Set(findings.map(f => f.key)).size !== findings.length)
        fail();
    for (const c of coverage)
        if (c.result !== 'satisfied' || !c.blocks.length)
            findings.push({ key: 'coverage-' + c.id, category: 'coverage', severity: 'blocking', blocks: c.blocks, requirements: [c.id], description: c.reason });
    return findings;
}
export const blocking = (findings: readonly Finding[]) => findings.some(f => f.severity === 'error' || f.severity === 'blocking');
export function unitContent(raw: unknown, requirements: readonly WritingRequirement[], evidence: readonly Evidence[], unitIndex?: number) {
    const v = data(raw);
    if (!Array.isArray(v.blocks))
        fail();
    return chapterContent({ ...v, blocks: (v.blocks as unknown[]).filter(x => { const b = data(x); return Array.isArray(b.requirements) && (!b.requirements.length || b.requirements.some(r => requirements.some(q => q.id === r))); }).map(x => { const b = data(x); return { ...b, requirements: (b.requirements as string[]).filter(r => requirements.some(q => q.id === r)), evidence: [...new Set((b.evidence as string[]).filter(r => unitIndex === undefined || !/^u[0-9]+_/.test(r) || r.startsWith('u' + unitIndex + '_')).map(r => evidence.some(q => q.id === r) ? r : r.replace(/^u[0-9]+_/, '')).filter(r => evidence.some(q => q.id === r)))] }; }) }, requirements, evidence);
}
export function repairContent(raw: unknown, prior: ChapterContent, allowedBlocks: readonly string[], requirements: readonly WritingRequirement[], evidence: readonly Evidence[]) {
    const next = chapterContent(raw, requirements, evidence);
    for (const b of prior.blocks)
        if (!allowedBlocks.includes(b.id) && digest(next.blocks.find(n => n.id === b.id) ?? null) !== digest(b))
            fail();
    if (next.blocks.some(b => !prior.blocks.some(p => p.id === b.id) && !b.requirements.some(id => prior.blocks.filter(p => allowedBlocks.includes(p.id)).some(p => p.requirements.includes(id)))))
        fail();
    return next;
}
export function windows<T>(values: readonly T[], size = 4): T[][] { if (!Number.isInteger(size) || size < 1 || size > 4)
    throw new CloudError('CONTRACT_INVALID'); return Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size)); }
