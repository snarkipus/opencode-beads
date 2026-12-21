# Read issue discussions through Code Mode

## Why

A reviewer can recover an issue with `get` but cannot retrieve a submission recorded only in a comment without direct shell. The issue revision is not the submitted Git revision. A successful lookup is not evidence of a complete discussion.

## What Changes

- Add one read-only `tools.beads.thread({id})` for a single issue. Keep `get` compact and `comment` write-only.
- Teach discovery and evidence attribution; preserve existing permission, error and cancellation behavior.

## Impact

Work continuity, typed registry and executor, packaged guidance, integration reference, CLI contract checks and focused qualification. No new slash command, compatibility change, write, tracker migration, query filters, lifecycle operations or optimization work.
