# AGENTS

This is Jadera, repository vxture/vx-agent-jadera, not the RUYIN repository.
Jadera and RUYIN are separate products, projects and repositories.
Canonical primary checkout: D:/MyWebSite/vxtureagents/vx-agent-jadera.
Authorized cloud checkout remains
C:/Users/stonesomker/.codex/worktrees/bid-shared-runtime/vxture-ruyin.
Its historical directory name does not select RUYIN code or instructions.
Use explicit cwd; verify origin with pnpm lint:product-boundary -- --local.
Current independent cloud target: agent-server. Legacy portals are preserved
migration inputs, not the target cloud runtime. Read design120 first.

Thin entry point for AI agents. Substantive guidance lives in `docs/`; this file
only points there.

- Working agreement: `CLAUDE.md` (repo root)
- Agent entry point: `docs/90-memory/10-agent.md`
- What this product is: `docs/20-specs/10-product-definition.md`
- How the app fits together: `docs/40-implementation/10-app-workspace.md`
- Current business workflow/target architecture: `docs/30-design/300-jadera-business-process-architecture.md`
- Current business/data audit and correction proposal: `docs/30-design/310-business-data-architecture-correction.md`, `docs/30-design/320-data-ownership-and-consistency.md` (review pending; no structural implementation claim)
- Project access scope: `docs/30-design/330-data-map-and-project-access.md`; prepare creator/owner/openness field contracts, retain workspace access, defer complex project ACL/invitations/roles.
- Current data foundation: `docs/30-design/340-proposal-data-foundation-hardening.md`; local 0017 adds project attribution, version-bound result references and prepared chapter resources. Preserve historical DDL and models; production migration is separate. Run agent-server verify:database, including test:foundation.
- Docs map: `docs/00-meta/00-index.md`
- Batch tracker: `docs/70-workplan/00-index.md`

Authority for the standards is the platform repo (`D:/MyWebSite/vxture/vxture-platform`), not this
repo. Fix a standard gap there first, then mirror it here.
