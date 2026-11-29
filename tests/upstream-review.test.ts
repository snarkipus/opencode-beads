import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runSourceCheck } from "../scripts/check-beads-integration";

const baseline = "4a67d0d0288c1b4ee23e17fc896f47616931ba2d";
const candidate = "b".repeat(40);
const baseTree = "c".repeat(40);
const nextTree = "d".repeat(40);
const repository = "gastownhall/beads";
const api = `https://api.github.com/repos/${repository}`;
const script = resolve(import.meta.dir, "../scripts/check-beads-integration.ts");
const inventoryPath = resolve(import.meta.dir, "../docs/claude-code-integration-inventory.json");
const workflowPath = resolve(import.meta.dir, "../.github/workflows/beads-contract.yml");
const packagePath = resolve(import.meta.dir, "../package.json");
const fixtureToken = "fixture-secret-never-print";
const temporaryDirectories: string[] = [];
const testWorkflow = test.skipIf(process.platform === "win32");

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

function blob(path: string, id = "1", mode = "100644") {
  return { path, type: "blob", mode, sha: id.repeat(40) };
}

const entries = [
  blob("plugins/beads/edit.md"),
  blob("plugins/beads/delete.md", "2"),
  blob("plugins/beads/old.md", "3"),
  blob("internal/templates/skills/beads/SKILL.md", "4"),
  blob("cmd/bd/prime.go", "5"),
  blob(".claude-plugin/marketplace.json", "6"),
];
const inventory = {
  marketplace_main: {
    repository,
    commit: baseline,
    default_branch: "main",
    files: entries.map(({ path, sha }) => ({ path, git_blob: sha })),
  },
};

/** GitHub-shaped responses; no tag or local adaptation bytes enter the comparison. */
function responses(next = entries, before = entries, reviewedCommit = baseline): Record<string, unknown> {
  return {
    [api]: { default_branch: "main" },
    [`${api}/commits/main`]: { sha: candidate, commit: { tree: { sha: nextTree } } },
    [`${api}/commits/${reviewedCommit}`]: { sha: reviewedCommit, commit: { tree: { sha: baseTree } } },
    [`${api}/git/trees/${baseTree}?recursive=1`]: { sha: baseTree, truncated: false, tree: before },
    [`${api}/git/trees/${nextTree}?recursive=1`]: { sha: nextTree, truncated: false, tree: next },
  };
}

function fixtureFetch(data: Record<string, unknown>, calls: string[] = []) {
  return async (url: string) => {
    calls.push(url);
    if (!(url in data)) throw new Error("Unexpected fixture request");
    return new Response(JSON.stringify(data[url]), { status: 200 });
  };
}

async function run(data = responses(), sourceInventory: unknown = inventory) {
  const result = await runSourceCheck(sourceInventory, fixtureFetch(data));
  return { ...result, report: JSON.parse(result.stdout) };
}

/** Stage the real CLI and its inventory so a regression cannot edit the checkout through these paths. */
async function cliFixture() {
  const directory = await fs.mkdtemp(join(tmpdir(), "oc-upstream-entrypoint-"));
  temporaryDirectories.push(directory);
  await fs.mkdir(join(directory, "scripts"));
  await fs.mkdir(join(directory, "docs"));
  const actualInventory = await fs.readFile(inventoryPath, "utf8");
  const actualPackage = await fs.readFile(packagePath, "utf8");
  const inventoryCopy = join(directory, "docs/claude-code-integration-inventory.json");
  const packageCopy = join(directory, "package.json");
  await fs.copyFile(script, join(directory, "scripts/check-beads-integration.ts"));
  await fs.writeFile(inventoryCopy, actualInventory);
  await fs.writeFile(packageCopy, actualPackage);
  return { directory, actualInventory, actualPackage, inventoryCopy, packageCopy };
}

function runChild(command: string[], directory: string, env: Record<string, string> = {}) {
  const systemRoot = process.platform === "win32" ? process.env.SystemRoot : undefined;
  return Bun.spawnSync(command, {
    cwd: directory,
    env: { PATH: directory, GH_TOKEN: fixtureToken, ...(systemRoot ? { SystemRoot: systemRoot } : {}), ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
}

/** Parse the actual job with Bun's YAML parser, then run its two shell blocks with an offline Bun shim. */
async function runWorkflow(
  workflowText: string,
  fixture: Awaited<ReturnType<typeof cliFixture>>,
  data: Record<string, unknown>,
) {
  const workflow = Bun.YAML.parse(workflowText) as { jobs: Record<string, { steps: Array<{ run?: string }> }> };
  const blocks = workflow.jobs["source-comparison"]?.steps.flatMap(({ run }) => (run ? [run] : []));
  const [collect, summarize] = blocks ?? [];
  if (blocks?.length !== 2 || !collect || !summarize) throw new Error("Expected collector and summary shell blocks");

  const { directory } = fixture;
  const bash = Bun.which("bash");
  const cat = Bun.which("cat");
  if (!bash || !cat) throw new Error("Workflow fixture requires bash and cat");
  const bin = await fs.mkdtemp(join(directory, "bin-"));
  await fs.symlink(cat, join(bin, "cat"));
  const preload = join(bin, "fetch.ts");
  await fs.writeFile(
    preload,
    `
const data = ${JSON.stringify(data)};
globalThis.fetch = async (url) => {
  if (!Object.hasOwn(data, String(url))) throw new Error("Unexpected fixture request");
  return new Response(JSON.stringify(data[String(url)]), { status: 200 });
};
`,
  );
  await fs.writeFile(
    join(bin, "bun"),
    '#!/bin/sh\nexec "$BUN_EXECUTABLE" --no-env-file --preload "$FETCH_PRELOAD" "$@"\n',
    { mode: 0o700 },
  );
  const summaryPath = join(bin, "summary.md");
  const env = {
    PATH: bin,
    RUNNER_TEMP: bin,
    GITHUB_STEP_SUMMARY: summaryPath,
    BUN_EXECUTABLE: process.execPath,
    FETCH_PRELOAD: preload,
  };
  const collected = runChild([bash, "-e", "-c", collect], directory, env);
  const exitCode = collected.exitCode;
  const stdout = await fs.readFile(join(bin, "beads-source.json"), "utf8");
  expect(await fs.readFile(join(bin, "beads-source.exit"), "utf8")).toBe(`${exitCode}\n`);

  const reporting = runChild([bash, "-e", "-c", summarize], directory, env);
  expect(reporting.exitCode, reporting.stderr.toString()).toBe(0);
  const summary = await fs.readFile(summaryPath, "utf8");
  expect(summary).toContain(`Collector exit status: ${exitCode}`);
  expect(summary).toContain(stdout);
  for (const output of [stdout, summary]) {
    expect(output).not.toMatch(/::(?:error|warning)::/);
    expect(output).not.toContain(fixtureToken);
  }
  expect((await fs.readdir(bin)).sort()).toEqual([
    "beads-source.exit",
    "beads-source.json",
    "bun",
    "cat",
    "fetch.ts",
    "summary.md",
  ]);
  return { exitCode, stdout, stderr: collected.stderr.toString(), report: JSON.parse(stdout) };
}

function reviewedTree(actualInventory: string) {
  const main = JSON.parse(actualInventory).marketplace_main as {
    commit: string;
    files: Array<{ path: string; git_blob: string }>;
  };
  const selected = main.files.map(({ path, git_blob }) => ({ path, sha: git_blob, type: "blob", mode: "100644" }));
  return { main, selected };
}

describe("advisory marketplace MAIN source collector", () => {
  test("unchanged selection succeeds despite unrelated paths and prefix noise", async () => {
    const result = await run(
      responses([
        ...entries,
        blob("README.md", "7"),
        blob("plugins/beads-extra/noise.md", "8"),
        blob("internal/templates/skills/beads-other/noise.md", "9"),
      ]),
    );
    expect(result.exitCode).toBe(0);
    expect(result.report.kind).toBe("completed");
    expect(result.report.status).toBe("unchanged");
    expect(result.report.level).toBe("info");
    expect(result.report.changes).toEqual([]);
    expect(result.report.selectedFiles).toEqual({ baseline: 6, candidate: 6 });
  });

  test("complete membership detects add/delete/edit/exact rename and support edits, sorted and repeatable", async () => {
    const next = [
      blob("plugins/beads/new.md", "3"),
      blob("plugins/beads/edit.md", "7"),
      blob("plugins/beads/added.md", "8"),
      blob("internal/templates/skills/beads/SKILL.md", "4", "100755"),
      blob("cmd/bd/prime.go", "9"),
      entries[5]!,
    ];
    const data = responses(next);
    const result = await run(data);
    expect(result.exitCode).toBe(0);
    expect(result.report.status).toBe("changed");
    expect(
      result.report.changes.map((c: { kind: string; path: string; previousPath?: string }) => [
        c.kind,
        c.path,
        c.previousPath ?? null,
      ]),
    ).toEqual([
      ["edited", "cmd/bd/prime.go", null],
      ["edited", "internal/templates/skills/beads/SKILL.md", null],
      ["added", "plugins/beads/added.md", null],
      ["deleted", "plugins/beads/delete.md", null],
      ["edited", "plugins/beads/edit.md", null],
      ["renamed", "plugins/beads/new.md", "plugins/beads/old.md"],
    ]);
    expect(result.report.baselineCommit).toBe(baseline);
    expect(result.report.candidateCommit).toBe(candidate);
    expect(result.report.reviewUrl).toContain(`${baseline}..${candidate}`);
    for (const change of result.report.changes) {
      const web = `https://github.com/${repository}/blob`;
      expect(change.beforeUrl).toBe(
        change.kind === "added" ? undefined : `${web}/${baseline}/${change.previousPath ?? change.path}`,
      );
      expect(change.afterUrl).toBe(change.kind === "deleted" ? undefined : `${web}/${candidate}/${change.path}`);
    }
    expect((await run(responses([...next].reverse()))).stdout).toBe(result.stdout);
    expect((await run(data)).stdout).toBe(result.stdout);
    expect(inventory.marketplace_main.commit).toBe(baseline);
  });

  test("resolves the actual default branch and immutable candidate only once", async () => {
    const data = responses();
    data[api] = { default_branch: "development" };
    data[`${api}/commits/development`] = data[`${api}/commits/main`];
    delete data[`${api}/commits/main`];
    const calls: string[] = [];
    const result = await runSourceCheck(inventory, fixtureFetch(data, calls));
    expect(result.exitCode).toBe(0);
    expect(calls.filter((url) => url.endsWith("/commits/development"))).toHaveLength(1);
    expect(calls).toHaveLength(5);
    expect(calls.some((url) => /tags|releases|compare/.test(url))).toBeFalse();
  });

  test("reads an explicitly revised reviewed inventory without advancing the original baseline", async () => {
    const reviewedInventory = structuredClone(inventory);
    reviewedInventory.marketplace_main.commit = candidate;
    const calls: string[] = [];
    const result = await runSourceCheck(reviewedInventory, fixtureFetch(responses(), calls));
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).baselineCommit).toBe(candidate);
    expect(JSON.parse(result.stdout).status).toBe("unchanged");
    expect(calls).toHaveLength(3);
    expect(inventory.marketplace_main.commit).toBe(baseline);
    expect(reviewedInventory.marketplace_main.commit).toBe(candidate);
  });

  test("incomplete, malformed or failed retrieval is unavailable, never unchanged", async () => {
    const treeUrl = `${api}/git/trees/${nextTree}?recursive=1`;
    const incompleteTree = /tree identity, completeness or entries/i;
    for (const [invalid, error] of [
      [{ sha: nextTree, truncated: true, tree: entries }, incompleteTree],
      [{ sha: nextTree, tree: entries }, incompleteTree],
      [{ sha: nextTree, truncated: false }, incompleteTree],
      [{ sha: baseTree, truncated: false, tree: entries }, incompleteTree],
      [{ sha: nextTree, truncated: false, tree: [{ path: "plugins/beads/x", type: "blob" }] }, /immutable Git SHA/],
      [{ sha: nextTree, truncated: false, tree: [blob("plugins/beads/x", "1", "invalid")] }, /type\/mode/],
      [{ sha: nextTree, truncated: false, tree: [...entries, entries[0]] }, /duplicate tree path/i],
    ] as const) {
      const data = responses();
      data[treeUrl] = invalid;
      const result = await run(data);
      expect(result.exitCode).toBe(2);
      expect(result.report).toMatchObject({ kind: "unavailable", error: expect.stringMatching(error) });
      expect(result.report.status).toBeUndefined();
      expect(result.report.changes).toBeUndefined();
    }
    for (const [fetchSource, error] of [
      [async () => new Response('{"message":"denied"}', { status: 403 }), /HTTP 403/],
      [async () => new Response("not JSON"), /not valid JSON/],
      [
        async () => {
          throw new Error(fixtureToken);
        },
        /retrieval unavailable/,
      ],
      [fixtureFetch({ [api]: {} }), /missing default branch/i],
    ] as const) {
      const result = await runSourceCheck(inventory, fetchSource);
      expect(result.exitCode).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({ kind: "unavailable", error: expect.stringMatching(error) });
      expect(result.stdout).not.toContain(fixtureToken);
    }
    const missingBaseline = responses();
    missingBaseline[`${api}/git/trees/${baseTree}?recursive=1`] = { sha: baseTree, truncated: false, tree: [] };
    const baselineFailure = await run(missingBaseline);
    expect(baselineFailure.exitCode).toBe(2);
    expect(baselineFailure.report.error).toMatch(/does not match reviewed inventory/);
    const missingCommit = responses();
    missingCommit[`${api}/commits/main`] = { sha: candidate };
    const commitFailure = await run(missingCommit);
    expect(commitFailure.exitCode).toBe(2);
    expect(commitFailure.report.error).toMatch(/malformed record/);

    const inventoryFailure = await run(responses(), {
      marketplace_main: { ...inventory.marketplace_main, commit: "main" },
    });
    expect(inventoryFailure.exitCode).toBe(2);
    expect(inventoryFailure.report.error).toMatch(/immutable Git SHA/);
  });

  testWorkflow("actual workflow parses CRLF YAML and reports an unchanged comparison", async () => {
    const workflow = await fs.readFile(workflowPath, "utf8");
    const fixture = await cliFixture();
    const { main, selected } = reviewedTree(fixture.actualInventory);
    const result = await runWorkflow(
      workflow.replace(/\r?\n/g, "\r\n"),
      fixture,
      responses(selected, selected, main.commit),
    );
    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.report.kind).toBe("completed");
    expect(result.report.status).toBe("unchanged");
  });

  testWorkflow("workflow reports MAIN changes as informational and incomplete retrieval as unavailable", async () => {
    const workflow = await fs.readFile(workflowPath, "utf8");
    const fixture = await cliFixture();
    const { main, selected } = reviewedTree(fixture.actualInventory);
    expect(main.commit).toBe(baseline);
    expect(main.files.find(({ path }) => path === "LICENSE")?.git_blob).toBe(
      "2a187917a0b9e8ea3ab3db2d9e60649f0e2e4ea5",
    );
    const data = responses([...selected, blob("plugins/beads/new-main-work.md", "a")], selected, main.commit);
    const changed = await runWorkflow(workflow, fixture, data);
    expect(changed.exitCode, changed.stderr).toBe(0);
    expect(changed.report).toMatchObject({
      kind: "completed",
      status: "changed",
      channel: "development-source",
      level: "info",
    });
    expect(changed.stderr).toBe("");
    expect(changed.report).not.toHaveProperty("compatible");
    expect(changed.report).not.toHaveProperty("taggedRelease");
    expect((await runWorkflow(workflow, fixture, data)).stdout).toBe(changed.stdout);

    data[`${api}/git/trees/${nextTree}?recursive=1`] = { sha: nextTree, truncated: true, tree: selected };
    const unavailable = await runWorkflow(workflow, fixture, data);
    expect(unavailable.exitCode).toBe(2);
    expect(unavailable.report.kind).toBe("unavailable");
    expect(unavailable.report.error).toMatch(/truncated/);
    expect(unavailable.report.status).toBeUndefined();
    expect(unavailable.stderr).toBe("");
    expect(await fs.readFile(fixture.inventoryCopy, "utf8")).toBe(fixture.actualInventory);
    expect(await fs.readFile(fixture.packageCopy, "utf8")).toBe(fixture.actualPackage);
  });

  test("actual CLI rejects baseline advancement before making a request", async () => {
    const fixture = await cliFixture();
    const preload = join(fixture.directory, "fetch.ts");
    const requestMarker = join(fixture.directory, "request");
    await fs.writeFile(
      preload,
      `globalThis.fetch = async () => {
        await Bun.write(${JSON.stringify(requestMarker)}, "unexpected request");
        throw new Error("Unexpected fixture request");
      };`,
    );
    const result = runChild(
      [
        process.execPath,
        "--no-env-file",
        "--preload",
        preload,
        join(fixture.directory, "scripts", "check-beads-integration.ts"),
        "--advance-baseline",
        candidate,
      ],
      fixture.directory,
    );
    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout.toString())).toMatchObject({
      kind: "unavailable",
      error: expect.stringContaining("invalid arguments"),
    });
    expect(await fs.exists(requestMarker)).toBeFalse();
    expect(await fs.readFile(fixture.inventoryCopy, "utf8")).toBe(fixture.actualInventory);
    expect(await fs.readFile(fixture.packageCopy, "utf8")).toBe(fixture.actualPackage);
  });
});
