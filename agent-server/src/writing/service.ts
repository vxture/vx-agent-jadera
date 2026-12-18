import { randomUUID } from 'node:crypto';
import type { Scope } from '../scope.js';
import type { PersistencePort, TransactionContext as Tx } from '../ports.js';
import { CloudError, TransactionRollbackConflict } from '../errors.js';
import { data, digest, type Data, type StepSpec } from '../execution/contracts.js';
import { queryStatement } from '../persistence/session.js';
import { createTenderService, tenderCommand, workflowContext, sourceUnits, tdRows, type Row } from '../tender/service.js';
import { rows as exRows } from '../execution/repository.js';
import type { ArtifactStore } from '../execution/artifacts.js';
import type { createFileService } from '../files/service.js';
import { id } from '../proposals/contracts.js';
import { chapterContent, unitContent, blocking, text, exact, WRITING_METHOD, type Finding } from './content.js';
import { writingUnits, nodeHash, unitFingerprint, type UnitPlan } from './context.js';
import {evidenceRequests} from './evidence-gates.js';
import { citedProjectProfile } from './source-profile.js';
export const wrRows = async (t: Tx, key: string, args: readonly unknown[] = []) => (await queryStatement<Row>(t, key, args)).rows;
const first = async (t: Tx, key: string, args: readonly unknown[] = []) => (await wrRows(t, key, args))[0];
export const required = (r: Row | undefined) => { if (!r)
    throw new CloudError('PROJECT_NOT_FOUND'); return r; };
const chapterEvidence = (units: UnitPlan[]) => units.flatMap(u => u.evidence.map(e => ({ ...e, id: 'u' + u.index + '_' + e.id })));
const own = (s: Scope, pid: string, vid: string) => ({ tenant_id: s.tenantId, workspace_id: s.workspaceId, product_id: s.productId, org_id: s.orgId ?? null, project_id: pid, compilation_version_id: vid });
export async function wrInsert(t: Tx, pid: string, vid: string, kind: string, value: object) { return required(await first(t, 'wrInsert_' + kind, [JSON.stringify({ id: randomUUID(), ...own(t.scope, pid, vid), ...(kind === 'draft' ? { revision: 1 } : {}), ...value })])); }
const writable = async (t: Tx, pid: string, vid: string) => { const c = await workflowContext(t, pid, vid, undefined, true); if (c.project.status === 'archived' || c.version.status === 'archived' || c.project.deleted_at || await first(t, 'prFormalRead', [pid, vid]))
    throw new CloudError('PROJECT_READ_ONLY'); return c; };
export function createWritingService(persistence: PersistencePort, store: ArtifactStore, files: ReturnType<typeof createFileService>) {
    const tender = createTenderService(persistence);
    async function state(scope: Scope, pid: string, vid: string) {
        const view = await tender.read(scope, id(pid), id(vid));
        const rows = await persistence.transaction(scope, 'project.read', async (t) => ({ workflow: await first(t, 'wrRead', [pid, vid]), chapters: await wrRows(t, 'wrChapters', [pid, vid]), candidates: await wrRows(t, 'wrCandidates', [pid, vid]), reviews: await wrRows(t, 'wrReviews', [pid, vid]), findings: await wrRows(t, 'wrFindings', [pid, vid]), dispositions: await wrRows(t, 'wrDispositions', [pid, vid]), adoptions: await wrRows(t, 'wrAdoptions', [pid, vid]), facts: await wrRows(t, 'wrFacts', [pid, vid]) }));
        // Rewind only within the same requirements baseline. Display-only outline
        // edits retain paid text; a new baseline uses the actual head as its CAS base.
        const contexts = rows.chapters.map(c => { const adopted = rows.adoptions.find(a => a.chapter_revision_id === c.current_revision_id); const candidate = adopted && rows.candidates.find(p => p.id === adopted.candidate_id); const sameBaseline = !!view.baseline && view.history.outlines.some(outline => outline.id === candidate?.outline_revision_id && data(outline.coverage_summary).baselineId === view.baseline!.id); return candidate && candidate.actor_kind === 'assistant' && sameBaseline ? { ...c, current_revision_id: candidate.base_revision_id } : c; });
        const prepared = writingUnits(scope, view, contexts, rows.facts, Array.isArray(rows.workflow?.policy.chapterKeys) ? rows.workflow.policy.chapterKeys : []);
        const full = writingUnits(scope, view, contexts, rows.facts),all=full.units;
        const currentChapters: Row[] = rows.chapters.map(c => ({ ...c, status: c.status === 'adopted' && all.filter(u => u.chapterId === c.id).some(u => !rows.adoptions.some(a => a.unit_key === u.key && a.input_fingerprint === u.fingerprint)) ? 'stale' : c.status }));
        const findingGroups = rows.findings.reduce((groups: Row[], f) => { const key = digest({ category: f.category, description: f.description, requirements: f.target_ref.requirements }); let group = groups.find(g => g.key === key); if (!group) {
            group = { id: key, key, category: f.category, description: f.description, findingIds: [], candidateIds: [], requirements: f.target_ref.requirements };
            groups.push(group);
        } group.findingIds.push(f.id); if (f.target_ref.candidateId && !group.candidateIds.includes(f.target_ref.candidateId))
            group.candidateIds.push(f.target_ref.candidateId); return groups; }, []);
        return { ...rows, ...prepared, findingGroups, allUnits: all, fullHandoff:full.handoff, allEvidenceRequests:full.evidenceRequests, fullWaiting:full.waiting, chapters: currentChapters.filter(c => view.nodes.some(n => n.section_spec.logicalKey === c.logical_key)), retiredChapters: rows.chapters.filter(c => !view.nodes.some(n => n.section_spec.logicalKey === c.logical_key)), tender: view };
    }
    async function artifact(t: Tx, pid: string, artifactId: string) { return required(await first(t, 'wrArtifact', [pid, id(artifactId)])); }
    async function load(scope: Scope, pid: string, artifactId: string) { const a = await persistence.transaction(scope, 'project.read', t => artifact(t, pid, artifactId)); const v = a.inline_result ? data(a.inline_result) : await store.load(scope, String(a.file_version_id), String(a.sha256)); if (digest(v) !== a.sha256)
        throw new CloudError('FILE_INTEGRITY_FAILED'); return v; }
    async function manualFile(scope: Scope, fileId: string, value: Data, hash: string) { try {
        const file = await files.read(scope, fileId);
        if (file.sha256 !== hash || file.mime !== 'application/json')
            throw new CloudError('FILE_INTEGRITY_FAILED');
        return fileId;
    }
    catch (error) {
        if (!(error instanceof CloudError) || error.code !== 'FILE_NOT_FOUND')
            throw error;
        return store.save(scope, fileId, value);
    } }
    async function mutate(scope: Scope, pid: string, vid: string, operation: string, raw: unknown, fn: (t: Tx, payload: Data, expected: string) => Promise<object>) {
        const command = tenderCommand(raw), hash = digest({ pid: id(pid), vid: id(vid), operation, expected: command.expectedRevision, payload: command.payload });
        return persistence.transaction(scope, 'project.write', async (t) => { await wrRows(t, 'prReceiptPrepare', [scope.tenantId, scope.workspaceId, scope.productId, scope.actor.kind, scope.actor.id, operation, command.idempotencyKey, hash]); const receipt = required(await first(t, 'prReceiptLock', [operation, command.idempotencyKey])); if (receipt.request_hash !== hash)
            throw new CloudError('REVISION_CONFLICT'); if (receipt.status === 'succeeded')
            return data(receipt.result_ref); await writable(t, pid, vid); const result = data({ ...await fn(t, command.payload, command.expectedRevision), projectId: pid }); await wrRows(t, 'prReceiptFinish', [receipt.id, JSON.stringify(result), pid]); return result; });
    }
    async function mayEdit(t:Tx,pid:string,vid:string,c:Row,d:Row|undefined){
        if(!c.is_user_locked)return true;
        const protection=await first(t,'wrProtection',[pid,vid,c.id]);
        if(protection?.details.locked===true)return protection.actor_kind===t.scope.actor.kind&&protection.actor_ref===t.scope.actor.id;
        return !!d||c.revision_actor_ref===t.scope.actor.id;
    }
    async function protection(t:Tx,pid:string,vid:string,c:Row,locked:boolean){
        const details=data({chapterId:c.id,locked,chapterRevision:String(BigInt(c.rev)+1n)});
        await wrRows(t,'prInsert_change',[JSON.stringify({id:randomUUID(),...own(t.scope,pid,vid),actor_kind:t.scope.actor.kind,actor_ref:t.scope.actor.id,kind:'writing_protection',details,change_hash:digest(details)})]);
    }
    const api = { state, load,
        async prepare(scope: Scope, pid: string, vid: string, raw: unknown) {
            const command = tenderCommand(raw);
            exact(command.payload, ['autoAdopt', 'chapterKeys', 'handoffHash']);
            if (typeof command.payload.autoAdopt !== 'boolean' || !Array.isArray(command.payload.chapterKeys) || command.payload.chapterKeys.some(k => typeof k !== 'string'))
                throw new CloudError('CONTRACT_INVALID');
            const before = await state(scope, pid, vid);
            if (command.payload.handoffHash !== before.handoff.hash || before.handoff.payload.stale)
                throw new CloudError('INPUT_STALE');
            const keys = command.payload.chapterKeys as string[];
            if (new Set(keys).size !== keys.length || keys.some(k => !before.tender.nodes.some(n => n.section_spec.logicalKey === k && n.section_spec.role === 'content')))
                throw new CloudError('CONTRACT_INVALID');
            const migrationContent = new Map(await Promise.all(before.retiredChapters.filter(c => c.artifact_id).map(async (c) => [c.artifact_id, await load(scope, pid, String(c.artifact_id))] as const)));
            await mutate(scope, pid, vid, 'writing.prepare', raw, async (t, payload, expected) => {
                required(await first(t, 'prProjectLock', [pid]));
                const c = await writable(t, pid, vid), w = await first(t, 'wrLock', [pid, vid]);
                if (c.workflow.rev !== before.tender.workflow?.rev || (w?.rev ?? '0') !== expected)
                    throw new CloudError('REVISION_CONFLICT');
                const allNodes = await tdRows(t, 'tdAllNodes', [pid, vid]);
                for (const node of before.tender.nodes.filter(n => n.section_spec.role === 'content'))
                    if (!before.chapters.some(b => b.logical_key === node.section_spec.logicalKey)) {
                        const chapter = await wrInsert(t, pid, vid, 'chapter', { current_revision_id: null, is_user_locked: false, status: 'draft' });
                        await wrInsert(t, pid, vid, 'binding', { logical_key: node.section_spec.logicalKey, chapter_id: chapter.id });
                        // A split/merge reuses immutable prior content only as a review candidate.
                        const parents = before.retiredChapters.filter(old => old.artifact_id && before.tender.lineage.some(e => allNodes.some(n => n.id === e.from_node_id && n.section_spec.logicalKey === old.logical_key) && e.to_node_id === node.id));
                        if (parents.length) {
                            const units = writingUnits(scope, before.tender, [{ ...chapter, logical_key: node.section_spec.logicalKey }], before.facts).units, owner = required(await first(t, 'wrArtifactOwner', [pid, vid]));
                            for (const u of units) {
                                const blocks = [];
                                for (const [index, parent] of parents.entries()) {
                                    const loaded = migrationContent.get(parent.artifact_id);
                                    if (!loaded)
                                        throw new CloudError('INPUT_STALE');
                                    const part = unitContent(loaded.content, u.requirements, u.evidence);
                                    blocks.push(...part.blocks.map(b => ({ ...b, id: 'p' + index + '_' + b.id })));
                                }
                                const value = data({ method: WRITING_METHOD, content: chapterContent({ schemaVersion: 1, blocks }, u.requirements, u.evidence), migratedFrom: parents.map(p => p.current_revision_id) });
                                const art = required(await first(t, 'wrInsertArtifact', [JSON.stringify({ id: randomUUID(), ...own(scope, pid, vid), run_id: owner.run_id, step_id: owner.step_id, kind: 'lineage', inline_result: value, file_version_id: null, sha256: digest(value), schema_version: 2 })]));
                                await wrInsert(t, pid, vid, 'candidate', { chapter_id: chapter.id, unit_key: u.key, unit_index: u.index, unit_count: u.count, outline_revision_id: u.outlineRevisionId, outline_node_id: u.outlineNodeId, base_revision_id: null, artifact_id: art.id, input_fingerprint: u.fingerprint, actor_kind: 'assistant', actor_ref: 'lineage-review' });
                            }
                        }
                    }
                const policy = { autoAdopt: payload.autoAdopt, chapterKeys: payload.chapterKeys, method: WRITING_METHOD };
                const prepared=writingUnits(scope,before.tender,await wrRows(t,'wrChapters',[pid,vid]),before.facts,keys);
                if (w) {
                    const same = digest(w.policy) === digest(policy) && w.handoff_hash === prepared.handoff.hash;
                    if (!same)
                        await wrRows(t, 'wrPolicy', [pid, vid, prepared.handoff.hash, c.workflow.basis_revision_id, JSON.stringify(policy)]);
                }
                else
                    await wrInsert(t, pid, vid, 'workflow', { run_id: null, goal_id: null, handoff_hash: prepared.handoff.hash, basis_revision_id: c.workflow.basis_revision_id, policy });
                return { prepared: true };
            });
            return state(scope, pid, vid);
        },
        async attach(t: Tx, pid: string, vid: string, runId: string, goalId: string) { await wrRows(t, 'wrAttach', [pid, vid, runId, goalId]); },
        async validate(t: Tx, input: Data) {
            const pid = id(input.projectId), vid = id(input.versionId), c = await writable(t, pid, vid);
            if (input.method !== WRITING_METHOD || c.workflow.basis_revision_id !== input.basisRevisionId)
                throw new CloudError('INPUT_STALE');
            if (!input.unit)
                return;
            const unit = data(input.unit) as unknown as UnitPlan;
            const node = (await tdRows(t, 'tdNodes', [pid, vid, c.workflow.outline_revision_id])).find(n => n.section_spec.logicalKey === unit.logicalKey);
            if (!node || nodeHash(node, await tdRows(t, 'tdLinks', [pid, vid, c.workflow.outline_revision_id])) !== unit.nodeHash || c.config.bidder !== unit.bidder)
                throw new CloudError('INPUT_STALE');
            const requirements = await tdRows(t, 'tdRequirements', [pid, vid, c.workflow.analysis_id]);
            if (unit.requirements.some(r => !requirements.some(n => n.id === r.id && n.status === 'adopted')))
                throw new CloudError('INPUT_STALE');
            const citations = await tdRows(t, 'tdCitations', [pid, vid, c.workflow.analysis_id]), sources = await sourceUnits(t, c);
            for (const evidence of unit.evidence.filter(e => e.kind === 'source')) {
                const citation = citations.find(q => q.id === evidence.reference && q.source_unit_id === evidence.unitId);
                const source = sources.find(u => u.id === evidence.unitId);
                if (!citation || !source || digestText(source.text) !== source.hash)
                    throw new CloudError('INPUT_STALE');
                if (evidence.sourceProfile) {
                    const requirement = requirements.find(r => r.id === citation.requirement_revision_id && unit.requirements.some(q => q.id === r.id));
                    const profile = requirement && citedProjectProfile(requirement, citation, source, String(c.binding.mainSourceVersionId));
                    if (!profile || profile.hash !== evidence.hash || profile.text !== evidence.text ||
                        evidence.requirementIds?.length !== 1 || evidence.requirementIds[0] !== requirement?.id)
                        throw new CloudError('INPUT_STALE');
                } else if (citation.quote_hash !== evidence.hash || citation.quote !== evidence.text ||
                    source.text.slice(Number(citation.span.start), Number(citation.span.end)) !== evidence.text ||
                    digestText(evidence.text) !== evidence.hash) {
                    throw new CloudError('INPUT_STALE');
                }
            }
            const chapter = required((await wrRows(t, 'wrChapters', [pid, vid])).find(c => c.id === unit.chapterId));
            const adoptions = await wrRows(t, 'wrAdoptions', [pid, vid]), candidates = await wrRows(t, 'wrCandidates', [pid, vid]);
            if (chapter.current_revision_id !== unit.baseRevisionId && !adoptions.some(a => a.chapter_revision_id === chapter.current_revision_id && (a.input_fingerprint === unit.fingerprint || candidates.some(c => c.id === a.candidate_id && c.base_revision_id === unit.baseRevisionId && c.chapter_id === unit.chapterId))))
                throw new CloudError('INPUT_STALE');
            if (chapter.is_user_locked && (chapter.origin !== 'user' || chapter.current_revision_id !== unit.baseRevisionId || chapter.revision_actor_ref !== t.scope.actor.id))
                throw new CloudError('INPUT_STALE');
            const facts = await wrRows(t, 'wrFacts', [pid, vid]);
            if (unit.evidence.filter(e => e.factId).some(e => !facts.some(f => f.id === e.factId && f.live && f.subject===unit.bidder&&f.fact_kind===e.kind&&f.quote===e.text&&f.quote_hash === e.hash&&e.requirementIds?.every(id=>f.requirements.includes(id)) && c.materials.some(m => m.current_file_version_id === f.file_version_id && m.current_hash === f.file_hash))))
                throw new CloudError('INPUT_STALE');
        },
        async read(scope: Scope, pid: string, vid: string) { const s = await state(scope, pid, vid); const chapters = await Promise.all(s.chapters.map(async c => {
            const access=await persistence.transaction(scope,'project.read',async t=>{const draft=await first(t,'wrDraft',[pid,vid,c.id]);return {draft,canEdit:await mayEdit(t,pid,vid,c,draft)};}),draft=access.draft;
            return {...c,content:c.artifact_id?data(await load(scope,pid,String(c.artifact_id))).content:null,draft,
                draftStale:!!draft&&draft.base_revision_id!==c.current_revision_id,
                editingAccess:{canEdit:access.canEdit,reason:access.canEdit?null:'collaborator_protected'}} as Row&{content:unknown;draft:Row|undefined;draftStale:boolean;editingAccess:{canEdit:boolean;reason:string|null}};
        })); return { ...s, chapters }; },
        async candidate(scope: Scope, pid: string, vid: string, candidateId: string) { const s = await state(scope, pid, vid), candidate = required(s.candidates.find(c => c.id === id(candidateId))); return { ...candidate, ...await load(scope, pid, String(candidate.artifact_id)) }; },
        async history(scope: Scope, pid: string, vid: string, chapterId: string) { await state(scope, pid, vid); const records = await persistence.transaction(scope, 'project.read', t => wrRows(t, 'wrRevisions', [pid, vid, id(chapterId)])); return Promise.all(records.map(async (r) => ({ ...r, content: data(await load(scope, pid, String(r.artifact_id))).content }))); },
        async lock(scope: Scope, pid: string, vid: string, raw: unknown) {
            const command = tenderCommand(raw), s = await api.read(scope, pid, vid), chapter = required(s.chapters.find(c => c.id === command.payload.chapterId));
            return mutate(scope, pid, vid, 'writing.lock', raw, async (t, p, expected) => {
                exact(p, ['chapterId', 'locked']);
                if (typeof p.locked !== 'boolean')
                    throw new CloudError('CONTRACT_INVALID');
                const c = required(await first(t, 'wrChapterLock', [pid, vid, chapter.id])), d = await first(t, 'wrDraftLock', [pid, vid, c.id]);
                if (c.rev !== expected)
                    throw new CloudError('REVISION_CONFLICT');
                if (!await mayEdit(t,pid,vid,c,d))
                    throw new CloudError('FORBIDDEN');
                if (p.locked && !d)
                    await wrInsert(t, pid, vid, 'draft', { chapter_id: c.id, base_revision_id: c.current_revision_id, content: chapter.content ?? { schemaVersion: 1, blocks: [] }, actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await wrRows(t, 'wrChapterSet', [pid, vid, c.id, c.current_revision_id, p.locked, c.status]);await protection(t,pid,vid,c,p.locked);
                await wrRows(t, 'wrBump', [pid, vid]);
                return { locked: p.locked };
            });
        },
        async draft(scope: Scope, pid: string, vid: string, raw: unknown) {
            const cmd = tenderCommand(raw), s = await state(scope, pid, vid), chapter = required(s.chapters.find(c => c.id === cmd.payload.chapterId));
            const units = s.units.filter(u => u.chapterId === chapter.id), content = chapterContent(cmd.payload.content, units.flatMap(u => u.requirements), chapterEvidence(units));
            return mutate(scope, pid, vid, 'writing.draft', raw, async (t, p, expected) => {
                exact(p, ['chapterId', 'baseRevisionId', 'content']);
                const c = required(await first(t, 'wrChapterLock', [pid, vid, chapter.id])), d = await first(t, 'wrDraftLock', [pid, vid, c.id]);
                if ((d?.rev ?? '0') !== expected)
                    throw new CloudError('REVISION_CONFLICT');
                if (!await mayEdit(t,pid,vid,c,d))
                    throw new CloudError('FORBIDDEN');
                if (p.baseRevisionId !== c.current_revision_id)
                    throw new CloudError('INPUT_STALE');
                if (d)
                    await wrRows(t, 'wrDraftSet', [pid, vid, c.id, p.baseRevisionId, JSON.stringify(content)]);
                else
                    await wrInsert(t, pid, vid, 'draft', { chapter_id: c.id, base_revision_id: p.baseRevisionId, content, actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await wrRows(t, 'wrChapterSet', [pid, vid, c.id, c.current_revision_id, true, c.status]);await protection(t,pid,vid,c,true);
                return { saved: true, chapterRevision: String(BigInt(c.rev)+1n), draftRevision: String(BigInt(d?.rev??'0')+1n), baseRevisionId: c.current_revision_id };
            });
        },
        async save(scope: Scope, pid: string, vid: string, raw: unknown) {
            const cmd = tenderCommand(raw), s = await state(scope, pid, vid), c = required(s.chapters.find(c => c.id === cmd.payload.chapterId));
            const units = s.units.filter(u => u.chapterId === c.id), content = chapterContent(cmd.payload.content, units.flatMap(u => u.requirements), chapterEvidence(units)), value = data({ method: WRITING_METHOD, content, manual: true }), hash = digest(value);
            // Scoped deterministic upload identity makes lost-response replay reuse bytes.
            const h = digest({ scope: own(scope, pid, vid), actor: scope.actor, key: cmd.idempotencyKey, hash }), fileId = h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
            const file = Buffer.byteLength(JSON.stringify(value)) > 32768 ? await manualFile(scope, fileId, value, hash) : null;
            return mutate(scope, pid, vid, 'writing.save', raw, async (t, p, expected) => {
                exact(p, ['chapterId', 'content']);
                const chapter = required(await first(t, 'wrChapterLock', [pid, vid, c.id])), d = await first(t, 'wrDraftLock', [pid, vid, c.id]);
                if (chapter.rev !== expected)
                    throw new CloudError('REVISION_CONFLICT');
                if (!await mayEdit(t,pid,vid,chapter,d))
                    throw new CloudError('FORBIDDEN');
                const owner = required(await first(t, 'wrArtifactOwner', [pid, vid]));
                const art = required(await first(t, 'wrInsertArtifact', [JSON.stringify({ id: randomUUID(), ...own(scope, pid, vid), run_id: owner.run_id, step_id: owner.step_id, kind: 'manual', inline_result: file ? null : value, file_version_id: file, sha256: hash, schema_version: 2 })]));
                const node = required(s.tender.nodes.find(n => n.section_spec.logicalKey === c.logical_key));
                const revision = await wrInsert(t, pid, vid, 'revision', { chapter_id: chapter.id, outline_revision_id: s.tender.workflow!.outline_revision_id, outline_node_id: node.id, artifact_id: art.id, input_fingerprint: digest({ units: units.map(u => u.fingerprint), content }), origin: 'user', actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                for (const u of units) {
                    const next = { ...u, baseRevisionId: revision.id };
                    await wrInsert(t, pid, vid, 'candidate', { chapter_id: c.id, unit_key: u.key, unit_index: u.index, unit_count: u.count, outline_revision_id: u.outlineRevisionId, outline_node_id: u.outlineNodeId, base_revision_id: revision.id, artifact_id: art.id, input_fingerprint: unitFingerprint(next), actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                }
                if (d)
                    await wrRows(t, 'wrDraftSet', [pid, vid, c.id, revision.id, JSON.stringify(content)]);
                else
                    await wrInsert(t, pid, vid, 'draft', { chapter_id: c.id, base_revision_id: revision.id, content, actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await wrRows(t, 'wrChapterSet', [pid, vid, c.id, revision.id, true, 'candidate']);await protection(t,pid,vid,chapter,true);
                await wrRows(t, 'wrBump', [pid, vid]);
                await wrRows(t, 'wrDirty', [pid, vid]);
                return { revisionId: revision.id };
            });
        },
        async disposition(scope: Scope, pid: string, vid: string, raw: unknown) {
            return mutate(scope, pid, vid, 'writing.disposition', raw, async (t, p, expected) => {
                exact(p, ['findingId', 'action', 'note', 'targetHash']);
                const w = required(await first(t, 'wrLock', [pid, vid]));
                if (w.rev !== expected)
                    throw new CloudError('REVISION_CONFLICT');
                const f = required((await wrRows(t, 'wrFindings', [pid, vid])).find(f => f.id === p.findingId)), review = required((await wrRows(t, 'wrReviews', [pid, vid])).find(r => r.review_run_id === f.review_run_id));
                if (review.target_hash !== p.targetHash)
                    throw new CloudError('INPUT_STALE');
                if (!['accepted_risk', 'deferred', 'reopened'].includes(String(p.action)) || p.action === 'accepted_risk' && (['fact', 'decision', 'coverage', 'evidence'].includes(String(f.category)) || f.severity === 'blocking'))
                    throw new CloudError('CONTRACT_INVALID');
                const d = await wrInsert(t, pid, vid, 'disposition', { finding_id: f.id, action: p.action, basis_fingerprint: review.target_hash, evidence_artifact_id: null, note: text(p.note, 1200), actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await wrRows(t, 'wrBump', [pid, vid]);
                return { dispositionId: d.id };
            });
        },
        async fact(scope: Scope, pid: string, vid: string, raw: unknown) {
            const cmd = tenderCommand(raw), p = cmd.payload;
            exact(p, ['fileVersionId', 'kind', 'subject', 'quote', 'requirements', 'validUntil']);
            const s = await state(scope, pid, vid);
            if (!['enterprise', 'commitment'].includes(String(p.kind)) || p.subject !== s.tender.config.bidder || !Array.isArray(p.requirements) || !p.requirements.length || p.requirements.some(k => !s.tender.requirements.some(r => r.id === k && r.status === 'adopted')) || !s.tender.materials.some(m => m.current_file_version_id === p.fileVersionId && m.purpose === 'asset'))
                throw new CloudError('CONTRACT_INVALID');
            const file = await files.read(scope, id(p.fileVersionId));
            if (!/\.(md|txt)$/i.test(file.name) || file.size > 262144)
                throw new CloudError('DOCUMENT_FORMAT_INVALID');
            const chunks: Uint8Array[] = [];
            for await (const chunk of file.content)
                chunks.push(chunk);
            const quote = text(p.quote, 2000);
            if (p.kind === 'enterprise' && (!String(s.tender.config.bidder).trim() || !quote.includes(String(s.tender.config.bidder))))
                throw new CloudError('CONTRACT_INVALID');
            const body = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
            if (!body.includes(quote) || p.validUntil !== null && (!Number.isFinite(Date.parse(String(p.validUntil))) || Date.parse(String(p.validUntil)) <= Date.now()))
                throw new CloudError('CONTRACT_INVALID');
            const save = () => mutate(scope, pid, vid, 'writing.fact', raw, async (t, p, expected) => {
                const w = required(await first(t, 'wrLock', [pid, vid]));
                if (w.rev !== expected) throw new CloudError('REVISION_CONFLICT');
                const fact = await wrInsert(t, pid, vid, 'fact', { file_version_id: p.fileVersionId, fact_kind: p.kind, subject: p.subject, quote, quote_hash: digestText(quote), file_hash: file.sha256, requirements: p.requirements, valid_until: p.validUntil, actor_kind: scope.actor.kind, actor_ref: scope.actor.id });
                await wrRows(t, 'wrBump', [pid, vid]);
                await wrRows(t, 'wrDirty', [pid, vid]);
                return { factId: fact.id };
            });
            try {
                return await save();
            } catch (error) {
                // PostgreSQL aborted the whole transaction. Replay the exact command once.
                if (error instanceof TransactionRollbackConflict) return save();
                throw error;
            }
        },
        async apply(t: Tx, value: Data, spec: StepSpec, runId: string) {
            const input = spec.input, pid = id(input.projectId), vid = id(input.versionId);
            await api.validate(t, input);
            const w = required(await first(t, 'wrLock', [pid, vid]));
            if (w.run_id !== runId)
                throw new CloudError('INPUT_STALE');
            if (value.retained === true || value.skipped === true || value.waiting === true)
                return;
            const artifacts = await exRows(t, 'exArtifacts', [runId]);
            const art = required(artifacts.find(a => a.sha256 === digest(value)) as Row | undefined);
            if (spec.kind === 'writing_generate' || spec.kind === 'writing_repair') {
                const unit = data(input.unit) as unknown as UnitPlan, content = chapterContent(value.content, unit.requirements, unit.evidence);
                if (value.fingerprint !== unit.fingerprint)
                    throw new CloudError('INPUT_STALE');
                const candidate = await wrInsert(t, pid, vid, 'candidate', { chapter_id: unit.chapterId, unit_key: unit.key, unit_index: unit.index, unit_count: unit.count, outline_revision_id: unit.outlineRevisionId, outline_node_id: unit.outlineNodeId, base_revision_id: unit.baseRevisionId, artifact_id: art.id, input_fingerprint: unit.fingerprint, actor_kind: 'assistant', actor_ref: WRITING_METHOD });
                for (const b of content.blocks)
                    for (const req of b.requirements)
                        for (const ref of b.evidence) {
                            const e = unit.evidence.find(e => e.id === ref)!;
                            if (e.sourceProfile && !e.requirementIds?.includes(req)) continue;
                            await wrInsert(t, pid, vid, 'evidence', { candidate_id: candidate.id, block_id: b.id, requirement_revision_id: req, source_unit_id: e.unitId, fact_id: e.factId, quote_hash: e.hash });
                        }
            }
            else if (['writing_review', 'writing_recheck', 'writing_global'].includes(spec.kind)) {
                if (spec.kind === 'writing_global') {
                    const chapters = await wrRows(t, 'wrChapters', [pid, vid]);
                    if (!Array.isArray(value.revisions) || value.revisions.some(r => { const ref = data(r); return !chapters.some(c => c.id === ref.id && c.current_revision_id === ref.revisionId); }))
                        throw new CloudError('INPUT_STALE');
                }
                const plan = required((await exRows(t, 'exPlan', [(await exRows(t, 'exReadRun', [runId]))[0]!.current_plan_revision_id]))[0] as Row | undefined);
                const candidates = await wrRows(t, 'wrCandidates', [pid, vid]);
                const candidate = value.candidateId ? required(candidates.find(c => c.id === value.candidateId)) : null;
                const findings = value.findings as unknown as Finding[];
                const rr = await wrInsert(t, pid, vid, 'reviewRun', { input_manifest_id: plan.input_manifest_id, input_fingerprint: String(value.targetHash), status: 'completed', finished_at: new Date().toISOString() });
                await wrInsert(t, pid, vid, 'review', { review_run_id: rr.id, candidate_id: candidate?.id ?? null, artifact_id: art.id, review_kind: spec.kind === 'writing_global' ? 'global' : spec.kind === 'writing_recheck' ? 'recheck' : 'chapter', target_hash: value.targetHash });
                for (const f of findings)
                    await wrInsert(t, pid, vid, 'finding', { review_run_id: rr.id, category: f.category, severity: f.severity, evidence_artifact_id: art.id, target_ref: { candidateId: candidate?.id ?? null, blocks: f.blocks, requirements: f.requirements, key: f.key }, description: f.description });
                if (value.resolvedCandidateId && !blocking(findings)) {
                    const oldReviews = (await wrRows(t, 'wrReviews', [pid, vid])).filter(r => r.candidate_id === value.resolvedCandidateId);
                    for (const old of await wrRows(t, 'wrFindings', [pid, vid]))
                        if (oldReviews.some(r => r.review_run_id === old.review_run_id))
                            await wrInsert(t, pid, vid, 'disposition', { finding_id: old.id, action: 'fixed', basis_fingerprint: value.targetHash, evidence_artifact_id: art.id, note: '局部修复后独立复核通过，旧问题和候选保留', actor_kind: 'assistant', actor_ref: WRITING_METHOD });
                }
                if (spec.kind === 'writing_global' && blocking(findings))
                    return { kind: 'needs_input' as const, choices: ['continue', 'stop'] };
            }
            else if (spec.kind === 'writing_adopt') {
                const unit = data(input.unit) as unknown as UnitPlan, candidate = required((await wrRows(t, 'wrCandidates', [pid, vid])).find(c => c.id === value.candidateId));
                if(evidenceRequests([unit]).length)return {kind:'needs_input' as const,choices:['continue','stop']};
                const reviews = await wrRows(t, 'wrReviews', [pid, vid]);
                const review = required(reviews.find(r => r.id === value.reviewId && r.candidate_id === candidate.id && r.target_hash === value.targetHash));
                const findings = (await wrRows(t, 'wrFindings', [pid, vid])).filter(f => f.review_run_id === review.review_run_id);
                const dispositions = await wrRows(t, 'wrDispositions', [pid, vid]);
                if (findings.some(f => ['error', 'blocking'].includes(String(f.severity)) && !dispositions.some(d => d.finding_id === f.id && d.action === 'accepted_risk' && d.basis_fingerprint === review.target_hash)))
                    return { kind: 'needs_input' as const, choices: ['continue', 'stop'] };
                if (!w.policy.autoAdopt && value.confirmedBy !== t.scope.actor.id)
                    return { kind: 'needs_input' as const, choices: ['continue', 'stop'] };
                const prior = await wrRows(t, 'wrAdoptions', [pid, vid]);
                if (prior.some(a => a.candidate_id === candidate.id))
                    return;
                const chapter = required(await first(t, 'wrChapterLock', [pid, vid, unit.chapterId]));
                if (chapter.current_revision_id !== unit.baseRevisionId || chapter.is_user_locked && (chapter.origin !== 'user' || candidate.actor_ref !== t.scope.actor.id))
                    throw new CloudError('INPUT_STALE');
                let revisionId: null | string = null;
                if (value.content) {
                    const current = chapterContent(value.content, value.requirements as unknown as UnitPlan['requirements'], value.evidence as unknown as UnitPlan['evidence']);
                    const selected = value.partCandidateIds as string[];
                    if (selected.length !== unit.count || selected.some(k => k !== candidate.id && !prior.some(a => a.candidate_id === k && a.chapter_id === chapter.id)))
                        throw new CloudError('INPUT_STALE');
                    const rev = chapter.origin === 'user' ? { id: chapter.current_revision_id } : await wrInsert(t, pid, vid, 'revision', { chapter_id: chapter.id, outline_revision_id: unit.outlineRevisionId, outline_node_id: unit.outlineNodeId, artifact_id: art.id, input_fingerprint: digest({ parts: selected, content: current }), origin: 'assistant', actor_kind: 'assistant', actor_ref: WRITING_METHOD });
                    revisionId = rev.id;
                    await wrRows(t, 'wrChapterSet', [pid, vid, chapter.id, rev.id, chapter.is_user_locked, 'adopted']);
                }
                await wrInsert(t, pid, vid, 'adoption', { candidate_id: candidate.id, chapter_id: chapter.id, unit_key: unit.key, input_fingerprint: unit.fingerprint, chapter_revision_id: revisionId, adoption_kind: w.policy.autoAdopt ? 'automatic' : 'user', actor_kind: w.policy.autoAdopt ? 'assistant' : t.scope.actor.kind, actor_ref: w.policy.autoAdopt ? WRITING_METHOD : t.scope.actor.id });
            }
            else if (spec.kind === 'writing_window') {
                await wrRows(t, 'wrAdvance', [pid, vid, Number(input.windowNo) + 1, value.final ? 'completed' : 'running']);
            }
            else
                throw new CloudError('CONTRACT_INVALID');
        },
        async exportHandoff(scope: Scope, pid: string, vid: string) { const s = await api.read(scope, pid, vid); const chapters = s.chapters.map(c => ({ id: c.id, key: c.logical_key, revisionId: c.current_revision_id, content: c.content, status: c.status, inputFingerprint: c.input_fingerprint })); const hash = digest(chapters); const global = s.reviews.filter(r => r.review_kind === 'global' && r.target_hash === hash).at(-1); const issues = global ? s.findings.filter(f => f.review_run_id === global.review_run_id) : []; return { schemaVersion: 1, kind: 'jadera-manuscript-handoff-1', scope: { tenantId: scope.tenantId, workspaceId: scope.workspaceId, productId: scope.productId }, projectId: pid, versionId: vid, handoffHash: s.fullHandoff.hash, chapters, chapterSetHash: hash, reviewId: global?.id ?? null, findings: issues, evidence: s.allUnits.map(u => ({ chapterId: u.chapterId, unitKey: u.key, unitIndex: u.index, requirements: u.requirements, evidence: chapterEvidence([u]) })), materials: s.tender.materials.map(m => ({ fileVersionId: m.current_file_version_id, hash: m.current_hash })), retiredChapterIds: s.retiredChapters.map(c => c.id), releaseGaps: s.handoff.preflight.flatMap(p => p.releaseGaps), ready: !!global && !issues.some(f => ['error', 'blocking'].includes(String(f.severity))) && s.chapters.every(c => c.status === 'adopted') && !s.fullWaiting.length }; },
    };
    return Object.freeze(api);
}
import { createHash } from 'node:crypto';
const digestText = (s: string) => createHash('sha256').update(s).digest('hex');
