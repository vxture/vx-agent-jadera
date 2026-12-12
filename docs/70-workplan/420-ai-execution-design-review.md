# AI execution refinement - design review and implementation mapping

Date: 2026-12-06 (Asia/Shanghai). Authorization: analyze and improve the design.
Status: design review draft. No implementation, paid execution or publication
authorized by this record. R1.1 subsequently passed local technical walkthrough with 51 tests; owner
confirmation remains pending. See [acceptance](../40-implementation/100-cloud-skeleton-r11-acceptance.md).

Canonical design: [80-cloud-ai-execution.md](../30-design/80-cloud-ai-execution.md).
Readable pages:

- [AI workflow](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/ai-workflow.html).
- [Background recovery](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/task-recovery.html).
- [Skills/tools](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/skills-tools.html).
- [Autonomy/feedback/acceptance](../30-design/assets/jadera-cloud-rebuild-2026-12-02/design/ai-collaboration.html).

## 1. Proposed decisions to review

| ID | Proposed behavior | Review impact |
| --- | --- | --- |
| P01 | One scoped target authorization can cover ordinary drafting work through draft output, within explicit resource/action/cost/time limits. | Define goal authority and re-evaluation; not permanent unrestricted consent. |
| P02 | Predefined product workflow plus versioned bounded task DAG; AI proposes steps/tools, the product validates and executes. | No model-owned state machine or browser scheduler. |
| P03 | Policy-based adoption for ordinary verified requirements/outlines/chapters; actual human decisions separate. | Preserve policy/actor/evidence; do not impersonate user approvals. |
| P04 | Resume verified durable business units; unknown dispatched outcomes reconcile first. | No automatic paid replay, no promise of mid-token resume without provider support. |
| P05 | Pin skill/capability/input versions per plan/attempt; skill distribution is not business execution. | Verify package trust and real provider contract; do not patch integrity to accept unknown packages. |
| P06 | One tool gate validates full schemas, object authority, effect semantics, budget and execution fence. | No first-operation/first-string-field argument shortcuts for business operations. |
| P07 | Main workspace, Xiaoyu, homepage and task panel share one revisioned projection. | Separate executor heartbeat, actual model activity and committed progress; no false zero or spinner. |
| P08 | Formal delivery binds exact manifest/current revisions and explicit authority. | Automatic draft preparation does not grant commercial signing/submission authority. |
| P09 | Owner authorizes requests to Runos for missing skills/tools; use a tracked capability-gap lifecycle. | Classify entitlement vs supply/method gaps, deduplicate issues, specify contracts/fixtures and verify the released capability before resuming. No credential/policy/customer-file authorization is implied. |

## 2. Fits existing approved sequence

| Batch | Design addition, subject to that batch's approval |
| --- | --- |
| R1.2 | Physical records/keys for Run/Step/Attempt/ToolCall, authorization/decision/checkpoint, lease/command/outbox; RLS/FK/role/structure failure tests. |
| R1.3 | Controlled context/artifact storage, immutable versions, byte hashes, upload/bind/orphan recovery. |
| R2.1 | Durable state/dispatch/recovery, local deterministic providers, V01-V07 and V13 fault injection. |
| R2.2 | Real background identity, Atlas stream, skill version/integrity/signature contract, tool gate, verified capability modes and unknown paid outcomes. |
| R3.2/R3.5 | Native Office view/edit/save/convert; actual DOCX/PDF and formal-delivery manifest. |
| R3.3/R3.4 | Stage StepSpecs, context/citation verification, bounded repair and aggregated decisions. |

No new parallel program is created. Do not start R2 while its persistence and
authorization prerequisites are incomplete. This refinement does not change the
owner's one-approved-sub-batch-at-a-time process.

## 3. Concrete unresolved contracts

- Correction after remote verification: the old local Runos source lacks delivery
  digest, but current read main 3f2abff already supplies it under closed #139.
  Do not request that capability again. Actual deployed response still needs
  consumer acceptance. Contract digest, package integrity and signature authenticity
  differ; [Runos #145](https://github.com/vxture-foundation/vxture-runos/issues/145)
  now requests clarification/completion of the signed-artifact consumer trust
  contract, under the owner's explicit supplemental authorization.
- Local product supports sync Runos operations only; reserved async/streaming/
  subscription modes are not implementation promises. A future mode needs
  lifecycle/query/cancel/idempotency and scope evidence.
- OBO renewal/expiry, autonomous service jobs and operator transfer need explicit
  product policy within platform mechanisms. No serialized Scope or cookie in
  durable job records; no expired-OBO fallback to service.
- Office L1 and OSS access gates remain as recorded; no fresh readiness claim.

## 4. Review exit and next action

Review sections 3, 8-10, 12-16 and 20 of the canonical design: stage exits,
control/recovery, authorization, skill/tool trust, policy adoption and the actual
human decisions. Numeric limits are not guessed; define and validate them in
their relevant implementation batches with measurements.

Current delivery is a source-backed design proposal with acceptance cases and
one authorized Runos liaison issue. Missing capabilities use a CapabilityGap
record, safe synthetic input/output examples and exact release/consumer acceptance;
issue closure alone cannot complete a business step. No owner acceptance or R1.2+ implementation approval is implied.
