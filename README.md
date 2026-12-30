<div align="center">
  <img src="docs/assets/cover.png" alt="Hemogoblin — Hungry for context. Not RAM." width="100%" />

  <br />

  <h1>
    <img src="docs/assets/logo.svg" alt="" width="28" height="28" valign="middle" />
    Hemogoblin
  </h1>

  <p><strong>Hungry for context. Not RAM.</strong></p>
  <p>
    An open-source, single-binary MCP gateway written in <a href="https://github.com/anomalyco/blood">Blood</a>.<br />
    Connect, filter, inspect, and route every local <code>stdio</code> and remote Streamable HTTP MCP server through one lightweight endpoint.
  </p>

  <p>
    <a href="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml"><img src="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/anomalyco/blood/releases/tag/v0.0.28"><img src="https://img.shields.io/badge/Blood-v0.0.28-e8605b.svg?style=flat-square" alt="Blood v0.0.28" /></a>
    <img src="https://img.shields.io/badge/platform-macOS%20Apple%20Silicon%20(Primary)-1c1c1c.svg?style=flat-square" alt="Primary target: macOS Apple Silicon (arm64)" />
    <img src="https://img.shields.io/badge/binary-6.6%20MiB-1c1c1c.svg?style=flat-square" alt="Release binary 6.6 MiB (arm64)" />
    <img src="https://img.shields.io/badge/live%20RSS-8.8%20MiB-7ccd8e.svg?style=flat-square" alt="Live serve RSS 8.8 MiB on Apple Silicon" />
    <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-242424.svg?style=flat-square" alt="MCP Streamable HTTP and stdio" />
  </p>

  <p>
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

## Supported Platforms

| Tier | Platform | Notes |
| --- | --- | --- |
| **Primary** | **macOS 15+ on Apple Silicon (`arm64`)** | Native Metal/AppKit GPU UI, `target/Hemogoblin.app` bundle, zero-subprocess `proc_pid_rusage` RSS telemetry, primary CI gate (`macos-15`). |
| Secondary | Linux `x86_64` | Headless CLI/gateway + Wayland/X11 GPU UI when desktop libs are installed; `/proc/<pid>/status` RSS telemetry; secondary CI job (`ubuntu-24.04`). |
| Unsupported | Intel macOS (`x86_64`) | Cross-compile only per Blood `v0.0.28`. |

---

## Why Hemogoblin?

Running half a dozen MCP servers across OpenCode, Claude Desktop, Cursor, and VS Code creates two headaches:

1. **Duplicated background processes** — every editor spawns its own copy of every server, burning memory and cold-start time.
2. **Bloated tool context** — agents pay thousands of prompt tokens per turn for tool schemas they rarely call.

**Hemogoblin** sits between your AI clients and your MCP servers as a single native executable. Configure servers once, filter out noisy tools with globs or live toggles, monitor real latency and redacted JSON-RPC payloads, and expose one clean endpoint (`http://127.0.0.1:7420/mcp` or `hemogoblin stdio`) everywhere.

## Measured Footprint

Measured on **macOS Apple Silicon (`arm64-apple-darwin`)** with a release build (`./scripts/build-macos.sh`, Blood `v0.0.28`, AWS-LC TLS 1.3 + native Metal/AppKit GPU UI bundled):

| Metric | Measured (Apple Silicon) | Conditions |
| --- | --- | --- |
| Release binary (`target/hemogoblin`) | **6.6 MiB** (`6,968,919` bytes) | Native `Mach-O 64-bit executable arm64` |
| `hemogoblin inspect` RSS | **7.1 MB** | Cold CLI invocation via Darwin `proc_pid_rusage` |
| `hemogoblin serve` startup RSS | **8.7 MB** | HTTP listener + config watcher initialized (`--debug`) |
| `hemogoblin serve` live RSS | **8.8 MiB** (`9,056 KiB` self-reported; `10,176 KiB` `ps`) | Active HTTP gateway + watcher + live `stdio` upstream + `tools/call` (`p50: 155 us`) |
| Native desktop UI (`hemogoblin`) | **103.3 MiB** (`105,744 KiB` self-reported; peak `105,904 KiB`) | Full Metal/AppKit GPU window + HTTP gateway + `--debug` + live `stdio` & HTTPS upstreams |

> In that same `serve` smoke test, the single tiny Python mock `stdio` upstream child process used **14.0 MiB** (`14,368 KiB`) RSS on its own — more RAM than the Hemogoblin gateway routing it.
>
> *Secondary Linux `x86_64` baseline (`v0.1.0`, stripped ELF): **7.7 MB** binary, **5.1 MB** `inspect`, **6.1 MB** `serve` startup, **6.7 MB** live `VmRSS`.*

## Desktop Interface

Hemogoblin ships with a native GPU-rendered desktop UI built with Blood's `pkg/ui`, modeled on the OpenCode v2 / `anomalyco/hex` design language (216 pt deep sidebar, Dark & Light themes, tabular metrics, hairline dividers, and `⌘K` Quick-Find).

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-overview.png" alt="Hemogoblin Overview pane design preview (Dark Mode)" width="100%" />
      <p align="center"><sub><strong>Overview</strong> — Live gateway/server RAM, active &amp; saved context tokens, single endpoint snippets, and server status. <em>(Design preview)</em></sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-inspector.png" alt="Hemogoblin Inspector pane design preview (Dark Mode)" width="100%" />
      <p align="center"><sub><strong>Inspector</strong> — Split-view JSON-RPC call log with status filters, latency timing, and redacted request/response previews. <em>(Design preview)</em></sub></p>
    </td>
  </tr>
</table>

| Pane | Purpose |
| --- | --- |
| **Overview** | KPI cards (Gateway RAM, Server RAM, Active Context, Routed Calls), unified endpoint switcher, reload error banner |
| **Servers** | Split list/detail for upstreams, telemetry strip, redacted config summary, stderr tail, enable switch, Restart, two-step Delete |
| **Tools & Context** | Context token budget bar, server filter pills, search, and live per-tool enable/disable toggles |
| **Inspector** | Real-time JSON-RPC feed (`All` / `OK` / `Errors`), search, Clear, timing & byte metadata, redacted payload previews |
| **Import** | One-click discovery and merge from OpenCode (`opencode.jsonc`/`opencode.json`), Claude Desktop, Cursor, VS Code, and Antigravity |
| **Settings** | Namespace separator, hot-reload toggle, Dark/Light theme switcher, and About info |

*On Apple Silicon Macs, `hemogoblin` (or `target/Hemogoblin.app`) renders natively via Metal/AppKit. All 6 panes and both modals (`⌘K` Quick-Find and Add Server) are also verified headlessly in CI via Blood's `ui.FakeShell` in [`tests/ui_tests.blood`](tests/ui_tests.blood).*

## Features

- **Unified HTTP + `stdio` gateway** — serve Streamable HTTP (`POST /mcp`) and `stdio` (`hemogoblin stdio`, logs strictly on `stderr`) simultaneously from one config.
- **Mixed upstream routing** — pool local `stdio` subprocesses on dedicated actor threads and connect to remote Streamable HTTP/SSE servers over AWS-LC TLS 1.3.
- **Namespacing & collision safety** — prefix every tool per server (configurable separator, default `__`) with automatic `_2` / `_3` disambiguation.
- **Glob filtering & token accounting** — `allow_*` / `deny_*` glob patterns (`*`, `?`) and live per-tool toggles (`disabled_tools`), with estimated active and saved context tokens.
- **Hot-reloaded TOML/JSON config** — atomic writes plus `pkg/watch` file watching. Unchanged servers keep running; invalid edits preserve the last-good config and surface the error.
- **Redacted live telemetry & debug profiler** — bounded ring buffer with bearer/secret redaction, 2 KiB payload truncation, `p50`/`p95` latency percentiles, native macOS (`proc_pid_rusage`) & Linux (`/proc`) RSS sampling, and opt-in `--debug` profiling with per-op alloc/copy counts and NDJSON tracing.
- **Zero-friction import** — auto-discovers and merges configs from **OpenCode** (`opencode.jsonc` / `opencode.json`), **Claude Desktop**, **Cursor**, **VS Code** (`servers` and `mcp.servers`), and **Antigravity** (`~/.gemini/config/mcp_config.json`, `serverUrl`).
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

  OC & CU & VS --> EP
  CD --> EP
  EP --> RT
  RT --> TM
  WR -.-> RT
  UI -.-> TM
  UI -.-> WR
  RT --> S1
  RT --> S2
```

## Quickstart

```bash
# 1. Generate a starter hemogoblin.toml
hemogoblin init

# 2. Preview auto-discovered servers from OpenCode, Claude Desktop, Cursor, VS Code, and Antigravity
hemogoblin import

# 3. Merge discovered servers into hemogoblin.toml
hemogoblin import --write

# 4. Inspect routes, estimated context tokens, and gateway RSS
hemogoblin inspect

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
  inspect    Print configured routes, context token footprint, and RSS
  init       Write a starter hemogoblin.toml configuration file

OPTIONS:
  --config PATH     Config file path (.toml or .json, default: hemogoblin.toml)
  --host HOST       Override bind host (e.g. 127.0.0.1 or 0.0.0.0)
  --port PORT       Override bind port (default: 7420)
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

Point any Streamable HTTP client at `http://127.0.0.1:7420/mcp`, or wire `stdio`-only clients to `hemogoblin stdio`.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>OpenCode</strong> (<code>opencode.json</code>)

```json
{
  "mcp": {
    "hemogoblin": {
      "type": "remote",
      "url": "http://127.0.0.1:7420/mcp"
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
      <strong>VS Code</strong> (<code>.vscode/mcp.json</code>)

```json
{
  "servers": {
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
./scripts/build-macos.sh             # fetch, check, test (32 tests), build arm64 release, package & sign .app
./scripts/build-macos.sh --install   # also install CLI to ~/.local/bin and app to ~/Applications
./scripts/build-macos.sh --dev       # fast dev build (target/hemogoblin-dev)

# Or via Makefile:
make build       # target/hemogoblin
make app         # target/hemogoblin + target/Hemogoblin.app
make run         # build + launch desktop UI + HTTP gateway
make debug       # build + launch with --debug and target/debug-trace.jsonl
make bench       # Blood hot-path microbenchmarks
```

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
