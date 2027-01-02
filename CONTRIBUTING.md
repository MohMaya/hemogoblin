# Contributing to Linetap

Thanks for contributing to Linetap. Bug reports, docs improvements, connector fixes, and focused pull requests are all welcome.

Before opening a PR, skim [`docs/standards.md`](docs/standards.md) for the exact backend, TypeScript, design-system, keyboard, and performance contracts enforced across the repository.

## Prerequisites

- **macOS on Apple Silicon (Primary):** macOS 15+ (`arm64`), Xcode Command Line Tools 16.3+, **[Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28)** in `~/.blood/bin`, and **[Bun](https://bun.sh/)** (for the `web/` React 19 UI bundle).
- **Linux `x86_64` (Secondary):** Blood `v0.0.28`, **Clang 19+** (e.g. `clang-20` on Ubuntu 24.04; set `export BLOOD_CC=clang-20`), and Bun for the opt-in `--web` UI. No desktop or GPU development headers are required.

## Local Workflow

### macOS Apple Silicon (Primary)

```bash
export PATH="$HOME/.blood/bin:$PATH"

# Frontend typecheck, design-system lint (21 tests), unit tests (104 tests), and build
cd web && bun install --frozen-lockfile && bun run lint && bun test && bun run build && cd ..

# Blood check, test (169 tests), arm64 release build, and packaged target/Linetap.app
./scripts/build-macos.sh
```

Useful `Makefile` shortcuts:

```bash
make check          # blood check
make lint           # blood lint
make test           # blood test --show-output
make web-lint       # web typecheck + design-system lint gate
make web-test       # web unit & contrast tests
make web-build      # build web/dist/
make dev            # fast dev binary (target/linetap-dev)
make app            # release binary + target/Linetap.app
make debug          # launch UI + gateway with --debug + target/debug-trace.jsonl
make debug-profile  # pretty-print GET /api/debug/profile
make bench          # run all 7 Blood hot-path benchmarks (-O3)
make profile        # run Blood allocation/line profiler on --help
make smoke          # run smoke.py, smoke_oauth.py, and smoke_reconnect.py
make dmg            # build and verify target/local/Linetap.dmg
```

### Linux `x86_64` (Secondary)

```bash
export BLOOD_CC=clang-20
cd web && bun install --frozen-lockfile && bun run lint && bun test && bun run build && cd ..
blood pkg fetch && blood check && blood test --show-output && blood build --release -o target/linetap
```

## Architecture Overview

See [`docs/architecture.md`](docs/architecture.md) for the full diagram and module map:

| Directory | Responsibility |
| --- | --- |
| `src/main.blood` | CLI entrypoint (`ui`, `serve`, `stdio`, `status`, `doctor`, `logs`, `restart`, `clients`, `import`, `auth`, `inspect`, `init`, `install-cli`) |
| `src/config/` | `config.blood`, `importer.blood`, `client_sync.blood`, `grok_policy.blood` (10-client discovery & comment-preserving sync) |
| `src/gateway/` | Modular MCP gateway engine (`engine`, `dispatch`, `router`, `profiles`, `tool_aliases`, `catalog`, `control_api`, `http_server`, `streams`, `stdio_server`, `upstream`, `connect`, `mutations`, `oauth`, `oauth_worker`, `telemetry`, `debug`, `watcher`) |
| `native/` | Native macOS `WKWebView`/`NSPopover`/AppKit/Keychain shell (`*.m`) + cross-platform C23 helpers (`daemon_ipc.c`, `executable.c`, `private_file.c`) |
| `web/` | Strict TypeScript / React 19 / Vite 8 / Tailwind CSS v4 frontend + 17 Bun test files |
| `tests/` | 169 Blood unit, security, integration, and E2E tests + 7 hot-path benchmarks (`bench_hotpaths.blood`) |
| `scripts/` | `build-macos.sh`, `sign-and-notarize.sh`, `archive-macos.py`, and Python smoke suites |
| `docs/` | `architecture.md`, `standards.md`, `performance.md`, `cli-and-config.md`, and real Retina screenshots under `docs/assets/` |

## Signing & Distribution

Public macOS releases require a Developer ID Application identity and an `xcrun notarytool` keychain profile:

```bash
export DEVELOPER_ID_APPLICATION="Developer ID Application: Your Org (TEAMID)"
export NOTARY_KEYCHAIN_PROFILE="linetap-notary"
./scripts/sign-and-notarize.sh
```

## Pull Request Checklist

1. Work on a feature branch (`sc/<description>`) focused on one clear change.
2. Verify all relevant checks pass (`blood check && blood test`, plus `cd web && bun run lint && bun test && bun run build` when touching `web/`).
3. Include before/after evidence (command output, benchmark numbers, or real screenshots) in the PR body.
4. Keep `web/src/` strictly zero `any` and zero `as ` casts, and keep `linetap stdio` `stdout` pure JSON-RPC.
5. Never commit `target/`, `.blood/`, `web/dist/`, `linetap.toml`, `oauth-tokens.json`, `docs/work/`, or secrets.
