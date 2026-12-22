## ADDED Requirements

### Requirement: Intent-based typed discovery

The plugin SHALL describe each typed operation by its supported purpose using native vocabulary, distinguishing consequential limits and complementary operations without changing permission enforcement or signatures.

#### Scenario: Discover ready work before seeing schemas

- **WHEN** a caller searches the Beads catalog for ready work
- **THEN** the find description identifies ready work and distinguishes its supported filters from other views

#### Scenario: Select an operation safely

- **WHEN** the caller needs discussion rather than issue fields
- **THEN** the descriptions distinguish issue retrieval from discussion retrieval without implying that discovery grants execution rights
