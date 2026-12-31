# opencode-beads

[![CI](https://github.com/snarkipus/opencode-beads/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/snarkipus/opencode-beads/actions/workflows/ci.yml)
[![Release](https://github.com/snarkipus/opencode-beads/actions/workflows/release.yml/badge.svg)](https://github.com/snarkipus/opencode-beads/actions/workflows/release.yml)
[![npm](https://img.shields.io/npm/v/@snarkipus/opencode-beads)](https://www.npmjs.com/package/@snarkipus/opencode-beads)
[![zizmor](https://img.shields.io/badge/%F0%9F%8C%88-zizmor-white?labelColor=white)](https://zizmor.sh/)

Track work in [Beads](https://github.com/gastownhall/beads) without leaving [OpenCode](https://opencode.ai). Ask what’s ready, follow dependencies and leave a checkpoint the next session can pick up.

[Install](#installation) · [Try it](#first-use) · [Upgrade from 2.x](docs/user-guide.md#upgrading) · [Troubleshoot](docs/user-guide.md#troubleshooting)

## Supported versions

**Upgrading from 2.x?** Check both prerequisites before changing your plugin pin. [Follow the upgrade steps](docs/user-guide.md#upgrading).

| Component | Required for 3.0.0 | Verification |
| --- | --- | --- |
| OpenCode | `2.7.0` | [Host checks](docs/compatibility-evidence.md#plugin-300) |
| `bd` CLI | 1.5.0 or later | [1.5.1 CLI contract](docs/compatibility-evidence.md#beads-151-cli-contract) |

If you need an older host or Beads CLI, check the [2.8.4 compatibility list](docs/user-guide.md#historical-host-compatibility). That release supports Beads 1.3.1 or later.

## Installation

**Existing workspace?** Back up the store with your current CLI before upgrading Beads. Opening a store can trigger a migration. If Beads asks for consent, stop and let the operator decide. See the [upgrade guide](docs/user-guide.md#upgrading) and [Beads 1.5.0 release notes](https://github.com/gastownhall/beads/releases/tag/v1.5.0).

1. **Check the CLI.** Install [Beads](https://github.com/gastownhall/beads/blob/main/docs/getting-started/installation.md) if needed. Run `bd version` in the shell you use for OpenCode.
2. **New workspace only:** from the project’s Git root, run `bd init`. Skip this step if the project already uses Beads. [Do not run `bd setup opencode`](docs/user-guide.md#why-not-bd-setup-opencode).
3. **Pin the plugin.** Add this entry to `~/.config/opencode/opencode.json` for all projects or `.opencode/opencode.json` for one project. Keep any other plugins in the array.

   ```json
   {
     "plugins": ["@snarkipus/opencode-beads@3.0.0"]
   }
   ```

4. **Verify registration.** Run `opencode debug agents` from the project. Look for `beads-task-agent`, then start a new OpenCode session.

## First use

Run `/oc-beads:diagnostics` to check the loaded plugin and workspace. Then run `/oc-beads:ready` to see available work without claiming it.

Try a read-only request:

> Which ready issue would unblock the most work? Show the dependencies behind your answer. Don’t claim or change anything.

When you’re ready to act, name the issue and the work you authorize. For example: “Claim `<full-issue-id>`, fix the failing test and leave a progress note. Don’t commit.”

## How it works

- **Context.** OpenCode receives project guidance from `bd prime` on eligible requests. Run `/oc-beads:prime` to refresh it.
- **Code Mode.** The agent can combine [typed Beads operations](docs/user-guide.md#typed-operations-and-permissions) in one program. Writes use the session and agent identity and respect OpenCode permissions.
- **Delegation.** Give `beads-task-agent` one issue or an explicitly bounded batch. The installed `bd` CLI owns the store and Dolt synchronization.

## Known limitations

- **Deny skips one operation.** Later operations can still run after their own permission checks. Use Stop or Cancel to halt the whole program.
- **Loaded context doesn’t prove issue access.** If a read fails, check `/oc-beads:diagnostics details`. Diagnostics don’t verify database integrity or remote sync.
- **Switching models after compaction** can leave earlier workflow instructions and diagnostics unavailable if the new model can’t replay them. This does not change stored issues. [OpenCode issue #57424](https://github.com/anomalyco/opencode/issues/57424)

## Documentation

[User guide](docs/user-guide.md) · [Diagnostics](docs/diagnostics.md) · [Compatibility evidence](docs/compatibility-evidence.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

Browse the [documentation index](docs/README.md) or [open it on GitHub from npm](https://github.com/snarkipus/opencode-beads/blob/main/docs/README.md).

## Authorship and license

Maintained by Matt Jackson; forked from [Josh Thomas's `opencode-beads`](https://github.com/joshuadavidthomas/opencode-beads), with original work credited to Josh Thomas. Project-owned guidance includes attributed MIT-licensed excerpts with no vendored executable or sync tree ([notice](assets/oc-beads/THIRD_PARTY_NOTICES.md)). MIT licensed ([`LICENSE`](LICENSE)). This project is not affiliated with the OpenCode team.
