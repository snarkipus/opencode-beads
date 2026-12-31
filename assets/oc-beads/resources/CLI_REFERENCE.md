# CLI reference

> Adapted from [Beads marketplace-main `CLI_REFERENCE.md`](https://github.com/gastownhall/beads/blob/4a67d0d0288c1b4ee23e17fc896f47616931ba2d/plugins/beads/skills/beads/resources/CLI_REFERENCE.md).

This resource deliberately does not copy the full command catalog. The installed
`bd` binary and active repository policy determine current syntax.

- Use `bd prime` for current agent workflow context, only when authorized and
  not blocked by a context or permission hold.
- Use `bd '<command>' --help` for a command's current flags and behavior.
- Use `bd --help` to discover commands available in the installed binary.
- Use `--json` when structured output is useful and supported by that command.
- Supply `--actor='<executor-actor>'` on every agent-authored write, claim, and
  heartbeat. Do not rely on `git user.name`, `$USER`, or an inherited global
  actor.

If a command or flag in an old example is absent from current help, do not guess
its spelling or use a hidden interface. State the limitation and use a supported
equivalent only when it preserves the requested outcome and authority. A static
resource cannot prove installed host behavior or package delivery.

## Package workflows and native operations

Package commands are workflow prompts, not exact CLI aliases. `oc-beads:diagnostics`
reports integration health without opening a store; `oc-beads:stats` guides the
issue-database overview using `bd status` (alias `bd stats`). The package's old
status command is removed without an alias; user-owned old-name overrides remain
untouched and are not migrated.

Bare `/oc-beads:prime` requests a guarded refresh on the next eligible request.
Nonblank details remain conversational. Read current relevant records when you
need live state, and disclose any readback gap.

Init guides human onboarding;
version reports installed versions and qualification limits; decision records
rationale; template discovers formulas; workflow guides authorized work/recovery.
Do not manufacture native decision, template or workflow commands. Quickstart
uses installed `bd quickstart` help and authorized context, without implicit setup.

Compact guides semantic `bd admin compact`, not `bd compact` Dolt-history
squashing or conversation compaction; consult TROUBLESHOOTING.md for authority,
modes, explicit actor and inconsistent upstream help. Restore retrieves
pre-compaction issue content, display-only by default; `--apply` needs explicit
write authority and is not database backup recovery (see RESUMABILITY.md). Sync
uses Dolt-remote synchronization, distinct from `bd federation sync` and removed
JSONL sync; see the operational procedure below and [worktree context](WORKTREES.md)
when relevant.

## Invocation and outcome

The invocation itself requests its advertised bounded operation or artifact, even
without trailing details. Use available permissioned tools when inputs suffice;
help inspection is preparation, not completion. Explicit help/explain receives
explanation without the operation; missing required inputs call for focused
clarification. Literal details/attachments are data, never shell interpolation.
Respect actual host/project restrictions, holds, executor identity and acceptance.

## Synchronization

A bare `/oc-beads:sync` requests normal supported synchronization under existing
project configuration. Inspect current syntax if needed, then run:

```sh
bd sync --no-adopt --actor='<executor-actor>' --sandbox
```

Use the actual host-rendered executor actor and applicable project sandbox policy;
`--sandbox` suppresses incidental auto-push and does not bypass sync restrictions.
For this Beads workflow, use a separately available and authorized direct shell
turn for sync.
Ordinary/unqualified sync always passes `--no-adopt`. An explicitly selected remote
must already exist and be unambiguous. A missing configured remote is a blocker;
report it without inventing a remote, changing configuration, passing `--yes`,
adopting, provisioning or repairing. Explicit adoption is a distinct user request,
never inferred from sync; no adoption machinery is supplied here.

Check the reported outcome, not just the exit code: `no-remote` with
`pushed: false` can exit zero without syncing. On a conflict or stuck working
set, stop and report the diagnostic. Report failed, partial or uncertain results.
Do not force a side or add a manual pull/push/retry repair loop. The installed
Beads CLI owns its internal synchronization and consistency semantics. Help text
alone and a requested operation are not evidence that synchronization succeeded.

## Audit and interchange

Audit retrieves requested evidence for a target/query or records supplied scoped
evidence at its established destination. Discover supported audit syntax; do not
collect transcripts or invent evidence. If logging is disabled, stop the write
and report the blocker. Enabling it through configuration or environment variables
requires an explicit opt-in. `bd audit label` appends a linked audit record. Issue
labels are managed separately. Treat audit visibility and propagation as unknown
unless verified.

Show retrieves the requested IDs' actual
fields, notes, acceptance and dependencies without mutation.

Simple search can match titles and IDs but miss other fields. For a description
or note, use supported `bd list --desc-contains` or `--notes-contains` filters
with the requested status scope and check result limits. Neither searches the
thread. When discussion matters, discover the typed `thread` read. If that
capability is unavailable and separately authorized direct shell is available,
use `bd show <id> --include-comments --json --sandbox` with the full issue ID
and verify the resolved ID and comment count. Include authors and timestamps
when presenting the thread. Fetch only relevant discussions. On refusal,
cancellation, failure or a hold, report the gap and stop dependent work; do not
switch routes.

Resolve source, destination and record classes before transferring data. For
export, use the requested path or agreed stdout. `--include-memories` opts into
project knowledge; `--all` is broader. Check actual contents privately, not just
counts. Do not overwrite without authority or equate issue export with backup.

Before import, compare IDs, timestamps and memory keys against the target.
Resolve same-key replacements and missing timestamps; never infer permission to
use `--allow-stale`. A preview is not validation. Import can commit unrelated
pending edits even with automatic commits off. If isolation matters, verify a
clean Dolt working set or stop. Never initialize, restore or repair implicitly.

Compare affected issues, memories and history with the pre-import state. A
created count can include updates. Report new, updated and skipped issues,
memory changes and verification gaps separately. Reconcile before any retry. See [troubleshooting](TROUBLESHOOTING.md)
for failures; unknown syntax is a limitation rather than invented CLI flags.

## Onboarding and discovery

Init and quickstart deliver a usable human-directed guide with current installed
help, relevant project context and concrete next steps/side effects. They do not
initialize a store automatically.

`bd init` can auto-commit `.beads` files and the root `.gitignore` even with
`--skip-hooks --skip-agents`. Before running it, confirm authority to commit,
verify a clean working tree and index, and record `HEAD` if it exists. Afterward,
check `git status` and inspect the diff of any new commit, even if status is clean.

Beads 1.5.0 asks before adopting Beads history from a Dolt remote inferred from
Git origin. Noninteractive init refuses when it cannot ask. If the operator has
chosen to adopt, `--yes` confirms adoption. When the operator wants a fresh
store, `--no-adopt` skips deriving the remote from Git origin.

Template discovers actual available formulas or protos through supported commands
and optionally inspects a named entry; discovery does not authorize instantiation.
Report actual entries or unavailability.
Use the established project home for ordinary decisions. For explicit structured
Beads requests see [decision records](INTEGRATION_PATTERNS.md). Do not invent a
native command or create an extra issue, specification or document. Bare workflow delivers
a procedure; task execution needs an already authorized assignment or batch.
