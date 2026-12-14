# Q2 - AI and source-evidence reliability

Owner approved Q2 on 2026-12-01. Registered before implementation. Agreed scope:
Atlas protocol regressions, historical-state replay, independent verification
and a large-document performance baseline. Q3 covers browser/file acceptance;
Q4 covers approved publication and live recovery.

## Baseline and boundaries

Use the explicit checkout
`C:\Users\stonesomker\.codex\worktrees\bid-shared-runtime\vxture-ruyin`.
Branch `codex/q2-ai-evidence-reliability` starts at origin/main v0.3.29 (772e5d9).
Q1 remains independently reviewable in draft PR85; Q2 does not merge or publish it.
After Q2 passes independently, validate Q1+Q2 in this same checkout on a temporary
integration branch, then return to Q2. No new checkout, subagents, platform/kernel
changes or live project mutations.

## Work packages and acceptance

| Package | Delivery | Acceptance |
| --- | --- | --- |
| Q2.1 Atlas protocol | Local HTTP failure matrix and deterministic stream clock | Sustained text/reasoning survives former total limits; empty/heartbeat data cannot reset inactivity; malformed/truncated output cannot be adopted; unknown outcomes never silently replay; authorization/quota denial retains safe correlation |
| Q2.2 Evidence and independent review | Annotated source fixtures and source-backed scope decisions | Exact immutable citations; scope cites a preceding lot heading or explicit common rule; quotation repair cannot exclude a lot; material uncertainties/conflicts remain human; negative/malformed independent verdicts never become acceptance |
| Q2.3 Historical replay | Sanitized deterministic source/issue snapshots | Preserve hashes, issue identities, human decisions and historical results across reopen; stale policy/source/scope cannot apply; generation/review/acceptance checked separately |
| Q2.4 Performance baseline | Reproducible 89-page/634-candidate scale fixture and machine-readable report | Measure planning time, batch/page counts and exact input bytes; record real transport retries/first-data/total latency where exercised; preserve all group pairs; no synthetic claims about actual model cost/speed |

The source corpus has structural continuation, first-lot/other-lot/common clauses,
numeric uncertainty, missing images, genuine contradictions and bidder decisions.
Expected dispositions and citations are explicitly annotated, not model-generated.
Fixtures reproduce observed historical failure shapes; they are synthetic and
sanitized, not claimed copies of the live tender or production database.

## Implementation rules

Add failing behavioral regressions before repair. Extend only the verified Atlas
event contract, never guess another protocol. Private reasoning stays out of UI,
logs and evidence; counters are permitted. Production streams stop on actual
inactivity, never total elapsed runtime. Distinguish explicit upstream failure
from an unknown outcome.

Automatic scope resolution requires a separately identified source basis and the
disputed clause. Validate both against original units and their order. Independent
typed verification must still check semantic support. Version changed review
policy so old ambiguous output cannot silently become a current acceptance.
Retain all historical documents. Measure the existing all-group-pairs algorithm;
do not add lexical filtering that discards potential conflicts or a new scheduler.

## Delivery and publication hold

Deliver failing/passing evidence, annotated inputs/expectations, state/hash/call
comparisons, benchmark report and unresolved limits. Run focused/full suites,
types, governance and credential checks. Final PR checks include Linux standalone
and actual Writer DOCX/PDF validation. Record Q1+Q2 integration separately.
Create a draft PR for owner acceptance. No merge, tag, deployment, production
restart, source replacement, live model run or live checkpoint decision in Q2.

## Initial failing evidence and repair

Protocol baseline: 13 cases, 9 pass/4 fail. Missing error correlation for three
explicit refusal classes and unclassified malformed UTF-8 were reproduced.
A deterministic clock also proves six minutes of reasoning-only arrivals do
not trigger a total deadline; heartbeat/empty output still times out separately.

Source baseline: 17 cases, 14 pass/3 fail. Quotation-only lot exclusion, an absent
or later scope heading and an untranscribed image could incorrectly be waived.
The v2 plan/validation rules now refuse these cases. Hand-annotated replay has
four resolved source/structure items and five retained human items: two genuine
conflicts, missing image, critical quantity and a bidder choice. Reopen reloads
serialized decisions/issues and preserves original hashes and cancelled history.

A separate failing scale regression used 634 interleaved historical candidates:
repeated page context exceeded the saved-plan budget. Ordering a copy of candidates
by original segment position yields a bounded plan without dropping any ID or
editing candidate/source content. Existing persisted plan order is unchanged.

Actual local HTTP with the existing resolver, gateway, encrypted stores and
controller tests positive/negative/prose/malformed-verdict/partial-socket-loss/
quota outcomes. Only a separate valid positive typed verdict permits adoption.
Malformed verdicts are not truthy booleans. Unknown interrupted generations stay
blocked; reopening neither replays generation nor changes retained results.
Old-policy plans are refused before paid work. HTTP metrics contain safe counts,
timings and bytes, never private reasoning or credentials.

## Measured planning baseline

Synthetic fixture only: 89 original-unit pages, 249200 text bytes, 634 candidates.
It is not the live PDF or its exact candidate content. Baseline measurements:

| Work | Planned generation batches | Input bytes using benchmark composer |
| --- | --- | --- |
| Extraction | 12 | 278003 |
| Source verification | 16 | 757541 |
| Relationships, all634 | 190 (19 groups, 10 job pages) | 8393145 |
| Relationships, annotated first-lot/common262 | 36 (8 groups, 2 job pages) | 1462768 |

These are request-volume measurements using the actual composer with benchmark
instructions; production objectives, identity and independent-review messages
differ. They are not actual inference/usage/cost or latency estimates. A local
sample took about0.65seconds to plan; wall time is reported, not used as a fragile
machine-speed gate. Every possible group pair and all634/262 annotated items are
retained. Context/job/plan budgets and unique-ID coverage are deterministic gates.
Independent review and failure recovery add real calls and cannot be inferred
from this table. Real-model first-token time/total time/cost remain unmeasured.

Run `node --import tsx test-support/q2-ai-baseline.ts --write-report` from
`portals/app` to regenerate the JSON report in ignored `test-results/q2`.
Local HTTP tests add their actual first-data/elapsed/request-byte observations
there. The existing CI test job retains these as `ai-reliability-baseline`.

## Local verification checkpoint

Independent Q2 complete suite passed: 508 application,183 model and7 desktop
tests (698 total), zero failures/skips. Focused protocol/HTTP/performance tests:
43 passed. Source annotation/disposition tests:23 passed. Application TypeScript,
model syntax checks, diff whitespace and docs/data/placeholder/port/ruleset/SCA
guards passed. Staged credential checks and final-head Linux/Writer checks are
required before review completion. Q1+Q2 integration evidence follows separately.

Existing historical completed v1 decisions remain historical and are not bulk
rewritten by this release. The v2 rule applies to newly generated plans and blocks
pending v1 review adoption. This is a conservative evidence guard plus independent
semantic review, not proof that a live model will interpret every clause correctly.

## Combined verification and review delivery

Q1+Q2 local integration at59d789f combined Q1 fa020b4 and Q2 ee3d92d in this
same checkout. Only documentation conflicts required joining; business code
merged without conflicts. Full518app/184model/7desktop tests (709 total) and
TypeScript passed, zero failures/skips. The cases include cancelled-goal recovery,
accepted residual creation interrupted before response, pause/reopen, exact task
reuse, server-only scheduling, new scope evidence and independent refusal paths.
The temporary integration branch was not pushed; the checkout returned to Q2.
This is compatibility evidence, not a merge of either PR into main.

Draft PR86: https://github.com/vxture/vx-agent-jadera/pull/86 .
Code head ee3d92dd0c1c5c19110223bf25432102c3b9e47b passed all five check contexts,
Sonar, Linux standalone/API smoke, independent desktop artifact, real read-only
source conversion and real Writer DOCX/PDF generation/download checks in run:
https://github.com/vxture/vx-agent-jadera/actions/runs/46656561518 .
Both ai-reliability-baseline and production-writer-acceptance artifacts were
retained. Final documentation-only head must also receive its own checks.

Git HTTPS push repeatedly reset while the authenticated GitHub API worked.
The API transfer verified every blob and the exact complete tree; its canonical
commit was reconstructed and hash-verified locally. Original local b6213d7 is
retained in refs/codex/q2-original-local. No credentials/configuration changed.

Q2 implementation and isolated software acceptance are complete, held for owner
acceptance. Q1 remains separately held in PR85. No merge to main, tag, release,
deployment, production restart, live inference or Qinling project mutation.
