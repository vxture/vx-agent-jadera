# R1.1 - independent cloud candidate implementation

Date: 2026-12-02 (Asia/Shanghai).
Authorization: owner requested full R1.1 implementation and detailed-design updates.
Base: accepted R1.0 commit `29d79c37713ed04695b58e57b48b2789fe1604c9`.
Branch: `codex/jadera-r11-cloud-skeleton`, in the existing explicit checkout.
Status: local technical walkthrough passed on 2026-12-06; owner confirmation pending.
R1.2+, production change and publication remain unapproved.

Follow-up: [R1.1 technical acceptance](100-cloud-skeleton-r11-acceptance.md)
records the error-boundary correction and 51 passing tests. The original
2026-12-02 observations below and their evidence are retained as history.

## 1. Delivered behavior

The private @jadera/agent-server candidate builds into six JavaScript modules
and their declarations. It starts independently of the old Web/desktop/runtime
and has zero runtime npm dependencies. No real service adapter, HTTP listener,
scheduler or business task is started. It does not read provider configuration
from ambient environment variables.

CLI --check prints live=true, ready=false, scheduler=disabled and the five
unconfigured ports, then exits 1. Ordinary startup stays idle until shutdown.
The unavailable readiness result is intentional; a running process does not
claim a working business system.

Readable result: [R1.1 detailed design](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/skeleton-r11.html).
Machine evidence: [R1.1 verification](assets/r11-cloud-skeleton-verification.json).
Approved scope: [410](../70-workplan/410-cloud-skeleton-r11-plan.md).

## 2. File/interface implementation

| Files under agent-server/ | Actual implementation |
| --- | --- |
| package.json, workspace, generated lock, .npmrc, tsconfig | pnpm10.30.3 isolated nearest workspace; strict TypeScript/ESM; public registry; ignored dependency scripts; private unpublished package. |
| src/contracts.ts | Schema-v1 command/result types; Job/Attempt/Event types; immutable bounded JSON command snapshots; request/idempotency/revision validation and pure revision comparison. No actual job execution or DB CAS. |
| src/errors.ts | Fixed public Chinese errors, typed code/status, request correlation and no exception/token echo. Unconfigured ports do not advertise automatic retry. |
| src/scope.ts | Trusted adapter output becomes a process-issued frozen Scope. Required tenant/workspace/product; optional/null org; user/service actor and separate requestedBy; grant action/expiry and resource-scope checks. Serialized/copied/verified:true scopes fail. Async request snapshots prevent mutation while identity resolves. |
| src/ports.ts | Explicit identity, transaction, object, capability and document ports. Default unavailable methods reject; no callback, object iterator or external execution is invoked. |
| src/lifecycle.ts, src/main.ts | created/running/stopped lifecycle; liveness separate from readiness; scheduler disabled; clean signal-handler shutdown and safe unknown-flag error. No arbitrary production port. |
| scripts/build.mjs, scripts/check-artifact.mjs | Candidate-only clean compile; inspect installed dev graph and all emitted imports; reject forbidden/external/dynamic execution/ambient wiring references and escaping imports. No root build/test. |
| test/* | Synthetic grant fixtures, protocol/Scope negatives, unavailable-side-effect checks, copied standalone artifact, static-regression injections and child-process lifecycle. Fixtures are excluded from dist. |
| README.md, AGENTS.md | Exact local use, limitations and governing design links. |

Public contract types define product-owned boundaries. They do not specify
unverified Atlas/Runos/Office wire protocols, real SQL schemas or provider API
implementations. Identity-adapter injection belongs only in the trusted
composition root; it is not an HTTP/body parameter or generic test bypass.

## 3. Isolation and build proof

Before installation, pnpm root --workspace-root returned the candidate's own
node_modules and recursive listing contained only @jadera/agent-server. pnpm
generated one-importer lock, then a frozen install succeeded. No manual lock edit.

The entire installed candidate graph contains three public build/type packages:
TypeScript5.9.3, @types/node22.19.1 and undici-types6.21.0. There are no production,
optional or peer dependencies. Compiled modules import only their own relative
modules and node:process/url/path. Actual local paths resolve inside candidate
node_modules; there is no parent workspace package or private repository source.

Artifact tests copy dist plus package.json into a fresh OS temporary directory,
with no node_modules and no inherited NODE_PATH/NODE_OPTIONS. Network APIs,
listeners, DNS and filesystem writes are intercepted during the child run.
The candidate returns honest unavailable readiness and starts/stops cleanly.
This verifies this audited candidate, not an OS sandbox for arbitrary code.

## 4. Verification results and limits

| Check | Result |
| --- | --- |
| Frozen isolated installation | Passed; only three packages installed. |
| pnpm type-check | Passed, strict TypeScript; Node22 API types, ES2022 target. |
| pnpm build / compiled closure guard | Passed; 6 JavaScript + 6 declarations; zero runtime package dependencies. |
| pnpm test | 48 passed, zero failures/skips. |
| Boundary negatives | Missing tenant despite org, personal tenant, cross-tenant/workspace/product, actor/mode mismatch, stale/invalid revision, expired authority, copied scopes and missing permissions rejected. |
| Unavailable operations | No transaction callback or object bytes consumed; no fabricated capability or document result. |
| Standalone process | Readiness exits1 without node_modules; idle child transitions running to stopped through both signal handlers, without network/write effects. |
| Dependency advisory check | pnpm audit reports zero advisories at this observation time for the candidate lock. This does not replace the required organization audit CI. |
| Legacy boundary | Root package/workspace/lock, portals/, production config/CI and desktop remain unchanged against base. |

Initial test instrumentation blocked read-only file opens used by Node's module
loader. The fixture was corrected to permit reads and refuse writes; the full
candidate checks were rerun successfully. No candidate bypass was added.

Local executable is Node24.20.0 on Windows. The source targets Node>=22, but an
actual Node22/Linux deployment/container run is not claimed. Windows kill() is
forceful; automated shutdown tests emit Node signal events through a test-only
parent IPC harness. They prove real child startup and handler cleanup, not Linux
OS signal propagation. Docker is unavailable, so no Dockerfile/image result is
invented. The optional image proof remains for a later approved environment.

The legacy five CI contexts are untouched. Candidate verification is local in
this batch; root scripts do not yet include the isolated candidate. Integrating
candidate CI/production routing requires a later approved change. No push,
merge, tag, deployment, paid capability call or live storage operation occurred.

Documentation verification passed: 615 local links/anchors, 67 numbered formal
Markdown documents, no placeholder tokens and valid shared/inline JavaScript.
Browser checked the new implementation page, readiness anchor and Scope-module
cross-link at the current 1352px viewport; no horizontal overflow or console
error observed. Staged whitespace and secret checks precede local retention.

## 5. Detailed-design updates

The design now distinguishes the implemented candidate from future business
services. Product/Security/Execution pages show actual contract fields, Scope
issuance and unconfigured readiness. Data/AI/Office pages retain their real
integration gates. The implementation register records owner approval and local
completion. The first architecture inventory remains byte-identical.

R1.1 meets its bounded local exit criteria, ready for walkthrough. It does not
mean old root dependencies are removed, PG/RLS or OSS are integrated, background
user authority is resolved, Office works, or six-stage functional parity exists.
R1.2 is the next proposed batch and remains unapproved.
