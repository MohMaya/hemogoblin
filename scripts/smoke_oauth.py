"""Local-only OAuth + MCP integration check. No provider account or browser required."""
import http.client
import json
import os
from pathlib import Path
import selectors
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs, urlencode


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, value, status=200):
        data = json.dumps(value).encode() if value is not None else b""
        self.send_response(status)
        if status == 401:
            self.send_header("WWW-Authenticate", 'Bearer realm="test"')
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        origin = self.server.origin
        path = urlsplit(self.path).path
        if path.startswith("/.well-known/oauth-protected-resource"):
            return self.send_json({"resource": origin + "/mcp", "authorization_servers": [origin]})
        if path == "/.well-known/oauth-authorization-server":
            return self.send_json({"issuer": origin, "authorization_endpoint": origin + "/authorize",
                                   "token_endpoint": origin + "/token", "response_types_supported": ["code"],
                                   "code_challenge_methods_supported": ["S256"],
                                   "token_endpoint_auth_methods_supported": ["none"]})
        self.send_json({}, 404)

    def do_POST(self):
        data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path == "/token":
            form = parse_qs(data.decode())
            if form.get("grant_type") == ["refresh_token"]:
                self.server.refreshes += 1
                if self.server.mode == "expired":
                    return self.send_json({"access_token": "renewed-red", "token_type": "Bearer", "expires_in": 3600})
                return self.send_json({"error": "invalid_grant"}, 400)
            if self.server.mode == "exchange-failed":
                return self.send_json({"error": "invalid_grant"}, 400)
            if form.get("code") != ["fixture-code"] or not form.get("code_verifier"):
                return self.send_json({"error": "invalid_request"}, 400)
            return self.send_json({"access_token": "fixture-" + self.server.choice,
                                   "token_type": "Bearer", "expires_in": 3600, "refresh_token": "fixture-refresh"})
        if self.path != "/mcp":
            return self.send_json({}, 404)
        if self.server.mode == "forbidden":
            return self.send_json({}, 403)
        if self.server.mode == "unavailable":
            return self.send_json({}, 503)
        identity = {"Bearer fixture-red": "red", "Bearer fixture-blue": "blue"}.get(self.headers.get("Authorization"))
        if self.server.mode == "expired" and identity == "red":
            return self.send_json({}, 401)
        if self.headers.get("Authorization") == "Bearer renewed-red":
            identity = "red"
        if identity is None:
            return self.send_json({}, 401)
        request = json.loads(data)
        if "id" not in request:
            return self.send_json(None, 202)
        method = request["method"]
        if method == "initialize":
            result = {"protocolVersion": request["params"]["protocolVersion"], "capabilities": {"tools": {}},
                      "serverInfo": {"name": "fixture", "version": "1"}}
        elif method == "tools/list":
            result = {"tools": [] if self.server.mode == "empty" else [{"name": identity, "inputSchema": {"type": "object"}}]}
        elif method == "tools/call":
            result = {"content": [{"type": "text", "text": identity}]}
        else:
            return self.send_json({"jsonrpc": "2.0", "id": request["id"],
                                   "error": {"code": -32601, "message": "Method not found"}})
        self.send_json({"jsonrpc": "2.0", "id": request["id"], "result": result})


def login(run, server, account, choice, mode):
    server.choice, server.mode = choice, mode
    with run("auth", "login", account, "--no-browser", pipe=True) as proc:
        try:
            deadline = time.monotonic() + 10
            output = b""
            with selectors.DefaultSelector() as selector:
                selector.register(proc.stderr, selectors.EVENT_READ)
                while time.monotonic() < deadline and selector.select(timeout=5):
                    chunk = os.read(proc.stderr.fileno(), 8192)
                    if not chunk:
                        break
                    output += chunk
                    if b"/authorize?" in output and output.endswith(b"\n"):
                        break
            link = next((s.strip() for s in output.decode().splitlines() if s.strip().startswith(server.origin + "/authorize?")), None)
            assert link, f"No local sign-in link (process status {proc.poll()})"
            fields = parse_qs(urlsplit(link).query)
            assert fields["code_challenge_method"] == ["S256"] and fields["client_id"] == ["fixture"]
            callback = urlsplit(fields["redirect_uri"][0])
            assert callback.hostname == "127.0.0.1" and callback.path == "/callback"
            params = {"state": fields["state"][0], "iss": server.origin}
            params.update({"error": "access_denied"} if mode == "denied" else {"code": "fixture-code"})
            conn = http.client.HTTPConnection("127.0.0.1", callback.port, timeout=5)
            conn.request("GET", callback.path + "?" + urlencode(params))
            response = conn.getresponse()
            html = response.read().decode()
            conn.close()
            _, err = proc.communicate(timeout=12)
            assert response.getheader("Cache-Control") == "no-store"
            assert response.getheader("Referrer-Policy") == "no-referrer"
            assert "Signed in to" not in html and "Connected" not in html
            assert ("Authorization received" in html) == (mode != "denied")
            assert ("Could not sign in" in html) == (mode == "denied")
            assert proc.returncode == (0 if mode in ("ok", "empty", "expired") else 1), mode
            assert (b"verified '" in err) == (mode in ("ok", "empty", "expired")), mode
            if mode == "empty":
                assert b"0 tool(s)" in err
            if mode == "forbidden":
                assert server.refreshes == 0, "Permission denial retried as expired session"
                assert b"permission" in err
            assert (b"did not connect" in err) == (mode == "unavailable")
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()


def check(binary, root, server):
    cfg = root / "local.toml"
    cfg.write_text("".join(f'''
[servers.{name}]
transport = "http"
url = "{server.origin}/mcp"
oauth_client_id = "fixture"
account = "{name}"
''' for name in ("work", "personal")))
    env = {"HOME": str(root), "PATH": os.environ["PATH"], "LINETAP_TOKEN_FILE": str(root / "accounts.json")}

    def run(*args, pipe=False):
        cmd = [binary, *args, "--config", str(cfg)]
        if pipe:
            return subprocess.Popen(cmd, cwd=root, env=env, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
        return subprocess.run(cmd, cwd=root, env=env, capture_output=True, timeout=12)

    assert b"--no-browser" in run("--help").stdout
    def verify(expected):
        server.mode = "ok"
        status = run("auth", "status")
        assert status.returncode == 0
        assert {line.split()[0] for line in status.stdout.decode().splitlines() if "Authenticated" in line} == set(expected)
        messages = [
            {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {},
                                                         "clientInfo": {"name": "test", "version": "1"}}},
            {"method": "notifications/initialized", "params": {}},
            {"id": 2, "method": "tools/list", "params": {}},
        ]
        names = [f"{account}__{identity}" for account, identity in expected.items()]
        for i, name in enumerate(names, 3):
            messages.append({"id": i, "method": "tools/call", "params": {"name": name, "arguments": {}}})
        payload = "".join(json.dumps(dict(m, jsonrpc="2.0")) + "\n" for m in messages)
        result = subprocess.run([binary, "stdio", "--config", cfg], cwd=root, env=env,
                                capture_output=True, input=payload.encode(), timeout=12)
        assert result.returncode == 0
        replies = [json.loads(line) for line in result.stdout.splitlines()]
        results = {r["id"]: r["result"] for r in replies if "id" in r}
        assert {tool["name"] for tool in results[2]["tools"]} == set(names)
        for i, identity in enumerate(expected.values(), 3):
            assert results[i]["content"][0]["text"] == identity

    login(run, server, "work", "red", "ok")
    login(run, server, "personal", "blue", "ok")
    both = {"work": "red", "personal": "blue"}
    verify(both)
    for mode in ("denied", "exchange-failed"):
        login(run, server, "work", "blue", mode)
        verify(both)
    assert run("auth", "logout", "work").returncode == 0
    verify({"personal": "blue"})
    server.refreshes = 0
    login(run, server, "work", "red", "forbidden")
    login(run, server, "work", "red", "expired")
    assert server.refreshes == 1, "Expired session should refresh just once"
    verify(both)
    login(run, server, "work", "red", "empty")
    login(run, server, "work", "red", "unavailable")
    verify(both)
    print("OAuth passed: two accounts, routed calls, denial, failed exchange, logout, permissions, refresh and recovery")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Use Python with assertions enabled")
    with tempfile.TemporaryDirectory(prefix="linetap-oauth-") as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        server.origin = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            check(Path(sys.argv[1]).resolve(), Path(tmp), server)
        finally:
            server.shutdown()
            thread.join()
