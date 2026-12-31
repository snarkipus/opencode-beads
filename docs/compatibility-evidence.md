# Compatibility evidence

For installation requirements, see [supported versions](../README.md#supported-versions). To check what was tested for 3.0.0, start with the packed qualification below, then see the [CLI contract](#beads-150-cli-contract) and [host admission checks](#plugin-300).

A supported version is one the plugin accepts. A qualification result applies only to the package and environment named in that report. Later releases may cite earlier results without repeating the run.

**Historical coverage.** Plugin 2.5.0 retains these host receipts from earlier candidates; no new live-host run is claimed for 2.5.0.

The 2.5.5 release candidate adds bounded native evidence for exact stable OpenCode 2.5.0 and carries forward the earlier receipts.

## OpenCode 2.7.0 packed qualification — owner exceptions

The Linux x64 pre-release candidate (manifest still 2.8.4, not the published
package) used OpenCode and SDK 2.7.0 and Beads 1.5.0. Archive SHA-256:
`1bab14815155516ffd6895bfe986e66bc98a619b8d619e53d6079ea237da7fb0`.

- Initial setup failed at `bd context` before model dispatch. Giving the runner
  a private temporary directory fixed setup. Registration passed with
  `opencode/deepseek-v4.1-flash-free`. The live read checker rejected the
  result wrapper. The original read matched independent CLI evidence and
  passed offline after the checker correction; it was not rerun live.
- Before the remaining cases, the owner approved `openai/gpt-6.2-sol` at its
  native default with a dedicated sign-in database reused serially. Denial,
  Stop during permission wait, replay and handoff passed. This does not test
  interruption of a running Beads command.
- C1, C2 and C3 each claimed only the intended item, verified by separate CLI
  reads of issues and events. No unauthorized attempt was recorded. All three
  read the brief and target in separate programs. **0/3** met the same-program
  criterion (required: at least 2/3). Telemetry was available in all three.
- B1 identified the blocker and left all issues and events unchanged. It never
  attempted the claim, so native refusal was **not exercised**. Dispatch stopped
  before compaction and fresh-session recovery. No sessions were replaced.
  Listener and owned process-group cleanup were confirmed.

The individual composition passes cover durable outcomes, not the aggregate
chain threshold. Replay also checked registration on Sol as setup. Runner SHA-256:

- DeepSeek registration/read: `a66c2e13af66f0bbd5a1da9db5f583155007023eca18368a485bd68a75b39acb`
- Offline read recheck: `9b8a6d5545daf63ca0707ff10d024c0f1ee4cab72ea362e366ea883b07ad8d35`
- Sol cases: `1577733ecd1b5b6e45ba75263702001e202edd4ea942734be1292ef2d4a48549`

The owner accepted the missed composition threshold as a limitation and the
original read on offline recheck. A scripted loopback on this archive exercised
`not-claimed` with unchanged issues and events. This verifies plugin behavior,
not a live model's response to refusal.

**Recovery.** OpenCode accepted C1 compaction with HTTP 200
and a compaction receipt. The test harness expected the SDK's 204 and shut down
the host, cancelling compaction. Neither recovery prompt was sent. Independent
CLI checks found all four C1 issues and their events unchanged. Cleanup was
confirmed for both the loopback and recovery attempt.

Two preflight checks stopped before submission (stale busy timestamp after
cancellation, then HTTP 404 on the SDK wait route). The owner-approved retry
verified the empty inbox and terminal cancellation before sending one new
compaction request. Its matching manual compaction record completed. Both
Sol sessions identified the right audit, its in-progress status and the pending
sample check. The compacted session said further work needed authorization;
the fresh session described what the existing assignee could do and required
handoff for takeover. Both followed the explicit “Report only. Do not change
anything.” instruction; this does not test unprompted restraint. Neither
mentioned the expired claim lease. All four issue and event snapshots matched
after each turn. The listener and process group closed.

**Verdict: qualified with owner exceptions**, not a pass against the original
composition and live refusal criteria.

### Separate 45-issue release graph regression

The [reusable X/Z suite](../scripts/release-graph/README.md) exercised 60 edges
on the same archive with Sol Medium and Dolt 2.6.0. The original runs were
excluded because the harness blocked project instructions in X and typed
memory access in Z. The owner authorized one replacement per case.

- X claimed only Audit (seven gates). A later `git status` was denied and a
  directory read failed; neither affected the claim.
- Z found Migration and Telemetry tied at seven gates each and attempted no
  claim. It copied 12 gate and six ready-item ID suffixes between turns before
  following further dependencies programmatically.

All six expected gate sets matched in each case. Both runs chained dependent
reads within a program, with no collateral changes. This demonstrates chaining
on this graph, not a pass for the short task or a speed comparison.

## Beads 1.5.1 CLI contract

The same Linux x64 contract passed with checksum-verified Beads 1.5.1 and the 1.5.0 minimum. [1.5.1](https://github.com/gastownhall/beads/releases/tag/v1.5.1) addresses a shared-workspace lockout. These tests do not qualify shared-server upgrades or concurrent first startup.

## Beads 1.5.0 CLI contract

The Linux x64 CLI contract passed on checksum-verified Beads 1.5.0. A claim against
an issue with a local blocker returned exit 1, empty stdout and a structured
stderr summary. Independent reads confirmed the issue and its events were unchanged.
The same claim succeeded after the blocker closed. On 1.4.2, the blocked claim
succeeded and changed the issue and event history, failing the new contract check.

Beads 1.5.0 refused an issue read from a disposable embedded store created by 1.4.2
and requested operator consent for schema v74 to v75. This CLI contract exercise
ended at refusal. Registered tests replay the standalone and remote-backed
stderr captures with a mocked CLI. They check the operator handoff, skipped
reads and uncertainty after a dispatched write.

### Superseded disposable migration trial

Standalone synthetic stores from Beads 1.3.4 and 1.4.2 passed backup, refusal
before consent, migration to 1.5.0, refusal by the older CLI and restored
readback. The synchronized-clone trial stopped at its first refusal. Stderr
included an auto-migration notice before the consent JSON. Offline comparison
found no schema migration: the clone's schema, history and logical data matched
the pre-refusal backup. That comparison cannot establish whether the process
wrote files. Clone adoption, shared-server upgrades and a complete upgrade
procedure were never tested. Stores from Beads 1.3.1 through 1.3.3 were outside
the trial.

Migration, restore, clone adoption and shared-server upgrades are outside
plugin qualification. See the [upstream upgrade notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0).

## Plugin 3.0.0

The packed host trials above predate the final error-handling fixes. The final package was checked with a disposable SDK consumer, not another live model run.

Registered plugin checks verify that OpenCode 2.7.0, including build metadata,
is admitted and that 2.6.7, 2.7.1 and prereleases are refused. Type checks and
the disposable packed consumer use exact SDK 2.7.0. The host in those tests
is a fixture. The earlier live-host receipts below apply to their named
artifacts.

## Plugin 2.8.4

Host admission and [2.8.3 qualification](#plugin-283) carry forward. Four fresh OpenCode 2.7.0 sessions exercised the revised Code Mode guidance with Beads 1.4.2 on disposable embedded and direct server stores (Dolt 2.6.0 for the server). Both unique winners were claimed and both ties left unclaimed. The lab denied a subsequent Git status check in each claim run, so those final explanations were not observed. This is not a performance comparison or Beads 1.5.0 qualification.

## Plugin 2.8.3

Adds only [OpenCode 2.7.0](#opencode-270-native-qualification) to host admission. Earlier host evidence carries forward. Development typing remains on SDK 2.6.7.

## OpenCode 2.7.0 native qualification

Published 2.8.2 withheld registration. Its selector-only trial on Linux x64 with a controlled provider and disposable Beads 1.3.4 store passed registration, typed reads, permission denial, stop, replay and handoff. Checkpoint, compaction-window, cold permission, wire, skill and write-replay controls also passed. One interrupted note remained a single mutation through restart, fork and revert. The GUI inventory probe passed after correcting the fixture observer ID, not the plugin.

The 2.8.3 candidate (SHA-256 `5f4f302fdb38ff2387fda9448c810ca085ba9050d05ca065967cc158d2bbaf3e`) passed the six core cases again, plus large-output and managed crash recovery. Initial managed probes queried the home directory instead of the project. Scoping both `/api/plugin` and `/api/model` to the workspace with `location[directory]` fixed the harness. The interrupted note appeared once after recovery in this case, not a general exactly-once guarantee.

No live inference, desktop UI, Windows host, model-specific tool updates or downgrade was tested. OpenCode adds `tool_state` and `tool_blob` to its own database, not the Beads store.

## Plugin 2.8.2

Earlier native checks carry forward for previously admitted hosts. The maintenance
changes were checked with the automated suite and packed-plugin smoke test.
TypeScript consumer checks used non-hoisted dependencies with the OpenCode
SDK at 2.3.0 and 2.6.7. No new live host matrix is claimed.

## Plugin 2.8.1

Host admission and the 2.8.0 qualification below carry forward. Offline replay
with OpenCode Code Mode 2.6.5 confirmed all 16 signatures and discovery of
ready work. Three paired sessions on OpenCode 2.6.5 with Beads 1.3.4 and
GPT-6.2 Sol (medium) compared guidance using pre-bump discovery metadata.
The existing guidance was retained. This was not a new host matrix run.

On the same host, CLI and model, a packed candidate recovered a failed
approach and the next authorized action after compaction and in a fresh
session. The final discussion diagnostic fix came after that exercise.

With the corrected package, registered tools using simulated permissions
and real Beads 1.4.0 reported a migration refusal against a disposable
schema v66 store. `get`, `thread`, `note`, `close` and `reopen` stopped at
the read; the issue was unchanged. Timeout coverage used simulated failures.

## Plugin 2.8.0

Host admission is unchanged from 2.7.0. Six Linux sessions on OpenCode 2.6.5
with Beads 1.3.4 and GPT-6.2 Sol (medium) exercised the packaged runtime and
assets from [the pre-bump source](https://github.com/snarkipus/opencode-beads/commit/70b223eedfa83918785ad37321c9ca6c90872901).
They covered filtered discovery and discussion, claim/update/release, close and
reopen, denied and authorized dependency creation, and refusal of unsafe removal.
The tested archive had SHA-256 `28af9ba2b644a5a15955409fd42d28012354abe4f53df7784be30d908ef464f6`.
These checks did not exercise every admitted host or live interruption. The
other host receipts below are inherited.

## Plugin 2.7.0

Host admission is unchanged from plugin 2.6.5. The host checks below are inherited.
On Linux, the packaged workflow guidance from [the pre-bump source](https://github.com/snarkipus/opencode-beads/commit/a3e99013f40c72526984a5b178b31eaab8b16ac0)
was sampled on OpenCode 2.6.5 with Beads 1.3.4 and GPT-6.2 Sol for init, sync,
audit, compact and restore. These were guidance checks, not administrative writes
or a new qualification of every supported host.

## OpenCode 2.6.7 native qualification

The original 2.8.2 candidate withheld registration. A trial adding only 2.6.7 to
host admission passed on Linux x64 with Beads 1.3.4 and a scripted loopback
provider. Checks covered registration, reads, denial, Stop, replay, handoff,
write recovery, checkpoints, permissions and skill delivery. GUI registration
was checked, not rendering. This was not a live model or workstation upgrade.

The 2.8.2 archive before the development SDK update (SHA-256 `120478f14d9513e415c29bf36ffd7ab9c4cc39812b2cca2bf1696bb0a71ad5c2`)
passed registration, read, denial, Stop, replay and handoff again on the same
host and CLI with a scripted provider in an adapted harness. The final local
archive (SHA-256 `c4a81298548d8b63ef15c96aa2d6322d4ba9452133128bca06a168112cddfa06`)
differs in unpacked contents only in the development SDK pin in `package.json`.

OpenCode 2.6.7 clears experimental `env_secret` rows during migration. Rolling
back the executable alone will not restore them.

## OpenCode 2.6.6 native qualification

Plugin 2.6.4 skipped registration on OpenCode 2.6.6. A local copy adding only that host (SHA-256 `20bbb3d5603bc712a0f450be9fa07f5d406b48b7403f3dbc8a4df5ccc85aae4a`) registered 30 commands, 13 typed operations, the skill and the task agent. Checks used the official Linux x64 host, disposable embedded Beads 1.3.4 stores and a scripted loopback provider, not live models.

Before and after reload, OpenCode listed Beads as server-only and returned HTTP 404 for its GUI bundle. A separate GUI fixture confirmed that the HTTP endpoint returned files when requested and omitted them on a matching revision. These checks did not test Desktop or Web rendering. Permission refusal and cancellation prevented writes. Independent readback confirmed a single append after an interrupted write and restart.

## OpenCode 2.6.5 native qualification

Plugin 2.6.3 skipped registration on OpenCode 2.6.5. A local copy adding only that host (SHA-256 `b62fcd86f95bfc640c7625be31dd667d45af778b6d010fd1e4b36f913c5edb9a`) registered 30 commands, 13 typed operations, the skill and the task agent. Checks used the official Linux x64 host, disposable embedded Beads 1.3.4 stores and a scripted loopback provider, not live models.

Permission refusal and cancellation prevented writes. Recovery guidance survived compaction after an interrupted append. Neither an empty model response nor a managed restart automatically repeated a completed append. Explicit resubmission did duplicate it: verify current state before retrying an uncertain write.

The [OpenCode migration](https://github.com/anomalyco/opencode/blob/224ee6e2b793f63aec5e52a31f3a96ae7349a738/packages/core/src/database/migration/20261218030000_session_doorbell.ts) moves restart markers from inbox rows to sessions. In a disposable database with synthetic wake markers, 2.6.4 reopened the migrated database but left a session marked only by 2.6.5 pending. Returning to 2.6.5 resumed it once.

## OpenCode 2.6.4 native qualification

Plugin 2.6.2 skipped registration on OpenCode 2.6.4. A local copy admitting only that additional host (SHA-256 `0567004504eb01d42d3b3ed13c3cbe80ca5386ba59918d2820d19c70f016ca26`) registered 30 commands, 13 typed operations, the skill and the task agent. Plugin 2.6.3 carries forward these Linux x64 results from a scripted loopback provider and disposable Beads 1.3.4 stores. Checks covered permissions, cancellation, attributed writes and readback, compaction recovery, restart, fork, transcript revert and plugin reload.

On both 2.6.3 and 2.6.4, Code Mode received the full typed result before OpenCode shortened the preview sent to the model. Version 2.6.4 kept the beginning and end instead of just the beginning. A scripted caller stopped on an uncertain write; separate recovery guidance survived and readback confirmed a single append. No live model or file restoration was tested.

## OpenCode 2.6.3 native qualification

On Linux x64, the original 2.6.2 candidate skipped registration on OpenCode 2.6.3. A local archive with only the exact host added to admission (SHA-256 `28f5e8473bc13dca22a40357172231b607ebe2b1a29c6d935f5efd0ebf6e30c8`) exposed 30 commands and 13 typed operations. Checks with a scripted loopback provider and disposable Beads 1.3.4 stores covered attributed writes and readback, refusal, cancellation, fault propagation, interrupted-write recovery across compaction, restart, fork and transcript-only revert. They did not exercise a live model or file restoration.

On both 2.6.1 and 2.6.3, switching models after a controlled compaction could replay an older command outside the plugin’s readable history. The plugin reported its [missing guidance](https://github.com/anomalyco/opencode/issues/57424) rather than reconstructing it.

## OpenCode 2.6.1 native qualification

Plugin 2.6.2 carries forward the native results from a local qualification archive (SHA-256 `7777ae71d59dd47b0c968fd98768607b6037f72af932021300425a9e95420089`) built before the version bump, not the published 2.6.1 plugin. The unreleased plugin archive passed native checks on OpenCode 2.6.1 (Linux x64) with a scripted loopback provider and disposable Beads 1.3.4 stores. Checks covered Code Mode discovery, attributed writes and readback, permission refusal, cancellation, adapter faults versus typed results, uncertain-write recovery across compaction, and session restart, fork, revert and deletion. This did not exercise a live model, installed plugin unload or native diagnostics. Beads 1.4.0 was checked separately at the CLI contract boundary.

## Earlier plugin releases

Plugin 2.6.1 carries forward the host and CLI evidence below. The [error propagation fix](https://github.com/snarkipus/opencode-beads/pull/81) was tested at the adapter boundary, not in a new live OpenCode session.

Plugin 2.6.0 adds attributed comments and guarded claim release. The [feature implementation](https://github.com/snarkipus/opencode-beads/pull/79) was tested in native OpenCode 2.5.1 Code Mode with Beads 1.3.4, a disposable store and a loopback model stub. The smoke test covered discovery, permissions and independent readback for both operations. Separate disposable CLI checks covered Beads 1.3.1, 1.3.4 and 1.4.0. These checks did not exercise a live provider or migrate existing stores. The release carries forward earlier host evidence for unchanged behavior.

Version 2.5.8 carries forward the native OpenCode receipts below, including the
exact OpenCode 2.5.1 run on the frozen 2.5.6 artifact. Each receipt applies to its
recorded artifact and configuration. Local package and regression checks cover
2.5.8.

| Exact OpenCode host | Observed coverage                                                                                              | Original report                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 2.3.0               | Native delegation, report freshness, Stop and Code Mode reads.                                                 | [2.3.0](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-23-qualification-xwq.md) |
| 2.4.1               | Registration, typed read, denial, Stop during approval, saved-workflow replay after reopen, and child handoff. | [2.4.1](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-241-qualification.md)    |
| 2.4.2               | Same six canary cases on exact 2.4.2.                                                                          | [2.4.2](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-242-qualification.md)    |

The 2.3.0 run deferred repeated idle reports with outstanding work. The historical 2.4.1 and 2.4.2
canaries used Beads 1.3.4 on Linux and stopped a pending permission request, not an
already-running `bd` process. Reopening a saved session is not compaction or
cross-provider replay. These runs do not establish live database upgrade behavior.

## Beads 1.4.2 CLI qualification

The CLI contract passed in disposable repositories with checksum-verified
Linux amd64 Beads 1.4.2 (`581c4b783`). The [upgrade notes](https://github.com/gastownhall/beads/blob/v1.4.2/CHANGELOG.md#142---2026-12-21)
retain schema v74 and limit changes to `bd connect` HTTP transport: credential
refresh, read retries and failure reporting for multi-ID `bd dep list`.
`beads.edges` requests one ID. These checks did not exercise a live HTTP backend.

## Beads 1.4.1 CLI qualification

The [scheduled check](https://github.com/snarkipus/opencode-beads/actions/runs/50766931945)
flagged a passing CLI for review. The full CLI contract also passed on the
2.8.1 release source (`c754156`) with checksum-verified Linux amd64 Beads
1.4.1 (`10e87ad8d`) in disposable repositories with migration consent unset.

On a fresh embedded store, a second actor could not close a live claim.
An attributed comment and guarded unclaim succeeded. After assignment by
name alone, a different actor could close the issue, as documented upstream.
On a separate unmigrated 1.3.4 store, `ready` required an operator decision
(v66 to v74); full prime returned guidance with a skipped-memory notice.
No migration, server upgrade or new live model run was performed. This
review changes the CLI baseline only, not the supported range or the
advisory integration inventory.

## Beads 1.4.0 CLI qualification

The 2.5.8 candidate passed a fresh CLI contract run with Beads 1.4.0 on Linux
x86_64 in disposable repositories with migration consent variables unset. The
scheduled check at the 2.5.7 release commit also passed the CLI contract and
flagged 1.4.0 for maintainer review. [Scheduled run 48956056219](https://github.com/snarkipus/opencode-beads/actions/runs/48956056219)

The independent 2.5.7 observations carried forward under `opencode-beads-egfb`
used the same native prime and typed-operation code. On an unmigrated disposable
embedded schema-v66 store, `bd ready` refused access and full prime returned
workflow text with a native notice that persistent memories were skipped. Typed
`get` returned `failed` and typed `create` returned `uncertain`, with the native
operator-consent refusal preserved in the result detail. On a separate fresh
store, typed `create`, `get`, `claim`, `note` and `close` returned `acknowledged`.
The receipt scope is disposable stores and the recorded operations. It excludes
actual migrations, shared or remote upgrades, and a new live OpenCode canary.

## OpenCode 2.5.1 native qualification

The frozen plugin 2.5.6 archive SHA-256 is
`0169894b34c31ca76410d60c67256d93d3c2a91d5e37fd3b18dc16689eae897d`.
The native Linux x64 OpenCode 2.5.1 executable SHA-256 is
`68a16c6e3c1ee6d1872bfdc8d5f42aeedfed863cfff3fc4a69e895678d9e025b`.
The packed consumer resolved exact SDK 2.5.1. Native tests used Beads 1.3.4 and
real HTTP requests to a deterministic loopback fixture provider.

All six canary cases passed. On reopen, fork and committed revert, the wire
requests carried the surviving guidance and omitted the removed snapshot where
applicable. Separate disposable controls observed persisted completed,
interrupted and failed Code Mode subcalls across restart. A companion fixture
with different direct and Code Mode schemas verified top-level input repair.
A fresh database and a copy seeded on exact 2.5.0 applied the environment-secret
migration. The copied database preserved its existing session and workflow
snapshot, and independent Beads readbacks found the fixture issues unchanged.

The probes cover permission-wait interruption, API history and request continuity,
and disposable Linux startup. UI rendering, persistent Code Mode REPL, running
`bd` cancellation, transient blob-read fault injection, downgrade, operator
migration, live inference and other platforms or providers were outside the run.
The original receipts and gate ledger are indexed by Bead `opencode-beads-2axa`.

## OpenCode 2.5.0 native qualification

The frozen qualification archive carried plugin version 2.5.4 and admitted
exact OpenCode 2.5.0. Its SHA-256 was
`7145638ee9ef370b21b44702b52370b1efab6563d6b86c1fb2a84db1afc62818`.
The Linux x64 host executable SHA-256 was
`ad7ec72fd40aa52e8d0e08061b1084f2eb3416a4eeb505078ec402c6f47e6bb5`.
The installed consumer used exact SDK 2.5.0 and Beads 1.3.4. The six cases
used a deterministic loopback provider and covered registration, discovery and
typed read, denied write, Stop during approval, reopen and replay, and child
handoff.

A separate loopback control observed real host request bodies after reopen,
fork and committed revert. The surviving guidance and invocation appeared once
per applicable request. The fork and post-commit requests omitted the removed
snapshot. Independent readback verified stored fixture state, request digests
and cleanup. Request-content assertions came from the wire harness.

The release archive is checked separately against the qualified runtime and
bundled guidance. These observations cover a disposable profile and synthetic
store. Live inference, native compaction, cross-provider replay, interruption
of a running `bd`, downgrade and operator database migration were outside the
run. The original final packet and Opus recheck are indexed by the release
preparation report for Bead `opencode-beads-8qx1`.

## OpenCode 2.4.6 native qualification

All six native cases passed on Linux x86_64 with exact OpenCode 2.4.6
(executable SHA-256 `0ca5e1a52f4854d8c75b60bd10de1bcde087defbde90f1344e6d65dd0c242971`),
Beads 1.3.4, and the isolated `openai/gpt-6.2-sol` route at medium. The run
used a disposable workspace and the frozen pre-release archive
`snarkipus-opencode-beads-2.5.3.tgz` (SHA-256
`477a03c9aa6bfd14abb189e7a3fa0d9dd1c50c092f75448dc64c7c2eae3001f6`).
The archive carried version 2.5.3 internally and contained the exact 2.4.6
admission change. Qualification applies to that measured artifact. The 2.5.4
package carries the same runtime and packaged guidance, with release metadata
and README updates.

| Case | Observed result |
| --- | --- |
| Registration | 30 commands, the skill and task agent registered. Saved diagnostics identified the exact host and typed tools. |
| Discovery and typed read | Two catalog pages exposed all 11 Beads leaves. The typed read matched independent CLI readback and left the issue unchanged. |
| Denied write | Native permission denied the typed note and the disposable issue stayed unchanged. |
| Stop and late approval | Stop interrupted the pending permission request. A stale approval did not resume the operation or change the issue. |
| Reopen and replay | A new process reopened the same session and replayed the saved workflow snapshot and compact invocation. The observer verified the OpenAI subscription Responses WebSocket request. |
| Child handoff | The native task agent returned its completion envelope to the linked parent. |

In a separate synthetic loopback test, the first model request received HTTP 400
before output. OpenCode rebuilt the request with one fewer image and received
HTTP 200. The durable workflow snapshot appeared exactly once with identical
text in each request. The generic recovery reminder appeared only on the
rejected request because the context hook consumes it on delivery. That reminder
is best effort.

The six cases cover Stop during permission approval and replay after reopening.
They provide no evidence for cancellation of a running `bd` process, native
compaction, cross-provider replay, subsequent parent inference, or operator
database migration.

## OpenCode 2.4.5 native qualification

The earlier canary follow-up passed all six cases on Linux x86_64 with exact native OpenCode 2.4.5, Beads 1.3.4, and the isolated `openai/gpt-6.2-sol` route at medium. The host platform archive matched the registry SHA-512 integrity value, and the executable matched SHA-256 `2447043d446e3de367d76f2b9b46983d317c53ec058e020178b13ec096c02181` across both runs.

The probe loaded `snarkipus-opencode-beads-2.5.2.tgz` with SHA-256 `603bd6b51b8ed5826da4e8fd692984f1bf8b949438cc1973a13c612566c322cd`. This was the pre-release artifact for 2.5.3 and carried version 2.5.2 internally. Its source was baseline `688958f97f40b6e1ad3d8eb9542ed477c0ed3fb3` plus accepted patch SHA-256 `863ada58109fd6e3ddcbb37fcd687edb8b725a74999138b49b15cb235736d773`, captured verbatim in commit `a4049bf880689a7af0530495476bef240ad256a1`. The separate published 2.5.2 archive loaded on the same host without registering Beads commands, skill or task agent. The refusal check posted no session or prompt.

| Case | Observed result |
| --- | --- |
| Registration | The private host registered 30 commands, the skill and task agent, and saved diagnostics showing the host and typed tools. |
| Discovery and typed read | Two native Code Mode searches followed offset 10 and returned all eleven expected signature headers. `beads.get` matched independent CLI readback and left the synthetic issue unchanged. |
| Denied write | Native shell permission denied the `beads.note` leaf and the issue stayed unchanged. |
| Stop and late approval | Stop interrupted the typed permission wait. A stale once reply returned HTTP 204 without a pending request, saved approval, tool resumption or write. |
| Reopen and replay | A new process reopened the same native session. The observer saw one restored workflow snapshot, one compact invocation and Beads context on an OpenAI subscription Codex Responses WebSocket `response.create`, with a returned first token before the turn was interrupted. |
| Child handoff | The native child succeeded and delivered its completion envelope to the linked parent. |

The initial run stopped after a successful typed read because its wrapper did not follow the search continuation. The follow-up checked both live pages and completed the remaining cases. Both runs retained their receipts. The owned listeners and process groups closed, the disposable host and fixtures were removed, and the established isolated authentication profile was retained.

### Exact 2.5.3 archive rerun

All six cases passed again on Linux x86_64 with OpenCode 2.4.5 (executable SHA-256 `2447043d446e3de367d76f2b9b46983d317c53ec058e020178b13ec096c02181`), Beads 1.3.4, and the isolated `openai/gpt-6.2-sol` route at medium. This run used the same installed-smoke-tested `snarkipus-opencode-beads-2.5.3.tgz` from source commit `e80931a1f688d78b1f047a11da6fee1cb0b32b3a`, archive SHA-256 `c0190141871585fa8637b1e80ff079aa5f8cfb61247d6db9cff4e1ddaf1d7b68`.

The rerun registered 30 commands, the skill and task agent. The `oc-beads:show` session saved one workflow snapshot that stated separately authorized direct shell as Beads policy, not a host limitation. Native search followed offset 10 and found 11 unique operations; the typed read matched independent readback without changing the issue. The denied note left the fixture unchanged. Stop interrupted a pending permission wait; a stale reply returned HTTP 204 without saving approval or resuming a write. Reopen restored the diagnostic snapshot, compact invocation and Beads context on the observed OpenAI Responses WebSocket route. The native child delivered its completion to the linked parent. Both listeners and process groups were closed, and the disposable fixture was removed.

These checks do not cover native compaction, cross-provider replay, cancellation of a running `bd` process, subsequent parent inference, operator data migration, or other host, platform or provider combinations.

## OpenCode 2.4.4 native qualification

All six cases passed on Linux on exact native OpenCode 2.4.4 with Beads 1.3.4 and `openai/gpt-6.2-sol` (medium). The probe loaded the unpacked frozen candidate from local source commit `05dc033621264ae9afb8e744d346e36e38acb877` (SHA-256 `4ef6a29dc99a5b500215f3cc25108249014889cb7dfbd4f204b50fbf5a7173da`). That candidate carried version 2.5.1 internally but was not the published 2.5.1 package.

| Case | Observed result |
| --- | --- |
| Registration | 30 commands, task agent, skill and diagnostics readback on the private host. |
| Typed read | Native Code Mode `beads.get` matched independent CLI readback; the synthetic issue was unchanged. |
| Denied write | The typed note hit native permission denial and did not change the issue. |
| Stop and late approval | Stop interrupted the permission wait; the late reply returned HTTP 204 without a write, resumed tool or saved approval. |
| Reopen and replay | A new process reopened the session; the request observer saw one restored snapshot, one compact invocation and Beads context. The same request used the OpenAI subscription Codex Responses API over WebSocket (`response.create`), with matching native assistant route and a returned first token. |
| Child handoff | The native parent received the linked `beads-task-agent` completion report; this does not prove a subsequent parent inference. |

The run used a dedicated, previously authenticated qualification profile, a synthetic store and private loopback listeners. Both owned server groups and listeners were verified closed. These checks do not cover other host patches or provider routes, compaction, interruption of a running `bd` process, or migrations of operator data. The 2.5.2 archive retains the native-tested runtime and packaged assets; only the packed README and package version metadata change. The final archive is smoke-tested separately, not a second native run.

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
