"""Exercise a built gateway with two synthetic upstreams. Uses only loopback and a temporary HOME."""
import http.client
import json
import os
import selectors
import shlex
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

VERSION = "2025-11-25"


def upstream(account, count):
    if len(sys.argv) > 4:
        marker = Path(sys.argv[4])
        with marker.open("a") as log:
            log.write("start\n")
    for line in sys.stdin:
        request = json.loads(line)
        if "id" not in request:
            continue
        method = request["method"]
        reply = {"jsonrpc": "2.0", "id": request["id"]}
        if method == "initialize":
            reply["result"] = {"protocolVersion": VERSION, "capabilities": {"tools": {}},
                               "serverInfo": {"name": account, "version": "1"}}
        elif method == "tools/list":
            reply["result"] = {"tools": [{"name": f"lookup_{i}", "inputSchema": {"type": "object"}}
                                         for i in range(count)]}
        elif method == "tools/call":
            if account == "crash":
                if request["params"]["name"] == "lookup_1":
                    reply["result"] = {"isError": True, "content": [{"type": "text", "text": "fixture error"}]}
                    print(json.dumps(reply), flush=True)
                    continue
                with marker.open("a") as log:
                    log.write("call\n")
                if marker.read_text().count("start") == 1:
                    sys.exit(17)
            reply["result"] = {"content": [{"type": "text", "text": account}]}
        else:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        print(json.dumps(reply), flush=True)


def http_session(conn, session_headers=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
               "MCP-Protocol-Version": VERSION}

    def http_rpc(message):
        conn.request("POST", "/mcp", json.dumps(message), headers)
        response = conn.getresponse()
        if response.getheader("Mcp-Session-Id"):
            headers["Mcp-Session-Id"] = response.getheader("Mcp-Session-Id")
            if session_headers is not None:
                session_headers.update(headers)
        body = response.read().decode()
        if "id" not in message:
            assert response.status == 202, (response.status, body[:200])
            return
        assert response.status == 200, (response.status, body[:200])
        if "text/event-stream" in response.getheader("Content-Type", ""):
            return next(obj for line in body.splitlines() if line.startswith("data:")
                        for obj in [json.loads(line[5:])] if "id" in obj)
        return json.loads(body)

    return http_rpc


def check_tool_access(send, name, expected_account, request_id):
    reply = send({"jsonrpc": "2.0", "id": request_id, "method": "tools/call",
                  "params": {"name": name, "arguments": {}}})
    assert reply["id"] == request_id, reply
    if expected_account is None:
        assert "error" in reply or reply["result"].get("isError"), reply
    else:
        assert reply["result"]["content"][0]["text"] == expected_account, reply


def exercise(send, calls, count, version):
    def rpc(idx, method, params):
        message = {"jsonrpc": "2.0", "method": method, "params": params}
        if idx is not None:
            message["id"] = idx
        reply = send(message)
        if idx is not None:
            assert reply["id"] == idx and "result" in reply, reply
            return reply["result"]

    info = rpc(1, "initialize", {"protocolVersion": VERSION, "capabilities": {},
                                 "clientInfo": {"name": "smoke", "version": "1"}})
    assert info["protocolVersion"] == VERSION, info
    assert info["serverInfo"]["version"] == version, info["serverInfo"]
    rpc(None, "notifications/initialized", {})
    names = set()
    params = {}
    cursors = set()
    while True:
        page = rpc(2, "tools/list", params)
        for tool in page["tools"]:
            assert tool["name"] not in names, "duplicate tool"
            names.add(tool["name"])
        if not page.get("nextCursor"):
            break
        assert page["nextCursor"] not in cursors, "repeated cursor"
        cursors.add(page["nextCursor"])
        params = {"cursor": page["nextCursor"]}
    expected = {f"{account}__lookup_{i}" for account in ("work", "home") for i in range(count) if i != 1}
    assert names == expected, sorted(names ^ expected)[:5]
    timings = []
    for i in range(calls):
        account = "work" if i % 2 == 0 else "home"
        start = time.monotonic_ns()
        result = rpc(i + 3, "tools/call", {"name": f"{account}__lookup_0", "arguments": {}})
        timings.append((time.monotonic_ns() - start) / 1000)
        assert result["content"][0]["text"] == account, result
    print(f"{len(names)} tools, {calls} calls, median {statistics.median(timings):.0f} µs, "
          f"p95 {sorted(timings)[(calls * 95 - 1) // 100]:.0f} µs", flush=True)


def check_stdio_shutdown(binary, root, env, text):
    config = root / "lifecycle.toml"
    for watch in (False, True):
        config.write_text("[gateway]\nhot_reload = " + str(watch).lower() + "\n")
        with subprocess.Popen([binary, "stdio", "--config", config], cwd=root, env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0) as proc:
            try:
                with selectors.DefaultSelector() as sel:
                    sel.register(proc.stdout, selectors.EVENT_READ)

                    def send(idx, method, params):
                        message = {"jsonrpc": "2.0", "method": method, "params": params}
                        if idx:
                            message["id"] = idx
                        proc.stdin.write(json.dumps(message).encode() + b"\n")

                    def receive():
                        assert sel.select(timeout=6), "No reply from stdio client"
                        return json.loads(proc.stdout.readline())

                    send(1, "initialize", {"protocolVersion": VERSION, "capabilities": {},
                                           "clientInfo": {"name": "test", "version": "1"}})
                    assert receive()["id"] == 1
                    send(None, "notifications/initialized", {})
                    send(2, "tools/list", {})
                    assert receive()["result"]["tools"] == []
                    config.write_text(text.replace("debug = true", "debug = false"))
                    if watch:
                        assert receive()["method"] == "notifications/tools/list_changed"
                        send(3, "tools/list", {})
                        assert receive()["result"]["tools"]
                    else:
                        assert not sel.select(timeout=.55), "Reload was disabled"
                        send(3, "tools/list", {})
                        assert receive()["result"]["tools"] == []
                    # Simulate a client that abandoned output but still holds stdin open.
                    sel.unregister(proc.stdout)
                    proc.stdout.close()
                    send(4, "tools/list", {})
                    assert proc.wait(timeout=4) == 0
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)
    print("Empty catalog, disabled reload and broken output pipe passed", flush=True)


def check_crash(binary, root, env):
    config = root / "crash.toml"
    for auto_restart, reload in [(True, False), (False, False), (True, True), (False, True)]:
        marker = root / f"crash-{auto_restart}-{reload}.log"
        args = [str(Path(__file__).resolve()), "--upstream", "crash", "2", str(marker)]
        config.write_text(f"""
[gateway]
hot_reload = {str(reload).lower()}
[servers.local]
transport = "stdio"
command = {json.dumps(sys.executable)}
args = {json.dumps(args)}
auto_restart = {str(auto_restart).lower()}
""")
        with subprocess.Popen([binary, "stdio", "--config", config], cwd=root, env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0) as proc:
            try:
                with selectors.DefaultSelector() as sel:
                    sel.register(proc.stdout, selectors.EVENT_READ)

                    def rpc(idx, method, params):
                        msg = {"jsonrpc": "2.0", "method": method, "params": params}
                        if idx:
                            msg["id"] = idx
                        proc.stdin.write(json.dumps(msg).encode() + b"\n")
                        if idx:
                            while sel.select(timeout=5):
                                obj = json.loads(proc.stdout.readline())
                                if obj.get("id") == idx:
                                    return obj["result"]
                                assert obj["method"].startswith("notifications/")
                            raise TimeoutError(method)

                    rpc(1, "initialize", {"protocolVersion": VERSION, "capabilities": {},
                                          "clientInfo": {"name": "test", "version": "1"}})
                    rpc(None, "notifications/initialized", {})
                    call = {"name": "local__lookup_0", "arguments": {}}
                    ordinary = rpc(7, "tools/call", {"name": "local__lookup_1", "arguments": {}})
                    assert ordinary["isError"] and ordinary["content"][0]["text"] == "fixture error"
                    assert marker.read_text().splitlines() == ["start"]
                    failed = rpc(2, "tools/call", call)
                    assert failed.get("isError"), "Lost connection reported success"
                    assert "before retrying" in failed["content"][0]["text"]
                    deadline = time.monotonic() + 4
                    while True:
                        tools = rpc(3, "tools/list", {})["tools"]
                        events = marker.read_text().splitlines()
                        if auto_restart and events == ["start", "call", "start"] and tools:
                            break
                        if not auto_restart and not tools:
                            break
                        if time.monotonic() >= deadline:
                            raise AssertionError((auto_restart, events, len(tools)))
                        time.sleep(.06)
                    if auto_restart:
                        assert rpc(4, "tools/call", call)["content"][0]["text"] == "crash"
                        assert marker.read_text().splitlines() == ["start", "call", "start", "call"]
                    else:
                        assert marker.read_text().splitlines() == ["start", "call"]
                    proc.stdin.close()
                    assert proc.wait(timeout=4) == 0
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)
    print("Child exit, automatic recovery, opt-out and no replay passed", flush=True)


def check_command_paths(binary, root):
    """Use only fixtures, with the small PATH inherited from a desktop launcher."""
    home = root / "Mac home"
    local = home / ".local/bin"
    chosen = home / "selected tools"
    local.mkdir(parents=True)
    chosen.mkdir()
    name = "linetap-test-connector"
    config = home / "commands.toml"
    minimal = "/usr/bin:/bin:/usr/sbin:/sbin"
    for directory, count in [(local, 1), (chosen, 2)]:
        # A launcher and a second command test both initial lookup and child PATH.
        for program, command in [(name, ["linetap-test-helper"]),
                                 ("linetap-test-helper", [sys.executable, str(Path(__file__).resolve()),
                                                       "--upstream", "demo", str(count)])]:
            tool = directory / program
            tool.write_text("#!/bin/sh\nexec " + shlex.join(command) + "\n")
            tool.chmod(0o755)

    def check(command, expected, override=None, path=minimal):
        cfg = f'[servers.demo]\ntransport = "stdio"\ncommand = {json.dumps(command)}\n'
        if override is not None:
            cfg += f"[servers.demo.env]\nPATH = {json.dumps(override)}\n"
        config.write_text(cfg)
        p = subprocess.run([binary, "inspect", "--connect", "--config", config], cwd=home,
                           env={"HOME": str(home), "PATH": path}, text=True,
                           capture_output=True, timeout=10)
        if expected:
            assert p.returncode == 0 and f"Tools: {expected} active" in p.stdout, (command, p.stdout, p.stderr)
        else:
            assert p.returncode != 0 and "not found or not executable" in p.stdout, p.stdout

    if sys.platform == "darwin":
        check(name, 1)
        check(str(local / name), 1)
    check(name, 2, "${HOME}/selected tools:" + minimal)
    check(name, 2, path=str(chosen) + ":" + minimal)
    check(name, 0, minimal, str(chosen) + ":" + minimal)
    check("not-installed-linetap", 0)
    print("Local commands, explicit PATH and missing-command recovery passed", flush=True)


def smoke(binary, count, calls, root):
    check_command_paths(binary, root)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = root / "demo.toml"
    text = f"[gateway]\nport = {port}\nhot_reload = true\ndebug = true\n"
    for account in ["work", "home"]:
        args = [str(Path(__file__).resolve()), "--upstream", account, str(count), str(root / f"{account}.started")]
        text += f'''
[servers.{account}]
transport = "stdio"
command = {json.dumps(sys.executable)}
args = {json.dumps(args)}
account = "{account}"
[servers.{account}.filters]
deny_tools = ["lookup_1"]
'''
    config.write_text(text)
    env = {"HOME": str(root), "PATH": os.environ["PATH"]}
    reported = subprocess.check_output([binary, "--version"], cwd=root, env=env, text=True, timeout=6)
    name, version = reported.split()
    assert name == "linetap"
    inspect = [binary, "inspect", "--config", config]
    offline = subprocess.run(inspect, cwd=root, env=env, capture_output=True, text=True, timeout=6)
    assert offline.returncode == 0 and not list(root.glob("*.started")), "offline inspection started a server"
    assert "not measured" in offline.stdout and "Active context: 0" not in offline.stdout, offline.stdout
    for invalid in [("--host", "unavailable.invalid"), ("--host",), ("--port", "0"),
                    ("--port", "65536"), ("--port", "abc"), ("--port",)]:
        rejected = subprocess.run([*inspect, *invalid], cwd=root, env=env, capture_output=True,
                                  text=True, timeout=6)
        assert rejected.returncode == 2 and invalid[0] in rejected.stderr, invalid
    # An option value is never consent to launch a command.
    (root / "--connect").write_text(text)
    literal = subprocess.run([binary, "inspect", "--config", "--connect"], cwd=root, env=env,
                             capture_output=True, text=True, timeout=6)
    assert literal.returncode == 0 and not list(root.glob("*.started")), "config name triggered discovery"
    live = subprocess.run([*inspect, "--connect"], cwd=root, env=env, capture_output=True, text=True, timeout=15)
    assert live.returncode == 0 and len(list(root.glob("*.started"))) == 2, live.stdout
    assert f"Tools: {2 * (count - 1)} active, 2 filtered" in live.stdout, live.stdout
    assert live.stdout.count("Connected") == 2, live.stdout
    problem = root / "offline.toml"
    problem.write_text('[servers.unavailable]\ntransport = "stdio"\ncommand = "linetap-nonexistent-fixture"\n')
    failed = subprocess.run([binary, "inspect", "--config", problem, "--connect"],
                            cwd=root, env=env, capture_output=True, text=True, timeout=6)
    assert failed.returncode != 0 and "unavailable" in failed.stdout and "Error" in failed.stdout, failed.stdout
    print("Offline inspection, live inventory and failing connector passed", flush=True)
    broken = root / "broken.toml"
    broken.write_text("[gateway\ninvalid = true\n")
    client = root / "client.json"
    client.write_text(json.dumps({"mcpServers": {"demo": {"command": "local-example"}}}))
    before = broken.read_bytes()
    imported = subprocess.run([binary, "import", "--from", "claude", "--file", client,
                               "--out", broken, "--write"], cwd=root, env=env, capture_output=True, timeout=5)
    assert imported.returncode != 0 and broken.read_bytes() == before, "overwrote malformed config"
    check_stdio_shutdown(binary, root, env, text)
    check_crash(binary, root, env)
    for mode in ["stdio", "serve"]:
        print(mode, flush=True)
        with (root / f"{mode}.log").open("w") as log, subprocess.Popen(
            [binary, mode, "--config", config, "--debug"], cwd=root, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, bufsize=0,
        ) as proc:
            try:
                if mode == "stdio":
                    with selectors.DefaultSelector() as sel:
                        sel.register(proc.stdout, selectors.EVENT_READ)

                        def stdio(message):
                            proc.stdin.write(json.dumps(message).encode() + b"\n")
                            if "id" in message:
                                while sel.select(timeout=10):
                                    reply = json.loads(proc.stdout.readline())
                                    if "id" in reply:
                                        return reply
                                    assert reply["method"].startswith("notifications/")
                                raise TimeoutError("No response from stdio")

                        exercise(stdio, min(calls, 16), count, version)
                        config.write_text("[gateway\ninvalid = true\n")
                        assert not sel.select(timeout=.45), "Malformed config changed the tool list"
                        retained = stdio({"jsonrpc": "2.0", "id": 98, "method": "tools/call",
                                          "params": {"name": "work__lookup_0", "arguments": {}}})
                        assert retained["result"]["content"][0]["text"] == "work"
                        for change, expected in [(text.replace("lookup_1", "lookup_0", 1), False), (text, True)]:
                            pending = root / "next.toml"
                            pending.write_text(change)
                            pending.replace(config)
                            assert sel.select(timeout=4), "Idle stdio client missed catalog change"
                            notice = json.loads(proc.stdout.readline())
                            assert notice.get("method") == "notifications/tools/list_changed", notice
                            page = stdio({"jsonrpc": "2.0", "id": 99, "method": "tools/list", "params": {}})
                            names = {t["name"] for t in page["result"]["tools"]}
                            assert ("work__lookup_0" in names) == expected
                            assert ("work__lookup_1" in names) != expected
                        print("Idle stdio notification and immediate re-list passed", flush=True)
                        proc.stdin.close()
                        assert proc.wait(timeout=8) == 0
                else:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                    deadline = time.monotonic() + 12
                    while True:
                        try:
                            conn.connect()
                            break
                        except ConnectionRefusedError:
                            if proc.poll() is not None or time.monotonic() > deadline:
                                raise
                            time.sleep(.05)
                    headers = {}
                    http_rpc = http_session(conn, headers)
                    exercise(http_rpc, calls, count, version)
                    conn.request("GET", "/health")
                    health = json.loads(conn.getresponse().read())
                    assert health["version"] == version, health
                    conn.request("GET", "/api/debug/profile")
                    profile = json.loads(conn.getresponse().read())
                    syncs = sum(op["count"] for op in profile["ops"] if op["op"] == "http.catalog_sync")
                    print(f"catalog syncs {syncs}, gateway RSS {profile['rss']['gateway_rss_kb']} KiB")
                    assert syncs == 0, "ordinary calls should never rebuild the catalog"
                    # Keep a dedicated notification stream open. Polling tools/list
                    # would hide the bug where no idle client learns of changes.
                    events = http.client.HTTPConnection("127.0.0.1", port, timeout=6)
                    events.request("GET", "/mcp", headers=headers)
                    stream = events.getresponse()
                    assert stream.status == 200 and "text/event-stream" in stream.getheader("Content-Type")
                    # The same session must see a real catalog edit and then recovery.
                    changed = text.replace("lookup_1", "lookup_0", 1).replace(
                        "[gateway]", '[gateway]\nendpoint = "/next"\nhost = "localhost"')
                    for change, expected in [(changed, False), (text, True)]:
                        pending = root / "next.toml"
                        pending.write_text(change)
                        pending.replace(config)
                        while True:
                            line = stream.readline()
                            assert line, "HTTP change stream closed early"
                            if line.startswith(b"data:") and json.loads(line[5:]).get("method") == "notifications/tools/list_changed":
                                break
                        page = http_rpc({"jsonrpc": "2.0", "id": calls + 4, "method": "tools/list", "params": {}})
                        names = {t["name"] for t in page["result"]["tools"]}
                        assert ("work__lookup_0" in names) == expected
                        assert ("work__lookup_1" in names) != expected
                        check_tool_access(http_rpc, "work__lookup_0", "work" if expected else None, calls + 5)
                        check_tool_access(http_rpc, "home__lookup_0", "home", calls + 6)
                        conn.request("GET", "/api/status")
                        status = json.loads(conn.getresponse().read())
                        assert status["version"] == version, status["version"]
                        assert status["endpoint"] == f"http://127.0.0.1:{port}/mcp", status["endpoint"]
                        assert status["restart_required"] is (not expected)
                    conn.request("GET", "/api/debug/profile")
                    profile = json.loads(conn.getresponse().read())
                    conn.request("DELETE", "/mcp", headers=headers)
                    deleted = conn.getresponse()
                    assert deleted.status in (200, 202, 204), deleted.status
                    deleted.read()
                    assert not stream.read().strip(), "stream remained open after session deletion"
                    events.close()
                    print("Idle HTTP notification and session close passed", flush=True)
                    sync = next(op for op in profile["ops"] if op["op"] == "http.catalog_sync")
                    print(f"Live filter change and restore passed, catalog sync {sync['avg_us']} µs, "
                          f"{sync['avg_allocs']} allocations on average")
                    conn.close()
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=5)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Smoke checks require Python assertions")
    if sys.argv[1:2] == ["--upstream"]:
        upstream(sys.argv[2], int(sys.argv[3]))
    else:
        with tempfile.TemporaryDirectory(prefix="linetap-smoke-") as tmp:
            smoke(Path(sys.argv[1]).resolve(), int(sys.argv[2]) if len(sys.argv) > 2 else 32,
                  int(sys.argv[3]) if len(sys.argv) > 3 else 64, Path(tmp))
