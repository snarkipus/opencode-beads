# Compatibility evidence

This page summarizes native checks supporting the compatibility listed in the
[README](../README.md). Admission and qualification are separate: the ranges in
the README do not mean every patch was tested. Each report identifies the
candidate and exact environment it exercised; these are not new runs against
later refactors. Plugin 2.5.0 retains these host receipts from earlier candidates; no new live-host run is claimed for 2.5.0.

The local 2.5.1 candidate admits exact stable OpenCode 2.4.3; no native or model-backed qualification has been run for that candidate. The published 2.5.0 admission range is unchanged.

| Exact OpenCode host | Observed coverage                                                                                              | Original report                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 2.3.0               | Native delegation, report freshness, Stop and Code Mode reads.                                                 | [2.3.0](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-23-qualification-xwq.md) |
| 2.4.1               | Registration, typed read, denial, Stop during approval, saved-workflow replay after reopen, and child handoff. | [2.4.1](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-241-qualification.md)    |
| 2.4.2               | Same six canary cases on exact 2.4.2.                                                                          | [2.4.2](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-242-qualification.md)    |

The 2.3.0 run deferred repeated idle reports with outstanding work. The 2.4.x
canaries used Beads 1.3.4 on Linux and stopped a pending permission request, not an
already-running `bd` process. Reopening a saved session is not compaction or
cross-provider replay. These runs do not establish live database upgrade behavior.

## Automated checks vs. live-host receipts

- **Ordinary CI is pinned:** standard CI tests against the validated `bd` release (`beads.validated` in `package.json`) and the pinned development `@opencode/plugin` SDK.
- **Scheduled upstream source gates** ([`beads-contract`](../.github/workflows/beads-contract.yml)):
  - Exercises the real `bd` CLI contract against the latest stable Beads release.
  - Installs the exact published SDK for the newest stable OpenCode V2+ release in a disposable snapshot and runs tests, typecheck, and packed-fixture smoke checks.
  - Flags newer unreviewed releases for human review even if checks pass.
  - Runs an independent Beads `main` source comparison as an informational check (changed and unchanged comparisons succeed; retrieval/comparison errors fail that job) without blocking releases or advancing baselines.
- **Exact live-host receipts are distinct:** passing pinned CI or scheduled SDK/CLI gates does not establish live-host or model-backed qualification. Only exact live-host runs—recorded in the table above—provide native-host receipts.

For a new run use the [native release probe](native-release-probe.md). For a
released plugin pin for an older host, see the [user guide](user-guide.md#compatibility).
