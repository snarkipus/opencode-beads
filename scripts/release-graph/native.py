"""Private native processes and deterministic loopback transport for the graph probe."""

from contextlib import contextmanager
import ctypes
import errno
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import runpy
import socket
import struct
import subprocess
from threading import Thread

CANARY = runpy.run_path(str(Path(__file__).resolve().parents[1] / "native-qualification.py"))
Probe = CANARY["Probe"]
require = CANARY["require"]
digest = CANARY["digest"]


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def listener_closed(port_number):
    with socket.socket() as sock:
        sock.settimeout(.5)
        return sock.connect_ex(("127.0.0.1", port_number)) == errno.ECONNREFUSED


def isolate(root, executables, bind=(), connect=(), auth_dir=None):
    """Apply Linux Landlock to child files and TCP ports, failing closed on unsupported hosts."""
    libc = ctypes.CDLL(None, use_errno=True)

    def checked(result):
        if result < 0:
            raise OSError(ctypes.get_errno(), "Landlock setup failed")
        return result

    require(checked(libc.syscall(444, 0, 0, 1)) >= 4, "Landlock ABI 4 is required")
    read = (1 << 0) | (1 << 2) | (1 << 3)
    write = sum(1 << bit for bit in (1, *range(4, 15)))
    attr = struct.pack("=QQ", read | write, 3)
    fd = checked(libc.syscall(444, ctypes.c_char_p(attr), len(attr), 0))

    def path_rule(path, access):
        file = os.open(path, os.O_PATH | os.O_CLOEXEC)
        try:
            rule = struct.pack("=Qi", access, file)
            checked(libc.syscall(445, fd, 1, ctypes.c_char_p(rule), 0))
        finally:
            os.close(file)

    try:
        path_rule(root, read | write)
        if auth_dir:
            path_rule(auth_dir, read | write)
        for directory in ("/usr", "/lib", "/lib64", "/proc", "/sys", "/dev", "/etc/ssl"):
            if Path(directory).is_dir():
                path_rule(directory, read)
        for file in (*executables, "/etc/ld.so.cache", "/etc/localtime", "/etc/passwd", "/etc/group",
                     "/etc/nsswitch.conf", "/etc/hosts", "/etc/os-release", "/etc/resolv.conf"):
            if Path(file).is_file():
                path_rule(file, read & ~(1 << 3))
        path_rule("/dev/null", 1 << 1)
        for access, ports in ((1, bind), (2, connect)):
            for port_number in ports:
                rule = struct.pack("=QQ", access, port_number)
                checked(libc.syscall(445, fd, 2, ctypes.c_char_p(rule), 0))
        checked(libc.prctl(38, 1, 0, 0, 0))
        checked(libc.syscall(446, fd, 0))
    finally:
        os.close(fd)


class GraphProbe(Probe):
    def __init__(self, args, interruption):
        super().__init__(args, interruption)
        self.env.update(OPENCODE_DB=str(self.root / "data/native.sqlite"),
                        OPENCODE_DISABLE_MODELS_FETCH="1", OPENCODE_DISABLE_DEFAULT_PLUGINS="1",
                        OPENCODE_DISABLE_CLAUDE_CODE="1", DOLT_DISABLE_METRICS="true",
                        GIT_CONFIG_GLOBAL="/dev/null", GIT_OPTIONAL_LOCKS="0")
        (self.root / "bin/dolt").symlink_to(args.dolt)
        self.dolt_port = None
        self.executables = (args.host, args.bd, args.dolt)

    def run(self, *argv, cwd=None):
        connect = (self.dolt_port,) if self.dolt_port is not None else ()
        return subprocess.run(argv, cwd=cwd or self.work, env=self.env, check=True,
                              capture_output=True, text=True, timeout=20,
                              preexec_fn=lambda: isolate(self.root, self.executables, connect=connect)).stdout

    def bd(self, *argv):
        return json.loads(self.run("bd", "--actor", self.args.fixture_actor, "--sandbox",
                                   *argv, "--json") or "null")

    def wait_listener(self, process, executable, number):
        require(Path(os.readlink(f"/proc/{process.pid}/exe")) == executable,
                "Unexpected executable for private listener")

        def listening():
            require(os.waitid(os.P_PID, process.pid, os.WEXITED | os.WNOHANG | os.WNOWAIT) is None,
                    "Private process exited before readiness")
            proc = Path(f"/proc/{process.pid}")
            try:
                sockets = {os.readlink(path) for path in (proc / "fd").iterdir()}
                rows = (proc / "net/tcp").read_text().splitlines()[1:]
            except FileNotFoundError:
                return False
            for row in rows:
                fields = row.split()
                if fields[1] == f"0100007F:{number:04X}" and fields[3] == "0A":
                    if f"socket:[{fields[9]}]" in sockets:
                        return True
            return False

        self.until(listening, "Private loopback listener did not start", seconds=12)

    @contextmanager
    def dolt_server(self):
        work = self.root / "dolt"
        work.mkdir()
        self.dolt_port = port()
        server = None
        try:
            with self.interruption.defer(), (self.root / "dolt.log").open("xb") as log:
                server = subprocess.Popen(
                    [self.args.dolt, "sql-server", "--host=127.0.0.1", f"--port={self.dolt_port}"],
                    cwd=work, env=self.env, start_new_session=True, stdin=subprocess.DEVNULL,
                    stdout=log, stderr=log, preexec_fn=lambda: isolate(
                        self.root, self.executables, bind=(self.dolt_port,)))
            self.wait_listener(server, self.args.dolt, self.dolt_port)
            yield
        finally:
            if server is not None:
                with self.interruption.defer():
                    errors = []
                    group = CANARY["stop_group"](server.pid, errors)
                    exit_code = server.wait(timeout=4)
                    closed = listener_closed(self.dolt_port)
                    self.save("dolt-cleanup", {"pid": server.pid, "port": self.dolt_port, "exit": exit_code,
                                               "processGroupClosed": group, "listenerClosed": closed,
                                               "errors": errors})
                    require(group is True and closed and not errors, "Dolt cleanup failed")

    def start_graph(self, phase, observer, fixture_port=None):
        """Start an owned OpenCode host with a phase-specific profile and network allowance."""
        offline = fixture_port is not None
        config = {"plugins": [str(self.package), str(observer)]}
        env = dict(self.env)
        auth_dir = None
        if offline:
            models = {name: {"name": name, "capabilities": {"input": ["text"], "output": ["text"], "tools": True},
                             "limit": {"context": 120000, "output": 4000}}
                      for name in ("primary", "auxiliary")}
            config.update(model="fixture/primary", small_model="fixture/auxiliary", providers={
                "fixture": {"package": "@opencode/ai/providers/openai-compatible",
                            "settings": {"baseURL": f"http://127.0.0.1:{fixture_port}/v1"}, "models": models},
            })
        else:
            env["OPENCODE_DB"] = str(self.args.auth_db)
            auth_dir = self.args.auth_db.parent
        (self.work / "opencode.json").write_text(json.dumps(config))
        self.port = port()
        require(len({self.port, self.dolt_port, fixture_port if offline else 443}) == 3,
                "Private listener ports are not distinct")
        connect = (self.port, self.dolt_port, fixture_port if offline else 443)
        with self.interruption.defer(), (self.root / f"{phase}-server.log").open("xb") as log:
            self.server = subprocess.Popen(
                [self.args.host, "serve", "--hostname", "127.0.0.1", "--port", str(self.port)],
                cwd=self.work, env={**env, "OPENCODE_PASSWORD": self.key}, start_new_session=True,
                stdin=subprocess.DEVNULL, stdout=log, stderr=log, preexec_fn=lambda: isolate(
                    self.root, self.executables, bind=(self.port,), connect=connect, auth_dir=auth_dir))
        self.wait_listener(self.server, self.args.host, self.port)

        def registered():
            status, info = self.request("/api/info")
            if status == 503:
                return False
            require(status == 200 and info.get("data", info)["version"] == self.args.version,
                    "Unexpected private OpenCode API")
            status, rows = self.request(self.workspace_path("/api/plugin"))
            if status == 503:
                return False
            require(status == 200, "Could not read native registration")
            rows = rows.get("data", rows) if isinstance(rows, dict) else rows
            active = {row["id"] for row in rows if row["state"]["status"] == "active"}
            expected = {"opencode-beads", "native-canary-observer"}
            require(not any(row["id"] in expected and row["state"]["status"] == "failed" for row in rows),
                    "Packed plugin or observer failed to load")
            if expected <= active:
                self.save(f"{phase}-plugins", [row for row in rows if row["id"] in expected])
                self.save(f"{phase}-process", {"pid": self.server.pid, "port": self.port,
                                               "executable": str(self.args.host)})
                return True
            return False

        self.until(registered, "Packed plugin did not register", seconds=15)

    def close(self, label):
        launched = self.server is not None
        super().close(label)
        if launched:
            receipt = json.loads((self.root / f"{label}.json").read_text())
            require(receipt["processGroupClosed"] is True and receipt["listenerClosed"] is True,
                    "OpenCode cleanup was inconclusive")

    def observer(self, phase, winner):
        return self.write_observer(f"{phase}-observer", """
import { appendFileSync } from "node:fs";
const trace = new URL("../TRACE_FILE", import.meta.url);
const winner = FIXTURE_WINNER;
const reads = new Set(["beads_find", "beads_get", "beads_edges", "beads_thread", "beads_memories", "beads_recall"]);
const ordinary = new Set(["read", "skill", "search"]);
const active = new Map();
let claimed = false;
const record = (phase, event) =>
  appendFileSync(trace, JSON.stringify({phase, ...event}) + "\\n", {mode: 0o600});
const key = (event) => JSON.stringify([event.sessionID, event.id]);

export default {id: "native-canary-observer", async setup(ctx) {
  await ctx.tool.hook("execute.before", ({info, ...event}) => {
    const {tool, codemode, input} = event;
    record("before", event);
    if (ordinary.has(tool)) return;
    if (tool !== "execute" || codemode) {
      const claim = tool === "beads_claim" && winner !== null && input?.id === winner
        && Object.keys(input).length === 1 && !claimed;
      if (!codemode || (!reads.has(tool) && !claim)) {
        record("denied", event);
        throw new Error("Tool is outside the disposable graph policy");
      }
      if (claim) claimed = true;
    }
    active.set(key(event), event);
  });
  await ctx.permission.hook("evaluate", (event) => {
    if (event.action !== "shell") return;
    const {source, sessionID} = event;
    const parent = active.get(key({sessionID, id: source?.id}));
    // OpenCode reports the enclosing execute as the source of nested permissions.
    // Only the typed Beads calls above can run under it. No shell tool can reach this gate.
    event.effect = source?.type === "tool" && parent?.tool === "execute"
      && parent.messageID === source.messageID
      && Array.from(active.values()).some(call => call.codemode && call.sessionID === sessionID
        && call.messageID === source.messageID) ? "allow" : "deny";
    record("permission", event);
  });
  await ctx.tool.hook("execute.after", ({info, ...event}) => {
    active.delete(key(event));
    record("after", event);
  });
}};
""".replace("TRACE_FILE", f"{phase}-trace.jsonl").replace("FIXTURE_WINNER", json.dumps(winner)))


class ScriptedTransport(BaseHTTPRequestHandler):
    """Supply fixed native tool-call envelopes over loopback without inference or credentials."""

    def log_message(self, *_):
        pass

    def do_POST(self):
        if self.path != "/v1/chat/completions" or "Authorization" in self.headers:
            self.send_error(403)
            return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        messages = body["messages"]
        index = max((i for i, message in enumerate(messages) if message["role"] == "user"), default=-1)
        text = messages[index]["content"] if index >= 0 else ""
        if isinstance(text, list):
            text = "".join(part.get("text", "") for part in text)
        tool_results = [msg for msg in messages[index + 1:] if msg["role"] == "tool"]
        script = self.server.scripts.get(text, ())
        primary = body["model"] == "primary"
        turn = len(tool_results)
        if primary:
            self.server.requests.append({"label": text, "toolResults": turn})
        sequence = len(self.server.requests)
        delta, finish = {"role": "assistant", "content": "Scripted fixture response"}, "stop"
        if primary and turn < len(script):
            name, args = script[turn]
            delta = {"role": "assistant", "tool_calls": [{"index": 0, "id": f"fixture-{sequence}",
                     "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
            finish = "tool_calls"

        def chunk(content, reason):
            return "data: " + json.dumps({"id": f"response-{sequence}", "object": "chat.completion.chunk",
                "created": 1, "model": body["model"], "choices": [
                    {"index": 0, "delta": content, "finish_reason": reason}]}) + "\n\n"

        payload = (chunk(delta, None) + chunk({}, finish) + "data: [DONE]\n\n").encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


@contextmanager
def scripted(probe, scripts):
    server = HTTPServer(("127.0.0.1", 0), ScriptedTransport)
    server.scripts, server.requests = scripts, []
    thread = Thread(target=server.serve_forever, daemon=True)
    with probe.interruption.defer():
        thread.start()
    try:
        yield server
    finally:
        with probe.interruption.defer():
            server.shutdown()
            server.server_close()
            thread.join()
            closed = listener_closed(server.server_port)
            probe.save("transport-cleanup", {"port": server.server_port, "listenerClosed": closed})
            probe.save("offline-requests", server.requests)
            require(closed, "Scripted transport listener remained open")
