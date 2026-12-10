import { afterEach, describe, expect, test } from "bun:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  inspectReleaseArchive,
  prepareReleaseArchive,
  releaseOutputPath,
  releaseChannel,
  validateReleaseMetadata,
  verifyReleaseArchive,
} from "../scripts/packaging/release";

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporaryDirectories: string[] = [];
const packageManifest = JSON.parse(await fs.readFile(join(projectDirectory, "package.json"), "utf8")) as {
  name: string;
  version: string;
};

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })),
  );
});

async function scratch(label: string) {
  const directory = await fs.mkdtemp(join(tmpdir(), `opencode-beads-${label}-`));
  temporaryDirectories.push(directory);
  return directory;
}

async function metadataFixture(version = "1.2.3"): Promise<string> {
  const directory = await scratch("release-metadata");
  await fs.writeFile(join(directory, "package.json"), JSON.stringify({ name: "@scope/package", version }));
  await fs.writeFile(join(directory, "CHANGELOG.md"), `## [${version}]\n`);
  await fs.writeFile(join(directory, "README.md"), `bunx @scope/package@${version} init\n`);
  return directory;
}

function tempEnv(directory: string) {
  return { TMPDIR: directory, TEMP: directory, TMP: directory };
}

async function run(command: string[], cwd: string, env: Record<string, string> = {}) {
  const child = Bun.spawn(command, {
    cwd,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

function runPackagingScript(script: "release" | "test-package", args: string[], cwd: string, temp: string) {
  // These rejection paths should never need an installer or any other external command.
  return run(
    [process.execPath, "--no-env-file", join(projectDirectory, `scripts/packaging/${script}.ts`), ...args],
    cwd,
    { ...tempEnv(temp), PATH: temp },
  );
}

describe("malformed smoke CLI options", () => {
  const digest = "a".repeat(64);
  for (const [name, args, error] of [
    ["archive without digest", ["--archive", "package.tgz"], /provided together/],
    ["digest without archive", ["--sha256", digest], /provided together/],
    ["missing archive value", ["--archive"], /argument missing/i],
    ["empty archive value", ["--archive=", "--sha256", digest], /file path/],
    ["empty digest", ["--archive", "package.tgz", "--sha256="], /64 hexadecimal digits/],
    ["non-hex digest", ["--archive", "package.tgz", "--sha256", "z".repeat(64)], /64 hexadecimal digits/],
    ["short digest", ["--archive", "package.tgz", "--sha256", "a".repeat(63)], /64 hexadecimal digits/],
    ["duplicate archive", ["--archive", "package.tgz", "--archive", "other.tgz", "--sha256", digest], /at most once/],
    ["unknown option", ["--archve", "package.tgz"], /unknown option/i],
    ["positional argument", ["package.tgz"], /unexpected|positional/i],
  ] as const) {
    test(name, async () => {
      // Bun may create its own "bun" directory before the script starts.
      const root = await scratch("smoke-options");
      const result = await runPackagingScript("test-package", [...args], root, root);
      expect(result.code).toBe(1);
      expect(result.stderr).toMatch(error);
      expect((await fs.readdir(root)).filter((entry) => entry !== "bun")).toEqual([]);
    });
  }
});

describe("release artifact identity", () => {
  test("emits an explicit local archive path for npm", () => {
    expect(releaseOutputPath(projectDirectory, join(projectDirectory, "release-artifacts", "package.tgz"))).toBe(
      "./release-artifacts/package.tgz",
    );
    expect(releaseOutputPath(projectDirectory, join(projectDirectory, "..", "package.tgz"))).toBe("../package.tgz");
  });

  test("rejects tag, changelog, and README version mismatches", async () => {
    const tag = await metadataFixture();
    await expect(validateReleaseMetadata(tag, "v1.2.4")).rejects.toThrow("does not match package version");

    const changelog = await metadataFixture();
    await fs.writeFile(join(changelog, "CHANGELOG.md"), "## [1.2.2]\n");
    await expect(validateReleaseMetadata(changelog, "v1.2.3")).rejects.toThrow("has no release heading");

    const readme = await metadataFixture();
    await fs.writeFile(join(readme, "README.md"), "bunx @scope/package@1.2.2 init\n");
    await expect(validateReleaseMetadata(readme, "v1.2.3")).rejects.toThrow("expected 1.2.3");
  });

  test("routes stable and beta releases explicitly and refuses conflicting channel metadata", async () => {
    expect(releaseChannel("1.2.3")).toEqual({ distTag: "latest", prerelease: false });
    expect(releaseChannel("1.1.0-beta.1")).toEqual({ distTag: "next", prerelease: true });
    const directory = await metadataFixture();
    await expect(
      validateReleaseMetadata(directory, "v1.2.3", { distTag: "latest", prerelease: false }),
    ).resolves.toMatchObject({ version: "1.2.3" });
    await expect(validateReleaseMetadata(directory, "v1.2.3", { distTag: "next", prerelease: true })).rejects.toThrow(
      "channel",
    );
    const beta = await metadataFixture("1.1.0-beta.1");
    await fs.appendFile(join(beta, "README.md"), "or install @scope/package@next\n");
    await expect(
      validateReleaseMetadata(beta, "v1.1.0-beta.1", { distTag: "next", prerelease: true }),
    ).resolves.toMatchObject({ version: "1.1.0-beta.1" });
    for (const metadata of [
      { distTag: "latest", prerelease: true },
      { distTag: "next", prerelease: false },
    ]) {
      await expect(validateReleaseMetadata(beta, "v1.1.0-beta.1", metadata)).rejects.toThrow("channel");
    }
    const rc = await metadataFixture("1.1.0-rc.1");
    await expect(validateReleaseMetadata(rc, "v1.1.0-rc.1")).rejects.toThrow("Unsupported release channel");
  });

  test("prepare CLI refuses missing, invalid, or conflicting prerelease flags before producing an archive", async () => {
    const directory = await metadataFixture();
    for (const flag of [[], ["--prerelease", "yes"], ["--prerelease", "true"]]) {
      const result = await runPackagingScript(
        "release",
        ["prepare", "--tag", "v1.2.3", "--output", "out", ...flag],
        directory,
        directory,
      );
      expect(result.code).toBe(1);
      expect(result.stderr).toMatch(/prerelease|channel/);
      expect(await fs.exists(join(directory, "out"))).toBeFalse();
    }
  });

  test("allows only the pinned 0.8.0 removal command as a legacy README reference", async () => {
    const directory = await metadataFixture();
    await fs.writeFile(
      join(directory, "README.md"),
      "install @scope/package@1.2.3\nbunx @scope/package@0.8.0 remove\n",
    );
    await expect(validateReleaseMetadata(directory, "v1.2.3")).resolves.toEqual({
      name: "@scope/package",
      version: "1.2.3",
    });

    await fs.appendFile(join(directory, "README.md"), "bunx @scope/package@0.8.0 update\n");
    await expect(validateReleaseMetadata(directory, "v1.2.3")).rejects.toThrow("references @scope/package@0.8.0");

    const modifiedRemoval = await metadataFixture();
    await fs.appendFile(join(modifiedRemoval, "README.md"), "bunx @scope/package@0.8.0 remove --global\n");
    await expect(validateReleaseMetadata(modifiedRemoval, "v1.2.3")).rejects.toThrow("references @scope/package@0.8.0");
  });

  async function checkArchiveIdentity() {
    const root = await scratch("release");
    const capstoneArchive = process.env.CAPSTONE_ARCHIVE;
    const capstoneSha256 = process.env.CAPSTONE_SHA256;
    if ((capstoneArchive !== undefined || capstoneSha256 !== undefined) && (!capstoneArchive || !capstoneSha256)) {
      throw new Error("CAPSTONE_ARCHIVE and CAPSTONE_SHA256 must be provided together");
    }
    const archiveName = `${packageManifest.name.slice(1).replace("/", "-")}-${packageManifest.version}.tgz`;
    const tag = `v${packageManifest.version}`;
    const output = join(root, "out");
    const changelog = await fs.readFile(join(projectDirectory, "CHANGELOG.md"), "utf8");
    const hasReleaseHeading = changelog.split(/\r?\n/).includes(`## [${packageManifest.version}]`);
    if (!hasReleaseHeading) {
      await expect(prepareReleaseArchive(projectDirectory, tag, output)).rejects.toThrow("has no release heading");
      expect(await fs.exists(output)).toBeFalse();
    }
    const prepared = await (async () => {
      if (capstoneArchive && capstoneSha256) {
        return verifyReleaseArchive(projectDirectory, capstoneArchive, capstoneSha256);
      }
      if (hasReleaseHeading) return prepareReleaseArchive(projectDirectory, tag, output);
      // An unreleased manifest can be packed and inspected without changing publication metadata.
      await fs.mkdir(output);
      const pack = await run(["bun", "pm", "pack", "--destination", output, "--quiet"], projectDirectory);
      expect(pack.code, pack.stderr).toBe(0);
      return inspectReleaseArchive(projectDirectory, join(output, archiveName));
    })();
    expect(basename(prepared.path)).toBe(archiveName);
    expect(prepared.sha256).toMatch(/^[a-f0-9]{64}$/);

    await expect(verifyReleaseArchive(projectDirectory, prepared.path, prepared.sha256)).resolves.toEqual(prepared);

    const changed = join(root, "changed.tgz");
    await fs.copyFile(prepared.path, changed);
    await fs.appendFile(changed, "changed");
    await expect(verifyReleaseArchive(projectDirectory, changed, prepared.sha256)).rejects.toThrow(
      "Release archive digest changed",
    );

    const smokeScratch = join(root, "smoke-scratch");
    await fs.mkdir(smokeScratch);
    const rejectedSmoke = await runPackagingScript(
      "test-package",
      ["--archive", changed, "--sha256", prepared.sha256],
      smokeScratch,
      smokeScratch,
    );
    expect(rejectedSmoke.code).toBe(1);
    expect(rejectedSmoke.stderr).toContain("Provided archive checksum differs");
    expect((await fs.readdir(smokeScratch)).filter((entry) => entry !== "bun")).toEqual([]);

    const unpacked = join(root, "unpacked");
    await fs.mkdir(unpacked);
    const extract = await run(["tar", "-xzf", prepared.path, "package"], unpacked);
    expect(extract.code, extract.stderr).toBe(0);
    await fs.writeFile(join(unpacked, "review-note.txt"), "Release inventory fixture\n");
    const extraFileArchive = join(root, "extra-file.tgz");
    const repack = await run(["tar", "-czf", extraFileArchive, "package", "review-note.txt"], unpacked);
    expect(repack.code, repack.stderr).toBe(0);
    const extraFileDigest = createHash("sha256")
      .update(await fs.readFile(extraFileArchive))
      .digest("hex");
    await expect(verifyReleaseArchive(projectDirectory, extraFileArchive, extraFileDigest)).rejects.toThrow(
      "Release archive inventory differs",
    );

    const npmDirectory = join(root, "npm-pack-rehearsal");
    await fs.mkdir(npmDirectory);
    const npmPack = await run(
      [
        "npm",
        "pack",
        prepared.path,
        "--dry-run",
        "--json",
        "--ignore-scripts",
        "--offline",
        "--cache",
        join(npmDirectory, "cache"),
        "--userconfig",
        join(npmDirectory, "user.npmrc"),
        "--globalconfig",
        join(npmDirectory, "global.npmrc"),
      ],
      npmDirectory,
      tempEnv(npmDirectory),
    );
    expect(npmPack.code, npmPack.stderr).toBe(0);
    type NpmPackReport = {
      id: string;
      name: string;
      version: string;
      filename: string;
      entryCount: number;
      files: Array<{ path: string }>;
    };
    // npm <= 11 prints an array of reports; npm 12 prints an object keyed by package name.
    const npmPackJson = JSON.parse(npmPack.stdout) as NpmPackReport[] | Record<string, NpmPackReport>;
    const npmReports = Array.isArray(npmPackJson) ? npmPackJson : Object.values(npmPackJson);
    expect(npmReports).toHaveLength(1);
    const npmReport = npmReports[0];
    expect(npmReport?.id).toBe(`${packageManifest.name}@${packageManifest.version}`);
    expect(npmReport?.name).toBe(packageManifest.name);
    expect(npmReport?.version).toBe(packageManifest.version);
    expect(npmReport?.filename).toBe(basename(prepared.path));

    const tar = await run(["tar", "-tzf", prepared.path], projectDirectory);
    expect(tar.code, tar.stderr).toBe(0);
    const archiveFiles = tar.stdout
      .split(/\r?\n/)
      .filter((entry) => entry.startsWith("package/") && !entry.endsWith("/"))
      .map((entry) => entry.slice("package/".length));
    expect(npmReport?.entryCount).toBe(archiveFiles.length);
    expect(npmReport?.files.map(({ path }) => path).sort()).toEqual(archiveFiles.sort());
  }

  // First offline npm pack took 22 s on Windows; the diagnostic run did not reproduce the timeout.
  // https://github.com/snarkipus/opencode-beads/actions/runs/47367326167
  // If it recurs, investigate first-use pack overhead rather than increasing this budget again.
  test(
    "checks the local or supplied archive digest, inventory, and npm pack report",
    checkArchiveIdentity,
    process.platform === "win32" ? 60_000 : 30_000,
  );

  test("rejects malformed archive inventory", async () => {
    const root = await scratch("release-malformed");
    const packageDirectory = join(root, "package");
    await fs.mkdir(packageDirectory);
    await fs.writeFile(
      join(packageDirectory, "package.json"),
      JSON.stringify({ name: "@snarkipus/opencode-beads", version: "0.7.0" }),
    );
    const archive = join(root, "malformed.tgz");
    const tar = await run(["tar", "-czf", archive, "package"], root);
    expect(tar.code, tar.stderr).toBe(0);

    await expect(inspectReleaseArchive(projectDirectory, archive)).rejects.toThrow("Release archive inventory differs");
  });
});

type WorkflowStep = {
  id?: string;
  uses?: string;
  run?: string;
  shell?: string;
  if?: string;
  "continue-on-error"?: boolean;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
};

type Workflow = {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      defaults?: { run?: { shell?: string } };
      steps: WorkflowStep[];
    }
  >;
  defaults?: { run?: { shell?: string } };
};

async function readWorkflow(name: string) {
  return Bun.YAML.parse(await fs.readFile(join(projectDirectory, ".github/workflows", name), "utf8")) as Workflow;
}

function shellLines(step: WorkflowStep) {
  return (step.run ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

function findStep(steps: WorkflowStep[], description: string, matches: (step: WorkflowStep) => boolean) {
  const found = steps.filter(matches);
  expect(found, description).toHaveLength(1);
  assert(found[0], description);
  return found[0];
}

// Inspect YAML bindings and local command text without running Actions or workflow shell blocks.
describe("static workflow wiring", () => {
  test("binds the prepared archive to smoke, attestation, upload, and guarded npm publication", async () => {
    const workflow = await readWorkflow("release.yml");
    const job = workflow.jobs.publish;
    assert(job, "Expected the release publish job");
    const { steps } = job;
    const prepare = findStep(steps, "archive producer", (step) => step.id === "package");
    const smoke = findStep(steps, "prepared archive smoke check", (step) => /test-package\.ts/.test(step.run ?? ""));
    const attest = findStep(
      steps,
      "artifact attestation",
      (step) => step.uses?.startsWith("actions/attest-build-provenance@") === true,
    );
    const upload = findStep(steps, "release upload", (step) =>
      shellLines(step).some((line) => line.startsWith("gh release upload ")),
    );
    const publish = findStep(steps, "npm publication", (step) =>
      shellLines(step).some((line) => /^npm publish\b/.test(line)),
    );

    const archive = "${{ steps.package.outputs.archive }}";
    const digest = "${{ steps.package.outputs.sha256 }}";
    const release = {
      RELEASE_TAG: "${{ github.event.release.tag_name }}",
      RELEASE_PRERELEASE: "${{ github.event.release.prerelease }}",
    };
    expect(prepare.env).toMatchObject(release);
    expect(shellLines(prepare)).toEqual([
      'bun scripts/packaging/release.ts prepare --tag "$RELEASE_TAG" --prerelease "$RELEASE_PRERELEASE" --output release-artifacts',
    ]);
    expect(smoke.env).toMatchObject({ ARCHIVE: archive, ARCHIVE_SHA256: digest });
    expect(shellLines(smoke)).toEqual([
      'bun scripts/packaging/test-package.ts --archive "$ARCHIVE" --sha256 "$ARCHIVE_SHA256"',
    ]);
    expect(steps.indexOf(smoke)).toBeGreaterThan(steps.indexOf(prepare));
    for (const consumer of [attest, upload, publish]) {
      expect(steps.indexOf(consumer)).toBeGreaterThan(steps.indexOf(smoke));
    }
    for (const step of [prepare, smoke, attest, upload, publish]) {
      expect(step.if).toBeUndefined();
      expect(step["continue-on-error"] ?? false).toBe(false);
    }
    expect(attest.with).toMatchObject({ "subject-path": archive });
    expect(upload.env).toMatchObject({ ARCHIVE: archive, RELEASE_TAG: release.RELEASE_TAG });
    expect(shellLines(upload)).toEqual(['gh release upload "$RELEASE_TAG" "$ARCHIVE"']);
    expect(publish.env).toMatchObject({
      ...release,
      ARCHIVE: archive,
      ARCHIVE_SHA256: digest,
      DIST_TAG: "${{ steps.package.outputs.dist_tag }}",
    });
    expect(shellLines(publish)).toEqual([
      'bun scripts/packaging/release.ts verify --archive "$ARCHIVE" --sha256 "$ARCHIVE_SHA256" --tag "$RELEASE_TAG" --dist-tag "$DIST_TAG" --prerelease "$RELEASE_PRERELEASE"',
      'npm publish "$ARCHIVE" --access public --tag "$DIST_TAG"',
    ]);
    // These Actions shells fail the step if the verification command exits nonzero.
    const publishShell = publish.shell ?? job.defaults?.run?.shell ?? workflow.defaults?.run?.shell;
    expect(publishShell ?? "bash").toMatch(/^(bash|sh)$/);
  });

  test("configures trusted publishing in the release job", async () => {
    const workflow = await readWorkflow("release.yml");
    const job = workflow.jobs.publish;
    assert(job, "Expected the release publish job");
    const node = findStep(job.steps, "Node setup", (step) => step.uses?.startsWith("actions/setup-node@") === true);
    const bun = findStep(job.steps, "Bun setup", (step) => step.uses?.startsWith("oven-sh/setup-bun@") === true);
    const npm = findStep(job.steps, "npm installation", (step) =>
      shellLines(step).some((line) => line.startsWith("npm install --global npm@")),
    );
    const publish = findStep(job.steps, "npm publication", (step) =>
      shellLines(step).some((line) => /^npm publish\b/.test(line)),
    );
    expect(node.with).toMatchObject({
      "node-version": "24",
      "registry-url": "https://registry.npmjs.org",
      "package-manager-cache": false,
    });
    expect(bun.with?.["no-cache"]).toBe(true);
    expect(npm.run).toMatch(/^npm install --global npm@11\.10\.1(?:\s+#.*)?\s*$/);
    expect(job.steps.indexOf(node)).toBeLessThan(job.steps.indexOf(npm));
    expect(job.steps.indexOf(npm)).toBeLessThan(job.steps.indexOf(publish));
    expect((job.permissions ?? workflow.permissions)?.["id-token"]).toBe("write");
    expect(JSON.stringify(workflow)).not.toMatch(/\b(?:NPM_TOKEN|NODE_AUTH_TOKEN)\b/);
  });

  test("keeps the source comparison independent and wires its summary to run after failure", async () => {
    const workflow = await readWorkflow("beads-contract.yml");
    expect(workflow.on).toHaveProperty("schedule");
    expect(workflow.on).toHaveProperty("workflow_dispatch");
    const { contract, "source-comparison": source } = workflow.jobs;
    assert(contract && source, "Expected separate CLI contract and source comparison jobs");
    expect(JSON.stringify(workflow)).not.toMatch(/"(?:needs|continue-on-error)":|"(?:issues|checks)":"write"/);
    expect(workflow.permissions?.contents).toBe("read");
    expect(contract.steps.some((step) => step.run?.includes("./scripts/install-bd.sh"))).toBeTrue();
    expect(contract.steps).toContainEqual(expect.objectContaining({ name: "Require review of new Beads releases" }));

    const collect = findStep(source.steps, "source collector", (step) =>
      shellLines(step).some((line) => line.startsWith("bun scripts/check-beads-integration.ts ")),
    );
    const summary = findStep(source.steps, "source summary", (step) =>
      shellLines(step).some((line) => line.includes('>> "$GITHUB_STEP_SUMMARY"')),
    );
    expect(collect.if).toBeUndefined();
    expect(shellLines(collect)).toEqual([
      "status=0",
      'bun scripts/check-beads-integration.ts > "$RUNNER_TEMP/beads-source.json" || status=$?',
      `printf '%s\\n' "$status" > "$RUNNER_TEMP/beads-source.exit"`,
      'exit "$status"',
    ]);
    expect(source.steps.indexOf(summary)).toBeGreaterThan(source.steps.indexOf(collect));
    const condition = summary.if?.trim().replace(/^\$\{\{\s*|\s*\}\}$/g, "");
    expect(condition).toMatch(/^always\s*\(\s*\)$/);
    expect(summary.run).toContain("Comparison unavailable: collector did not finish.");
    expect(source.steps.map((step) => step.run ?? "").join("\n")).not.toMatch(
      /install-bd|test:bd-contract|::(?:error|warning)::/,
    );
    for (const name of ["ci.yml", "release.yml"]) {
      expect(JSON.stringify(await readWorkflow(name))).not.toMatch(/source-comparison|beads-contract\.yml/);
    }
  });

  test("pins workflow actions and disables credential persistence at checkout", async () => {
    for (const name of ["ci.yml", "release.yml", "beads-contract.yml"]) {
      const workflow = await readWorkflow(name);
      const actions = Object.values(workflow.jobs).flatMap(({ steps }) => steps.filter((step) => step.uses));
      const checkouts = actions.filter((step) => step.uses?.startsWith("actions/checkout@"));
      expect(checkouts.length, name).toBeGreaterThan(0);
      for (const action of actions) {
        expect(action.uses, name).toMatch(/@\b[a-f0-9]{40}$/);
      }
      for (const checkout of checkouts) {
        expect(checkout.with?.["persist-credentials"], name).toBe(false);
      }
    }
    const ci = await readWorkflow("ci.yml");
    expect(ci.jobs.zizmor?.steps.some((step) => step.uses?.startsWith("zizmorcore/zizmor-action@"))).toBeTrue();
    expect(ci.jobs.test?.steps.some((step) => shellLines(step).includes("bun run test:bd-contract"))).toBeTrue();
    expect(await fs.exists(join(projectDirectory, ".github/workflows/sync-beads.yml"))).toBeFalse();
  });

  test("applies the update cooldown to npm and GitHub Actions", async () => {
    const source = await fs.readFile(join(projectDirectory, ".github/dependabot.yml"), "utf8");
    const config = Bun.YAML.parse(source) as { updates: Array<Record<string, unknown>> };
    for (const ecosystem of ["npm", "github-actions"]) {
      const updates = config.updates.filter((entry) => entry["package-ecosystem"] === ecosystem);
      expect(updates).toHaveLength(1);
      expect(updates[0]?.cooldown).toMatchObject({ "default-days": 7 });
    }
  });
});
