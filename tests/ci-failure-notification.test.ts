import { expect, test } from "bun:test";
import { resolve } from "node:path";

const workflow = resolve(import.meta.dir, "../.github/workflows/notify-ci-failure.yml");
const fixture = resolve(import.meta.dir, "fixtures/ci-failure-notification.py");
const python = process.platform === "win32" ? "python" : "python3";
const inertToken = "fixture-not-real";
const webhook = `https://discord.com/api/webhooks/123/${inertToken}`;

const workflowText = Bun.file(workflow)
  .text()
  .then((text) => text.replaceAll("\r\n", "\n"));

test("CI failure notifier runs on trusted workflow metadata with no GitHub permissions", async () => {
  const text = await workflowText;
  expect(text).toMatch(/^  workflow_run:\n    workflows: \[ci, beads-contract\]\n    types: \[completed\]$/m);
  expect(text).toContain("github.event.workflow_run.conclusion == 'failure'");
  expect(text).toMatch(/^permissions: \{\}$/m);
  expect(text).not.toMatch(/\buses:|download-artifact/);
  expect(text).toContain("DISCORD_CI_WEBHOOK_URL: ${{ secrets.DISCORD_CI_WEBHOOK_URL }}");
});

const senderSource = workflowText.then((text) => {
  const [, indent, body] = text.match(/^( +)python3 - <<'PY'\n([\s\S]+?)^\1PY$/m) ?? [];
  if (!indent || !body) throw new Error("Expected an inline Python sender in the failure notifier workflow");
  return body.replace(new RegExp(`^${indent}`, "gm"), "");
});

for (const { name, timeout, output, error, ...scenario } of [
  {
    name: "successful delivery",
    attempts: 1,
    output: "Discord accepted message ID 456",
    // First Python launch and imports took ~1.45 s on Windows; later children took ~0.1 s.
    // https://github.com/snarkipus/opencode-beads/actions/runs/47367326167 did not reproduce the timeout.
    // If it recurs, investigate startup rather than increasing this budget again.
    timeout: process.platform === "win32" ? 15_000 : undefined,
  },
  { name: "successful upstream run", conclusion: "success" },
  { name: "unexpected repository", repository: "other/repo", error: "Unexpected repository or workflow" },
  { name: "unexpected workflow", workflowName: "release", error: "Unexpected repository or workflow" },
  { name: "missing webhook", destination: "", error: "Set DISCORD_CI_WEBHOOK_URL" },
  {
    name: "incorrect webhook host",
    destination: `https://other.example/api/webhooks/123/${inertToken}`,
    error: "Set DISCORD_CI_WEBHOOK_URL",
  },
  { name: "HTTP rejection", failure: "http", attempts: 1, error: "HTTP 403" },
  { name: "network failure", failure: "network", attempts: 1, error: "delivery may be uncertain" },
]) {
  test(
    `inline CI failure sender handles ${name} offline`,
    async () => {
      const child = Bun.spawnSync(
        [python, "-I", fixture, JSON.stringify({ destination: webhook, attempts: 0, ...scenario })],
        { stdin: Buffer.from(await senderSource, "utf8"), stdout: "pipe", stderr: "pipe" },
      );
      const stdout = child.stdout.toString();
      const stderr = child.stderr.toString();
      expect(stdout + stderr).not.toContain(inertToken);
      expect(child.exitCode, stderr).toBe(error ? 1 : 0);
      // A fixture assertion can also exit 1 and print the sender's original error in a chained traceback.
      expect(stderr).not.toContain("Traceback (most recent call last)");
      if (error) expect(stderr).toContain(error);
      else expect(stderr).toBe("");
      if (output) expect(stdout).toContain(output);
      else expect(stdout).toBe("");
    },
    timeout,
  );
}
