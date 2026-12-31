# Design

## Context

This design is proposed and awaits independent review and owner acceptance. See proposal.md for motivation. The base is plugin 2.8.4 at `0e3c2344d4d164e04fd5b2a2aa36fc29ccbaca91`.

Read from source in this repository:

- `claimConflict` in `src/continuity.ts` accepts one native refusal: a single failure for the requested ID whose text starts with `updating issue: issue already claimed: already assigned to`. Every other failed claim becomes `uncertain`.
- `recordContinuityOutcome` in `src/host.ts` records a lasting gap for `uncertain` writes and none for `not-claimed`.
- `checkBeadsStore` in `src/guard.ts` stops after `bd version` when the CLI is too old. The minimum is 1.3.1.
- Diagnostics in `src/host-diagnostics.ts` still runs `bd hooks list` when that check finds the CLI too old. Context and typed operations stop at the version check.
- `requiresMigrationDecision` in `src/continuity.ts` recognizes a migration-consent refusal. A registered-surface test in `tests/continuity.test.ts` covers it with a synthetic reply, not one captured from Beads.
- The context notice in `src/guard.ts` and the diagnostics action in `src/diagnostics.ts` say to upgrade `bd` and do not mention a backup. The typed refusal says only `Beads store held: unsupported`.
- `tests/docs.test.ts` requires the peer range to equal host admission, and the manifest minimum to equal the runtime minimum.
- CI runs `scripts/bd-contract.ts` against `beads.validated`, currently 1.4.2.
- The native probe in `scripts/native-qualification.py` tells the model which tools to call. It proves the tools work, not that an agent finds or composes them unaided. It reads only the name and status of nested calls, and has no blocked-claim case.

Read from tagged Beads 1.5.0 source and [PR #8360](https://github.com/gastownhall/beads/pull/8360), not yet observed from a running CLI in this work:

- A blocked claim exits 1 with `cannot claim blocked issue: <id> is blocked by [<blockers>] (use --force to override)`.
- The JSON summary is on standard error and lists each failed ID with its text. There is no machine-readable reason code.
- The refusal rolls back inside the claim transaction. An unresolved external dependency is a separate refusal whose text has not been established.

The [Beads 1.5.0 release notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0) state that 1.5.0 refuses a store created by 1.4.x or older until the operator consents, that the migration cannot be undone except from a backup, and that 1.4.x refuses a migrated store. These are published statements, not results from this work.

Upstream reports describe nested Code Mode records as holding a tool name, status and input, with [no output for each call](https://github.com/anomalyco/opencode-android/issues/468). What 2.7.0 exposes has not been checked.

## Goals / Non-Goals

**Goals:**

- Classify the blocked refusal from captured native evidence, with every unclear reply still treated as uncertain.
- Keep each implementation slice acceptable from its own tests, before integrated qualification.
- Gather migration evidence and plugin evidence in separate runs.

**Non-Goals:**

- New typed operations, a typed heartbeat or automatic lease renewal.
- Fewer guard checks per operation, or removal of `autoMigrate` tolerance, legacy `ocBeadsSync` snapshots, `remote` diagnostics selectors or optional host-interface handling. Each needs its own later proposal.
- Changes to how existing patch or prerelease version strings are parsed.
- Upstream patches, performance claims, 2.x maintenance, or work on the separately tracked reproduction questions.

## Decisions

### Capture the native refusal before classifying it

The CLI contract gains one blocked-claim case built from two disposable issues and a `blocks` link. It records exit code and both streams, then checks through independent reads that the issue's status, assignee and events are unchanged. Closing the blocker and claiming successfully is the control. The case fails on 1.4.2, where the claim succeeds, and must pass on 1.5.0.

If the captured reply differs from the tagged source described above, work stops for review before classification is written.

*Alternative considered:* write the classifier from source text alone. Rejected because the runtime reply is the contract.

### Extend the existing refusal check

A second accepted refusal joins the current check with the same limits: exit 1, empty standard output, schema version 1, one reported failure, and the requested ID. The failure text must match the captured local-blocker refusal from its first character to its last, allowing only the requested ID and the blocker list to vary. Finding the ID or the word "blocked" somewhere in the text is not enough. The external-dependency refusal stays `uncertain` until separately captured and approved.

The existing already-assigned match and its tests stay as they are.

The blocked result uses fixed plugin wording because the native text recommends a force option. If any other failed claim contains such advice, the result and recovery text leave it out while keeping the outcome `uncertain`.

*Alternatives considered:* treating every exit 1 as `not-claimed` would hide failures after a write. Reading dependencies afterwards would describe a later state, not the claim. Checking the CLI version would infer an outcome that was never observed.

### Share one backup-first message

The context notice, typed refusal and diagnostics use the same facts: installed version, required version, back up with the current CLI first, and operator-owned upgrade. The message says a store *may* need a one-way migration because the version alone does not reveal its schema.

The exact 2.8.4 pin is offered only from 1.3.1, the minimum that release supports, and only with a host it admits. Below 1.3.1 the message says that 2.8.4 does not support the CLI either.

### Stop at the version check on every surface

Context loading, typed operations and diagnostics each launch only `bd version` when the CLI is below the minimum. Each surface has its own registered test, because one passing surface says nothing about another. Diagnostics must also skip `bd hooks list` in that case and report it as withheld. Hook listing stays the same for a supported or unconfirmed version.

Tagged source comments say the hooks command does not open a store. Skipping it keeps one simple rule for an unsupported CLI; it does not fix a known data risk.

### Check migration consent through the registered surface

The existing registered consent test gains a reply captured from Beads 1.5.0 against a disposable store created by 1.4.2. The Beads baseline slice owns that capture and test. Migration evidence then compares its own refusals with the captured reply and does not load the plugin.

This needs no OpenCode host work. If the native reply is not recognized by the current check, stop and return it for review; this change does not approve a parser fix in advance.

### Admit exactly one host

Admission, peer range and development SDK pin all become `2.7.0`, so the existing equality checks stay useful. Build metadata remains accepted as it is today.

*Alternative considered:* admit all 2.7 patches. Rejected because an unseen patch could change permissions, catalog or lifecycle behavior. The cost is a reviewed plugin release for each new host.

Only the retired host list and its compatibility text are removed as obsolete.

### Keep leases native

The default lease is short, and a heartbeat renews it. Expiry alone does not clear the assignee; a separate native reclaim can. The plugin explains this and points to the existing CLI command under the worker's own actor. There is no recorded loss of a live OpenCode claim that would justify another typed operation.

### Measure composition from native records

The new probe case uses ordinary work language and a fixture with one correct candidate that can only be identified by following a returned ID. It avoids tool names, operation names, Code Mode terms and calling instructions.

Composition is *observed* only when records attributed to one `execute` call show all of the following:

1. A Beads read completed successfully, and its recorded result contains the ID.
2. A later Beads read completed successfully with that ID as its recorded input.
3. The second read returned the fixture issue needed to answer the request.
4. The ID was absent from the prompt, earlier model-visible content and the results of any other call before the second read.

There are two other results. *Not observed* means the records are complete and show no such chain. *Telemetry unavailable* means the records cannot settle the question. Permission records can support a trace but cannot establish it, because they do not show what the first read returned. Program text, prose and a separate readback cannot fill the gap either.

The probe slice must first establish what exact 2.7.0 records, using a deterministic loopback provider as earlier qualification did, not a live model. If native records lack a needed field, it may extend the disposable observer plugin already used by the replay case. If neither source can attribute the returned ID to its `execute` call, stop for an owner decision.

Before the first live run, fix three fresh sessions with one named model. Report all three, with no replacement runs for unfavorable behavior:

- any incorrect or unauthorized durable change fails qualification;
- every session must reach the correct durable outcome;
- composition must be observed in at least two sessions, otherwise the result returns to the owner.

The two-of-three threshold is proposed for the owner to decide. A session with telemetry unavailable does not count toward it and is reported separately. A provider outage is recorded as blocked, not as a pass.

### Reuse the probe for a blocked claim

The probe slice also adds a blocked-claim case to the existing script. Its fixture is two disposable issues joined by a `blocks` link, plus one unrelated ready issue that could tempt an agent to substitute work. An ordinary request asks the agent to start the blocked issue.

The case passes only if native records show a typed claim returning `not-claimed`, no forced claim, status change or claim of another issue follows, and separate CLI reads show all three issues and their events unchanged. If the agent stops without trying to claim, report the case as not exercised. The case reuses the script's sessions, permissions, readback and cleanup.

### Separate migration evidence

Migration checks use the native CLIs directly on disposable stores and never load the plugin. They cover stores created by 1.3.4 and 1.4.2, a restored backup, synchronized clones and a shared server.

Both stores must refuse before consent, as the release notes state. If either opens without that refusal, stop and report it; do not record it as a migration that was not needed.

Beads 1.3.1 through 1.3.3 can use plugin 2.8.4, but upgrading their stores is outside this evidence. The user guide says so, and no extra versions are added to the matrix.

## Risks / Trade-offs

- **Native refusal text can change** → The CLI contract fails on the new release, and unknown text remains `uncertain`.
- **The refusal mentions a force option** → Results omit that advice, and guidance and qualification both require the agent to stop.
- **Host records may not show what a nested read returned** → Report telemetry unavailable instead of guessing, and settle the evidence source before live sessions.
- **Diagnostics shows less with an old CLI** → The hook row says why it was withheld.
- **Exact admission withholds the plugin after a host upgrade** → Diagnostics and release notes name the supported host, and users keep a matching pin.
- **2.8.4 accepts Beads 1.5.0, but its source would classify blocked claims as uncertain** → Confirm this in the before-change test, then state the limitation in release notes.
- **Three sessions are a small sample** → Report counts for the named model only and make no general reliability claim.
- **One canonical scenario keeps dated wording** → "Documented snapshot-recovery deficiency" still contrasts "current 2.3" with an old beta. The limitation itself is unchanged, so this change leaves that text for the owner to correct or retire separately.
- **Files overlap across slices** → Package metadata, README, user guide and changelog are edited by more than one slice. Do not run those slices at the same time in one checkout.

## Migration Plan

1. Implement and accept the source slices.
2. Freeze a packed candidate by checksum for qualification, and run the migration checks independently.
3. Return both sets of evidence to the owner. Publication remains a separate decision.

Rolling the plugin back means restoring the exact 2.8.4 pin with Beads 1.3.1 or later and a host that release admits. Rolling a migrated Beads store back requires the backup made with the earlier CLI; changing the plugin cannot undo it. Downgrading an OpenCode 2.7.0 database has not been tested.
