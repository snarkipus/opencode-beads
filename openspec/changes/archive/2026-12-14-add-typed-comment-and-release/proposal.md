# Attributed comments and guarded claim release

## Why

An issue note is not an authored discussion entry. Returning a claim currently requires composing a conditional shell write. Both are ordinary Beads operations that should be available directly in OpenCode Code Mode.

## What Changes

- `beads.comment({ id, text })` adds one native comment as the invoking executor. `note` still appends notes.
- `beads.release({ id })` uses native `bd unclaim` guarded by the invoking executor. Beads determines eligibility, including assigned open and in-progress issues, and clears the start time and lease on release.
- Each call is separately authorized. A comment does not trigger release or vice versa.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `work-continuity`: extend the typed daily loop from eleven to thirteen operations.

## Impact

Extend existing schemas, CLI mapping, recovery, tests and usage guidance. Preserve Beads 1.3.1 minimum, host support, dependencies and permissions. No orchestration policy, new slash commands, store migration or release.
