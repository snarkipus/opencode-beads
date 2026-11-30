# Compatibility evidence

This page summarizes native checks supporting the compatibility listed in the
[README](../README.md). Admission and qualification are separate: the ranges in
the README do not mean every patch was tested. Each report identifies the
candidate and exact environment it exercised; these are not new runs against
later refactors. Plugin 2.5.0 retains these host receipts from earlier candidates; no new live-host run is claimed for 2.5.0.

The 2.5.1 release candidate adds bounded native evidence for exact stable OpenCode 2.4.3 and carries forward the historical receipts below. Plugin 2.5.0 does not admit 2.4.3.

| Exact OpenCode host | Observed coverage                                                                                              | Original report                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 2.3.0               | Native delegation, report freshness, Stop and Code Mode reads.                                                 | [2.3.0](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-23-qualification-xwq.md) |
| 2.4.1               | Registration, typed read, denial, Stop during approval, saved-workflow replay after reopen, and child handoff. | [2.4.1](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-241-qualification.md)    |
| 2.4.2               | Same six canary cases on exact 2.4.2.                                                                          | [2.4.2](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-242-qualification.md)    |

The 2.3.0 run deferred repeated idle reports with outstanding work. The historical 2.4.1 and 2.4.2
canaries used Beads 1.3.4 on Linux and stopped a pending permission request, not an
already-running `bd` process. Reopening a saved session is not compaction or
cross-provider replay. These runs do not establish live database upgrade behavior.

## OpenCode 2.4.3 native qualification

Task 2.1 passed on Linux using exact OpenCode 2.4.3, Beads 1.3.4, and `openai/gpt-6.2-sol` (medium) in a disposable profile. The run installed the frozen 2.5.1 archive from source commit `f290af5d6ad5029b099c022c7c96324d281cbfb6` (SHA-256 `4ab74be950a9fef420ad87639a7120db472a7471fb5cfe8fa96e54dc1d050ab6`). The accepted `native-task-2.1-retry` receipt records identity, six case results and cleanup. The first attempt (`native-task-2.1`) failed in disposable-profile setup at `bd context` before the six cases; that receipt is preserved separately.

The six cases covered command registration and typed diagnostics, a typed Code Mode read, permission denial, Stop while approval was pending (including a late reply), saved-workflow replay after reopen on the same route, and native child handoff. The replay observation included restoration of saved workflow context; it did not establish cross-provider replay. Stop did not test interruption during a running `bd` process. The fresh profile did not test OpenCode's SQLite migration or live Beads database upgrades. These are not results for other 2.4.x patches, providers, or operator installations.

The final 2.5.1 archive differs from the native-tested archive only in the packed README. The final archive is checked by the release prepare, installed-package smoke and verify steps; it is not a second native run.

## Automated checks vs. live-host receipts

- **Ordinary CI is pinned:** standard CI tests against the validated `bd` release (`beads.validated` in `package.json`) and the pinned development `@opencode/plugin` SDK.
- **Scheduled upstream source gates** ([`beads-contract`](../.github/workflows/beads-contract.yml)):
  - Exercises the real `bd` CLI contract against the latest stable Beads release.
  - Installs the exact published SDK for the newest stable OpenCode V2+ release in a disposable snapshot and runs tests, typecheck, and packed-fixture smoke checks.
  - Flags newer unreviewed releases for human review even if checks pass.
  - Runs an independent Beads `main` source comparison as an informational check (changed and unchanged comparisons succeed; retrieval/comparison errors fail that job) without blocking releases or advancing baselines.
- **Exact live-host receipts are distinct:** passing pinned CI or scheduled SDK/CLI gates does not establish live-host or model-backed qualification. Only the exact live-host runs recorded above provide native-host receipts.

For a new run use the [native release probe](native-release-probe.md). For a
released plugin pin for an older host, see the [user guide](user-guide.md#compatibility).
