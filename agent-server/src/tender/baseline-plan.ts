import { data } from '../execution/contracts.js';
import { coverageQuality, qualityPlan, type PlanRequirement, type ResponseKind } from './plan-quality.js';
import { CloudError } from '../errors.js';

const sections = {
    format: { title: '响应文件与递交', kind: 'form', detail: '列出表单、签署和递交核对项，缺失内容保留待补。' },
    qualification: { title: '资格与证明材料', kind: 'proof', detail: '列出该项所需证明，按本版确认的资料核对有效性。' },
    business: { title: '商务条款响应', kind: 'declaration', detail: '逐条列明商务响应与待确认事项，保留原条件及例外。' },
    technical: { title: '技术实施方案', kind: 'method', detail: '说明该项实施步骤、检查方法及可核对的交付记录。' },
    delivery: { title: '交付与服务', kind: 'method', detail: '说明该项交付内容、核对责任和验收方式。' },
    scoring: { title: '评分条款响应', kind: 'method', detail: '对照该评分项列出响应位置与可查证的支撑材料。' },
    price: { title: '报价与价格条款', kind: 'price', detail: '列出分项报价和计价规则的核对位置，实际报价由投标方确认。' },
    other: { title: '其他要求响应', kind: 'method', detail: '说明该项响应位置、所需材料及验收核对方式。' },
} as const satisfies Record<string, { title: string; kind: ResponseKind; detail: string }>;

type Section = keyof typeof sections;

function sectionFor(requirement: PlanRequirement): Section {
    if (/价格|报价|计价|合同总额/.test(requirement.text ?? '')) return 'price';
    const category = requirement.category ?? 'other';
    return Object.hasOwn(sections, category) ? category as Section : 'other';
}

/** Plan from the adopted baseline without reading truncated or unverified model output. */
export function baselinePlanning(requirements: readonly PlanRequirement[], targetPages: number) {
    const buckets = new Map<Section, PlanRequirement[]>();
    for (const requirement of requirements) {
        const key = sectionFor(requirement);
        const group = buckets.get(key) ?? [];
        group.push(requirement);
        buckets.set(key, group);
    }
    const groups: Section[][] = (Object.keys(sections) as Section[]).filter(key => buckets.has(key)).map(key => [key]);
    // Related sections can share a page. Keep unrelated material gates separate.
    const compatible: readonly [Section, Section][] = [
        ['technical', 'delivery'],
        ['format', 'qualification'],
        ['business', 'scoring'],
    ];
    for (const [first, second] of compatible) {
        if (groups.length <= targetPages) break;
        const left = groups.findIndex(group => group[0] === first), right = groups.findIndex(group => group[0] === second);
        if (left >= 0 && right >= 0) {
            groups[left]!.push(second);
            groups.splice(right, 1);
        }
    }
    let remaining = targetPages;
    const nodes = groups.map((keys, index) => {
        const requirements = keys.flatMap(key => buckets.get(key)!);
        const pages = Math.ceil(remaining / (groups.length - index));
        remaining -= pages;
        return {
            key: keys.join('-'), title: keys.map(key => sections[key].title).join('与'),
            purpose: keys.map(key => sections[key].detail).join(''), minPages: 1, pages,
            parent: null, role: 'content',
            requirements: requirements.map(r => r.id),
            responses: requirements.flatMap(r => {
                const { kind, detail } = sections[sectionFor(r)];
                const primary = { requirementId: r.id, kind, detail };
                if (kind !== 'price' || /价格|报价|计价/.test(r.text ?? '')) return [primary];
                const category = r.category && Object.hasOwn(sections, r.category) ? sections[r.category as Section] : sections.other;
                return [primary, { requirementId: r.id, kind: category.kind, detail: category.detail }];
            }),
            gaps: [],
        };
    });
    const result = data({ schemaVersion: 2, nodes });
    if (coverageQuality(qualityPlan(result, requirements, targetPages), requirements).length) {
        throw new CloudError('CONTRACT_INVALID');
    }
    return result;
}
