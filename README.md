<div align="center">
  <img src="docs/assets/cover.svg" alt="Linetap — Connect your tools once. Use them in every AI app." width="100%" />

  <p>
    Connect your tools once. Route every AI app through one fast local gateway.<br />
    Linetap is an open-source native macOS desktop app and CLI MCP gateway built with <a href="https://github.com/anomalyco/blood">Blood</a>.
  </p>

  <p>
    <a href="https://github.com/MohMaya/linetap/actions/workflows/ci.yml"><img src="https://github.com/MohMaya/linetap/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/anomalyco/blood/releases/tag/v0.0.28"><img src="https://img.shields.io/badge/Blood-v0.0.28-e8605b.svg?style=flat-square" alt="Blood v0.0.28" /></a>
    <img src="https://img.shields.io/badge/platform-macOS%20Apple%20Silicon%20(Primary)-1c1c1c.svg?style=flat-square" alt="Primary target: macOS Apple Silicon (arm64)" />
    <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20stdio-242424.svg?style=flat-square" alt="MCP Streamable HTTP and stdio" />
  </p>

  <p>
    <a href="#install-on-mac">Install</a> ·
    <a href="#interface">Interface</a> ·
    <a href="#performance">Performance</a> ·
    <a href="#why-linetap">Features</a> ·
    <a href="#quickstart">Quickstart</a> ·
    <a href="#documentation">Docs</a> ·
    <a href="#building-from-source">Build</a>
  </p>
</div>

---

## Install on Mac

Linetap runs natively on **Apple Silicon Macs (`macOS 15+`)**. The **10.3 MiB** `Linetap.app` bundle ships the compiled **7.9 MiB** Blood gateway, native `WKWebView` + `NSPopover` shell, offline **Inter Variable** & **Geist Mono** fonts, and the bundled React 19 UI — no toolchain or Terminal required.

1. Download `Linetap.dmg` from [GitHub Releases](https://github.com/MohMaya/linetap/releases/latest), drag **Linetap** to **Applications**, and launch it. *(A Homebrew Cask template is in [`packaging/homebrew/linetap.rb`](packaging/homebrew/linetap.rb).)*
2. Open **Clients** and click **Connect & migrate** next to **OpenCode**, **Claude Desktop**, **Claude Code**, **Cursor**, **VS Code**, **Codex**, **Windsurf**, **Zed**, **Antigravity**, or **Grok Build**. Linetap previews a comment-preserving diff, writes a `0600` `.bak` backup, and moves existing MCP servers into the shared gateway so nothing runs twice.
3. *(Optional)* Run `linetap install-cli` (or click **Install CLI** in Settings) to symlink `~/.local/bin/linetap` to the app binary.

**Closing the window keeps the gateway live.** WebKit helpers tear down (`~95 MiB` open → `~52.5 MiB` closed) while the shared daemon stays active in the menu-bar popover. Press **⌘Q** to stop the gateway.

> **Early pre-alpha notice:** Linetap is built with [Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28) (early pre-alpha, no pre-1.0 compatibility guarantee) and links AWS-LC (`crypto.awslc` + `tls.awslc`) explicitly for TLS 1.3 and cryptography. Public Developer ID signing, notarization, and stapling are automated in [`scripts/sign-and-notarize.sh`](scripts/sign-and-notarize.sh) and `.github/workflows/release.yml`; local `make dmg` and unsigned release builds are ad-hoc signed. On Linux `x86_64`, use the headless CLI/gateway or opt-in `--web` UI — see [Building from Source](#building-from-source).

---

## Interface

A keyboard-first React 19 / Strict TypeScript UI hosted inside a native macOS `WKWebView` — zero `any`, zero `as ` casts, WCAG AA Dark & Light parity, Lucide icons (`strokeWidth={1.75}`), Simple Icons brand marks, and offline Inter Variable + Geist Mono typography.

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-clients-dark.png" alt="Linetap Clients view in Dark mode" width="100%" />
      <p align="center"><sub><strong>Clients (Dark)</strong> — 1-click Connect &amp; Migrate across 9 AI apps with live session attribution.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-clients-light.png" alt="Linetap Clients view in Light mode" width="100%" />
      <p align="center"><sub><strong>Clients (Light)</strong> — Full Dark, Light, and System appearance parity.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-connections.png" alt="Linetap Connections view showing collapsible multi-account Linear group" width="100%" />
      <p align="center"><sub><strong>Connections</strong> — Collapsible multi-account groups (e.g. Linear Personal + Work), inline rename, and live p50 latency.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-tools.png" alt="Linetap Tools view with context budget bar and Dynamic discovery" width="100%" />
      <p align="center"><sub><strong>Tools &amp; Profiles</strong> — Per-profile context budget, unused-tool pruning, and Dynamic discovery (~357 tok).</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui-activity.png" alt="Linetap Activity Inspector showing live microsecond MCP calls" width="100%" />
      <p align="center"><sub><strong>Activity Inspector</strong> — Live redacted JSON-RPC calls with microsecond timings, Replay, and Disable tool.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui-add-connection.png" alt="Linetap Add connection modal with keyboard navigation" width="100%" />
      <p align="center"><sub><strong>Add Connection (⌘N)</strong> — Search by name, then press Enter to see what the connector needs.</sub></p>
    </td>
  </tr>
</table>

*All screenshots are real Retina captures from the running app using synthetic demo data.*

---

## Performance

Measured on Apple Silicon (`arm64`, macOS 15) with Blood `v0.0.28` release builds. Live stress numbers reflect **190/190 read-only calls OK, 0 errors** across 3 remote HTTPS MCP accounts (516 active tools). See [`docs/performance.md`](docs/performance.md) for the full methodology and all 7 `blood bench -O3` microbenchmarks.

| Metric | Result |
| --- | --- |
| Release binary / macOS `.app` bundle | **7.9 MiB** / **10.3 MiB** *(JS **341.7 KiB** gz, CSS **11.3 KiB** gz)* |
| Headless daemon RSS (`smoke.py 200 400`, 398 tools) | **12.5 MiB** (`12,832 KiB`) |
| `stdio` bridge / Streamable HTTP round-trip | **87 µs** p50 / **144 µs** p50 |
| `linetap_search_tools` (516 tools, cached index) | **3,319.8 req/s** (`p50 2.90ms`, `p95 3.57ms` — **8.5×** faster) |
| Unknown-tool error fast path (516 tools) | **13,888 req/s** (`p50 1.30ms` — **23×** faster) |
| Concurrent fan-out Wave C (36 calls @ c=24) | **`p50 314.7ms`**, **`p95 3,000ms`** *(down from `3,309ms` / `8,182ms`)* |
| Automated checks | **169** Blood tests · **21** design-lint tests · **104** Bun unit tests · **7** benchmarks |

---

## Why Linetap

- **Connect once, sync 10 AI apps** — Comment-preserving edits for OpenCode, Claude Desktop, Claude Code, Cursor, VS Code, Codex, Windsurf, Zed, Antigravity, and Grok Build with automatic `0600` `.bak` backups and 1-click restore.
- **One shared daemon for HTTP and `stdio`** — `linetap stdio` bridges over a private `0600` Unix socket (`daemon.sock`) to the running gateway, sharing pooled upstreams, OAuth sessions, and hot reloads (`--standalone` opts out).
- **Profiles & Dynamic Discovery** — Route any client to `/mcp/<profile>` or `--profile <name>`. Switch a profile to `mode = "dynamic"` to expose only `linetap_search_tools` and `linetap_call_tool` (~357 prompt tokens regardless of catalog size).
- **Pooled, low-churn engine** — Derived `CachedProfileView` keyed by `catalog_revision`, pre-lowercased search index, `SafePooledHttpClient` keep-alive reactor pool, bounded 4-session/server upstream pool, 24-worker dispatch pool, and zero UI reload storms on routine `.Ok` calls.
- **[Connector setup](docs/cli-and-config.md#add-a-connector)** — Choose a provider, name your account and follow its sign-in, token or local setup instructions. Existing custom connections stay in place.
- **Multi-account OAuth 2.1** — RFC 9728 discovery, DCR, PKCE, CIMD, fixed callback port, singleflight token refresh, and Developer-ID-gated macOS Keychain storage (`0600` file fallback on dev builds).
- **Hardened local security** — In-process `WKScriptMessageHandlerWithReply` control plane on macOS (zero TCP mutation endpoints), per-launch 256-bit bearer token in opt-in `--web` mode, `Host`/`Origin`/`Sec-Fetch-Site` CSRF & DNS-rebinding guards, SSRF/DNS-pinning/3xx redirect blocking, and SHA-256 **Rug-Pull Guard** (`tool-hashes.json`).
- **Keyboard-first everywhere** — `⌘K` Command Palette, `⌘N` Add Connection with instant search focus, `⌘,` Settings, arrow-key navigation across lists and grids, and layered `Escape` unwind.

---

## Quickstart

```bash
# Launch the native macOS UI + shared daemon (pass --web for browser UI)
linetap

# Discover AI clients, preview a diff, and connect with an automatic 0600 backup
linetap clients list
linetap clients connect cursor
linetap clients connect cursor --write

# Inspect health, diagnose setup, or run headless
linetap status
linetap doctor
linetap serve --config linetap.toml --port 7420
linetap stdio --profile compact
```

Full command reference, HTTP endpoints, manual client snippets, and annotated `linetap.toml` examples live in [`docs/cli-and-config.md`](docs/cli-and-config.md).

---

## Documentation

| Guide | What it covers |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | System diagram, module map, `CachedProfileView`, revision split, pooling, and IPC bridge |
| [`docs/standards.md`](docs/standards.md) | Blood, strict TypeScript, design-system, contrast, motion, keyboard, and perf standards |
| [`docs/performance.md`](docs/performance.md) | Footprint, live 516-tool stress scorecard, `blood bench -O3` suite, and `--debug` profiling |
| [`docs/cli-and-config.md`](docs/cli-and-config.md) | Complete CLI commands/flags, HTTP endpoints, manual client setup, and `linetap.toml` |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Prerequisites, build/test workflow, and PR expectations |
| [`SECURITY.md`](SECURITY.md) | Vulnerability reporting and security design guarantees |
| [`CHANGELOG.md`](CHANGELOG.md) | Release history and unreleased changes |
| [`AGENTS.md`](AGENTS.md) | Concise engineering playbook for coding agents |

---

## Building from Source

**macOS on Apple Silicon (Primary):** requires macOS 15+, Xcode Command Line Tools 16.3+, [Blood `v0.0.28`](https://github.com/anomalyco/blood/releases/tag/v0.0.28), and [Bun](https://bun.sh/).

```bash
cd web && bun install --frozen-lockfile && bun run lint && bun test && bun run build && cd ..
./scripts/build-macos.sh              # check, test (169), release arm64 build, package target/Linetap.app
./scripts/build-macos.sh --install    # also install to ~/Applications and symlink ~/.local/bin/linetap
```

**Linux `x86_64` (Secondary):** requires Blood `v0.0.28`, Clang 19+ (`clang-20`), and Bun for `--web`.

```bash
export BLOOD_CC=clang-20
cd web && bun install --frozen-lockfile && bun run build && cd ..
blood pkg fetch && blood check && blood test --show-output && blood build --release -o target/linetap
./target/linetap --web
```

---

## License

Released under the [MIT License](LICENSE). Built with [Blood](https://github.com/anomalyco/blood).
