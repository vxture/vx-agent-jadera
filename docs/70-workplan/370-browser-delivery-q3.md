# Q3 - Full application browser and delivery acceptance

Owner approved Q3 on2026-12-01. Registered before implementation. Scope:
full application interaction, six-stage production, navigation/reopen/restart,
and actual DOCX/PDF delivery. Q4 alone covers publication and live recovery.

## Baseline and boundaries

Use only the existing explicit checkout at
`C:\Users\stonesomker\.codex\worktrees\bid-shared-runtime\vxture-ruyin`.
Branch codex/q3-browser-delivery starts at origin/main772e5d9 and incorporates
the held Q1/Q2 heads for integrated acceptance. Draft PR85 and PR86 remain
unmerged. Local dependency merges are not publication. No new worktree, agents,
platform/kernel edits or live Qinling project changes.

## Acceptance matrix

| Area | Required evidence |
| --- | --- |
| Full application | Actual Next15 App Router/React/DS pages and product HTTP adapters, persistent storage and existing background scheduler; no reconstructed SSR-only page or browser-driven task ticks |
| Identity | Local synthetic OIDC issuer with signed JWT/JWKS, actual product PKCE/state/nonce/session handling and platform access checks; no shipped test auth switch |
| Controls | Double click, two tabs, lost response, refresh, stage navigation, leaving/closing page, host restart, paused/cancelled/failed continuation; no duplicate goal/paid work; retained task/result hashes |
| Shared UI state | Whole-flow/stage/navigation/Xiaoyu share real state, counts and recovery action; failed reads keep prior data with stale explanation; assistant visibility survives navigation |
| Six stages | Page action starts the existing server-owned goal; source review, requirements, planning, writing, independent review and output reach a real end state or explicit unresolved decision |
| Files | Browser download both formats; first-lot/common scope, exact project/document title, selected template, chapter coverage, TOC, header/footer/page fields; immutable original hashes and isolation from another project |
| Layout | Desktop/narrow UI and representative actual PDF pages inspected; readable CJK, no missing chapters, corrupted downloads or obvious overlap |

Identity/platform/model services are synthetic isolated test ports, with their
traffic and call counts explicitly identified. The full application authentication
and runtime are real. A local in-memory RESP fixture may replace Redis only on
Windows without Redis; Linux CI uses a real isolated Redis service. Local layout
may be synthetic when Linux Writer is unavailable; only actual Linux-generated
DOCX/PDF is accepted as document-engine evidence. No production identity bypass.

Implementation refinement: start the unmodified Next application with its normal
host composition, encrypted stores, actual reader and actual Linux Writer. No
runtime/cache injection or production test hook is needed. Windows verifies the
explicit output-engine failure instead of inventing a synthetic document. Bind all local
services to loopback. Fixture code refuses deployed stages and remote upstreams.
Existing security checks remain enabled. Auth tokens stay server-side; reports
contain only safe correlation/counts and synthetic identifiers.

## Delivery gates

Add reproducible failing interaction regressions before repair. Browser automation
and manual visual inspection complement state/HTTP checks. Run affected/full tests,
types/static/credential gates, Linux standalone/real Writer checks, browser CI and
Q1+Q2 compatibility. Retain traces, safe execution report, screenshots and document
artifacts. Draft PR for consolidated acceptance; no merge to main, tag, deployment,
production restart or real-project checkpoint decision is included.

## Implementation and repeatable commands

`pnpm --filter @bidproposal/app test:browser` starts the real Next application
on a reserved loopback port and an ephemeral encrypted data directory. No route
handler or browser poll is replaced with an internal workflow tick. The local
OIDC fixture validates PKCE, one-use codes, redirect and signed bearer audiences;
the actual product callback verifies state, nonce, JWT and opaque RP sessions.
Platform/member/gauge and published Atlas SSE requests traverse real HTTP.
Fixture model output and verification verdicts are deterministic software data,
not evidence of an independent model's business accuracy. Safe metrics retain
input hashes, task correlations and call counts, not source text or credentials.

Windows can set `Q3_BROWSER_CHANNEL=msedge` to use its existing browser and
`Q3_READER_PYTHON` to an installed reader Python. No Linux Writer is invented:
the local flow must reach output and report its unavailable engine. The separate
`browser-delivery` CI job uses pinned Playwright Chromium, real isolated Redis,
the hash-locked source reader and actual LibreOffice Writer. It creates a
synthetic immutable DOCX template, downloads both real formats through the page,
checks original/template hashes, template header, TOC/PAGE, CJK, text coverage and
second-project isolation, and renders delivered PDF pages for inspection.

Four serial scenarios cover competing browser starts and a lost POST response;
stale GET retention, six routes, assistant visibility and paused process restart;
page-close/background completion and delivery; and process loss during streaming
with no silent paid replay followed by explicit recovery. Next CLI plus its
server worker are killed together, so restart evidence cannot come from an
orphaned old server. Traces/screenshots and execution reports are retained as
`browser-delivery-acceptance`.

Failures found before repair: the resume control advertised an action rejected
by stopped analysis; whole-production read errors did not notify subscribers;
generation-specific error checks changed typed404/409 into503 after development
reload; and width observation never attached after asynchronous login gating,
leaving narrow navigation/assistant in desktop mode. Repairs reuse existing
recovery descriptors, DS panels and product transports. They add no alternate
renderer, auth bypass, platform/kernel change or deployment.

## Verification record

Local full regression:520 application +184 model +7 desktop =711 passing tests,
zero failures/skips. All workspace type checks and docs/placeholder/data/port/
ruleset/SCA guardrails pass. Initial three browser scenarios passed before the
additional process-loss/narrow/template assertions; final four-scenario and
Linux production-build/real-file evidence remain pending at this checkpoint.
No live model or Qinling project has been exercised.

The fourth real-browser scenario reproduced silent model replay after process
loss. Product startup now stops interrupted executing/verifying/suspended tasks
before generic runtime recovery, including old/missing diagnostics; explicit
retry alone resumes the saved goal. The focused process-loss browser regression
passes after repair. Original correlations remain available, with a distinct
Chinese automatic-stop reason. Created/selecting/finalizing safe recovery and
completed history retain their existing handling.

Initial remote build/five required checks passed. Browser setup revealed that
ubuntu-latest had moved to26.04, unsupported by pinned Playwright1.58.2; the
browser job now pins supported Ubuntu24.04. Sonar also identified overlapping
scope-evidence regex scans in the combined Q2 baseline. Linear ordered scans and
an adversarial100k-character regression replace them without widening scope or
crossing source lines. Fresh final-head checks remain required.
Final local four-scenario browser run passes on37dea932 (4.6minutes), including
both actual process restarts and no silent model replay. The remaining Sonar
security finding was a relative Windows taskkill invocation in test support;
its fixed system executable path replaces PATH lookup. The template fixture
now explicitly requests project/document placeholder substitution in its header.

Linux integrated acceptance at60b62ad is fully green, including the five required
checks, Sonar, production standalone/API smoke, desktop artifact, original DOCX
conversion, existing real Writer suite and the new production-build browser
suite. Run46673921794 retains `browser-delivery-acceptance` (four tests,103.5s,
real Redis/reader/Writer) and `production-writer-acceptance`. Actual browser
downloads are26,315-byte DOCX and75,796-byte PDF. Independent checks confirm
template/original hashes, fixed template substitution, chapter coverage, TOC,
PAGE, CJK and project isolation. All five rendered PDF pages were visually
inspected: cover, updated table of contents and three body pages; no clipping,
overlap or missing glyphs. This is synthetic software/format evidence, not live
model quality or a completed real Qinling tender.

Draft PR87: https://github.com/vxture/vx-agent-jadera/pull/87 . All runtime
repairs were included in that green head. Follow-up assertions require stage
content and PDF text-layer painting before screenshots; the PR's exact-head
check run is the final authority for those test refinements. Local full baseline
is520/184/7; after the scope-scan regression the model suite is185/185 and all
30 affected application tests and workspace types pass. Q1/Q2 remain held.
No merge, release tag, deployed service restart or live-project mutation.
