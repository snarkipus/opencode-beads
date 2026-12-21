# Design: Ask for the evidence the task needs

## Context

With bd 1.3.4, typed get returned a complete issue batch with comments omitted. Typed find missed known non-title text. A real comment persisted despite a suppressed acknowledgement. Typed create and find rejected decision creation and type filtering respectively, while native commands worked. These are fixture observations, not host qualification.

## Goals / Non-Goals

Keep small reads small. Recover missing evidence deliberately, preserve durable rationale and avoid duplicate writes. Do not fetch every thread, patch the CLI, widen typed schemas or introduce a second decision ledger.

## Decisions

- Put the selection and stop rules in each command. Keep syntax examples in existing resources. Prefer supported typed actions. Discover capabilities before acting; missing functionality is not a failed call. Only use eligible separately authorized, visible direct shell outside execute with current help, sandbox, actual executor, location and guard checks. Never switch routes around failure, denial, a hold or cancellation.
- Distinguish search from project memory. Use bounded reads, native list filters `--desc-contains` or `--notes-contains` as appropriate, and `bd comments <id> --json --sandbox` for a relevant thread. A comment count is not discussion. Preserve time and author. Use full IDs. Distinguish a new discussion post from editing task notes.
- Keep ordinary decisions in the established home. For explicitly structured Beads requests, use supported `bd create --type decision` with title and rationale, `bd list --type decision` with status scope and limits (include closed when requested), and show by ID. No invented `bd decision`. Verify affected targets before writing. Use related edges only for requested associations. `bd supersede <old> --with <new>` retires the old record; it does not itself ensure rationale appears on the predecessor. Preserve required audit evidence with authorized operations and verify each step.

## Risks / Trade-offs

Direct shell may be unavailable. Report the specific gap, never broaden permission. A confirmed creation followed by failed association is partial success. Independent reconciliation requires separate authority; it is not automatic fallback. Revisit typed changes only for a demonstrated remaining gap.

## Migration Plan

No store changes. Preserve saved replay metadata and Package 1 changes in shared files. Revert only this package's instructions, resources and expectations if needed. Do not undo user operations.
