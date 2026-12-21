## Why

Changing status cannot record a native reopening reason. Engineers need that transition without direct shell access.

## What Changes

Add `tools.beads.reopen({id, reason})` for one closed issue. Preserve generic updates and existing permissions.

## Capabilities

### Modified Capabilities

- `work-continuity`: expose native reasoned reopening through Code Mode.

## Impact

Typed adapter, packaged guidance, documentation and checks only. No version, migration or sync changes.
