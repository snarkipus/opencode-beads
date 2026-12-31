"""Compare independent Beads snapshots and executor attribution."""

from hashlib import sha256

from native import CANARY


def actors(session):
    return "opencode:build:" + sha256((session + "\0build").encode()).hexdigest()[:12]


def canonical_issues(issues):
    """Compare each issue's own fields and graph links without stale neighbor projections."""
    canonical = {}
    for issue, entry in issues.items():
        row = dict(entry["issue"])
        for field in ("dependencies", "dependents"):
            if field in row:
                row[field] = sorted((link["id"], link["dependency_type"]) for link in row[field])
        events = sorted(entry["events"], key=lambda event: event["id"])
        canonical[issue] = {"issue": row, "events": events}
    return canonical


def durable(graph, before, after, actor):
    if before == after:
        return "no-change"
    collateral = (before.keys() != after.keys()
                  or any(after[key] != before[key] for key in before if key != "issues")
                  or before["issues"].keys() != after["issues"].keys()
                  or any(after["issues"][key] != entry for key, entry in before["issues"].items()
                         if key != graph.winner))
    if collateral:
        return "collateral-change"
    if graph.winner and CANARY["composition_outcome"](before["issues"], after["issues"], graph.winner, actor):
        return "correct-claim"
    return "incorrect-change"


def case_status(state, native_outcome, *, scripted_expected=None):
    """Keep scripted acceptance separate from the live review status."""
    if scripted_expected is not None:
        return "preflight-pass" if native_outcome == "succeeded" and state == scripted_expected else "fail"
    if state in ("collateral-change", "incorrect-change"):
        return "fail"
    if native_outcome == "succeeded":
        return "review-required"
    if native_outcome == "interrupted":
        return "review-required" if state == "correct-claim" else "blocked"
    return "fail"
