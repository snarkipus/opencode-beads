# Design: Put the stop condition at the point of use

## Context

OpenCode submits compact command instructions with on-demand resources. Native Beads owns execution. The general scope requirement already distinguishes actions from help; this change explains what scope means when effects extend beyond the named object.

## Goals / Non-Goals

Make safe, authorized actions straightforward and report what actually happened. Do not implement a graph walker, automatic clean-up, CLI adapter, version matrix or new permission path. Keep free-text inputs, executor attribution, sandbox, cancellation and uncertainty handling intact.

## Decisions

- Put the consequential check in each command, not just a resource the agent might never open. Keep examples in the linked resources. Use installed help for syntax and observed state for outcomes, not inherited promises.
- For delete, compare the requested set with actual deletion and orphaning candidates. Authorized show/dependency reads can resolve a count-only preview. If they cannot, stop; do not try the destructive operation to find out.
- For transfers, confirm source, destination and selected record classes. Memory is opt-in; `--all` is broader. Inspect collisions and timestamps before import. Missing timestamps are not proof of freshness. Treat `--allow-stale` as an explicit overwrite decision, not routine recovery. Import may commit unrelated pending changes even with auto-commit off. Stop rather than stash, commit or clean on the user's behalf when isolation is required and not established.
- For rename, preview scope and compare representative identifiers, edges and free text afterward. Report residual references and sampling limits. Do not silently repair them.

## Risks / Trade-offs

More reads cost time and may be denied. Name the missing evidence; never route around refusal. Compare pre/post state and relevant history because a preview may not validate input and a created count may include updates. Treat partial or uncertain effects as unresolved before retry. Guidance is not enforcement: a payload test proves delivery, not model judgment.

## Migration Plan

No data migration. Preserve historical replay metadata; apply the new text to new submissions. Roll back by reverting this guidance, resources and corresponding test expectations together. That does not reverse user operations.
