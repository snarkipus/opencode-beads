# opencode-beads

[![CI](https://github.com/snarkipus/opencode-beads/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/snarkipus/opencode-beads/actions/workflows/ci.yml)
[![Release](https://github.com/snarkipus/opencode-beads/actions/workflows/release.yml/badge.svg)](https://github.com/snarkipus/opencode-beads/actions/workflows/release.yml)
[![npm](https://img.shields.io/npm/v/@snarkipus/opencode-beads)](https://www.npmjs.com/package/@snarkipus/opencode-beads)
[![zizmor](https://img.shields.io/badge/%F0%9F%8C%88-zizmor-white?labelColor=white)](https://zizmor.sh/)

[Beads](https://github.com/gastownhall/beads) issue tracker integration for [OpenCode](https://opencode.ai).

`@snarkipus/opencode-beads` is a maintained OpenCode adapter purpose-built for OpenCode V2 and Code Mode:

- **Typed operations:** compose permissioned operations in the native `beads` code-mode namespace (`find`, `get`, `thread`, `edges`, `memories`, `recall`, `claim`, `release`, `note`, `comment`, selected-field `update`, `close`, `reopen`, `addDependency`, `create`, `remember`). Writes carry the session-and-agent actor and respect OpenCode permissions.
- **Native context** attaches a guarded full-prime snapshot on eligible requests. Use bare `/oc-beads:prime` to request a refresh.
- **Delegation and workflows:** adds a scope-bounded `beads-task-agent`, 29 `oc-beads:<stem>` workflows plus `oc-beads:diagnostics`, and a packaged `oc-beads` skill. Exact assignments stop with their item; authorized batches continue within bounds.

The plugin follows upstream Beads conventions for claims, dependencies, and checkpoints. The installed `bd` CLI still owns issues, initialization, shared skills, store lifecycle, and Dolt sync. Native store opens may migrate; legacy `autoMigrate` is ignored. See [native store behavior](docs/user-guide.md#native-beads-store-behavior).

## Supported versions

The table shows compatibility for the development candidate. The installation example pins published plugin 2.8.4.

| Component | Supported | Evidence |
| --- | --- | --- |
| OpenCode | `2.7.0` | [Compatibility evidence](docs/compatibility-evidence.md#development-candidate-host-admission) |
| `bd` CLI | 1.5.0 or later | [1.5.0 CLI contract baseline](docs/compatibility-evidence.md#beads-150-cli-contract) |

The [daily upstream workflow](https://github.com/snarkipus/opencode-beads/actions/workflows/beads-contract.yml) checks the latest stable Beads CLI contract plus tests, typecheck, and packaged fixture smoke against newest stable OpenCode's exact published SDK. New releases are flagged for human review even if checks pass. Live-host qualification is separate; see [compatibility evidence](docs/compatibility-evidence.md) and [Compatibility](docs/user-guide.md#compatibility).

## Installation

Back up existing Beads stores with the current CLI before upgrading. The operator decides how to proceed if Beads refuses a store pending migration. To stay on Beads 1.3.1 or later, pin plugin 2.8.4 with an OpenCode host supported by that release. See [native store behavior](docs/user-guide.md#native-beads-store-behavior) and the [upstream upgrade notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0).

1. Install the [`bd` CLI](https://github.com/gastownhall/beads/blob/main/docs/getting-started/installation.md) and confirm its version with `bd version`. For a project without a Beads workspace, initialize it:

   ```bash
   git init # if needed
   bd init
   ```

   `bd init` creates the canonical shared Beads skill at `.agents/skills/beads` and an `AGENTS.md` pointer. The plugin additionally owns its packaged `oc-beads` skill; it does not write startup files or edit the shared skill. **Do not run `bd setup opencode`.** See [why and how to undo it](docs/user-guide.md#why-not-bd-setup-opencode).

2. Pin the plugin in `~/.config/opencode/opencode.json` or `.opencode/opencode.json`:

   ```json
   {
     "plugins": ["@snarkipus/opencode-beads@2.8.4"]
   }
   ```

   Update the pin explicitly when upgrading ([Upgrading](docs/user-guide.md#upgrading), [changelog](CHANGELOG.md)); options (`luna`, `terra`, `stealth`) use the [object form](docs/user-guide.md#plugin-options).

3. From the project shell, run `opencode debug agents` to check for `beads-task-agent`. Start a new OpenCode session in the project for the first-use commands below.

## First use

```text
/oc-beads:diagnostics
/oc-beads:ready
```

`/oc-beads:diagnostics` shows what’s working, what needs attention, and what couldn’t be verified in the plugin and Beads workspace. Use `details` for evidence or `help` for the static reference. Context can show **Loaded** even when issue operations fail. Database integrity and remote sync status remain unverified. See the [diagnostics reference](docs/diagnostics.md) and [troubleshooting guide](docs/user-guide.md#troubleshooting).

`/oc-beads:ready` lists actionable work without claiming it. Then ask in plain language (e.g., *"Claim bd-a1b2, work it to acceptance, and checkpoint learnings"*) or delegate to `beads-task-agent`.

## Known limitations

- **Rejecting a permission is not Stop.** Denying one nested operation skips it without retry; later operations still get their own permission checks. Use explicit Stop/Cancel to halt a composition.
- **Model switch after compaction.** After native conversation compaction on model A, switching to model B that cannot replay A's context can make prior workflow snapshots and diagnostics unavailable. The plugin reports guidance unavailable without reconstructing it; this affects prompt guidance only and does not change or repair the Beads issue database or its stored data ([upstream issue #57424](https://github.com/anomalyco/opencode/issues/57424), `opencode-beads-o66`).

## Documentation

From npm, use the [documentation index on GitHub](https://github.com/snarkipus/opencode-beads/blob/main/docs/README.md).

- [User guide](docs/user-guide.md) · [Changelog](CHANGELOG.md) · [Diagnostics](docs/diagnostics.md) · [Compatibility evidence](docs/compatibility-evidence.md)
- [SDK reference](docs/opencode-sdk-contract.md) · [Code-mode guidance](assets/oc-beads/resources/CODE_MODE.md) · [Beads artifact policy](docs/beads-artifact-policy.md) · [Documentation index](docs/README.md) · [Security](SECURITY.md)

## Authorship and license

Maintained by Matt Jackson; forked from [Josh Thomas's `opencode-beads`](https://github.com/joshuadavidthomas/opencode-beads), with original work credited to Josh Thomas. Project-owned guidance includes attributed MIT-licensed excerpts with no vendored executable or sync tree ([notice](assets/oc-beads/THIRD_PARTY_NOTICES.md)). MIT licensed ([`LICENSE`](LICENSE)). This project is not affiliated with the OpenCode team.
