# Workspace panels and resource lists

Owner follow-up after v0.3.17: correct the global header, assistant/context panel
seams, resource/template list geometry, and assistant visibility persistence.
Continue in the existing product checkout; retain business data and parked repos.

## Plan and acceptance

1. Replace route-driven assistant visibility with one persistent application state.
   Navigation and task/context events must not reset the owner's open/close choice.
2. Use one48px DS header geometry for the global shell and both side panels.
   Keep panel contents inside their own columns, with one divider and isolated
   drawer layering. Verify narrow/wide mode and creation autofill composition.
3. Resource/template tables share a64px index/selection composite and64px centered
   single-menu action column. Flexible names and bounded short-information columns
   replace the project-table selectors that currently constrain names to64px.
4. Verify actual shared component interactions, selection/filter behavior,
   navigation persistence, types and DS usage. Update the existing preview assets.
   Continue the authorized quality/PR/release workflow after acceptance.

Browser UI automation was blocked by URL eligibility in the prior turn. Current
work uses supplied screenshots and source/DOM checks; do not claim pixel acceptance.

## Status

Complete: v0.3.18 /4b2939e8 is live and public post-release checks pass.

Owner identity follow-up: version secondary information explicitly shows the
Owner label before the avatar and display name. Keep it on one line; the leading
version icon remains centered across both lines with internal/outer breathing room.
This presentation-only refinement is reviewed in the existing local preview.
Further owner review: place volume/type and the real current workflow stage beside
the version title as DS badges. Widen the version column and icon/title gap; keep
requirements scoped to response range, quality and pages. On narrower layouts the
version identity spans the available business columns rather than sharing a tight
row with requirements. Retain owner labeling and the separate six-part progress.
Latest owner screenshots expose title truncation and excessive requirement width.
Use a flexible version column with fixed short-information columns; retain the
actual title without generated ellipsis and let tags wrap when needed. Center the
compact requirement facts and expose full scope in an accessible tooltip. Material
summary has separate knowledge/template counts from pinned categories and uploaded
template roles; tender originals are excluded from knowledge. Preserve total counts.
Verification: actual served default/scoped scenarios retain full version names,
fixed152px centered requirements, keyboard-accessible full-scope tooltip and two
material rows. Counts1/2 from a selected knowledge resource, selected template and
uploaded template pass; tender is excluded. Existing overview menus/drawers pass.
Service integration additionally verifies typed pins, uploaded DOCX template,
selected-template legacy fallback, collection guards and removal. Local review only.

Creation-layout follow-up: audit all five surfaces (project, version, materials,
output, review). Top-level DS section headings stay outside cards. Remove the
output wrapper card while preserving its three inner configuration cards and A4
preview. Card sections align with the full content frame without a hanging inset;
plain form fields retain their existing heading-text alignment. Apply the same
outside-card heading rule to project tender intake. Keep internal card padding,
shared headings, action footer geometry and saved setup/draft behavior.
Five-surface served interactions pass: outside-card common headings, no output
wrapper card/inset, three retained inner cards/A4, independent tender card body,
unchanged action-footer nodes, uploaded-file/back navigation and draft/output
retention. First/additional/edit version routes share the structure. Existing
furniture rows/mode/start-number/live-preview/final-validation checks pass; shared/
Web types and eight DS checks pass. DOM/CSS evidence only; local preview updated.

The list uses shared DS Table/Checkbox/TableTitleCell pieces. The index and
checkbox occupy the same64px cell; hover/focus reveals selection, checked rows
retain it, touch devices keep checkboxes visible. Filtered select-all changes only
visible rows; template/knowledge selection is independent. The last64px cell has
one centered menu; Open original remains available there.

Removed route-forced assistant toggles. One stored browser preference is used by
the header, generic chat and project autofill. Generic chat remains mounted when
autofill is active, retaining unfinished input. Task-review events do not close AI.
All panel headers use DS ShellHeader at48px; the content breadcrumb is aligned.
The work column can shrink, drawer stacking is isolated below the shell header,
and the content-panel expand control stays inside its clipping boundary.

Actual served DOM interactions pass for both resource lists, selection/reset,
open-original menu, open/closed AI across five routes, reload restoration and chat
input retention. A real ProjectWorkspace/AssistantDock harness passes simultaneous
task-review/AI state, close/expand controls and matching header geometry. These
checks validate DOM/CSS behavior, not rendered browser pixels.

Filtered multi-selection additionally passes real shared collection interactions:
select-all/deselect-all modifies visible rows only, retains hidden selections and
correctly reports the aggregate indeterminate state.

## Publication evidence

- PR67: https://github.com/vxture/vx-agent-jadera/pull/67
- PR CI: https://github.com/vxture/vx-agent-jadera/actions/runs/46242015543
- Exact-main CI: https://github.com/vxture/vx-agent-jadera/actions/runs/46242229134
  All five required contexts and Sonar passed for4b2939e88a7ce7c0cb8ad779ee23d2e845a94d70.
- Protected deployment: https://github.com/vxture/vx-agent-jadera/actions/runs/46242506959
  The production reviewer gate was normally approved by stonesmoker under the
  owner's ongoing implementation/publication instruction. Image build and all seven
  actual layout regressions passed; no protection was bypassed.
- Public health/readiness identify v0.3.18 /4b2939e8, production. Configuration,
  database and Redis are healthy;18 entry assets return200 and five anonymous
  business API checks return401. Anonymous entry correctly serves the access gate,
  so authenticated application bundles and business records were not revalidated.
- Deploy logs show database/Redis remained Running and only the application was
  recreated. No database, environment, credential or storage migration.
- Existing local preview assets include these fixes. Automated browser pixel
  acceptance and authenticated per-record production inventory remain unavailable.
- Rollback: v0.3.17 via the existing rollback workflow.
