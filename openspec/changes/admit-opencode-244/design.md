## Decisions

Use the existing exact-version exception, not blanket 2.4.x support. Preserve the pinned development SDK and existing Beads permission, attribution and replay semantics. In four test files, use literal text parts instead of `Message.text(string)`: in 2.4.4 that helper reads a message. The assessed fixture correction passed 324 tests on both 2.4.3 and 2.4.4; it does not establish native compatibility. Production replay does not call that helper, so no runtime shim is warranted.

## Qualification and failure handling

Freeze the packed candidate before the six existing native cases. Use a disposable profile, synthetic issues and a separately approved provider/model route; never import operator credentials or databases or silently change routes. Record the actual provider API for replay. Handoff proves delivery of the child report, not a subsequent parent inference. On failure leave candidate admission unmerged, retain the evidence and keep 2.4.3 as the reviewed baseline; discuss any production mismatch before expanding scope. No Beads migration or host rollback exercise.

## Reconciliation

The completed `admit-opencode-243` delta is still active and touches the same requirement. Before final canonical sync, resolve its archive ordering with the owner so it cannot later restore the old selector. Do not modify the predecessor as part of drafting this change.
