## Context

Stack on `add-typed-discussion-retrieval`; synchronize that change first. This delta preserves its full namespace and scenarios. A unique prefix can mutate a different full ID; zero exit can mean nothing changed.

## Goals / Non-Goals

Support one explicit reasoned transition, not a claim, status-plus-note workaround, audit browser or batch operation.

## Decisions

Authorize both fixed commands through existing permission resources before execution. Preserve literal argument boundaries including flag-like text, quotes and newlines. Exact preflight costs a read but checking the returned ID after mutation is too late. Keep reason text out of recovery diagnostics.

## Risks / Trade-offs

Preflight is not atomic. On ambiguous execution check current state with get and seek separately authorized native event history for actor and reason; escalate if unavailable. Rollback removes the operation and guidance, not persisted transitions.
