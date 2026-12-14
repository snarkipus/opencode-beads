# Design

## Context

The two handoff gaps found in herdr-101 fit the existing typed write path. The approved inventory in 2.5.8 is explicitly eleven operations. The existing restricted-agent rules apply unchanged.

## Goals / Non-Goals

Expose two independent actions, not a handoff macro. No external policy, author selection, general assignment, force, revision guard, new storage or command family.

## Decisions

- Extend the current continuity schemas, dispatch and host recovery together. Use the existing permission resource, `--json --actor <executor> --sandbox`, location checks and cancellation path. The existing renderer shows the empty assignee as `''` and includes comment text for approval, never for later reminders. Treat both as writes for invalidation and recovery.
- Use `bd comments add <id> --author <executor>` with execution flags before `--` and one text argument. Return the native comment identifier separately from the issue target. Do not mistake an issue note for comment evidence. Request canonical IDs; do not implement a second resolver. Older CLIs can accept abbreviations, so check target identity on acknowledgement, not as a promise of pre-write enforcement.
- Use `bd update <id> --if-assignee <executor> --if-status in_progress --assignee '' --status open` plus execution flags. `unclaim` lacks the status guard. Never emulate it with a separate read. Check the lifecycle effects against native release before adopting this mapping. A revision check would reject unrelated edits and is not available across the supported range.

## Risks / Trade-offs

An interrupted write can land. Preserve uncertainty on ambiguous failures; distinguish a proven guard refusal only from qualified native evidence, not prose. Require exit 13 and a single matching failed issue with `guard_mismatch: true` for `not-released` (operation, target, actor and detail). Otherwise keep an ambiguous result uncertain. Check the native comment list for comment recovery and the issue for release. If access or evidence is incomplete, stop rather than resend. No extra read permission is implied.

Fresh embedded CLI probes on 1.3.1, 1.3.4 and 1.4.0 returned matching comments and open, unassigned issues. Sequential stale guards refused updates. These observations do not prove concurrency or host integration. If native guards or lifecycle semantics fall short, stop the affected operation for review rather than patching Beads.
