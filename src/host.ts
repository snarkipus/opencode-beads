import type { Plugin } from "@opencode/plugin";
import { isSupportedOpenCodeVersion, SUPPORTED_OPENCODE_RANGE } from "./host-admission";
import type { SessionContext } from "@opencode/plugin/promise/session";
import {
  applyBeadsSkill,
  createBeadsCommands,
  expandBeadsWorkflowContext,
  loadBeadsSkill,
  type SkillLoadDependencies,
} from "./workflows";
import { applyBeadsAgents, beadsAgents, BEADS_TASK_AGENTS } from "./agents";
import { BEADS_COMPACTION_GUIDANCE, UNKNOWN_CAPABILITIES, type RequestCapabilities } from "./guidance";
import { createContextController, type AgentMode, type ContextDiagnostic, type ContextRuntime } from "./context";
import { checkBeadsStore, createGuardRuntime } from "./guard";
import { countManagedBlocks, minimizeSystemParts } from "./instructions";
import { runBd, runBdPrime } from "./prime";
import type { DiagnosticsSnapshot } from "./diagnostics";
import { createDiagnosticsCapture } from "./host-diagnostics";
import { createContinuityTools, type ContinuityDependencies, type ContinuityResult } from "./continuity";

/**
 * Native interfaces scoped to one plugin location. Optional interfaces let setup
 * omit unsupported integrations while retaining the session hooks.
 */
export type HostContext = Pick<Plugin.Context, "app" | "location" | "options" | "event"> & {
  agent: Pick<Plugin.Context["agent"], "get" | "transform">;
  session: Pick<Plugin.Context["session"], "hook" | "context"> &
    Partial<Pick<Plugin.Context["session"], "get" | "prompt">>;
  tool?: Pick<Plugin.Context["tool"], "hook" | "transform">;
  permission?: Pick<Plugin.Context["permission"], "assert">;
  command?: Pick<Plugin.Context["command"], "list" | "transform">;
  skill?: Pick<Plugin.Context["skill"], "list" | "transform">;
};

/** Setup overrides for native I/O, context timing and optional registration. */
export interface HostDependencies {
  /** Override process-backed Beads calls, mainly for tests. */
  runtime?: Partial<Pick<ContextRuntime, "guard" | "prime">>;
  /** Override the `bd prime` runner (receives `--full`, plus `--stealth` when enabled). */
  runPrime?: (directory: string, flags: readonly string[]) => Promise<string>;
  /** Override the bounded `bd` runner for compatibility checks and native diagnostic probes. */
  bd?: (directory: string, args: readonly string[]) => Promise<string>;
  /** Receives best-effort host diagnostics. Exceptions from the sink are ignored. */
  warn?: (message: string) => void;
  /** Minimum interval between context warnings for the same diagnostic and session. */
  diagnosticIntervalMs?: number;
  /** Millisecond clock shared by context freshness checks and diagnostic observations. */
  now?: () => number;
  /** Context controller delay before retrying an unsuccessful refresh. */
  retryMs?: number;
  /** Enable the accepted code-mode registration; public entrypoint supplies true. Tests may omit it. */
  continuityQualified?: boolean;
  /** Test overrides for the accepted adapter dependencies; public setup uses production defaults. */
  continuity?: ContinuityDependencies;
  /** Override package reads only; no user-facing activation or installation option. */
  workflowAssets?: SkillLoadDependencies;
}

const WORKFLOW_UNAVAILABLE_NOTICE =
  "<beads-notice>Saved Beads workflow instructions or diagnostics are unavailable for a compact command. Continue only from visible user input and supplied context; do not invent missing guidance or replay an operation.</beads-notice>";

const DEFAULT_DIAGNOSTIC_INTERVAL_MS = 60_000;
const DIRECT_BEADS_TOOLS = new Set([
  "beads_find",
  "beads_get",
  "beads_thread",
  "beads_edges",
  "beads_memories",
  "beads_recall",
  "beads_claim",
  "beads_release",
  "beads_note",
  "beads_comment",
  "beads_update",
  "beads_close",
  "beads_reopen",
  "beads_addDependency",
  "beads_create",
  "beads_remember",
]);

/**
 * Read the session identity from a native event envelope, if present.
 * @param event Subscription payload, which may be unrelated to a session.
 */
function eventSessionID(event: unknown): string | undefined {
  if (typeof event !== "object" || event === null) return undefined;
  const data = (event as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return undefined;
  const sessionID = (data as { sessionID?: unknown }).sessionID;
  return typeof sessionID === "string" ? sessionID : undefined;
}

/**
 * Admit the host and install location-scoped native integrations. A registration
 * failure releases earlier registrations before the original error propagates.
 * @param ctx Native interfaces and options for the plugin location.
 * @param deps Overrides for probes, reporting and optional integrations.
 * @returns Idempotent async cleanup, or a no-op for an unsupported host.
 */
export async function setupBeads(ctx: HostContext, deps: HostDependencies = {}): Promise<() => Promise<void>> {
  const directory = ctx.location.directory;
  // Legacy autoMigrate values are ignored: native Beads owns store opening and migrations.
  // `--full` defeats bd's MCP detection, which reads Claude Code's settings and would otherwise
  // shrink prime to MCP reminders; OpenCode has no Beads MCP tool. `--stealth` mirrors
  // `bd setup claude --stealth`: prime without git operations in the session-close protocol.
  const primeFlags = ctx.options?.stealth === true ? ["--full", "--stealth"] : ["--full"];
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  const diagnosticIntervalMs = deps.diagnosticIntervalMs ?? DEFAULT_DIAGNOSTIC_INTERVAL_MS;
  const diagnosticTimes = new Map<string, number>();
  const abort = new AbortController();
  const registrations: Array<{ dispose(): Promise<void> }> = [];

  const hostVersion = typeof ctx.app?.version === "string" ? ctx.app.version : "unknown";
  if (!isSupportedOpenCodeVersion(hostVersion)) {
    try {
      warn(
        `[opencode-beads] unsupported-host OpenCode ${hostVersion}; supported range is ${SUPPORTED_OPENCODE_RANGE}. No Beads agents or hooks were registered.`,
      );
    } catch {
      // Host-version diagnostics never affect plugin loading.
    }
    return async () => {};
  }

  const runtime: ContextRuntime = {
    guard:
      deps.runtime?.guard ??
      ((cwd, signal) =>
        checkBeadsStore(cwd, createGuardRuntime(deps.bd ?? ((dir, args) => runBd(dir, args, { signal }))))),
    prime:
      deps.runtime?.prime ??
      ((cwd, signal) => (deps.runPrime ? deps.runPrime(cwd, primeFlags) : runBdPrime(cwd, { signal }, primeFlags))),
    /**
     * Resolve the mode from the native agent registry. Lookup failure propagates to the controller.
     * @param agentID Agent selected for the current request.
     */
    async agentMode(agentID): Promise<AgentMode | undefined> {
      const response = await ctx.agent.get({ agentID });
      return response.data.mode;
    },
    /**
     * Rate-limit context warnings by diagnostic and session, even if the warning sink fails.
     * @param code Context failure or hold reported by the controller.
     * @param sessionID Session whose context triggered the warning.
     */
    diagnose(code: ContextDiagnostic, sessionID: string) {
      const key = `${code}:${sessionID}`;
      const previous = diagnosticTimes.get(key);
      const current = now();
      if (previous !== undefined && current - previous < diagnosticIntervalMs) return;
      diagnosticTimes.set(key, current);
      try {
        warn(`[opencode-beads] ${code} session=${sessionID} directory=${directory}`);
      } catch {
        // Diagnostics never affect model requests.
      }
    },
  };

  const stepsOption = ctx.options?.taskAgentSteps;
  const agents = beadsAgents({
    luna: ctx.options?.luna === true,
    terra: ctx.options?.terra === true,
    steps:
      typeof stepsOption === "number" && Number.isInteger(stepsOption) && stepsOption >= 0 ? stepsOption : undefined,
  });

  const idleMinutes = ctx.options?.refreshAfterIdleMinutes;
  const controller = createContextController(runtime, directory, {
    now: deps.now,
    retryMs: deps.retryMs,
    idleRefreshMs:
      typeof idleMinutes === "number" && Number.isFinite(idleMinutes) && idleMinutes >= 0
        ? idleMinutes * 60_000
        : undefined,
  });

  // Sessions that have received Beads context; their compaction summaries should keep Beads state.
  const contextRecipients = new Map<string, Set<string>>();
  const recoveryCues = new Map<string, string>();
  const readReminders = new Map<string, string>();
  const references = new Map<string, Set<string>>();
  const gaps = new Map<string, Set<string>>();
  const workflowSnapshotReads = new Map<string, symbol>();
  const requestCapabilities = new Map<string, { agent: string; capabilities: RequestCapabilities }>();
  const requestInstructions = new Map<
    string,
    { at: number; full: number; minimal: number; codex: number; replaced: number; retained: number }
  >();
  let typedRegistration =
    deps.continuityQualified === true
      ? "unavailable: host tool/permission/session interface missing"
      : "disabled: registration not requested";

  let observation: Promise<void> | undefined;
  let cleanupPromise: Promise<void> | undefined;

  try {
    registrations.push(
      await ctx.agent.transform((editor) => {
        if (!abort.signal.aborted) applyBeadsAgents(editor, agents);
      }),
    );

    let skillFailure: string | undefined;
    let skillCollision = "not observed";
    if (ctx.skill) {
      let skill;
      try {
        skill = await loadBeadsSkill(deps.workflowAssets);
      } catch (error) {
        skillFailure = error instanceof Error ? error.message : "skill-unreachable";
        workflowDiagnostic(skillFailure);
      }
      if (skill) {
        const packagedSkill = skill;
        registrations.push(
          await ctx.skill.transform((editor) => {
            if (!abort.signal.aborted) {
              skillCollision = "none detected";
              applyBeadsSkill(editor, packagedSkill, (message) => {
                skillCollision = message;
                workflowDiagnostic(message);
              });
            }
          }),
        );
      }
    }

    // Native package transforms precede config/file command transforms. Competing
    // plugins use the same ordinary ordering; initial lookup is diagnostic only.
    if (ctx.command && ctx.session.prompt) {
      let commandRegistration: NonNullable<DiagnosticsSnapshot["commands"]>["registration"] = "pending";
      const captureDiagnostics = createDiagnosticsCapture(
        ctx,
        { directory, hostVersion, signal: abort.signal, now, deps, runtime },
        {
          get definitions() {
            return definitions;
          },
          get commandRegistration() {
            return commandRegistration;
          },
          get skillFailure() {
            return skillFailure;
          },
          get skillCollision() {
            return skillCollision;
          },
          get typedRegistration() {
            return typedRegistration;
          },
          cachedContext(sessionID) {
            const lastRequestAgent = requestCapabilities.get(sessionID)?.agent;
            const audience = lastRequestAgent && BEADS_TASK_AGENTS.has(lastRequestAgent) ? "task-agent" : "primary";
            const status = controller.statusFor(sessionID, audience);
            const observation = controller.observationFor(sessionID, audience);
            return { status, observation };
          },
          forgetSession,
          requestCapability: (sessionID) => requestCapabilities.get(sessionID),
          requestInstructions: (sessionID) => requestInstructions.get(sessionID),
          gapFor,
          readReminder: (sessionID) => readReminders.get(sessionID),
        },
      );
      const definitions = createBeadsCommands(
        { prompt: ctx.session.prompt },
        captureDiagnostics,
        deps.workflowAssets?.skillPath,
        abort.signal,
        controller.invalidate,
      );
      let existing: string[];
      try {
        existing = (await ctx.command.list()).data.map((entry) => entry.name);
      } catch {
        existing = [];
        workflowDiagnostic("command-registry-unavailable: effective ownership unknown");
      }
      const names = definitions.map((entry) => entry.name);
      const collisions = existing.filter((name) => names.includes(name));
      if (collisions.length)
        workflowDiagnostic(
          `command-collision: ${collisions.join(", ")}; earlier entries follow native precedence and may be replaced by this package`,
        );
      try {
        registrations.push(
          await ctx.command.transform((editor) => {
            if (abort.signal.aborted) return;
            for (const definition of definitions) editor.add(definition);
          }),
        );
        commandRegistration = "registered";
      } catch (error) {
        commandRegistration = "failed";
        workflowDiagnostic("command-registration-failed: native transform failed");
        throw error;
      }
    }

    // The public entrypoint enables this path; registration still requires native interfaces.
    if (deps.continuityQualified === true && ctx.tool && ctx.permission && ctx.session.get) {
      registrations.push(
        await ctx.tool.transform((editor) => {
          if (abort.signal.aborted) return;
          editor.namespace({
            name: "beads",
            description:
              "Permissioned Beads daily-loop reads and writes. Search this namespace for current signatures; inspect outcome and completeness before dependent work.",
          });
          for (const tool of createContinuityTools(
            { location: ctx.location, permission: ctx.permission!, session: { get: ctx.session.get! } },
            {
              ...deps.continuity,
              signal: abort.signal,
              /**
               * Apply host bookkeeping before notifying the optional observer.
               * @param sessionID Session supplied by the typed executor.
               * @param result Outcome as classified by the typed executor.
               */
              acknowledged(sessionID, result) {
                recordContinuityOutcome(sessionID, result);
                deps.continuity?.acknowledged?.(sessionID, result);
              },
            },
          ))
            editor.add(tool);
          typedRegistration = "registered: beads namespace, code-mode-only";
        }),
      );
    }

    registrations.push(await ctx.session.hook("context", provideRequestContext));

    registrations.push(await ctx.session.hook("compaction", provideCompactionContext));

    if (ctx.tool)
      registrations.push(
        await ctx.tool.hook("execute.after", (event) => {
          // Typed inner calls acknowledge in their executor. The outer code-mode result adds nothing.
          if (
            abort.signal.aborted ||
            event.tool === "execute" ||
            event.tool.startsWith("beads_") ||
            !contextRecipients.has(event.sessionID)
          )
            return;
          // A subagent return can acknowledge a launch before any child report exists.
          if (event.tool === "subagent") {
            recoveryCues.set(
              event.sessionID,
              "A subagent call finished; it may only acknowledge launch or follow-up. Reconcile actual reports or results, scope, attempts, validation, durable references and incomplete work with current relevant task and knowledge reads before reliance. Disclose any readback gap and stay within the existing authorization.",
            );
          }
        }),
      );

    observation = observeLifecycle();

    return cleanup;
  } catch (error) {
    // Setup failures must not leave earlier registrations alive. Keep the setup error
    // as the primary failure; cleanup reports its own failure independently.
    await cleanup().catch(() => {});
    throw error;
  }

  /**
   * Warn once per distinct workflow diagnostic for the retained host state.
   * @param message Diagnostic text, including the session suffix when applicable.
   */
  function workflowDiagnostic(message: string): void {
    if (abort.signal.aborted || diagnosticTimes.has(message)) return;
    diagnosticTimes.set(message, now());
    try {
      warn(`[opencode-beads] ${message}`);
    } catch {
      /* Diagnostics never break loading. */
    }
  }

  /**
   * Expand snapshots in the transient messages and surface missing instructions or reports once.
   * @param event Native hook payload receiving the expansion and any system notice.
   * @param storedMessages Snapshots available from native history. An empty list checks visible invocations only.
   */
  function expandWorkflowSnapshots(
    event: SessionContext,
    storedMessages: Awaited<ReturnType<HostContext["session"]["context"]>>,
  ): void {
    if (!expandBeadsWorkflowContext(event.messages, storedMessages)) return;
    workflowDiagnostic(`workflow-snapshot-unavailable session=${event.sessionID}`);
    if (!event.system.some((part) => part.text === WORKFLOW_UNAVAILABLE_NOTICE)) {
      event.system.push({ type: "text", text: WORKFLOW_UNAVAILABLE_NOTICE });
    }
  }

  /**
   * Share one generation across overlapping reads in the same session lifecycle.
   * Forgetting the session retires the token, so a later read gets a fresh one.
   * @param sessionID Session whose location and stored context will be read.
   */
  function beginWorkflowSnapshotRead(sessionID: string): symbol {
    const generation = workflowSnapshotReads.get(sessionID) ?? Symbol(sessionID);
    workflowSnapshotReads.set(sessionID, generation);
    return generation;
  }

  /**
   * Reject stale reads after native location lookup and forget sessions that moved.
   * @param event Native hook payload receiving missing-workflow disclosure if needed.
   * @param generation Session token captured before the lookup.
   * @param info Native session record returned by the lookup.
   */
  function canRestoreWorkflowSnapshots(
    event: SessionContext,
    generation: symbol,
    info: Awaited<ReturnType<NonNullable<HostContext["session"]["get"]>>>,
  ): boolean {
    if (abort.signal.aborted) return false;
    if (workflowSnapshotReads.get(event.sessionID) !== generation) {
      expandWorkflowSnapshots(event, []);
      return false;
    }
    if (info.location.directory === directory) return true;
    forgetSession(event.sessionID);
    expandWorkflowSnapshots(event, []);
    return false;
  }

  /**
   * Expand retained native snapshots into matching transient messages by ID.
   * A failed history read falls back to detecting visible invocations with missing guidance.
   * @param event Hook payload receiving expanded messages and any unavailable notice.
   * @param generation Session token captured before checking location.
   * @returns Whether the hook may proceed, including after a history lookup failure.
   * Cancellation or an outdated generation stops further processing.
   */
  async function restoreWorkflowSnapshots(event: SessionContext, generation: symbol): Promise<boolean> {
    try {
      const storedMessages = await ctx.session.context({ sessionID: event.sessionID });
      if (abort.signal.aborted) return false;
      if (workflowSnapshotReads.get(event.sessionID) !== generation) {
        expandWorkflowSnapshots(event, []);
        return false;
      }
      expandWorkflowSnapshots(event, storedMessages);
      return true;
    } catch {
      if (abort.signal.aborted) return false;
      const current = workflowSnapshotReads.get(event.sessionID) === generation;
      expandWorkflowSnapshots(event, []);
      return current;
    }
  }

  /**
   * Restore workflow instructions and publish Beads context for this request.
   * @param event Native hook payload receiving transient context.
   */
  async function provideRequestContext(event: SessionContext): Promise<void> {
    if (abort.signal.aborted) return;
    const snapshotGeneration = beginWorkflowSnapshotRead(event.sessionID);
    if (ctx.session.get) {
      try {
        const info = await ctx.session.get({ sessionID: event.sessionID });
        if (!canRestoreWorkflowSnapshots(event, snapshotGeneration, info)) return;
      } catch {
        if (abort.signal.aborted) return;
        expandWorkflowSnapshots(event, []);
        if (!abort.signal.aborted)
          event.system.push({
            type: "text",
            text: "<beads-notice>Beads context withheld: current session location could not be established. Do not bypass this hold with manual store access.</beads-notice>",
          });
        return;
      }
    } else {
      expandWorkflowSnapshots(event, []);
    }
    if (ctx.session.get && !(await restoreWorkflowSnapshots(event, snapshotGeneration))) return;
    if (abort.signal.aborted) return;
    // The actual request supplies visibility evidence. Registration alone grants no permission.
    const knownTools = event.tools && typeof event.tools === "object";
    const capabilities: RequestCapabilities = knownTools
      ? {
          execute: Object.hasOwn(event.tools, "execute"),
          shell: Object.hasOwn(event.tools, "shell"),
          direct: Object.keys(event.tools).some((name) => DIRECT_BEADS_TOOLS.has(name)),
          typed:
            typedRegistration.startsWith("registered") && Object.hasOwn(event.tools, "execute")
              ? "registered-execute-visible"
              : typedRegistration.startsWith("registered") &&
                  Object.keys(event.tools).some((name) => DIRECT_BEADS_TOOLS.has(name))
                ? "registered-direct-visible"
                : "unavailable",
        }
      : { ...UNKNOWN_CAPABILITIES };
    requestCapabilities.set(event.sessionID, { agent: event.agent, capabilities });
    const counts = countManagedBlocks(
      event.system
        .filter((part) => part.type === "text")
        .map((part) => part.text ?? "")
        .join("\n"),
    );
    const isCurrent = () => workflowSnapshotReads.get(event.sessionID) === snapshotGeneration;
    const text = await controller.systemFor(event.sessionID, event.agent, capabilities, isCurrent);
    let replaced = 0;
    if (abort.signal.aborted || !isCurrent()) return;
    if (!text) {
      requestInstructions.set(event.sessionID, {
        at: now(),
        ...counts,
        replaced: 0,
        retained: counts.full + counts.minimal + counts.codex,
      });
      return;
    }
    if (text.startsWith("<beads-context")) {
      const eligible = contextRecipients.get(event.sessionID) ?? new Set<string>();
      eligible.add(event.agent);
      contextRecipients.set(event.sessionID, eligible);
      // Reduce only complete bodies already supplied here; marker ownership alone is insufficient.
      replaced = minimizeSystemParts(event.system, text);
    }
    requestInstructions.set(event.sessionID, {
      at: now(),
      ...counts,
      replaced,
      retained: counts.full + counts.minimal + counts.codex - replaced,
    });
    event.system.push({ type: "text", text });
    const cue = recoveryCues.get(event.sessionID);
    const readReminder = readReminders.get(event.sessionID);
    const gap = gapFor(event.sessionID);
    if (cue || readReminder || gap) {
      const recovery = [
        cue,
        readReminder,
        gap && `Known persistence gaps: inspect durable state before another write; do not blindly retry.\n${gap}`,
      ]
        .filter(Boolean)
        .join("\n");
      event.system.push({ type: "text", text: `<beads-recovery>${recovery}</beads-recovery>` });
      // Consume the delivered reminders. Persistence gaps remain available for later requests.
      recoveryCues.delete(event.sessionID);
      readReminders.delete(event.sessionID);
    }
  }

  /**
   * Retire prime before reading workflow history and carry known Beads state into compaction.
   * @param event Native hook payload receiving transient context.
   */
  async function provideCompactionContext(event: SessionContext): Promise<void> {
    if (abort.signal.aborted) return;
    controller.invalidate(event.sessionID);
    const snapshotGeneration = beginWorkflowSnapshotRead(event.sessionID);
    if (ctx.session.get) {
      try {
        const info = await ctx.session.get({ sessionID: event.sessionID });
        if (!canRestoreWorkflowSnapshots(event, snapshotGeneration, info)) return;
      } catch {
        if (abort.signal.aborted) return;
        expandWorkflowSnapshots(event, []);
        return;
      }
      if (!(await restoreWorkflowSnapshots(event, snapshotGeneration))) return;
    } else {
      expandWorkflowSnapshots(event, []);
    }
    if (abort.signal.aborted) return;
    // Carry prior evidence into the summary request only for agents that received Beads context.
    if (contextRecipients.get(event.sessionID)?.has(event.agent)) {
      event.system.push({ type: "text", text: BEADS_COMPACTION_GUIDANCE });
      const known = references.get(event.sessionID);
      const gap = gapFor(event.sessionID);
      const readReminder = readReminders.get(event.sessionID);
      if (known?.size || gap || readReminder)
        event.system.push({
          type: "text",
          text: `<beads-references>${JSON.stringify({ references: [...(known ?? [])], gap: gap ?? "No final-write guarantee; only earlier acknowledgements are known.", readReminder })}</beads-references>`,
        });
    }
  }

  /**
   * Fold typed executor outcomes into context freshness and session recovery state.
   * Retain bounded task or memory references for compaction, including references
   * from landed but uncommitted writes. Write gaps persist beyond the next request.
   * @param sessionID Session that invoked the typed operation.
   * @param result Observed executor outcome, including incomplete or uncertain results.
   */
  function recordContinuityOutcome(sessionID: string, result: ContinuityResult): void {
    if (abort.signal.aborted) return;
    const write = [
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
    ].includes(result.operation);
    // Supported default full-prime output includes memories. The CLI contract tracks whether issue writes change it.
    if (result.operation === "remember") controller.invalidateAll();
    const dependency =
      result.operation === "addDependency" && typeof result.target === "object" && !Array.isArray(result.target)
        ? result.target
        : undefined;
    const values = references.get(sessionID) ?? new Set<string>();
    const recordKind = ["remember", "recall", "memories"].includes(result.operation) ? "memory" : "task";
    if (["acknowledged", "found", "landed-uncommitted"].includes(result.status)) {
      const reference = result.operation === "comment" ? result.target : result.reference;
      const ids: unknown[] = reference ? [reference] : [];
      if (dependency) ids.push(dependency.dependsOn);
      if (result.operation === "get") ids.push(...Object.keys(result.issues ?? {}));
      if (result.operation === "find") ids.push(...(result.records ?? []).map((row) => row.id));
      for (const id of ids.filter(isRecoveryID)) values.add(`${recordKind}:${id}`);
    }
    while (values.size > 32) values.delete(values.values().next().value!);
    if (values.size) references.set(sessionID, values);
    if (result.complete !== false && !["uncertain", "failed", "landed-uncommitted"].includes(result.status)) return;

    const target = result.reference ?? result.target;
    const ids = Array.isArray(target) ? (result.failed?.map(({ id }) => id) ?? target) : [target];
    const identifiers = (dependency ? [dependency.id, dependency.dependsOn] : ids).filter(isRecoveryID);
    const status = result.complete === false ? `${result.status} (incomplete)` : result.status;
    if (write) {
      const detail = `${[result.operation, ...identifiers, ...(result.actor ? [`actor=${result.actor}`] : [])].join(" ")}: ${status}`;
      let readback = "Inspect durable state";
      if (dependency)
        readback = `Check the requested directed ${String(dependency.type)} edge with separately authorized access`;
      if (result.operation === "create") readback = "Search for the issue and read it back";
      if (result.operation === "comment") readback = "Check the issue's comments with separately authorized access";
      if (result.operation === "release")
        readback = "Check the issue's current status and assignee with separately authorized access";
      if (result.operation === "close")
        readback = "Check the issue status, closure reason and event history with separately authorized access";
      if (result.operation === "reopen")
        readback =
          "Use separately authorized get to check current issue state and native event history to verify attribution and reason. Escalate if event history is unavailable. Reconcile the outcome";
      recordGap(sessionID, `${detail}. ${readback} before another write; do not blindly retry.`);
    } else {
      // Keep status and completeness visible when diagnostics clips a long list of IDs.
      const targets = identifiers.length ? ` [${identifiers.join(", ")}]` : "";
      readReminders.set(
        sessionID,
        `Inspect current ${recordKind} state before relying on this outcome: ${result.operation}: ${status}${targets}.`,
      );
    }
  }

  /** Retire moved, deleted or forked session state and retain observed recovery gaps. */
  async function observeLifecycle(): Promise<void> {
    try {
      for await (const event of ctx.event.subscribe({ signal: abort.signal })) {
        if (abort.signal.aborted) break;
        const type = (event as { type?: unknown }).type;
        const sessionID = eventSessionID(event);
        if (!sessionID) continue;
        if (type === "session.deleted" || type === "session.moved" || type === "session.forked") {
          forgetSession(sessionID);
        } else if (
          contextRecipients.has(sessionID) &&
          (type === "session.execution.interrupted" ||
            type === "session.execution.failed" ||
            type === "session.compaction.failed")
        ) {
          recoveryCues.set(
            sessionID,
            "Recovery requires current task state and relevant memory: re-read attempts, decisions, blockers and the next authorized action. Cached absence is not proof of absence; preserve any guard hold.",
          );
          recordGap(
            sessionID,
            "Execution or compaction stopped; no final checkpoint is guaranteed. Recover from earlier acknowledged records.",
          );
        }
      }
    } catch {
      // The stream ends on cleanup. Compaction retirement is owned by the awaited hook.
    }
  }

  /**
   * Retain distinct persistence gaps for the session lifecycle, with an overflow
   * marker once the detail budget is exhausted.
   * @param sessionID Session that observed the unresolved outcome.
   * @param detail Operation outcome or lifecycle uncertainty to carry forward.
   */
  function recordGap(sessionID: string, detail: string): void {
    const known = gaps.get(sessionID) ?? new Set<string>();
    if (known.size < 32) known.add(detail);
    else if (!known.has(detail))
      known.add(
        "Additional persistence gaps exceed the retained detail limit; earlier unresolved details remain. Inspect tool outcomes before further writes.",
      );
    gaps.set(sessionID, known);
  }

  /**
   * Read retained gaps without consuming them.
   * @param sessionID Session whose persistence state is being reported.
   * @returns Joined details, or undefined when no gap is recorded.
   */
  function gapFor(sessionID: string): string | undefined {
    return [...(gaps.get(sessionID) ?? [])].join("\n") || undefined;
  }

  /**
   * Keep short identifiers whole so a clipped identifier cannot be mistaken for another record.
   * @param value Candidate issue ID or memory key from a typed result.
   */
  function isRecoveryID(value: unknown): value is string {
    return typeof value === "string" && value.length <= 128 && /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value);
  }

  /**
   * Discard location-bound session state and invalidate pending snapshot reads.
   * @param sessionID Session whose cached state and observations are no longer reusable.
   */
  function forgetSession(sessionID: string): void {
    controller.forget(sessionID);
    contextRecipients.delete(sessionID);
    references.delete(sessionID);
    recoveryCues.delete(sessionID);
    readReminders.delete(sessionID);
    gaps.delete(sessionID);
    workflowSnapshotReads.delete(sessionID);
    requestCapabilities.delete(sessionID);
    requestInstructions.delete(sessionID);
    for (const key of diagnosticTimes.keys()) {
      if (key.endsWith(`:${sessionID}`)) diagnosticTimes.delete(key);
    }
  }

  /**
   * Abort scoped work and clear session state before invoking owned disposers in
   * reverse registration order. Repeated calls share the same completion promise.
   * @returns A promise that waits for all disposers and the event observer, and
   * rejects with an AggregateError if any fail.
   */
  function cleanup(): Promise<void> {
    if (cleanupPromise) return cleanupPromise;
    abort.abort();
    controller.dispose();
    contextRecipients.clear();
    recoveryCues.clear();
    readReminders.clear();
    references.clear();
    gaps.clear();
    workflowSnapshotReads.clear();
    requestCapabilities.clear();
    requestInstructions.clear();
    diagnosticTimes.clear();
    const pending = registrations
      .splice(0)
      .reverse()
      .map((registration) => {
        try {
          return registration.dispose();
        } catch (error) {
          return Promise.reject(error);
        }
      });
    cleanupPromise = Promise.allSettled([...pending, ...(observation ? [observation] : [])]).then((results) => {
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failures.length) {
        try {
          warn("[opencode-beads] cleanup-failed: owned registration disposal failed");
        } catch {
          /* Preserve the actual failure. */
        }
        throw new AggregateError(
          failures.map((result) => result.reason),
          "Beads cleanup failed",
        );
      }
    });
    return cleanupPromise;
  }
}
