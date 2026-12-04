import { expect, test } from "bun:test";
import { resolve } from "node:path";

const workflow = resolve(import.meta.dir, "../.github/workflows/notify-ci-failure.yml");
const fixture = resolve(import.meta.dir, "fixtures/ci-failure-notification.py");
const python = process.platform === "win32" ? "python" : "python3";
const inertToken = "fixture-not-real";
let invocation = 0;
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

test.each([
  { name: "successful delivery", attempts: 1, output: "Discord accepted message ID 456" },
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
])("inline CI failure sender handles $name offline", async ({ name: _name, output, error, ...scenario }) => {
  const stdin = Buffer.from(await senderSource, "utf8");
  const args = [python, "-I", fixture, JSON.stringify({ destination: webhook, attempts: 0, ...scenario })];
  const prefix = process.env.OC_DIAG_PYTHON;
  const timingPath = prefix ? `${prefix}-${++invocation}.jsonl` : undefined;
  if (timingPath) console.error("[python] launch");
  const wallStart = Date.now();
  const token = performance.now();
  const child = Bun.spawnSync(args, {
    stdin,
    stdout: "pipe",
    stderr: "pipe",
    ...(timingPath && { env: { ...process.env, OC_DIAG_PYTHON: timingPath } }),
  });
  const wallEnd = Date.now();
  if (timingPath) {
    const totalMs = performance.now() - token;
    const row = (await Bun.file(timingPath).text()).trimEnd().split("\n").at(-1);
    if (!row) throw new Error("Missing Python timing row");
    const p = JSON.parse(row);
    console.error(
      "[python] " +
        JSON.stringify({
          totalMs,
          launchToEntryMs: p.entry_ns / 1e6 - wallStart,
          importsMs: p.imports_ns / 1e6,
          fixtureMs: p.fixture_ns / 1e6,
          senderMs: p.sender_ns / 1e6,
          fakeTransportMs: (p.fake_transport_ns ?? 0) / 1e6,
          fixtureEndToReturnMs: wallEnd - p.end_ns / 1e6,
        }),
    );
  }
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
});
