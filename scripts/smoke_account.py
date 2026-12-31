"""Route two synthetic accounts through the actual Add account dialog."""
import http.client
import json
import os
import selectors
import subprocess
import threading
import time
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit

from smoke import check_tool_access, http_session
from smoke_oauth import Fixture, login


def check_account(binary, home, port, requests):
    home.mkdir()
    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as provider:
        provider.origin = f"http://127.0.0.1:{provider.server_port}"
        thread = threading.Thread(target=provider.serve_forever, daemon=True)
        thread.start()
        try:
            exercise(binary, home, port, requests, provider)
        finally:
            provider.shutdown()
            thread.join()


def exercise(binary, home, port, requests, provider):
    config = home / "accounts.toml"
    config.write_text(f"""[gateway]
port = {port}
[servers.docs]
name = "Documents"
transport = "http"
url = "{provider.origin}/mcp"
oauth_client_id = "fixture"
account = "Personal"
""")
    env = {"HOME": str(home), "PATH": os.environ["PATH"], "HEMOGOBLIN_TOKEN_FILE": str(home / "fixture.json")}

    def run(*args, pipe=True):
        return subprocess.Popen([binary, *args, "--config", config], cwd=home, env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)

    login(run, provider, "docs", "blue", "ok")
    provider.choice = "red"
    env["HEMO_TEST_ACCOUNT"] = "1"
    proc = run("ui")
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    deadline = time.monotonic() + 17
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(proc.stderr, selectors.EVENT_READ)
            while time.monotonic() < deadline and sel.select(timeout=17):
                line = proc.stderr.readline()
                if not line:
                    raise RuntimeError(f"Account window closed early ({proc.wait()})")
                if line.startswith(b"Account timeout"):
                    raise RuntimeError(line.decode())
                if line.startswith(b"COPY "):
                    url = urlsplit(json.loads(line[5:]))
                    break
            else:
                raise RuntimeError("No sign-in link")
        assert url.geturl().startswith(provider.origin + "/authorize?")
        fields = parse_qs(url.query)
        callback = urlsplit(fields["redirect_uri"][0])
        assert callback.hostname == "127.0.0.1" and callback.path == "/callback"
        (home / "copied").touch()
        while not (home / "closed").exists():
            assert time.monotonic() < deadline and proc.poll() is None
            time.sleep(.05)
        send = http_session(conn)
        for msg in requests[:2]:
            send({"jsonrpc": "2.0", **msg})
        check_tool_access(send, "docs__blue", "blue", 3)
        params = urlencode(dict(state=fields["state"][0], iss=provider.origin, code="fixture-code"))
        browser = http.client.HTTPConnection(callback.hostname, callback.port, timeout=5)
        browser.request("GET", callback.path + "?" + params)
        assert b"Authorization received" in browser.getresponse().read()
        browser.close()
        expected = {"docs__blue", "docs_work__red"}
        while True:
            tools = send({"jsonrpc": "2.0", **requests[2]})["result"]["tools"]
            if {tool["name"] for tool in tools} == expected:
                break
            assert time.monotonic() < deadline, "Second account did not connect"
            time.sleep(.1)
        check_tool_access(send, "docs_work__red", "red", 4)
        check_tool_access(send, "docs__blue", "blue", 5)
        (home / "verified").touch()
        assert proc.wait(timeout=5) == 0
    finally:
        conn.close()
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)
    payload = "".join(json.dumps({"jsonrpc": "2.0", **msg}) + "\n" for msg in requests)
    result = subprocess.run([binary, "stdio", "--config", config], input=payload, capture_output=True,
                            text=True, cwd=home, env=env, timeout=10, check=True)
    page = next(r["result"] for r in map(json.loads, result.stdout.splitlines()) if r.get("id") == 2)
    assert {t["name"] for t in page["tools"]} == expected
    print("Account link, cancel, retry, background sign-in, routing and restart passed", flush=True)
