import { readFileSync } from "node:fs";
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
  const version = mock(async () => "bd version 1.5.0");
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
const reopen = { id: row.id, reason: "--force='regression'\n  keep this literal  " };
const closedIssue = { ...row, status: "closed", assignee: "previous-worker" };
const reopenedIssue = { ...closedIssue, status: "open" };
const comment = { id: "task-1", text: "  'handoff'  " };
const commentID = "008e6f05-56cb-5787-9dfb-bba8e0b225d5";
const commentReply = { id: commentID, issue_id: comment.id, author: actor, text: comment.text };
const threadInput = { id: row.id };
// Stderr captured from a 1.5.0 show against a disposable 1.4.2 store. Exit 1, empty stdout.
const migrationRefusal = new PrimeProcessError(
  1,
  readFileSync(new URL("./fixtures/bd-1.5.0-migration-refusal.json", import.meta.url), "utf8"),
  "bd show",
);
const prefixedMigrationRefusal = new PrimeProcessError(
  1,
  readFileSync(new URL("./fixtures/bd-1.5.0-prefixed-migration-refusal.stderr", import.meta.url), "utf8"),
  "bd show",
);
const submission = {
  ...commentReply,
  created_at: "2026-12-01T10:00:00.123Z",
  text: "  Submitted revision abc123\nChecks passed.\n",
};
const followup = { issue_id: row.id, author: "reviewer", created_at: "2026-12-01T11:00:00Z", text: "Review pending." };
const threadRow = {
  ...row,
  notes: "private issue notes",
  comment_count: 2,
  comments: [{ ...submission, extra: "private row field" }, followup],
};
const unsupportedReply = "Unsupported CLI acknowledgement; inspect current durable state before another write";
const memoryText = "first\n'quoted' $(echo never) `never` --force";
const filteredReady = {
  view: "ready",
  parent: "epic-1",
  assignee: actor,
  labels: ["a"],
  priority: 0,
  type: "bug",
  limit: 1,
};
const filteredList = { view: "list", status: "closed", priority: 4, type: "decision" };

// The create case below supplies both a parent and a discovery source.
const guardedCases: Operation[] = ["edges", "claim", "release", "note", "comment", "update", "create"];
const cases: Array<{
  name: Operation;
  label?: string;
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
    name: "find",
    label: "find ready",
    input: filteredReady,
    cli: [
      { id: "bug-1", title: "First bug", status: "open", priority: 0, issue_type: "bug" },
      { id: "bug-2", title: "Second bug", status: "open", priority: 0, issue_type: "bug" },
    ],
    args: [
      "ready",
      "--parent",
      "epic-1",
      "--assignee",
      actor,
      "--priority",
      "0",
      "--type",
      "bug",
      "--label",
      "a",
      "--limit",
      "2",
      "--json",
      "--sandbox",
    ],
    result: {
      status: "acknowledged",
      complete: false,
      limit: 1,
      view: "ready",
      target: filteredReady,
      scope: filteredReady,
      records: [{ id: "bug-1", title: "First bug", status: "open", priority: 0, type: "bug" }],
    },
  },
  {
    name: "find",
    label: "find list",
    input: filteredList,
    cli: [{ id: "decision-1", title: "Decision", status: "closed", priority: 4, issue_type: "decision" }],
    args: [
      "list",
      "--status",
      "closed",
      "--priority",
      "4",
      "--type",
      "decision",
      "--limit",
      "21",
      "--json",
      "--sandbox",
    ],
    result: {
      status: "acknowledged",
      complete: true,
      limit: 20,
      view: "list",
      target: filteredList,
      scope: { ...filteredList, limit: 20 },
      records: [{ id: "decision-1", title: "Decision", status: "closed", priority: 4, type: "decision" }],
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
    name: "thread",
    input: threadInput,
    cli: [threadRow],
    args: ["show", "task-1", "--include-comments", "--json", "--sandbox"],
    result: { status: "acknowledged", target: "task-1", comments: [submission, followup], complete: null },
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

describe("directed dependency addition", () => {
  const link = { id: row.id, dependsOn: "task-2", type: "blocks" };
  const receipt = {
    schema_version: 1,
    status: "added",
    issue_id: row.id,
    depends_on_id: link.dependsOn,
    type: link.type,
  };
  function pair() {
    const f = fixture();
    f.reply
      .mockResolvedValueOnce(JSON.stringify([row]))
      .mockResolvedValueOnce(JSON.stringify([{ ...row, id: link.dependsOn }]));
    return f;
  }
  test("approves both exact reads and the attributed directed write together", async () => {
    const f = pair();
    f.output(JSON.stringify(receipt));
    const { output } = await f.execute("addDependency", link);
    expect(output).toStrictEqual({
      operation: "addDependency",
      target: link,
      actor,
      status: "acknowledged",
      reference: row.id,
    });
    const commands = [
      "bd show task-1 --json --sandbox",
      "bd show task-2 --json --sandbox",
      `bd dep add task-1 task-2 --type blocks --json --actor ${actor} --sandbox`,
    ];
    expect(f.permission.mock.calls.map(([p]) => p.resources)).toEqual([commands]);
    expect(f.spawns().map(([, args]) => ["bd", ...args].join(" "))).toEqual(commands);
  });
  const expanded = JSON.stringify([{ ...row, id: "task-234", notes: "private issue sentinel" }]);
  test.each([
    ["id", "mismatch", expanded, /different issue ID/i],
    ["dependsOn", "mismatch", expanded, /different issue ID/i],
    ["dependsOn", "timeout", new PrimeTimeoutError(1, "private command sentinel"), /timed out/i],
    [
      "dependsOn",
      "CLI failure",
      new PrimeProcessError(1, "private stderr sentinel", "bd show", "private stdout sentinel"),
      /CLI could not read/i,
    ],
  ] as const)("withholds mutation after %s preflight %s", async (field, _cause, evidence, expectedDetail) => {
    const f = fixture();
    if (field === "dependsOn") f.reply.mockResolvedValueOnce(JSON.stringify([row]));
    if (typeof evidence === "string") f.reply.mockResolvedValueOnce(evidence);
    else f.reply.mockRejectedValueOnce(evidence);
    const { output, content } = await f.execute("addDependency", link);
    expect(output.status).toBe("failed");
    expect(output.detail).toMatch(expectedDetail);
    expect(content).not.toMatch(/task-234|private .* sentinel/);
    const checked = field === "id" ? [link.id] : [link.id, link.dependsOn];
    expect(f.spawns().map(([, args]) => args)).toEqual(checked.map((id) => ["show", id, "--json", "--sandbox"]));
    expect(f.acknowledged).not.toHaveBeenCalled();
    expect(output.detail?.startsWith(`${field}: `)).toBe(true);
  });
  test("rejects self-links and hierarchy edits before permission", async () => {
    const f = fixture();
    await expect(f.executeRaw("addDependency", { ...link, dependsOn: row.id })).rejects.toThrow("distinct");
    await expect(f.executeRaw("addDependency", { ...link, type: "parent-child" })).rejects.toThrow("type");
    await expect(f.executeRaw("addDependency", { ...link, dependsOn: "external:project:cap" })).rejects.toThrow(
      "external",
    );
    expect(f.permission).not.toHaveBeenCalled();
  });
  test.each([
    { schema_version: 2 },
    { issue_id: "task-3" },
    { depends_on_id: "task-3" },
    { type: "related" },
    { status: "removed" },
  ])("does not retry a mismatched receipt %o", async (mismatch) => {
    const f = pair();
    f.output(JSON.stringify({ ...receipt, ...mismatch }));
    expect((await f.execute("addDependency", link)).output).toMatchObject({ status: "uncertain", target: link });
    expect(f.spawns()).toHaveLength(3);
  });
});

describe("continuity catalog and executor attribution", () => {
  test("declares native namespace operations and structured output branches", () => {
    const f = fixture();
    expect(f.tools.map((t) => t.name)).toEqual([
      "find",
      "get",
      "thread",
      "edges",
      "memories",
      "recall",
      "claim",
      "release",
      "note",
      "comment",
      "update",
      "close",
      "reopen",
      "addDependency",
      "create",
      "remember",
    ]);
    for (const tool of f.tools) {
      expect(tool.options).toEqual({ namespace: "beads", permission: "shell", codemode: true });
      expect(tool.output).toHaveProperty("anyOf");
    }
    const find = f.registered("find").description;
    expect(find).toMatch(/\bready work\b/i);
    expect(find).toMatch(/\bpriority\b/i);
    expect(f.registered("get").description).toMatch(/\bissue fields\b/i);
    expect(f.registered("thread").description).toMatch(/discussion.*submission/i);
    expect(f.registered("reopen").description).toMatch(/closed issue.*reason/i);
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
  test.each([{}, { parent: "epic-1" }])("creation without discovery requests only the write: %j", async (fields) => {
    const f = fixture();
    f.output(JSON.stringify(row));
    const { output } = await f.execute("create", {
      title: row.title,
      type: row.issue_type,
      priority: row.priority,
      ...fields,
    });
    expect(output.status).toBe("acknowledged");
    expect(f.permission.mock.calls[0]?.[0].resources).toEqual([expect.stringMatching(/^bd create /)]);
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["create"]);
  });
  test("failed discovery lookup cannot dispatch create or report a write", async () => {
    const f = fixture();
    f.reply.mockRejectedValue(new PrimeProcessError(1, "private diagnostic", "bd show"));
    const input = { title: "new", type: "task", priority: 2, discoveredFrom: row.id };
    const { output } = await f.execute("create", input);
    expect(output).toMatchObject({
      status: "failed",
      actor,
      target: input,
      detail: expect.stringContaining("preflight"),
    });
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["show"]);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });
  for (const { name, label = name, input, cli, args, resource, result } of cases) {
    const guarded = guardedCases.includes(name);
    if (guarded)
      test(`${name} refuses a longer resolved ID before continuing`, async () => {
        const f = fixture();
        f.output(JSON.stringify([{ ...row, id: "task-123" }]));
        const { output } = await f.execute(name, input);
        expect(output).toMatchObject({
          status: "failed",
          ...(name === "edges" ? {} : { actor }),
          target: result.target,
          detail: expect.stringContaining("preflight"),
        });
        expect(f.spawns().map(([, args]) => args)).toEqual([["show", row.id, "--json", "--sandbox"]]);
        expect(f.acknowledged.mock.calls).toStrictEqual(name === "edges" ? [["session-1", output]] : []);
      });
    test(`${label} uses the exact approved argv in the invocation directory`, async () => {
      const f = fixture();
      if (guarded) f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      f.output(JSON.stringify(cli));
      const context = invocation();
      await f.execute(name, input, context);
      const spawns = f.spawns();
      const expected: typeof spawns = [];
      if (guarded) expected.push(["/project", ["show", row.id, "--json", "--sandbox"], { signal: context.signal }]);
      expected.push(["/project", args, { signal: context.signal }]);
      expect(spawns).toEqual(expected);
      expect(spawns[0]?.[2]?.signal).toBe(context.signal);
      expect(f.permission.mock.calls).toEqual([
        [
          {
            action: "shell",
            agent: "restricted-worker",
            sessionID: "session-1",
            save: [],
            source: { type: "tool", messageID: "message-1", id: "call-1" },
            resources: [...(guarded ? ["bd show task-1 --json --sandbox"] : []), resource ?? ["bd", ...args].join(" ")],
          },
        ],
      ]);
    });
  }

  const blankText = " \n\t";
  const validCreate = { title: "a task", type: "task", priority: 2 };

  test.each([
    ["find", { view: "search", text: blankText }, "Invalid text"],
    ["find", { view: "search", text: "query", assignee: blankText }, "Invalid assignee"],
    ["find", { view: "ready", assignee: blankText }, "Invalid assignee"],
    ["find", { view: "list", assignee: blankText }, "Invalid assignee"],
    ["create", { ...validCreate, title: blankText }, "Invalid title"],
    ["create", { ...validCreate, description: blankText }, "Invalid description"],
    ["create", { ...validCreate, acceptance: blankText }, "Invalid acceptance"],
    ["create", { ...validCreate, design: blankText }, "Invalid design"],
    ["memories", { search: blankText }, "Invalid search"],
    ["note", { ...note, text: blankText }, "Invalid text"],
    ["remember", { key: "lesson", text: blankText }, "Invalid text"],
    ["close", { id: row.id, reason: blankText }, "Invalid reason"],
    ["find", { view: "search", text: "q", parent: "epic" }, "parent unsupported"],
    ["find", { view: "ready", status: "open" }, "Invalid status"],
    ["find", { view: "ready", priority: -1 }, "priority"],
    ["find", { view: "list", priority: 5 }, "priority"],
    ["find", { view: "ready", priority: 1.5 }, "priority"],
    ["find", { view: "list", priority: "0" }, "priority"],
    ["find", { view: "ready", type: "custom-type" }, "type"],
    ["find", { view: "list", type: ["bug"] }, "type"],
    ["find", { view: "search", text: "q", priority: 0 }, "priority"],
    ["find", { view: "search", text: "q", type: "bug" }, "type"],
    ["find", { view: "blocked", priority: 0 }, "priority"],
    ["find", { view: "blocked", type: "bug" }, "type"],
    ["update", { id: "task-1", set: { status: "closed" } }, "Invalid update status"],
    ["create", { title: "a", type: "task", priority: 2, assignee: actor }, "assignee"],
    ["create", { title: "a", type: "decision", priority: 2 }, "Invalid issue type"],
    ["get", { ids: ["task-1", "task-1"] }, "Invalid ids"],
    ["thread", { id: "--include-comments" }, "Invalid id"],
    ["thread", { id: "show task-1" }, "Invalid id"],
    ["thread", { id: ["task-1", "task-2"] }, "Invalid id"],
    ["thread", { id: "task-1", flags: ["--force"] }, "flags"],
    ["remember", { key: "lesson", text: "hello", actor: "human" }, "actor"],
    ["remember", { key: "lesson", text: "hello", force: true }, "force"],
    ["comment", { ...comment, author: "human" }, "author"],
    ["comment", { ...comment, actor: "human" }, "actor"],
    ["comment", { ...comment, text: blankText }, "Invalid text"],
    ["comment", { ...comment, id: "--all" }, "Invalid id"],
    ["release", { ...release, actor: "human" }, "actor"],
    ["release", { ...release, assignee: "another-worker" }, "assignee"],
    ["release", { ...release, force: true }, "force"],
    ["release", { ...release, status: "in_progress" }, "status"],
    ["release", { ...release, reason: "add a comment" }, "reason"],
    ["release", { id: "--all" }, "Invalid id"],
    ["reopen", { id: row.id }, "Invalid reason"],
    ["reopen", { ...reopen, reason: " \n\t" }, "Invalid reason"],
    ["reopen", { ...reopen, reason: "text\0" }, "Invalid reason"],
    ["reopen", { ...reopen, id: "--all" }, "Invalid id"],
    ["reopen", { ...reopen, id: [row.id] }, "Invalid id"],
    ["reopen", { ...reopen, actor: "human" }, "actor"],
    ["recall", { key: "lesson", cwd: "/elsewhere" }, "cwd"],
  ] satisfies [Operation, unknown, string][])(
    "%s rejects raw input before permission (%j)",
    async (name, input, message) => {
      const f = fixture();
      await expect(f.executeRaw(name, input)).rejects.toThrow(message);
      expect(f.permission).not.toHaveBeenCalled();
      expect(f.bd).not.toHaveBeenCalled();
      expectSchema(f.registered(name).input, input, false);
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
    await expect(f.execute("thread", threadInput)).rejects.toBe(denial);
    await expect(f.execute("reopen", reopen)).rejects.toBe(denial);
    await expect(f.execute("find", filteredReady)).rejects.toBe(denial);
    expect(f.permission).toHaveBeenCalledTimes(7);
    expect(f.spawns()).toHaveLength(0);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });

  test("rechecks actual session location after approval", async () => {
    const f = fixture();
    f.permission.mockImplementation(async () => f.move("/elsewhere"));
    await expect(f.execute("get", { ids: ["task-1"] })).rejects.toThrow("location");
    f.move("/project");
    await expect(f.execute("thread", threadInput)).rejects.toThrow("location");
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

  test.each([
    ["unload", "note", note],
    ["Stop", "find", filteredList],
  ] as const)("%s aborts %s awaiting approval and late approval cannot spawn it", async (trigger, name, input) => {
    const f = fixture();
    const abort = new AbortController();
    if (trigger === "unload") f.dependencies.signal = abort.signal;
    const context = trigger === "Stop" ? invocation(abort.signal) : invocation();
    const approval = Promise.withResolvers<void>();
    const permissionRequested = Promise.withResolvers<void>();
    f.permission.mockImplementation(() => {
      permissionRequested.resolve();
      return approval.promise;
    });
    const pending = f.execute(name, input, context);
    await Promise.race([permissionRequested.promise, pending]);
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
      f.version.mockResolvedValue("1.5.0");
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
      f.version.mockResolvedValue(afterApproval ? "1.5.0" : "1.3.0");
      f.permission.mockImplementation(async () => {
        f.version.mockResolvedValue("1.3.0");
      });
      await expect(f.execute("get", { ids: ["task-1"] })).rejects.toThrow("Installed bd 1.3.0 is unsupported");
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

describe("guarded close", () => {
  const input = { id: row.id, reason: "--" };
  test.each([
    ["prefix", { ...row, id: "task-123" }],
    ["already closed", closedIssue],
    ["unknown status", { ...row, status: "" }],
  ] as const)("refuses %s before writing", async (_, issue) => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([issue]));
    const { output } = await f.execute("close", input);
    expect(output.status).toBe("failed");
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["show"]);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });
  test("authorizes both commands and checks the literal closure reason", async () => {
    const f = fixture();
    const issue = { ...row, status: "closed", close_reason: input.reason };
    f.reply.mockResolvedValueOnce(JSON.stringify([row])).mockResolvedValueOnce(JSON.stringify([issue]));
    const { output } = await f.execute("close", input);
    expect(f.permission.mock.calls[0]?.[0].resources).toEqual([
      "bd show task-1 --json --sandbox",
      `bd close task-1 --reason=-- --json --actor ${actor} --sandbox`,
    ]);
    expect(output).toMatchObject({ status: "acknowledged", target: row.id, actor, reference: row.id, issue });
  });
  test("a different reason after dispatch leaves the write uncertain", async () => {
    const f = fixture();
    f.reply
      .mockResolvedValueOnce(JSON.stringify([row]))
      .mockResolvedValueOnce(JSON.stringify([{ ...closedIssue, close_reason: "other" }]));
    const { output } = await f.execute("close", input);
    expect(output.status).toBe("uncertain");
    expect(f.spawns()).toHaveLength(2);
    expect(f.acknowledged).toHaveBeenCalledTimes(1);
  });
});

describe("reasoned reopen", () => {
  test("authorizes both exact resources before show and passes the literal reason in one write argument", async () => {
    const f = fixture();
    const context = invocation();
    const show = ["show", row.id, "--json", "--sandbox"];
    const write = ["reopen", row.id, `--reason=${reopen.reason}`, "--json", "--actor", actor, "--sandbox"];
    f.permission.mockImplementation(async () => {
      expect(f.spawns()).toHaveLength(0);
    });
    f.reply.mockResolvedValueOnce(JSON.stringify([closedIssue])).mockResolvedValueOnce(JSON.stringify([reopenedIssue]));

    const { output } = await f.execute("reopen", reopen, context);
    expect(f.permission.mock.calls).toEqual([
      [
        {
          action: "shell",
          agent: context.agent,
          sessionID: context.sessionID,
          save: [],
          source: { type: "tool", messageID: context.messageID, id: context.id },
          resources: [
            "bd show task-1 --json --sandbox",
            "bd reopen task-1 '--reason=--force='\\''regression'\\''\n  keep this literal  ' --json --actor " +
              actor +
              " --sandbox",
          ],
        },
      ],
    ]);
    expect(f.spawns()).toEqual([
      ["/project", show, { signal: context.signal }],
      ["/project", write, { signal: context.signal }],
    ]);
    expect(output).toEqual({
      operation: "reopen",
      target: row.id,
      actor,
      status: "acknowledged",
      reference: row.id,
      issue: reopenedIssue,
    });
    expect(f.acknowledged.mock.calls).toStrictEqual([[context.sessionID, output]]);
  });

  test.each([
    ["prefix resolution", JSON.stringify([{ ...closedIssue, id: "task-123" }]), /different issue ID/i],
    ["open", JSON.stringify([reopenedIssue]), /requires .* closed/i],
    ["in progress", JSON.stringify([{ ...closedIssue, status: "in_progress" }]), /requires .* closed/i],
    ["ambiguous", JSON.stringify([closedIssue, closedIssue]), /usable issue/i],
    ["missing status", JSON.stringify([{ id: row.id }]), /requires .* closed/i],
    ["malformed", "{private parser input", /usable issue/i],
    [
      "nonzero exit",
      new PrimeProcessError(
        1,
        "private stderr: schema migration requires an operator decision",
        "bd show",
        JSON.stringify([{ ...closedIssue, notes: "private stdout" }]),
      ),
      /CLI could not read/i,
    ],
  ] as const)("withholds the write after %s preflight", async (_label, evidence, cause) => {
    const f = fixture();
    if (typeof evidence === "string") f.output(evidence);
    else f.reply.mockRejectedValue(evidence);
    const { output, content } = await f.execute("reopen", reopen);
    expect(output).toEqual({
      operation: "reopen",
      target: row.id,
      actor,
      status: "failed",
      detail: expect.stringMatching(cause),
    });
    expect(content).not.toMatch(/private|task-123|migration|exact requested ID/i);
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["show"]);
    expect(f.acknowledged).not.toHaveBeenCalled();
  });

  test.each([["timeout", new PrimeTimeoutError(1, "bd show"), /timed out/i, /timed out/i]] as const)(
    "reports %s in get and guarded reopen",
    async (_label, evidence, getCause, preflightCause) => {
      const f = fixture();
      f.reply.mockRejectedValue(evidence);
      const { output: read } = await f.execute("get", { ids: [row.id] });
      expect(read).toMatchObject({ status: "failed", detail: expect.stringMatching(getCause) });
      f.acknowledged.mockClear();

      const { output, content } = await f.execute("reopen", reopen);
      expect(output).toEqual({
        operation: "reopen",
        target: row.id,
        actor,
        status: "failed",
        detail: expect.stringMatching(preflightCause),
      });
      expect(content).not.toMatch(/private|migrate_consent|human_decision_required|exact requested ID/i);
      expect(f.spawns().map(([, args]) => args)).toEqual([
        ["show", row.id, "--json", "--sandbox"],
        ["show", row.id, "--json", "--sandbox"],
      ]);
      expect(f.acknowledged).not.toHaveBeenCalled();
    },
  );

  test.each(["Stop", "moved", "guard held", "executor changed"] as const)(
    "rechecks %s between show and reopen without recording a started write",
    async (change) => {
      const f = fixture();
      const abort = new AbortController();
      const stopped = new Error("fixture Stop");
      const context = { ...invocation(abort.signal) };
      f.reply.mockImplementation(async () => {
        if (change === "Stop") abort.abort(stopped);
        if (change === "moved") f.move("/elsewhere");
        if (change === "guard held") f.version.mockResolvedValue("1.3.0");
        if (change === "executor changed") Object.assign(context, { agent: "other-worker" });
        return JSON.stringify([closedIssue]);
      });
      const pending = f.execute("reopen", reopen, context);
      if (change === "Stop") await expect(pending).rejects.toBe(stopped);
      else await expect(pending).rejects.toThrow(/location|held|Executor changed/);
      expect(f.spawns().map(([, args]) => args[0])).toEqual(["show"]);
      expect(f.acknowledged).not.toHaveBeenCalled();
    },
  );

  test.each([
    ["empty output", ""],
    ["wrong issue", JSON.stringify([{ ...reopenedIssue, id: "task-2" }])],
    ["multiple issues", JSON.stringify([reopenedIssue, reopenedIssue])],
    ["closed issue", JSON.stringify([closedIssue])],
    ["nonzero exit", new PrimeProcessError(1, reopen.reason, "bd reopen", JSON.stringify([reopenedIssue]))],
  ])("retains uncertainty once after %s from the write", async (_label, evidence) => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([closedIssue]));
    if (typeof evidence === "string") f.reply.mockResolvedValueOnce(evidence);
    else f.reply.mockRejectedValueOnce(evidence);
    const { output } = await f.execute("reopen", reopen);
    expect(output).toEqual({
      operation: "reopen",
      target: row.id,
      actor,
      status: "uncertain",
      detail: expect.stringMatching(/get.*history/i),
    });
    expect(output.detail).not.toContain("keep this literal");
    expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", output]]);
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["show", "reopen"]);
  });

  test("propagates Stop after the write starts and retains reason-free recovery", async () => {
    const f = fixture();
    const abort = new AbortController();
    const stopped = new Error(reopen.reason);
    f.reply.mockResolvedValueOnce(JSON.stringify([closedIssue])).mockImplementationOnce(async () => {
      abort.abort(stopped);
      throw stopped;
    });
    await expect(f.execute("reopen", reopen, invocation(abort.signal))).rejects.toBe(stopped);
    expect(f.acknowledged.mock.calls).toEqual([
      ["session-1", { operation: "reopen", target: row.id, actor, status: "uncertain", detail: expect.any(String) }],
    ]);
    expect(JSON.stringify(f.acknowledged.mock.calls)).not.toContain("keep this literal");
    expect(f.spawns().map(([, args]) => args[0])).toEqual(["show", "reopen"]);
  });
});

describe("continuity outcome evidence", () => {
  test("thread accepts either native empty shape with an exact ID and explicit zero", async () => {
    for (const comments of [undefined, []]) {
      const f = fixture();
      f.output(JSON.stringify([{ ...row, comment_count: 0, comments }]));
      expect((await f.execute("thread", threadInput)).output).toStrictEqual({
        operation: "thread",
        target: row.id,
        status: "acknowledged",
        comments: [],
        complete: null,
      });
    }
  });

  test.each([
    ["unresolved issue", row.id, []],
    ["ambiguous issue", row.id, [threadRow, threadRow]],
    ["shortened ID with populated discussion", "task", [threadRow]],
    ["shortened ID with empty discussion", "task", [{ ...row, comment_count: 0 }]],
    ["wrong target", "task-2", [threadRow]],
    ["missing count", row.id, [{ ...row, comments: [] }]],
    ["explicit omission", row.id, [{ ...row, comment_count: 0, comments_omitted: true }]],
    ["explicit truncation", row.id, [{ ...threadRow, truncated: true }]],
    ["null comments", row.id, [{ ...row, comment_count: 0, comments: null }]],
    ["omitted comments", row.id, [{ ...row, comment_count: 1 }]],
    ["short comment array", row.id, [{ ...threadRow, comment_count: 3 }]],
    ["excess comment array", row.id, [{ ...threadRow, comment_count: 0 }]],
    ["negative count", row.id, [{ ...threadRow, comment_count: -1 }]],
    ["count overflow", row.id, [{ ...threadRow, comment_count: Number.MAX_SAFE_INTEGER + 1 }]],
    ["foreign comment", row.id, [{ ...threadRow, comments: [submission, { ...followup, issue_id: "task-2" }] }]],
    ["invalid author", row.id, [{ ...threadRow, comments: [submission, { ...followup, author: 42 }] }]],
    [
      "invalid timestamp",
      row.id,
      [{ ...threadRow, comments: [submission, { ...followup, created_at: "private datum" }] }],
    ],
    [
      "nonexistent calendar date",
      row.id,
      [{ ...threadRow, comments: [submission, { ...followup, created_at: "2026-02-30T11:00:00Z" }] }],
    ],
    ["invalid supplied ID", row.id, [{ ...threadRow, comments: [submission, { ...followup, id: null }] }]],
    ["invalid text", row.id, [{ ...threadRow, comments: [submission, { ...followup, text: null }] }]],
  ])("thread rejects %s without returning any discussion fields", async (_label, id, cli) => {
    const f = fixture();
    f.output(JSON.stringify(cli));
    const result = await f.execute("thread", { id });
    expect(JSON.stringify(result)).not.toMatch(/private|abc123|Review pending/);
    const { output } = result;
    expect(output).toStrictEqual({ operation: "thread", target: id, status: "failed", detail: expect.any(String) });
    expect(JSON.stringify(f.acknowledged.mock.calls)).not.toMatch(/private|abc123|Review pending/);
    expect(f.spawns()).toHaveLength(1);
  });

  test.each([
    ["malformed JSON", `[{"notes":"private truncated text`, /usable discussion/i],
    ["timeout", new PrimeTimeoutError(1, "private command diagnostic"), /timed out/i],
    [
      "other nonzero exit",
      new PrimeProcessError(1, "private stderr: schema migration required", "bd show", "private stdout"),
      /usable discussion/i,
    ],
  ] as const)("thread reports %s with a private diagnostic", async (_label, failure, cause) => {
    const f = fixture();
    if (typeof failure === "string") f.output(failure);
    else f.reply.mockRejectedValue(failure);
    const result = await f.execute("thread", threadInput);
    expect(result.output).toStrictEqual({
      operation: "thread",
      target: row.id,
      status: "failed",
      detail: expect.stringMatching(cause),
    });
    expect(JSON.stringify(result)).not.toMatch(/private|migrate_consent|human_decision_required|v66|v74/i);
    expect(f.acknowledged.mock.calls).toEqual([["session-1", result.output]]);
    expect(f.spawns().map(([, args]) => args)).toEqual([["show", row.id, "--include-comments", "--json", "--sandbox"]]);
  });

  for (const [form, refusal] of [
    ["plain", migrationRefusal],
    ["prefixed", prefixedMigrationRefusal],
    [
      "prefixed with trailing diagnostics",
      new PrimeProcessError(1, `${prefixedMigrationRefusal.stderr}\nprivate trailing diagnostic {notice}\n`, "bd show"),
    ],
  ] as const) {
    test.each([
      ["get", { ids: [row.id, "task-unread"] }, "failed", ["show", row.id, "--json", "--sandbox"]],
      ["thread", threadInput, "failed", ["show", row.id, "--include-comments", "--json", "--sandbox"]],
      ["claim", { id: row.id }, "failed", ["show", row.id, "--json", "--sandbox"]],
      ["reopen", reopen, "failed", ["show", row.id, "--json", "--sandbox"]],
      ["create", { title: "New task", type: "task", priority: 2 }, "uncertain", null],
    ] as const)(`handles the ${form} migration refusal in %s`, async (operation, input, status, args) => {
      const f = fixture();
      f.reply.mockRejectedValue(refusal);
      const { output, content } = await f.execute(operation, input);
      expect(output.status).toBe(status);
      expect(content).not.toMatch(
        /auto-applying|smart gate|migrate_consent|human_decision_required|v74|bd (?:migrate|dolt|sync)|--force|private trailing diagnostic/,
      );
      expect(output.detail).toMatch(
        /stop.*operator must decide.*back up first with the older bd version that last worked with this store.*\/releases\/tag\/v1\.5\.0/i,
      );
      expect(f.spawns()).toHaveLength(1);
      if (args) expect(f.spawns()[0]?.[1]).toEqual(args);
      if (operation === "get") {
        expect(output.detail).toContain("Unread: task-unread");
        expect(output.detail).not.toContain("missing");
      }
      if (operation === "claim" || operation === "reopen") expect(f.acknowledged).not.toHaveBeenCalled();
      if (operation === "create") {
        expect(f.spawns()[0]?.[1][0]).toBe("create");
        expect(output.detail).toMatch(/check durable state before considering another write/i);
        expect(f.acknowledged.mock.calls).toEqual([["session-1", output]]);
      }
    });
  }

  test.each([
    ["an ordinary mention", "schema migration mentions migrate_consent without a structured field", ""],
    ["quoted prose", 'Issue text mentions the field "migrate_consent": but gives no decision', ""],
    ["a false decision flag", '{"migrate_consent":{"human_decision_required":false}}', ""],
    ["an absent decision flag", '{"migrate_consent":{"severity":"blocking"}}', ""],
    ["a non-boolean decision flag", '{"migrate_consent":{"human_decision_required":"true"}}', ""],
    ["a refusal on stdout only", "ordinary error", migrationRefusal.stderr],
  ] as const)("continues a batch with %s", async (_label, stderr, stdout) => {
    const f = fixture();
    f.reply
      .mockRejectedValueOnce(new PrimeProcessError(1, stderr, "bd show", stdout))
      .mockResolvedValueOnce(JSON.stringify([row]));
    const { output, content } = await f.execute("get", { ids: ["task-other", row.id] });
    expect(output).toMatchObject({
      status: "acknowledged",
      issues: { [row.id]: row },
      failed: [{ id: "task-other", detail: expect.stringContaining(stderr) }],
      complete: false,
    });
    expect(content).not.toContain("An operator must decide");
    expect(f.spawns().map(([, args]) => args[1])).toEqual(["task-other", row.id]);
  });

  test("Stop propagates during a thread read without returning or recording the reply", async () => {
    const f = fixture();
    const abort = new AbortController();
    const stopped = new Error("fixture Stop");
    f.reply.mockImplementation(async () => {
      abort.abort(stopped);
      return JSON.stringify([threadRow]);
    });
    await expect(f.execute("thread", threadInput, invocation(abort.signal))).rejects.toBe(stopped);
    expect(f.acknowledged).not.toHaveBeenCalled();
    expect(f.spawns()[0]?.[2]?.signal).toBe(abort.signal);
    expect(f.spawns()).toHaveLength(1);
  });

  test.each([
    ["note", "uncertain", note, notedIssue],
    ["note", "acknowledged", note, notedIssue],
    ["release", "uncertain", release, row],
    ["release", "acknowledged", release, row],
  ] as const)(
    "%s aborted after spawn throws AbortError and reports %s evidence once",
    async (operation, status, input, issue) => {
      const f = fixture();
      f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
      expect(f.spawns()).toHaveLength(2);
    },
  );

  test("a note whose native launch fails rejects without recovery", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
    f.reply.mockImplementation((args) => runBd(process.execPath, args));
    const execution = f.execute("note", note);
    await expect(execution).rejects.toBeInstanceOf(PrimeLaunchError);
    await expect(execution).rejects.toHaveProperty("cause.code", expect.any(String));
    expect(f.acknowledged).not.toHaveBeenCalled();
    expect(f.spawns()).toHaveLength(2);
  });

  test.each(["runner", "decoder"])("an unexpected %s fault rejects a note and retains recovery", async (source) => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
      expect(f.spawns()).toHaveLength(2);
    } finally {
      decoder.mockRestore();
    }
  });

  test("a timed-out note returns uncertainty and reports it once", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
    expect(f.spawns()).toHaveLength(2);
  });

  test("notification failure retains the original diagnostic and persistence outcome", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
    expect(f.spawns()).toHaveLength(2);
  });

  for (const { name, label = name, input, cli, result } of cases) {
    const guarded = guardedCases.includes(name);
    test(`${label} reports the exact evidenced payload`, async () => {
      const f = fixture();
      if (guarded) f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      f.output(JSON.stringify(cli));
      const expected = { operation: name, ...result };
      expect((await f.execute(name, input)).output).toStrictEqual(expected);
      expect(f.acknowledged.mock.calls).toStrictEqual([["session-1", expected]]);
    });

    test(`${label} classifies unsupported CLI evidence without retry`, async () => {
      const f = fixture();
      if (guarded) f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      f.output(name === "memories" ? '{"schema_version":2}' : "{}");
      expect((await f.execute(name, input)).output).toStrictEqual({
        operation: name,
        target: result.target,
        ...(result.actor ? { actor } : {}),
        status: result.actor ? "uncertain" : "failed",
        detail:
          name === "thread" ? expect.any(String) : name === "get" ? `task-1: ${unsupportedReply}` : unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(guarded ? 2 : 1);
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
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
    const input = { ...comment, text: "--" };
    const matching = { ...commentReply, text: input.text };
    f.output(JSON.stringify(matching));
    expect((await f.execute("comment", input)).output).toMatchObject({
      status: "acknowledged",
      reference: commentID,
      comment: matching,
    });
    expect(f.spawns().at(-1)?.[1].slice(-2)).toEqual(["--", "--"]);
    for (const reply of [
      { ...matching, id: "" },
      { ...matching, id: 123 },
      { ...matching, issue_id: "task-2" },
      { ...matching, author: "another-worker" },
      { ...matching, text: " -- " },
      [matching],
    ]) {
      const before = f.spawns().length;
      f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      f.output(JSON.stringify(reply));
      expect((await f.execute("comment", input)).output).toEqual({
        operation: "comment",
        target: "task-1",
        actor,
        status: "uncertain",
        detail: unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(before + 2);
    }
  });

  test("release acknowledges only a matching, open and unassigned issue and never retries", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
      f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      f.output(JSON.stringify(reply));
      expect((await f.execute("release", release)).output).toEqual({
        operation: "release",
        target: "task-1",
        actor,
        status: "uncertain",
        detail: unsupportedReply,
      });
      expect(f.spawns()).toHaveLength(before + 2);
    }
  });

  test("release keeps native exit 1 uncertain even when the diagnostic says assignee mismatch", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
    expect(f.spawns()).toHaveLength(2);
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
      f.reply.mockResolvedValueOnce(JSON.stringify([native]));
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
      expect(f.spawns()).toHaveLength(2);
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
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
      f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
    f.output(JSON.stringify([...Array.from({ length: 50 }, () => edge), { id: "task-2" }]));
    expect((await f.execute("edges", { id: "task-1", direction: "down" })).output).toMatchObject({
      status: "failed",
      detail: expect.stringContaining("Unsupported CLI acknowledgement"),
    });
  });

  test("claim uses observed non-claim evidence; ambiguous claim/create keep target and actor without retry", async () => {
    const f = fixture();
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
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
    f.reply.mockResolvedValueOnce(JSON.stringify([row]));
    f.reply.mockRejectedValue(
      new PrimeProcessError(1, `Error updating task-1: issue already claimed\n${conflict}`, "bd update"),
    );
    expect((await f.execute("claim", { id: "task-1" })).output).toMatchObject({
      status: "not-claimed",
      target: "task-1",
      actor,
    });
    expect(f.spawns()).toHaveLength(5);

    const fault = new TypeError("fixture fault while classifying the CLI error");
    const parse = JSON.parse;
    const decoder = spyOn(JSON, "parse").mockImplementation((text, reviver) => {
      if (text === conflict) throw fault;
      return parse(text, reviver);
    });
    try {
      f.acknowledged.mockClear();
      f.reply.mockResolvedValueOnce(JSON.stringify([row]));
      await expect(f.execute("claim", { id: "task-1" })).rejects.toBe(fault);
      expect(f.acknowledged.mock.calls).toStrictEqual([
        ["session-1", { operation: "claim", target: "task-1", actor, status: "uncertain", detail: fault.message }],
      ]);
      expect(f.spawns()).toHaveLength(7);
    } finally {
      decoder.mockRestore();
    }
  });

  test.each([
    ["Unable to enforce the assignment policy.", false],
    ["Use --force to continue.", true],
    ["Use -f to continue.", true],
    ["You can force the claim.", true],
    ["You can override the refusal.", true],
  ] as const)("handles claim diagnostic %s for both refusal outcomes", async (diagnostic, advice) => {
    for (const status of ["not-claimed", "uncertain"] as const) {
      const f = fixture();
      const stderr =
        status === "not-claimed"
          ? JSON.stringify({
              error: "1 of 1 issues failed to update",
              failed: [
                {
                  id: row.id,
                  error: `updating issue: issue already claimed: already assigned to holder. ${diagnostic}`,
                },
              ],
              schema_version: 1,
            })
          : diagnostic;
      f.reply
        .mockResolvedValueOnce(JSON.stringify([row]))
        .mockRejectedValueOnce(new PrimeProcessError(1, stderr, "bd update"));
      const { output, content } = await f.execute("claim", { id: row.id });
      expect(output.status).toBe(status);
      if (advice) {
        expect(output.detail).toMatch(/refused the claim|inspect current issue state/i);
        expect(content).not.toContain(diagnostic);
      } else {
        expect(output.detail).toContain(diagnostic);
      }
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
