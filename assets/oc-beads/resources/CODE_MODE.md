# Beads in native code mode

Use the actual request capability block. When the beads namespace is registered
and execute is visible, use native `search({namespace: "beads"})` to discover
current signatures. Catalog discovery and each operation's permissions determine
what is callable; execute visibility alone does not establish leaf availability.
Each search returns the current page in `items` and the count still to come in
`remaining`. For a full inventory, collect each page's `items` and pass
`next.offset` as the next search's `offset`, keeping the namespace and query
unchanged until `next` is `null`. For one known operation, search for it and use
its confirmed signature as soon as it is found. [Native search result shape](https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/codemode/src/codemode/tool-runtime.ts#L444-L495).

Do not copy a signature catalog from prose or invent tools. When a host exposes
namespaced Beads leaves directly, use only those actually visible leaves and
their current signatures; each operation still has its own permission check.
For this Beads workflow, keep shell commands in separate direct turns. Repository
editing, tests, Git and any eligible Beads CLI fallback require separately
visible and authorized direct shell, with no applicable guard hold. OpenCode
full mode can optionally register shell inside execute. Keep that option outside
this workflow. [OpenCode shell registration](https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/tool/plugin/shell.ts#L760-L781).

## Read, choose, then act

Start with bounded issue discovery and inspect scope and the Beads operation's
`complete` field, which describes that operation's results independently of
native catalog pagination. `true` refers to that query, `false` means truncated
or partial, and `null` means completeness is unknown. Ready, list, search and
blocked have different supported filters;
unsupported combinations are rejected. Blocked and edge reads can return unknown
completeness. Unknown or failed edges never prove that work is unblocked.

Get chosen IDs together (at most 25); the adapter performs sequential single-ID
reads. Inspect per-ID failures and `complete`; an all-failed get is failed, not
missing. There is no snapshot-consistency or transaction promise. Use small
bounded fan-out only for independent reads (for example at most eight candidates
with `Promise.allSettled`). Inspect fulfilled values for operation success, keep
rejected or failed outcomes as unknowns, and return relevant fields. Honor
Stop/Cancel without counting on outstanding reads to finish. Return memory keys
first, then recall selected keys. A found empty memory differs from a missing key; memories retains a
key-to-value map, including a successful empty map.

Selecting a candidate does not authorize claiming it. Read scope, prior attempts,
acceptance and dependencies before acting. Await an authorized claim and stop
dependent work unless it acknowledges the actual executor as assignee in
`in_progress`. A claim never hides a second readback prompt; use get explicitly
when needed. `not-claimed` requires evidenced non-claim, and `uncertain` requires
current-state inspection before considering another write.

## Ordered writes and honest outcomes

Await dependent writes in order; inspect each result before the next call. Do not
parallelize dependent claims, releases, notes, comments, updates, closes or creates. Each invocation has
its own canonical permission resources and `save: []`: an "always" response may
apply to that call only, so ask may prompt again. Saved shell grants remain
subject to denies. Orchestrator authority does not bypass host permission prompts.
If a nested operation fails or is denied, report the outcome and stop dependent
work, including dependent writes. Do not automatically retry or switch to a
fallback. Each independent operation retains its own permission checks. The host
controls what happens to the rest of the program or turn.

Honor explicit Stop/Cancel separately. In the OpenCode 2.4.5 probe, Stop
interrupted a pending typed permission wait. The stale approval reply returned
HTTP 204 without a saved grant, tool resumption or write. Cancellation of a
running `bd` process remains unmeasured in that probe. [Native Stop qualification](https://github.com/snarkipus/opencode-beads/blob/cf208404ad47ff4b30a9b44406e7cce4a7534eb6/docs/compatibility-evidence.md#opencode-245-native-qualification).

Use note for append checkpoints. Use comment for an authorized discussion entry
with a full issue ID and nonblank text. A matching acknowledgement provides the
native comment ID as `reference` and the issue ID as `target`. The executor is
also the visible discussion author. For an uncertain comment, use separately
authorized comment readback, such as `bd comments <id> --json --sandbox`, before
considering another write. Issue notes and a typed get cannot confirm a comment.

Use release with a full issue ID when authorized to give up your own assignment.
Native Beads checks the current assignee and determines status eligibility,
including assigned open and in-progress issues. Acknowledgement requires the
same issue returned open and unassigned. Native release clears claim start time
and lease. For an uncertain release, read the current issue status and assignee
using a separately authorized get before considering another write. An exit 1
or an assignee-mismatch diagnostic still leaves the typed result uncertain.

Selected-field update excludes ownership changes
and closure. Close needs caller-authorized acceptance evidence; it is never an
automatic workflow step. Create generates an ID and does not automatically assign
an executor. An uncertain create retains its identifying query/title: search and
read back before considering a manual retry, to avoid duplicates.

Every typed write returns the host-derived actor. Use that same rendered actor
for direct shell writes, claims and heartbeats with command-scoped `--actor` or
`BEADS_ACTOR`, and `--sandbox` to suppress automatic Dolt push. No global actor
configuration, model-controlled actor argument or human Git fallback. A child
uses its own actual session/agent actor and claims only authorized work; parent
review does not transfer assignment. Audit author (`created_by`), account owner
(`owner`) and executor (`assignee`) are separate observations; missing fields
remain unknown. Attribution is not permission or authentication.

Only authoritative CLI evidence acknowledges a write. Started interrupted,
timed-out or malformed writes may have landed: retain target, actor and original
diagnostic, then inspect durable state under fresh authorization. Do not blindly
retry, force, commit or synchronize. A landed but uncommitted memory retains
`commit_error`/`commit_indeterminate`; it is not committed durability. Fulfilled
Promises, outer execute completion and compaction summaries do not establish
successful persistence. Write inputs remain in host trace metadata.

Full prime remains the canonical workflow reference. Meaningful checkpoints
carry attempts, measured outcomes, rationale, blockers and next action. Important
recovery, external changes and actual child reports require fresh relevant state;
acknowledged writes do not require a generic redundant read of their own result.
Preserve distinct repository/user authority, guard holds and exact scope. Missing
capability or failed context is reported honestly, without manual-prime bypass,
implicit sync, automatic retries or a replacement workflow manager.
