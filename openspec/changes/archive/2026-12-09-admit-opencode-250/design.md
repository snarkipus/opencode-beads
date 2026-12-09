## Context

The frozen 2.5.4 qualification build admitted exact OpenCode 2.5.0. Six native controls and a fork/revert request control were accepted for a disposable Linux profile with a deterministic loopback provider.

## Decisions

Extend the exact stable selector in registration, diagnostics and the optional SDK peer metadata. Keep version checks for adjacent releases and prereleases in the existing host-admission tests. Exercise exact 2.5.0 through the installed archive smoke. Preserve the refusal obligation in the scenario that covers out-of-range hosts.

## Evidence and limits

The qualification archive SHA-256 is `7145638ee9ef370b21b44702b52370b1efab6563d6b86c1fb2a84db1afc62818`. The release candidate is compared by member to that archive. See the [compatibility evidence](../../../../docs/compatibility-evidence.md#opencode-250-native-qualification). Live inference, compaction and operator migration are outside the qualification.
