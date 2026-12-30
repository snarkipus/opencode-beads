# opencode-beads user guide

User reference for `@snarkipus/opencode-beads` on OpenCode V2 and
Code Mode, expanding on the [README](../README.md). Normative behavior is
defined by the canonical specs listed in the [documentation index](README.md);
this guide covers current operation first and preserves historical upgrade and
compatibility records where needed.

- [Installation details](#installation-details)
- [Plugin options](#plugin-options)
- [Upgrading](#upgrading)
- [Why not `bd setup opencode`](#why-not-bd-setup-opencode)
- [Context injection](#context-injection)
- [Native Beads store behavior](#native-beads-store-behavior)
- [Workflows and commands](#workflows-and-commands)
- [Typed operations and permissions](#typed-operations-and-permissions)
- [Task agent](#task-agent)
- [Customization and removal](#customization-and-removal)
- [Compatibility](#compatibility)
- [Tracking upstream Beads](#tracking-upstream-beads)
- [Troubleshooting](#troubleshooting)
- [Earlier releases](#earlier-releases)

## Installation details

Install the [`bd` CLI](https://github.com/gastownhall/beads/blob/main/docs/getting-started/installation.md) once on the host, then run `bd version` to confirm the installed version. In a project without a Beads workspace, run `git init` if needed, then `bd init`. `bd init` owns project initialization and creates the canonical shared Beads skill at `.agents/skills/beads`, which OpenCode discovers. It also writes a minimal Beads section to `AGENTS.md` that points to `bd prime`, the same pointer Beads gives Claude Code in `CLAUDE.md`. The plugin additionally owns its packaged `oc-beads` skill; it does not write startup files or change `.agents/skills/beads/SKILL.md`. The plugin does not install or upgrade `bd`.

An exact version pin such as `"plugins": ["@snarkipus/opencode-beads@2.8.4"]` is recommended. To follow stable releases, use `"plugins": ["@snarkipus/opencode-beads@latest"]` and check the resolved version before upgrading. Update the pin explicitly when upgrading; an unpinned entry is less reproducible. OpenCode 1.x plugins are not supported; use 0.10.x or earlier there.

After installing, `opencode debug agents` lists `beads-task-agent`, and `/oc-beads:diagnostics` reports the loaded package and host versions, native registration and observed capabilities. Discover `beads` through `execute` on a host and agent with the required permissions.

## Plugin options

Plugin options use the object form:

```json
{
  "plugins": [
    {
      "package": "@snarkipus/opencode-beads@2.8.4",
      "options": { "luna": true }
    }
  ]
}
```

| Option | Default | Effect |
| --- | --- | --- |
| `luna` | `false` | Also register the `beads-task-agent-luna` profile. |
| `terra` | `false` | Also register the `beads-task-agent-terra` profile. |
| `stealth` | `false` | Add `--stealth` to `bd prime` (no git operations in the session-close protocol), like `bd setup claude --stealth`. `bd config set no-git-ops true` is the project-level equivalent. |
| `taskAgentSteps` | `100` | Interruption cap on task-agent steps per invocation. `0` removes the cap; neither value changes authorized scope or establishes completion. |
| `refreshAfterIdleMinutes` | `30` | Refresh on the next eligible request when the gap since the snapshot's last use exceeds this many minutes. `0` disables only idle refresh. |
| `autoMigrate` | ignored | Deprecated compatibility option. Both `true` and `false` are accepted and ignored without warnings; native Beads owns store behavior. |

## Upgrading

Check the [supported versions](../README.md#supported-versions) first. If your host is outside the supported range, upgrade OpenCode before changing the plugin pin. Replace the existing plugin entry instead of stacking a second version, then check `opencode debug agents` and `/oc-beads:diagnostics`. OpenCode upgrades and plugin installation remain operator-owned actions; existing exact pins are never upgraded automatically.

### Upgrading to 2.8.4

- **OpenCode 2.7.0** requires plugin 2.8.3 or later for registration. Update the plugin first and check `/oc-beads:diagnostics` after upgrading. Back up OpenCode state before the host upgrade: it adds tool-state tables and downgrade has not been tested.

- **From 2.8.0 through 2.8.3**, update the plugin pin. No configuration changes are required.
- **Plugin 2.8.0** adds discussion reads, reasoned reopening, dependency creation and filtered discovery. Use full issue IDs: guarded operations reject abbreviations. It retains the [same supported hosts](#compatibility) as 2.7.0 and requires `bd` `1.3.1` through `1.x`.
- **From 2.2.x through 2.7.0**, confirm OpenCode is on an admitted version, update the plugin pin to `@snarkipus/opencode-beads@2.8.4`, and verify with `/oc-beads:diagnostics`.
- **Before upgrading from OpenCode 2.6.4 or earlier to 2.6.5 or later**, let active work finish and keep a consistent backup of the OpenCode database. Reverting the binary alone can leave pending sessions asleep because 2.6.4 does not recognize the [new restart markers](compatibility-evidence.md#opencode-265-native-qualification). This is not a Beads migration.
- **If also upgrading to Beads 1.4.0 through 1.4.2**, follow the [native store procedure](#native-beads-store-behavior) before replacing the CLI or starting a session with it.
- **Legacy `autoMigrate`:** existing `true`/`false` values are accepted and ignored without warnings and can be removed from configuration.
- **Snapshot limitation:** upgrading does not reconstruct workflow guidance made inaccessible by the [known model-switch limitation](../README.md#known-limitations).

### Upgrading to 2.2.0

Version 2.2.0 requires OpenCode `>=2.3.0 <2.4` and drops OpenCode 2.2 admission.

- **Staying on OpenCode 2.2:** keep the released exact `2.1.0` pin, which retains `>=2.2.6 <2.3` support. Version 2.2.0 drops OpenCode 2.2 admission.
- **Staying on OpenCode 2.1:** keep the exact beta.5 pin rather than following `latest`; beta.5 retains its historical `>=2.1.1 <2.2` range. Stable 1.0.2 remains a historical option for its separately qualified host (`2.0.26`).
- **From stable 1.0.2:** task execution now follows the explicitly authorized scope instead of imposing one Bead per invocation. Exact assignments still stop with their item; discovery never grants authority.
- **Diagnostics rename:** Beta.1 used `oc-beads:status`; 2.0.0 uses `oc-beads:diagnostics`. Existing user overrides are not silently renamed, and an installation still pinned to beta.1 keeps `/oc-beads:status` until explicitly upgraded.

## Why not `bd setup opencode`

**Do not run `bd setup opencode`.** That recipe is a fallback for OpenCode without this plugin: Beads assumes OpenCode has no hooks and rewrites `bd init`'s minimal `AGENTS.md` pointer into a static ~2 kB command reference sent on every request.

With this plugin, responsibilities stay cleanly split on OpenCode V2's native surfaces:

- **`bd init` owns project setup:** it initializes the workspace, creates the canonical shared `.agents/skills/beads` skill, and writes the minimal `AGENTS.md` pointer.
- **The plugin owns native OpenCode integration:** it attaches guarded `bd prime --full` context on eligible requests (refreshed after compaction and idle resume), registers permissioned `beads` code-mode operations, provides the 29 `oc-beads:<stem>` workflows plus `oc-beads:diagnostics` and the packaged `oc-beads` skill, and supplies the current scope-bounded `beads-task-agent`.
- **OpenCode configuration owns install lifecycle:** install globally (`~/.config/opencode/opencode.json`) or per project (`.opencode/opencode.json`), set options such as `stealth`, remove the `plugins` entry to unload, and verify with `opencode debug agents` and `/oc-beads:diagnostics`.

If you already ran `bd setup opencode`, `bd setup opencode --remove` deletes the Beads section from `AGENTS.md` (prime still arrives through the plugin), or simply leave it: while prime is attached, the plugin replaces that managed block in outgoing requests with a one-line pointer without editing `AGENTS.md`.

## Context injection

OpenCode's context hook attaches guarded `bd prime --full` output on eligible model requests. The plugin reuses the snapshot during ordinary work in the same workspace, session and audience, and renders actor and capability guidance for each request. The first eligible use, including after reload, needs a guarded load. The awaited compaction hook retires the session's snapshot so the next eligible use loads it again. An idle refresh happens on demand when the gap between eligible uses exceeds `refreshAfterIdleMinutes`, even within one execution. `--full` keeps the CLI workflow available when Claude Code's settings would otherwise make `bd` emit brief MCP reminders.

A potentially landed typed `remember` retires cached snapshots for the plugin location, including an uncertain or landed-but-uncommitted result. Typed issue writes reuse prime and retain their own readback and uncertainty handling. External edits can remain invisible during continuous work. Use [bare prime](#workflows-and-commands) to request a fresh snapshot. Before relying on current issue or memory state, read the relevant records under existing permissions or disclose the gap. Full prime can contain a limited selection of memories.

While prime is attached, two bd-managed `AGENTS.md` blocks only repeat it: the full-profile section `bd setup opencode` writes and the Codex section `bd init` writes. The plugin replaces those marked blocks in the outgoing request with a one-line pointer. Your `AGENTS.md` file and any text outside those markers are not changed, and nothing is replaced when prime is withheld or unavailable.

Known regular subagents remain excluded, including `explore` and `general`, while `beads-task-agent`, `beads-task-agent-luna` and `beads-task-agent-terra` remain eligible. If agent lookup fails, context injection fails open to preserve compatibility with unknown custom primary agents.

If `bd` is unavailable or the project is uninitialized, nothing is added. If `bd prime` fails or times out, the agent gets a short `<beads-notice>` saying context is unavailable and to run `bd prime`. The plugin retries after 30 seconds and logs `[opencode-beads]` warnings. The task agent retains standalone guidance for authorized scope, atomic claim, append checkpoints, validate before closure, and partial handoff under the caller's acceptance authority.

## Native Beads store behavior

Before prime and typed operations, the plugin checks `bd version` against minimum 1.3.1 and uses the configuration-only `bd context --json` workspace probe. These checks do not open the store. A missing workspace differs from a failed or unsupported probe; the latter is reported without substituting a store-opening command.

Diagnostics may read a bounded `.local_version` witness as an informational recorded CLI value. Neither equality nor difference affects health or admission or establishes schema state, completed maintenance or pending migrations. A difference points to native upgrade guidance, not sync or migration; a genuinely unavailable or incompatible running CLI is still unhealthy. Admission and ordinary context loading do not read the witness. Native Beads owns schema bounds, store opening, migrations and upgrade/adoption semantics. Ordinary `bd prime --full` includes native persistent memories and may open or migrate a local store according to native behavior. The plugin does not guarantee migration-free context. An OpenCode session can be the first native store open after a `bd` upgrade; follow the native backup-before-upgrade procedure linked below. A successful prime can include a native partial-availability notice; its output is preserved and success does not certify complete memory delivery or store health.

The plugin leaves migration, repair, bootstrap, updates and synchronization to
explicitly authorized administration. Native store opens follow Beads’ own
rules even during an ordinary session. Before replacing an older CLI, read the
[Beads upgrade guide](https://github.com/gastownhall/beads/blob/7ef2fd05eb0cd3bdbde051f93cfc14ccf270cdde/docs/getting-started/upgrading.md)
and the release notes for your target version. Back up with the existing CLI first.

### Moving an existing store from Beads 1.3.x to 1.4.0 through 1.4.2

1. **Back up before replacing the CLI.** Use the existing CLI and store the
   backup outside `.beads/`. For shared or external Dolt servers, back up the
   database on the server. [Beads 1.4.0 upgrade notes](https://github.com/gastownhall/beads/releases/tag/v1.4.0)
2. **Prepare all clients before the first open.** Keep `BD_ALLOW_MIGRATE` and
   `BD_ALLOW_REMOTE_MIGRATE` unset. They grant standing consent for their
   respective routes, so an ordinary command can migrate a store if one is set.
   Coordinate the CLI upgrade across clients and keep older CLIs away from the
   migrated database during routine use. The upstream notes require Dolt 2.6.0
   or newer for server mode and Gas City 1.5.2 before upgrading Beads on a Gas
   City deployment. [Server and shared-store instructions](https://github.com/gastownhall/beads/releases/tag/v1.4.0)
3. **Reserve one-way migration for the operator.** A store that requires the
   upgrade refuses issue reads and writes until the operator consents.
   Running `bd migrate schema` grants consent and proceeds without another
   prompt. For a database shared by Dolt sync, designate one clone to migrate
   it and follow Beads’ handoff order for the others. On a shared server, migrate
   once per database. An agent should preserve the refusal for the operator’s
   decision. [Migration and handoff order](https://github.com/gastownhall/beads/releases/tag/v1.4.0)

Beads 1.4.1 and 1.4.2 use the same schema as 1.4.0. For managed Dolt servers, follow the
upstream restart instructions after upgrading, and check client compatibility
before enabling root passwords in existing proxied workspaces. Use a live claim
when you need custody. Assignment by name alone leaves other actors able to
close the issue. [Beads 1.4.1 changelog](https://github.com/gastownhall/beads/blob/v1.4.1/CHANGELOG.md#141---2026-12-21)

During a schema refusal, prime can still return workflow text and a notice that
persistent memories were skipped. **Loaded** records that context was attached.
Read the notice and the actual operation result before relying on store access
or retrying a write. [Beads 1.4.0 evidence](compatibility-evidence.md#beads-140-cli-qualification)
· [Beads 1.4.1 evidence](compatibility-evidence.md#beads-141-cli-qualification)
· [Beads 1.4.2 evidence](compatibility-evidence.md#beads-142-cli-qualification)

The old `autoMigrate` feature is obsolete: existing true/false values are ignored without warnings and can be removed from configuration. Diagnostics does not check SQL health, historical maintenance, or fetch remote history; see the [diagnostics reference](diagnostics.md) for probe boundaries and row details. The submitted prompt still follows the ordinary context lifecycle: native full prime may open or migrate a store.

## Workflows and commands

The plugin registers 29 `oc-beads:<stem>` workflows plus `oc-beads:diagnostics` through ordinary native command registration. They are workflow prompts. Init guides human onboarding, version reports installed versions and qualification limits, decision records rationale, template discovers formulas, and workflow guides authorized work and recovery. These purposes do not imply native `bd decision`, `bd template` or `bd workflow` commands. You can also load the canonical `beads` skill or use the `bd` CLI and its [CLI reference](https://beads.gascity.com/cli-reference/index) directly.

**Prime.** Invoke `/oc-beads:prime` without details to request a guarded refresh on the session's next eligible context load. Whitespace-only details count as bare. The registered callback retires the snapshot and submits one native prompt. Any nonblank details, including `help`, `refresh` and `refresh now`, are conversational. A chat lookalike or replayed invocation leaves the ordinary refresh rules in effect. With queued or steered delivery, another eligible request can use the refresh first.

**Command invocation:** an invocation itself requests the advertised bounded operation, including bare `/oc-beads:sync`. With sufficient inputs the agent uses permissioned tools and reports the actual outcome; `/oc-beads:sync explain` explains without syncing, and missing required inputs prompt focused clarification. Ordinary sync uses existing configuration and `--no-adopt`; a missing remote blocks without setup/adoption. Host permissions, project restrictions, actor identity, explicit modes and parent acceptance still apply. Guide/report commands produce their advertised artifact.

Invocations stay compact in history: single-line text follows the command, multiline text goes below it, and the full static instructions live in durable message metadata expanded by the primary and compaction hooks. Diagnostics renders and captures its observed report once the same way, including the loaded plugin name/version alongside the observed host version. The visible answer is relayed by the model and is not guaranteed to reproduce the captured report verbatim. Summaries retain semantic context, not verbatim snapshots, and this is not a token-savings claim. See the [workflow evaluation](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/workflow-native-context-evaluation.md) for history.

Diagnostics shows compact Plugin / Beads tables with short rows including AGENTS Configured, Workspace (Located) and Recorded bd version. ✅ Healthy, ⚠️ Mismatch and ❌ Unhealthy reflect assessed checks; neutral rows remain visible without affecting severity or heading counts. Description evidence clipping alone does not make complete command-name membership partial. Immediately below the title and before any summary, DATE, VERSION and PATH appear in separate paragraphs: exact capture time, executing package name/version and observed native repository root (`cwd_repo_root`). A missing root is explicitly not observed; no path stripping or cwd fallback is used. The Beads directory remains in details.

Use `/oc-beads:diagnostics details` for bounded evidence, including raw marker/request counts and times, command clipping and per-hook entries. Use `/oc-beads:diagnostics help` for a self-contained static reference that skips diagnostic collection. Selectors are exact after trimming and case folding; other prose remains literal input and selects normal output. Every view is captured once and reused on primary/compaction replay. New captures supply finished code-populated Markdown inside explicit report boundaries, with real newline separation before the unchanged invocation; the relay instruction requests only that report. Older snapshots retain their original instructions. This framing preserves deterministic input values without guaranteeing the model's visible output. Normal captures omit full evidence and routine provisos; real unresolved writes still appear. The subsequent ordinary prompt can still load full native prime and memories. See the [diagnostics reference](diagnostics.md) for every row, state, source, remedy and check.

Git hooks and Sync target are independent local observations. Ordinary diagnostics omits the Remote history row and caveat. `details` explains once that target evidence is not a fresh history comparison: history is `Not applicable` for an established local-only store and `Not checked` otherwise. Exact `remote` and `details remote` still request a comparison and explain the lack of a qualified history probe. The target listing opens supported native stores in strict-readonly mode; server mode may connect to the configured database.

Use `oc-beads:diagnostics` for integration health and `oc-beads:stats` for the issue-database overview via `bd status` (alias `bd stats`).

`oc-beads:compact` guides semantic issue compaction with `bd admin compact`; `bd compact` squashes Dolt history and is a different operation. Neither is conversation compaction. A bare invocation explains; a sufficiently specified apply request supplies its bounded authority. See the packaged [compact guidance](../assets/oc-beads/resources/TROUBLESHOOTING.md). `oc-beads:restore` displays pre-compaction issue content by default; `--apply` requires explicit authority to write it back and does not mean database backup recovery. Sync guides Dolt-remote synchronization, distinct from `bd federation sync`.

## Typed operations and permissions

The plugin entry point enables sixteen operations without a wrapper, activation setting or manual skill copy. Registration requires the host tool, permission and session interfaces. Diagnostics reports unavailable interfaces. Use the actual request capabilities to choose between composed `execute`, directly exposed `beads_*` tools, or eligible CLI fallback. In `execute`, look up the current signature for a known operation. For a full inventory, collect the `items` from each page and follow `next.offset` with the same namespace and query. A Beads result's `complete` field describes that operation's results.

`comment` and `release` are available starting in plugin 2.6.0.

To add a prerequisite, use `beads.addDependency({ id: "project-abc", dependsOn: "project-xyz", type: "blocks" })`. Here `project-xyz` blocks `project-abc`. Acknowledgement confirms the relation, not that it was new.

To read discussion, discover `beads.thread({ id: "project-abc" })` and supply the full issue ID. The separately permissioned result contains the returned comments in native order with exact text, issue ID, author, timestamp and any native comment ID. `complete: null` means overall completeness is unknown. Use `get` for compact issue lookup and `thread` when discussion is needed. If a review asks for a submitted revision, cite the comment that actually supplies the revision. [Submission evidence example](../assets/oc-beads/resources/CODE_MODE.md#read-choose-then-act)

For an authorized discussion entry, call `beads.comment({ id: "project-abc", text: "Ready for review." })` with the full issue ID. The session-and-agent actor is the visible author. An acknowledged result carries the native comment ID in `reference` and the issue ID in `target`. Use `beads.note` for progress checkpoints in the issue's notes. If a comment result is uncertain, check the issue with a separately authorized `thread` read before considering another write.

To give up your own assignment when authorized, call `beads.release({ id: "project-abc" })` with the full issue ID. Native Beads checks that the invoking executor is the current assignee and determines eligibility, which includes assigned open and in-progress issues. A successful release returns the issue open and unassigned and clears its claim start time and lease. If the result is uncertain, read back the issue's current status and assignee with separately authorized access before considering another write.

For an authorized reasoned reopening, call `beads.reopen({ id: "project-abc", reason: "Regression reproduced." })`. Supply the full issue ID and a nonblank reason. The adapter requests permission for both commands and verifies that the exact issue is closed before passing the literal reason and executor actor to native Beads. The check and write are separate, so the issue can change between them. Reopening preserves assignment. A matching open issue acknowledges the transition. Independent event history is needed to verify the actor and exact reason. [Reopening recovery](../assets/oc-beads/resources/RESUMABILITY.md#recover-a-reopening)

Each operation asks for its exact `bd` command resources with `save: []`, so "always" adds no new saved grant and you may be asked again. Existing shell `bd *` grants can authorize equivalent operations, subject to configured denies. If a nested operation fails or is denied, report the outcome and stop dependent work, including writes. Do not automatically retry or switch to a fallback. Independent operations retain their own permission checks. The host controls what happens to the rest of the program or turn.

Honor explicit Stop/Cancel separately. The OpenCode 2.4.5 probe stopped a pending typed permission wait. A stale approval returned HTTP 204 without a saved grant, tool resumption or write. Cancellation of a running `bd` process remains unmeasured in that probe. [Native Stop qualification](compatibility-evidence.md#opencode-245-native-qualification).

For the Beads workflow, keep repository commands and eligible CLI fallback in direct shell turns. Use direct shell only when separately available and authorized and no guard hold applies. OpenCode full mode can optionally register shell inside `execute`. Keep that option outside this workflow. [OpenCode shell registration](https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/tool/plugin/shell.ts#L760-L781).

See [Code Mode composition and recovery](../assets/oc-beads/resources/CODE_MODE.md) for pagination, ordered writes and uncertain outcomes.

### Read-only smoke prompt

> Use the typed `beads.find` operation with `{"view":"ready","limit":5}`.
> Report the ready IDs actually returned and the exact `find.complete`
> value (`true`, `false`, or `null`). If the call fails or is unavailable,
> say so and report only values actually returned. Do not claim, modify,
> or sync anything.

## Task agent

The current task agent (`beads-task-agent`) uses scope-bounded task execution:

- The primary OpenCode thread retains planning context, decisions, and control.
- An exact assignment or explicit one-bead mode stops with that item; read-only graph requests never authorize claims or writes.
- An already-authorized batch or goal may continue within scope, with an atomic claim, append checkpoints, validation and acceptance evidence for each Bead. Discovery does not expand that authority.
- The actual executor actor follows claims, updates and heartbeats; handoffs are deliberate. Parent-owned acceptance and closure remain with the parent.
- Denied authority, cancellation, permission waits, blockers and incomplete acceptance remain visible stops. Child results do not restart work.

The worker returns scope, actor/session, attempts, rationale, validation, durable references, blockers and next action. NO_TEXT, failure, cancellation, late results and step-cap interruption do not establish completion or authorize a restart.

OpenCode lets the plugin enforce parts of that contract:

- **No automatic commit, push, or sync.** Task-agent permissions require approval (`ask`) for `git commit`, `git push`, `bd dolt push`, `bd dolt pull`, and `bd sync`, including forms with global options before the subcommand; compound commands are checked per command. This is a guardrail, not a sandbox: scripts and aliases can still run these commands. A non-interactive run rejects them.
- **Step cap.** `taskAgentSteps` limits a worker invocation; on its final step OpenCode removes tools and asks for a summary.
- **Context in the worker.** The worker runs in its own child session and receives `bd prime` there too.
- **Beads state across compaction.** Compaction in sessions with Beads context asks the summarizer to keep bead IDs, claims and status changes, follow-ups, blockers and pending validation.

### Opt-in fixed profiles

Set `"luna": true` to also register `beads-task-agent-luna`, which uses `openai/gpt-6-luna#max` with the same prompt, mode, step cap and permissions. The default `beads-task-agent` leaves its model unset and inherits the parent's model. Customizations to `beads-task-agent` are not copied to Luna. Ask the primary agent to delegate to `beads-task-agent-luna` by name; enabling Luna does not reroute existing calls. Luna requires access to that model in your provider setup; the plugin does not install models, configure authentication or silently fall back. The profile makes no model-quality guarantee.

Terra is introduced in `2.1.0`; published `2.0.0` does not include it.

Set `"terra": true` to also register `beads-task-agent-terra` with `openai/gpt-6.1-terra#medium`. It has the same prompt, mode, step cap and permissions, and can be enabled independently or together with Luna. Ask for Terra by name; it does not change the parent route. Terra likewise requires provider access, has no silent fallback, and does not grant authority to execute work. Native overrides apply per agent; default-agent customizations are not copied to Terra.

## Customization and removal

Entries under `agents` in OpenCode configuration override the task-agent fields one by one, so a partial override keeps the bounded `system` prompt and subagent `mode`. OpenCode V2 does not expose configuration-only agents to plugins, so the plugin cannot warn about overrides.

User configuration/file commands retain native precedence on load and rebuild; removing an override restores the package definition. Other plugin conflicts follow native ordering. Diagnostics reports observed registration and name/description mismatches; identical-description overrides and public owner identity remain unobservable. Existing `oc-beads` skill IDs or names are checked on each rebuild, and missing or unreadable packaged guidance is diagnosed with the skill withheld.

Remove the `plugins` entry to unload the plugin. Cleanup aborts owned context/process work and its event observer, then awaits the scoped agent, skill, tool and hook disposers. It is idempotent, reports disposal failures and never promises a final checkpoint after interruption. Disposal never deletes user command/skill bodies, shared Beads skills, project data, startup files or global settings; do not delete those as plugin cleanup.

## Compatibility

| Component | Expected range | Validated baseline |
| --- | --- | --- |
| OpenCode (historical beta.5) | `>=2.1.1 <2.2` | 2.1.1 (bounded accepted evidence) |
| OpenCode (2.0.0) | `>=2.2.6 <2.3` | 2.2.6 (accepted native and genuine-model qualification) |
| OpenCode (2.1.0 released) | `>=2.2.6 <2.3` | 2.2.6 with one read-only Terra dispatch |
| OpenCode (2.2.0) | `>=2.3.0 <2.4` | Exact 2.3.0 bounded native qualification |
| OpenCode (2.2.1) | `>=2.3.0 <2.4` | Deterministic/package regression checks; inherits 2.2.0 native baseline |
| OpenCode (2.3.0) | `>=2.3.0 <2.4` | Inherited native baseline plus integrated diagnostics checks and owner normal-output canaries on exact 2.3.0 |
| OpenCode (2.3.1) | `>=2.3.0 <2.4` | Inherits the 2.3.0 baseline; focused lifecycle/acknowledgement regressions and package checks |
| OpenCode (2.4.0) | `>=2.3.0 <2.4` or `2.4.1` | [Compatibility evidence](compatibility-evidence.md): exact 2.4.1; retains the 2.3.0 baseline |
| OpenCode (2.4.1) | `>=2.3.0 <2.4`, `2.4.1`, or `2.4.2` | [Compatibility evidence](compatibility-evidence.md): exact 2.4.2; retains prior evidence |
| OpenCode (2.5.0) | `>=2.3.0 <2.4`, `2.4.1`, or `2.4.2` | Retains the [2.3.0, 2.4.1, and 2.4.2 host receipts](compatibility-evidence.md); no new live-host run |
| OpenCode (2.5.1) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, or `2.4.3` | [Bounded native qualification on exact 2.4.3](compatibility-evidence.md#opencode-243-native-qualification); retains earlier host receipts |
| OpenCode (2.5.2) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, or `2.4.4` | [Bounded native qualification on exact 2.4.4](compatibility-evidence.md#opencode-244-native-qualification); retains earlier host receipts |
| OpenCode (2.5.3) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, or `2.4.5` | [Bounded native qualification on exact 2.4.5](compatibility-evidence.md#opencode-245-native-qualification) on the pre-release artifact |
| OpenCode (2.5.4) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, or `2.4.6` | [Bounded native qualification on exact 2.4.6](compatibility-evidence.md#opencode-246-native-qualification) on the pre-release artifact |
| OpenCode (2.5.6) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, or `2.5.1` | [Bounded qualification for exact 2.5.1](compatibility-evidence.md#opencode-251-native-qualification) on the pre-release artifact |
| OpenCode (2.8.4) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, `2.6.6`, `2.6.7`, or `2.7.0` | [Compatibility checks](compatibility-evidence.md#plugin-284); inherited [native qualification](compatibility-evidence.md#opencode-270-native-qualification) on OpenCode 2.7.0 |
| OpenCode (2.8.3) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, `2.6.6`, `2.6.7`, or `2.7.0` | [Compatibility checks](compatibility-evidence.md#plugin-283); [native qualification](compatibility-evidence.md#opencode-270-native-qualification) on OpenCode 2.7.0 |
| OpenCode (2.8.2) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, `2.6.6`, or `2.6.7` | [Maintenance checks](compatibility-evidence.md#plugin-282); [native qualification](compatibility-evidence.md#opencode-267-native-qualification) on OpenCode 2.6.7 |
| OpenCode (2.8.1) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, or `2.6.6` | [Discovery checks](compatibility-evidence.md#plugin-281) on OpenCode 2.6.5; inherited [native qualification](compatibility-evidence.md#opencode-266-native-qualification) on OpenCode 2.6.6 |
| OpenCode (2.8.0) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, or `2.6.6` | [Code Mode checks](compatibility-evidence.md#plugin-280) on OpenCode 2.6.5; inherited [native qualification](compatibility-evidence.md#opencode-266-native-qualification) on OpenCode 2.6.6 |
| OpenCode (2.7.0) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, or `2.6.6` | Inherited [native qualification](compatibility-evidence.md#opencode-266-native-qualification) on OpenCode 2.6.6 |
| OpenCode (2.6.5) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, `2.6.5`, or `2.6.6` | [Native qualification](compatibility-evidence.md#opencode-266-native-qualification) on OpenCode 2.6.6 |
| OpenCode (2.6.4) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, `2.6.4`, or `2.6.5` | [Native qualification](compatibility-evidence.md#opencode-265-native-qualification) on OpenCode 2.6.5 |
| OpenCode (2.6.3) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, `2.6.3`, or `2.6.4` | [Native qualification](compatibility-evidence.md#opencode-264-native-qualification) on OpenCode 2.6.4 |
| OpenCode (2.6.2) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, `2.5.1`, `2.6.1`, or `2.6.3` | [Pre-release native qualification](compatibility-evidence.md#opencode-263-native-qualification) on OpenCode 2.6.3 and [2.6.1](compatibility-evidence.md#opencode-261-native-qualification) |
| OpenCode (2.6.1) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, or `2.5.1` | Host evidence carried forward from 2.6.0; adapter regression tests only for the patch |
| OpenCode (2.6.0) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, or `2.5.1` | [Code Mode smoke test](compatibility-evidence.md) on OpenCode 2.5.1 with Beads 1.3.4; earlier host evidence carried forward |
| OpenCode (2.5.8) | `>=2.3.0 <2.4`, `2.4.1`, `2.4.2`, `2.4.3`, `2.4.4`, `2.4.5`, `2.4.6`, `2.5.0`, or `2.5.1` | [Inherited native evidence](compatibility-evidence.md) from earlier artifacts, including exact OpenCode 2.5.1 |
| OpenCode (stable 1.0.2 historical) | 2.0.26 | 2.0.26 |
| `bd` CLI | 1.3.1 through 1.x | [1.4.2 CLI contract](compatibility-evidence.md#beads-142-cli-qualification) |
| Bun (OpenCode host runtime) | >=1.3.14 | 1.4.2 |

For 2.8.4, development, CI, and release packaging use Bun 1.4.4. The host runtime minimum remains Bun 1.3.14.

Version 2.3.0 adds integrated diagnostics while retaining the same SDK, host range and native baseline. Its [diagnostics acceptance](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/diagnostics-acceptance-2026-11-15.md) combines deterministic/package checks with owner-reported normal-output canaries on exact OpenCode 2.3.0; it is not a new full model/host qualification campaign.

Historical host evidence applies to the exact versions and operations it
records. The 2.2.1 schema-hold removal used deterministic, package and CLI
contract checks. See the earlier
[OpenCode 2.3.0 qualification](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-23-qualification-xwq.md),
[OpenCode 2.2.6 qualification](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/opencode-22-qualification-5rj2.md)
and [Terra qualification](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/opencode-terra-qualification-ug9.md).
The [Beads 1.3.4 review](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/beads-1.3.4-review-2026-11-09.md)
records an earlier CLI baseline. The [artifact policy](beads-artifact-policy.md)
tracks the separate historical Beads integration comparison.

## Tracking upstream Beads

The package includes attributed MIT-licensed excerpts in project-owned guidance; it redistributes no upstream executable, host integration or sync-managed vendor tree. See the [notice](../assets/oc-beads/THIRD_PARTY_NOTICES.md). It depends on the installed `bd` CLI at runtime: `bd prime` supplies the current workflow, and CLI compatibility checks enforce the supported `bd` minimum.

[`scripts/bd-contract.ts`](../scripts/bd-contract.ts) checks a real `bd` against everything the plugin relies on. CI runs it against the validated release from `package.json` (`beads.validated`). The scheduled `beads-contract` workflow runs it daily against the latest stable Beads release and fails if that release breaks the contract or is newer than the validated one. When a new release appears, review its upgrade notes, then update `beads.validated` and the compatibility table. The [artifact policy](beads-artifact-policy.md) describes the project-owned adaptations and retired vendor tree.

The daily/manual `beads-contract` workflow also has an independent source-comparison job using `scripts/check-beads-integration.ts`. Its step summary contains the collector JSON and exit status: immutable reviewed baseline/candidate commits, selected paths and source/diff links. Completed changed and unchanged comparisons succeed informationally; unavailable retrieval/comparison fails that job and is never reported as unchanged. Neither job depends on the other, and these maintenance checks are not product/release prerequisites. No GitHub issues, automatic adoption or baseline advancement occur. A maintainer must explicitly disposition changes before updating the reviewed inventory. Schedules use the default branch; an authorized manual run can select a published branch with `--ref` when the workflow exists on default.

## Troubleshooting

- **No Beads context.** Run `bd version` first. If the shell cannot locate
  `bd`, check its PATH and install the CLI if it is absent. If the CLI reports
  a version below 1.3.1, follow the [upgrade guidance](#native-beads-store-behavior)
  before replacing it. An unconfirmed version calls for checking the CLI error
  or output before assuming what caused it. [Diagnostics reference](diagnostics.md#beads-checks)
- **CLI version confirmed, context still missing.** Use `/oc-beads:diagnostics details`
  to inspect the workspace observation. Run `bd init` only when onboarding a
  project confirmed to have no Beads workspace. For a prime error or timeout,
  inspect the notice and run `bd prime` in the project when you are ready for
  a native store open. The plugin retries failed context loads after 30 seconds.
- **Context shows Loaded, but issue operations fail.** Read the prime notice
  and the operation’s error. Prime may attach workflow text while a schema
  refusal blocks issue access and skips memories. Preserve the refusal for the
  operator’s consent decision. [Native store behavior](#native-beads-store-behavior)
- **Canonical skill missing:** For a new workspace, run `bd init`. For an existing workspace, follow current upstream Beads guidance; this plugin does not install or repair skills.
- **Task agent asks before committing or pushing:** Intentional; see [Task agent](#task-agent). Approve the command, or set the agent's `permissions` in OpenCode configuration.
- **Nothing registered:** Check the `[opencode-beads]` warning for the range supported by the loaded package.
- **Regular subagent has no context:** Intentional. Delegate Beads work to `beads-task-agent` or run the required `bd` command explicitly.
- **Behavior changed after upgrade:** Compare `opencode --version`, `bd version`, and `bun --version` with the compatibility table, then inspect [Beads releases](https://github.com/gastownhall/beads/releases) and the [changelog](../CHANGELOG.md).

## Earlier releases

### 0.9.3 recovery notice

Version 0.9.3 contained command guidance from the withdrawn upstream Beads v1.2.1 release. This plugin did not bundle the `bd` binary or implement database migrations, but it could invoke a consumer-installed v1.2.1 binary through `bd prime`. Even one v1.2.1 execution could migrate the database. Upgrade the plugin package to 0.9.4 or later; if v1.2.1 was installed and may have run, also follow the [upstream database recovery guidance](https://github.com/gastownhall/beads/blob/v1.2.2/docs/RECOVERY-1.2.1.md).
