import { describe, expect, mock, test } from "bun:test";
import { checkBeadsStore, guardNotice, parseVersion, type GuardRuntime } from "../src/guard";
import { PrimeProcessError } from "../src/prime";

const CONTEXT = JSON.stringify({ beads_dir: "/project/.beads" });

function runtime(options: {
  version?: string | Error;
  context?: string | Error;
  marker?: string | Error;
}): GuardRuntime & { bd: ReturnType<typeof mock>; readText: ReturnType<typeof mock> } {
  const bd = mock(async (_directory: string, args: readonly string[]) => {
    const value = args[0] === "version" ? options.version : options.context;
    if (value instanceof Error) throw value;
    return value ?? "";
  });
  const readText = mock(async (_path: string) => {
    if (options.marker instanceof Error) throw options.marker;
    return options.marker;
  });
  return { bd, readText };
}

describe("parseVersion", () => {
  test("reads bd version output", () => {
    expect(parseVersion("bd version 1.3.1 (c1c4b642a: HEAD@c1c4b642ac1c)")).toEqual([1, 3, 1]);
    expect(parseVersion("1.2.2\n")).toEqual([1, 2, 2]);
    expect(parseVersion("1.3.1-rc.2")).toEqual([1, 3, 1]);
    expect(parseVersion("unknown")).toBeUndefined();
  });
});

describe("checkBeadsStore", () => {
  test("does not read CLI witnesses or infer schema admission", async () => {
    const fake = runtime({ version: "1.5.0", context: CONTEXT, marker: new Error("EACCES") });
    expect(await checkBeadsStore("/project", fake)).toEqual({
      kind: "ready",
      version: "1.5.0",
      workspace: { path: "/project/.beads" },
    });
    expect(fake.readText).not.toHaveBeenCalled();
  });

  test("is ready when CLI and workspace checks succeed", async () => {
    const fake = runtime({ version: "bd version 1.5.0 (abc)", context: CONTEXT });
    expect(await checkBeadsStore("/project", fake)).toEqual({
      kind: "ready",
      version: "1.5.0",
      workspace: { path: "/project/.beads" },
    });
    expect(fake.bd.mock.calls).toEqual([
      ["/project", ["version"]],
      ["/project", ["context", "--json"]],
    ]);
    expect(fake.readText).not.toHaveBeenCalled();
  });

  test("rejects 1.3.0 before locating or opening the store", async () => {
    const fake = runtime({ version: "bd version 1.3.0 (f45b249ce)", context: CONTEXT, marker: "1.3.0" });
    expect(await checkBeadsStore("/project", fake)).toEqual({
      kind: "unsupported",
      installed: "1.3.0",
    });
    expect(fake.bd.mock.calls.map((call) => call[1])).toEqual([["version"]]);
    expect(fake.readText).not.toHaveBeenCalled();
  });

  test("treats a missing workspace as uninitialized", async () => {
    const noWorkspace = JSON.stringify({ beads_dir: "" });
    expect(await checkBeadsStore("/p", runtime({ version: "bd version 1.5.0", context: noWorkspace }))).toEqual({
      kind: "uninitialized",
    });
    expect(await checkBeadsStore("/p", runtime({ version: "bd version 1.5.0", context: new Error("exit 1") }))).toEqual(
      { kind: "probe-failed" },
    );
    expect(await checkBeadsStore("/p", runtime({ version: "bd version 1.5.0", context: "not json" }))).toEqual({
      kind: "probe-failed",
    });
  });

  test("recognizes the supported exit-1 no-workspace context response without reading a store", async () => {
    const fake = runtime({
      version: "bd version 1.5.0",
      context: new PrimeProcessError(
        1,
        "",
        "bd context --json",
        JSON.stringify({
          error: "cannot resolve repo context: no .beads directory found",
          schema_version: 1,
        }),
      ),
    });
    expect(await checkBeadsStore("/project", fake)).toEqual({ kind: "uninitialized" });
    expect(fake.bd.mock.calls.map((call) => call[1])).toEqual([["version"], ["context", "--json"]]);
    expect(fake.readText).not.toHaveBeenCalled();
  });

  test("keeps unrelated context errors, unsupported errors and interruption as probe failures", async () => {
    const absent = { error: "cannot resolve repo context: no .beads directory found", schema_version: 1 };
    for (const error of [
      new PrimeProcessError(1, "", "bd context --json", JSON.stringify({ ...absent, error: "unsafe location" })),
      new PrimeProcessError(2, "", "bd context --json", JSON.stringify(absent)),
      new PrimeProcessError(1, "", "bd context --json", JSON.stringify({ ...absent, schema_version: 2 })),
      new DOMException(absent.error, "AbortError"),
    ]) {
      const fake = runtime({ version: "bd version 1.5.0", context: error });
      expect(await checkBeadsStore("/project", fake)).toEqual({ kind: "probe-failed" });
      expect(fake.bd.mock.calls.map((call) => call[1])).toEqual([["version"], ["context", "--json"]]);
      expect(fake.readText).not.toHaveBeenCalled();
    }
  });

  test("reports an unsupported no-open probe without falling back to where or opening a marker", async () => {
    const fake = runtime({ version: "1.5.0", context: '{"path":"/legacy/where-result"}' });
    const result = await checkBeadsStore("/project", fake);
    expect(result).toEqual({ kind: "probe-failed" });
    expect(fake.bd.mock.calls.map((call) => (call[1] as string[])[0])).toEqual(["version", "context"]);
    expect(fake.readText).not.toHaveBeenCalled();
    expect(guardNotice(result)).toContain("Do not substitute");
  });

  test("treats a missing or unparsable bd as unavailable", async () => {
    expect(await checkBeadsStore("/p", runtime({ version: new Error("ENOENT") }))).toEqual({
      kind: "unavailable",
    });
    expect(await checkBeadsStore("/p", runtime({ version: "garbage" }))).toEqual({
      kind: "unavailable",
    });
  });
});

describe("guardNotice", () => {
  test("describes a failed workspace probe without calling it a hold", () => {
    const notice = guardNotice({ kind: "probe-failed" });
    expect(notice).toContain("Beads workflow context was not loaded");
    expect(notice).toContain("workspace probe failed or returned an unsupported result");
    expect(notice).not.toContain("withheld");
  });

  test.each(["1.3.0", "1.3.1", "1.4.2"])("gives the operator the supported options for bd %s", (installed) => {
    const notice = guardNotice({ kind: "unsupported", installed });
    expect(notice).toContain(`Installed bd ${installed} is unsupported. Required: 1.5.0.`);
    expect(notice).toContain("Back up with the current CLI first");
    expect(notice).toContain("operator decides");
    expect(notice).toContain("https://github.com/gastownhall/beads/releases/tag/v1.5.0");
    if (installed === "1.3.0") {
      expect(notice).toContain("Plugin 2.8.4 also does not support this CLI");
      expect(notice).not.toContain("@snarkipus/opencode-beads@2.8.4");
    } else {
      expect(notice).toContain("@snarkipus/opencode-beads@2.8.4");
      expect(notice).toContain("with an OpenCode host that release supports");
    }
  });

  test("adds nothing for ready, uninitialized, or unavailable states", () => {
    expect(guardNotice({ kind: "ready" })).toBeUndefined();
    expect(guardNotice({ kind: "uninitialized" })).toBeUndefined();
    expect(guardNotice({ kind: "unavailable" })).toBeUndefined();
  });
});
