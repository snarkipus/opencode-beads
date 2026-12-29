## MODIFIED Requirements

### Requirement: Explicit native availability and fallback

Qualification SHALL target exact OpenCode 2.3.0, 2.4.1, 2.4.2, 2.4.3, 2.4.4, 2.4.5, 2.4.6, 2.5.0, 2.5.1, 2.6.1, 2.6.3, 2.6.4, 2.6.5, 2.6.6, 2.6.7, and 2.7.0. Registration and diagnostics SHALL share `>=2.3.0 <2.4 || 2.4.1 || 2.4.2 || 2.4.3 || 2.4.4 || 2.4.5 || 2.4.6 || 2.5.0 || 2.5.1 || 2.6.1 || 2.6.3 || 2.6.4 || 2.6.5 || 2.6.6 || 2.6.7 || 2.7.0`. Admission SHALL NOT imply measured compatibility. Pins SHALL be preserved. No 2.1 shim or silent migration. Publication needs separate approval.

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
