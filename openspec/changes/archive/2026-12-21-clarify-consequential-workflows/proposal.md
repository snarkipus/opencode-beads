# Proposal: Make consequential workflows explicit

## Why

A cascade can reach an ordinary dependent outside the requested family. Import counts can hide updates and unrelated pending edits can enter history. Renaming an ID does not prove every textual reference changed. Generic instructions to inspect effects leave the decisive checks unstated.

## What Changes

- Teach delete to establish affected membership, not just counts.
- Separate issue and memory transfer, overwrite authority, working-set isolation and verification.
- Separate identifier and graph changes from textual references during prefix changes.
- Keep sufficient authorized requests actionable. Add no confirmation ritual, command parser or runtime gate.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-access`: specify the evidence needed to act and report outcomes for delete, import, export and rename-prefix.

## Impact

Four entries in `src/workflows.ts`, their packaged CLI reference and troubleshooting guidance, and focused tests. No new dependency, API, installation, compatibility claim, store migration or change to sync, Prime or recovery.
