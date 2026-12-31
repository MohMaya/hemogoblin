"""Check the Overview clipboard text with a private OpenCode v2 terminal."""
import fcntl
import os
import pty
import re
import select
import shutil
import struct
import subprocess
import termios
import time


def check_panel(client, project, env, on_start):
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 125, 0, 0))
    try:
        proc = subprocess.Popen([client, "--standalone"], cwd=project, env=env,
                                stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
    finally:
        os.close(slave)
    screen = bytearray()
    opened = False
    deadline = time.monotonic() + 15
    try:
        on_start()
        while proc.poll() is None and time.monotonic() < deadline:
            if not select.select([master], [], [], .1)[0]:
                continue
            data = os.read(master, 65536)
            if not data:
                break
            screen.extend(data)
            text = re.sub(rb"\x1b\[[0-?]*[ -/]*[@-~]", b"", screen[-65536:])
            if not opened and b"ctrl+p" in text:
                os.write(master, b"/mcps")
                time.sleep(.2)
                os.write(master, b"\r")
                opened = True
            elif opened and re.search(rb"hemogoblin\s*Connected", text):
                return
        raise RuntimeError("OpenCode did not show hemogoblin as Connected in /mcps")
    finally:
        if proc.poll() is None:
            for key in (b"\x1b", b"/exit", b"\r"):
                os.write(master, key)
                time.sleep(.2)
            # Keep reading while the terminal restores its screen.
            end = time.monotonic() + 3
            while proc.poll() is None and time.monotonic() < end:
                if select.select([master], [], [], .1)[0] and not os.read(master, 65536):
                    break
        os.close(master)
        if proc.poll() is None:
            proc.terminate()
        proc.wait(timeout=5)


def check_opencode(root, binary, config, gateway_env, snippets):
    client = shutil.which("opencode")
    if not client:
        raise RuntimeError("Install OpenCode v2 to run make smoke-opencode")
    for mode, text in zip(("HTTP", "stdio"), snippets, strict=True):
        home = (root / mode).resolve()
        project = home / "project"
        project.mkdir(parents=True)
        (project / "opencode.json").write_text(text)
        env = {"HOME": str(home), "PATH": "/usr/local/bin:/usr/bin:/bin", "TERM": "xterm-256color",
               "OPENCODE_DISABLE_AUTOUPDATE": "1", "OPENCODE_DISABLE_MODELS_FETCH": "1",
               "OPENCODE_DISABLE_LSP_DOWNLOAD": "1", "OPENCODE_DISABLE_CLAUDE_CODE": "1",
               "HEMOGOBLIN_TOKEN_FILE": str(home / "fixture.json"), "NO_COLOR": "1"}
        for name in ("CONFIG", "DATA", "STATE", "CACHE"):
            env[f"XDG_{name}_HOME"] = str(home / name.lower())
        server = None
        # Start the client first. Waiting for a listening socket here hides
        # races between two apps launched together at login.
        def launch_desktop():
            nonlocal server
            if mode == "HTTP":
                server = subprocess.Popen([binary, "ui", "--config", config], cwd=home,
                                          env={**gateway_env, "HEMO_TEST_OPENCODE": "1"})

        try:
            check_panel(client, project, env, launch_desktop)
            if server is not None:
                if server.poll() is not None or not (home / "login-ready").exists():
                    raise RuntimeError("Hidden menu bar gateway did not become ready")
                print("OpenCode connected during concurrent desktop startup", flush=True)
            print(f"OpenCode /mcps connected via copied {mode} settings", flush=True)
        finally:
            if server is not None:
                server.terminate()
                server.wait(timeout=6)
