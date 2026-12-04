## Why

At proposal time, the selector rejected stable OpenCode 2.4.3 before registration. Exact SDK checks had passed; native qualification was still outstanding. See [compatibility evidence](../../../../docs/compatibility-evidence.md#opencode-243-native-qualification) for the subsequently accepted native run.

## What Changes

Add only stable 2.4.3 to the exact exceptions and qualification targets. Bundle the merged diagnostics fixes in plugin 2.5.1.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-access`: extend exact host admission without changing tool or workflow behavior.

## Impact

Registration, diagnostics, optional peer range, boundary fixtures and compatibility guidance. No CLI floor, SDK development pin, operator upgrade or automatic release change.
