import Ajv from "ajv";
import { describe, expect, mock, spyOn, test } from "bun:test";
import type { ToolContext } from "@opencode/plugin/promise/tool";
import {
  createContinuityTools,
  executorActor,
  type ContinuityDependencies,
  type ContinuityHost,
  type ContinuityResult,
  type Operation,
} from "../src/continuity";
import {
  PrimeLaunchError,
  PrimeProcessError,
  PrimeTimeoutError,
  runBd,
  type PrimeExecutionOptions,
} from "../src/prime";

const invocation = (signal = new AbortController().signal) =>
  ({
    sessionID: "session-1",
    agent: "restricted-worker",
    messageID: "message-1",
    id: "call-1",
    signal,
    progress: async () => {},
  }) as unknown as ToolContext;

const validator = new Ajv();

function expectSchema(schema: unknown, value: unknown, valid = true) {
  if (typeof schema !== "object" || schema === null) throw new Error("Missing registered JSON Schema");
  const validate = validator.compile(schema);
  expect(validate(value), validator.errorsText(validate.errors)).toBe(valid);
}

function fixture(realpath: ContinuityDependencies["realpath"] = async (path) => path) {
  let directory = "/project";
  const version = mock(async () => "bd version 1.3.1");
  let workspace = '{"beads_dir":"/project/.beads","backend":"dolt","dolt_mode":"embedded","database":"beads"}';
  const probe = mock(async () => workspace);
  const reply = mock(async (_args: readonly string[]) => "{}");
  const permission = mock<ContinuityHost["permission"]["assert"]>(async () => {});
  const acknowledged = mock<NonNullable<ContinuityDependencies["acknowledged"]>>(() => {});
  const bd = mock(async (_cwd: string, args: readonly string[], _options?: PrimeExecutionOptions) => {
    if (args[0] === "version") return version();
    if (args[0] === "context") return probe();
    return reply(args);
  });
  const host = {
    location: { directory: "/project", project: { directory: "/project" } },
    permission: { assert: permission },
    session: { get: async () => ({ location: { directory } }) },
  } as unknown as ContinuityHost;
  const dependencies: ContinuityDependencies = {
    bd,
    acknowledged,
    realpath,
  };
  const tools = createContinuityTools(host, dependencies);
  const registered = (name: Operation) => {
    const tool = tools.find((tool) => tool.name === name);
    if (!tool) throw new Error(`missing tool ${name}`);
    return tool;
  };
  const executeRaw = async (name: Operation, input: unknown, context = invocation()) => {
    const tool = registered(name);
    const result = await tool.execute(input, context);
    expectSchema(tool.output, result.output);
    expect(JSON.parse(String(result.content))).toStrictEqual(result.output);
    return result;
  };
  const execute = (name: Operation, input: unknown, context = invocation()) => {
    expectSchema(registered(name).input, input);
    return executeRaw(name, input, context);
  };
  return {
    tools,
    execute,
    executeRaw,
    registered,
    reply,
    spawns: () => bd.mock.calls.filter(([, args]) => args[0] !== "version" && args[0] !== "context"),
    bd,
    permission,
    acknowledged,
    dependencies,
    output: (value: string) => {
      reply.mockResolvedValue(value);
    },
    move: (value: string) => {
      directory = value;
    },
    version,
    probe,
    workspace: (value: string) => {
      workspace = value;
    },
  };
}

const actor = "opencode:restricted-worker:960defe988fd";
const row = { id: "task-1", title: "Task", status: "open", priority: 2, issue_type: "task" };
const note = { id: "task-1", text: "new\n'quoted'" };
const notedIssue = { ...row, notes: "prior\nnew\n'quoted'" };
const release = { id: row.id };
const comment = { id: "task-1", text: "  'handoff'  " };
const commentID = "008e6f05-56cb-5787-9dfb-bba8e0b225d5";
const commentReply = { id: commentID, issue_id: comment.id, author: actor, text: comment.text };
const unsupportedReply = "Unsupported CLI acknowledgement; inspect current durable state before another write";
const memoryText = "first\n'quoted' $(echo never) `never` --force";

const cases: Array<{
  name: Operation;
  input: unknown;
  cli: unknown;
  args: string[];
  resource?: string;
  result: Omit<ContinuityResult, "operation">;
}> = [
  {
    name: "find",
    input: { view: "search", text: "--assignee=x", status: "open", assignee: actor, labels: ["a"], limit: 1 },
    cli: [row, { ...row, id: "task-2" }],
    args: [
      "search",
      "--assignee",
      actor,
      "--status",
      "open",
      "--label",
      "a",
      "--limit",
      "2",
      "--json",
      "--sandbox",
      "--",
      "--assignee=x",
    ],
    result: {
      status: "acknowledged",
      complete: false,
      limit: 1,
      view: "search",
      target: { view: "search", text: "--assignee=x", status: "open", assignee: actor, labels: ["a"], limit: 1 },
      scope: { view: "search", text: "--assignee=x", status: "open", assignee: actor, labels: ["a"], limit: 1 },
      records: [{ id: "task-1", title: "Task", status: "open", priority: 2, type: "task" }],
    },
  },
  {
    name: "get",
    input: { ids: ["task-1"] },
    cli: [row],
    args: ["show", "task-1", "--json", "--sandbox"],
    result: { status: "acknowledged", target: ["task-1"], issues: { "task-1": row }, failed: [], complete: true },
  },
  {
    name: "edges",
    input: { id: "task-1", direction: "up", types: ["blocks"] },
    cli: [{ ...row, dependency_type: "blocks", extra: { source: "cli" } }],
    args: ["dep", "list", "task-1", "--direction", "up", "--type", "blocks", "--json", "--sandbox"],
    result: {
      status: "acknowledged",
      target: "task-1",
      complete: null,
      direction: "up",
      scope: { id: "task-1", direction: "up", types: ["blocks"] },
      records: [{ ...row, dependency_type: "blocks", extra: { source: "cli" } }],
    },
  },
  {
    name: "memories",
    input: { search: "--force" },
    cli: { schema_version: 1, lesson: "text" },
    args: ["memories", "--json", "--sandbox", "--", "--force"],
    result: { status: "found", target: { search: "--force" }, memories: { lesson: "text" } },
  },
  {
    name: "recall",
    input: { key: "lesson" },
    cli: { key: "lesson", found: true, value: "" },
    args: ["recall", "lesson", "--json", "--sandbox"],
    result: { status: "found", target: "lesson", reference: "lesson", value: "" },
  },
  {
    name: "claim",
    input: { id: "task-1" },
    cli: [{ ...row, assignee: actor, status: "in_progress" }],
    args: ["update", "task-1", "--claim", "--json", "--actor", actor, "--sandbox"],
    result: {
      status: "acknowledged",
      target: "task-1",
      actor,
      reference: "task-1",
      issue: { ...row, assignee: actor, status: "in_progress" },
    },
  },
  {
    name: "release",
    input: release,
    cli: [row],
    args: ["unclaim", "task-1", "--if-assignee", actor, "--json", "--actor", actor, "--sandbox"],
    result: { status: "acknowledged", target: "task-1", actor, reference: "task-1", issue: row },
  },
  {
    name: "note",
    input: note,
    resource: "bd update task-1 --append-notes 'new\n'\\''quoted'\\''' --json --actor " + actor + " --sandbox",
    cli: [notedIssue],
    args: ["update", "task-1", "--append-notes", "new\n'quoted'", "--json", "--actor", actor, "--sandbox"],
    result: { status: "acknowledged", target: "task-1", actor, reference: "task-1", issue: notedIssue },
  },
  {
    name: "comment",
    input: comment,
    cli: commentReply,
    resource:
      "bd comments add task-1 --author " + actor + " --json --actor " + actor + " --sandbox -- '  '\\''handoff'\\''  '",
    args: ["comments", "add", "task-1", "--author", actor, "--json", "--actor", actor, "--sandbox", "--", comment.text],
    result: { status: "acknowledged", target: "task-1", actor, reference: commentID, comment: commentReply },
  },
  {
    name: "update",
    input: { id: "task-1", set: { status: "blocked", priority: 1, addLabels: ["a"], removeLabels: ["b"] } },
    cli: [{ ...row, status: "blocked", priority: 1, labels: ["a"] }],
    args: [
      "update",
      "task-1",
      "--status",
      "blocked",
      "--priority",
      "1",
      "--add-label",
      "a",
      "--remove-label",
      "b",
      "--json",
      "--actor",
      actor,
      "--sandbox",
    ],
    result: {
      status: "acknowledged",
      target: "task-1",
      actor,
      reference: "task-1",
      issue: { ...row, status: "blocked", priority: 1, labels: ["a"] },
    },
  },
  {
    name: "close",
    input: { id: "task-1", reason: "--" },
    cli: [{ ...row, status: "closed" }],
    args: ["close", "task-1", "--reason", "--", "--json", "--actor", actor, "--sandbox"],
    result: {
      status: "acknowledged",
      target: "task-1",
      actor,
      reference: "task-1",
      issue: { ...row, status: "closed" },
    },
  },
  {
    name: "create",
    input: {
      title: "--assignee=x",
      type: "task",
      priority: 2,
      description: "d",
      acceptance: "a",
      design: "r",
      parent: "epic-1",
      discoveredFrom: "task-1",
      labels: ["a"],
    },
    cli: { ...row, id: "generated-1", title: "--assignee=x" },
    args: [
      "create",
      "--title",
      "--assignee=x",
      "--type",
      "task",
      "--priority",
      "2",
      "--description",
      "d",
      "--acceptance",
      "a",
      "--design",
      "r",
      "--parent",
      "epic-1",
      "--deps",
      "discovered-from:task-1",
      "--labels",
      "a",
      "--json",
      "--actor",
      actor,
      "--sandbox",
    ],
    result: {
      status: "acknowledged",
      actor,
      reference: "generated-1",
      target: {
        title: "--assignee=x",
        type: "task",
        priority: 2,
        description: "d",
        acceptance: "a",
        design: "r",
        parent: "epic-1",
        discoveredFrom: "task-1",
        labels: ["a"],
      },
      issue: { ...row, id: "generated-1", title: "--assignee=x" },
    },
  },
  {
    name: "remember",
    input: { key: "lesson", text: memoryText },
    resource:
      "bd remember --key lesson --json --actor " +
      actor +
      " --sandbox -- 'first\n'\\''quoted'\\'' $(echo never) `never` --force'",
    cli: { key: "lesson", value: memoryText, action: "updated" },
    args: ["remember", "--key", "lesson", "--json", "--actor", actor, "--sandbox", "--", memoryText],
    result: {
      status: "acknowledged",
      target: "lesson",
      actor,
      reference: "lesson",
      data: { key: "lesson", value: memoryText, action: "updated" },
      commitIndeterminate: false,
    },
  },
];

describe("continuity catalog and executor attribution", () => {
  test("declares native namespace operations and structured output branches", () => {
    const f = fixture();
    expect(f.tools.map((t) => t.name)).toEqual([
      "find",
      "get",
      "edges",
      "memories",
      "recall",
      "claim",
      "release",
      "note",
      "comment",
      "update",
      "close",
      "create",
      "remember",
    ]);
    for (const tool of f.tools) {
      expect(tool.options).toEqual({ namespace: "beads", permission: "shell", codemode: true });
      expect(tool.output).toHaveProperty("anyOf");
    }
  });

  test("derives stable audit attribution from the invocation session and executor", () => {
    expect(executorActor(invocation())).toBe("opencode:restricted-worker:960defe988fd");
    expect(executorActor({ ...invocation(), id: "another-call" } as unknown as ToolContext)).toBe(
      executorActor(invocation()),
    );
    expect(executorActor({ ...invocation(), agent: "another-worker" } as unknown as ToolContext)).not.toBe(
      executorActor(invocation()),
    );
    expect(executorActor({ ...invocation(), sessionID: "another-session" } as unknown as ToolContext)).not.toBe(
      executorActor(invocation()),
    );
    expect(() => executorActor({ ...invocation(), agent: "" } as ToolContext)).toThrow("executor");
  });
});

describe("continuity request translation", () => {
  for (const { name, input, cli, args, resource } of cases) {
    test(`${name} uses the exact approved argv in the invocation directory`, async () => {
      const f = fixture();
      f.output(JSON.stringify(cli));
      const context = invocation();
      await f.execute(name, input, context);
      const spawns = f.spawns();
      expect(spawns).toEqual([["/project", args, { signal: context.signal }]]);
      expect(spawns[0]?.[2]?.signal).toBe(context.signal);
      expect(f.permission.mock.calls).toEqual([
        [
          {
            action: "shell",
            agent: "restricted-worker",
            sessionID: "session-1",
            save: [],
            source: { type: "tool", messageID: "message-1", id: "call-1" },
            resources: [resource ?? ["bd", ...args].join(" ")],
          },
        ],
      ]);
    });
  }

  test.each([
    ["find", { view: "search", text: "q", parent: "epic" }, "parent unsupported"],
    ["find", { view: "ready", status: "open" }, "Invalid status"],
    ["update", { id: "task-1", set: { status: "closed" } }, "Invalid update status"],
    ["create", { title: "a", type: "task", priority: 2, assignee: actor }, "assignee"],
    ["get", { ids: ["task-1", "task-1"] }, "Invalid ids"],
    ["remember", { key: "lesson", text: "hello", actor: "human" }, "actor"],
    ["remember", { key: "lesson", text: "hello", force: true }, "force"],
    ["comment", { ...comment, author: "human" }, "author"],
    ["comment", { ...comment, actor: "human" }, "actor"],
    ["comment", { ...comment, text: " \n\t" }, "Invalid text"],
    ["comment", { ...comment, id: "--all" }, "Invalid id"],
    ["release", { ...release, actor: "human" }, "actor"],
    ["release", { ...release, assignee: "another-worker" }, "assignee"],
    ["release", { ...release, force: true }, "force"],
    ["release", { ...release, status: "in_progress" }, "status"],
    ["release", { ...release, reason: "add a comment" }, "reason"],
    ["release", { id: "--all" }, "Invalid id"],
    ["recall", { key: "lesson", cwd: "/elsewhere" }, "cwd"],
  ] satisfies [Operation, unknown, string][])(
    "%s rejects raw input before permission (%j)",
    async (name, input, message) => {
      const f = fixture();
      expectSchema(f.registered(name).input, input, false);
      await expect(f.executeRaw(name, input)).rejects.toThrow(message);
      expect(f.permission).not.toHaveBeenCalled();
      expect(f.bd).not.toHaveBeenCalled();
    },
  );

  test("find reports the first invalid filter before requesting permission", async () => {
    const f = fixture();
    await expect(f.executeRaw("find", { view: "invalid", limit: 0 })).rejects.toThrow("Invalid view");
    await expect(f.executeRaw("find", { view: "search", limit: 0, parent: "epic" })).rejects.toThrow("Invalid limit");
    await expect(f.executeRaw("find", { view: "search", parent: "epic" })).rejects.toThrow("Invalid text");
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.bd).not.toHaveBeenCalled();
  });

  test("update validates both label lists before checking overlap or requesting permission", async () => {
    const f = fixture();
    for (const [set, message, schemaValid] of [
      [{ addLabels: [], removeLabels: [] }, "Invalid addLabels", false],
      [{ addLabels: ["a"], removeLabels: ["a", "a"] }, "Invalid removeLabels", false],
      [{ addLabels: ["a"], removeLabels: ["a"] }, "Conflicting label update", true],
    ] as const) {
      const input = { id: "task-1", set };
      expectSchema(f.registered("update").input, input, schemaValid);
      await expect(f.executeRaw("update", input)).rejects.toThrow(message);
    }
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.bd).not.toHaveBeenCalled();
  });

  test("raw JS optional undefined is omitted from the memories target", async () => {
    const f = fixture();
    f.output('{"schema_version":1}');
    expect((await f.executeRaw("memories", { search: undefined })).output).toStrictEqual({
      operation: "memories",
      target: {},
      status: "found",
      memories: {},
    });
  });
});

describe("continuity spawn decisions", () => {
  test("requires executor attribution before permission", async () => {
    const f = fixture();
    await expect(f.execute("note", note, { ...invocation(), agent: "" } as ToolContext)).rejects.toThrow("executor");
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.bd).not.toHaveBeenCalled();
  });

  test("propagates permission denial for reads and writes without spawning", async () => {
    const f = fixture();
    const denial = new Error("permission rejected");
    f.permission.mockRejectedValue(denial);
    await expect(f.execute("note", note)).rejects.toBe(denial);
    await expect(f.execute("comment", comment)).rejects.toBe(denial);
    await expect(f.execute("release", release)).rejects.toBe(denial);
    await expect(f.execute("get", { ids: ["task-1"] })).rejects.toBe(denial);
    expect(f.permission).toHaveBeenCalledTimes(4);
    expect(f.spawns()).toHaveLength(0);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });

  test("rechecks actual session location after approval", async () => {
    const f = fixture();
    f.permission.mockImplementation(async () => f.move("/elsewhere"));
    await expect(f.execute("get", { ids: ["task-1"] })).rejects.toThrow("location");
    expect(f.spawns()).toHaveLength(0);
  });

  test("an already aborted note reaches neither permission nor spawn", async () => {
    const f = fixture();
    const signal = AbortSignal.abort();
    await expect(f.execute("note", note, invocation(signal))).rejects.toBe(signal.reason);
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.spawns()).toHaveLength(0);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });

  test("unload aborts a note awaiting approval and late approval cannot spawn it", async () => {
    const f = fixture();
    const abort = new AbortController();
    f.dependencies.signal = abort.signal;
    const approval = Promise.withResolvers<void>();
    const permissionRequested = Promise.withResolvers<void>();
    f.permission.mockImplementation(() => {
      permissionRequested.resolve();
      return approval.promise;
    });
    const pending = f.execute("note", note);
    await permissionRequested.promise;
    abort.abort();
    await expect(pending).rejects.toBe(abort.signal.reason);
    approval.resolve();
    // Let the late approval and any continuations run before checking the spawn count.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(f.permission).toHaveBeenCalledTimes(1);
    expect(f.spawns()).toHaveLength(0);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });

  test("a failed guard or cancellation during the workspace probe after approval prevents spawn", async () => {
    for (const outcome of ["failed", "cancelled", "ready after cancellation"] as const) {
      const f = fixture();
      const abort = new AbortController();
      const probing = Promise.withResolvers<void>();
      const workspace = Promise.withResolvers<string>();
      f.permission.mockImplementation(async () => {
        f.probe.mockImplementation(() => {
          probing.resolve();
          return workspace.promise;
        });
      });
      const pending = f.execute("note", note, invocation(abort.signal));
      await probing.promise;
      if (outcome === "failed") {
        workspace.reject(new Error("fixture probe failed"));
        await expect(pending).rejects.toThrow("Beads store held: probe-failed");
      } else {
        abort.abort(new Error("fixture cancelled"));
        if (outcome === "cancelled") workspace.reject(abort.signal.reason);
        else workspace.resolve('{"beads_dir":"/project/.beads"}');
        await expect(pending).rejects.toBe(abort.signal.reason);
      }
      expect(f.permission).toHaveBeenCalledTimes(1);
      expect(f.spawns()).toHaveLength(0);
      expect(f.acknowledged).not.toHaveBeenCalled();
    }
  });

  test("batch get requests one approval for both IDs and rechecks location before the next spawn", async () => {
    const f = fixture();
    f.reply.mockImplementation(async () => {
      f.move("/moved");
      return JSON.stringify([row]);
    });
    await expect(f.execute("get", { ids: ["task-1", "task-2"] })).rejects.toThrow("location");
    expect(f.permission).toHaveBeenCalledTimes(1);
    expect(f.permission.mock.calls[0]![0].resources).toEqual([
      "bd show task-1 --json --sandbox",
      "bd show task-2 --json --sandbox",
    ]);
    expect(f.spawns().map(([, args]) => args)).toEqual([["show", "task-1", "--json", "--sandbox"]]);
  });

  test("typed calls ignore stale, missing and different witnesses", async () => {
    for (const marker of [undefined, "1.3.2", "1.3.4", "1.4.0"]) {
      const f = fixture();
      const readText = mock(async () => marker);
      Object.assign(f.dependencies, { readText });
      f.version.mockResolvedValue("1.3.4");
      f.output(JSON.stringify([{ id: "task-1", notes: "progress" }]));
      expect((await f.execute("note", { id: "task-1", text: "progress" })).output.status).toBe("acknowledged");
      expect(readText).not.toHaveBeenCalled();
      expect(f.permission).toHaveBeenCalledTimes(1);
      expect(f.spawns().at(-1)?.[1]).toContain("--actor");
    }
  });

  test("preserves minimum checks before and after shell approval", async () => {
    for (const afterApproval of [false, true]) {
      const f = fixture();
      f.version.mockResolvedValue(afterApproval ? "1.3.4" : "1.3.0");
      f.permission.mockImplementation(async () => {
        f.version.mockResolvedValue("1.3.0");
      });
      await expect(f.execute("get", { ids: ["task-1"] })).rejects.toThrow("unsupported");
      expect(f.permission).toHaveBeenCalledTimes(afterApproval ? 1 : 0);
      expect(f.spawns()).toHaveLength(0);
    }
  });

  test("checks external access for the explicit resolved invocation directory, preserving denial and save:[]", async () => {
    const f = fixture(async (path) => (path === "/project" ? "/external/work" : path));
    f.output('[{"id":"task-1"}]');
    await f.execute("get", { ids: ["task-1"] });
    expect(f.permission).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "external_directory",
        resources: ["/external/work/*"],
        save: [],
        agent: "restricted-worker",
      }),
    );
    f.permission.mockImplementation(async (input) => {
      if (input.action === "external_directory") throw new Error("external denied");
    });
    await expect(f.execute("get", { ids: ["task-1"] })).rejects.toThrow("external denied");
    expect(f.spawns()).toHaveLength(1);
  });

  test("leaves inherited Beads routing and backend choice to the installed CLI", async () => {
    const f = fixture();
    const previous = process.env.BEADS_DIR;
    f.workspace('{"beads_dir":"/shared/.beads","backend":"dolt","dolt_mode":"server","database":"team"}');
    f.output('[{"id":"task-1"}]');
    try {
      f.permission.mockImplementation(async () => {
        process.env.BEADS_DIR = "/shared/.beads";
      });
      expect((await f.execute("get", { ids: ["task-1"] })).output).toMatchObject({
        status: "acknowledged",
        issues: { "task-1": { id: "task-1" } },
      });
      expect(process.env.BEADS_DIR).toBe("/shared/.beads");
      expect(f.spawns().at(-1)).toEqual(["/project", ["show", "task-1", "--json", "--sandbox"], expect.anything()]);
      expect(f.permission.mock.calls.every(([input]) => input.action === "shell")).toBeTrue();
    } finally {
      if (previous === undefined) delete process.env.BEADS_DIR;
      else process.env.BEADS_DIR = previous;
    }
  });
});

describe("continuity outcome evidence", () => {
  test.each([
    ["note", "uncertain", note, notedIssue],
    ["note", "acknowledged", note, notedIssue],
    ["release", "uncertain", release, row],
    ["release", "acknowledged", release, row],
  ] as const)(
    "%s aborted after spawn throws AbortError and reports %s evidence once",
    async (operation, status, input, issue) => {
      const f = fixture();
      const abort = new AbortController();
      f.reply.mockImplementation(async () => {
        abort.abort();
        if (status === "uncertain") throw abort.signal.reason;
        return JSON.stringify([issue]);
      });
      const pending = f.execute(operation, input, invocation(abort.signal));
      await expect(pending).rejects.toHaveProperty("name", "AbortError");
      await expect(pending).rejects.toBe(abort.signal.reason);
      const expected: ContinuityResult = {
        operation,
        target: "task-1",
        actor,
        status,
        ...(status === "uncertain" ? { detail: abort.signal.reason.message } : { reference: "task-1", issue }),
      };
      expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", expected]]);
      expectSchema(f.registered(operation).output, f.acknowledged.mock.calls[0]![1]);
      expect(f.spawns()).toHaveLength(1);
    },
  );

  test("a note whose native launch fails rejects without recovery", async () => {
    const f = fixture();
    f.reply.mockImplementation((args) => runBd(process.execPath, args));
    const execution = f.execute("note", note);
    await expect(execution).rejects.toBeInstanceOf(PrimeLaunchError);
    await expect(execution).rejects.toHaveProperty("cause.code", expect.any(String));
    expect(f.acknowledged).not.toHaveBeenCalled();
    expect(f.spawns()).toHaveLength(1);
  });

  test.each(["runner", "decoder"])("an unexpected %s fault rejects a note and retains recovery", async (source) => {
    const f = fixture();
    const fault = new TypeError("fixture fault");
    const reply = JSON.stringify([notedIssue]);
    const parse = JSON.parse;
    const decoder = spyOn(JSON, "parse").mockImplementation((text, reviver) => {
      if (source === "decoder" && text === reply) throw fault;
      return parse(text, reviver);
    });
    try {
      if (source === "runner") f.reply.mockRejectedValue(fault);
      else f.output(reply);
      await expect(f.execute("note", note)).rejects.toBe(fault);
      expect(f.acknowledged.mock.calls).toStrictEqual([
        ["session-1", { operation: "note", target: "task-1", actor, status: "uncertain", detail: fault.message }],
      ]);
      expect(f.spawns()).toHaveLength(1);
    } finally {
      decoder.mockRestore();
    }
  });

  test("a timed-out note returns uncertainty and reports it once", async () => {
    const f = fixture();
    const timeout = new PrimeTimeoutError(1);
    f.reply.mockRejectedValue(timeout);
    const expected: ContinuityResult = {
      operation: "note",
      target: "task-1",
      actor,
      status: "uncertain",
      detail: timeout.message,
    };
    expect((await f.execute("note", note)).output).toStrictEqual(expected);
    expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", expected]]);
    expect(f.spawns()).toHaveLength(1);
  });

  test("notification failure retains the original diagnostic and persistence outcome", async () => {
    const f = fixture();
    f.acknowledged.mockImplementation(() => {
      throw new Error("notification failed");
    });
    expect((await f.execute("note", note)).output).toStrictEqual({
      operation: "note",
      target: "task-1",
      actor,
      status: "uncertain",
      detail: `${unsupportedReply}; Context refresh notification failed; the reported persistence outcome still applies.`,
    });
    expect(f.acknowledged).toHaveBeenCalledTimes(1);
    expect(f.spawns()).toHaveLength(1);
  });

  for (const { name, input, cli, result } of cases) {
    test(`${name} reports the exact evidenced payload`, async () => {
      const f = fixture();
      f.output(JSON.stringify(cli));
      const expected = { operation: name, ...result };
      expect((await f.execute(name, input)).output).toStrictEqual(expected);
      expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", expected]]);
    });

    test(`${name} classifies unsupported CLI evidence without retry`, async () => {
      const f = fixture();
      f.output(name === "memories" ? '{"schema_version":2}' : "{}");
      expect((await f.execute(name, input)).output).toStrictEqual({
        operation: name,
        target: result.target,
        ...(result.actor ? { actor } : {}),
        status: result.actor ? "uncertain" : "failed",
        detail: name === "get" ? `task-1: ${unsupportedReply}` : unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(1);
    });
  }

  test("create accepts a legacy single-row array and preserves the raw issue", async () => {
    const f = fixture();
    const created = { ...row, id: "generated-1", created_by: actor, extra: { source: "cli" } };
    const input = { title: row.title, type: row.issue_type, priority: row.priority };
    f.output(JSON.stringify([created]));
    const result = await f.execute("create", input);
    expect(result.output).toStrictEqual({
      operation: "create",
      target: input,
      actor,
      status: "acknowledged",
      reference: created.id,
      issue: created,
    });

    for (const reply of [[created, created], [{ ...created, assignee: null }]]) {
      f.output(JSON.stringify(reply));
      expect((await f.execute("create", input)).output).toMatchObject({
        status: "uncertain",
        detail: "Unsupported CLI acknowledgement; inspect current durable state before another write",
      });
    }
  });

  test("comment acknowledges literal -- only with the matching native comment", async () => {
    const f = fixture();
    const input = { ...comment, text: "--" };
    const matching = { ...commentReply, text: input.text };
    f.output(JSON.stringify(matching));
    expect((await f.execute("comment", input)).output).toMatchObject({
      status: "acknowledged",
      reference: commentID,
      comment: matching,
    });
    expect(f.spawns()[0]?.[1].slice(-2)).toEqual(["--", "--"]);
    for (const reply of [
      { ...matching, id: "" },
      { ...matching, id: 123 },
      { ...matching, issue_id: "task-2" },
      { ...matching, author: "another-worker" },
      { ...matching, text: " -- " },
      [matching],
    ]) {
      const before = f.spawns().length;
      f.output(JSON.stringify(reply));
      expect((await f.execute("comment", input)).output).toEqual({
        operation: "comment",
        target: "task-1",
        actor,
        status: "uncertain",
        detail: unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(before + 1);
    }
  });

  test("release acknowledges only a matching, open and unassigned issue and never retries", async () => {
    const f = fixture();
    const unassigned = { ...row, assignee: "" };
    f.output(JSON.stringify([unassigned]));
    expect((await f.execute("release", release)).output).toMatchObject({ status: "acknowledged", issue: unassigned });
    for (const reply of [
      row,
      [row, row],
      [{ ...row, id: "task-2" }],
      [{ ...row, status: "blocked" }],
      [{ ...row, assignee: actor }],
      [{ ...row, assignee: null }],
    ]) {
      const before = f.spawns().length;
      f.output(JSON.stringify(reply));
      expect((await f.execute("release", release)).output).toEqual({
        operation: "release",
        target: "task-1",
        actor,
        status: "uncertain",
        detail: unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(before + 1);
    }
  });

  test("release keeps native exit 1 uncertain even when the diagnostic says assignee mismatch", async () => {
    const f = fixture();
    const diagnostic =
      'Error unclaiming task-1: assignee mismatch: task-1 is held by "other", expected "' + actor + '"';
    f.reply.mockRejectedValue(new PrimeProcessError(1, diagnostic, "bd unclaim"));
    const { output } = await f.execute("release", release);
    expect(output).toMatchObject({
      operation: "release",
      target: "task-1",
      actor,
      status: "uncertain",
      detail: expect.stringContaining(diagnostic),
    });
    expect(f.spawns()).toHaveLength(1);
  });

  test("last-label removal acknowledges the native omitted-empty response only when all requested effects match", async () => {
    // Saved stdout from bd 1.3.4 after removing the fixture's last label.
    const native = {
      id: "confirm-3dz",
      title: "Last label fixture",
      status: "open",
      priority: 2,
      issue_type: "task",
      created_at: "2026-11-15T02:32:57Z",
      created_by: "codex:review-confirm",
      updated_at: "2026-11-15T02:32:57Z",
    };
    const cases = [
      { row: native, set: { removeLabels: ["last"] }, status: "acknowledged" },
      { row: { ...native, labels: [] }, set: { removeLabels: ["last"] }, status: "acknowledged" },
      { row: native, set: { removeLabels: ["last"], status: "open" }, status: "acknowledged" },
      { row: native, set: { removeLabels: ["last"], status: "blocked" }, status: "uncertain" },
      { row: native, set: { addLabels: ["new"] }, status: "uncertain" },
      { row: { ...native, labels: null }, set: { removeLabels: ["last"] }, status: "uncertain" },
      { row: { ...native, labels: "bad" }, set: { removeLabels: ["last"] }, status: "uncertain" },
      { row: { ...native, labels: ["last"] }, set: { removeLabels: ["last"] }, status: "uncertain" },
      { row: { ...native, id: "wrong" }, set: { removeLabels: ["last"] }, status: "uncertain" },
    ];
    for (const c of cases) {
      const f = fixture();
      f.output(JSON.stringify([c.row]));
      const result = await f.execute("update", { id: native.id, set: c.set });
      expect(result.output).toStrictEqual({
        operation: "update",
        target: native.id,
        actor,
        status: c.status,
        ...(c.status === "acknowledged" ? { reference: native.id, issue: c.row } : { detail: unsupportedReply }),
      });
      expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", result.output]]);
      expect(f.spawns()).toHaveLength(1);
    }
  });

  test("batch get preserves its serialized result and exact show sequence", async () => {
    const f = fixture();
    const fault = new TypeError("fixture fault");
    const first = { ...row, id: "10", extra: { source: "cli" } };
    const second = { ...row, id: "2", extra: ["raw"] };
    f.reply.mockImplementation(async (args) => {
      if (args[1] === "missing") throw new PrimeProcessError(1, " not found ", "bd show", " diagnostic ");
      if (args[1] === "invalid") return JSON.stringify([row]);
      if (args[1] === "fault") throw fault;
      return JSON.stringify([args[1] === "10" ? first : second]);
    });
    const failed = [
      { id: "missing", detail: "bd show exited with code 1: not found: diagnostic" },
      { id: "invalid", detail: "Unsupported CLI acknowledgement; inspect current durable state before another write" },
    ];
    const partial = ["10", "missing", "2", "invalid"];
    const allFailed = ["invalid", "missing"];
    expect((await f.execute("get", { ids: partial })).content).toBe(
      JSON.stringify({
        operation: "get",
        target: partial,
        status: "acknowledged",
        issues: { "2": second, "10": first },
        failed,
        complete: false,
      }),
    );
    expect((await f.execute("get", { ids: allFailed })).content).toBe(
      JSON.stringify({
        operation: "get",
        target: allFailed,
        status: "failed",
        detail: `invalid: ${failed[1]!.detail}; missing: ${failed[0]!.detail}`,
      }),
    );
    expect(f.spawns().map(([, args]) => args)).toEqual(
      [...partial, ...allFailed].map((id) => ["show", id, "--json", "--sandbox"]),
    );
    expect((await f.execute("get", { ids: ["missing"] })).output).toMatchObject({
      status: "failed",
      target: ["missing"],
    });
    await expect(f.execute("get", { ids: ["10", "fault", "2"] })).rejects.toBe(fault);
    expect(
      f
        .spawns()
        .slice(-2)
        .map(([, args]) => args[1]),
    ).toEqual(["10", "fault"]);
    const beforeIndependentCall = f.spawns().length;
    expect((await f.execute("get", { ids: ["2"] })).output).toStrictEqual({
      operation: "get",
      target: ["2"],
      status: "acknowledged",
      issues: { "2": second },
      failed: [],
      complete: true,
    });
    expect(
      f
        .spawns()
        .slice(beforeIndependentCall)
        .map(([, args]) => args),
    ).toEqual([["show", "2", "--json", "--sandbox"]]);
  });

  test("find and edges distinguish bounded, unknown and failed data", async () => {
    const f = fixture();
    f.output(JSON.stringify([row]));
    expect((await f.execute("find", { view: "list", limit: 2 })).output).toMatchObject({ complete: true });
    expect((await f.execute("find", { view: "blocked" })).output).toMatchObject({ complete: null });
    f.output('[{"id":"task-1"}]');
    expect((await f.execute("edges", { id: "task-1", direction: "down" })).output).toMatchObject({ status: "failed" });
    f.output("{}");
    expect((await f.execute("find", { view: "ready" })).output).toMatchObject({ status: "failed" });
    f.output(JSON.stringify([{ ...row, title: "" }]));
    expect((await f.execute("get", { ids: ["task-1"] })).output.status).toBe("failed");
  });

  test("edges rejects malformed issue fields even when the dependency type is present", async () => {
    const f = fixture();
    for (const edge of [
      { ...row, id: "--flag" },
      { ...row, priority: 5 },
    ]) {
      f.output(JSON.stringify([{ ...edge, dependency_type: "blocks" }]));
      expect((await f.execute("edges", { id: "task-1", direction: "down" })).output).toStrictEqual({
        operation: "edges",
        target: "task-1",
        status: "failed",
        detail: unsupportedReply,
      });
    }
  });

  test("find and edges reject invalid rows beyond the result cap", async () => {
    const f = fixture();
    const edge = { ...row, dependency_type: "blocks" };
    f.output(JSON.stringify([row, { id: "task-2" }]));
    expect((await f.execute("find", { view: "list", limit: 1 })).output).toMatchObject({
      status: "failed",
      detail: expect.stringContaining("Unsupported CLI acknowledgement"),
    });
    f.output(JSON.stringify([...Array.from({ length: 50 }, () => edge), { id: "task-2" }]));
    expect((await f.execute("edges", { id: "task-1", direction: "down" })).output).toMatchObject({
      status: "failed",
      detail: expect.stringContaining("Unsupported CLI acknowledgement"),
    });
  });

  test("claim uses observed non-claim evidence; ambiguous claim/create keep target and actor without retry", async () => {
    const f = fixture();
    f.output(JSON.stringify([{ ...row, assignee: "another-worker", status: "in_progress" }]));
    expect((await f.execute("claim", { id: "task-1" })).output).toMatchObject({
      status: "uncertain",
      target: "task-1",
      actor,
    });
    f.output("{}");
    expect((await f.execute("create", { title: "new task", type: "task", priority: 2 })).output).toMatchObject({
      status: "uncertain",
      target: { title: "new task" },
      actor,
    });
    const conflict = JSON.stringify({
      error: "1 of 1 issues failed to update",
      failed: [
        {
          id: "task-1",
          error:
            'updating issue: issue already claimed: already assigned to "fixture-owner" — coordinate with the holder',
        },
      ],
      schema_version: 1,
    });
    f.reply.mockRejectedValue(
      new PrimeProcessError(1, `Error updating task-1: issue already claimed\n${conflict}`, "bd update"),
    );
    expect((await f.execute("claim", { id: "task-1" })).output).toMatchObject({
      status: "not-claimed",
      target: "task-1",
      actor,
    });
    expect(f.spawns()).toHaveLength(3);

    const fault = new TypeError("fixture fault while classifying the CLI error");
    const parse = JSON.parse;
    const decoder = spyOn(JSON, "parse").mockImplementation((text, reviver) => {
      if (text === conflict) throw fault;
      return parse(text, reviver);
    });
    try {
      f.acknowledged.mockClear();
      await expect(f.execute("claim", { id: "task-1" })).rejects.toBe(fault);
      expect(f.acknowledged.mock.calls).toStrictEqual([
        ["session-1", { operation: "claim", target: "task-1", actor, status: "uncertain", detail: fault.message }],
      ]);
      expect(f.spawns()).toHaveLength(4);
    } finally {
      decoder.mockRestore();
    }
  });

  test("distinguishes landed but uncommitted memory", async () => {
    const f = fixture();
    f.output(
      JSON.stringify({
        key: "lesson",
        value: "validated finding",
        action: "remembered",
        committed: false,
        commit_error: "dirty keys",
        commit_indeterminate: true,
      }),
    );
    expect((await f.execute("remember", { key: "lesson", text: "validated finding" })).output).toStrictEqual({
      operation: "remember",
      target: "lesson",
      actor,
      data: {
        key: "lesson",
        value: "validated finding",
        action: "remembered",
        committed: false,
        commit_error: "dirty keys",
        commit_indeterminate: true,
      },
      status: "landed-uncommitted",
      reference: "lesson",
      commitIndeterminate: true,
    });
  });

  test("accepts versioned memory lists without treating schema metadata as memory", async () => {
    for (const payload of [{}, { schema_version: 1 }, { schema_version: 1, lesson: "first\nsecond" }]) {
      const { schema_version: _schemaVersion, ...entries } = payload;
      const f = fixture();
      f.output(JSON.stringify(payload));
      const result = await f.execute("memories", {});
      expect(result.output).toMatchObject({ status: "found" });
      expect(result.output.memories).toEqual(entries);
    }
  });

  test("rejects unsupported memory metadata and non-string memory values", async () => {
    for (const payload of [
      { schema_version: 2, lesson: "text" },
      { schema_version: 1, lesson: 42 },
      { schema_version: 1, lesson: "text", other_metadata: 1 },
    ]) {
      const f = fixture();
      f.output(JSON.stringify(payload));
      expect((await f.execute("memories", {})).output).toMatchObject({ status: "failed" });
    }
  });

  test("distinguishes empty found memory, missing-key exit and CLI failure", async () => {
    const f = fixture();
    const input = { key: "lesson" };
    const base = { operation: "recall", target: "lesson" };
    f.output('{"key":"lesson","value":"","found":true}');
    expect((await f.execute("recall", input)).output).toStrictEqual({
      ...base,
      status: "found",
      reference: "lesson",
      value: "",
    });
    f.reply.mockRejectedValue(new PrimeProcessError(1, "", "bd recall", '{"key":"lesson","value":"","found":false}'));
    expect((await f.execute("recall", input)).output).toStrictEqual({
      ...base,
      status: "missing",
      reference: "lesson",
    });
    f.reply.mockRejectedValue(new PrimeProcessError(1, "database unavailable", "bd recall"));
    expect((await f.execute("recall", input)).output).toStrictEqual({
      ...base,
      status: "failed",
      detail: "bd recall exited with code 1: database unavailable",
    });
  });
});
