import type { Scope } from '../scope.js';
import type { PersistencePort } from '../ports.js';
import type { createFileService } from '../files/service.js';
import { CloudError, errorEnvelope } from '../errors.js';
import { data, digest, parsePlan, parseExecutionCommand, type Data, type Registry, type Provider, type ProviderRequest, type ProviderResult, type Progress } from '../execution/contracts.js';
import { createExecutionRepository, first, rows, insert, type Run, type Goal, type Step, type Lease, type Attempt } from '../execution/repository.js';
import { createExecutionWorker, type WorkerOptions, type ExecutionHooks } from '../execution/worker.js';
import { createExecutionArtifactStore } from '../execution/artifacts.js';
import { createCallLedger } from '../execution/calls.js';
import { contentParent } from '../execution/parent.js';
import type { CapabilityServices } from '../capabilities/provider.js';
import { createWritingService, wrRows, required } from './service.js';
import { tenderCommand } from '../tender/service.js';
import { WRITING_METHOD, chapterContent, unitContent, deterministicReview, semanticReview, repairContent, normalizeSourceClaims, blocking, windows, type ChapterContent, type Finding, type Evidence } from './content.js';
import { unitFingerprint, type UnitPlan } from './context.js';
import { evidenceRequests } from './evidence-gates.js';
import { draftPrompt, reviewPrompt, repairPrompt } from './prompts.js';
export interface WritingBudget {
    readonly calls: number;
    readonly input: number;
    readonly output: number;
    readonly providers: {
        readonly atlas: number;
        readonly runos: number;
    };
}
export const writingBudget: WritingBudget = Object.freeze({ calls: 7, input: 65536, output: 10240, providers: { atlas: 7, runos: 0 } });
export function writingPolicy(raw: unknown = writingBudget): WritingBudget { const p = data(raw), providers = data(p.providers); if (![p.calls, p.input, p.output].every(n => Number.isSafeInteger(n) && Number(n) > 0) || Number(p.calls) > 1000 || Number(p.input) > 16777216 || Number(p.output) > 1048576 || providers.atlas !== p.calls || providers.runos !== 0)
    throw new CloudError('CONTRACT_INVALID'); return { calls: Number(p.calls), input: Number(p.input), output: Number(p.output), providers: { atlas: Number(providers.atlas), runos: 0 } }; }
const REVIEW_RULES = 'writing-rules-2';
const SOURCE_CLAIM_RULES = 'source-claims-1';
const kinds = ['writing_generate', 'writing_review', 'writing_repair', 'writing_recheck', 'writing_adopt', 'writing_global', 'writing_window', 'writing_manual'];
export const writingRegistry: Registry = Object.freeze(Object.fromEntries(kinds.map(kind => [kind, { version: '1', validatorVersion: '1', verify: (v: Data) => v.method === WRITING_METHOD && v.kind === kind }])));
function writingReader(service: ReturnType<typeof createWritingService>, repository: Pick<ReturnType<typeof createExecutionRepository>, 'read'>) {
    return {
        async read(scope: Scope, pid: string, vid: string) {
            const view = await service.read(scope, pid, vid);
            const execution = view.workflow?.run_id ? await repository.read(scope, String(view.workflow.run_id)) : null;
            return { ...view, execution };
        },
        candidate: service.candidate,
        history: service.history,
        exportHandoff: service.exportHandoff,
    };
}

export function createWritingReader(persistence: PersistencePort, files: ReturnType<typeof createFileService>) {
    const service = createWritingService(persistence, createExecutionArtifactStore(files), files);
    return writingReader(service, createExecutionRepository(persistence, writingRegistry));
}

export function createWritingWorkflow(options: {
    parentRunId?: string;
    persistence: PersistencePort;
    files: ReturnType<typeof createFileService>;
    getScope: () => Promise<Scope>;
    services: CapabilityServices;
    endpointCode: string;
    providerVersion: string;
    purpose: 'acceptance' | 'business';
    authorizeCost: () => Promise<void>;
    budget?: typeof writingBudget;
    worker?: WorkerOptions;
    boundary?: ExecutionHooks['boundary'];
}) {
    const { persistence, files, getScope, services } = options, budget = writingPolicy(options.budget), store = createExecutionArtifactStore(files), service = createWritingService(persistence, store, files);
    const repository = createExecutionRepository(persistence, writingRegistry, {
        parentRunId: options.parentRunId,
        beforeRetry: async (t, run, command) => {
            const steps = (await rows<Step>(t, 'exSteps', [run.id])).filter(step => step.plan_revision_id === run.current_plan_revision_id);
            const ids = command.payload.stepIds;
            if (!Array.isArray(ids)) throw new CloudError('CONTRACT_INVALID');
            const selected = steps.filter(step => ids.includes(step.id));
            if (!selected.some(step => step.status === 'unknown_outcome')) return;
            if (t.scope.actor.kind !== 'user' || run.desired_state !== 'running' || run.observed_state !== 'unknown_outcome' ||
                selected.length !== ids.length || selected.some(step => step.status !== 'unknown_outcome' || step.artifact_contract.kind !== 'writing_generate'))
                throw new CloudError('EXECUTION_STATE_INVALID');
            const leases = await rows<Lease>(t, 'exLeases', [run.id]);
            if (leases.some(lease => lease.live)) throw new CloudError('EXECUTION_STATE_INVALID');
            const attempts = await rows<Attempt>(t, 'exAttempts', [run.id]);
            const calls = await rows(t, 'exCalls', [run.id]);
            let input = 0, output = 0;
            for (const step of selected) {
                const originalAttempts = attempts.filter(attempt => attempt.step_id === step.id && !attempt.resumed_from_attempt_id);
                const charged = calls.filter(call => call.step_id === step.id && call.status !== 'not_sent');
                const original = charged[0];
                // No replay of a saved result, and one explicit replacement per dispatched generation.
                if (originalAttempts.length !== 1 || originalAttempts.length >= step.artifact_contract.maxAttempts ||
                    attempts.some(attempt => attempt.step_id === step.id && attempt.result_artifact_id) ||
                    charged.length !== 1 || !original || original.attempt_id !== originalAttempts[0]?.id ||
                    original.provider !== 'atlas' || original.operation !== 'chat' || original.binding_version !== options.providerVersion ||
                    !['sent', 'unknown'].includes(original.status) || original.file_version_id || original.result_hash)
                    throw new CloudError('EXECUTION_STATE_INVALID');
                await service.validate(t, step.artifact_contract.input);
                input += Number(original.input_limit);
                output += Number(original.output_limit);
            }
            const parent = await contentParent(t, run, true);
            if (parent && (parent.run.desired_state !== 'running' || parent.grant.resources.contentPolicyRevision !== options.providerVersion))
                throw new CloudError('EXECUTION_STATE_INVALID');
            const checkCapacity = (cap: Data, used: Data, atlas: number) => {
                if (Number(used.calls) + selected.length > Number(cap.calls) ||
                    Number(used.input) + input > Number(cap.input) || Number(used.output) + output > Number(cap.output) ||
                    atlas + selected.length > Number(data(cap.providers).atlas))
                    throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
            };
            checkCapacity(data(budget), data(await first(t, 'exCallBudget', [run.goal_id])),
                Number((await first(t, 'exCallProviderCount', [run.goal_id, 'atlas']))?.count));
            if (parent)
                checkCapacity(parent.budget, data(await first(t, 'exContentCallBudget', [parent.run.id])),
                    Number((await first(t, 'exContentProviderCount', [parent.run.id, 'atlas']))?.count));
            await options.authorizeCost();
            return selected.map(step => step.id);
        },
        accepted: async (t, run) => {
            const goal = (await first<Goal>(t, 'exGoal', [run.goal_id]))!, steps = (await rows(t, 'exSteps', [run.id])).filter(s => s.plan_revision_id === run.current_plan_revision_id);
            const spec = data(steps[0]?.artifact_contract).input as Data;
            if (run.desired_state === 'running')
                await service.validate(t, spec);
            await service.attach(t, run.project_id, goal.compilation_version_id, run.id, goal.id);
            const grant = (await first(t, 'exReadGrant', [goal.authorization_id]))!;
            if (grant.resources.callBudget !== undefined) {
                if (digest(grant.resources.callBudget) !== digest(budget))
                    throw new CloudError('REVISION_CONFLICT');
                return;
            }
            const next = await insert(t, 'authorization', run.project_id, { goal_id: goal.id, subject_kind: grant.subject_kind, subject_ref: grant.subject_ref, requested_by_kind: grant.requested_by_kind, requested_by_ref: grant.requested_by_ref, actions: grant.actions, resources: { ...grant.resources, callBudget: budget }, policy_revision: t.scope.authzRevision, expires_at: new Date(grant.expires_at).toISOString() });
            await rows(t, 'exSetAuthorization', [goal.id, next.id]);
        } });
    const ledger = createCallLedger(persistence, getScope, store, budget, { boundary: async (phase) => { await options.boundary?.(phase, 'call'); } });
    type State = Awaited<ReturnType<typeof service.state>>;
    const target = (s: State, unit: UnitPlan) => s.candidates.filter(c => c.unit_key === unit.key && c.input_fingerprint === unit.fingerprint).at(-1);
    const reviewed = (s: State, candidateId: string) => s.reviews.filter(r => r.candidate_id === candidateId).at(-1);
    const value = async (s: State, artifactId: string) => service.load(await getScope(), s.tender.project.id, artifactId);
    async function sourceClaimCorrection(s: State, unit: UnitPlan, candidate: State['candidates'][number]) {
        if (candidate.actor_kind !== 'assistant' || !s.units.some(current => current.key === unit.key && current.title === unit.title && current.outlineNodeId === unit.outlineNodeId)) return null;
        const prior = reviewed(s, candidate.id);
        if (!prior) return null;
        const original = await value(s, String(candidate.artifact_id));
        const content = unitContent(original.content, unit.requirements, unit.evidence, unit.index);
        const normalized = normalizeSourceClaims(content, unit.title, unit.evidence);
        if (normalized === content) return null;

        // Only the deterministic classification changes. Preserve the independent review of these same words and citations.
        const review = await value(s, String(prior.artifact_id));
        const priorRules = deterministicReview(content, unit.requirements, unit.evidence);
        const previousFindings = review.findings as unknown as Finding[];
        if (review.rulesVersion !== REVIEW_RULES || review.candidateId !== candidate.id ||
            review.targetHash !== digest(original.content) || !Array.isArray(previousFindings) ||
            digest(previousFindings.slice(0, priorRules.length)) !== digest(priorRules) || !blocking(priorRules)) return null;
        const findings = [...deterministicReview(normalized, unit.requirements, unit.evidence), ...previousFindings.slice(priorRules.length)];
        return blocking(findings) ? null : { content: normalized, findings };
    }
    async function model(request: ProviderRequest, prompt: string, context: Data, maxTokens: number, progress: (p: Progress) => Promise<void>, signal: AbortSignal) {
        const messages: Data[] = [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(context) }];
        const input = data({ messages, endpointCode: options.endpointCode, maxTokens, thinking: 'off', purpose: options.purpose });
        const bytes = Buffer.byteLength(JSON.stringify(input));
        if (bytes > 16384)
            throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
        let token = '';
        const callHash = digest({ input, provider: 'atlas', operation: 'chat', version: options.providerVersion, inputLimit: bytes, outputLimit: maxTokens });
        const cached = await persistence.transaction(await getScope(), 'project.read', async (t) => (await wrRows(t, 'wrCachedCall', [request.execution!.runId, request.spec.fingerprint, callHash]))[0]);
        const result = cached ? await store.load(await getScope(), String(cached.file_version_id), String(cached.result_hash)) : await ledger.call(request, { slot: 'model', provider: 'atlas', operation: 'chat', version: options.providerVersion, input, inputLimit: bytes, outputLimit: maxTokens, reuseKnown: true, preflight: async () => { await options.authorizeCost(); token = await services.token('atlas', await getScope(), signal); signal.throwIfAborted(); } }, async (requestId) => { const r = await services.atlas({ token, tenantId: (await getScope()).tenantId, taskId: request.stepId, requestId, messages, endpointCode: options.endpointCode, maxTokens, thinking: 'off', purpose: options.purpose }, progress, signal); return { value: data(r), receipt: requestId, usage: r.usage }; });
        if (result.finishReason === 'length')
            throw new CloudError('CAPABILITY_OUTPUT_LIMIT');
        if (result.finishReason !== 'stop')
            throw new CloudError('CAPABILITY_PROTOCOL');
        try {
            return data(JSON.parse(String(data(result.message).content)));
        }
        catch {
            throw new CloudError('CAPABILITY_PROTOCOL');
        }
    }
    function compact(unit: UnitPlan) { const aliases = new Map(unit.requirements.map((r, i) => [r.id, 'r' + (i + 1)])); const context = data({ title: unit.title, purpose: unit.purpose, requirements: unit.requirements.map(r => ({ ...r, id: aliases.get(r.id) })), evidence: unit.evidence.map(e => ({ id: e.id, kind: e.kind, text: e.text })) }); return { aliases, context, decode: (raw: Data) => { if (!Array.isArray(raw.blocks))
            throw new CloudError('CAPABILITY_PROTOCOL'); return data({ ...raw, blocks: raw.blocks.map(x => { const b = data(x); if (!Array.isArray(b.requirements))
                throw new CloudError('CAPABILITY_PROTOCOL'); return { ...b, requirements: b.requirements.map(k => [...aliases].find(x => x[1] === k)?.[0] ?? k) }; }) }); } }; }
    async function adoption(s: State, unit: UnitPlan, confirmedBy: string | null) {
        const candidate = target(s, unit);
        if (!candidate)
            return data({ waiting: true });
        if (s.adoptions.some(a => a.candidate_id === candidate.id))
            return data({ retained: true });
        const review = reviewed(s, candidate.id);
        if (!review)
            return data({ waiting: true });
        const reviewValue = await value(s, String(review.artifact_id));
        if (blocking((reviewValue.findings as unknown as Finding[]).filter(f => !s.dispositions.some(d => d.action === 'accepted_risk' && d.basis_fingerprint === review.target_hash && s.findings.some(db => db.id === d.finding_id && db.review_run_id === review.review_run_id && db.target_ref.key === f.key)))) || !s.workflow?.policy.autoAdopt && !confirmedBy)
            return data({ waiting: true });
        const parts = s.units.filter(u => u.chapterId === unit.chapterId);
        const selected = parts.map(p => p.key === unit.key ? candidate : s.candidates.find(c => s.adoptions.some(a => a.candidate_id === c.id) && c.unit_key === p.key && c.input_fingerprint === p.fingerprint)).filter((c): c is NonNullable<typeof c> => !!c);
        const complete = selected.length === unit.count;
        const blocks: ChapterContent['blocks'] = [], proof: Evidence[] = [];
        if (complete)
            for (const c of selected.sort((a, b) => Number(a.unit_index) - Number(b.unit_index))) {
                const content = data(await value(s, String(c.artifact_id))).content as unknown as ChapterContent;
                const p = parts.find(p => p.key === c.unit_key)!;
                for (const e of p.evidence)
                    proof.push({ ...e, id: 'u' + c.unit_index + '_' + e.id });
                for (const b of content.blocks)
                    blocks.push({ ...b, id: 'u' + c.unit_index + '_' + b.id, evidence: b.evidence.map(e => 'u' + c.unit_index + '_' + e) });
            }
        return data({ candidateId: candidate.id, reviewId: review.id, targetHash: review.target_hash, confirmedBy, partCandidateIds: selected.map(c => c.id), content: complete ? { schemaVersion: 1, blocks } : null, requirements: parts.flatMap(p => p.requirements), evidence: proof });
    }
    const execute: Provider['execute'] = async (request, progress, signal): Promise<ProviderResult> => {
        const input = request.spec.input, pid = String(input.projectId), vid = String(input.versionId), base = { method: WRITING_METHOD, kind: request.spec.kind };
        try {
            const s = await service.state(await getScope(), pid, vid);
            signal.throwIfAborted();
            let output: Data;
            if (request.spec.kind === 'writing_manual')
                return { kind: 'needs_input', choices: ['continue', 'stop'] };
            if (request.spec.kind === 'writing_window')
                output = data({ final: !!input.final });
            else if (request.spec.kind === 'writing_global') {
                const manuscript = await service.exportHandoff(await getScope(), pid, vid);
                const selectedKeys = s.workflow?.policy.chapterKeys as string[];
                const selectedChapters = manuscript.chapters.filter(c => !selectedKeys?.length || selectedKeys.includes(String(c.key)));
                const missing = selectedChapters.filter(c => c.status !== 'adopted');
                if (!missing.length && !s.waiting.length && s.reviews.some(r => r.review_kind === 'global' && r.target_hash === manuscript.chapterSetHash && !s.findings.some(f => f.review_run_id === r.review_run_id && ['blocking', 'error'].includes(String(f.severity)))))
                    return { kind: 'success', value: data({ ...base, retained: true }), receipt: 'writing-' + request.attemptId };
                let findings: Finding[] = [];
                if (missing.length || s.waiting.length)
                    findings = [{ key: 'manuscript-incomplete', category: 'fact', severity: 'blocking', blocks: [], requirements: [], description: '部分章节尚未采纳或仍待事实/材料，请在协作区处理后继续' }];
                else {
                    const req = s.tender.requirements.filter(r => r.status === 'adopted' && s.units.some(u => u.requirements.some(q => q.id === r.id))).map(r => ({ id: r.id, text: String(r.text_content), category: String(r.category) }));
                    const proof: Evidence[] = [];
                    const blocks = selectedChapters.flatMap((c, index) => { for (const u of s.units.filter(u => u.chapterId === c.id))
                        for (const e of u.evidence)
                            proof.push({ ...e, id: 'c' + index + '_u' + u.index + '_' + e.id }); return ((c.content as unknown as ChapterContent)?.blocks ?? []).map(b => ({ ...b, id: 'c' + index + '_' + b.id, evidence: b.evidence.map(e => 'c' + index + '_' + e) })); });
                    const content: ChapterContent = { schemaVersion: 1, blocks };
                    const raw = await model(request, reviewPrompt + '本轮额外核对章节间主体、时间、数值、重复和矛盾承诺。', data({ requirements: req, content, evidence: proof.map(e => ({ id: e.id, kind: e.kind, text: e.text })) }), 1024, progress, signal);
                    findings = semanticReview(raw, content, req);
                }
                output = data({ findings, targetHash: manuscript.chapterSetHash, candidateId: null, revisions: manuscript.chapters.map(c => ({ id: c.id, revisionId: c.revisionId })), partial: selectedChapters.length !== manuscript.chapters.length });
            }
            else {
                const unit = data(input.unit) as unknown as UnitPlan, candidate = target(s, unit), packed = compact(unit);
                if (request.spec.kind === 'writing_generate') {
                    if (candidate)
                        output = data({ retained: true });
                    else {
                        const sourceProfile = unit.evidence.some(evidence => evidence.sourceProfile);
                        const prompt = sourceProfile ? draftPrompt + ' 项目名称、采购人（或招标人）、编号、采购方式和采购性质为独立字段。根据原文表格分别填写并引用对应证据。' : draftPrompt;
                        const raw = await model(request, prompt, packed.context, 2048, progress, signal);
                        const content = chapterContent(packed.decode(raw), unit.requirements, unit.evidence);
                        output = data({ content, fingerprint: unit.fingerprint });
                    }
                }
                else if (request.spec.kind === 'writing_review' || request.spec.kind === 'writing_recheck') {
                    if (!candidate)
                        throw new CloudError('INPUT_STALE');
                    const prior = reviewed(s, candidate.id), previous = prior ? await value(s, String(prior.artifact_id)) : null;
                    if (previous?.rulesVersion === REVIEW_RULES)
                        output = data({ retained: true });
                    else {
                        const generated = await value(s, String(candidate.artifact_id)), content = unitContent(generated.content, unit.requirements, unit.evidence, unit.index), rules = deterministicReview(content, unit.requirements, unit.evidence);
                        if (generated.sourceClaimRules === SOURCE_CLAIM_RULES) {
                            const original = s.candidates.find(c => c.id === generated.repairedFrom && c.input_fingerprint === unit.fingerprint);
                            const correction = original && await sourceClaimCorrection(s, unit, original);
                            if (!correction || digest(correction.content) !== digest(generated.content)) throw new CloudError('INPUT_STALE');
                            output = data({ candidateId: candidate.id, targetHash: digest(generated.content), findings: correction.findings, rulesVersion: REVIEW_RULES, resolvedCandidateId: original.id });
                            signal.throwIfAborted();
                            return { kind: 'success', value: data({ ...base, ...output }), receipt: 'writing-' + request.attemptId };
                        }
                        const encodedContent = { ...content, blocks: content.blocks.map(b => ({ ...b, requirements: b.requirements.map(r => packed.aliases.get(r)) })) };
                        const saved = prior ? await persistence.transaction(await getScope(), 'project.read', async (t) => (await wrRows(t, 'wrReviewCall', [pid, vid, prior.id]))[0]) : null;
                        const savedResponse = saved ? await store.load(await getScope(), String(saved.file_version_id), String(saved.result_hash)) : null;
                        const raw = savedResponse ? data(JSON.parse(String(data(savedResponse.message).content))) : await model(request, reviewPrompt, data({ ...packed.context, content: encodedContent }), 1024, progress, signal);
                        const decodeReview = data({ ...raw, coverage: Array.isArray(raw.coverage) ? raw.coverage.map(x => { const c = data(x); return { ...c, requirementId: [...packed.aliases].find(x => x[1] === c.requirementId)?.[0] ?? c.requirementId }; }) : raw.coverage, findings: Array.isArray(raw.findings) ? raw.findings.map(x => { const f = data(x); return { ...f, requirements: Array.isArray(f.requirements) ? f.requirements.map(k => [...packed.aliases].find(x => x[1] === k)?.[0] ?? k) : f.requirements }; }) : raw.findings });
                        output = data({ candidateId: candidate.id, targetHash: digest(generated.content), findings: [...rules, ...semanticReview(decodeReview, content, unit.requirements)], rulesVersion: REVIEW_RULES, resolvedCandidateId: generated.repairedFrom ?? null });
                    }
                }
                else if (request.spec.kind === 'writing_repair') {
                    if (!candidate)
                        throw new CloudError('INPUT_STALE');
                    if (input.sourceClaimRules === SOURCE_CLAIM_RULES) {
                        const correction = await sourceClaimCorrection(s, unit, candidate);
                        if (correction) {
                            output = data({ content: correction.content, fingerprint: unit.fingerprint, repairedFrom: candidate.id, sourceClaimRules: SOURCE_CLAIM_RULES });
                            signal.throwIfAborted();
                            return { kind: 'success', value: data({ ...base, ...output }), receipt: 'writing-' + request.attemptId };
                        }
                    }
                    const review = required(reviewed(s, candidate.id)), result = await value(s, String(review.artifact_id)), findings = result.findings as unknown as Finding[];
                    const original = await value(s, String(candidate.artifact_id)), originalContent = unitContent(original.content, unit.requirements, unit.evidence, unit.index), node = s.tender.nodes.find(n => n.section_spec.logicalKey === unit.logicalKey);
                    const dispensablePromise = (f: Finding) => f.category === 'fact' && f.description === '事实或承诺缺少对应类型的已授权证据' && f.blocks.length > 0 && f.blocks.every(id => { const b = originalContent.blocks.find(b => b.id === id); return b?.claim === 'commitment' && b.requirements.length > 0 && b.requirements.every(id => data(node?.section_spec).responses instanceof Array && (data(node?.section_spec).responses as unknown as {
                        requirementId: string;
                        kind: string;
                    }[]).some(r => r.requirementId === id && r.kind === 'method')); });
                    if (candidate.actor_kind !== 'assistant' || review.review_kind === 'recheck' || !blocking(findings) || findings.some(f => f.category === 'decision' || f.category === 'fact' && !dispensablePromise(f)))
                        output = data({ skipped: true });
                    else {
                        const generated = await value(s, String(candidate.artifact_id));
                        if (generated.repairedFrom) {
                            output = data({ skipped: true });
                        }
                        else {
                            const content = unitContent(generated.content, unit.requirements, unit.evidence, unit.index);
                            const affected = [...new Set(findings.flatMap(f => f.blocks))];
                            const allowed = affected.length ? affected : content.blocks.map(b => b.id);
                            const raw = await model(request, repairPrompt + '未被要求的额外承诺必须删除或改为有原文支持的范围描述；不得增加任何授权承诺。', data({ ...packed.context, content: { ...content, blocks: content.blocks.map(b => ({ ...b, requirements: b.requirements.map(r => packed.aliases.get(r)) })) }, findings: findings.map(f => ({ ...f, requirements: f.requirements.map(r => packed.aliases.get(r)) })), allowedBlocks: allowed }), 2048, progress, signal);
                            const next = repairContent(packed.decode(raw), content, allowed, unit.requirements, unit.evidence);
                            output = data({ content: next, fingerprint: unit.fingerprint, repairedFrom: candidate.id });
                        }
                    }
                }
                else if (request.spec.kind === 'writing_adopt') {
                    output = await adoption(s, unit, request.decision === 'continue' ? (await getScope()).actor.id : null);
                    if (output.waiting)
                        return { kind: 'needs_input', choices: ['continue', 'stop'] };
                }
                else
                    throw new CloudError('CONTRACT_INVALID');
            }
            signal.throwIfAborted();
            return { kind: 'success', value: data({ ...base, ...output }), receipt: 'writing-' + request.attemptId };
        }
        catch (error) {
            if (signal.aborted || error instanceof CloudError && ['CAPABILITY_OUTCOME_UNKNOWN', 'CAPABILITY_TRANSPORT'].includes(error.code))
                return { kind: 'unknown', code: error instanceof CloudError ? error.code : 'EXECUTOR_STOPPED' };
            const code = errorEnvelope(error, 'writing').error.code;
            if (['AUTH_EXPIRED', 'FORBIDDEN', 'SCOPE_MISMATCH'].includes(code))
                return { kind: 'authorization_required', code };
            if (code === 'INPUT_STALE')
                return { kind: 'known_failed', code };
            return { kind: 'known_failed', code };
        }
    };
    const provider: Provider = { execute, querySupported: true, query: (r, s, p) => execute(r, p ?? (async () => { }), s) };
    const renew: NonNullable<ExecutionHooks['renewAuthorization']> = async (t, runId) => { const r = (await first<Run>(t, 'exReadRun', [runId]))!, g = (await first<Goal>(t, 'exGoal', [r.goal_id]))!, auth = (await first(t, 'exReadGrant', [g.authorization_id]))!; if (auth.revoked_at || auth.subject_kind !== t.scope.actor.kind || auth.subject_ref !== t.scope.actor.id)
        throw new CloudError('FORBIDDEN'); if (auth.expires_at.getTime() >= Math.min(t.scope.expiresAtMs, Date.now() + 10000))
        return; const a = await insert(t, 'authorization', r.project_id, { goal_id: g.id, subject_kind: auth.subject_kind, subject_ref: auth.subject_ref, requested_by_kind: auth.requested_by_kind, requested_by_ref: auth.requested_by_ref, actions: auth.actions, resources: auth.resources, policy_revision: t.scope.authzRevision, expires_at: new Date(t.scope.expiresAtMs).toISOString() }); await rows(t, 'exSetAuthorization', [g.id, a.id]); };
    const worker = createExecutionWorker(persistence, provider, writingRegistry, options.worker, { parentRunId:options.parentRunId,kinds, refreshScope: getScope, ...(options.boundary ? { boundary: options.boundary } : {}), validateInput: service.validate, applyResult: service.apply, renewAuthorization: renew }, store);
    function plan(s: State, manual = false) {
        const ready = s.units.filter(u => s.handoff.preflight.some(p => p.key === u.logicalKey && p.state === 'writable')), groups = windows(ready), windowNo = Number(s.workflow?.window_no ?? 0), group = groups[windowNo] ?? [];
        const base = { projectId: s.tender.project.id, versionId: s.tender.version.id, basisRevisionId: s.tender.workflow!.basis_revision_id, method: WRITING_METHOD, windowNo };
        const steps: {
            key: string;
            kind: string;
            handlerVersion: string;
            validatorVersion: string;
            dependencies: string[];
            input: Data;
            maxAttempts: number;
        }[] = [];
        for (const [i, u] of group.entries()) {
            const sequence = ['writing_generate', 'writing_review', 'writing_repair', 'writing_recheck', 'writing_adopt'];
            for (const [j, kind] of sequence.entries()) {
                const key = 'w' + windowNo + 'u' + i + 's' + j;
                const dependencies = j ? ['w' + windowNo + 'u' + i + 's' + (j - 1)] : [];
                const previousPart = group.slice(0, i).map(part => part.chapterId).lastIndexOf(u.chapterId);
                // Generation/review may overlap. Adoption of one chapter's parts
                // observes the preceding committed part before assembling its head.
                if (kind === 'writing_adopt' && previousPart >= 0)
                    dependencies.push('w' + windowNo + 'u' + previousPart + 's4');
                steps.push({ key, kind, handlerVersion: '1', validatorVersion: '1', dependencies, input: data({ ...base, unit: u, ...(['writing_review', 'writing_recheck'].includes(kind) ? { rulesVersion: REVIEW_RULES } : {}), ...(kind === 'writing_repair' ? { sourceClaimRules: SOURCE_CLAIM_RULES } : {}) }), maxAttempts: 2 });
            }
        }
        const final = windowNo >= groups.length - 1;
        if (final)
            steps.push({ key: 'global', kind: 'writing_global', handlerVersion: '1', validatorVersion: '1', dependencies: steps.filter(s => s.kind === 'writing_adopt').map(s => s.key), input: data({ ...base, manuscript: digest(s.chapters.map(c => ({ id: c.id, revision: c.current_revision_id, status: c.status }))) }), maxAttempts: 2 });
        steps.push({ key: 'window', kind: manual ? 'writing_manual' : 'writing_window', handlerVersion: '1', validatorVersion: '1', dependencies: manual ? [] : final ? ['global'] : steps.filter(s => s.kind === 'writing_adopt').map(s => s.key), input: data({ ...base, final }), maxAttempts: 2 });
        return { projectId: s.tender.project.id, versionId: s.tender.version.id, target: 'writing-review', maxUnits: 1000, steps: manual ? [steps.at(-1)!] : steps };
    }
    const reader = writingReader(service, repository);
    const api = { service,
        async start(pid: string, vid: string, command: unknown, manual = false) {
            const scope = await getScope(),before=await service.state(scope,pid,vid);
            const prior=before.workflow?.run_id?await persistence.transaction(scope,'execution.read',t=>first<Run>(t,'exReadRunUnlocked',[before.workflow!.run_id])):null;
            const newParent=!!options.parentRunId&&!!prior&&prior.content_parent_run_id!==options.parentRunId;
            if(newParent&&(prior!.active_slot||prior!.observed_state!=='succeeded'))throw new CloudError('REVISION_CONFLICT');
            const s = await service.prepare(scope, pid, vid, command);
            const p = plan(s, manual);
            const key = 'writing-' + digest({ handoff: s.handoff.hash, policy: s.workflow?.policy, manual, plan: p, parent:options.parentRunId??null });
            if (s.workflow?.run_id&&!newParent) {
                await persistence.transaction(scope, 'execution.control', t => renew(t, String(s.workflow!.run_id)));
                const current = await repository.read(scope, String(s.workflow.run_id));
                if (['unknown_outcome', 'reconciling'].includes(String(current.state)))
                    return current;
                const same = await persistence.transaction(scope, 'execution.read', async (t) => { const run = (await first<Run>(t, 'exReadRun', [current.runId]))!, steps = (await rows(t, 'exSteps', [run.id])).filter(x => x.plan_revision_id === run.current_plan_revision_id); return digest(steps.map(x => String(x.input_fingerprint)).sort((a, b) => a.localeCompare(b, 'en'))) === digest(parsePlan(p, writingRegistry).steps.map(x => x.fingerprint).sort((a, b) => a.localeCompare(b, 'en'))); });
                if (current.state!=='stale'&&(same || s.workflow.status==='completed'&&before.workflow?.handoff_hash===s.workflow.handoff_hash&&digest(before.workflow?.policy??null)===digest(s.workflow.policy)))
                    return current;
                const nextKey = key + '-' + current.revision;
                return repository.control(scope, parseExecutionCommand({ schemaVersion: 2, requestId: nextKey, idempotencyKey: nextKey, expectedRevision: current.revision, operation: current.state === 'cancelled' ? 'restart' : 'replan', payload: { runId: current.runId, plan: p } }));
            }
            return repository.control(scope, parseExecutionCommand({ schemaVersion: 2, requestId: key, idempotencyKey: key, expectedRevision: '0', operation: 'start', payload: p }));
        },
        async canRefreshSourceEvidence(pid: string, vid: string, view: Awaited<ReturnType<typeof reader.read>>) {
            const scope = await getScope();
            if (!options.parentRunId || view.tender.stale || view.execution?.state !== 'needs_input' ||
                view.workflow?.handoff_hash === view.handoff.hash) return false;
            return persistence.transaction(scope, 'execution.read', async t => {
                const run = await first<Run>(t, 'exReadRunUnlocked', [view.execution!.runId]);
                if (!run || run.project_id !== pid || run.content_parent_run_id !== options.parentRunId ||
                    run.desired_state !== 'running' || run.observed_state !== 'needs_input') return false;
                const goal = await first<Goal>(t, 'exGoal', [run.goal_id]);
                if (goal?.compilation_version_id !== vid) return false;
                const steps = (await rows<Step>(t, 'exSteps', [run.id])).filter(step => step.plan_revision_id === run.current_plan_revision_id);
                if (steps.some(step => ['running', 'verifying', 'reconciling', 'authorization_required', 'unknown_outcome', 'failed'].includes(step.status)))
                    return false;
                const awaiting = steps.filter(step => step.artifact_contract.kind === 'writing_adopt' && step.status === 'needs_input');
                return awaiting.some(step => {
                    const previous = step.artifact_contract.input.unit as unknown as UnitPlan;
                    const updated = view.units.find(unit => unit.key === previous.key);
                    if (!updated || previous.evidence.some(e => e.sourceProfile) ||
                        !updated.evidence.some(e => e.sourceProfile)) return false;
                    const evidence = updated.evidence.filter(e => !e.sourceProfile);
                    return unitFingerprint({...updated, evidence}) === previous.fingerprint;
                });
            });
        },
        async parkedSourceClaimRepair(pid: string, vid: string, view: Awaited<ReturnType<typeof reader.read>>) {
            if (!options.parentRunId || view.tender.stale || !view.workflow?.policy.autoAdopt ||
                view.workflow.handoff_hash !== view.handoff.hash || view.execution?.state !== 'needs_input' ||
                view.execution.desiredState !== 'running') return null;
            const scope = await getScope(), execution = view.execution;
            const runId = execution.runId;
            if (typeof runId !== 'string') return null;
            const current = await persistence.transaction(scope, 'execution.read', async t => {
                const run = await first<Run>(t, 'exReadRunUnlocked', [runId]);
                if (run?.project_id !== pid || run.content_parent_run_id !== options.parentRunId ||
                    run.observed_state !== 'needs_input' || run.desired_state !== 'running' || run.rev !== execution.revision) return null;
                const goal = await first<Goal>(t, 'exGoal', [run.goal_id]);
                if (goal?.compilation_version_id !== vid) return null;
                const grant = await first(t, 'exReadGrant', [goal.authorization_id]);
                if (!grant || grant.revoked_at || grant.subject_kind !== scope.actor.kind || grant.subject_ref !== scope.actor.id) return null;
                const steps = (await rows<Step>(t, 'exSteps', [run.id])).filter(step => step.plan_revision_id === run.current_plan_revision_id);
                if (steps.some(step => ['running', 'verifying', 'reconciling', 'authorization_required', 'unknown_outcome', 'failed', 'waiting_retry', 'waiting_capability'].includes(step.status))) return null;
                const stored = await first(t, 'exPlan', [run.current_plan_revision_id]);
                return stored ? { steps, plan: parsePlan(stored.configuration, writingRegistry) } : null;
            });
            if (!current) return null;
            const patch = new Set<string>();
            for (const step of current.steps.filter(step => step.kind === 'writing_adopt' && step.status === 'needs_input')) {
                const previous = step.artifact_contract.input.unit as unknown as UnitPlan;
                const unit = view.units.find(unit => unit.fingerprint === previous.fingerprint && unit.key === previous.key &&
                    unit.title === previous.title && unit.outlineNodeId === previous.outlineNodeId);
                if (!unit || evidenceRequests([unit]).length || !view.chapters.some(chapter => chapter.id === unit.chapterId && !chapter.is_user_locked)) continue;
                const recheck = current.steps.find(s => s.kind === 'writing_recheck' && step.artifact_contract.dependencies.includes(s.artifact_contract.key));
                const repair = recheck && current.steps.find(s => s.kind === 'writing_repair' && recheck.artifact_contract.dependencies.includes(s.artifact_contract.key));
                if (repair?.status !== 'succeeded' || repair.artifact_contract.input.sourceClaimRules !== undefined) continue;
                const candidate = target(view, unit);
                if (candidate && await sourceClaimCorrection(view, unit, candidate)) patch.add(repair.artifact_contract.key);
            }
            if (!patch.size) return null;
            const plan = { ...current.plan, steps: current.plan.steps.map(step => patch.has(step.key)
                ? { ...step, input: { ...step.input, sourceClaimRules: SOURCE_CLAIM_RULES, resumedSourceClaimRepair: true } } : step) };
            return async () => {
                await persistence.transaction(scope, 'execution.control', t => renew(t, runId));
                const key = 'writing-claims-' + digest({ run: runId, revision: execution.revision, plan });
                await repository.control(scope, parseExecutionCommand({ schemaVersion: 2, requestId: key, idempotencyKey: key, expectedRevision: execution.revision,
                    operation: 'replan', payload: { runId, plan } }));
            };
        },
        async read(pid: string, vid: string) {
            return reader.read(await getScope(), pid, vid);
        },
        async adopt(pid: string, vid: string, raw: unknown) {
            const command = tenderCommand(raw), ids = command.payload.candidateIds;
            if (!Array.isArray(ids) || !ids.length || ids.length > 20 || ids.some(i => typeof i !== 'string'))
                throw new CloudError('CONTRACT_INVALID');
            const scope = await getScope(), s = await service.state(scope, pid, vid);
            if (ids.some(id => !s.candidates.some(c => c.id === id)))
                throw new CloudError('PROJECT_NOT_FOUND');
            let current = await repository.read(scope, String(s.workflow?.run_id));
            if (current.revision !== command.expectedRevision && !ids.every(id => s.adoptions.some(a => a.candidate_id === id)))
                throw new CloudError('REVISION_CONFLICT');
            for (const candidateId of ids) {
                const candidate = s.candidates.find(c => c.id === candidateId)!, unit = s.units.find(u => u.key === candidate.unit_key && u.fingerprint === candidate.input_fingerprint);
                if (!unit)
                    throw new CloudError('INPUT_STALE');
                const steps = await persistence.transaction(scope, 'execution.read', t => rows(t, 'exSteps', [current.runId]));
                const request = (current.requests as unknown as {
                    id: string;
                    stepId: string;
                    fingerprint: string;
                }[]).find(q => steps.some(st => st.id === q.stepId && data(st.artifact_contract).kind === 'writing_adopt' && data(data(st.artifact_contract).input).unit && data(data(data(st.artifact_contract).input).unit).key === unit.key));
                if (!request)
                    continue;
                const step = await persistence.transaction(scope, 'execution.read', async (t) => (await rows(t, 'exSteps', [current.runId])).find(st => st.id === request.stepId));
                if (data(data(step?.artifact_contract).input).unit && data(data(data(step?.artifact_contract).input).unit).key !== unit.key)
                    continue;
                const key = command.idempotencyKey + '-' + candidateId;
                current = await repository.control(scope, parseExecutionCommand({ schemaVersion: 2, requestId: key, idempotencyKey: key, expectedRevision: current.revision, operation: 'decide', payload: { runId: current.runId, requestId: request.id, fingerprint: request.fingerprint, choice: 'continue' } }));
            }
            return current;
        },
        async control(pid: string, vid: string, raw: unknown) { const cmd = parseExecutionCommand(raw), s = await service.state(await getScope(), pid, vid); if (['start', 'replan'].includes(cmd.operation) || cmd.payload.runId !== s.workflow?.run_id)
            throw new CloudError('FORBIDDEN'); const scope = await getScope(); await persistence.transaction(scope, 'execution.control', t => renew(t, String(s.workflow!.run_id))); return repository.control(scope, cmd); },
        async tick(owner: string, signal?: AbortSignal) {
            const scope = await getScope();
            const pending = await persistence.transaction(scope, 'project.read', t => wrRows(t, 'wrPending'));
            for (const w of pending) {
                if(options.parentRunId){const parent=await persistence.transaction(scope,'execution.read',t=>first<Run>(t,'exReadRunUnlocked',[w.id]));if(parent?.content_parent_run_id!==options.parentRunId)continue;}
                const run = (await repository.read(scope, w.id));
                if (run.state !== 'succeeded')
                    continue;
                const metadata = await persistence.transaction(scope, 'execution.read', async (t) => { const r = (await first<Run>(t, 'exReadRun', [w.id]))!, g = (await first<Goal>(t, 'exGoal', [r.goal_id]))!; return { pid: r.project_id, vid: g.compilation_version_id }; });
                const s = await service.state(scope, metadata.pid, metadata.vid);
                if (s.workflow?.status !== 'running')
                    continue;
                const p = plan(s), key = 'window-' + w.id + '-' + s.workflow.window_no;
                await repository.control(scope, parseExecutionCommand({ schemaVersion: 2, requestId: key, idempotencyKey: key, expectedRevision: run.revision, operation: 'replan', payload: { runId: w.id, plan: p } }));
            }
            return worker.tick(scope, owner, signal);
        },
        async pending() { return persistence.transaction(await getScope(), 'project.read', async (t) => (await wrRows(t, 'wrPending')).length > 0); },
    };
    return Object.freeze(api);
}
