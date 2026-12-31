import type { SessionCompaction } from "@opencode/plugin/promise/session";
import { expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderBeadsContext } from "../src/context";
import { setupBeads } from "../src/host";
import { executorActor } from "../src/continuity";
import { BEADS_COMPACTION_GUIDANCE, primeFailureNotice } from "../src/guidance";
import { type ContextEvent, createHost, toolFixture, sessionInfo } from "./host-fixture";

test("registered context uses only version for Beads 1.4.2", async () => {
  const f = createHost();
  const bd = mock(async (_cwd: string, args: readonly string[]) =>
    args[0] === "version" ? "bd version 1.4.2" : '{"beads_dir":"/project/.beads"}',
  );
  const runPrime = mock(async () => "FULL PRIME");
  const cleanup = await setupBeads(f.ctx, { bd, runPrime, warn: () => {} });
  try {
    const [notice] = await f.request("s1", "build");
    expect(bd.mock.calls.map(([, args]) => args)).toEqual([["version"]]);
    expect(runPrime).not.toHaveBeenCalled();
    expect(notice).toMatch(/1\.4\.2.*1\.5\.0.*back up.*operator.*\/releases\/tag\/v1\.5\.0/is);
    expect(notice).toContain("@snarkipus/opencode-beads@2.8.4");
  } finally {
    await cleanup();
  }
});

test("reuses prime across ordinary activity, isolates fork/move/audience and preserves interruption guidance", async () => {
  const f = createHost();
  let directory = "/project";
  let output = "FIRST";
  Object.assign(f.ctx.session, { get: async () => sessionInfo(directory) });
  const prime = mock(async () => output);
  const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }), prime } });
  const agentLookupStarted = Promise.withResolvers<void>();
  const finishAgentLookup = Promise.withResolvers<void>();
  f.ctx.agent.get = async (request) => {
    if (request.agentID === "pending-agent") {
      agentLookupStarted.resolve();
      await finishAgentLookup.promise;
    }
    return f.agentGet(request);
  };
  await f.request("s1", "build");
  await f.request("s10", "build");
  output = "EXTERNAL CHANGE";
  for (const [type, agent] of [
    ["session.execution.started", "build"],
    ["session.step.ended", "build"],
    ["session.model.selected", "build"],
    ["session.agent.selected", "review"],
  ] as const) {
    await f.events.emit({ type, data: { sessionID: "s1" } });
    const request = await f.request("s1", agent);
    expect(request).toHaveLength(1);
    expect(request[0]).toContain("FIRST");
    expect(request[0]).toContain(executorActor({ sessionID: "s1", agent }));
  }
  expect((await f.request("s10", "build"))[0]).toContain("FIRST");
  expect((await f.request("fork", "build"))[0]).toContain("EXTERNAL CHANGE");
  const count = prime.mock.calls.length;
  await f.events.emit({ type: "session.execution.interrupted", data: { sessionID: "s1" } });
  const interrupted = await f.request("s1", "build");
  expect(interrupted[0]).toContain("FIRST");
  expect(interrupted[1]).toContain("Recovery requires current task state and relevant memory");
  expect(interrupted[1]).toContain("no final checkpoint is guaranteed");
  expect(prime).toHaveBeenCalledTimes(count);
  const hidden: ContextEvent = { sessionID: "s1", agent: "explore", system: [] };
  await f.hooks.get("compaction")!(hidden);
  expect(hidden.system).toEqual([]);
  const retired = f.request("s1", "pending-agent");
  await agentLookupStarted.promise;
  directory = "/elsewhere";
  await f.events.emit({ type: "session.moved", data: { sessionID: "s1" } });
  expect(await f.request("s1", "build")).toEqual([]);
  finishAgentLookup.resolve();
  const retiredResult = await retired;
  expect({ published: retiredResult.length > 0, primeCalls: prime.mock.calls.length - count }).toEqual({
    published: false,
    primeCalls: 0,
  });
  directory = "/project";
  output = "VALID REQUEST";
  expect((await f.request("s1", "build"))[0]).toContain("VALID REQUEST");
  expect(prime).toHaveBeenCalledTimes(count + 1);
  await cleanup();
});

test("renders actual filtered request capability and actor, preserving guard holds", async () => {
  const f = createHost();
  const t = toolFixture(f);
  let guard: any = { kind: "ready" };
  const prime = mock(async () => "FULL PRIME");
  Object.assign(f.ctx, { permission: { assert: async () => {} } });
  Object.assign(f.ctx.session, {
    get: async () => sessionInfo("/project", "session-default"),
  });
  const cleanup = await setupBeads(f.ctx, {
    continuityQualified: true,
    runtime: { guard: async () => guard, prime },
  });
  expect(t.namespaces).toEqual([{ name: "beads", description: expect.any(String) }]);
  expect(t.tools).toHaveLength(16);
  expect(t.tools.every((tool) => tool.options?.namespace === "beads" && tool.options.codemode === true)).toBeTrue();
  const typed = (await f.request("actual", "build", { execute: {}, shell: {} }))[0]!;
  expect(typed).toContain(executorActor({ sessionID: "actual", agent: "build" }));
  expect(typed).toContain("Beads namespace is registered and execute is visible");
  const direct = (await f.request("actual", "restricted", { beads_comment: {} }))[0]!;
  expect(direct).toContain(executorActor({ sessionID: "actual", agent: "restricted" }));
  expect(direct).toContain("Native Beads leaf tools are directly visible");
  expect(direct).toContain("Use only the listed direct leaves");
  expect(direct).toContain("Each operation still checks its own permission");
  expect(direct).not.toContain("direct shell tool");
  expect((await f.request("actual", "restricted", { beads_release: {} }))[0]).toContain(
    "Native Beads leaf tools are directly visible",
  );
  expect((await f.request("actual", "restricted", { beads_thread: {} }))[0]).toContain(
    "Native Beads leaf tools are directly visible",
  );
  expect((await f.request("actual", "restricted", { beads_reopen: {} }))[0]).toContain(
    "Native Beads leaf tools are directly visible",
  );
  expect((await f.request("actual", "restricted", { beads_addDependency: {} }))[0]).toContain(
    "Native Beads leaf tools are directly visible",
  );
  const shell = (await f.request("actual", "review", { shell: {} }))[0]!;
  expect(shell).toContain(executorActor({ sessionID: "actual", agent: "review" }));
  expect(shell).not.toContain(executorActor({ sessionID: "actual", agent: "build" }));
  expect(shell).toContain("direct shell tool");
  expect((await f.request("actual", "review", {}))[0]).toContain("Neither native Beads leaves nor direct shell access");
  expect(prime).toHaveBeenCalledTimes(1);
  guard = { kind: "unsupported", installed: "1.3.0" };
  await f.hooks.get("compaction")!({ sessionID: "actual", agent: "build", system: [] });
  const held = (await f.request("actual", "build", { execute: {}, shell: {} }))[0]!;
  expect(held).not.toContain("Beads namespace is registered");
  expect(held).not.toContain("direct shell tool");
  await cleanup();
});

test("appends rendered prime to eligible requests through the context hook only", async () => {
  const f = createHost();
  const prime = mock(async (_directory: string) => "PRIME");
  const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }), prime } });

  expect([...f.hooks.keys()]).toEqual(["context", "compaction"]);
  expect(await f.request("s1", "build")).toEqual([
    renderBeadsContext("PRIME", "primary", { sessionID: "s1", agent: "build" }),
  ]);
  expect(await f.request("s1", "build")).toEqual([
    renderBeadsContext("PRIME", "primary", { sessionID: "s1", agent: "build" }),
  ]);
  expect(await f.request("s1", "explore")).toEqual([]);
  expect(prime).toHaveBeenCalledTimes(1);
  expect(prime).toHaveBeenCalledWith("/project", expect.any(AbortSignal));
  expect(f.agentGet).toHaveBeenCalledWith({ agentID: "build" });
  await cleanup();
});

test("minimizes bd's full AGENTS.md block only when prime is attached", async () => {
  const block = "<!-- BEGIN BEADS INTEGRATION v:1 profile:full hash:1 -->\nPRIME\n<!-- END BEADS INTEGRATION -->";
  let guard: { kind: "ready" } | { kind: "unsupported"; installed: string } = {
    kind: "ready",
  };
  const f = createHost();
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => guard, prime: async () => "PRIME" },
    retryMs: 0,
  });
  const hook = f.hooks.get("context");
  if (!hook) throw new Error("context hook not registered");

  const withPrime: ContextEvent = { sessionID: "s1", agent: "build", system: [{ type: "text", text: block }] };
  await hook(withPrime);
  expect(withPrime.system[0]?.text).toContain("provided by the opencode-beads plugin");
  expect(withPrime.system[0]?.text).not.toContain("BEGIN BEADS");
  expect(withPrime.system[1]?.text).toBe(renderBeadsContext("PRIME", "primary", { sessionID: "s1", agent: "build" }));

  const subagent: ContextEvent = { sessionID: "s1", agent: "explore", system: [{ type: "text", text: block }] };
  await hook(subagent);
  expect(subagent.system).toEqual([{ type: "text", text: block }]);

  guard = { kind: "unsupported", installed: "1.3.0" };
  const withNotice: ContextEvent = { sessionID: "s2", agent: "build", system: [{ type: "text", text: block }] };
  await hook(withNotice);
  expect(withNotice.system[0]?.text).toBe(block);
  expect(withNotice.system[1]?.text).toContain("<beads-notice>");
  await cleanup();
});

test("attaches prime without altering instructions when AGENTS.md has no Beads block", async () => {
  const f = createHost();
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
  });
  const hook = f.hooks.get("context");
  if (!hook) throw new Error("context hook not registered");
  const instructions = "Instructions from: /repo/AGENTS.md\n# Project rules";
  const event: ContextEvent = {
    sessionID: "s1",
    agent: "build",
    system: [{ type: "text", text: instructions }],
  };
  await hook(event);
  expect(event.system).toEqual([
    { type: "text", text: instructions },
    { type: "text", text: renderBeadsContext("PRIME", "primary", { sessionID: "s1", agent: "build" }) },
  ]);
  await cleanup();
});

test("retires prime through awaited compaction even with unavailable history and delayed events", async () => {
  const f = createHost();
  let output = "FIRST";
  const prime = mock(async () => output);
  const historyStarted = Promise.withResolvers<void>();
  const history = Promise.withResolvers<[]>();
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime },
  });

  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("FIRST");
  output = "SECOND";
  const activePrime = prime.mock.calls.length;
  Object.assign(f.ctx.session, {
    context: mock(() => {
      historyStarted.resolve();
      return history.promise;
    }),
  });
  const event: ContextEvent = { sessionID: "s1", agent: "beads-task-agent", system: [] };
  const summary = f.hooks.get("compaction")!(event);
  await historyStarted.promise;
  expect(prime).toHaveBeenCalledTimes(activePrime);
  Object.assign(f.ctx.session, { context: async () => [] });
  const firstAfterHook = await f.request("s1", "beads-task-agent");
  history.reject(new Error("history unavailable"));
  await summary;
  expect(firstAfterHook[0]).toContain("SECOND");
  expect(event.system).toEqual([{ type: "text", text: BEADS_COMPACTION_GUIDANCE }]);

  await f.events.emit({ type: "session.compaction.ended", data: { sessionID: "s1" } });
  output = "THIRD";
  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("SECOND");
  expect(prime).toHaveBeenCalledTimes(activePrime + 1);

  await f.events.emit({ type: "session.deleted", data: { sessionID: "s1" } });
  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("THIRD");
  await cleanup();
});

test("always runs bd prime with --full, and adds --stealth only when the stealth option is set", async () => {
  for (const [options, flags] of [
    [{}, ["--full"]],
    [{ stealth: true }, ["--full", "--stealth"]],
    [{ stealth: "yes" }, ["--full"]],
  ] as const) {
    const runPrime = mock(async (_cwd: string, _flags: readonly string[]) => "PRIME");
    const f = createHost({ pluginOptions: options });
    const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }) }, runPrime });
    await f.request("s1", "build");
    expect(runPrime).toHaveBeenCalledWith("/project", flags);
    await cleanup();
  }
});

test("asks compaction to keep Beads state only for sessions that had Beads context", async () => {
  const f = createHost();
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
  });
  const compaction = f.hooks.get("compaction");
  if (!compaction) throw new Error("compaction hook not registered");
  await f.request("s1", "build");
  const withBeads: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
  await compaction(withBeads);
  expect(withBeads.system).toEqual([{ type: "text", text: BEADS_COMPACTION_GUIDANCE }]);
  const other: ContextEvent = { sessionID: "s2", agent: "build", system: [] };
  await compaction(other);
  expect(other.system).toEqual([]);
  await f.events.emit({ type: "session.deleted", data: { sessionID: "s1" } });
  const deleted: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
  await compaction(deleted);
  expect(deleted.system).toEqual([]);
  await cleanup();
});

test("compaction preserves native replay, keepID, legacy recent and model boundaries without I/O", async () => {
  const f = createHost();
  const prime = mock(async () => "PRIME");
  const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }), prime } });
  await f.request("s1", "build");
  const hook = f.hooks.get("compaction")!;
  // Representative public payloads, not a provider/history implementation or cross-product.
  const cases = [
    { model: { providerID: "provider-a", id: "model-a" } },
    {
      model: { providerID: "provider-a", id: "model-a" },
      result: { summary: "host summary", metadata: { keepID: "fork-remapped-id" } },
    },
    {
      model: { providerID: "provider-b", id: "model-b" },
      result: {
        summary: "host fallback",
        metadata: { recent: "legacy retained tail" },
        native: { messages: [{ opaque: true }] },
      },
    },
  ];
  for (const fields of cases) {
    const event = {
      sessionID: "s1",
      agent: "build",
      system: [],
      messages: [],
      options: {},
      tools: {},
      ...fields,
    } as unknown as SessionCompaction;
    const before = JSON.stringify(event);
    await hook(event);
    const { system, ...preserved } = event;
    expect(system).toEqual([{ type: "text", text: BEADS_COMPACTION_GUIDANCE }]);
    expect({ ...preserved, system: [] }).toEqual({ ...JSON.parse(before), system: [] });
    expect(event.result).toBe(fields.result);
  }
  expect(prime).toHaveBeenCalledTimes(1);
  await cleanup();
});

test("passes refreshAfterIdleMinutes through to the context cache", async () => {
  let time = 0;
  let output = "FIRST";
  const f = createHost({ pluginOptions: { refreshAfterIdleMinutes: 1 } });
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => output },
    now: () => time,
  });
  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("FIRST");
  output = "SECOND";
  time = 60_000;
  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("FIRST");
  time = 60_000 + 60_001;
  expect((await f.request("s1", "beads-task-agent"))[0]).toContain("SECOND");
  await cleanup();
});

test("native full prime ignores CLI witnesses and retired autoMigrate values", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "beads-host-"));
  try {
    for (const marker of [undefined, "1.3.2", "1.3.4", "1.4.0"]) {
      const markerPath = path.join(directory, ".local_version");
      if (marker === undefined) await rm(markerPath, { force: true });
      else await writeFile(markerPath, marker);
      for (const autoMigrate of [undefined, false, true]) {
        const bd = mock(async (_cwd: string, args: readonly string[]) =>
          args[0] === "version" ? "bd version 1.5.0" : JSON.stringify({ beads_dir: directory }),
        );
        const text = "WORKFLOW\n## Persistent Memories\nNative selected memory\nNative partial-availability notice";
        const runPrime = mock(async () => text);
        const f = createHost({ directory, pluginOptions: { autoMigrate } });
        const cleanup = await setupBeads(f.ctx, { bd, runPrime });
        try {
          expect(await f.request("s1", "build")).toEqual([
            renderBeadsContext(text, "primary", { sessionID: "s1", agent: "build" }),
          ]);
          expect(runPrime).toHaveBeenCalledWith(directory, ["--full"]);
          expect(bd.mock.calls.map((call) => call[1])).toEqual([["version"], ["context", "--json"]]);
        } finally {
          await cleanup();
        }
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rate-limits diagnostics and never lets them fail a request", async () => {
  const f = createHost();
  let time = 0;
  const warn = mock((_message: string) => {
    throw new Error("log sink down");
  });
  const cleanup = await setupBeads(f.ctx, {
    runtime: {
      guard: async () => ({ kind: "ready" }),
      prime: async () => {
        throw new Error("exit 1");
      },
    },
    warn,
    now: () => time,
    retryMs: 0,
    diagnosticIntervalMs: 1_000,
  });

  const notice = [primeFailureNotice("failed")];
  expect(await f.request("s1", "build")).toEqual(notice);
  time = 1;
  expect(await f.request("s1", "build")).toEqual(notice);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]?.[0]).toContain("prime_failed");
  time = 1_002;
  await f.request("s1", "build");
  expect(warn).toHaveBeenCalledTimes(2);
  await cleanup();
});
