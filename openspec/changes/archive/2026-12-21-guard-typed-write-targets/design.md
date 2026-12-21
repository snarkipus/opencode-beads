## Context

Stack after guard-typed-close. Native prefix behavior varies by version.

## Goals / Non-Goals

Protect update, note, claim, release, comment and discoveredFrom. No new ownership policy or post-write graph read.

## Decisions

Reuse authorized show and exact get decoding. Preserve native eligibility, checks before each spawn and recovery after dispatch.

## Risks / Trade-offs

Separate read and write are not atomic. Permission rules must cover both resources.
