import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "bun:test";
import inventory from "../docs/claude-code-integration-inventory.json";

const repositoryRoot = resolve(import.meta.dir, "..");
const skillPath = resolve(repositoryRoot, "assets/oc-beads/SKILL.md");

function selectedSupportingFiles() {
  return inventory.marketplace_main.files.flatMap(({ category, selected_mapping }) =>
    (category === "resource" || category === "adr") && selected_mapping?.task_ids.includes("2.1")
      ? [selected_mapping]
      : [],
  );
}

describe("packaged guidance shell examples", () => {
  test("links blocked-claim recovery and separately authorized lease renewal in both guides", () => {
    const skill = readFileSync(skillPath, "utf8");
    const codeMode = readFileSync(resolve(repositoryRoot, "assets/oc-beads/resources/CODE_MODE.md"), "utf8");
    expect(skill).toContain("resources/CODE_MODE.md");
    expect(codeMode).toContain("../SKILL.md#work-within-the-assigned-scope");
    expect(skill).toContain("bd heartbeat '<id>' --actor='<executor-actor>' --sandbox --json");
    for (const guidance of [skill, codeMode]) {
      const text = guidance.replace(/\s+/g, " ");
      expect(text).toContain("blocked, report the refusal and stop dependent work");
      expect(text).toContain("Inspect blockers only with separate permission");
      expect(text).toContain("separately authorized direct shell");
      expect(text).toMatch(/renewal is unavailable, disclose that limitation/i);
      expect(text).toContain("stop further writes and verify the current assignee and status before continuing");
    }
  });

  test("keeps copyable placeholders quoted and executor actors neutral", () => {
    const files = [skillPath, ...selectedSupportingFiles().map(({ target }) => resolve(repositoryRoot, target))];
    const guidance = files.map((file) => readFileSync(file, "utf8")).join("\n");
    const actors = [...guidance.matchAll(/--actor=([^\s`]+)/g)].map((match) => match[1]);

    expect(actors.length).toBeGreaterThan(0);
    expect(actors.filter((actor) => actor !== "'<executor-actor>'" && actor !== "'<actual-human-actor>'")).toEqual([]);
    expect(guidance).not.toMatch(/codex:/);
    // Strip quoted arguments: remaining angle brackets in shell blocks would be redirects.
    const shellBlocks = [...guidance.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
    const unquotedShell = shellBlocks.join("\n").replace(/'[^']*'|"[^"]*"/g, "");
    expect(unquotedShell).not.toMatch(/<[^>\n]+>/);
  });
});
