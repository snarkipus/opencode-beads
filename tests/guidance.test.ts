import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { beadsAgents } from "../src/agents";
import {
  BEADS_TASK_AGENT_DESCRIPTION,
  BEADS_TASK_AGENT_PROMPT,
  beadsGuidance,
  capabilityGuidance,
} from "../src/guidance";

const unsupportedPattern = /beads mcp|mcp server|via mcp|\bmcp\b|claude code|\/plugin update beads/i;

// These checks cover the guidance delivered to agents.
describe("project-owned agent guidance", () => {
  test("describes read-only analysis and execution within an authorized scope", () => {
    expect(BEADS_TASK_AGENT_DESCRIPTION).toContain("authorized task, batch or goal");
    expect(BEADS_TASK_AGENT_DESCRIPTION).toContain("read-only");
    expect(BEADS_TASK_AGENT_DESCRIPTION).not.toMatch(/autonomous|finds and completes ready tasks/i);
    expect(BEADS_TASK_AGENT_DESCRIPTION).not.toMatch(unsupportedPattern);
    expect(beadsAgents()["beads-task-agent"]?.description).toBe(BEADS_TASK_AGENT_DESCRIPTION);
  });

  test("keeps exact assignments bounded while allowing authorized continuation", () => {
    const prompt = BEADS_TASK_AGENT_PROMPT;
    expect(prompt).not.toMatch(unsupportedPattern);
    expect(prompt).toContain("`bd prime`");
    expect(prompt).toContain("never claim, update, close, or modify a bead");
    expect(prompt).toContain("Readiness is not dispatch permission");
    const showIndex = prompt.indexOf("`bd show <id> --json --sandbox`");
    const claimIndex = prompt.indexOf("`bd update <id> --claim --json --actor='<executor-actor>' --sandbox`");
    expect(showIndex).toBeGreaterThanOrEqual(0);
    expect(claimIndex).toBeGreaterThan(showIndex);
    expect(prompt).toContain("without mutation or substitution");
    expect(prompt).toContain("claim fails or readback does not confirm your assignment, stop");
    expect(prompt).toContain("Discovery does not add execution authority");
    expect(prompt).toContain("discovered-from:<current-id>");
    expect(prompt).toContain("current-state handoff");
    expect(prompt).toContain("unresolved acceptance or failed validation remains incomplete");
    expect(prompt).toContain("If the parent owns acceptance or closure, return evidence and leave the bead open");
    expect(prompt).toContain("permission denial, cancellation, deliberate stop");
    expect(prompt).not.toContain("otherwise choose one highest-priority ready bead");
  });

  test("distinguishes new claims from resumption and parent handoff", () => {
    for (const text of [BEADS_TASK_AGENT_PROMPT, beadsGuidance("primary")]) {
      expect(text).toContain("When starting new work, confirm it is open");
      expect(text).toContain("continue without reopening or claiming it again");
      expect(text).toContain("retains in_progress while qualification or review is outstanding");
    }
  });

  test("carries executor attribution and separates planning/review acceptance", () => {
    for (const text of [BEADS_TASK_AGENT_PROMPT, beadsGuidance("primary")]) {
      expect(text).toContain("command-scoped `BEADS_ACTOR` or `--actor`");
      expect(text).toContain("heartbeat");
      expect(text).toContain("`created_by`");
      expect(text).toContain("`owner`");
      expect(text).toContain("`assignee`");
      expect(text).toContain("human Git identity");
      expect(text).toContain("deliberate handoff");
    }
    const planning = readFileSync(new URL("../assets/oc-beads/resources/WORKFLOWS.md", import.meta.url), "utf8");
    expect(planning).toContain("same review item");
    expect(planning).toContain("owner acceptance");
    expect(beadsGuidance("primary")).not.toContain("same review item");
  });

  test("shares one guidance layer and adds delegation only for primary agents", () => {
    const primary = beadsGuidance("primary");
    const taskAgent = beadsGuidance("task-agent");
    for (const guidance of [primary, taskAgent]) {
      expect(guidance).toStartWith("<beads-guidance>\n");
      expect(guidance).toEndWith("\n</beads-guidance>");
      expect(guidance).toContain("--append-notes");
      expect(guidance).toContain("--notes");
      expect(guidance).toContain("current-state handoff");
      expect(guidance).toContain("authorized corrections or clarifications");
      expect(guidance).toContain("`oc-beads`");
      expect(guidance).toContain("For this Beads workflow, keep shell in direct turns with separate authorization");
      expect(guidance).toContain("Do not commit, push, or run Dolt synchronization automatically");
      expect(guidance).toContain("explicit command invocation is the invoking user's bounded request");
      expect(guidance).toContain("incidental automation");
    }
    expect(primary).toContain("`beads-task-agent` subagent through the `subagent` tool");
    expect(primary).toContain("a waking or already active parent");
    expect(primary).toContain("current relevant task and knowledge reads under existing permissions");
    expect(primary).toContain("Apply the same check to repeated reports");
    expect(primary).toContain("Disclose unavailable, withheld or uncertain evidence");
    expect(primary).toContain("launch handle as an acknowledgement, not accepted task completion");
    expect(primary).toContain("Host-owned transport");
    expect(BEADS_TASK_AGENT_PROMPT).toContain("additional background or nested automation");
    expect(primary).toContain("NO_TEXT");
    expect(primary).toContain("actual executor actor");
    expect(taskAgent).not.toContain("`subagent`");
    for (const section of ["## Authorized scope", "## Executor and work ownership", "## Delegation"]) {
      expect(primary).toContain(section);
      expect(taskAgent).not.toContain(section);
    }
  });

  test("names OpenCode V2's `shell` tool, not V1's `bash`", () => {
    expect(BEADS_TASK_AGENT_PROMPT).toContain("`shell`");
    for (const text of [BEADS_TASK_AGENT_PROMPT, beadsGuidance("primary"), beadsGuidance("task-agent")]) {
      expect(text).not.toContain("`bash`");
    }
  });

  test("describes composed, direct-leaf, shell, and wholly denied requests separately", () => {
    const composed = capabilityGuidance({
      typed: "registered-execute-visible",
      execute: true,
      shell: true,
      direct: false,
    });
    expect(composed).toContain('search({namespace: "beads"})');
    expect(composed).toContain("For a full inventory, follow next.offset with the same namespace and query");
    expect(composed).toContain("Each operation still checks its own permissions");
    expect(composed).toContain("report the outcome and stop dependent work without automatic retry or fallback");
    expect(composed).toContain("Stop/Cancel");

    const direct = capabilityGuidance({
      typed: "registered-direct-visible",
      execute: false,
      shell: false,
      direct: true,
    });
    expect(direct).toContain("must not be retried through shell or another surface");
    expect(direct).toContain("only if separately listed and permissioned");

    const shell = capabilityGuidance({ typed: "unavailable", execute: false, shell: true, direct: false });
    expect(shell).toContain("only when authorized and no hold applies");
    expect(shell).toContain("independently available direct shell tool");

    const denied = capabilityGuidance({ typed: "unavailable", execute: false, shell: false, direct: false });
    expect(denied).toContain("do not route around it");
  });

  test("gives Luna the worker description and default step budget", () => {
    const luna = beadsAgents({ luna: true })["beads-task-agent-luna"];
    expect(luna?.description).toBe(BEADS_TASK_AGENT_DESCRIPTION);
    expect(luna?.steps).toBe(100);
  });
});
