import { afterEach, describe, expect, test } from "bun:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const reviewedVersion = (await fs.readFile(join(root, ".github/opencode-reviewed-version"), "utf8")).trim();
const [major, minor, patch] = reviewedVersion.split(".");
const nextVersion = `${major}.${minor}.${Number(patch) + 1}`;
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

const workflow = await fs.readFile(join(root, ".github/workflows/beads-contract.yml"), "utf8");

type WorkflowStep = { id?: string; if?: string; env?: Record<string, string>; run?: string };

function releaseSteps(source: string) {
  const { jobs } = Bun.YAML.parse(source) as { jobs: Record<string, { needs?: unknown; steps: WorkflowStep[] }> };
  const job = jobs["opencode-release"];
  if (!job) throw new Error("The workflow must include an independent OpenCode release job");
  expect(job).not.toHaveProperty("needs");
  const steps = job.steps.filter((step): step is WorkflowStep & { run: string } => typeof step.run === "string");
  const version = "${{ steps.opencode-release.outputs.version }}";
  expect(steps).toMatchObject([
    { id: "opencode-release", env: { REQUESTED: "${{ inputs.opencode_version }}" } },
    { id: "sdk-check", env: { VERSION: version } },
    {
      env: {
        VERSION: version,
        REVIEWED: "${{ steps.opencode-release.outputs.reviewed }}",
        SDK_OUTCOME: "${{ steps.sdk-check.outcome }}",
      },
    },
  ]);
  const [release, sdk, report] = steps;
  assert(release && sdk && report, "Expected three OpenCode release shell steps");
  expect(sdk).not.toHaveProperty("if");
  expect(sdk).not.toHaveProperty("continue-on-error");
  const condition = report.if?.trim().replace(/^\$\{\{\s*|\s*\}\}$/g, "");
  expect(condition).toMatch(/^always\s*\(\s*\)\s*&&\s*steps\.opencode-release\.outcome\s*==\s*'success'$/);
  return { release: release.run, sdk: sdk.run, report: report.run };
}

type ReleaseOptions = {
  unavailable?: boolean;
  prerelease?: boolean;
  noMatch?: boolean;
};

const originalSdk = "2.2.6";
const originalLock = "original-lock\n";

async function releaseFixture(version: string, options: ReleaseOptions & { sdkFailure?: boolean }) {
  const directory = await fs.mkdtemp(join(tmpdir(), "oc-release-monitor-"));
  directories.push(directory);
  const repo = join(directory, "repo");
  const bin = join(directory, "bin");
  const scratch = join(directory, "scratch");
  await Promise.all([fs.mkdir(join(repo, ".github"), { recursive: true }), fs.mkdir(bin), fs.mkdir(scratch)]);
  const manifest = JSON.stringify({ devDependencies: { "@opencode/plugin": originalSdk }, marker: "unchanged" });
  await fs.writeFile(join(repo, "package.json"), manifest);
  await fs.writeFile(join(repo, "bun.lock"), originalLock);
  await fs.copyFile(join(root, ".github/opencode-reviewed-version"), join(repo, ".github/opencode-reviewed-version"));
  // Use real Git only in the fixture, without inherited Git routing, hooks or signing.
  const gitEnv = {
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
  };
  const git = async (...args: string[]) => {
    const p = Bun.spawn(["git", ...args], { cwd: repo, env: gitEnv, stdout: "pipe", stderr: "pipe" });
    expect(await p.exited, await new Response(p.stderr).text()).toBe(0);
  };
  await git("init", "--quiet", "--template=");
  await git("add", ".");
  await git(
    "-c",
    "user.name=Monitor fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "--no-verify",
    "-m",
    "Fixture baseline",
  );
  await fs.writeFile(
    join(bin, "gh"),
    String.raw`#!/usr/bin/env bash
if [[ "$GH_FAILURE" == 1 ]]; then exit 22; fi
case "$1 $2" in
  "api graphql") printf "%s\n" "$RELEASE_PAGES" ;;
  "release view")
    if [[ "$3" == "$EXPECTED_TAG" ]]; then
      printf "%s\n" "$RELEASE_JSON"
    else
      printf "%s\n" "$LEGACY_RELEASE_JSON"
    fi ;;
  *) exit 64 ;;
esac
`,
    { mode: 0o755 },
  );
  await fs.writeFile(join(bin, "bun"), '#!/usr/bin/env bash\nexec "$BUN_EXECUTABLE" "$SDK_STUB" "$@"\n', {
    mode: 0o755,
  });
  const stub = join(directory, "sdk-stub.ts");
  await fs.writeFile(
    stub,
    `
import * as fs from "node:fs/promises";
import { relative } from "node:path";
const args = process.argv.slice(2);
const manifest = JSON.parse(await fs.readFile("package.json", "utf8"));
if (args[0] === "install") {
  if (!args.includes("--ignore-scripts")) throw new Error("SDK installation must not run lifecycle scripts");
  const cache = process.env.BUN_INSTALL_CACHE_DIR!;
  if (!relative(process.cwd(), cache).startsWith("../")) throw new Error("Cache must be outside source");
  await fs.writeFile(cache + "/fixture-cache", "inert cache entry");
  await fs.mkdir("node_modules/@opencode/plugin", { recursive: true });
  await fs.writeFile("node_modules/@opencode/plugin/package.json", JSON.stringify({ version: manifest.devDependencies["@opencode/plugin"] }));
  await fs.writeFile("bun.lock", "candidate-lock");
}
const installed = JSON.parse(await fs.readFile("node_modules/@opencode/plugin/package.json", "utf8")).version;
await fs.appendFile(process.env.CALL_LOG!, JSON.stringify({ args, installed, declared: manifest.devDependencies["@opencode/plugin"], lock: await fs.readFile("bun.lock", "utf8") }) + "\\n");
if (process.env.SDK_FAILURE === "1" && args[0] === "test") process.exit(33);
`,
  );
  const output = join(directory, "output");
  const summary = join(directory, "summary.md");
  const callLog = join(directory, "calls.jsonl");
  await fs.writeFile(output, "");
  const env = {
    ...gitEnv,
    PATH: [bin, process.env.PATH].join(delimiter),
    GITHUB_WORKSPACE: repo,
    RUNNER_TEMP: scratch,
    GITHUB_OUTPUT: output,
    GITHUB_STEP_SUMMARY: summary,
    BUN_EXECUTABLE: process.execPath,
    SDK_STUB: stub,
    CALL_LOG: callLog,
    GH_FAILURE: options.unavailable ? "1" : "0",
    SDK_FAILURE: options.sdkFailure ? "1" : "0",
    REQUESTED: options.prerelease ? `v${version}` : "",
    EXPECTED_TAG: `v${version}`,
    LEGACY_RELEASE_JSON: JSON.stringify({
      tagName: "v1.19.5",
      isDraft: false,
      isPrerelease: false,
      url: "https://github.com/anomalyco/opencode/releases/tag/v1.19.5",
    }),
    RELEASE_PAGES: JSON.stringify(
      [
        [
          { tagName: "process-daemon-v0.5.2", isDraft: false, isPrerelease: false },
          { tagName: "v1.19.5", isDraft: false, isPrerelease: false },
          { tagName: "v9.0.0", isDraft: false, isPrerelease: true },
          { tagName: "v8.0.0", isDraft: true, isPrerelease: false },
          ...(options.noMatch ? [] : [{ tagName: `v${reviewedVersion}`, isDraft: false, isPrerelease: false }]),
        ],
        options.noMatch ? [] : [{ tagName: `v${version}`, isDraft: false, isPrerelease: false }],
      ].map((nodes) => ({ data: { repository: { releases: { nodes } } } })),
    ),
    RELEASE_JSON: JSON.stringify({
      tagName: `v${version}`,
      isDraft: false,
      isPrerelease: options.prerelease ?? false,
      url: `https://github.com/anomalyco/opencode/releases/tag/v${version}`,
    }),
  };
  async function shell(block: string, extra: Record<string, string> = {}) {
    const p = Bun.spawn(["bash", "-e", "-o", "pipefail", "-c", block], {
      cwd: repo,
      env: { ...env, ...extra },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([
      p.exited,
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
    ]);
    return { exitCode, stdout, stderr };
  }
  return { repo, scratch, manifest, output, summary, callLog, shell };
}

async function monitor(version: string, { sdkFailure, crlf }: { sdkFailure?: boolean; crlf?: boolean } = {}) {
  const steps = releaseSteps(crlf ? workflow.replace(/\r?\n/g, "\r\n") : workflow);
  const { repo, scratch, manifest, output, summary, callLog, shell } = await releaseFixture(version, { sdkFailure });
  const release = await shell(steps.release);
  expect(release.exitCode, release.stderr).toBe(0);
  const outputs = Object.fromEntries(
    (await fs.readFile(output, "utf8"))
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
  expect(outputs.version).toBe(version);
  expect(outputs.reviewed).toBe(reviewedVersion);
  const sdk = await shell(steps.sdk, { VERSION: outputs.version! });
  // Supply the Actions outcome expression locally so the report shell sees the SDK result.
  const review = await shell(steps.report, {
    VERSION: outputs.version!,
    REVIEWED: outputs.reviewed!,
    SDK_OUTCOME: sdk.exitCode === 0 ? "success" : "failure",
  });
  const calls: { args: string[]; installed: string; declared: string; lock: string }[] = (
    await fs.readFile(callLog, "utf8")
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(await fs.readFile(join(repo, "package.json"), "utf8")).toBe(manifest);
  expect(await fs.readFile(join(repo, "bun.lock"), "utf8")).toBe(originalLock);
  expect((await fs.readFile(join(repo, ".github/opencode-reviewed-version"), "utf8")).trim()).toBe(reviewedVersion);
  expect((await fs.readdir(scratch)).sort()).toEqual(["opencode-release.json", "opencode-releases.json"]);
  return { sdk, review, calls, summary: await fs.readFile(summary, "utf8") };
}

async function expectResolutionFailure(options: ReleaseOptions, files: readonly string[], exitCode: number) {
  const { release } = releaseSteps(workflow);
  const { output, summary, scratch, shell } = await releaseFixture(nextVersion, options);
  const result = await shell(release);
  // The redirects show which resolver stages were reached, even when a request fails.
  expect((await fs.readdir(scratch)).sort()).toEqual([...files]);
  expect(result.exitCode, result.stderr).toBe(exitCode);
  expect(await fs.readFile(output, "utf8")).toBe("");
  expect(await Bun.file(summary).exists()).toBeFalse();
}

// These literal Bash/Git/jq blocks target the Ubuntu-only maintenance job.
// Product Windows coverage and the platform-independent notifier test remain enabled.
describe.skipIf(process.platform === "win32")("OpenCode stable-release monitoring", () => {
  test("reviewed release uses the exact SDK version and check commands from CRLF YAML", async () => {
    const result = await monitor(reviewedVersion, { crlf: true });
    expect(result.sdk.exitCode).toBe(0);
    expect(result.review.exitCode).toBe(0);
    expect(result.calls.map((call) => call.args)).toEqual([
      ["install", "--ignore-scripts"],
      ["test"],
      ["run", "typecheck"],
      ["run", "test:package"],
    ]);
    expect(result.calls.every((call) => call.installed === reviewedVersion)).toBeTrue();
    expect(
      result.calls.slice(1).every((call) => call.declared === originalSdk && call.lock === originalLock),
    ).toBeTrue();
    expect(result.summary).toContain("SDK checks: success");
    expect(result.summary).toContain(
      `Release: [v${reviewedVersion}](https://github.com/anomalyco/opencode/releases/tag/v${reviewedVersion})`,
    );
    expect(result.summary).toContain("not live-host/model qualification");
    expect(result.review.stdout).not.toContain("::error::");
  });

  test("new stable release requires human review even when SDK checks pass", async () => {
    const result = await monitor(nextVersion);
    expect(result.sdk.exitCode).toBe(0);
    expect(result.review.exitCode).toBe(1);
    expect(result.review.stdout).toContain(`::error::OpenCode ${nextVersion}`);
    expect(result.calls.every((call) => call.installed === nextVersion)).toBeTrue();
    expect(result.summary).toContain("requires human review");
  });

  test("SDK test failure stops later checks and the report records failure", async () => {
    const result = await monitor(reviewedVersion, { sdkFailure: true });
    expect(result.sdk.exitCode).toBe(33);
    expect(result.review.exitCode).toBe(0);
    expect(result.calls.map((call) => call.args)).toEqual([["install", "--ignore-scripts"], ["test"]]);
    expect(result.summary).toContain("SDK checks: failure");
  });

  test.each([
    ["unavailable GitHub response", { unavailable: true }, ["opencode-releases.json"], 22],
    ["explicit prerelease", { prerelease: true }, ["opencode-release.json"], 1],
    ["no matching stable release", { noMatch: true }, ["opencode-releases.json"], 4],
  ] as const)("resolver fails without publishing outputs for %s", async (_scenario, options, files, exitCode) => {
    await expectResolutionFailure(options, files, exitCode);
  });

  test("new release still requires review when its SDK checks fail", async () => {
    const result = await monitor(nextVersion, { sdkFailure: true });
    expect(result.sdk.exitCode).toBe(33);
    expect(result.review.exitCode).toBe(1);
    expect(result.summary).toContain("SDK checks: failure");
    expect(result.summary).toContain("requires human review");
  });
});
