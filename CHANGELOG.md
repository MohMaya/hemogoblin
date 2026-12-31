# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The Mac app releases graphics resources when the window closes. Debug profiles include the process’s physical memory footprint on macOS.

- Recover from a busy gateway port automatically or retry from the Mac menu bar or Overview.

- Clients connecting at login can wait for the initial tool list and receive live catalog changes over HTTP.

- The Mac menu bar keeps the gateway available after you close the window. Check tool count, copy the MCP URL, reopen Hemogoblin, or turn off automatic startup at login.

- Finder launches can find local connectors in common macOS install folders. Repair a missing program in Servers without recreating the account.
- A Mac disk image with an Applications shortcut and a Retina installation guide. The build verifies that the copied app works after the disk image is ejected.
- **Apple Silicon macOS (`arm64`, macOS 15+) as primary target:** native Darwin RSS telemetry (`std.perf.rss_bytes()` / `std.perf.peak_rss_bytes()` + `proc_pid_rusage` for child PIDs), `scripts/build-macos.sh` (builds `target/hemogoblin`, packages & ad-hoc signs `target/Hemogoblin.app`, generates `AppIcon.icns`, supports `--dev`, `--skip-tests`, `--no-app`, `--install`, `--open`), `Makefile`, and primary `macos-15` CI job alongside secondary `linux-x86_64`.
- **Debug & Profiling Mode:** `--debug`, `--debug-log PATH`, `HEMOGOBLIN_DEBUG=1`, `HEMOGOBLIN_DEBUG_LOG`, `[gateway]` `debug`/`debug_log`/`debug_capacity` settings, `src/gateway/debug.blood` (`DebugSpan` timing/heap alloc/byte/buffer-copy counters, redacted NDJSON trace ring, per-op `p50`/`p95`/`max` profiler), instrumentation across gateway/HTTP/stdio/watch/UI workflows, and `GET /api/debug/profile`, `GET /api/debug/events`, `POST /api/debug/reset` endpoints.
- **Accounts and sign-in.** Add a second account with a separate tool prefix and filters. Open the sign-in link in a chosen browser profile from the app or with `hemogoblin auth login <id> --no-browser`. The CLI checks the connector after sign-in and reports unavailable servers separately from empty tool lists.
- **MCP compatibility.** OAuth discovery, dynamic registration, PKCE, token refresh, private account storage, legacy protocol fallback and server-specific resource templates.
- **macOS Dock/app icon & sidebar brand logo:** `native/macos_icon.m` CoreGraphics vector renderer matching the horned blood-droplet emblem from `docs/assets/cover.svg` (also updated in `docs/assets/logo.svg`) in Apple HIG rounded-tile proportions — powers multi-resolution `AppIcon.icns` in `target/Hemogoblin.app`, runtime `NSApplication.applicationIconImage` for bare CLI launches, and a pure-Blood vector canvas logo in the sidebar header. `make run` / `make debug` now launch through `target/Hemogoblin.app/Contents/MacOS/hemogoblin` on Apple Silicon macOS.
- **Debug-mode performance & UX fixes:** eliminated `watch_config_loop` self-trigger feedback loop on debug trace JSONL logs (`classify_watch_batch` + ignore patterns), parallelized `GatewayEngine.connect_all` via `scope { fork { ... } }`, added OpenCode nested `mcp.servers.<id>` import support, and replaced `redact_preview` scanning with a zero-allocation `find_bearer_ascii` fast path (**32.5× speedup** in `blood bench`).
- **Hot-path benchmarks & debug tests:** `tests/debug_tests.blood`, `tests/oauth_tests.blood`, and `tests/bench_hotpaths.blood` (`blood bench`: `glob_match`, `redact_preview`, `route_table_build`, `strip_jsonc`, `ui_draw_overview`).
- **JSONC & Antigravity importer:** string-literal-aware `strip_jsonc` for OpenCode `opencode.jsonc`, `serverUrl` + `Antigravity` support (`~/.gemini/config/mcp_config.json`), macOS-first VS Code config discovery, 5-client Overview snippet switcher, and parent-directory creation in `save_config`.
- **macOS default config fallback:** resolves `~/Library/Application Support/Hemogoblin/hemogoblin.toml` (then `~/.config/hemogoblin/hemogoblin.toml`) when `./hemogoblin.toml` is absent.
- Custom cover banner, UI preview visuals, vector emblem, and OSS community templates (`CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and PR templates).

### Fixed
- Tool switches now apply the selected state once, even if clicks arrive twice. Turning a tool back on removes duplicate exclusions for that account and preserves broader filter rules.
- Copied client configurations keep using the running HTTP address until restart. Settings shows the saved address alongside it, and `/api/status` reports when a restart is needed.
- Launching Hemogoblin through `PATH` now gives desktop clients the executable’s full path, even when they start in another folder.
- The Servers list keeps long account names on separate rows. Keyboard focus returns to the opening button when you cancel setup, and validation errors appear beside their fields.
- When a local stdio server disconnects during a request, the gateway withdraws its tools and honors `auto_restart` independently of file watching. The interrupted action is never replayed.
- Replacing a connector while a request is running can no longer restore the previous connection when its reply arrives. Hemogoblin tells the client to check the original account before retrying.
- Stdio clients now receive tool-list changes while idle when hot reload is enabled. The HTTP and stdio bridges reuse the validated catalog after each change.
- A browser approval no longer claims the server is connected before sign-in finishes. The CLI checks that the server responds, including when it has zero tools.
- Canceling a replacement sign-in keeps the current account connected. Saving and removing accounts now report file errors and preserve malformed account files.
- Servers that deny permission no longer trigger an automatic token refresh. An expired session still gets one refresh attempt when available.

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
