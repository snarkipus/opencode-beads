# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project attempts to adhere to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

<!--
## [${version}]
### Added - for new features
### Changed - for changes in existing functionality
### Deprecated - for soon-to-be removed features
### Removed - for now removed features
### Fixed - for any bug fixes
### Security - in case of vulnerabilities
[${version}]: https://github.com/snarkipus/opencode-beads/releases/tag/v${version}
-->

## [Unreleased]

## [3.0.0]

### Changed

- **Breaking:** The plugin now requires exactly OpenCode 2.7.0 and Beads 1.5.0 or later. The optional peer and development SDK both target 2.7.0. The CLI contract was verified on Beads 1.5.0 and 1.5.1.
- **Before upgrading**, back up existing stores with the current CLI. Older CLIs stop at the version check. If Beads requires migration consent, the plugin stops and leaves that decision to the operator. See the [upgrade guide](docs/user-guide.md#upgrading) and [Beads release notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0).
- To stay on an older setup, pin plugin 2.8.4 with Beads 1.3.1 or later and a [compatible host](docs/user-guide.md#historical-host-compatibility).

### Fixed

- Confirmed local blocked claims return `not-claimed`, including responses with Windows line endings. Unrecognized failures after dispatch remain `uncertain`.
- If Beads requires migration consent, a multi-issue `get` now fails as a whole instead of returning partial results. The plugin leaves the decision to the operator.
- Claim errors no longer suggest forcing an override.
- The session reminder now includes dependency reads that failed their preflight check.

## [2.8.4]

### Changed

- Beads Code Mode guidance now recommends sequential reads against one store, passing IDs directly between lookups in the same execution and returning compact evidence that preserves failures and unknowns. No runtime, permission or configuration changes.

## [2.8.3]

### Changed

- Support OpenCode 2.7.0 alongside previously supported hosts. No Beads upgrade or configuration change is required.

## [2.8.2]

### Changed

- Update the development SDK to 2.6.7 without changing the minimum supported version.
- Add support for OpenCode 2.6.7 while retaining previously supported hosts.
- Validate the Beads CLI contract through 1.4.2. The minimum remains 1.3.1.
- Clarify plugin installation and native store upgrade instructions.

### Fixed

- When diagnostics cannot confirm the Beads CLI version, suggest running `bd version` first instead of assuming the CLI is missing or the workspace is faulty.
- Align Code Mode input schemas with existing checks that reject whitespace-only text.
- Identify which issue lookup failed before `beads.addDependency` runs (`id` or `dependsOn`) without exposing CLI output.
- Fix TypeScript resolution when the SDK’s Effect dependency is not hoisted.

## [2.8.1]

### Fixed

- Make ready work, issue lookups, dependencies and other typed operations easier to find in Code Mode by describing their purpose and limits. Tool signatures and permissions are unchanged.
- Distinguish an issue ID mismatch from a failed or unreadable lookup before a guarded operation. Failed checks still stop the operation.
- Report timeouts and requests for a human migration decision during issue preflight and `beads.thread` reads without exposing CLI output or discussion text.

## [2.8.0]

### Added

- Read issue discussions with `beads.thread`, reopen with a reason using `beads.reopen`, and record directed links with `beads.addDependency`.
- Filter `beads.find` ready and list queries by priority and issue type before the result limit applies.

### Changed

- Guarded writes can return `failed` before any write starts. In particular, `beads.close` refuses an already closed issue. After launch, a missing or mismatched `close_reason` leaves the outcome uncertain.
- The close permission request now shows `--reason=<text>` rather than `--reason <text>` so Beads treats a leading dash as part of the reason.

### Fixed

- Verify full issue IDs before targeted writes, creation with `discoveredFrom`, and direct edge reads so an abbreviated ID cannot silently select a longer match. The checks require read permission and are not atomic with a subsequent write.

## [2.7.0]

### Changed

- Reuse the guarded `bd prime` snapshot during ordinary work and refresh it at recovery boundaries. Invoke `/oc-beads:prime` without arguments to request a refresh. Check current task and memory state before relying on the snapshot.
- Improve guidance for finding issue discussions, recording decisions, and checking the scope and effects of deletion, import, export and prefix changes.
- Warn before `bd init` can create a Git commit, even when skipping hooks and agent files. Check reported sync outcomes, respect disabled audit logging and distinguish semantic issue compaction and restore from Dolt history operations.

## [2.6.5]

### Changed

- Add support for OpenCode 2.6.6 while retaining previously supported hosts.

## [2.6.4]

### Changed

- Add support for OpenCode 2.6.5 while retaining previously supported hosts.

## [2.6.3]

### Changed

- Add support for OpenCode 2.6.4 while retaining previously supported hosts.

## [2.6.2]

### Changed

- Add support for OpenCode 2.6.1 and 2.6.3 while retaining previous hosts. OpenCode 2.6.0 and other unqualified 2.6.x versions remain unsupported.

## [2.6.1]

### Fixed

- Beads tools now reject when `bd` cannot start or the plugin encounters an unexpected runner or decoder error. If a write may have run, the plugin preserves the reminder to check its outcome before retrying. Expected CLI failures still return structured results.

## [2.6.0]

### Added

- `beads.comment` posts an issue comment as the invoking executor without changing the issue’s notes.
- `beads.release` uses native `bd unclaim` to give up the invoking executor’s own assignment. Each operation requires separate permission.

## [2.5.8]

### Changed

- Advance the validated Beads CLI baseline to 1.4.0 after the disposable CLI contract check. The supported minimum remains 1.3.1.
- Explain the operator-owned Beads 1.4.0 upgrade, including backup before upgrading, standing consent, one migrator per synced database, and why loaded prime context can omit persistent memories.

## [2.5.7]

### Fixed

- Preserve Beads recovery context through transient OpenCode session lookup failures and keep reminders for incomplete reads separate from unresolved write outcomes.
- Correct skill diagnostics when Beads skills fall outside the displayed registry sample.
- Keep invocation flags in the right place for typed Beads commands, use plain JSON for CLI replies, and preserve child cancellation if process-group detection fails.

### Changed

- Pin development, CI, and release packaging to Bun 1.4.4 and verify the packed inventory during smoke checks.

## [2.5.6]

### Changed

- Admit exact stable OpenCode 2.5.1 and advance the reviewed host marker. Existing host admissions, the development SDK pin and the Beads CLI minimum carry forward.

## [2.5.5]

### Changed

- Admit exact stable OpenCode 2.5.0 and advance the reviewed host marker. Existing host admissions, the development SDK pin, and the Beads CLI minimum carry forward.
- Record six bounded native cases and a fork/revert request control on the frozen qualification archive with a deterministic loopback provider.

## [2.5.4]

### Changed

- Admit exact stable OpenCode 2.4.6 and advance the reviewed host baseline. Existing admissions, the development SDK pin, and the Beads CLI minimum stay the same.
- Record six bounded native cases on the frozen pre-release candidate. The generic recovery reminder remains best effort across pre-output media retries. The offline retry preserved one durable workflow snapshot on each request.

## [2.5.3]

### Changed

- Admit exact stable OpenCode 2.4.5 and advance the reviewed host baseline. Existing admissions and the Beads CLI minimum are unchanged.
- Exercise the real OpenAI Chat and Responses serializers in offline compatibility tests. Record the six-case native qualification on the frozen candidate, including paginated Code Mode discovery and same-session replay after reopen.

## [2.5.2]

### Changed

- Admit exact stable OpenCode 2.4.4 and advance the reviewed host baseline after exact SDK checks and bounded native qualification. Existing admissions are unchanged; other unlisted 2.4.x versions remain unadmitted.

### Fixed

- Keep replay test fixtures compatible with the updated OpenCode SDK without changing production replay behavior.

## [2.5.1]

### Added

- Admit exact stable OpenCode 2.4.3 alongside stable 2.3.x and exact 2.4.1 and 2.4.2. Other 2.4.x versions remain unadmitted.

### Changed

- Advance the reviewed OpenCode baseline to 2.4.3 after tagged-source review, exact SDK checks, and a bounded six-case native canary.

### Fixed

- Keep recorded Beads version differences informational instead of counting them as health warnings. Omit the remote-history caveat from ordinary diagnostics while keeping it in details and preserving explicit remote-probe refusal ([#68](https://github.com/snarkipus/opencode-beads/pull/68)).

## [2.5.0]

### Added

- `/oc-beads:diagnostics` now reports Git hook status from Beads separately from the sync target Beads resolves locally. It does not fetch remote history or establish whether the local and remote stores are in sync.

## [2.4.1]

### Added

- Admit exact OpenCode 2.4.2 alongside stable 2.3.x and exact 2.4.1. Other 2.4.x hosts remain unadmitted.

### Changed

- Record OpenCode 2.4.2 as the reviewed monitor baseline after exact SDK checks and a six-case native canary.

## [2.4.0]

### Added

- Admit exact OpenCode 2.4.1 alongside stable 2.3.x. Other 2.4.x hosts remain unadmitted.
- Add an opt-in native release probe covering registration, typed reads, permission denial, Stop, session reopen and subagent handoff.

### Fixed

- Use the same host admission check for registration and diagnostics.

### Changed

- Record OpenCode 2.4.1 as the reviewed monitor baseline and update tool-event fixtures for its SDK.

## [2.3.1]

### Fixed

- Preserve saved workflow instructions and applicable context/compaction guidance across valid overlapping snapshot reads; retain session movement, deletion, fork and unload invalidation.
- Acknowledge successful last-label removal when native Beads omits the empty labels field, while preserving identity, requested-field and positive label-addition checks.
- Add a review-customization hint for observed command mismatches and remove stale beta/prerelease wording from current diagnostics and entrypoint comments.

## [2.3.0]

### Added

- Integrated `/oc-beads:diagnostics` Plugin / Beads health reporting with bounded native hook, guidance and context observations, compact tables, explicit `details`, and static `help`.

### Changed

- Populate diagnostic DATE, executing package VERSION and observed repository-root PATH in code directly below the heading. Capture the finished report once with explicit report/invocation boundaries, preserving literal history and replay without recollection.

## [2.2.1]

### Fixed

- Remove plugin-side CLI-witness schema holds that blocked valid Beads workspaces. Native Beads owns store opening and migrations; full prime and persistent memories remain native. Legacy `autoMigrate` values are accepted and ignored.

## [2.2.0]

### Changed

- Change OpenCode admission to `>=2.3.0 <2.4`, dropping 2.2 support; retain released plugin 2.1.0 for OpenCode 2.2. Type against SDK 2.3.0.
- Distinguish asynchronous subagent launch handles, later reports and accepted completion; use a neutral reconciliation cue without changing stop or permission behavior.
- Accept bounded exact 2.3.0 native qualification. Repeated idle reports with outstanding work and cancellation during real `bd` execution remain deferred and unexecuted; see the [qualification record](https://github.com/snarkipus/opencode-beads/blob/592177b194ac8d9d3a1d3c2a0cd2b5cd44d9c67c/docs/opencode-23-qualification-xwq.md).
- Add independent OpenCode stable-release monitoring and metadata-only CI failure notifications; advancing the reviewed baseline remains a deliberate decision.
- Retain the unresolved model-switch snapshot-recovery limitation `opencode-beads-o66`.

## [2.1.0]

### Added

- Optional `terra: true` profile registers `beads-task-agent-terra` on `openai/gpt-6.1-terra#medium`, with the same scope-bounded guidance, permissions, step cap, actor attribution and Beads context eligibility as the existing task agents. The default agent still inherits its model; Luna Max is unchanged and both optional profiles can coexist. Provider access remains external; no silent fallback or model-quality guarantee is added.

### Changed

- Align issue-writing and deliberate handoff guidance with attributed Beads excerpts; monitor the upstream license alongside the existing source inventory.
- Document native Claude Code and Codex Beads onboarding for orchestrated work: retain verified native integration, confirm actual context delivery and bind execution authority to the assigned Bead.
- Reconcile the validated Beads CLI baseline to 1.3.4 while preserving minimum 1.3.1, and add independent daily/manual advisory upstream-source comparison. These maintenance changes were already delivered on main; they do not introduce runtime repair or automatic adoption.

## [2.0.0]

### Changed

- Graduate the qualified native Beads integration from beta to the stable line: eleven permissioned operations, 29 workflow commands plus `oc-beads:diagnostics`, packaged guidance and scope-bounded task execution.
- **Breaking:** require OpenCode `>=2.2.6 <2.3`; upgrade OpenCode before selecting 2.0.0. No parallel 2.1 compatibility layer or automatic migration is provided; existing exact 1.x/beta pins remain available. Beads minimum remains 1.3.1.
- Reflect actual request capabilities: native composition when available, directly exposed Beads leaves when execute is unavailable, and independently permissioned direct shell. Preserve per-operation rejection, actor attribution and Stop/Cancel.

### Fixed

- Restore durable workflow and once-captured diagnostic instructions after OpenCode 2.2 projects messages without metadata: resolve one native current-context snapshot map by retained user-message ID, with location/cancellation/generation checks and no new cache or side store.
- Reconcile README installation, migration and compatibility guidance with the accepted exact OpenCode 2.2.6 qualification. Runtime and packaged guidance are unchanged from the final Opus-reviewed candidate; version/README metadata create a new release artifact.

### Known limitations

- Native compaction followed by switching to a model unable to replay the native window can leave older command instructions or captured diagnostics inaccessible. Report unavailable guidance instead of reconstructing it; Beads issue data is unaffected. Upstream #57424 / `opencode-beads-o66` remain unresolved.
- A declined nested operation need not end the entire composition; later operations retain independent permissions. Explicit Stop/Cancel is the cancellation boundary.

## [1.1.0-beta.5]

### Fixed

- Keep `/oc-beads:diagnostics` history compact using the existing metadata and primary/compaction hooks while capturing its dynamic observed report once and preserving safe probes, native inputs, replay and unload behavior.
- Include the loaded plugin package name/version from its own manifest and request prominent plugin/host identity in the diagnostic answer; do not infer a unique canary build from a version label.

## [1.1.0-beta.4]

### Changed

- Keep all 29 workflow commands compact through durable static message instructions and existing primary/compaction hooks, preserving native inputs, command purposes/resources and bounded authority. Read legacy sync v1 snapshots, retain diagnostics presentation and preserve active workflow outcome/inputs/modes/authority in summary guidance.

## [1.1.0-beta.3]

### Fixed

- Render command invocation and requested outcome even without trailing details; sufficient-input actions perform their bounded request, explicit help explains, and missing inputs prompt focused clarification under existing permissions and policy.
- Make ordinary sync request supported `bd sync --no-adopt` with existing configuration and actual executor actor, reporting missing remote or failure without adoption/provisioning. Align affected authority clauses and primary supporting resources while preserving guide artifacts, command inventory and qualification limits.


## [1.1.0-beta.2]

### Changed
- Replace package-owned `oc-beads:status` with `oc-beads:diagnostics` without an alias; retain stats for issue overview and leave user-owned old status overrides untouched.
- Clarify compact, restore, quickstart and sync workflow purposes and compact mode/actor authority.

## [1.1.0-beta.1]

### Added

- Opt-in beta for OpenCode >=2.1.1 <2.2 and Beads >=1.3.1: the normal public plugin entrypoint registers the eleven accepted native Beads code-mode operations, 30 workflows and packaged guidance with 17 resource links. Native permissions, executor attribution, store guard, cancellation and structured partial/uncertain outcomes are preserved.
- Scope-bounded task execution, actor-owned checkpoints and recovery guidance from the accepted workflow-parity implementation. Plain nested permission decline can allow a later independent operation to ask again; explicit Stop/Cancel stops the composition. No cross-provider portability or multi-hour reliability claim is made.

### Changed

- Release preparation validates beta/next versus stable/latest and the GitHub prerelease flag. Publication uses the exact prepared and digest-verified archive with an explicit npm dist-tag; beta publication leaves stable latest unchanged.
- README documents exact beta and next-channel opt-in, prerequisites and stable opt-out. Publication and stable promotion still require separate approval.

### Fixed

- The release tooling and its tests now work on Windows: archive paths use `/`, archive listings with CRLF line endings are parsed, and the workflow assertion no longer requires LF line endings. CI now also runs the tests, typecheck, and package smoke test on Windows; the bd contract check stays Linux-only.

## [1.0.2]

### Changed

- The README describes opencode-beads as an independent project that began as a fork of Josh Thomas's `opencode-beads`, and "fork-owned" becomes "project-owned" in the docs.

### Fixed

- Task-agent approval rules now also catch commit, push, and sync commands written with global options, such as `git -C . push`, `git -c user.name=x commit`, and `bd --json dolt push`, which previously ran without asking. Tests now check permission decisions against OpenCode's matcher instead of only checking that the rules were registered.
- The plugin runs `bd prime --full`. Without it, `bd` read Claude Code's settings and, if a Beads MCP server was configured there, returned brief MCP reminders instead of the full workflow, even though OpenCode has no Beads MCP tool.
- The injected guidance and the task-agent prompt named V1's `bash` tool; they now name OpenCode V2's `shell` tool.
- The bd contract check now really isolates `HOME`. Bun does not pass later `process.env` changes to spawned processes, so `bd` had been reading the caller's own configuration. The check also covers prime with a Claude Code MCP configuration.

## [1.0.1]

Documentation-only release; the plugin code is unchanged from 1.0.0. It updates the README shown on npm.

### Changed

- README rewritten for the 1.0.0 implementation: the intro presents the plugin as OpenCode's equivalent of `bd setup claude`, installation is numbered steps with an `opencode debug agents` check, and the 0.9.3 recovery notice moves to an Earlier releases section.
- README badges for CI, release, npm, and zizmor.

### Fixed

- README said `bd init` writes the full-profile `AGENTS.md` section; it writes the minimal one, which the plugin leaves alone. Only `bd setup opencode` writes the full section.
- README said `@beads` loads the Beads skill; OpenCode loads skills with its `skill` tool.
- README now states that `bd setup opencode --remove` deletes the whole Beads section from `AGENTS.md`, and gives the project configuration path as `.opencode/opencode.json`.

## [1.0.0]

### Added

- OpenCode V2 plugin entry point. Beads context is attached to each model request through the session context hook, cached per session, and refreshed after compaction.
- Beads store guard: automatic `bd prime` requires `bd` 1.3.0 or later and is withheld, with an agent-facing notice, when `.beads/.local_version` shows the store may need an irreversible schema migration. The plugin option `"autoMigrate": true` opts out.
- Minimal Beads instructions while prime is attached: bd's full-profile and Codex `AGENTS.md` blocks are replaced in the outgoing request with a one-line pointer (about 6k characters per request on a default `bd init` project), matching the Claude Code integration. Files are not modified.
- Install guidance matches Beads' Claude Code integration: run plain `bd init` (minimal `AGENTS.md` pointer) and do not run `bd setup opencode`, with an effect-by-effect mapping from `bd setup claude` to the plugin.
- Task agents enforce the no-automatic-commit/push/sync policy with OpenCode permissions (`ask` for `git commit`, `git push`, `bd dolt push`, `bd dolt pull`, `bd sync`) and cap each invocation with `taskAgentSteps` (default 100).
- Compaction requests in sessions with Beads context ask the summarizer to keep bead IDs, statuses, discovered follow-ups, and blockers.
- `stealth` plugin option runs `bd prime --stealth`, matching `bd setup claude --stealth`.
- When `bd prime` fails or times out, the agent receives a short notice instead of silently missing context, as Beads' Codex hooks report refresh failures.
- `refreshAfterIdleMinutes` plugin option (default 30): a session that resumes after that much inactivity gets fresh `bd prime`, matching Claude Code's `SessionStart` resume behavior.
- [Claude Code parity matrix](https://github.com/snarkipus/opencode-beads/blob/723f0ccb35daefb7a9e541689a00c0b33375515e/docs/claude-code-parity.md), validated on OpenCode 2.0.26 with bd 1.3.1.
- bd contract check (`scripts/bd-contract.ts`): runs a real `bd` against the guard and the task-agent commands in CI (validated release) and daily against the latest stable Beads release via the `beads-contract` workflow, which also flags releases that have not been reviewed yet, and changes that would make the plugin redundant (for example `bd setup opencode` starting to install hooks or plugin files).

### Changed

- **Breaking:** requires OpenCode 2 (`@opencode/plugin` 2.0.26 through 2.x, optional peer) and `bd` 1.3.0 or later. OpenCode 1.x is no longer supported; configure the plugin under `plugins` rather than `plugin`.
- The package also exports `./server`, which OpenCode V2 resolves first for package plugins.
- Reviewed against Beads v1.3.1.
- The task agent's description is fork-owned and describes the bounded one-bead worker, replacing upstream's "Autonomous agent that finds and completes ready tasks".
- Task agents register through the V2 agent transform. The Luna Max profile is enabled with the plugin option `"luna": true` instead of an empty agent entry, and now uses `openai/gpt-6-luna#max` (previously `openai/gpt-5.6-luna`).

### Removed

- Vendored `/beads:*` command templates. They came from upstream's Claude Code plugin and duplicated `bd prime` and the canonical Beads skill installed by `bd init`.
- All vendoring of upstream Beads artifacts: `vendor/`, the daily `sync-beads` workflow, the sync script, and the provenance and adaptation validators. The only remaining artifact, upstream's Claude Code task agent, was never executed by this adapter. See `docs/beads-artifact-policy.md`.
- OpenCode V1 hook adapter and its configuration collision warnings.

## [0.10.0]

### Added

- Opt-in `beads-task-agent-luna` profile using `openai/gpt-5.6-luna` at `max`, enabled by an entry in OpenCode agent configuration. It shares the bounded one-Bead workflow and receives startup and post-compaction context without changing the parent session or default agent routing.

### Fixed

- Merge task-agent overrides field-by-field over shared defaults so partial configuration retains the prompt and subagent mode. Explicit fields still win; nested permissions and tools are replaced rather than deep-merged.

### Validation

- Verified native Luna Max delegation under an unchanged Astra Low parent on OpenCode 1.18.29, actual plugin agent loading, and automated startup/compaction hooks. Combined live provider generation and forced compaction with the plugin were not repeated.

## [0.9.4]

### Changed

- Restored command and task-agent guidance to the tested upstream artifact baseline through Beads v1.2.2 (`6c124203e771433a3550c348771a5b5e27fd3c21`).

### Fixed

- Replaced the withdrawn Beads v1.2.1 command guidance shipped in 0.9.3. The plugin did not bundle `bd` or implement database migrations, but it could invoke a consumer-installed binary through `bd prime`; because even one v1.2.1 execution could migrate the database, affected users must also follow [upstream recovery guidance](https://github.com/gastownhall/beads/blob/v1.2.2/docs/RECOVERY-1.2.1.md).

## [0.9.3]

### Changed

- Reframed the plugin around context-preserving atomic delegation: the primary OpenCode thread retains planning context and control while `beads-task-agent` processes exactly one Bead per invocation.
- Rewrote the README around the current installation, ownership, context, task-agent, vendor, and compatibility contracts; retired the obsolete 0.8.0 migration walkthrough.
- Clarified that the vendored upstream task-agent artifact supplies metadata, provenance, and compatibility validation while the runtime prompt is a fork-owned bounded OpenCode adaptation.
- Documented fail-open context injection for unknown custom primary agents while known regular subagents remain excluded.
- Synced vendored Beads files and provenance to v1.2.1.

## [0.9.2]

### Changed

- Qualified the plugin against the paired OpenCode plugin/SDK and CLI 1.18.15 baseline, including the official `session.deleted` lifecycle event.
- Synced vendored Beads files and provenance to v1.1.2.

### Fixed

- Corrected excluded-subagent to primary and primary to `beads-task-agent` context transitions, and require trustworthy system or synthetic envelopes before suppressing injection.
- Bounded `bd prime` process-group termination, post-kill stream draining, OpenCode SDK requests, nested prompts, and diagnostics.
- Added integration regressions for post-compaction reinjection, nested prompt non-recursion, session-state retirement, and package-entry loading.

### Security

- Pinned GitHub Actions to immutable commits, disabled persisted checkout credentials and publication Bun caching, authenticated sync Git explicitly, added Zizmor CI with a high-severity blocking threshold, and configured seven-day Dependabot cooldowns. Pedantic scans still report non-blocking advisory findings.

## [0.9.1]

### Fixed

- Corrected the 0.8.0 migration guidance for already-initialized repositories that are missing the canonical `.agents/skills/beads` tree. The documented bounded copy procedure avoids installing unrelated Codex hooks and generated instructions.
- Migrated the repository's dogfood configuration from the retired fork-managed `.opencode/skills/beads` tree to the canonical upstream `.agents/skills/beads` tree and pinned the repository to the published scoped package.

## [0.9.0]

### Changed

- Made `bd init` the only per-project initialization path; its automatic Codex project integration creates the canonical shared skill at `.agents/skills/beads` for OpenCode discovery.
- Preserved compact OpenCode-specific runtime guidance for validation before closure and conservative commit, push, and Dolt synchronization behavior without duplicating `bd prime`.

### Removed

- Removed the companion `opencode-beads` init/check/update/remove CLI, package bin, fork-managed skill payload and collision lifecycle, and `/beads:setup`.

## [0.8.0]

### Changed

- Aligned OpenCode context injection with upstream Claude Code and Codex by using full `bd prime` at session start and after compaction, plus a bounded task-agent command and recovery fallback.
- Established the scoped `@snarkipus/opencode-beads` distribution identity, explicit package exports and contents, paired stable OpenCode dependencies, and reproducible Bun/TypeScript automation baselines.
- Hardened release publication so tag and documentation versions are checked and one inspected archive is attested, uploaded, verified, and published unchanged.
- Refreshed adapter documentation for current command names, compatibility, context injection, configuration collisions, vendored content, and troubleshooting.
- Reframed the README around the maintained adapter's actual product surface and recorded upstream project and author provenance in README and package metadata.
- Synced vendored Beads files and managed-skill provenance to v1.1.0

### Fixed

- Allowed verified managed-skill removal to resolve duplicate discovery collisions and honored `XDG_CONFIG_HOME` for OpenCode global skill installation.
- Made missing or malformed required vendor artifacts fail initialization with path-specific schema errors instead of silently omitting commands or the task agent.
- Preserved supported OpenCode command and task-agent frontmatter metadata during vendor loading.
- Adapted upstream MCP-oriented command and task-agent prompts to OpenCode's CLI-only execution model.
- Made context injection concurrency-safe, retryable, directory-aware, and consistent with the latest session context.
- Preserved the newest eligible model and agent context when reinjecting after compaction.
- Scoped all shell and OpenCode SDK operations to the active project with explicit worktree fallback.
- Bounded `bd prime` execution with process cleanup, retryable failures, and rate-limited diagnostics.
- Made vendor sync dry runs non-mutating and isolated real syncs from the caller's checkout and unrelated files.

### Added

- Added plugin contract tests, packed-package smoke coverage, and locked pull-request CI.
- Added a reproducible vendor provenance manifest with stable-release selection and checksum validation.
- Added the offline `opencode-beads` companion CLI for checked, collision-safe project or global skill installation, update, and removal.
- Added the native `/beads:setup` command with version-matched lifecycle guidance.

## [0.7.0]

### Changed

- Updated injected CLI guidance to show default `bd` output, using `--json` when structured output makes a task easier or more reliable.
- Synced vendored beads files to v1.0.3

## [0.6.0]

### Changed

- Synced vendored beads files to v0.60.0
- Skip beads context injection for subagents (`explore`, `general`, etc.)

## [0.5.5]

### Changed

- Synced vendored beads files to v0.57.0

## [0.5.4]

### Changed

- Synced vendored beads files to v0.56.1

## [0.5.3]

### Changed

- Synced vendored beads files to v0.55.4

## [0.5.2]

### Removed

- Removed obsolete `bd sync` reference from CLI usage guidance injected into agent context

## [0.5.1]

### Changed

- Synced vendored beads files to v0.54.0

## [0.5.0]

### Added

- New `/beads:decision` command for recording, listing, and managing project decisions with structured rationale tracking

### Changed

- Synced vendored beads files to v0.50.3

## [0.4.0]

### Breaking

- Renamed command prefix from `bd-` to `beads:`, tracking upstream Claude Code plugin

### Changed

- Synced vendored beads files to v0.48.0
- Clarified `bash` tool usage for `bd` CLI commands
- Synced vendored beads files

### Fixed

- Fixed `sync-beads.sh` script to handle new upstream directory structure
- Fixed SIGPIPE exit code 141 issues in `sync-beads.sh` script

## [0.3.2]

### Changed

- Synced vendored beads files to v0.39.1

## [0.3.1]

### Changed

- Synced vendored beads files to v0.38.0

## [0.3.0]

### Added

- `/bd-audit` command synced from upstream beads project

### Changed

- Bumped beads version to 0.33.3

## [0.2.2]

### Changed

- Bumped beads version to 0.30.3

## [0.2.1]

### Changed

- Strengthened agent delegation guidance to default to using `beads-task-agent` for any multi-command or context-gathering work
- Added explicit guidance for status overview queries ("what's next", "what's blocked") to use the agent instead of running multiple `bd` commands
- Split guidance into session-specific (when to delegate) and subagent-specific (how to behave) contexts
- Added subagent awareness instructions explaining that final message is returned to calling agent
- Added output format guidance for subagent to return concise summaries instead of raw JSON dumps

## [0.2.0]

### Changed

- Enhanced beads guidance with agent delegation section to help models automatically use `beads-task-agent` for multi-step work
- Improved CLI command reference with inline descriptions

## [0.1.2]

### Fixed

- Fixed context injection being skipped when other plugins inject messages first by checking for actual `<beads-context>` tag instead of just message count

## [0.1.1]

### Fixed

- Fixed duplicate context injection caused by plugin being loaded twice due to having both named and default exports

## [0.1.0]

### Added

- Initial release of beads issue tracker integration for OpenCode
- Automatic context injection via `bd prime` on session start and after compaction
- CLI guidance for mapping beads MCP tools to `bd` CLI commands
- Dynamic command loading from vendor directory (available as `/bd-*` commands)
- `beads-task-agent` subagent for autonomous issue completion

### New Contributors

- Josh Thomas <josh@joshthomas.dev> (maintainer)

[unreleased]: https://github.com/snarkipus/opencode-beads/compare/v3.0.0...HEAD
[3.0.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v3.0.0
[2.8.4]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.8.4
[2.8.3]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.8.3
[2.8.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.8.2
[2.8.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.8.1
[2.8.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.8.0
[2.7.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.7.0
[2.6.5]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.5
[2.6.4]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.4
[2.6.3]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.3
[2.6.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.2
[2.6.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.1
[2.6.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.6.0
[2.5.8]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.8
[2.5.7]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.7
[2.5.6]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.6
[2.5.5]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.5
[2.5.4]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.4
[2.5.3]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.3
[2.5.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.2
[2.5.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.1
[2.5.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.5.0
[2.4.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.4.1
[2.4.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.4.0
[2.3.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.3.1
[2.3.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.3.0
[2.2.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.2.1
[2.2.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.2.0
[2.1.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.1.0
[2.0.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v2.0.0
[1.1.0-beta.5]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.1.0-beta.5
[1.1.0-beta.4]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.1.0-beta.4
[1.1.0-beta.3]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.1.0-beta.3
[1.1.0-beta.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.1.0-beta.2
[1.0.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.0.2
[1.0.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.0.1
[1.0.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.0.0
[0.10.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.10.0
[0.9.4]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.9.4
[0.9.3]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.9.3
[0.9.2]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.9.2
[0.9.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.9.1
[0.9.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.9.0
[0.8.0]: https://github.com/snarkipus/opencode-beads/releases/tag/v0.8.0
<!-- Published releases through 0.7.0 retain links to the original upstream history. -->
[0.1.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.1.0
[0.1.1]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.1.1
[0.1.2]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.1.2
[0.2.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.2.0
[0.2.1]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.2.1
[0.2.2]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.2.2
[0.3.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.3.0
[0.3.1]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.3.1
[0.3.2]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.3.2
[0.4.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.4.0
[0.5.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.0
[0.5.1]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.1
[0.5.2]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.2
[0.5.3]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.3
[0.5.4]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.4
[0.5.5]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.5.5
[0.6.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.6.0
[0.7.0]: https://github.com/joshuadavidthomas/opencode-beads/releases/tag/v0.7.0

[1.1.0-beta.1]: https://github.com/snarkipus/opencode-beads/releases/tag/v1.1.0-beta.1
