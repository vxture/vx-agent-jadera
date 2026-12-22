# 50-deployment - Infra, CI/CD, environments, bootstrap

Deployment and bootstrap material for this repo.

| File / dir | Purpose |
|------------|---------|
| `10-platform-registration-checklist.md` | platform-side registration a product needs before any real call succeeds |
| `20-github-bootstrap-checklist.md` | one-time GitHub bootstrap: create public repo, enable scanning, first-push main, run CI once, apply the ruleset (in that order) |
| `30-l1-integration-plan.md` | where bidproposal stands against Atlas and Runos, the version pins it is written against, and what is left |
| `rebuild/` | rebuild artifacts; holds `main-ruleset.json` (the branch-protection ruleset) |

## The deploy chain

Current operational observation (2026-12-22): the intended regular release entry
below is `deploy.yml`, but it still uses the Compose/config layout under
`/srv/md0/jadera/deploy` with `jadera-db`. The active independent cloud uses
`jadera-candidate-db` and revision-bound `jadera-cloud-app-*` containers. These
paths are not interchangeable. UI runtime25cf1a9 was released through the
migration-era `activate-writer.yml` action `upgrade-active`, with the existing
production reviewer and immutable image checks. See
[implementation380](../40-implementation/380-cloud-workflow-ui-restoration.md#7-已完成的生产发布).
Consolidating normal upgrades into `deploy` remains unfinished; do not trigger
the other stack or claim that the regular release path is already adapted.
`db-init` continues to own DDL separately. This note records the current gap,
not a new deployment implementation or approval to alter production layout.

Pushing a `vX.Y.Z` tag runs `deploy.yml`, which routes to the `production` GitHub
Environment (required reviewer, so the job pauses), calls the reusable
`build.yml` to publish `ghcr.io/vxture/jadera-app:sha-<short>` with an Aliyun ACR
mirror, then joins the tailnet via the `tailnet-ssh-connect` action and runs
`deploy/deploy.sh` on worker02. `rollback.yml` re-points the app container at a
previously built image; `db-init.yml` is the only path that touches DB structure.

Two properties are worth knowing before reading those files:

- **CI does not run on a tag.** Cutting a release ships whatever is already on
  `main` at that commit; it does not re-verify the gates.
- **The product code is a literal.** There is no build-time substitution and no
  `PRODUCT_CODE` repo variable in the path - the deployed image is built from the
  repository as it stands.

Jadera is production-only (ADR-002): there is no beta environment and `deploy.yml`
rejects any tag that is not `v*.*.*`.

Default installation, build and CI now use only agent-server and portals/cloud.
The manually triggered frozen-recovery workflow checks the exact ed6b88f
historical desktop/Web workspace; it cannot publish or change production.
See [unified identity closeout](../30-design/280-product-identity-retirement.md).
The live source can still be the old image until the reviewed data and route
cutover completes; source-tree identity is not proof of that deployment.
