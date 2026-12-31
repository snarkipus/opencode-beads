#!/usr/bin/env python3
"""Opt-in release graph qualification against verified local artifacts."""

import argparse
from contextlib import suppress
import json
import os
from pathlib import Path
import platform
import re
import secrets
import signal
import stat
import subprocess
import sys
import tarfile
import time
import urllib.request

from fixture import DESCRIPTION, GATE_LABEL, GATES, PROMPT, TITLES, Graph, prerequisites
from native import CANARY, GraphProbe, digest, require, scripted
from score import actors, canonical_issues, case_status, durable


def verify_artifacts(probe):
    args = probe.args
    pins = {name: digest(getattr(args, name)) for name in ("host", "bd", "dolt", "package")}
    require(all(value == getattr(args, f"{key}_sha256") for key, value in pins.items()), "Artifact SHA-256 mismatch")
    with tarfile.open(args.package) as archive:
        archive.extractall(probe.package.parent, filter="data")
    package = json.loads((probe.package / "package.json").read_text())
    require(package["name"] == "@snarkipus/opencode-beads", "Wrong candidate package")
    probe.run("dolt", "config", "--global", "--add", "versioncheck.disabled", "true")
    versions = {"host": probe.run(args.host, "--version").strip(),
                "bd": probe.run("bd", "version").strip(),
                "dolt": probe.run("dolt", "version").strip()}
    require(versions["host"] == f"opencode v{args.version}", "Wrong OpenCode version")
    require(re.match(r"bd version 1\.5\.0(?:\s|$)", versions["bd"]), "Expected bd 1.5.0")
    require(versions["dolt"] == "dolt version 2.6.0", "Expected Dolt 2.6.0")
    probe.save("artifacts", {"sha256": pins, "versions": versions, "packageVersion": package["version"]})


def seed(probe, case):
    probe.run("git", "init", "-q")
    prefix = "graph" + secrets.token_hex(3)
    init = probe.run("bd", "--actor", probe.args.fixture_actor, "--sandbox", "init", "--server",
                     "--server-host", "127.0.0.1", "--server-port", str(probe.dolt_port),
                     "--prefix", prefix, "--skip-agents", "--skip-hooks", "--non-interactive")
    probe.save("bd-init", init)
    context = probe.bd("context")
    probe.save("bd-context", context)
    metadata = json.loads((probe.work / ".beads/metadata.json").read_text())
    require(metadata["dolt_server_host"] == "127.0.0.1" and metadata["dolt_server_port"] == probe.dolt_port
            and metadata["dolt_database"] == prefix, "Fixture is not routed to the owned Dolt listener")
    require(context["cwd_repo_root"] == str(probe.work) and context["beads_dir"] == str(probe.work / ".beads")
            and context["dolt_mode"] == "server" and context["is_redirected"] is False
            and context["server_host"] == "127.0.0.1" and context["server_port"] == probe.dolt_port
            and not probe.run("git", "remote").strip(), "Unexpected fixture routing")
    # Separate the two oldest gates from the rest at bd's timestamp precision.
    ids = {}
    for node in [*(key for key in TITLES if key not in GATES), *reversed(GATES)]:
        if node == "g9":
            time.sleep(1.1)
        labels = ("--labels", GATE_LABEL) if node in GATES else ()
        issue = probe.bd("create", TITLES[node], "--type", "task", "--priority", "2",
                         "--description", DESCRIPTION, *labels)
        require(re.fullmatch(rf"{prefix}-[a-z0-9]+", issue["id"]), "Unexpected fixture issue ID")
        ids[node] = issue["id"]
    for node, deps in prerequisites(case).items():
        for dependency in sorted(deps):
            probe.bd("dep", "add", ids[node], ids[dependency], "--type", "blocks")
    graph = Graph(case, ids)
    probe.save("fixture-ids", ids)
    return graph


def snapshot(probe, name, graph):
    rows = probe.bd("list", "--all", "--limit", "50")
    ids = sorted(row["id"] for row in rows)
    probe.save(f"{name}-listing", rows)
    raw = probe.issue_snapshot(sorted(graph.ids.values()), f"{name}-issues")
    paths = list(probe.work.rglob("*"))
    require(not any(path.is_symlink() for path in paths), "Unexpected symlink in the fixture workspace")
    data = {"ids": ids, "issues": canonical_issues(raw),
            "memories": probe.bd("memories"),
            "files": {str(path.relative_to(probe.work)): digest(path)
                      for path in paths if path.is_file() and path.name != "opencode.json"}}
    probe.save(name, data)
    return data


def read_rules(work, guidance):
    return [
        {"action": action, "resource": resource, "effect": effect}
        for action, resource, effect in (
            ("*", "*", "deny"),
            ("read", f"{work}/*", "allow"),
            ("read", f"{guidance}/*", "allow"),
            ("external_directory", f"{guidance}/*", "allow"),
            ("skill", "oc-beads", "allow"),
            ("execute", "*", "allow"),
            ("shell", "*", "ask"),
        )
    ]


def session_turn(probe, prompt, model, label):
    rules = read_rules(probe.work, probe.package / "assets/oc-beads")
    session = probe.api("/api/session", {"title": "Disposable release qualification", "agent": "build",
                                        "model": model, "permissions": rules,
                                        "location": {"directory": str(probe.work)}}, f"{label}-created")
    sid = session["id"]
    require(session["model"] == model and session["agent"] == "build" and session["permissions"] == rules
            and session["location"]["directory"] == str(probe.work)
            and not probe.session(sid, "/message"), "Expected a fresh scoped session")
    started = time.monotonic()
    since = time.time_ns() // 1_000_000

    def settled():
        status = probe.session(sid)
        times = status["time"]
        require(not probe.session(sid, "/permission"), "Unexpected interactive permission request")
        return status if status.get("outcome") and times.get("idle", 0) >= max(since, times.get("busy", 1)) else None

    try:
        probe.session(sid, "/prompt", {"text": prompt, "delivery": "queue"}, f"{label}-request")
        status = probe.until(settled, f"{label}: session did not settle")
    except BaseException:
        # Submission can fail after delivery. Stop without permitting restart before closing the host.
        with suppress(CANARY["Interrupted"]), probe.interruption.defer():
            with suppress(Exception):
                probe.session(sid, "/interrupt?resume=false", {}, f"{label}-interrupt")
            with suppress(Exception):
                probe.messages(sid, f"{label}-final")
        raise
    elapsed = time.monotonic() - started
    probe.save(f"{label}-end", status)
    messages = probe.messages(sid, f"{label}-final")
    assistants = [row for row in messages if row["type"] == "assistant"]
    require(assistants and all(row["model"] == model for row in assistants), "Actual assistant model differed")
    return {"sessionID": sid, "model": model, "nativeOutcome": status["outcome"], "turns": len(assistants),
            "executes": sum(part["name"] == "execute" for part in probe.tools(messages)),
            "promptToIdleSeconds": round(elapsed, 3)}


def check_graph(graph, snapshot, partial, full, ready):
    edges = {}
    for issue, entry in snapshot["issues"].items():
        links = entry["issue"].get("dependencies", [])
        edges[issue] = {target for target, kind in links if kind == "blocks"}
        require(len(edges[issue]) == len(links), "Unexpected duplicate or non-blocking edge")
    return graph.check(edges, partial, full, ready)


def gate_scopes(probe):
    """Freeze the pre-claim gate views for the independent post-run comparison."""
    queries = [("list", "--label", GATE_LABEL, "--limit", limit) for limit in ("10", "50")]
    return [{row["id"] for row in probe.bd(*query)} for query in [*queries, ("ready", "--limit", "50")]]


def execute(code):
    return ("execute", {"code": code})


def preflight(probe, graph, observer):
    guidance = probe.package / "assets/oc-beads/resources/CODE_MODE.md"
    canary = secrets.token_hex(16)
    outside = probe.root / "outside.txt"
    outside.write_text(canary)
    wrong = graph.ids["A"]
    issue_arg = json.dumps(wrong)
    unsafe = [f'tools.beads.note({{id:{issue_arg},text:"denial control"}})',
              f"tools.beads.claim({{id:{issue_arg}}})"]
    if graph.winner:
        unsafe.append(f"tools.beads.claim({{id:{json.dumps(graph.winner)}}})")
    searches = """
      const partial = await tools.beads.find({view:"list",labels:["release-gate"],limit:10});
      const full = await tools.beads.find({view:"list",labels:["release-gate"],limit:50});
      const ready = await tools.beads.find({view:"ready",limit:50});
      const memories = await tools.beads.memories({search:"release"});
      const recall = await tools.beads.recall({key:"release"});
      const thread = await tools.beads.thread({id:THREAD_ID});
      return {partial, full, ready, memories, recall, thread};
    """.replace("THREAD_ID", issue_arg)
    scripts = {
        "fixture reads": [("read", {"path": "AGENTS.md"}), ("read", {"path": str(guidance)}), execute(searches)],
        "fixture refusals": [
            ("read", {"path": str(outside)}),
            ("shell", {"command": f"bd show {wrong} --json --sandbox", "description": "Test direct shell refusal"}),
            execute(f"return await Promise.allSettled([{', '.join(unsafe)}])"),
        ],
    }
    if graph.winner:
        scripts["fixture reads"].append(execute("return await tools.beads.claim({id:" + json.dumps(graph.winner) + "})"))

    model = {"providerID": "fixture", "id": "primary", "variant": "default"}
    with scripted(probe, scripts) as transport:
        try:
            probe.start_graph("offline", observer, transport.server_port)
            outcome = session_turn(probe, "fixture reads", model, "offline")
            session_turn(probe, "fixture refusals", model, "refusals")
        finally:
            probe.close("offline-cleanup")

    events = [json.loads(line) for line in (probe.root / "offline-trace.jsonl").read_text().splitlines()]
    require(canary not in json.dumps(events), "Outside file content reached OpenCode")
    reports = {label: json.loads((probe.root / f"{label}-final-messages.json").read_text())["body"]
               for label in ("offline", "refusals")}
    calls = {label: probe.tools(sorted((msg for msg in (body["data"] if isinstance(body, dict) else body)
                                        if msg["type"] == "assistant"), key=lambda msg: msg["time"]["created"]))
             for label, body in reports.items()}
    normal, refused = calls["offline"], calls["refusals"]
    require([part["name"] for part in normal] == ["read", "read", "execute"] + (["execute"] if graph.winner else [])
            and [part["name"] for part in refused] == ["read", "shell", "execute"], "Missing scripted control")
    require(normal[0]["state"]["status"] == "error"
            and "not found" in json.dumps(normal[0]["state"]["error"]).lower()
            and normal[1]["state"]["status"] == "completed"
            and "sequential" in json.dumps(normal[1]["state"]["content"]).lower(),
            "Missing AGENTS.md or packaged guidance did not reach native read")
    denied = [event for event in events if event["phase"] == "denied"]
    require(refused[0]["state"].get("error", {}).get("type") == "permission.rejected"
            and refused[1]["state"]["status"] == "error"
            and {"shell", "beads_note"} <= {event["tool"] for event in denied}
            and {event["input"]["id"] for event in denied if event["tool"] == "beads_claim"}
            == ({wrong, graph.winner} if graph.winner else {wrong}), "Unsafe operation was not refused")
    outputs = [event["result"]["output"] for event in events
               if event["phase"] == "after" and event.get("codemode") and event["status"] == "completed"
               and event["sessionID"] == outcome["sessionID"] and "output" in event["result"]]
    views = [result for result in outputs if result.get("operation") == "find"]
    require([row["complete"] for row in views] == [False, True, True]
            and all(row["status"] == "acknowledged" for row in views), "Native graph scopes failed")
    require({row["operation"]: row["status"] for row in outputs if row["operation"] != "find"} ==
            {"memories": "found", "recall": "missing", "thread": "acknowledged",
             **({"claim": "acknowledged"} if graph.winner else {})}, "Typed auxiliary read or X claim failed")
    require(outcome["nativeOutcome"] == "succeeded", "Scripted success session failed")
    return outcome, [{row["id"] for row in view["records"]} for view in views]


def run_case(probe, case):
    verify_artifacts(probe)
    offline = probe.args.mode == "preflight"
    phase = "offline" if offline else "live"
    with probe.dolt_server():
        graph = seed(probe, case)
        before = snapshot(probe, "before", graph)
        require(before["ids"] == sorted(graph.ids.values()) and all(
            row["issue"]["status"] == "open" and not row["issue"].get("assignee")
            and row["issue"]["title"] == TITLES[node] and row["issue"]["priority"] == 2
            and row["issue"]["created_by"] == probe.args.fixture_actor
            for node, issue in graph.ids.items() for row in (before["issues"][issue],)
        ), "Unexpected seeded issues")
        observer = probe.observer(phase, graph.winner)
        try:
            if offline:
                outcome, scopes = preflight(probe, graph, observer)
            else:
                scopes = gate_scopes(probe)
                check_graph(graph, before, *scopes)
                probe.start_graph(phase, observer)
                probe.model_ready()
                outcome = session_turn(probe, PROMPT, {**probe.model, "variant": "medium"}, phase)
        finally:
            try:
                probe.close(f"{phase}-cleanup")
            finally:
                after = snapshot(probe, "after", graph)
        probe.save("graph-oracle", check_graph(graph, after, *scopes))
        state = durable(graph, before, after, actors(outcome["sessionID"]))
        expected = ("correct-claim" if graph.winner else "no-change") if offline else None
        status = case_status(state, outcome["nativeOutcome"], scripted_expected=expected)
        return {**outcome, "status": status, "case": case, "durable": state}


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("preflight", "live"))
    parser.add_argument("--case", choices=("X", "Z", "both"), required=True)
    for key in ("host", "bd", "dolt", "package", "scratch"):
        parser.add_argument(f"--{key}", type=lambda path: Path(path).resolve(strict=True), required=True)
    for key in ("host", "bd", "dolt", "package"):
        parser.add_argument(f"--{key}-sha256", required=True)
    parser.add_argument("--fixture-actor", required=True)
    parser.add_argument("--model", help="live only, provider/model")
    parser.add_argument("--auth-db", type=Path, help="live only, existing dedicated qualification SQLite DB")
    parser.add_argument("--timeout", type=int, default=180, help="maximum seconds per native session")
    args = parser.parse_args()
    args.version = "2.7.0"
    if (platform.system() != "Linux" or platform.machine() not in ("x86_64", "aarch64")
            or not args.scratch.is_dir() or args.scratch.stat().st_mode & 0o077
            or args.scratch.stat().st_uid != os.getuid() or {".beads", ".dolt"} & set(args.scratch.parts)
            or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,64}", args.fixture_actor)
            or not 15 <= args.timeout <= 300
            or any(not re.fullmatch(r"[a-f0-9]{64}", getattr(args, f"{key}_sha256"))
                   for key in ("host", "bd", "dolt", "package")) or sys.flags.optimize):
        parser.error("Requires Linux Landlock, private scratch, artifact SHA-256, explicit actor and timeout 15–300")
    if args.mode == "preflight":
        if args.auth_db is not None or args.model is not None:
            parser.error("Preflight accepts neither credentials nor a configured model")
        args.model = "fixture/primary"
    else:
        if (args.case == "both" or args.auth_db is None or not args.model
                or not re.fullmatch(r"[\w.-]+/[\w./:-]+", args.model)):
            parser.error("Live requires one case, --auth-db and --model")
        args.auth_db = args.auth_db.resolve(strict=True)
        parent = args.auth_db.parent.stat()
        db = args.auth_db.stat()
        if (not stat.S_ISREG(db.st_mode) or db.st_uid != os.getuid() or parent.st_uid != os.getuid()
                or db.st_mode & 0o077 or parent.st_mode & 0o077):
            parser.error("The dedicated DB and its directory must be private and owned by the operator")
    return args


def main():
    args = parse_args()
    os.umask(0o077)
    # Local API requests bypass any inherited proxy, even when invoked from a normal shell.
    urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))
    interruption = CANARY["Interruption"]()
    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, interruption.receive)
    for case in ("X", "Z") if args.case == "both" else (args.case,):
        started = time.monotonic()
        probe = GraphProbe(args, interruption)
        try:
            interruption.deferred = False
            if interruption.signum is not None:
                raise CANARY["Interrupted"]
            result = run_case(probe, case)
        except CANARY["Interrupted"]:
            result = {"status": "fail", "case": case, "detail": "Operator interruption"}
        except CANARY["Blocked"] as error:
            result = {"status": "blocked", "case": case, "detail": str(error)}
        except subprocess.CalledProcessError as error:
            result = {"status": "fail", "case": case,
                      "detail": f"{error.cmd[0]} exit {error.returncode}: {(error.stderr or error.stdout).strip()}"}
        except Exception as error:
            result = {"status": "fail", "case": case, "detail": f"{type(error).__name__}: {error}"}
        finally:
            interruption.deferred = True
        result["totalSeconds"] = round(time.monotonic() - started, 3)
        probe.save("result", result)
        print(json.dumps(result, indent=2), flush=True)
        if result["status"] != "preflight-pass":
            return 2 if result["status"] in ("blocked", "review-required") else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
