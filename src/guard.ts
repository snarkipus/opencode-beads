import { PrimeProcessError } from "./prime";

/** Oldest Beads release this adapter supports. */
export const MINIMUM_BD_VERSION = "1.5.0";

/** Upstream upgrade notes for the Beads baseline. */
export const BEADS_UPGRADE_NOTES = "https://github.com/gastownhall/beads/releases/tag/v1.5.0";

export type Version = readonly [number, number, number];

/**
 * CLI and config-only workspace compatibility; not a store health assessment.
 * - `unavailable`: `bd version` failed or yielded no numeric version triple.
 * - `unsupported`: the parsed version is below the minimum; workspace was not probed.
 * - `uninitialized`: the context probe reported no workspace.
 * - `probe-failed`: the context command or its decoding failed; workspace presence is unknown.
 * - `ready`: the CLI meets the minimum and workspace evidence is available.
 */
export type GuardResult =
  | { kind: "ready"; version?: string; workspace?: BeadsWorkspace }
  | { kind: "uninitialized" }
  | { kind: "unavailable" }
  | { kind: "probe-failed" }
  | { kind: "unsupported"; installed: string };

export interface GuardRuntime {
  /**
   * Return stdout on success. Preserve `PrimeProcessError` for process exits so
   * workspace discovery can distinguish a native absence response from failure.
   * @param directory Project directory used as the command's working directory.
   * @param args Native CLI arguments, excluding the executable.
   */
  bd(directory: string, args: readonly string[]): Promise<string>;
}

/** Config-only evidence reported by the CLI, not a live backend or remote probe. */
export interface BeadsWorkspace {
  /** Native Beads directory; not necessarily relative to the invocation directory. */
  path: string;
  /** Repository root reported by native context, if present. */
  repoRoot?: string;
  /**
   * Presence of reported sync settings. `false` means the returned settings were empty;
   * omission means the probe had no remote evidence. Neither proves the live remote state.
   */
  remote?: boolean;
  backend?: "dolt" | "other";
  doltMode?: "embedded" | "server" | "proxied-server" | "other";
  /** An endpoint was reported; its value and reachability are not exposed by this probe. */
  serverEndpoint?: true;
  /** A proxy directory was reported, without retaining its path. */
  proxied?: true;
}

/**
 * Read workspace evidence with `bd context --json`, avoiding `where`'s embedded-store prefix lookup.
 * @param directory Project directory in which to run the probe.
 * @param runtime Runner for the native CLI call.
 * @returns Workspace evidence, or `undefined` for an empty `beads_dir` or the recognized versioned absence error.
 * @throws For other command failures or unrecognized responses. Malformed JSON in an exit-1 response throws a parse error.
 */
export async function probeBeadsWorkspace(
  directory: string,
  runtime: GuardRuntime,
): Promise<BeadsWorkspace | undefined> {
  let output: string;
  try {
    output = await runtime.bd(directory, ["context", "--json"]);
  } catch (error) {
    if (!(error instanceof PrimeProcessError) || error.exitCode !== 1) throw error;
    // Native context can report workspace absence through this versioned error.
    const response: unknown = JSON.parse(error.stdout);
    if (typeof response === "object" && response !== null && !Array.isArray(response)) {
      const data = response as Record<string, unknown>;
      if (data.schema_version === 1 && data.error === "cannot resolve repo context: no .beads directory found") {
        return undefined;
      }
    }
    throw error;
  }
  const location: unknown = JSON.parse(output);
  if (typeof location !== "object" || location === null) throw new Error("Invalid bd context response");
  const data = location as Record<string, unknown>;
  if (typeof data.beads_dir !== "string") throw new Error("Unsupported bd context response");
  if (!data.beads_dir) return undefined;
  const workspace: BeadsWorkspace = { path: data.beads_dir };
  if (typeof data.cwd_repo_root === "string") workspace.repoRoot = data.cwd_repo_root;
  if (typeof data.sync_remote === "string" || typeof data.sync_git_remote === "string")
    workspace.remote = Boolean(data.sync_remote || data.sync_git_remote);
  // Diagnostic evidence only. Keep topology labels and presence without endpoint values.
  if (typeof data.backend === "string" && data.backend) workspace.backend = data.backend === "dolt" ? "dolt" : "other";
  if (typeof data.dolt_mode === "string" && data.dolt_mode) {
    const mode = data.dolt_mode;
    workspace.doltMode = mode === "embedded" || mode === "server" || mode === "proxied-server" ? mode : "other";
  }
  if (
    (typeof data.server_host === "string" && data.server_host) ||
    (typeof data.server_port === "number" && data.server_port > 0)
  )
    workspace.serverEndpoint = true;
  if (typeof data.proxied_dir === "string" && data.proxied_dir) workspace.proxied = true;
  return workspace;
}

/**
 * Extract the first numeric `major.minor.patch` triple; this does not validate SemVer or suffixes.
 * @param text Native version output, which can include a CLI name or build label.
 */
export function parseVersion(text: string): Version | undefined {
  const match = text.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Compare major, minor, then patch, without considering build or prerelease labels.
 * @param left First parsed version, usually the installed CLI.
 * @param right Second parsed version, usually the minimum supported CLI.
 * @returns A negative, zero or positive value for older, equal or newer, respectively.
 */
export function compareVersions(left: Version, right: Version): number {
  for (let index = 0; index < 3; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function formatVersion(version: Version): string {
  return version.join(".");
}

/**
 * Check the CLI minimum and config-only workspace without opening the native store.
 * @param directory Project directory whose CLI and workspace are checked.
 * @param runtime Runner for the version and workspace probes.
 * @returns The compatibility outcome; the workspace probe is skipped if version admission fails.
 */
export async function checkBeadsStore(directory: string, runtime: GuardRuntime): Promise<GuardResult> {
  let installedOutput: string;
  try {
    installedOutput = await runtime.bd(directory, ["version"]);
  } catch {
    return { kind: "unavailable" };
  }
  const installed = parseVersion(installedOutput);
  if (!installed) return { kind: "unavailable" };
  const minimum = parseVersion(MINIMUM_BD_VERSION) as Version;
  if (compareVersions(installed, minimum) < 0) {
    return { kind: "unsupported", installed: formatVersion(installed) };
  }

  let location: BeadsWorkspace | undefined;
  try {
    location = await probeBeadsWorkspace(directory, runtime);
  } catch {
    // Never substitute `where` or silently treat an unsupported/failed workspace probe as absence.
    return { kind: "probe-failed" };
  }
  const beadsPath = location?.path;
  if (typeof beadsPath !== "string" || !beadsPath) return { kind: "uninitialized" };

  return { kind: "ready", version: formatVersion(installed), workspace: location };
}

/**
 * Adapt the caller's runner without changing argv, cancellation or process errors.
 * @param bd Bounded runner for the native version and workspace probes.
 */
export function createGuardRuntime(bd: GuardRuntime["bd"]): GuardRuntime {
  return { bd };
}

/**
 * Explain the below-minimum refusal and the operator's choices without inferring the store schema.
 * @param installed - Installed version already parsed and formatted by the CLI guard.
 */
export function unsupportedBeadsVersionMessage(installed: string): string {
  const version = parseVersion(installed);
  const fallback =
    version && compareVersions(version, [1, 3, 1]) >= 0
      ? "To keep this CLI, the operator can pin @snarkipus/opencode-beads@2.8.4 with an OpenCode host that release supports."
      : "Plugin 2.8.4 also does not support this CLI.";
  return `Installed bd ${installed} is unsupported. Required: ${MINIMUM_BD_VERSION}. Back up with the current CLI first. The operator decides about upgrades and migration. Upstream notes: ${BEADS_UPGRADE_NOTES}. ${fallback}`;
}

/**
 * Explain a failed workspace probe or unsupported CLI without suggesting a bypass or store repair.
 * @param result Observed compatibility outcome.
 * @returns No notice for other outcomes, including an uninitialized workspace.
 */
export function guardNotice(result: GuardResult): string | undefined {
  switch (result.kind) {
    case "probe-failed":
      return `<beads-notice>
Beads workflow context was not loaded: the config-only \`bd context --json\` workspace probe failed or returned an unsupported result. Workspace discovery is unconfirmed. Do not substitute \`bd where\` or manual prime; report the CLI contract failure to the user.
</beads-notice>`;
    case "unsupported":
      return `<beads-notice>
Beads workflow context was withheld. ${unsupportedBeadsVersionMessage(result.installed)}
</beads-notice>`;
    default:
      return undefined;
  }
}
