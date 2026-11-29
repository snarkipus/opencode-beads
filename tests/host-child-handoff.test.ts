import type { HostContext } from "../src/host";
import { expect, mock, test } from "bun:test";
import { setImmediate } from "node:timers/promises";
import { setupBeads } from "../src/host";
import { Error as ToolError } from "@opencode/plugin/promise/tool";
import { executorActor } from "../src/continuity";
import { BEADS_COMPACTION_GUIDANCE } from "../src/guidance";
import {
  type ContextEvent,
  type ToolAfterEvent,
  createHost,
  toolFixture,
  nonCodeMode,
  invocation,
  sessionInfo,
} from "./host-fixture";

test.each(["running", "failed", "cancelled", "NO_TEXT", "partial"] as const)(
  "preserves %s child outcome and adds only a next-request recovery cue",
  async (outcome) => {
    const f = createHost();
    const t = toolFixture(f);
    const prompt = mock(async () => ({}));
    const synthetic = mock(async () => ({}));
    Object.assign(f.ctx.session, {
      prompt,
      synthetic,
      get: async () => sessionInfo("/project", "human-default"),
    });
    const prime = mock(async () => "CURRENT");
    const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }), prime } });
    await f.request("parent", "build");
    await f.request("child", "beads-task-agent");
    const parent = invocation("parent", "build");
    const child = invocation("child", "beads-task-agent");
    const handoff = `Task fixture-1 only; actor ${executorActor(child)}; session child; tried A; failed validation; because B; reference task:fixture-1; candidate fixture-rev; blocker acceptance; next authorized action C; partial.`;
    const input = { agent: "beads-task-agent", description: "bounded fixture", prompt: handoff };
    const base = {
      tool: "subagent",
      codemode: false,
      sessionID: parent.sessionID,
      agent: parent.agent,
      messageID: parent.messageID,
      id: parent.id,
      input,
    };
    // Exercise the 2.3 launch handle and error boundary alongside earlier result
    // forms; execute.after has no status="cancelled".
    const event: ToolAfterEvent =
      outcome === "failed" || outcome === "cancelled"
        ? {
            ...base,
            status: "error",
            error: new ToolError({
              message:
                outcome === "failed"
                  ? "Subagent failed (sessionID: child): fixture failure"
                  : "Subagent cancelled (sessionID: child)",
            }),
          }
        : {
            ...base,
            status: "completed",
            result: {
              output: {
                sessionID: "child",
                status: outcome === "running" ? "running" : "completed",
                output:
                  outcome === "running"
                    ? "The subagent is working in the background (sessionID: child). You will receive a <subagent> message when it goes idle, and again after each later round of work."
                    : outcome === "NO_TEXT"
                      ? "Subagent completed without a text response."
                      : handoff,
              },
              content:
                outcome === "running"
                  ? '<subagent sessionID="child" state="running">Launched</subagent>'
                  : `<subagent sessionID="child" state="completed">\n${outcome === "NO_TEXT" ? "Subagent completed without a text response." : handoff}\n</subagent>`,
              metadata: { sessionID: "child", status: outcome === "running" ? "running" : "completed" },
            },
          };
    const before = JSON.stringify(event);
    await t.after(event);
    expect(JSON.stringify(event)).toBe(before);
    expect(event.input).toBe(input);
    expect(prime).toHaveBeenCalledTimes(2);
    expect(prompt).not.toHaveBeenCalled();
    expect(synthetic).not.toHaveBeenCalled();
    const recovered = await f.request("parent", "build");
    expect(prime).toHaveBeenCalledTimes(3);
    expect(recovered[1]).toContain("may only acknowledge launch or follow-up");
    expect(recovered[1]).toContain("actual reports or results");
    expect(recovered[1]).not.toContain("A child returned");
    // Child context is isolated; a parent-side result does not change its actor/cache.
    expect(await f.request("child", "beads-task-agent")).toHaveLength(1);
    expect(prime).toHaveBeenCalledTimes(3);
    await cleanup();
  },
);

test("a late child return and execution success after deliberate stop do not restart or imply a final checkpoint", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const prompt = mock(async () => ({}));
  const synthetic = mock(async () => ({}));
  Object.assign(f.ctx.session, { prompt, synthetic });
  const prime = mock(async () => "CURRENT");
  const cleanup = await setupBeads(f.ctx, { runtime: { guard: async () => ({ kind: "ready" }), prime } });
  await f.request("parent", "build");
  await f.events.emit({ type: "session.execution.interrupted", data: { sessionID: "parent", reason: "user" } });
  const context = invocation("parent", "build");
  const event: ToolAfterEvent = {
    tool: "subagent",
    ...nonCodeMode,
    sessionID: context.sessionID,
    agent: context.agent,
    messageID: context.messageID,
    id: context.id,
    input: { agent: "beads-task-agent", prompt: "exact fixture-1" },
    status: "completed",
    result: {
      output: { sessionID: "child", status: "completed", output: "late partial evidence" },
      metadata: { sessionID: "child", status: "completed" },
    },
  };
  const before = JSON.stringify(event);
  await t.after(event);
  await f.events.emit({ type: "session.execution.succeeded", data: { sessionID: "parent" } });
  expect(JSON.stringify(event)).toBe(before);
  expect(prime).toHaveBeenCalledTimes(1);
  expect(prompt).not.toHaveBeenCalled();
  expect(synthetic).not.toHaveBeenCalled();
  const summary: ContextEvent = { sessionID: "parent", agent: "build", system: [] };
  await f.hooks.get("compaction")!(summary);
  expect(summary.system[1]?.text).toContain("no final checkpoint");
  expect(prime).toHaveBeenCalledTimes(1);
  // Only a caller-initiated request asks for fresh recovery; the test does not run a model.
  expect((await f.request("parent", "build"))[1]).toContain("incomplete work");
  await cleanup();
  const calls = prime.mock.calls.length;
  await t.after(event);
  expect(await f.request("parent", "build")).toEqual([]);
  expect(prime).toHaveBeenCalledTimes(calls);
});

test("preserves parent/child checkpoint actors and partial handoff on fresh-session/fork recovery", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const permission = mock(async (_input: unknown) => {});
  Object.assign(f.ctx, {
    permission: { assert: permission },
    location: { directory: "/project", project: { directory: "/project" } },
  });
  Object.assign(f.ctx.session, {
    get: async () => sessionInfo("/project", "human-default"),
  });
  const child = invocation("child-full-session", "beads-task-agent");
  const parent = invocation("parent-full-session", "build");
  const notes = [`Earlier attempt failed; rationale retained.`];
  const handoff = `Scope fixture-1; executor ${executorActor(child)}; full session ${child.sessionID}; tried alternative; result partial; validation unit pass/live unexecuted; because source only; reference task:fixture-1; candidate fixture-rev; blocker live gate; next authorized action parent review.`;
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "1.3.1";
    if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
    if (args[0] === "update") notes.push(String(args[args.indexOf("--append-notes") + 1]));
    return JSON.stringify([
      {
        id: "fixture-1",
        created_by: "unknown",
        owner: "account-owner",
        assignee: executorActor(child),
        notes: notes.join("\n"),
      },
    ]);
  });
  const prime = mock(async () => "CURRENT");
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime },
    continuityQualified: true,
    continuity: { bd, realpath: async (value) => value },
  });
  await f.request(String(child.sessionID), String(child.agent));
  await f.request(String(parent.sessionID), String(parent.agent));
  const checkpoint = t.tools.find((tool) => tool.name === "note")!;
  await checkpoint.execute({ id: "fixture-1", text: handoff }, child);
  await checkpoint.execute({ id: "fixture-1", text: "Parent review only; no ownership transfer or closure." }, parent);
  const writes = bd.mock.calls.filter(([, args]) => args[0] === "update");
  expect(writes.map(([, args]) => args[args.indexOf("--actor") + 1])).toEqual([
    executorActor(child),
    executorActor(parent),
  ]);
  expect(writes[0]?.[1]).toContain(handoff);
  expect(permission.mock.calls.map(([input]) => (input as { agent: string }).agent)).toEqual([
    child.agent,
    parent.agent,
  ]);
  const compact = async (sessionID: string, agent: string) => {
    const event: ContextEvent = { sessionID, agent, system: [] };
    await f.hooks.get("compaction")!(event);
    return event.system;
  };
  expect((await compact(String(parent.sessionID), String(parent.agent)))[1]?.text).toContain("task:fixture-1");
  await f.events.emit({
    type: "session.forked",
    data: {
      sessionID: "fork",
      parentID: parent.sessionID,
      boundary: { type: "through", messageID: parent.messageID },
    },
  });
  await f.request("fork", "build");
  expect(await compact("fork", "build")).toHaveLength(1);
  expect((await compact(String(parent.sessionID), String(parent.agent)))[1]?.text).toContain("task:fixture-1");
  await cleanup();
  const fresh = createHost();
  const recoveredTools = toolFixture(fresh);
  Object.assign(fresh.ctx, { location: f.ctx.location, permission: f.ctx.permission });
  Object.assign(fresh.ctx.session, { get: f.ctx.session.get });
  const freshCleanup = await setupBeads(fresh.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime },
    continuityQualified: true,
    continuity: { bd, realpath: async (value) => value },
  });
  const recovery = await fresh.request("fresh", "build");
  expect(recovery[0]).toContain("retrieve the assigned task and relevant reusable knowledge");
  const result = await recoveredTools.tools
    .find((tool) => tool.name === "get")!
    .execute({ ids: ["fixture-1"] }, invocation("fresh", "build"));
  expect(JSON.stringify(result.output)).toContain(handoff);
  expect(JSON.stringify(result.output)).toContain("Earlier attempt failed");
  expect(JSON.stringify(result.output)).toContain('"created_by":"unknown"');
  expect(JSON.stringify(result.output)).toContain('"owner":"account-owner"');
  expect(JSON.stringify(result.output)).toContain(`"assignee":"${executorActor(child)}"`);
  expect(bd.mock.calls.filter(([, args]) => args[0] === "update")).toHaveLength(2);
  await freshCleanup();
});

test("a permission wait neither writes nor checkpoints during compaction; stop rejects a later approval", async () => {
  const f = createHost();
  const t = toolFixture(f);
  const permissionStarted = Promise.withResolvers<void>();
  const approval = Promise.withResolvers<void>();
  const permission = mock<NonNullable<HostContext["permission"]>["assert"]>(() => {
    permissionStarted.resolve();
    return approval.promise;
  });
  const get = mock(async () => sessionInfo("/project", "human-default"));
  const prompt = mock(async () => ({}));
  const synthetic = mock(async () => ({}));
  Object.assign(f.ctx, {
    permission: { assert: permission },
    location: { directory: "/project", project: { directory: "/project" } },
  });
  Object.assign(f.ctx.session, {
    prompt,
    synthetic,
    get,
  });
  const bd = mock(async (_cwd: string, args: readonly string[]) => {
    if (args[0] === "version") return "1.3.1";
    if (args[0] === "context") return '{"beads_dir":"/project/.beads"}';
    throw new Error(`Unexpected bd operation while permission is withheld: ${args[0]}`);
  });
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "CURRENT" },
    continuityQualified: true,
    continuity: { bd, realpath: async (value) => value },
  });
  await f.request("child", "beads-task-agent");
  const abort = new AbortController();
  const context = invocation("child", "beads-task-agent", abort.signal);
  const pending = t.tools
    .find((tool) => tool.name === "note")!
    .execute({ id: "fixture-1", text: "unsaved partial result" }, context);
  const outcome = pending.then(
    () => undefined,
    (error: unknown) => error,
  );
  await permissionStarted.promise;
  expect(permission).toHaveBeenCalledWith(
    expect.objectContaining({
      agent: context.agent,
      sessionID: context.sessionID,
      save: [],
      source: { type: "tool", messageID: context.messageID, id: context.id },
    }),
  );
  const count = bd.mock.calls.length;
  const summary: ContextEvent = { sessionID: "child", agent: "beads-task-agent", system: [] };
  await f.hooks.get("compaction")!(summary);
  expect(summary.system).toEqual([{ type: "text", text: BEADS_COMPACTION_GUIDANCE }]);
  expect(bd).toHaveBeenCalledTimes(count);
  expect(permission).toHaveBeenCalledTimes(1);
  abort.abort();
  expect(await outcome).toHaveProperty("name", "AbortError");
  const sessionReads = get.mock.calls.length;
  approval.resolve();
  // Let the in-memory approval continuation drain before checking for late work.
  await setImmediate();
  expect(get).toHaveBeenCalledTimes(sessionReads);
  expect(bd).toHaveBeenCalledTimes(count);
  expect(bd.mock.calls.every(([, args]) => ["version", "context"].includes(args[0] ?? ""))).toBe(true);
  expect(prompt).not.toHaveBeenCalled();
  expect(synthetic).not.toHaveBeenCalled();
  await cleanup();
});
