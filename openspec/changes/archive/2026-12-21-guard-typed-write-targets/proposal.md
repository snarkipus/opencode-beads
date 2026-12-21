## Why

Prefix resolution can mutate a longer ID before acknowledgement validation.

## What Changes

Verify exact targets before five direct writes and linked creation.

## Capabilities

### Modified Capabilities

- `work-continuity`: protect typed write targets.

## Impact

One extra show resource and failed result branch on guarded operations. No dependency or migration change.
