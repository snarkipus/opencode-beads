import type { Plugin } from "@opencode/plugin";
import type { Info } from "@opencode/plugin/promise/tool";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { isAbsolute, parse, relative, sep } from "node:path";
import { FIND_ISSUE_TYPES, inputs, outputFor, type JS } from "./continuity-schemas";
import { BEADS_UPGRADE_NOTES, checkBeadsStore, createGuardRuntime, unsupportedBeadsVersionMessage } from "./guard";
import { PrimeLaunchError, PrimeProcessError, PrimeTimeoutError, runBd } from "./prime";

/** Host location and session authority used to verify the invocation before spawning Beads. */
export type ContinuityHost = Pick<Plugin.Context, "location"> & {
  permission: Pick<Plugin.Context["permission"], "assert">;
  session: Pick<Plugin.Context["session"], "get">;
};

/** Operation-specific result; an uncertain write may have landed and needs readback, not automatic retry. */
export interface ContinuityResult {
  operation: Operation;
  target: string | string[] | Record<string, unknown>;
  actor?: string;
  status: "acknowledged" | "not-claimed" | "landed-uncommitted" | "uncertain" | "failed" | "found" | "missing";
  reference?: string;
  value?: string;
  data?: Record<string, unknown>;
  comment?: { id: string; issue_id: string; author: string; text: string };
  comments?: Array<{ id?: string; issue_id: string; author: string; created_at: string; text: string }>;
  issue?: Record<string, unknown>;
  issues?: Record<string, Record<string, unknown>>;
  failed?: Array<{ id: string; detail: string }>;
  records?: Array<Record<string, unknown>>;
  memories?: Record<string, string>;
  view?: string;
  direction?: "down" | "up";
  scope?: Record<string, unknown>;
  limit?: number;
  /** Null means the reply could not establish completeness; false means results are known to be incomplete. */
  complete?: boolean | null;
  detail?: string;
  commitIndeterminate?: boolean;
}

/** Runner and path overrides for testing, plus optional result notification and lifecycle cancellation. */
export interface ContinuityDependencies {
  /** Override the normal bounded runner in tests. */
  bd?: typeof runBd;
  realpath?: (path: string) => Promise<string>;
  /** Receives an assembled result, including an uncertain write on abort; not proof of persistence. */
  acknowledged?: (sessionID: string, result: ContinuityResult) => void;
  /** Additional cancellation source combined with the individual tool invocation's signal. */
  signal?: AbortSignal;
}

/**
 * Derive stable audit attribution, not authentication or an assignment handoff.
 *
 * @param context - Session and agent of the actual invocation, not the session's default agent.
 * @throws If either part of the invocation identity is unavailable or invalid.
 */
export function executorActor(context: { sessionID: string; agent: string }): string {
  if (
    [context.sessionID, context.agent].some(
      (value) => typeof value !== "string" || !value.trim() || value.includes("\0"),
    )
  ) {
    throw new Error("Invocation executor identity unavailable; write withheld");
  }
  const label = context.agent.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 24) || "agent";
  const suffix = createHash("sha256")
    .update(context.sessionID)
    .update("\0")
    .update(context.agent)
    .digest("hex")
    .slice(0, 12);
  return `opencode:${label}:${suffix}`;
}

/** Names exposed in the typed `beads` namespace, not necessarily native CLI subcommand names. */
export type Operation =
  | "find"
  | "get"
  | "thread"
  | "edges"
  | "memories"
  | "recall"
  | "claim"
  | "release"
  | "note"
  | "comment"
  | "update"
  | "close"
  | "reopen"
  | "addDependency"
  | "create"
  | "remember";

/** Classifies operations for native execution and host recovery. */
export const OPERATION_WRITES: Readonly<Record<Operation, boolean>> = {
  find: false,
  get: false,
  thread: false,
  edges: false,
  memories: false,
  recall: false,
  claim: true,
  release: true,
  note: true,
  comment: true,
  update: true,
  close: true,
  reopen: true,
  addDependency: true,
  create: true,
  remember: true,
};

const CALL_APPROVAL = "Approval applies to this call; may prompt again.";
const DESCRIPTIONS: Record<Operation, string> = {
  find: `Find ready work, list issues, search titles or IDs, or check blocked work. Filter by priority and type only in ready and list views. Check completeness before inferring absence. ${CALL_APPROVAL}`,
  get: `Show current issue fields, including who is assigned, for up to 25 unique full IDs. Check per-ID failures and completeness. Use thread for discussion. ${CALL_APPROVAL}`,
  thread:
    "Read one Beads issue's discussion by full ID to recover submission evidence such as the submitted revision. Returns comments with author, time and any comment ID. Requires separate permission. Completeness is unknown.",
  edges: `Inspect direct dependencies and parent-child links by full ID and direction. Check blockers or which issues this one is blocking. Optionally filter by one link type. Completeness may be unknown. ${CALL_APPROVAL}`,
  memories: `Browse memory keys and values with an optional text filter. An empty map is valid. ${CALL_APPROVAL}`,
  recall: `Retrieve one memory value by exact key. An empty value can still be found. ${CALL_APPROVAL}`,
  claim: `Claim work by full issue ID, assigning the executor and setting status to in_progress. Record ownership is separate. ${CALL_APPROVAL}`,
  release: `Unclaim by full issue ID to give up your own assignment. Beads checks assignee and eligibility. ${CALL_APPROVAL}`,
  note: `Append a checkpoint to an issue's notes field by full ID. ${CALL_APPROVAL}`,
  comment: `Post a comment by full issue ID with nonblank text. The executor is the author. ${CALL_APPROVAL}`,
  update: `Change status or priority, or add or remove labels, by full issue ID. Use close or reopen for reasoned transitions. ${CALL_APPROVAL}`,
  close:
    "Close one issue by full ID with a required literal reason. Authorizes a status check and native close; already closed issues are refused.",
  reopen:
    "Reopen one closed issue by full ID with a required literal reason. Authorizes a status check and the native reopen. Assignment stays with the prior assignee.",
  addDependency:
    "Add one directed link by full IDs. For blocks, id depends on dependsOn. One approval covers both reads and the write. Acknowledgement does not imply a new link.",
  create: `Create a new issue with title, type and priority. Supports parent and discoveredFrom links. Check uncertain outcomes before retrying. ${CALL_APPROVAL}`,
  remember: `Save, store or overwrite a memory value by key. A landed write can have a failed or indeterminate commit. ${CALL_APPROVAL}`,
};

type Data = Record<string, unknown>;
const TOKEN_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;
const REOPEN_UNCERTAIN_DETAIL =
  "The Beads CLI did not acknowledge reopening. Use separately authorized get and native event history before considering another write. Escalate if event history is unavailable.";

function record(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
/**
 * Check the declared issue fields without stripping additional CLI data or inventing values.
 *
 * @param value - Untrusted issue row from the parsed CLI reply.
 */
function isIssue(value: unknown): value is Data & { id: string } {
  if (!record(value) || typeof value.id !== "string" || value.id.length > 64_000 || !TOKEN_PATTERN.test(value.id))
    return false;
  for (const key of [
    "title",
    "status",
    "issue_type",
    "assignee",
    "created_by",
    "owner",
    "notes",
    "acceptance_criteria",
    "design",
  ]) {
    if (value[key] !== undefined && typeof value[key] !== "string") return false;
  }
  for (const key of ["title", "issue_type"]) {
    if (typeof value[key] === "string" && (value[key].length === 0 || value[key].length > 64_000)) return false;
  }
  if (
    value.priority !== undefined &&
    (!Number.isInteger(value.priority) || Number(value.priority) < 0 || Number(value.priority) > 4)
  )
    return false;
  if (
    value.labels !== undefined &&
    (!Array.isArray(value.labels) || !value.labels.every((label) => typeof label === "string"))
  )
    return false;
  return true;
}
/**
 * Check nonblank text without trimming it; identifier-like fields use the stricter token grammar.
 *
 * @param data - Input object containing the field.
 * @param key - Field checked and named in the validation error.
 * @param isToken - Whether the field must be safe as a token rather than free text.
 */
function stringField(data: Data, key: string, isToken = false): string {
  const value = data[key];
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.includes("\0") ||
    value.length > 64_000 ||
    (isToken && !TOKEN_PATTERN.test(value))
  )
    throw new Error(`Invalid ${key}`);
  return value;
}
/**
 * Reject unknown keys, then shallow-copy the input with optional undefined values omitted to match JSON.
 *
 * @param data - Untrusted input object.
 * @param allowed - Keys accepted by this operation or nested patch.
 */
function fields(data: unknown, allowed: readonly string[]): Data {
  if (!record(data)) throw new Error("Expected operation input");
  for (const key of Object.keys(data)) if (!allowed.includes(key)) throw new Error(`Unsupported input: ${key}`);
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}
/**
 * Require an integer priority from 0 through 4.
 *
 * @param value - Priority supplied to create, update, or find.
 */
function validatePriority(value: unknown): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 4)
    throw new Error("Invalid priority");
}
/**
 * Validate an ordered list of 1–25 unique tokens without trimming or deduplicating it.
 *
 * @param data - Input object containing the list.
 * @param key - List field checked and named in the validation error.
 */
function list(data: Data, key: string): string[] {
  const value = data[key];
  if (!Array.isArray(value) || !value.length || value.length > 25 || new Set(value).size !== value.length)
    throw new Error(`Invalid ${key}`);
  return value.map((v) => stringField({ [key]: v }, key, true));
}
/**
 * Validate view-specific filters in error precedence order, before permission is requested.
 *
 * @param d - Operation input after unknown keys and undefined values have been handled.
 */
function validateFind(d: Data): void {
  if (!["ready", "list", "search", "blocked"].includes(String(d.view))) throw new Error("Invalid view");
  if (d.limit !== undefined && (!Number.isInteger(d.limit) || Number(d.limit) < 1 || Number(d.limit) > 50))
    throw new Error("Invalid limit");
  if (d.view === "search") stringField(d, "text");
  else if (d.text !== undefined) throw new Error("text requires search");
  if (d.parent !== undefined) {
    stringField(d, "parent", true);
    if (d.view === "search") throw new Error("parent unsupported for search");
  }
  if (d.assignee !== undefined) {
    stringField(d, "assignee");
    if (d.view === "blocked") throw new Error("assignee unsupported for blocked");
  }
  if (
    d.status !== undefined &&
    (!["list", "search"].includes(String(d.view)) ||
      !["open", "in_progress", "blocked", "deferred", "closed"].includes(String(d.status)))
  )
    throw new Error("Invalid status filter");
  if (d.labels !== undefined) list(d, "labels");
  if ((d.priority !== undefined || d.type !== undefined) && d.view !== "ready" && d.view !== "list")
    throw new Error("priority and type filters require ready or list");
  if (d.priority !== undefined) validatePriority(d.priority);
  if (d.type !== undefined && (typeof d.type !== "string" || !FIND_ISSUE_TYPES.includes(d.type)))
    throw new Error("Invalid issue type filter");
}

/**
 * Validate the update patch in error precedence order, leaving the original input intact for argv construction.
 *
 * @param patch - The unvalidated value of the update's `set` field.
 */
function validateUpdate(patch: unknown): void {
  const set = fields(patch, ["status", "priority", "addLabels", "removeLabels"]);
  if (Object.keys(set).length === 0) throw new Error("Empty update");
  if (set.status !== undefined && !["open", "in_progress", "blocked", "deferred"].includes(String(set.status)))
    throw new Error("Invalid update status; use close separately");
  if (set.priority !== undefined) validatePriority(set.priority);
  const addLabels = set.addLabels === undefined ? undefined : list(set, "addLabels");
  const removeLabels = set.removeLabels === undefined ? undefined : list(set, "removeLabels");
  if (addLabels?.some((label) => removeLabels?.includes(label))) throw new Error("Conflicting label update");
}

/**
 * Validate required create fields before optional text, references, and labels.
 *
 * @param data - Create input after unknown keys and undefined values have been handled.
 */
function validateCreate(data: Data): void {
  stringField(data, "title");
  if (!["bug", "feature", "task", "epic", "chore"].includes(String(data.type))) throw new Error("Invalid issue type");
  validatePriority(data.priority);
  for (const key of ["description", "acceptance", "design"]) {
    if (data[key] !== undefined) stringField(data, key);
  }
  if (data.parent !== undefined) stringField(data, "parent", true);
  if (data.discoveredFrom !== undefined) stringField(data, "discoveredFrom", true);
  if (data.labels !== undefined) list(data, "labels");
}

/**
 * Validate input before permission is requested; return the checked request for argv and reply matching.
 *
 * @param operation - Operation that determines allowed fields and validation order.
 * @param input - Raw tool input, checked even when the host supplied an input schema.
 * @throws On the first invalid field or unsupported combination, before invoking Beads.
 */
function validate(operation: Operation, input: unknown): Data {
  const allowed: Record<Operation, string[]> = {
    find: ["view", "parent", "assignee", "status", "labels", "text", "limit", "priority", "type"],
    get: ["ids"],
    thread: ["id"],
    edges: ["id", "direction", "types"],
    memories: ["search"],
    recall: ["key"],
    claim: ["id"],
    release: ["id"],
    note: ["id", "text"],
    comment: ["id", "text"],
    update: ["id", "set"],
    close: ["id", "reason"],
    reopen: ["id", "reason"],
    addDependency: ["id", "dependsOn", "type"],
    create: ["title", "type", "priority", "description", "acceptance", "design", "parent", "discoveredFrom", "labels"],
    remember: ["key", "text"],
  };
  const d = fields(input, allowed[operation]);
  if (["thread", "edges", "claim", "release", "note", "comment", "update", "close", "reopen"].includes(operation))
    stringField(d, "id", true);
  if (["recall", "remember"].includes(operation)) stringField(d, "key", true);
  if (["remember", "note", "comment"].includes(operation)) stringField(d, "text");
  if (operation === "close" || operation === "reopen") stringField(d, "reason");
  if (operation === "addDependency") {
    const id = stringField(d, "id", true);
    const other = stringField(d, "dependsOn", true);
    if (id === other) throw new Error("Dependency endpoints must be distinct");
    if (id.startsWith("external:") || other.startsWith("external:"))
      throw new Error("Expected issue IDs, not external capabilities");
    if (!["blocks", "related", "discovered-from"].includes(stringField(d, "type")))
      throw new Error("Invalid dependency type");
  }
  if (operation === "get") list(d, "ids");
  if (operation === "memories" && d.search !== undefined) stringField(d, "search");
  if (operation === "edges") {
    if (!["down", "up"].includes(String(d.direction))) throw new Error("Invalid direction");
    // One qualified CLI --type per operation; arbitrary dependency types remain CLI-owned.
    if (d.types !== undefined && list(d, "types").length !== 1) throw new Error("Expected one dependency type");
  }
  if (operation === "find") validateFind(d);
  if (operation === "update") validateUpdate(d.set);
  if (operation === "create") validateCreate(d);
  return d;
}

/** Plan the exact permission resources and spawn order from validated input.
 * @param operation - Registered operation.
 * @param d - Validated input.
 * @param actor - Derived executor for writes only.
 */
function argv(operation: Operation, d: Data, actor?: string): string[][] {
  const commands = operationArgs(operation, d, actor);
  if ((actor === undefined && operation !== "edges") || operation === "remember") return commands;
  if (operation === "addDependency")
    return [
      ["show", String(d.id), "--json", "--sandbox"],
      ["show", String(d.dependsOn), "--json", "--sandbox"],
      ...commands,
    ];
  const target = operation === "create" ? d.discoveredFrom : d.id;
  if (target === undefined) return commands;
  return [["show", String(target), "--json", "--sandbox"], ...commands];
}

/**
 * Build canonical CLI arguments with invocation flags before any explicit terminator.
 * Get uses one command per ID; bounded find views request one extra row to detect truncation.
 *
 * @param operation - Operation that selects the CLI command form.
 * @param d - Input already checked by the operation validator.
 * @param actor - Derived executor for writes, omitted for reads.
 */
function operationArgs(operation: Operation, d: Data, actor?: string): string[][] {
  const executionFlags = ["--json", ...(actor === undefined ? [] : ["--actor", actor]), "--sandbox"];
  const flags = (value: Data, mapping: Record<string, string>): string[] =>
    Object.entries(mapping).flatMap(([key, flag]) => (value[key] === undefined ? [] : [flag, String(value[key])]));
  switch (operation) {
    case "get":
      return (d.ids as string[]).map((id) => ["show", id, ...executionFlags]);
    case "thread":
      return [["show", String(d.id), "--include-comments", ...executionFlags]];
    case "find":
      return [
        [
          String(d.view),
          ...flags(d, {
            parent: "--parent",
            assignee: "--assignee",
            status: "--status",
            priority: "--priority",
            type: "--type",
          }),
          ...(d.labels ? ["--label", (d.labels as string[]).join(",")] : []),
          ...(d.view === "blocked" ? [] : ["--limit", String(Number(d.limit ?? 20) + 1)]),
          ...executionFlags,
          ...(d.view === "search" ? ["--", String(d.text)] : []),
        ],
      ];
    case "edges":
      return [
        [
          "dep",
          "list",
          String(d.id),
          "--direction",
          String(d.direction),
          ...(d.types ? ["--type", String((d.types as string[])[0])] : []),
          ...executionFlags,
        ],
      ];
    case "claim":
      return [["update", String(d.id), "--claim", ...executionFlags]];
    case "release":
      return [["unclaim", String(d.id), "--if-assignee", String(actor), ...executionFlags]];
    case "note":
      return [["update", String(d.id), "--append-notes", String(d.text), ...executionFlags]];
    case "addDependency":
      return [["dep", "add", String(d.id), String(d.dependsOn), "--type", String(d.type), ...executionFlags]];
    case "comment":
      return [["comments", "add", String(d.id), "--author", String(actor), ...executionFlags, "--", String(d.text)]];
    case "update": {
      const set = d.set as Data;
      return [
        [
          "update",
          String(d.id),
          ...flags(set, { status: "--status", priority: "--priority" }),
          ...["addLabels", "removeLabels"].flatMap(
            (k) =>
              (set[k] as string[] | undefined)?.flatMap((v) => [
                k === "addLabels" ? "--add-label" : "--remove-label",
                v,
              ]) ?? [],
          ),
          ...executionFlags,
        ],
      ];
    }
    case "close":
    case "reopen":
      return [[operation, String(d.id), `--reason=${String(d.reason)}`, ...executionFlags]];
    case "create":
      return [
        [
          "create",
          "--title",
          String(d.title),
          "--type",
          String(d.type),
          "--priority",
          String(d.priority),
          ...flags(d, {
            description: "--description",
            acceptance: "--acceptance",
            design: "--design",
            parent: "--parent",
          }),
          ...(d.discoveredFrom ? ["--deps", `discovered-from:${d.discoveredFrom}`] : []),
          ...(d.labels ? ["--labels", (d.labels as string[]).join(",")] : []),
          ...executionFlags,
        ],
      ];
    case "memories":
      return [["memories", ...executionFlags, "--", ...(d.search === undefined ? [] : [String(d.search)])]];
    case "recall":
      return [["recall", String(d.key), ...executionFlags]];
    case "remember":
      return [["remember", "--key", String(d.key), ...executionFlags, "--", String(d.text)]];
  }
}

interface OperationDefinition {
  name: Operation;
  write: boolean;
  input: JS;
  output: JS;
  normalize(data: Data, stdout: string, actor: string): Partial<ContinuityResult>;
}
/** The CLI reply could not be parsed or did not establish the requested outcome. */
class CliReplyError extends Error {
  /**
   * @param message Reply diagnostic exposed in the typed outcome.
   * @param options Original parser exception, when applicable.
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CliReplyError";
  }
}

/**
 * Decode CLI JSON while allowing unexpected parser faults to propagate.
 * @param stdout Raw JSON from the CLI.
 * @throws {CliReplyError} The CLI produced malformed JSON.
 */
function parseCliJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout) as unknown;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new CliReplyError(error.message, { cause: error });
  }
}

/** Reject an unsupported reply without implying that a write did not land. */
function fail(): never {
  throw new CliReplyError("Unsupported CLI acknowledgement; inspect current durable state before another write");
}

/**
 * Validate the entire reply before returning capped records; search and blocked views cannot certify completeness.
 *
 * @param d - Validated find input carrying the requested view and limit.
 * @param value - Parsed CLI reply, still untrusted.
 * @throws If any row is unsupported, even beyond the returned limit.
 */
function decodeFind(d: Data, value: unknown): Partial<ContinuityResult> {
  if (!Array.isArray(value)) return fail();
  const cap = Number(d.limit ?? 20);
  const records: Data[] = [];
  for (const row of value) {
    if (
      !isIssue(row) ||
      typeof row.title !== "string" ||
      typeof row.status !== "string" ||
      !Number.isInteger(row.priority) ||
      typeof row.issue_type !== "string" ||
      (row.assignee !== undefined && row.assignee !== null && typeof row.assignee !== "string")
    )
      return fail();
    if (records.length < cap) {
      records.push({
        id: row.id,
        title: row.title,
        status: row.status,
        priority: row.priority,
        type: row.issue_type,
        ...(Object.hasOwn(row, "assignee") ? { assignee: row.assignee } : {}),
      });
    }
  }
  const view = String(d.view);
  const complete = ["blocked", "search"].includes(view) ? null : true;
  return {
    status: "acknowledged",
    view,
    records,
    scope: { ...d, limit: cap },
    limit: cap,
    complete: value.length > cap ? false : complete,
  };
}

/**
 * Validate every direct edge and retain the original fields; an untruncated list does not certify completeness.
 *
 * @param d - Validated edges input carrying the requested scope and direction.
 * @param value - Parsed CLI reply, still untrusted.
 * @throws If any row is unsupported, even beyond the returned limit.
 */
function decodeEdges(d: Data, value: unknown): Partial<ContinuityResult> {
  if (!Array.isArray(value)) return fail();
  for (const row of value) {
    if (!isIssue(row) || typeof row.dependency_type !== "string") return fail();
  }
  const cap = 50;
  return {
    status: "acknowledged",
    records: value.slice(0, cap),
    direction: d.direction as "down" | "up",
    scope: { id: d.id, direction: d.direction, ...(d.types ? { types: d.types } : {}) },
    complete: value.length > cap ? false : null,
  };
}

/**
 * Validate native timestamps without normalizing the value reported with the comment.
 * @param value - Untrusted comment timestamp, including its timezone.
 */
function isCommentTimestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    return false;
  // Date.parse can accept an out-of-range day by rolling it into the next month.
  return new Date(value.slice(0, 10)).getUTCDate() === Number(value.slice(8, 10));
}

/**
 * Match the resolved issue before checking comment count and projecting the validated rows.
 * Matching the count only establishes consistency within this reply.
 * @param requestedID - Full issue ID submitted for the native show call.
 * @param value - Untrusted parsed show response.
 * @throws If the reply cannot establish a consistent discussion for the requested issue.
 */
function decodeThread(requestedID: string, value: unknown): Partial<ContinuityResult> {
  if (!Array.isArray(value) || value.length !== 1) return fail();
  const issue: unknown = value[0];
  if (!record(issue) || issue.id !== requestedID) return fail();
  if (issue.comments_omitted || issue.comments_truncated || issue.truncated) return fail();

  const { comment_count: count, comments: rows } = issue;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return fail();
  if (count === 0 && !Object.hasOwn(issue, "comments")) return { status: "acknowledged", comments: [], complete: null };
  if (!Array.isArray(rows) || rows.length !== count) return fail();

  const comments = rows.map((row: unknown) => {
    if (!record(row)) return fail();
    const { id, issue_id, author, created_at, text } = row;
    if (
      issue_id !== requestedID ||
      typeof author !== "string" ||
      !author.trim() ||
      typeof text !== "string" ||
      !isCommentTimestamp(created_at) ||
      (id !== undefined && (typeof id !== "string" || id.length > 64_000 || !TOKEN_PATTERN.test(id)))
    )
      return fail();
    return { ...(id === undefined ? {} : { id }), issue_id, author, created_at, text };
  });
  return { status: "acknowledged", comments, complete: null };
}

/**
 * Acknowledge only a native comment whose target, author and literal text match the request.
 *
 * @param d - Validated comment request.
 * @param value - Parsed CLI reply, still untrusted.
 * @param actor - Actual executor required as the visible comment author.
 */
function decodeComment(d: Data, value: unknown, actor: string): Partial<ContinuityResult> {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    value.id.length > 64_000 ||
    !TOKEN_PATTERN.test(value.id) ||
    value.issue_id !== d.id ||
    value.author !== actor ||
    value.text !== d.text
  )
    return fail();
  return {
    status: "acknowledged",
    reference: value.id,
    comment: { id: value.id, issue_id: String(d.id), author: actor, text: String(d.text) },
  };
}

/**
 * Parse the CLI reply once and check it against the operation's acknowledgement contract.
 *
 * @param operation - Operation whose reply contract applies.
 * @param d - Validated request used to check the acknowledgement and report its scope.
 * @param stdout - CLI reply as received, before JSON parsing.
 * @param actor - Invocation actor used to check attribution in write acknowledgements.
 * @throws {CliReplyError} The reply was malformed or failed the acknowledgement contract.
 */
function normalize(operation: Operation, d: Data, stdout: string, actor: string): Partial<ContinuityResult> {
  const value = parseCliJson(stdout);
  switch (operation) {
    case "find":
      return decodeFind(d, value);
    case "edges":
      return decodeEdges(d, value);
    case "thread":
      return decodeThread(String(d.id), value);
    case "addDependency":
      if (
        !record(value) ||
        value.schema_version !== 1 ||
        value.status !== "added" ||
        value.issue_id !== d.id ||
        value.depends_on_id !== d.dependsOn ||
        value.type !== d.type
      )
        return fail();
      return { status: "acknowledged", reference: String(d.id) };
    case "comment":
      return decodeComment(d, value, actor);
    case "memories": {
      if (!record(value)) return fail();
      const memories = { ...value };
      if (Object.hasOwn(memories, "schema_version") && memories.schema_version !== 1) return fail();
      if (memories.schema_version === 1) delete memories.schema_version;
      if (!Object.values(memories).every((entry) => typeof entry === "string")) return fail();
      return { status: "found", memories: memories as Record<string, string> };
    }
    case "recall":
      if (
        !record(value) ||
        value.key !== d.key ||
        typeof value.value !== "string" ||
        typeof value.found !== "boolean" ||
        (!value.found && value.value !== "")
      )
        return fail();
      return value.found
        ? { status: "found", reference: String(d.key), value: value.value }
        : { status: "missing", reference: String(d.key) };
    case "remember":
      if (
        !record(value) ||
        value.key !== d.key ||
        value.value !== d.text ||
        !["remembered", "updated"].includes(String(value.action))
      )
        return fail();
      return {
        status:
          value.committed === false || value.commit_error !== undefined || value.commit_indeterminate === true
            ? "landed-uncommitted"
            : "acknowledged",
        reference: String(d.key),
        data: value,
        commitIndeterminate: value.commit_indeterminate === true,
      };
    default:
      return decodeIssueReply(operation, d, value, actor);
  }
}

/**
 * Require one valid issue row and retain its original fields.
 * @param value - Parsed CLI reply, still untrusted.
 * @param allowBare - Whether the operation accepts a bare issue object.
 * @throws If the reply does not contain exactly one usable issue.
 */
function decodeSingleIssue(value: unknown, allowBare = false): Data & { id: string } {
  let row: unknown;
  if (allowBare && record(value)) row = value;
  else if (Array.isArray(value) && value.length === 1) row = value[0];
  if (!isIssue(row)) return fail();
  return row;
}

/**
 * Check the issue identity and requested effect. Create reports the generated ID.
 *
 * @param operation - Operation that reads or acknowledges a single issue row.
 * @param d - Validated request, with a single requested ID for get.
 * @param value - Parsed CLI reply, still untrusted.
 * @param actor - Actual invocation actor required as the assignee in a claim acknowledgement.
 * @throws If the row does not establish the requested identity or effect.
 */
function decodeIssueReply(
  operation: Exclude<
    Operation,
    "find" | "thread" | "edges" | "memories" | "recall" | "remember" | "comment" | "addDependency"
  >,
  d: Data,
  value: unknown,
  actor: string,
): Partial<ContinuityResult> {
  const row = decodeSingleIssue(value, operation === "create");
  if (operation !== "create" && row.id !== d.id) return fail();

  switch (operation) {
    case "get":
      return { issue: row };
    case "claim":
      if (row.assignee !== actor || row.status !== "in_progress") return fail();
      break;
    case "release":
      if (row.status !== "open" || row.assignee) return fail();
      break;
    case "note":
      if (typeof row.notes !== "string" || !row.notes.endsWith(String(d.text))) return fail();
      break;
    case "close":
      if (row.status !== "closed" || row.close_reason !== d.reason) return fail();
      break;
    case "reopen":
      if (row.status !== "open") return fail();
      break;
    case "create":
      if (row.title !== d.title || row.issue_type !== d.type || row.priority !== d.priority || row.assignee)
        return fail();
      break;
    case "update": {
      const matches = Object.entries(d.set as Data).every(([key, requested]) => {
        if (key !== "addLabels" && key !== "removeLabels") return row[key] === requested;
        // The CLI can omit labels after removing the last one.
        if (key === "removeLabels" && !Object.hasOwn(row, "labels")) return true;
        if (!Array.isArray(row.labels)) return false;
        const labels = row.labels;
        return (requested as string[]).every((label) =>
          key === "addLabels" ? labels.includes(label) : !labels.includes(label),
        );
      });
      if (!matches) return fail();
      break;
    }
    default: {
      // A new operation must define its acknowledgement before it can succeed.
      const unhandled: never = operation;
      void unhandled;
      return fail();
    }
  }
  return { status: "acknowledged", reference: row.id, issue: row };
}
const OPERATIONS: OperationDefinition[] = (Object.keys(inputs) as Operation[]).map((name) => {
  const write = OPERATION_WRITES[name];
  return {
    name,
    write,
    input: inputs[name],
    output: outputFor(name, write),
    normalize: (d, stdout, actor) => normalize(name, d, stdout, actor),
  };
});

/**
 * Quote the canonical shell permission resource without using it to execute the command.
 *
 * @param args - Exact CLI argv, including the invocation flags.
 */
function shellResource(args: readonly string[]): string {
  return ["bd", ...args]
    .map((arg) => (/^[a-zA-Z0-9_./:=-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`))
    .join(" ");
}
/**
 * Keep the CLI diagnostic streams available when an execution failed.
 *
 * @param error - Rejected invocation or decoder error.
 */
function failureDetail(error: unknown): string {
  if (error instanceof PrimeProcessError)
    return [error.message, error.stderr.trim(), error.stdout.trim()].filter(Boolean).join(": ");
  return error instanceof Error ? error.message : String(error);
}

/**
 * Identify execution and reply failures that have typed outcomes.
 * @param error Rejection from the runner or reply decoder.
 */
function isExpectedCliFailure(error: unknown): error is PrimeProcessError | PrimeTimeoutError | CliReplyError {
  return error instanceof PrimeProcessError || error instanceof PrimeTimeoutError || error instanceof CliReplyError;
}

/**
 * Recognize a native migration refusal, allowing surrounding diagnostic lines on stderr.
 * @param error - Unsuccessful CLI invocation whose stderr may carry the consent response.
 * @throws An unexpected JSON parser fault.
 */
function requiresMigrationDecision(error: unknown): boolean {
  if (!(error instanceof PrimeProcessError)) return false;
  // Native JSON starts on its own line, even when a notice precedes it.
  for (const [candidate] of error.stderr.matchAll(/^\{(?:[^\r\n]*\}|[ \t]*\r?\n[\s\S]*?^\})[ \t]*\r?$/gm)) {
    let reply: unknown;
    try {
      reply = parseCliJson(candidate);
    } catch (parseError) {
      if (!(parseError instanceof CliReplyError)) throw parseError;
      continue;
    }
    if (record(reply) && record(reply.migrate_consent) && reply.migrate_consent.human_decision_required === true)
      return true;
  }
  return false;
}

const MIGRATION_HANDOFF = `Beads refused store access. Stop. An operator must decide about migration. Back up first with the older bd version that last worked with this store. Upstream notes: ${BEADS_UPGRADE_NOTES}.`;

/**
 * Describe read timeouts without exposing command text.
 * @param error - Rejection from the runner or reply decoder.
 * @param source - Private read that failed.
 * @returns A fixed diagnostic for a timeout, otherwise undefined.
 */
function readTimeoutDetail(error: unknown, source: "preflight" | "thread"): string | undefined {
  if (error instanceof PrimeTimeoutError)
    return source === "preflight"
      ? "Issue preflight timed out while reading the requested issue."
      : "The Beads CLI timed out while reading the discussion.";
}

/**
 * Recognize native single-target claim refusals with evidence that the claim did not land.
 *
 * @param error - CLI failure that may carry a native refusal.
 * @param id - Requested issue ID the diagnostic must match.
 */
function claimRefusal(error: unknown, id: unknown): "already-assigned" | "blocked" | undefined {
  if (typeof id !== "string" || !(error instanceof PrimeProcessError) || error.exitCode !== 1 || error.stdout.trim())
    return;
  const stderr = error.stderr.replaceAll("\r\n", "\n");
  const line = stderr.trim().split("\n").at(-1)!;
  let data: unknown;
  try {
    data = parseCliJson(line);
  } catch (parseError) {
    if (!(parseError instanceof CliReplyError)) throw parseError;
    return;
  }
  if (
    !record(data) ||
    data.schema_version !== 1 ||
    data.error !== "1 of 1 issues failed to update" ||
    !Array.isArray(data.failed) ||
    data.failed.length !== 1
  )
    return;
  const failure: unknown = data.failed[0];
  if (!record(failure) || failure.id !== id || typeof failure.error !== "string") return;
  if (failure.error.startsWith("updating issue: issue already claimed: already assigned to "))
    return "already-assigned";

  // The captured local refusal repeats the exact diagnostic above the JSON summary.
  const localBlocker =
    /^cannot claim blocked issue: (\S+) is blocked by \[[a-zA-Z0-9][a-zA-Z0-9._-]*(?: [a-zA-Z0-9][a-zA-Z0-9._-]*)*\] \(use --force to override\)$/.exec(
      failure.error,
    );
  if (
    localBlocker?.[1] === id &&
    error.stdout === "" &&
    Object.keys(data).length === 3 &&
    Object.keys(failure).length === 2 &&
    stderr === `${failure.error}\n${line}\n`
  )
    return "blocked";
}

/**
 * Test lexical containment, including equality; callers resolve aliases separately.
 *
 * @param root - Directory boundary.
 * @param target - Candidate path checked against that boundary.
 */
function contains(root: string, target: string): boolean {
  const path = relative(root, target);
  return path === "" || (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`));
}

/**
 * Build the permissioned `beads` tool definitions; the host owns registration.
 * Beads remains responsible for routing and storage once a command is allowed to run.
 *
 * @param host - Host location, session lookup, and permission surface for the definitions.
 * @param deps - Optional runner/path overrides, result observer, and lifecycle cancellation.
 */
export function createContinuityTools(host: ContinuityHost, deps: ContinuityDependencies = {}): Info[] {
  const bd = deps.bd ?? runBd;
  const canonical = deps.realpath ?? realpath;

  return OPERATIONS.map((definition): Info => {
    const operation = definition.name;
    const transition = operation === "close" || operation === "reopen";
    const uncertainty =
      operation === "close"
        ? "The Beads CLI did not acknowledge closure with the requested reason. Check the issue and event history with separate permission before considering another write."
        : REOPEN_UNCERTAIN_DETAIL;
    return {
      name: operation,
      options: { namespace: "beads", permission: "shell", codemode: true },
      description: DESCRIPTIONS[operation],
      input: definition.input,
      output: definition.output,
      /**
       * Check the request and authority before spawn, then classify only what the CLI reply establishes.
       *
       * @param input - Raw operation request.
       * @param context - Actual invocation identity and cancellation signal.
       * @throws For refusals, cancellation, failed launch, or unexpected execution or decoding faults.
       */
      async execute(input, context) {
        const data = validate(operation, input);
        const write = definition.write;
        const actor = executorActor(context);
        const commands = argv(operation, data, write ? actor : undefined);
        const target =
          operation === "get"
            ? (data.ids as string[])
            : operation === "find" ||
                operation === "create" ||
                operation === "memories" ||
                operation === "addDependency"
              ? { ...data }
              : String(data.id ?? data.key);
        const base = { operation, target, ...(write ? { actor } : {}) };
        const signal = deps.signal ? AbortSignal.any([context.signal, deps.signal]) : context.signal;
        signal.throwIfAborted();
        const options = { signal };
        const runtime = createGuardRuntime((cwd, argv) => bd(cwd, argv, options));
        const invocation = {
          sessionID: context.sessionID,
          agent: context.agent,
          source: { type: "tool" as const, messageID: context.messageID, id: context.id },
          save: [],
        };

        /**
         * Wait for a per-invocation assertion without letting late approval resume aborted work.
         *
         * @param action - Host permission being asserted.
         * @param resources - Exact directory or command resources, with no saved grant.
         */
        async function assertPermission(action: string, resources: string[]): Promise<void> {
          signal.throwIfAborted();
          // The public API owns its prompt and exposes no cancellation endpoint. Stop this
          // invocation on unload/abort; a late approval must never reach process execution.
          await new Promise<void>((resolve, reject) => {
            const onAbort = () => reject(signal.reason);
            signal.addEventListener("abort", onAbort, { once: true });
            void host.permission
              .assert({ ...invocation, action, resources })
              .then(resolve, reject)
              .finally(() => signal.removeEventListener("abort", onAbort));
            if (signal.aborted) onAbort();
          });
        }

        const directory = host.location.directory;
        /** Re-read the session location before resolving its path; a moved session is not authorized here. */
        async function invocationDirectory(): Promise<string> {
          signal.throwIfAborted();
          const response = await host.session.get({ sessionID: context.sessionID });
          if (response.location.directory !== directory)
            throw new Error("Session location changed; operation withheld");
          return canonical(directory);
        }

        async function assertGuard(): Promise<void> {
          const guard = await checkBeadsStore(directory, runtime);
          // Cancellation takes precedence over a store hold.
          signal.throwIfAborted();
          if (guard.kind === "unsupported")
            throw new Error(`Beads store held. ${unsupportedBeadsVersionMessage(guard.installed)}`);
          if (guard.kind !== "ready") throw new Error(`Beads store held: ${guard.kind}`);
        }

        const resolvedDirectory = await invocationDirectory();
        const project = host.location.project.directory;
        // Match shell access for the explicit cwd. Internal Beads redirects, backend selection
        // and issue routing remain CLI-owned; they are not extra plugin permission targets.
        const external = [
          ...new Set(
            [directory, resolvedDirectory]
              .filter(
                (path) => !contains(directory, path) && !(project !== parse(project).root && contains(project, path)),
              )
              .map((path) => `${path.replaceAll("\\", "/").replace(/\/$/, "")}/*`),
          ),
        ];
        if (external.length) await assertPermission("external_directory", external);
        await assertGuard();
        await assertPermission("shell", commands.map(shellResource));
        /**
         * Classify CLI failures, redacting migration refusals, discussions and status transitions.
         * A recall exit of 1 can still establish that the requested key is missing.
         *
         * @param error - Expected invocation or reply failure.
         */
        function commandFailure(
          error: PrimeProcessError | PrimeTimeoutError | CliReplyError,
        ): Partial<ContinuityResult> {
          if (requiresMigrationDecision(error)) {
            if (!write) return { status: "failed", detail: MIGRATION_HANDOFF };
            const readback = transition ? uncertainty : "Check durable state before considering another write.";
            return { status: "uncertain", detail: `${MIGRATION_HANDOFF} ${readback}` };
          }
          // Either stream or a JSON parser diagnostic may contain issue fields and comment text.
          if (operation === "thread")
            return {
              status: "failed",
              detail: readTimeoutDetail(error, "thread") ?? "The Beads CLI did not return a usable discussion",
            };
          if (transition) return { status: "uncertain", detail: uncertainty };
          if (operation === "claim") {
            const refusal = claimRefusal(error, data.id);
            if (refusal === "blocked") {
              return { status: "not-claimed", detail: "Beads refused the claim because the issue is blocked." };
            }
            const detail = failureDetail(error);
            // Keep diagnostics that do not carry Beads' override advice.
            const overrideAdvice = /\b(?:force|override)\b|(?:^|\s)-f(?:\s|$)/i.test(detail);
            if (refusal === "already-assigned") {
              return {
                status: "not-claimed",
                detail: overrideAdvice ? "Beads refused the claim because the issue is already assigned." : detail,
              };
            }
            return {
              status: "uncertain",
              detail: overrideAdvice
                ? "Beads did not confirm the claim. Inspect current issue state before considering another write."
                : detail,
            };
          }
          const failure = {
            status: write ? ("uncertain" as const) : ("failed" as const),
            detail: failureDetail(error),
          };
          if (operation !== "recall" || !(error instanceof PrimeProcessError) || error.exitCode !== 1) return failure;
          try {
            const missing = definition.normalize(data, error.stdout, actor);
            if (missing.status !== "missing") return failure;
            return missing;
          } catch (decodeError) {
            if (!(decodeError instanceof CliReplyError)) throw decodeError;
            return failure;
          }
        }

        /**
         * Run one command and interpret its reply, including evidenced CLI failures.
         * @param args Approved arguments for this child.
         * @param item Validated request, with one issue ID for a batch read.
         * @returns The interpreted reply, a diagnostic for a failed batch item, or a refusal that stops the batch.
         * @throws Unexpected faults from the runner, decoder, or failure classifier.
         */
        async function runCommand(args: readonly string[], item: Data) {
          try {
            return { reply: definition.normalize(item, await bd(directory, args, options), actor) };
          } catch (error) {
            if (!isExpectedCliFailure(error)) throw error;
            if (operation === "get") {
              if (requiresMigrationDecision(error)) return { storeRefused: true as const };
              return { readFailure: failureDetail(error) };
            }
            return { reply: commandFailure(error) };
          }
        }

        /**
         * Check issue identity and transition eligibility using the exact-ID show reply contract.
         * @param args Approved read arguments.
         * @returns A failure detail when the read cannot establish a matching eligible issue.
         */
        async function issuePreflightFailure(args: readonly string[]): Promise<string | undefined> {
          try {
            const stdout = await bd(directory, args, options);
            signal.throwIfAborted();
            const issue = decodeSingleIssue(parseCliJson(stdout));
            if (issue.id !== args[1]) return "Issue preflight returned a different issue ID.";
            if (!transition) return undefined;
            if (operation === "close") {
              if (typeof issue.status !== "string" || !issue.status.trim())
                return "Close preflight could not establish issue status.";
              return issue.status === "closed" ? "The requested issue is already closed." : undefined;
            }
            if (issue.status === "closed") return undefined;
            return "Reopen requires the requested issue to be closed. The preflight did not establish a closed state.";
          } catch (error) {
            signal.throwIfAborted();
            if (requiresMigrationDecision(error)) return MIGRATION_HANDOFF;
            const detail = readTimeoutDetail(error, "preflight");
            if (detail !== undefined) return detail;
            if (error instanceof CliReplyError) return "Issue preflight did not return one usable issue.";
            if (error instanceof PrimeProcessError)
              return "Issue preflight failed because the Beads CLI could not read the requested issue.";
            throw error;
          }
        }

        const issues: Record<string, Record<string, unknown>> = {};
        const failed: Array<{ id: string; detail: string }> = [];
        let getRefusal: string | undefined;
        let result: ContinuityResult = { ...base, status: "failed", detail: "No CLI result" };
        for (const [index, args] of commands.entries()) {
          // Approval never freezes authority. Recheck before EVERY child process, including get.
          signal.throwIfAborted();
          await assertGuard();
          if ((await invocationDirectory()) !== resolvedDirectory)
            throw new Error("Invocation directory changed during approval");
          if (executorActor(context) !== actor) throw new Error("Executor changed before spawn");
          signal.throwIfAborted();
          if ((write || operation === "edges") && args[0] === "show") {
            const failure = await issuePreflightFailure(args);
            if (failure === undefined) continue;
            const detail =
              operation === "addDependency" ? `${args[1] === data.id ? "id" : "dependsOn"}: ${failure}` : failure;
            const output: ContinuityResult = { ...base, status: "failed", detail };
            if (!write) notify(output);
            return { output, content: JSON.stringify(output) };
          }
          const item = operation === "get" ? { id: args[1] } : data;
          try {
            const outcome = await runCommand(args, item);
            if (outcome.storeRefused) {
              signal.throwIfAborted();
              const unread = commands.slice(index + 1).map((command) => command[1]);
              getRefusal = `${args[1]}: ${MIGRATION_HANDOFF}`;
              if (unread.length) getRefusal += ` Unread: ${unread.join(", ")}.`;
              break;
            }
            if (outcome.readFailure !== undefined) failed.push({ id: String(item.id), detail: outcome.readFailure });
            else if (operation === "get") issues[String(item.id)] = outcome.reply.issue!;
            else result = { ...base, ...outcome.reply } as ContinuityResult;
          } catch (error) {
            // An adapter fault can obscure a landed write. A failed native spawn proves there was no child.
            if (write && !(error instanceof PrimeLaunchError))
              notify({
                ...base,
                status: "uncertain",
                detail: transition ? uncertainty : failureDetail(error),
              });
            signal.throwIfAborted();
            throw error;
          }
          if (signal.aborted) {
            if (write) notify(result);
            signal.throwIfAborted();
          }
        }
        if (getRefusal) result = { ...base, status: "failed", detail: getRefusal };
        else if (operation === "get")
          result = Object.keys(issues).length
            ? { ...base, status: "acknowledged", issues, failed, complete: failed.length === 0 }
            : { ...base, status: "failed", detail: failed.map((f) => `${f.id}: ${f.detail}`).join("; ") };
        /**
         * Notify the observer without turning its failure into a different persistence outcome.
         *
         * @param value - Established result to annotate if the observer fails.
         */
        function notify(value: ContinuityResult): void {
          try {
            deps.acknowledged?.(context.sessionID, value);
          } catch {
            value.detail = [
              value.detail,
              "Context refresh notification failed; the reported persistence outcome still applies.",
            ]
              .filter(Boolean)
              .join("; ");
          }
        }
        notify(result);
        signal.throwIfAborted();
        return { output: result, content: JSON.stringify(result) };
      },
    };
  });
}
