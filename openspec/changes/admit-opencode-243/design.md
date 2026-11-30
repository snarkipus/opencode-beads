## Context

Base: bfac534; upstream tagged-tree review found no consumed API break.

## Goals / Non-Goals

Qualify one patch, not all 2.4.x hosts. Experimental helpers and deeper investigation are separate.

## Decisions

Keep explicit stable exceptions. Freeze the candidate before native verification; compare final package members to the probed archive. Repeat the probe for changed runtime, shipped guidance or compatibility fields.

## Risks / Trade-offs

An isolated model route may be unavailable. Hold the combined patch on blocked or failed qualification. The host SQLite migration is not tested by a fresh profile. No operator rollout.
