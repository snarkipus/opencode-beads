## Why

The current selector rejects stable OpenCode 2.4.3 before registration. SDK checks against the released host SDK passed; native qualification remains outstanding.

## What Changes

Add only stable 2.4.3 to the exact exceptions and qualification targets. Bundle the merged diagnostics fixes in plugin 2.5.1.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-access`: extend exact host admission without changing tool or workflow behavior.

## Impact

Registration, diagnostics, optional peer range, boundary fixtures and compatibility guidance. No CLI floor, SDK development pin, operator upgrade or automatic release change.
