import { createHash } from "node:crypto";
import { AI } from "@opencode/ai";
import { Message } from "@opencode/ai/effect";
import { model as chatModel } from "@opencode/ai/providers/openai/chat";
import { model as responsesModel } from "@opencode/ai/providers/openai/responses";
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

type Protocol = "Responses" | "Chat";
const protocols: Protocol[] = ["Responses", "Chat"];
const textPart = (text: string) => ({ type: "text" as const, text });

// Serve synthetic SSE after the SDK sends its real provider request.
function loopback(protocol: Protocol) {
  const captures: { method: string; path: string; raw: string }[] = [];
  const endpoint = protocol === "Chat" ? "/v1/chat/completions" : "/v1/responses";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      captures.push({ method: request.method, path: new URL(request.url).pathname, raw: await request.text() });
      if (protocol === "Chat") {
        const chunk = {
          id: "chat_fixture",
          object: "chat.completion.chunk",
          created: 0,
          model: "fixture",
          choices: [{ index: 0, delta: { role: "assistant", content: "fixture" }, finish_reason: "stop" }],
        };
        return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
          headers: { "content-type": "text/event-stream" },
        });
      }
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
  // Older SDKs use the configured loopback baseURL alone. 2.4.5 also accepts a fetch guard.
  const clientOptions: { fetch: typeof fetch; layer?: never } = {
    fetch: Object.assign(
      (url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const target = new URL(url instanceof Request ? url.url : String(url));
        if (target.origin !== server.url.origin || target.pathname !== endpoint)
          throw new Error(`unexpected URL: ${target}`);
        return globalThis.fetch(url, { ...init, redirect: "error" });
      },
      {
        preconnect: () => {
          throw new Error("preconnect disabled in loopback fixture");
        },
      },
    ),
  };
  const client = AI.make(clientOptions);
  const model = (protocol === "Chat" ? chatModel : responsesModel)("fixture", {
    apiKey: "disposable-fixture",
    baseURL: `${server.url.origin}/v1`,
  });
  return {
    captures,
    async serialize(messages: SessionContext["messages"]) {
      const before = captures.length;
      await client.generate({ model, messages });
      expect(captures).toHaveLength(before + 1);
      const receipt = captures[before]!;
      expect(receipt.method).toBe("POST");
      expect(receipt.path).toBe(endpoint);
      return JSON.stringify(JSON.parse(receipt.raw));
    },
    async close() {
      try {
        await client.dispose();
      } finally {
        server.stop(true);
      }
    },
  };
}

test.each(protocols)(
  "actual %s serialization retains mixed workflow and legacy instructions once on primary, compaction and fresh replay",
  async (protocol) => {
    const f = createHost();
    const c = commandFixture(f);
    const { createBeadsCommands } = await import("../src/workflows");
    const commands = createBeadsCommands(
      { prompt: c.prompt as unknown as Parameters<typeof createBeadsCommands>[0]["prompt"] },
      async () => "DIAGNOSTICS",
      "/fixture/package/assets/oc-beads/SKILL.md",
    );
    const cleanup = await setupBeads(f.ctx, { warn: () => {} });
    const { serialize, close, captures } = loopback(protocol);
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
          // Canonicalize only the fixed resource path for the current prompt's POSIX digest.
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
        expect(serialized).not.toMatch(/ocBeadsWorkflow|ocBeadsSync|"foreign"/);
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
      expect(auxiliary).not.toMatch(/ocBeadsWorkflow|ocBeadsSync|"foreign"/);
      expect([...f.hooks.keys()].sort()).toEqual(["compaction", "context"]);
      expect(c.prompt).toHaveBeenCalledTimes(stems.length);
      if (process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR)
        await writeFile(
          path.join(process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR, `${protocol.toLowerCase()}-replay.json`),
          JSON.stringify(
            {
              kind: `local ${protocol} serialization only; no inference`,
              captures,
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
      try {
        await close();
      } finally {
        await cleanup();
      }
    }
  },
);

test.each(protocols)(
  "actual %s POST keeps a registered diagnostic report separated from its invocation",
  async (protocol) => {
    const f = createHost();
    const c = commandFixture(f);
    const cleanup = await setupBeads(f.ctx, {
      bd: async () => '{"hooks":[]}',
      now: () => 2000,
      warn: () => {},
      runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
    });
    const { serialize, close, captures } = loopback(protocol);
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
      const body = JSON.parse(await serialize(event.messages!));
      const content =
        protocol === "Chat"
          ? body.messages.find((message: { role: string }) => message.role === "user")?.content
          : body.input
              .find((message: { role: string }) => message.role === "user")
              ?.content.map((part: { text: string }) => part.text)
              .join("");
      expect(content).toContain("\nEND_DIAGNOSTIC_REPORT\n\nOriginal invocation:\n/oc-beads:diagnostics");
      expect(content).toBe(`${snapshot.instructions}${String(sent.text)}`);
      expect(content).not.toContain("`/oc-beads:diagnostics");
      expect(captures[0]!.raw).not.toMatch(/ocBeadsWorkflow|ocBeadsSync|"foreign"/);
      if (process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR)
        await writeFile(
          path.join(process.env.OC_BEADS_WORKFLOW_EVIDENCE_DIR, `${protocol.toLowerCase()}-diagnostic.json`),
          JSON.stringify({ captures, content }, null, 2),
        );
    } finally {
      try {
        await close();
      } finally {
        await cleanup();
      }
    }
  },
);
