import { expect, mock, test } from "bun:test";
import { setImmediate } from "node:timers/promises";
import { setupBeads, type HostContext } from "../src/host";
import { createHost, sessionInfo, toolFixture } from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

test("stops the event stream on cleanup", async () => {
  const f = createHost();
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
  });
  await f.events.subscribed;
  await cleanup();
  expect(f.events.aborted()).toBeTrue();
});

test("awaits idempotent cleanup of every owned registration and aborts pending context", async () => {
  const f = createHost();
  const disposed: string[] = [];
  const completed: string[] = [];
  const registrations = ["agent", "hook:compaction", "hook:context", "skill", "tool", "tool-hook"];
  const finishDisposals = Promise.withResolvers<void>();
  const finishLastDisposal = Promise.withResolvers<void>();
  const own = (name: string) => ({
    dispose: async () => {
      disposed.push(name);
      await (name === "agent" ? finishLastDisposal.promise : finishDisposals.promise);
      completed.push(name);
    },
  });
  const originalAgent = f.ctx.agent.transform;
  const transform: HostContext["agent"]["transform"] = async (callback) => {
    await originalAgent(callback);
    return own("agent");
  };
  Object.assign(f.ctx.agent, { transform });
  const originalHook = f.ctx.session.hook;
  const hook: HostContext["session"]["hook"] = async (name, callback) => {
    await originalHook(name, callback);
    return own(`hook:${name}`);
  };
  Object.assign(f.ctx.session, { hook });
  Object.assign(f.ctx, {
    skill: {
      list: async () => ({ data: [] }),
      transform: async (callback: (editor: unknown) => void) => {
        callback({ list: () => [], add: () => {} });
        return own("skill");
      },
    },
    permission: { assert: async () => {} },
  });
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
  toolFixture(f);
  const registeredTools = f.ctx.tool!;
  f.ctx.tool = {
    transform: async (callback) => {
      await registeredTools.transform(callback);
      return own("tool");
    },
    hook: async (name, callback) => {
      await registeredTools.hook(name, callback);
      return own("tool-hook");
    },
  };
  const primeStarted = Promise.withResolvers<AbortSignal | undefined>();
  const primeResult = Promise.withResolvers<string>();
  const cleanup = await setupBeads(f.ctx, {
    continuityQualified: true,
    runtime: {
      guard: async () => ({ kind: "ready" }),
      prime: async (_cwd, abortSignal) => {
        primeStarted.resolve(abortSignal);
        return primeResult.promise;
      },
    },
  });
  const pending = f.request("s1", "build");
  const signal = await primeStarted.promise;
  let cleanupCompleted = false;
  const firstCleanup = cleanup();
  const completion = firstCleanup.then(() => {
    cleanupCompleted = true;
  });
  const secondCleanup = cleanup();
  expect(secondCleanup).toBe(firstCleanup);
  expect([...disposed].sort()).toEqual(registrations);
  finishDisposals.resolve();
  // Drain continuations from the five released disposers before checking cleanup.
  await setImmediate();
  expect(cleanupCompleted).toBe(false);
  finishLastDisposal.resolve();
  await Promise.all([completion, secondCleanup]);
  expect(signal?.aborted).toBe(true);
  expect(f.events.aborted()).toBe(true);
  expect(completed.sort()).toEqual(registrations);
  primeResult.resolve("LATE OLD LOCATION");
  expect(await pending).toEqual([]);
  await cleanup();
  expect(disposed).toHaveLength(6);
});

test("releases earlier owned registrations if a later setup seam fails", async () => {
  const f = createHost();
  const disposed = mock(async () => {});
  const originalAgent = f.ctx.agent.transform;
  const transform: HostContext["agent"]["transform"] = async (callback) => {
    await originalAgent(callback);
    return { dispose: disposed };
  };
  Object.assign(f.ctx.agent, { transform });
  Object.assign(f.ctx.session, {
    hook: async () => {
      throw new Error("host hook failed");
    },
  });
  await expect(setupBeads(f.ctx)).rejects.toThrow("host hook failed");
  expect(disposed).toHaveBeenCalledTimes(1);
});

test("missing packaged guidance is withheld with honest diagnostics", async () => {
  const transform = mock(async () => ({ dispose: async () => {} }));
  const warnings: string[] = [];
  const missing = createHost();
  Object.assign(missing.ctx, { skill: { list: async () => ({ data: [] }), transform } });
  const missingCleanup = await setupBeads(missing.ctx, {
    warn: (message) => warnings.push(message),
    workflowAssets: {
      readText: async () => {
        throw new Error("sensitive exception content");
      },
    },
  });
  expect(transform).not.toHaveBeenCalled();
  expect(warnings.some((warning) => warning.includes("skill-unreachable SKILL.md"))).toBe(true);
  expect(warnings.join("\n")).not.toContain("sensitive exception content");
  await missingCleanup();
});

test("cleanup attempts every owned disposer and reports a failed disposal", async () => {
  const f = createHost();
  const warn = mock((_message: string) => {});
  const disposed = mock(async () => {});
  const transform: HostContext["agent"]["transform"] = async () => ({
    dispose: async () => {
      throw new Error("dispose failed");
    },
  });
  Object.assign(f.ctx.agent, { transform });
  const originalHook = f.ctx.session.hook;
  const hook: HostContext["session"]["hook"] = async (name, callback) => {
    await originalHook(name, callback);
    return { dispose: disposed };
  };
  Object.assign(f.ctx.session, { hook });
  const cleanup = await setupBeads(f.ctx, { warn });
  await expect(cleanup()).rejects.toThrow("Beads cleanup failed");
  expect(disposed).toHaveBeenCalledTimes(2);
  expect(warn.mock.calls.flat().join("\n")).toContain("cleanup-failed");
  expect(f.events.aborted()).toBe(true);
});

test("a failed native command registration diagnoses failure and releases earlier owned registrations", async () => {
  const f = createHost();
  commandFixture(f);
  const disposed = mock(async () => {});
  const original = f.ctx.agent.transform;
  const transform: HostContext["agent"]["transform"] = async (callback) => {
    await original(callback);
    return { dispose: disposed };
  };
  Object.assign(f.ctx.agent, { transform });
  Object.assign(f.ctx.command!, {
    transform: async () => {
      throw new Error("native registration failed");
    },
  });
  const warnings: string[] = [];
  await expect(setupBeads(f.ctx, { warn: (message) => warnings.push(message) })).rejects.toThrow(
    "native registration failed",
  );
  expect(warnings.join("\n")).toContain("command-registration-failed");
  expect(disposed).toHaveBeenCalledTimes(1);
});
