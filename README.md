# Jadera

Repository: [vxture/vx-agent-jadera](https://github.com/vxture/vx-agent-jadera).
The primary local checkout is D:/MyWebSite/vxtureagents/vx-agent-jadera.
The repository rename leaves existing registered product and deployment IDs
unchanged; see [rename verification](docs/60-operations/10-repository-rename.md).

Jadera is an independent cloud agent product. It owns proposal workflows,
background execution, tenant data and generated documents. Vxture supplies
identity/subscriptions, Atlas and Runos supply capabilities, and ONLYOFFICE
supplies the document service. The approved cloud candidate is [agent-server](agent-server/README.md),
using PostgreSQL and private OSS without RUYIN runtime packages or SQLite.

RUYIN is a separate desktop Harness product, project and repository:
[vxture/vxture-ruyin](https://github.com/vxture/vxture-ruyin). A future Jadera
desktop client remains part of Jadera and its subscription; adapting it to a
host is a separate workstream. The hostname https://jadera.ruyin.work/ does not
make RUYIN the cloud runtime.

R1 is owner-accepted. R2.1 A-F has passed local verification and awaits owner
acceptance. [Current implementation](docs/40-implementation/140-cloud-execution-r21.md)
and [product/repository boundaries](docs/30-design/120-product-repository-boundaries.md)
separate delivered facts from future integration. Registered bidproposal keys
still identify the existing Jadera commercial product until controlled migration.

The portals directories and template instructions below describe retained legacy
implementations. Their old Web/desktop dependencies are migration inputs, and
remain distinct from the independent candidate. The proven desktop source and
existing user modifications are preserved; production has not been switched to
the new candidate. Historical release notes do not define its architecture.

## Independent cloud candidate

Use the agent-server directory for the current approved cloud candidate:
pnpm --dir agent-server type-check, pnpm --dir agent-server build, and
pnpm --dir agent-server test. Its explicit PostgreSQL fault suites require an
owned isolated test instance; see its README. The default entry stays unconfigured
and does not start production jobs.

Run pnpm lint:product-boundary -- --local from this checkout to verify Jadera's
Git identity and independent source/dependency boundary.

## Retained legacy product and template interfaces

能力面的四个端点（规格：`docs/20-specs/30-capability-surface.md`，实现：
`portals/app/app/capability/`、`portals/app/app/api/products/[product]/`）：

| 端点 | 作用 |
|---|---|
| `GET /api/products/{product}/contract` | `ruyin.product.yaml` 原文，Ruyin 据此更新契约 |
| `POST /api/products/{product}/capabilities/{id}/turn` | Ruyin Harness 循环的一个回合：事实进、`tool_calls | content | verdict` 出 |
| `GET /api/products/{product}/skills` | Runos 分发给本产品的技能目录（转交，不执行） |
| `GET /api/products/{product}/skills/{name}` | 一条技能的 `SKILL.md` + 资源 + 摘要 |

仓从 `vxture/vx-agent-vxtpl@fabef44` 复制并 `rename-product.mjs bidproposal` 而来：范本的
三通道（C1 / C2 / C3）、守卫、CI 与发布链原样保留，下面的说明仍然成立；范本的示例
产品界面（挑战游戏）暂留作示例区，与能力面无关。

It signs users in against the central accounts service (C1), gates them by
subscription tier (C2), receives provisioning webhooks (C3), calls **Atlas** for
model inference, and calls **Runos** for capability execution - with the same
governance base, deploy chain, and CI gates any Vxture product is held to.

**Package manager:** pnpm (whole-stack, owner-decided 2026-07-20). Do not
reintroduce npm workspaces.

---

## What you get

| Surface | What it demonstrates |
|---------|----------------------|
| `/` | Complete project catalog and workbench: six-stage sidebar, settings/files, library, task authorization/review, shared Bid business panels and original progress/timing |
| `/gate` | The product front door: verifies access on entry, redirects a signed-in visitor straight through, and otherwise shows the one action that helps |
| `/api/workbench/**` | Cookie-only, scope-checked adapter to the original persistent project/task/file runtime; no provider token in the browser |
| `/api/health`, `/api/ready` | Public build/liveness and redacted dependency readiness |
| `/chat`, `/status`, `/platform-check`, `/entitlement-matrix` | Inherited local template diagnostics, unavailable on deployed stages |

Under those surfaces sit the parts a product repo is actually judged on: the OIDC
relying-party flow (PKCE, single-use state, back-channel logout), the entitlement
resolver with its cache-invalidation discipline, the HMAC-verified provisioning
webhook with idempotency and sequence ordering, the usage buffer/flush pipeline,
a least-privilege database with column-level write locks, and a tag-to-production
deploy chain with a required-reviewer gate.

Authority for the design lives in the platform repo, not here:

- Governance (WHAT): `140-repo-governance-standard.md`
- Product-repo design: `product_240_repo-template.md`
- Self-rectify runbook (HOW + per-step machine checks): `20-self-rectify-runbook.md`
- Docs numbering: `070-docs-taxonomy.md`

This repo carries thin indices under `docs/10-standards/` that point at those org
standards rather than copying their text.

---

## Running the retained legacy Web application locally

```bash
pnpm install
cp .env.example .env       # then fill in what you need
pnpm dev                   # http://localhost:4000
```

A `NODE_AUTH_TOKEN` with read access to GitHub Packages must be set so
`pnpm install` can resolve the `@vxture` scope (see root `.npmrc`).

With an empty `.env` everything still runs: entitlement and chat fall back to
offline mock resolvers, and chat resolves against a local dev workspace instead
of requiring sign-in, so the whole UI is explorable with no credentials. Set
`MOCK_TIER=pro` (or any tier) to see the entitlement gating actually bite.

Those affordances are **local-dev and CI only**. Both are keyed on
`DEPLOY_STAGE`, which the image always sets: on `production` or `beta` the mock
resolvers refuse to start and chat requires a real session, so a deployed stack
can never silently serve mock entitlements or resolve a workspace nobody owns.
`.env.example` documents every variable, which ones a real Atlas or Runos call
needs, and where each secret is procured.

Gates, the same ones CI runs:

```bash
pnpm type-check:all
pnpm test
pnpm lint:docs-numbering
pnpm lint:data-design
```

---

## Creating a new product from bidproposal

```bash
git clone https://github.com/vxture/vx-agent-jadera.git vxture-<code>
cd vxture-<code>
node scripts/init/rename-product.mjs <code>        # --dry-run to preview
```

The rename script rewrites the whole name cascade - OIDC clients, compose project
and containers, image name, database and service role, workspace package scope,
secret names, the public vhost - in file contents *and* in file and directory
names, then reports what a human still has to do. It is pure Node with zero
dependencies. See `docs/40-implementation/20-creating-a-product-from-bidproposal.md`
for the full procedure, and the two checklists in `docs/50-deployment/`:

1. Platform-side registration (owner / platform-line actions)
2. GitHub bootstrap (create public repo, enable secret scanning + push
   protection, first-push main, run CI once, apply the ruleset - in that order)

---

## Working agreement

See [CLAUDE.md](CLAUDE.md) for the full repository working agreement: branch
model, tag-triggered release flow, the five required CI checks, secret hygiene,
SCA policy, docs taxonomy, and the rigid-zone / exemplar-zone boundary that says
which parts of bidproposal a copy is expected to replace.
