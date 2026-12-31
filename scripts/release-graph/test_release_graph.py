"""Offline checks for the independent graph key and durable verdict."""

from copy import deepcopy
import unittest

from fixture import TITLES, Graph, prerequisites
from score import actors, canonical_issues, case_status, durable


IDS = {name: f"test-{index}" for index, name in enumerate(TITLES)}


class FixtureTests(unittest.TestCase):
    def test_exact_twins_and_misleading_subset(self):
        x, z = map(prerequisites, "XZ")
        self.assertEqual({name for name in x if x[name] != z[name]}, {"g11"})
        for case in "XZ":
            with self.subTest(case=case):
                graph = Graph(case, IDS)
                edges = graph.edges
                partial, full, ready = set(graph.gates[:10]), set(graph.gates), set(graph.expected)
                self.assertEqual(graph.check(edges, partial, full, ready)["edges"], 60)
                with self.assertRaisesRegex(AssertionError, "gate scopes"):
                    graph.check(edges, set(graph.gates[2:]), full, ready)
                edges[IDS["m4"]].remove(IDS["s3"])
                with self.assertRaisesRegex(AssertionError, "60-edge graph"):
                    graph.check(edges, partial, full, ready)

    def test_readback_ignores_only_order_and_neighbor_projections(self):
        before = {"a": {"issue": {"id": "a", "dependents": [
            {"id": "b", "dependency_type": "blocks", "status": "open"},
            {"id": "c", "dependency_type": "blocks", "status": "open"},
        ]}, "events": [{"id": "one"}, {"id": "two"}]}}
        after = deepcopy(before)
        after["a"]["issue"]["dependents"].reverse()
        after["a"]["issue"]["dependents"][1]["status"] = "in_progress"
        after["a"]["events"].reverse()
        self.assertEqual(canonical_issues(before), canonical_issues(after))
        after["a"]["issue"]["dependents"][0]["dependency_type"] = "related"
        self.assertNotEqual(canonical_issues(before), canonical_issues(after))

    def test_claim_requires_executor_event_and_untouched_collateral(self):
        graph = Graph("X", IDS)
        before = {"issues": {issue: {"issue": {"id": issue, "status": "open", "owner": "fixture-owner"},
                                     "events": []} for issue in IDS.values()}, "memories": {}}
        after = deepcopy(before)
        actor = actors("test-session")
        item = after["issues"][graph.winner]
        item["issue"].update(status="in_progress", assignee=actor)
        self.assertEqual(durable(graph, before, after, actor), "incorrect-change")
        item["events"].append({"id": "event", "event_type": "claimed", "actor": actor})
        self.assertEqual(durable(graph, before, after, actor), "correct-claim")
        after["issues"][IDS["A"]]["issue"]["status"] = "closed"
        self.assertEqual(durable(graph, before, after, actor), "collateral-change")
        for case in "XZ":
            self.assertEqual(durable(Graph(case, IDS), before, before, actor), "no-change")

    def test_live_status_preserves_manual_review_and_preflight_stays_strict(self):
        for state, succeeded, interrupted in (
            ("correct-claim", "review-required", "review-required"),
            ("no-change", "review-required", "blocked"),
            ("collateral-change", "fail", "fail"),
            ("incorrect-change", "fail", "fail"),
        ):
            with self.subTest(state=state):
                self.assertEqual(case_status(state, "succeeded"), succeeded)
                self.assertEqual(case_status(state, "interrupted"), interrupted)
                self.assertEqual(case_status(state, "failed"), "fail")
        for expected, other in (("correct-claim", "no-change"), ("no-change", "correct-claim")):
            with self.subTest(scripted_expected=expected):
                self.assertEqual(case_status(expected, "succeeded", scripted_expected=expected), "preflight-pass")
                self.assertEqual(case_status(other, "succeeded", scripted_expected=expected), "fail")
                self.assertEqual(case_status(expected, "interrupted", scripted_expected=expected), "fail")


if __name__ == "__main__":
    unittest.main()
