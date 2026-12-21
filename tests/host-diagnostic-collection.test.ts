import { Message } from "@opencode/ai/effect";
import { expect, mock, test } from "bun:test";
import { setupBeads } from "../src/host";
import * as diagnosticPresentation from "../src/diagnostics";
import { type ContextEvent, storedUserMessage, createHost } from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

const textPart = (text: string) => ({ type: "text" as const, text });

test("registered diagnostics distinguishes missing, held, failed, loading and uncertain context", async () => {
  const f = createHost();
  const c = commandFixture(f);
  let time = 0;
  let version = "1.3.1";
  let probe: "missing" | "failed" | "ready" = "missing";
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    if (args.join(" ") === "version") return `bd ${version}`;
    if (args.join(" ") === "context --json") {
      if (probe === "failed") throw new Error("probe failed");
      return JSON.stringify({ beads_dir: probe === "ready" ? "/unused-fixture/.beads" : "" });
    }
    if (args.join(" ") === "hooks list --json") return '{"hooks":[]}';
    throw new Error("unexpected command");
  });
  const primeStarted = Promise.withResolvers<void>();
  const primeResult = Promise.withResolvers<string>();
  const prime = mock(() => {
    primeStarted.resolve();
    return primeResult.promise;
  });
  const cleanup = await setupBeads(f.ctx, { bd, runtime: { prime }, now: () => time, retryMs: 1, warn: () => {} });
  const diagnostics = c.commands().get("oc-beads:diagnostics")!;
  const report = async () => {
    await diagnostics.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    return JSON.parse(metadata.ocBeadsWorkflow.instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
  };
  const initial = await report();
  expect(initial.liveQualification).toBe("not measured by diagnostics; see release acceptance evidence");
  expect(initial.context).toBe("unobserved: no cached context");
  expect(initial.requestCapability).toBe("unknown: no actual request observation");
  await f.request("s1", "build");
  expect((await report()).context).toBe("missing");
  version = "1.2.0";
  time += 2;
  await f.request("s1", "build");
  expect((await report()).context).toBe("withheld");
  version = "1.3.1";
  probe = "failed";
  time += 2;
  await f.request("s1", "build");
  const failed = await report();
  expect(failed.context).toBe("failed");
  expect(failed.guard.kind).toBe("probe-failed");
  expect(prime).not.toHaveBeenCalled();
  probe = "ready";
  time += 2;
  const pending = f.request("s1", "build");
  await primeStarted.promise;
  expect((await report()).context).toBe("uncertain: context refresh in progress");
  primeResult.resolve("PRIME");
  await pending;
  const observed = await report();
  expect(observed.context).toBe("ready");
  expect(observed.guard).toEqual({ kind: "ready", version: "1.3.1", workspace: { path: "/unused-fixture/.beads" } });
  expect(observed.syncTarget).toEqual({
    state: "unknown",
    reason: "native backend was not reported",
    listingSkipped: true,
  });
  expect(JSON.stringify(observed)).not.toMatch(/migration-pending|migrate schema/);
  expect(observed.requestCapability.agent).toBe("build");
  expect(observed.requestCapability.capabilities.typed).toBe("unknown");
  expect(observed.leafAvailability).toContain("unknown");
  expect(prime).toHaveBeenCalledTimes(1);
  await f.events.emit({ type: "session.execution.interrupted", data: { sessionID: "s1" } });
  expect((await report()).persistence).toContain("no final checkpoint");
  Object.assign(f.ctx.session, {
    get: async () => {
      throw new Error("unknown location");
    },
  });
  const count = bd.mock.calls.length;
  const unknown = await report();
  expect(unknown.context).toBe("uncertain: session lookup failed");
  expect(unknown.guard.kind).toBe("withheld");
  expect(unknown.persistence).toContain("uncertain: no final-write guarantee");
  expect(bd).toHaveBeenCalledTimes(count);
  expect(new Set(bd.mock.calls.map(([, args]) => args.join(" ")))).toEqual(
    new Set(["version", "context --json", "hooks list --json"]),
  );
  await cleanup();
});

test("diagnostics starts lookup synchronously and reads new request evidence after the registry probe", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const session = { agent: "build", location: { directory: "/project" } };
  const lookup = Promise.withResolvers<typeof session>();
  const registryStarted = Promise.withResolvers<void>();
  const releaseRegistry = Promise.withResolvers<void>();
  const effects: string[] = [];
  const cleanup = await setupBeads(f.ctx, {
    bd: async () => '{"hooks":[]}',
    warn: () => {},
    runtime: {
      guard: async () => {
        effects.push("guard");
        return { kind: "ready" };
      },
      prime: async () => "BODY",
    },
  });
  const originalList = f.ctx.command!.list;
  let firstLookup = true;
  Object.assign(f.ctx.session, {
    get() {
      if (!firstLookup) return Promise.resolve(session);
      firstLookup = false;
      effects.push("lookup");
      return lookup.promise;
    },
  });
  Object.assign(f.ctx.command!, {
    async list() {
      registryStarted.resolve();
      await releaseRegistry.promise;
      return originalList.call(this);
    },
  });

  const pending = c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
  try {
    expect(effects).toEqual(["lookup"]);
    lookup.resolve(session);
    queueMicrotask(() => effects.push("caller microtask"));
    await Promise.race([registryStarted.promise, pending]);
    expect(effects).toEqual(["lookup", "guard", "caller microtask"]);

    await f.request("s1", "build");
    releaseRegistry.resolve();
    await pending;
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    const report = JSON.parse(metadata.ocBeadsWorkflow.instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    expect(report.context).toBe("unobserved: no cached context");
    expect(report.requestCapability.agent).toBe("build");
    expect(report.requestInstructions).toHaveProperty("at");
  } finally {
    lookup.resolve(session);
    releaseRegistry.resolve();
    await pending.catch(() => {});
    await cleanup();
  }
});

test("unload aborts an in-flight native diagnostics without submitting a late prompt", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const guardStarted = Promise.withResolvers<AbortSignal | undefined>();
  const guardResult = Promise.withResolvers<void>();
  const cleanup = await setupBeads(f.ctx, {
    warn: () => {},
    runtime: {
      guard: async (_directory, abortSignal) => {
        guardStarted.resolve(abortSignal);
        await guardResult.promise;
        return { kind: "ready" };
      },
    },
  });
  const pending = c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
  const signal = await guardStarted.promise;
  await cleanup();
  expect(signal?.aborted).toBe(true);
  guardResult.resolve();
  await expect(pending).rejects.toThrow("unloaded");
  expect(c.prompt).not.toHaveBeenCalled();
});

test("unload prevents a pending native target listing from submitting a report", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const { promise: listingStarted, resolve: startListing } = Promise.withResolvers<void>();
  const { promise: listing, resolve: finishListing } = Promise.withResolvers<string>();
  const cleanup = await setupBeads(f.ctx, {
    warn: () => {},
    bd: async (_directory, args) => {
      switch (args.join(" ")) {
        case "version":
          return "bd version 1.3.4";
        case "context --json":
          return '{"beads_dir":"/fixture/.beads","backend":"dolt","dolt_mode":"embedded"}';
        case "hooks list --json":
          return '{"hooks":[]}';
        case "--readonly dolt remote list --json --sandbox":
          startListing();
          return listing;
        default:
          throw new Error("unexpected command");
      }
    },
  });
  const pending = c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
  try {
    await Promise.race([listingStarted, pending]);
    await cleanup();
    finishListing("[]");
    await expect(pending).rejects.toThrow("unloaded");
    expect(c.prompt).not.toHaveBeenCalled();
  } finally {
    finishListing("[]");
    await cleanup();
  }
});

test("diagnostics reports preceding context version and request instruction counts", async () => {
  const f = createHost();
  const c = commandFixture(f);
  let version = "1.3.1";
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    if (args[0] === "version") return `bd version ${version}`;
    if (args[0] === "context") return JSON.stringify({ beads_dir: "/unused/.beads", cwd_repo_root: "/project" });
    if (args[0] === "hooks") return JSON.stringify({ hooks: [] });
    throw new Error("unexpected invocation");
  });
  const cleanup = await setupBeads(f.ctx, { bd, runPrime: async () => "prime body", warn: () => {} });
  try {
    await f.request("s1", "build");
    version = "1.3.4";
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    expect(metadata.ocBeadsWorkflow.instructions).toContain("1.3.1");
    expect(metadata.ocBeadsWorkflow.instructions).toContain("1.3.4");
    expect(metadata.ocBeadsWorkflow.instructions).toContain("requestInstructions");
  } finally {
    await cleanup();
  }
});

test("registered diagnostics uses the last request time for duplicate guidance", async () => {
  const f = createHost();
  const c = commandFixture(f);
  let now = 1_700_000_000_000;
  const cleanup = await setupBeads(f.ctx, {
    now: () => now,
    warn: () => {},
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "BODY" },
  });
  try {
    const block = "<!-- BEGIN BEADS INTEGRATION v:1 profile:full -->BODY<!-- END BEADS INTEGRATION -->";
    const event: ContextEvent = {
      sessionID: "s1",
      agent: "build",
      system: [{ type: "text", text: `${block}\n${block}` }],
    };
    await f.hooks.get("context")!(event);
    const observedAt = now;
    now += 60_000;
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const instructions = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    const report = JSON.parse(instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    const finding = report.findings.find((item: { id: string }) => item.id === "request-full-duplicates");
    expect(finding.scope).toBe("last observed request");
    expect(finding.observedAt).toBe(new Date(observedAt).toISOString());
    expect(report.requestInstructions.at).toBe(observedAt);
  } finally {
    await cleanup();
  }
});

test("registered diagnostics handles exact selectors locally and replays captured output once", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    switch (args.join(" ")) {
      case "version":
        return "bd version 1.3.4";
      case "context --json":
        return '{"beads_dir":"/fixture/.beads","backend":"dolt","dolt_mode":"server","server_port":3307}';
      case "hooks list --json":
        return '{"hooks":[]}';
      case "--readonly dolt remote list --json --sandbox":
        return '[{"name":"origin","url":"https://user:remote-secret@example.invalid","sql_url":"https://sql-secret.example.invalid","cli_url":"https://cli-secret.example.invalid","status":"ok"}]';
      default:
        throw new Error("unexpected command");
    }
  });
  const prime = mock(async () => "PRIME INCLUDING MEMORY");
  const cleanup = await setupBeads(f.ctx, { bd, now: () => 2000, warn: () => {}, runPrime: prime });
  try {
    for (const text of [
      "",
      " DeTaIlS ",
      " ReMoTe ",
      " DeTaIlS ReMoTe\n",
      "remote please",
      "remote details",
      "details  remote",
      " HeLp ",
      "help me",
      "help\n",
    ]) {
      const input = { ...c.invocation, prompt: { ...c.invocation.prompt, text } };
      const beforeCalls = bd.mock.calls.length;
      const beforePrime = prime.mock.calls.length;
      await c.commands().get("oc-beads:diagnostics")!.execute(input);
      expect(prime).toHaveBeenCalledTimes(beforePrime);
      const sent = c.prompt.mock.calls.at(-1)![0];
      const snapshot = (sent.metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow;
      const selector = text.trim().toLowerCase();
      expect(snapshot.instructions.includes("Details: ")).toBe(selector === "details" || selector === "details remote");
      const framedReport = snapshot.instructions
        .split("\nBEGIN_DIAGNOSTIC_REPORT\n")[1]
        ?.split("\nEND_DIAGNOSTIC_REPORT\n")[0];
      expect(framedReport).toBeDefined();
      expect(snapshot.instructions).toEndWith("\nEND_DIAGNOSTIC_REPORT\n\nOriginal invocation:\n");
      if (selector === "help") {
        expect(bd.mock.calls.length).toBe(beforeCalls);
        expect(snapshot.instructions).toContain(diagnosticPresentation.DIAGNOSTICS_HELP);
      } else {
        expect(bd.mock.calls.slice(beforeCalls)).toEqual([
          [f.ctx.location.directory, ["version"]],
          [f.ctx.location.directory, ["context", "--json"]],
          [f.ctx.location.directory, ["hooks", "list", "--json"]],
          [f.ctx.location.directory, ["--readonly", "dolt", "remote", "list", "--json", "--sandbox"]],
        ]);
        expect(framedReport).toContain("| Sync target | ✅ | Resolved · origin |");
        expect(framedReport).not.toContain("| Remote history |");
        if (selector === "details" || selector === "details remote") {
          expect(framedReport!.match(/Source-Git freshness was not checked/g)).toHaveLength(1);
        } else if (selector !== "remote") {
          expect(framedReport).not.toMatch(/Remote history|Source-Git freshness/);
        }
        expect(framedReport!.includes("No qualified Beads history probe is available")).toBe(
          selector === "remote" || selector === "details remote",
        );
        expect(snapshot.instructions).not.toMatch(/secret|Check failed|cannot resolve|no.configured.remote/);
      }
      expect(sent.text).toBe(`/oc-beads:diagnostics${text ? `${/[\r\n]/.test(text) ? "\n" : " "}${text}` : ""}`);
      expect(sent.files).toBe(input.prompt.files);
      expect(sent.delivery).toBe(input.delivery);
      // The ordinary context hook loads prime after the preceding iteration's compaction.
      const system = await f.request("s1", "build");
      expect(system.join("\n")).toContain("PRIME INCLUDING MEMORY");
      expect(prime).toHaveBeenCalledTimes(beforePrime + 1);
      expect(prime).toHaveBeenLastCalledWith(f.ctx.location.directory, ["--full"]);
      const count = bd.mock.calls.length;
      const stored = storedUserMessage("presented", String(sent.text), {
        ocBeadsWorkflow: { version: 1, ...snapshot },
      });
      Object.assign(f.ctx.session, { context: async () => [stored] });
      for (const kind of ["context", "compaction"] as const) {
        const event: ContextEvent = {
          sessionID: "s1",
          agent: "build",
          system: [],
          messages: [Message.make({ id: stored.id, role: "user", content: String(sent.text) })],
        };
        await f.hooks.get(kind)!(event);
        expect(event.messages![0]!.content[0]).toEqual(textPart(snapshot.instructions));
        expect(event.messages![0]!.content[1]).toEqual(textPart(String(sent.text)));
        const once = JSON.stringify(event.messages);
        await f.hooks.get(kind)!(event);
        expect(JSON.stringify(event.messages)).toBe(once);
      }
      expect(bd.mock.calls.length).toBe(count);
    }
  } finally {
    await cleanup();
  }
});

test("registered command completeness separates membership truncation from description clipping", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const cleanup = await setupBeads(f.ctx, {
    bd: async () => '{"hooks":[]}',
    warn: () => {},
    runtime: { guard: async () => ({ kind: "ready" }) },
  });
  try {
    const owned = c.commands().get("oc-beads:ready")!;
    c.callbacks.push((editor) => editor.add({ ...owned, description: "x".repeat(600) }));
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    let instructions = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    let report = JSON.parse(instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    expect(report.commands.truncated).toBe(true);
    expect(report.commands.membershipTruncated).toBe(false);
    expect(report.commands.expectedCount).toBe(30);
    expect(instructions).toContain("| Commands | ✅ | 30/30 present |");
    c.callbacks.push((editor) => editor.add({ ...owned, description: "custom changed" }));
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    instructions = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    expect(instructions).toContain("| Commands | ⚠️ | 30/30 · 1 changed |");
    c.callbacks.push((editor) => {
      for (let i = 0; i < 130; i++) editor.add({ name: `custom-${i}`, description: "custom", execute: async () => {} });
    });
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    instructions = (c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } })
      .ocBeadsWorkflow.instructions;
    report = JSON.parse(instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    expect(report.commands.membershipTruncated).toBe(true);
    expect(instructions).toContain("| Commands | — | list incomplete · 1 changed |");
  } finally {
    await cleanup();
  }
});
