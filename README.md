<div align="center">
  <img src="docs/assets/cover.svg" alt="Hemogoblin — One gateway for all your AI tools." width="100%" />

  <p>
    Connect your tools once. Choose which ones your AI apps can use.<br />
    Hemogoblin is an open-source MCP gateway built with <a href="https://github.com/anomalyco/blood">Blood</a>.
  </p>

  <p>
    <a href="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml"><img src="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/anomalyco/blood/releases/tag/v0.0.28"><img src="https://img.shields.io/badge/Blood-v0.0.28-e8605b.svg?style=flat-square" alt="Blood v0.0.28" /></a>
    <img src="https://img.shields.io/badge/platform-macOS%20Apple%20Silicon%20(Primary)-1c1c1c.svg?style=flat-square" alt="Primary target: macOS Apple Silicon (arm64)" />
    <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-242424.svg?style=flat-square" alt="MCP Streamable HTTP and stdio" />
  </p>

  <p>
    <a href="#install-on-mac">Install on Mac</a> ·
    <a href="#supported-platforms">Platforms</a> ·
    <a href="#measured-footprint">Footprint</a> ·
    <a href="#desktop-interface">Interface</a> ·
    <a href="#quickstart">Quickstart</a> ·
    <a href="#debug--profiling">Debug</a> ·
    <a href="#client-setup">Clients</a> ·
    <a href="#building-from-source">Build</a>
  </p>
</div>

---

## Install on Mac

Hemogoblin runs on Apple Silicon Macs with macOS 15 or later. The app includes the gateway. You can run it without installing Blood or using Terminal.

1. Open `Hemogoblin.dmg` and drag **Hemogoblin** onto **Applications**.
2. Eject the disk image. Open **Hemogoblin** from **Applications**.
3. Choose **Import from a client** or **Add manually**. Copy your client configuration from **Overview** once the app is in its permanent location.

If you opened Hemogoblin from the disk image, quit with ⌘Q before dragging it to Applications. HTTP works while the app is running. Copy local stdio settings after installation so the command still works when you eject the disk image.

**Closing the window keeps the gateway running.** Hemogoblin releases the window’s graphics resources and keeps your place. Use the Hemogoblin icon in the Mac menu bar to check the tool count, copy the MCP URL, or reopen the window. **Quit Hemogoblin** (⌘Q) stops the shared gateway.

If a server fails or needs sign-in, choose **Review Server Issue…** from the menu bar. Hemogoblin opens the first affected server in configuration order. Other connected servers stay available. Disabled servers don’t trigger this warning.

To update, choose **Quit Hemogoblin** in the menu bar before replacing the app in Applications. Open the replacement from the same location so clients that use the app’s path can still find it. Your settings live outside the app.

On first launch from Applications, Hemogoblin asks macOS to open it at login. Turn **Open at Login** off or on from the menu bar. If macOS needs approval, choose **Allow in Login Items…**. Hemogoblin respects changes made in System Settings.

For clients that support HTTP, use **Copy MCP URL** to share the running gateway. A client that starts before the gateway is online may need to reconnect. Clients configured for stdio still start their own process.

If a client connects during startup, the gateway waits up to four seconds for discovery before returning the available tools to streaming clients. It keeps the health endpoint responsive during that wait. Clients listening on the MCP event stream can receive catalog changes as more tools arrive. If a client only lists tools once and a server takes longer, refresh its tool list or reconnect. Debug mode records the wait under `http.discovery_wait`.

If another app is using the gateway port, Hemogoblin retries for about six seconds. Once the port is free, choose **Retry Gateway** from the menu bar if the gateway is still offline. Your clients keep the same address and connected servers keep running.

If you move the app after setup, copy the local stdio configuration again. Your saved connections live outside the app bundle.

The disk image is currently a local test build. A signed, notarized download is pending.

If a local server can’t start, open **Servers** and select it. Install the missing program and click **Retry**, or enter its full path and click **Save and run**. Leave out quotes and arguments, even for paths with spaces. Hemogoblin keeps the existing arguments and settings.

When Finder supplies only the standard system path, Hemogoblin also looks in `/opt/homebrew/bin`, `/usr/local/bin`, and `~/.local/bin`. A server’s own `PATH` takes precedence.

## Supported Platforms

| Tier | Platform | Notes |
| --- | --- | --- |
| **Primary** | **macOS 15+ on Apple Silicon (`arm64`)** | Native Metal/AppKit GPU UI, `target/Hemogoblin.app` bundle, zero-subprocess `proc_pid_rusage` RSS telemetry, primary CI gate (`macos-15`). |
| Secondary | Linux `x86_64` | Headless CLI/gateway + Wayland/X11 GPU UI when desktop libs are installed; `/proc/<pid>/status` RSS telemetry; secondary CI job (`ubuntu-24.04`). |
| Unsupported | Intel macOS (`x86_64`) | Cross-compile only per Blood `v0.0.28`. |

---

## Why Hemogoblin?

OpenCode, Cursor and VS Code can share one running set of servers through `http://127.0.0.1:7420/mcp`. Claude Desktop can use the same settings through stdio, which starts a separate Hemogoblin process.

Keep work and personal accounts connected side by side. Give each a distinct tool prefix so you can tell which account a call will use. Turn off tools you rarely need to keep their descriptions out of the shared catalog. Open Inspector to see which server handled a call and how long it took.

Both modes support local stdio servers and remote Streamable HTTP servers.

## Measured Footprint

In a local Apple Silicon release build with Blood `v0.0.28`, the executable measured **7.2 MiB**. With debug profiling enabled, the gateway used **13.1 MiB** of resident memory while routing requests between two synthetic stdio servers. That figure excludes the upstream processes and the desktop window.

The test alternated 2,000 HTTP tool calls across two accounts with 1,998 tools available. Median round-trip time was **87 µs** and the 95th percentile was **125 µs**. These measurements include local IPC. Real provider latency depends on the network and the service.

To repeat the measurement on macOS, run the following from the repository root.

```sh
make app
python3 scripts/smoke.py target/Hemogoblin.app/Contents/MacOS/hemogoblin 1000 2000
```

The account test runs a local OAuth provider. The reconnect test changes a connector during tool calls, resource reads, and prompt requests. Both use temporary directories and synthetic data.

```sh
python3 scripts/smoke_oauth.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
python3 scripts/smoke_reconnect.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
```

## Desktop Interface

Hemogoblin ships with a native GPU-rendered desktop UI built with Blood's `pkg/ui`, modeled on the OpenCode v2 / `anomalyco/hex` design language (216 pt deep sidebar, Dark & Light themes, tabular metrics, hairline dividers, and `⌘K` Quick-Find).

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-overview.png" alt="Hemogoblin first-run screen on macOS" width="100%" />
      <p align="center"><sub><strong>Overview</strong> — Import a server or add one manually, then copy the setup for your client.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-accounts.png" alt="Adding an account on macOS" width="100%" />
      <p align="center"><sub><strong>Accounts</strong> — Check the account label and tool prefix before opening your browser.</sub></p>
    </td>
  </tr>
</table>

| Pane | Purpose |
| --- | --- |
| **Overview** | KPI cards (Gateway RAM, Server RAM, Active Context, Routed Calls), unified endpoint switcher, reload error banner |
| **Servers** | Split list/detail for upstreams, telemetry strip, redacted config summary, stderr tail, enable switch, Restart, two-step Delete |
| **Tools & Context** | Context token budget bar, server filter pills, search, and live per-tool enable/disable toggles |
| **Inspector** | Real-time JSON-RPC feed (`All` / `OK` / `Errors`), search, Clear, timing & byte metadata, redacted payload previews |
| **Import** | Review and selectively import disabled servers from OpenCode (`opencode.jsonc`/`opencode.json`), Claude Desktop, Cursor, VS Code, and Antigravity |
| **Settings** | Namespace separator, hot-reload toggle, Dark/Light theme switcher, and About info |

*On Apple Silicon Macs, `hemogoblin` (or `target/Hemogoblin.app`) renders natively via Metal/AppKit. All six panes and the Quick Find, Add Server, and Add Account dialogs are also verified headlessly in CI via Blood's `ui.FakeShell` in [`tests/ui_tests.blood`](tests/ui_tests.blood).*

### Using work and personal accounts

Open **Servers**, select an HTTP server that supports OAuth, then choose **Add account**. Give the account a label such as `Work`. Check the tool prefix and choose **Continue in browser**. Verify the account on the provider’s sign-in screen. The label is your own reminder.

To use a different browser profile, choose **Get sign-in link** instead. Select **Copy sign-in link** and open it in that profile on the same Mac. Keep the link private. **Cancel sign-in** keeps the new account label and prefix so you can try again. In a terminal, run `hemogoblin auth login <id> --no-browser` and open the printed link on the same computer.

Both connections can stay enabled. Selecting an account shows its details. It doesn’t switch the account for every client. For example, a client calling `docs_work__search` uses the Work connection even while you’re viewing Personal. A new connection starts with a copy of the original filters. Later changes apply separately.

To hide a tool for Work, open **Tools & Context**, search for the account label, and turn the tool off. Every client connected to that gateway loses access to the Work tool. The Personal copy stays available. **Off in config** means a filter rule controls the tool. Edit the server’s filter rules to change it.

Press **⌘K** to find a page, server, account label, tool prefix, or public tool name. Use **↑** and **↓** to choose a result, **Return** to open it, or **Escape** to close the search. Opening a tool shows it in **Tools & Context** without running it.

## Features

- **Unified HTTP + `stdio` gateway** — serve Streamable HTTP (`POST /mcp`) and `stdio` (`hemogoblin stdio`, logs strictly on `stderr`) simultaneously from one config.
- **Mixed upstream routing** — pool local `stdio` subprocesses on dedicated actor threads and connect to remote Streamable HTTP/SSE servers over AWS-LC TLS 1.3.
- **Namespacing & collision safety** — prefix every tool per server (configurable separator, default `__`) with automatic `_2` / `_3` disambiguation.
- **Glob filtering & token accounting** — `allow_*` / `deny_*` glob patterns (`*`, `?`) and live per-tool toggles (`disabled_tools`), with estimated active and saved context tokens.
- **Hot-reloaded TOML/JSON config** — atomic writes plus `pkg/watch` file watching. Unchanged servers keep running; invalid edits preserve the last-good config and surface the error.
- **Redacted live telemetry & debug profiler** — bounded ring buffer with bearer/secret redaction, 2 KiB payload truncation, `p50`/`p95` latency percentiles, native macOS (`proc_pid_rusage`) & Linux (`/proc`) RSS sampling, and opt-in `--debug` profiling with per-op alloc/copy counts and NDJSON tracing.
- **Import** — review detected servers from **OpenCode** (`opencode.jsonc` / `opencode.json`), **Claude Desktop**, **Cursor**, **VS Code** (`mcpServers`, `servers`, and `mcp.servers`), and **Antigravity** (`~/.gemini/config/mcp_config.json`, `serverUrl`).
- **Diagnostics endpoints** — built-in `GET /health` and `GET /api/status` alongside `POST /mcp`, plus opt-in `/api/debug/profile`, `/api/debug/events`, and `POST /api/debug/reset`.

## Architecture

```mermaid
flowchart LR
  subgraph Clients["AI Clients"]
    OC["OpenCode"]
    CD["Claude Desktop"]
    CU["Cursor"]
    VS["VS Code"]
  end

  subgraph GW["Hemogoblin (Single Blood Binary)"]
    EP["Unified Endpoint (POST /mcp · stdio)"]
    RT["Router · Glob Filters · Namespacing"]
    TM["Traffic Ring · Redaction · RSS / Latency"]
    WR["Config Watcher (TOML / JSON Hot Reload)"]
    UI["Native Desktop UI (pkg/ui · Dark & Light)"]
  end

  subgraph Upstreams["MCP Upstreams"]
    S1["Local stdio Subprocesses (Actor Pool)"]
    S2["Remote HTTP / SSE Servers (AWS-LC TLS 1.3)"]
  end

  OC & CU & VS -->|Shared HTTP| EP
  CD -->|Separate stdio process| EP
  EP --> RT
  RT --> TM
  WR -.-> RT
  UI -.-> TM
  UI -.-> WR
  RT --> S1
  RT --> S2
```

## Quickstart

Open Hemogoblin and choose **Import from a client** or **Add manually**. Review each local command before turning it on. Desktop imports start disabled and skip existing server IDs. Your first save creates `~/Library/Application Support/Hemogoblin/hemogoblin.toml` on macOS unless you already have a project or user config. Check **Settings** for the exact path.

For a local server, put just the executable in **Executable Command**, such as `python3`. In **Arguments**, quote paths containing spaces, for example `"Local Example.py" --root "Team Documents"`. Choose **Add and run** to start the command. Hemogoblin passes these arguments directly to the process without a shell.

For the CLI, review the preview before using `--write`. The CLI preserves the imported enablement settings.

```bash
# 1. Generate a starter hemogoblin.toml
hemogoblin init

# 2. Preview auto-discovered servers from OpenCode, Claude Desktop, Cursor, VS Code, and Antigravity
hemogoblin import

# 3. Merge discovered servers into hemogoblin.toml
hemogoblin import --write

# 4. Check the config without starting any servers
hemogoblin inspect

# Optionally run enabled servers to measure available tools and context
hemogoblin inspect --connect

# 5. Launch the native Hex-inspired desktop UI + HTTP gateway (default)
hemogoblin
# (Or open target/Hemogoblin.app on Apple Silicon Macs)

# Or run headless:
hemogoblin serve --config hemogoblin.toml --port 7420
hemogoblin stdio --config hemogoblin.toml
```

<details>
<summary><strong>All CLI options &amp; HTTP endpoints</strong></summary>

```text
COMMANDS:
  ui         Launch the native Hex-inspired desktop UI + HTTP gateway (default)
  serve      Run the headless Streamable HTTP MCP gateway
  stdio      Run the stdio MCP gateway bridge (logs to stderr only)
  import     Import MCP servers from OpenCode, Claude Desktop, Cursor, VS Code, or Antigravity
  inspect    Show configured servers and RSS without starting them
  auth       Manage OAuth 2.1 authentication (status | login <id> | logout <id>)
  init       Write a starter hemogoblin.toml configuration file

OPTIONS:
  --config PATH     Config file path (.toml or .json, default: hemogoblin.toml)
  --host HOST       Override bind host (e.g. 127.0.0.1 or 0.0.0.0)
  --port PORT       Override bind port (default: 7420)
  --no-browser      With auth login, print a link to open in your preferred browser profile
  --connect         With inspect, start enabled servers and report tools and estimated tokens
  --from SOURCE     Import source: auto | opencode | claude | cursor | vscode | antigravity
  --file PATH       Specific client config JSON file to import
  --out PATH        Output path for init or import (default: hemogoblin.toml)
  --write           Write imported servers to --out config file
  --overwrite       Overwrite existing server IDs when importing
  --debug           Enable detailed structured logging & profiling (or HEMOGOBLIN_DEBUG=1)
  --debug-log PATH  Append NDJSON debug events to PATH (or HEMOGOBLIN_DEBUG_LOG=PATH)
  -v, --version     Print version and exit
  -h, --help        Print help text and exit
```

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/mcp` | `POST` | Unified Streamable HTTP MCP endpoint |
| `/health` | `GET` | Lightweight health probe (status, port, RSS, debug flag, server/tool counts, revision) |
| `/api/status` | `GET` | Full gateway status, self/peak/server RSS, context token savings, and traffic count |
| `/api/debug/profile` | `GET` | Per-op latency (`avg`/`p50`/`p95`/`max`), heap allocs, buffer copies, RSS, and server stats *(requires `--debug`)* |
| `/api/debug/events` | `GET` | Bounded newest-first redacted structured debug trace events *(requires `--debug`)* |
| `/api/debug/reset` | `POST` | Clears buffered debug events and aggregated profiling histograms *(requires `--debug`)* |

</details>

## Debug & Profiling

On macOS, compare `rss.physical_footprint_kb` in `/api/debug/profile` before and after closing the dashboard. Allow a second for the next sample. This measures the memory macOS charges to the process. Resident memory (`gateway_rss_kb`) can stay high when the graphics resources are released. Both figures exclude connector processes.

Pass `--debug` (or set `HEMOGOBLIN_DEBUG=1`, or `debug = true` under `[gateway]`) to capture structured microsecond timings, per-thread heap allocations, allocated bytes, and buffer copies across startup, catalog rebuilds, upstream connects, tool/resource/prompt dispatches, config reloads, file watches, HTTP requests, `stdio` events, and UI draw/update workflows. Add `--debug-log PATH` to append redacted NDJSON lines to disk (stdout stays clean for `hemogoblin stdio`).

```bash
# Run desktop UI or headless gateway with structured profiling + NDJSON log
make debug
make debug-serve

# Query live profiling endpoints (404 when debug mode is off)
make debug-profile
make debug-events
curl -fsS -X POST http://127.0.0.1:7420/api/debug/reset

# Run Blood hot-path microbenchmarks and allocation/line profiler
make bench
make profile
```

## Client Setup

When you change the HTTP host, port, endpoint path, or message size limit, restart Hemogoblin to apply those settings. Until then, Overview copies the running address and `GET /api/status` reports `restart_required: true`. Tool filters can still update while the old address is active. For local clients, a listener bound to `0.0.0.0` is shown as `127.0.0.1` in the copied configuration.

With `hot_reload = true`, a stdio client started with an existing config file receives tool-list notifications when the available tools change. Invalid edits leave the previous configuration active. Set `hot_reload = false` before startup to use a fixed configuration.

If your Mac starts before Wi-Fi connects, the desktop app retries temporary HTTP connection failures after 1, 2, 4 and 8 seconds, doubling the delay up to two minutes. It retries server discovery only. Sign-in errors, permission denials, rate limits and explicit server cooldowns require attention. Set `auto_restart = false` on a server for manual recovery.

If a local stdio server disconnects during a request, Hemogoblin removes its tools and tries to start it once. To keep the server stopped, set `auto_restart = false` in its server section. Changing this setting is independent of file watching.

If you replace a server during a request, Hemogoblin discards the late response. In either case, the original server may have completed the action. Hemogoblin never replays the interrupted call. Check the original account before repeating it.

Use `http://127.0.0.1:7420/mcp` to share one running gateway across local clients. Each `hemogoblin stdio` invocation starts a separate process. Use stdio for Claude Desktop and replace the example paths with absolute paths. Overview generates these entries for your installation.

**Keep existing servers.** The copied JSON is a complete file. If you already have a configuration, merge just the `hemogoblin` entry into `mcp.servers` for OpenCode v2 or `mcpServers` for the other examples.

In OpenCode v2, open `/mcps` and look for **hemogoblin · Connected**. A fresh `opencode mcp list --standalone` can [report an empty list before startup finishes](https://github.com/anomalyco/opencode/issues/63723). To test both clipboard configurations with an installed OpenCode v2 client, run `make smoke-opencode`. The HTTP check starts OpenCode just before the hidden desktop gateway, without waiting for the port to open. The stdio check lets OpenCode start its own process. Both use temporary homes and send no model prompts.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>OpenCode v2</strong> (<code>opencode.json</code>)

```json
{
  "mcp": {
    "servers": {
      "hemogoblin": {
        "type": "remote",
        "url": "http://127.0.0.1:7420/mcp"
      }
    }
  }
}
```
    </td>
    <td width="50%" valign="top">
      <strong>Claude Desktop</strong> (<code>claude_desktop_config.json</code>)

```json
{
  "mcpServers": {
    "hemogoblin": {
      "command": "/path/to/hemogoblin",
      "args": ["stdio", "--config", "/path/to/hemogoblin.toml"]
    }
  }
}
```
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Cursor</strong> (<code>~/.cursor/mcp.json</code>)

```json
{
  "mcpServers": {
    "hemogoblin": {
      "url": "http://127.0.0.1:7420/mcp"
    }
  }
}
```
    </td>
    <td width="50%" valign="top">
      <strong>VS Code Copilot</strong> (<code>.mcp.json</code>)

```json
{
  "mcpServers": {
    "hemogoblin": {
      "type": "http",
      "url": "http://127.0.0.1:7420/mcp"
    }
  }
}
```
    </td>
  </tr>
</table>

## Configuration

Hemogoblin reads `.toml` or `.json` files (see [`examples/hemogoblin.example.toml`](examples/hemogoblin.example.toml)). `${VAR}` placeholders in commands, args, cwd, env values, URLs, and headers expand from the process environment (unset variables remain literal).

```toml
[gateway]
host = "127.0.0.1"
port = 7420
endpoint = "/mcp"
separator = "__"
max_message_bytes = 16777216
traffic_capacity = 500
theme = "dark"
hot_reload = true
startup_timeout_ms = 15000
call_timeout_ms = 30000

[servers.filesystem]
name = "Filesystem"
enabled = true
auto_restart = true
lazy_start = false
prefix = "fs"
transport = "stdio"
command = "npx"
args = ["-y", "@modelcontextprotocol/server-filesystem", "."]

[servers.filesystem.env]
LOG_LEVEL = "warn"

[servers.filesystem.filters]
allow_tools = ["read_*", "list_*", "search_*"]
deny_tools = ["delete_*", "write_*"]
allow_resources = []
deny_resources = []
allow_prompts = []
deny_prompts = []
disabled_tools = []

[servers.context7]
name = "Context7"
enabled = true
transport = "http"
url = "https://mcp.context7.com/mcp"
bearer_env = "CONTEXT7_API_KEY"

[servers.context7.headers]
X-Client = "hemogoblin"
```

> **Filter precedence:** `disabled_tools` and `deny_*` patterns always override `allow_*` patterns (supports `*` and `?` globs).

## Building from Source

Hemogoblin targets **Apple Silicon Macs (`macOS 15+`, `arm64`)** out of the gate with **[Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28)** (pre-alpha). Cryptography and TLS 1.3 use `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly — there is no unaudited fallback.

### macOS on Apple Silicon (Primary)

Prerequisites:
- **macOS 15+** on Apple Silicon (`arm64`)
- **Xcode Command Line Tools 16.3+** (`xcode-select --install`)
- **Blood `v0.0.28`** (`~/.blood/bin` on `PATH`):
  ```bash
  curl -fsSL https://blood-lang.org/install.sh | sh
  export PATH="$HOME/.blood/bin:$PATH"
  ```

Build, test, and package `target/Hemogoblin.app`:

```bash
./scripts/build-macos.sh             # fetch, check, test, build arm64 release, package & sign .app
./scripts/build-macos.sh --install   # also install CLI to ~/.local/bin and app to ~/Applications
./scripts/build-macos.sh --dev       # fast dev build (target/hemogoblin-dev)

# Or via Makefile:
make build       # target/hemogoblin
make app         # target/hemogoblin + target/Hemogoblin.app
make dmg         # build and test target/local/Hemogoblin.dmg (requires uv)
make run         # build + launch desktop UI + HTTP gateway
make debug       # build + launch with --debug and target/debug-trace.jsonl
make bench       # Blood hot-path microbenchmarks
make smoke-accessibility  # test Mac setup, login behavior, retries, background calls and reopening
make smoke       # exercise stdio, HTTP, live filters, and OAuth accounts locally with Python 3
```

### Packaging a Mac release

`make dmg` builds a local ad hoc app. It uses [uv](https://docs.astral.sh/uv/) to run the pinned packaging tools, mounts the disk image, copies the app into a temporary Applications folder, ejects the image and tests the copy. `make candidate` repeats packaging on an existing bundle. Neither command installs the app.

For public distribution, follow [Apple’s packaging guide](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution). Rebuilding replaces the app signature. Use the existing signed bundle for the following steps.

1. Sign `target/Hemogoblin.app` with Developer ID Application, hardened runtime and a secure timestamp. Run `make submission-archive` to prepare the ZIP for Apple.
2. Notarize the ZIP, check the result, and staple the accepted ticket to the app. Run `make distribution-check`, then `make release-archive` to create `target/signing/<version>/Hemogoblin.dmg`.
3. Sign, notarize and staple the disk image in the signing folder. Run `make verify-dmg` to check the image and its installed copy. This places the verified image and SHA-256 checksum together in `target/distribution/<version>/`. A different image cannot replace an existing verified version. Test the downloaded image on a clean Mac before rollout.

The packaging commands never upload or publish artifacts.

### Linux `x86_64` (Secondary)

Prerequisites: **Blood `v0.0.28`** and **Clang 19+** (for example `clang-20` on Ubuntu 24.04; Blood's `pkg/ui/linux/shaders_wgsl.h` uses C23 `#embed`, which predates Ubuntu 24.04's default Clang 18). Headless builds succeed without desktop libraries; for native GPU window rendering, install Wayland/XCB, Vulkan (`wgpu`), HarfBuzz, and FreeType development headers.

```bash
export BLOOD_CC=clang-20   # Linux (any Clang 19+)

blood pkg fetch
blood check
blood test --show-output
blood build --release -o target/hemogoblin
```

## Project Layout

```text
hemogoblin/
├── src/
│   ├── main.blood              # CLI entrypoint (ui, serve, stdio, import, inspect, init)
│   ├── config/
│   │   ├── config.blood        # TOML/JSON parsing, atomic persistence, validation, diffing, ${VAR} expansion
│   │   └── importer.blood      # JSONC stripping + OpenCode, Claude Desktop, Cursor, VS Code, and Antigravity importer
│   ├── gateway/
│   │   ├── debug.blood         # DebugSpan intrinsics, bounded NDJSON ring, op profiler, /api/debug/* JSON
│   │   ├── gateway.blood       # GatewayEngine, Streamable HTTP (/mcp, /health, /api/status, /api/debug/*), stdio, hot reload
│   │   ├── router.blood        # Glob filtering, namespacing, collision disambiguation, token estimation
│   │   ├── telemetry.blood     # Bounded redacted traffic ring, latency percentiles, Darwin/Linux RSS reader
│   │   └── upstream.blood      # Pooled stdio actor threads + HTTP client discovery
│   └── ui/                     # Native anomalyco/hex-inspired desktop UI (pkg/ui)
│       ├── app.blood           # Runner loop, frame/input debug profiling & GatewayEngine sync
│       ├── inspector.blood     # Live JSON-RPC split-view inspector
│       ├── modals.blood        # ⌘K Quick-Find, Add Server modal, shell, toasts
│       ├── panes.blood         # Overview, Servers, Tools & Context, Import, Settings
│       ├── sidebar.blood       # 216 pt navigation sidebar & footer status pill
│       ├── state.blood         # Elm-style UI state, reducer & UiMsg.label()
│       └── theme.blood         # Dark & Light OpenCode v2 / Hex design tokens
├── scripts/
│   └── build-macos.sh          # Primary Apple Silicon build, test, .app bundle & ad-hoc sign script
├── tests/                      # Unit, debug, live Python stdio MCP, headless ui.FakeShell & microbenchmarks
├── Makefile                    # Common build, app, debug, bench, and profile shortcuts
├── examples/                   # Sample configuration (hemogoblin.example.toml)
└── docs/assets/                # Cover banner, UI previews, and vector emblem
```

## Contributing & Community

- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md) — private vulnerability reporting via GitHub Security Advisories
- [Changelog](CHANGELOG.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)

## License

Released under the [MIT License](LICENSE). Built with [Blood](https://github.com/anomalyco/blood) and inspired by [anomalyco/hex](https://github.com/anomalyco/hex).
