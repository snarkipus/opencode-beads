# Realign the Beads prime lifecycle

## Why

A conversational turn is not a session restart. Today each execution reloads workflow context and often asks the agent to recover. That also hides the fact that the prime command does not itself request a new snapshot. Claude Code's Beads hooks restore context at session boundaries. OpenCode can preserve that behavior while attaching context on each eligible request.

## What Changes

- Reuse guarded workflow context during ordinary work. Separate actor rendering, recovery and current-state reads from regeneration.
- **Behavior change:** another writer's memory edit may not appear automatically on the next turn. Identify the snapshot as such. Retain idle refresh and use bare `/oc-beads:prime` for intentional refresh. Preserve all nonblank arguments as conversational text, not plugin selectors.
- Stop evicting prime for routine issue writes. Keep invalidation for potentially landed typed memory writes and preserve uncertainty handling for all writes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-access`: define snapshot lifetime, intentional refresh and operation-aware invalidation.

## Impact

OpenCode context and command integration, guidance, tests and user documentation. No CLI, storage, permission, dependency, host admission or configuration changes. Existing work-continuity requirements remain in force. No migration or rollout.
