import { CloudError } from '../errors.js';
import { data, digest, type Data } from '../execution/contracts.js';

export const SEMANTIC_VERSION = 'jadera-tender-closeout-2';
export interface Obligation {
    id: string;
    text: string;
    category: string;
    scope: Data;
    citations: readonly { unitId: string; hash: string; quote: string }[];
}
export type RelationKind = 'equivalent' | 'contains' | 'related' | 'conflict';
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
/** Lossless fingerprints are deliberately conservative. Similar wording alone is no proof. */
export function hardConstraints(text: string) {
    const value=normalized(text);
    const tokens=value.match(/\d+(?:\.\d+)?(?:%|万元|元|年|月|天|日|小时|份|套|项|包)?|不得|禁止|不允许|不能|不少于|不超过|至少|至多|必须|应当|如果|除非|投标人|采购人|供应商|代理机构|第一标包|第二标包|响应函|报价表|资格附件/g)??[];
    const expressions=value.match(/[^。；;\n]{0,16}[<>≤≥=][^。；;\n]{1,40}|附件[一二三四五六七八九十0-9]+|[<>≤≥=]+/g)??[];
    return [...new Set([...tokens,...expressions])].sort((a,b)=>a.localeCompare(b,'zh-CN'));
}
export function conditionHash(basis: string, r: Obligation) {
    return digest({ basis, revision: r.id, category: r.category, scope: r.scope, constraints: hardConstraints(r.text), citations: r.citations.map(c => ({ unitId: c.unitId, hash: c.hash })).sort((a, b) => (a.unitId + a.hash).localeCompare(b.unitId + b.hash, 'en')) });
}
export function validateRelation(raw: unknown, requirements: readonly Obligation[], basis: string) {
    const v = data(raw);
    if (Object.keys(v).sort((a, b) => a.localeCompare(b, 'en')).join() !== 'from,kind,reason,to' || !['equivalent', 'contains', 'related', 'conflict'].includes(String(v.kind)) || typeof v.reason !== 'string' || !v.reason.trim() || v.reason.length > 800) throw new CloudError('CONTRACT_INVALID');
    const from = requirements.find(r => r.id === v.from), to = requirements.find(r => r.id === v.to);
    if (!from || !to || from.id === to.id) throw new CloudError('INPUT_STALE');
    if (v.kind === 'equivalent' || v.kind === 'contains') {
        if (from.category !== to.category || digest(from.scope) !== digest(to.scope) || digest(hardConstraints(from.text)) !== digest(hardConstraints(to.text))) throw new CloudError('CONTRACT_INVALID');
        // Only exact/contained expressions are automatically provable. Near synonyms stay separate.
        if (v.kind === 'equivalent' ? normalized(from.text) !== normalized(to.text) : !normalized(from.text).includes(normalized(to.text))) throw new CloudError('CONTRACT_INVALID');
    }
    return { from, to, kind: v.kind as RelationKind, reason: v.reason.trim(), conditionHash: digest({ from: conditionHash(basis, from), to: conditionHash(basis, to) }) };
}
/** Root identity binds precise revisions and evidence, never an issue title or upload timestamp. */
export function rootIdentity(basis: string, requirements: readonly Obligation[], conditions: Data) {
    return digest({ basis, conditions, members: requirements.map(r => conditionHash(basis, r)).sort((a, b) => a.localeCompare(b, 'en')) });
}
export function omittedConstraints(summary: string, quotes: readonly string[]) {
    const present = new Set(hardConstraints(summary));
    return [...new Set(quotes.flatMap(q => hardConstraints(q)))].filter(token => !present.has(token));
}
export function automaticCandidates(requirements: readonly Obligation[], basis: string) {
    const candidates: ReturnType<typeof validateRelation>[] = [];
    for (let i = 0; i < requirements.length; i++) for (let j = i + 1; j < requirements.length; j++) {
        const a = requirements[i]!, b = requirements[j]!;
        if (normalized(a.text) !== normalized(b.text)) continue;
        try { candidates.push(validateRelation({ from: a.id, to: b.id, kind: 'equivalent', reason: '原义务逐字一致；保留双方身份和全部引用' }, requirements, basis)); } catch (e) { if (!(e instanceof CloudError)) throw e; }
    }
    return candidates;
}
