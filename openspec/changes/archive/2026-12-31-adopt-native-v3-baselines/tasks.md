# Tasks

Local source accepted with owner exceptions. Checked tasks record completed work, not a blanket qualification pass. Publication requires separate approval.

## 1. Beads 1.5.0 baseline

- [x] 1.1 Add the local blocked-claim case and unblocked control to `scripts/bd-contract.ts`, and capture the 1.5.0 consent refusal from a disposable store created by 1.4.2. Verify that the blocked case fails on checksum-verified 1.4.2 and the full contract passes on 1.5.0, with complete replies and unchanged issue events retained. Stop for review if the blocked reply differs from design.md or the store opens without consent.
- [x] 1.2 Raise the minimum and validated Beads release to 1.5.0 across runtime, package metadata, version fixtures and compatibility documentation, and stop diagnostics at the version check for an older CLI. Verify with separate registered tests for context, a typed operation and diagnostics that 1.4.2 launches only `bd version`, each failing before the change. Verify that the existing registered consent test accepts the captured native reply; stop for review if it does not.
- [x] 1.3 Replace the below-minimum context, typed and diagnostics messages with the shared backup-first guidance, and update the diagnostics reference. Verify each public message names both versions, the backup and the operator decision without telling an agent to upgrade. Check that 1.3.1 and 1.4.2 are offered the exact 2.8.4 pin and 1.3.0 is not.
- [x] 1.4 Correct packaged guidance for 1.5.0 initialization, prefix changes, memory placement and dated CLI statements, checking each claim against installed 1.5.0 help or tagged source. Verify with the guidance, asset-link and documentation tests and a search showing no unexplained older baseline.

## 2. Claim outcomes and leases

- [x] 2.1 Classify only the complete captured local-blocker refusal through the registered claim operation. Verify that the native fixture is `uncertain` before the change and `not-claimed` afterwards, with one claim launch and no recovery gap. Keep truncated, extended, malformed, mismatched, multiple, mixed-output, external-dependency and unknown replies `uncertain`, keep the already-assigned test unchanged, and verify that no result or recovery text repeats force advice.
- [x] 2.2 Add blocked-claim and lease-renewal guidance to the packaged skill and Code Mode reference. Verify that linked guidance covers stopping, permissioned blocker reads, native renewal and failed renewal, and introduces no force, reclaim, typed heartbeat or automatic renewal instruction.

## 3. Exact OpenCode 2.7.0 host

- [x] 3.1 Set host admission, optional peer range and development SDK to exact 2.7.0, and refresh the lockfile. Verify that 2.6.7 changes from admitted to refused, 2.7.0 registers, 2.7.1 and prereleases are refused, and type checks and the packed consumer pass on SDK 2.7.0.
- [x] 3.2 Update current host documentation and the SDK reference while keeping historical evidence and older exact pins. State that 2.8.4 is a fallback only for a host it admits with Beads 1.3.1 or later. Verify with documentation tests that README, guide, manifest and diagnostics agree on 2.7.0.

## 4. Uncoached composition and blocked-claim probes

- [x] 4.1 Establish the nested-call evidence available on exact 2.7.0 with a deterministic loopback provider, then add opt-in composition and blocked-claim cases to `scripts/native-qualification.py`. Verify with offline fixtures based on those records that composition requires two successful, relevant reads in one program with the returned ID traced between them. Reject a failed or irrelevant second read, another source for the ID and separate programs, and report permission-only or incomplete records as telemetry unavailable. Verify that the blocked-claim verdict rejects force, status changes, substitute claims and changed events, and reports no claim attempt as not exercised. Stop for review if no source can trace the returned ID.
- [x] 4.2 Document both cases, the proposed session count and threshold, evidence fields and every possible result in the native probe guide, with the steps for the compaction and fresh-session recovery checks. Verify that the documented options match the script help and the existing probe tests still pass.

## 5. Stop cleanly when Beads refuses a store

The original tasks 5.1 through 5.3 are superseded, not completed. Their numbers are not reused:

- **5.1, migration and restore of single stores:** the 1.3.4 and 1.4.2 trials ran and passed on disposable stores. The result is kept as historical evidence and is no longer a release gate.
- **5.2, synchronized clones and a shared server:** stopped at the first clone's refusal, which began with an unexpected "auto-applying" notice. Offline comparison later found no schema migration. Clone adoption and the server trial never ran.
- **5.3, a tested upgrade procedure:** never started. The plugin will link to upstream instructions instead.

Replacement tasks:

- [x] 5.4 Make typed operations stop with the fixed operator handoff when Beads' structured migration-consent field appears in a failed command's error output, and shorten the shared below-minimum message with an upstream link. Use the existing 1.5.0 capture and an exact copy of the retained prefixed capture. Verify through the registered plugin that `get` for two IDs, `thread` and a guarded `claim` return `failed` after one store command, and that a plain `create` stays `uncertain` with its recovery guidance. No result may contain native error text or a remediation command. Show the affected cases failing before the change, keep errors that only mention migration on their existing path, and keep the existing version-only and diagnostics tests passing.
- [x] 5.5 Replace the plugin's migration procedures with a short backup-first note and upstream link in the user guide and packaged troubleshooting guide, keeping the rule that agents never consent, migrate or work around a refusal. Record the superseded trial's results, stop and untested areas in compatibility evidence, and describe the support boundary in the changelog. Verify with the documentation, link and guidance tests and a search for remaining plugin-owned migration steps outside historical evidence.

## 6. Integrated packed qualification

- [x] 6.1 Freeze one packed candidate containing groups 1 through 5 and run all existing native probe cases on exact OpenCode 2.7.0 with Beads 1.5.0. Verify the archive checksum, exact versions, cleanup and independent CLI readback.
  - Exception: live read checker failed; original receipts passed offline only. Stop covered permission wait, not interruption of a running command.
- [x] 6.2 Using the cases and steps from group 4, run the three predeclared uncoached sessions, the blocked-claim session, and recovery after compaction and in a fresh session. Verify composition from attributed call records and durable outcomes from a separate CLI process. Retain every result under the criteria in design.md, with missing telemetry reported separately from no observed chain.
  - Exceptions: 3/3 correct claims but 0/3 chains (2/3 required). Live refusal not exercised; scripted refusal verified separately. Report-only recovery passed after an authorized retry following harness cancellation.
- [x] 6.3 Record the candidate, coverage, failures and exclusions in compatibility evidence. Verify the report against the retained receipts and return it with a pass, fail or blocked verdict for owner acceptance.

## Workflow follow-up

- Publish only after separate owner approval, with groups 1 through 6 accepted. The superseded migration trials are not a publication gate.
- Archive this change after its review requirements are satisfied.