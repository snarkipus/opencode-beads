# Design

## Context

The two handoff gaps found in herdr-101 fit the existing typed write path. The approved inventory in 2.5.8 is explicitly eleven operations. The existing restricted-agent rules apply unchanged.

## Goals / Non-Goals

Expose two independent actions, not a handoff macro. No external policy, author selection, general assignment, force, revision guard, new storage or command family.

## Decisions

- Extend the current continuity schemas, dispatch and host recovery together. Use the existing permission resource, `--json --actor <executor> --sandbox`, location checks and cancellation path. The existing renderer shows the empty assignee as `''` and includes comment text for approval, never for later reminders. Treat both as writes for invalidation and recovery.
- Use `bd comments add <id> --author <executor>` with execution flags before `--` and one text argument. Return the native comment identifier separately from the issue target. Do not mistake an issue note for comment evidence. Request canonical IDs; do not implement a second resolver. Older CLIs can accept abbreviations, so check target identity on acknowledgement, not as a promise of pre-write enforcement.
- Use `bd unclaim <id> --if-assignee <executor> --json --actor <executor> --sandbox` once. Bind both identity flags to the caller. No force, reason comment, separate status precheck or fallback update. Native eligibility includes assigned open and in-progress issues. A generic guarded update instead preserves the old start time through the next claim.

## Risks / Trade-offs

Native unclaim can return exit 1 with only a diagnostic for either a stale holder or another failure. Do not infer non-execution from exit status or prose. Preserve uncertainty on ambiguous failures. Check the native comment list for comment recovery and the issue for release. If access or evidence is incomplete, stop rather than resend. No extra read permission is implied.

Disposable embedded probes on 1.3.1, 1.3.4 and 1.4.0 verified native unclaim for the matching holder on open and in-progress issues, and refusal for blocked issues and another holder. These are not concurrency or host tests. Beads owns the transition and its audit events.
