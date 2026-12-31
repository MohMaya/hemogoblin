<div align="center">
  <img src="docs/assets/cover.svg" alt="Hemogoblin — One gateway for all your AI tools." width="100%" />

  <p>
    Connect your tools once. Route every AI app through one fast local gateway.<br />
    Hemogoblin is an open-source MCP gateway and control plane built with <a href="https://github.com/anomalyco/blood">Blood</a>.
  </p>

  <p>
    <a href="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml"><img src="https://github.com/MohMaya/hemogoblin/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/anomalyco/blood/releases/tag/v0.0.28"><img src="https://img.shields.io/badge/Blood-v0.0.28-e8605b.svg?style=flat-square" alt="Blood v0.0.28" /></a>
    <img src="https://img.shields.io/badge/platform-macOS%20Apple%20Silicon%20(Primary)-1c1c1c.svg?style=flat-square" alt="Primary target: macOS Apple Silicon (arm64)" />
    <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-242424.svg?style=flat-square" alt="MCP Streamable HTTP and stdio" />
  </p>

  <p>
    <a href="#install-on-mac">Install</a> ·
    <a href="#desktop-interface">Interface</a> ·
    <a href="#measured-footprint">Footprint</a> ·
    <a href="#features">Features</a> ·
    <a href="#quickstart--cli">CLI</a> ·
    <a href="#client-setup">Clients</a> ·
    <a href="#configuration">Config</a> ·
    <a href="#building-from-source">Build</a>
  </p>
</div>

---

## Install on Mac

Hemogoblin runs on Apple Silicon Macs (`macOS 15+`). The **8.8 MiB** `Hemogoblin.app` bundle ships the compiled Blood gateway (**7.3 MiB**), native macOS `WKWebView` + `NSPopover` shell, and bundled React/TypeScript UI (**~223 KiB** gzipped) — no Blood toolchain or Terminal required.

1. Open `Hemogoblin.dmg`, drag **Hemogoblin** onto **Applications**, eject the image, and launch **Hemogoblin**. *(A Homebrew Cask template is also ready in [`packaging/homebrew/hemogoblin.rb`](packaging/homebrew/hemogoblin.rb) for signed GitHub releases.)*
2. Open **Clients** and click **Connect & migrate** next to any of your installed AI apps (**OpenCode**, **Claude Desktop**, **Claude Code**, **Cursor**, **VS Code**, **Codex**, **Windsurf**, **Zed**, or **Antigravity**). Hemogoblin previews a comment-preserving diff, writes a private `0600` `.bak` backup before modifying any file, and migrates your existing MCP servers into the shared gateway so nothing runs twice.
3. *(Optional)* Run `hemogoblin install-cli` (or click **Install CLI** in Settings) to symlink `~/.local/bin/hemogoblin` to the app’s binary so terminal workflows and `stdio` clients share one stable path.

**Closing the window keeps the gateway running.** Hemogoblin tears down the WebView (`~95 MiB` open → `~52.5 MiB` closed physical footprint including WebKit helpers) while your shared daemon stays live in the macOS menu-bar popover (`NSPopover`). Toggle **Hide Dock icon when closed** (`hide_dock_when_closed = true`) or opt-in **Open at Login** from Settings or the menu bar; press **⌘Q** to stop the shared gateway.

> Local DMG builds from `make dmg` are ad-hoc signed. Public Developer ID signing, notarization, stapling, and DMG verification are automated in [`scripts/sign-and-notarize.sh`](scripts/sign-and-notarize.sh).

## Supported Platforms

| Tier | Platform | Notes |
| --- | --- | --- |
| **Primary** | **macOS 15+ on Apple Silicon (`arm64`)** | Native `WKWebView` + `NSPopover` shell (`target/Hemogoblin.app`), strictly in-process `WKScriptMessageHandlerWithReply` control plane, `proc_pid_rusage` RSS telemetry, macOS Keychain on signed releases, primary CI gate (`macos-15`). |
| Secondary | Linux `x86_64` | Headless CLI/gateway (`serve`, `stdio`, `clients`, `doctor`) + opt-in `--web` browser Control UI (automatic when running `hemogoblin` on Linux), `/proc/<pid>/status` RSS telemetry, secondary CI job (`ubuntu-24.04`). |
| Unsupported | Intel macOS (`x86_64`) | Cross-compile only per Blood `v0.0.28`. |

---

## Desktop Interface

Hemogoblin’s desktop UI is a lightweight React/TypeScript control plane hosted inside a native macOS `WKWebView` with Dark, Light, and System appearance, `⌘K` Command Palette, native macOS menus, and a fast menu-bar `NSPopover`. On Linux — or when you pass `--web` on macOS — the exact same UI runs in your browser over a per-launch 256-bit tokenized loopback URL.

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-clients-dark.png" alt="Hemogoblin Clients view in Dark mode on macOS" width="100%" />
      <p align="center"><sub><strong>Clients (Dark)</strong> — 1-click Connect &amp; Migrate across 9 AI apps with inline issue resolution.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-clients-light.png" alt="Hemogoblin Clients view in Light mode on macOS" width="100%" />
      <p align="center"><sub><strong>Clients (Light)</strong> — Native macOS Light/Dark/System appearance with full parity.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-connections.png" alt="Hemogoblin Connections view showing multi-account Linear setup" width="100%" />
      <p align="center"><sub><strong>Connections</strong> — Multi-account grouping (Personal vs Work), Stopped vs Paused state, and inline repairs.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-tools.png" alt="Hemogoblin Tools view with Dynamic Discovery and context budget" width="100%" />
      <p align="center"><sub><strong>Tools &amp; Profiles</strong> — Per-profile tool budgets, Dynamic discovery (<code>hemo_search_tools</code> + <code>hemo_call_tool</code>), and unused-tool pruning.</sub></p>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/ui-activity.png" alt="Hemogoblin Activity Inspector showing live MCP calls with client attribution" width="75%" />
      <p align="center"><sub><strong>Activity Inspector</strong> — Live redacted JSON-RPC calls with client attribution, microsecond timings, Replay, and quick disable.</sub></p>
    </td>
  </tr>
</table>

| View | Purpose |
| --- | --- |
| **Clients** | Detect all 9 AI clients, preview comment-preserving config diffs, 1-click **Connect & migrate**, inspect `.bak` backups & restore, and resolve upstream issues inline |
| **Connections** | Add from the **Top-20 Official Connector Catalog** or custom stdio/HTTP, group multi-account OAuth connectors (e.g. Work + Personal) with distinct tool prefixes, inspect stderr tails, and repair missing commands |
| **Tools** | Switch named **Profiles**, toggle **Dynamic discovery** (`hemo_search_tools` + `hemo_call_tool`, ~357 tokens), track context budget and Cursor’s 40-tool limit, filter by Read-only / Destructive / **Schema changed** (Rug-Pull Guard), and prune unused tools |
| **Activity** | Live redacted JSON-RPC feed with client attribution, microsecond latency, byte/token estimates, **Replay**, **Open connection**, and **Disable tool** |
| **Settings** | Theme (`System` / `Dark` / `Light`), namespace separator, hot reload, `hide_dock_when_closed`, Open at Login, CLI symlink status, and diagnostics drawer (`⌘,`) |

Press **⌘K** anywhere to jump to a view, client, connection, profile, or exposed tool.

---

## Measured Footprint

Measured on Apple Silicon (`arm64`, macOS 15) with a Blood `v0.0.28` release build (`./scripts/build-macos.sh`, 133 Blood tests + 25 Bun frontend tests passing):

| Metric | Measurement |
| --- | --- |
| Release binary (`target/hemogoblin`) | **7.3 MiB** |
| Packaged macOS app (`target/Hemogoblin.app`) | **8.8 MiB** *(includes **~223 KiB** gzipped React/TS UI)* |
| Headless daemon RSS (`smoke.py 200 400`, 398 tools) | **12.5 MiB** (`12,832 KiB`, ~12.8 MB) |
| Desktop app physical footprint *(incl. WebKit helpers)* | **~95 MiB** open (`95.8 MiB` dark / `95.4 MiB` light) → **~52.5 MiB** closed |
| `stdio` bridge round-trip (`smoke.py 200 400`) | **87 µs** median / **150 µs** p95 |
| `serve` Streamable HTTP round-trip (`smoke.py 200 400`, 400 calls) | **144 µs** median / **270 µs** p95 *(live filter sync: **108 µs**, 12 allocs)* |
| Automated verification | **133** Blood tests + **25** Bun tests (381 assertions) + 3/3 isolated Python smoke suites |

Reproduce locally on macOS from the repository root:

```sh
make app
python3 scripts/smoke.py target/Hemogoblin.app/Contents/MacOS/hemogoblin 200 400
python3 scripts/smoke_oauth.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
python3 scripts/smoke_reconnect.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
```

---

## Features

- **1-click Connect & Migrate across 9 AI clients** — safely inspect and patch configs for **OpenCode**, **Claude Desktop**, **Claude Code**, **Cursor**, **VS Code**, **Codex**, **Windsurf**, **Zed**, and **Antigravity** with comment-preserving JSONC/TOML edits, workspace-bound server detection, automatic `0600` `.bak` backups, and 1-click restore.
- **Single-daemon `stdio` + Streamable HTTP gateway** — `hemogoblin stdio` bridges stdin/stdout over a private `0600` Unix domain socket (`daemon.sock`) to the single running daemon (auto-starting it if needed), so Claude Desktop and CLI clients share the same pooled upstreams, OAuth tokens, and live reloads as HTTP clients (`POST /mcp` and `POST /mcp/<profile>`). Pass `--standalone` to run an isolated in-process `stdio` gateway instead.
- **Profiles & Dynamic Tool Discovery** — bind any client to a named `[profiles.<name>]` via `/mcp/<profile>` or `--profile <name>`. Use `mode = "explicit"` for curated static tool subsets, or `mode = "dynamic"` to expose only `hemo_search_tools` and `hemo_call_tool` (~357 prompt tokens regardless of how many upstream tools you connect).
- **Top-20 Official Connector Catalog & Multi-Account OAuth 2.1** — one-click setup for Linear, GitHub, Notion, Slack, Figma, Sentry, Stripe, Supabase, Cloudflare, Context7, Filesystem, Postgres, SQLite, Playwright, Fetch, Memory, Brave Search, Atlassian / Jira, Google Drive, and Datadog. Full OAuth 2.1 with RFC 9728 discovery, dynamic client registration, PKCE, CIMD (`oauth_client_metadata_url`), fixed `oauth_redirect_port`, singleflight token refresh, and macOS Keychain storage on signed releases (`0600` private file store on dev builds).
- **Tool Rug-Pull Guard & LLM compatibility checks** — stores approved SHA-256 hashes of `(name, description, input_schema)` in `tool-hashes.json` (`0600`) and raises **Schema changed** alerts if a remote server silently alters a tool’s definition; flags tool names violating `^[a-zA-Z0-9_-]{1,64}$`.
- **Activity Inspector with client attribution & replay** — bounded redacted JSON-RPC ring buffer with secret stripping, 2 KiB truncation, client identification, `p50`/`p95` latencies, one-click tool **Replay**, and live per-tool disable.
- **Hardened local security** — macOS desktop control plane runs strictly in-process over `WKScriptMessageHandlerWithReply` (zero TCP mutation endpoints). Opt-in `--web` mode gates `/api/control/rpc` and `/api/control/events` behind a per-launch 256-bit bearer token. Every HTTP route enforces `Host` DNS-rebinding checks, `Origin` + `Sec-Fetch-Site` CSRF checks, and refuses non-loopback binds (`0.0.0.0` / LAN) without a configured bearer token.
- **Hot-reloaded config & login-shell `PATH` resolution** — atomic `0600` writes with `pkg/watch` hot reload keep unchanged servers running while invalid edits preserve the last-good config; macOS Finder launches automatically resolve your login-shell `PATH` (Homebrew, mise, asdf, volta, bun, cargo, pyenv, `~/.local/bin`).

## Architecture

```mermaid
flowchart LR
  subgraph Clients["9 Supported AI Clients"]
    HTTPClients["OpenCode · Cursor · VS Code · Codex · Windsurf · Zed · Antigravity · Claude Code"]
    StdioClients["Claude Desktop · CLI stdio"]
  end

  subgraph GW["Hemogoblin Single-Daemon Engine (Blood)"]
    HTTP["Streamable HTTP (POST /mcp, /mcp/profile)"]
    SOCK["Unix IPC Daemon (0600 daemon.sock)"]
    RT["Profile Router · Dynamic Discovery · Rug-Pull Guard"]
    TM["Activity Ring · Redaction · RSS / Latency"]
    WR["Config Watcher (TOML / JSON Hot Reload)"]
    CTRL["Control Plane RPC"]
  end

  subgraph UI["Control UI (React / Strict TS)"]
    MAC["macOS WKWebView + NSPopover (In-Process Bridge)"]
    WEB["Opt-in --web Browser UI (256-bit Token)"]
  end

  subgraph Upstreams["MCP Upstreams"]
    S1["Local stdio Subprocesses (Actor Pool)"]
    S2["Remote Streamable HTTP / SSE (AWS-LC TLS 1.3 + OAuth 2.1)"]
  end

  HTTPClients -->|"HTTP /mcp or /mcp/profile"| HTTP
  StdioClients -->|"hemogoblin stdio --profile"| SOCK
  HTTP --> RT
  SOCK --> RT
  RT --> TM
  WR -.-> RT
  MAC <-->|"WKScriptMessageHandlerWithReply (No TCP)"| CTRL
  WEB <-->|"Tokenized /api/control/rpc + SSE"| CTRL
  CTRL -.-> RT
  CTRL -.-> TM
  RT --> S1
  RT --> S2
```

---

## Quickstart & CLI

```bash
# 1. Launch the native macOS desktop UI + shared daemon (default)
hemogoblin
# (Or open target/Hemogoblin.app; pass --web on macOS or run `hemogoblin` on Linux for the browser UI)

# 2. Discover installed AI clients and preview a comment-preserving migration diff
hemogoblin clients list
hemogoblin clients connect cursor           # dry-run diff preview
hemogoblin clients connect cursor --write   # writes 0600 .bak backup, migrates servers, connects Cursor
hemogoblin clients backups                  # list timestamped backups
hemogoblin clients restore <backup-path>    # 1-click restore

# 3. Check live daemon health, run diagnostics, inspect logs, or restart cleanly
hemogoblin status
hemogoblin doctor
hemogoblin logs --lines 50
hemogoblin restart

# 4. Run headless or bridge a stdio client to a specific profile
hemogoblin serve --config hemogoblin.toml --port 7420
hemogoblin stdio --profile compact

# 5. Manage OAuth 2.1 sessions from the terminal
hemogoblin auth status
hemogoblin auth login linear_work --no-browser
hemogoblin auth refresh linear_work
hemogoblin auth logout linear_work

# 6. Install ~/.local/bin/hemogoblin symlink pointing to the current binary
hemogoblin install-cli
```

<details>
<summary><strong>All CLI commands, flags &amp; HTTP endpoints</strong></summary>

```text
COMMANDS:
  ui           Launch the native macOS WKWebView UI + daemon (default; uses --web on Linux)
  serve        Run the headless Streamable HTTP MCP gateway + 0600 Unix IPC daemon
  stdio        Bridge stdin/stdout MCP JSON-RPC to the running daemon (auto-starts daemon)
  status       Show live daemon status, PID, RSS, endpoint, and server health
  doctor       Diagnose config, 0600 permissions, OAuth store, PATH, CLI symlink, and AI clients
  logs         Show recent structured daemon/debug log lines (--lines N, default 50)
  restart      Restart the running daemon cleanly for this config directory
  clients      Inspect, connect/migrate, disconnect, list backups, or restore AI client configs (9 clients)
  import       Import MCP servers from OpenCode, Claude, Cursor, VS Code, Codex, Windsurf, Zed, Antigravity
  auth         Manage OAuth 2.1 authentication (status | login <id> | logout <id> | refresh <id>)
  inspect      Show configured servers and RSS offline (add --connect to probe live upstreams)
  init         Write a starter hemogoblin.toml configuration file
  install-cli  Install ~/.local/bin/hemogoblin symlink pointing to this executable

OPTIONS (accepted before or after subcommand; --flag=value supported):
  --config PATH     Config file path (.toml or .json)
  --host HOST       Override bind host (127.0.0.1, ::1, or 0.0.0.0 with bearer token)
  --port PORT       Override bind port (default: 7420)
  --profile NAME    Select a named client profile for `stdio` or `clients connect`
  --web             Opt-in browser Control UI (prints tokenized http://127.0.0.1:<port>/?token=... URL)
  --require-auth    Require Authorization: Bearer <token> even on loopback HTTP
  --standalone      Run `stdio` as an isolated in-process gateway instead of bridging to the daemon
  --json            Emit machine-readable JSON output
  --debug           Enable detailed structured logging & profiling (or HEMOGOBLIN_DEBUG=1)
  --debug-log PATH  Append NDJSON debug events to PATH (or HEMOGOBLIN_DEBUG_LOG=PATH)
  --no-browser      With `auth login`, print a private link to open in your preferred browser profile
  --connect         With `inspect`, start enabled servers and report tools, tokens, and errors
  --from SOURCE     Import source: auto | opencode | claude | cursor | vscode | codex | windsurf | zed | antigravity
  --file PATH       Specific client config JSON/TOML file to import or patch
  --out PATH        Output path for `init`, `import`, or `install-cli`
  --write           Apply changes in `import` or `clients connect`/`disconnect`
  --overwrite       Overwrite existing file/server IDs in `init` or `import`
  --lines N         Number of log lines to display in `logs` (default: 50)
  --force           Replace an existing regular file in `install-cli`
  -v, --version     Print version and exit
  -h, --help        Print help text and exit
```

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/mcp` | `POST` | Streamable HTTP MCP endpoint for the default profile |
| `/mcp/<profile>` | `POST` | Streamable HTTP MCP endpoint scoped to a named `[profiles.<profile>]` |
| `/health` | `GET` | Lightweight health probe (status, port, RSS, debug flag, server/tool counts, revision) |
| `/api/status` | `GET` | Full gateway status, self/peak/server RSS, context token savings, and traffic count |
| `/api/debug/profile` | `GET` | Per-op latency (`avg`/`p50`/`p95`/`max`), heap allocs, buffer copies, RSS, and server stats *(requires `--debug`)* |
| `/api/debug/events` | `GET` | Bounded newest-first redacted structured debug trace events *(requires `--debug`)* |
| `/api/debug/reset` | `POST` | Clears buffered debug events and aggregated profiling histograms *(requires `--debug`)* |
| `/api/control/rpc` | `POST` | Control-plane JSON RPC *(opt-in `--web` mode only; requires per-launch 256-bit bearer token)* |
| `/api/control/events` | `GET` | Live control-plane SSE stream *(opt-in `--web` mode only; requires per-launch 256-bit bearer token)* |

</details>

## Debug & Profiling

Pass `--debug` (or `HEMOGOBLIN_DEBUG=1`, or `debug = true` under `[gateway]`) to collect microsecond timings, heap allocation counts, allocated bytes, buffer copies, and macOS `physical_footprint_kb`. Add `--debug-log PATH` to append redacted NDJSON lines to disk (`hemogoblin stdio` always keeps `stdout` pure JSON-RPC).

```bash
make debug          # launch native macOS app with --debug + target/debug-trace.jsonl
make debug-serve    # launch headless gateway with --debug + target/debug-trace.jsonl
make debug-profile  # pretty-print GET /api/debug/profile
make debug-events   # pretty-print GET /api/debug/events
make bench          # run 5 Blood hot-path microbenchmarks (tests/bench_hotpaths.blood)
make profile        # run Blood allocation/line profiler on --help
```

## Client Setup

In most cases, you never need to edit JSON or TOML by hand — use **Clients → Connect & migrate** in the desktop app or `hemogoblin clients connect <slug> --write` from the terminal (supported slugs: `opencode`, `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex`, `windsurf`, `zed`, `antigravity`). Every edit preserves comments, creates a `0600` `.bak` backup, skips repo-local workspace servers by default, and can be undone with one click or `hemogoblin clients restore <backup-path>`.

If you prefer to configure a client manually, point HTTP-capable clients at `http://127.0.0.1:7420/mcp` (append `/<profile>` for a named profile) and `stdio` clients at `hemogoblin stdio` (add `"--profile", "<name>"` for a named profile; bridges into the same running daemon over `daemon.sock`):

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>HTTP clients</strong> (OpenCode, Cursor, VS Code, Windsurf, Zed, Claude Code, Antigravity)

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
      <strong>stdio clients</strong> (Claude Desktop — bridges to shared daemon)

```json
{
  "mcpServers": {
    "hemogoblin": {
      "command": "/Users/you/.local/bin/hemogoblin",
      "args": ["stdio"]
    }
  }
}
```
    </td>
  </tr>
</table>

## Configuration

Hemogoblin reads `.toml` or `.json` files (defaulting to `./hemogoblin.toml`, then `~/Library/Application Support/Hemogoblin/hemogoblin.toml` on macOS or `~/.config/hemogoblin/hemogoblin.toml` on Linux). See [`examples/hemogoblin.example.toml`](examples/hemogoblin.example.toml) for a complete annotated reference. `${VAR}` placeholders expand from the process environment; unset variables remain literal.

```toml
schema_version = 1
default_profile = "default"

[gateway]
host = "127.0.0.1"
port = 7420
endpoint = "/mcp"
separator = "__"
theme = "system"             # "system" | "dark" | "light"
hot_reload = true
auth_token_required = false  # true enforces Bearer auth even on 127.0.0.1
hide_dock_when_closed = false

[servers.filesystem]
name = "Filesystem"
enabled = true
prefix = "fs"
transport = "stdio"
command = "npx"
args = ["-y", "@modelcontextprotocol/server-filesystem", "."]

[servers.filesystem.filters]
allow_tools = ["read_*", "list_*", "search_*"]
deny_tools = ["delete_*", "write_*"]

[servers.linear_work]
name = "Linear"
account = "work"
prefix = "linear_work"
transport = "http"
url = "https://mcp.linear.app/mcp"
# oauth_client_metadata_url = "https://example.com/oauth-client.json"
# oauth_redirect_port = 43123

[profiles.coding]
display_name = "Coding"
mode = "explicit"
servers = ["filesystem", "linear_work"]
deny_tools = ["*_delete_*"]

[profiles.compact]
display_name = "Compact (Dynamic)"
mode = "dynamic"             # exposes only hemo_search_tools + hemo_call_tool (~357 tok)
```

> **Filter precedence:** `disabled_tools` and `deny_*` patterns always override `allow_*` patterns (`*` and `?` globs).

## Building from Source

Hemogoblin targets **Apple Silicon Macs (`macOS 15+`, `arm64`)** with **[Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28)**. Cryptography and TLS 1.3 use `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly.

### macOS on Apple Silicon (Primary)

Prerequisites:
- **macOS 15+** on Apple Silicon (`arm64`) and **Xcode Command Line Tools 16.3+** (`xcode-select --install`)
- **Blood `v0.0.28`** (`export PATH="$HOME/.blood/bin:$PATH"`)
- **[Bun](https://bun.sh/)** (builds the `web/` TypeScript/React UI bundle; pass `--skip-web` to skip)

```bash
# Frontend checks & build (strict TypeScript — zero `any`, zero `as ` casts)
cd web && bun install --frozen-lockfile && bun run typecheck && bun test && bun run build && cd ..

# Full Blood check, test, arm64 release build, WebView bundle & ad-hoc signed .app
./scripts/build-macos.sh
./scripts/build-macos.sh --install   # also install to ~/Applications and symlink ~/.local/bin/hemogoblin
./scripts/build-macos.sh --dev       # fast dev binary (target/hemogoblin-dev)

# Common Makefile shortcuts
make check          # blood check
make test           # blood test --show-output (133 tests)
make web-test       # bun test (25 tests)
make app            # target/hemogoblin + target/Hemogoblin.app
make dmg            # build & verify local target/local/Hemogoblin.dmg (requires uv)
make smoke          # run smoke.py, smoke_oauth.py, and smoke_reconnect.py
```

### Signing, Notarizing & Homebrew Cask

For public macOS distribution, configure a Developer ID Application identity and an `xcrun notarytool` keychain profile, then run [`scripts/sign-and-notarize.sh`](scripts/sign-and-notarize.sh):

```bash
export DEVELOPER_ID_APPLICATION="Developer ID Application: Your Org (TEAMID)"
export NOTARY_KEYCHAIN_PROFILE="hemogoblin-notary"
./scripts/sign-and-notarize.sh
```

The script builds `target/Hemogoblin.app`, signs it with Hardened Runtime and a secure timestamp, submits and staples the app, builds and notarizes the distribution DMG, and writes the verified image and SHA-256 checksum to `target/distribution/<version>/`. Update the `version` and `sha256` fields in [`packaging/homebrew/hemogoblin.rb`](packaging/homebrew/hemogoblin.rb) when publishing a GitHub release.

### Linux `x86_64` (Secondary)

Prerequisites: **Blood `v0.0.28`**, **Clang 19+** (e.g. `clang-20` on Ubuntu 24.04), and **Bun** if you want the `--web` browser Control UI (`web/dist/`). No desktop/GPU libraries are required.

```bash
export BLOOD_CC=clang-20
cd web && bun install --frozen-lockfile && bun run build && cd ..
blood pkg fetch && blood check && blood test --show-output
blood build --release -o target/hemogoblin
./target/hemogoblin --web    # starts gateway + tokenized browser Control UI
```

## Project Layout

```text
hemogoblin/
├── src/
│   ├── main.blood              # CLI entrypoint (ui, serve, stdio, status, doctor, logs, restart, clients, import, auth, inspect, init, install-cli)
│   ├── config/
│   │   ├── config.blood        # schema_version=1 TOML/JSON parsing, validation, profiles, diffing, atomic 0600 persistence
│   │   ├── importer.blood      # JSONC/TOML discovery across 9 AI clients
│   │   └── client_sync.blood   # Comment-preserving bidirectional client patching, 0600 .bak backups & restore
│   └── gateway/                # Modular Blood MCP gateway engine
│       ├── engine.blood        # GatewayEngine state, lifecycle, snapshots & hot reload
│       ├── dispatch.blood      # Async tool/resource/prompt dispatch & client attribution
│       ├── router.blood        # Glob filters, namespacing, Rug-Pull SHA-256 schema hashes & token accounting
│       ├── profiles.blood      # Per-client profiles & Dynamic Discovery (hemo_search_tools / hemo_call_tool)
│       ├── catalog.blood       # Top-20 curated official MCP connector catalog
│       ├── control_api.blood   # In-process WKWebView & opt-in --web Control Plane RPC dispatcher
│       ├── http_server.blood   # Streamable HTTP (/mcp, /mcp/<profile>), Host/Origin/CSRF/Bearer security, --web SPA
│       ├── streams.blood       # Async HTTP connection pool, SSE event streams & client tracking
│       ├── stdio_server.blood  # Standalone & watched stdio MCP transport
│       ├── upstream.blood      # Pooled stdio actor threads + remote HTTP/SSE client transport
│       ├── connect.blood       # Parallel upstream connection, retry backoff & crash draining
│       ├── mutations.blood     # Config/server/filter/profile mutation helpers
│       ├── oauth.blood         # OAuth 2.1 (RFC 9728, PKCE, CIMD, fixed port, singleflight refresh, Keychain/0600 store)
│       ├── oauth_worker.blood  # Background browser OAuth worker with generation guards
│       ├── telemetry.blood     # Bounded redacted Activity ring, p50/p95 latencies, Darwin/Linux RSS
│       ├── debug.blood         # DebugSpan intrinsics, NDJSON trace sink & /api/debug/* JSON
│       └── watcher.blood       # pkg/watch config watcher with self-write suppression
├── native/                     # Native macOS shell & POSIX C23 FFI helpers
│   ├── macos_webview.{h,m}     # WKWebView, hemo://app/ scheme, WKScriptMessageHandlerWithReply, NSPopover
│   ├── macos_menu.m            # AppKit menus, login-item helpers & URL opening
│   ├── macos_icon.m            # CoreGraphics vector renderer for AppIcon.icns & runtime icon
│   ├── macos_keychain.m        # Developer-ID-gated macOS Keychain secret storage
│   ├── daemon_ipc.{h,c}        # Single-instance lock, 0600 AF_UNIX daemon.sock, stdio bridge & signals
│   ├── executable.c            # Self-executable path, login-shell PATH & install-cli symlink
│   └── private_file.c          # Atomic 0600/0700 private file & directory writes
├── web/                        # Strict TypeScript / React 19 / Vite 8 / Tailwind v4 Control UI (zero `any`, zero `as `)
│   └── src/                    # Views (Clients, Connections, Tools, Activity, Settings), decoders, store & 25 Bun tests
├── packaging/homebrew/         # Homebrew Cask template (hemogoblin.rb)
├── scripts/                    # build-macos.sh, sign-and-notarize.sh, archive-macos.py & Python smoke suites
├── tests/                      # 133 Blood unit/integration/security/E2E tests & 5 hot-path microbenchmarks
├── examples/                   # Annotated sample configuration (hemogoblin.example.toml)
└── docs/assets/                # Cover banner, vector emblem & macOS UI screenshots
```

## Contributing & Community

- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md) — private vulnerability reporting via GitHub Security Advisories
- [Changelog](CHANGELOG.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)

## License

Released under the [MIT License](LICENSE). Built with [Blood](https://github.com/anomalyco/blood).
