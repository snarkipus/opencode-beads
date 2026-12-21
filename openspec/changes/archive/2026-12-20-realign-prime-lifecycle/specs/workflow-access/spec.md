## MODIFIED Requirements

### Requirement: Capability-aware actor and context guidance

The integration SHALL render actual executor identity and request capabilities, deduplicate guidance while retaining authority, and retain full prime pending measurement. It SHALL preserve the original 29 workflow stems and selected advanced/admin workflows, replacing only package-owned status with diagnostics without an alias or user-override migration, with explicit links to 16 resources plus ADR. Durable references and freshness SHALL be operation-aware.

#### Scenario: Execute is denied

- **WHEN** execute is wholly denied for the actual request
- **THEN** composition is reported unavailable, while actually exposed direct Beads tools remain discoverable under their own permissions; direct shell is offered only if separately available and not held
- **AND** when composed tools, direct typed tools and shell are unavailable the limitation is reported without bypass or invented tool access

#### Scenario: Typed and shell writes share an executor

- **WHEN** a primary or delegated agent alternates typed and direct-shell writes
- **THEN** context and typed results expose the same actor derived from the actual request/invocation session and agent; attribution grants no permission, and permission checks separately use actual context.agent
- **AND** child executors keep their own identities, no model-controlled actor argument exists, and beads-task-agent remains an optional execution profile

#### Scenario: A write changes cached state

- **WHEN** a memory write may have landed, external state changes, or recovery needs current knowledge
- **THEN** a potentially landed typed memory write invalidates affected snapshots before reuse, including an uncertain or landed-but-uncommitted outcome
- **AND** issue operations alone do not invalidate prime, even if the issue outcome is uncertain
- **AND** guidance identifies injected memory as a possibly stale snapshot; for external changes or recovery the plugin instructs the agent to obtain current relevant state under existing permissions before reliance or report the gap, never inferring absence from the snapshot
- **AND** acknowledged writes avoid redundant generic recovery cues, while uncertain results preserve targeted readback needs

#### Scenario: Actor or capabilities change

- **WHEN** a request changes agent, session or effective capabilities
- **THEN** rendered actor/capability guidance is recomputed without leaking cached identity or promising unobserved permissions
- **AND** deduplication preserves distinct local authority and the required scope, stop, ownership and honest-outcome rules

#### Scenario: Semantic issue compaction is requested

- **WHEN** compact guidance is invoked
- **THEN** it identifies semantic `bd admin compact`, distinguishes Dolt-history squashing with `bd compact` and conversation compaction, and clarifies ambiguous operation or authority before action; bare invocation is explanation only
- **AND** linked guidance prefers agent-driven analyze/apply; `--auto` external-AI mode and `--dolt` storage garbage collection each require separate explicit authority; ordinary compact approval selects neither
- **AND** any authorized admin compact invocation supplies explicit `--actor` because its local default is agent
- **AND** guidance discloses the conflicting upstream examples and discard/restore wording without promising recovery or executing administration to validate prose

#### Scenario: Pre-compaction issue content is retrieved

- **WHEN** restore guidance is invoked
- **THEN** it identifies `bd restore` as pre-compaction issue-content retrieval, display-only by default, with explicit authority required for `--apply` to write content back
- **AND** it does not imply database backup recovery or guaranteed reversibility

### Requirement: Compact workflow history with effective instructions

The integration SHALL present all 29 WORKFLOWS callbacks as compact native user invocations while preserving full effective action/authority instructions, command descriptions and installed guidance. The integration SHALL preserve native Beads vocabulary and semantics where applicable, distinguish inherited workflow abstractions from CLI aliases, and reserve plugin-specific syntax for plugin-owned capabilities. Diagnostics SHALL retain its dynamic observed-report path and report selectors.

#### Scenario: Deliberately migrated workflow presentation

- **WHEN** a user invokes any of the 29 WORKFLOWS callbacks
- **THEN** its visible entry is the compact command invocation with exact user free text rather than generated workflow instructions
- **AND** all names, purposes, authority contracts and guidance resources remain unchanged; only the prime description and its new invocation guidance change to explain how bare prime requests a guarded refresh

#### Scenario: Normal native input admission

- **WHEN** any WORKFLOWS command is invoked with bare text or literal details, files, agents, skills and queue or steer delivery
- **THEN** exactly one ordinary native prompt preserves those inputs and native prompt-hook edits
- **AND** visible text contains `/oc-beads:<stem>` and any exact untruncated literal details, while a durable versioned ocBeadsWorkflow v1 invocation snapshot retains the static instructions and installed resource paths
- **AND** single-line free text follows the command on the same line; multiline free text follows it on a new line, preserving its whitespace without generated headings or typed-argument parsing
- **AND** upstream-derived workflows assign no special plugin meanings to free-text arguments
- **AND** no synthetic pairing, retry, auxiliary model call or pending-command queue is introduced

#### Scenario: Request expansion and replay

- **WHEN** a retained tagged user message whose durable snapshot is present in the native latest-compaction context reaches primary or compaction context, including retained messages after replay or reload
- **THEN** its durable invocation snapshot is resolved through supported native session history and its request copy receives exactly one expansion, preserving content, foreign data, IDs and role without changing stored history or relying on model-message metadata
- **AND** outbound provider input contains no routing marker or serialized duplicate snapshot, with stable expansion across identical requests and current-turn instructions present
- **AND** missing, unknown or non-user metadata and unmarked historical messages remain untouched

#### Scenario: Auxiliary context and summary retention

- **WHEN** title or generate context uses workflow history
- **THEN** it receives no expanded action snapshot
- **AND** summary-path recent context remains compact, while existing compaction guidance asks for preservation of an active workflow’s requested outcome, unresolved inputs or explicit modes, and applicable authority limits without promising verbatim retention

#### Scenario: Existing bounded sync execution

- **WHEN** bare sync or an explicit explanation is requested
- **THEN** existing bounded action versus explanation behavior remains controlling, with actual executor identity and capabilities recomputed at execution
- **AND** ordinary synchronization uses supported `bd sync --no-adopt`, existing configuration, applicable sandbox and native permissions/holds, reporting real success, partial failure or blockers honestly
- **AND** no adoption, provisioning, --yes, force resolution, manual repair loop or historical replayed operation is inferred

#### Scenario: Native lifecycle ownership

- **WHEN** admission fails ambiguously, delivery is queued or steered, or cancellation, revert, reload or compaction occurs
- **THEN** native scheduling and lifecycle remain authoritative without plugin retry, re-admission or manufactured continuation
- **AND** pre-admission unload protection and existing overrides/disposal remain effective

#### Scenario: Legacy snapshots and idempotent precedence

- **WHEN** retained user history contains a valid version-1 ocBeadsSync snapshot, a valid version-1 ocBeadsWorkflow snapshot, or both
- **THEN** the generalized snapshot wins when both are valid, otherwise the valid snapshot is expanded
- **AND** recognized routing keys and serialized duplicate snapshots are excluded from provider input, expansion is stable across repeated requests, and malformed, unsupported, foreign and non-user metadata remains untouched in durable history
- **AND** new invocations write only ocBeadsWorkflow, without reconstructing old instructions from current command definitions or rewriting stored history

#### Scenario: Existing workflow authority and resource contracts

- **WHEN** any migrated workflow is invoked with action, help, guide, missing-input or explicit mode details
- **THEN** subject to the prime clarification above, its existing purpose, common instructions, all installed skill/resource paths, required targets and acceptance ownership remain controlling with actual execution-derived actor/capabilities/native permission
- **AND** restore remains display-only absent --apply, compact --auto and --dolt each need separate authority, QuickStart uses current installed guidance, stats means issue-database overview, and no implicit administration, cascade, initialization or repair is inferred

#### Scenario: Snapshot retrieval is unavailable

- **WHEN** a retained workflow invocation cannot resolve its durable snapshot through the supported native history path
- **THEN** the request exposes the missing-guidance condition rather than silently inventing or reconstructing its instructions
- **AND** the integration does not re-admit the prompt, replay the operation or reinterpret stored text as new authority

#### Scenario: Model switch restores older transcript beyond the readable context

- **WHEN** native compaction on model A is followed by switching to model B that cannot replay A's native window, and the host restores earlier ordinary user messages whose snapshots are absent from the native latest-compaction context
- **THEN** affected historical workflow instructions or captured diagnostic reports are explicitly reported unavailable rather than claimed restored
- **AND** accessible current snapshots still expand normally; host-supplied replay content and Beads issues, notes and checkpoints are not rewritten or deleted

## ADDED Requirements

### Requirement: Guarded workflow snapshot lifetime

The plugin SHALL attach eligible Beads context per request but regenerate guarded full prime only for initialization, restoration, retry, idle expiry, explicit refresh or potentially landed typed memory changes. Snapshot reuse SHALL NOT substitute for live operation checks.

#### Scenario: Ordinary work continues

- **WHEN** a valid snapshot exists for the same workspace, session and eligible audience without a refresh trigger
- **THEN** another execution, tool step, model or same-audience agent selection, or subagent launch acknowledgement reuses it without a generic recovery cue
- **AND** current identity and capabilities are rendered anew; targeted handoff guidance, interrupted work, incomplete reads and unresolved write warnings remain independently effective

#### Scenario: A snapshot is needed

- **WHEN** the first eligible request has no snapshot, including after reload, or follows completed conversation compaction
- **THEN** it uses a new guarded load or discloses the unavailable outcome, never a stale success
- **AND** moved, deleted or forked sessions cannot reuse another scope's snapshot or late result; ineligible recipients receive no injected context
- **AND** missing, withheld, failed and empty outcomes remain distinguishable with bounded retries; a hold is never bypassed

#### Scenario: Compaction events are delayed

- **WHEN** the host invokes the awaited compaction hook but lifecycle notifications lag or are absent
- **THEN** the hook retires the session snapshot without running prime or persisting anything; the next eligible request cannot reuse the pre-hook result even if workflow history lookup failed

#### Scenario: A gap separates eligible requests

- **WHEN** the interval since last use exceeds the positive configured refreshAfterIdleMinutes threshold (default 30 minutes), including within an execution
- **THEN** the next eligible request refreshes; at equality the gap alone does not refresh, and zero disables only idle expiry

#### Scenario: The user explicitly requests prime

- **WHEN** the registered package command `/oc-beads:prime` is invoked bare (no text or whitespace only)
- **THEN** invalidate the invoking session's snapshot so the next eligible context load after invocation uses the guard and obtains fresh prime or reports the limitation, even with idle expiry disabled
- **AND** the command adds no second prompt, shell fallback or duplicate load for coincident triggers

#### Scenario: A command is explained or replayed

- **WHEN** the user asks for help, supplies any nonblank free text, types a lookalike in chat, or history containing a prior invocation is expanded
- **THEN** that input does not itself force refresh; preserve normal prompt handling and ordinary independent context loads
- **AND** new prime guidance identifies the bare command and directs the agent to suggest it for conversational refresh requests rather than claim success or invent a refresh tool

#### Scenario: A worker reports progress

- **WHEN** a report wakes an idle parent or reaches an already active parent
- **THEN** the plugin supplies guidance to reconcile the actual report with current relevant task and knowledge reads before reliance or disclose the gap without claiming success
- **AND** neither a launch acknowledgement nor regenerated prime establishes completion or authorizes restarting work
