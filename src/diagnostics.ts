import type { ContextController } from "./context";
import type {
  BeadsHealthObservation,
  PluginHealthObservation,
  SyncTargetObservation,
  collectHooks,
} from "./diagnostics-collection";
import {
  BEADS_UPGRADE_NOTES,
  MINIMUM_BD_VERSION,
  unsupportedBeadsVersionMessage,
  type BeadsWorkspace,
  type GuardResult,
} from "./guard";
import type { RequestCapabilities } from "./guidance";
import { isSupportedOpenCodeVersion, SUPPORTED_OPENCODE_RANGE } from "./host-admission";

export {
  collectBeadsHealth,
  collectHooks,
  collectPluginHealth,
  collectSyncTarget,
  DIAGNOSTIC_ENV,
} from "./diagnostics-collection";

// The CLI and Workspace rows are scored separately from the same guard observation.
type GuardObservation = {
  kind: GuardResult["kind"] | "withheld";
  version?: string;
  installed?: string;
  workspace?: BeadsWorkspace;
  reason?: string;
};

type CommandObservation = {
  name: string;
  description?: string;
};

/** Captured host evidence. Missing fields, partial observations and producer sentinels are retained in details. */
export interface DiagnosticsSnapshot {
  plugin?: { name?: string; version?: string };
  host?: string;
  admission?: string;
  liveQualification?: string;
  commands?: {
    registration?: "pending" | "registered" | "failed";
    lookup?: "available" | "failed";
    truncated?: boolean;
    membershipTruncated?: boolean;
    expectedCount?: number;
    effective?: CommandObservation[] | "unknown: registry lookup failed";
    mismatches?: Array<{ name: string; expectedDescription?: string; effectiveDescription?: string }>;
    // An incomplete membership listing leaves the missing names unmeasured.
    missing?: string[] | false;
    ownership?: string;
  };
  skill?: {
    failure?: string;
    effective?: string[] | "unavailable" | "unavailable: registry lookup failed";
    membership?: { ocBeads: boolean; beads: boolean };
    collision?: string;
  };
  typedContinuity?: string;
  typedRegistration?: string;
  requestCapability?:
    | { agent: string; capabilities: Partial<RequestCapabilities> }
    | "unknown: no actual request observation";
  leafAvailability?: string;
  local?: Partial<PluginHealthObservation & BeadsHealthObservation> | "withheld";
  context?: string;
  contextObservation?: ReturnType<ContextController["observationFor"]>;
  requestInstructions?:
    | { at?: number; full?: number; minimal?: number; codex?: number; replaced?: number; retained?: number }
    | "unobserved";
  guard?: GuardObservation;
  hooks?: Awaited<ReturnType<typeof collectHooks>> | `withheld: ${string}` | `failed: ${string}`;
  syncTarget?: SyncTargetObservation;
  historyRequested?: boolean;
  persistence?: string;
  readReminder?: string;
}

type FindingClass =
  | "incompatible"
  | "failed"
  | "action-recommended"
  | "review-needed"
  | "note"
  | "unknown"
  | "not-checked"
  | "ok";
type Finding = {
  id: string;
  module: "plugin" | "beads";
  class: FindingClass;
  producer: string;
  scope: string;
  observedAt: string;
  observation: string;
  meaning: string;
  action?: string;
};

type Row = [check: string, status: 0 | 1 | 2 | null, value: string];

type GuardAssessment = {
  cliRow: Row;
  workspaceRow: Row;
  finding?: Finding;
  action?: string;
  summary?: string;
};

/**
 * Assess CLI compatibility and workspace location from the same observation, without inferring store health.
 *
 * @param guard - Captured guard outcome, including absent or partial evidence.
 * @param observedAt - Timestamp for the guard finding.
 */
function assessGuard(guard: GuardObservation | undefined, observedAt: string): GuardAssessment {
  if (guard?.kind === "ready") {
    return {
      cliRow: ["bd CLI", guard.version ? 0 : null, guard.version ?? "not observed"],
      workspaceRow: ["Workspace", 0, "Located"],
    };
  }

  const assessment: GuardAssessment = {
    cliRow: ["bd CLI", null, "not observed"],
    workspaceRow: ["Workspace", null, "not observed"],
  };
  if (guard?.kind === "unavailable") {
    const action = "Run `bd version` first to confirm the CLI version.";
    return {
      ...assessment,
      cliRow: ["bd CLI", 2, "version not confirmed"],
      action,
      summary: "Could not confirm the bd CLI version.",
      finding: {
        id: "cli-unavailable",
        module: "beads",
        class: "failed",
        producer: "bd version",
        scope: "confirmed session",
        observedAt,
        observation: "The CLI version could not be confirmed.",
        meaning: "Installation status remains unknown.",
        action,
      },
    };
  }
  if (guard?.kind === "unsupported") {
    assessment.cliRow = ["bd CLI", 2, `${guard.installed ?? "below minimum"} (needs ≥${MINIMUM_BD_VERSION})`];
    assessment.workspaceRow = ["Workspace", null, "Withheld"];
    if (guard.installed) assessment.action = unsupportedBeadsVersionMessage(guard.installed);
    assessment.summary = "bd CLI is below the supported minimum.";
    assessment.finding = {
      id: "cli-unsupported",
      module: "beads",
      class: "incompatible",
      producer: "bd version",
      scope: "confirmed session",
      observedAt,
      observation: `CLI ${guard.installed ?? "unknown"} is below the supported minimum`,
      meaning: "Workspace, hook and remote collection were withheld.",
      action: assessment.action,
    };
    return assessment;
  }

  const kind = guard?.kind;
  switch (kind) {
    case "probe-failed":
      assessment.workspaceRow = ["Workspace", 2, "Probe failed"];
      break;
    case "withheld":
      assessment.workspaceRow = ["Workspace", 2, "Withheld"];
      break;
    case "uninitialized":
      assessment.workspaceRow = ["Workspace", 2, "Not initialized"];
      break;
  }
  assessment.finding = {
    id: "workspace-unknown",
    module: "beads",
    class: kind === "probe-failed" ? "failed" : "unknown",
    producer: "bd version/context",
    scope: "confirmed session",
    observedAt,
    observation: `Workspace observation: ${kind ?? "unknown"}`,
    meaning: "This does not establish store health.",
  };
  return assessment;
}

/**
 * Assess optional Git hooks without treating missing hooks alone as unhealthy.
 *
 * @param hooks - Native observations or an unavailable/withheld result.
 * @param observedAt - Timestamp shared by the captured findings.
 */
function assessHooks(
  hooks: DiagnosticsSnapshot["hooks"],
  observedAt: string,
): {
  row: Row;
  findings: Finding[];
  action?: string;
} {
  const findings: Finding[] = [];
  const hookAction =
    "Review hook identity, local customization and the intended default, `--beads` or `--shared` layout before any refresh. `bd hooks install` writes hooks and may change core.hooksPath. Verify with `bd hooks list`.";
  const add = (
    id: string,
    classification: FindingClass,
    observation: string,
    meaning: string,
    action?: string,
    scope = "confirmed session",
  ) =>
    findings.push({
      id,
      module: "beads",
      class: classification,
      producer: "bd hooks list",
      scope,
      observedAt,
      observation,
      meaning,
      ...(action ? { action } : {}),
    });

  if (hooks === undefined || typeof hooks === "string") {
    if (hooks?.startsWith("withheld:")) {
      add(
        "hooks-unavailable",
        "unknown",
        hooks,
        "Native hook collection was not attempted; hook status is unobserved.",
        undefined,
        hooks === "withheld: session location unconfirmed" ? "session location unconfirmed" : "confirmed session",
      );
      return { row: ["Git hooks", null, "Withheld"], findings };
    }
    add("hooks-unavailable", "failed", String(hooks), "Hook status is not established.");
    const value = hooks?.startsWith("failed:") ? "observation failed" : "not observed";
    return { row: ["Git hooks", null, value], findings };
  }
  if (!hooks.length) return { row: ["Git hooks", null, "no entries reported"], findings };

  const missing: string[] = [];
  const outdated: string[] = [];
  const unidentified: string[] = [];
  const shims: string[] = [];
  for (const hook of hooks) {
    // Outdated wins over shim; an unversioned shim is not itself unidentified.
    if (!hook.installed) missing.push(hook.name);
    else if (hook.outdated) outdated.push(hook.name);
    else if (hook.shim) shims.push(hook.name);
    else if (!hook.version) unidentified.push(hook.name);
  }
  if (missing.length)
    add(
      "hooks-missing",
      "note",
      `${missing.join(", ")}: missing/unreadable/unresolved`,
      "The optional hook installation was not established by the native listing.",
    );
  if (outdated.length)
    add(
      "hooks-outdated",
      "action-recommended",
      `${outdated.join(", ")}: outdated`,
      "Native status describes hook installation only.",
      hookAction,
    );
  if (unidentified.length)
    add(
      "hooks-identity-unknown",
      "review-needed",
      `${unidentified.join(", ")}: installed without a reported version`,
      "The native listing did not establish the installed hook's identity.",
      hookAction,
    );
  if (shims.length)
    add(
      "hooks-shim",
      "note",
      `${shims.join(", ")}: installed shim`,
      "A shim does not certify current wrapper policy; review native hook refresh guidance after upgrades.",
    );

  const installed = hooks.length - missing.length;
  const shimCount = shims.length;
  let shimLabel = "";
  if (shimCount) {
    shimLabel = shimCount === installed ? " (shims)" : ` (${shimCount} shim${shimCount > 1 ? "s" : ""})`;
  }
  const value = [
    `${installed}/${hooks.length} installed${shimLabel}`,
    missing.length ? `${missing.length} missing/unreadable/unresolved` : "",
    outdated.length ? `${outdated.length} outdated` : "",
    unidentified.length ? `${unidentified.length} unrecognized` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (outdated.length || unidentified.length) return { row: ["Git hooks", 1, value], findings, action: hookAction };
  return { row: ["Git hooks", installed ? 0 : null, value], findings };
}

/**
 * Report registered sync target and history status separately; registration does not establish reachability or freshness.
 *
 * @param target - Local native registration evidence, if available.
 * @param guardKind - Current CLI and workspace state, including any reason for withholding collection.
 * @param historyRequested - Whether the selector requested a comparison that this report cannot perform.
 * @param observedAt - Timestamp shared by the captured findings.
 */
function assessRemote(
  target: SyncTargetObservation | undefined,
  guardKind: GuardObservation["kind"] | undefined,
  historyRequested: boolean,
  observedAt: string,
): { row: Row; findings: Finding[]; requestedSummary?: string } {
  const localOnly = target?.state === "local-only";
  const targetAssessed = target?.state === "resolved" || localOnly;
  const unsupported = guardKind === "unsupported";
  const missingTarget = guardKind === "withheld" ? "session location unconfirmed" : "native listing not performed";
  let targetValue: string;
  if (unsupported) targetValue = "Withheld · bd CLI is below the supported minimum";
  else if (target?.state === "resolved") targetValue = `Resolved · ${target.name}`;
  else if (localOnly) targetValue = "Local-only";
  else targetValue = `Unknown · ${target?.state === "unknown" ? target.reason : missingTarget}`;

  let targetProducer = "local diagnostic scope";
  let targetMeaning =
    "The target check observes native registration of origin. Reachability and synchronization remain unmeasured.";
  if (unsupported) {
    targetProducer = "bd version";
    targetMeaning = "Remote listing was withheld after the CLI version check.";
  } else if (target?.state === "unknown" && target.listingSkipped) {
    targetProducer = "bd context --json";
    targetMeaning =
      "The strict-readonly remote listing was skipped because native context could not establish a supported direct Dolt workspace.";
  } else {
    if (target) targetProducer = "bd --readonly dolt remote list --json --sandbox and bd context --json";
    if (localOnly)
      targetMeaning =
        "This embedded store has no registered native remotes. Native push may offer Git-origin adoption with consent.";
  }

  const historyValue = localOnly ? "Not applicable" : "Not checked";
  const historyUnavailable = "No qualified Beads history probe is available";
  let historyReason = "The local sync target check does not compare history.";
  if (localOnly) historyReason = "There is no registered native remote to compare.";
  else if (unsupported)
    historyReason = "Remote observations were withheld because the CLI is below the supported minimum.";
  else if (historyRequested) historyReason = `${historyUnavailable}.`;

  return {
    row: ["Sync target", targetAssessed ? 0 : null, targetValue],
    findings: [
      {
        id: "sync-target",
        module: "beads",
        class: unsupported ? "not-checked" : targetAssessed ? "ok" : "unknown",
        producer: targetProducer,
        scope: "confirmed session",
        observedAt,
        observation: targetValue,
        meaning: targetMeaning,
      },
      {
        id: "remote-history",
        module: "beads",
        class: "not-checked",
        producer: "diagnostics invocation",
        scope: "confirmed session",
        observedAt,
        observation: historyValue,
        meaning: `Comparison was not attempted. ${historyReason} Source-Git freshness was not checked.`,
      },
    ],
    requestedSummary: historyRequested ? `Remote history: ${historyValue}. ${historyReason}` : undefined,
  };
}

/**
 * Assess cached context without confusing load readiness with CLI guard readiness.
 *
 * @param state - Cached load state, which may include a reason.
 * @param cachedVersion - Version that produced the cached context, if known.
 * @param guard - Current workspace and CLI observation, if available.
 * @param observedAt - Timestamp for the version finding.
 */
function assessContext(
  state: DiagnosticsSnapshot["context"],
  cachedVersion: string | undefined,
  guard: DiagnosticsSnapshot["guard"],
  observedAt: string,
): { row: Row; finding?: Finding; action?: string } {
  const currentVersion = guard?.version;
  const differs = !!cachedVersion && !!currentVersion && cachedVersion !== currentVersion;
  let finding: Finding | undefined;
  // Only the detailed finding requires a ready guard; the ready Context row can use any observed CLI version.
  if (guard?.kind === "ready" && differs) {
    finding = {
      id: "context-version-differs",
      module: "plugin",
      class: "review-needed",
      producer: "context cache",
      scope: "confirmed session",
      observedAt,
      observation: `Context loaded with preceding CLI ${cachedVersion}; current observation ${currentVersion}`,
      meaning: "These observations are not atomic; age alone does not prove staleness.",
      action:
        "Use the next session or configured idle refresh; normal full prime can access the store. Verify the observed context version in diagnostics afterward.",
    };
  }
  const context = state ?? "";
  switch (context) {
    case "ready":
      if (differs) {
        return {
          row: ["Context", 1, `Loaded under bd ${cachedVersion}`],
          finding,
          action: "Refresh context in the next session or configured idle refresh. Check: diagnostics Context row.",
        };
      }
      return { row: ["Context", 0, "Loaded"], finding };
    case "failed":
      return { row: ["Context", 2, "Failed"], finding };
    case "loading":
      return { row: ["Context", null, "Loading"], finding };
    case "empty":
      return { row: ["Context", null, "Empty"], finding };
  }
  // Non-exact states carry a reason. Match failure before progress or absence.
  if (context.startsWith("withheld")) return { row: ["Context", 2, "Withheld"], finding };
  if (context.includes("lookup failed")) return { row: ["Context", 2, "Session lookup failed"], finding };
  if (context.includes("progress")) return { row: ["Context", null, "Loading"], finding };
  if (context.startsWith("unobserved:")) return { row: ["Context", null, "Not yet loaded"], finding };
  return { row: ["Context", null, "not observed"], finding };
}

/**
 * Compare recorded and running versions as advisory evidence, not as proof of schema or migration state.
 *
 * @param witness - Recorded-version observation; absence differs from an observed missing file.
 * @param observedAt - Timestamp for the version finding.
 */
function assessWitness(
  witness: BeadsHealthObservation["witness"] | undefined,
  observedAt: string,
): { row: Row; finding?: Finding; action?: string } {
  const check = "Recorded bd version";
  if (!witness) return { row: [check, null, "not observed"] };

  const describe = (id: string, classification: FindingClass, observation: string, meaning: string): Finding => ({
    id,
    module: "beads",
    class: classification,
    producer: ".local_version",
    scope: "confirmed session",
    observedAt,
    observation,
    meaning,
  });
  switch (witness.state) {
    case "differ":
      return {
        row: [check, null, `${witness.recorded} ≠ CLI ${witness.running}`],
        action:
          "Review the [Beads upgrade guide](https://github.com/gastownhall/beads/blob/7ef2fd05eb0cd3bdbde051f93cfc14ccf270cdde/docs/getting-started/upgrading.md) for the recorded version difference.",
        finding: describe(
          "witness-differs",
          "note",
          `Recorded ${witness.recorded} differs from running ${witness.running}`,
          "This is not evidence of schema, reconciliation, hook freshness or maintenance completion.",
        ),
      };
    case "match":
      return {
        row: [check, null, `${witness.recorded} = CLI`],
        finding: describe(
          "witness-matches",
          "note",
          `Recorded ${witness.recorded} matches running ${witness.running}`,
          "A match does not establish schema or maintenance completion.",
        ),
      };
    default:
      return {
        row: [check, null, witness.state === "missing" ? "none" : (witness.state ?? "not observed")],
        finding: describe(
          "witness-unknown",
          "unknown",
          `Witness ${witness.state ?? "unknown"}`,
          "This is not a new-store or maintenance diagnosis.",
        ),
      };
  }
}

/**
 * Roll up assessed rows only; an unassessed section must not appear healthy.
 * @param rows Report rows whose severity contributes to the heading.
 * @returns The highest assessed severity, or `null` if none was assessed.
 */
function worstStatus(rows: Row[]): Row[1] {
  let worst: Row[1] = null;
  for (const [, status] of rows) {
    if (status !== null && (worst === null || status > worst)) worst = status;
  }
  return worst;
}

/**
 * Assess command registration and membership together so incomplete evidence cannot suggest an override remedy.
 *
 * @param commands - Captured registry evidence; membership completeness can differ from description completeness.
 */
function assessCommands(commands: DiagnosticsSnapshot["commands"]): { row: Row; action?: string } {
  if (commands?.registration === "failed") return { row: ["Commands", 2, "registration failed"] };
  if (commands?.lookup !== "available") return { row: ["Commands", null, "not observed"] };

  const overrides = commands.mismatches?.length ?? 0;
  // Fall back to overall truncation only when membership completeness was not observed.
  if (commands.membershipTruncated || (commands.membershipTruncated !== false && commands.truncated)) {
    return { row: ["Commands", null, `list incomplete${overrides ? ` · ${overrides} changed` : ""}`] };
  }

  const missing = commands.missing === false ? undefined : commands.missing?.length;
  if (missing === undefined) return { row: ["Commands", null, "membership not observed"] };

  const count = commands.expectedCount;
  if (!missing && !overrides) {
    const value = count === undefined ? "expected names present" : `${count}/${count} present`;
    return { row: ["Commands", 0, value] };
  }

  const value = [
    count === undefined ? (missing ? "" : "expected names present") : `${count - missing}/${count}`,
    missing ? `${missing} missing` : "",
    overrides ? `${overrides} changed` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { row: ["Commands", 1, value], action: "Review command customization and rerun diagnostics." };
}

/**
 * Assess the skill registry without treating shared-file presence as evidence of registration or use.
 *
 * @param skill - Captured registry observation, which may contain partial evidence even on failure.
 * @param sharedSkill - Independent observation of the shared skill file.
 * @param observedAt - Timestamp for registry findings.
 */
function assessSkill(
  skill: DiagnosticsSnapshot["skill"],
  sharedSkill: string | undefined,
  observedAt: string,
): { row: Row; findings: Finding[] } {
  const shared = sharedSkill === "missing" ? "absent" : (sharedSkill ?? "not observed");
  const membership = skill?.membership;
  const collision = skill?.collision?.startsWith("skill-collision") ? skill.collision : undefined;
  const findings: Finding[] = [];
  if (membership?.beads)
    findings.push({
      id: "shared-skill-effective",
      module: "plugin",
      class: "note",
      producer: "effective skill registry",
      scope: "confirmed session",
      observedAt,
      observation: "A Beads skill is registered alongside oc-beads",
      meaning: "Registration does not establish use or freshness.",
    });
  if (collision)
    findings.push({
      id: "skill-collision",
      module: "plugin",
      class: "review-needed",
      producer: "skill rebuild",
      scope: "confirmed session",
      observedAt,
      observation: collision,
      meaning: "Native customization precedence is preserved.",
    });

  if (skill?.failure) return { row: ["Skill", 2, "unavailable"], findings };
  if (collision) return { row: ["Skill", 1, `oc-beads overridden · shared: ${shared}`], findings };
  if (!membership) return { row: ["Skill", null, `registry not observed · shared: ${shared}`], findings };

  const active = membership.ocBeads;
  return {
    row: [
      "Skill",
      active ? (shared === "unreadable" ? null : 0) : 1,
      `oc-beads ${active ? "active" : "absent"} · shared: ${shared}`,
    ],
    findings,
  };
}

type ManagedGuidanceAssessment = {
  row: Row;
  action?: string;
  incompleteRoot?: Finding;
  duplicateRoot?: Finding;
  duplicateRequest?: Finding;
};

/**
 * Assess root-file and last-request managed guidance across their separate scopes.
 *
 * @param root - Bounded AGENTS.md observation, if collected.
 * @param request - Captured last-request counts, if observed.
 * @param fileScope - Scope of the root-file observation.
 * @param observedAt - Report timestamp for root-file findings.
 */
function assessManagedGuidance(
  root: PluginHealthObservation["managedInstructions"] | undefined,
  request: DiagnosticsSnapshot["requestInstructions"],
  fileScope: string,
  observedAt: string,
): ManagedGuidanceAssessment {
  const check = "AGENTS Configured";
  const duplicateFull = (root?.full ?? 0) > 1;
  let row: Row;
  // Counts can support a duplicate finding even when the row's file state takes precedence.
  if (root?.state !== "available")
    row = [check, null, root?.state === "missing" ? "no AGENTS.md" : (root?.state ?? "not observed")];
  else if (duplicateFull) row = [check, 1, "duplicate bd blocks"];
  else if ((root.full ?? 0) + (root.minimal ?? 0) + (root.codex ?? 0) > 0) row = [check, 0, "bd block"];
  else row = [check, null, "no bd block"];

  const assessment: ManagedGuidanceAssessment = { row };
  const customizationAdvice =
    "Review local customization before removing redundant guidance, which edits instructions; verify the resulting project and request counts.";
  if (root?.state === "unreadable" || root?.state === "truncated") {
    assessment.incompleteRoot = {
      id: "root-guidance-incomplete",
      module: "plugin",
      class: "failed",
      producer: "root AGENTS.md",
      scope: fileScope,
      observedAt,
      observation: `Root instruction file ${root.state}`,
      meaning:
        "The bounded 64 KiB root-file observation is incomplete; last-request instruction counts have a separate scope and do not establish root-file contents.",
    };
  }
  if (duplicateFull) {
    assessment.action =
      "Review duplicate full instruction blocks before editing local guidance. Check: root-file counts in diagnostics details.";
    assessment.duplicateRoot = {
      id: "duplicate-full",
      module: "plugin",
      class: "review-needed",
      producer: "root AGENTS.md",
      scope: fileScope,
      observedAt,
      observation: "Multiple full managed blocks are present",
      meaning: "Retained text may be customization or additional guidance, not proof of conflict.",
      action: customizationAdvice,
    };
  }
  if (request && request !== "unobserved" && (request.full ?? 0) > 1) {
    assessment.duplicateRequest = {
      id: "request-full-duplicates",
      module: "plugin",
      class: "review-needed",
      producer: "last request instructions",
      scope: "last observed request",
      observedAt: typeof request.at === "number" ? new Date(request.at).toISOString() : "unavailable",
      observation: "Multiple full managed blocks were observed",
      meaning: "Retained blocks can contain useful customization or additional guidance.",
      action: customizationAdvice,
    };
  }
  return assessment;
}

/**
 * Interpret captured evidence without I/O or Markdown; preserve the order of rows, findings, and actions.
 *
 * @param snapshot - Captured observations, including absent or partial evidence.
 * @param time - ISO timestamp shared by findings unless their evidence carries its own time.
 */
function interpretHealthReport(snapshot: DiagnosticsSnapshot, time: string) {
  const findings: Finding[] = [];
  const add = (
    id: string,
    module: Finding["module"],
    classification: FindingClass,
    producer: string,
    observation: string,
    meaning: string,
    action?: string,
    scope = "confirmed session",
  ) =>
    findings.push({
      id,
      module,
      class: classification,
      producer,
      scope,
      observedAt: time,
      observation,
      meaning,
      ...(action ? { action } : {}),
    });
  const { guard, skill, plugin: identity, commands } = snapshot;
  const guardAssessment = assessGuard(guard, time);
  if (guardAssessment.finding) findings.push(guardAssessment.finding);
  const hooks = assessHooks(snapshot.hooks, time);
  findings.push(...hooks.findings);
  const local = snapshot.local === "withheld" ? undefined : snapshot.local;
  const fileScope = `root-file observation: ${local?.scope ?? "confirmed session directory"}`;
  const guidance = assessManagedGuidance(local?.managedInstructions, snapshot.requestInstructions, fileScope, time);
  if (guidance.incompleteRoot) findings.push(guidance.incompleteRoot);
  if (local?.sharedSkill === "missing") {
    add(
      "shared-skill-missing",
      "plugin",
      "note",
      "shared Beads skill",
      "Shared Beads skill file missing",
      "This is informational for other harnesses and not a plugin failure; registry presence and use are separate observations.",
      undefined,
      fileScope,
    );
  } else if (local?.sharedSkill === "unreadable") {
    add(
      "shared-skill-unreadable",
      "plugin",
      "failed",
      "shared Beads skill",
      "Shared Beads skill file unreadable",
      "Readability is unavailable, not proof of absence or plugin failure; registry presence and use are separate observations.",
      undefined,
      fileScope,
    );
  }
  const witness = assessWitness(local?.witness, time);
  // Preserve the captured report's evidence order: mismatch precedes duplicate guidance; other witness findings follow it.
  if (witness.finding?.id === "witness-differs") findings.push(witness.finding);
  if (guidance.duplicateRoot) findings.push(guidance.duplicateRoot);
  if (witness.finding && witness.finding.id !== "witness-differs") findings.push(witness.finding);
  if (guidance.duplicateRequest) findings.push(guidance.duplicateRequest);
  const skillAssessment = assessSkill(skill, local?.sharedSkill, time);
  findings.push(...skillAssessment.findings);
  const remote = assessRemote(snapshot.syncTarget, guard?.kind, snapshot.historyRequested === true, time);
  findings.push(...remote.findings);
  const context = assessContext(snapshot.context, snapshot.contextObservation?.version, guard, time);
  if (context.finding) findings.push(context.finding);
  const pluginRows: Row[] = [];
  const beadsRows: Row[] = [];
  const actions: string[] = [];
  const comments: string[] = [];
  const host = snapshot.host !== "unknown" ? snapshot.host : undefined;
  const hostSupported = host !== undefined && isSupportedOpenCodeVersion(host);
  pluginRows.push([
    "Host",
    host === undefined ? null : hostSupported ? 0 : 2,
    host
      ? `OpenCode ${host}${hostSupported ? "" : ` unsupported (requires ${SUPPORTED_OPENCODE_RANGE})`}`
      : "not observed",
  ]);
  const commandAssessment = assessCommands(commands);
  pluginRows.push(commandAssessment.row);
  if (commandAssessment.action) actions.push(commandAssessment.action);
  pluginRows.push(skillAssessment.row);
  const typed = snapshot.typedRegistration ?? "";
  if (typed.startsWith("registered")) pluginRows.push(["Typed tools", 0, "Registered"]);
  else if (snapshot.typedContinuity?.startsWith("enabled"))
    pluginRows.push(["Typed tools", 2, "Requested, not registered"]);
  else pluginRows.push(["Typed tools", null, typed.startsWith("disabled") ? "Not requested" : "not observed"]);
  pluginRows.push(context.row);
  if (context.action) actions.push(context.action);
  pluginRows.push(guidance.row);
  if (guidance.action) actions.push(guidance.action);
  const gap = snapshot.persistence !== "uncertain: no final-write guarantee" ? snapshot.persistence : undefined;
  if (gap) pluginRows.push(["Write outcomes", 1, gap.length > 180 ? `${gap.slice(0, 177)}...` : gap]);
  const reminder = snapshot.readReminder;
  if (reminder)
    pluginRows.push(["Read outcomes", 1, reminder.length > 180 ? `${reminder.slice(0, 177)}...` : reminder]);
  beadsRows.push(guardAssessment.cliRow, guardAssessment.workspaceRow);
  if (guardAssessment.summary) comments.push(guardAssessment.summary);
  if (guardAssessment.action) {
    if (guard?.kind === "unavailable") actions.unshift(guardAssessment.action);
    else actions.push(guardAssessment.action);
  }
  beadsRows.push(witness.row);
  if (witness.action) actions.push(witness.action);
  beadsRows.push(hooks.row);
  if (hooks.action) {
    comments.push("Git hooks need attention.");
    actions.push(hooks.action);
  }
  beadsRows.push(remote.row);
  return {
    findings,
    pluginRows,
    beadsRows,
    actions,
    summary: comments[0],
    requestedHistorySummary: remote.requestedSummary,
    identity,
    repoRoot: guard?.workspace?.repoRoot,
    overallStatus: worstStatus([...pluginRows, ...beadsRows]),
    pluginStatus: worstStatus(pluginRows),
    beadsStatus: worstStatus(beadsRows),
  };
}

const REPORT_STATUS = {
  0: { marker: "✅", label: "Healthy" },
  1: { marker: "⚠️", label: "Mismatch" },
  2: { marker: "❌", label: "Unhealthy" },
} as const;

function formatHeadingStatus(status: Row[1]): string {
  if (status === null) return "— No checks assessed";
  const { marker, label } = REPORT_STATUS[status];
  return `${marker} ${label}`;
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ");
}

function formatInlineCode(value: string): string {
  const escaped = escapeTableCell(value).replace(/`/g, "\\`");
  return `\`${escaped}\``;
}

function renderCheckTable(rows: Row[]): string {
  const lines = ["| Check | Status | Value |", "|---|---|---|"];
  for (const [check, status, value] of rows) {
    const marker = status === null ? "—" : REPORT_STATUS[status].marker;
    lines.push(`| ${check} | ${marker} | ${escapeTableCell(value)} |`);
  }
  return lines.join("\n");
}

/**
 * Render captured observations without collecting new evidence or guaranteeing verbatim model relay.
 *
 * @param snapshot - Captured observations that drive the report and are included in the details view.
 * @param capturedAt - Capture time in milliseconds since the Unix epoch.
 * @param details - Whether to include the underlying observations and findings.
 */
export function renderHealthReport(snapshot: DiagnosticsSnapshot, capturedAt: number, details = false): string {
  const time = new Date(capturedAt).toISOString();
  const {
    findings,
    pluginRows,
    beadsRows,
    actions,
    summary,
    requestedHistorySummary,
    identity,
    repoRoot,
    overallStatus,
    pluginStatus,
    beadsStatus,
  } = interpretHealthReport(snapshot, time);
  const output = [
    `## Beads diagnostics — ${formatHeadingStatus(overallStatus)}`,
    "",
    `DATE: ${formatInlineCode(time)}`,
    "",
    `VERSION: ${escapeTableCell(identity?.name ?? "plugin not observed")} ${formatInlineCode(identity?.version ?? "version not observed")}`,
    "",
    `PATH: ${formatInlineCode(repoRoot ?? "not observed")}`,
    ...(summary ? ["", summary] : []),
    ...(!details && requestedHistorySummary ? ["", requestedHistorySummary] : []),
    "",
    `**Plugin** ${formatHeadingStatus(pluginStatus)}`,
    "",
    renderCheckTable(pluginRows),
    "",
    `**Beads** ${formatHeadingStatus(beadsStatus)}`,
    "",
    renderCheckTable(beadsRows),
    ...(actions.length ? ["", "**Actions**", "", ...actions.map((action) => `- ${action}`)] : []),
  ];
  if (details)
    output.push(
      "",
      "**Evidence**",
      "SQL health, historical maintenance completion and complete memory delivery remain unmeasured. Model relay is not guaranteed verbatim.",
      `Details: ${JSON.stringify({ ...snapshot, capturedAt: time, findings })}`,
    );
  return output.join("\n");
}

/** Self-contained reference: help bypasses the diagnostic callback, not the later prompt lifecycle. */
export const DIAGNOSTICS_HELP = `## Beads diagnostics help

Use /oc-beads:diagnostics for current observations, /oc-beads:diagnostics details for bounded evidence, or /oc-beads:diagnostics help for this reference.
Use /oc-beads:diagnostics remote or /oc-beads:diagnostics details remote to request a history comparison, with bounded evidence in details remote. No history probe is qualified, so both views use the same local collection. Selectors are exact after trimming and case folding. Other free text selects normal output. Each view is captured once and replayed unchanged.

✅ Healthy: an assessed check matches. ⚠️ Mismatch: an observed setup difference. ❌ Unhealthy: known incompatibility or integration failure. —: unobserved or unassessed. Neutral rows stay visible and do not affect severity or add heading counts. The worst assessed check sets each heading.

| Check | Source, values and useful response |
|---|---|
| Host | Observed OpenCode version; OpenCode ${SUPPORTED_OPENCODE_RANGE} is supported, unsupported is unhealthy, unknown is neutral. Check the operator's OpenCode version; upgrades are operator-owned. |
| Commands | Effective command registry vs package definitions: present/expected when membership is complete, missing or changed is mismatch, registration failed is unhealthy, list incomplete or lookup unavailable is neutral. Review overrides, then rerun diagnostics. Matching descriptions do not prove ownership; clipping at our 512-character evidence cap is details-only. |
| Skill | Packaged oc-beads and effective skill registry plus scoped shared Beads skill readability: active, absent, overridden or unavailable. Packaged load failure is unhealthy, absent/overridden is mismatch; missing shared skill alone is informational. Review configured skill overrides, then rerun diagnostics. |
| Typed tools | Registration state: Registered, Requested, not registered (unhealthy), Not requested (neutral) or not observed. Registration does not grant operation permissions. Check diagnostics details and actual tool discovery. |
| Context | Cached load state/version: Loaded, Loaded under a differing bd version (mismatch), Not yet loaded, Loading, Empty, Withheld, Failed or Session lookup failed. Withheld/failure is unhealthy; missing evidence is neutral. For version differences use the next session or configured idle refresh, then check Context; normal full prime may open a store. |
| AGENTS Configured | Bounded root AGENTS.md (or confirmed session directory) recognized full/minimal/Codex bd markers: bd block, duplicate bd blocks (repeated full blocks, mismatch), no bd block, no AGENTS.md, unreadable or truncated (neutral). Markers do not establish complete guidance or runtime harness availability. Review customization before edits; check root and last-request scope/counts/times in details. |
| Write outcomes | Existing unresolved write evidence only (mismatch). Inspect actual operation/readback before any retry; this row is absent without a recorded gap. |
| Read outcomes | Failed or incomplete typed read awaiting a request reminder (mismatch). Inspect current state before relying on the outcome. |
| bd CLI | Native version observation: supported version, below minimum ${MINIMUM_BD_VERSION}, version not confirmed, or not observed. An unconfirmed or below-minimum version is unhealthy. For an unconfirmed version, run bd version first. For a below-minimum version, back up with the current CLI before replacing it. Upgrade and any migration consent are operator decisions. |
| Workspace | Config-only native context: Located, Not initialized, Probe failed, Withheld or not observed. Located identifies a directory, not database integrity. Review location/context evidence; onboarding is human-directed, never automatic repair. |
| Recorded bd version | Neutral observation of bounded .local_version under resolved beads_dir: equals CLI, differs from CLI, none, unreadable, unsupported, truncated or unavailable. A difference points to native upgrade guidance. Neither equality nor difference establishes schema state or completed maintenance. |
| Git hooks | Native bd hooks list reports installation counts including shims. Missing/unreadable/unresolved optional hooks and empty/failed/withheld observations are neutral. Outdated and unrecognized installations are mismatches. Review hook identity, layout and customization before bd hooks install, which writes hooks and may change core.hooksPath. Verify with bd hooks list. This row covers installation only. |
| Sync target | Native bd context --json and strict-readonly bd remote listing. Resolved means native origin is registered. Local-only means the native list is empty in a confirmed embedded store. Missing, failed or ambiguous evidence leaves the target Unknown. Review the evidence in details. Reachability remains unmeasured. |

Remote history is omitted from the normal report. Details record it as Not applicable for Local-only, otherwise Not checked. Exact remote selectors explain why no comparison is made. Source-Git freshness remains unmeasured.

Below the title and before the summary, DATE is the exact capture timestamp, VERSION the executing package name/version, and PATH the observed native repository root (cwd_repo_root), each in a separate paragraph. Missing root is explicitly not observed; no root is inferred from beads_dir or session cwd. The Beads directory remains in details. Details retains raw command inventory/clipping, hook entries, root marker counts, last-request counts/times, context provenance and finding explanations.

Help skips diagnostic collection. A confirmed below-minimum CLI runs only bd version, with workspace, hook and remote collection withheld. Other collected views can use config-only context, qualified hook listing and bd --readonly dolt remote list --json --sandbox in supported workspaces, cached integration observations and bounded local files. Native listing may open the store, take locks and leave incidental files or timestamp changes. Strict readonly skips native auto-start and maintenance. Server mode may use its configured database connection. No selector contacts the sync remote or fetches history.
The later ordinary prompt lifecycle can still load full native prime and open or migrate a store under native rules. Loaded can coexist with a native skipped-memories notice and a schema refusal on issue operations. SQL/schema health, maintenance history, complete memory delivery and unique build identity remain unmeasured. Model relay of the saved Markdown is not guaranteed verbatim.

If Beads refuses a store pending migration, stop and hand off to the operator. Back up first with the older bd version that last worked with this store. [Beads upgrade notes](${BEADS_UPGRADE_NOTES})

Full reference: https://github.com/snarkipus/opencode-beads/blob/main/docs/diagnostics.md`;
