import { mock } from "bun:test";
import type { CommandDefinition, CommandDomain, CommandInvocation } from "@opencode/plugin/promise/command";
import type { HostContext } from "../src/host";
import { type createHost, sessionInfo, unsupported } from "./host-fixture";

/** Replay only the public add callbacks in native package/config order. */
export function commandFixture(f: ReturnType<typeof createHost>) {
  const callbacks: Array<Parameters<CommandDomain["transform"]>[0]> = [];
  const initial: CommandDefinition = {
    name: "oc-beads:ready",
    description: "EARLIER PLUGIN",
    execute: async () => unsupported("earlier plugin command execution"),
  };
  let lookupFailed = false;
  let omitted: string | undefined;
  const commands = () => {
    const result = new Map([[initial.name, initial]]);
    for (const callback of callbacks) callback({ add: (definition) => result.set(definition.name, definition) });
    return result;
  };
  const transform = mock<CommandDomain["transform"]>(async (callback) => {
    callbacks.push(callback);
    commands();
    return {
      dispose: async () => {
        callbacks.splice(callbacks.indexOf(callback), 1);
      },
    };
  });
  type Prompt = NonNullable<HostContext["session"]["prompt"]>;
  const prompt = mock<Prompt>(async ({ sessionID, text, delivery }) => ({
    id: "submitted-message",
    sessionID,
    type: "user",
    payload: { text },
    time: { created: 1 },
    delivery: delivery ?? "steer",
  }));
  f.ctx.command = {
    transform,
    list: async () => {
      if (lookupFailed) throw new Error("lookup failed");
      return {
        location: { directory: f.ctx.location.directory },
        data: [...commands().values()]
          .filter((entry) => entry.name !== omitted)
          .map(({ name, description }) => ({ name, description })),
      };
    },
  };
  Object.assign(f.ctx.session, { prompt, get: async () => sessionInfo("/project", "build") });
  const invocation = {
    sessionID: "s1",
    delivery: "queue",
    prompt: {
      text: "literal '$ARGUMENTS' $(touch nope) `text`",
      files: [{ uri: "file:///tmp/a%20b" }],
      agents: [{ name: "build" }],
      skills: [{ id: "oc-beads" }],
    },
  } as unknown as CommandInvocation;
  return {
    callbacks,
    commands,
    transform,
    prompt,
    invocation,
    detailsInvocation: { ...invocation, prompt: { ...invocation.prompt, text: "details" } },
    failLookup: (failed: boolean) => {
      lookupFailed = failed;
    },
    omit: (name?: string) => {
      omitted = name;
    },
  };
}
