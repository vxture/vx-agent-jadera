# R1.1 - local technical walkthrough acceptance

Date: 2026-12-06 (Asia/Shanghai).
Authorization: owner requests continuation of R1.1; technical review and
necessary bounded corrections follow the approved [410 scope](../70-workplan/410-cloud-skeleton-r11-plan.md).
Implementation reviewed: `d867b72e417723b86df6e712fe0de6949a2c164d`.
Review branch: `codex/jadera-r11-walkthrough`, from design commit `e56257e`.
Outcome: local technical walkthrough PASSED after the correction below.
Owner confirmation, R1.2+ implementation and publication remain separate gates.

## 1. Result and evidence

The independent candidate satisfies R1.1's local exit conditions: isolated
frozen pnpm installation, strict compilation, no runtime npm dependency,
trusted process-local Scope, explicit unavailable ports, honest readiness,
and standalone child startup/shutdown. It does not implement a business worker.

- [Current machine evidence](assets/r11-cloud-skeleton-acceptance-2026-12-06.json).
- [Readable implementation and acceptance](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/skeleton-r11.html).
- [Original implementation record](90-cloud-skeleton-r11.md) and its original
  2026-12-02 evidence remain historical records, including the 48-test result.

## 2. Finding and correction

R11-01: public error formatting trusted mutable JavaScript instance metadata.
Although TypeScript marked fields readonly, an adapter could mutate code, port
or retryable. A direct pre-fix reproduction confirmed arbitrary port output,
retryable=true despite the fixed definition, and a formatting exception for an
unknown code. Non-string request IDs were also accepted through regex coercion.

Only `agent-server/src/errors.ts` and its boundary tests changed. Formatting
now reads data descriptors, accepts only own known catalog codes and known
port names, derives message/retryability from fixed definitions, and rejects
non-string request correlation without coercion. Unknown codes produce the
existing INTERNAL_ERROR envelope. No wire field, error code or public success
behavior was added. This handles malformed ordinary adapter errors; it is not
an execution sandbox for hostile JavaScript or arbitrary proxies.

Three regression tests cover mutated metadata, unknown/prototype/accessor
fields, and request-ID coercion/echo. Existing valid codes/ports still pass.

## 3. Executed walkthrough

| Check | Observation | Limit |
| --- | --- | --- |
| Source review | All six source modules, build/closure scripts and all test fixtures reviewed | No real provider implementation exists in this batch |
| Workspace resolution | agent-server/node_modules; one candidate project | Parent root is not installed or rebuilt |
| Frozen offline install | Passed with the unchanged generated lock | No new package/version or credential configuration |
| Strict type/build | Passed; 6 JS plus 6 declarations | Windows Node24.20.0, Node22 type declarations |
| Resolved closure | Zero runtime dependencies; three public build/type packages | Old root graph is still historical production code |
| Full candidate tests | 51 passed, 0 failed/cancelled/skipped | Synthetic identity and unavailable providers |
| Identity boundaries | Personal tenant, missing tenant despite org, cross-tenant/workspace/product, expiry, actor/mode, copied Scope and request mutation tested | No real JWT/revocation/RLS claim |
| Unavailable services | Refuse without transaction callback, byte consumption or fabricated result | SQL/OSS/Atlas/Runos/Office not contacted |
| Standalone artifact | Copied outside checkout, no node_modules; readiness exit1 and both shutdown handlers pass under egress/write interception | Windows signal events use the documented test-only parent IPC harness |
| Legacy compatibility | All changes since accepted R1.0 stay under agent-server/ and docs/ | No root scripts/lock, existing Web/API, desktop, CI or deploy switch |

Dependency versions remain TypeScript5.9.3, @types/node22.19.1 and
undici-types6.21.0. Candidate lock SHA-256 remains
`ab1777496788ba81057da53549374196948fbef93cc32affe2d4295e154678d3`.
No dependency advisory refresh was performed for this source-only correction;
the original advisory observation remains dated and does not replace org CI.

## 4. Acceptance boundary and next step

R1.1 is technically ready for owner confirmation within the local candidate
scope. This is not production readiness, user acceptance, a Node22/Linux/image
run, or the new AI execution design's implementation. Five services remain
unconfigured; scheduler is disabled and no listener is started.

No production operation, paid inference, business data change, push, merge, tag
or publication was performed. The original architecture inventory and desktop
archives are preserved. The next proposed sub-batch remains R1.2: review the
physical PostgreSQL model, tenant/workspace/product constraints and isolated
test scope before implementing it. R1.2 has not started.
