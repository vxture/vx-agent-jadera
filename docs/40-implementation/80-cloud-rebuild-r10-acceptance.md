# R1.0 delegated walkthrough acceptance

Date: 2026-12-02 (Asia/Shanghai).
Authorization: the owner asked the agent to perform the R1.0 walkthrough and
acceptance. Reviewed input: `9972e47c623268e2b94a44388ae33d2c092dcc22`.
Conclusion: PASS for R1.0 read-only preflight and design delivery, after the
corrections below. This is delegated engineering/document acceptance, not
owner-witnessed live business acceptance or authorization to implement R1.1.

## 1. Scope and exit decision

Reviewed the five approved deliverables: code disposition, logical data/ownership
inventory, service contract/gap matrix, detailed-design corrections and the
bounded next-step proposal. Checked conclusions against pinned source rather
than relying only on the previous completion report.

The inspection found documentation inconsistencies that could misdirect later
implementation. They were corrected within this batch. The service gaps remain
explicit prerequisites for their dependent batches; R1.0 does not certify
cloud data migration, Office functionality or AI execution.

Result page: [R1.0](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/preflight-r10.html#acceptance).
Detailed findings: [preflight](70-cloud-rebuild-preflight-r10.md).
Machine record: [acceptance summary](assets/r10-preflight-acceptance.json).

## 2. Issues found and corrected

| ID | Before | Correction and retest |
| --- | --- | --- |
| A01 | Second architecture still used org/workspace/product for object namespaces, the Scope flow and the interactive API-node description. | All use tenant/workspace/product; org is optional verified context. Inspect both static text and the selected diagram node. The original first inventory remains unchanged. |
| A02 | Inventory had five package.json files, described as five workspace packages. | State one root manifest plus four workspace packages. Preserve the original machine observation and clarify its interpretation; do not fabricate a fifth workspace member. |
| A03 | Isolation test matrix only listed two organizations and their workspaces. | Add a personal tenant with null org, positive authorized access, cross-tenant/workspace/product negatives and explicit no-org-as-tenant fallback. Distinguish the service actor from the original requestedBy user. |
| A04 | Some Office prose could imply an existing complete Office session contract. | Separate existing platform S2S/OBO mechanisms from the unresolved Office-specific session/save contract. Recheck platform #756 read-only: still open with zero comments. |
| A05 | Execution-time policy did not explicitly list valid reasoning-only model activity. | Legitimate non-empty reasoning/text/tool events count as activity; heartbeats/empty deltas do not. Keep fixed-total-cutoff prohibition for continuous streams; internal reasoning text is not exposed or treated as business completion. |

These are design/document corrections. No application, platform or provider
code was changed, and no existing business flow was re-executed.

## 3. Acceptance matrix

| Criterion | Evidence and result | Limit |
| --- | --- | --- |
| Source identity | All 42 source fingerprints rechecked against raw local file bytes and the recorded three-repository Git baselines; no mismatch. | This does not establish current deployed versions. |
| Dependency inventory | Re-enumerated tracked package manifests, 41 RUYIN reference files including 10 tests, and 84 old key literals; matched the recorded inventory. | Old dependency graph remains unchanged; zero-RUYIN target build is a later acceptance. |
| Data starting point | Existing DDL has 10 contract/auth/usage tables plus one game example, with no tender business schema. Source and database-guard limitations confirmed. | No live SQL/catalog or encrypted customer data was read. |
| Guard failure behavior | Ran the existing strict guard from an empty local fixture under ignored out/. It prints skip and exits zero when required input is missing. | Confirms F11; fix and real structure/RLS/role tests belong to R1.2. No guard implementation edited. |
| Identity and background authorization | Platform source resolves tenant from workspace ownership, permits null org, signs 300-second S2S tickets and rejects invalid OBO instead of falling back to service. | Product-owned background policy and live expiry/revocation acceptance remain R2.2 gates. |
| Office and storage facts | Current issue metadata rechecked; previous OSS console observations retained with their observation time and explicit limits. | No object write, policy change, Office session, save or conversion performed. |
| Design consistency | Reviewed all target pages, including interactive diagram text, for tenant/org, dependency boundary, Office target and batch scope. Corrected A01-A05. | Tables/API names remain design proposals until their implementation batch. |
| Links and browser | All archive pages and changed formal Markdown checked for local files/anchors and duplicate IDs; actual browser reviewed result, tenancy and interactive architecture views, at the current 1352px viewport, without horizontal overflow. | Browser checks cover documentation, not the live Jadera app. |
| Retention | Current archive hashes checked; original first-inventory hash preserved; all 21 review-input archive files match pinned Git and the archived ZIP; the review-input Git bundle verifies. | Backup proves retention of those bytes, not desktop installation or runtime regression. |
| Change/cost boundary | Diff from the preflight base contains docs only; no business source, lock/config/schema change, production operation or paid model/tool call. | R1.1 remains a separately approved implementation step. |

Additional final checks: document numbering, JavaScript syntax, whitespace and
staged gitleaks. Machine evidence records the exact final counts; no application
build or business test is substituted for documentation verification.

## 4. Deferred gates and next step

| Dependent batch | Required evidence still outstanding |
| --- | --- |
| R1.2 | Real isolated PostgreSQL, exact DDL/roles/RLS/column/FK behavior and a fail-closed guard. |
| R1.3 | Product-authorized OSS access, deployment reachability and a defined test prefix/scope; application immutable versions. |
| R2.2 | Explicit background job authority, expiry/revocation and controlled real Atlas/Runos calls with request/outcome correlation. |
| R3.2 | Formal Office L1 session/files/assets/WebSocket/save/convert contract and actual native-format view/edit/save/reopen acceptance. |
| R4.1/R4.2 | Current live data/tenant attribution and full count/hash/reference reconciliation plus restore/cutover proposal. |

R1.0 passes its own exit criteria. The next actionable review is the bounded
[R1.1 proposal](../70-workplan/410-cloud-skeleton-r11-plan.md). The owner has not
approved it in this turn. No candidate code, service restart or release follows
automatically from this acceptance.

## 5. Retained evidence

- [Original source observation](assets/r10-preflight-source-inventory.json).
- [Current design archive manifest](../30-design/assets/jadera-cloud-rebuild-2026-12-02/archive-manifest.json).
- [Updated detailed design](../30-design/70-cloud-rebuild-architecture.md).
- [Program/authorization ledger](../70-workplan/400-cloud-rebuild-program.md).

Local verification driver and execution transcript are retained under ignored
out/architecture/ and in the independent backup. Canonical findings, acceptance
and machine summaries are committed under docs/. Local retention does not mean
remote publication.
