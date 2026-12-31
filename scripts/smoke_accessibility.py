"""Run the native Mac dialog checks in an isolated build with a synthetic home."""
from pathlib import Path
import http.client
import json
import os
import sys
import platform
import shutil
import socket
import subprocess
import tempfile
import time

from smoke import check_tool_access, http_session

ROOT = Path(__file__).resolve().parents[1]


def check(root):
    if not (ROOT / "src/ui/app.blood").is_file():
        raise SystemExit(
            "smoke_accessibility.py is deprecated: the legacy Blood UI (src/ui/app.blood) "
            "was replaced by the native WKWebView + React shell. "
            "Run `make web-test`, `make smoke`, and `make test-login` instead."
        )
    for name in ("package.blood", "package.lock"):
        shutil.copy2(ROOT / name, root / name)
    for directory in ("native", "src"):
        shutil.copytree(ROOT / directory, root / directory)
    native = root / "native/macos_menu.m"
    source = native.read_text()
    hook = "int32_t hemo_macos_start_menu(void) {"
    if source.count(hook) != 1:
        raise RuntimeError("Missing native startup hook")
    probe = (ROOT / "scripts/smoke_accessibility.m").read_text()
    native.write_text(source.replace(hook, probe + "\n" + hook)
                      .replace("[gatewayMenu install];", """[gatewayMenu install];
        check_dialogs();
        if (getenv("HEMO_TEST_WIFI") || getenv("HEMO_TEST_ISSUE") || getenv("HEMO_TEST_SWITCH") ||
            (getenv("HEMO_TEST_PORT") && !strcmp(getenv("HEMO_TEST_PORT"), "menu"))) loginLaunch = YES;"""))
    # The isolated account test must never invoke the system browser.
    icon = root / "native/macos_icon.m"
    hook = "int32_t hemo_macos_open_url(const uint8_t *url, size_t len) {"
    if icon.read_text().count(hook) != 1:
        raise RuntimeError("Missing browser hook")
    icon.write_text(icon.read_text().replace(hook, hook + '\n    exit(52);'))
    # Intercept just the final pasteboard write. Never touch the desktop clipboard.
    app = root / "src/ui/app.blood"
    source = app.read_text()
    if source.count("copied = win.clipboard_write(text)") != 1 or source.count("let copied = false") != 1:
        raise RuntimeError("Missing clipboard hook")
    app.write_text(source.replace("copied = win.clipboard_write(text)", "copied = true")
                   .replace("let copied = false", 'std.sys.Stdio.eprintln("COPY ${std.json.encode(text)}")\n            let copied = false'))
    binary = root / "dialog-check"
    subprocess.run(["blood", "build", "--dev", "-o", binary], cwd=root, check=True, timeout=180)
    home = root / "home"
    home.mkdir()
    config = home / 'two "accounts".toml'
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config.write_text(f"[gateway]\nport = {port}\nhot_reload = false\n" + "".join(f"""
[servers.docs_{account}]
name = "Docs"
transport = "http"
url = "https://example.invalid/mcp"
account = "{account}"
enabled = false
""" for account in ("personal", "work")))
    env = {"HOME": str(home), "PATH": os.environ["PATH"],
           "HEMOGOBLIN_TOKEN_FILE": str(home / "fixture.json")}
    result = subprocess.run([binary.name, "ui", "--config", config.name], cwd=home, timeout=35,
                            env={**env, "PATH": str(root) + os.pathsep + env["PATH"]},
                            capture_output=True, text=True)
    if result.returncode or "Native dialog accessibility passed" not in result.stdout:
        raise RuntimeError(f"Window closed before the checks finished. {result.stderr}")
    print(result.stdout.strip())
    snippets = [json.loads(line[5:]) for line in result.stderr.splitlines() if line.startswith("COPY ")]
    remote, stdio, local = map(json.loads, snippets)
    url = remote["mcp"]["servers"]["hemogoblin"]["url"]
    if url != f"http://127.0.0.1:{port}/mcp":
        raise RuntimeError(f"Wrong client URL {url}")
    server = local["mcpServers"]["hemogoblin"]
    if (Path(server["command"]) != binary.resolve()
            or server["args"] != ["stdio", "--config", str(config.resolve())]):
        raise RuntimeError(f"Wrong local command {server}")
    assert stdio["mcp"]["servers"]["hemogoblin"]["command"] == [server["command"], *server["args"]]
    # Run from a different directory without the launcher's PATH. Only the
    # copied command and file argument can locate this synthetic tool.
    with config.open("a") as stream:
        stream.write(f"""
[servers.fixture]
transport = "stdio"
command = {json.dumps(sys.executable)}
args = [{json.dumps(str(ROOT / 'scripts/smoke.py'))}, "--upstream", "fixture", "2"]
[servers.fixture.filters]
deny_tools = ["lookup_1"]
""")
    requests = [
        {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25",
         "capabilities": {}, "clientInfo": {"name": "handoff", "version": "1"}}},
        {"method": "notifications/initialized", "params": {}},
        {"id": 2, "method": "tools/list", "params": {}},
    ]
    client = root / "client"
    client.mkdir()
    tools = client_tools(server, client, env, requests)
    if [tool["name"] for tool in tools] != ["fixture__lookup_0"]:
        raise RuntimeError("Copied configuration did not preserve the tool filter")
    print("Native HTTP URL and stdio launch with filtered tools passed")
    if "--opencode" in sys.argv:
        from smoke_opencode import check_opencode
        check_opencode(root, binary, config, env, snippets[:2])
    from smoke_account import check_account
    check_account(binary, root / "profile", port, requests)
    issue = root / "issue"
    issue.mkdir()
    cfg = issue / "accounts.toml"
    cfg.write_text(f"[gateway]\nport = {port}\nhot_reload = false\n" + "".join(f"""
[servers.{account}]
name = "Documents"
account = "{account}"
transport = "stdio"
command = {json.dumps(sys.executable if account == "personal" else str(issue / "restored"))}
args = {json.dumps([str(ROOT / "scripts/smoke.py"), "--upstream", account, "1"])}
""" for account in ("personal", "work")))
    subprocess.run([binary, "ui", "--config", cfg], cwd=issue, timeout=15, check=True,
                   env={**env, "HOME": str(issue), "HEMO_TEST_ISSUE": sys.executable})
    print("Menu opened the failed account and cleared after retry", flush=True)
    check_wifi(binary, root / "wifi", env)
    for mode in ("auto", "menu", "overview"):
        check_port_recovery(binary, root / mode, env, requests, mode)
    check_switch(binary, home, config, port, env, requests)
    tools = client_tools(server, client, env, requests)
    if [tool["name"] for tool in tools] != ["personal__lookup_0"]:
        raise RuntimeError("The account selection was lost on restart")
    print("Native login visibility, menu, close, existing and new clients, quit and stdio restart passed")


def client_tools(server, client, env, requests):
    response = subprocess.run([server["command"], *server["args"]], cwd=client, env=env,
                              input="".join(json.dumps({"jsonrpc": "2.0", **m}) + "\n" for m in requests),
                              capture_output=True, text=True, timeout=15, check=True)
    replies = [json.loads(line) for line in response.stdout.splitlines()]
    tools = next(r["result"]["tools"] for r in replies if r.get("id") == 2)
    return tools


def check_wifi(binary, home, env):
    from threading import Thread
    from http.server import ThreadingHTTPServer
    from smoke_reconnect import Connector
    from smoke import VERSION

    home.mkdir()
    with ThreadingHTTPServer(("127.0.0.1", 0), Connector, bind_and_activate=False) as upstream:
        upstream.server_bind()
        upstream.calls = []
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        config = home / "offline.toml"
        config.write_text(f"[gateway]\nstartup_timeout_ms = 500\ncall_timeout_ms = 900\nport = {port}\nhot_reload = false\ndebug = true\n" + "".join(f"""
[servers.{account}]
transport = "http"
url = "http://127.0.0.1:{upstream.server_port}/{account}"
auto_restart = {str(account == "work").lower()}
""" for account in ("work", "manual")))
        proc = subprocess.Popen([binary, "ui", "--config", config], cwd=home,
                                env={**env, "HOME": str(home), "HEMO_TEST_WIFI": "1"})
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
        deadline = time.monotonic() + 12
        thread = None
        try:
            while True:
                assert proc.poll() is None and time.monotonic() < deadline, "Gateway failed to start"
                try:
                    conn.connect()
                    break
                except ConnectionRefusedError:
                    time.sleep(.05)
            headers = {}
            send = http_session(conn, headers)
            send(dict(jsonrpc="2.0", id=1, method="initialize", params=dict(
                protocolVersion=VERSION, capabilities={}, clientInfo=dict(name="wifi", version="1"))))
            send(dict(jsonrpc="2.0", method="notifications/initialized", params={}))
            def tools():
                return sorted(t["name"] for t in send(dict(jsonrpc="2.0", id=2, method="tools/list", params={}))["result"]["tools"])
            assert tools() == []
            events = http.client.HTTPConnection("127.0.0.1", port, timeout=9)
            events.request("GET", "/mcp", headers=headers)
            stream = events.getresponse()
            assert stream.status == 200
            # Miss the first retry too. No edits, window interaction or client restart.
            time.sleep(1.5)
            upstream.server_activate()
            thread = Thread(target=upstream.serve_forever, daemon=True)
            thread.start()
            while True:
                line = stream.readline()
                assert line and time.monotonic() < deadline, "No catalog update after network returned"
                if line.startswith(b"data:") and json.loads(line[5:]).get("method") == "notifications/tools/list_changed":
                    available = tools()
                    if available:
                        break
            stream.close()
            events.close()
            assert available == ["work__current", "work__work"], available
            check_tool_access(send, "work__current", "work", 3)
            assert upstream.calls == ["work"]
            print("Offline startup, delayed network, auto_restart opt-out and same-client recovery passed", flush=True)
        finally:
            conn.close()
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=6)
            if thread:
                upstream.shutdown()
                thread.join()


def check_port_recovery(binary, home, env, requests, mode):
    home.mkdir()
    marker = home / "started"
    cfg = home / "server.toml"
    with socket.socket() as blocker:
        blocker.bind(("127.0.0.1", 0))
        blocker.listen()
        port = blocker.getsockname()[1]
        args = [str(ROOT / "scripts/smoke.py"), "--upstream", "work", "1", str(marker)]
        cfg.write_text(f"""
[gateway]
port = {port}
hot_reload = false
[servers.work]
transport = "stdio"
command = {json.dumps(sys.executable)}
args = {json.dumps(args)}
""")
        proc = subprocess.Popen([binary, "ui", "--config", cfg], cwd=home,
                                env={**env, "HOME": str(home), "HEMO_TEST_PORT": mode})
        deadline = time.monotonic() + 14
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)

        def wait():
            if proc.poll() is not None or time.monotonic() >= deadline:
                raise RuntimeError(f"Port recovery failed in {mode} (exit {proc.returncode})")
            time.sleep(.05)

        try:
            while not (home / "release").exists():
                wait()
            blocker.close()
            (home / "released").touch()
            while True:
                try:
                    conn.connect()
                    break
                except ConnectionRefusedError:
                    wait()
            send = http_session(conn)
            for message in requests[:2]:
                send({"jsonrpc": "2.0", **message})
            check_tool_access(send, "work__lookup_0", "work", 3)
            assert marker.read_text().splitlines() == ["start"], "Retry restarted the connector"
            conn.close()
            (home / "called").touch()
            assert proc.wait(timeout=5) == 0
            print(f"Port recovery via {mode} passed", flush=True)
        finally:
            conn.close()
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=5)


def check_switch(binary, home, config, port, env, requests):
    fixture = home / "delayed.py"
    fixture.write_text("""import sys, time, runpy
from pathlib import Path
deadline = time.monotonic() + 14
while not Path(__file__).with_name("discover").exists():
    if time.monotonic() >= deadline:
        sys.exit(3)
    time.sleep(.02)
sys.argv.pop(0)
runpy.run_path(sys.argv[0], run_name="__main__")
""")
    config.write_text(f"[gateway]\nport = {port}\nhot_reload = false\ndebug = true\n" + "".join(f"""
[servers.{account}]
name = "Documents"
account = "{account}"
transport = "stdio"
command = {json.dumps(sys.executable)}
args = [{json.dumps(str(fixture))}, {json.dumps(str(ROOT / 'scripts/smoke.py'))}, "--upstream", "{account}", "2"]
[servers.{account}.filters]
deny_tools = ["lookup_1"]
""" for account in ("work", "personal")))
    proc = subprocess.Popen([binary, "ui", "--config", config], cwd=home,
                            env={**env, "HEMO_TEST_SWITCH": "1"})
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    deadline = time.monotonic() + 26

    def wait_for_ui(stage):
        if proc.poll() is not None or time.monotonic() >= deadline:
            raise RuntimeError(f"Native switch check failed during {stage} (exit {proc.returncode})")
        time.sleep(.1)

    try:
        while True:
            try:
                conn.connect()
                break
            except ConnectionRefusedError:
                wait_for_ui("startup")
        headers = {}
        send = http_session(conn, headers)
        for message in requests[:2]:
            send({"jsonrpc": "2.0", **message})

        def names():
            page = send({"jsonrpc": "2.0", **requests[2]})
            return {t["name"] for t in page["result"]["tools"]}

        # Bound the wait even when discovery has made no progress.
        start = time.monotonic()
        assert names() == set()
        assert 3.8 <= time.monotonic() - start < 5, "startup deadline not honored"
        # A new client without a GET listener should get tools on its FIRST list.
        cold = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        early_headers = {}
        early = http_session(cold, early_headers)
        for message in requests[:2]:
            early({"jsonrpc": "2.0", **message})
        cold.request("POST", "/mcp", json.dumps({"jsonrpc": "2.0", **requests[2]}), early_headers)
        pending = cold.getresponse()
        assert pending.status == 200 and "text/event-stream" in pending.getheader("Content-Type")
        health = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
        health.request("GET", "/health")
        assert json.loads(health.getresponse().read())["active_tools"] == 0
        health.close()
        # The earlier client gets an unsolicited update even after its wait expired.
        events = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        events.request("GET", "/mcp", headers=headers)
        stream = events.getresponse()
        assert stream.status == 200
        (home / "discover").touch()
        page = next(json.loads(line[5:]) for line in pending.read().splitlines() if line.startswith(b"data:"))
        assert {t["name"] for t in page["result"]["tools"]} == {"work__lookup_0", "personal__lookup_0"}
        cold.close()
        while True:
            line = stream.readline()
            assert line, "No notification after cold start"
            if line.startswith(b"data:") and json.loads(line[5:]).get("method") == "notifications/tools/list_changed":
                break
        stream.close()
        events.close()
        conn.request("GET", "/api/debug/profile")
        profile = json.loads(conn.getresponse().read())
        assert profile["rss"]["physical_footprint_kb"] > 0
        waits = next(op for op in profile["ops"] if op["op"] == "http.discovery_wait")
        assert waits["count"] == 2 and waits["max_us"] >= 3_800_000, waits
        print("Cold-start discovery, parallel health, bounded wait and late notification passed")
        while not (home / "login-hidden").exists():
            wait_for_ui("background login")
        while names() != {"work__lookup_0", "personal__lookup_0"}:
            wait_for_ui("initial catalog")
        check_tool_access(send, "work__lookup_0", "work", 3)
        (home / "client-ready").touch()
        while not (home / "switch-off").exists():
            wait_for_ui("switch activation")
        while names() != {"personal__lookup_0"}:
            wait_for_ui("updated catalog")
        check_tool_access(send, "work__lookup_0", None, 4)
        check_tool_access(send, "personal__lookup_0", "personal", 5)
        (home / "client-done").touch()
        while not (home / "window-hidden").exists():
            wait_for_ui("window close")
        def dashboard_work():
            conn.request("GET", "/api/debug/profile")
            operations = json.loads(conn.getresponse().read())["ops"]
            return {op["op"]: op["count"] for op in operations
                    if op["op"] in ("ui.draw", "ui.flush_actions")}

        before = dashboard_work()
        assert before.get("ui.draw", 0) > 0
        check_tool_access(send, "personal__lookup_0", "personal", 6)
        conn.close()
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        send = http_session(conn)
        for message in requests[:2]:
            send({"jsonrpc": "2.0", **message})
        assert names() == {"personal__lookup_0"}
        check_tool_access(send, "personal__lookup_0", "personal", 7)
        # Cover multiple dashboard sync intervals after real traffic.
        time.sleep(.8)
        assert dashboard_work() == before, "Hidden window copied traffic or drew the dashboard"
        print("Closed dashboard stayed idle across existing and new client calls")
        conn.close()
        (home / "background-done").touch()
        if proc.wait(timeout=5):
            raise RuntimeError("Native switch verification failed")
    finally:
        conn.close()
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)


if __name__ == "__main__":
    if platform.system() != "Darwin":
        raise SystemExit("This check needs an interactive macOS desktop")
    with tempfile.TemporaryDirectory(prefix="hemo dialog ") as tmp:
        check(Path(tmp))
