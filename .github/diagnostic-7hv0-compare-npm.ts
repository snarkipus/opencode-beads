import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { readFile, readdir, realpath, rm } from "node:fs/promises";
import { join } from "node:path";

const { root, npmDirectory, npmArgs, sha256, report } = (await Bun.file(process.env.OC_DIAG_NPM!).json()) as {
  root: string;
  npmDirectory: string;
  npmArgs: string[];
  sha256: string;
  report: unknown;
};
const cache = join(npmDirectory, "cache");
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  TMPDIR: npmDirectory,
  TEMP: npmDirectory,
  TMP: npmDirectory,
};

async function provenance() {
  const logs = join(cache, "_logs");
  const files = (await readdir(logs)).filter((name) => name.endsWith("-debug-0.log"));
  if (files.length !== 1) throw new Error("Expected one npm debug log in isolated cache");
  const log = await readFile(join(logs, files[0]!), "utf8");
  const cli = log.match(/^\d+ verbose cli (.+?[\\/]node(?:\.exe)?) ([^\r\n]+)\r?$/im);
  const npmVersion = log.match(/^\d+ info using npm@(\S+)/m)?.[1];
  const nodeVersion = log.match(/^\d+ info using node@(\S+)/m)?.[1];
  if (!cli?.[1] || !cli[2] || !npmVersion || !nodeVersion) throw new Error("Missing exact npm CLI provenance");
  const js = await realpath(cli[2]);
  if (!/[\\/]npm-cli\.js$/i.test(js)) throw new Error("Resolved npm entry is not npm-cli.js");
  return { node: await realpath(cli[1]), cli: js, npmVersion, nodeVersion };
}
async function compare() {
  if (
    npmArgs[0] !== "npm" ||
    npmArgs[1] !== "pack" ||
    !npmArgs.includes("--offline") ||
    !npmArgs.includes("--dry-run") ||
    !npmArgs.includes("--ignore-scripts")
  ) {
    throw new Error("Refusing a non-offline pack comparison");
  }
  // Read only metadata left by the first real test; do not spawn a version probe.
  const original = await provenance();
  console.log(`[npm] original CLI provenance npm=${original.npmVersion} node=${original.nodeVersion}`);
  const direct = [original.node, original.cli, ...npmArgs.slice(1)];
  for (const [index, method] of (["launcher", "direct", "direct", "launcher"] as const).entries()) {
    // Keep the cache path and all arguments identical, with an empty disk cache before each command.
    await rm(cache, { recursive: true, force: true });
    console.log(`[npm] pair ${Math.floor(index / 2) + 1} ${method} start`);
    const start = performance.now();
    const child = Bun.spawn(method === "launcher" ? npmArgs : direct, {
      cwd: npmDirectory,
      env,
      stdout: "pipe",
      stderr: "pipe",
      signal: AbortSignal.timeout(30_000),
    });
    const [stdout, , code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
    const elapsedMs = performance.now() - start;
    console.log(`[npm] pair ${Math.floor(index / 2) + 1} ${method} return=${code} elapsedMs=${elapsedMs.toFixed(2)}`);
    if (code !== 0) throw new Error("npm comparison command failed");
    if (!isDeepStrictEqual(await provenance(), original))
      throw new Error("npm CLI, Node executable or version changed");
    if (!isDeepStrictEqual(JSON.parse(stdout), report))
      throw new Error("npm comparison report differs from original asserted report");
  }
  if (
    createHash("sha256")
      .update(await readFile(npmArgs[2]!))
      .digest("hex") !== sha256
  )
    throw new Error("Archive changed");
  console.log("[npm] four runs matched the original CLI and full JSON report; archive digest unchanged");
}
try {
  await compare();
} finally {
  await rm(root, { recursive: true, force: true });
}
