# R1.0 - independent cloud implementation preflight

Date: 2026-12-02 (Asia/Shanghai). Scope: owner-approved R1.0 read-only
implementation preflight, with detailed-design updates on completion.
Status: inventory/design correction complete; delegated R1.0 walkthrough passed.
Acceptance record: [80-cloud-rebuild-r10-acceptance.md](80-cloud-rebuild-r10-acceptance.md).
This does not mean all integrations are ready, or authorize R1.1 implementation.

## 1. Outcome

R1.0 produced five deliverables: code/dependency disposition, logical data and
ownership inventory, verified service/gap matrix, corrected detailed design,
and a bounded [R1.1 checklist](../70-workplan/410-cloud-skeleton-r11-plan.md).
The next skeleton can be implemented independently after approval. Live DB
verification, Office service authorization and cloud test-write authorization
remain explicit gates for later dependent batches, not facts to invent.

Permanent readable result:
[R1.0 preflight page](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/preflight-r10.html).
Machine evidence:
[source inventory](assets/r10-preflight-source-inventory.json).
Program:
[400-cloud-rebuild-program.md](../70-workplan/400-cloud-rebuild-program.md).

Evidence classes used below:

- SOURCE: actual local code/document inspected and hashed against its local HEAD.
- REMOTE-METADATA: read-only GitHub issue state, not a deployment check.
- CONSOLE: visible, authenticated OSS console metadata; no policy/credential edit.
- UNKNOWN: not verified in a suitable authorized environment. Historical
  acceptance counts are not current live data inventory.
- DESIGN: a proposed target correction, not implemented software.

## 2. Source baselines and operations

| Source | Read baseline | Use |
| --- | --- | --- |
| Jadera | `2441e7e8f3822610f6921188b7ba541b9d513137` | Docs-only HEAD; business code still from the earlier reviewed baseline |
| Platform | `2dd0fc0125cd17d3edd601f03130cbddcd91da57` | Governance, product profile, token exchange; actual remote is `vxture-platform/vxture-platform` |
| Runos | `3e247c28ff422b98a403ea0aeebd1b6b76b474ce` | MCP controller/auth and consumption contract; remote `vxture-foundation/vxture-runos` |

The platform checkout has unrelated local changes; it was not edited. All 42
fingerprinted files actually used by this preflight match their respective
local HEAD blobs. Source claims can therefore be compared with those exact
commits; the inventory records each hash. No repository was fetched, reset or
switched except the existing Jadera documentation branch already in use.

No business code, dependency lock, live schema, object, credential, policy,
runtime configuration, task or production service was changed. No model/tool
execution was requested and no customer document body was read for this audit.
Documentation and local evidence are the only writes.

## 3. Findings and dependent gates

| ID | Finding and evidence | Design consequence | Gate |
| --- | --- | --- | --- |
| F01 | SOURCE: five direct RUYIN app dependencies; desktop CLI is another direct dependency. 41 tracked source/build/test files reference RUYIN packages, including 31 non-test files and 10 test files. | Removal involves source, asset build, Next tracing/external packages, CI, lock closure and image. Deleting package.json entries is insufficient. | Target skeleton R1.1; full old-path retirement before cutover |
| F02 | SOURCE: PostgreSQL DDL/Prisma describe 11 tables: ten contract/auth/usage tables and one sample game table. No bid business tables or RLS policies exist in these DDL files. | New business model and isolation must be designed/applied in R1.2, with schema/role/column-lock discipline. Existing PG container does not establish business migration. | R1.2 |
| F03 | SOURCE: platform resolves tenant_id from the workspace owner; org_id is nullable for personal tenants. Current product Principal/namespace uses org/workspace and requires org. Atlas client still falls back from tenant_id to org_id. | Correct Scope: required verified tenantId/workspaceId/productId; optional verified orgId. Never equate tenant with org or use org as model-billing fallback. | Contracts R1.1; PG R1.2; real identity R2.2 |
| F04 | SOURCE: original user session is pinned by authorizePinnedAccess. Platform supports service mode with coverage checks, but forbids silently changing an expired OBO call into service mode. | Retain user attribution; define product-owned background job authorization separately. Page departure must not cancel jobs, but browser-session expiry is not permission to invent a perpetual delegation. | R2.2 |
| F05 | CONSOLE: OSS bucket agent-jadera-stable exists in oss-cn-beijing, private ACL, standard/LRS; overview/list show zero files; native bucket versioning not enabled. Metrics may lag. | Use the existing private bucket via an OSS-specific adapter. Application immutable file versions are mandatory regardless of bucket versioning. No evidence legacy files have already migrated. | R1.3 |
| F06 | UNKNOWN: application RAM/role or credential provisioning, approved test prefix, lifecycle/CORS/encryption requirements and server reachability were not verified. No aliyun/ossutil CLI is installed here. | Do not create keys/policies or write the stable bucket during R1.0. Prefer authenticated server file proxy initially; no browser-wide storage credential. Verify exact required OSS operations, not assumed S3 compatibility. | R1.3 before actual cloud writes |
| F07 | REMOTE-METADATA: platform #755 routing request closed; #756 Office L1 S2S/OBO session contract still OPEN, zero comments, updated 2026-11-26T18:43:34Z. | Existing ONLYOFFICE remains the sole target engine; establish formal view/edit/save/convert integration before claiming service readiness. Do not share native signing secrets across product consumers. | R3.2 |
| F08 | SOURCE: OfficeEditor/officeConfig support native DocsAPI, view/edit and callback checks; current session API returns 503; OriginalFile prefers derived PDF when a DOCX preview is available. | Reuse useful UI/validation semantics, rewrite real session/version-save wiring, remove default PDF substitution. Dirty=false is not a committed version receipt. | R3.2 |
| F09 | SOURCE: Runos is stateless MCP POST /v1/mcp, four fixed tools, business errors can be HTTP200/isError; retry is a new call unless operation declares idempotence. | Keep exact protocol semantics and request correlation; no generic blind retry. Skill distribution is distinct from execution. | R2.2 |
| F10 | SOURCE: Atlas integration uses POST /v1/chat, endpoint chat/default and actual SSE text/reasoning/tool_call/done/error then [DONE]. It already avoids a fixed total limit for business streams. | Preserve protocol/UTF-8/terminal-frame and inactivity behavior; bind to persistent Attempt. Provider query/idempotency support remains unverified, so unknown paid outcomes cannot auto-replay. | R2.2 |
| F11 | SOURCE: current DB guard compares table-name sets only and exits success when required input cannot be read. It does not verify RLS, column/type/default/FK semantics or DDL execution order. | Its green result is narrow evidence, not PG readiness. New business DB guard must fail closed and validate real isolated structure, least privileges and policies. | R1.2 |
| F12 | SOURCE: org product profile places the Web app under portals/app and the independent orchestration process under agent-server/. Earlier apps/web/apps/worker suggestions were not aligned. | Update target layout to existing normative slots; keep selected candidate build independent, without redesigning approved screens. | R1.1 |
| F13 | SOURCE: legacy version ID is also a runtime container/project ID; logical root/version grouping is stored separately. External originals reference ownerId/fileId/hash; membership derives from namespace/group guards. | Migration requires explicit logical-project/version/container mapping plus trusted tenant attribution. No default tenant or silent main-file winner. | R4.1 |
| F14 | UNKNOWN: live PG roles/catalog/row counts, encrypted store totals and production task status were not queried. Only worker01 has a saved SSH alias; no worker02 connection was established. | No production inventory completeness claim. Prepare a later approved metadata-only extraction/restore path; do not touch worker01 or read secrets to improvise access. | R1.2 environment readiness; R4.1/R4.2 live migration planning |

### Public reachability probe limitations

Public GET probes were attempted without credentials or side effects:

- Jadera `/api/health`: HTTP 403 on this network path. It does not prove the
  app is down, identify its current version, or contradict historical deployment.
- Registered Office `office.vxture.com/healthcheck` and the documented
  `web-apps/apps/api/documents/api.js`: connection closed without a response.
  This is not authenticated browser/session/save/conversion acceptance, nor
  proof the service does not exist.

The user's historical `office.ruyin.work` reference and #755's `office.vxture.com`
record must be reconciled with actual approved service configuration before
implementation. Do not hardcode a guessed domain, change routing, or ask the
user to provide any secret. The raw string `office.ruyin.word` is not treated as
a verified production endpoint.

## 4. Code disposition refined by source inspection

| Module | Disposition | R1.0 conclusion and future validation |
| --- | --- | --- |
| scope-evidence / source-table-evidence | Retain pure rules | No transport import in the inspected rule modules; preserve conservative original-basis and table-anchor behavior plus negative tests. |
| proposal configuration types/validators | Adapt | Keep project/version boundary, limits and draft semantics; server-side validators and PG persistence replace runtime document keys. |
| chapter-evidence / workflow-status | Adapt rules, rewrite I/O | Valuable valid-fact/citation/currentness rules; current Bridge/document scans are not a cloud data API. |
| Atlas stream/client | Adapt | Keep verified SSE/error/request correlation and no-total-cutoff behavior; fix tenant fallback and bind persistent attempt/progress. |
| Runos client/skill runner | Adapt | Retain stateless MCP and distribution-vs-execution semantics; explicit authorization/retry contracts. |
| React/DS page and PDF/MD/image components | Retain/adapt | Preserve accepted page structure and reader tools; replace FileAccess/authorization/projection data sources. |
| OfficeEditor / native contract helpers | Adapt | Preserve official view/edit presentation and callback validation concepts; use actual L1 session contract, version receipt and scope. |
| OriginalFile derivedPdf default / pending Office route | Remove/rewrite | No Office-to-PDF substitution for default browsing; connect real sessions and saves. |
| host/service/contract/SQLite | Rewrite/remove from target | New cloud lifecycle, relational storage, task ledger and contracts; not renamed/copied host implementation. |
| keys.ts legacy derivation | Archive/migration-only | Keep old decryption semantics for offline export; do not carry SQLite/runtime paths into target service. |
| LibreOffice layout/Docker dependencies | Replace after actual acceptance | Same ONLYOFFICE handles browser/edit/convert. Historical outputs remain immutable regression references. |
| desktop workspace/CLI/tests | Outside target graph | Protected archive and Git history keep the working desktop implementation. No new desktop repair within cloud batches. |

No business tests were run in R1.0; this is source disposition, not a claim of
fresh runtime regression. Existing valuable tests are inputs to later batches.

## 5. Logical business data dictionary and ownership

84 distinct legacy key literals were discovered in tracked source. These are
code identifiers/prefix examples, NOT 84 live records or a complete live catalog.
Actual namespace data remains encrypted and was not opened.

| Business object | Current representation/location | Target and ownership/integrity |
| --- | --- | --- |
| Product/member/usage contracts | Existing vx_provision/local_authz/local_usage PG schemas | Retain platform integration boundaries and service grants; no bid data in reserved schemas. |
| Logical project | runtime_auth_proposal_{rootId}, namespace product library | PG project with required tenant/workspace/product; org nullable/verified. |
| Compilation/version membership | runtime_auth_compilation_* group and per-version runtime container | PG project/version/container legacy mapping; composite FK by trusted scope. |
| Private creation draft/reservation | member/request-keyed draft and runtime_auth_creation_* documents | PG owner-private draft/command receipt; upload intent refs instead of embedding original bytes. |
| Version configuration/snapshots | runtime_auth_version_configuration, frozen project snapshot and pins | PG revisions/configuration JSONB with typed anchors; CAS and explicit schema versions. |
| Main/attachments/clarifications | runtime_auth_sources_{rootId}; ownerId/fileId/hash immutable bytes | PG source identity/version/provenance; OSS originals; sticky project-wide main lock. |
| Per-version source adoption | bid_source_adoption exact IDs/hashes/qualification snapshot | PG scoped source adoption and explicit input fingerprint; uploading is not adoption. |
| Internal library/templates | ProductLibrary records and encrypted file blobs | PG resources/resource_versions/file metadata; immutable OSS objects, view/edit policy. |
| Parsed source units | Runtime reading results with page/block/table metadata | PG source_units/citations; large blobs only with exact version/hash reference. |
| Requirements/relations/scope decisions | bid_requirements and tender execution/result documents | PG requirement revisions, links and decisions; preserve original quotes, scope evidence and actor/policy. |
| Planning/coverage | bid_plan and planning execution docs | PG plan/nodes/coverage bound to effective requirements and settings revisions. |
| Manuscript/candidates/history | bid_draft, chapter revisions and writing request/result docs | PG chapter revision/candidate/adoption; original chapter IDs and history remain traceable. |
| Enterprise facts/recommendations | bid_evidence_* and chapter evidence associations | PG fact/validity/recommendation/citation with exact resource revision and user decision. |
| Review/findings/decisions | bid_review and historical review/disposition documents | PG review inputs/findings/decisions/rechecks; old report cannot validate new text. |
| Task/job/checkpoint/recovery | RUYIN runtime task/job stores plus multiple bid_*_execution and runtime_auth_* authorizations | PG job/step/attempt/lease/command/outbox/events; one execution authority; no cookie serialized into Office or worker task facts. |
| Assistant/session/progress | Runtime chat docs, traces, bid_workflow and various projections | PG scoped conversation/control intents and read projections; live state != historical timestamps. |
| Office session/save | Native encrypted 8h ticket prototype and config helpers; route pending | PG scoped session/save receipts + OSS immutable new file version; use formal Office authorization. |
| Render/output/delivery | Local render/file stores, bid_delivery_settings and immutable bid_delivery_confirmation_* | PG output manifest/fingerprint/confirmation + actual OSS DOCX/PDF; historical bytes preserved. |

Target primary isolation key: `(tenant_id, workspace_id, product_id)`.
`org_id` is verified optional governance context, not a nullable composite PK
component and not a fallback tenant key. Each parent/child FK carries the same
scope, with application authorization plus database RLS/column grants. Unknown
tenant attribution must fail closed or be quarantined during import.

Recommended new business Repository uses explicit `pg` transactions for Scope,
RLS SET LOCAL and locks. The existing Prisma-generated contract client need not
be removed. Both styles obey DDL authority, service-role/column-lock grants,
idempotent increments and db-init-only production structure changes. The target
business schema name and physical DDL are R1.2 review items, not silently created
in this preflight.

## 6. Service contract matrix

| Service | Confirmed | Not yet confirmed / gate |
| --- | --- | --- |
| PostgreSQL | Existing compose PostgreSQL16, pg/Prisma dependencies, three-part DDL and db-init path; 11 local tables match Prisma set | Live server/role/catalog, RLS and isolated test DB access; new business schema/columns/indexes/constraints/roles. R1.2 must verify actual SQL behavior. |
| OSS | Existing private Beijing bucket, displayed empty; public/internal endpoints visible; no bucket versioning | Product RAM/credential provisioning, approved test write scope, deployment network, exact upload/range/hash/multipart/signature behavior. No S3 API assumed. |
| ONLYOFFICE | Official editor code, native view/edit helpers, routing issue closed | L1 session/asset/WebSocket/file/save/convert contract, audience/scopes and authenticated round-trip; platform #756 remains open. |
| Atlas | Actual product client/stream parser, product-audience S2S, tenant claim, task/request association | No fresh authenticated or paid request; current provider query/idempotency and detached-job authorization not proven. |
| Runos | Local provider source agrees on stateless /v1/mcp, metadata, errors, resolved operation schemas and no blind retry | Current live capabilities/grants/version and product-specific real calls not probed; integration waits for approved real test scope. |
| Platform identity | Local token exchange has OBO/service modes, 300s non-refreshable S2S, tenant resolved from workspace | Product background authorization must distinguish autonomous service work from original OBO; test expiry/revocation/member removal. |

The Office adapter gap does not block a pure local R1.1 skeleton. It DOES block
claiming Office integration or replacing the old export system. Cloud access gaps
similarly gate their dependent implementation/acceptance, not permission to improvise.

## 7. R1.1 boundary and design corrections

Read the separate [R1.1 proposal](../70-workplan/410-cloud-skeleton-r11-plan.md)
before approving implementation. It is intentionally limited to an independent
`agent-server/` candidate skeleton, product-owned contracts and pure Scope/port
boundaries. No current UI/API/CI/deployment path is switched.

The detailed design has been updated to:

1. Distinguish tenantId from nullable orgId throughout Scope/relational design.
2. Align target directories with portals/app, portals/packages and agent-server.
3. Record verified OSS provider/bucket and unknown product access/test scope.
4. Mark Office #756 as an unresolved integration gate and native prototype as
   non-production plumbing, while retaining ONLYOFFICE single-engine direction.
5. Forbid automatic OBO-to-service fallback and unknown-outcome paid replay.
6. Separate new target artifact zero-dependency proof from the still-unchanged
   old root dependency graph during incremental development.
7. Fix platform evidence links to its actual Git remote organization.

## 8. Verification and scope limits

- Read-only source inventory: five package manifests (one root plus four workspace packages), 41 RUYIN reference files,
  11 local DDL tables, 84 legacy key literals and 42 source fingerprints.
- Current DB guard executed: `OK - 11 tables in lockstep`. Its narrow limitations
  are F11; no real database test was substituted by this green output.
- Console OSS metadata and GitHub #755/#756 were read; no object/policy/issue was
  created or edited. Access keys and credential values were not inspected.
- Public HTTP reachability outcomes are recorded honestly above.
- Documentation validation covers local links/anchors, hashes, JavaScript syntax,
  numbering, whitespace and secret scanning. No application build/test was needed
  or run for this documentation-only batch.
- No production SQL, actual data export/import, real Office edit/save/convert or
  paid model invocation was performed. Those remain explicitly unverified.

### Initial-delivery documentation checks (review input 9972e47)

| Check | Local result |
| --- | --- |
| Local Markdown/HTML links and HTML anchors | 574 verified; no missing file/anchor or duplicate HTML ID |
| Archive | 16 HTML pages; 21 content files indexed with SHA-256; source inventory mirror identical |
| Original first architecture | Original SHA-256 retained byte-for-byte |
| JavaScript | Shared site script, preview server and current second-report inline script parse successfully |
| Docs numbering / whitespace | 65 numbered Markdown documents; git diff --check passed |
| Browser | Result page and linked isolation correction verified; current 1352px viewport has no horizontal overflow; no page console errors observed |
| Secret hygiene | Staged documentation scanned by local gitleaks before commit |
| Change boundary | Documentation-only Git diff; local commit and independent archive, no remote push or release |

The preview server is a local convenience and is not part of the release.
These checks validate the documentation delivery, not live provider readiness.

## 9. Stop and next approval

R1.0 is complete as a read-only preflight with known gaps. The owner delegated
walkthrough acceptance to the agent; this engineering/document review passed.
This is not owner-witnessed live business acceptance or R1.1 approval. Recommended next approval is only R1.1 as bounded in its proposal.
Do not start R1.2, change credentials/policies, use the stable bucket for test
uploads, or publish software on the strength of this completion record.

## 10. Source references

- Product packages: [app](../../portals/app/package.json),
  [desktop](../../portals/desktop/package.json),
  [workspace](../../pnpm-workspace.yaml), [lock](../../pnpm-lock.yaml).
- Runtime: [host](../../portals/app/app/workbench-server/host.ts),
  [service](../../portals/app/app/workbench-server/service.ts),
  [identity](../../portals/app/app/workbench-server/identity.ts),
  [keys](../../portals/app/app/workbench-server/keys.ts).
- Storage: [Prisma](../../portals/app/prisma/schema.prisma),
  [DDL baseline](../../deploy/database/ddl/00_baseline.sql),
  [role grants](../../deploy/database/ddl/97_service_role.sql),
  [column locks](../../deploy/database/ddl/98_column_locks.sql),
  [guard](../../scripts/guardrails/check-data-architecture.mjs).
- Office: [pending API](../../portals/app/app/api/office/%5Boperation%5D/route.ts),
  [editor](../../portals/packages/shared/src/presentation/office-editor.tsx),
  [config](../../portals/app/app/workbench-server/office-contract.ts),
  [original-file](../../portals/packages/shared/src/presentation/original-file.tsx).
- Capabilities: [Atlas stream](../../portals/app/app/chat/atlas-stream.ts),
  [Atlas client](../../portals/app/app/chat/atlas-client.ts),
  [S2S](../../portals/app/app/lib/s2s-token.ts),
  [Runos client](../../portals/app/app/runos/client.ts).
- Platform issues: [#755](https://github.com/vxture-platform/vxture-platform/issues/755),
  [#756](https://github.com/vxture-platform/vxture-platform/issues/756).
