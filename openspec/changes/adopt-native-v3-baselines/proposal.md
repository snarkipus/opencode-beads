# Proposal

## Why

**Status:** the original scope was accepted at `d32fd30a629825eba4790ab4f4a9ac67f5011da2`, and task groups 1 through 4 are complete. Matt accepted the narrower support boundary. Group 5 must be accepted and closed before packed qualification.

Beads 1.5.0 refuses a claim on a locally blocked issue and leaves the issue and its events unchanged. The code based on plugin 2.8.4 classified that refusal as an uncertain write and recorded a persistence gap that did not exist. Both results were confirmed in groups 1 and 2.

Plugin 2.8.4's below-minimum message also tells people to upgrade `bd` without first backing up. The [Beads 1.5.0 release notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0) say that stores created by 1.4.x or older need the operator's consent to a one-way migration.

The accepted scope also made this project prove Beads migration, restore, clone adoption and shared-server upgrades before release. That is upstream's product and its instructions already cover it. The plugin's own job is smaller: refuse an unsupported CLI, and stop safely when a supported CLI refuses the store. The trial also exposed a gap in that job. For a store with a remote, Beads can print a notice before its structured refusal, and the current source would not recognize the combination.

Supporting a long list of OpenCode hosts also means describing and testing several generations of native behavior. A breaking release can set one current baseline for each tool. People can stay on the exact 2.8.4 release if they use Beads 1.3.1 or later with a host that release admits.

## What Changes

If accepted, both pillars ship in one package.

**Beads 1.5.0**

- **BREAKING**: require `bd` 1.5.0 or later. With an older CLI, context, typed operations and diagnostics run only the version check. Diagnostics therefore stops listing Git hooks for a CLI known to be too old.
- Report a blocked claim as `not-claimed` only when the whole native reply matches the captured local-blocker refusal. Incomplete, mismatched and external-dependency replies stay `uncertain`. Native advice to force the claim is not repeated.
- Make every below-minimum message short: the version is not supported, back up first, see the upstream notes, and the operator decides. Name the exact 2.8.4 pin only when the installed CLI is 1.3.1 or later.
- When a supported CLI refuses the store pending a migration decision, stop the typed operation and hand off to the operator in fixed wording, without passing on native remediation commands. A write already started stays `uncertain`.
- Explain when a claim lease needs renewal through the native CLI.
- Correct packaged guidance where Beads 1.5.0 behaves differently.

**OpenCode 2.7.0**

- **BREAKING**: admit only exact OpenCode 2.7.0. The optional peer range and development SDK pin match it.
- Measure whether an uncoached agent finds the typed operations and passes a returned ID between successful reads in one Code Mode program. Judge this separately from the final Beads state, and report missing telemetry separately from a missing chain.

**No longer in scope**

- Migration, restore, clone adoption and shared-server trials are not release gates, and the plugin will not publish its own upgrade procedure. Documentation says these paths are not qualified by the plugin and links to upstream. The trial results already collected are kept, including the unresolved clone stop.

**Not changing**: the sixteen typed operations and their signatures, the existing already-assigned claim result, compatibility checks before every child process, ignored legacy `autoMigrate` settings, legacy workflow snapshots, and diagnostics selectors. Diagnostics with a supported or unconfirmed CLI is also unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `work-continuity`: raises the Beads minimum, defines the evidence for a blocked-claim refusal, adds lease guidance, and separates composition evidence from durable outcomes.
- `workflow-access`: narrows host admission to exact 2.7.0, and defines safe handling of an unsupported CLI and of a store refused by a supported CLI.

## Impact

- **Runtime**: `src/continuity.ts`, `src/guard.ts`, `src/diagnostics.ts`, `src/host-diagnostics.ts`, `src/host-admission.ts`.
- **Packaged guidance**: `assets/oc-beads/`.
- **Package metadata**: Beads minimum and validated release, optional peer range, development SDK and lockfile.
- **Checks**: `scripts/bd-contract.ts`, `scripts/native-qualification.py` and their tests, plus existing unit tests.
- **Documentation**: README, user guide, diagnostics reference, SDK reference, artifact policy, compatibility evidence and changelog.
- **Users**: people with Beads 1.3.1 or later and a host admitted by 2.8.4 can keep that exact pin. Other older combinations have no supported fallback. Anyone upgrading an existing store follows the upstream Beads instructions. The 2.x line receives no further maintenance.
