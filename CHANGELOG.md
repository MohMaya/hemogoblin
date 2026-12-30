# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Apple Silicon macOS (`arm64`, macOS 15+) as primary target:** native Darwin RSS telemetry (`std.perf.rss_bytes()` / `std.perf.peak_rss_bytes()` + `proc_pid_rusage` for child PIDs), `scripts/build-macos.sh` (builds `target/hemogoblin`, packages & ad-hoc signs `target/Hemogoblin.app`, generates `AppIcon.icns`, supports `--dev`, `--skip-tests`, `--no-app`, `--install`, `--open`), `Makefile`, and primary `macos-15` CI job alongside secondary `linux-x86_64`.
- **Debug & Profiling Mode:** `--debug`, `--debug-log PATH`, `HEMOGOBLIN_DEBUG=1`, `HEMOGOBLIN_DEBUG_LOG`, `[gateway]` `debug`/`debug_log`/`debug_capacity` settings, `src/gateway/debug.blood` (`DebugSpan` timing/heap alloc/byte/buffer-copy counters, redacted NDJSON trace ring, per-op `p50`/`p95`/`max` profiler), instrumentation across gateway/HTTP/stdio/watch/UI workflows, and `GET /api/debug/profile`, `GET /api/debug/events`, `POST /api/debug/reset` endpoints.
- **MCP OAuth 2.1 & Multi-Account Connectors:** RFC 9728 / RFC 8414 discovery, Dynamic Client Registration (RFC 7591), PKCE `S256`, loopback `127.0.0.1` callback with monotonic deadline, silent token refresh (+ single 401/403 retry), owner-only `0600` token store (`oauth-tokens.json`), `hemogoblin auth status|login|logout` CLI, Grok-Bot-style auth status badges/banners & `+ Add Another Account` modal (`account` label + isolated per-account namespaces/tokens), automatic `ProtocolMode.Legacy` fallback on `VersionMismatch`, and duplicate resource template (`skill://{+path}`) disambiguation (`hemo://<server_id>/...`).
- **macOS Dock/app icon & sidebar brand logo:** `native/macos_icon.m` CoreGraphics vector renderer matching the horned blood-droplet emblem from `docs/assets/cover.png` (also updated in `docs/assets/logo.svg`) in Apple HIG rounded-tile proportions — powers multi-resolution `AppIcon.icns` in `target/Hemogoblin.app`, runtime `NSApplication.applicationIconImage` for bare CLI launches, and a pure-Blood vector canvas logo in the sidebar header. `make run` / `make debug` now launch through `target/Hemogoblin.app/Contents/MacOS/hemogoblin` on Apple Silicon macOS.
- **Debug-mode performance & UX fixes:** eliminated `watch_config_loop` self-trigger feedback loop on debug trace JSONL logs (`classify_watch_batch` + ignore patterns), parallelized `GatewayEngine.connect_all` via `scope { fork { ... } }`, added OpenCode nested `mcp.servers.<id>` import support, and replaced `redact_preview` scanning with a zero-allocation `find_bearer_ascii` fast path (**32.5× speedup** in `blood bench`).
- **Hot-path benchmarks & debug tests:** `tests/debug_tests.blood`, `tests/oauth_tests.blood`, and `tests/bench_hotpaths.blood` (`blood bench`: `glob_match`, `redact_preview`, `route_table_build`, `strip_jsonc`, `ui_draw_overview`). 44 automated tests passing on macOS arm64.
- **JSONC & Antigravity importer:** string-literal-aware `strip_jsonc` for OpenCode `opencode.jsonc`, `serverUrl` + `Antigravity` support (`~/.gemini/config/mcp_config.json`), macOS-first VS Code config discovery, 5-client Overview snippet switcher, and parent-directory creation in `save_config`.
- **macOS default config fallback:** resolves `~/Library/Application Support/Hemogoblin/hemogoblin.toml` (then `~/.config/hemogoblin/hemogoblin.toml`) when `./hemogoblin.toml` is absent.
- Custom cover banner, UI preview visuals, vector emblem, and OSS community templates (`CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and PR templates).

### Measured Footprint (Apple Silicon macOS `arm64`, `--release`)
- Binary size: **6.6 MiB** (`6,968,919` bytes, native `arm64` Mach-O)
- `hemogoblin inspect` RSS: **7.1 MB** (native `proc_pid_rusage`)
- `hemogoblin serve` startup RSS: **8.7 MB** (`--debug`)
- `hemogoblin serve` live RSS: **8.8 MiB** (`9,056 KiB` self-reported; `10,176 KiB` `ps`) routing a live Python `stdio` upstream (`14.0 MiB` child RSS)

### Changed
- Reorganized repository layout into `src/` (`config/`, `gateway/`, `ui/`, `main.blood`), `tests/`, and `examples/`.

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
