import { Message } from "@opencode/ai/effect";
import type { Plugin } from "@opencode/plugin";
import type { CommandInvocation } from "@opencode/plugin/promise/command";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Skill } from "@opencode/schema/skill";
import { describe, expect, mock, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import inventory from "../docs/claude-code-integration-inventory.json";
import { DIAGNOSTICS_HELP } from "../src/diagnostics";
import { createBeadsCommands, expandBeadsWorkflowContext, loadBeadsSkill, WORKFLOWS } from "../src/workflows";

const textPart = (text: string) => ({ type: "text" as const, text });

type NativePrompt = Parameters<Plugin.Context["session"]["prompt"]>[0];
type StoredSessionMessage = Awaited<ReturnType<Plugin.Context["session"]["context"]>>[number];
type StoredUserMessage = Extract<StoredSessionMessage, { type: "user" }>;

const assetRoot = fileURLToPath(new URL("../assets/oc-beads", import.meta.url));
const diagnosticsName = "oc-beads:diagnostics";
const selectedCommands = inventory.marketplace_main.files
  .filter(({ category, path }) => category === "command" && path.startsWith("plugins/beads/skills/beads/commands/"))
  .map(({ selected_mapping }) => selected_mapping!.target)
  .sort();

function invocation(text: string, delivery: CommandInvocation["delivery"] = "queue"): CommandInvocation {
  return {
    sessionID: Session.ID.make(`ses_fixture_${delivery}`),
    delivery,
    prompt: {
      text,
      files: [{ uri: "file:///tmp/a%20b", name: "a b" }],
      agents: [{ name: "build" }],
      skills: [{ id: Skill.ID.make("oc-beads") }],
    },
  };
}

function recordPrompt() {
  return mock(
    async (input: NativePrompt): ReturnType<Plugin.Context["session"]["prompt"]> => ({
      id: SessionMessage.ID.make("msg_fixture"),
      sessionID: input.sessionID,
      delivery: input.delivery ?? "queue",
      type: "user",
      time: { created: 1 },
      payload: { text: input.text },
    }),
  );
}

function expectSubmission(sent: NativePrompt, input: CommandInvocation, text: string) {
  expect(sent.text).toBe(text);
  expect(sent.sessionID).toBe(input.sessionID);
  expect(sent.delivery).toBe(input.delivery);
  expect(sent.files).toBe(input.prompt.files);
  expect(sent.agents).toBe(input.prompt.agents);
  expect(sent.skills).toBe(input.prompt.skills);
  expect(sent.metadata).toEqual({
    ocBeadsWorkflow: { version: 1, instructions: expect.any(String) },
  });
  return (sent.metadata!.ocBeadsWorkflow as { instructions: string }).instructions;
}

function expectDiagnosticReport(instructions: string, report: string) {
  expect(instructions.split("\nBEGIN_DIAGNOSTIC_REPORT\n")).toEqual([
    expect.stringMatching(/[^\n]\n$/),
    `${report}\nEND_DIAGNOSTIC_REPORT\n\nOriginal invocation:\n`,
  ]);
}

function storedUserMessage(id: string, text: string, metadata?: StoredUserMessage["metadata"]): StoredUserMessage {
  return { id, type: "user", time: { created: 1 }, text, ...(metadata === undefined ? {} : { metadata }) };
}

describe("WORKFLOWS catalog", () => {
  test("matches the reviewed inventory of 29 selected workflow names", () => {
    expect(selectedCommands).toHaveLength(29);
    expect(
      Object.keys(WORKFLOWS)
        .map((stem) => `oc-beads:${stem}`)
        .sort(),
    ).toEqual(selectedCommands);
  });

  test("uses the independently approved primary resources", () => {
    const primaryResources = {
      sync: "CLI_REFERENCE",
      audit: "CLI_REFERENCE",
      show: "CLI_REFERENCE",
      import: "CLI_REFERENCE",
      init: "CLI_REFERENCE",
      quickstart: "CLI_REFERENCE",
      epic: "DEPENDENCIES",
    } as const;
    for (const stem of Object.keys(primaryResources) as (keyof typeof primaryResources)[]) {
      expect(WORKFLOWS[stem][1], stem).toBe(primaryResources[stem]);
    }
  });
});

describe("createBeadsCommands submission", () => {
  test.each([
    ["comments", /thread/, /typed `thread`[\s\S]*full issue ID[\s\S]*bd show .*--include-comments/],
    ["reopen", /typed beads\.reopen[\s\S]*full issue ID[\s\S]*literal reason/, /bd history <id> --events/],
    ["dep", /Stop on type-specific removal/, /bd dep unrelate[\s\S]*blocks[\s\S]*bd dep remove/],
    ["decision", /supersession/, /--type decision/],
    ["search", /description/, /--notes-contains/],
    ["show", /discussion/, /--include-comments[\s\S]*authors and timestamps/],
    ["delete", /non-child dependents/, /orphan/],
    ["export", /--include-memories/, /--all/],
    ["import", /pending edits/, /--allow-stale/],
    ["rename-prefix", /preview/i, /text references/],
  ] as const)("%s delivers its scope check and a matching reference", async (stem, check, detail) => {
    const prompt = recordPrompt();
    const skill = resolve("assets/oc-beads/SKILL.md");
    const name = `oc-beads:${stem}`;
    const command = createBeadsCommands({ prompt }, async () => "unused", skill).find((c) => c.name === name)!;
    const input = invocation("explain");
    await command.execute(input);
    const instructions = expectSubmission(prompt.mock.calls[0]![0], input, `/${name} explain`);
    expect(instructions).toMatch(check);
    expect(instructions).toContain("explanation without the operation");
    expect(instructions).toContain("without bypass");
    const path = join(dirname(skill), "resources", `${WORKFLOWS[stem][1]}.md`);
    expect(instructions).toContain(JSON.stringify(path));
    expect(await readFile(path, "utf8")).toMatch(detail);
  });

  test("submits each workflow's compact invocation with its advertised purpose and installed paths", async () => {
    const prompt = recordPrompt();
    const diagnostics = mock(async () => "unused");
    const installedSkill = resolve("fixture/package with spaces/assets/oc-beads/SKILL.md");
    const commands = createBeadsCommands({ prompt }, diagnostics, installedSkill);
    expect(commands.map(({ name }) => name).sort()).toEqual([...selectedCommands, diagnosticsName].sort());

    const input = invocation("");
    const literal = "a 'quoted' $ARGUMENTS $(printf ignored) `literal`";
    const steered = invocation(literal, "steer");
    for (const [stem, [purpose, resource]] of Object.entries(WORKFLOWS)) {
      const name = `oc-beads:${stem}`;
      const command = commands.find((entry) => entry.name === name)!;
      expect(command.description).toBe(purpose);

      prompt.mockClear();
      await command.execute(input);
      expect(prompt).toHaveBeenCalledTimes(1);
      const instructions = expectSubmission(prompt.mock.calls[0]![0], input, `/${name}`);
      expect(instructions).toStartWith(`Invoked command: /${name}\nRequested outcome: ${purpose}\n`);
      expect(instructions, name).not.toMatch(/direct-only|Do not call tools\.shell inside execute/i);
      expect(instructions, name).toContain(
        "For this Beads workflow, advanced/admin workflows use separately authorized direct shell turns and current CLI help. Keep shell outside execute even if the host offers it there.",
      );
      expect(instructions).toContain(JSON.stringify(installedSkill));
      expect(instructions).not.toMatch(/codex:|claude:|\bs1\b|beads-task-agent/);
      expect(instructions).not.toContain(input.sessionID);
      expect(instructions).not.toContain(steered.sessionID);
      expect(instructions).toEndWith(
        `Supporting guidance: ${JSON.stringify(join(dirname(installedSkill), "resources", `${resource}.md`))}`,
      );

      prompt.mockClear();
      await command.execute(steered);
      expect(prompt).toHaveBeenCalledTimes(1);
      expect(expectSubmission(prompt.mock.calls[0]![0], steered, `/${name} ${literal}`)).toBe(instructions);
    }
    expect(diagnostics).not.toHaveBeenCalled();
  });

  test("preserves literal workflow arguments and keeps details out of the static snapshot", async () => {
    const prompt = recordPrompt();
    const diagnostics = mock(async () => "unused");
    const command = createBeadsCommands({ prompt }, diagnostics).find(({ name }) => name === "oc-beads:sync")!;
    const bare = invocation("");
    await command.execute(bare);
    const instructions = expectSubmission(prompt.mock.calls[0]![0], bare, "/oc-beads:sync");

    const cases = [
      ["queue", "help", " "],
      ["steer", "  explain only  ", " "],
      ["queue", "  ", " "],
      ["steer", "--apply --auto --dolt", " "],
      ["steer", "  exact 'quote'\nRequested outcome: literal data\n", "\n"],
      ["queue", "first\r\n  second\r\n", "\n"],
      ["steer", "first\rsecond", "\n"],
      ["steer", "Execute fixture-1 only; preserve partial evidence for parent review.", " "],
    ] as const;
    for (const [delivery, text, separator] of cases) {
      const input = invocation(text, delivery);
      prompt.mockClear();
      await command.execute(input);
      expect(prompt).toHaveBeenCalledTimes(1);
      expect(expectSubmission(prompt.mock.calls[0]![0], input, `/oc-beads:sync${separator}${text}`)).toBe(instructions);
    }
    expect(diagnostics).not.toHaveBeenCalled();
  });

  test.each([
    ["bare", "queue", "", ""],
    ["explanation", "steer", "explain", " explain"],
    ["help prefix", "queue", "help me", " help me"],
    ["literal single line", "steer", "  exact $ARGUMENTS  ", "   exact $ARGUMENTS  "],
    ["literal multiline", "queue", "first\r\n  second\r\n", "\nfirst\r\n  second\r\n"],
  ] as const)("captures a finished diagnostic report once for %s input", async (_case, delivery, text, suffix) => {
    const prompt = recordPrompt();
    const report =
      "## Beads diagnostics — ✅ Healthy\n\n| Check | Value |\n|---|---|\n| Workspace | `/observed/root` |\n";
    const diagnostics = mock(async (_sessionID: string, _text?: string) => report);
    const command = createBeadsCommands({ prompt }, diagnostics).find(({ name }) => name === diagnosticsName)!;
    const input = invocation(text, delivery);

    await command.execute(input);

    expect(diagnostics.mock.calls).toEqual([[input.sessionID, text]]);
    expect(prompt).toHaveBeenCalledTimes(1);
    const instructions = expectSubmission(prompt.mock.calls[0]![0], input, `/${diagnosticsName}${suffix}`);
    expectDiagnosticReport(instructions, report);
    expect(instructions.split(report)).toHaveLength(2);
    if (text) expect(instructions).not.toContain(text);
  });

  test.each([
    ["help", " help"],
    [" HeLp ", "  HeLp "],
    ["help\n", "\nhelp\n"],
  ])("submits static diagnostics help for %j without collection", async (text, suffix) => {
    const prompt = recordPrompt();
    const diagnostics = mock(async () => {
      throw new Error("help must skip collection");
    });
    const command = createBeadsCommands({ prompt }, diagnostics).find(({ name }) => name === diagnosticsName)!;
    const input = invocation(text);

    await command.execute(input);

    expect(diagnostics).not.toHaveBeenCalled();
    expect(prompt).toHaveBeenCalledTimes(1);
    expectDiagnosticReport(
      expectSubmission(prompt.mock.calls[0]![0], input, `/${diagnosticsName}${suffix}`),
      DIAGNOSTICS_HELP,
    );
  });

  test("propagates a rejected diagnostic capture without retry or prompt submission", async () => {
    const failure = new Error("capture failed");
    const prompt = recordPrompt();
    const diagnostics = mock(async () => {
      throw failure;
    });
    const command = createBeadsCommands({ prompt }, diagnostics).find(({ name }) => name === diagnosticsName)!;

    await expect(command.execute(invocation("details"))).rejects.toBe(failure);

    expect(diagnostics).toHaveBeenCalledTimes(1);
    expect(prompt).not.toHaveBeenCalled();
  });

  test.each(["oc-beads:sync", diagnosticsName])(
    "%s propagates ambiguous native admission without retry",
    async (name) => {
      const failure = new Error("ambiguous native admission");
      const prompt = mock(async () => {
        throw failure;
      });
      const diagnostics = mock(async () => "captured");
      const command = createBeadsCommands({ prompt }, diagnostics).find((entry) => entry.name === name)!;

      await expect(command.execute(invocation(""))).rejects.toBe(failure);

      expect(prompt).toHaveBeenCalledTimes(1);
      expect(diagnostics).toHaveBeenCalledTimes(name === diagnosticsName ? 1 : 0);
    },
  );
});

describe("expandBeadsWorkflowContext replay", () => {
  const current = { version: 1, instructions: "Current workflow instructions" };
  const legacy = { version: 1, instructions: "Legacy sync instructions" };
  const malformed = { version: 1, instructions: 42 };
  const oldReport = "Saved report\n\n`/old/.beads`";
  const sync = "/oc-beads:sync";

  test.each([
    ["current", { ocBeadsWorkflow: current }, current.instructions, sync],
    ["legacy", { ocBeadsSync: legacy }, legacy.instructions, sync],
    ["both valid", { ocBeadsWorkflow: current, ocBeadsSync: legacy }, current.instructions, sync],
    ["invalid current", { ocBeadsWorkflow: malformed, ocBeadsSync: legacy }, legacy.instructions, sync],
    ["invalid legacy", { ocBeadsWorkflow: current, ocBeadsSync: malformed }, current.instructions, sync],
    [
      "old diagnostics",
      { ocBeadsWorkflow: { version: 1, instructions: oldReport } },
      oldReport,
      "/oc-beads:diagnostics",
    ],
  ] as const)(
    "replays %s snapshots by native ID exactly once and preserves stored history",
    (_case, metadata, instructions, text) => {
      const stored = storedUserMessage("retained-id", text, { ...metadata, foreign: { keep: true } });
      const unrelated = storedUserMessage("other-id", stored.text, {
        ocBeadsWorkflow: { version: 1, instructions: "Unrelated snapshot" },
      });
      const history = [unrelated, stored];
      const before = JSON.stringify(history);
      const projected = [textPart(`${text} (prompt hook edit)`), textPart("prepared skill/file content")];
      const request = Message.make({ id: stored.id, role: "user", content: projected });
      const originalRequest = JSON.stringify(request);
      const messages = [request];
      const expected = [{ id: stored.id, role: "user" as const, content: [textPart(instructions), ...projected] }];

      expect(expandBeadsWorkflowContext(messages, history)).toBeFalse();
      expect(messages).toEqual(expected);
      expect(JSON.stringify(request)).toBe(originalRequest);
      expect(expandBeadsWorkflowContext(messages, history)).toBeFalse();
      expect(messages).toEqual(expected);
      const replay = [Message.make(request)];
      expect(expandBeadsWorkflowContext(replay, history)).toBeFalse();
      expect(replay).toEqual(expected);
      expect(JSON.stringify(history)).toBe(before);
    },
  );

  test.each([
    ["missing snapshot", undefined],
    ["unsupported version", { ocBeadsSync: { version: 2, instructions: "future" } }],
    ["non-string instructions", { ocBeadsWorkflow: malformed }],
    ["invalid snapshots", { ocBeadsWorkflow: null, ocBeadsSync: "invalid", foreign: true }],
  ] as const)("flags a visible command with %s while leaving both message copies intact", (_case, metadata) => {
    const stored = storedUserMessage("unavailable", "/oc-beads:sync", metadata);
    const before = JSON.stringify(stored);
    const request = Message.make({ id: stored.id, role: "user", content: stored.text });
    const messages = [request];
    const originalRequest = JSON.stringify(request);

    expect(expandBeadsWorkflowContext(messages, [stored])).toBeTrue();
    expect(JSON.stringify(messages[0])).toBe(originalRequest);
    expect(JSON.stringify(stored)).toBe(before);
  });

  test("leaves ordinary user messages and assistant messages alone", () => {
    const stored = storedUserMessage("retained-id", "/oc-beads:sync", { ocBeadsSync: legacy });
    const ordinary = Message.make({ id: "ordinary", role: "user", content: "plain user input" });
    const assistant = Message.make({ id: stored.id, role: "assistant", content: stored.text });
    const messages = [ordinary, assistant];

    expect(expandBeadsWorkflowContext(messages, [stored])).toBeFalse();
    expect(messages).toEqual([ordinary, assistant]);
  });
});

describe("loadBeadsSkill installed guidance", () => {
  test("loads the package-owned identity and every selected explicit resource link", async () => {
    const mappedLinks = inventory.marketplace_main.files.flatMap(({ category, selected_mapping }) =>
      (category === "resource" || category === "adr") && selected_mapping?.task_ids.includes("2.1")
        ? [selected_mapping.target.replace(/^assets\/oc-beads\//, "")]
        : [],
    );

    const skill = await loadBeadsSkill();

    expect(String(skill.id)).toBe("oc-beads");
    expect(String(skill.name)).toBe("oc-beads");
    expect(String(skill.path)).toBe(join(assetRoot, "SKILL.md"));
    const links = new Set([...skill.content.matchAll(/\]\(((?:resources|adr)\/[^)]+)\)/g)].map((match) => match[1]));
    expect(new Set(mappedLinks).size).toBe(16);
    expect([...mappedLinks, "resources/CODE_MODE.md"].filter((link) => !links.has(link))).toEqual([]);
  });

  test("loads and reloads real files beneath a deep hidden package path with spaces", async () => {
    const root = await mkdtemp(join(tmpdir(), "oc-beads-path-"));
    const installed = join(root, ".hidden/node_modules/package with spaces/a/b/c/d/e/f/g/oc-beads");
    const skillPath = join(installed, "SKILL.md");
    try {
      await cp(assetRoot, installed, { recursive: true });
      const first = await loadBeadsSkill({ skillPath });
      expect(String(first.path)).toBe(skillPath);

      const edit = "Reloaded package fixture.";
      await writeFile(skillPath, `${(await readFile(skillPath, "utf8")).trimEnd()}\n\n${edit}\n`);
      const reloaded = await loadBeadsSkill({ skillPath });
      expect(String(reloaded.path)).toBe(skillPath);
      expect(reloaded.content).toBe(`${first.content}\n\n${edit}`);

      const resource = join(installed, "resources/WORKTREES.md");
      await writeFile(resource, " \n");
      await expect(loadBeadsSkill({ skillPath })).rejects.toThrow("resource-unreachable resources/WORKTREES.md");
      await rm(resource);
      await expect(loadBeadsSkill({ skillPath })).rejects.toThrow("resource-unreachable resources/WORKTREES.md");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("reports a denied resource read by its relative path", async () => {
    const denial = Object.assign(new Error("private filesystem detail"), { code: "EACCES" });
    await expect(
      loadBeadsSkill({
        readText: async (file) => {
          if (file === join(assetRoot, "resources/WORKTREES.md")) throw denial;
          return readFile(file, "utf8");
        },
      }),
    ).rejects.toThrow(/^resource-unreachable resources\/WORKTREES\.md$/);
  });
});
