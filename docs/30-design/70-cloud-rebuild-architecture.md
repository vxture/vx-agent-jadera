# Jadera cloud rebuild architecture and permanent design archive

Recorded: 2026-12-02 (Asia/Shanghai).
Current status (2026-12-08): R1 is owner-accepted. R2.1/R2.2 implementation and
final CI are complete; owner acceptance is consolidated at launch. R3.1 detailed
planning is delivered; R3 business implementation,
production cutover and publication have not started. Earlier evidence
records keep their dated state. Product/repository boundary corrections are in
[design120](120-product-repository-boundaries.md); actual R2.1 delivery is in
[implementation140](../40-implementation/140-cloud-execution-r21.md).

R2.2 is documented in [design130](130-cloud-capability-integration-r22.md),
[plan470](../70-workplan/470-cloud-capability-r22-plan.md) and
[delivery150](../40-implementation/150-cloud-capability-r22.md), with explicit
R1/R2.1 continuity and joint acceptance. Real-user revocation rehearsal and
external skill trust remain retained validations. The cloud MVP has R3-R5
remaining:3 overall batches/9 sub-batches, tracked in
[program400](../70-workplan/400-cloud-rebuild-program.md#2-overall-batches).
Every progress report includes this remaining scope; future desktop D is separate.
The agent now executes per-batch development acceptance; normal owner login can
assist when needed. See [R3.1 design140](140-cloud-project-version-source-r31.md)
and [plan480](../70-workplan/480-cloud-project-version-source-r31-plan.md).
This workflow change does not approve unplanned implementation or publication.

## 1. Durable entry points

The canonical, editable design files live in this repository under `docs/`,
not only in the ignored `out/` directory or a localhost browser tab:

- [Detailed design directory](assets/jadera-cloud-rebuild-2026-12-02/design/index.html).
- [Second architecture: independent cloud target](assets/jadera-cloud-rebuild-2026-12-02/jadera-cloud-rebuild-2026-12-02.html).
- [Step-by-step implementation and approval plan](assets/jadera-cloud-rebuild-2026-12-02/design/implementation-plan.html).
- [Existing-code disposition](assets/jadera-cloud-rebuild-2026-12-02/design/code-decisions.html).
- [First architecture inventory, preserved unchanged](assets/jadera-cloud-rebuild-2026-12-02/jadera-system-architecture-2026-12-02.html).
- [Design archive manifest](assets/jadera-cloud-rebuild-2026-12-02/archive-manifest.json).
- [Implementation register](../70-workplan/400-cloud-rebuild-program.md).
- [R1.0 preflight and design corrections](../40-implementation/70-cloud-rebuild-preflight-r10.md).
- [R1.0 delegated walkthrough acceptance](../40-implementation/80-cloud-rebuild-r10-acceptance.md).
- [R1.1 actual implementation and verification](assets/jadera-cloud-rebuild-2026-12-02/design/skeleton-r11.html).
- [R1.1 implementation record](../40-implementation/90-cloud-skeleton-r11.md).
- [R1.1 technical walkthrough acceptance](../40-implementation/100-cloud-skeleton-r11-acceptance.md).
- [AI execution, background recovery and skill/tool design](80-cloud-ai-execution.md).
- [AI execution readable overview](assets/jadera-cloud-rebuild-2026-12-02/design/ai-workflow.html).
- [R1.2 PostgreSQL/isolation detailed proposal](90-cloud-data-isolation.md).
- [R1.2 readable model, isolation and acceptance plan](assets/jadera-cloud-rebuild-2026-12-02/design/data-model-r12.html).
- [R1.2 detailed task plan](../70-workplan/430-cloud-data-r12-plan.md).
- [R1.2 actual data foundation and verification](../40-implementation/110-cloud-data-r12.md).
- [R1.2 implementation page](assets/jadera-cloud-rebuild-2026-12-02/design/data-implementation-r12.html).
- [R1.0 readable result](assets/jadera-cloud-rebuild-2026-12-02/design/preflight-r10.html).

The HTML files use relative links and local CSS/JavaScript. Download or copy the
entire archive directory to keep the multipage design readable offline. The
localhost preview is a convenience mirror, not the permanent source.

## 2. Owner decisions

1. Jadera is an independent cloud agent product and repository. RUYIN is a
   different product: the desktop Harness for many agents.
2. The cloud source, direct/transitive dependencies, tests, build, image and
   runtime must not require any RUYIN package, private source, daemon or Bridge.
3. PostgreSQL owns structured business data, task state and events. Private
   object storage owns originals and generated files. SQLite is excluded from
   the target cloud stack.
4. All tenant business data must be isolated by trusted tenant, workspace and
   product scope, including files, AI context, tasks, events, Office sessions,
   callbacks, search, caches and operations. R1.0 verified that tenant_id is
   distinct from nullable org_id: organization is extra verified governance
   context, not the tenant isolation/billing fallback.
5. Use the existing ONLYOFFICE service as the single Office engine for original
   format browsing, editing and conversion. External tender sources and frozen
   history stay read-only. Editable files save immutable new versions.
6. Office browsing must not silently become PDF conversion. PDF export remains
   a separate operation using the same engine. Remove the old LibreOffice chain
   after the new real document/export acceptance passes.
7. Vxture supplies identity/subscription channels; Atlas/Runos supply capabilities.
   Karda integration remains planned. Product decisions belong to Jadera.
8. Canonical code is `jadera`. Preserve the existing product UUID, subscriptions,
   grants, usage and client associations while migrating legacy `bidproposal`
   identifiers in controlled batches.
9. Preserve the working desktop source, packages, uncommitted changes and output
   evidence independently. Future desktop adaptation is a separate plan, using
   the same Jadera product/subscription/business acceptance.
10. Good rules, algorithms, DS/React interactions and protocol tests can be
    retained or adapted; poor boundaries may be redesigned. Do not retain code
    merely because it exists, or discard proven behavior merely for a rewrite.

## 3. Evidence and limits

The first inventory remains byte-identical with SHA-256:

`70619f9d95d2757944338e1b1d28d2d7e2fb2decaf71793e400c042647d94c6b`

The independent local preservation archive is outside both source repositories:
`D:/MyWebSite/backups/jadera/2026-12-02-desktop-preservation-154546`.
Its source ZIPs and three Git bundles were checked. All 161 historical baseline
source files and eight historical evidence files matched their existing hashes;
the 1.16.3 product package and original MD/DOCX/PDF outputs matched acceptance
records. The 1.17.2 desktop candidate includes uncommitted files, so its HEAD alone
cannot reconstruct it.

These are preservation and historical-acceptance facts, not a claim that the
current machine reran desktop installation or the six-stage business chain.
No live business data, credentials or installed application state are included
in the design archive. Source/package backup bytes stay outside the design repo.

Source references in the HTML are pinned to Jadera
`1697da2d6e41d9e93f5f4edc66554393b19938c9` and the read platform baseline.
Target table/API names are proposals; current implementation evidence is explicitly
separated from the desired architecture.

## 4. Maintenance and approval

- Edit the canonical archive files and this index/register; regenerate or copy a
  preview only after canonical changes are saved. Do not overwrite approved
  design by rerunning an older ignored `out/` generator.
- Preserve the original inventory hash. Modify the target architecture/module
  pages with dated reasons and explicit approval state instead of rewriting
  historical ADRs.
- Update the archive manifest and verify local links, anchors, JavaScript and
  source references after changes. Keep private secrets and runtime artifacts out.
- Review exact Git documentation changes before a local commit. A local commit
  and independent backup do not mean the branch was pushed or published.
- For implementation, use the product repository's PR and protected release
  process. No production writes or release operations are authorized by retaining
  these documents.

## 5. Change record

| Date | Change | Authorization / status |
| --- | --- | --- |
| 2026-12-02 | Preserve first inventory; correct cloud/desktop product boundaries | Owner direction recorded; first inventory unchanged |
| 2026-12-02 | PostgreSQL/object storage, full tenant isolation, single ONLYOFFICE | Owner direction recorded; target design, not implemented |
| 2026-12-02 | Separate 10 module pages and code-disposition page | Design-only delivery |
| 2026-12-02 | Add incremental approval plan and move durable copy into docs | Owner requests permanent retention and planning only |
| 2026-12-02 | R1.0 source/service preflight; tenant-vs-org, profile slots, OSS and Office/background-auth gates corrected | R1.0 completed; delegated walkthrough passed; no business code changes |
| 2026-12-02 | R1.1 independent candidate: contracts, Scope, unavailable ports/lifecycle and isolated artifact verification | Owner-approved; locally implemented and verified; walkthrough pending; no legacy route switch or publication |
| 2026-12-06 | Refine six-stage AI, durable recovery, skill/tool gate, automatic adoption and verification | Owner requested design analysis/refinement only; no new code or implementation approval |
| 2026-12-06 | R1.1 technical walkthrough and bounded public-error correction | 51 local tests pass; owner confirmation pending; no real services, R1.2 or publication |
| 2026-12-06 | Owner retains R1.1 systematic acceptance and requests R1.2 detailed planning | Three domain model/isolation/plan pages, 50 proposed tables and 30 future acceptance cases; design only, no DDL or implementation approval |
| 2026-12-06 | Owner approves R1.2 implementation | 50 tables/713 columns/142 scoped FKs, 54 unit and 30 real PG groups pass locally; owner acceptance pending, R1.3+ and release unapproved |

R1.3 current design and delivery: [100 files](100-cloud-files-r13.md), [120 implementation](../40-implementation/120-cloud-files-r13.md). New0005, explicit private OSS/file service, immutable upload receipt and54 data/file groups; real-cloud gate is explicit.
