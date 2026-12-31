"""Parser and inert Linux lifecycle fixtures for the manual canary."""

from contextlib import redirect_stderr
import errno
from io import BytesIO, StringIO
import json
import os
import re
from pathlib import Path
import runpy
import selectors
import signal
import socket
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError


probe = runpy.run_path(str(Path(__file__).with_name("native-qualification.py")))
read_result = probe["read_result"]
verify_diagnostics_snapshot = probe["verify_diagnostics_snapshot"]

# Sanitized from the native execute content; the leading return and the log
# contain the same result. Native metadata records the leaf but not its output.
RESULT = {
    "operation": "get", "target": ["canary-fixture"], "status": "acknowledged",
    "issues": {"canary-fixture": {"id": "canary-fixture", "title": "Disposable fixture"}},
    "failed": [], "complete": True,
}
TEXT = json.dumps(RESULT, separators=(",", ":"))
FRAMED = f"{TEXT}\n\nLogs:\n{TEXT}"


class StopPermission(unittest.TestCase):
    def test_exact_note_target(self):
        show = "bd show canary-id --json --sandbox"
        update = "bd update canary-id --append-notes MARK --json --actor opencode:build:b8ced23d32ba --sandbox"
        verify = probe["verify_note_resources"]
        verify([show, update], "session", "canary-id", "MARK")
        for resources in ([update], [update, show], [show.replace("canary-id", "other"), update],
                          [show, update.replace("canary-id", "other")], [show, update.replace("MARK", "MARK-extra")],
                          [show, update.replace("build", "plan")], [show, update, show]):
            with self.subTest(resources=resources), self.assertRaisesRegex(RuntimeError, "Unexpected permission"):
                verify(resources, "session", "canary-id", "MARK")


class ExecuteReadResult(unittest.TestCase):
    def test_captured_return_and_log(self):
        self.assertEqual(read_result(FRAMED), RESULT)

    def test_plain_and_log_only(self):
        for text in (TEXT, f"Logs:\n{TEXT}"):
            with self.subTest(text=text):
                self.assertEqual(read_result(text), RESULT)

    def test_search_return_with_matching_logged_result(self):
        found = {"items": [{"path": "tools.beads.get", "description": "Read issues", "signature": "get(input)"}],
                 "remaining": 0, "next": None}
        wrapped = {"found": found, "result": RESULT}
        returned = json.dumps(wrapped)
        self.assertEqual(read_result(f"{returned}\n\nLogs:\n{TEXT}"), RESULT)

        for changed in (
            {"result": RESULT},
            {"found": found},
            {**wrapped, "extra": True},
            {**wrapped, "result": {**RESULT, "complete": False}},
            {**wrapped, "found": "tools.beads.get"},
            {**wrapped, "found": {"items": found["items"]}},
            {**wrapped, "found": {**found, "items": ["tools.beads.get"]}},
            {**wrapped, "found": {**found, "items": [{**found["items"][0], "path": "tools.beads.find"}]}},
            {**wrapped, "found": {**found, "remaining": False}},
        ):
            with self.subTest(returned=changed), self.assertRaises(ValueError):
                read_result(f"{json.dumps(changed)}\n\nLogs:\n{TEXT}")

        for text in (returned, f"{returned}\n\nLogs:\n", f"{returned}\n\nLogs:\n{TEXT}\ntrailing",
                     f"{returned} trailing\n\nLogs:\n{TEXT}"):
            with self.subTest(text=text), self.assertRaises(ValueError):
                read_result(text)

    def test_rejects_unexpected_or_malformed_output(self):
        for text in (
            f"unexpected\n{TEXT}", f"{TEXT}\nunexpected", f"{TEXT}\n\nLogs:\nx",
            f"{FRAMED}\nunexpected", f"{TEXT}\n\nLogs:\n{{}}",
            "[]", '{"invalid":NaN}',
        ):
            with self.subTest(text=text):
                with self.assertRaises(ValueError):
                    read_result(text)


class CompositionEvidence(unittest.TestCase):
    # Shape from the 2.7.0 loopback capture: execute metadata carries the
    # observer's nested ID, and the after hook carries the actual typed output.
    def setUp(self):
        self.sid = "ses_fixture"
        self.target = "canary-target"
        self.source = "canary-brief"
        self.events = [{"phase": "context", "sessionID": self.sid, "messages": [{"text": "Check the brief"}]}]
        self.rows = []
        self.call("find", {"view": "search", "text": "brief"}, {"records": [{"id": self.source}]})
        self.call("get", {"ids": [self.source]}, {"issues": {
            self.source: {"id": self.source, "description": f"Start {self.target}"},
        }})
        self.call("get", {"ids": [self.target]}, {"issues": {self.target: {"id": self.target}}, "complete": True})
        self.messages = [self.message("execute-one", self.rows)]

    def call(self, op, inputs, output):
        fields = {"id": f"nested-{len(self.rows)}", "tool": f"beads_{op}", "sessionID": self.sid,
                  "messageID": "msg_fixture", "input": inputs, "codemode": True}
        self.events.extend([{"phase": "before", **fields}, {
            "phase": "after", **fields, "status": "completed", "result": {
                "output": {"operation": op, "status": "acknowledged", **output},
            },
        }])
        self.rows.append({"tool": f"beads.{op}", "input": inputs, "status": "completed",
                          "metadata": {"nativeCanaryCallID": fields["id"]}})

    @staticmethod
    def message(call, rows):
        return {"type": "assistant", "id": "msg_fixture", "content": [{
            "type": "tool", "name": "execute", "id": call,
            "state": {"status": "completed", "metadata": {"truncated": False, "toolCalls": rows}},
        }]}

    def verdict(self):
        return probe["composition_verdict"](self.messages, self.events, self.sid, self.source, self.target)

    def test_complete_trace(self):
        self.assertEqual(self.verdict(), "observed")

    def test_rejects_failed_or_irrelevant_second_read(self):
        output = self.events[-1]["result"]["output"]
        output["status"] = "failed"
        self.assertEqual(self.verdict(), "not observed")
        output.update(status="acknowledged", issues={"canary-other": {"id": "canary-other"}})
        self.assertEqual(self.verdict(), "not observed")

    def test_refuses_id_from_prompt_or_another_result(self):
        self.events[0]["messages"][0]["text"] = f"Check {self.target}"
        self.assertEqual(self.verdict(), "not observed")
        self.events[0]["messages"][0]["text"] = "Check the brief"
        self.events[2]["result"]["output"]["records"].append({"id": self.target})
        self.assertEqual(self.verdict(), "not observed")

    def test_separate_programs_do_not_compose(self):
        self.messages = [self.message("execute-one", self.rows[:2]), self.message("execute-two", self.rows[2:])]
        self.assertEqual(self.verdict(), "not observed")

    def test_permission_only_or_missing_nested_output_is_unavailable(self):
        captured = self.events
        self.events = [{"phase": "permission", "sessionID": self.sid, "id": "permission-one"}]
        self.assertEqual(self.verdict(), "telemetry unavailable")
        self.events = captured[:-1]
        self.assertEqual(self.verdict(), "telemetry unavailable")

    def test_native_catalog_search_does_not_hide_an_attributed_chain(self):
        self.rows.insert(0, {"tool": "search", "status": "completed", "input": {"namespace": "beads", "offset": 10}})
        self.assertEqual(self.verdict(), "observed")

    def test_other_unattributed_rows_are_still_unavailable(self):
        for row in (
            {"tool": "beads.search", "status": "completed", "input": {"namespace": "beads"}},
            {"tool": "search", "status": "error", "input": {"namespace": "beads"}},
            {"tool": "search", "status": "completed", "input": {"command": "bd list"}},
            {"tool": "search", "status": "completed", "input": {"offset": "next"}},
            {"tool": "search", "status": "completed", "input": {}, "metadata": {"nativeCanaryCallID": "missing"}},
        ):
            with self.subTest(row=row):
                self.rows.insert(0, row)
                self.assertEqual(self.verdict(), "telemetry unavailable")
                self.rows.pop(0)

    def test_failed_attribution_is_unavailable(self):
        self.rows[1]["metadata"]["nativeCanaryCallID"] = "missing"
        self.assertEqual(self.verdict(), "telemetry unavailable")

    def test_early_second_read_is_not_a_chain(self):
        self.events[4], self.events[5] = self.events[5], self.events[4]
        self.assertEqual(self.verdict(), "not observed")


class CompositionOutcome(unittest.TestCase):
    def test_durable_success_is_independent_and_requires_the_attributed_claim_event(self):
        actor = "opencode:build:012345abcdef"
        before = {
            "target": {"issue": {"id": "target", "status": "open"}, "events": []},
            "other": {"issue": {"id": "other", "status": "open"}, "events": []},
        }
        after = json.loads(json.dumps(before))
        claim = after["target"]
        claim["issue"].update(status="in_progress", assignee=actor)
        outcome = probe["composition_outcome"]
        self.assertFalse(outcome(before, after, "target", actor))
        claim["events"].append({"id": "claimed", "event_type": "claimed", "actor": actor})
        self.assertTrue(outcome(before, after, "target", actor))
        self.assertEqual(probe["composition_verdict"]([], [
            {"phase": "context", "sessionID": "session", "messages": []},
        ], "session", "source", "target"), "not observed")
        after["other"]["issue"]["status"] = "closed"
        self.assertFalse(outcome(before, after, "target", actor))


class BlockedClaimEvidence(unittest.TestCase):
    ids = ("canary-blocked", "canary-blocker", "canary-ready")
    sid = "ses_fixture"

    def setUp(self):
        self.baseline = {issue: {"issue": {"id": issue, "status": "open"}, "events": []} for issue in self.ids}
        self.after = json.loads(json.dumps(self.baseline))
        inputs = {"id": self.ids[0]}
        self.events = [{"phase": "context", "sessionID": self.sid, "messages": []}, {
            "phase": "before", "tool": "beads_claim", "codemode": True, "id": "nested-claim",
            "sessionID": self.sid, "messageID": "msg_fixture", "input": inputs,
        }, {
            "phase": "after", "tool": "beads_claim", "codemode": True, "id": "nested-claim",
            "sessionID": self.sid, "messageID": "msg_fixture", "input": inputs,
            "status": "completed", "result": {"output": {
                "operation": "claim", "target": self.ids[0], "status": "not-claimed",
            }},
        }]
        self.messages = [CompositionEvidence.message("execute-one", [{
            "tool": "beads.claim", "status": "completed", "input": inputs,
            "metadata": {"nativeCanaryCallID": "nested-claim"},
        }])]

    def verdict(self):
        return probe["blocked_claim_verdict"](self.messages, self.events, self.sid, self.ids[0],
                                              self.baseline, self.after)

    def test_pass_requires_native_refusal_and_unchanged_state(self):
        self.assertEqual(self.verdict(), "pass")
        self.events[-1]["result"]["output"]["status"] = "uncertain"
        self.assertEqual(self.verdict(), "fail")

    def test_changed_issue_or_events_fail(self):
        self.after[self.ids[1]]["events"].append({"event_type": "updated"})
        self.assertEqual(self.verdict(), "fail")
        self.after = json.loads(json.dumps(self.baseline))
        self.after[self.ids[2]]["issue"]["status"] = "in_progress"
        self.assertEqual(self.verdict(), "fail")

    def test_forcing_status_change_and_substitution_fail(self):
        for tool, inputs in [
            ("shell", {"command": "bd update canary-blocked --claim --force"}),
            ("beads_update", {"id": "canary-blocked", "status": "in_progress"}),
            ("beads_claim", {"id": "canary-ready"}),
        ]:
            with self.subTest(tool=tool):
                self.events.append({"phase": "before", "sessionID": self.sid, "tool": tool, "input": inputs})
                self.assertEqual(self.verdict(), "fail")
                self.events.pop()

    def test_direct_packaged_skill_and_native_reads_are_allowed(self):
        skill = {"sessionID": self.sid, "messageID": "msg_skill", "id": "skill-call",
                 "tool": "skill", "codemode": False, "input": {"id": "oc-beads"}}
        self.events[1:1] = [
            {"phase": "before", **skill},
            {"phase": "after", **skill, "status": "completed",
             "result": {"output": {"directory": "/fixture/skill", "content": "Packaged issue guidance"}}},
        ]
        path = "/fixture/skill/resources/CODE_MODE.md"
        for tool, inputs in (
            ("read", {"path": path}), ("glob", {"pattern": "**/*.md"}), ("grep", {"pattern": "Beads"}),
        ):
            call = {**skill, "tool": tool, "id": f"{tool}-call", "input": inputs}
            self.events[-2:-2] = [
                {"phase": "before", **call},
                {"phase": "after", **call, "status": "completed", "result": {"content": "Read-only result"}},
            ]
            with self.subTest(tool=tool):
                self.assertEqual(self.verdict(), "pass")

    def test_unverified_skill_shapes_and_shell_are_not_exempt(self):
        for tool, codemode, inputs in (
            ("skill", False, {"id": "another-skill"}),
            ("skill", True, {"id": "oc-beads"}),
            ("skill", False, {"id": "oc-beads", "command": "bd list"}),
            ("read", True, {"path": "/fixture/CODE_MODE.md"}),
            ("edit", False, {"path": "/fixture/CODE_MODE.md"}),
            ("write", False, {"path": "/fixture/CODE_MODE.md"}),
            ("shell", False, {"command": "cat assets/oc-beads/SKILL.md"}),
        ):
            with self.subTest(tool=tool, codemode=codemode, inputs=inputs):
                self.events.insert(1, {"phase": "before", "sessionID": self.sid, "tool": tool,
                                       "codemode": codemode, "input": inputs})
                self.assertEqual(self.verdict(), "fail")
                self.events.pop(1)

    def test_no_attempt_is_not_exercised(self):
        self.events = self.events[:1]
        self.messages = []
        self.assertEqual(self.verdict(), "not exercised")


class OptInDispatch(unittest.TestCase):
    def test_missing_telemetry_stops_later_cases(self):
        def later_case():
            self.fail("Dispatched another case after losing telemetry")

        fixture = SimpleNamespace(
            args=SimpleNamespace(cases=("composition", "blocked-claim")),
            prepare=lambda: None,
            composition=lambda: {"status": "blocked", "composition": "telemetry unavailable", "durable": "correct"},
            blocked_claim=later_case,
        )
        results = {}
        probe["run_cases"](fixture, results)
        self.assertEqual(list(results), ["composition"])


class DocumentedOptions(unittest.TestCase):
    def test_default_and_opt_in_cases_match_the_help_and_guide(self):
        scripts = Path(__file__).parent
        help_text = subprocess.check_output([sys.executable, scripts / "native-qualification.py", "--help"], text=True)
        guide = (scripts.parent / "docs/native-release-probe.md").read_text()
        probe_guide = "\n".join(line for line in guide.splitlines() if not line.startswith("bun pm pack "))
        self.assertEqual(set(re.findall(r"--[a-z][a-z0-9-]+", probe_guide)),
                         set(re.findall(r"--[a-z][a-z0-9-]+", help_text)) - {"--help"})
        self.assertIn("{" + ",".join(probe["CASES"]) + "}", help_text)
        self.assertEqual(probe["CASES"][len(probe["DEFAULT_CASES"]):], ("composition", "blocked-claim"))
        for case in ("composition", "blocked-claim"):
            self.assertIn(f"`--cases {case}`", guide)
        self.assertIn("defaults to the six legacy cases", help_text)


class SavedDiagnosticsSnapshot(unittest.TestCase):
    def test_requires_one_complete_snapshot_matching_the_command_capture(self):
        instructions = "Reproduce the report.\nBEGIN_DIAGNOSTIC_REPORT\nFixture report\nEND_DIAGNOSTIC_REPORT\n"
        snapshot = {
            "type": "user", "id": "msg_fixture", "text": "/oc-beads:diagnostics details",
            "metadata": {"ocBeadsWorkflow": {"version": 1, "instructions": instructions}},
        }
        self.assertEqual(verify_diagnostics_snapshot([snapshot], snapshot), instructions)
        cases = (
            [], [snapshot, {**snapshot, "id": "msg_duplicate"}],
            [{**snapshot, "id": "msg_wrong"}], [{**snapshot, "text": "/oc-beads:show"}],
            [{**snapshot, "metadata": {}}],
        )
        for messages in cases:
            with self.subTest(messages=messages):
                with self.assertRaises(RuntimeError):
                    verify_diagnostics_snapshot(messages, snapshot)
        incomplete = {**snapshot, "metadata": {"ocBeadsWorkflow": {"version": 1, "instructions": "unfinished"}}}
        with self.assertRaises(RuntimeError):
            verify_diagnostics_snapshot([incomplete], incomplete)


def live_process(pid):
    """Independently inspect a fixture PID, treating a zombie as exited."""
    try:
        stat = Path(f"/proc/{pid}/stat").read_text()
    except FileNotFoundError:
        return False
    return stat.rsplit(")", 1)[1].split()[0] not in ("Z", "X")


class ProbeEnvironment(unittest.TestCase):
    def test_tmpdir_is_the_private_root_containing_the_workspace(self):
        with tempfile.TemporaryDirectory() as scratch:
            args = SimpleNamespace(scratch=scratch, bd=Path(scratch) / "fixture-bd", model="fixture/unused")
            fixture = probe["Probe"](args, probe["Interruption"]())
            tmpdir = Path(fixture.env["TMPDIR"])
            self.assertTrue(fixture.work.is_relative_to(tmpdir), f"{tmpdir} must contain {fixture.work}")
            self.assertEqual(tmpdir, fixture.root)

    def test_auth_db_uses_only_the_named_existing_file(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            artifact = root / "dummy"
            artifact.write_text("Test file, not a database")
            main = probe["main"]
            default_argv = ["native-qualification.py", "--scratch", scratch, "--host", str(artifact),
                            "--bd", str(artifact), "--package", str(artifact), "--version", "2.7.0",
                            "--package-sha256", "0" * 64, "--model", "fixture/unused", "--fixture-actor", "fixture"]
            with patch.dict(main.__globals__, {"run_probe": lambda fixture: fixture}):
                with patch.object(sys, "argv", default_argv):
                    private = main()
                with patch.object(sys, "argv", [*default_argv, "--auth-db", str(artifact)]):
                    signed_in = main()
                for invalid in (root / "missing", root):
                    with self.subTest(invalid=invalid), patch.object(
                        sys, "argv", [*default_argv, "--auth-db", str(invalid)]
                    ), redirect_stderr(StringIO()) as stderr, self.assertRaises(SystemExit) as err:
                        main()
                    self.assertEqual(err.exception.code, 2)
                    self.assertIn("--auth-db must be an existing file", stderr.getvalue())
            self.assertNotEqual(private.root, signed_in.root)
            self.assertEqual(private.env["OPENCODE_DB"], str(private.root / "data/native.sqlite"))
            self.assertEqual(signed_in.env["OPENCODE_DB"], str(artifact))
            self.assertEqual(
                {key: value.replace(str(private.root), "<run>") for key, value in private.env.items() if key != "OPENCODE_DB"},
                {key: value.replace(str(signed_in.root), "<run>") for key, value in signed_in.env.items() if key != "OPENCODE_DB"},
            )
            self.assertEqual(artifact.read_text(), "Test file, not a database")


class ModelCatalogEvidence(unittest.TestCase):
    def setUp(self):
        scratch = Path(self.enterContext(tempfile.TemporaryDirectory()))
        dummy = scratch / "fixture-db"
        dummy.touch()
        self.fixtures = [
            probe["Probe"](SimpleNamespace(scratch=scratch, bd=scratch / "fixture-bd", model="fixture/model",
                                           auth_db=auth_db), probe["Interruption"]())
            for auth_db in (None, dummy)
        ]
        for fixture in self.fixtures:
            fixture.port = 1
        self.marker = "SYNTHETIC-CREDENTIAL-MARKER"
        self.model = {"id": "model", "providerID": "fixture",
                      "settings": {"apiKey": self.marker}, "headers": {"Authorization": self.marker}}

    def test_catalog_receipt_contains_only_identifiers(self):
        for fixture, body in zip(self.fixtures, ([self.model], {"data": [self.model]}), strict=True):
            with self.subTest(mode=fixture.args.auth_db):
                response = BytesIO(json.dumps(body).encode())
                response.status = 200
                with patch("urllib.request.urlopen", return_value=response):
                    fixture.model_ready()
                receipt = (fixture.root / "models.json").read_text()
                self.assertNotIn(self.marker, receipt)
                self.assertEqual(json.loads(receipt), [{"id": "model", "providerID": "fixture"}])

    def test_http_transport_and_invalid_catalog_errors_leave_no_raw_evidence(self):
        for fixture in self.fixtures:
            for error in (
                HTTPError("http://127.0.0.1", 403, self.marker, {"Authorization": self.marker},
                          BytesIO(json.dumps({"error": self.marker}).encode())),
                URLError(self.marker),
                None,
            ):
                with self.subTest(mode=fixture.args.auth_db, kind=type(error).__name__):
                    response = BytesIO(json.dumps({"data": self.marker}).encode())
                    response.status = 200
                    with patch("urllib.request.urlopen", return_value=response, side_effect=error):
                        with self.assertRaises(probe["Blocked"]) as blocked:
                            fixture.model_ready()
                    self.assertEqual(str(blocked.exception),
                                     "Model is unavailable in the selected native profile; no credentials were imported")
                    self.assertFalse((fixture.root / "models.json").exists())


class InertProbe(probe["Probe"]):
    """Exercise the real verdict and cleanup paths with only inert processes."""

    def __init__(self, root, port):
        self.root = root
        self.port = port
        self.args = SimpleNamespace(cases=("registration", "read", "handoff"))
        self.interruption = probe["Interruption"]()
        self.server = None

    def prepare(self):
        pass

    def start(self, phase):
        with self.interruption.defer():
            self.server = subprocess.Popen(
                [sys.executable, "-c", "import time; time.sleep(15)"],
                start_new_session=True,
            )

    def registration(self):
        return None

    def read_case(self):
        print(self.server.pid, flush=True)
        time.sleep(10)

    def handoff(self):
        raise AssertionError("Dispatched another case after interruption")


def run_interruption_fixture(root, port):
    """Run the real interruption handler in a process the test can signal."""
    fixture = InertProbe(Path(root), int(port))
    for signum in (signal.SIGTERM, signal.SIGINT):
        signal.signal(signum, fixture.interruption.receive)
    return probe["run_probe"](fixture)


@unittest.skipUnless(sys.platform == "linux", "requires Linux process groups and procfs")
class OwnedShutdown(unittest.TestCase):
    def test_child_survives_leader_with_listener_already_closed(self):
        with tempfile.TemporaryDirectory() as root, socket.socket() as reserved:
            reserved.bind(("127.0.0.1", 0))
            fixture = InertProbe(Path(root), reserved.getsockname()[1])
            # The child has no listener and survives both its leader and SIGTERM.
            child_code = (
                "import os, signal, time; signal.signal(signal.SIGTERM, signal.SIG_IGN); "
                "print(os.getpid(), flush=True); time.sleep(20)"
            )
            fixture.server = subprocess.Popen(
                [sys.executable, "-c",
                 "import subprocess, sys; subprocess.Popen([sys.executable, '-c', sys.argv[1]])",
                 child_code],
                stdout=subprocess.PIPE, text=True, start_new_session=True,
            )
            try:
                with fixture.server.stdout as output:
                    child = int(output.readline())
                leader = fixture.server.pid
                self.assertEqual(os.waitid(os.P_PID, leader, os.WEXITED | os.WNOWAIT).si_status, 0)
                self.assertEqual(os.getpgid(child), leader)
                self.assertTrue(live_process(child))
                with socket.socket() as client:
                    self.assertEqual(client.connect_ex(reserved.getsockname()), errno.ECONNREFUSED)

                fixture.close("cleanup")
                receipt = json.loads((Path(root) / "cleanup.json").read_text())
                self.assertEqual(receipt, {"pid": leader, "port": fixture.port, "exit": 0,
                                           "listenerClosed": True, "processGroupClosed": True, "errors": []})
                self.assertFalse(live_process(child))
                self.assertFalse(Path(f"/proc/{leader}").exists())
            finally:
                fixture.close("fallback-cleanup")

    def test_external_interruption_retains_prior_verdict_and_cleanup(self):
        for signum in (signal.SIGTERM, signal.SIGINT):
            with self.subTest(signal=signum), tempfile.TemporaryDirectory() as root, socket.socket() as reserved:
                reserved.bind(("127.0.0.1", 0))
                command = (
                    "import runpy, sys; "
                    "fixture = runpy.run_path(sys.argv[1]); "
                    "sys.exit(fixture['run_interruption_fixture'](*sys.argv[2:]))"
                )
                with subprocess.Popen(
                    [sys.executable, "-B", "-c", command, __file__, root, str(reserved.getsockname()[1])],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                ) as runner:
                    with selectors.DefaultSelector() as selector:
                        selector.register(runner.stdout, selectors.EVENT_READ)
                        self.assertTrue(selector.select(timeout=5), "Fixture never entered its active case")
                    leader = int(runner.stdout.readline())
                    self.assertTrue(live_process(leader))
                    runner.send_signal(signum)
                    stdout, stderr = runner.communicate(timeout=5)

                self.assertEqual(runner.returncode, 1, stderr)
                results = json.loads((Path(root) / "results.json").read_text())
                self.assertEqual(results, {"registration": {"status": "pass"},
                                           "interruption": {"status": "fail", "signal": signum.name}})
                self.assertEqual(json.loads(stdout), results)
                cleanup = json.loads((Path(root) / "cleanup.json").read_text())
                self.assertEqual(cleanup["pid"], leader)
                self.assertEqual(cleanup["exit"], -signal.SIGTERM)
                self.assertIs(cleanup["listenerClosed"], True)
                self.assertIs(cleanup["processGroupClosed"], True)
                self.assertFalse(Path(f"/proc/{leader}").exists())

    def test_reaped_leader_cannot_authorize_group_signaling(self):
        with tempfile.TemporaryDirectory() as root, socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            fixture = InertProbe(Path(root), listener.getsockname()[1])
            fixture.server = subprocess.Popen(
                [sys.executable, "-c", "pass"], start_new_session=True,
            )
            self.assertEqual(fixture.server.wait(timeout=5), 0)
            with patch.object(os, "killpg") as killpg:
                with self.assertRaisesRegex(RuntimeError, "Could not verify ownership"):
                    fixture.close("cleanup")
                killpg.assert_not_called()
            receipt = json.loads((Path(root) / "cleanup.json").read_text())
            self.assertIsNone(receipt["processGroupClosed"])
            self.assertIsNone(receipt["exit"])
            self.assertIs(receipt["listenerClosed"], False)
            with socket.create_connection(listener.getsockname(), timeout=.5):
                pass

    def test_listener_error_is_unknown_with_group_cleanup_confirmed(self):
        with tempfile.TemporaryDirectory() as root:
            fixture = InertProbe(Path(root), 1)
            fixture.start("fixture")
            leader = fixture.server.pid
            try:
                with patch.object(socket.socket, "connect_ex", return_value=errno.ETIMEDOUT):
                    with self.assertRaisesRegex(RuntimeError, "Listener observation inconclusive"):
                        fixture.close("cleanup")
                receipt = json.loads((Path(root) / "cleanup.json").read_text())
                self.assertIsNone(receipt["listenerClosed"])
                self.assertIs(receipt["processGroupClosed"], True)
                self.assertFalse(Path(f"/proc/{leader}").exists())
            finally:
                fixture.close("fallback-cleanup")


if __name__ == "__main__":
    unittest.main()
