## Context

All four tested CLI versions resolve prefixes and return existing closed rows on a repeat. Stack after add-typed-reopen.

## Goals / Non-Goals

Close only the exact requested issue with the supplied reason. No independent assignment policy, retries or force.

## Decisions

Share reopen’s authorized show and per-spawn checks. Require an exact matching closed receipt and literal close_reason. Never treat a refused preflight as a started write.

## Risks / Trade-offs

Read then write is not atomic. A matching receipt does not prove authorship of a new event. Reconcile ambiguity separately before further action.
