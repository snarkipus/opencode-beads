import { expect, mock, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setupBeads } from "../src/host";
import { PrimeProcessError, PrimeTimeoutError } from "../src/prime";
import { createHost, sessionInfo } from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

test("registered diagnostics uses only version for Beads 1.4.2", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "bd version 1.4.2";
    if (args[0] === "context") return '{"beads_dir":"/project/.beads","backend":"dolt","dolt_mode":"embedded"}';
    if (args[0] === "hooks") return '{"hooks":[]}';
    return "[]";
  });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  try {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    const report = metadata.ocBeadsWorkflow.instructions;
    expect(bd.mock.calls.map(([, args]) => args)).toEqual([["version"]]);
    expect(report).toContain("| Git hooks | — | Withheld |");
    expect(report).toContain("| Sync target | — | Withheld · bd CLI is below the supported minimum |");
    expect(report).toMatch(/1\.4\.2.*1\.5\.0.*back up.*operator.*\/releases\/tag\/v1\.5\.0/is);
    expect(report).toContain("@snarkipus/opencode-beads@2.8.4");
  } finally {
    await cleanup();
  }
});

test("registered diagnostics reports an embedded store with no native remotes or installed hooks", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    if (args.join(" ") === "version") return "bd version 1.5.0";
    if (args.join(" ") === "context --json")
      return JSON.stringify({ beads_dir: "/unused/.beads", backend: "dolt", dolt_mode: "embedded" });
    if (args.join(" ") === "hooks list --json")
      return JSON.stringify({
        hooks: [{ Name: "pre-commit", Installed: false, Version: "", IsShim: false, Outdated: false }],
      });
    if (args.join(" ") === "--readonly dolt remote list --json --sandbox") return "[]";
    throw new Error("unexpected invocation");
  });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  try {
    await c
      .commands()
      .get("oc-beads:diagnostics")!
      .execute({ ...c.detailsInvocation, prompt: { ...c.detailsInvocation.prompt, text: "details remote" } });
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    const report = metadata.ocBeadsWorkflow.instructions;
    expect(report).toContain("| Git hooks | — | 0/1 installed · 1 missing/unreadable/unresolved |");
    expect(report).toContain("| Sync target | ✅ | Local-only |");
    expect(report).not.toContain("| Remote history |");
    expect(report).toContain('"observation":"Not applicable"');
    expect(report.match(/Source-Git freshness was not checked/g)).toHaveLength(1);
    expect(report).not.toContain("No qualified Beads history probe is available");
    expect(report).toContain("Git-origin adoption with consent");
    expect(report).toContain("Source-Git freshness was not checked");
    expect(report).toContain("pre-commit");
    expect(report).not.toContain("Git hooks need attention");
    expect(report).not.toContain("bd hooks install");
    expect(bd.mock.calls).toEqual([
      [f.ctx.location.directory, ["version"]],
      [f.ctx.location.directory, ["context", "--json"]],
      [f.ctx.location.directory, ["hooks", "list", "--json"]],
      [f.ctx.location.directory, ["--readonly", "dolt", "remote", "list", "--json", "--sandbox"]],
    ]);
  } finally {
    await cleanup();
  }
});

test("registered diagnostics keeps incomplete or ambiguous native target evidence neutral", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const origin = { name: "origin", status: "ok", url: "https://user:listing-secret@example.invalid" };
  const remoteList = ["--readonly", "dolt", "remote", "list", "--json", "--sandbox"];
  let context: Record<string, unknown>;
  let listing: string | Error;
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    switch (args.join(" ")) {
      case "version":
        return "bd version 1.5.0";
      case "context --json":
        return JSON.stringify({ beads_dir: "/fixture/.beads", ...context });
      case "hooks list --json":
        return '{"hooks":[]}';
      case "--readonly dolt remote list --json --sandbox":
        if (listing instanceof Error) throw listing;
        return listing;
      default:
        throw new Error("unexpected command");
    }
  });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  const embedded = { backend: "dolt", dolt_mode: "embedded" };
  const server = {
    backend: "dolt",
    dolt_mode: "server",
    server_host: "server-secret.example.invalid",
    server_port: 3307,
  };
  const cases = [
    { context: server, output: "[]", reason: "empty native listing in server mode" },
    {
      context: embedded,
      output: JSON.stringify([{ ...origin, name: "alternate" }]),
      reason: "native origin was not listed",
    },
    {
      context: { ...server, ...embedded },
      output: JSON.stringify([origin]),
      reason: "embedded mode conflicts with server endpoint evidence",
      skipListing: true,
    },
    {
      context: { backend: "dolt" },
      output: JSON.stringify([origin]),
      reason: "native Dolt mode was not reported",
      skipListing: true,
    },
    {
      context: { ...embedded, dolt_mode: "unknown-mode" },
      output: "[]",
      reason: "unrecognized native Dolt mode",
      skipListing: true,
    },
    { context: { dolt_mode: "embedded" }, output: "[]", reason: "native backend was not reported", skipListing: true },
    {
      context: { ...embedded, backend: "unknown-backend" },
      output: "[]",
      reason: "native backend is not Dolt",
      skipListing: true,
    },
    {
      context: { backend: "dolt", dolt_mode: "proxied-server", proxied_dir: "/proxy-secret" },
      output: "[]",
      reason: "proxied-server mode is unsupported",
      skipListing: true,
    },
    {
      context: embedded,
      output: JSON.stringify([origin, { name: "incomplete" }]),
      reason: "native listing returned an unsupported response",
    },
    { context: embedded, output: "invalid JSON", reason: "native listing returned an unsupported response" },
    {
      context: embedded,
      output: new PrimeProcessError(1, origin.url, "bd dolt remote list", origin.url),
      reason: "native listing exited with code 1",
    },
    { context: embedded, output: new PrimeTimeoutError(5, "bd dolt remote list"), reason: "native listing timed out" },
  ];
  try {
    for (const example of cases) {
      context = example.context;
      listing = example.output;
      const start = bd.mock.calls.length;
      await c
        .commands()
        .get("oc-beads:diagnostics")!
        .execute({ ...c.detailsInvocation, prompt: { ...c.detailsInvocation.prompt, text: "details remote" } });
      const { ocBeadsWorkflow } = c.prompt.mock.calls.at(-1)![0].metadata as {
        ocBeadsWorkflow: { instructions: string };
      };
      const report = ocBeadsWorkflow.instructions;
      expect(report).toContain(`| Sync target | — | Unknown · ${example.reason} |`);
      expect(report).not.toContain("| Remote history |");
      expect(report.match(/No qualified Beads history probe is available/g)).toHaveLength(1);
      expect(report).toContain("Comparison was not attempted");
      expect(report).not.toMatch(/secret|Check failed|Unresolved|❌ Unhealthy/);
      expect(bd.mock.calls.slice(start).map(([, args]) => args)).toEqual([
        ["version"],
        ["context", "--json"],
        ["hooks", "list", "--json"],
        ...(example.skipListing ? [] : [remoteList]),
      ]);
      const details = JSON.parse(report.split("\nDetails: ")[1]!.split("\n")[0]!) as {
        findings: Array<{ id: string; producer: string; meaning: string }>;
      };
      const target = details.findings.find(({ id }) => id === "sync-target");
      expect(target?.producer).toBe(
        example.skipListing
          ? "bd context --json"
          : "bd --readonly dolt remote list --json --sandbox and bd context --json",
      );
      if (example.skipListing) expect(target?.meaning).toContain("The strict-readonly remote listing was skipped");
    }
  } finally {
    await cleanup();
  }
});

test("diagnostics captures witness and scoped managed guidance without remote secrets", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "health-diag-"));
  const beads = path.join(root, ".beads");
  await mkdir(beads);
  await writeFile(path.join(beads, ".local_version"), "1.3.1\n");
  await writeFile(
    path.join(root, "AGENTS.md"),
    "<!-- BEGIN BEADS INTEGRATION v:1 profile:full -->body<!-- END BEADS INTEGRATION -->",
  );
  const f = createHost();
  Object.assign(f.ctx, { location: { directory: root } });
  const c = commandFixture(f);
  Object.assign(f.ctx.session, { get: async () => sessionInfo(root, "build") });
  const bd = async (_dir: string, args: readonly string[]) =>
    args[0] === "version"
      ? "bd 1.5.0"
      : args[0] === "context"
        ? JSON.stringify({ beads_dir: beads, cwd_repo_root: root, sync_remote: "https://user:secret@example.invalid" })
        : JSON.stringify({ hooks: [] });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  try {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    const text = metadata.ocBeadsWorkflow.instructions;
    expect(text).toContain("1.3.1");
    expect(text).toContain("differ");
    expect(text).toContain("managedInstructions");
    expect(text).not.toContain("secret");
    expect(text).toContain('"sharedSkill":"missing"');
    expect(text).toContain(`PATH: \`${root}\``);
    expect(JSON.parse(text.split("\nDetails: ")[1]!.split("\n")[0]!).guard.workspace).toEqual({
      path: beads,
      repoRoot: root,
      remote: true,
    });
    await mkdir(path.join(root, ".agents", "skills", "beads"), { recursive: true });
    await writeFile(path.join(root, ".agents", "skills", "beads", "SKILL.md"), "local skill");
    await writeFile(path.join(beads, ".local_version"), "1.5.0\n");
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    let latest = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    expect(latest).toContain("Recorded 1.5.0 matches running 1.5.0");
    expect(latest).toContain('"sharedSkill":"readable"');
    await rm(path.join(beads, ".local_version"));
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    latest = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow
      .instructions;
    expect(latest).toContain("Witness missing");
  } finally {
    await cleanup();
    await rm(root, { recursive: true, force: true });
  }
});

test("captured diagnostics renders compact hook summary before explicit evidence", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const bd = async (_directory: string, args: readonly string[]) =>
    args[0] === "version"
      ? "bd 1.5.0"
      : args[0] === "context"
        ? '{"beads_dir":"/none"}'
        : JSON.stringify({
            hooks: [{ Name: "pre-commit", Installed: false, Version: "", IsShim: false, Outdated: false }],
          });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  try {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    const text = metadata.ocBeadsWorkflow.instructions;
    expect(text).toContain("**Plugin**");
    expect(text).toContain("**Beads**");
    expect(text.indexOf("0/1 installed")).toBeLessThan(text.indexOf("**Evidence**"));
    expect(JSON.parse(text.split("\nDetails: ")[1]!.split("\n")[0]!).hooks[0].name).toBe("pre-commit");
    expect(text).toContain("bd hooks list");
  } finally {
    await cleanup();
  }
});

test("native hook failures and installation mismatches stay independent of the sync target", async () => {
  const f = createHost();
  const c = commandFixture(f);
  let hookOutput = "broken";
  let timedOut = false;
  const calls: string[] = [];
  let version = "bd 1.5.0";
  const bd = async (_directory: string, args: readonly string[]) => {
    const command = args.join(" ");
    calls.push(command);
    if (command === "version") return version;
    if (command === "context --json") return '{"beads_dir":"/none","backend":"dolt","dolt_mode":"embedded"}';
    if (command === "hooks list --json") {
      if (timedOut) throw new PrimeTimeoutError(5, "bd hooks list --json");
      return hookOutput;
    }
    if (command === "--readonly dolt remote list --json --sandbox")
      return '[{"name":"origin","url":"file:///fixture","status":"ok"}]';
    throw new Error("unexpected command");
  };
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  const capture = async () => {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    return (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow
      .instructions;
  };
  try {
    const failed = await capture();
    expect(failed).toContain("hooks list observation unavailable or unsupported");
    expect(failed).toContain("| Git hooks | — | observation failed |");
    expect(failed).toContain("| Sync target | ✅ | Resolved · origin |");
    timedOut = true;
    expect(await capture()).toContain("hooks list observation unavailable or unsupported");
    timedOut = false;
    version = "unknown";
    calls.length = 0;
    const unconfirmed = await capture();
    expect(unconfirmed).toContain("| bd CLI | ❌ | version not confirmed |");
    expect(calls).toEqual(["version", "hooks list --json"]);
    version = "bd 1.5.0";

    const shim = { Name: "pre-push", Installed: true, Version: "", IsShim: true, Outdated: false };
    hookOutput = JSON.stringify({ hooks: [shim] });
    const ordinaryShim = await capture();
    expect(ordinaryShim).toContain("| Git hooks | ✅ | 1/1 installed (shims) |");
    expect(ordinaryShim).not.toContain("bd hooks install");
    hookOutput = JSON.stringify({ hooks: [{ ...shim, Outdated: true }] });
    const outdatedShim = await capture();
    expect(outdatedShim).toContain("| Git hooks | ⚠️ | 1/1 installed · 1 outdated |");
    expect(outdatedShim).toContain("pre-push: outdated");
    expect(outdatedShim).toContain("Verify with `bd hooks list`.");
    hookOutput = JSON.stringify({
      hooks: [
        { Name: "pre-commit", Installed: true, Version: "", IsShim: false, Outdated: false },
        { Name: "post-merge", Installed: true, Version: "1.2.0", IsShim: false, Outdated: true },
        { Name: "pre-push", Installed: true, Version: "1.5.0", IsShim: true, Outdated: false },
      ],
    });
    const report = await capture();
    expect(report).toContain("installed without a reported version");
    expect(report).toContain("outdated");
    expect(report).toContain("shim does not certify current wrapper policy");
    expect(report).toContain("| Git hooks | ⚠️ | 3/3 installed (1 shim) · 1 outdated · 1 unrecognized |");
    expect(report).toContain("| Sync target | ✅ | Resolved · origin |");
    expect(report).toContain("**Plugin** ✅ Healthy");
    expect(report).toContain("**Beads** ⚠️ Mismatch");
    expect(report).not.toMatch(/no.configured.remote|hook execution succeeded/);
    expect(new Set(calls)).toEqual(
      new Set(["version", "context --json", "hooks list --json", "--readonly dolt remote list --json --sandbox"]),
    );
  } finally {
    await cleanup();
  }
});

test("diagnostics identifies incomplete root guidance and a missing shared skill", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "health-incomplete-"));
  const f = createHost({ directory: root });
  const c = commandFixture(f);
  let skillLookup: "present" | "absent" | "unavailable" = "present";
  f.ctx.skill = {
    list: async () => {
      if (skillLookup === "unavailable") throw new Error("fixture registry unavailable");
      const ids = Array.from({ length: 128 }, (_, index) => `fixture-skill-${index}`);
      if (skillLookup === "present") ids.push("oc-beads", "beads");
      return {
        location: { directory: root },
        data: ids.map((id) => ({ id, name: id, content: "fixture", path: path.join(root, id) })),
      };
    },
    transform: async () => ({ dispose: async () => {} }),
  };
  Object.assign(f.ctx.session, { get: async () => sessionInfo(root, "build") });
  const bd = async (_directory: string, args: readonly string[]) =>
    args[0] === "version"
      ? "bd 1.5.0"
      : args[0] === "context"
        ? JSON.stringify({ beads_dir: path.join(root, ".beads"), cwd_repo_root: root })
        : '{"hooks":[]}';
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  const capture = async () => {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    return (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow
      .instructions;
  };
  try {
    await mkdir(path.join(root, "AGENTS.md"));
    let report = await capture();
    expect(report.split("\nDetails: ")[0]).toContain("| AGENTS Configured | — | unreadable |");
    expect(report.split("\nDetails: ")[0]).toContain("unreadable");
    expect(report.split("\nDetails: ")[0]).toContain("shared: absent");
    expect(report).toContain("not a plugin failure");
    let details = JSON.parse(report.split("\nDetails: ")[1]!.split("\n")[0]!);
    expect(details.skill.effective).toHaveLength(128);
    expect(details.skill.effective).not.toContain("oc-beads");
    expect(report).toContain("oc-beads active · shared: absent");
    expect(details.findings).toContainEqual(expect.objectContaining({ id: "shared-skill-effective" }));
    expect(details.findings.find((finding: { id: string }) => finding.id === "shared-skill-missing").class).toBe(
      "note",
    );
    skillLookup = "absent";
    expect(await capture()).toContain("oc-beads absent · shared: absent");
    skillLookup = "unavailable";
    expect(await capture()).toContain("registry not observed · shared: absent");
    await mkdir(path.join(root, ".agents", "skills", "beads", "SKILL.md"), { recursive: true });
    report = await capture();
    expect(report.split("\nDetails: ")[0]).toContain("shared: unreadable");
    details = JSON.parse(report.split("\nDetails: ")[1]!.split("\n")[0]!);
    expect(details.findings.find((finding: { id: string }) => finding.id === "shared-skill-unreadable").class).toBe(
      "failed",
    );
    await rm(path.join(root, "AGENTS.md"), { recursive: true });
    await writeFile(path.join(root, "AGENTS.md"), "x".repeat(65_537));
    report = await capture();
    expect(report.split("\nDetails: ")[0]).toContain("truncated");
    expect(report).toContain("last-request");
  } finally {
    await cleanup();
    await rm(root, { recursive: true, force: true });
  }
});

test("diagnostics withholds hook observation when session location is unconfirmed", async () => {
  const f = createHost();
  const c = commandFixture(f);
  Object.assign(f.ctx.session, {
    get: async () => {
      throw new Error("session lookup failed");
    },
  });
  const bd = mock(async (_directory: string, _args: readonly string[]) => {
    throw new Error("unexpected native collection");
  });
  const cleanup = await setupBeads(f.ctx, { bd, warn: () => {} });
  try {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const instructions = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    const snapshot = JSON.parse(instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    const hookFinding = snapshot.findings.find((finding: { id: string }) => finding.id === "hooks-unavailable");
    expect(hookFinding.class).toBe("unknown");
    expect(hookFinding.observation).toContain("withheld: session location unconfirmed");
    expect(instructions.split("\nDetails: ")[0]).not.toContain("[failed] beads / bd hooks list");
    expect(bd).not.toHaveBeenCalled();
  } finally {
    await cleanup();
  }
});
