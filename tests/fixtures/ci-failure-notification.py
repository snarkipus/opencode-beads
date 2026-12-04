"""Execute the workflow's inline sender with one fake event and offline transport."""

import time

entry_ns = time.time_ns()
entry_mono = time.perf_counter_ns()

import io
import json
import os
from pathlib import Path
import sys
import tempfile
import urllib.error
import urllib.request

imports_ns = time.perf_counter_ns() - entry_mono
timing = {}

def block_sockets(event, _args):
    if event == "socket.__new__":
        raise SystemExit("The notifier fixture forbids real sockets")


def run_sender(source, scenario, directory):
    event_path = Path(directory) / "event.json"
    event = {
        "repository": {"full_name": scenario.get("repository", "snarkipus/opencode-beads")},
        "workflow_run": {
            "name": scenario.get("workflowName", "ci"),
            "conclusion": scenario.get("conclusion", "failure"),
            "id": 42,
            "head_branch": "@everyone " + "x" * 300,
        },
    }
    event_path.write_text(json.dumps(event), encoding="utf-8")
    destination = scenario["destination"]
    os.environ["GITHUB_EVENT_PATH"] = str(event_path)
    os.environ["DISCORD_CI_WEBHOOK_URL"] = destination

    attempts = []

    class FakeOpener:
        def __init__(self, *handlers):
            self.handlers = handlers

        def open(self, request, timeout):
            start = time.perf_counter_ns()
            try:
                return self.deliver(request, timeout)
            finally:
                timing["fake_transport_ns"] = time.perf_counter_ns() - start

        def deliver(self, request, timeout):
            attempts.append((self.handlers, request, timeout))
            if scenario.get("failure") == "http":
                raise urllib.error.HTTPError(request.full_url, 403, "Forbidden", {}, None)
            if scenario.get("failure") == "network":
                raise OSError(request.full_url)
            return io.BytesIO(b'{"id":"456"}')

    urllib.request.build_opener = FakeOpener
    sender_start = time.perf_counter_ns()
    try:
        exec(compile(source, "notify-ci-failure.yml (inline Python)", "exec"), {"__name__": "__main__"})
    finally:
        timing["sender_ns"] = time.perf_counter_ns() - sender_start
        # Check outside the sender's exception handler so assertion failures keep their traceback.
        assert len(attempts) == scenario["attempts"], f"Unexpected delivery attempts: {len(attempts)}"
        for handlers, request, timeout in attempts:
            assert len(handlers) == 1
            assert handlers[0].redirect_request(None, None, None, None, None, None) is None
            assert timeout == 10
            assert request.full_url == destination + "?wait=true"
            assert request.get_header("User-agent") == "OpenCode-Beads-CI-Notifier/1.0"
            payload = json.loads(request.data)
            assert payload["allowed_mentions"] == {"parse": []}
            assert "https://github.com/snarkipus/opencode-beads/actions/runs/42" in payload["content"]
            assert len(payload["content"]) < 2000


if __name__ == "__main__":
    sys.addaudithook(block_sockets)
    fixture_start = time.perf_counter_ns()
    try:
        with tempfile.TemporaryDirectory(prefix="ci-notify-test-") as directory:
            run_sender(sys.stdin.buffer.read(), json.loads(sys.argv[1]), directory)
    finally:
        if timing_path := os.environ.get("OC_DIAG_PYTHON"):
            fixture_end = time.perf_counter_ns()
            timing.update(entry_ns=entry_ns, imports_ns=imports_ns,
                          fixture_ns=fixture_end - fixture_start, end_ns=time.time_ns())
            with open(timing_path, "a", encoding="utf-8") as output:
                output.write(json.dumps(timing) + "\n")
