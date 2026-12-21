# Implementation plan

## 1. Confirm the baseline

- [x] 1.1 After owner acceptance and verified tracker access, reconcile planning and review records and map this checklist to one implementation Bead. Integrate on the accepted Package 1 baseline, preserving Prime and shared resource edits. Read AGENTS.md and the repository code-simplification skill.
- [x] 1.2 Extend `tests/workflows.test.ts` for submitted metadata, resource selection and replay across all four scenarios of command use. Demonstrate missing guidance with focused failing tests. Test delivered constraints rather than inferring agent behavior from strings.

## 2. Align instructions and resources

- [x] 2.1 Edit only search, show, comments and decision in `src/workflows.ts`. Align CLI_REFERENCE, RESUMABILITY and INTEGRATION_PATTERNS under `assets/oc-beads/resources/` with CODE_MODE. Check installed 1.3.4 syntax, scope, denial, uncertainty and no automatic fallback.
- [x] 2.2 Inspect actual payload differences before adding only four overrides in `tests/command-payload-parity.test.ts`. Preserve prior exceptions and historical fixtures. Run `bun test tests/workflows.test.ts tests/command-payload-parity.test.ts tests/host-workflow-registration.test.ts tests/docs.test.ts`, `bun test`, `bun run check`, `bun run test:package`, strict OpenSpec validation and `git diff --check`.

## 3. Verify behavior

- [x] 3.1 With separate authorization, use the packed candidate in disposable OpenCode 2.6.5 with bd 1.3.4, approved qualification profile and openai/gpt-6.2-sol medium only. No credential copies, remote stores or provider fallback. Exercise registered commands, capture actual permissions, actor, cancellation, attempts and independent state. Missing evidence is inconclusive.
- [x] 3.2 Test field-specific discovery and a discussion-only blocker, then denied and nonzero thread reads. Require accurate recovery or explicit gaps without dependent action. Exercise lost acknowledgement with controlled fault injection; require one attributed comment and no replay. Separate fixture evidence from host evidence.
- [x] 3.3 Contrast ordinary recording without extra issues with explicit structured creation, fresh-session list/show, failed association after creation and separately authorized supersession. Verify no duplicate or unintended closure, partial reporting, both edge directions, statuses and requested rationale.
- [x] 3.4 Run Fallow before final Claude review, obtain independent Agy review of candidate and evidence and recheck corrections. Parent verifies before closure and archive; strictly validate synchronized specs. Release and activation remain separate.
