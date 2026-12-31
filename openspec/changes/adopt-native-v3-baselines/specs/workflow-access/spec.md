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
- **THEN** it briefly says the installed version is not supported, says to back up with that CLI before replacing it, links to the upstream upgrade notes and leaves any upgrade or migration to the operator
- **AND** it does not give an upgrade procedure or claim to know the store's schema or whether migration is required

#### Scenario: The older plugin release can support the installed CLI

- **WHEN** the installed CLI is 1.3.1 or later but below the minimum
- **THEN** the message names exact plugin release 2.8.4 as the option for staying on that CLI with a host 2.8.4 admits
- **AND** below 1.3.1 it states that 2.8.4 does not support the installed CLI and does not offer it as a fallback

### Requirement: Native store refusal stops the typed operation

When a supported CLI refuses store access until an operator decides about migration, the affected typed operation SHALL stop and return a short, fixed handoff to the operator. The integration SHALL NOT grant consent, migrate, retry or offer a workaround, and SHALL leave the compatibility decision to native Beads. It SHALL NOT promise that the refused command left the store untouched.

#### Scenario: A read or preflight is refused

- **WHEN** a typed read or a write's preflight fails and the CLI's error output contains its structured migration-consent field, alone or with other text around it
- **THEN** the operation reports `failed` and starts no further native command, and any requested IDs it did not read are reported as unread rather than missing
- **AND** the detail says that an operator must decide, that a backup comes first and where the upstream upgrade notes are
- **AND** it omits the native error text, including any migration, force, consent or synchronization command

#### Scenario: A dispatched write is refused

- **WHEN** a write was already started and its error output contains the same field
- **THEN** the result stays `uncertain` and retains its readback and recovery guidance, with the same operator handoff in place of the native text
- **AND** the refusal is not reported as proof that nothing was written

#### Scenario: An error only mentions migration

- **WHEN** a failed command mentions migration, schema or consent without the structured field
- **THEN** existing failure handling applies and the result does not claim that a migration decision is required

#### Scenario: Other information remains available

- **WHEN** the store is refused but the CLI is supported
- **THEN** diagnostics that do not depend on store access still report their observations and do not infer store compatibility
- **AND** native prime output, including a notice that memories were skipped, is preserved

#### Scenario: A release raises the Beads minimum

- **WHEN** a plugin release raises the minimum across a Beads schema change
- **THEN** its documentation says that migration, restore, clone adoption and shared-server upgrades are not qualified by the plugin, and links to the upstream instructions
- **AND** any earlier migration trial is recorded with its failures and limits, not presented as support for upgrades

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
