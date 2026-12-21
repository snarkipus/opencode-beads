import { DIAGNOSTICS_HELP } from "./diagnostics";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "@opencode/plugin";
import type { SessionContext } from "@opencode/plugin/promise/session";
import type { CommandDefinition } from "@opencode/plugin/promise/command";

type SkillEditor = Parameters<Parameters<Plugin.Context["skill"]["transform"]>[0]>[0];
export type BeadsSkill = Parameters<SkillEditor["add"]>[0];
type StoredSessionMessage = Awaited<ReturnType<Plugin.Context["session"]["context"]>>[number];
type RequestMessage = SessionContext["messages"][number];

/** Package-relative paths survive npm installation, spaces and ignored/deep install roots. */
export const BEADS_SKILL_PATH = fileURLToPath(new URL("../assets/oc-beads/SKILL.md", import.meta.url));

/** Exact membership is checked against the selected immutable command inventory. */
export const WORKFLOWS = {
  audit: [
    "Inspect or explicitly record scoped audit evidence; never collect transcripts automatically.",
    "CLI_REFERENCE",
  ],
  blocked: ["Inspect blocked work; distinguish explicit blocked status from dependency blocking.", "DEPENDENCIES"],
  close: ["Close only the requested work with acceptance and validation evidence and closure authority.", "WORKFLOWS"],
  comments: [
    "Read the requested discussion thread with authors and times, or post the requested full-ID comment, not a notes edit. Reconcile uncertain delivery against the thread before considering another write.",
    "RESUMABILITY",
  ],
  compact: [
    "Guide semantic issue compaction with bd admin compact, distinct from bd compact Dolt-history squashing and conversation compaction. A bare invocation delivers guidance/analysis; a sufficiently specified apply request authorizes only that scoped semantic operation. Resolve target/scope and apply choice; --auto external-AI and --dolt storage GC each require separate explicit mode authority. Supply explicit --actor.",
    "TROUBLESHOOTING",
  ],
  create: [
    "Create the requested issue with useful description, acceptance/design and discovered-from provenance when applicable; leave it unassigned unless assignment is intentional.",
    "ISSUE_CREATION",
  ],
  decision: [
    "Record rationale and alternatives in the established project home. For explicit Beads decisions, record, list or show structured issues as requested. Distinguish association from supersession; verify links and never infer closure authority.",
    "INTEGRATION_PATTERNS",
  ],
  delete: [
    "Delete only the requested issues. Verify which IDs would be deleted or orphaned, including non-child dependents. Counts alone are insufficient. Stop if scope is unclear or wider than requested; never substitute deletion for closure.",
    "TROUBLESHOOTING",
  ],
  dep: [
    "Inspect or change only the requested dependencies. Verify that X depends on Y in the intended direction. Stop on type-specific removal without an atomic type check; never substitute bd dep unrelate.",
    "DEPENDENCIES",
  ],
  epic: [
    "Inspect or manage the requested hierarchy; closed children alone do not establish parent acceptance.",
    "DEPENDENCIES",
  ],
  export: [
    "Export the requested records to the agreed destination. Treat --include-memories as opt-in and --all as broader. Verify actual contents; avoid unintended disclosure or full-backup claims.",
    "CLI_REFERENCE",
  ],
  import: [
    "Import only authorized record classes into the intended store. Resolve memory overwrites, stale or missing timestamps and unrelated pending edits first. Verify issues, memories and history; reconcile partial writes before retry.",
    "CLI_REFERENCE",
  ],
  init: [
    "Provide human-directed onboarding and current bd init help, explaining side effects. Do not initialize a store automatically.",
    "CLI_REFERENCE",
  ],
  label: ["Inspect or update only requested labels while preserving the project's taxonomy.", "CLI_REFERENCE"],
  list: [
    "Retrieve issues with the requested supported filters. Retrieval does not authorize claims or task execution.",
    "CLI_REFERENCE",
  ],
  prime: [
    "Invoke without details to request a guarded refresh of Beads workflow context. Add details for a conversation about prime.",
    "RESUMABILITY",
  ],
  quickstart: [
    "Guide onboarding with installed bd quickstart help, current authorized context and packaged guidance; do not initialize a store or assume commands unavailable in the installed CLI.",
    "CLI_REFERENCE",
  ],
  ready: [
    "Inspect actionable work. Honor an exact assignment; claim and execute only work already within the authorized scope.",
    "WORKFLOWS",
  ],
  "rename-prefix": [
    "Explain prefix migration by default. For a requested migration, verify project and new prefix, preview scope, then rename and check representative IDs, links and text references. Report leftovers without repairing them.",
    "TROUBLESHOOTING",
  ],
  reopen: [
    "Discover typed beads.reopen when available. Reopen the requested closed issue by full issue ID with the supplied literal reason. Preserve assignment. Report failed or uncertain outcomes without substituting a status update or retrying.",
    "RESUMABILITY",
  ],
  restore: [
    "Retrieve pre-compaction issue content with bd restore; display-only by default. Explicit --apply requests the scoped write when inputs and permissions suffice; verify readback. This is not database backup recovery or guaranteed reversibility.",
    "RESUMABILITY",
  ],
  search: [
    "Search issues separately from reusable memory. Use field filters for description or notes, and relevant threads for discussion. Report search limits; a miss does not prove absence.",
    "CLI_REFERENCE",
  ],
  show: [
    "Read requested fields, notes, acceptance and dependencies without mutation. When discussion matters, read the thread or report the gap; a complete issue batch or comment count is not the thread.",
    "CLI_REFERENCE",
  ],
  stats: [
    "Report the issue-database overview using bd status (alias bd stats); use oc-beads:diagnostics for integration health. Do not claim work.",
    "CLI_REFERENCE",
  ],
  sync: [
    "Perform supported bd sync --no-adopt using existing project configuration, actual executor actor and applicable sandbox policy, then report the observed outcome. A bare invocation requests synchronization; a missing configured remote is a blocker. Use an explicitly selected existing remote only when unambiguous; no --yes, adoption, provisioning, force resolution or manual pull/push repair loop. Explicit adoption is a distinct request, never inferred. Distinguish Dolt-remote synchronization from bd federation sync and removed JSONL sync.",
    "CLI_REFERENCE",
  ],
  template: [
    "Discover actual available templates/formulas using supported installed commands, optionally inspect a requested one, and report entries or an honest unavailable result. Help inspection is preparation; do not instantiate or execute a formula automatically.",
    "MOLECULES",
  ],
  update: [
    "Apply only requested field changes; use an atomic claim for authorized execution and append-style progress notes. Replace working notes only for a deliberate current-state handoff that preserves relevant learning.",
    "RESUMABILITY",
  ],
  version: [
    "Report actual installed CLI, package and host versions and qualification limits; do not hardcode a latest version or install/upgrade anything.",
    "CLI_REFERENCE",
  ],
  workflow: [
    "Guide native Beads work and recovery: inspect scope, read prior state, claim atomically, checkpoint meaningful learning, validate and return evidence. Continue only within an authorized batch/goal.",
    "WORKFLOWS",
  ],
} as const;

export interface SkillLoadDependencies {
  skillPath?: string;
  readText?: (path: string) => Promise<string>;
}

/**
 * Load packaged guidance from its explicit links rather than scanning the filesystem.
 * @param deps Optional path and reader overrides for the packaged assets.
 * @throws If the skill is unreadable, the required link count differs, or a linked resource is unreadable or empty.
 */
export async function loadBeadsSkill(deps: SkillLoadDependencies = {}): Promise<BeadsSkill> {
  const skillPath = deps.skillPath ?? BEADS_SKILL_PATH;
  const readText = deps.readText ?? ((path: string) => readFile(path, "utf8"));
  let markdown: string;
  try {
    markdown = await readText(skillPath);
  } catch {
    throw new Error("skill-unreachable SKILL.md");
  }
  const content = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  const links = new Set([...content.matchAll(/\]\(((?:resources|adr)\/[^)]+)\)/g)].map((match) => match[1]!));
  if (links.size !== 17) throw new Error("resource-links-invalid: expected 17 explicit supporting links");
  for (const link of links) {
    try {
      if (!(await readText(resolve(dirname(skillPath), link))).trim()) throw new Error("empty");
    } catch {
      throw new Error(`resource-unreachable ${link}`);
    }
  }
  // The accepted asset's semantic trigger; no general frontmatter parser or host scanner clone.
  return {
    id: "oc-beads" as BeadsSkill["id"],
    name: "oc-beads" as BeadsSkill["name"],
    description:
      "Use Beads for durable work tracking, dependencies, blockers, checkpoints, recovery and reusable project knowledge.",
    path: skillPath as BeadsSkill["path"],
    content,
  };
}

/**
 * Check for skill collisions on every rebuild and leave a colliding entry untouched.
 * @param editor Candidate registry for this rebuild, including any earlier transforms.
 * @param skill Packaged skill to add only if its ID and name are unoccupied.
 * @param diagnose Sink that reports a collision to the host.
 */
export function applyBeadsSkill(editor: SkillEditor, skill: BeadsSkill, diagnose: (message: string) => void): void {
  if (editor.list().some((entry) => String(entry.id) === "oc-beads" || String(entry.name) === "oc-beads")) {
    diagnose("skill-collision oc-beads: existing customization preserved");
    return;
  }
  editor.add(skill);
}

/**
 * Recover captured instructions from the current metadata key, falling back to legacy sync snapshots.
 *
 * @param metadata - Stored message metadata, not yet validated as a workflow snapshot.
 */
function storedWorkflowInstructions(metadata: unknown): string | undefined {
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return undefined;
  const snapshotInstructions = (snapshot: unknown): string | undefined => {
    if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) return undefined;
    if (
      !("version" in snapshot) ||
      snapshot.version !== 1 ||
      !("instructions" in snapshot) ||
      typeof snapshot.instructions !== "string"
    )
      return undefined;
    return snapshot.instructions;
  };
  return (
    snapshotInstructions("ocBeadsWorkflow" in metadata ? metadata.ocBeadsWorkflow : undefined) ??
    snapshotInstructions("ocBeadsSync" in metadata ? metadata.ocBeadsSync : undefined)
  );
}

function hasWorkflowInvocation(message: RequestMessage): boolean {
  if (message.role !== "user") return false;
  let text = "";
  for (const part of message.content) if (part.type === "text") text += `${text ? "\n" : ""}${part.text}`;
  const command = /(?:^|\n)\/oc-beads:([a-z-]+)(?=\s|$)/m.exec(text)?.[1];
  return command === "diagnostics" || (command !== undefined && Object.hasOwn(WORKFLOWS, command));
}

/**
 * Expand durable snapshots by native message ID without modifying the saved history.
 * @param messages Transient request messages; matching user entries may be replaced with expanded copies.
 * @param storedMessages Native history supplying captured workflow metadata.
 * @returns Whether any visible workflow invocation lacked a recoverable snapshot.
 */
export function expandBeadsWorkflowContext(
  messages: SessionContext["messages"],
  storedMessages: readonly StoredSessionMessage[],
): boolean {
  const instructionsByID = new Map<string, string>();
  for (const stored of storedMessages) {
    if (stored.type !== "user") continue;
    const instructions = storedWorkflowInstructions(stored.metadata);
    if (instructions !== undefined) instructionsByID.set(stored.id, instructions);
  }

  let unavailable = false;
  for (const [index, message] of messages.entries()) {
    if (message.role !== "user") continue;
    const instructions = message.id === undefined ? undefined : instructionsByID.get(message.id);
    if (instructions === undefined) {
      unavailable ||= hasWorkflowInvocation(message);
      continue;
    }
    if (message.content[0]?.type === "text" && message.content[0].text === instructions) continue;
    messages[index] = {
      ...message,
      content: [{ type: "text", text: instructions }, ...message.content],
    };
  }
  return unavailable;
}

/**
 * Build native commands that submit compact visible text and save the instructions or report for replay.
 * @param session Native prompt interface; delivery is chosen by the host invocation.
 * @param diagnostics Capture an invocation-time report; the exact help selector bypasses capture.
 * @param skillPath Packaged skill path used to resolve workflow references.
 * @param signal Plugin lifetime; unload prevents submission, including after an in-flight capture.
 * @param requestPrimeRefresh Retire the invoking session's context before submitting a bare prime prompt.
 */
export function createBeadsCommands(
  session: Pick<Plugin.Context["session"], "prompt">,
  diagnostics: (sessionID: string, text?: string) => Promise<string>,
  skillPath = BEADS_SKILL_PATH,
  signal?: AbortSignal,
  requestPrimeRefresh?: (sessionID: string) => void,
): CommandDefinition[] {
  const common = [
    "Workflow commands guide permitted operations, not exact CLI aliases.",
    "The invocation itself is the invoking user's bounded request, even without trailing details. With sufficient inputs, perform the requested operation using available permissioned tools and report actual results or the concrete blocker; syntax/help inspection is preparation, not completion. Do not demand redundant generic authorization for that requested operation.",
    "Interpret literal details in conversational context. Explicit help or explanation requests receive explanation without the operation. Ask focused clarification only for missing required inputs or unresolved consequential choices. Advertised guide/report workflows deliver their useful artifact; do not invent inputs or turn guidance into administration.",
    "Follow repository/user authority and the exact requested scope. Do not bypass a hold with manual prime or other store access.",
    "Use actual request capabilities: discover the native beads namespace and compose supported daily operations in code mode when present. For this Beads workflow, advanced/admin workflows use separately authorized direct shell turns and current CLI help. Keep shell outside execute even if the host offers it there. Advanced guidance does not enable automation.",
    "Every agent-authored write, claim and heartbeat needs the host-rendered actual executor's command-scoped BEADS_ACTOR or --actor. Preserve authorship; read created_by, owner and assignee separately.",
    "Distinguish task checkpoints from reusable memory. Report failed, partial and uncertain outcomes; never blindly retry an ambiguous write.",
    `Load skill oc-beads (installed file ${JSON.stringify(skillPath)}). If guidance is missing or permission denies access, report it honestly without bypass.`,
  ].join("\n");
  const commands: CommandDefinition[] = Object.entries(WORKFLOWS).map(([stem, [purpose, resource]]) => ({
    name: `oc-beads:${stem}`,
    description: purpose,
    async execute(input) {
      if (signal?.aborted) throw new Error("Beads workflow unloaded");
      if (stem === "prime" && !input.prompt.text?.trim()) requestPrimeRefresh?.(input.sessionID);
      const primeGuidance =
        stem === "prime"
          ? "\nOnly a live bare /oc-beads:prime requests a guarded load on the next eligible request. Nonblank details are conversational. For a conversational refresh request, suggest invoking the bare command. Use the supplied snapshot or report its limitation. Never claim refresh from the invocation text or run a fallback to manufacture it."
          : "";
      const instructions = `Invoked command: /oc-beads:${stem}\nRequested outcome: ${purpose}\n${common}${primeGuidance}\nSupporting guidance: ${JSON.stringify(resolve(dirname(skillPath), "resources", `${resource}.md`))}`;
      await session.prompt({
        ...input.prompt,
        sessionID: input.sessionID,
        delivery: input.delivery,
        text: `/oc-beads:${stem}${input.prompt.text ? `${/[\r\n]/.test(input.prompt.text) ? "\n" : " "}${input.prompt.text}` : ""}`,
        metadata: { ocBeadsWorkflow: { version: 1, instructions } },
      });
    },
  }));
  commands.push({
    name: "oc-beads:diagnostics",
    description:
      "Inspect OpenCode Beads integration and the native sync target with strict-readonly store access. Server mode may connect to its configured database. All selectors skip remote history fetches. Use oc-beads:stats for the issue-database overview.",
    async execute(input) {
      if (signal?.aborted) throw new Error("Beads workflow unloaded");
      const help = input.prompt.text?.trim().toLowerCase() === "help";
      const report = help ? DIAGNOSTICS_HELP : await diagnostics(input.sessionID, input.prompt.text);
      if (signal?.aborted) throw new Error("Beads workflow unloaded");
      await session.prompt({
        ...input.prompt,
        sessionID: input.sessionID,
        delivery: input.delivery,
        text: `/oc-beads:diagnostics${input.prompt.text ? `${/[\r\n]/.test(input.prompt.text) ? "\n" : " "}${input.prompt.text}` : ""}`,
        metadata: {
          ocBeadsWorkflow: {
            version: 1,
            instructions: `Reproduce only the finished Markdown between BEGIN_DIAGNOSTIC_REPORT and END_DIAGNOSTIC_REPORT. Preserve values, labels, order and Markdown exactly. Do not include the markers or original invocation, infer or reconstruct values, or add diagnoses or commentary.\n\nBEGIN_DIAGNOSTIC_REPORT\n${report}\nEND_DIAGNOSTIC_REPORT\n\nOriginal invocation:\n`,
          },
        },
      });
    },
  });
  return commands;
}
