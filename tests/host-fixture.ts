import { mock } from "bun:test";
import type { HostContext } from "../src/host";
import type { Info, ToolContext, ToolDomain, ToolEditor } from "@opencode/plugin/promise/tool";
import type { SessionCompaction, SessionContext } from "@opencode/plugin/promise/session";

export type ContextEvent = {
  messages?: SessionContext["messages"];
  tools?: Record<string, unknown>;
  sessionID: string;
  agent: string;
  system: Array<{ type: "text"; text: string }>;
};

export type ToolAfterEvent = Extract<Parameters<Parameters<ToolDomain["hook"]>[1]>[0], { status: string }>;

export type StoredSessionMessage = Awaited<ReturnType<HostContext["session"]["context"]>>[number];

export type StoredUserMessage = Extract<StoredSessionMessage, { type: "user" }>;

export function storedUserMessage(
  id: string,
  text: string,
  metadata?: StoredUserMessage["metadata"],
): StoredUserMessage {
  return { id, type: "user", time: { created: 1 }, text, ...(metadata === undefined ? {} : { metadata }) };
}

export function unsupported(interaction: string): never {
  throw new Error(`Unexpected host interaction: ${interaction}`);
}

type LifecycleEvent = { type: string; data: { sessionID: string } & Record<string, unknown> };

/** A subsequent pull acknowledges that the consumer advanced past the event. */
function eventStream() {
  type Delivery = { event: LifecycleEvent; advanced: PromiseWithResolvers<void> };
  const queue: Delivery[] = [];
  const subscribed = Promise.withResolvers<void>();
  let wake = Promise.withResolvers<void>();
  let signal: AbortSignal | undefined;
  let closed = false;

  async function* subscribe(input?: { signal?: AbortSignal }) {
    signal = input?.signal;
    const onAbort = () => wake.resolve();
    signal?.addEventListener("abort", onAbort, { once: true });
    subscribed.resolve();
    let current: Delivery | undefined;
    try {
      while (!signal?.aborted) {
        current = queue.shift();
        if (current) {
          yield current.event;
          current.advanced.resolve();
          current = undefined;
        } else {
          await wake.promise;
          wake = Promise.withResolvers<void>();
        }
      }
    } finally {
      closed = true;
      signal?.removeEventListener("abort", onAbort);
      const dropped = new Error("Event dropped: stream closed before the next pull");
      current?.advanced.reject(dropped);
      for (const { advanced } of queue.splice(0)) advanced.reject(dropped);
    }
  }

  return {
    // Tests supply only the session envelope consumed by the adapter.
    subscribe: subscribe as HostContext["event"]["subscribe"],
    subscribed: subscribed.promise,
    async emit(event: LifecycleEvent) {
      await subscribed.promise;
      if (closed || signal?.aborted) unsupported("event.emit after stream closed");
      const advanced = Promise.withResolvers<void>();
      queue.push({ event, advanced });
      wake.resolve();
      await advanced.promise;
    },
    aborted: () => signal?.aborted === true,
  };
}

type SessionLookup = NonNullable<HostContext["session"]["get"]>;

/** Session reads expose the location and optional default agent used by the adapter. */
export function sessionInfo(directory: string, agent?: string): Awaited<ReturnType<SessionLookup>> {
  return { location: { directory }, ...(agent === undefined ? {} : { agent }) } as Awaited<ReturnType<SessionLookup>>;
}

export function createHost(
  options: {
    directory?: string;
    pluginOptions?: Record<string, unknown>;
    appVersion?: string;
  } = {},
) {
  const hooks = new Map<string, (event: ContextEvent) => Promise<void> | void>();
  const events = eventStream();
  type AgentLookup = HostContext["agent"]["get"];
  const directory = options.directory ?? "/project";
  const agentGet = mock<AgentLookup>(async ({ agentID }) => ({
    location: { directory },
    data: {
      id: agentID,
      name: agentID,
      request: { settings: {}, headers: {}, body: {} },
      mode: agentID === "explore" ? "subagent" : "primary",
      hidden: false,
      permissions: [],
    },
  }));
  type AgentEditor = Parameters<Parameters<HostContext["agent"]["transform"]>[0]>[0];
  type EditableAgent = Parameters<Parameters<AgentEditor["update"]>[1]>[0];
  type ObservedAgent = Omit<EditableAgent, "id" | "name" | "model"> & {
    id: string;
    name: string;
    model?: { providerID: string; id: string; variant?: string };
  };
  const agents = new Map<string, ObservedAgent>();
  const editor: AgentEditor = {
    list: () => unsupported("agent.editor.list"),
    get: () => unsupported("agent.editor.get"),
    default: () => unsupported("agent.editor.default"),
    remove: () => unsupported("agent.editor.remove"),
    // Mirrors OpenCode: update() on an unknown ID starts from defaults.
    update(id, update) {
      const agent = agents.get(id) ?? {
        id,
        name: id,
        request: { settings: {}, headers: {}, body: {} },
        mode: "primary",
        hidden: false,
        permissions: [],
      };
      update(agent as EditableAgent);
      agents.set(id, agent);
    },
  };
  const agentTransform: HostContext["agent"]["transform"] = async (callback) => {
    callback(editor);
    return { dispose: async () => {} };
  };
  const sessionHook: HostContext["session"]["hook"] = async (name, callback) => {
    if (name !== "context" && name !== "compaction") return unsupported(`session.hook(${name})`);
    const invoke = callback as (event: SessionContext | SessionCompaction) => Promise<void> | void;
    hooks.set(name, (event) => {
      event.messages ??= [];
      // Events omit model fields unless the individual story observes them.
      return invoke(event as SessionContext);
    });
    return { dispose: async () => {} };
  };
  const ctx: HostContext = {
    app: { name: "OpenCode", version: options.appVersion ?? "2.3.0", channel: "stable" },
    location: { directory } as HostContext["location"],
    options: options.pluginOptions ?? {},
    event: { subscribe: events.subscribe },
    agent: { get: agentGet, transform: agentTransform },
    session: {
      context: async () => [],
      hook: sessionHook,
    },
  };

  async function request(sessionID: string, agent: string, tools?: Record<string, unknown>): Promise<string[]> {
    const event: ContextEvent = {
      sessionID,
      agent,
      ...(tools ? { tools } : {}),
      system: [{ type: "text", text: "HOST" }],
    };
    const hook = hooks.get("context");
    if (!hook) throw new Error("context hook not registered");
    await hook(event);
    return event.system.slice(1).map((part) => part.text);
  }

  return { ctx, hooks, events, agentGet, agents, request };
}

/** Capture public hook/registration callbacks, without simulating host child transport. */
export function toolFixture(f: ReturnType<typeof createHost>, dispose = async () => {}) {
  const tools: Info[] = [];
  const namespaces: Array<Parameters<ToolEditor["namespace"]>[0]> = [];
  let after: ((event: ToolAfterEvent) => Promise<void> | void) | undefined;
  const hook: ToolDomain["hook"] = async (name, callback) => {
    if (name !== "execute.after") return unsupported(`tool.hook(${name})`);
    after = callback as NonNullable<typeof after>;
    return { dispose };
  };
  const editor: ToolEditor = {
    list: () => unsupported("tool.editor.list"),
    get: () => unsupported("tool.editor.get"),
    update: () => unsupported("tool.editor.update"),
    remove: () => unsupported("tool.editor.remove"),
    namespace: (value) => namespaces.push(value),
    add: (tool) => tools.push(tool),
  };
  const transform: ToolDomain["transform"] = async (callback) => {
    callback(editor);
    return { dispose };
  };
  f.ctx.tool = { hook, transform };
  return {
    tools,
    namespaces,
    after(event: ToolAfterEvent) {
      if (!after) return unsupported("tool.execute.after before registration");
      return after(event);
    },
  };
}

// The 2.4 SDK requires codemode; the 2.3 SDK does not declare it.
export const nonCodeMode = { codemode: false };

/** Cast only host-branded IDs at the fixture boundary. */
export function invocation(sessionID: string, agent: string, signal = new AbortController().signal): ToolContext {
  return {
    sessionID,
    agent,
    messageID: `message-${sessionID}`,
    id: `call-${sessionID}`,
    signal,
    progress: async () => {},
  } as unknown as ToolContext;
}
