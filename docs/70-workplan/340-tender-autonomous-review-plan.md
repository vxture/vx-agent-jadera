# A1-A3 - Evidence-based autonomous tender review

Registered 2026-12-01 before implementation. Owner approves implementation of
A1 -> A2 -> A3, followed by consolidated acceptance and a separate publication
approval. No production deployment, restart, source replacement or live task
approval is authorized by this batch. Work stays in the existing Bid checkout.

## Accepted business scope

The owner explicitly selects the first lot and common requirements. The live
version still says all lots; this batch records the decision but does not silently
change production configuration. Source originals remain immutable. A scope
change invalidates affected conclusions through existing input bindings while
retaining reading, extraction and historical results.

## A1 - Execution and verification recovery

- Give independent reviewers a dedicated system instruction. Generation goals,
  constraints, evidence and output are review data, never competing output
  instructions. Require the existing typed report_verdict tool; prose is not a
  pass, and private reasoning is never forwarded as evidence or displayed.
- Permit bounded verification-only recovery for malformed reviewer output.
  Preserve the generated deliverable, prior completed steps and all evidence.
  Bind recovery to the exact task, checkpoint, result, job step and context;
  refuse stale, cancelled, archived or unrelated work. Persist attempts so a
  restart cannot create an unlimited paid retry loop.
- A negative verdict remains negative. Exhausted/ambiguous provider failures
  remain explicit; never approve all pending work or regenerate paid content.

Acceptance: reproduce content-instead-of-verdict; recover with a real Harness
and structured independent review, preserving completed output bytes. Test
negative verdicts, prose/invalid tools, attempt exhaustion, stale binding,
restart and concurrent continuation. No fixed total timeout is reintroduced.

## A2 - Evidence-based automatic second review

- Re-read bounded neighboring source segments and table/page context for
  structural, quotation and lot-scope doubts. Reuse existing source evidence
  checks, assistant decision history and immutable source hashes.
- Automatically resolve only conclusions supported by exact source quotations
  and typed review results. Keep citations, explanation, actor and prior state.
- Missing images/text, unverifiable material numbers, genuine contradictions,
  missing company evidence and bidder choices remain human decisions.
- Process stored unresolved issues as well as future issues. Keep existing
  extraction/source jobs and historical results. Never hide an unresolved issue
  merely to reduce a displayed count.

Acceptance: page continuation, split tables, supported lot exclusion/common
clauses, mismatched quotes, missing image/numbers, conflicting requirements,
legacy requests, restart and changed scope/source/context. Human items cannot
be passed by an ungrounded model assertion.

## A3 - A small, traceable human decision queue

- Separate automatic work, completed reviews and actual human decisions.
- Group related human items by source and cause with all member IDs retained;
  group presentation is not a bulk approval command.
- Show real processed/remaining counts, activity and reasons using existing DS
  components. Do not equate system format repair with a business decision.

Acceptance: long legacy queue, traceable groups, mixed automatic/manual states,
empty/loading/error states, keyboard and responsive layouts, no underlined
navigation/actions and no raw provider reasoning.

## Delivery gates

Run focused behavioral regression tests, full suites/types/build/static checks,
five required CI checks, Sonar and existing actual Writer DOCX/PDF acceptance.
Open a reviewable PR with exact evidence. Report synthetic software acceptance
separately from actual project business completion. Keep release held for owner
acceptance and publication approval; do not mutate the current live checkpoint.

| Batch | State |
| --- | --- |
| A1 | Implemented; isolated Harness/HTTP regressions pass |
| A2 | Implemented; grounded review and refusal/restart/pause tests pass |
| A3 | Implemented; long-queue grouping and actual activity tests pass |
| Consolidated acceptance | Full gates and owner UI acceptance pending |
| Publication | Held for separate approval |

## Local implementation evidence

Final local application suite:495 tests pass. Shared model suite:174 pass; desktop
adapter suite:7 pass. Workspace types and docs/data/placeholder/port/ruleset/SCA
consistency guards pass. Latest affected review/queue/progress cases also pass.
The application compiles and generates its static pages locally, but Windows
denies standalone-output symlink creation (EPERM). Do not call that a successful
standalone build; exact Linux CI must verify packaging and actual Writer output.

Reviewer system instructions no longer contain the generator output contract.
Only malformed machine-verification checkpoints are eligible for bounded repair;
negative/human results remain unresolved. Durable attempt/input/result bindings
prevent unknown dispatched calls from being replayed after restart. A2 operations
use the existing gateway and goal identity, with separate correlation IDs rather
than invented kernel task instances. Existing contract hashes are unchanged.

Automatic reviews include complete bounded neighboring-page/table segments,
strict issue coverage, source hash/scope/digest validation and exact quotations.
Their result needs a separate typed machine verdict before application. Sources
are read-only. Complete decisions/citations are stored once in protected review
documents; the execution summary remains bounded and the UI loads full evidence
on demand. Assistant decisions preserve their actual reviewer and evidence.

For an existing running relationship plan, source dispositions wait for its
current job page to settle; this avoids changing an in-flight paid input binding.
Reading, extraction and source verification remain intact. Missing context or a
review transport/format failure remains visible rather than being auto-approved.
Actual model quality and the reduction of the real253-item queue are not yet
accepted: production has not been changed by this batch.

Draft PR: https://github.com/vxture/vx-agent-jadera/pull/84 . Initial Linux
build/governance-security checks/Sonar pass; initial recovery fixtures relied
on timer-driven job progression and correctly failed before reaching their
target phase on CI. Explicit job ticks and an isolated controller scheduler now
make those tests deterministic. All11 recovery/source-operation cases pass after
the change; the PR requires fresh exact-head checks and real Writer validation.

Visual inspection used the actual React/DS progress and queue components rendered
with an isolated fixture: wide content plus360px sidebar and a narrow372px content
area. Counts, grouped headings and processed-record summaries fit without overlap.
This is component geometry evidence, not authenticated whole-page interaction
or real-project business acceptance. The temporary server/script were removed.
Groups render forms on first expansion, retain drafts on collapse and reveal
six more items at a time. Review failures offer an explicit bounded source-review
retry without replaying extraction; prior failure records remain. Obsolete doubts
are reopened with history when a current-scope review raises them again.

Final review adds an in-flight host-restart case (12 focused recovery/source
operation tests pass). A closed host must not reopen storage and overwrite a
new host's interrupted-attempt record when its old model reply arrives late.
That guard is implemented for both verification recovery and source operations.
Concurrent continuation does not dispatch another review. A verified other-lot
disposition also marks a previously adopted row excluded, retaining its original
content and evidence so historical fallback cannot return it to writing. The
model suite covers this boundary. Scope changes invalidate resolved scope and
relationship decisions while preserving structural decisions and paid reading/
extraction IDs. Exact final CI/Writer and the
owner's consolidated acceptance remain required before release approval.
