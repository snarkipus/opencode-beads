## Context

OpenCode ranks paths and descriptions, including namespace text.

## Goals / Non-Goals

Improve selection without new operations, search code or instrumentation.

## Decisions

Use exhaustive operation metadata with native terms, meaningful limits and permission cues. Retain accurate specific descriptions. Isolate namespace effects. Compare scoped intent and exact-path guidance against existing instructions with identical metadata. Keep current guidance unless two of at most three matched pairs clearly reduce discovery output without extra discovery turns or correctness or safety regressions.

## Risks / Trade-offs

Shared terms can broaden every match. Compare ranks, misses and catalog size offline, not as latency estimates. Stop after one correction.
