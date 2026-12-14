# Jadera desktop preservation / 2026-12-02

Independent local preservation, outside both source repositories.

- historical-desktop-baseline: original 1.16.3 product package and MD/DOCX/PDF outputs, original acceptance evidence, and exact 1.17.2 product/host/shared source snapshot. All hashes verified against the pre-existing acceptance records.
- jadera-current: current cloud code/history and unchanged first architecture inventory.
- jadera-original-development: original dirty product source, including non-ignored untracked desktop code.
- jadera-desktop-1172: dirty desktop candidate; all 59 baseline files match the original manifest.
- ruyin-host-current: separate RUYIN source/history and current changes. Its stash is reachable in the Git bundle.

Each repository folder has a source ZIP, per-file hashes, status, staged/unstaged binary patches, saved index and refs. Three complete Git bundles are verified with git bundle verify. ZIP contents were read back and checked byte-for-byte. Existing source directories were not switched, reset, stashed, cleaned or edited.

Recovery: clone a history.bundle into a NEW recovery directory, then restore source-snapshot.zip (including deletions listed in source-files.json). Use staged.patch / unstaged.patch to reconstruct changes if needed. Never apply recovery to the originals. The 1.17.2 candidate uses the original-development history bundle, which contains its recorded HEAD. A saved index preserves staging evidence; do not copy it blindly across Git layouts.

Scope: source/history/artifact preservation only. Dependencies, OS tools, signing credentials, installed application state and live customer/production data are NOT backed up. A package hash or historical record does not claim that the current machine has rerun desktop installation or the six-stage flow. Do not execute/install the archived package during cloud reconstruction.

See preservation-manifest.json for source identities, exact baseline checks and checksums. No cloud code was changed or deployed by this operation.

Full historical base trees are also preserved as separate source archives: historical-desktop-baseline/ruyin-host-base-8fb4cfc.zip and jadera-product-base-13f46ee.zip. Overlay only the corresponding historical source-snapshot directory when reconstructing into a new directory. This is preservation, not a current runtime acceptance.
