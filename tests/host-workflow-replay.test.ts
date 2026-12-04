import { Message } from "@opencode/ai/effect";
import { expect, mock, test } from "bun:test";
import { setupBeads } from "../src/host";
import type { SessionContext } from "@opencode/plugin/promise/session";
import { BEADS_COMPACTION_GUIDANCE } from "../src/guidance";
import {
  type ContextEvent,
  type StoredSessionMessage,
  storedUserMessage,
  createHost,
  sessionInfo,
} from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

const textPart = (text: string) => ({ type: "text" as const, text });

test("registered mixed workflow and legacy hooks expand replay once before location/eligibility returns", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  const update = c.commands().get("oc-beads:update")!;
  const stored: StoredSessionMessage[] = [];
  const projected: SessionContext["messages"] = [];
  const context = mock(async () => stored);
  Object.assign(f.ctx.session, { context });
  for (const [stem, text, delivery] of [
    ["show", "fixture-1", "queue"],
    ["update", "append note", "steer"],
    ["compact", "explain --auto", "queue"],
    ["sync", "explain only", "steer"],
  ] as const) {
    await c
      .commands()
      .get(`oc-beads:${stem}`)!
      .execute({ ...c.invocation, delivery, prompt: { ...c.invocation.prompt, text } });
    const sent = c.prompt.mock.calls.at(-1)![0];
    expect(sent.text).toBe(`/oc-beads:${stem} ${text}`);
    expect(sent.files).toBe(c.invocation.prompt.files);
    expect(sent.delivery).toBe(delivery);
    const workflow = (sent.metadata as { ocBeadsWorkflow: { version: number; instructions: string } }).ocBeadsWorkflow;
    const messageID = `workflow-${stem}`;
    stored.push(
      storedUserMessage(
        messageID,
        String(sent.text),
        stem === "sync" ? { ocBeadsSync: workflow } : { ocBeadsWorkflow: workflow },
      ),
    );
    projected.push(
      Message.make({
        id: messageID,
        role: "user",
        content: [textPart(String(sent.text)), textPart("native prepared attachment/skill + hook edit")],
      }),
    );
  }
  expect(c.prompt).toHaveBeenCalledTimes(4);
  const raw = JSON.stringify(projected);
  const storedRaw = JSON.stringify(stored);
  for (const kind of ["context", "compaction"] as const) {
    const event = {
      sessionID: "s1",
      agent: "build",
      system: [],
      messages: projected.map((message) => Message.make(message)),
    } as ContextEvent;
    await f.hooks.get(kind)!(event);
    const once = JSON.stringify(event.messages);
    expect(once).not.toContain("ocBeadsSync");
    expect(once).not.toContain("ocBeadsWorkflow");
    expect(once.match(/Invoked command: \/oc-beads:/g)).toHaveLength(4);
    expect(once).toContain("With sufficient inputs, perform the requested operation");
    await f.hooks.get(kind)!(event);
    expect(JSON.stringify(event.messages)).toBe(once);
    expect(event.messages![1]!.content).toContainEqual({ type: "text", text: "/oc-beads:update append note" });
  }
  expect(context).toHaveBeenCalledTimes(4);
  // A moved session is withheld before native snapshot lookup.
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/elsewhere") });
  const moved = {
    sessionID: "s1",
    agent: "build",
    system: [],
    messages: projected.map((message) => Message.make(message)),
  } as ContextEvent;
  await f.hooks.get("context")!(moved);
  expect(JSON.stringify(moved.messages)).not.toContain("Requested outcome:");
  expect(JSON.stringify(moved.system)).toContain("Saved Beads workflow instructions or diagnostics are unavailable");
  expect(context).toHaveBeenCalledTimes(4);
  expect(JSON.stringify(stored)).toBe(storedRaw);
  expect([...f.hooks.keys()].sort()).toEqual(["compaction", "context"]);
  // Summary recent-context uses stored visible text; no promise of verbatim snapshot retention.
  const recent = stored
    .filter((message) => message.type === "user")
    .map((message) => message.text)
    .join("\n");
  expect(recent).not.toContain("Requested outcome:");
  expect(BEADS_COMPACTION_GUIDANCE).toContain(
    "active /oc-beads workflow invocation's requested outcome, unresolved inputs or explicit modes, and applicable authority limits",
  );
  const calls = c.prompt.mock.calls.length;
  await cleanup();
  const unloaded = {
    sessionID: "s1",
    agent: "build",
    system: [],
    messages: projected.map((message) => Message.make(message)),
  } as ContextEvent;
  await f.hooks.get("context")!(unloaded);
  expect(JSON.stringify(unloaded.messages)).toBe(raw);
  await expect(update.execute(c.invocation)).rejects.toThrow("unloaded");
  expect(c.prompt).toHaveBeenCalledTimes(calls);
});

test("restores a saved workflow by ID from native context after the SDK projects a metadata-free user message", async () => {
  const f = createHost({ appVersion: "2.3.0" });
  const c = commandFixture(f);
  const order: string[] = [];
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  await c
    .commands()
    .get("oc-beads:show")!
    .execute({
      ...c.invocation,
      delivery: "queue",
      prompt: { ...c.invocation.prompt, text: "fixture-1 --json" },
    });
  const sent = c.prompt.mock.calls.at(-1)![0];
  const workflow = (sent.metadata as { ocBeadsWorkflow: { version: number; instructions: string } }).ocBeadsWorkflow;
  const messageID = "workflow-message-1";
  const get = mock(async () => {
    order.push("location");
    return { location: { directory: "/project" } };
  });
  const context = mock(async ({ sessionID }: { sessionID: string }) => {
    order.push("context");
    expect(sessionID).toBe(c.invocation.sessionID);
    return [
      {
        id: messageID,
        type: "user" as const,
        time: { created: 1 },
        text: String(sent.text),
        metadata: { ocBeadsWorkflow: workflow },
      },
    ];
  });
  Object.assign(f.ctx.session, { get, context });

  const projected = Message.make({ id: messageID, role: "user", content: String(sent.text) });
  expect(projected.role).toBe("user");
  expect(Object.hasOwn(projected, "metadata")).toBeFalse();
  const event: ContextEvent = {
    sessionID: c.invocation.sessionID,
    agent: "build",
    system: [],
    messages: [projected],
  };
  await f.hooks.get("context")!(event);

  expect(order).toEqual(["location", "context"]);
  expect(context).toHaveBeenCalledTimes(1);
  expect(event.messages?.[0]?.content[0]).toEqual(textPart(workflow.instructions));
  expect(event.messages?.[0]?.content[1]).toEqual(textPart(String(sent.text)));
  expect(c.prompt.mock.calls.at(-1)![0].delivery).toBe("queue");
  await cleanup();
});

test("reports unavailable snapshots after a rejected or incomplete native read without re-admission", async () => {
  for (const result of ["rejected", "missing"] as const) {
    const f = createHost();
    const c = commandFixture(f);
    const cleanup = await setupBeads(f.ctx, { warn: () => {} });
    await c.commands().get("oc-beads:show")!.execute(c.invocation);
    const message = Message.make({ id: `missing-${result}`, role: "user", content: "/oc-beads:show fixture-1" });
    const context = mock(async () => {
      if (result === "rejected") throw new Error("fixture native read rejected");
      return [];
    });
    Object.assign(f.ctx.session, { context });
    const before = JSON.stringify(message.content);
    const event: ContextEvent = { sessionID: "s1", agent: "build", system: [], messages: [message] };
    const promptCount = c.prompt.mock.calls.length;
    await f.hooks.get("context")!(event);
    expect(JSON.stringify(event.messages?.[0]?.content)).toBe(before);
    expect(JSON.stringify(event.system)).toContain("Saved Beads workflow instructions or diagnostics are unavailable");
    expect(context).toHaveBeenCalledTimes(1);
    expect(c.prompt).toHaveBeenCalledTimes(promptCount);
    await cleanup();
  }
});

test("overlapping snapshot reads share a lifecycle while actual invalidations reject late results", async () => {
  for (const seam of ["get", "context"] as const)
    for (const action of [
      "context",
      "compaction",
      "session.moved",
      "session.deleted",
      "session.forked",
      "unload",
    ] as const) {
      const f = createHost();
      commandFixture(f);
      const stored = storedUserMessage("overlap", "/oc-beads:show fixture", {
        ocBeadsWorkflow: { version: 1, instructions: "SAVED OVERLAP" },
      });
      Object.assign(f.ctx.session, { context: async () => [stored] });
      const cleanup = await setupBeads(f.ctx, {
        warn: () => {},
        runtime: {
          guard: async () => ({ kind: "ready", version: "1.3.4", workspace: { path: "/project/.beads" } }),
          prime: async () => "PRIME FIXTURE",
        },
      });
      const event = (): ContextEvent => ({
        sessionID: "s1",
        agent: "build",
        system: [],
        messages: [Message.make({ id: "overlap", role: "user", content: stored.text })],
      });
      await f.hooks.get("context")!(event());
      const readStarted = Promise.withResolvers<void>();
      const finishRead = Promise.withResolvers<void>();
      let firstRead = true;
      function delayFirstRead<Input, Result>(read: (input: Input) => Promise<Result>) {
        return (input: Input) => {
          if (!firstRead) return read(input);
          firstRead = false;
          readStarted.resolve();
          return finishRead.promise.then(() => read(input));
        };
      }
      const { get, context } = f.ctx.session;
      if (seam === "get") Object.assign(f.ctx.session, { get: delayFirstRead(get!) });
      else Object.assign(f.ctx.session, { context: delayFirstRead(context) });
      const firstKind = action === "context" ? "compaction" : "context";
      const first = event();
      const pending = f.hooks.get(firstKind)!(first);
      await readStarted.promise;
      if (action === "context" || action === "compaction") {
        const second = event();
        await f.hooks.get(action)!(second);
        expect(JSON.stringify(second.messages)).toContain("SAVED OVERLAP");
        expect(JSON.stringify(second.system)).toContain(action === "context" ? "<beads-context" : "<beads-compaction>");
      } else if (action === "unload") await cleanup();
      else {
        await f.events.emit({ type: action, data: { sessionID: "s1" } });
      }
      finishRead.resolve();
      await pending;
      const valid = action === "context" || action === "compaction";
      expect(JSON.stringify(first.messages).includes("SAVED OVERLAP")).toBe(valid);
      if (valid)
        expect(JSON.stringify(first.system)).toContain(
          firstKind === "context" ? "<beads-context" : "<beads-compaction>",
        );
      else if (action !== "unload")
        expect(JSON.stringify(first.system)).toContain(
          "Saved Beads workflow instructions or diagnostics are unavailable",
        );
      await cleanup();
    }
});

test("discards a late native snapshot after session generation changes", async () => {
  const f = createHost();
  commandFixture(f);
  const messageID = "moving-workflow";
  const stored = storedUserMessage(messageID, "/oc-beads:show fixture-1", {
    ocBeadsWorkflow: { version: 1, instructions: "STALE SNAPSHOT" },
  });
  const readStarted = Promise.withResolvers<void>();
  const snapshot = Promise.withResolvers<StoredSessionMessage[]>();
  const context = mock(() => {
    readStarted.resolve();
    return snapshot.promise;
  });
  Object.assign(f.ctx.session, { context });
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  const message = Message.make({ id: messageID, role: "user", content: stored.text });
  const before = JSON.stringify(message.content);
  const event: ContextEvent = { sessionID: "s1", agent: "build", system: [], messages: [message] };
  const pending = f.hooks.get("context")!(event);
  await readStarted.promise;
  await f.events.emit({ type: "session.moved", data: { sessionID: "s1" } });
  snapshot.resolve([stored]);
  await pending;
  expect(JSON.stringify(event.messages?.[0]?.content)).toBe(before);
  expect(JSON.stringify(event.system)).toContain("Saved Beads workflow instructions or diagnostics are unavailable");
  expect(JSON.stringify(event.messages)).not.toContain("STALE SNAPSHOT");
  expect(context).toHaveBeenCalledTimes(1);
  await cleanup();
});
