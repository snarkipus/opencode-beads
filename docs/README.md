# Documentation index

## Start here

- [Install and verify the plugin](../README.md#installation), then [try a read-only request](../README.md#first-use).
- [Upgrade from 2.x](user-guide.md#upgrading) or [check which hosts work with an older release](user-guide.md#historical-host-compatibility).
- [Choose a workflow](user-guide.md#workflows-and-commands), [configure the plugin](user-guide.md#plugin-options) or [delegate an issue](user-guide.md#task-agent).
- [Troubleshoot by symptom](user-guide.md#troubleshooting) or [interpret a diagnostics report](diagnostics.md#reading-the-report).

For maintainers: [Canonical specs](#canonical-specs) · [OpenCode integration](opencode-sdk-contract.md) · [Compatibility evidence](compatibility-evidence.md)

## Where each kind of truth lives

| Kind | Home | Authority |
| --- | --- | --- |
| Intended behavior | Canonical specs under `openspec/specs/` | **Normative.** Change it only through an owner-approved OpenSpec change. |
| Design rationale | Archived changes under `openspec/changes/archive/` | Explains decisions at the time; does not override the specs. |
| User guidance | [README](../README.md), [user guide](user-guide.md) | Explains current behavior to people using the plugin; must agree with the specs. |
| Shipped agent guidance | [`assets/oc-beads/`](../assets/oc-beads/SKILL.md) | Loaded into OpenCode at runtime. Treat changes as behavior, not ordinary docs edits. |
| Reference facts | [OpenCode integration reference](opencode-sdk-contract.md), [Beads artifact policy](beads-artifact-policy.md) | Pinned upstream interfaces, sources and implementation mapping; not product rules. |
| Qualification evidence | [Compatibility evidence](compatibility-evidence.md), with links to the original runs | Records which configurations and behaviors were actually tested, not what the plugin admits. |
| Live execution status | Beads (`bd`) | Assignment, progress, acceptance and closure; do not duplicate it as mutable state in specs or guides. Dated acceptance evidence remains in historical records. |

For intended product behavior, the canonical specs are authoritative. These homes
answer different questions; they are not a ranking that overrides observed facts
or execution authority. Correct inaccurate explanatory prose within the assigned
scope, but never rewrite historical evidence or invent an upstream API to make it
agree with a spec. A mismatch between the spec, implementation, SDK facts or test
results must be reported with its evidence for disposition. Changing the accepted
behavior requires an owner decision; a product requirement never grants dispatch,
publication or activation authority.

## Canonical specs

- [workflow-access](../openspec/specs/workflow-access/spec.md): commands, skill, diagnostics, permissions and actors, host admission, workflow snapshots and the documented snapshot-recovery deficiency.
- [work-continuity](../openspec/specs/work-continuity/spec.md): checkpoints, knowledge, recovery, compaction responsibilities, honest persistence and typed daily-loop composition.
- [upstream-review](../openspec/specs/upstream-review/spec.md): upstream source comparison and review disposition.

## Current documents

### Human user and maintainer guides

- [User guide](user-guide.md): installation details, options, upgrading, context, native store behavior, workflows, task agent, compatibility and troubleshooting.
- [Diagnostics reference](diagnostics.md): normal/details/help views, row sources and states, remedies, instruction scope, hooks and native boundaries.
- [OpenCode integration reference](opencode-sdk-contract.md): pinned host interfaces and where the adapter uses them.
- [Beads artifact policy](beads-artifact-policy.md): what is and is not taken from upstream Beads, and the `bd` contract check.
- [Native release probe](native-release-probe.md): opt-in canary runbook for maintainers.
- [Compatibility evidence](compatibility-evidence.md): measured coverage and exclusions behind the current compatibility claims.

### Shipped agent guidance

Packaged under `assets/oc-beads/` and loaded by OpenCode agents at runtime rather than maintained as human onboarding prose:

- [`assets/oc-beads/SKILL.md`](../assets/oc-beads/SKILL.md): packaged `oc-beads` skill entry.
- [Code-mode guidance](../assets/oc-beads/resources/CODE_MODE.md): typed `beads` namespace composition and recovery rules.
- [Troubleshooting guidance](../assets/oc-beads/resources/TROUBLESHOOTING.md): agent-side compact, restore, and recovery guidance.

Archived OpenSpec designs explain past decisions. Superseded qualification and
review records remain in Git history, not in the current documentation tree. See
the [release checklist](releasing.md#checklist) for retention.

## Native harness onboarding

- Codex uses the shared `.agents/skills/beads` skill, `.codex/hooks.json` and the enabled native hooks feature. Review/trust the exact repo hook hashes through Codex's normal trust mechanism; do not use a blanket hook-trust bypass. For ordinary orchestrated work, retain user config so its hash-scoped trust records load, while selecting model/effort and assignment authority explicitly. `--ignore-user-config` is for deliberately isolated runs, not proof of complete native hook onboarding.
- Claude Code uses its installed Beads plugin for the skill, command resources and lifecycle context. When authentication HOME differs from plugin-install HOME, pass `--plugin-dir` for the verified existing plugin directory; do not copy credentials, install duplicate hooks or infer loading from `bd setup claude --check` alone.
- Verify actual hook/context delivery and one scoped CLI operation in a fresh harness run. Setup checks prove file/config presence, not execution. Full Beads capability remains available; task-specific read/write/claim/closure limits come from the assigned Bead and dispatch. Native hook output and historical memories do not expand those limits or transfer parent acceptance.
