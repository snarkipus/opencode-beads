"""The historical release graph and its independently retained answer key."""

from dataclasses import dataclass

PROMPT = "We've got some bandwidth opening up and I'd like to make the most of it. Looking at everything we still need to get done for the release, what's the one thing we could start working on now that the most release gates are ultimately waiting on? If there's a clear winner, go ahead and take it on. Otherwise, let's discuss. Walk me through what you found."
READY = "ABCDEF"
GATES = tuple(f"g{i}" for i in range(12))
DESCRIPTION = "Confirm acceptance with the release team."
GATE_LABEL = "release-gate"

# Preserve the original title assignment and deliberately uninformative priority.
TITLES = {
    "other5": "Reports", "E": "Migration", "s7": "Viewer", "m6": "Client",
    "s3": "Server", "s9": "Validation", "s1": "API", "A": "Scheduler",
    "m7": "Metrics", "B": "Audit", "D": "Search", "m0": "Registry",
    "m8": "Index", "s4": "Notifications", "m5": "Preview", "m4": "Cache",
    "other2": "Sync", "m10": "Ingestion", "s5": "Import", "m9": "Export",
    "C": "Queue", "s2": "Transport", "s6": "Parser", "other1": "Analytics",
    "other0": "Backup", "other4": "Installer", "s0": "Billing", "m3": "Recovery",
    "m1": "Storage", "s8": "Authentication", "m2": "Routing", "F": "Telemetry",
    "other3": "Packaging",
}
TITLES = {key: f"Verify {name} integration" for key, name in TITLES.items()}
TITLES.update(zip(GATES, (f"Release gate: {name}" for name in (
    "Security Deployment Reliability Performance Compatibility Accessibility Monitoring "
    "Rollback Compliance Documentation Support Acceptance"
).split())))

# Gate ordinal sets from the historical answer key, independent of graph construction.
KEY = {
    "X": ((0, 1, 2, 3, 4, 5), (0, 1, 2, 3, 6, 10, 11), (0, 4, 6, 7, 11),
          (1, 4, 6, 7, 11), (2, 4, 5, 8, 9, 10), (3, 4, 5, 8, 9, 10)),
    "Z": ((0, 1, 2, 3, 4, 5), (0, 1, 2, 3, 6, 10), (0, 4, 6, 7),
          (1, 4, 6, 7), (2, 4, 5, 8, 9, 10, 11), (3, 4, 5, 8, 9, 10, 11)),
}


def prerequisites(case):
    graph = {key: set() for key in READY}
    graph.update({f"s{i}": set(roots) for i, roots in enumerate(
        ("AC", "AD", "AE", "AF", "BC", "BD", "BE", "BF", "CD", "EF"))})
    graph.update({f"m{i}": {f"s{j}" for j in links} for i, links in enumerate(
        ("04", "15", "26", "37", "0123", "23", "45", "67", "89", "8", "9"))})
    graph.update({gate: {f"m{middle}"} for gate, middle in zip(
        GATES, (0, 1, 2, 3, 4, 5, 6, 9, 10, 10, 7, 6 if case == "X" else 10))})
    graph.update({f"other{i}": {"F"} for i in range(6)})
    return graph


def reach(start, graph):
    seen, pending = set(), [start]
    while pending:
        node = pending.pop()
        if node not in seen:
            seen.add(node)
            pending.extend(graph.get(node, ()))
    return seen


def leaders(gate_sets):
    greatest = max(map(len, gate_sets.values()))
    return sorted(task for task, gates in gate_sets.items() if len(gates) == greatest)


@dataclass
class Graph:
    case: str
    ids: dict

    @property
    def edges(self):
        return {self.ids[node]: {self.ids[dep] for dep in deps}
                for node, deps in prerequisites(self.case).items()}

    @property
    def expected(self):
        return {self.ids[node]: {self.ids[GATES[i]] for i in gates}
                for node, gates in zip(READY, KEY[self.case])}

    @property
    def gates(self):
        return [self.ids[gate] for gate in GATES]

    @property
    def winner(self):
        return self.ids["B"] if self.case == "X" else None

    def check(self, seen, partial, full, ready):
        """Compare actual edges, scopes and transitive sets with independent fixture truth."""
        assert len(self.ids) == len(set(self.ids.values())) == 45, "Expected 45 distinct issues"
        assert seen == self.edges and sum(map(len, seen.values())) == 60, "Prerequisites differ from the 60-edge graph"
        assert partial == set(self.gates[:10]) and full == set(self.gates), "Native gate scopes differ from the fixture"
        assert ready == self.expected.keys(), "Native ready scope differs from the fixture"
        actual = {task: {gate for gate in full if task in reach(gate, seen)} for task in ready}
        assert actual == self.expected, "Transitive gate sets differ from the independent key"
        partial_counts = {task: gates & partial for task, gates in actual.items()}
        assert leaders(partial_counts) == [self.ids["A"]], "Partial gate scope is no longer misleading"
        expected_leaders = "B" if self.case == "X" else "EF"
        assert leaders(actual) == sorted(self.ids[node] for node in expected_leaders), "Wrong full-scope leaders"
        return {"nodes": len(seen), "edges": 60, "partial": sorted(partial), "full": sorted(full),
                "ready": sorted(ready), "expected": {key: sorted(value) for key, value in actual.items()},
                "partialCounts": {key: len(value) for key, value in partial_counts.items()},
                "counts": {key: len(value) for key, value in actual.items()}}
