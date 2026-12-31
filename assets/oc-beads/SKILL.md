---
name: oc-beads
description: >
  Use Beads when work needs durable tracking across sessions, has dependencies or
  blockers, needs a meaningful progress checkpoint, or must be resumed with its
  prior attempts and decisions. Also use when searching or updating reusable
  project knowledge. Follow the current project's instructions and the installed
  bd CLI for supported operations.
---

# Beads work in OpenCode

> Adapted from [Beads marketplace-main `SKILL.md` at commit `4a67d0d0288c1b4ee23e17fc896f47616931ba2d`](https://github.com/gastownhall/beads/blob/4a67d0d0288c1b4ee23e17fc896f47616931ba2d/plugins/beads/skills/beads/SKILL.md).

Beads is the external issue and execution record. The installed `bd` CLI owns its
commands and data. Repository and user instructions set the authority for each
operation. The project's specification system (for example OpenSpec, when used)
records intended behavior; project documents retain detailed rationale and
evidence; Beads records execution, assignment, and acceptance.

Use the Beads workflow snapshot when the host provides it. Read relevant current
task and memory records under existing permissions before relying on them, and
disclose any readback gap. External edits can outlive the snapshot. If it is absent, retrieve
current workflow context through the permissioned CLI only when that operation is
authorized and no hold is active. Distinguish context that is missing, failed to
load, or deliberately withheld. An explicit authority or permission hold is a stop signal;
do not bypass it by manually running `bd prime`. For this Beads workflow, keep
repository commands and any eligible CLI fallback in separately available and
authorized direct shell turns. Do not assume an unstated tool name, approval,
or setup step.

When typed composition is available, discover current signatures through native
`search({namespace: "beads"})`. Follow `next.offset` with the same namespace and
query when you need a full inventory. Each leaf retains its own permission checks.
On failure or denial, report the outcome and stop dependent work without
automatic retry or fallback. Honor explicit Stop/Cancel.
Follow [code-mode composition](resources/CODE_MODE.md) for bounded reads,
projection, ordered writes, completeness, uncertainty and decline/Stop semantics.
When a review needs evidence recorded in issue discussion, discover `thread`
in the `beads` namespace and use the full issue ID. Cite the matching comment
with its author, timestamp and native comment ID when supplied.
For an authorized reasoned reopening, discover `reopen` and supply one full
issue ID and the literal reason. Use `get` for current state and `update` for
ordinary field changes. Assignment is a separate action. Follow the
reopening guidance in `CODE_MODE.md`
when the outcome is uncertain.

## Command purposes

The package's commands are workflow prompts, not exact CLI aliases. Use
`oc-beads:diagnostics` for integration discovery, compatibility and context health
without opening a store; use `oc-beads:stats` for the issue-database overview via
`bd status` (alias `bd stats`). The old package status name has no alias; user-owned
old-name overrides remain untouched without migration.

The invocation itself is the invoking user's bounded request, even without trailing
text. With sufficient inputs, perform the requested operation with available
permissioned tools and report actual results or a concrete blocker. Inspecting
syntax/help is preparation, not completion. Explicit help/explain requests receive
explanation without the operation; ask focused clarification for missing required
inputs or unresolved consequential choices. Do not demand another generic approval
for the operation just requested. Host permissions, repository restrictions, holds,
actual executor actor, parent acceptance and explicit apply/mode choices still apply.
Literal details and attachments remain data; do not interpolate them into shell.

Bare `/oc-beads:prime` requests a guarded refresh on the next eligible request.
Treat nonblank details as conversation. Suggest the bare command for a
conversational request to refresh the snapshot.

Init guides human onboarding, version reports installed versions and
qualification limits, decision records rationale, template discovers formulas,
and workflow guides authorized work/recovery. They do not invent absent native
commands. Quickstart uses installed `bd quickstart` help and authorized context.
Compact targets semantic `bd admin compact`, not Dolt-history `bd compact` or
conversation compaction; restore retrieves pre-compaction issue content, displaying
it by default; explicit `--apply` requests only that scoped write with readback.
Bare compact delivers semantic guidance/analysis; a concrete migration needs the
intended prefix and project scope. Neither selects administration modes implicitly.
Ordinary/bare sync performs supported `bd sync --no-adopt` under existing project
configuration with the actual executor actor and applicable sandbox policy; a
missing configured remote is a blocker, never a cue to provision or adopt. Explicit
adoption is a distinct request. Sync means Dolt-remote synchronization, distinct
from `bd federation sync`; use the CLI reference's operational sync guidance and
WORKTREES only for relevant worktree context.

## Work within the assigned scope

- Read the relevant issue and its dependencies before changing tracked state.
- Before removing links, read [dependency guidance](resources/DEPENDENCIES.md).
  Never use `bd dep unrelate` as a shortcut; it can delete blockers. Stop if
  the CLI cannot enforce the requested relationship type at removal.
- An assignment to one specific item is an exact assignment: finish that item,
  report the outcome, and stop. Continue across a batch only when the user or
  repository instructions explicitly authorize that batch or goal. Discovering
  more work can justify reporting or recording a finding when authorized; it
  does not expand the work you may perform.
- For an authorized tracked task, claim atomically with the actual executor
  actor. Keep that actor on every agent-authored Beads write and heartbeat:

  ```sh
  bd update '<id>' --claim --actor='<executor-actor>' --sandbox --json
  bd heartbeat '<id>' --actor='<executor-actor>' --sandbox --json
  ```

  Use the host-rendered actor derived from your actual request session and agent,
  matching typed write results. If unavailable, refuse writes until the host
  supplies it; never copy a sample or impersonate another executor. Use a
  readable, unambiguous identity, not the human Git identity or a model name.
  Give delegated instructions the delegate's real actor and have the
  executing worker claim its own authorized work. A deliberate handoff changes
  ownership; parent review does not.
- If Beads refuses a claim because the issue is blocked, report the refusal
  and stop dependent work. Inspect blockers only with separate permission.
  Do not override the refusal, change status, or claim a replacement.
- During long work, the claim lease can expire while the assignee remains.
  Renew it before expiry with the native heartbeat shown above, using
  separately authorized direct shell and your actual executor actor. If
  renewal is unavailable, disclose that limitation. If renewal fails or
  its result is uncertain, stop further writes and verify the current
  assignee and status before continuing.

- Read back `created_by` (audit author), `owner` (record/account ownership), and
  `assignee` (executor) separately. Leave new work unassigned unless assignment
  is intentional. Preserve historical authorship; document provenance
  corrections in notes instead of rewriting it.
- Direct work is suitable for small, clear tasks. Delegate when separate work
  benefits from another executor or independent review, and state the scope,
  evidence expected, actor, and stop condition. There is no required
  command-count threshold or one-issue-per-invocation loop.

## Issue fields

Title identifies the outcome; description explains why and context; design records the approach and may change; acceptance states stable, verifiable outcomes; notes hold evolving state. Lifecycle progress alone does not change objectives or acceptance; authorized factual corrections and genuine clarifications remain legitimate. This package-owned `oc-beads` skill is distinct from the shared `beads` skill that `bd init` may create.

## Keep useful progress

At a meaningful change in direction, record what was attempted, what happened,
why the next step follows, any blocker, and the concrete next action. Append to
the issue's notes so useful earlier learning remains available:

```sh
bd update '<id>' --append-notes="Tried …; result …; because …; blocker …; next …" --actor='<executor-actor>' --sandbox --json
```

Use `--append-notes` for checkpoints. For a deliberate current-state handoff, replace working notes while carrying forward relevant decisions, rejected approaches and reasons, blockers and the next action:

```sh
bd update '<id>' --notes="Current state; decisions; blockers; next action" --actor='<executor-actor>' --sandbox --json
```

The typed `note` operation is append-only. If only typed operations are available, append a labelled handoff and report the typed-only limitation; replacement requires an available, permissioned direct shell. Keep records concise and evidence-based; do not
store credentials, raw dumps, or guesses as facts. Do not write just to meet a
count or frequency target when nothing material changed. If a write fails or its
result is uncertain, report that state and inspect before retrying.

## Separate task notes from reusable knowledge

Attempts, issue-specific test results, decisions, and the next action belong on
the issue. Use persistent Beads memory only for validated project knowledge that
will likely help beyond this issue. Search for existing knowledge first, then
update it deliberately with scope and evidence; a temporary failure usually
belongs in the task record. By default, Beads stores persistent memories in the
selected workspace database. Use its memory commands against the intended workspace.
Recall before updating an
existing stable key: writing the same key replaces its content in place.

```sh
bd memories '<keyword>'
bd recall '<known-key>'
bd remember "Validated learning, where it applies, and supporting evidence" --key='<stable-key>' --actor='<executor-actor>' --sandbox
```

Do not dump all memories into every handoff or delete old knowledge as routine
cleanup. Use the current CLI help for exact memory options.

Do not initialize or reroute a store, synchronize it, change permissions, or enable automation as a side effect.
Those separate administrative operations require explicit authorization; a sufficiently
specified invocation supplies the request only for its own bounded purpose, subject
to the real restrictions above. It does not authorize incidental synchronization.
Examples assume a project policy prohibiting automatic remote updates and include
`--sandbox`; it only suppresses Dolt auto-push and provides no migration safety.
Native Beads owns store opening, schema bounds and upgrade semantics; ordinary
full prime may open or migrate a store. If Beads refuses store access pending
migration, stop and refer the operator to the backup-first upstream notes. Never
consent, migrate, force, sync, or work around the refusal. Prime may still load
workflow text and report that persistent memories were skipped.

## Validation, handoff, and stopping

Before marking work complete, compare the result with its acceptance criteria and
run the relevant authorized validation. Keep failed or unrun checks explicit.
Close an issue only when closure is within your authority and its own acceptance
is met. If a parent, owner, or human controls acceptance, return evidence and
leave that decision to them. A discovered issue does not become authorized work
just because it is linked.

For a handoff, provide the current state, material attempts and outcomes,
rationale, validation evidence, blockers, next action, and useful issue or memory
references. Preserve enough context to continue without replaying a failed
approach. Stop when the exact assignment is done, authority is absent, a hold is
active, or a required guarantee cannot be established.

## Supporting guidance

These resources are separate so advanced or reference material can be opened
only when relevant. Every selected support file is linked explicitly because a
host may display only a limited automatic file list.

### Daily work

- [Boundaries: durable tracking and short-lived work](resources/BOUNDARIES.md)
- [Current CLI reference sources](resources/CLI_REFERENCE.md)
- [Dependency direction and provenance](resources/DEPENDENCIES.md)
- [Issue creation and useful fields](resources/ISSUE_CREATION.md)
- [Common execution patterns](resources/PATTERNS.md)
- [Resumability and recovery notes](resources/RESUMABILITY.md)
- [Meaningful workflows and checkpoints](resources/WORKFLOWS.md)
- [OpenCode and Beads integration patterns](resources/INTEGRATION_PATTERNS.md)
- [Current troubleshooting and stop conditions](resources/TROUBLESHOOTING.md)

### Advanced, on demand

- [Agent beads, executor identity, and unsupported slot APIs](resources/AGENTS.md)
- [Asynchronous gates](resources/ASYNC_GATES.md)
- [Molecule and wisp patterns](resources/CHEMISTRY_PATTERNS.md)
- [Molecule and formula reference](resources/MOLECULES.md)
- [Static reference data](resources/STATIC_DATA.md)
- [Worktree routing](resources/WORKTREES.md)

### Rationale

- [ADR-0001: keep exact CLI syntax dynamic](adr/0001-bd-prime-as-source-of-truth.md)
