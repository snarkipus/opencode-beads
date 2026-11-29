import { expect, mock, test } from "bun:test";
import { setupBeads } from "../src/host";
import type { ContinuityHost } from "../src/continuity";
import { Error as ToolError, type Info, type ToolContext } from "@opencode/plugin/promise/tool";
import { executorActor } from "../src/continuity";
import { type ContextEvent, createHost, toolFixture, nonCodeMode, invocation, sessionInfo } from "./host-fixture";

test("normal adapter writes invalidate location caches once and compaction only carries acknowledged references/gaps", async () => {
  const f = createHost();
  const tools: Info[] = [];
  let after: (event: any) => unknown = () => {};
  const disposed = mock(async () => {});
  Object.assign(f.ctx, {
    tool: {
      hook: async (_name: string, callback: typeof after) => {
        after = callback;
        return { dispose: disposed };
      },
    },
  });
  const host = {
    location: { directory: "/project", project: { directory: "/project" } },
    permission: { assert: mock(async () => {}) },
    session: { get: async () => sessionInfo("/project") },
    tool: {
      transform: async (callback: (editor: { namespace(input: unknown): void; add(tool: Info): void }) => void) => {
        callback({ namespace: () => {}, add: (tool) => tools.push(tool) });
        return { dispose: disposed };
      },
    },
  } as unknown as ContinuityHost & { tool: { transform: any } };
  let output = "BEFORE";
  const prime = mock(async () => output);
  const acknowledged = mock(() => {});
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "1.3.1";
    if (args[0] === "context")
      return '{"beads_dir":"/project/.beads","backend":"dolt","dolt_mode":"embedded","database":"beads"}';
    return '{"key":"lesson","value":"validated finding","action":"remembered","committed":false,"commit_error":"not committed"}';
  });
  Object.assign(f.ctx, {
    location: host.location,
    permission: host.permission,
    tool: { ...f.ctx.tool, ...host.tool },
  });
  Object.assign(f.ctx.session, host.session);
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime },
    continuityQualified: true,
    continuity: {
      bd,
      acknowledged,
      realpath: async (path) => path,
    },
  });
  await f.request("s1", "build");
  await f.request("s2", "build");
  const tool = tools.find((tool) => tool.name === "remember")!;
  const context = {
    sessionID: "s1",
    agent: "worker",
    messageID: "m1",
    id: "c1",
    signal: new AbortController().signal,
    progress: async () => {},
  } as unknown as ToolContext;
  const result = await tool.execute({ key: "lesson", text: "validated finding" }, context);
  await after({ ...context, tool: "beads_remember", status: "completed", result });
  await after({ ...context, tool: "execute", status: "completed", result });
  expect(acknowledged).toHaveBeenCalledTimes(1);
  expect(bd.mock.calls.filter(([, args]) => args[0] === "remember")).toHaveLength(1);
  output = "AFTER";
  expect((await f.request("s2", "build"))[0]).toContain("AFTER");
  const count = bd.mock.calls.length;
  const event: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
  await f.hooks.get("compaction")!(event);
  expect(event.system[1]?.text).toContain("memory:lesson");
  expect(event.system[1]?.text).toContain("landed-uncommitted");
  expect(bd).toHaveBeenCalledTimes(count);
  await cleanup();
  expect(disposed).toHaveBeenCalledTimes(2);
});

test("retains unresolved write identities across partial reads, interruption and recovery", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const stopped = new AbortController();
  const writer = invocation("s1", "build", stopped.signal);
  const otherWriter = invocation("s1", "worker");
  const writeStarted = Promise.withResolvers<void>();
  const finishWrite = Promise.withResolvers<string>();
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "1.3.1";
    if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
    if (args[0] === "update" && args[3] === "started note") {
      writeStarted.resolve();
      return finishWrite.promise;
    }
    if (args[0] === "update") return JSON.stringify([{ id: args[1], notes: args[3] }]);
    if (args[0] === "remember")
      return JSON.stringify({
        key: "lesson-uncommitted",
        value: "finding",
        action: "remembered",
        committed: false,
        commit_error: "fixture commit failed",
      });
    if (args[0] === "list")
      return JSON.stringify(
        ["read-1", "read-2"].map((id) => ({ id, title: id, status: "open", priority: 2, issue_type: "task" })),
      );
    throw new Error("fixture read failed");
  });
  Object.assign(f.ctx, {
    location: { directory: "/project", project: { directory: "/project" } },
    permission: { assert: async () => {} },
  });
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
  const cleanup = await setupBeads(f.ctx, {
    continuityQualified: true,
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
    continuity: { bd, realpath: async (p) => p },
  });
  try {
    await f.request("s1", "build");
    const interrupted = t.tools
      .find((tool) => tool.name === "note")!
      .execute({ id: "task-first", text: "started note" }, writer);
    await writeStarted.promise;
    stopped.abort(new Error("fixture write interrupted"));
    finishWrite.reject(stopped.signal.reason);
    await expect(interrupted).rejects.toThrow("fixture write interrupted");
    expect(
      (
        await t.tools
          .find((tool) => tool.name === "remember")!
          .execute({ key: "lesson-uncommitted", text: "finding" }, otherWriter)
      ).output.status,
    ).toBe("landed-uncommitted");
    const read = invocation("s1", "build");
    expect(
      (await t.tools.find((tool) => tool.name === "find")!.execute({ view: "list", limit: 1 }, read)).output,
    ).toMatchObject({ status: "acknowledged", complete: false });
    expect(
      (await t.tools.find((tool) => tool.name === "get")!.execute({ ids: ["unavailable-task"] }, read)).output.status,
    ).toBe("failed");
    // Even a later acknowledged write to the same target does not resolve the earlier append.
    expect(
      (await t.tools.find((tool) => tool.name === "note")!.execute({ id: "task-first", text: "later note" }, read))
        .output.status,
    ).toBe("acknowledged");
    await f.events.emit({ type: "session.execution.interrupted", data: { sessionID: "s1" } });
    const summary: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
    const beforeCompaction = bd.mock.calls.length;
    await f.hooks.get("compaction")!(summary);
    expect(bd).toHaveBeenCalledTimes(beforeCompaction);
    const gap = JSON.parse(summary.system[1]!.text.replace(/^<beads-references>|<\/beads-references>$/g, "")).gap;
    const expected = [
      `note "task-first" actor=${executorActor(writer)}: uncertain; fixture write interrupted`,
      `remember "lesson-uncommitted" actor=${executorActor(otherWriter)}: landed-uncommitted`,
    ];
    const recovery = (await f.request("s1", "build")).join("\n");
    const later = (await f.request("s1", "build")).join("\n");
    for (const detail of expected) {
      expect(gap).toContain(detail);
      expect(recovery).toContain(detail);
      expect(later).toContain(detail);
    }
    expect(gap).toContain("no final checkpoint is guaranteed");
    expect(bd.mock.calls.filter(([, args]) => args[0] === "update")).toHaveLength(2);
    expect(bd.mock.calls.filter(([, args]) => args[0] === "remember")).toHaveLength(1);
    expect((await f.request("other-session", "build")).join("\n")).not.toContain("task-first");
    await f.events.emit({ type: "session.moved", data: { sessionID: "s1" } });
    expect((await f.request("s1", "build")).join("\n")).not.toContain("lesson-uncommitted");
  } finally {
    await cleanup();
  }
});

test("acknowledged task writes retain task references without a redundant cue; unrelated errors do not refresh prime", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const prime = mock(async () => "PRIME");
  Object.assign(f.ctx, {
    location: { directory: "/project", project: { directory: "/project" } },
    permission: { assert: async () => {} },
  });
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
  const cleanup = await setupBeads(f.ctx, {
    continuityQualified: true,
    runtime: { guard: async () => ({ kind: "ready" }), prime },
    continuity: {
      realpath: async (p) => p,
      bd: async (_cwd, args) =>
        args[0] === "version"
          ? "1.3.1"
          : args[0] === "context"
            ? '{"beads_dir":"/project/.beads"}'
            : '[{"id":"task-1","notes":"evidence"}]',
    },
  });
  await f.request("s1", "build");
  await t.after({
    ...invocation("s1", "build"),
    ...nonCodeMode,
    tool: "shell",
    input: {},
    status: "error",
    error: new ToolError({ message: "test failed" }),
  });
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(1);
  await t.tools
    .find((tool) => tool.name === "note")!
    .execute({ id: "task-1", text: "evidence" }, invocation("s1", "build"));
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  const event: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
  await f.hooks.get("compaction")!(event);
  expect(event.system[1]?.text).toContain("task:task-1");
  expect(event.system[1]?.text).not.toContain("memory:task-1");
  await cleanup();
});
