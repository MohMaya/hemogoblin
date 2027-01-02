# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **One-click Grok Build setup:** Added Grok Build (`grok-build`) as a tenth client, with discovery, comment-preserving migration, disconnect, and restore for `$GROK_HOME/config.toml` (default `~/.grok/config.toml`) and `<repo>/.grok/config.toml`. Grok Build connections receive tool names it accepts (`fs_read_file` for `fs__read_file`) through `?client=grok-build` or `linetap stdio --client grok-build`. Migration preserves disabled servers and tools and leaves servers protected by Grok Build permission rules in place. `linetap clients` now prints warnings, including in `--json` output.

## [0.2.0] - 2027-01-02

### Changed
- **Renamed project from Hemogoblin to Linetap:** Updated CLI binary (`linetap`), macOS app (`Linetap.app`, `io.linetap.app`), DMG installer (`Linetap.dmg`), custom URL scheme (`linetap://app/`), dynamic discovery tools (`linetap_search_tools` / `linetap_call_tool`), environment prefix (`LINETAP_*`), config filename (`linetap.toml`), Homebrew Cask (`packaging/homebrew/linetap.rb`), docs, and brand mark. Existing client configs using `hemogoblin` / `hemogoblin-dev` are automatically detected as self-entries and migrated to `linetap`.
- **Redesigned macOS DMG installer cover:** Switched `archive-macos.py` to `dmgbuild==2.0.0` (`diskutil`-backed for macOS 27), resized `window_rect` to account for Finder's title bar, and rebuilt `scripts/installer-background.swift` with a dark branded header and light drop stage for legible Finder labels in Light and Dark Mode.
- **Added macOS-only CI/CD and release workflow:** Added SHA-pinned `.github/workflows/ci.yml` (`macos-15`) and tag-triggered `.github/workflows/release.yml` (dual-mode Developer ID + notarization or verified ad-hoc `Linetap.dmg` + `.sha256`).
- **Added `blood-resource.json` (spec v1.2.0):** Documents capabilities, platforms, screenshots, and safety notes for Blood ecosystem registries.

### Removed
- Removed deprecated spike and smoke helper scripts (`scripts/smoke_accessibility.{m,py}`, `scripts/smoke_opencode.py`, `scripts/smoke_account.py`, `scripts/spike_webview.m`, `scripts/bench_webview_spike.py`, `docs/assets/ui-provider-logos.png`).

## [Unreleased]

### Added

- **Heavy performance pass (`CachedProfileView`, `SafePooledHttpClient`, pool & UI backpressure):**
  - Cached profile views keyed by `(catalog_revision, profile_name)` with a single shared `build_route_table_inner` path and pre-lowercased, pre-encoded `SearchToolEntry` indexes (reading live `tool_usage` counts).
  - Replaced per-request `http.ClientFetch` scopes with `SafePooledHttpClient` backed by `http.ClientReactorCore` keep-alive sockets and a retryable cached `tls.TrustStore`, enforcing SSRF blocking, DNS-pinning, 3xx redirect validation, single retry on `retryable_stale`, non-EINTR `poll_once` cancellation/error propagation, and `execute_all` body/batch byte caps.
  - Added bounded per-server HTTP client pooling (`HTTP_CLIENT_POOL_MAX_PER_SERVER = 4`) with `connection`-guarded `http_in_flight` accounting, fail-closed `ResolvedHttpClientTemplate` env/bearer resolution, and a 24-worker dispatch pool.
  - Split `ui_state_revision` from `event_revision` so routine `.Ok` tool calls push `activity_appended` deltas without triggering UI `refreshAll()` storms; added `snapshot_meta()`, zero-clone `TrafficRing` helpers, and React `refreshAll()` coalescing with a `150ms` debounce.
  - Verified on 516 active tools (190/190 read-only calls OK, 0 errors): `hemo_search_tools` **8.5× faster**, unknown-tool error path **23× faster**, Wave C `p50` **10.5× faster** (`3,309ms` → `315ms`), Stage 1 heap churn **-98.5%**, and Stage 2/4 `control.rpc` storms **-99.8% / -100%**.
- **Linear-caliber UI craft, typography, iconography & keyboard-first navigation:**
  - Bundled offline **Inter Variable** + **Geist Mono** with a strict 7-token typography scale, **Lucide** (`strokeWidth={1.75}`) UI icons, **Simple Icons** brand marks, unified `7px` radius / `32px` control heights, `@base-ui/react/tooltip` (`AppTooltip`, zero native `title=` tooltips), clipped cards on `.hemo-dot-canvas`, and automated design-system lint gate (`bun run lint`: 20 tests, 293 assertions).
  - Redesigned **Connections** with collapsible multi-account groups, inline renaming, smart tool prefixes, destructive Sign out placement, and calm `MotionConfig` transitions with zero layout jumps.
  - Implemented app-wide keyboard navigation (`⌘K` Command Palette, `⌘N` Add Connection with immediate search focus + first-item auto-selection, arrow-key navigation across lists and grids, layered `Escape`, and interactive target guards for Base UI switches/tabs).
  - Added native macOS window dragging, playful OAuth callback HTML, and unified Cloudflare OAuth endpoint (`https://mcp.cloudflare.com/mcp`).
- **Organized documentation & real Retina screenshots:** Split docs into [`docs/architecture.md`](docs/architecture.md), [`docs/standards.md`](docs/standards.md), [`docs/performance.md`](docs/performance.md), and [`docs/cli-and-config.md`](docs/cli-and-config.md); refreshed `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `AGENTS.md`, and `.github/PULL_REQUEST_TEMPLATE.md`; captured fresh 2× Retina screenshots from the real running app using synthetic demo data.
- **Native macOS `WKWebView` + `NSPopover` shell & 9-client sync:** Replaced `pkg/ui` with `native/macos_webview.{h,m}` + Strict TypeScript / React 19 / Vite 8 / Tailwind CSS v4 (`web/`, zero `any` / zero `as ` casts), comment-preserving bidirectional sync across 9 AI clients (`src/config/client_sync.blood`), single-daemon `AF_UNIX` `daemon.sock` bridge (`native/daemon_ipc.{h,c}`), Profiles & Dynamic Discovery, Top-20 Official Connector Catalog, SHA-256 Rug-Pull Guard (`tool-hashes.json`), opt-in `--web` mode, expanded CLI (`status`, `doctor`, `logs`, `restart`, `clients`, `install-cli`, `auth refresh`), signing/notarization script, and Homebrew Cask template.
- **Expanded verification suite:** **146** Blood tests (including `tests/perf_cache_tests.blood` and `SafePooledHttpClient` SSRF tests), **20** design-lint tests + **71** Bun frontend tests, and **7** `blood bench -O3` benchmarks (including 500-tool fixtures).

### Changed

- Shortened custom `$HOME` paths in **Clients** (`shortenHomePath(path, homeDir)`) so non-default home directories display cleanly as `~/...`.
- Modularized Blood gateway engine into focused files under `src/gateway/` and removed legacy `src/ui/` and `tests/ui_tests.blood`.
- Reorganized repository into `src/`, `native/`, `web/`, `packaging/`, `scripts/`, `tests/`, `examples/`, and `docs/`.

### Fixed

- Resolved implicit `default` profile handling, clean `SIGINT`/`SIGTERM` shutdown, `resolve_web_dist_dir` lookup outside the repo root, deterministic `stdio` crash draining, double-click tool toggle races, stale replacement connection responses, `watch_config_loop` self-trigger loops, and OAuth `403` vs expired session reporting.
- Resolved all 6 `cold-reader` findings on `sc/heavy-perf-pass` (`ResolvedHttpClientTemplate` for `bearer_env`/`${VAR}` pool scale-out, `execute_all` body/batch byte limits, retryable `TrustStore.system()` load, deduplicated `build_route_table_inner`, `client_sessions` `ui_state_revision` bump, non-EINTR `poll_once` cancel/error propagation).

### Security

- In-process macOS control plane (`WKScriptMessageHandlerWithReply`, zero TCP mutation endpoints).
- Per-launch 256-bit constant-time-verified bearer token for opt-in `--web` mode.
- `Host` DNS-rebinding, `Origin`/`Sec-Fetch-Site` CSRF, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff` on all HTTP routes.
- Fail-closed non-loopback bind refusal without bearer token; `--require-auth` / `auth_token_required = true` for loopback.
- SSRF blocking, DNS-pinning, 3xx redirect validation, `0600`/`0700` private storage, and Developer-ID-gated macOS Keychain.

## [0.1.0] - 2026-12-30

### Added
- Single-binary MCP gateway written in Blood `v0.0.28` (`crypto.awslc` + `tls.awslc` TLS 1.3).
- Unified Streamable HTTP (`POST /mcp`) and `stdio` (`hemogoblin stdio`, `stderr`-only logging) routing to local `stdio` subprocesses and remote HTTP/SSE MCP servers.
- Per-server namespacing with collision disambiguation, glob-based `allow_*`/`deny_*` filtering, live per-tool toggles, hot-reloaded `.toml`/`.json` config, bounded redacted traffic inspector, and initial importer for OpenCode, Claude Desktop, Cursor, and VS Code.
- 26 automated tests across config, importer, router, telemetry, gateway, and headless UI.
