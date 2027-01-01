"""Replace one local connector while a request is running. All data is synthetic."""
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "2025-11-25"


class Connector(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if "id" not in request:
            self.send_response(202)
            self.end_headers()
            return
        method = request["method"]
        account = self.path.strip("/")
        reply = {"jsonrpc": "2.0", "id": request["id"]}
        if method == "initialize":
            reply["result"] = {"protocolVersion": VERSION, "capabilities": {"tools": {}, "resources": {}, "prompts": {}},
                               "serverInfo": {"name": account, "version": "1"}}
        elif method == "tools/list":
            reply["result"] = {"tools": [{"name": name, "inputSchema": {"type": "object"}}
                                         for name in ("current", account)]}
        elif method == "resources/list":
            reply["result"] = {"resources": [{"name": "record", "uri": "fixture://docs/record"}]}
        elif method == "resources/templates/list":
            reply["result"] = {"resourceTemplates": []}
        elif method == "prompts/list":
            reply["result"] = {"prompts": [{"name": "draft"}]}
        elif method in ("tools/call", "resources/read", "prompts/get"):
            self.server.calls.append(account)
            if account == "first":
                self.server.started.set()
                self.server.release.wait(12)
                if self.server.expire and len(self.server.calls) == 1:
                    self.send_error(404, "Session expired")
                    return
            content = {"type": "text", "text": account}
            if method == "tools/call":
                reply["result"] = {"content": [content]}
            elif method == "resources/read":
                reply["result"] = {"contents": [{"uri": "fixture://docs/record", "text": account}]}
            else:
                reply["result"] = {"messages": [{"role": "user", "content": content}]}
        else:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        body = json.dumps(reply).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        if account == "added" and method == "prompts/list":
            self.server.reconnected.set()


def stdio_connector(port, account):
    # The shared fixture on loopback controls exactly when the child can reply.
    for line in sys.stdin:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
        try:
            conn.request("POST", "/" + account, line)
            data = conn.getresponse().read()
            if data:
                print(data.decode(), flush=True)
        finally:
            conn.close()


def run(binary, root, server, transport, method, params, replace=True):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = root / "gateway.toml"

    def configure(account, add=False):
        pending = root / "pending.toml"
        settings = f'[gateway]\nport = {port}\nhot_reload = true\n[servers.docs]\ntransport = "{transport}"\n'
        if transport == "stdio":
            args = [str(Path(__file__).resolve()), "--child", str(server.server_port), account]
            settings += f'command = {json.dumps(sys.executable)}\nargs = {json.dumps(args)}\n'
        else:
            settings += f'url = "http://127.0.0.1:{server.server_port}/{account}"\n'
        if add:
            # The watcher connects new servers after it replaces changed ones.
            # The added server gives us a barrier without guessing a sleep duration.
            settings += f'[servers.extra]\ntransport = "http"\nurl = "http://127.0.0.1:{server.server_port}/added"\n'
        pending.write_text(settings)
        pending.replace(config)

    configure("first")
    env = {"HOME": str(root), "PATH": os.environ["PATH"], "HEMOGOBLIN_TOKEN_FILE": str(root / "accounts.json")}
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    headers = {"MCP-Protocol-Version": VERSION, "Content-Type": "application/json",
               "Accept": "application/json, text/event-stream"}

    def request(idx, method, params):
        msg = {"jsonrpc": "2.0", "method": method, "params": params}
        if idx is not None:
            msg["id"] = idx
        conn.request("POST", "/mcp", json.dumps(msg), headers)

    def receive(idx, expect_error=False):
        res = conn.getresponse()
        if res.getheader("Mcp-Session-Id"):
            headers["Mcp-Session-Id"] = res.getheader("Mcp-Session-Id")
        data = res.read().decode()
        if idx is None:
            assert res.status == 202
            return
        assert res.status == 200, res.status
        if "text/event-stream" in res.getheader("Content-Type", ""):
            messages = [json.loads(line[5:]) for line in data.splitlines() if line.startswith("data:")]
            reply = next(obj for obj in messages if obj.get("id") == idx)
        else:
            reply = json.loads(data)
        assert reply["id"] == idx
        return reply["error" if expect_error else "result"]

    with (root / "gateway.log").open("w") as log, subprocess.Popen(
        [binary, "serve", "--config", config, "--debug"], cwd=root, env=env,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=log,
    ) as proc:
        try:
            deadline = time.monotonic() + 8
            while True:
                try:
                    conn.connect()
                    break
                except ConnectionRefusedError:
                    if proc.poll() is not None or time.monotonic() > deadline:
                        raise
                    time.sleep(.03)
            request(1, "initialize", {"protocolVersion": VERSION, "capabilities": {},
                                      "clientInfo": {"name": "test", "version": "1"}})
            receive(1)
            request(None, "notifications/initialized", {})
            receive(None)
            request(2, "tools/list", {})
            assert {t["name"] for t in receive(2)["tools"]} == {"docs__current", "docs__first"}
            call = {"name": "docs__current", "arguments": {}}
            request(3, method, params)
            assert server.started.wait(4)
            active = "second" if replace else "first"
            configure(active, add=True)
            assert server.reconnected.wait(6), "The config watcher stalled during the pending call"
            server.release.set()
            original = receive(3, expect_error=replace and method != "tools/call")
            # An expired session may retry once on the same connection, never on its replacement.
            initial_calls = ["first", "first"] if server.expire and not replace else ["first"]
            assert server.calls == initial_calls, (method, server.calls)
            request(4, "tools/list", {})
            tools = {t["name"] for t in receive(4)["tools"]}
            assert {name for name in tools if name.startswith("docs__")} == {"docs__current", f"docs__{active}"}
            request(5, "tools/call", call)
            assert receive(5)["content"][0]["text"] == active, "Old response replaced the new connector"
            assert server.calls == initial_calls + [active], "A tool call was replayed"
            if replace:
                if method == "tools/call":
                    assert original.get("isError")
                assert "connection changed" in json.dumps(original) and "first" not in json.dumps(original)
            else:
                assert original["content"][0]["text"] == "first", "Unrelated edit discarded a valid response"
            conn.request("GET", "/api/debug/profile")
            profile = json.loads(conn.getresponse().read())
            ops = {op["op"]: op for op in profile["ops"]}
            assert ops.get("dispatch.replaced", {}).get("errors", 0) == int(replace)
            assert ops["http.request"]["errors"] == int(replace)
            scenario = "replacement" if replace else "unrelated edit"
            print(transport, method, "404" if server.expire else "200", scenario, "passed", flush=True)
        finally:
            server.release.set()
            conn.close()
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=5)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Use Python with assertions enabled")
    if sys.argv[1] == "--child":
        stdio_connector(int(sys.argv[2]), sys.argv[3])
        sys.exit(0)
    with ThreadingHTTPServer(("127.0.0.1", 0), Connector) as server:
        server.started = threading.Event()
        server.release = threading.Event()
        server.reconnected = threading.Event()
        server.calls = []
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for transport, expire in [("http", True), ("http", False), ("stdio", False)]:
                server.expire = expire
                for method, params, replace in [
                    ("tools/call", {"name": "docs__current", "arguments": {}}, True),
                    ("tools/call", {"name": "docs__current", "arguments": {}}, False),
                    ("resources/read", {"uri": "fixture://docs/record"}, True),
                    ("prompts/get", {"name": "docs__draft", "arguments": {}}, True),
                ]:
                    server.started.clear()
                    server.reconnected.clear()
                    server.release.clear()
                    server.calls.clear()
                    with tempfile.TemporaryDirectory() as tmp:
                        run(Path(sys.argv[1]).resolve(), Path(tmp), server, transport, method, params, replace)
        finally:
            server.shutdown()
            thread.join()
