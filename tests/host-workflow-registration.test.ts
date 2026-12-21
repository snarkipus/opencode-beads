import { Message } from "@opencode/ai/effect";
import { expect, mock, test } from "bun:test";
import { setupBeads } from "../src/host";
import type { CommandDefinition } from "@opencode/plugin/promise/command";
import { type ContextEvent, storedUserMessage, createHost } from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

test("only live bare package prime requests guarded refresh while preserving native prompt delivery", async () => {
  const f = createHost({ pluginOptions: { refreshAfterIdleMinutes: 0 } });
  const c = commandFixture(f);
  let time = 0;
  let output = "INITIAL PRIME";
  let held = false;
  const prime = mock(async () => output);
  const guard = mock(async () =>
    held ? { kind: "unsupported" as const, installed: "1.3.0" } : { kind: "ready" as const },
  );
  const cleanup = await setupBeads(f.ctx, { runtime: { guard, prime }, now: () => time });
  try {
    const command = c.commands().get("oc-beads:prime")!;
    expect((await f.request("s1", "build"))[0]).toContain("INITIAL PRIME");
    expect((await f.request("s2", "build"))[0]).toContain("INITIAL PRIME");
    output = "EXTERNAL MARKER";
    time = 31 * 60_000;
    for (const text of ["help", "refresh", "refresh now", c.invocation.prompt.text]) {
      await command.execute({ ...c.invocation, prompt: { ...c.invocation.prompt, text } });
      expect(c.prompt.mock.calls.at(-1)![0].text).toBe(`/oc-beads:prime ${text}`);
      expect((await f.request("s1", "build"))[0]).toContain("INITIAL PRIME");
    }

    const replay = storedUserMessage("saved-prime", "/oc-beads:prime", {
      ocBeadsWorkflow: { version: 1, instructions: "Historical prime guidance" },
    });
    Object.assign(f.ctx.session, { context: async () => [replay] });
    const event: ContextEvent = {
      sessionID: "s1",
      agent: "build",
      system: [],
      messages: [
        Message.make({ id: replay.id, role: "user", content: "/oc-beads:prime" }),
        Message.make({ id: "chat", role: "user", content: "/oc-beads:prime" }),
      ],
    };
    await f.hooks.get("context")!(event);
    expect(event.messages![0]!.content[0]).toEqual({ type: "text", text: "Historical prime guidance" });
    expect(event.messages![1]!.content[0]).toEqual({ type: "text", text: "/oc-beads:prime" });
    expect(event.system.at(-1)?.text).toContain("INITIAL PRIME");

    const override = { ...command, execute: mock(async () => {}) };
    const config = (editor: { add(definition: CommandDefinition): void }) => editor.add(override);
    const bare = { ...c.invocation, prompt: { ...c.invocation.prompt, text: "" } };
    c.callbacks.push(config);
    await c.commands().get(command.name)!.execute(bare);
    expect(override.execute).toHaveBeenCalledTimes(1);
    expect((await f.request("s1", "build"))[0]).toContain("INITIAL PRIME");
    c.callbacks.pop();

    await c.commands().get(command.name)!.execute(bare);
    expect(c.prompt).toHaveBeenCalledTimes(5);
    const sent = c.prompt.mock.calls.at(-1)![0];
    expect(sent.text).toBe("/oc-beads:prime");
    expect(sent.files).toBe(bare.prompt.files);
    expect(sent.agents).toBe(bare.prompt.agents);
    expect(sent.skills).toBe(bare.prompt.skills);
    expect(sent.delivery).toBe(bare.delivery);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(prime).toHaveBeenCalledTimes(2);
    expect((await f.request("s1", "build"))[0]).toContain("EXTERNAL MARKER");
    expect((await f.request("s2", "build"))[0]).toContain("INITIAL PRIME");
    expect(prime).toHaveBeenCalledTimes(3);
    expect(command.description).toContain("guarded refresh");
    expect(JSON.stringify(sent.metadata)).toContain("next eligible");

    held = true;
    await command.execute({ ...bare, prompt: { ...bare.prompt, text: " \t\n " } });
    expect(c.prompt.mock.calls.at(-1)![0].text).toBe("/oc-beads:prime\n \t\n ");
    expect(guard).toHaveBeenCalledTimes(3);
    const [notice] = await f.request("s1", "build");
    expect(notice).toContain("Tell the user to upgrade bd before relying on Beads");
    expect(notice).not.toContain("EXTERNAL MARKER");
    expect(guard).toHaveBeenCalledTimes(4);
    expect(prime).toHaveBeenCalledTimes(3);
    expect(c.prompt).toHaveBeenCalledTimes(6);
  } finally {
    await cleanup();
  }
});

test("registers all commands despite initial collisions; config wins on rebuild, removal restores and disposal preserves config", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const warns: string[] = [];
  const cleanup = await setupBeads(f.ctx, { warn: (message) => warns.push(message) });
  expect(c.transform).toHaveBeenCalledTimes(1);
  expect(c.commands().size).toBe(30);
  expect(warns.join("\n")).toContain("command-collision");
  expect(warns.join("\n")).toContain("native precedence");
  const packageCallback = c.callbacks[0]!;
  const ready = c.commands().get("oc-beads:ready")!;
  await ready.execute(c.invocation);
  const sent = c.prompt.mock.calls.at(-1)![0];
  expect(sent.text).toContain(c.invocation.prompt.text);
  expect(sent.files).toBe(c.invocation.prompt.files);
  expect(sent.agents).toBe(c.invocation.prompt.agents);
  expect(sent.skills).toBe(c.invocation.prompt.skills);
  expect(sent.delivery).toBe(c.invocation.delivery);
  const user = { name: ready.name, description: "USER CONFIG", execute: mock(async () => {}) };
  const config = (editor: { add(definition: CommandDefinition): void }) => editor.add(user);
  c.callbacks.push(config);
  expect(c.commands().get(ready.name)).toBe(user);
  await c.commands().get(ready.name)!.execute(c.invocation);
  expect(user.execute).toHaveBeenCalledTimes(1);
  c.callbacks.splice(c.callbacks.indexOf(config), 1);
  expect(c.commands().get(ready.name)).toBe(ready);
  c.callbacks.push(config);
  await cleanup();
  expect(c.callbacks).toEqual([config]);
  expect(c.commands().get(ready.name)).toBe(user);
  expect(c.commands().has("oc-beads:diagnostics")).toBe(false);
  const add = mock((_definition: CommandDefinition) => {});
  packageCallback({ add });
  expect(add).not.toHaveBeenCalled();
  await expect(ready.execute(c.invocation)).rejects.toThrow("unloaded");
  expect(f.events.aborted()).toBe(true);
});

test("diagnostics identifies its loaded package and expands the captured report through existing hooks", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const prime = mock(async () => "PRIME");
  const cleanup = await setupBeads(f.ctx, {
    warn: () => {},
    runtime: { guard: async () => ({ kind: "ready" }), prime },
  });
  try {
    await c.commands().get("oc-beads:diagnostics")!.execute(c.detailsInvocation);
    const sent = c.prompt.mock.calls.at(-1)![0];
    const metadata = sent.metadata as { ocBeadsWorkflow: { version: number; instructions: string } };
    const snapshot = metadata.ocBeadsWorkflow;
    const report = JSON.parse(snapshot.instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
    const manifest = await Bun.file(new URL("../package.json", import.meta.url)).json();
    expect(report.plugin).toEqual({ name: manifest.name, version: manifest.version });
    expect(report.host).toBe("2.3.0");
    expect(snapshot.instructions).toContain(`DATE: \`${report.capturedAt}\``);
    expect(snapshot.instructions).toContain(`VERSION: ${manifest.name} \`${manifest.version}\``);
    expect(snapshot.instructions).toContain("PATH: `not observed`");
    expect(prime).not.toHaveBeenCalled();
    const stored = storedUserMessage("diagnostics-message", String(sent.text), { ocBeadsWorkflow: snapshot });
    const request = Message.make({ id: stored.id, role: "user", content: String(sent.text) });
    const raw = JSON.stringify(stored);
    const context = mock(async () => [stored]);
    Object.assign(f.ctx.session, { context });
    for (const kind of ["context", "compaction"] as const) {
      const event: ContextEvent = { sessionID: "s1", agent: "build", system: [], messages: [Message.make(request)] };
      await f.hooks.get(kind)!(event);
      expect(event.messages![0]!.content[0]).toEqual({ type: "text", text: snapshot.instructions });
      expect(JSON.stringify(event.messages)).not.toContain("ocBeadsWorkflow");
      expect(JSON.stringify(event.messages).split(snapshot.instructions.split("\n")[0]!)).toHaveLength(2);
    }
    for (const kind of ["title", "generate"]) {
      const event: ContextEvent = { sessionID: "s1", agent: "build", system: [], messages: [Message.make(request)] };
      await f.hooks.get(kind)?.(event);
      expect(JSON.stringify(event.messages!.map((message) => message.content))).not.toContain(
        "Reproduce only the finished Markdown",
      );
    }
    expect(JSON.stringify(stored)).toBe(raw);
    expect(c.prompt).toHaveBeenCalledTimes(1);
  } finally {
    await cleanup();
  }
});

test("diagnostics overrides restore natively and user-owned old status survives package removal", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  expect(c.commands().size).toBe(30);
  expect(c.commands().has("oc-beads:status")).toBe(false);
  const diagnostics = c.commands().get("oc-beads:diagnostics")!;
  expect(diagnostics.description).toContain("strict-readonly store access");
  expect(diagnostics.description).toContain("configured database");
  expect(diagnostics.description).toContain("All selectors skip remote history fetches");
  const oldStatus = { name: "oc-beads:status", description: "USER OLD STATUS", execute: mock(async () => {}) };
  const override = { ...diagnostics, description: "USER DIAGNOSTICS", execute: mock(async () => {}) };
  const oldConfig = (editor: { add(definition: CommandDefinition): void }) => editor.add(oldStatus);
  const newConfig = (editor: { add(definition: CommandDefinition): void }) => editor.add(override);
  c.callbacks.push(oldConfig, newConfig);
  expect(c.commands().get(diagnostics.name)).toBe(override);
  await c.commands().get(diagnostics.name)!.execute(c.invocation);
  expect(override.execute).toHaveBeenCalledTimes(1);
  c.callbacks.splice(c.callbacks.indexOf(newConfig), 1);
  expect(c.commands().get(diagnostics.name)).toBe(diagnostics);
  expect(c.commands().get(oldStatus.name)).toBe(oldStatus);
  await c.commands().get(oldStatus.name)!.execute(c.invocation);
  expect(oldStatus.execute).toHaveBeenCalledTimes(1);
  await c.commands().get("oc-beads:stats")!.execute(c.invocation);
  const statsMetadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
  expect(statsMetadata.ocBeadsWorkflow.instructions).toContain(
    "issue-database overview using bd status (alias bd stats)",
  );
  expect(statsMetadata.ocBeadsWorkflow.instructions).toContain("Supporting guidance:");
  await cleanup();
  expect(c.commands().get(oldStatus.name)).toBe(oldStatus);
  expect(c.commands().has(diagnostics.name)).toBe(false);
});

test("registers after an initial lookup failure and reports observable mismatches, missing names and ownership blind spots", async () => {
  const f = createHost();
  const c = commandFixture(f);
  c.failLookup(true);
  const cleanup = await setupBeads(f.ctx, { warn: () => {}, runtime: { guard: async () => ({ kind: "ready" }) } });
  expect(c.transform).toHaveBeenCalledTimes(1);
  c.failLookup(false);
  const ready = c.commands().get("oc-beads:ready")!;
  const diagnostics = c.commands().get("oc-beads:diagnostics")!;
  const report = async () => {
    await diagnostics.execute(c.detailsInvocation);
    const metadata = c.prompt.mock.calls.at(-1)![0].metadata as { ocBeadsWorkflow: { instructions: string } };
    return JSON.parse(metadata.ocBeadsWorkflow.instructions.split("\nDetails: ")[1]!.split("\n")[0]!);
  };
  let observed = await report();
  expect(observed.commands.registration).toBe("registered");
  expect(observed.commands.lookup).toBe("available");
  expect(observed.commands.ownership).toContain("unavailable");
  expect(observed.commands.ownership).toContain("identical-description");
  expect(observed.commands.ownership).toContain("do not prove ownership");
  c.callbacks.push((editor) => editor.add({ ...ready, description: "USER DESCRIPTION" }));
  observed = await report();
  expect(observed.commands.mismatches).toContainEqual({
    name: ready.name,
    expectedDescription: ready.description,
    effectiveDescription: "USER DESCRIPTION",
  });
  expect(observed.commands.effective).toContainEqual({ name: ready.name, description: "USER DESCRIPTION" });
  c.callbacks.push((editor) => editor.add({ ...ready, execute: async () => {} }));
  expect((await report()).commands.mismatches).toEqual([]);
  c.omit("oc-beads:show");
  expect((await report()).commands.missing).toEqual(["oc-beads:show"]);
  c.failLookup(true);
  observed = await report();
  expect(observed.commands.lookup).toBe("failed");
  expect(observed.commands.effective).toBe("unknown: registry lookup failed");
  expect(observed.commands.mismatches).toBeUndefined();
  await cleanup();
});

test("skill checks each candidate without an initial list gate and restores a disappearing override", async () => {
  const f = createHost();
  type Skill = { id: string; name: string; path: string; content: string };
  const custom = { id: "oc-beads", name: "oc-beads", path: "/user/SKILL.md", content: "USER" };
  let before: Skill | undefined = custom;
  let after: Skill | undefined;
  const skills = new Map<string, Skill>();
  const callbacks: Array<(editor: unknown) => void> = [];
  const rebuild = () => {
    skills.clear();
    if (before) skills.set(before.id, before);
    const editor = { list: () => [...skills.values()], add: (skill: Skill) => skills.set(skill.id, skill) };
    for (const callback of callbacks) callback(editor);
    if (after) skills.set(after.id, after);
  };
  const list = mock(async () => {
    throw new Error("setup must not gate on list");
  });
  Object.assign(f.ctx, {
    skill: {
      list,
      transform: async (callback: (editor: unknown) => void) => {
        callbacks.push(callback);
        rebuild();
        return {
          dispose: async () => {
            callbacks.splice(callbacks.indexOf(callback), 1);
            rebuild();
          },
        };
      },
    },
  });
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  expect(list).not.toHaveBeenCalled();
  expect(callbacks).toHaveLength(1);
  expect(skills.get("oc-beads")).toBe(custom);
  before = undefined;
  rebuild();
  expect(skills.get("oc-beads")?.content).toContain("Beads work in OpenCode");
  after = custom;
  rebuild();
  expect(skills.get("oc-beads")).toBe(custom);
  after = undefined;
  rebuild();
  expect(skills.get("oc-beads")?.content).toContain("Beads work in OpenCode");
  const callback = callbacks[0]!;
  after = custom;
  await cleanup();
  expect(skills.get("oc-beads")).toBe(custom);
  const add = mock((_skill: Skill) => {});
  callback({ list: () => [], add });
  expect(add).not.toHaveBeenCalled();
});
