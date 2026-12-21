# Design

## Context

Plugin 2.6.5 on OpenCode 2.6.5 with bd 1.3.4 reloaded prime on each of seven executions but only once across four requests in one uninterrupted turn. Removing start invalidation alone missed an external memory edit even on explicit prime. A delayed request demonstrated that positive idle expiry still works within one execution. No provider cost or model behavior is inferred.

Beads v1.4.0 `cmd/bd/setup/claude.go` registers SessionStart, while `plugins/beads/.claude-plugin/plugin.json` also declares PreCompact. Neither makes every message a new session. OpenCode attaches ephemeral context, so reuse the content rather than omitting it. Beads can cap memories; even fresh prime cannot replace a relevant read.

## Goals / Non-Goals

Preserve bootstrap and recovery with native per-request identity, permission and capability handling. Do not build a synchronization service, add timers, infer reports, change note-taking policy or guarantee model compliance.

## Decisions

Preserve native Beads CLI vocabulary and semantics wherever applicable. Retain useful upstream workflow abstractions. Reserve plugin-specific command syntax for genuinely plugin-specific capabilities. Diagnostics owns its report selectors. The typed Code Mode interface is not a slash-command grammar.

- Keep the existing context controller, audience keys, lifecycle cleanup, abort handling and retry deadlines. Stop grouping execution start and selection with recovery. Separate targeted interruption, failure and handoff evidence from eviction. Keep compaction restoration and avoid relying on an observational event as an awaited barrier. In the awaited compaction hook invalidate the session cache synchronously after the unload check, before history lookup or early returns. Preserve references and gaps; no prime, persistence or summary changes there. Retain failure disclosure. A failed compaction can therefore also cause a reload. Check the first post-compaction request on a real host.
- Keep the inactivity option as a resume approximation, measured between eligible uses, not a freshness SLA or background timer. A waking parent and an already running one need the same reconciliation. Provide guidance for existing permissioned reads and disclosure, not a report detector. The agent chooses whether to follow it; assess the workflow separately from plugin delivery. A child acknowledgement is not its report.
- Preserve the existing controller-wide invalidation for typed `remember` that may have landed. Do not copy it to issue writes. In isolated default stores on bd 1.3.1, 1.3.4 and 1.4.0, full prime was byte-identical before and after create, claim, note, comment, update, release and close; remember changed it in each. The inspected native rendering path reads memories, not the issue inventory. This resolves the October parity design's conditional hold for these supported paths, not all future CLIs. Keep the existing CLI comparison as a reason to reassess if content changes. Never weaken write readback or per-operation guards.
- Use the live package command callback after the unload check and before its single native prompt. Only a bare invocation (absent or whitespace-only text) requests invalidation, not immediate CLI work. Preserve literal text, non-prime descriptions, override precedence and snapshot transport. Clarify only the prime description and newly captured guidance, leaving prior snapshots intact. Check only whether text is blank; do not parse its content or rewrite it. Never infer invocation from transcript text. If queued, steered or rejected, an intervening eligible request can consume the invalidation; promise the next eligible load, not delivery-time freshness or rollback. Do not pair messages or manufacture a retry.

## Risks / Trade-offs

External edits, including direct shell writes and changes to templates or workspace configuration, can outlive a snapshot during continuous activity. Disclose this in standing guidance; request fresh context intentionally or read current facts directly. Retain scope retirement and real operation checks. Do not silently reuse a stale success after failed refresh. If native delivery cannot preserve the contract, stop with the observed counterexample rather than adding machinery.

## Migration Plan

No stored format changes. Update the guide and integration reference with the behavior change. Reverting the plugin restores earlier regeneration behavior; no data repair is involved.
