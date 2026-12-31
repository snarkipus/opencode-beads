# Proposal

## Why

**Status:** proposed. This draft awaits independent review and owner acceptance.

The tagged Beads 1.5.0 source shows that claiming a locally blocked issue is refused and rolled back. Reading plugin 2.8.4 shows that it would classify that refusal as an uncertain write and record a persistence gap that does not exist. Neither result has yet been measured from a running CLI in this work; the first task does that.

The plugin's below-minimum message also tells people to upgrade `bd` without first backing up. The [Beads 1.5.0 release notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0) say that stores created by 1.4.x or older need the operator's consent to a one-way migration.

Supporting a long list of OpenCode hosts also means describing and testing several generations of native behavior. A breaking release can set one current baseline for each tool. People can stay on the exact 2.8.4 release if they use Beads 1.3.1 or later with a host that release admits.

## What Changes

If accepted, both pillars ship in one package.

**Beads 1.5.0**

- **BREAKING**: require `bd` 1.5.0 or later. With an older CLI, context, typed operations and diagnostics run only the version check. Diagnostics therefore stops listing Git hooks for a CLI known to be too old.
- Report a blocked claim as `not-claimed` only when the whole native reply matches the captured local-blocker refusal. Incomplete, mismatched and external-dependency replies stay `uncertain`. Native advice to force the claim is not repeated.
- Make every below-minimum message put the backup first and leave migration to the operator. Name the exact 2.8.4 pin only when the installed CLI is 1.3.1 or later.
- Explain when a claim lease needs renewal through the native CLI.
- Correct packaged guidance where Beads 1.5.0 behaves differently.

**OpenCode 2.7.0**

- **BREAKING**: admit only exact OpenCode 2.7.0. The optional peer range and development SDK pin match it.
- Measure whether an uncoached agent finds the typed operations and passes a returned ID between successful reads in one Code Mode program. Judge this separately from the final Beads state, and report missing telemetry separately from a missing chain.

**Before publication**

- Record disposable migration and recovery evidence for stores from 1.3.4 and 1.4.2, separately from plugin qualification. Upgrades from 1.3.1 through 1.3.3 are not tested and will be documented that way.

**Not changing**: the sixteen typed operations and their signatures, the existing already-assigned claim result, compatibility checks before every child process, ignored legacy `autoMigrate` settings, legacy workflow snapshots, and diagnostics selectors. Diagnostics with a supported or unconfirmed CLI is also unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `work-continuity`: raises the Beads minimum, defines the evidence for a blocked-claim refusal, adds lease guidance, and separates composition evidence from durable outcomes.
- `workflow-access`: narrows host admission to exact 2.7.0, defines safe below-minimum refusals, and requires migration evidence before publication.

## Impact

- **Runtime**: `src/continuity.ts`, `src/guard.ts`, `src/diagnostics.ts`, `src/host-diagnostics.ts`, `src/host-admission.ts`.
- **Packaged guidance**: `assets/oc-beads/`.
- **Package metadata**: Beads minimum and validated release, optional peer range, development SDK and lockfile.
- **Checks**: `scripts/bd-contract.ts`, `scripts/native-qualification.py` and their tests, plus existing unit tests.
- **Documentation**: README, user guide, diagnostics reference, SDK reference, artifact policy, compatibility evidence and changelog.
- **Users**: people with Beads 1.3.1 or later and a host admitted by 2.8.4 can keep that exact pin. Other older combinations have no supported fallback. The 2.x line receives no further maintenance.
