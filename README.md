# Hemogoblin

**Hungry for context. Not RAM.**

An open-source, lightweight single-binary MCP gateway written in [Blood](https://github.com/anomalyco/blood). Connect, filter, inspect, and route all your local `stdio` and remote Streamable HTTP/SSE MCP servers through one endpoint, with minimal memory overhead and a native desktop UI modeled on `anomalyco/hex` (OpenCode v2 design language).

## Footprint

Measured on Linux `x86_64` with a stripped release build (`blood build --release`, Blood `v0.0.28`):

| Metric | Measured | Notes |
| --- | --- | --- |
| Release binary (`target/hemogoblin`) | **7.7 MB** (`8,019,040` bytes) | Single ELF executable with AWS-LC TLS 1.3 + native GPU UI engine |
| `hemogoblin inspect` RSS | **5.1 MB** | Cold CLI invocation reading config and `/proc/self/status` |
| `hemogoblin serve` live `VmRSS` | **6.7 MB** (`6,860 kB`, 3 threads) | Active HTTP server + config file watcher + live stdio upstream + MCP session |

*For reference, in our smoke test the single Python mock stdio upstream child process consumed `11,028 kB` (~10.8 MB) — more RAM than the Hemogoblin gateway routing it.*

## Features

- **Single unified endpoint** — expose Streamable HTTP (`POST /mcp` on `127.0.0.1:7420` by default) or `stdio` (`hemogoblin stdio`, logs strictly on `stderr`), routing to both local `stdio` subprocesses and remote HTTP/SSE MCP servers.
- **Namespacing & context filtering** — prefix tools per server (configurable separator, default `__`) with collision disambiguation, `allow_*` / `deny_*` glob rules, and live per-tool toggles with estimated token savings.
- **Hot-reloaded TOML/JSON config** — atomic saves and filesystem watching (`pkg/watch`). Unchanged upstreams keep running; invalid edits preserve the last-good config and surface the reload error.
- **Live JSON-RPC traffic inspector** — bounded ring buffer with secret/bearer redaction, preview truncation, per-server `p50`/`p95` latency metrics, and live `/proc/<pid>/status` RSS telemetry.
- **One-click config import** — auto-discovers and merges MCP server definitions from **OpenCode**, **Claude Desktop**, **Cursor**, and **VS Code** (`servers` and `mcp.servers`).
- **Native desktop UI** — GPU-rendered window using Blood's `pkg/ui` modeled on `anomalyco/hex` (216 pt sidebar, Dark & Light themes, `⌘K` Quick-Find, Add Server modal, live traffic split view, Overview/Servers/Tools & Context/Inspector/Import/Settings panes).
- **Diagnostics endpoints** — `GET /health` and `GET /api/status` alongside `POST /mcp`.

## Architecture

```text
  AI Clients (OpenCode, Claude Desktop, Cursor, VS Code)
            │                           │
      Streamable HTTP                 stdio
       (POST /mcp)            (JSON-RPC on stdin/out)
            └─────────────┬─────────────┘
                          ▼
   ┌─────────────────────────────────────────────┐
   │                 Hemogoblin                  │
   │  ┌──────────────┐  ┌─────────────────────┐  │
   │  │ Router &     │  │ Traffic Ring &      │  │
   │  │ Glob Filters │  │ Context / RSS Meter │  │
   │  └──────────────┘  └─────────────────────┘  │
   │  ┌──────────────┐  ┌─────────────────────┐  │
   │  │ Hot-Reload   │  │ Native Hex-Inspired │  │
   │  │ TOML / JSON  │  │ UI (pkg/ui, optional│  │
   │  └──────────────┘  └─────────────────────┘  │
   └──────────────┬───────────────┬──────────────┘
                  │               │
         stdio subprocesses   Streamable HTTP
         (pooled actor threads)  (AWS-LC TLS 1.3)
                  ▼               ▼
         Local MCP Servers   Remote MCP Servers
```

## Quickstart

```bash
# 1. Create a starter hemogoblin.toml
hemogoblin init

# 2. Preview auto-discovered configs from OpenCode, Claude Desktop, Cursor, and VS Code
hemogoblin import

# 3. Import them into hemogoblin.toml
hemogoblin import --write

# 4. Inspect routes, context token estimate, and gateway RSS
hemogoblin inspect

# 5. Launch the native desktop UI + HTTP gateway (default command)
hemogoblin

# Or run headless:
hemogoblin serve --config hemogoblin.toml --port 7420
hemogoblin stdio --config hemogoblin.toml
```

### CLI Options

```text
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

## Client Snippets

Point your AI client at Hemogoblin's unified endpoint (`http://127.0.0.1:7420/mcp`), or run `hemogoblin stdio` for stdio-only clients.

**OpenCode** (`opencode.json`):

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

**Claude Desktop** (`claude_desktop_config.json`):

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

**Cursor** (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "hemogoblin": {
      "url": "http://127.0.0.1:7420/mcp"
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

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

## Configuration

Hemogoblin reads `.toml` or `.json` configs (see [`hemogoblin.example.toml`](hemogoblin.example.toml)). `${VAR}` placeholders in commands, args, cwd, env values, URLs, and headers are expanded from the process environment at startup (unset variables stay literal).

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

Filter precedence: `disabled_tools` and `deny_*` patterns always override `allow_*` patterns (supports `*` and `?` globs).

## Building from Source

Hemogoblin targets **Blood `v0.0.28`** (pre-alpha). TLS and cryptography use `crypto.awslc` and `tls.awslc` (AWS-LC) — no unaudited fallback.

### Prerequisites

- **Blood `v0.0.28`** on `PATH`
- **Linux:** `clang-19` (`export BLOOD_CC=clang-19`, required for C23 `#embed` in `pkg/ui` shaders). Headless builds succeed without desktop libraries; for native GPU window rendering, install Wayland/XCB, Vulkan (`wgpu`), HarfBuzz, and FreeType development headers.
- **macOS:** Xcode Command Line Tools 16.3+

### Build & Test

```bash
export BLOOD_CC=clang-19   # on Linux

blood pkg lock
blood pkg fetch
blood check
blood test --show-output   # 26 tests across config, import, routing, telemetry, gateway, and UI
blood build --release -o target/hemogoblin
```

*Note: On headless machines without a Wayland/X11 + Vulkan display, all 6 UI panes and both modals are exercised via Blood's headless `ui.FakeShell` tests in `ui_tests.blood`.*

## Project Layout

- `config.blood` — TOML/JSON parsing, atomic persistence, validation, diffing, `${VAR}` expansion
- `importer.blood` — OpenCode, Claude Desktop, Cursor, and VS Code config parsers & discovery
- `router.blood` — glob filtering, namespacing, collision disambiguation, context token estimates, `mcp.Catalog` compilation
- `telemetry.blood` — bounded redacted traffic ring, latency percentiles, `/proc/<pid>/status` RSS reader
- `upstream.blood` — stdio subprocess actor pool + HTTP client configuration & inventory discovery
- `gateway.blood` — `GatewayEngine`, Streamable HTTP server (`/mcp`, `/health`, `/api/status`), `stdio` runner, `pkg/watch` hot reload
- `ui_theme.blood`, `ui_state.blood`, `ui_sidebar.blood`, `ui_panes.blood`, `ui_inspector.blood`, `ui_modals.blood`, `ui_app.blood` — native `anomalyco/hex`-inspired desktop UI
- `main.blood` — CLI entrypoint (`ui`, `serve`, `stdio`, `import`, `inspect`, `init`)

## License

MIT — see [LICENSE](LICENSE).
