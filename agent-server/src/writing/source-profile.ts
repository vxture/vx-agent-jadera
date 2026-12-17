import { textHash, type Unit } from '../tender/rules.js';
import type { Row } from '../tender/service.js';

const fieldRow = /^\|\s*(?:\*\*)?(项目名称|采购人|招标人|询比编号|招标编号|采购方式|采购性质)(?:\*\*)?\s*\|\s*([^|\r\n]+?)\s*\|$/;
const buyer = /采购人|招标人/;

/** Include the exact project profile table rows beside a verified title citation. */
export function citedProjectProfile(requirement: Row, citation: Row, unit: Unit | undefined, mainSourceVersionId: string) {
    if (requirement.category !== 'business' || !String(requirement.text_content).includes('项目名称') ||
        !buyer.test(String(requirement.text_content)) || citation.requirement_revision_id !== requirement.id ||
        !unit || unit.sourceVersionId !== mainSourceVersionId || unit.anchor.kind !== 'derived-markdown-lines' ||
        unit.hash !== textHash(unit.text) || citation.quote_hash !== textHash(String(citation.quote)) ||
        unit.text.slice(Number(citation.span.start), Number(citation.span.end)) !== citation.quote)
        return null;
    const rows = [...unit.text.matchAll(/[^\r\n]+/g)].map(match => ({
        start: match.index,
        end: match.index + match[0].length,
        label: fieldRow.exec(match[0])?.[1],
    }));
    const titleIndex = rows.findIndex(row => row.start <= Number(citation.span.start) &&
        row.end >= Number(citation.span.end));
    if (rows[titleIndex]?.label !== '项目名称' ||
        !String(citation.quote).includes('项目名称') || !String(citation.quote).includes('|'))
        return null;
    const adjacent = (left: number, right: number) => {
        const gap = unit.text.slice(rows[left]!.end, rows[right]!.start);
        return gap === '\n' || gap === '\r\n';
    };
    let first = titleIndex, last = titleIndex;
    while (first > 0 && rows[first - 1]!.label && adjacent(first - 1, first)) first--;
    while (last + 1 < rows.length && rows[last + 1]!.label && adjacent(last, last + 1)) last++;
    const labels = rows.slice(first, last + 1).map(row => row.label!);
    if (new Set(labels).size !== labels.length || labels.filter(label => buyer.test(label)).length !== 1)
        return null;
    const quote = unit.text.slice(rows[first]!.start, rows[last]!.end);
    if (quote.length > 800 || quote.includes('\uFFFD'))
        return null;
    return { text: quote, hash: textHash(quote) };
}
