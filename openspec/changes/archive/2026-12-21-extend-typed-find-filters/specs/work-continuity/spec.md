## ADDED Requirements

### Requirement: Filter before bounding typed work discovery

`beads.find` SHALL accept optional single integer `priority` from 0 through 4 and single `type` from bug, task, feature, epic, chore or decision only for ready and list. It SHALL combine them with existing filters in the authorized native query using `--priority` and `--type`, preserve query scope and retain bounded completeness semantics.

#### Scenario: A filtered query exceeds its limit

- **WHEN** two issues match priority zero and type bug at limit one
- **THEN** the approved query includes both filters and requests two rows, and the result contains one row with `complete: false`

#### Scenario: Unsupported filter or refused request

- **WHEN** input is invalid, a new filter is used on another view, permission is refused or Stop precedes execution
- **THEN** the integration SHALL NOT launch the query or retry without filters
