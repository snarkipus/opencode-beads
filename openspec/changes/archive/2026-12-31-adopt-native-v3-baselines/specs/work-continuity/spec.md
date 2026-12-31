# Spec Delta

## ADDED Requirements

### Requirement: Evidenced blocked-claim refusal

Typed claim SHALL return `not-claimed` for a blocked issue only when the whole native reply matches the captured local-blocker refusal and names the requested issue. It SHALL NOT infer this from the CLI version, exit code or dependency reads, or repeat native advice to force a claim. The existing already-assigned refusal SHALL keep its result. Any other unacknowledged started claim SHALL remain `uncertain`.

#### Scenario: Beads refuses a claim on a locally blocked issue

- **WHEN** an authorized claim starts and the complete native reply matches the captured local-blocker refusal for the requested issue
- **THEN** the result is `not-claimed` with the target, the actual actor and a plain statement that the issue is blocked
- **AND** no persistence gap is recorded and no second write is attempted

#### Scenario: The refusal is incomplete or does not match

- **WHEN** the failed claim reply is truncated, malformed, has text before or after the captured refusal, names another issue, reports more than one failure, includes standard output, concerns an external dependency or gives an unrecognized reason
- **THEN** the result is `uncertain` and retains the existing readback and recovery guidance
- **AND** a mention of the requested ID or the word "blocked" is not enough to change that result

#### Scenario: The issue is already assigned

- **WHEN** native Beads returns the existing already-assigned refusal for the requested issue
- **THEN** the result remains `not-claimed` under the existing evidence rules

#### Scenario: Native text recommends forcing the claim

- **WHEN** a failed claim reply includes advice to use a force option
- **THEN** the returned detail and any recovery text omit that advice for both `not-claimed` and `uncertain` results

#### Scenario: The caller receives a blocked refusal

- **WHEN** a claim returns `not-claimed` because the issue is blocked
- **THEN** packaged guidance directs the caller to report the refusal and stop dependent work, inspecting blockers only under existing permissions
- **AND** it does not suggest the native force override, a status update or another issue as a substitute for the claim

### Requirement: Native claim lease guidance

Packaged guidance SHALL explain that a claim's assignment and its lease are separate, and that an authorized worker renews its lease through the native CLI under its actual actor. The integration SHALL NOT add a typed heartbeat, renew leases automatically or direct workers to reclaim other claims.

#### Scenario: Work can outlast its lease

- **WHEN** a worker holds a claim in a project that returns stale claims to ready work
- **THEN** guidance directs it to renew the lease during long work with separately authorized direct shell
- **AND** if renewal is unavailable, the worker discloses that limitation rather than claiming continued protection

#### Scenario: Renewal fails

- **WHEN** a native heartbeat is refused or its result is uncertain
- **THEN** guidance directs the worker to stop further writes and read the current assignee and status before continuing
- **AND** it does not force, reassign or automatically repeat the claim

### Requirement: Separate evidence for composed discovery

Release qualification SHALL measure uncoached typed discovery and data-dependent composition separately from durable Beads outcomes. Neither result SHALL stand in for the other.

#### Scenario: An uncoached agent composes dependent reads

- **WHEN** a fresh agent receives an ordinary work request that does not name Beads tools, operations, Code Mode or a calling pattern
- **THEN** composition is credited only when records attributed to one Code Mode program show a completed, successful Beads read returning an issue ID and a later completed, successful Beads read using that ID as input
- **AND** the later read returned the issue needed for the request, and the ID was not available to the agent before the first read or from another call

#### Scenario: Only part of the chain is recorded

- **WHEN** the records do not show the first read's returned ID, the second read's input or the successful completion of both
- **THEN** composition is reported as telemetry unavailable, not as observed or as an agent failure to compose
- **AND** permission requests alone, program text and independent readback do not fill the gap

#### Scenario: Final state is correct without composition

- **WHEN** the requested Beads state is correct and complete records show no qualifying chain
- **THEN** the durable outcome is reported as correct and composition is reported as not observed

#### Scenario: Durable outcome is verified

- **WHEN** a qualification session ends
- **THEN** a separate native CLI process checks issue state, assignee and relevant events
- **AND** agent prose, exact program text and transcript wording are not used as pass evidence

## MODIFIED Requirements

### Requirement: Typed daily-loop composition

The integration SHALL require Beads 1.5.0 or later and expose the sixteen-operation beads daily-loop namespace with declared discriminated outputs and fixed supported argv in the accepted subcommand-first canonical form with --sandbox. It SHALL preserve CLI state/claim ownership, per-operation permissions, executor attribution, partial/uncertain outcomes and sole acknowledgement. It SHALL NOT expose generic argv or workflow macros, infer authority from readiness, or retry ambiguous writes.

#### Scenario: Bounded discovery is incomplete

- **WHEN** a bounded query, batch get or direct-edge read is incomplete or partly fails
- **THEN** results identify query scope, per-ID failures and exact or unknown completeness
- **AND** unknown or failed data is not reported as missing, empty or unblocked

#### Scenario: Claim or create outcome is uncertain

- **WHEN** a started claim or create lacks authoritative acknowledgement
- **THEN** the result or recovery state preserves operation, target/query, actual actor and uncertainty
- **AND** claim acknowledgement requires the actual executor as assignee in the actionable state; not-claimed requires evidenced non-claim rather than guessed CLI error text
- **AND** an uncertain create requires search/readback before any caller-considered retry

#### Scenario: Dependent writes compose

- **WHEN** authorized work sequences claim, checkpoint and optional closure
- **THEN** each operation uses its own canonical permission resources and post-approval/pre-spawn guard, location, actor and cancellation checks
- **AND** dependent writes are ordered and stop on rejection or non-acknowledgement, with no transaction or exactly-once promise
- **AND** closure still requires caller authority and acceptance evidence

#### Scenario: Canonical execution preserves permission and sync policy

- **WHEN** a typed read or write is prepared
- **THEN** its resource exactly renders qualified subcommand-first argv with --sandbox on all operations and derived --actor on writes, inserted after operation arguments and before any -- free-text terminator
- **AND** no automatic sync or additional permission rules compensate for changed prefixes

#### Scenario: Execution is refused before spawn

- **WHEN** input is invalid, actual identity is unavailable, a guard hold applies or location changes
- **THEN** the accepted pre-spawn refusal remains thrown; permission rejection and cancellation also propagate unchanged
- **AND** no executed:false result branch replaces the refusal; a started interrupted write retains recovery uncertainty even without a returned normal value

#### Scenario: CLI contract is unsupported

- **WHEN** a proposed filter, argv or output shape is not established on supported minimum/current Beads
- **THEN** the schema does not advertise that unsupported contract and the affected core operation stops for review if no supported mapping exists
- **AND** no implicit version bump, routing repair or invented conflict response supplies the missing contract

#### Scenario: Executor adds an attributed issue comment

- **WHEN** an authorized executor calls `beads.comment` with a full issue ID and text
- **THEN** the adapter requests one native comment with the executor as both actor and author, without changing notes, status or assignment
- **AND** it rejects blank text or an identity override before execution and acknowledges only a matching comment with a native comment ID, issue ID, author and exactly the submitted text

#### Scenario: Executor releases an active claim

- **WHEN** an authorized executor calls `beads.release` with a full issue ID
- **THEN** one native `bd unclaim` uses the actual executor as both actor and required assignee, leaving status eligibility to Beads (including assigned `open` and `in_progress` issues)
- **AND** an ownership mismatch leaves the issue unchanged; the adapter never forces, reassigns, closes or substitutes an update for native release
- **AND** acknowledgement requires the requested issue returned open and unassigned

#### Scenario: A handoff write is not acknowledged

- **WHEN** a started comment or release lacks a matching acknowledgement
- **THEN** the result or recovery state preserves `uncertain` unless non-execution is established; neither an unclaim exit code alone nor diagnostic prose proves non-execution
- **AND** recovery for uncertain writes identifies the operation, issue and actor without replaying private text, and directs the caller to check comments or issue state respectively before considering another write
- **AND** no automatic retry, coupled write or additional authority follows

#### Scenario: Submission evidence exists only in discussion

- **WHEN** a caller requests `tools.beads.thread({id})` for one full issue ID
- **THEN** the integration SHALL independently permission a single read and return matching native comments in native order with issue ID, exact text, author, timestamp and any supplied comment ID
- **AND** it SHALL report unknown overall completeness, distinguish a valid empty array from missing or invalid data and leave `get` lookup completeness and `comment` write behavior unchanged
- **AND** it SHALL NOT infer submission evidence or an atomic snapshot from separate reads

#### Scenario: A discussion cannot be read reliably

- **WHEN** the host denies or cancels the read, the target changes, the command fails, or the response is malformed, misdirected or known to be truncated
- **THEN** the integration SHALL preserve the existing host rejection, interruption or read failure rather than returning empty or partial success
- **AND** it SHALL NOT automatically retry, substitute a different route or acknowledge a prior write

#### Scenario: A shortened ID resolves to an empty discussion

- **WHEN** the single `bd show ID --include-comments --json --sandbox` response identifies a different issue
- **THEN** the integration SHALL reject it even if the count is zero
- **AND** success SHALL require exactly one matching issue, a nonnegative integer count consistent with validated rows, no omission indication and no unrelated issue fields in the projection; absent comments are empty only with explicit zero count

#### Scenario: Reopen one closed issue with a reason

- **WHEN** a caller supplies one full issue ID and a nonblank literal reason to `tools.beads.reopen`
- **THEN** the adapter SHALL authorize both exact commands and require successful `bd show ID --json --sandbox` with one matching closed issue before one native `bd reopen` with the exact reason, JSON, executor actor and sandbox
- **AND** it SHALL preserve permission and cancellation identity and recheck execution guards before each spawn, without claiming, substituting an update, or retrying
- **AND** a failed, ambiguous, nonclosed or mismatched preflight SHALL prevent the write

#### Scenario: Distinguish acknowledgment from verification

- **WHEN** reopening starts
- **THEN** only successful exit with exactly one matching open issue SHALL acknowledge the transition; a missing or ambiguous receipt or interruption without acknowledgement SHALL preserve write uncertainty and identify the actor and issue without exposing the reason in recovery
- **AND** neither outer completion nor current status SHALL constitute verification of the recorded reason or actor

#### Scenario: Close an exact issue with a literal reason

- **WHEN** an executor requests typed close with a full ID and nonblank reason
- **THEN** the adapter SHALL authorize both exact commands before execution and require one exact, nonclosed issue from a successful sandboxed JSON show before launching native close with executor actor and literal reason
- **AND** refusal, cancellation, changed execution context or an invalid preflight SHALL prevent the write without substituting another operation
- **AND** only a successful single matching closed issue with the exact close_reason SHALL acknowledge the requested state; ambiguous started writes SHALL retain uncertainty without an automatic retry

#### Scenario: Confirm exact references before writes

- **WHEN** calling update, claim, release, note, comment or create with discoveredFrom
- **THEN** the adapter SHALL authorize both exact commands together and require a successful sandboxed JSON show of one exact matching issue for id or discoveredFrom before mutation, leaving eligibility to native Beads
- **AND** an expected read failure or mismatched reply SHALL return failed without mutation or write notification; rejection and cancellation propagate and per-spawn checks and started-write uncertainty remain intact
- **AND** plain and parent-only creation SHALL request no extra read; no operation promises atomicity or inferred graph verification

#### Scenario: Read direct edges of an exact root

- **WHEN** edges requests neighbors of an issue
- **THEN** the adapter SHALL authorize sandboxed JSON show and dep list together before either runs and require one valid issue matching the requested ID exactly before listing
- **AND** expected preflight failures SHALL fail the read without listing or notifying a write; cancellation, refusal and per-spawn checks remain in force
- **AND** find parent remains a literal filter; an empty or complete result does not establish parent existence

#### Scenario: Add one directed dependency

- **WHEN** an authorized caller invokes addDependency with distinct full issue IDs id and dependsOn and an explicit type blocks, related or discovered-from
- **THEN** the adapter SHALL authorize both exact JSON show reads and one actor-attributed sandboxed dep add together, check each identity before mutation and preserve cancellation and per-spawn checks
- **AND** failed identity checks SHALL withhold the mutation and return failed without notifying a write
- **AND** only a successful schema_version 1 added receipt matching issue_id, depends_on_id and type SHALL acknowledge the relation, not novelty or audit attribution
- **AND** ambiguous started writes SHALL retain both IDs and type for separately authorized reconciliation without automatic retry, removal or reparenting
