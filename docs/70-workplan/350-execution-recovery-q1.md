# Q1 - Execution state and recovery closure

Registered before implementation on 2026-12-01 after owner approval of Q1.
Baseline: v0.3.29, commit772e5d92e96b7a0ba74f636d651ee9c2d1c04b32.
The owner authorizes restoring the original checkout path from that baseline;
the existing primary checkout and all its modifications remain intact.

## Scope and state contract

| Existing state | Authorized action | Required result |
| --- | --- | --- |
| No child goal | Start whole production | Create and drive the owned child |
| Running/queued child | Read or navigate | Observe only; never submit again |
| Paused child | Explicit continue | Continue the original child |
| Failed unfinished batch | Explicit retry | Retry only the unfinished step |
| Cancelled child | Start/continue whole production | Expose explicit restart; never claim active work |
| Cancelled child | Explicit restart analysis | Create a linked goal; retain old state and reuse exactly bound verified results |
| Completed child | Continue whole production | Advance to the next valid phase |
| Changed response scope | Authorized restart/continue | Activate the current scope and invalidate affected conclusions |

Cancellation remains a terminal historical fact. A linked restart must first
ensure that previous paid work has settled. Completed task/result bytes and
original file hashes remain immutable. A cancelled job may be continued through
a product-owned residual job which carries only independently verified completed
steps. Runtime job and task records are never rewritten to manufacture success.
Unverified outputs stay historical; an existing recoverable review checkpoint
continues through the bounded verification-only path. Unknown upstream outcomes
must not be silently resent. Repeated commands and interrupted responses reuse
the same durable intent and cannot dispatch a second replacement job.

Scope activation preserves matching original reading and scope-neutral extraction.
Scope-dependent source verification, decisions and relationship plans are checked
against the current basis; old all-lot conclusions never become current first-lot
evidence merely because a saved step exists.

## Shared status and recovery actions

The existing server remains the scheduler. Whole-production progress uses the
same aggregated phase counts as the phase view, including every relationship page.
Navigation, content and Xiaoyu distinguish cancelled, failed, waiting, queued and
active work. Eligible source doubts are waiting for automatic review, not live
model work. An inactive goal explains its blocker and offers the valid action.
Public errors use Chinese business explanations and retain correlation separately.

## Regression evidence and acceptance

1. Add failing regressions for a cancelled child followed by whole-production
   start, pause and continue; verify explicit restart and no control deadlock.
2. Verify linked restart, original/result preservation, unchanged input reuse,
   owner/entitlement checks, unsettled-call refusal and command replay/restart.
3. Verify residual cancelled-job recovery preserves completed task/result hashes
   and schedules each unfinished step only once through existing runtime APIs.
4. Change all-lot configuration to first-lot/common through the existing adapter;
   verify the new execution uses the current basis without replaying extraction.
5. Test multi-page progress and inactive automatic queues through shared projections;
   keep failed reads distinct from zero results.
6. Run focused regressions, complete suites, types and applicable governance/build
   checks. Record exact commands/results and limitations in this batch document.

Every fixed regression must fail on the baseline and pass on the repair. Q1 is
software acceptance, not proof of actual model quality or real-project completion.
Q2-Q4 cover protocol expansion, performance, whole-browser and live-file delivery.

## Publication boundary

The owner approved implementation and testing. Present a reviewable change for
Q1 acceptance. No production mutation, merge, tag, deployment or restart is part
of this batch. Preserve the existing five required checks and publication gate.

## Implementation and verification record

The first baseline regression run had 6 cases: 2 passed and 4 failed as expected.
The failures exposed running-with-cancelled-child, missing explicit restart,
missing whole-plan counts and a missing pending-automation distinction.

Implemented an explicit `restart-analysis` parent command and linked tender
`restart`. A cancelled snapshot is retained byte-for-byte in a protected history
document. The restart identity is saved before dispatch. The parent exposes that
same recovery request after an interrupted response or reopened session. Normal
continue never changes a cancelled child to running. A recovery interrupted by
pause resumes the accepted residual job/context, not a second generation.

Residual jobs use only public runtime APIs. Completed steps must match terminal
task identity, exact request correlation, confirmed context, passed verification,
source revisions, contract hash and retained result content. Old runtime records
remain untouched. Missing accepted job records, uncertain dispatch, active old
calls, changed sources and unverified results block recovery. Logical progress
joins retained results with unfinished steps without listing residual duplicates.

The regression harness uses isolated storage and the real runtime/Harness, with
synthetic reader/model/layout ports. It verifies current first-lot scope, retained
reading/extraction identities and result bytes, interrupted creation, host reopen,
pause during recovery, duplicate commands, exact-context continuation, wrong
owner/free entitlement/stale revision, changed inputs/unverified output, late old
ticks and aggregate relationship counts. A separate case lets the existing server
scheduler finish after restart with read-only polling: no direct task/job ticks
or browser scheduler are used in that case.

Local commands (repository root unless stated otherwise):

- `node --import tsx --test --test-concurrency=1` with the four Q1 recovery,
  queue, progress and session test files, from `portals/app`: 39 cases passed.
- `pnpm --filter @bidproposal/app test`: complete suite passed: 505 app,
  175 shared-model and 7 desktop cases (687 total), zero failures/skips.
- `pnpm exec tsc --noEmit` from `portals/app`: passed.
- `git diff --check` and all six Node governance guardrails: passed.
- Staged-change gitleaks scan and the installed pre-commit hook: passed.
- `pnpm --filter @bidproposal/app build`: compilation/type validation passed;
  standalone packaging failed with Windows symlink `EPERM`. Linux CI build is
  required before publication; this is not a successful local production build.

A complete-suite run caught a recovery/stop settling race that the first focused
run did not exercise. The fix distinguishes an approved, unpaid context checkpoint
from an uncertain model call. The regression now explicitly pauses that checkpoint,
reopens the host and asserts reuse of the exact task ID. Legitimate settling
conflicts are retried with the same command ID only after they settle.
The scheduler-only test driver now uses the same project mutation lock as the
HTTP adapter when obtaining a revision and sending its initial control commands;
the earlier unlocked helper could race the deliberately accelerated scheduler.

Review is held in draft PR85:
https://github.com/vxture/vx-agent-jadera/pull/85 . Remote Linux build,
all five check contexts and real Writer checks must finish on the final head.

These are software-control checks, not live-model or document-quality acceptance.
The real Qinling project, source PDF, template, checkpoints and production services
were not changed. No merge, release tag, deployment or production restart occurred.
