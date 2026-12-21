# 30-design - Architecture, ADRs, domain design, DB schema

Business-readable data map and project access:
[330 simple data map](330-data-map-and-project-access.md) and
[visual guide](assets/jadera-architecture-correction-2026-12-19/simple-data.html).
Content-specific storage and current table/image limits are explained in
[330 section7](330-data-map-and-project-access.md) and the
[content storage guide](assets/jadera-architecture-correction-2026-12-19/content-storage.html).
Storage/isolation foundations are distinguished from the proposed project-level
visibility/member/action policy. Owner scope: prepare creator, ownership,
openness and change-record field contracts only; complex project ACL, invitations
and member roles are deferred. Existing workspace access remains effective.

Current implementation audit (2026-12-19):
[310 business/control correction](310-business-data-architecture-correction.md),
[320 data ownership and consistency](320-data-ownership-and-consistency.md), and
[linked reading edition](assets/jadera-architecture-correction-2026-12-19/index.html).
These compare main8d047a9 with the actual isolated PG catalog and define a
correction proposal awaiting review; they do not claim the structural changes
are implemented. Design300 and all earlier architecture sources stay preserved.

Current business architecture (2026-12-18):
[300 full business-process architecture](300-jadera-business-process-architecture.md)
and [linked reading edition](assets/jadera-business-architecture-2026-12-18/index.html)
define the complete version workflow, material/decision collaboration, change
rules, actions, projections, delivery gates and implementation gaps G01-G08.
This is the current target design, not a claim of implementation or production
acceptance. [290 architecture review](290-system-business-interaction-review.md)
and design70/80/120/140/160/180/190/210/220/260 remain preserved source evidence.
The dated progress entries below are historical snapshots, not current status.

Minimal-path implementation (2026-12-18): [delivery360](../40-implementation/360-minimal-markdown-flow.md)
records the existing markdown-mvp profile's single-page setup, three work views,
one parent start and compatibility links. Local7minimal/6Markdown/4shared-browser,
35cloud unit and30actualPG content cases passed; synthetic AI/paid0, not live-model
or production acceptance. Full target architecture gaps remain separate.

Current2026-12-13 plan660 development VERIFIED: [implementation310](../40-implementation/310-business-completeness-interaction.md), [actual screens](../30-design/assets/product-experience-2026-12-10/business-closure.html), [CI49014274166](https://github.com/vxture/vx-agent-jadera/actions/runs/49014274166). Runtime f92f049 all11 checks pass; A-H/24 local cases close with real PG/browser evidence. Plan650 deferred; no production/paid/DDL. Remaining3overall/6sub, AC05/AC19 retained. Final local doc receipt newer than checked runtime.

Current2026-12-13 business/UX local delivery: [implementation310](../40-implementation/310-business-completeness-interaction.md), [design260](../30-design/260-business-completeness-interaction.md), [plan660](../70-workplan/660-business-completeness-interaction.md), [actual screens](../30-design/assets/product-experience-2026-12-10/business-closure.html). Private checkpoints, six-stage facts/loading, honest MD/status and confirmed-evidence wake discovery fixed. Local checks passed; exactheadCI/finalhandoff pending. No production/paid/DDL; plan650 deferred, remaining3overall/6sub. Earlier planning states historical.

Current2026-12-13 PRIORITY UPDATE: [design260](260-business-completeness-interaction.md), [plan660](../70-workplan/660-business-completeness-interaction.md), [HTML](assets/product-experience-2026-12-10/next-batch.html). Business completeness/reasonableness and interaction first, preserving prior UX work. Identity/access design250/plan650 deferred; real release gates retained. Planning only; remaining3overall/6sub. Earlier next-plan entries are historical.

Current2026-12-13 next-batch design: [250 Subscription continuity and candidate access](250-subscription-continuity-candidate-access.md), [plan650](../70-workplan/650-subscription-continuity-candidate-access.md), [HTML](assets/shared-office-live-2026-12-13/next-batch.html). Same original product, bounded transition and trusted isolated candidate; current online save verified, candidate still pending. Planning only; remaining3overall/6sub. Earlier entries are historical.

Current2026-12-13: [Actual real Office preflight](../40-implementation/300-shared-office-live-preflight.md), [HTML](assets/shared-office-live-2026-12-13/index.html). Real engine acceptance blocked before session creation by product identity/candidate ingress.

Current2026-12-12: [240 Shared documents and Office](240-shared-documents-office-adaptation.md), product resource grants, signed push and durable saves. Local candidate only; real engine/release gates remain.

Current2026-12-11: [Product collaboration iteration3](../40-implementation/280-product-multiple-input-collaboration.md), [design230](../30-design/230-product-workflow-experience-review.md), [actual screens](../30-design/assets/product-experience-2026-12-10/collaboration.html). Multiple inputs and protected private drafts; no production/paid/DDL changes. Remaining3overall/6sub.

Current2026-12-10: [R3.5 design190](../30-design/190-cloud-layout-delivery-r35.md) and [plan540](../70-workplan/540-cloud-layout-delivery-r35-plan.md), local validation only; implementation pending approval. [Multipage review](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/acceptance-r35.html). Remaining3overall/6sub. Earlier checkpoints are historical.

Design documents for this repo: architecture, architecture decision records
(`decisions/`), domain design, and database schema docs.

Current2026-12-09 R3.3 planning: [160 analysis/requirements/planning](160-cloud-analysis-requirements-planning-r33.md)
and [510 A-H/J33-01..36](../70-workplan/510-cloud-analysis-requirements-planning-r33-plan.md)
are delivered for implementation approval. [Multipage review](assets/jadera-cloud-rebuild-2026-12-02/design/acceptance-r33.html).
R3.2 local/CI48207272704 passed; real Office/conversion await platform correction.
Remaining3 overall/8 sub-batches; no runtime/DDL/paid/production work this round.
All earlier dated checkpoints below preserve historical authorization states.

Current2026-12-08 R3.2 detailed planning: [150 unified files/Office](150-cloud-file-workspace-r32.md)
and [490 tasks/J32-01..36](../70-workplan/490-cloud-file-workspace-r32-plan.md)
continue accepted R3.1. Office create/read/renew/callback was checked at platform
main91bb731c; production enablement and conversion are not inferred. Planning
only, no code/DDL/config. Remaining3 overall/8 sub-batches; A-H approval next.

Current2026-12-08 R3.1 implementation: [140 project/version/source design](140-cloud-project-version-source-r31.md)
and [480 task/development acceptance plan](../70-workplan/480-cloud-project-version-source-r31-plan.md)
continue R1/R2. Owner approved A-H; development acceptance passed with CI48015588673, Linux standalone and Sonar.
See [delivery160](../40-implementation/160-cloud-project-version-source-r31.md). Owner now consolidates user
acceptance at launch; agent performs development acceptance and asks for normal
login only when necessary. Earlier dated acceptance gates below are historical.

Current2026-12-08 R2.2 implementation: [delivery150](../40-implementation/150-cloud-capability-r22.md)
records actual Scope/PG/Worker/Atlas/Runos integration and bounded prod synthetic
acceptance (two model calls, one read-only tool). External skill trust remains
blocked by Runos145. MVP priority does not mean production business cutover has
already occurred. Earlier planning-only checkpoints are historical.

Current2026-12-08: [R2.2 capability integration130](130-cloud-capability-integration-r22.md)
and [plan470](../70-workplan/470-cloud-capability-r22-plan.md) are ready for planning
review. Each task records predecessor inputs, local changes, joint acceptance
and successor outputs. R2.1 implementation/CI passed but owner acceptance is
pending; R2.2 implementation is not authorized. Earlier checkpoints are historical.

Current2026-12-06: owner accepted R1 in full; [acceptance130](../40-implementation/130-cloud-foundation-r1-acceptance.md).
Next-batch planning: [110-cloud-execution-r21.md](110-cloud-execution-r21.md) and
[460 task plan](../70-workplan/460-cloud-execution-r21-plan.md). R2.1 design only,
implementation not approved. Earlier batch-status entries below are historical.

Current owner-directed cloud rebuild (2026-12-02):
[70-cloud-rebuild-architecture.md](70-cloud-rebuild-architecture.md) preserves the
first inventory and the independent-cloud target plus linked module designs.
Implementation follows [batch400](../70-workplan/400-cloud-rebuild-program.md),
one separately approved sub-batch at a time. Older embedded-runtime storage
statements below describe the historical implementation, not the cloud target.

2026-12-06 design refinement:
[80-cloud-ai-execution.md](80-cloud-ai-execution.md) describes AI across all six
stages, durable jobs/recovery, skills/tools, policy adoption and acceptance.
This is a design review draft, not new implementation approval.

2026-12-06 R1.2 planning:
[90-cloud-data-isolation.md](90-cloud-data-isolation.md) and
[430 task plan](../70-workplan/430-cloud-data-r12-plan.md) define the proposed
50-table model, RLS/FK/column grants, controlled transactions and 30 acceptance
cases. R1.2 was subsequently owner-approved and locally implemented/verified:
[110 delivery](../40-implementation/110-cloud-data-r12.md). R1.1/R1.2 owner
acceptance and R1.3+ approval remain pending.

bidproposal's domain is the platform integration surface itself, so its business-face
database is the three contract schemas (`vx_provision` / `local_authz` /
`local_usage`) and nothing more - those names are reserved org-wide and a product
copied from bidproposal must not reuse them for its own domain data.

Domain documents use the strict org underscore family
`{kind}_{domain}_{NNN}_{slug}` (kind in data/design/ops), enabled once a product's
domain code is registered in the taxonomy domain-code table
(`070-docs-taxonomy.md` section 5).

## Subdirectories

- [10-proposal-configuration.md](10-proposal-configuration.md) - shared project,
  version and private-draft encrypted document contracts and compatibility.
- [20-writing-workflow-state.md](20-writing-workflow-state.md) - shared current
  validity projection, historical milestones and the six-stage Web frame (W1).
- [30-tender-execution.md](30-tender-execution.md) - durable Xiaoyu W2 execution,
  pinned evidence, human requests and structured requirement compatibility.
- [40-planning-execution.md](40-planning-execution.md) - W3 planning goals,
  stable outline identities, coverage, budgets and change impact.

- `decisions/` - architecture decision records (`ADR-NNN`, append-only, stable IDs)

Current foundation: R1 owner-accepted; R2.1 A-F locally verified, owner acceptance
pending. [110-execution](110-cloud-execution-r21.md),
[120-product/repository-boundaries](120-product-repository-boundaries.md) and
[delivery140](../40-implementation/140-cloud-execution-r21.md) contain the current state.
Older dated approval statements are historical; R2.2 has not started.

- [170-cloud-r33-closeout-and-writing-handoff.md](170-cloud-r33-closeout-and-writing-handoff.md) - Planned R3.3 closeout and versioned R3.4 handoff; implementation approval pending.
