# Troubleshooting and stop conditions

> Curated replacement for [Beads marketplace-main `TROUBLESHOOTING.md`](https://github.com/gastownhall/beads/blob/4a67d0d0288c1b4ee23e17fc896f47616931ba2d/plugins/beads/skills/beads/resources/TROUBLESHOOTING.md). Legacy repair examples are not carried forward where they imply setup, server changes, or automatic repair.

## Context is absent, failed, or withheld

First identify which state actually occurred. If no context was provided, retrieve
current CLI context only when permitted and no hold is active. If retrieval
failed, report the error and preserve the task's last known state. If a compatibility check or explicit
permission restriction withheld context, stop; do not run `bd prime`, a different
CLI surface, or another agent as a bypass.

## A command or flag is unknown

Use `bd --help` and `bd '<command>' --help` to inspect the installed CLI. Do not
guess a flag from an old example, invoke a similarly named command, or assume an
MCP interface. If a workflow depends on an unavailable command, explain the
limitation and use a documented replacement only when it preserves the needed
semantics. The specialized `bd agent` and `bd slot` commands are absent from the
inspected CLI; see [AGENTS.md](AGENTS.md).

## Compact operation and authority

`oc-beads:compact` guides semantic issue compaction with `bd admin compact`.
`bd compact` squashes Dolt history and is a different operation; neither means
conversation compaction. A bare invocation delivers a useful semantic guide or
analysis artifact. A sufficiently specified semantic apply request supplies its
bounded authority and does not need another generic approval. Clarify missing
scope, targets or consequential choices; preserve actual host/project restrictions
and inspect applicable installed help before action.

Prefer the agent-driven analyze/apply path. `--analyze` may return plain text
even with `--json`. If embedded mode refuses `--apply`, stop and report the
refusal. Never substitute `bd compact`.

`--auto` sends issue content to an
external AI provider; `--dolt` performs storage garbage collection rather than
semantic summarization. These modes each require separate explicit authority;
ordinary compact approval selects neither. Always supply explicit `--actor`
for admin compact, which has its own local default of `agent`; do not inherit
that default or the human Git identity.

In the inspected Beads 1.3.1 help, admin compact's Usage/flags identify the semantic
operation but its examples still say `bd compact`. Its discard wording also
conflicts with restore's snapshot description. Do not copy those stale examples
or promise reversibility from that conflicting help. Report the uncertainty and
use applicable help and explicit authority for a future actual request. Do not
execute administration to validate this prose or repair upstream behavior.

## Store, migration, or routing problem

If the CLI reports no store, an outdated schema, an unexpected location, or a
redirect, do not initialize, migrate, reroute, repair, or synchronize it
automatically. Preserve the diagnostic and ask the authorized owner to choose a
supported recovery. The plugin's context guard is not permission to bypass the
same restriction through a shell command.

If Beads requires schema migration consent, report the native detail and defer the one-way
upgrade to the operator. The operator backs up outside `.beads/` with the
existing CLI before upgrading, coordinates shared clients, and designates one
migrating clone per synced database. `bd migrate schema` gives consent without
another prompt. `BD_ALLOW_MIGRATE` and `BD_ALLOW_REMOTE_MIGRATE` give standing
consent on their respective routes. Leave them unset during routine use and
never enable them in response to the refusal. A recorded CLI version describes
CLI provenance only. Base any store-access claim on actual operation results,
and treat a skipped-memories notice as partial prime output. [Beads 1.4.0 upgrade notes](https://github.com/gastownhall/beads/releases/tag/v1.4.0)

## Permission denial or external access prompt

Respect the decision. Do not switch to another tool, path, or identity to obtain
the same denied result. If a referenced guidance file is unreachable, state that
and continue only if the remaining task can be done safely and accurately.

## Empty result, failed read, or uncertain write

An empty successful query differs from an error. Report the actual result, not
the exit code alone. After a timeout or interrupted write, inspect the issue or
memory before retrying; the write may have landed. For an uncertain comment,
check the issue's comment list with separately authorized access. For an
uncertain release, check the issue's current status and assignee with separately
authorized access. Do not blindly repeat a write.

## Lost claim or blocked task

Read the current assignee, status, and lease before continuing. If another actor
owns it or the claim was reclaimed, stop writes and coordinate a deliberate
handoff. Never force-reassign yourself or fall back to the human Git identity.
Record unresolved acceptance, missing evidence, and the next authorized action
in the handoff.

## Deletion and identifier migration

A sufficiently specified deletion invocation requests that bounded deletion.
Compare the preview with the authorized IDs. A cascade can delete an ordinary
blocking dependent, not just children. If the preview lists only totals, use
permitted issue and dependency reads to identify every deletion and orphan.
If membership remains unknown or exceeds the request, explain why and stop.
Do not try a destructive call to find out or substitute a different mutation.

Bare rename-prefix delivers the advertised migration/reference-impact explanation.
A concrete migration requires a desired prefix and project scope; a fully scoped
migration request supplies its bounded authority without another generic approval.
Preview the affected set first. Afterward compare representative IDs and edges
with their prior state. Inspect text references separately: a successful rename
does not prove prose was rewritten. Report remaining old IDs and sampling limits.
Do not infer a prefix, migration or collateral rewrites. Real restrictions and
missing inputs still block; the invocation never bypasses permission or a hold.
