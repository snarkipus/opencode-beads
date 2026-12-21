import { createHash } from "node:crypto";
import { resolve } from "node:path";
import type { Plugin } from "@opencode/plugin";
import type { CommandInvocation } from "@opencode/plugin/promise/command";
import { describe, expect, mock, test } from "bun:test";
import { createBeadsCommands, WORKFLOWS } from "../src/workflows";
import baseline from "./fixtures/non-sync-command-baseline.json";

describe("historical command payload parity", () => {
  test("non-sync command payloads preserve historical digests outside approved changes", async () => {
    const prompt = mock(async (_input: unknown) => ({}) as Awaited<ReturnType<Plugin.Context["session"]["prompt"]>>);
    const actual: Record<string, string> = {};
    for (const c of createBeadsCommands(
      { prompt },
      async () => "DIAGNOSTICS",
      "/fixture/package/assets/oc-beads/SKILL.md",
    )) {
      if (c.name === "oc-beads:sync") continue;
      await c.execute({
        sessionID: "s1",
        delivery: "queue",
        prompt: {
          text: "exact 'details' $(nope) `literal`\nsecond line",
          files: [{ uri: "file:///tmp/a%20b", name: "a b" }],
          agents: [{ name: "build" }],
          skills: [{ id: "oc-beads" }],
        },
      } as unknown as CommandInvocation);
      const submitted = prompt.mock.calls.at(-1)![0] as Record<string, unknown>;
      let sent = submitted;
      if (c.name !== "oc-beads:diagnostics") {
        // Restore the ORIGINAL fixed rich payload, including its native fields/key order.
        // Existing hashes cover description + full submission, not bare instructions.
        const { metadata, ...native } = submitted;
        const snapshot = (metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow;
        // The frozen historical digest uses POSIX fixture paths, not the runner's drive/separators.
        const resource = WORKFLOWS[c.name.slice("oc-beads:".length) as keyof typeof WORKFLOWS][1];
        const currentShellPolicy =
          "For this Beads workflow, advanced/admin workflows use separately authorized direct shell turns and current CLI help. Keep shell outside execute even if the host offers it there.";
        expect(snapshot.instructions.split(currentShellPolicy), c.name).toHaveLength(2);
        // Map the one approved wording change back to the frozen historical payload.
        const instructions = snapshot.instructions
          .replace(
            currentShellPolicy,
            "Native shell is direct-only; advanced/admin workflows use permissioned direct shell and current CLI help. Do not call tools.shell inside execute.",
          )
          .replace(
            JSON.stringify(resolve("/fixture/package/assets/oc-beads/resources", `${resource}.md`)),
            JSON.stringify(`/fixture/package/assets/oc-beads/resources/${resource}.md`),
          );
        sent = {
          ...native,
          text: `${instructions}\n\nLiteral user details:\nexact 'details' $(nope) \`literal\`\nsecond line`,
        };
      }
      if (c.name === "oc-beads:diagnostics") {
        const { metadata, ...native } = submitted;
        const snapshot = (metadata as { ocBeadsWorkflow: { instructions: string } }).ocBeadsWorkflow;
        // Diagnostics uses the current command purpose and accepted preamble.
        // Exact full framing has dedicated coverage; generic workflow digests remain frozen.
        sent = {
          ...native,
          text: `${snapshot.instructions.split("\n").slice(0, 2).join("\n")}\n\nUser request:\n${String(submitted.text).slice("/oc-beads:diagnostics\n".length)}`,
        };
      }
      actual[c.name] = createHash("sha256")
        .update(JSON.stringify({ description: c.description, sent }))
        .digest("hex");
    }
    expect(actual).toEqual({
      ...baseline.commands,
      "oc-beads:diagnostics": "8f85945c394e5c7548195ac9eb5303dacbbadc3230091c81534f1e5d1e3c390c",
      "oc-beads:prime": "df9cd7ed3cb5cb8d9ee93d5c0cf541714b049f843847f9ae78db3b15c3860fba",
      "oc-beads:update": "b4f6a0e8b2729bab4361a6252a86217eac825b6c66f2db8d3dcc0f1803de7b25",
    });
  });
});
