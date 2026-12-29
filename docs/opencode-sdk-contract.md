# OpenCode integration reference

Reference facts for the current 2.x source line: which pinned OpenCode plugin
interfaces the adapter uses, where, and from which sources. This page is **not a
behavioral contract**. Product rules live in the canonical OpenSpec requirements
linked below. Incorrect explanatory prose should be corrected; a genuine mismatch
between upstream capabilities and required behavior must be reported, not hidden
by rewriting facts (see the [documentation index](README.md)). The dated ledger that used
to live at this path is preserved as
[historical evidence](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/history/opencode-sdk-contract-ledger.md).

## Versions and sources

- Package declarations: optional peer `@opencode/plugin` `>=2.3.0 <2.4 || 2.4.1 || 2.4.2 || 2.4.3 || 2.4.4 || 2.4.5 || 2.4.6 || 2.5.0 || 2.5.1 || 2.6.1 || 2.6.3 || 2.6.4 || 2.6.5 || 2.6.6 || 2.6.7 || 2.7.0`, and
  `2.6.7` for development typing only. Production source uses type-only imports
  from `@opencode/plugin` and its `promise/tool`, `promise/session`, and
  `promise/command` subpaths. The adapter runs on the OpenCode host’s runtime.
- Development source: [OpenCode 2.6.7](https://github.com/anomalyco/opencode/tree/e78283a2217c8c7501c5b45a4687ab1781f8e8c2).
- Pinned host source for 2.3.0 (support floor): `anomalyco/opencode` [`a6b15d33daf6ab7d35569f6d711fdb630b9f04e7`](https://github.com/anomalyco/opencode/tree/a6b15d33daf6ab7d35569f6d711fdb630b9f04e7).
- Pinned host source for 2.4.1: `anomalyco/opencode` [`6f0514052a3c859894ad01bb14cc14dda1e44b96`](https://github.com/anomalyco/opencode/tree/6f0514052a3c859894ad01bb14cc14dda1e44b96).
- Pinned host source for 2.4.2: `anomalyco/opencode` [`fc31a485317970bcf6be7b431a9830aaef875731`](https://github.com/anomalyco/opencode/tree/fc31a485317970bcf6be7b431a9830aaef875731).
- Pinned host source for 2.4.4: `anomalyco/opencode` [`5b84793faccfc258d866080ae3d9bdc3586c6ae9`](https://github.com/anomalyco/opencode/tree/5b84793faccfc258d866080ae3d9bdc3586c6ae9).
- Pinned host source for 2.4.5: `anomalyco/opencode` [`891bb1ba27226896e237752663fa4d9e5067ed1d`](https://github.com/anomalyco/opencode/tree/891bb1ba27226896e237752663fa4d9e5067ed1d).
- Pinned host source for 2.4.6: `anomalyco/opencode` [`9f37636147b5426080bb14cac524cca7ca71f116`](https://github.com/anomalyco/opencode/tree/9f37636147b5426080bb14cac524cca7ca71f116).
- Pinned host source for 2.5.0: `anomalyco/opencode` [`e6b216fd824d02493c7696e0dd012ddead3e6135`](https://github.com/anomalyco/opencode/tree/e6b216fd824d02493c7696e0dd012ddead3e6135).
- See [compatibility evidence](compatibility-evidence.md) for exact native runs and their limits. SDK and fixture checks alone do not establish native behavior.
- Earlier host source for 2.2.6: `anomalyco/opencode`
  [`dc2ffcf8bf26f9e669b6aa22b95f50e12be15e06`](https://github.com/anomalyco/opencode/tree/dc2ffcf8bf26f9e669b6aa22b95f50e12be15e06).
  The 2.1→2.2 adaptation rationale is in the archived
  [design](../openspec/changes/archive/2026-11-09-adapt-opencode-2-2/design.md).
- Upstream documentation: [plugin guide](https://opencode.ai/v2/docs/build/plugins/),
  [plugin configuration](https://opencode.ai/v2/docs/plugins/),
  [commands](https://opencode.ai/v2/docs/commands/),
  [skills](https://opencode.ai/v2/docs/skills/) and the published OpenAPI
  document (`https://opencode.ai/v2/openapi.json`).
- Beads: supported minimum `bd` 1.3.1 (`package.json` `beads.minimum`, enforced
  by `src/guard.ts`); the CLI facts the plugin depends on are exercised by
  [`scripts/bd-contract.ts`](../scripts/bd-contract.ts). See the
  [artifact policy](beads-artifact-policy.md).
- Earlier candidate evidence: exact OpenCode 2.2.6 native-host qualification plus one
  genuine model workflow is recorded in the
  [2.2.6 qualification](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/opencode-22-qualification-5rj2.md). That record is
  frozen; the published 2.0.0 package carries the same runtime files and
  packaged guidance with updated version metadata.

## Release monitoring

Use the [opt-in native release probe](native-release-probe.md) for host checks;
model-backed cases are not part of scheduled SDK CI.

The daily/manual [`beads-contract` workflow](../.github/workflows/beads-contract.yml)
has an independent OpenCode stable-release job alongside the existing Beads checks.
Its human-reviewed release baseline is [`.github/opencode-reviewed-version`](../.github/opencode-reviewed-version),
not the development SDK pin or a claim of native-host qualification.
The initial 2.2.7 review covered tagged source and SDK compatibility only. The
2.4.5 marker records a review of the release notes and tagged source from
2.4.4 to 2.4.5. The comparison found additive session forms, a Code Mode catalog
that uses paginated search for unpinned tools, and removal of the old Chat
serializer export used by the former test fixture. The consumed registration,
permission assertion, session hook and workflow metadata interfaces remain
available. The loopback fixture uses the public Chat and Responses model factories.
The separate bounded native result is recorded in [compatibility evidence](compatibility-evidence.md#opencode-245-native-qualification).

The 2.4.6 marker adds review of the [tagged release notes](https://github.com/anomalyco/opencode/releases/tag/v2.4.6)
and the [source comparison from 2.4.5 to 2.4.6](https://github.com/anomalyco/opencode/compare/891bb1ba27226896e237752663fa4d9e5067ed1d...9f37636147b5426080bb14cac524cca7ca71f116).
Request preparation can re-run the context hook on a pre-output media retry.
The hook still receives its supported message shape, and the plugin restores
durable workflow instructions on each preparation. The generic one-shot recovery
reminder is best effort. The [bounded qualification](compatibility-evidence.md#opencode-246-native-qualification)
records the observed retry and native cases separately.

The previous 2.5.0 marker covers the [tagged release](https://github.com/anomalyco/opencode/releases/tag/v2.5.0).
The SDK source across the previous comparison was unchanged. The [host loader](https://github.com/anomalyco/opencode/blob/e6b216fd824d02493c7696e0dd012ddead3e6135/packages/core/src/plugin/module.ts)
evaluates `plugin.use` against the resolved package or exact non-registry source.
The [instruction-state change](https://github.com/anomalyco/opencode/commit/78d1c75d435130009aed5406943a2a583c0fe1e5)
starts forks and reverts from the instruction state at their boundary.
The integration still restores workflow guidance using the host-provided message
identity. The [bounded qualification](compatibility-evidence.md#opencode-250-native-qualification)
records the native cases and the fork/revert request observations.

The 2.5.1 marker covers the [tagged release](https://github.com/anomalyco/opencode/releases/tag/v2.5.1) at `d98c6c183c72d0f9aa66108721b2a27c04936df2`. The JavaScript plugin loader is unchanged. SDK changes include GUI icon names. Host changes include Code Mode subcall interruption status and top-level repair routing, plus an additive environment-secret migration and a transient blob-hash migration retry. See the [bounded qualification](compatibility-evidence.md#opencode-251-native-qualification).

The 2.6.7 marker covers [tagged source](https://github.com/anomalyco/opencode/tree/e78283a2217c8c7501c5b45a4687ab1781f8e8c2). See the [native qualification](compatibility-evidence.md#opencode-267-native-qualification).

The 2.7.0 marker covers [tagged source](https://github.com/anomalyco/opencode/tree/0bca64a044e2313bc4120aabb9b7eef995dcee1c). See the [native qualification](compatibility-evidence.md#opencode-270-native-qualification). Host tool-definition tracking requires `tool_updates` and model support; it does not replay Beads writes.

When reviewing the next OpenCode qualification baseline, check the root
`packageManager` in that exact release tag. Review any change to the exact Bun
version before updating the local [development pin](../package.json), which CI and
release workflows also read. The [OpenCode v2.7.0 manifest](https://github.com/anomalyco/opencode/blob/v2.7.0/package.json)
pins `bun@1.4.4`.

The job selects the highest stable OpenCode version from 2.0.0 onward by default,
using the complete paginated release list with only tag/draft/prerelease metadata.
It ignores legacy 1.x and separately named component releases: GitHub's
repository-wide `latest` can designate the legacy line instead of V2. Future
major releases still trigger review; their detection does not expand host
admission. Manual runs can select an exact stable V2-or-later release tag with
`opencode_version`. The job installs that exact published SDK in a disposable
Git snapshot, restores the snapshot's source manifest/lockfile, and runs the
existing tests, typecheck and package smoke. Its Actions summary
records the release link, reviewed baseline and SDK outcome. Newer unreviewed
releases fail the independent monitor even if SDK checks pass. Retrieval/install
or compatibility failures remain failures, not successful no-change results.

Before releasing host-facing changes, check the support floor on demand with
the existing `beads-contract` SDK checks (`opencode_version: v2.3.0`) or their
local equivalent. Review the release notes and relevant tagged source before deliberately advancing
the reviewed-version file. Passing SDK checks does not automatically admit a new
host version, change the pinned SDK, update consumer installations or establish
live-host/model qualification. The monitor creates no issues, PRs or releases;
selected follow-up work belongs in Beads. Its failures do not become dependencies
of ordinary product CI or the release workflow.

## CI failure notifications

The metadata-only [failure notifier](../.github/workflows/notify-ci-failure.yml)
posts a failed `ci` or `beads-contract` run's link to Discord. Create an incoming
webhook in the intended Discord channel, then save its standard URL directly as
the repository Actions secret `DISCORD_CI_WEBHOOK_URL`; never put it in source or
chat. Without that secret, delivery is not configured and the notifier reports
an error. Successful runs do not post, mentions are disabled, and the notifier
never checks out failed-run code or downloads its artifacts. Each failed-run
completion gets one send attempt; manually rerunning the notifier can duplicate
a message. Activation and observed delivery are separate: first delivery remains
unverified until a real failure is posted to the intended channel.

## Loading and host admission

The package default-exports `{ id: "opencode-beads", setup }` (the shape
`Plugin.define` returns, without a runtime import). OpenCode resolves a package
plugin as `<name>/server`, then `<name>`; the package exports both to
`src/plugin.ts`, and the package smoke test checks both.

`setup` reads `ctx.app.version` and registers nothing outside `>=2.3.0 <2.4 || 2.4.1 || 2.4.2 || 2.4.3 || 2.4.4 || 2.4.5 || 2.4.6 || 2.5.0 || 2.5.1 || 2.6.1 || 2.6.3 || 2.6.4 || 2.6.5 || 2.6.6 || 2.6.7 || 2.7.0`,
emitting one `[opencode-beads]` warning instead. Diagnostics uses the same selector
(`src/host-admission.ts`). Governing rule:
[Explicit native availability and fallback](../openspec/specs/workflow-access/spec.md#requirement-explicit-native-availability-and-fallback).

## Interface map

| Host interface | Use | Implementation | Governing requirement |
| --- | --- | --- | --- |
| `ctx.location.directory` | Scopes every `bd` process. The host's `process.cwd()` is not the project, so `bd` always gets an explicit `cwd`. | `src/host.ts`, `src/prime.ts` | [Restricted-agent typed operation boundary](../openspec/specs/workflow-access/spec.md#requirement-restricted-agent-typed-operation-boundary) |
| `ctx.options` | Object-form plugin options; booleans are strict and numbers non-negative, otherwise defaults apply. | `src/host.ts` | [User guide options](user-guide.md#plugin-options) |
| `ctx.agent.transform` / `ctx.agent.get` | `editor.update(id, fn)` creates or updates the task agents from OpenCode defaults; user `agents` config overrides fields one by one. `get` supplies `mode` to exclude regular subagents (lookup failure fails open). | `src/agents.ts`, `src/host.ts` | [Scope-preserving execution](../openspec/specs/workflow-access/spec.md#requirement-scope-preserving-execution-and-visible-failure) |
| Agent `permissions`, `steps` | Ordered rules, last match wins; task agents append `ask` rules for commit, push, Dolt push/pull and sync (with global-option forms). `steps` is an interruption cap. | `src/agents.ts` | [Authorized continuation](../openspec/specs/workflow-access/spec.md#requirement-authorized-continuation-without-scope-expansion) |
| `ctx.session.hook("context")` | Attaches a guarded `bd prime` snapshot as a request-only system part. Ordinary requests reuse the snapshot for the same session and audience until retirement, idle expiry or retry. Actor and capabilities are rendered per request from the actual agent and `event.tools`. | `src/host.ts`, `src/context.ts` | [Capability-aware actor and context guidance](../openspec/specs/workflow-access/spec.md#requirement-capability-aware-actor-and-context-guidance) |
| `ctx.session.context({ sessionID })` | One request-local read of the native latest-compaction context; durable user records are matched to request user-message IDs to expand `ocBeadsWorkflow` (and legacy `ocBeadsSync`) snapshots. Unresolvable snapshots are reported unavailable. | `src/host.ts`, `src/workflows.ts` | [Compact workflow history](../openspec/specs/workflow-access/spec.md#requirement-compact-workflow-history-with-effective-instructions) |
| `ctx.session.hook("compaction")` | Retires the session's cached prime before awaiting location or history reads, including on failed reads. Carries Beads state-preservation guidance and known references and gaps through the existing summary/native context. Refresh is deferred to the next eligible request. | `src/host.ts` | [Native trigger and semantic responsibility separation](../openspec/specs/work-continuity/spec.md#requirement-native-trigger-and-semantic-responsibility-separation) |
| `ctx.session.get` | Confirms the session's current location before supplying context or snapshots or running location-bound diagnostic probes. | `src/host.ts`, `src/host-diagnostics.ts` | [Explicit native availability](../openspec/specs/workflow-access/spec.md#scenario-plugin-reloads-or-a-session-changes-location) |
| `ctx.command.transform`, `ctx.command.list`, `ctx.session.prompt` | Registers 29 `oc-beads:<stem>` workflows plus `oc-beads:diagnostics`; each body submits one ordinary prompt with compact visible text and a durable snapshot; diagnostics passes exact invocation text to its existing callback, captures finished compact code-rendered tables with DATE/VERSION/native root PATH below the title by default or bounded evidence for exact trimmed case-insensitive `details` or `details remote`; exact `help` bypasses that callback and captures a self-contained static reference, and new diagnostic captures delimit the finished report with actual newline separation before the retained invocation; the subsequent visible response remains model-mediated. Replay uses that saved selection without recollection or retrofitting old snapshots. Configuration/file commands replay later and keep precedence. | `src/workflows.ts`, `src/host.ts`, `src/host-diagnostics.ts` | [Discoverable selected workflows](../openspec/specs/workflow-access/spec.md#requirement-discoverable-selected-workflows), [Read-only native diagnostics](../openspec/specs/workflow-access/spec.md#requirement-read-only-native-diagnostics) |
| `ctx.skill.transform`, `ctx.skill.list` | The transform registers the packaged `oc-beads` skill by path and checks collisions through its editor on rebuild. Diagnostics lists effective skills separately. | `src/host.ts`, `src/workflows.ts`, `src/host-diagnostics.ts`, `assets/oc-beads/` | [Owned installation and user customization](../openspec/specs/workflow-access/spec.md#requirement-owned-installation-and-user-customization) |
| `ctx.tool.transform` | Registers sixteen operations in the `beads` namespace with `{ namespace: "beads", permission: "shell", codemode: true }`. Native shell is never callable inside `execute`. | `src/continuity.ts` | [Typed daily-loop composition](../openspec/specs/work-continuity/spec.md#requirement-typed-daily-loop-composition) |
| `ctx.permission.assert` | Typed operations assert the exact rendered `bd` argv with the actual invocation session/agent/message/call and `save: []`. Operations with preflight reads submit those reads and the subsequent write or edge listing together before any command runs. | `src/continuity.ts` | [Restricted-agent typed operation boundary](../openspec/specs/workflow-access/spec.md#requirement-restricted-agent-typed-operation-boundary) |
| `ctx.tool.hook("execute.after")` | Adds a neutral next-request reconciliation cue after a `subagent` call, including a launch handle or error; it does not determine completion. Outer `execute` results add nothing. | `src/host.ts` | [Delegated knowledge and closure evidence](../openspec/specs/work-continuity/spec.md#requirement-delegated-knowledge-and-closure-evidence) |
| `ctx.event.subscribe({ signal })` | `session.deleted`, `session.moved` and `session.forked` drop scoped session state. Execution interruption or failure and compaction failure retain recovery evidence independently of the prime cache. | `src/host.ts` | [Recovery from durable state](../openspec/specs/work-continuity/spec.md#requirement-recovery-from-durable-state) |
| Diagnostics output | V2 has no plugin log API; rate-limited `console.warn` lines prefixed `[opencode-beads]`. | `src/host.ts` | — |
| Process execution | No `$` helper in V2. `Bun.spawn(["bd", ...args], { cwd, ... })` through the shared `runBd` runner, with timeout and process-group cleanup. | `src/prime.ts` | — |

The live package `oc-beads:prime` callback retires the invoking session's snapshot before its single native prompt when invocation text is absent or whitespace only. The next eligible context load uses the existing guard. Nonblank text is preserved as conversation, and history expansion has no command side effects. A potentially landed typed `remember` retires snapshots across the location. Issue writes retain operation-specific readback and recovery evidence without retiring prime.

Diagnostic workflow capture lives in `src/host-diagnostics.ts`. It samples session cache evidence after confirming location, then reads live request, registration, and persistence evidence after the native probes. `src/host.ts` owns that state; `src/workflows.ts` saves the captured report for replay.

Typed write actors are derived from the invocation as
`opencode:<readable-agent>:<12-hex-digest>` (`executorActor` in
`src/continuity.ts`); permission checks use the actual `context.agent`, and
attribution grants no permission.

### What to recheck when upstream changes

- **OpenCode registration:** changes to the transforms above can affect which agents, commands, skills, or typed tools appear and whether user overrides still win.
- **OpenCode session APIs:** changes to hook timing, readable history, or location lookup can affect prime delivery, cache refresh, and replay of saved workflow instructions or diagnostics.
- **OpenCode permissions:** changes to `ctx.permission.assert` or agent rules can affect whether an operation is allowed, denied, or sent for approval. Verify permission outcomes separately from write attribution.
- **Native Beads CLI:** changes in flags, output shapes, or exit codes can affect workspace discovery, prime, diagnostics, and typed operations even when OpenCode registration succeeds. The disposable CLI contract and adapter fixtures below check different parts of that boundary.

## Typed read example and verification

For example, `tools.beads.get({ ids: ["project-42", "project-57"] })` invokes
`bd show project-42 --json` and `bd show project-57 --json` individually in the
project directory, each with `--sandbox`. The adapter validates each response as
a single issue row matching the requested ID. When both validate, the
acknowledged response contains an `issues` map keyed by those IDs and
`complete: true`. The normative requirements are in
[Typed daily-loop composition](../openspec/specs/work-continuity/spec.md#requirement-typed-daily-loop-composition).

`tools.beads.thread({ id: "project-42" })` independently requests permission for
`bd show project-42 --include-comments --json --sandbox`. The reply must identify
exactly the requested issue and supply an explicit count consistent with the
validated comments. An absent `comments` property is empty only with a count of
zero. The adapter projects discussion fields in native order and reports
`complete: null`. It redacts CLI payloads from read failures. Separate `get` and
`thread` calls can observe different states. [Submission evidence example](../assets/oc-beads/resources/CODE_MODE.md#read-choose-then-act)

`tools.beads.reopen({ id: "project-42", reason: "Regression reproduced." })`
requires a successful `bd show project-42 --json --sandbox` response identifying
one matching closed issue. The adapter rechecks execution authority before
running `bd reopen` with the reason in a single `--reason=<text>` argument,
plus `--json`, the invocation's `--actor`, and `--sandbox`. Only successful
output containing one matching open issue acknowledges the write. The preflight
and write are separate operations. Independent native history can verify the
recorded actor and reason. [Reopening recovery](../assets/oc-beads/resources/RESUMABILITY.md#recover-a-reopening)

- The native CLI contract exercises flags, output shapes and exit codes in disposable Beads workspaces. [CLI contract runner](../scripts/bd-contract.ts)
- Adapter fixtures exercise argv, permission assertions, response validation and partial results through the registered tool surface. [Continuity tests](../tests/continuity.test.ts)
- The real OpenCode canary exercises host discovery and, when a model is available, typed calls and permission behavior. [Native qualification runner](../scripts/native-qualification.py), [compatibility evidence](compatibility-evidence.md)

## Known host-dependent limitations

These are stated normatively in the specs and summarized for users in the
[README](../README.md#known-limitations); they are listed here only so readers of
this reference know which host behavior they depend on.

- Snapshot recovery after native compaction followed by an incompatible model
  switch depends on what `session.context` returns
  ([scenario](../openspec/specs/workflow-access/spec.md#scenario-model-switch-restores-older-transcript-beyond-the-readable-context);
  upstream [#57424](https://github.com/anomalyco/opencode/issues/57424); local
  `opencode-beads-o66`).
- Whether a rejected nested operation ends the outer code-mode step is host-owned
  ([scenario](../openspec/specs/workflow-access/spec.md#scenario-user-corrects-or-declines-a-typed-operation)).

## Practical notes

- A configured local plugin must be a directory with an `index` or `server`
  entry; files in `.opencode/plugins/` load automatically.
- When running `opencode run` from a non-interactive shell, close stdin
  (`< /dev/null`); otherwise the CLI waits indefinitely.
