## Context

On embedded Beads 1.3.1, 1.3.4, 1.4.0 and 1.4.1, a P4 bug behind fifty P1 tasks was absent from bounded discovery but present with native filters.

## Decisions

Use single native filters with the existing extra row for truncation detection. Preserve zero explicitly. Reject unknown types because ready can silently return no rows where list reports an error. Do not expand create types. Aliases, custom types, search ranges and offsets remain outside this change. Do not fetch unbounded data or emulate paging.

## Risks and rollback

Existing callers omit the new fields. Reverting the extension restores rejection of these fields without a migration.
