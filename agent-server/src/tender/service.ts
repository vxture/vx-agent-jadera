import { randomUUID } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import type { Scope } from '../scope.js';
import { assertScope } from '../scope.js';
import type { PersistencePort, TransactionContext as Tx } from '../ports.js';
import { CloudError } from '../errors.js';
import { queryStatement } from '../persistence/session.js';
import { data, digest, type Data, type StepSpec, type Registry } from '../execution/contracts.js';
import { id, revision } from '../proposals/contracts.js';
import { assertProposalInput } from '../proposals/service.js';
import { rows as executionRows, record, type Run } from '../execution/repository.js';
import { extraction, textHash, sourceReadability, planningFingerprint, reviewedPlanning, reviewedRequirements, METHOD, type Unit, type Node } from './rules.js';
import { automaticCandidates, omittedConstraints, rootIdentity, validateRelation, hardConstraints, type Obligation } from './semantics.js';
import { qualityPlan, pageFeasibility, validateLineage, type QualityNode, type Lineage } from './plan-quality.js';
export type Row = QueryResultRow & {
    id: string;
};
export const tdRows = async (t: Tx, key: string, args: readonly unknown[] = []) => (await queryStatement<Row>(t, key, args)).rows;
const first = async (t: Tx, key: string, args: readonly unknown[] = []) => (await tdRows(t, key, args))[0];
const required = (r: Row | undefined) => {
    if (!r) {
        throw new CloudError('PROJECT_NOT_FOUND');
    }
    return r;
};
const scoped = (s: Scope) => ({ tenant_id: s.tenantId, workspace_id: s.workspaceId, product_id: s.productId, org_id: s.orgId ?? null });
async function insert(t: Tx, kind: string, value: object) {
    return required(await first(t, 'tdInsert_' + kind, [JSON.stringify({ id: randomUUID(), ...scoped(t.scope), ...value })]));
}
export async function tenderContext(t: Tx, pid: string, vid: string) {
    const p = required(await first(t, 'prProjectRead', [id(pid)])), v = required((await tdRows(t, 'prVersionsRead', [pid])).find(v => v.id === id(vid)));
    const config = data(data(v.configuration).version), sources = await tdRows(t, 'prSourcesRead', [pid]), entries = await tdRows(t, 'prBasisEntriesRead', [v.current_basis_revision_id]);
    const adopted = entries.map(e => required(sources.find(s => s.source_version_id === e.source_version_id)));
    if (!adopted.length || !adopted.some(s => s.purpose === 'main' && s.source_version_id === p.current_main_source_version_id)) {
        throw new CloudError('CONFIGURATION_INCOMPLETE');
    }
    const binding = data({ projectId: pid, versionId: vid, mainSourceVersionId: p.current_main_source_version_id, basisRevisionId: v.current_basis_revision_id, domain: 'tender', scope: { mode: config.scopeMode, lot: config.lot } });
    return { project: p, version: v, config, sources: adopted, materials:await tdRows(t,'tdMaterials',[pid,vid]), basisEntries: entries, sourceRelations:await tdRows(t,'prRelationsRead',[pid]), binding, fingerprint: digest({ binding, method: METHOD }) };
}
function writable(c: Awaited<ReturnType<typeof tenderContext>>) {
    if (c.project.status === 'archived' || c.project.deleted_at || c.version.status === 'archived') {
        throw new CloudError('PROJECT_READ_ONLY');
    }
}
export async function workflowContext(t: Tx, pid: string, vid: string, analysisId?: string, lock = false) {
    const c = await tenderContext(t, pid, vid), w = required(await first(t, lock ? 'tdLock' : 'tdWorkflow', [pid, vid]));
    if (w.input_fingerprint !== c.fingerprint || analysisId && w.analysis_id !== analysisId) {
        throw new CloudError('INPUT_STALE');
    }
    return { ...c, workflow: w };
}
export async function sourceUnits(t: Tx, c: Awaited<ReturnType<typeof tenderContext>>): Promise<Unit[]> {
    const out: Unit[] = [];
    for (const source of c.sources) {
        for (const u of await tdRows(t, 'tdUnits', [c.project.id, source.source_version_id])) {
            out.push({ id: u.id, sourceVersionId: String(u.source_version_id), text: String(u.text_content), hash: String(u.text_hash), anchor: data(u.anchor) });
        }
    }
    return out;
}
const own = (pid: string, vid: string) => ({ project_id: pid, compilation_version_id: vid });
function obligations(req: Row[], citations: Row[], c: Awaited<ReturnType<typeof tenderContext>>): Obligation[] {
    return req.map(r => ({ id: r.id, text: String(r.text_content), category: String(r.category), scope: { mode: c.config.scopeMode, lot: c.config.lot, disposition: r.response_scope.scope } as Data, citations: citations.filter(q => q.requirement_revision_id === r.id).map(q => ({ unitId: String(q.source_unit_id), hash: String(q.quote_hash), quote: String(q.quote) })) }));
}
async function currentIssues(t: Tx, c: Awaited<ReturnType<typeof workflowContext>>): Promise<Row[]> {
    const req = await tdRows(t, 'tdRequirements', [c.project.id, c.version.id, c.workflow.analysis_id]), citations = await tdRows(t, 'tdCitations', [c.project.id, c.version.id, c.workflow.analysis_id]);
    const obs = obligations(req, citations, c);
    return (await tdRows(t, 'tdIssues', [c.project.id, c.version.id, c.workflow.analysis_id])).map(i => {
        const affected = req.filter(r => i.affected_keys.includes(r.response_scope.key));
        const rootHash = rootIdentity(String(c.workflow.basis_revision_id), obs.filter(o => affected.some(r => r.id === o.id)), { options: i.options, detail: i.detail });
        const evidence = i.evidence;
        const valid = evidence && !Array.isArray(evidence) && evidence.schemaVersion === 2 ? evidence.rootHash === rootHash : !affected.some(r => r.response_scope.editedBy);
        return { ...i, rootHash, ...(i.decision_id && !valid ? { historicalDecisionId: i.decision_id, decision_id: null } : {}) };
    });
}
export const tenderRegistry: Registry = Object.freeze(Object.fromEntries(['tender_read', 'tender_extract', 'tender_confirm', 'tender_plan'].map(kind => [kind, { version: '1', validatorVersion: '1', verify: (v: Data) => v.method === METHOD && v.kind === kind }])));
export function tenderCommand(raw: unknown) {
    const c = data(raw), allowed = ['schemaVersion', 'requestId', 'idempotencyKey', 'expectedRevision', 'payload'];
    if (Object.keys(c).sort((a, b) => a.localeCompare(b, 'en')).join() !== allowed.sort((a, b) => a.localeCompare(b, 'en')).join() || c.schemaVersion !== 1 || ![c.requestId, c.idempotencyKey].every(v => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(v))) {
        throw new CloudError('CONTRACT_INVALID');
    }
    return { requestId: String(c.requestId), idempotencyKey: String(c.idempotencyKey), expectedRevision: revision(c.expectedRevision), payload: data(c.payload) };
}
export function createTenderService(persistence: PersistencePort) {
    const tx = <T>(s: Scope, action: string, f: (t: Tx) => Promise<T>) => persistence.transaction(s, action, f);
    async function mutate(scope: Scope, pid: string, vid: string, operation: string, raw: Data, work: (t: Tx, payload: Data) => Promise<object>) {
        const c = tenderCommand(raw), hash = digest({ projectId: id(pid), versionId: id(vid), operation, expectedRevision: c.expectedRevision, payload: c.payload });
        return tx(scope, 'project.write', async (t) => {
            await tdRows(t, 'prReceiptPrepare', [scope.tenantId, scope.workspaceId, scope.productId, scope.actor.kind, scope.actor.id, operation, c.idempotencyKey, hash]);
            const receipt = required(await first(t, 'prReceiptLock', [operation, c.idempotencyKey]));
            if (receipt.request_hash !== hash) {
                throw new CloudError('REVISION_CONFLICT');
            }
            if (receipt.status === 'succeeded') {
                return data(receipt.result_ref);
            }
            const value = data({ ...await work(t, { ...c.payload, expectedRevision: c.expectedRevision }), projectId: pid });
            await tdRows(t, 'prReceiptFinish', [receipt.id, JSON.stringify(value), pid]);
            return value;
        });
    }
    const api = {
        async read(scope: Scope, pid: string, vid: string) {
            return tx(scope, 'project.read', async (t) => {
                const c = await tenderContext(t, pid, vid), w = await first(t, 'tdWorkflow', [pid, vid]);
                if (!w) {
                    return { ...c, workflow: null, requirements: [], citations: [], issues: [], nodes: [], links: [], baseline: null, stale: false, units: [], relations: [] as Row[], lineage: [] as Row[], members: [] as Row[], sourceWarnings: [] as ReturnType<typeof sourceReadability>, constraintWarnings: [] as {requirementId:string;missing:string[]}[], history:{baselines:[] as Row[],outlines:[] as Row[]} };
                }
                const a = [pid, vid, w.analysis_id], baseline = w.baseline_id ? await first(t, 'tdBaseline', [pid, vid, w.baseline_id]) : null;
                const req = await tdRows(t, 'tdRequirements', a), citations = await tdRows(t, 'tdCitations', a);
                const context = { ...c, workflow: w }, issues = await currentIssues(t, context), units = await sourceUnits(t,c);
                return { ...c, workflow: w, stale: w.input_fingerprint !== c.fingerprint, requirements: req, citations, issues, nodes: w.outline_revision_id ? await tdRows(t, 'tdNodes', [pid, vid, w.outline_revision_id]) : [], links: w.outline_revision_id ? await tdRows(t, 'tdLinks', [pid, vid, w.outline_revision_id]) : [], baseline, units, sourceWarnings:sourceReadability(units), members: baseline ? await tdRows(t,'tdMembers',[pid,vid,baseline.id]):[], relations: await tdRows(t, 'tdRelations', [pid, vid]), lineage: await tdRows(t, 'tdLineage', [pid, vid]), constraintWarnings: req.map(r => ({requirementId:r.id, missing:omittedConstraints(String(r.text_content),citations.filter(q=>q.requirement_revision_id===r.id).map(q=>String(q.quote)))})).filter(w=>w.missing.length), history: { baselines: await tdRows(t, 'tdHistoryBaselines', [pid, vid]), outlines: await tdRows(t, 'tdHistoryOutlines', [pid, vid]) } };
            });
        },
        async prepare(scope: Scope, pid: string, vid: string, policy: Data, expected: string) {
            if (Object.keys(policy).sort((a, b) => a.localeCompare(b, 'en')).join() !== 'autoConfirm,autoPlan,method' || policy.method !== METHOD || typeof policy.autoConfirm !== 'boolean' || typeof policy.autoPlan !== 'boolean') {
                throw new CloudError('CONTRACT_INVALID');
            }
            return tx(scope, 'project.write', async (t) => {
                required(await first(t, 'prProjectLock', [id(pid)]));
                const c = await tenderContext(t, pid, vid);
                writable(c);
                if (await first(t, 'prFormalRead', [pid, vid])) {
                    throw new CloudError('PROJECT_READ_ONLY');
                }
                let w = await first(t, 'tdLock', [pid, vid]);
                if (w && w.input_fingerprint === c.fingerprint) {
                    if (digest(w.policy) !== digest(policy)) {
                        throw new CloudError('REVISION_CONFLICT');
                    }
                    return { workflow: w, context: c };
                }
                if ((w?.rev ?? '0') !== revision(expected)) {
                    throw new CloudError('REVISION_CONFLICT');
                }
                const analysisId = randomUUID();
                if (w) {
                    await tdRows(t, 'tdWorkflowReset', [pid, vid, c.fingerprint, analysisId, c.version.current_basis_revision_id, JSON.stringify(policy)]);
                    w = required(await first(t, 'tdLock', [pid, vid]));
                }
                else {
                    w = await insert(t, 'workflow', { ...own(pid, vid), input_fingerprint: c.fingerprint, analysis_id: analysisId, basis_revision_id: c.version.current_basis_revision_id, policy });
                }
                if(c.version.current_outline_revision_id)await tdRows(t, 'tdVersionOutline', [pid, vid, null]);
                return { workflow: w, context: c };
            });
        },
        async attachRun(scope: Scope, pid: string, vid: string, analysisId: string, runId: string) {
            return tx(scope, 'project.write', async (t) => {
                await workflowContext(t, pid, vid, analysisId, true);
                await tdRows(t, 'tdWorkflowSet', [pid, vid, id(runId)]);
            });
        },
        async editRequirement(scope: Scope, pid: string, vid: string, raw: Data) {
            return mutate(scope, pid, vid, 'tender.requirement', raw, async (t, raw) => {
                if (Object.keys(raw).sort((a, b) => a.localeCompare(b, 'en')).join() !== 'disposition,expectedRevision,requirementId,text') {
                    throw new CloudError('CONTRACT_INVALID');
                }
                required(await first(t, 'prProjectLock', [pid]));
                const runs = await tdRows(t, 'prRunsRead', [pid, vid]);
                const c = await workflowContext(t, pid, vid, undefined, true);
                writable(c);
                if (c.workflow.rev !== revision(raw.expectedRevision) || await first(t, 'prFormalRead', [pid, vid])) {
                    throw new CloudError('REVISION_CONFLICT');
                }
                const req = required((await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id])).find(r => r.requirement_id === raw.requirementId));
                if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > 1200 || !['included', 'excluded'].includes(String(raw.disposition))) {
                    throw new CloudError('CONTRACT_INVALID');
                }
                const next = await insert(t, 'requirementRevision', { ...own(pid, vid), requirement_id: req.requirement_id, basis_revision_id: c.workflow.basis_revision_id, text_content: raw.text.trim(), category: req.category, response_scope: { ...req.response_scope, scope: raw.disposition, editedBy: scope.actor.id }, input_fingerprint: c.fingerprint });
                for (const q of (await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id])).filter(q => q.requirement_revision_id === req.id)) {
                    await insert(t, 'citation', { ...own(pid, vid), requirement_id: req.requirement_id, requirement_revision_id: next.id, source_unit_id: q.source_unit_id, quote: q.quote, span: q.span, quote_hash: q.quote_hash });
                }
                await tdRows(t, 'tdRequirementUpdate', [pid, req.requirement_id, next.id, 'candidate']);
                await tdRows(t, 'tdInvalidateSet', [pid, vid]);
                await tdRows(t, 'tdVersionOutline', [pid, vid, null]);
                for (const run of runs) {
                    const steps = await executionRows(t, 'exSteps', [run.id]), affected = steps.filter(s => ['tender_confirm', 'tender_plan'].includes(String(s.kind)));
                    if (!affected.length) {
                        continue;
                    }
                    for (const step of affected) {
                        await executionRows(t, 'exUpdateStep', [step.id, 'stale', null, step.current_attempt_id]);
                        await executionRows(t, 'exDispatch', [step.id, 'paused', null]);
                    }
                    run.observed_state = 'stale';
                    run.active_slot = false;
                    run.control_reason = 'requirements_changed';
                    await record(t, run as Run, 'requirements_changed');
                }
                return { revisionId: next.id };
            });
        },
        async relate(scope: Scope, pid: string, vid: string, raw: Data) {
            return mutate(scope, pid, vid, 'tender.relation', raw, async (t, payload) => {
                required(await first(t, 'prProjectLock', [pid]));
                const c = await workflowContext(t, pid, vid, undefined, true);
                writable(c);
                if (c.workflow.rev !== revision(payload.expectedRevision) || await first(t, 'prFormalRead', [pid, vid])) throw new CloudError('REVISION_CONFLICT');
                const req = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]), citations = await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id]);
                const events = await tdRows(t, 'tdRelations', [pid, vid]);
                let value: object;
                if (payload.undo !== undefined) {
                    if (Object.keys(payload).sort((a,b)=>a.localeCompare(b,'en')).join() !== 'expectedRevision,undo') throw new CloudError('CONTRACT_INVALID');
                    const prior = required(events.find(e => e.id === payload.undo && e.event_kind === 'link'));
                    if (events.some(e=>e.prior_relation_id===prior.id) || !req.some(r=>r.id===prior.from_revision_id) || !req.some(r=>r.id===prior.to_revision_id)) throw new CloudError('INPUT_STALE');
                    value = { from_revision_id: prior.from_revision_id, to_revision_id: prior.to_revision_id, relation_kind: prior.relation_kind, event_kind: 'unlink', prior_relation_id: prior.id, condition_hash: prior.condition_hash, reason: '撤销归组关系，所有原始需求保留' };
                } else {
                    if (Object.keys(payload).sort((a,b)=>a.localeCompare(b,'en')).join() !== 'expectedRevision,relation') throw new CloudError('CONTRACT_INVALID');
                    const r = validateRelation(payload.relation, obligations(req, citations, c), String(c.workflow.basis_revision_id));
                    if (events.some(e=>e.event_kind==='link' && e.from_revision_id===r.from.id && e.to_revision_id===r.to.id && e.relation_kind===r.kind && !events.some(u=>u.prior_relation_id===e.id))) throw new CloudError('REVISION_CONFLICT');
                    value = { from_revision_id:r.from.id,to_revision_id:r.to.id,relation_kind:r.kind,event_kind:'link',prior_relation_id:null,condition_hash:r.conditionHash,reason:r.reason };
                }
                const saved = await insert(t,'relation',{...own(pid,vid),...value,basis_revision_id:c.workflow.basis_revision_id,actor_kind:scope.actor.kind,actor_ref:scope.actor.id});
                await tdRows(t,'tdWorkflowSet',[pid,vid,c.workflow.run_id]);
                return { relationId:saved.id };
            });
        },
        async editPlanning(scope: Scope, pid: string, vid: string, raw: Data) {
            return mutate(scope, pid, vid, 'tender.planning', raw, async (t, raw) => {
                if (Object.keys(raw).sort((a,b)=>a.localeCompare(b,'en')).join() !== 'expectedRevision,plan' && Object.keys(raw).sort((a,b)=>a.localeCompare(b,'en')).join() !== 'expectedRevision,lineage,plan') throw new CloudError('CONTRACT_INVALID');
                required(await first(t, 'prProjectLock', [pid]));
                const c = await workflowContext(t, pid, vid, undefined, true);
                writable(c);
                if (c.workflow.rev !== revision(raw.expectedRevision) || !c.workflow.baseline_id || await first(t, 'prFormalRead', [pid, vid])) throw new CloudError('REVISION_CONFLICT');
                const prior = await tdRows(t, 'tdNodes', [pid, vid, c.workflow.outline_revision_id]), members = await tdRows(t, 'tdMembers', [pid, vid, c.workflow.baseline_id]);
                const req = await tdRows(t,'tdRequirements',[pid,vid,c.workflow.analysis_id]);
                const included = members.filter(m=>m.disposition==='included').map(m=>({id:String(m.requirement_revision_id),category:String(req.find(r=>r.id===m.requirement_revision_id)?.category)}));
                const nodes = qualityPlan(raw.plan, included, Number(data(c.config.requirements).targetPages));
                const historic=await tdRows(t,'tdAllNodes',[pid,vid]);
                if(nodes.some(n=>!prior.some(p=>p.section_spec.logicalKey===n.key)&&historic.some(p=>p.section_spec.logicalKey===n.key)))throw new CloudError('INPUT_STALE');
                const edges = validateLineage(raw.lineage, prior.map(n=>String(n.section_spec.logicalKey)), nodes.map(n=>n.key));
                await saveOutline(t, c, nodes, String(c.workflow.baseline_id), null, edges);
                return { saved: true };
            });
        },
        async history(scope: Scope, pid: string, vid: string, kind: string, revisionId: string) {
            return tx(scope, 'project.read', async (t) => {
                await tenderContext(t, pid, vid);
                id(revisionId);
                if (kind === 'planning') {
                    const h = required((await tdRows(t, 'tdHistoryOutlines', [pid, vid])).find(x => x.id === revisionId));
                    return { kind, revision: h, nodes: await tdRows(t, 'tdNodes', [pid, vid, revisionId]), links: await tdRows(t, 'tdLinks', [pid, vid, revisionId]) };
                }
                if (kind !== 'requirements') {
                    throw new CloudError('CONTRACT_INVALID');
                }
                const baseline = required(await first(t, 'tdBaseline', [pid, vid, revisionId])), members = await tdRows(t, 'tdMembers', [pid, vid, revisionId]);
                const set = members.map(m => ({ requirementId: m.requirement_id, revisionId: m.requirement_revision_id, disposition: m.disposition })).sort((a, b) => String(a.requirementId).localeCompare(String(b.requirementId), 'en'));
                if (digest(set) !== baseline.set_hash) {
                    throw new CloudError('FILE_INTEGRITY_FAILED');
                }
                const ids = members.map(m => m.requirement_revision_id);
                return { kind, revision: baseline, members, requirements: await tdRows(t, 'tdHistoryRequirements', [pid, vid, ids]), citations: await tdRows(t, 'tdHistoryCitations', [pid, vid, ids]) };
            });
        },
        async decide(scope: Scope, pid: string, vid: string, raw: Data) {
            return mutate(scope, pid, vid, 'tender.decide', raw, async (t, raw) => {
                if (Object.keys(raw).sort((a, b) => a.localeCompare(b, 'en')).join() !== 'choice,effects,expectedRevision,issueId,note' || typeof raw.choice !== 'number') {
                    throw new CloudError('CONTRACT_INVALID');
                }
                assertScope(scope, 'project.write');
                const expected = revision(raw.expectedRevision), issueId = id(raw.issueId), choice = Number(raw.choice), note = String(raw.note ?? ''), effects = data(raw.effects ?? {});
                if (!Number.isInteger(choice) || note.length > 2000) {
                    throw new CloudError('CONTRACT_INVALID');
                }
                const c = await workflowContext(t, pid, vid, undefined, true);
                writable(c);
                const issue = required((await currentIssues(t, c)).find(i => i.id === issueId));
                if (issue.decision_id) {
                    if (issue.choice !== choice || issue.note !== note || digest(issue.effects) !== digest(effects)) {
                        throw new CloudError('REVISION_CONFLICT');
                    }
                    return { revision: c.workflow.rev };
                }
                if (c.workflow.rev !== expected || choice < 0 || choice >= issue.options.length) {
                    throw new CloudError('REVISION_CONFLICT');
                }
                const req = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]), affected = issue.affected_keys as string[];
                if (Object.keys(effects).some(k => !affected.includes(k) || !['included', 'excluded'].includes(String(effects[k]))) || req.some(r => affected.includes(r.response_scope.key) && r.response_scope.scope === 'uncertain' && !effects[r.response_scope.key])) {
                    throw new CloudError('CONTRACT_INVALID');
                }
                await insert(t, 'decision', { ...own(pid, vid), issue_id: issue.id, choice, resolution_kind: 'selection', evidence: { schemaVersion: 2, rootHash: issue.rootHash, citations: [] }, note, effects, input_fingerprint: c.fingerprint, actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await tdRows(t, 'tdWorkflowSet', [pid, vid, c.workflow.run_id]);
                return { revision: String(BigInt(c.workflow.rev) + 1n) };
            });
        },
        async apply(t: Tx, value: Data, spec: StepSpec, runId: string) {
            const input = spec.input, pid = id(input.projectId), vid = id(input.versionId);
            await assertProposalInput(t, input);
            const c = await workflowContext(t, pid, vid, id(input.analysisId), true);
            writable(c);
            if (c.workflow.run_id !== runId) {
                throw new CloudError('INPUT_STALE');
            }
            if (await first(t, 'prFormalRead', [pid, vid])) {
                throw new CloudError('PROJECT_READ_ONLY');
            }
            const common = own(pid, vid);
            if (spec.kind === 'tender_read') {
                if (!Array.isArray(value.sources) || value.sources.length !== c.sources.length) {
                    throw new CloudError('CAPABILITY_PROTOCOL');
                }
                for (const raw of value.sources) {
                    const parsed = data(raw), source = required(c.sources.find(s => s.source_version_id === parsed.sourceVersionId));
                    const prior = await tdRows(t, 'tdUnits', [pid, source.source_version_id]);
                    if (prior.length) {
                        continue;
                    }
                    if (!Array.isArray(parsed.units) || !parsed.units.length) {
                        throw new CloudError('CAPABILITY_PROTOCOL');
                    }
                    for (const raw of parsed.units) {
                        const u = data(raw);
                        if (typeof u.text !== 'string' || textHash(u.text) !== u.hash || data(u.anchor).kind !== 'derived-markdown-lines') {
                            throw new CloudError('CAPABILITY_PROTOCOL');
                        }
                        await insert(t, 'unit', { project_id: pid, source_version_id: source.source_version_id, parse_revision: 1, anchor: u.anchor, text_hash: u.hash, text_content: u.text });
                    }
                }
            }
            else if (spec.kind === 'tender_extract') {
                if (value.retained === true) {
                    if (!(await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id])).length) {
                        throw new CloudError('INPUT_STALE');
                    }
                    return;
                }
                const result = extraction(value.result, await sourceUnits(t, c));
                if ((await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id])).length) {
                    throw new CloudError('REVISION_CONFLICT');
                }
                for (const r of result.requirements) {
                    const rid = randomUUID(), revisionId = randomUUID();
                    await insert(t, 'requirement', { ...common, id: rid, current_revision_id: revisionId, status: 'candidate' });
                    await insert(t, 'requirementRevision', { ...common, id: revisionId, requirement_id: rid, basis_revision_id: c.workflow.basis_revision_id, text_content: r.text, category: r.category, response_scope: { key: r.key, scope: r.scope, analysisId: c.workflow.analysis_id }, input_fingerprint: c.fingerprint });
                    for (const cite of r.citations) {
                        await insert(t, 'citation', { ...common, requirement_id: rid, requirement_revision_id: revisionId, source_unit_id: cite.unitId, quote: cite.quote, span: { start: cite.start, end: cite.end }, quote_hash: cite.hash });
                    }
                }
                for (const i of result.issues) {
                    await insert(t, 'issue', { ...common, analysis_id: c.workflow.analysis_id, root_key: i.key, title: i.title, detail: i.detail, affected_keys: i.requirements, options: i.options });
                }
                const req = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]), citations = await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id]);
                for (const candidate of automaticCandidates(obligations(req, citations, c), String(c.workflow.basis_revision_id))) {
                    await insert(t,'relation',{...common,from_revision_id:candidate.from.id,to_revision_id:candidate.to.id,relation_kind:candidate.kind,event_kind:'link',prior_relation_id:null,basis_revision_id:c.workflow.basis_revision_id,condition_hash:candidate.conditionHash,reason:candidate.reason,actor_kind:'assistant',actor_ref:METHOD});
                }
            }
            else if (spec.kind === 'tender_confirm') {
                if (c.workflow.baseline_id) {
                    return;
                }
                let req = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]), citations = await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id]);
                const units = await sourceUnits(t, c);
                if(sourceReadability(units).length)throw new CloudError('CONFIGURATION_INCOMPLETE');
                let issues = await currentIssues(t, c);
                if (value.requirementReview) {
                    if (!data(c.workflow.policy).autoConfirm || !data(c.workflow.policy).autoPlan || req.some(r => r.response_scope.scope === 'uncertain') || digest(value.requirementIds) !== digest(req.filter(r => r.response_scope.scope !== 'excluded').map(r => r.id).sort((a, b) => a.localeCompare(b, 'en')))) {
                        throw new CloudError('INPUT_STALE');
                    }
                    await applyRequirementReview(t, c, value.requirementReview, req, issues, units, citations);
                    req = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]);
                    citations = await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id]);
                    issues = await currentIssues(t, c);
                    if (issues.some(i => !i.decision_id)) {
                        return { kind: 'needs_input' as const, choices: ['confirm', 'stop'] };
                    }
                }
                if (value.reviewPlan && data(c.workflow.policy).autoConfirm && data(c.workflow.policy).autoPlan) {
                    if (value.planningFingerprint !== planningFingerprint(c.config)) {
                        throw new CloudError('INPUT_STALE');
                    }
                    if (req.some(r => r.response_scope.scope === 'uncertain')) {
                        throw new CloudError('EXECUTION_STATE_INVALID');
                    }
                    const reviewed = reviewedPlanning(value.reviewPlan, issues.filter(i => !i.decision_id), units, req.filter(r => r.response_scope.scope !== 'excluded'), Number(data(c.config.requirements).targetPages), new Map());
                    if (reviewed.reviews.some(r => r.disposition === 'needs_input')) {
                        throw new CloudError('EXECUTION_STATE_INVALID');
                    }
                    for (const review of reviewed.reviews) {
                        await insert(t, 'decision', { ...common, issue_id: review.issueId, choice: null, resolution_kind: review.disposition, evidence: { schemaVersion: 2, rootHash: issues.find(i=>i.id===review.issueId)?.rootHash, citations: review.citations }, note: review.reason, effects: {}, input_fingerprint: c.fingerprint, actor_kind: 'assistant', actor_ref: METHOD });
                    }
                    issues = await currentIssues(t, c);
                }
                if (!req.length || issues.some(i => !i.decision_id) || (!data(c.workflow.policy).autoConfirm && value.confirmedBy !== t.scope.actor.id)) {
                    throw new CloudError('EXECUTION_STATE_INVALID');
                }
                for (const r of req) {
                    const refs = citations.filter(q => q.requirement_revision_id === r.id);
                    if (!refs.length) {
                        throw new CloudError('CAPABILITY_PROTOCOL');
                    }
                    for (const q of refs) {
                        const u = units.find(u => u.id === q.source_unit_id);
                        if (!u || u.text.slice(Number(q.span.start), Number(q.span.end)) !== q.quote || textHash(q.quote) !== q.quote_hash) {
                            throw new CloudError('CAPABILITY_PROTOCOL');
                        }
                    }
                }
                const members = req.map(r => {
                    const choices = issues.filter(i => i.decision_id && Object.hasOwn(i.effects ?? {}, r.response_scope.key)).map(i => i.effects[r.response_scope.key]);
                    if (new Set(choices).size > 1 || r.response_scope.scope === 'uncertain' && !choices.length) {
                        throw new CloudError('EXECUTION_STATE_INVALID');
                    }
                    return { requirementId: r.requirement_id, revisionId: r.id, disposition: choices[0] ?? (r.response_scope.scope === 'excluded' ? 'excluded' : 'included') };
                });
                if (!members.some(m => m.disposition === 'included')) {
                    throw new CloudError('CONFIGURATION_INCOMPLETE');
                }
                members.sort((a, b) => String(a.requirementId).localeCompare(String(b.requirementId), 'en'));
                const baseline = await insert(t, 'baseline', { ...common, basis_revision_id: c.workflow.basis_revision_id, analysis_id: c.workflow.analysis_id, input_fingerprint: c.fingerprint, set_hash: digest(members), policy: c.workflow.policy, actor_kind: data(c.workflow.policy).autoConfirm ? 'assistant' : t.scope.actor.kind, actor_ref: data(c.workflow.policy).autoConfirm ? METHOD : t.scope.actor.id });
                for (const m of members) {
                    await insert(t, 'member', { ...common, baseline_id: baseline.id, requirement_id: m.requirementId, requirement_revision_id: m.revisionId, disposition: m.disposition });
                    await tdRows(t, 'tdRequirementUpdate', [pid, m.requirementId, m.revisionId, m.disposition === 'included' ? 'adopted' : 'withdrawn']);
                }
                await tdRows(t, 'tdBaselineSet', [pid, vid, baseline.id]);
                await tdRows(t, 'tdConfirmedStatus', [pid, vid]);
            }
            else if (spec.kind === 'tender_plan') {
                if ((c.workflow.outline_revision_id ?? null) !== (input.expectedOutlineRevisionId ?? null)) {
                    throw new CloudError('INPUT_STALE');
                }
                if (input.planningFingerprint !== planningFingerprint(c.config)) {
                    throw new CloudError('INPUT_STALE');
                }
                const baseline = required(await first(t, 'tdBaseline', [pid, vid, c.workflow.baseline_id])), members = await tdRows(t, 'tdMembers', [pid, vid, baseline.id]);
                if (value.baselineId !== baseline.id || value.targetPages !== data(c.config.requirements).targetPages) {
                    throw new CloudError('INPUT_STALE');
                }
                const nodes = qualityPlan(value.result, members.filter(r => r.disposition === 'included').map(r => ({ id: String(r.requirement_revision_id) })), Number(value.targetPages));
                await saveOutline(t, c, nodes, baseline.id, value.budgetReconciliation ?? null);
            }
            else {
                throw new CloudError('CONTRACT_INVALID');
            }
        },
    };
    return Object.freeze(api);
}
async function saveOutline(t: Tx, c: Awaited<ReturnType<typeof workflowContext>>, nodes: (Node | QualityNode)[], baselineId: string, budgetReconciliation: unknown = null, lineage: Lineage[] = []) {
    const common = own(c.project.id, c.version.id), outline = await insert(t, 'outline', { ...common, basis_revision_id: c.workflow.basis_revision_id, input_fingerprint: digest({ baselineId, nodes }), coverage_summary: { baselineId, targetPages: nodes.reduce((n, x) => n + x.pages, 0), planningFingerprint: planningFingerprint(c.config), method: METHOD, schemaVersion: nodes.some(n=>'role' in n && n.role!=='legacy')?2:1, budgetReconciliation, feasibility: pageFeasibility(nodes.map(n=>({...n,minPages:'minPages' in n?n.minPages:0})) as QualityNode[],Number(data(c.config.requirements).targetPages)) } });
    const ids = new Map(nodes.map(n => [n.key, randomUUID()])), req = await tdRows(t, 'tdRequirements', [c.project.id, c.version.id, c.workflow.analysis_id]);
    const materials=c.materials;
    for(const n of nodes){if('gaps' in n && n.gaps.some(g=>g.materialVersionId!==null&&!materials.some(m=>m.file_version_id===g.materialVersionId||m.current_file_version_id===g.materialVersionId)))throw new CloudError('PROJECT_NOT_FOUND');}
    for (const [rank, n] of nodes.entries()) {
        const node = await insert(t, 'node', { ...common, id: ids.get(n.key), outline_revision_id: outline.id, parent_node_id: n.parent ? ids.get(n.parent) : null, title: n.title, rank, section_spec: { logicalKey: n.key, pages: n.pages, purpose: n.purpose, baselineId, ...('role' in n ? {role:n.role,minPages:n.minPages,responses:n.responses,gaps:n.gaps}: {role:'legacy',minPages:0,responses:[],gaps:[]}) } });
        for (const rev of n.requirements) {
            const r = required(req.find(r => r.id === rev));
            await insert(t, 'link', { ...common, outline_revision_id: outline.id, outline_node_id: node.id, requirement_id: r.requirement_id, requirement_revision_id: rev, relation_kind: 'planned' });
        }
    }
    for(const e of lineage){const prior=required((await tdRows(t,'tdNodes',[c.project.id,c.version.id,c.workflow.outline_revision_id])).find(n=>n.section_spec.logicalKey===e.from));await insert(t,'lineage',{...common,from_outline_id:c.workflow.outline_revision_id,from_node_id:prior.id,to_outline_id:outline.id,to_node_id:ids.get(e.to),operation:e.operation,actor_kind:t.scope.actor.kind,actor_ref:t.scope.actor.id});}
    await tdRows(t, 'tdOutlineSet', [c.project.id, c.version.id, outline.id]);
    await tdRows(t, 'tdVersionOutline', [c.project.id, c.version.id, outline.id]);
}
async function applyRequirementReview(t: Tx, c: Awaited<ReturnType<typeof workflowContext>>, raw: unknown, req: Row[], issues: Row[], units: Unit[], citations: Row[]) {
    const common = own(c.project.id, c.version.id), reviewed = reviewedRequirements(raw, issues.filter(i => !i.decision_id), units, req.filter(r => r.response_scope.scope !== 'excluded'), new Map());
    for (const repair of reviewed.repairs) {
        const previous = required(req.find(r => r.id === repair.requirementId));
        // Optional model suggestions cannot remove an existing obligation or add an unsupported one.
        // The durable review keeps the rejected suggestion available for audit.
        const previousText = String(previous.text_content);
        const supported = new Set([...hardConstraints(previousText), ...repair.citations.flatMap(q => hardConstraints(q.quote))]);
        if (omittedConstraints(repair.text, [previousText]).length || hardConstraints(repair.text).some(x => !supported.has(x))) continue;
        const next = await insert(t, 'requirementRevision', { ...common, requirement_id: previous.requirement_id, basis_revision_id: c.workflow.basis_revision_id, text_content: repair.text, category: previous.category, response_scope: { ...previous.response_scope, reviewedBy: METHOD, reviewedFrom: previous.id }, input_fingerprint: c.fingerprint });
        const refs = [...citations.filter(q => q.requirement_revision_id === previous.id).map(q => ({ unitId: q.source_unit_id, quote: q.quote, start: q.span.start, end: q.span.end, hash: q.quote_hash })), ...repair.citations], seen = new Set<string>();
        for (const q of refs) {
            const key = digest(q);
            if (seen.has(key)) {
                continue;
            }
            seen.add(key);
            await insert(t, 'citation', { ...common, requirement_id: previous.requirement_id, requirement_revision_id: next.id, source_unit_id: q.unitId, quote: q.quote, span: { start: q.start, end: q.end }, quote_hash: q.hash });
        }
        await tdRows(t, 'tdRequirementUpdate', [c.project.id, previous.requirement_id, next.id, 'candidate']);
    }
    const current = await tdRows(t,'tdRequirements',[c.project.id,c.version.id,c.workflow.analysis_id]);
    const currentCitations = await tdRows(t,'tdCitations',[c.project.id,c.version.id,c.workflow.analysis_id]);
    const obs = obligations(current,currentCitations,c);
    for(const candidate of reviewed.relations){
        const remap=(ref:string)=>current.find(r=>r.id===ref||r.response_scope.reviewedFrom===ref)?.id??ref;
        try { const relation=validateRelation({...candidate,from:remap(candidate.from),to:remap(candidate.to)},obs,String(c.workflow.basis_revision_id));
            await insert(t,'relation',{...common,from_revision_id:relation.from.id,to_revision_id:relation.to.id,relation_kind:relation.kind,event_kind:'link',prior_relation_id:null,basis_revision_id:c.workflow.basis_revision_id,condition_hash:relation.conditionHash,reason:relation.reason,actor_kind:'assistant',actor_ref:METHOD});
        } catch(e){if(!(e instanceof CloudError)||!['CONTRACT_INVALID','INPUT_STALE'].includes(e.code))throw e;}
    }
    issues = await currentIssues(t, c);
    for (const review of reviewed.reviews.filter(r => r.disposition !== 'needs_input')) {
        await insert(t, 'decision', { ...common, issue_id: review.issueId, choice: null, resolution_kind: review.disposition, evidence: { schemaVersion: 2, rootHash: issues.find(i=>i.id===review.issueId)?.rootHash, citations: review.citations }, note: review.reason, effects: {}, input_fingerprint: c.fingerprint, actor_kind: 'assistant', actor_ref: METHOD });
    }
    await tdRows(t, 'tdWorkflowSet', [c.project.id, c.version.id, c.workflow.run_id]);
}
