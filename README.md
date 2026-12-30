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
    <img src="https://img.shields.io/badge/binary-7.7%20MB-1c1c1c.svg?style=flat-square" alt="Release binary 7.7 MB" />
    <img src="https://img.shields.io/badge/live%20RSS-6.7%20MB-7ccd8e.svg?style=flat-square" alt="Live RSS 6.7 MB" />
    <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-242424.svg?style=flat-square" alt="MCP Streamable HTTP and stdio" />
  </p>

  <p>
    <a href="#measured-footprint">Footprint</a> ·
    <a href="#desktop-interface">Interface</a> ·
    <a href="#quickstart">Quickstart</a> ·
    <a href="#client-setup">Clients</a> ·
    <a href="#configuration">Config</a> ·
    <a href="#building-from-source">Build</a>
  </p>
</div>

---

## Why Hemogoblin?

Running half a dozen MCP servers across OpenCode, Claude Desktop, Cursor, and VS Code creates two headaches:

1. **Duplicated background processes** — every editor spawns its own copy of every server, burning memory and cold-start time.
2. **Bloated tool context** — agents pay thousands of prompt tokens per turn for tool schemas they rarely call.

**Hemogoblin** sits between your AI clients and your MCP servers as a single native executable. Configure servers once, filter out noisy tools with globs or live toggles, monitor real latency and redacted JSON-RPC payloads, and expose one clean endpoint (`http://127.0.0.1:7420/mcp` or `hemogoblin stdio`) everywhere.

## Measured Footprint

Measured on Linux `x86_64` with a stripped release build (`blood build --release`, Blood `v0.0.28`, AWS-LC TLS 1.3 + native GPU UI bundled):

| Metric | Measured | Conditions |
| --- | --- | --- |
| Release binary (`target/hemogoblin`) | **7.7 MB** (`8,019,040` bytes) | Single stripped ELF executable, dynamically linked to libc |
| `hemogoblin inspect` RSS | **5.1 MB** | Cold CLI invocation reading config and `/proc/self/status` |
| `hemogoblin serve` startup RSS | **6.1 MB** | HTTP listener + config watcher initialized |
| `hemogoblin serve` live `VmRSS` | **6.7 MB** (`6,860 kB`, 3 threads) | Active HTTP server + file watcher + live `stdio` upstream + handled `tools/call` |

> In that same smoke test, the single tiny Python mock `stdio` upstream child process used **10.8 MB** (`11,028 kB`) RSS on its own — more RAM than the Hemogoblin gateway routing it.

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
| **Import** | One-click discovery and merge from OpenCode, Claude Desktop, Cursor, and VS Code |
| **Settings** | Namespace separator, hot-reload toggle, Dark/Light theme switcher, and About info |

*Note: On headless Linux hosts without a Wayland/X11 + Vulkan display, all 6 panes and both modals (`⌘K` Quick-Find and Add Server) are tested headlessly via Blood's `ui.FakeShell` in [`tests/ui_tests.blood`](tests/ui_tests.blood).*

## Features

- **Unified HTTP + `stdio` gateway** — serve Streamable HTTP (`POST /mcp`) and `stdio` (`hemogoblin stdio`, logs strictly on `stderr`) simultaneously from one config.
- **Mixed upstream routing** — pool local `stdio` subprocesses on dedicated actor threads and connect to remote Streamable HTTP/SSE servers over AWS-LC TLS 1.3.
- **Namespacing & collision safety** — prefix every tool per server (configurable separator, default `__`) with automatic `_2` / `_3` disambiguation.
- **Glob filtering & token accounting** — `allow_*` / `deny_*` glob patterns (`*`, `?`) and live per-tool toggles (`disabled_tools`), with estimated active and saved context tokens.
- **Hot-reloaded TOML/JSON config** — atomic writes plus `pkg/watch` file watching. Unchanged servers keep running; invalid edits preserve the last-good config and surface the error.
- **Redacted live telemetry** — bounded ring buffer with bearer/secret redaction, 2 KiB payload truncation, `p50`/`p95` latency percentiles, and Linux `/proc/<pid>/status` RSS sampling.
- **Zero-friction import** — auto-discovers and merges configs from **OpenCode**, **Claude Desktop**, **Cursor**, and **VS Code** (`servers` and `mcp.servers`).
- **Diagnostics endpoints** — built-in `GET /health` and `GET /api/status` alongside `POST /mcp`.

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

# 2. Preview auto-discovered servers from OpenCode, Claude Desktop, Cursor, and VS Code
hemogoblin import

# 3. Merge discovered servers into hemogoblin.toml
hemogoblin import --write

# 4. Inspect routes, estimated context tokens, and gateway RSS
hemogoblin inspect

# 5. Launch the native Hex-inspired desktop UI + HTTP gateway (default)
hemogoblin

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
  import     Import MCP servers from OpenCode, Claude Desktop, Cursor, or VS Code
  inspect    Print configured routes, context token footprint, and RSS
  init       Write a starter hemogoblin.toml configuration file

OPTIONS:
  --config PATH     Config file path (.toml or .json, default: hemogoblin.toml)
  --host HOST       Override bind host (e.g. 127.0.0.1 or 0.0.0.0)
  --port PORT       Override bind port (default: 7420)
  --from SOURCE     Import source: auto | opencode | claude | cursor | vscode
  --file PATH       Specific client config JSON file to import
  --out PATH        Output path for init or import (default: hemogoblin.toml)
  --write           Write imported servers to --out config file
  --overwrite       Overwrite existing server IDs when importing
  -v, --version     Print version and exit
  -h, --help        Print help text and exit
```

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/mcp` | `POST` | Unified Streamable HTTP MCP endpoint |
| `/health` | `GET` | Lightweight health probe (status, port, RSS, server/tool counts, revision) |
| `/api/status` | `GET` | Full gateway status, per-server state, context token savings, and traffic count |

</details>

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

Hemogoblin targets **[Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28)** (pre-alpha). Cryptography and TLS 1.3 use `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly — there is no unaudited fallback.

### Prerequisites

- **Blood `v0.0.28`** on `PATH`
- **Linux:** **Clang 19+** (for example `clang-20` on Ubuntu 24.04; Blood's `pkg/ui/linux/shaders_wgsl.h` uses C23 `#embed`, which predates Ubuntu 24.04's default Clang 18). Set `export BLOOD_CC=clang-20` (or whichever Clang 19+ binary you have installed). Headless builds succeed without desktop libraries; for native GPU window rendering, install Wayland/XCB, Vulkan (`wgpu`), HarfBuzz, and FreeType development headers.
- **macOS:** Xcode Command Line Tools 16.3+

### Build & Verify

```bash
export BLOOD_CC=clang-20   # Linux (any Clang 19+)

blood pkg lock
blood pkg fetch
blood check
blood test --show-output   # 26 tests across config, import, routing, telemetry, gateway, and UI
blood build --release -o target/hemogoblin
```

## Project Layout

```text
hemogoblin/
├── src/
│   ├── main.blood              # CLI entrypoint (ui, serve, stdio, import, inspect, init)
│   ├── config/
│   │   ├── config.blood        # TOML/JSON parsing, atomic persistence, validation, diffing, ${VAR} expansion
│   │   └── importer.blood      # OpenCode, Claude Desktop, Cursor, and VS Code config parsers & discovery
│   ├── gateway/
│   │   ├── gateway.blood       # GatewayEngine, Streamable HTTP (/mcp, /health, /api/status), stdio, hot reload
│   │   ├── router.blood        # Glob filtering, namespacing, collision disambiguation, token estimation
│   │   ├── telemetry.blood     # Bounded redacted traffic ring, latency percentiles, /proc RSS reader
│   │   └── upstream.blood      # Pooled stdio actor threads + HTTP client discovery
│   └── ui/                     # Native anomalyco/hex-inspired desktop UI (pkg/ui)
│       ├── app.blood           # Runner loop & GatewayEngine sync
│       ├── inspector.blood     # Live JSON-RPC split-view inspector
│       ├── modals.blood        # ⌘K Quick-Find, Add Server modal, shell, toasts
│       ├── panes.blood         # Overview, Servers, Tools & Context, Import, Settings
│       ├── sidebar.blood       # 216 pt navigation sidebar & footer status pill
│       ├── state.blood         # Elm-style UI state & reducer
│       └── theme.blood         # Dark & Light OpenCode v2 / Hex design tokens
├── tests/                      # Unit, live Python stdio MCP, and headless ui.FakeShell tests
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
