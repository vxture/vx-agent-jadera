import { CloudError } from '../errors.js';
import { data, type Data } from '../execution/contracts.js';
import { extraction, type Unit } from './rules.js';
/** Split only between immutable source units; never cut a quote or table row. */
export function extractionGroups(units: readonly Unit[]): Unit[][] {
    if (!units.length) {
        throw new CloudError('DOCUMENT_FORMAT_INVALID');
    }
    const bytes = units.map(u => Buffer.byteLength(u.text)), total = bytes.reduce((a, b) => a + b, 0);
    if (units.length <= 60 && total <= 6000) {
        return [[...units]];
    }
    let n = 0, split = 1;
    for (let i = 0; i < units.length - 1; i++) {
        n += bytes[i]!;
        split = i + 1;
        if (n >= total / 2) {
            break;
        }
    }
    return [units.slice(0, split), units.slice(split)];
}
export function mergeExtraction(raw: Data, previous: Data, units: readonly Unit[], aliases: ReadonlyMap<string, string>, prefix: string): Data {
    if (!Array.isArray(raw.requirements) || !Array.isArray(raw.issues)) {
        throw new CloudError('CAPABILITY_PROTOCOL');
    }
    const priorRequirements = Array.isArray(previous.requirements) ? previous.requirements : [], priorIssues = Array.isArray(previous.issues) ? previous.issues : [], priorKeys = new Set(priorRequirements.map(r => String(data(r).key)));
    const requirements = raw.requirements.map(v => {
        const r = data(v);
        if (typeof r.key !== 'string' || !Array.isArray(r.citations)) {
            throw new CloudError('CAPABILITY_PROTOCOL');
        }
        return { ...r, key: prefix + r.key, citations: r.citations.map(c => {
                const cite = data(c);
                if (typeof cite.unitId !== 'string') {
                    throw new CloudError('CAPABILITY_PROTOCOL');
                }
                return { ...cite, unitId: aliases.get(cite.unitId) ?? cite.unitId };
            }) };
    });
    const issues = raw.issues.map(v => {
        const i = data(v);
        if (!Array.isArray(i.requirements) || i.requirements.some(k => typeof k !== 'string')) {
            throw new CloudError('CAPABILITY_PROTOCOL');
        }
        return { ...i, requirements: i.requirements.map(k => priorKeys.has(String(k)) ? k : prefix + String(k)) };
    });
    const combined = data({ requirements: [...priorRequirements, ...requirements], issues: [...priorIssues, ...issues] });
    extraction(combined, units);
    return combined;
}
/** Wire aliases shorten outputs; only server-owned exact IDs can be persisted. */
export function decodePlanning(raw: Data, requirements: ReadonlyMap<string, string>, issues: ReadonlyMap<string, string> = new Map()): Data {
    if (!Array.isArray(raw.nodes)) {
        throw new CloudError('CAPABILITY_PROTOCOL');
    }
    const nodes = raw.nodes.map(v => {
        const n = data(v);
        if (!Array.isArray(n.requirements) || n.requirements.some(x => typeof x !== 'string')) {
            throw new CloudError('CAPABILITY_PROTOCOL');
        }
        return { ...n, requirements: n.requirements.map(x => requirements.get(String(x)) ?? x), ...(Array.isArray(n.responses)?{responses:n.responses.map(v=>{const r=data(v);return {...r,requirementId:requirements.get(String(r.requirementId))??r.requirementId};})}:{}), ...(Array.isArray(n.gaps)?{gaps:n.gaps.map(v=>{const g=data(v);return {...g,requirements:Array.isArray(g.requirements)?g.requirements.map(x=>requirements.get(String(x))??x):g.requirements};})}:{}) };
    });
    if (raw.reviews === undefined) {
        return data({ ...raw, nodes });
    }
    if (!Array.isArray(raw.reviews)) {
        throw new CloudError('CAPABILITY_PROTOCOL');
    }
    const reviews = raw.reviews.map(v => {
        const r = data(v);
        if (typeof r.issueId !== 'string') {
            throw new CloudError('CAPABILITY_PROTOCOL');
        }
        return { ...r, issueId: issues.get(r.issueId) ?? r.issueId };
    });
    return data({ ...raw, nodes, reviews });
}
export function decodeRequirementReview(raw: Data, requirements: ReadonlyMap<string, string>, issues: ReadonlyMap<string, string>): Data {
    if (!Array.isArray(raw.repairs) || !Array.isArray(raw.reviews)) {
        throw new CloudError('CAPABILITY_PROTOCOL');
    }
    return data({ ...raw, ...(Array.isArray(raw.relations)?{relations:raw.relations.map(v=>{const r=data(v);return {...r,from:requirements.get(String(r.from))??r.from,to:requirements.get(String(r.to))??r.to};})}:{}), repairs: raw.repairs.map(v => {
            const r = data(v);
            if (typeof r.requirementId !== 'string') {
                throw new CloudError('CAPABILITY_PROTOCOL');
            }
            return { ...r, requirementId: requirements.get(r.requirementId) ?? r.requirementId };
        }), reviews: raw.reviews.map(v => {
            const r = data(v);
            if (typeof r.issueId !== 'string') {
                throw new CloudError('CAPABILITY_PROTOCOL');
            }
            return { ...r, issueId: issues.get(r.issueId) ?? r.issueId };
        }) });
}
