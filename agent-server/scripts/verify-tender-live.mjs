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
import { createRunos } from '../dist/capabilities/runos.js';
import { createFileService } from '../dist/files/service.js';
import { bytesContent } from '../dist/objects/integrity.js';
import { createProposalService } from '../dist/proposals/service.js';
import { emptySetup } from '../dist/proposals/contracts.js';
import { createTenderWorkflow } from '../dist/tender/workflow.js';
import { METHOD } from '../dist/tender/rules.js';
import { readModel } from './data-model.mjs';
const command = (payload, expectedRevision) => ({ schemaVersion: 1, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision, payload });
let raw = '';
for await (const c of process.stdin) {
    raw += c;
}
const config = JSON.parse(raw);
raw = '';
assert.equal(config.authorization, 'R33-bounded-real');
const destination = path.resolve('../out/r33-evidence');
fs.mkdirSync(destination, { recursive: true });
const result = { schema: 'jadera-r33-live/1', status: 'failed', date: new Date().toISOString(), modelCalls: 0, parseInvokes: 0, configuredOutput: 0, modelContextBytes: 0, productionChanges: 0, scope: 'Existing prod identity/Atlas/Runos; owned temporary PG and OSS SDK fixture', stage: 'preflight', receipts: [] };
const resumeFolder = typeof config.resumeCheckpoint === 'string' ? config.resumeCheckpoint : 'first-real-attempt';
assert(['first-real-attempt', 'second-real-attempt'].includes(resumeFolder));
const previous = config.resumeCheckpoint ? JSON.parse(fs.readFileSync(path.join(destination, resumeFolder, 'live-results.json'), 'utf8')) : null;
if (previous) {
    result.modelCalls = previous.modelCalls;
    result.parseInvokes = previous.parseInvokes;
    result.configuredOutput = previous.configuredOutput;
    result.modelContextBytes = previous.modelContextBytes;
    result.priorAttempt = { modelCalls: previous.modelCalls, parseInvokes: previous.parseInvokes, receipt: previous.receipts.find(c => c.provider === 'atlas')?.request_ref, authoritativeTermination: 'length; confirmed read-only in Atlas, incomplete content not adopted' };
}
let env, oss, workflow, project, identityScope;
try {
    const route = JSON.parse(fs.readFileSync(path.join(destination, 'current-route.json'), 'utf8')).metadata.map(s => {
        try {
            return JSON.parse(s);
        }
        catch {
            return null;
        }
    }).filter(Boolean)[0];
    const price = JSON.parse(JSON.parse(fs.readFileSync(path.join(destination, 'current-price.json'), 'utf8')).metadata[0]);
    assert.equal(route.primary, 'deepseek-v4-flash');
    assert.equal(route.fallback, null);
    assert.equal(price.currency, 'CNY');
    assert.equal(price.billingMode, 'token');
    assert.equal(Number(price.inputUnitPrice), 2);
    assert.equal(Number(price.outputUnitPrice), 8);
    assert.equal(Number(price.requestUnitPrice), 0);
    result.priceBound = { endpoint: route.endpoint, model: route.primary, currency: 'CNY', upstreamMaxCny: (65536 * 2 + 8192 * 8) / 1000000, scope: 'Current upstream tariff, normal metered use; not a platform invoice' };
    const source = fs.readFileSync(config.sample);
    assert.equal(source.length, 22527);
    result.source = { filename: path.basename(config.sample), bytes: source.length, sha256: createHash('sha256').update(source).digest('hex') };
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
    setup.project.name = 'R33 小文件开发验收';
    setup.project.ownerId = actor;
    setup.version.ownerId = actor;
    setup.version.requirements.targetPages = 12;
    setup.files = [{ fileVersionId: fileId, purpose: 'main', issuer: '', sourceRef: '', publishedAt: '' }];
    const draftKey = randomUUID(), draft = await proposals.saveDraft(identityScope, setup, '0', draftKey);
    project = await proposals.create(identityScope, { schemaVersion: 1, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision: draft.revision, payload: { configuration: setup, draftKey } });
    const atlas = createAtlas(createHttpPort(config.atlas, { verifiedTunnel: true })), runos = createRunos(createHttpPort(config.runos, { verifiedTunnel: true }));
    const services = { token: async (audience) => config.tokens[audience], atlas: async (input, progress, signal) => {
            assert(result.modelCalls < 4);
            assert(input.maxTokens <= 2048);
            const bytes = Buffer.byteLength(JSON.stringify({ messages: input.messages, endpointCode: input.endpointCode, thinking: 'off', maxTokens: 2048, purpose: 'acceptance' }));
            assert(result.modelContextBytes + bytes <= 65536);
            result.modelContextBytes += bytes;
            result.modelCalls++;
            result.configuredOutput += input.maxTokens;
            const response = await atlas(input, progress, signal);
            assert.equal(response.modelCode, 'deepseek-v4-flash');
            return response;
        }, runos: async (name, ...args) => {
            if (name === 'runos_invoke') {
                assert(result.parseInvokes < 1);
                result.parseInvokes++;
            }
            return runos(name, ...args);
        } };
    workflow = createTenderWorkflow({ persistence: f.persistence, files, getScope, services, endpointCode: 'chat/default', providerVersion: 'r33-live-verified', purpose: 'acceptance', legacyBudgetForAcceptance: true, authorizeCost: async () => {
            assert(result.priceBound.upstreamMaxCny < 0.20);
        } });
    const pid = String(project.projectId), vid = String(project.versionId);
    if (previous) {
        assert.equal(previous.source.sha256, result.source.sha256);
        const checkpoint = JSON.parse(fs.readFileSync(path.join(destination, resumeFolder, 'private-paid-checkpoint.json'), 'utf8')), view = await proposals.overview(identityScope, pid), sv = view.project.current_main_source_version_id;
        const units = checkpoint.rows['proposal.source_units'].sort((a, b) => Number(a.unit_no) - Number(b.unit_no));
        assert(units.length);
        await env.admin.query('BEGIN');
        try {
            for (const u of units) {
                assert.equal(createHash('sha256').update(u.text_content).digest('hex'), u.text_hash);
                assert.equal(u.anchor.parser, 'markitdown-1.0.0');
                await env.admin.query('INSERT INTO proposal.source_units(id,tenant_id,workspace_id,product_id,project_id,source_version_id,parse_revision,anchor,text_hash,text_content) VALUES($1,$2,$3,$4,$5,$6,1,$7::jsonb,$8,$9)', [u.id, binding.tenantId, binding.workspaceId, binding.productId, pid, sv, JSON.stringify(u.anchor), u.text_hash, u.text_content]);
            }
            await env.admin.query('COMMIT');
        }
        catch (e) {
            await env.admin.query('ROLLBACK');
            throw e;
        }
        result.reusedParse = { units: units.length, sourceSha256: result.source.sha256, priorReceipt: previous.receipts.find(c => c.provider === 'runos')?.provider_receipt_ref ?? previous.reusedParse?.priorReceipt };
    }
    await workflow.start(pid, vid, { method: METHOD, autoConfirm: true, autoPlan: true }, '0');
    if (resumeFolder === 'second-real-attempt') {
        const checkpoint = JSON.parse(fs.readFileSync(path.join(destination, resumeFolder, 'private-paid-checkpoint.json'), 'utf8')), current = await workflow.read(pid, vid), model = readModel();
        await env.admin.query('BEGIN');
        try {
            for (const name of ['requirements', 'requirement_revisions', 'citations', 'tender_issues']) {
                const table = model.tables.find(t => t.schema === 'proposal' && t.name === name), columns = table.columns.map(c => c.name);
                for (const original of checkpoint.rows['proposal.' + name]) {
                    const row = { ...original, tenant_id: binding.tenantId, workspace_id: binding.workspaceId, product_id: binding.productId, project_id: pid, compilation_version_id: vid };
                    if (name === 'requirement_revisions') {
                        row.basis_revision_id = current.version.current_basis_revision_id;
                        row.input_fingerprint = current.workflow.input_fingerprint;
                        row.response_scope = { ...row.response_scope, analysisId: current.workflow.analysis_id };
                    }
                    if (name === 'tender_issues') {
                        row.analysis_id = current.workflow.analysis_id;
                    }
                    await env.admin.query('INSERT INTO proposal.' + name + '(' + columns.join(',') + ') SELECT ' + columns.join(',') + ' FROM jsonb_populate_record(NULL::proposal.' + name + ',$1::jsonb)', [JSON.stringify(row)]);
                }
            }
            await env.admin.query('COMMIT');
        }
        catch (e) {
            await env.admin.query('ROLLBACK');
            throw e;
        }
        const restored = await workflow.read(pid, vid), score = restored.issues.find(i => i.options.some(o => /20.*50.*30/.test(o)));
        assert(score, 'Expected retained scoring conflict');
        const choice = score.options.findIndex(o => /20.*50.*30/.test(o));
        await workflow.service.decide(await getScope(), pid, vid, command({ issueId: score.id, choice, note: '依据用户既有测试指示：测试稿按详细评分表20/50/30，保留正文40/30/30冲突说明。', effects: {} }, restored.workflow.rev));
        result.reusedExtraction = { requirements: restored.requirements.length, originalQuotesRevalidated: true, priorModelCalls: 2 };
    }
    for (let tick = 0; tick < 9; tick++) {
        result.stage = 'step-' + tick;
        const worked = await workflow.tick('r33_real'), view = await workflow.read(pid, vid);
        fs.writeFileSync(path.join(destination, 'private-current-view.json'), JSON.stringify(view, null, 2) + '\n');
        console.log(JSON.stringify({ stage: result.stage, state: view.execution?.state, completed: view.execution?.completed, modelCalls: result.modelCalls, parseInvokes: result.parseInvokes, requirements: view.requirements.length, issues: view.issues.map(i => ({ id: i.id, title: i.title, options: i.options, answered: !!i.decision_id })) }));
        if (view.execution?.state === 'succeeded') {
            result.status = 'passed';
            break;
        }
        if (view.execution?.state === 'needs_input') {
            for (const issue of view.issues.filter(i => !i.decision_id)) {
                const labels = issue.options, detail = issue.title + ' ' + issue.detail;
                if (!/(评分|分值|权重)/.test(detail)) {
                    throw Error('Unresolved substantial choice outside prior test decision');
                }
                const choice = labels.findIndex(s => /详细|细则|评分表|20.*50.*30/.test(s));
                assert(choice >= 0, 'No exact detailed-table choice');
                const effects = {};
                for (const r of view.requirements.filter(r => issue.affected_keys.includes(r.response_scope.key) && r.response_scope.scope === 'uncertain')) {
                    effects[r.response_scope.key] = 'included';
                }
                const current = await workflow.read(pid, vid);
                await workflow.service.decide(await getScope(), pid, vid, command({ issueId: issue.id, choice, note: '依据用户既有测试指示：测试稿按详细评分表20/50/30，保留正文40/30/30冲突说明。', effects }, current.workflow.rev));
            }
            const current = await workflow.read(pid, vid), q = current.execution.requests[0];
            assert(q);
            await workflow.control(pid, vid, { schemaVersion: 2, requestId: randomUUID(), idempotencyKey: randomUUID(), expectedRevision: current.execution.revision, operation: 'decide', payload: { runId: current.execution.runId, requestId: q.id, fingerprint: q.fingerprint, choice: 'confirm' } });
            continue;
        }
        if (!worked || ['failed', 'unknown_outcome', 'waiting_capability', 'authorization_required'].includes(view.execution?.state)) {
            break;
        }
    }
    const view = await workflow.read(pid, vid), calls = (await env.admin.query('SELECT provider,status,request_ref,provider_receipt_ref,usage FROM execution.provider_calls WHERE run_id=$1 ORDER BY created_at', [view.execution.runId])).rows;
    result.receipts = calls;
    result.requirements = view.requirements.length;
    result.citations = view.citations.length;
    result.nodes = view.nodes.length;
    result.covered = view.links.length;
    result.pages = view.nodes.reduce((s, n) => s + n.section_spec.pages, 0);
    result.state = view.execution.state;
    assert.equal(view.execution.state, 'succeeded');
    assert(view.baseline && view.requirements.length && view.nodes.length);
    assert.equal(result.pages, 12);
    assert.equal(result.parseInvokes, 1);
    assert(result.modelCalls <= 4 && result.configuredOutput <= 8192 && result.modelContextBytes <= 65536);
    assert(calls.every(c => c.status === 'succeeded'));
    const usage = calls.filter(c => c.provider === 'atlas').map(c => c.usage);
    assert(usage.every(Boolean));
    const confirmedPrior = previous ? JSON.parse(JSON.parse(fs.readFileSync(path.join(destination, 'first-real-attempt/live-server-receipts.json'), 'utf8')).metadata[0]) : null;
    const priorSecond = resumeFolder === 'second-real-attempt' ? JSON.parse(fs.readFileSync(path.join(destination, resumeFolder, 'live-server-receipts.json'), 'utf8')).metadata.map(x => JSON.parse(x)) : [];
    const input = (confirmedPrior?.input ?? 0) + priorSecond.reduce((n, u) => n + u.input, 0) + usage.reduce((n, u) => n + u.promptTokens, 0), output = (confirmedPrior?.output ?? 0) + priorSecond.reduce((n, u) => n + u.output, 0) + usage.reduce((n, u) => n + u.completionTokens, 0);
    result.usage = { inputTokens: input, outputTokens: output, upstreamCny: (input * 2 + output * 8) / 1000000 };
    assert(input <= 65536 && output <= 8192);
}
catch (error) {
    result.status = 'failed';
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
        result.status = 'failed';
    }
    fs.writeFileSync(path.join(destination, 'live-results.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result));
    if (result.status !== 'passed') {
        process.exitCode = 1;
    }
}
