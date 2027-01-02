This is a Blood package (`package.blood` + `.blood` files) with a native macOS `WKWebView`/`NSPopover` shell and a Strict TypeScript/React frontend.
Primary target: **Apple Silicon macOS (`arm64-apple-darwin`, macOS 15+)**; Linux `x86_64` is secondary.
Blood `v0.0.28` lives in `~/.blood/bin` (`export PATH="$HOME/.blood/bin:$PATH"`).
Full contracts and standards live in [`docs/standards.md`](docs/standards.md) and [`docs/architecture.md`](docs/architecture.md).

## Architecture
- **Blood gateway engine (`src/gateway/*.blood`):** Modular MCP gateway (`engine`, `dispatch`, `router`, `profiles`, `tool_aliases`, `catalog`, `control_api`, `http_server`, `streams`, `stdio_server`, `upstream`, `connect`, `mutations`, `oauth`, `oauth_worker`, `telemetry`, `debug`, `watcher`) plus config/importer/10-client sync (`src/config/{config,importer,client_sync,grok_policy}.blood`) and CLI (`src/main.blood`).
- **Native macOS shell & POSIX helpers (`native/`):** `native/macos_webview.{h,m}` (`WKWebView` + `linetap://app/` scheme + `NSPopover` menu bar), `native/macos_menu.m`, `native/macos_icon.m`, `native/macos_keychain.m` (Developer-ID-gated), plus cross-platform C23 helpers (`native/daemon_ipc.{h,c}`, `native/executable.c`, `native/private_file.c`).
- **Frontend (`web/`):** Strict TypeScript + React 19 + Vite 8 + Tailwind CSS v4 + Bun. Keep **`web/src/` strictly zero `any` and zero `as ` type assertions**; decode all RPC boundary payloads via runtime decoders in `web/src/lib/decoders.ts`.
- **Control-plane security boundary:** On desktop macOS, the control plane runs **strictly in-process** over `WKScriptMessageHandlerWithReply` (zero TCP mutation endpoints). `--web` (and default `ui` on Linux) is opt-in and gates `POST /api/control/rpc` and `GET /api/control/events` behind a per-launch 256-bit ephemeral bearer token. All HTTP routes enforce `Host` DNS-rebinding checks, `Origin`/`Sec-Fetch-Site` CSRF checks, and require a bearer token on non-loopback binds or `--require-auth`.
- **Performance invariants:** Route tables and search indexes come from `CachedProfileView` keyed by `catalog_revision` (never rebuild per request). Routine `.Ok` tool calls bump `event_revision` only — never `ui_state_revision`. Pool scale-out uses `ResolvedHttpClientTemplate` (fail closed if env credentials are missing).

## Build, Check, Test
- `blood guide` for syntax/laws, `blood guide std` for stdlib signatures, `blood guide perf` for profiling.
- Frontend (`web/`): `cd web && bun run lint && bun test && bun run build` (or `make web-lint web-test web-build`). `bun run lint` enforces `tsc --noEmit` plus the 21-test design-system lint gate (Inter Variable + Geist Mono, Lucide `strokeWidth={1.75}` + Simple Icons, zero native `title=` tooltips, WCAG AA contrast, motion & radius contracts).
- Blood backend: `blood check && blood test` after edits (both auto-sync disk; `make check`, `make lint`, `make test`).
- Full macOS `.app`: `./scripts/build-macos.sh` builds `web/dist/`, runs `blood check` + `blood test`, compiles the arm64 release binary, bundles `Contents/Resources/web/`, generates `AppIcon.icns`, and ad-hoc signs `target/Linetap.app` (`--dev` for fast dev binary, `--skip-tests`, `--skip-web`, `--no-app`, `--install`, `--open`).
- `Makefile` shortcuts: `make check`, `make lint`, `make test`, `make web-typecheck`, `make web-lint`, `make web-test`, `make web-build`, `make build`, `make dev`, `make app`, `make run`, `make serve`, `make debug`, `make debug-serve`, `make bench`, `make profile`, `make smoke`, `make dmg`.

## Debug & Profiling Workflow (for Agents)
- Launch with `--debug --debug-log target/debug-trace.jsonl` (or `LINETAP_DEBUG=1`). `linetap stdio` keeps `stdout` pure JSON-RPC — all debug output goes strictly to `stderr` / `--debug-log`.
- Query `GET /api/debug/profile` for per-op `count`/`errors`/`total_us`/`avg_us`/`p50_us`/`p95_us`/`max_us`/`total_allocs`/`avg_allocs`/`total_alloc_bytes`/`total_buf_copies`, RSS (`gateway_rss_kb`, `peak_rss_kb`, `physical_footprint_kb`, `total_server_rss_kb`), and server stats.
- Query `GET /api/debug/events` for bounded redacted newest-first trace events; `POST /api/debug/reset` resets counters between experiments.
- Run `blood bench` (7 hot-path benchmarks in `tests/bench_hotpaths.blood`, including 500-tool fixtures) and `blood profile linetap.main --alloc --lines -- --help` for compiler-level profiling.
- Note: never call `std.perf.rss_bytes()` or `std.perf.peak_rss_bytes()` inside a `layer` (like `GatewayHttpApp` or `GatewayWebHttpApp`) because they invoke `provide { PerfSys }`; store refreshed RSS in `GatewayState` from ordinary functions. Pure `@intrinsic` counters (`now_ns`, `heap_allocs`, `heap_bytes`, `buffer_copies`) via `DebugSpan` are safe everywhere.
