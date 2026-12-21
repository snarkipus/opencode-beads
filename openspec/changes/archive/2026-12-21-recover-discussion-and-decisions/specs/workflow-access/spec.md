## ADDED Requirements

### Requirement: Evidence-aware recovery and decisions

The plugin SHALL guide search, show, comments and decision according to requested evidence, authorized scope and verified outcomes.

#### Scenario: Search misses relevant text

- **WHEN** a user seeks an issue by description, notes or discussion
- **THEN** guidance distinguishes issue and memory search, identifies appropriate scoped field or discussion reads and reports limits without inferring absence from a simple miss

#### Scenario: Issue details omit discussion

- **WHEN** show or comments requires discussion not returned by a detail read
- **THEN** guidance calls for an authorized thread read with authors and timestamps or disclosure of the gap, not treating a count or complete batch as thread content
- **AND** ordinary detail reads do not require fetching all discussions

#### Scenario: Comment acknowledgement is missing

- **WHEN** an authorized full-ID discussion write has an uncertain outcome
- **THEN** guidance distinguishes comments from task notes and requires separately authorized reconciliation by target, author, body and available reference before considering another write
- **AND** ambiguous or unavailable evidence remains unresolved without blind replay

#### Scenario: Ordinary versus structured decision

- **WHEN** asked to record a decision
- **THEN** guidance uses the established project home unless structured Beads recording is explicitly requested, clarifies missing required details and preserves rationale, supplied alternatives and affected work
- **AND** it does not silently substitute a task, invent a destination or create an extra record

#### Scenario: Retrieve decision history

- **WHEN** asked to list or show structured decisions
- **THEN** guidance addresses type, requested status scope including retired decisions when applicable, result limits, rationale and relevant links without mutation

#### Scenario: Link or retire a decision

- **WHEN** a replacement or association is requested
- **THEN** guidance distinguishes association from supersession, checks targets, requires retirement authority before closure and verifies both records, relationship direction and requested audit evidence
- **AND** it reports confirmed IDs and incomplete steps separately, reconciling uncertain effects before retry

#### Scenario: Capability gap versus refusal

- **WHEN** a required operation is unavailable, denied, cancelled, held or unsuccessful
- **THEN** guidance distinguishes unsupported capabilities from failed attempts, preserves direct shell authorization and executor safeguards, stops dependent work on failure and reports gaps without bypass, automatic retry or false success

## MODIFIED Requirements

### Requirement: Compact workflow history with effective instructions

The integration SHALL present all 29 WORKFLOWS callbacks as compact native user invocations while preserving full effective action/authority instructions, command descriptions and installed guidance. The integration SHALL preserve native Beads vocabulary and semantics where applicable, distinguish inherited workflow abstractions from CLI aliases, and reserve plugin-specific syntax for plugin-owned capabilities. Diagnostics SHALL retain its dynamic observed-report path and report selectors.

#### Scenario: Deliberately migrated workflow presentation

- **WHEN** a user invokes any of the 29 WORKFLOWS callbacks
- **THEN** its visible entry is the compact command invocation with exact user free text rather than generated workflow instructions
- **AND** all command names, authority contracts and installed resource paths remain unchanged
- **AND** bare prime requests a guarded refresh; delete, export, import and rename-prefix use the consequential workflow guidance, and search, show, comments and decision use the evidence-aware recovery guidance; other purposes remain unchanged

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
- **THEN** subject to the workflow clarifications above, its existing purpose, common instructions, all installed skill/resource paths, required targets and acceptance ownership remain controlling with actual execution-derived actor/capabilities/native permission
- **AND** restore remains display-only absent --apply, compact --auto and --dolt each need separate authority, QuickStart uses current installed guidance, stats means issue-database overview, and no implicit administration, cascade, initialization or repair is inferred

#### Scenario: Snapshot retrieval is unavailable

- **WHEN** a retained workflow invocation cannot resolve its durable snapshot through the supported native history path
- **THEN** the request exposes the missing-guidance condition rather than silently inventing or reconstructing its instructions
- **AND** the integration does not re-admit the prompt, replay the operation or reinterpret stored text as new authority

#### Scenario: Model switch restores older transcript beyond the readable context

- **WHEN** native compaction on model A is followed by switching to model B that cannot replay A's native window, and the host restores earlier ordinary user messages whose snapshots are absent from the native latest-compaction context
- **THEN** affected historical workflow instructions or captured diagnostic reports are explicitly reported unavailable rather than claimed restored
- **AND** accessible current snapshots still expand normally; host-supplied replay content and Beads issues, notes and checkpoints are not rewritten or deleted
