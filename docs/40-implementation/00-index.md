# 40-implementation - Package guides, coding rules, dev setup

Current2026-12-13 post-login: [300 sections6-7](300-shared-office-live-preflight.md) confirm existing subscription, project/PDF access and real online Officev7/download hash. Candidate-specific native acceptance remains open.

Current2026-12-13: [300 Real Office preflight](300-shared-office-live-preflight.md). Actual shared service is reachable, jadera authorization invalid_client and candidate callbacks absent. No real session created; trusted identity/candidate ingress preparation comes first.

Current2026-12-12: [290 Shared Office adaptation](290-shared-documents-office-adaptation.md), exact service contract, new cloud composition and development acceptance. Production unchanged.

Current2026-12-11: [Product collaboration iteration3](../40-implementation/280-product-multiple-input-collaboration.md), [design230](../30-design/230-product-workflow-experience-review.md), [actual screens](../30-design/assets/product-experience-2026-12-10/collaboration.html). Multiple inputs and protected private drafts; no production/paid/DDL changes. Remaining3overall/6sub.

Layer/package guides, coding conventions, and local dev setup for this repo.

Current2026-12-08: [160 R3.1 implementation](160-cloud-project-version-source-r31.md) records independent cloud project/version/source delivery and local acceptance; CI48015588673/Linux standalone/Sonar passed. R2 is locally/CI verified, owner acceptance at launch. Earlier checkpoints below are historical.

Earlier2026-12-06: [130 R1 owner acceptance](130-cloud-foundation-r1-acceptance.md)
records full acceptance of R1.0-R1.3; [120 delivery](120-cloud-files-r13.md)
retains actual checks and scope. R2.1 is planning only, not implemented.

| Doc | Covers |
|-----|--------|
| [10-app-workspace.md](10-app-workspace.md) | the pnpm workspace layout, `@bidproposal/*` packages, local dev, and how the integration modules fit together |
| [20-creating-a-product-from-bidproposal.md](20-creating-a-product-from-bidproposal.md) | copying this repo into a new product: the rename script, the name cascade, and what a human still owns |
| [30-product-front-door.md](30-product-front-door.md) | the access gate every product reuses: verify on entry, one-call resolution, and why the middleware is deliberately dumb |
| [40-challenge-game.md](40-challenge-game.md)（范本示例，非本产品） | the game module's layering (engine / rules / store / surfaces), the three copy rules, and the traps already paid for |
| [50-desktop-baseline.md](50-desktop-baseline.md) | complete desktop baseline: host chrome, workflow/timing, product pages, runtime facilities, evidence and Web migration inventory |
| [60-runtime-adaptation-preflight.md](60-runtime-adaptation-preflight.md) | verified package/identity boundaries, Linux reading, layout fidelity failure, runtime adaptation and complete UI reuse prerequisites |
| [70-cloud-rebuild-preflight-r10.md](70-cloud-rebuild-preflight-r10.md) | approved R1.0 read-only inventory, code/data/service gaps, corrected tenant identity and bounded R1.1 proposal |
| [80-cloud-rebuild-r10-acceptance.md](80-cloud-rebuild-r10-acceptance.md) | delegated R1.0 walkthrough, corrected inconsistencies, evidence checks and deferred integration gates |
| [90-cloud-skeleton-r11.md](90-cloud-skeleton-r11.md) | independent local candidate, contracts/Scope/ports/lifecycle, dependency-closure and standalone verification |

| [100-cloud-skeleton-r11-acceptance.md](100-cloud-skeleton-r11-acceptance.md) | 2026-12-06 local technical walkthrough, error-boundary correction, 51 tests and remaining owner/provider gates |
| [110-cloud-data-r12.md](110-cloud-data-r12.md) | approved R1.2 model/DDL/permissions/scoped transactions, real PG acceptance and exact integration limits |

Each workspace package carries a thin `AGENTS.md` at its root pointing back here;
the substantive guidance lives in this decade under `NN-slug.md`.

- [120-cloud-files-r13.md](120-cloud-files-r13.md) - R1.3 private OSS/file service, current local evidence and explicit real-cloud/R1 exit gate.
- [130-cloud-foundation-r1-acceptance.md](130-cloud-foundation-r1-acceptance.md) - R1 owner acceptance.
- [140-cloud-execution-r21.md](140-cloud-execution-r21.md) - Durable execution A-F, real PG/process fault verification and remaining gates.

- [170-cloud-file-workspace-r32.md](170-cloud-file-workspace-r32.md) - Independent file readers, immutable revisions and durable Office saves; real Office/conversion gates remain.

- [180-cloud-analysis-requirements-planning-r33.md](180-cloud-analysis-requirements-planning-r33.md) - R3.3 implemented, local verification and real bounded quality gaps; no release.

- [R3.5 local layout and delivery200](200-cloud-layout-delivery-r35.md) - approved plan540 implementation; not released.
