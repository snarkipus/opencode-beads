import { executorActor } from "./continuity";
import { BEADS_TASK_AGENTS } from "./agents";
import { guardNotice, type GuardResult } from "./guard";
import { PrimeTimeoutError } from "./prime";
import { beadsGuidance, primeFailureNotice, type RequestCapabilities } from "./guidance";

/** Retry window for unsuccessful loads, including missing context or empty prime output. */
export const DEFAULT_CONTEXT_RETRY_MS = 30_000;

/**
 * Re-run prime when a session resumes after this much inactivity. Claude Code's SessionStart hook
 * re-primes on resume; OpenCode has no resume event, so an idle gap stands in for it. Continuous
 * work keeps identical prime text, which keeps provider prompt caches warm.
 */
export const DEFAULT_IDLE_REFRESH_MS = 30 * 60_000;

export type AgentMode = "primary" | "subagent" | "all";
export type ContextAudience = "primary" | "task-agent";
export type ContextDiagnostic = "agent_lookup_failed" | "guard_failed" | "prime_failed" | "prime_timeout";
export type ContextStatus = "loading" | "missing" | "withheld" | "failed" | "empty" | "ready";

export interface ContextRuntime {
  guard(directory: string, signal?: AbortSignal): Promise<GuardResult>;
  prime(directory: string, signal?: AbortSignal): Promise<string>;
  /** Resolve an agent's mode; undefined when the agent is unknown. */
  agentMode(agentID: string): Promise<AgentMode | undefined>;
  diagnose?(code: ContextDiagnostic, sessionID: string): void;
}

export interface ContextControllerOptions {
  retryMs?: number;
  /** Refresh prime after this much session inactivity; 0 disables idle refresh. */
  idleRefreshMs?: number;
  now?: () => number;
}

export interface ContextController {
  /**
   * Reuse pending or cached prime output for this session and audience; render actor
   * and capability guidance for each request rather than caching it with the output.
   * @param sessionID Session requesting context, also part of the cache key.
   * @param agentID Requesting agent used to select the audience and render attribution.
   * @param capabilities Tool visibility observed for this request, if known.
   * @param isCurrent Whether the request still belongs to the host's current session lifecycle.
   * @returns Context or a notice, or `undefined` when nothing should be added.
   */
  systemFor(
    sessionID: string,
    agentID: string,
    capabilities?: RequestCapabilities,
    isCurrent?: () => boolean,
  ): Promise<string | undefined>;
  /** Abort and drop this session's context entries and clear the shared agent-mode cache. */
  invalidate(sessionID: string): void;
  /** Same cache cleanup as {@link invalidate}, used when a session is deleted. */
  forget(sessionID: string): void;
  /** Context state is distinct from an absent text part (including intentional empty prime). */
  statusFor(sessionID: string, audience: ContextAudience): ContextStatus | undefined;
  /**
   * Read diagnostic evidence without starting or refreshing a load.
   * @param sessionID Session whose cached observation is requested.
   * @param audience Cache audience to inspect.
   * @returns The entry's recorded evidence, or `undefined` if no entry exists.
   */
  observationFor(
    sessionID: string,
    audience: ContextAudience,
  ): { status?: ContextStatus; loadedAt?: number; version?: string } | undefined;
  /** Abort and drop all context entries, e.g. after a write, without clearing agent-mode lookups. */
  invalidateAll(): void;
  /** Abort owned loads and prevent late context injection after unload. */
  dispose(): void;
}

type CacheEntry = {
  value: Promise<string | undefined>;
  expiresAt?: number;
  lastUsed: number;
  abort: AbortController;
  status?: ContextStatus;
  loadedAt?: number;
  version?: string;
};

/**
 * Wrap cached prime output with request-specific attribution and guidance.
 * @param prime Native prime output, kept intact inside the context envelope.
 * @param audience Guidance audience selected for the request.
 * @param request Current session, agent and observed tool visibility, if available.
 */
export function renderBeadsContext(
  prime: string,
  audience: ContextAudience,
  request?: { sessionID: string; agent: string; capabilities?: RequestCapabilities },
): string {
  const identity = request
    ? `\nYour Beads executor actor: ${executorActor(request)}. Use this exact actor for every direct shell write, claim and heartbeat (command-scoped --actor or BEADS_ACTOR); children use their own actual request actor. Attribution grants no permission.\n`
    : "";
  return `<beads-context audience="${audience}">\n${prime}\n</beads-context>\n${identity}\n${beadsGuidance(audience, request?.capabilities)}`;
}

/**
 * Supply Beads context through the per-request session context hook.
 *
 * The host can supply fresh transient system parts after compaction; they are not stored in history.
 * Cache guarded prime separately from per-request attribution and capability rendering.
 * @param runtime Native probe, prime, and agent-mode adapters.
 * @param directory Project location shared by this controller's loads.
 * @param options Retry and idle refresh timing, with an optional clock override.
 */
export function createContextController(
  runtime: ContextRuntime,
  directory: string,
  options: ContextControllerOptions = {},
): ContextController {
  const retryMs = options.retryMs ?? DEFAULT_CONTEXT_RETRY_MS;
  const idleRefreshMs = options.idleRefreshMs ?? DEFAULT_IDLE_REFRESH_MS;
  const now = options.now ?? Date.now;
  const cache = new Map<string, CacheEntry>();
  const modes = new Map<string, Promise<AgentMode | undefined>>();
  let disposed = false;

  /**
   * Share native mode lookups across sessions. A failed lookup is not cached.
   * @param sessionID Session to attribute a newly started lookup's failure to.
   * @param agentID Requesting agent; packaged Beads workers bypass the mode lookup.
   * @returns No audience for a known regular subagent; unknown modes use primary guidance.
   */
  async function audienceFor(sessionID: string, agentID: string): Promise<ContextAudience | undefined> {
    if (BEADS_TASK_AGENTS.has(agentID)) return "task-agent";

    let pending = modes.get(agentID);
    if (!pending) {
      pending = runtime.agentMode(agentID).catch(() => {
        modes.delete(agentID);
        runtime.diagnose?.("agent_lookup_failed", sessionID);
        return undefined;
      });
      modes.set(agentID, pending);
    }
    // Unknown agents fail open so custom primary agents keep receiving context.
    return (await pending) === "subagent" ? undefined : "primary";
  }

  /**
   * Check workspace compatibility, then load prime output into the selected cache entry.
   * Returned notices and missing or empty output get a retry deadline; cancellation does not.
   * @param sessionID Session to attribute diagnostics to.
   * @param entry Cache entry that owns the load's cancellation signal and status.
   */
  async function load(sessionID: string, entry: CacheEntry): Promise<string | undefined> {
    const retryLater = (value: string | undefined) => {
      entry.expiresAt = now() + retryMs;
      return value;
    };

    let guard: GuardResult;
    try {
      guard = await runtime.guard(directory, entry.abort.signal);
    } catch {
      if (entry.abort.signal.aborted) return undefined;
      entry.status = "failed";
      runtime.diagnose?.("guard_failed", sessionID);
      return retryLater(
        "<beads-notice>Beads workflow context failed during the CLI/workspace check. Workspace discovery is unconfirmed; do not bypass this failure with manual prime.</beads-notice>",
      );
    }
    if (entry.abort.signal.aborted) return undefined;
    if (guard.kind !== "ready") {
      if (guard.kind === "probe-failed") entry.status = "failed";
      else if (guard.kind === "unsupported") entry.status = "withheld";
      else entry.status = "missing";
      return retryLater(guardNotice(guard));
    }

    let output: string;
    try {
      output = (await runtime.prime(directory, entry.abort.signal)).trim();
    } catch (error) {
      if (entry.abort.signal.aborted) return undefined;
      entry.status = "failed";
      const timedOut = error instanceof PrimeTimeoutError;
      runtime.diagnose?.(timedOut ? "prime_timeout" : "prime_failed", sessionID);
      return retryLater(primeFailureNotice(timedOut ? "timed out" : "failed"));
    }
    if (entry.abort.signal.aborted) return undefined;
    entry.loadedAt = now();
    entry.version = guard.version;
    if (!output) {
      entry.status = "empty";
      return retryLater(undefined);
    }
    entry.status = "ready";
    return output;
  }

  function dropSession(sessionID: string): void {
    modes.clear();
    for (const key of cache.keys()) {
      if (key.startsWith(`${sessionID}\0`)) {
        cache.get(key)?.abort.abort();
        cache.delete(key);
      }
    }
  }

  return {
    async systemFor(sessionID, agentID, capabilities, isCurrent) {
      if (disposed) return undefined;
      const audience = await audienceFor(sessionID, agentID);
      if (!audience || disposed || isCurrent?.() === false) return undefined;

      const key = `${sessionID}\0${audience}`;
      const current = now();
      const cached = cache.get(key);
      const fresh = cached && (cached.expiresAt === undefined || cached.expiresAt > current);
      const resumed = cached && idleRefreshMs > 0 && current - cached.lastUsed > idleRefreshMs;
      let entry: CacheEntry;
      if (cached && fresh && !resumed) {
        cached.lastUsed = current;
        entry = cached;
      } else {
        cached?.abort.abort();
        entry = {
          value: Promise.resolve(undefined),
          lastUsed: current,
          abort: new AbortController(),
          status: "loading",
        };
        entry.value = load(sessionID, entry);
        cache.set(key, entry);
      }

      const output = await entry.value;
      if (disposed || entry.abort.signal.aborted) return undefined;
      return entry.status === "ready"
        ? renderBeadsContext(output!, audience, { sessionID, agent: agentID, capabilities })
        : output;
    },

    invalidate: dropSession,
    forget: dropSession,
    statusFor: (sessionID, audience) => cache.get(`${sessionID}\0${audience}`)?.status,
    observationFor: (sessionID, audience) => {
      const entry = cache.get(`${sessionID}\0${audience}`);
      return entry ? { status: entry.status, loadedAt: entry.loadedAt, version: entry.version } : undefined;
    },
    invalidateAll() {
      for (const entry of cache.values()) entry.abort.abort();
      cache.clear();
    },
    dispose() {
      disposed = true;
      for (const entry of cache.values()) entry.abort.abort();
      cache.clear();
      modes.clear();
    },
  };
}
