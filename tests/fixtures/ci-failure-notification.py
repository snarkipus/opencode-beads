"""Execute the workflow's inline sender with one fake event and offline transport."""

import io
import json
import os
from pathlib import Path
import sys
import tempfile
import urllib.error
import urllib.request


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
            attempts.append((self.handlers, request, timeout))
            if scenario.get("failure") == "http":
                raise urllib.error.HTTPError(request.full_url, 403, "Forbidden", {}, None)
            if scenario.get("failure") == "network":
                raise OSError(request.full_url)
            return io.BytesIO(b'{"id":"456"}')

    urllib.request.build_opener = FakeOpener
    try:
        exec(compile(source, "notify-ci-failure.yml (inline Python)", "exec"), {"__name__": "__main__"})
    finally:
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
    with tempfile.TemporaryDirectory(prefix="ci-notify-test-") as directory:
        run_sender(sys.stdin.buffer.read(), json.loads(sys.argv[1]), directory)
