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
      "oc-beads:dep": "23e21d0723322fefbb4c120bf4c684adad2d0ff9d74bf8315cdb3a6b2f8bd14f",
      "oc-beads:reopen": "5438a2db5c4be04425ac662d02d576d8854dd55381e4424af486a95ce317432f",
      "oc-beads:comments": "9ec56f146e82e8a3037e590cef618ce7deba1657928eeb3d05787a05bc92087c",
      "oc-beads:decision": "daf04629bd6503ec320a396f2aa4b73d4640072d48998dd9dcac01c0e4b5f0ef",
      "oc-beads:search": "ab42e245e7471f090983784eeb1568e56345f05a43c56fc0b10649a2a1d5d3da",
      "oc-beads:show": "c6babcffaa72a4672733040fad01613fe9b1f4c534c320f3b696789210acccb0",
      "oc-beads:delete": "dbb3941267b72bac7241bbe76525cfe1db15cfca468e9b9e9bc390ca1619ef4f",
      "oc-beads:export": "303c8f043b87a37f6281a539342b98623d0061f86c13af0c47d06f9b60d73295",
      "oc-beads:import": "7eaa4b3eab35cd61f1c197e006951801effdb3406cc508fd085ed4cb31f849e4",
      "oc-beads:rename-prefix": "9c8f6e51dccd8e588ae026a302e7f5b864dc7e80c712a204ce03b596ef18cb8b",
      "oc-beads:diagnostics": "8f85945c394e5c7548195ac9eb5303dacbbadc3230091c81534f1e5d1e3c390c",
      "oc-beads:prime": "df9cd7ed3cb5cb8d9ee93d5c0cf541714b049f843847f9ae78db3b15c3860fba",
      "oc-beads:update": "b4f6a0e8b2729bab4361a6252a86217eac825b6c66f2db8d3dcc0f1803de7b25",
    });
  });
});
