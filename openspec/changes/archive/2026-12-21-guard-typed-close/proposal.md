## Why

A unique prefix can close a different full ID before receipt validation. Repeating close can acknowledge an old reason without a new event.

## What Changes

Guard typed close before mutation and validate its receipt. Preserve native custody rules.

## Capabilities

### Modified Capabilities

- `work-continuity`: exact typed close and reason evidence.

## Impact

Typed close adds a `failed` result for refused preflight. Permission now covers `show` and `close` together, with the literal reason passed as `--reason=<value>`. No dependency or migration changes.
