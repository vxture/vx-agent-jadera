# 50-deployment - Infra, CI/CD, environments, bootstrap

Deployment and bootstrap material for this repo.

| File / dir | Purpose |
|------------|---------|
| `10-platform-registration-checklist.md` | platform-side registration a product needs before any real call succeeds |
| `20-github-bootstrap-checklist.md` | one-time GitHub bootstrap: create public repo, enable scanning, first-push main, run CI once, apply the ruleset (in that order) |
| `30-l1-integration-plan.md` | where bidproposal stands against Atlas and Runos, the version pins it is written against, and what is left |
| `rebuild/` | rebuild artifacts; holds `main-ruleset.json` (the branch-protection ruleset) |

## The deploy chain

The reviewed unification is described in [design360](../30-design/360-unified-cloud-deployment.md)
and [implementation390](../40-implementation/390-unified-cloud-deployment.md).
Pushing a `vX.Y.Z` tag runs `deploy.yml`; a manual run on main selects an existing
production tag. Exact source gates run before build. The reusable `build.yml`
verifies published manifest/config bytes and returns a digest reference, then
the internal `application-release.yml` job waits for the existing production
reviewer and upgrades only the registered application on worker02.

`rollback.yml` runs control code from main and requires the directly previous
registered runtime SHA plus immutable image. It switches the application on
the same PG/OSS, never restores an old database. `db-init.yml` alone owns DDL.
The existing private-input digest is read from the non-secret repository
variable `JADERA_RELEASE_INPUT_SHA256`. Missing or changed configuration, source,
DDL, image, data-instance identity or active work refuses the operation.

UI runtime25cf1a9 was previously released via migration-era activate-writer
upgrade-active (receipt51041118803). That historical release remains valid.
The migration entry now exposes only initial activation/read-only recovery.
Retained root Compose/deploy.sh files describe another layout and are validation
fixtures, not the production release path. Physical data/container names are
read from the established registration; this change does not move data or rename
running services. Code/development acceptance is distinct from the first actual
production release through the unified workflow; see implementation390 status.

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
