import { describe, expect, mock, test } from "bun:test";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DIAGNOSTIC_ENV } from "../src/diagnostics";
import { PrimeProcessError, PrimeTimeoutError, runBdPrime, runBd, type PrimeProcess } from "../src/prime";

function stream(content: string): ReadableStream<Uint8Array> {
  return new Blob([content]).stream();
}

function completedProcess(exitCode: number, output = "context", error = "failure"): PrimeProcess {
  return {
    pid: 1,
    stdout: stream(output),
    stderr: stream(exitCode === 0 ? "" : error),
    exited: Promise.resolve(exitCode),
    kill: mock(() => {}),
  };
}

describe("runBdPrime", () => {
  test("refuses a cancelled invocation before spawn", async () => {
    const abort = new AbortController();
    abort.abort();
    const spawn = mock(() => completedProcess(0));
    await expect(runBd("/project", ["show", "task-1"], { signal: abort.signal, spawn })).rejects.toHaveProperty(
      "name",
      "AbortError",
    );
    expect(spawn).not.toHaveBeenCalled();
  });

  test("aborts the process tree and bounds draining without retrying an interrupted write", async () => {
    const abort = new AbortController();
    const killTree = mock(() => {});
    const spawn = mock(() => ({
      ...completedProcess(0),
      stdout: new ReadableStream<Uint8Array>(),
      exited: new Promise<number>(() => {}),
      killTree,
    }));
    const pending = runBd("/project", ["update", "task-1", "--append-notes", "one\ntwo"], {
      signal: abort.signal,
      spawn,
      drainTimeoutMs: 1,
    });
    abort.abort();
    await expect(pending).rejects.toHaveProperty("name", "AbortError");
    expect(killTree).toHaveBeenCalledWith("SIGKILL");
    expect(spawn).toHaveBeenCalledTimes(1);
  });
  test("returns stdout and cancels the timeout after success", async () => {
    let cancelled = false;
    const spawn = mock((_directory: string, _args: readonly string[]) => completedProcess(0, "prime output"));

    const result = await runBdPrime("/project", {
      spawn,
      scheduleTimeout: () => () => {
        cancelled = true;
      },
    });

    expect(result).toBe("prime output");
    expect(spawn).toHaveBeenCalledWith("/project", ["prime"]);
    expect(cancelled).toBeTrue();
  });

  test("reports a full-prime failure without retrying", async () => {
    const spawn = mock((_directory: string, _args: readonly string[]) =>
      completedProcess(2, "partial context", "database unavailable"),
    );
    const result = runBdPrime("/project", { spawn }, ["--full"]);

    await expect(result).rejects.toBeInstanceOf(PrimeProcessError);
    await expect(result).rejects.toMatchObject({
      exitCode: 2,
      stdout: "partial context",
      stderr: "database unavailable",
    });
    expect(spawn.mock.calls).toEqual([["/project", ["prime", "--full"]]]);
  });

  test("bounds stream draining after timeout", async () => {
    let triggerTimeout: () => void = () => {};
    let resolveExit: (exitCode: number) => void = () => {};
    const exit = new Promise<number>((resolve) => {
      resolveExit = resolve;
    });
    const kill = mock((_signal?: NodeJS.Signals) => resolveExit(137));
    const killTree = mock((_signal?: NodeJS.Signals) => resolveExit(137));
    const process: PrimeProcess = {
      pid: 1,
      stdout: new ReadableStream<Uint8Array>(),
      stderr: stream(""),
      exited: exit,
      kill,
      killTree,
    };
    const drainTimeoutMs = 5;
    const scheduleDrainTimeout = mock((_callback: () => void, _delayMs: number) => () => {});
    const result = runBdPrime("/project", {
      timeoutMs: 25,
      drainTimeoutMs,
      spawn: () => process,
      scheduleTimeout: (callback) => {
        triggerTimeout = callback;
        return () => {};
      },
      scheduleDrainTimeout,
    });
    let outcome: { value: string } | { error: unknown } | undefined;
    void result.then(
      (value) => {
        outcome = { value };
      },
      (error: unknown) => {
        outcome = { error };
      },
    );
    triggerTimeout();

    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(scheduleDrainTimeout).toHaveBeenCalledTimes(1);
    const [finishDraining, delayMs] = scheduleDrainTimeout.mock.calls[0]!;
    expect(delayMs).toBe(drainTimeoutMs);
    expect(killTree).toHaveBeenCalledWith("SIGKILL");
    expect(kill).not.toHaveBeenCalled();
    expect(outcome).toBeUndefined();

    finishDraining();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(outcome).toEqual({ error: expect.any(PrimeTimeoutError) });
  });
});

test.skipIf(process.platform === "win32")(
  "the POSIX bd child uses plain JSON, preserves environment overlays, and stays owned without ps",
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "bd-env-"));
    const binary = path.join(directory, "bd");
    await writeFile(
      binary,
      `#!/bin/sh
if [ "$1" = "fixture" ]; then
  exec "$2" -e 'setInterval(() => {}, 1000)'
fi
printf '%s|%s|%s|%s|%s' "$BD_DISABLE_METRICS" "$BD_DISABLE_EVENT_FLUSH" "$OTEL_SDK_DISABLED" "$DIAGNOSTIC_TEST_SENTINEL" "$BD_JSON_ENVELOPE"
`,
    );
    await chmod(binary, 0o755);
    const code = `import { runBd } from ${JSON.stringify(new URL("../src/prime.ts", import.meta.url).href)};
const overlay = ${JSON.stringify(DIAGNOSTIC_ENV)};
console.log(await runBd(${JSON.stringify(directory)}, ["hooks", "list", "--json"], { env: overlay }));
console.log(await runBd(${JSON.stringify(directory)}, ["context", "--json"]));
console.log(process.env.BD_JSON_ENVELOPE);`;
    try {
      const child = Bun.spawn([process.execPath, "-e", code], {
        cwd: directory,
        stdout: "pipe",
        stderr: "pipe",
        env: {
          PATH: `${directory}:/usr/bin:/bin`,
          HOME: directory,
          XDG_CONFIG_HOME: directory,
          XDG_CACHE_HOME: directory,
          TMPDIR: directory,
          BD_DISABLE_METRICS: "true",
          BD_DISABLE_EVENT_FLUSH: "true",
          OTEL_SDK_DISABLED: "TRUE",
          DIAGNOSTIC_TEST_SENTINEL: "preserved",
          BD_JSON_ENVELOPE: "1",
        },
      });
      const output = await new Response(child.stdout).text();
      const errors = await new Response(child.stderr).text();
      expect({ exit: await child.exited, output, errors }).toEqual({
        exit: 0,
        output: "1|1|true|preserved|0\ntrue|true|TRUE|preserved|0\n1\n",
        errors: "",
      });
      const abortWithoutPs = `import { runBd } from ${JSON.stringify(new URL("../src/prime.ts", import.meta.url).href)};
let owned;
Bun.spawn = new Proxy(Bun.spawn, {
  apply(spawn, receiver, args) {
    // Observe the handle from the real spawn so even a failing test can reap its child.
    owned = Reflect.apply(spawn, receiver, args);
    return owned;
  },
});
const stop = new AbortController();
const reason = new Error("fixture cancellation");
const pending = runBd(process.cwd(), ["fixture", process.execPath], { signal: stop.signal });
stop.abort(reason);
const error = await pending.catch((error) => error);
console.log(JSON.stringify({
  psAvailable: Boolean(Bun.which("ps")),
  cancelled: error === reason,
  outcome: error?.message,
  signal: owned?.signalCode,
}));
if (owned && owned.exitCode === null && owned.signalCode === null) {
  owned.kill("SIGKILL");
  await owned.exited;
}`;
      const withoutPs = Bun.spawn([process.execPath, "--no-env-file", "-e", abortWithoutPs], {
        cwd: directory,
        stdout: "pipe",
        stderr: "pipe",
        env: { PATH: directory, HOME: directory, TMPDIR: directory },
      });
      const [observation, stderr, exit] = await Promise.all([
        withoutPs.stdout.text(),
        withoutPs.stderr.text(),
        withoutPs.exited,
      ]);
      expect({ exit, stderr, observation: JSON.parse(observation) }).toEqual({
        exit: 0,
        stderr: "",
        observation: { psAvailable: false, cancelled: true, outcome: "fixture cancellation", signal: "SIGKILL" },
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test("passes a diagnostic environment overlay through the injected spawn seam", async () => {
  const spawn = mock((_directory: string, _args: readonly string[], _env?: NodeJS.ProcessEnv) => completedProcess(0));
  await runBd("/project", ["version"], { spawn, env: DIAGNOSTIC_ENV });
  expect(spawn).toHaveBeenCalledWith("/project", ["version"], DIAGNOSTIC_ENV);
  await runBdPrime("/project", { spawn });
  expect(spawn).toHaveBeenLastCalledWith("/project", ["prime"]);
});
