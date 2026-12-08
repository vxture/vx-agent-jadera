# Jadera independent cloud foundation (R1)

Private, isolated Node >=22 / TypeScript candidate. Pinned pg and official OSS SDK.
It is not the deployed application and does not execute business jobs.

Run inside this directory, using pnpm10.30.3:

```powershell
pnpm root --workspace-root
pnpm install --frozen-lockfile
pnpm verify
pnpm check
```

The workspace-root result must be agent-server/node_modules. The check command
intentionally exits 1 with live=true, ready=false and five unconfigured ports.
That is a readiness refusal, not a failed build or a usable business service.

`pnpm start` starts an idle candidate. SIGINT/SIGTERM stop it; there is no HTTP
listener, production port, scheduler, environment-driven provider connection or
automatic fallback. The interval in main only keeps this idle process alive.

The default identity/persistence/object/capability/document ports all refuse.
Identity fixtures exist only in test/. A future trusted identity adapter must
verify signatures, scope binding and current authorization before issuing a
grant. WeakSet scope provenance and local expiry/action checks do not replace
the future platform integration or revocation checks.

The build checks installed dependency closure and compiled imports. Tests copy
the compiled artifact outside the checkout, without node_modules, and block
network/writes while exercising startup/readiness/shutdown. Static artifact
checks are regression guards, not an OS execution sandbox.

The nested workspace is temporary development isolation. The legacy root graph,
Web application, desktop and deployment remain unchanged. No Docker image or
Linux runtime validation is claimed by this local candidate.

R1.2 data foundation is explicitly constructed through
`createPostgresPersistence`; main still wires only unavailable ports and never
applies DDL or automatically reads a production connection. Domain SQL is
`deploy/database/ddl/incr/0004_jadera_data_foundation.sql` in the repository.
The physical manifest is an individually reviewed raw-pg table/column/permission
contract; developer regeneration uses `scripts/generate-data-ddl.py --check`.

Mandatory real database acceptance:

```powershell
$env:R12_PG_BIN = 'absolute path to dedicated PostgreSQL16 bin'
pnpm verify:database
```

The harness creates and removes only its own local instance/database paths.
Alternatively use an explicitly owned disposable PG16 instance with
R12_TEST_ADMIN_URL (loopback, explicit port/credentials, r12_admin user and a
jadera_r12_test_* control database) and R12_TEST_INSTANCE_OWNED=true. These are
test-only variables; no fallback to DATABASE_URL exists. Missing configuration
fails. Do not point this at a shared or production instance: test roles are
instance-level objects. Generated passwords, data and logs stay out of Git.

R1.3 adds createFileService and createOssStore, explicit backend composition,
64MiB bounded proxy upload, full length/SHA256 verification, atomic PG
confirmation, private original download and sealed/reentrant orphan cleanup.
No route, scheduler or production configuration is automatically installed.
0005 appends immutable upload metadata and a scoped upload receipt FK; 0004 and
the R1.2 physical manifest remain historical baselines. Current catalog is the
separate r13 physical manifest. The test:database script runs data + file suites
sequentially to avoid unnecessary concurrent PG instances.

Real OSS validation is explicit and fail-closed:
`node scripts/verify-oss-live.mjs --config-stdin`. A trusted launcher supplies
the configured private bucket, region and credentials over stdin; do not paste
credentials in chat or commit them. The script creates a random r13-acceptance
prefix, uses local synthetic PG/Scope, checks real bytes/unsigned access and
cleans only its own objects. No ambient cloud or production DB fallback.
Missing cloud reachability is an unverified gate, never a successful skip.

Current local evidence: 59 unit tests, 30 data and 24 file acceptance groups.
R2.1 appends0006 and an independent final model:50 tables,739 columns,148 scoped
FKs,177 checks. R1 manifests remain historical. Executionv2 lives in src/execution,
with typed commands,DAG,leases/fence,checkpoints,recovery,outbox and safe projections.
pnpm test:execution runs30 groups against real isolatedPG and independent provider/
controller/Worker processes. verify:database runs all three suites sequentially.
No default scheduler or production provider is installed. The test provider uses
private IPC and a separate disk ledger, not realAI. A trusted production composition
must supply identity renewal,provider and FileService artifact storage explicitly.
Delivery and limits: [R2.1](../docs/40-implementation/140-cloud-execution-r21.md).
R1.2 implementation and limitations:
[110-cloud-data-r12.md](../docs/40-implementation/110-cloud-data-r12.md).

Implementation and evidence:
[90-cloud-skeleton-r11.md](../docs/40-implementation/90-cloud-skeleton-r11.md).
