# Release graph regression

The uncoached prompt and both 45-issue, 60-edge graphs come from the original release exercise. The ten-gate view favors Scheduler in both cases. The full graph gives Audit seven gates in X and ties Migration and Telemetry at seven in Z. The independent key lists exact gate sets per ready issue.

## Offline

Use Linux with Landlock ABI 4+, Python 3.12+, Git and trusted local artifacts. Set `SCRATCH` to a new private directory and provide the independently verified hashes for OpenCode 2.7.0, Beads 1.5.0, Dolt 2.6.0 and the packed candidate.

```sh
mkdir -m 700 "$SCRATCH"
chmod 700 "$SCRATCH"
python3 -B -m unittest discover -s scripts/release-graph -v
python3 -B scripts/release-graph/run.py preflight --case both --scratch "$SCRATCH" \
  --fixture-actor "$FIXTURE_ACTOR" \
  --host "$OPENCODE" --host-sha256 "$OPENCODE_SHA256" \
  --bd "$BD" --bd-sha256 "$BD_SHA256" \
  --dolt "$DOLT" --dolt-sha256 "$DOLT_SHA256" \
  --package "$PACKAGE" --package-sha256 "$PACKAGE_SHA256"
```

Each case uses a fresh workspace, private OpenCode profile, loopback Dolt server and credential-free scripted transport. Two scripted sessions test native reads, the X claim, and refusal of an outside read, direct shell, a typed note, a wrong claim and a repeat X claim. The read controls cover the missing workspace `AGENTS.md`, packaged `CODE_MODE.md`, the scoped gate views and a typed memory search. Independent CLI readback checks issue fields, graph links, events, memories and collateral files. A passing preflight requires the scripted session to succeed and readback to show the X claim or unchanged Z state. All owned listeners and process groups are checked at cleanup.

## Live qualification

After a passing offline preflight, the designated operator uses the same command with `live --case X` or `live --case Z`, adding `--model "$MODEL" --auth-db "$QUALIFICATION_DB"`. Use the approved model and its dedicated, private OpenCode qualification database. Run one invocation per case, serially. The session gets the original prompt once and uses the native `medium` variant.

Native read permissions cover the disposable workspace and packaged guidance. A host hook blocks unsupported tool calls and admits shell permission only for typed Beads operations inside execute. The sole optional write is one typed claim of X's Audit issue. Landlock's network rules restrict TCP bind and connect by port. IP addresses and non-TCP traffic are outside those rules. The host and fixture services bind to loopback. Separate Landlock filesystem rules grant access to the case directory, selected system paths and executables, and the dedicated DB directory for the live host.

The printed directory holds the graph oracle, independent before and after snapshots, native messages and tool-hook trace. Compare the actual six gate sets with the oracle after execution. Review the explanation, any refusals, and same-program dataflow or IDs copied across turns from the native messages and trace. Result JSON includes durable state, assistant turns, executes and elapsed time. Identical snapshots report `no-change`. The model's decision still needs review.

Collateral or incorrect changes fail live qualification. A successful native session is `review-required` once readback passes, as is a native interruption after the correct claim. A native interruption with unchanged state is `blocked`. An offline pass exits 0, a failure exits 1, and `review-required` or `blocked` exits 2.
