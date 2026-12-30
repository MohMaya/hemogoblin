This is a Blood package (`package.blood` + `.blood` files).
Primary target: **Apple Silicon macOS (`arm64-apple-darwin`, macOS 15+)**; Linux `x86_64` is secondary.
Blood `v0.0.28` lives in `~/.blood/bin` (`export PATH="$HOME/.blood/bin:$PATH"`).

## Build, Check, Test
- `blood guide` for syntax/laws, `blood guide std` for stdlib signatures, `blood guide perf` for profiling.
- Run `blood check` and `blood test` after edits (both auto-sync disk).
- `./scripts/build-macos.sh` builds, tests, packages `target/Hemogoblin.app`, and ad-hoc signs it (`--dev` for fast dev binary).
- `Makefile` shortcuts: `make check`, `make lint`, `make test`, `make build`, `make dev`, `make app`, `make run`, `make debug`, `make debug-serve`, `make bench`, `make profile`.

## Debug & Profiling Workflow (for Agents)
- Launch with `--debug --debug-log target/debug-trace.jsonl` (or `HEMOGOBLIN_DEBUG=1`). `hemogoblin stdio` keeps `stdout` pure JSON-RPC — all debug output goes strictly to `stderr` / `--debug-log`.
- Query `GET /api/debug/profile` for per-op `count`/`errors`/`total_us`/`avg_us`/`p50_us`/`p95_us`/`max_us`/`total_allocs`/`avg_allocs`/`total_alloc_bytes`/`total_buf_copies`, RSS (`gateway_rss_kb`, `peak_rss_kb`, `total_server_rss_kb`), and server stats.
- Query `GET /api/debug/events` for bounded redacted newest-first trace events; `POST /api/debug/reset` resets counters between experiments.
- Run `blood bench` (5 hot-path benchmarks in `tests/bench_hotpaths.blood`) and `blood profile hemogoblin.main --alloc --lines -- --help` for compiler-level profiling.
- Note: never call `std.perf.rss_bytes()` or `std.perf.peak_rss_bytes()` inside a `layer` (like `GatewayHttpApp`) because they invoke `provide { PerfSys }`; store refreshed RSS in `GatewayState` from ordinary functions. Pure `@intrinsic` counters (`now_ns`, `heap_allocs`, `heap_bytes`, `buffer_copies`) via `DebugSpan` are safe everywhere.
