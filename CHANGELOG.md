# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Custom cover banner, UI preview visuals, vector emblem, and OSS community templates (`CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and PR templates).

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
