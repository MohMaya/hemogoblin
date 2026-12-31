# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Native macOS `WKWebView` + `NSPopover` shell & Linear-class Control UI:** Replaced the `pkg/ui` renderer with a native AppKit/WebKit shell (`native/macos_webview.{h,m}`) hosting a Strict TypeScript / React 19 / Vite 8 / Tailwind CSS v4 frontend (`web/`, ~223 KiB gzipped, zero `any` / zero `as ` casts, 25 Bun unit/contrast tests). Includes 5 views (**Clients**, **Connections**, **Tools**, **Activity**, **Settings**), `⌘K` Command Palette, System/Dark/Light appearance, optional `hide_dock_when_closed`, native folder picker (`NSOpenPanel`), Reveal in Finder, and a fast menu-bar `NSPopover`.
- **1-click Connect & Migrate across 9 AI clients:** Expanded discovery, import, and bidirectional config patching (`src/config/client_sync.blood`, `src/config/importer.blood`) to **OpenCode**, **Claude Desktop**, **Claude Code**, **Cursor**, **VS Code**, **Codex**, **Windsurf**, **Zed**, and **Antigravity** with comment-preserving JSONC/TOML diffs, workspace-bound server detection, automatic `0600` `.bak` backups, and 1-click restore.
- **Single-daemon `stdio` bridge & Unix IPC (`native/daemon_ipc.{h,c}`):** `hemogoblin stdio` now bridges over a private `0600` `AF_UNIX` socket (`daemon.sock`) to the single running daemon (auto-starting it when absent and enforcing a single-instance `daemon.lock` with second-instance `focus_window`), so stdio clients share pooled upstreams, OAuth sessions, hot reloads, and `--profile` routing with HTTP clients. Added `--standalone` for isolated in-process stdio execution.
- **Profiles & Dynamic Tool Discovery (`src/gateway/profiles.blood`):** Added `schema_version = 1`, `default_profile`, and `[profiles.<name>]` supporting both `mode = "explicit"` (curated tool subsets via `/mcp/<profile>` or `--profile`) and `mode = "dynamic"` (exposing only `hemo_search_tools` and `hemo_call_tool` at ~357 prompt tokens).
- **Top-20 Official Connector Catalog (`src/gateway/catalog.blood`):** Curated one-click templates for Linear, GitHub, Notion, Slack, Figma, Sentry, Stripe, Supabase, Cloudflare, Context7, Filesystem, Postgres, SQLite, Playwright, Fetch, Memory, Brave Search, Atlassian / Jira, Google Drive, and Datadog.
- **Tool Rug-Pull Guard & usage-aware pruning (`src/gateway/router.blood`):** Persists SHA-256 fingerprints of `(name, description, input_schema)` in `tool-hashes.json` (`0600`) to detect silent upstream tool schema mutations (**Schema changed** alerts), validates LLM tool-name rules (`^[a-zA-Z0-9_-]{1,64}$`), and tracks per-tool usage for unused-tool pruning.
- **Activity Inspector with client attribution & replay:** Records client attribution on inbound HTTP/stdio calls and supports one-click **Replay**, **Open connection**, and **Disable tool** from the Activity view.
- **Opt-in `--web` browser Control UI:** Serves the bundled `web/dist/` SPA and token-gated `/api/control/rpc` + `/api/control/events` SSE over loopback HTTP (opt-in on macOS, automatic for `hemogoblin ui` on Linux).
- **Expanded CLI:** Added `status`, `doctor`, `logs` (`--lines`), `restart`, `clients` (`list|connect|disconnect|backups|restore`), `install-cli` (`--out`, `--force`), `auth refresh <id>`, global `--profile`, `--standalone`, `--web`, `--require-auth`, and `--json` flags, plus login-shell `PATH` resolution (`native/executable.c`).
- **OAuth 2.1 enhancements:** Added Client ID Metadata Document support (`oauth_client_metadata_url`), fixed callback port (`oauth_redirect_port`), singleflight token refresh (`OAuthRefreshGate`), and Developer-ID-gated macOS Keychain storage (`native/macos_keychain.m`) with `0600` file fallback on dev/unsigned builds.
- **Distribution & packaging:** Added automated Developer ID signing/notarization/stapling script (`scripts/sign-and-notarize.sh`) and Homebrew Cask template (`packaging/homebrew/hemogoblin.rb`).
- **Expanded test suite:** Grew Blood coverage to **133** automated tests (`client_sync_tests`, `control_api_tests`, `e2e_mcp_tests`, `security_cli_tests`, plus expanded config/importer/oauth/router/telemetry/gateway tests) alongside **25** Bun frontend tests and updated `bench_dynamic_search_tools` hot-path microbenchmark.
- **Apple Silicon macOS (`arm64`, macOS 15+) & menu-bar lifecycle:** Native Darwin RSS & `physical_footprint_kb` telemetry (`proc_pid_rusage`), `scripts/build-macos.sh`, `Makefile`, CoreGraphics `AppIcon.icns` generator (`native/macos_icon.m`), macOS disk image builder (`scripts/archive-macos.py`), automatic busy-port recovery, Finder `PATH` resolution, and `--debug` profiling (`GET /api/debug/profile`, `/api/debug/events`, `POST /api/debug/reset`).

### Changed

- **Modularized Blood gateway engine:** Split `src/gateway/gateway.blood` into focused modules (`engine`, `dispatch`, `router`, `profiles`, `catalog`, `control_api`, `http_server`, `streams`, `stdio_server`, `upstream`, `connect`, `mutations`, `oauth`, `oauth_worker`, `telemetry`, `debug`, `watcher`) and removed legacy `src/ui/` and `tests/ui_tests.blood`.
- **Async HTTP dispatch & stream pool:** Offloaded inbound HTTP MCP tool/resource/prompt dispatches onto worker threads so slow upstreams do not block the event loop or health probes, while recording truthful end-to-end latencies and client attribution.
- Reorganized repository layout into `src/` (`config/`, `gateway/`, `main.blood`), `native/`, `web/`, `packaging/`, `scripts/`, `tests/`, and `examples/`.

### Fixed

- Resolved implicit `default` profile handling when custom `[profiles.*]` exist without an explicit `[profiles.default]` block.
- Fixed clean `SIGINT`/`SIGTERM` shutdown across native `WKWebView`, `--web`, and `serve` modes so daemon locks, sockets, and child processes drain promptly with exit code `0`.
- Fixed `resolve_web_dist_dir` lookup when launching `--web` from outside the repository root (resolves `Contents/Resources/web` relative to the executable).
- Drained `stdio` crash retries deterministically and enforced `auto_restart` independently of file watching without replaying interrupted calls.
- Prevented late responses from a replaced upstream connection from restoring stale state or tool inventories.
- Fixed double-click tool toggle races, preserved broader filter rules when re-enabling exact `disabled_tools`, and ensured live catalog notifications reach idle `stdio` and streaming HTTP clients.
- Fixed `watch_config_loop` self-trigger feedback loops on config saves and debug trace logs, and ensured OAuth sign-in verifies live connectivity and distinguishes `403` permission denials from expired sessions.

### Security

- **In-process macOS control plane:** Desktop macOS UI communicates exclusively over `WKScriptMessageHandlerWithReply` with bundled `hemo://app/` assets — zero TCP control-plane mutation endpoints are exposed by default.
- **Per-launch 256-bit `--web` control token:** Opt-in `--web` mode gates `/api/control/rpc` and `/api/control/events` with a fresh 256-bit constant-time-verified bearer token.
- **HTTP DNS-rebinding & CSRF hardening:** Every HTTP route validates `Host` (rejecting missing, duplicate, non-loopback, or mismatched-port headers), `Origin`, and `Sec-Fetch-Site` (`cross-site`/`same-site` blocked), and adds `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **Fail-closed non-loopback & `--require-auth` enforcement:** Refuses binding non-loopback addresses (`0.0.0.0`, `::`, LAN IPs) without a configured bearer token; added `auth_token_required = true` / `--require-auth` for loopback bearer auth.
- **OAuth SSRF & private storage hardening:** Enforced dial-time SSRF guards on OAuth discovery/token endpoints, strict `0600`/`0700` file/socket/backup permissions (`native/private_file.c`), and Developer-ID-signed macOS Keychain gating.

## [0.1.0] - 2026-12-30

### Added
- Single-binary MCP gateway written in Blood `v0.0.28` (`crypto.awslc` + `tls.awslc` TLS 1.3).
- Unified Streamable HTTP (`POST /mcp`) and `stdio` (`hemogoblin stdio`, `stderr`-only logging) routing to local `stdio` subprocesses (pooled actor threads) and remote HTTP/SSE MCP servers.
- Per-server namespacing (configurable separator, default `__`) with collision disambiguation (`_2`, `_3`, ...).
- Glob-based `allow_*` / `deny_*` filtering (`*`, `?`) and live per-tool toggles (`disabled_tools`), with estimated active/saved context token accounting.
- Hot-reloaded `.toml` and `.json` config via `pkg/watch` with atomic saves, config diffing (unchanged upstreams stay alive), and last-good preservation on invalid edits.
- Live JSON-RPC traffic inspector backed by a bounded ring buffer with secret/bearer redaction, 2 KiB payload truncation, `p50`/`p95` latency percentiles, and Linux `/proc/<pid>/status` `VmRSS` telemetry.
- One-click discovery and merge importer for **OpenCode**, **Claude Desktop**, **Cursor**, and **VS Code** (`servers` and `mcp.servers`).
- Native desktop UI (`pkg/ui`) modeled on `anomalyco/hex` (OpenCode v2 design language): 216 pt sidebar, Dark & Light themes, `⌘K` Quick-Find, Add Server modal, and 6 panes (Overview, Servers, Tools & Context, Inspector, Import, Settings).
- Diagnostics HTTP endpoints: `GET /health` and `GET /api/status`.
- CLI subcommands: `ui` (default), `serve`, `stdio`, `import`, `inspect`, `init`, `--version`, `--help`.
- 26 automated tests across config, importer, router, telemetry, gateway (including real Python `stdio` MCP subprocess), and headless UI (`ui.FakeShell`).

### Measured Footprint (Linux `x86_64`, `--release`)
- Binary size: **7.7 MB** (`8,019,040` bytes, stripped ELF)
- `hemogoblin inspect` RSS: **5.1 MB**
- `hemogoblin serve` live `VmRSS`: **6.7 MB** (`6,860 kB`, 3 threads) while routing a live `stdio` upstream
