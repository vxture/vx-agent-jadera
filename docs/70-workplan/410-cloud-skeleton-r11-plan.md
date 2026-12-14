# R1.1 proposal - independent cloud skeleton, no live-path replacement

Date: 2026-12-02; updated 2026-12-06 (Asia/Shanghai).
Status: local technical walkthrough passed; owner confirmation pending.
Entry evidence: [R1.0](../40-implementation/70-cloud-rebuild-preflight-r10.md) and
[delegated walkthrough](../40-implementation/80-cloud-rebuild-r10-acceptance.md).
R1.0 passed; the owner approved R1.1 implementation and design updates.
This is the approved next small step, not approval for R1 overall.

## 1. Intended result

Build a minimal Jadera-owned cloud execution candidate in the organization's
`agent-server/` slot. It can build/start/smoke in isolation and has no RUYIN,
SQLite or LibreOffice direct/transitive/runtime dependency. It defines pure
contracts, trusted Scope and explicit service ports, but performs no actual
business job, SQL query, object operation, Office call or model inference.

Do not replace the existing Web application, rendering, API routes or old
production runtime in this batch. A new skeletal process is not six-stage
functional parity. The old root graph still contains legacy dependencies until
later approved replacement; only the target candidate's closure is being proved.

## 2. Proposed file scope

All paths below are NEW proposed files in the existing Jadera checkout.
No second worktree, repository, product registration or replacement UI is needed.

| Files | Purpose | Acceptance |
| --- | --- | --- |
| agent-server/package.json, pnpm-workspace.yaml, pnpm-lock.yaml | Isolated pnpm candidate profile while root remains historical production profile; canonical new package may use @jadera scope without changing commercial identity | Frozen candidate install resolves only its own declared graph, not parent desktop/RUYIN workspaces. Final root consolidation is later, not a second permanent product stack. |
| agent-server/tsconfig.json | Minimal Node/TypeScript compile contract compatible with org baseline | Type/build failure is nonzero; no dependency on copied RUYIN declarations. |
| agent-server/src/contracts.ts | Scope, request, revision, job/attempt/result/event and typed error envelopes; schema versions | Explicit ownership; no fake provider API types, no historical desktop YAML/version conversion. |
| agent-server/src/scope.ts | Required tenantId/workspaceId/productId, optional verified orgId and actor/mode separation | Missing or inconsistent trusted identity fails closed; no default tenant, no org-as-tenant fallback. |
| agent-server/src/ports.ts | Interfaces for transaction/storage, object files, identity and capability/document execution | Unconfigured ports reject, do not return mock success or expose secret configuration. |
| agent-server/src/main.ts and process wiring | Explicit candidate lifecycle and readiness state; no running scheduler until later batch | Starts/stops cleanly; readiness reports dependency-unconfigured accurately; no network egress/model call. |
| agent-server/test/* | Focused boundary/lifecycle and dependency-closure tests | Missing scope, invalid capability use, unexpected egress and clean shutdown have meaningful negative tests. |
| agent-server/Dockerfile (candidate only) | Optional exact isolated artifact proof, without changing old deployment image | Candidate image/source graph contains no forbidden packages, SQLite binding, LibreOffice binary or private host path. |
| docs implementation/design/register/manifest | Record exact candidate behavior and limitations | Review diff proves no live path or business semantics silently switched. |

The nested candidate profile is temporary development isolation. Verify pnpm's
nearest workspace/lock behavior before the first install; do not accidentally
install the parent graph. No hand-edited lockfile, npm workspace, installed
dependency patch or new arbitrary fixed service port is permitted.

If the organization requires a different supported candidate isolation method,
record it in the same design delta before using it; keep the no-parent-graph and
no-live-switch exit conditions. Do not expand into a new Web UI to meet this gate.

## 3. Files and systems excluded

- Existing portals/app business code, shared six-stage screens, auth callbacks,
  root package scripts/lock/workspace and all current API behavior.
- Old desktop source, CLI and saved working archive.
- Production Docker/Compose/edge/workflow configuration and service restart.
- Production DDL, Prisma/domain tables, RAM/OSS policies, credentials, object writes.
- Actual Atlas/Runos/Office calls, browser production job controls and paid tasks.
- CI required-context rename, protected-branch bypass or publication.

Future Web stays under portals/app; shared contracts/domain/adapters can move
under portals/packages in later approved steps. Do not use the earlier apps/web /
apps/worker layout, or couple the candidate to the whole legacy workbench package.

## 4. Verification sequence

1. Review allowed-file list against clean baseline and protected desktop backup.
2. Install/build/type-check the isolated candidate with pnpm/frozen lock.
3. Inspect the resolved dependency closure and generated artifact, not only
   package.json strings. RUYIN, better-sqlite3/sqlite drivers and LibreOffice are
   absent; no cross-repo/private host import.
4. Run boundary tests: no trusted tenant, invalid workspace/product binding,
   optional org for personal tenant, incompatible revision/envelope and
   unconfigured service ports. No fake success on unavailable persistence.
5. Smoke startup/shutdown with all real services absent; prove no external call,
   queue or production file is created. If a local port is used, use an ephemeral
   test binding rather than creating a new production allocation.
6. Review Git diff: new candidate plus its documentation only. Existing app,
   user data, old dependency graph and production settings unchanged.
7. Report exact checks, candidate limitations and R1.2 prerequisites. Stop for
   user acceptance and next approval; do not automatically progress.

## 5. Known gates not solved by the skeleton

- R1.2 still requires physical schema/roles/RLS/column grants and real isolated PG.
- R1.3 still requires product-authorized OSS access and a test prefix/scope.
- R2.2 still requires an explicit user-vs-service background authorization model,
  revocation tests and controlled real provider validation.
- R3.2 still requires Office L1 session/save/convert contract (#756), plus real
  browser and file acceptance. Native JWT helper reuse is not a substitute.
- R4 still requires a current authorized live data/ownership inventory and restore
  rehearsal. Source key counts are not production row counts.

## 6. Approval/acceptance ledger

| Date | Event | State |
| --- | --- | --- |
| 2026-12-02 | R1.0 proposes this bounded R1.1 scope | Awaiting owner approval; no candidate code created |
| 2026-12-02 | Owner starts full R1.1 implementation and requests detailed-design updates | Approved; candidate implementation/verification only; R1.2+ and publication remain unapproved |

| 2026-12-02 | R1.1 candidate implemented and 48 local tests passed | Ready for walkthrough; [implementation/evidence](../40-implementation/90-cloud-skeleton-r11.md). No R1.2 or publication approval. |

## 7. Implementation choices recorded before code

- Continue in the existing checkout on codex/jadera-r11-cloud-skeleton, based on
  accepted design commit 29d79c3. Do not alter the legacy application baseline.
- Candidate package is private @jadera/agent-server, Node >=22, TypeScript strict,
  ESM and zero runtime dependencies. Use pinned public build/type dependencies;
  generate the lock with pnpm10.30.3, never by hand.
- A nearest nested pnpm workspace and public-registry candidate config isolate
  installation from the old root. Verify workspace resolution before installing.
- The composition root wires unavailable ports only. No environment-derived
  provider connection, HTTP listener, production port or scheduler is created.
  CLI --check reports readiness and exits nonzero while dependencies are absent;
  ordinary startup remains alive until an explicit SIGINT/SIGTERM shutdown.
- Scope can only be produced by the trusted identity-adapter boundary. No
  verified:true flag, serialized scope or caller-selected tenant grants trust.
  Tenant/workspace/product, optional org, user/service actor, action and expiry
  are runtime validated. No production identity adapter is claimed in R1.1.
- Versioned command/revision/error contracts and Job/Attempt/Event types are
  product-owned, without SQL/provider wire shapes or implemented job execution.
- Test invalid scopes, schema/revision drift, rejected unavailable operations,
  absence of side effects, process lifecycle and a standalone copied artifact.
  Inspect the actual installed lock graph and artifact imports. Docker is
  optional and will not be claimed without an available engine and actual run.

## 8. R1.1 walkthrough continuation - 2026-12-06

Owner requests continuation of R1.1. Review the existing implementation at
`d867b72`, with the later design-only commit `e56257e` retained, on the same
checkout/branch `codex/jadera-r11-walkthrough`. This authorizes technical
walkthrough and necessary bounded corrections, not R1.2 or publication.

Review reproduction found that JavaScript can mutate a CloudError's readonly
fields after construction: the public error envelope then emits an arbitrary
port string/retry flag, and an unknown code throws during formatting. Correct
only this public error boundary before acceptance: select known codes/ports
and derive public retry semantics from the fixed definition. Add negative
regression cases for malformed/mutated errors; preserve the existing wire
shape, status meanings and adapter-unavailable behavior.

Re-run the isolated frozen installation/type/build/tests, copied artifact
startup/readiness/shutdown and closure checks. Retain the original 2026-12-02
evidence; save a new dated acceptance record and update the readable design.
No real adapter, listener, job, production write or model call is included.

Outcome: [technical acceptance](../40-implementation/100-cloud-skeleton-r11-acceptance.md)
passes the bounded local exit with 51 tests after R11-01 correction. Owner
confirmation and approval of any next sub-batch remain separate. No R1.2 start.
