# Spec Delta

## ADDED Requirements

### Requirement: Backup-first refusal of older CLIs

When the installed Beads CLI is below the supported minimum, context loading, typed operations and diagnostics SHALL each run no `bd` command other than the version check. Context and typed operations SHALL be withheld. Messages SHALL NOT tell an agent to upgrade, migrate or bypass the refusal.

#### Scenario: An older CLI is used from any entry surface

- **WHEN** context loading, a typed operation or diagnostics observes a CLI version below the minimum
- **THEN** that surface runs no workspace, prime, issue, hook-listing, remote-listing or migration command
- **AND** its message names the installed and required versions

#### Scenario: Diagnostics reports an older CLI

- **WHEN** diagnostics confirms that the CLI is below the minimum
- **THEN** it reports hook and remote observations as withheld for that reason, not as failed or absent
- **AND** hook listing is unchanged when the CLI is supported or its version cannot be confirmed

#### Scenario: A person needs to choose the next step

- **WHEN** a context notice, typed refusal or diagnostics report describes a CLI below the minimum
- **THEN** it says to back up with the currently installed CLI before replacing it and leaves any upgrade or migration to the operator
- **AND** it does not claim to know the store's schema or whether migration is required

#### Scenario: The older plugin release can support the installed CLI

- **WHEN** the installed CLI is 1.3.1 or later but below the minimum
- **THEN** the message names exact plugin release 2.8.4 as the option for staying on that CLI with a host 2.8.4 admits
- **AND** below 1.3.1 it states that 2.8.4 does not support the installed CLI and does not offer it as a fallback

#### Scenario: A supported CLI meets an unmigrated store

- **WHEN** a supported CLI refuses store access until the operator consents to migration
- **THEN** registered typed operations report that an operator decision is required, and do not grant consent or run migration

### Requirement: Migration evidence before publication

A release that raises the Beads minimum across a schema change SHALL have disposable migration and recovery evidence before publication. This evidence SHALL be separate from plugin qualification and SHALL NOT use operator stores.

#### Scenario: An existing store is upgraded and recovered

- **WHEN** the evidence is collected for stores created by Beads 1.3.4 and 1.4.2
- **THEN** each record shows the refusal before consent, the migrated content compared with the original, and a restored backup opened with the original CLI
- **AND** user documentation states that upgrades from 1.3.1 through 1.3.3 were not tested

#### Scenario: Several clients use the same data

- **WHEN** the evidence covers synchronized clones and a shared server
- **THEN** it records one designated migration for each database, adoption by an unchanged clone, and the outcome for a clone with unpublished work

#### Scenario: Migration evidence is missing or fails

- **WHEN** a required upgrade or recovery step is unrun, fails or loses data, or a store from 1.4.x or older opens without the expected consent refusal
- **THEN** publication stops for an owner decision
- **AND** passing plugin qualification does not satisfy the missing evidence

## MODIFIED Requirements

### Requirement: Explicit native availability and fallback

Qualification SHALL target exact OpenCode 2.7.0. Registration and diagnostics SHALL share `2.7.0`, and the optional peer SDK range and development SDK pin SHALL match it. Admission SHALL NOT imply measured compatibility. Pins SHALL be preserved. No 2.1 shim or silent migration. Publication needs separate approval.

#### Scenario: A different host version is considered

- **WHEN** a future admitted patch or a version outside the declared range is considered
- **THEN** an admitted patch is not described as tested without measured evidence, and an out-of-range host remains unsupported pending explicit contract review
- **AND** registration and diagnostics SHALL report refusal outside the stable selector

#### Scenario: Host cannot satisfy N1

- **WHEN** the host lacks the selected permission or lifecycle contract
- **THEN** the integration reports the unsupported path and does not enable privileged fallback execution or silently weaken guarantees

#### Scenario: Experimental capability is considered

- **WHEN** a released experimental mechanism could improve task flow or recovery
- **THEN** the packet records its semantics, qualification, maintenance and fallback consequences before adoption
- **AND** instability alone is neither approval nor automatic exclusion

#### Scenario: Plugin reloads or a session changes location

- **WHEN** registrations are unloaded or a session moves, forks or is deleted
- **THEN** the selected integration disposes or re-resolves affected state and observers without leaking task context across sessions or locations
- **AND** it preserves user overrides and does not claim cleanup guarantees a final durable write
