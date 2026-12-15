# Jadera

Jadera is an independent cloud agent product.
Repository: [vxture/vx-agent-jadera](https://github.com/vxture/vx-agent-jadera).

Clone: git clone https://github.com/vxture/vx-agent-jadera.git
Primary checkout: D:/MyWebSite/vxtureagents/vx-agent-jadera.
The explicitly authorized working checkout retains its historical path.

## Product and runtime

Jadera owns proposal workflows, persistent background execution, tenant data,
and generated documents. Vxture provides identity/subscriptions; Atlas and Runos
provide AI and tools; the existing ONLYOFFICE service provides native documents.
The independent runtime uses PostgreSQL and private OSS.

RUYIN is a separate desktop Harness product and repository. Preserved legacy
portals and desktop code are recovery inputs, not the cloud deployment entry.

## Current cloud entry

The cloud backend is agent-server; the Web application is portals/cloud.
Run pnpm install:cloud to install these two independent package roots.
Use pnpm build, pnpm dev, and pnpm start for the independent cloud entry.
Dependencies for the two isolated package roots use frozen pnpm lockfiles.
The root workspace and default CI exclude the preserved legacy portals.
The manual frozen-recovery workflow checks their exact ed6b88f baseline only.

pnpm lint:product-boundary -- --local verifies the repository boundary.
pnpm --dir agent-server verify runs backend type/build/unit checks.
Database verification requires an explicitly owned PostgreSQL16 instance.

The target deployment identity is jadera: /srv/md0/jadera, jadera-app,
jadera-db, jadera-redis, jadera-net, and the jadera OIDC client/product code.
The registered product UUID, subscriptions, credentials and business data are
preserved through a controlled migration. Source changes do not prove the live
host or platform registration has changed. See plan570 for the actual inventory.

## Deployment and records

The release image builds portals/cloud/Dockerfile. The production Compose file
is docker-compose.yml; deploy/cloud/compose.yml is the isolated candidate.
There is no startup DDL, embedded secret, SQLite or RUYIN runtime dependency.
Production publish and database changes retain the required reviewer gates.

- [Business migration closeout](docs/70-workplan/560-cloud-business-migration-r41-closeout-plan.md)
- [Active identity migration](docs/70-workplan/570-jadera-active-identity-migration.md)
- [Current migration implementation](docs/40-implementation/210-cloud-migration-release-r4-r5.md)
- [Architecture and product boundaries](docs/30-design/120-product-repository-boundaries.md)
- [Unified product identity closeout](docs/30-design/280-product-identity-retirement.md)
- [Document index](docs/00-meta/00-index.md)

Historical architecture, immutable DDL and paid-result evidence remain exact.
They are never globally rewritten to change their original identifiers.
