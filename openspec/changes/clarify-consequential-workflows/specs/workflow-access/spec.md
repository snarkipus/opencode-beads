## ADDED Requirements

### Requirement: Consequential workflow guidance

The plugin SHALL deliver guidance for delete, import, export and rename-prefix that identifies consequential effects, limits execution to authorized scope and distinguishes verified results from unknowns.

#### Scenario: Delete has wider or uncertain effects

- **WHEN** deletion or orphaning could affect children or non-child dependents
- **THEN** the guidance requires establishing affected identities against authorized scope before mutation, not accepting totals alone
- **AND** it directs the agent to stop and explain unresolved or excess impact without attempting mutation or substituting another action

#### Scenario: Transfer selection

- **WHEN** importing or exporting records
- **THEN** the guidance requires resolving source, destination and authorized record classes, distinguishing opt-in memory from broader `--all`
- **AND** it directs verification of actual transferred content within scope rather than relying on counts or preview alone

#### Scenario: Import collision or pending changes

- **WHEN** planning an import
- **THEN** the guidance calls for resolving same-key overwrites, missing timestamps and authority for stale replacement before writing
- **AND** it warns that unrelated pending edits may be committed even with automatic commits disabled and requires a verified clean working set when isolation matters or a stop

#### Scenario: Import reports success or partial progress

- **WHEN** an import may have written records
- **THEN** the guidance calls for checking affected issues, memories and relevant history against prior state, distinguishing actual creations, updates, skips and memory effects even when created counts include updates
- **AND** it requires disclosure of verification gaps and reconciliation of partial or uncertain writes before any retry

#### Scenario: Prefix change

- **WHEN** a prefix change is requested
- **THEN** the guidance requires inspecting scope and previewing before execution, then checking representative IDs, relationships and text references after execution
- **AND** it requires reporting leftovers or gaps rather than assuming all fields changed or performing unrequested repairs

#### Scenario: Scope and permission are distinct

- **WHEN** a consequential workflow is invoked
- **THEN** the guidance preserves explanation-only requests, asks only for missing inputs or unresolved authority, and directs sufficiently scoped permitted actions without an extra confirmation gate
- **AND** it preserves executor attribution, cancellation and separately authorized shell access without bypassing denials, inferring setup or sync, or claiming unverified success
