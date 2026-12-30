## ADDED Requirements

### Requirement: Sequential composition of Beads reads

The packaged Beads Code Mode reference SHALL distinguish programmatic composition from parallel execution.

#### Scenario: Following dependent reads

- **WHEN** the next read follows deterministically from earlier results
- **THEN** guidance favors passing results directly within one program, batching where supported and projecting decision evidence while preserving failures, partial results and unknowns
- **AND** decisions requiring judgment and authorized ordered writes retain their existing boundaries

#### Scenario: Independent reads against one store

- **WHEN** independent reads could overlap
- **THEN** guidance recommends sequential calls regardless of storage mode, without prescribing a parallel batch size or prohibiting concurrency
