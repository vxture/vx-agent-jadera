/** Explicit bounded R3.3 acceptance. No production business database or OSS. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { environment } from '../test-support/r21-fixtures.mjs';
import { startOssFixture } from '../test-support/oss-fixture.mjs';
import { createHttpPort } from '../dist/platform/http.js';
import { createJwtVerifier } from '../dist/platform/jwt.js';
import { createServiceIdentity } from '../dist/platform/identity.js';
import { readEntitlement } from '../dist/platform/policy.js';
import { authorizeScope } from '../dist/scope.js';
import { createAtlas } from '../dist/capabilities/atlas.js';
import { createFileService } from '../dist/files/service.js';
import { bytesContent } from '../dist/objects/integrity.js';
import { createProposalService } from '../dist/proposals/service.js';
import { emptySetup } from '../dist/proposals/contracts.js';
import { data, digest } from '../dist/execution/contracts.js';
import { createExecutionArtifactStore } from '../dist/execution/artifacts.js';
import { createTenderWorkflow } from '../dist/tender/workflow.js';
import { METHOD } from '../dist/tender/rules.js';
import { readModel } from './data-model.mjs';
const config = JSON.parse(await (async () => {
    let s = '';
    for await (const chunk of process.stdin) {
        s += chunk;
    }
    return s;
})());
assert.equal(config.authorization, 'R33-supplement-2');
const prior = path.resolve('../out/r33-evidence'), destination = path.resolve('../out/r33-supplement-2026-12-09');
fs.mkdirSync(destination, { recursive: true });
const lock = fs.openSync(path.join(destination, 'execution.lock'), 'wx');
const durable = path.join(destination, 'authorized-calls.json');
const priorCalls = fs.existsSync(durable) ? JSON.parse(fs.readFileSync(durable, 'utf8')) : [];
assert(config.resumeCompletedPlanning === true && priorCalls.length === 2 && priorCalls.every(c => c.status === 'returned' && c.finishReason === 'stop') || config.resumePaidReview === true && priorCalls.length === 1 && priorCalls[0].status === 'returned' && priorCalls[0].finishReason === 'stop' || !config.resumePaidReview && priorCalls.length === 0, 'Supplement budget cannot reset or replay an unknown call');
const result = { schema: 'jadera-r33-supplement/1', date: new Date().toISOString(), status: 'incomplete', modelCalls: 0, parseInvokes: 0, configuredOutput: 0, modelContextBytes: 0, productionChanges: 0, receipts: [], scope: 'Real existing Atlas identity; owned temporary PG and OSS fixture; no production business writes' };
let env, oss, workflow, identityScope, project;
const calls = [...priorCalls];
result.modelCalls = calls.length;
result.configuredOutput = calls.reduce((n, x) => n + x.maxTokens, 0);
result.modelContextBytes = calls.reduce((n, x) => n + x.bytes, 0);
try {
    const route = JSON.parse(fs.readFileSync(path.join(prior, 'current-route.json'), 'utf8')).metadata.map(s => {
        try {
            return JSON.parse(s);
        }
        catch {
            return null;
        }
    }).find(Boolean), price = JSON.parse(JSON.parse(fs.readFileSync(path.join(prior, 'current-price.json'), 'utf8')).metadata[0]);
    assert.equal(route.primary, 'deepseek-v4-flash');
    assert.equal(route.fallback, null);
    assert.equal(price.currency, 'CNY');
    assert.equal(price.billingMode, 'token');
    assert.equal(Number(price.inputUnitPrice), 2);
    assert.equal(Number(price.outputUnitPrice), 8);
    assert.equal(Number(price.requestUnitPrice), 0);
    result.priceBound = { upstreamMaxCny: (32768 * 2 + 4096 * 8) / 1000000, currency: 'CNY', notPlatformInvoice: true };
    const source = fs.readFileSync(config.sample), sha256 = createHash('sha256').update(source).digest('hex');
    assert.equal(source.length, 22527);
    assert.equal(sha256, '846bc6e4aaae8c8039c4b3bdc33f75a4eac30898950858bde5db57e037407dcf');
    result.source = { sha256, bytes: source.length };
    const identityHttp = createHttpPort(config.issuer), verify = createJwtVerifier(identityHttp, config.issuer, '/oidc/jwks'), proof = await verify(config.tokens.vxture, 'vxture');
    const binding = { tenantId: proof.tenant_id, workspaceId: proof.workspace_id, productId: randomUUID() }, platform = createHttpPort(config.platform, { verifiedTunnel: true });
    const actions = ['project.read', 'project.write', 'file.read', 'file.write', 'execution.read', 'execution.work', 'execution.control', 'capability.invoke'];
    const policy = { async evaluate() {
            await readEntitlement(platform, config.tokens.vxture, binding.workspaceId, config.productCode);
            return { ...binding, orgId: proof.org_id ?? null, allowedActions: actions, authzRevision: 1, expiresAtMs: Math.min(proof.exp * 1000, Date.now() + 60000) };
        } };
    const actor = 'r33-acceptance', identity = createServiceIdentity(verify, { audience: 'vxture', productCode: config.productCode, serviceActor: actor }, policy, { kind: 'service', id: actor });
    const getScope = () => authorizeScope(identity, { value: config.tokens.vxture }, { workspaceId: binding.workspaceId, productId: binding.productId, action: 'execution.work' });
    identityScope = await getScope();
    env = await environment();
    const f = await env.fixture({ binding, grant: { allowedActions: actions, mode: 'service', actor: { kind: 'service', id: actor }, requestedBy: { kind: 'service', id: actor } } });
    oss = await startOssFixture();
    const files = createFileService(f.persistence, oss.store), proposals = createProposalService(f.persistence, files, async () => [{ id: actor, name: 'R33 development acceptance', active: true }]);
    const fileId = randomUUID();
    await files.prepare(identityScope, { id: fileId, name: path.basename(config.sample), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: source.length, sha256: result.source.sha256, purpose: 'main', origin: 'external' });
    await files.upload(identityScope, fileId, bytesContent(source));
    await files.confirm(identityScope, fileId);
    const setup = emptySetup();
    setup.project.name = 'R33 补测（隔离）';
    setup.project.ownerId = actor;
    setup.version.ownerId = actor;
    setup.version.requirements.targetPages = 12;
    setup.files = [{ fileVersionId: fileId, purpose: 'main', issuer: '', sourceRef: '', publishedAt: '' }];
    const draftKey = randomUUID(), draft = await proposals.saveDraft(identityScope, setup, '0', draftKey);
    project = await proposals.create(identityScope, { schemaVersion: 1, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision: draft.revision, payload: { configuration: setup, draftKey } });
    const atlas = createAtlas(createHttpPort(config.atlas, { verifiedTunnel: true }));
    const services = { token: async (audience) => config.tokens[audience], runos: async () => {
            throw Error('Supplement must reuse parsed checkpoint, no Runos call');
        }, atlas: async (input, progress, signal) => {
            assert(!config.resumeCompletedPlanning, 'Offline receipt recovery must not invoke Atlas');
            assert(result.modelCalls < 2, 'Authorized2calls exhausted');
            assert(input.maxTokens <= 2048);
            if (config.resumePaidReview) {
                const step = (await env.admin.query('SELECT kind FROM execution.steps WHERE id=$1', [input.taskId])).rows[0];
                assert.equal(step.kind, 'tender_plan', 'Existing paid review must restore by exact request hash, not invoke again');
            }
            const normalized = JSON.stringify({ messages: input.messages, endpointCode: input.endpointCode, thinking: 'off', maxTokens: input.maxTokens, purpose: 'acceptance' }), bytes = Buffer.byteLength(normalized);
            assert(result.modelContextBytes + bytes <= 32768, 'Authorized context exhausted');
            assert(result.configuredOutput + input.maxTokens <= 4096);
            result.modelCalls++;
            result.modelContextBytes += bytes;
            result.configuredOutput += input.maxTokens;
            const entry = { requestId: input.requestId, taskId: input.taskId, requestSha256: createHash('sha256').update(normalized).digest('hex'), bytes, maxTokens: input.maxTokens, status: 'sent', startedAt: new Date().toISOString() };
            calls.push(entry);
            const fd = fs.openSync(durable, 'w');
            try {
                fs.writeFileSync(fd, JSON.stringify(calls, null, 2));
                fs.fsyncSync(fd);
            }
            finally {
                fs.closeSync(fd);
            }
            const response = await atlas(input, progress, signal);
            assert.equal(response.modelCode, 'deepseek-v4-flash');
            Object.assign(entry, { status: 'returned', finishReason: response.finishReason, usage: response.usage });
            fs.writeFileSync(durable, JSON.stringify(calls, null, 2));
            fs.writeFileSync(path.join(destination, 'private-model-' + result.modelCalls + '.json'), JSON.stringify(response));
            return response;
        } };
    let restoredPaid = false;
    workflow = createTenderWorkflow({ persistence: f.persistence, files, getScope, services, endpointCode: 'chat/default', providerVersion: 'r33-supplement-verified', purpose: 'acceptance', legacyBudgetForAcceptance: true, authorizeCost: async () => {
            assert(result.priceBound.upstreamMaxCny < 0.10);
        }, boundary: async (phase, attemptId) => {
            if (!config.resumePaidReview && !config.resumeCompletedPlanning || restoredPaid || phase !== 'dispatch_intent') {
                return;
            }
            const attempt = (await env.admin.query('SELECT a.*,s.kind FROM execution.attempts a JOIN execution.steps s ON s.id=a.step_id WHERE a.id=$1', [attemptId])).rows[0];
            if (attempt.kind !== (config.resumeCompletedPlanning ? 'tender_plan' : 'tender_confirm')) {
                return;
            }
            const first = path.join(destination, config.resumeCompletedPlanning ? 'second-attempt' : 'first-attempt'), server = JSON.parse(JSON.parse(fs.readFileSync(path.join(first, 'server-receipts.json'), 'utf8')).metadata[0]);
            assert.equal(server.requestId, priorCalls[config.resumeCompletedPlanning ? 1 : 0].requestId);
            assert.equal(server.status, 'success');
            assert.equal(server.finishReason, 'stop');
            const cp = JSON.parse(fs.readFileSync(path.join(first, 'private-paid-checkpoint.json'), 'utf8')), original = cp.rows['execution.provider_calls'].find(c => c.request_ref === server.requestId), response = data(JSON.parse(fs.readFileSync(path.join(first, config.resumeCompletedPlanning ? 'private-model-2.json' : 'private-model-1.json'), 'utf8')));
            assert.equal(digest(response), original.result_hash);
            const file = await createExecutionArtifactStore(files).save(await getScope(), randomUUID(), response), row = { ...original, id: randomUUID(), tenant_id: binding.tenantId, workspace_id: binding.workspaceId, product_id: binding.productId, project_id: attempt.project_id, run_id: attempt.run_id, step_id: attempt.step_id, attempt_id: attempt.id, execution_fence: attempt.execution_fence, file_version_id: file };
            const table = readModel().tables.find(t => t.schema === 'execution' && t.name === 'provider_calls'), columns = table.columns.map(c => c.name);
            await env.admin.query('INSERT INTO execution.provider_calls(' + columns.join(',') + ') SELECT ' + columns.join(',') + ' FROM jsonb_populate_record(NULL::execution.provider_calls,$1::jsonb)', [JSON.stringify(row)]);
            restoredPaid = true;
            result.restoredPaidReceipt = { requestId: server.requestId, sha256: original.result_hash, originalTaskId: server.taskId, exactRequestHash: original.request_hash, reconciledServerStop: true };
        } });
    const pid = String(project.projectId), vid = String(project.versionId), checkpoint = JSON.parse(fs.readFileSync(config.resumeCompletedPlanning ? path.join(destination, 'second-attempt/private-paid-checkpoint.json') : path.join(prior, 'private-paid-checkpoint.json'), 'utf8'));
    await workflow.start(pid, vid, { method: METHOD, autoConfirm: true, autoPlan: true }, '0');
    const initial = await workflow.read(pid, vid), sv = initial.project.current_main_source_version_id;
    await env.admin.query('BEGIN');
    try {
        for (const u of checkpoint.rows['proposal.source_units']) {
            assert.equal(createHash('sha256').update(u.text_content).digest('hex'), u.text_hash);
            assert.equal(u.anchor.parser, 'markitdown-1.0.0');
            await env.admin.query('INSERT INTO proposal.source_units(id,tenant_id,workspace_id,product_id,project_id,source_version_id,parse_revision,anchor,text_hash,text_content) VALUES($1,$2,$3,$4,$5,$6,1,$7::jsonb,$8,$9)', [u.id, binding.tenantId, binding.workspaceId, binding.productId, pid, sv, JSON.stringify(u.anchor), u.text_hash, u.text_content]);
        }
        const model = readModel();
        for (const name of ['requirements', 'requirement_revisions', 'citations', 'tender_issues', 'tender_decisions', ...(config.resumeCompletedPlanning ? ['requirement_baselines', 'baseline_members'] : [])]) {
            const table = model.tables.find(t => t.schema === 'proposal' && t.name === name), columns = table.columns.map(c => c.name);
            for (const original of checkpoint.rows['proposal.' + name]) {
                const row = { ...original, tenant_id: binding.tenantId, workspace_id: binding.workspaceId, product_id: binding.productId, project_id: pid, compilation_version_id: vid };
                if (name === 'requirement_revisions') {
                    row.basis_revision_id = initial.version.current_basis_revision_id;
                    row.input_fingerprint = initial.workflow.input_fingerprint;
                    row.response_scope = { ...row.response_scope, analysisId: initial.workflow.analysis_id };
                }
                if (name === 'tender_issues') {
                    row.analysis_id = initial.workflow.analysis_id;
                }
                if (name === 'requirement_baselines') {
                    row.analysis_id = initial.workflow.analysis_id;
                    row.basis_revision_id = initial.version.current_basis_revision_id;
                    row.input_fingerprint = initial.workflow.input_fingerprint;
                }
                if (name === 'tender_decisions') {
                    row.input_fingerprint = initial.workflow.input_fingerprint;
                }
                await env.admin.query('INSERT INTO proposal.' + name + '(' + columns.join(',') + ') SELECT ' + columns.join(',') + ' FROM jsonb_populate_record(NULL::proposal.' + name + ',$1::jsonb)', [JSON.stringify(row)]);
            }
        }
        if (config.resumeCompletedPlanning) {
            const baseline = checkpoint.rows['proposal.requirement_baselines'][0];
            assert(baseline);
            await env.admin.query('UPDATE proposal.tender_workflows SET baseline_id=$1,revision=revision+1 WHERE project_id=$2 AND compilation_version_id=$3', [baseline.id, pid, vid]);
            await env.admin.query("UPDATE proposal.compilation_versions SET status='requirements_confirmed',revision=revision+1 WHERE project_id=$1 AND id=$2", [pid, vid]);
        }
        await env.admin.query('COMMIT');
    }
    catch (error) {
        await env.admin.query('ROLLBACK');
        throw error;
    }
    let view = await workflow.read(pid, vid);
    assert.equal(view.units.length, 95);
    assert.equal(view.requirements.length, 33);
    assert.equal(view.citations.length, config.resumeCompletedPlanning ? 55 : 43);
    assert.equal(view.issues.filter(i => i.resolution_kind === 'selection').length, config.resumeCompletedPlanning ? 2 : 1);
    result.reused = { sourceUnits: 95, requirements: 33, citations: 43, previousAtlasCalls: 4, previousParserInvokes: 1, userScoringChoiceRetained: true };
    for (let n = 0; n < 10; n++) {
        result.stage = 'step-' + n;
        const worked = await workflow.tick('r33_supplement');
        view = await workflow.read(pid, vid);
        fs.writeFileSync(path.join(destination, 'private-current-view.json'), JSON.stringify(view));
        console.log(JSON.stringify({ step: n, worked, state: view.execution.state, modelCalls: result.modelCalls, requirements: view.requirements.length, citations: view.citations.length, outlineNodes: view.nodes.length }));
        if (view.execution.state === 'needs_input' && config.resumePaidReview) {
            const open = view.issues.filter(i => !i.decision_id);
            assert.equal(open.length, 1);
            const issue = open[0];
            assert(issue.title.includes('评分细则引用'));
            assert.equal(issue.options[1], '按本询价函现有评分框架另行明确具体评分项');
            await workflow.service.decide(await getScope(), pid, vid, { schemaVersion: 1, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision: view.workflow.rev, payload: { issueId: issue.id, choice: 1, note: '承接用户既有测试授权：按本文件详细评分表20/50/30；保留正文40/30/30冲突。不是新的正式采购澄清。', effects: {} } });
            view = await workflow.read(pid, vid);
            const pricing = view.requirements.find(r => r.response_scope.key === 'b1_r16'), sourceUnit = view.units.find(u => u.text.includes('价格偏差百分比'));
            assert(pricing && sourceUnit);
            assert(pricing.category === 'scoring');
            await workflow.service.editRequirement(await getScope(), pid, vid, { schemaVersion: 1, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision: view.workflow.rev, payload: { requirementId: pricing.requirement_id, text: '价格评分原文完整细则（保留原始表达）：\n' + sourceUnit.text, disposition: 'included' } });
            view = await workflow.read(pid, vid);
            await workflow.start(pid, vid, view.workflow.policy, view.workflow.rev);
            result.existingUserChoiceAppliedToDuplicateIssue = true;
            result.exactPricingRuleRetained = true;
            continue;
        }
        if (!worked || ['failed', 'unknown_outcome', 'needs_input', 'authorization_required'].includes(view.execution.state)) {
            break;
        }
    }
    result.requirements = view.requirements.length;
    result.citations = view.citations.length;
    result.nodes = view.nodes.length;
    result.covered = new Set(view.links.map(l => l.requirement_revision_id)).size;
    result.pages = view.nodes.reduce((n, x) => n + x.section_spec.pages, 0);
    result.baseline = Boolean(view.baseline);
    result.state = view.execution.state;
    result.receipts = (await env.admin.query('SELECT provider,status,request_ref,provider_receipt_ref,usage FROM execution.provider_calls WHERE project_id=$1 ORDER BY created_at', [pid])).rows;
    assert.equal(view.execution.state, 'succeeded');
    assert(view.baseline && view.nodes.length);
    assert.equal(result.pages, 12);
    assert.equal(result.covered, view.requirements.filter(r => r.status === 'adopted').length);
    assert.equal(result.parseInvokes, 0);
    assert(result.modelCalls <= 2 && result.configuredOutput <= 4096 && result.modelContextBytes <= 32768);
    assert(result.receipts.every(c => c.status === 'succeeded'));
    for (const q of view.citations) {
        const u = view.units.find(u => u.id === q.source_unit_id);
        assert(u);
        assert.equal(u.text.slice(q.span.start, q.span.end), q.quote);
        assert.equal(createHash('sha256').update(q.quote).digest('hex'), q.quote_hash);
    }
    result.budgetReconciliation = (await env.admin.query('SELECT coverage_summary FROM proposal.outline_revisions WHERE id=$1', [view.workflow.outline_revision_id])).rows[0].coverage_summary.budgetReconciliation;
    result.status = 'passed';
}
catch (error) {
    result.errorCode = typeof error.code === 'string' ? error.code : 'ACCEPTANCE_NOT_COMPLETE';
    fs.writeFileSync(path.join(destination, 'private-error.json'), JSON.stringify({ name: error.name, message: error.message, stack: error.stack }));
}
finally {
    try {
        if (env && identityScope) {
            const rows = {};
            for (const t of readModel().tables) {
                rows[t.schema + '.' + t.name] = (await env.admin.query('SELECT * FROM ' + t.schema + '.' + t.name + ' WHERE tenant_id=$1 AND workspace_id=$2 AND product_id=$3', [identityScope.tenantId, identityScope.workspaceId, identityScope.productId])).rows;
            }
            fs.writeFileSync(path.join(destination, 'private-paid-checkpoint.json'), JSON.stringify({ rows, objects: oss ? [...oss.records].map(([key, b]) => ({ key, base64: b.toString('base64') })) : [] }));
        }
        await env?.close();
        await oss?.close();
        result.cleanup = 'passed';
    }
    catch {
        result.cleanup = 'failed';
        result.status = 'incomplete';
    }
    fs.writeFileSync(path.join(destination, 'live-results.json'), JSON.stringify(result, null, 2));
    fs.closeSync(lock);
    fs.unlinkSync(path.join(destination, 'execution.lock'));
    console.log(JSON.stringify(result));
    if (result.status !== 'passed') {
        process.exitCode = 1;
    }
}
