import { Effect } from "effect";
import { fromRequest as serializeChatRequest } from "@opencode/ai/protocols/openai-chat";
import { createHash } from "node:crypto";
import { make } from "@opencode/ai";
import { Message } from "@opencode/ai/effect";
import { configure } from "@opencode/ai/providers/openai";
import baseline from "./fixtures/non-sync-command-baseline.json";
import { expect, mock, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setupBeads } from "../src/host";
import type { SessionContext } from "@opencode/plugin/promise/session";
import {
  type ContextEvent,
  type StoredSessionMessage,
  type StoredUserMessage,
  storedUserMessage,
  createHost,
} from "./host-fixture";
import { commandFixture } from "./host-command-fixture";

const textPart = (text: string) => ({ type: "text" as const, text });

test("actual Responses serialization retains mixed workflow and legacy instructions once on native replay", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const { createBeadsCommands } = await import("../src/workflows");
  const commands = createBeadsCommands(
    { prompt: c.prompt as unknown as Parameters<typeof createBeadsCommands>[0]["prompt"] },
    async () => "DIAGNOSTICS",
    "/fixture/package/assets/oc-beads/SKILL.md",
  );
  const cleanup = await setupBeads(f.ctx, { warn: () => {} });
  const captures: unknown[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      captures.push(await request.json());
      const response = {
        id: "resp_fixture",
        object: "response",
        created_at: 0,
        model: "fixture",
        status: "completed",
        output: [],
        usage: { input_tokens: 1, output_tokens: 0, total_tokens: 1 },
      };
      return new Response(`data: ${JSON.stringify({ type: "response.completed", response })}\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    },
  });
  const client = make();
  const model = configure({ apiKey: "disposable-fixture", baseURL: `${server.url.origin}/v1` }).responses("fixture");
  const serialize = async (messages: SessionContext["messages"]) => {
    await client.generate({ model, messages });
    return JSON.stringify(captures.at(-1));
  };
  try {
    const stored: StoredSessionMessage[] = [];
    const projected: SessionContext["messages"] = [];
    const expected: SessionContext["messages"] = [];
    Object.assign(f.ctx.session, { context: mock(async () => stored) });
    const stems = ["show", "update", "compact", "sync", "diagnostics"];
    for (const [index, stem] of stems.entries()) {
      const details =
        index === stems.length - 1 ? "current turn exact details" : `fixture-1 ${stem} literal --apply --auto`;
      await commands
        .find((c) => c.name === `oc-beads:${stem}`)!
        .execute({ ...c.invocation, prompt: { ...c.invocation.prompt, text: details } });
      const sent = c.prompt.mock.calls.at(-1)![0] as Record<string, unknown>;
      const snapshot = (sent.metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow;
      if (stem === "sync") {
        // Canonicalize only the fixed resource path for the historical POSIX digest.
        const instructions = snapshot.instructions.replace(
          JSON.stringify(path.resolve("/fixture/package/assets/oc-beads/resources/CLI_REFERENCE.md")),
          JSON.stringify("/fixture/package/assets/oc-beads/resources/CLI_REFERENCE.md"),
        );
        expect(createHash("sha256").update(instructions).digest("hex")).toBe(baseline.syncInstructionsSha256);
      }
      const messageID = `response-workflow-${stem}`;
      const content = [String(sent.text), "native file/skill preparation + prompt hook edits"];
      // Legacy retained history uses its stored snapshot, never a current-definition lookup.
      const metadata: StoredUserMessage["metadata"] =
        stem === "sync" ? { ocBeadsSync: snapshot, foreign: true } : { ocBeadsWorkflow: snapshot, foreign: true };
      stored.push(storedUserMessage(messageID, String(sent.text), metadata));
      projected.push(Message.make({ id: messageID, role: "user", content: content.map((text) => textPart(text)) }));
      expected.push(
        Message.make({
          id: messageID,
          role: "user",
          content: [snapshot.instructions, ...content].map((text) => textPart(text)),
        }),
      );
      if (index === 0) {
        const assistant = Message.make({ role: "assistant", content: textPart("interleaved assistant") });
        projected.push(assistant);
        expected.push(assistant);
      }
    }
    const storage = JSON.stringify(stored);
    const projectedStorage = JSON.stringify(projected);
    let candidate: string | undefined;
    for (const kind of ["context", "compaction"] as const) {
      const event = {
        sessionID: "s1",
        agent: "build",
        system: [],
        messages: projected.map((message) => Message.make(message)),
      } as ContextEvent;
      await f.hooks.get(kind)!(event);
      const serialized = await serialize(event.messages!);
      candidate ??= serialized;
      expect(serialized).toBe(candidate);
      expect(serialized).toBe(await serialize(expected));
      expect(serialized).not.toMatch(/ocBeadsWorkflow|ocBeadsSync/);
      for (const stem of stems)
        expect(
          serialized.match(
            new RegExp(
              stem === "diagnostics" ? "Reproduce only the finished Markdown" : `Invoked command: /oc-beads:${stem}`,
              "g",
            ),
          ),
        ).toHaveLength(1);
      expect(serialized).toContain("current turn exact details");
      const once = JSON.stringify(event.messages);
      await f.hooks.get(kind)!(event);
      expect(JSON.stringify(event.messages)).toBe(once);
      expect(await serialize(event.messages!)).toBe(candidate);
      const replay = { ...event, messages: projected.map((message) => Message.make(message)) };
      await f.hooks.get(kind)!(replay);
      expect(await serialize(replay.messages!)).toBe(candidate);
    }
    expect(JSON.stringify(stored)).toBe(storage);
    expect(JSON.stringify(projected)).toBe(projectedStorage);
    const auxiliary = await serialize(projected);
    expect(auxiliary).not.toContain("Invoked command:");
    expect(auxiliary).not.toContain("Reproduce only the finished Markdown");
    expect(auxiliary).not.toMatch(/ocBeadsWorkflow|ocBeadsSync/);
    expect([...f.hooks.keys()].sort()).toEqual(["compaction", "context"]);
    expect(c.prompt).toHaveBeenCalledTimes(stems.length);
    if (process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR)
      await writeFile(
        path.join(process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR, "provider-fixture.json"),
        JSON.stringify(
          {
            kind: "local Responses serialization only; no inference",
            invocations: stems,
            candidate: JSON.parse(candidate!),
            auxiliary: JSON.parse(auxiliary),
            stablePrimaryCompactionReplay: true,
          },
          null,
          2,
        ),
      );
  } finally {
    await client.dispose();
    server.stop(true);
    await cleanup();
  }
});

test("actual Chat serializer keeps a registered diagnostic report separated from its invocation", async () => {
  const f = createHost();
  const c = commandFixture(f);
  const cleanup = await setupBeads(f.ctx, {
    bd: async () => '{"hooks":[]}',
    now: () => 2000,
    warn: () => {},
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
  });
  try {
    await c
      .commands()
      .get("oc-beads:diagnostics")!
      .execute({ ...c.invocation, prompt: { ...c.invocation.prompt, text: "" } });
    const sent = c.prompt.mock.calls.at(-1)![0];
    const snapshot = (sent.metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow;
    const stored = storedUserMessage(
      "serialized-diagnostic",
      String(sent.text),
      sent.metadata as StoredUserMessage["metadata"],
    );
    Object.assign(f.ctx.session, { context: async () => [stored] });
    const event: ContextEvent = {
      sessionID: "s1",
      agent: "build",
      system: [],
      messages: [Message.make({ id: stored.id, role: "user", content: String(sent.text) })],
    };
    await f.hooks.get("context")!(event);
    const body = await Effect.runPromise(
      serializeChatRequest({
        model: {
          id: "fixture-no-network",
          provider: "openai",
          route: { endpoint: { baseURL: "https://fixture.invalid/v1" } },
          capabilities: {},
          compatibility: {},
        },
        system: [],
        messages: event.messages,
        tools: [],
      } as unknown as Parameters<typeof serializeChatRequest>[0]),
    );
    const content = body.messages.find((message) => message.role === "user")?.content;
    expect(content).toContain("\nEND_DIAGNOSTIC_REPORT\n\nOriginal invocation:\n/oc-beads:diagnostics");
    expect(content).toBe(`${snapshot.instructions}${String(sent.text)}`);
    expect(content).not.toContain("`/oc-beads:diagnostics");
  } finally {
    await cleanup();
  }
});
