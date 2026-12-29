import { expect, mock, test } from "bun:test";
import * as pluginModule from "../src/plugin";
import { renderBeadsContext } from "../src/context";
import { setupBeads } from "../src/host";
import { renderHealthReport } from "../src/diagnostics";
import { DEFAULT_TASK_AGENT_STEPS, TASK_AGENT_PERMISSIONS } from "../src/agents";
import { createHost, toolFixture, sessionInfo } from "./host-fixture";
import { presentationFixture } from "./host-diagnostic-fixture";

test("default-exports a V2 plugin definition and nothing else", () => {
  expect(Object.keys(pluginModule)).toEqual(["default"]);
  expect(pluginModule.default.id).toBe("opencode-beads");
  expect(typeof pluginModule.default.setup).toBe("function");
});

test("does not register typed operations when native permission or session interfaces are unavailable", async () => {
  for (const missing of ["permission", "session"]) {
    const f = createHost();
    const t = toolFixture(f);
    if (missing === "session") Object.assign(f.ctx, { permission: { assert: async () => {} } });
    else Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
    const cleanup = await pluginModule.default.setup(f.ctx as Parameters<typeof pluginModule.default.setup>[0]);
    expect(t.tools).toEqual([]);
    await cleanup!();
  }
});

test("registers the code-mode operations without injected dependencies and disposes owned tools", async () => {
  const f = createHost();
  const dispose = mock(async () => {});
  const { tools, namespaces } = toolFixture(f, dispose);
  f.ctx.permission = { assert: async () => {} };
  Object.assign(f.ctx.session, { get: async () => sessionInfo("/project") });
  const cleanup = await pluginModule.default.setup(f.ctx as Parameters<typeof pluginModule.default.setup>[0]);
  expect(namespaces).toEqual([expect.objectContaining({ name: "beads" })]);
  expect(tools.map((tool) => tool.name).sort()).toEqual(
    [
      "find",
      "get",
      "thread",
      "edges",
      "memories",
      "recall",
      "claim",
      "release",
      "note",
      "comment",
      "update",
      "close",
      "reopen",
      "addDependency",
      "create",
      "remember",
    ].sort(),
  );
  expect(tools.every((tool) => tool.options?.codemode === true && tool.options.namespace === "beads")).toBeTrue();
  await cleanup!();
  expect(dispose).toHaveBeenCalledTimes(2);
});

test("ordinary setup withholds privileged continuity registration", async () => {
  const f = createHost();
  const transform = mock(async () => ({ dispose: async () => {} }));
  Object.assign(f.ctx, { tool: { transform, hook: mock(async () => ({ dispose: async () => {} })) } });
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" }), prime: async () => "PRIME" },
  });
  expect(transform).not.toHaveBeenCalled();
  await cleanup();
});

test("host admission and diagnostics agree on unsupported versions", async () => {
  for (const appVersion of [
    "2.0.29",
    "2.1.1",
    "2.2.5",
    "2.2.6",
    "2.2.8",
    "2.4.0",
    "2.4.7",
    "2.5.0-beta.1",
    "2.5.1-rc.1",
    "2.5.2",
    "2.6.0",
    "2.6.1-rc.1",
    "2.6.2",
    "2.6.3-rc.1",
    "2.6.4-rc.1",
    "2.6.5-rc.1",
    "2.6.6-rc.1",
    "2.6.7-rc.1",
    "2.6.8",
    "2.7.0-rc.1",
    "2.7.1",
    "2.4.6-beta.1",
    "2.4.5-beta.1",
    "2.4.4-beta.1",
    "2.4.3-beta.1",
    "3.0.0",
    "2.3.0-beta.1",
    "2.4.2-beta.1",
    "2.3",
    "unknown",
  ]) {
    const f = createHost({ appVersion });
    const warn = mock(() => {});

    const cleanup = await setupBeads(f.ctx, { warn });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`OpenCode ${appVersion}`));
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        ">=2.3.0 <2.4 || 2.4.1 || 2.4.2 || 2.4.3 || 2.4.4 || 2.4.5 || 2.4.6 || 2.5.0 || 2.5.1 || 2.6.1 || 2.6.3 || 2.6.4 || 2.6.5 || 2.6.6 || 2.6.7 || 2.7.0",
      ),
    );
    expect(f.agents.size).toBe(0);
    expect(f.hooks.size).toBe(0);
    expect(renderHealthReport({ ...presentationFixture(), host: appVersion }, 2000)).toContain(
      appVersion === "unknown" ? "| Host | — | not observed |" : `| Host | ❌ | OpenCode ${appVersion} unsupported |`,
    );
    await cleanup();
  }
});

test.each([
  "2.3.0",
  "2.3.8",
  "2.4.1",
  "2.4.2",
  "2.4.3",
  "2.4.3+build.1",
  "2.4.4",
  "2.4.5",
  "2.4.6",
  "2.5.0",
  "2.5.1",
  "2.5.1+build.1",
  "2.6.1",
  "2.6.1+build.1",
  "2.6.3",
  "2.6.3+build.1",
  "2.6.4",
  "2.6.4+build.1",
  "2.6.5",
  "2.6.5+build.1",
  "2.6.6",
  "2.6.6+build.1",
  "2.6.7",
  "2.6.7+build.1",
  "2.7.0",
  "2.7.0+build.1",
])("host admission and diagnostics agree on supported version %s", async (appVersion) => {
  const f = createHost({ appVersion });
  const cleanup = await setupBeads(f.ctx, {
    runtime: { guard: async () => ({ kind: "ready" as const }), prime: async () => "PRIME" },
  });

  expect([...f.hooks.keys()]).toEqual(["context", "compaction"]);
  expect([...f.agents.keys()]).toEqual(["beads-task-agent"]);
  expect(renderHealthReport({ ...presentationFixture(), host: appVersion }, 2000)).toContain(
    `| Host | ✅ | OpenCode ${appVersion} |`,
  );
  await cleanup();
});

test("registers the bounded task agent as a subagent and keeps Luna opt-in", async () => {
  const ready = { runtime: { guard: async () => ({ kind: "ready" as const }), prime: async () => "PRIME" } };
  const vanilla = createHost();
  const cleanupVanilla = await setupBeads(vanilla.ctx, ready);
  expect([...vanilla.agents.keys()]).toEqual(["beads-task-agent"]);
  const agent = vanilla.agents.get("beads-task-agent");
  expect(agent?.mode).toBe("subagent");
  expect(agent?.name).toBe("beads-task-agent");
  expect(agent?.model).toBeUndefined();
  expect(String(agent?.system)).toContain("An exact assignment or explicit one-bead mode ends with that bead");
  expect(String(agent?.system)).toContain("bd update <id> --claim --json --actor='<executor-actor>' --sandbox");
  expect(typeof agent?.description).toBe("string");
  expect(agent?.permissions).toEqual([...TASK_AGENT_PERMISSIONS]);
  expect(agent?.steps).toBe(DEFAULT_TASK_AGENT_STEPS);
  cleanupVanilla();

  const luna = createHost({ pluginOptions: { luna: true } });
  const cleanupLuna = await setupBeads(luna.ctx, ready);
  const lunaAgent = luna.agents.get("beads-task-agent-luna");
  expect(lunaAgent?.model).toEqual({ providerID: "openai", id: "gpt-6-luna", variant: "max" });
  expect(lunaAgent?.system).toBe(luna.agents.get("beads-task-agent")?.system);
  expect(lunaAgent?.mode).toBe("subagent");
  cleanupLuna();
});

test("registers Terra independently and with Luna, with shared policy and context", async () => {
  const ready = { runtime: { guard: async () => ({ kind: "ready" as const }), prime: async () => "PRIME" } };
  for (const luna of [false, true]) {
    const f = createHost({ pluginOptions: { terra: true, luna, taskAgentSteps: 12 } });
    const cleanup = await setupBeads(f.ctx, ready);
    expect([...f.agents.keys()]).toEqual(
      luna
        ? ["beads-task-agent", "beads-task-agent-luna", "beads-task-agent-terra"]
        : ["beads-task-agent", "beads-task-agent-terra"],
    );
    const base = f.agents.get("beads-task-agent")!;
    const terra = f.agents.get("beads-task-agent-terra")!;
    expect(base.model).toBeUndefined();
    expect(terra.model).toEqual({ providerID: "openai", id: "gpt-6.1-terra", variant: "medium" });
    expect(terra.system).toBe(base.system);
    expect(terra.description).toBe(base.description);
    expect(terra.mode).toBe(base.mode);
    expect(terra.permissions).toEqual(base.permissions);
    expect(terra.steps).toBe(base.steps);
    if (luna)
      expect(f.agents.get("beads-task-agent-luna")?.model).toEqual({
        providerID: "openai",
        id: "gpt-6-luna",
        variant: "max",
      });
    expect(await f.request("terra-child", "beads-task-agent-terra")).toEqual([
      renderBeadsContext("PRIME", "task-agent", { sessionID: "terra-child", agent: "beads-task-agent-terra" }),
    ]);
    await cleanup();
  }
});

test("caps worker steps from taskAgentSteps, and 0 removes the cap", async () => {
  const ready = { runtime: { guard: async () => ({ kind: "ready" as const }), prime: async () => "PRIME" } };
  const capped = createHost({ pluginOptions: { taskAgentSteps: 25, luna: true } });
  (await setupBeads(capped.ctx, ready))();
  expect(capped.agents.get("beads-task-agent")?.steps).toBe(25);
  expect(capped.agents.get("beads-task-agent-luna")?.steps).toBe(25);
  const uncapped = createHost({ pluginOptions: { taskAgentSteps: 0 } });
  (await setupBeads(uncapped.ctx, ready))();
  expect(uncapped.agents.get("beads-task-agent")?.steps).toBeUndefined();
  const invalid = createHost({ pluginOptions: { taskAgentSteps: "lots" } });
  (await setupBeads(invalid.ctx, ready))();
  expect(invalid.agents.get("beads-task-agent")?.steps).toBe(DEFAULT_TASK_AGENT_STEPS);
});
