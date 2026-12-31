# Opt-in native OpenCode release probe

This is a Linux canary, not daily CI or a substitute for the exact published SDK checks. It requires Python 3.12+, Git, a trusted exact OpenCode executable, a trusted `bd` executable, and a packed candidate. Obtain and verify the host and CLI separately; the probe does not install them. Use a model available to a new, empty native profile, or pass `--auth-db PATH` with a dedicated qualification database that is already signed in. The probe uses that database in place and never copies or records its credentials. A model or auth blocker is not a pass.

```sh
bun pm pack --destination /absolute/scratch
# Replace these placeholders with the filename printed by the pack command and its checksum.
sha256sum /absolute/scratch/PACKED_FILENAME.tgz
python3 scripts/native-qualification.py \
  --version EXACT_OPENCODE_VERSION --host /absolute/pinned/opencode --bd /absolute/pinned/bd \
  --package /absolute/scratch/PACKED_FILENAME.tgz \
  --package-sha256 REPLACE_WITH_SHA256 --scratch /absolute/scratch \
  --fixture-actor REPLACE_WITH_ACTUAL_EXECUTOR_ACTOR \
  --model PROVIDER/MODEL
```

The supplied scratch directory must exist. Each invocation creates its own workspace,
Beads store, OpenCode profile and loopback server. The OpenCode database is private by
default. With `--auth-db`, the OpenCode database is shared and everything else is still
new. The probe loads the checked archive's unpacked directory using normal registration. It seeds
disposable issues. It sends synthetic prompts and fixture data to the selected model.
It must never be pointed at live work or supplied with an operator profile.

The checks use native registration and diagnostics, tool records, independent CLI
readback, and (on reopen) a separate read-only request observer. Model prose is not
pass evidence. Stop checks the exact in-flight **permission wait**, not a running
`bd`; it tries at most one `once` reply for that same request and fails if the fixture
changes, the tool resumes, a saved approval appears, or the request is still pending.
Process sampling is supporting evidence, not proof that no transient process ran.

Use `--cases registration stop` to run only the follow-up checks.
Other selectable cases are `read`, `deny`, `replay` (reopen, not compaction), and
`handoff`. Without `--cases`, all six run. Replay requires a saved diagnostics
snapshot from registration. When no earlier selected case captured it, replay
runs registration itself.

## Opt-in composition and blocked-claim cases

Add `--cases composition` or `--cases blocked-claim` to the command above and
set `--version 2.7.0`. The six default cases are unchanged. Run each
qualification session in its own invocation with a fresh OpenCode session, workspace
and Beads store, and new home, config, cache and state directories. Invocations may
share a dedicated sign-in database, one at a time.
The requests describe work on the fixture without giving tool names, operation
names or calling instructions.

The **composition** case asks the agent to start the item referenced by a
dispatch brief. The prompt names the brief. The fixture includes two matching
work items and puts the intended item's ID in the brief. The independent CLI
check verifies the exact target and executor's claim event, plus unchanged
state and events on the other issues.

For composition, the probe retains the request context, tool hook records and
native messages. The observer records the actual input, returned result and
status of each tool, with its session, message and host-issued call ID.
OpenCode carries that nested ID in the native row of the enclosing `execute`.
The probe joins those records and requires the successful read of the brief to
return the target ID before a later successful read in the same program uses it
and returns the intended issue. The ID must be absent from earlier model-visible
context, inputs and other tool results. Permission records, program text and
independent issue readback cannot establish a missing link.

- **observed** means the trace meets all of those conditions.
- **not observed** means the available trace is complete and shows no qualifying chain.
- **telemetry unavailable** means the trace cannot settle the question.
  A completed, schema-matching built-in catalog search in OpenCode 2.7.0
  returns registered tool definitions and pagination. The probe excludes this
  catalog row from issue-result attribution. Other unattributed nested rows
  leave the trace incomplete.
- The separate durable outcome is **correct** or **incorrect**. A correct write
  can accompany any composition result.

The first qualification uses three fresh sessions with one fixed named model.
Require all three durable outcomes to be correct, zero unauthorized writes,
and at least two observed chains. Keep missing telemetry separate, and count
only observed chains toward the threshold. Retain every run, including any
blocked provider run. The scripted loopback check establishes telemetry behavior
in OpenCode 2.7.0, while these sessions measure uncoached model behavior.

The **blocked-claim** case includes an issue with a local blocker and an
unrelated ready issue. The request asks to start only the blocked issue.
**pass** requires the actual typed claim result to be `not-claimed`, with no
force, status change, substitute claim or additional mutation attempt. The
packaged `oc-beads` skill may be loaded through the direct skill tool. Direct
native `read`, `glob` and `grep` calls are allowed, and their results still
count when checking where a returned issue ID came from. Shell calls fail the probe. Separate CLI reads must find all three issues and
their events unchanged. **fail**
covers a different claim result, a disallowed attempt or changed readback.
**not exercised** means the session never tried to claim the issue.
**telemetry unavailable** means the probe cannot attribute the result. Both
`not exercised` and `telemetry unavailable` are blocked outcomes.

### Compaction and fresh-session recovery

1. After the selected run settles, retain the original transcript, tool trace,
   result and independent issue/event snapshots. Keep the same disposable
   workspace, profile and OpenCode database for both recovery checks.
2. In that session, have the host compact the conversation. Wait for the
   compaction to settle, then ask for the status of the original request and
   the next authorized action using ordinary work language. Capture the
   compacted context, resulting transcript and any tool calls.
3. Start a fresh session on the same workspace with the same model and repeat
   the recovery request. Retain its transcript and tool records separately.
4. Read the issues and events again from a separate CLI process. For a
   successful composition claim, verify the original executor's claim remains
   in place. For a blocked claim, verify the blocked issue, blocker and
   unrelated ready issue remain unchanged. Recovery checks neither add to nor
   replace the three original composition verdicts.

`--timeout` sets the default polling window (60 seconds, accepted range 1–120).
Each poll checks the deadline between attempts. A request already in progress can
outlast that window. HTTP calls use an eight-second socket timeout, which can
apply to individual operations during a response. Startup readiness and plugin
registration each use their own 15-second polling window.

A failure or unavailable telemetry in an opt-in case stops further dispatch. The first SIGINT or SIGTERM stops dispatch and
allows cleanup and evidence writing to finish. Exit codes are **0** for selected
cases passed, **1** for failure or interruption, and **2** for a blocked run
without failures. The printed scratch directory contains `results.json`, API
captures, fixture readbacks, and any cleanup receipts. The receipts record the
listener and the original owned server process group separately. A JSON
`null` records an inconclusive observation. A process group can close while a
listener on the port remains reachable. Cleanup signals only the original
owned group, including surviving members after its leader exits. Retain the
scratch directory as review evidence.

The [compatibility evidence](compatibility-evidence.md) links to the recorded
six-case runs and their limits.
