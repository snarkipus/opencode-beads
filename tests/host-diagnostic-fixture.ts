import { type DiagnosticsSnapshot } from "../src/diagnostics";

/** Fixed observed fields shared by the representative compact-presentation cases. */
export function presentationFixture() {
  return {
    plugin: { name: "@snarkipus/opencode-beads", version: "2.2.1" },
    host: "2.3.0",
    commands: {
      registration: "registered",
      lookup: "available",
      truncated: true,
      membershipTruncated: false,
      expectedCount: 30,
      effective: [],
      missing: [],
      mismatches: [],
    },
    skill: { effective: ["oc-beads"], membership: { ocBeads: true, beads: false }, collision: "none detected" },
    typedContinuity: "enabled: qualified beta registration",
    typedRegistration: "registered: beads namespace, code-mode-only",
    requestCapability: { agent: "build", capabilities: { execute: true } },
    context: "ready",
    contextObservation: { status: "ready", version: "1.3.4", loadedAt: 1000 },
    guard: { kind: "ready", version: "1.3.4", workspace: { path: "/fixture/.beads", repoRoot: "/fixture" } },
    local: {
      scope: "context cwd_repo_root",
      managedInstructions: { state: "available", full: 1, minimal: 0, codex: 1 },
      sharedSkill: "missing",
      witness: { state: "match", recorded: "1.3.4", running: "1.3.4" },
    },
    hooks: ["pre-commit", "post-merge", "pre-push", "post-checkout", "prepare-commit-msg"].map((name) => ({
      name,
      installed: true,
      shim: true,
      outdated: false,
      version: "1.3.4",
    })),
    syncTarget: { state: "resolved", name: "origin" },
    requestInstructions: { at: 1000, full: 1, minimal: 0, codex: 1, replaced: 1, retained: 1 },
    persistence: "uncertain: no final-write guarantee",
  } satisfies DiagnosticsSnapshot;
}
