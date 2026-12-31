import { expect, test } from "bun:test";
import { renderHealthReport, type DiagnosticsSnapshot } from "../src/diagnostics";
import * as diagnosticPresentation from "../src/diagnostics";
import { MINIMUM_BD_VERSION } from "../src/guard";
import type { PluginHealthObservation } from "../src/diagnostics-collection";
import { presentationFixture } from "./host-diagnostic-fixture";

test("diagnostics groups repeated hooks while retaining other findings and exact native evidence", () => {
  const names = ["pre-commit", "post-merge", "pre-push", "post-checkout", "prepare-commit-msg"];
  const missing = names.map((name) => ({ name, installed: false, version: "", shim: false, outdated: false }));
  const shims = names.map((name) => ({ name, installed: true, version: "1.5.0", shim: true, outdated: false }));
  const base = {
    plugin: { name: "fixture", version: "1" },
    host: "2.7.0",
    context: "ready",
    guard: { kind: "ready", version: "1.5.0" },
  } satisfies DiagnosticsSnapshot;
  for (const hooks of [missing, shims]) {
    const snapshot: DiagnosticsSnapshot = {
      ...base,
      hooks,
      local: {
        witness: { state: "differ", recorded: "1.3.1", running: "1.5.0" },
        managedInstructions: { state: "available", full: 0 },
        sharedSkill: "readable",
      },
      contextObservation: { version: "1.3.1", loadedAt: 1000 },
    };
    const report = renderHealthReport(snapshot, 2000, true);
    const [summary, details] = report.split("\nDetails: ");
    expect(summary).toContain("1.3.1 ≠ CLI 1.5.0");
    expect(summary).toContain("| Context | ⚠️ | Loaded under bd 1.3.1 |");
    const captured = JSON.parse(details!);
    expect(captured.hooks).toEqual(hooks);
    expect(
      captured.findings.filter((finding: { producer: string }) => finding.producer === "bd hooks list"),
    ).toHaveLength(1);
    expect(report).toContain(
      "https://github.com/gastownhall/beads/blob/7ef2fd05eb0cd3bdbde051f93cfc14ccf270cdde/docs/getting-started/upgrading.md",
    );
  }
});

test("diagnostic duplicate findings preserve root and last-request provenance", () => {
  const requestAt = 1700000000000;
  const captureAt = 1700000060000;
  const report = renderHealthReport(
    {
      plugin: {},
      host: "2.7.0",
      context: "ready",
      guard: { kind: "ready" },
      hooks: [],
      local: {
        scope: "context cwd_repo_root",
        managedInstructions: { state: "available", full: 2 },
        sharedSkill: "readable",
      },
      requestInstructions: { at: requestAt, full: 2, retained: 1 },
    },
    captureAt,
    true,
  );
  const captured = JSON.parse(report.split("\nDetails: ")[1]!);
  const root = captured.findings.find((f: { id: string }) => f.id === "duplicate-full");
  const request = captured.findings.find((f: { id: string }) => f.id === "request-full-duplicates");
  expect(root.scope).toBe("root-file observation: context cwd_repo_root");
  expect(root.observedAt).toBe(new Date(captureAt).toISOString());
  expect(request.scope).toBe("last observed request");
  expect(request.observedAt).toBe(new Date(requestAt).toISOString());
  expect(captured.requestInstructions.at).toBe(requestAt);
});

test("witness guidance links the pinned release guide", () => {
  const report = renderHealthReport(
    {
      plugin: {},
      host: "2.7.0",
      context: "ready",
      guard: { kind: "ready" },
      hooks: [],
      local: { witness: { state: "differ", recorded: "1.3.1", running: "1.5.0" } },
    },
    0,
    true,
  );
  expect(report).toContain(
    "https://github.com/gastownhall/beads/blob/7ef2fd05eb0cd3bdbde051f93cfc14ccf270cdde/docs/getting-started/upgrading.md",
  );
});

test("command observations suggest reviewing customization only for complete missing or changed membership", () => {
  const ready = presentationFixture();
  const hint = "Review command customization and rerun diagnostics.";
  const cases: Array<{ commands: DiagnosticsSnapshot["commands"]; expected: boolean }> = [
    { commands: { ...ready.commands, missing: ["oc-beads:show"] }, expected: true },
    { commands: { ...ready.commands, mismatches: [{ name: "oc-beads:show" }] }, expected: true },
    { commands: ready.commands, expected: false },
    { commands: { ...ready.commands, lookup: "failed", missing: ["oc-beads:show"] }, expected: false },
    { commands: { ...ready.commands, membershipTruncated: true, missing: ["oc-beads:show"] }, expected: false },
    { commands: { ...ready.commands, missing: undefined }, expected: false },
  ];
  for (const c of cases)
    expect(renderHealthReport({ ...ready, commands: c.commands }, 2000).includes(hint)).toBe(c.expected);
});

test("normal diagnostics uses compact tables and assessed severity with literal coverage", () => {
  const ready = presentationFixture();
  const report = renderHealthReport(ready, 2000);
  expect(report).toBe(`## Beads diagnostics — ✅ Healthy

DATE: \`1970-01-01T00:00:02.000Z\`

VERSION: @snarkipus/opencode-beads \`2.2.1\`

PATH: \`/fixture\`

**Plugin** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| Host | ✅ | OpenCode 2.7.0 |
| Commands | ✅ | 30/30 present |
| Skill | ✅ | oc-beads active · shared: absent |
| Typed tools | ✅ | Registered |
| Context | ✅ | Loaded |
| AGENTS Configured | ✅ | bd block |

**Beads** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| bd CLI | ✅ | 1.5.0 |
| Workspace | ✅ | Located |
| Recorded bd version | — | 1.5.0 = CLI |
| Git hooks | ✅ | 5/5 installed (shims) |
| Sync target | ✅ | Resolved · origin |`);
  expect(report).toContain("## Beads diagnostics — ✅ Healthy");
  expect(report).toContain("**Plugin**");
  expect(report).toContain("**Beads**");
  expect(report).toContain("| Check | Status | Value |");
  expect(report).toContain("| Recorded bd version | — | 1.5.0 = CLI |");
  expect(report).not.toMatch(/partial|Request instructions|Codex|descriptions/i);
  expect(report).not.toMatch(
    /Details:|Limits:|does not establish|model-mediated|unique build|liveQualification|no final-write guarantee|remote freshness/i,
  );
  const first = renderHealthReport(
    {
      ...ready,
      context: "unobserved: no cached context",
      contextObservation: undefined,
      requestInstructions: "unobserved",
      requestCapability: undefined,
    },
    2000,
  );
  expect(first).toBe(`## Beads diagnostics — ✅ Healthy

DATE: \`1970-01-01T00:00:02.000Z\`

VERSION: @snarkipus/opencode-beads \`2.2.1\`

PATH: \`/fixture\`

**Plugin** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| Host | ✅ | OpenCode 2.7.0 |
| Commands | ✅ | 30/30 present |
| Skill | ✅ | oc-beads active · shared: absent |
| Typed tools | ✅ | Registered |
| Context | — | Not yet loaded |
| AGENTS Configured | ✅ | bd block |

**Beads** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| bd CLI | ✅ | 1.5.0 |
| Workspace | ✅ | Located |
| Recorded bd version | — | 1.5.0 = CLI |
| Git hooks | ✅ | 5/5 installed (shims) |
| Sync target | ✅ | Resolved · origin |`);
  expect(first).toContain("| Context | — | Not yet loaded |");
  expect(first).toContain("✅ Healthy");
  const unreadableSkill = renderHealthReport({ ...ready, local: { ...ready.local, sharedSkill: "unreadable" } }, 2000);
  expect(unreadableSkill).toContain("| Skill | — | oc-beads active · shared: unreadable |");
  expect(
    renderHealthReport({ ...ready, local: { ...ready.local, scope: "confirmed session directory" } }, 2000),
  ).toContain("| AGENTS Configured | ✅ | bd block |");
  const vps = renderHealthReport(
    { ...ready, hooks: ready.hooks.map((h) => ({ ...h, installed: false, shim: false, version: "" })) },
    2000,
  );
  expect(vps).toBe(`## Beads diagnostics — ✅ Healthy

DATE: \`1970-01-01T00:00:02.000Z\`

VERSION: @snarkipus/opencode-beads \`2.2.1\`

PATH: \`/fixture\`

**Plugin** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| Host | ✅ | OpenCode 2.7.0 |
| Commands | ✅ | 30/30 present |
| Skill | ✅ | oc-beads active · shared: absent |
| Typed tools | ✅ | Registered |
| Context | ✅ | Loaded |
| AGENTS Configured | ✅ | bd block |

**Beads** ✅ Healthy

| Check | Status | Value |
|---|---|---|
| bd CLI | ✅ | 1.5.0 |
| Workspace | ✅ | Located |
| Recorded bd version | — | 1.5.0 = CLI |
| Git hooks | — | 0/5 installed · 5 missing/unreadable/unresolved |
| Sync target | ✅ | Resolved · origin |`);
  const unsupported = {
    ...ready,
    guard: { kind: "unsupported", installed: "1.3.0" },
    context: "withheld",
    hooks: "withheld: bd CLI is below the supported minimum",
    syncTarget: undefined,
  } satisfies DiagnosticsSnapshot;
  const incompatible = renderHealthReport(unsupported, 2000);
  expect(incompatible).toBe(`## Beads diagnostics — ❌ Unhealthy

DATE: \`1970-01-01T00:00:02.000Z\`

VERSION: @snarkipus/opencode-beads \`2.2.1\`

PATH: \`not observed\`

bd CLI is below the supported minimum.

**Plugin** ❌ Unhealthy

| Check | Status | Value |
|---|---|---|
| Host | ✅ | OpenCode 2.7.0 |
| Commands | ✅ | 30/30 present |
| Skill | ✅ | oc-beads active · shared: absent |
| Typed tools | ✅ | Registered |
| Context | ❌ | Withheld |
| AGENTS Configured | ✅ | bd block |

**Beads** ❌ Unhealthy

| Check | Status | Value |
|---|---|---|
| bd CLI | ❌ | 1.3.0 (needs ≥${MINIMUM_BD_VERSION}) |
| Workspace | — | Withheld |
| Recorded bd version | — | 1.5.0 = CLI |
| Git hooks | — | Withheld |
| Sync target | — | Withheld · bd CLI is below the supported minimum |

**Actions**

- Installed bd 1.3.0 is unsupported. Required: ${MINIMUM_BD_VERSION}. Back up with the current CLI first. The operator decides about upgrades and migration. Upstream notes: https://github.com/gastownhall/beads/releases/tag/v1.5.0. Plugin 2.8.4 also does not support this CLI.`);
  expect(incompatible).toContain("❌ Unhealthy");
  expect(incompatible).toContain("| Git hooks | — | Withheld |");
  const incompatibleDetails = renderHealthReport(unsupported, 2000, true);
  expect(incompatibleDetails.split("\nDetails: ")[0]).toContain(incompatible);
  const { findings } = JSON.parse(incompatibleDetails.split("\nDetails: ")[1]!);
  expect(findings).toContainEqual(
    expect.objectContaining({ id: "cli-unsupported", class: "incompatible", producer: "bd version" }),
  );
  const noEvidence = renderHealthReport({}, 2000);
  expect(noEvidence).not.toContain("✅ Healthy");
  expect(noEvidence).toContain("| Sync target | — | Unknown · native listing not performed |");
  expect(noEvidence).not.toMatch(/Remote history|Source-Git freshness/);
  expect(noEvidence).toContain("No checks assessed");
});

test.each([false, true])("unconfirmed CLI version is unhealthy in diagnostics (details: %p)", (details) => {
  const ready = presentationFixture();
  const report = renderHealthReport(
    {
      ...ready,
      commands: { ...ready.commands, missing: ["oc-beads:show"] },
      guard: { kind: "unavailable" },
      context: "missing",
      local: undefined,
      hooks: undefined,
      syncTarget: undefined,
    },
    2000,
    details,
  );
  const [summary, evidence] = report.split("\nDetails: ");
  expect(summary).toContain("## Beads diagnostics — ❌ Unhealthy");
  expect(summary).toContain("| bd CLI | ❌ | version not confirmed |");
  expect(summary).toContain("| Workspace | — | not observed |");
  expect(summary?.split("**Actions**\n\n")[1]?.split("\n")[0]).toBe(
    "- Run `bd version` first to confirm the CLI version.",
  );
  expect(summary).not.toMatch(/not found|install|upgrade/i);
  if (!details) return;

  const { findings } = JSON.parse(evidence!);
  expect(findings).toContainEqual(
    expect.objectContaining({ id: "cli-unavailable", class: "failed", producer: "bd version" }),
  );
  expect(findings).not.toContainEqual(expect.objectContaining({ id: "workspace-unknown" }));
});

test("diagnostics help distinguishes unconfirmed CLI versions from confirmed versions below minimum", () => {
  const row = diagnosticPresentation.DIAGNOSTICS_HELP.split("\n").find((line) => line.startsWith("| bd CLI |"));
  expect(row).toContain("version not confirmed");
  expect(row).toContain(`below minimum ${MINIMUM_BD_VERSION}`);
  expect(row).toContain("run bd version first");
  expect(row).toContain("back up with the current CLI");
  expect(row).toContain("operator decisions");
  expect(row).not.toMatch(/not found|install/i);
});

test("remote history is omitted in normal mode and explained once when requested for a local-only store", () => {
  const snapshot = { ...presentationFixture(), syncTarget: { state: "local-only" } } satisfies DiagnosticsSnapshot;
  for (const [details, historyRequested] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    const report = renderHealthReport({ ...snapshot, historyRequested }, 2000, details);
    expect(report).toContain("| Sync target | ✅ | Local-only |");
    expect(report).not.toContain("| Remote history |");
    expect(report.match(/Not applicable/g) ?? []).toHaveLength(details || historyRequested ? 1 : 0);
    expect(report).not.toContain("No qualified Beads history probe is available");
    expect(report.match(/Source-Git freshness was not checked/g) ?? []).toHaveLength(details ? 1 : 0);
  }
});

test("normal command membership, witness and write uncertainty keep distinct severity", () => {
  const ready = presentationFixture();
  const partial = renderHealthReport(
    { ...ready, commands: { ...ready.commands, membershipTruncated: true, missing: undefined } },
    2000,
  );
  expect(partial).toContain("| Commands | — | list incomplete |");
  const partialChanged = renderHealthReport(
    {
      ...ready,
      commands: {
        ...ready.commands,
        membershipTruncated: true,
        missing: undefined,
        mismatches: [{ name: "oc-beads:show" }],
      },
    },
    2000,
  );
  expect(partialChanged).toContain("| Commands | — | list incomplete · 1 changed |");
  const differs = renderHealthReport(
    { ...ready, local: { ...ready.local, witness: { state: "differ", recorded: "1.3.1", running: "1.5.0" } } },
    2000,
  );
  expect(differs).toContain("| Recorded bd version | — | 1.3.1 ≠ CLI 1.5.0 |");
  const matching = renderHealthReport(ready, 2000);
  expect(differs).toContain("## Beads diagnostics — ✅ Healthy");
  expect(differs).toContain("**Beads** ✅ Healthy");
  expect(differs.split("\n").find((line) => line.startsWith("| bd CLI |"))).toBe(
    matching.split("\n").find((line) => line.startsWith("| bd CLI |")),
  );
  expect(differs).toContain("Review the [Beads upgrade guide]");
  expect(matching).not.toContain("Beads upgrade guide");
  const gap = renderHealthReport({ ...ready, persistence: "update task-1: uncertain; readback required" }, 2000);
  expect(gap).toContain("update task-1");
  expect(gap).toContain("⚠️ Mismatch");
});

test("AGENTS Configured recognizes markers while unknown guidance stays neutral", () => {
  const ready = presentationFixture();
  const rootObservations: PluginHealthObservation["managedInstructions"][] = [
    { state: "available", full: 0, minimal: 0, codex: 0 },
    { state: "missing" },
    { state: "unreadable" },
    { state: "truncated" },
  ];
  for (const managedInstructions of rootObservations) {
    const report = renderHealthReport({ ...ready, local: { ...ready.local, managedInstructions } }, 2000);
    expect(report).toContain("| AGENTS Configured | — |");
    expect(report).not.toMatch(/partial|Request instructions|full ·|Codex/);
  }
  for (const counts of [
    { full: 0, minimal: 1, codex: 0 },
    { full: 0, minimal: 0, codex: 1 },
  ]) {
    expect(
      renderHealthReport(
        { ...ready, local: { ...ready.local, managedInstructions: { state: "available", ...counts } } },
        2000,
      ),
    ).toContain("| AGENTS Configured | ✅ | bd block |");
  }
  expect(
    renderHealthReport(
      { ...ready, local: { ...ready.local, managedInstructions: { state: "available", full: 2 } } },
      2000,
    ),
  ).toContain("| AGENTS Configured | ⚠️ | duplicate bd blocks |");
  const unrecognized = renderHealthReport(
    { ...ready, hooks: [{ name: "pre-commit", installed: true, version: "", shim: false, outdated: false }] },
    2000,
  );
  expect(unrecognized).toContain("1 unrecognized");
  expect(unrecognized).not.toContain("not bd");
});

test("command names remain measurable without hiding missing or changed entries", () => {
  const ready = presentationFixture();
  expect(
    renderHealthReport(
      {
        ...ready,
        commands: { ...ready.commands, missing: ["oc-beads:ready"], mismatches: [{ name: "oc-beads:show" }] },
      },
      2000,
    ),
  ).toContain("| Commands | ⚠️ | 29/30 · 1 missing · 1 changed |");
  expect(renderHealthReport({ ...ready, commands: { ...ready.commands, lookup: "failed" } }, 2000)).toContain(
    "| Commands | — | not observed |",
  );
  const details = renderHealthReport(ready, 2000, true);
  expect(details).toContain('"requestInstructions":{"at":1000');
  expect(details).toContain('"truncated":true');
  for (const row of renderHealthReport({ ...ready, persistence: "update unresolved" }, 2000)
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| Check"))) {
    expect(diagnosticPresentation.DIAGNOSTICS_HELP).toContain(row.split(" | ")[0]!.slice(2));
  }
});

test("diagnostic header metadata uses observed root and exact code-populated values", () => {
  const fixture = presentationFixture();
  const report = renderHealthReport(fixture, 2000);
  expect(report).toStartWith(
    "## Beads diagnostics — ✅ Healthy\n\nDATE: `1970-01-01T00:00:02.000Z`\n\nVERSION: @snarkipus/opencode-beads `2.2.1`\n\nPATH: `/fixture`\n\n**Plugin**",
  );
  expect(report.match(/DATE:/g)).toHaveLength(1);
  expect(report.match(/VERSION:/g)).toHaveLength(1);
  expect(report.match(/PATH:/g)).toHaveLength(1);
  expect(report).not.toContain("/fixture/.beads");
  const missingRoot = renderHealthReport(
    { ...fixture, guard: { ...fixture.guard, workspace: { path: "/fixture/.beads" } } },
    2000,
    true,
  );
  expect(missingRoot).toContain("PATH: `not observed`");
  expect(missingRoot).toContain('"path":"/fixture/.beads"');
  expect(
    renderHealthReport(
      {
        ...fixture,
        guard: { ...fixture.guard, workspace: { path: "/different/.beads", repoRoot: "/observed/root/" } },
      },
      2000,
    ),
  ).toContain("PATH: `/observed/root/`");
  const mismatch = renderHealthReport(
    { ...fixture, hooks: fixture.hooks.map((hook) => ({ ...hook, shim: false, outdated: true })) },
    2000,
  );
  expect(mismatch.indexOf("PATH:")).toBeLessThan(mismatch.indexOf("Git hooks need attention."));
});
