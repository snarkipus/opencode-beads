import { expect, mock, test } from "bun:test";
import { setupBeads } from "../src/host";
import { Error as ToolError } from "@opencode/plugin/promise/tool";
import { executorActor } from "../src/continuity";
import { PrimeProcessError } from "../src/prime";
import { type ContextEvent, createHost, toolFixture, nonCodeMode, invocation, sessionInfo } from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

test.each(["acknowledged", "uncertain", "landed-uncommitted"] as const)(
  "typed memory writes with %s status refresh cached sessions once and retain recovery evidence",
  async (outcome) => {
    const f = createHost();
    const disposed = mock(async () => {});
    const t = toolFixture(f, disposed);
    const acknowledged = mock(() => {});
    const permission = mock(async () => {});
    Object.assign(f.ctx, {
      location: { directory: "/project", project: { directory: "/project" } },
      permission: { assert: permission },
    });
    Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
    let output = "BEFORE";
    const prime = mock(async () => output);
    const bd = mock(async (_cwd: string, args: readonly string[]) => {
      if (args[0] === "version") return "1.3.1";
      if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
      if (outcome === "uncertain") throw new PrimeProcessError(1, "interrupted", "fixture");
      return JSON.stringify({
        key: "lesson",
        value: "validated finding",
        action: "remembered",
        committed: outcome === "acknowledged",
      });
    });
    const cleanup = await setupBeads(f.ctx, {
      runtime: { guard: async () => ({ kind: "ready" }), prime },
      continuityQualified: true,
      continuity: { bd, acknowledged, realpath: async (path) => path },
    });
    await f.request("s1", "build");
    await f.request("s2", "build");
    const context = invocation("s1", "worker");
    const tool = t.tools.find((tool) => tool.name === "remember")!;
    const result = await tool.execute({ key: "lesson", text: "validated finding" }, context);
    expect(result.output).toMatchObject({ status: outcome, actor: executorActor(context) });
    expect(permission).toHaveBeenCalledWith(
      expect.objectContaining({ agent: context.agent, sessionID: context.sessionID }),
    );
    for (const tool of ["beads_remember", "execute"])
      await t.after({ ...context, ...nonCodeMode, tool, input: {}, status: "completed", result });
    expect(acknowledged).toHaveBeenCalledTimes(1);
    expect(bd.mock.calls.filter(([, args]) => args[0] === "remember")).toHaveLength(1);
    expect(prime).toHaveBeenCalledTimes(2);
    output = "AFTER";
    expect((await f.request("s2", "build"))[0]).toContain("AFTER");
    expect((await f.request("s1", "build"))[0]).toContain("AFTER");
    expect((await f.request("s2", "build"))[0]).toContain("AFTER");
    expect(prime).toHaveBeenCalledTimes(4);
    const count = bd.mock.calls.length;
    const event: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
    await f.hooks.get("compaction")!(event);
    if (outcome !== "uncertain") expect(event.system[1]?.text).toContain("memory:lesson");
    if (outcome !== "acknowledged") {
      expect(event.system[1]?.text).toContain(`actor=${executorActor(context)}: ${outcome}`);
      expect(event.system[1]?.text).toContain("Inspect durable state before another write");
    }
    expect(bd).toHaveBeenCalledTimes(count);
    expect(prime).toHaveBeenCalledTimes(4);
    await cleanup();
    expect(disposed).toHaveBeenCalledTimes(2);
  },
);

test("retains unresolved write identities across partial reads, interruption and recovery", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const c = commandFixture(f);
  const streams = new PrimeProcessError(1, "fixture stderr", "bd fixture", "fixture stdout");
  let location: string | undefined = "/project";
  const stopped = new AbortController();
  const writer = invocation("s1", "build", stopped.signal);
  const otherWriter = invocation("s1", "worker");
  const writeStarted = Promise.withResolvers<void>();
  const finishWrite = Promise.withResolvers<string>();
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "1.3.1";
    if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
    if (args[0] === "hooks") return '{"hooks":[]}';
    if (args[0] === "comments" && args.at(-1) === "private interrupted comment") {
      writeStarted.resolve();
      return finishWrite.promise;
    }
    if (args[0] === "update" && args[3] === "fixture uncertain note") throw streams;
    if (args[0] === "update") return JSON.stringify([{ id: args[1], notes: args[3] }]);
    if (args[0] === "remember")
      return JSON.stringify({
        key: "lesson-uncommitted",
        value: "finding",
        action: "remembered",
        committed: false,
        commit_error: "fixture commit failed",
      });
    if (args[0] === "search")
      return JSON.stringify(
        ["read-1", "read-2"].map((id) => ({ id, title: id, status: "open", priority: 2, issue_type: "task" })),
      );
    if (args[0] === "show" && args[1]?.startsWith("task-")) return JSON.stringify([{ id: args[1] }]);
    if (args[0] === "show" && args[1] === "read-1") return '[{"id":"read-1","title":"fixture read title"}]';
    throw streams;
  });
  Object.assign(f.ctx, {
    location: { directory: "/project", project: { directory: "/project" } },
    permission: { assert: async () => {} },
  });
  Object.assign(f.ctx.session, {
    get: async () => {
      if (location === undefined) throw new Error("fixture lookup unavailable");
      return sessionInfo(location);
    },
  });
  const cleanup = await setupBeads(f.ctx, {
    bd,
    continuityQualified: true,
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
    continuity: { bd, realpath: async (p) => p },
  });
  try {
    await f.request("s1", "build");
    const interrupted = t.tools
      .find((tool) => tool.name === "comment")!
      .execute({ id: "task-first", text: "private interrupted comment" }, writer);
    await writeStarted.promise;
    stopped.abort(new Error("fixture write interrupted"));
    finishWrite.reject(stopped.signal.reason);
    await expect(interrupted).rejects.toThrow("fixture write interrupted");
    const release = t.tools.find((tool) => tool.name === "release")!;
    expect((await release.execute({ id: "task-release" }, otherWriter)).output).toMatchObject({
      status: "uncertain",
      target: "task-release",
      actor: executorActor(otherWriter),
    });
    const remembered = await t.tools
      .find((tool) => tool.name === "remember")!
      .execute({ key: "lesson-uncommitted", text: "finding" }, otherWriter);
    expect(remembered.output).toMatchObject({
      status: "landed-uncommitted",
      data: { key: "lesson-uncommitted", value: "finding", commit_error: "fixture commit failed" },
    });
    const read = invocation("s1", "build");
    const createInput = {
      title: "fixture issue title",
      description: "fixture issue description",
      type: "task",
      priority: 2,
    };
    const created = await t.tools.find((tool) => tool.name === "create")!.execute(createInput, otherWriter);
    expect(created.output).toMatchObject({ status: "uncertain", target: createInput });
    expect(created.content).toContain("fixture stderr: fixture stdout");
    const diagnostics = c.commands().get("oc-beads:diagnostics")!;
    const report = async () => {
      await diagnostics.execute(c.detailsInvocation);
      return JSON.stringify(c.prompt.mock.calls.at(-1)![0].metadata);
    };
    const compaction = async () => {
      const summary: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
      const beforeCompaction = bd.mock.calls.length;
      await f.hooks.get("compaction")!(summary);
      expect(bd).toHaveBeenCalledTimes(beforeCompaction);
      return summary.system.map((part) => part.text).join("\n");
    };
    const excluded =
      /fixture (issue title|issue description|stderr|stdout|write interrupted|commit failed|search text|read title)|private interrupted comment|x{128}/;
    const longID = "x".repeat(129);
    const cliDetail = expect.stringContaining("fixture stderr: fixture stdout");
    for (const [operation, input, outcome, reminder] of [
      [
        "find",
        { view: "search", text: "fixture search text", limit: 1 },
        { status: "acknowledged", complete: false },
        "find: acknowledged (incomplete)",
      ],
      [
        "get",
        { ids: ["read-1", "unavailable-task", longID] },
        {
          status: "acknowledged",
          complete: false,
          issues: { "read-1": { id: "read-1", title: "fixture read title" } },
          failed: [
            { id: "unavailable-task", detail: cliDetail },
            { id: longID, detail: cliDetail },
          ],
        },
        "get: acknowledged (incomplete) [unavailable-task]",
      ],
      [
        "get",
        { ids: ["unavailable-task", longID] },
        { status: "failed", detail: cliDetail },
        "get: failed [unavailable-task]",
      ],
    ] as const) {
      const result = await t.tools.find((tool) => tool.name === operation)!.execute(input, read);
      expect(result.output).toMatchObject(outcome);
      if (operation === "get") expect(result.content).toContain(longID);
      for (const replay of [await compaction(), await report(), (await f.request("s1", "build")).join("\n")]) {
        expect(replay).not.toMatch(excluded);
        expect(replay).toContain(reminder);
        expect(replay).toContain("Inspect current task state");
      }
    }
    await t.tools
      .find((tool) => tool.name === "addDependency")!
      .execute({ id: "task-first", dependsOn: "task-second", type: "blocks" }, otherWriter);
    // A later acknowledged note does not resolve an interrupted comment on the same issue.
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
      `comment task-first actor=${executorActor(writer)}: uncertain. Check the issue's comments`,
      `release task-release actor=${executorActor(otherWriter)}: uncertain. Check the issue's current status and assignee`,
      `remember lesson-uncommitted actor=${executorActor(otherWriter)}: landed-uncommitted`,
      `create actor=${executorActor(otherWriter)}: uncertain`,
      `addDependency task-first task-second actor=${executorActor(otherWriter)}: uncertain. Check the requested directed blocks edge`,
    ];
    const recovery = (await f.request("s1", "build")).join("\n");
    const later = (await f.request("s1", "build")).join("\n");
    for (const detail of expected) {
      expect(gap).toContain(detail);
      expect(recovery).toContain(detail);
      expect(later).toContain(detail);
    }
    expect([gap, recovery, later, await report()].join("\n")).not.toMatch(excluded);
    expect(gap).toContain("before another write");
    expect(gap).toContain("Search for the issue");
    expect(gap).toContain("no final checkpoint is guaranteed");
    expect(bd.mock.calls.filter(([, args]) => args[0] === "comments")).toHaveLength(1);
    expect(bd.mock.calls.filter(([, args]) => args[0] === "unclaim")).toHaveLength(1);
    expect(bd.mock.calls.filter(([, args]) => args[0] === "update")).toHaveLength(1);
    expect(bd.mock.calls.filter(([, args]) => args[0] === "remember")).toHaveLength(1);
    expect((await f.request("other-session", "build")).join("\n")).not.toContain("task-first");
    const request = async () => (await f.request("s1", "build")).join("\n");
    const recoveryChecks = [];
    for (const [channel, capture] of Object.entries({ request, compaction, diagnostics: report })) {
      const id = `task-${channel}`;
      await request();
      const write = await t.tools
        .find((tool) => tool.name === "note")!
        .execute({ id, text: "fixture uncertain note" }, read);
      expect(write.output).toMatchObject({ status: "uncertain" });
      location = undefined;
      const withheld = await capture();
      expect(withheld).not.toContain(id);
      expect(withheld).not.toContain("PRIME");
      location = "/project";
      recoveryChecks.push({ channel, recovered: (await capture()).includes(id) });
    }
    expect(recoveryChecks).toEqual([
      { channel: "request", recovered: true },
      { channel: "compaction", recovered: true },
      { channel: "diagnostics", recovered: true },
    ]);
    location = "/fixture-moved";
    expect(await report()).not.toContain("lesson-uncommitted");
    location = "/project";
    expect(await request()).not.toContain("lesson-uncommitted");
    await t.tools
      .find((tool) => tool.name === "note")!
      .execute({ id: "task-deleted", text: "fixture uncertain note" }, read);
    expect(await report()).toContain("task-deleted");
    await f.events.emit({ type: "session.deleted", data: { sessionID: "s1" } });
    for (const replay of [await request(), await compaction(), await report()])
      expect(replay).not.toContain("task-deleted");
  } finally {
    await cleanup();
  }
});

test("routine and uncertain issue outcomes preserve cached prime and retain distinct recovery evidence", async () => {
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
      bd: async (_cwd, args) => {
        if (args[0] === "version") return "1.3.1";
        if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
        if (args[0] === "show") return JSON.stringify([{ id: args[1] }]);
        if (args[0] === "comments")
          return JSON.stringify({ id: "comment-fixture-id", issue_id: args[2], author: args[4], text: args.at(-1) });
        if (args[0] === "unclaim") return '[{"id":"task-3","status":"open"}]';
        if (args[1] === "task-4") throw new PrimeProcessError(1, "interrupted", "fixture");
        return '[{"id":"task-1","notes":"evidence"}]';
      },
    },
  });
  await f.request("s1", "build");
  await f.request("s2", "build");
  await t.after({
    ...invocation("s1", "build"),
    ...nonCodeMode,
    tool: "shell",
    input: {},
    status: "error",
    error: new ToolError({ message: "test failed" }),
  });
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  const context = invocation("s1", "build");
  await t.tools.find((tool) => tool.name === "note")!.execute({ id: "task-1", text: "evidence" }, context);
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  await t.tools.find((tool) => tool.name === "comment")!.execute({ id: "task-2", text: "discussion" }, context);
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  await t.tools.find((tool) => tool.name === "release")!.execute({ id: "task-3" }, context);
  expect(await f.request("s1", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  const uncertain = await t.tools
    .find((tool) => tool.name === "note")!
    .execute({ id: "task-4", text: "partial" }, context);
  expect(uncertain.output).toMatchObject({ status: "uncertain", actor: executorActor(context) });
  expect((await f.request("s1", "build"))[1]).toContain(`note task-4 actor=${executorActor(context)}: uncertain`);
  expect(await f.request("s2", "build")).toHaveLength(1);
  expect(prime).toHaveBeenCalledTimes(2);
  const event: ContextEvent = { sessionID: "s1", agent: "build", system: [] };
  await f.hooks.get("compaction")!(event);
  expect(event.system[1]?.text).toContain("task:task-1");
  expect(event.system[1]?.text).toContain("task:task-2");
  expect(event.system[1]?.text).toContain("task:task-3");
  expect(event.system[1]?.text).not.toContain("comment-fixture-id");
  expect(event.system[1]?.text).not.toContain("memory:task-1");
  await cleanup();
});
