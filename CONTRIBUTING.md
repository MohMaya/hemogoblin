# Contributing to Hemogoblin

Thanks for your interest in contributing to Hemogoblin. Bug reports, docs improvements, importer additions, and focused PRs are all welcome.

## Prerequisites

- **macOS on Apple Silicon (Primary):** macOS 15+ (`arm64`), Xcode Command Line Tools 16.3+, and **[Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28)** installed in `~/.blood/bin` (`curl -fsSL https://blood-lang.org/install.sh | sh`).
- **Linux `x86_64` (Secondary):** Blood `v0.0.28` + Clang **19+** (for example `clang-20` on Ubuntu 24.04; Blood's `pkg/ui/linux/shaders_wgsl.h` uses C23 `#embed`). Set `export BLOOD_CC=clang-20`. Headless builds and tests work without desktop dev headers; install Wayland/XCB, Vulkan (`wgpu`), HarfBuzz, and FreeType development headers to run the native GPU window.

## Local Workflow

Apple Silicon macOS (recommended):

```bash
export PATH="$HOME/.blood/bin:$PATH"

./scripts/build-macos.sh        # fetch, check, test, build arm64 release, package target/Hemogoblin.app
# Or use Makefile shortcuts:
make check
make lint
make test
make dev                        # fast dev build (target/hemogoblin-dev)
make debug                      # run UI + gateway with --debug and target/debug-trace.jsonl
make debug-profile              # inspect GET /api/debug/profile
make bench                      # run Blood hot-path microbenchmarks
make profile                    # run Blood allocation/line profiler on --help
```

Linux `x86_64`:

```bash
export BLOOD_CC=clang-20
blood pkg fetch && blood check && blood test --show-output && blood build --release -o target/hemogoblin
```

Quick smoke checks against the built binary:

```bash
./target/hemogoblin --version
./target/hemogoblin --help
./target/hemogoblin init --out /tmp/hemo.toml --overwrite
./target/hemogoblin inspect --config /tmp/hemo.toml
```

## Architecture

Hemogoblin separates source modules, tests, examples, and documentation cleanly:

| Path | Responsibility |
| --- | --- |
| `src/main.blood` | CLI entrypoint (`ui`, `serve`, `stdio`, `import`, `inspect`, `init`) |
| `src/config/config.blood` | TOML/JSON parsing, atomic persistence, validation, diffing, `${VAR}` expansion |
| `src/config/importer.blood` | JSONC comment/comma stripping + OpenCode (`opencode.jsonc`/`opencode.json`), Claude Desktop, Cursor, VS Code, and Antigravity config parsers & discovery |
| `src/gateway/router.blood` | Glob filtering, namespacing, collision disambiguation, token estimation, `mcp.Catalog` compilation |
| `src/gateway/telemetry.blood` | Bounded redacted traffic ring, `p50`/`p95` latency percentiles, Darwin `proc_pid_rusage` / Linux `/proc` RSS reader |
| `src/gateway/debug.blood` | Opt-in `DebugSpan` timing/alloc/copy instrumentation, redacted NDJSON trace ring, op profiler, `/api/debug/*` JSON builders |
| `src/gateway/upstream.blood` | Pooled `stdio` subprocess actor threads + HTTP client configuration and discovery |
| `src/gateway/gateway.blood` | `GatewayEngine`, Streamable HTTP server (`/mcp`, `/health`, `/api/status`, `/api/debug/*`), `stdio` runner, `pkg/watch` hot reload |
| `src/ui/` | Native `anomalyco/hex`-inspired desktop UI (`pkg/ui`: `theme`, `state`, `sidebar`, `panes`, `inspector`, `modals`, `app`) |
| `scripts/build-macos.sh` | Primary Apple Silicon build, test, `target/Hemogoblin.app` bundler & ad-hoc signer |
| `tests/*_tests.blood` | Unit, debug, integration (including live Python `stdio` MCP subprocess), and headless `ui.FakeShell` tests |
| `tests/bench_hotpaths.blood` | Blood `blood bench` hot-path microbenchmarks (`glob_match`, `redact_preview`, `route_table_build`, `strip_jsonc`, `ui_draw_overview`) |
| `examples/` | Sample configuration (`hemogoblin.example.toml`) |

## Engineering Conventions

- **No unaudited TLS/crypto:** keep `crypto.awslc` and `tls.awslc` (AWS-LC) as the sole crypto/TLS providers.
- **Keep `stdio` stdout clean:** when running `hemogoblin stdio`, logs and diagnostics must go exclusively to `stderr` so JSON-RPC framing on `stdout` is never corrupted.
- **Verify signatures against Blood directly:** use `blood map --sig <pkg>` and `blood show --docs <sym>` rather than guessing APIs across Blood releases.
- **Redact secrets everywhere:** never log or expose raw bearer tokens or secret headers in the traffic inspector, UI previews, or tests.
- **Keep changes tested:** add focused unit tests in the matching `tests/*_tests.blood` file and ensure `blood check` and `blood test --show-output` pass.
- **No build artifacts or secrets:** never commit `target/`, `.blood/`, `hemogoblin.toml`, or temporary scratch files.

## Pull Requests

1. Keep PRs focused on a single bug fix, feature, or documentation improvement.
2. Describe the motivation, behavioral change, and exact verification commands run.
3. For UI changes, verify both Dark and Light themes in `tests/ui_tests.blood` (and describe desktop rendering verification if tested on a Wayland/X11/macOS display).
