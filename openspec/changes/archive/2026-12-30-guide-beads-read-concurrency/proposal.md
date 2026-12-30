# Proposal

## Why

Wide concurrent reads timed out during release triage. Following dependencies in one Code Mode program does not require concurrent calls.

## What Changes

Replace the parallel example with sequential composition, supported batches and compact evidence that preserves uncertainty.

## Capabilities

### Modified Capabilities

- `work-continuity`: recommend sequential same-store reads across backends.

## Impact

Only `assets/oc-beads/resources/CODE_MODE.md` changes in the package. No context, tool, permission, scheduling or store changes.
