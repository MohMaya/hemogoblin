# Architecture

Linetap is a native macOS desktop app and CLI MCP gateway built in [Blood](https://github.com/anomalyco/blood) (`v0.0.28`), with a `WKWebView`/`NSPopover` shell and a Strict TypeScript + React 19 UI.

```mermaid
flowchart LR
  subgraph Clients["10 Supported AI Clients"]
    HTTPClients["OpenCode · Cursor · VS Code · Codex · Windsurf · Zed · Antigravity · Grok Build · Claude Code"]
    StdioClients["Claude Desktop · CLI stdio"]
  end

  subgraph GW["Single-Daemon Engine (Blood)"]
    HTTP["Streamable HTTP (/mcp, /mcp/<profile>)"]
    SOCK["Unix IPC Bridge (0600 daemon.sock)"]
    CACHE["CachedProfileView + Pre-Indexed Search"]
    POOL["Bounded Upstream Pool (4/server, 24 workers)"]
    TELEM["TrafficRing · Redaction · DebugSpan"]
    WATCH["Config Watcher (TOML / JSON Hot Reload)"]
    CTRL["Control Plane RPC"]
  end

  subgraph UI["Control UI (React 19 / Strict TS)"]
    MAC["macOS WKWebView + NSPopover (In-Process Bridge)"]
    WEB["Opt-in --web UI (256-bit Bearer Token)"]
  end

  subgraph Upstreams["MCP Upstreams"]
    S1["Local stdio Subprocesses (Actor Pool)"]
    S2["Remote Streamable HTTP / SSE (AWS-LC TLS 1.3 + OAuth 2.1)"]
  end

  HTTPClients -->|"POST /mcp or /mcp/<profile>"| HTTP
  StdioClients -->|"linetap stdio --profile"| SOCK
  HTTP --> CACHE
  SOCK --> CACHE
  CACHE --> POOL
  POOL --> TELEM
  WATCH -.-> CACHE
  MAC <-->|"WKScriptMessageHandlerWithReply (No TCP)"| CTRL
  WEB <-->|"Tokenized /api/control/rpc + SSE"| CTRL
  CTRL -.-> CACHE
  CTRL -.-> TELEM
  POOL --> S1
  POOL --> S2
```

## Module Map

| Area | Path | Responsibility |
| --- | --- | --- |
| CLI | `src/main.blood` | Subcommands (`ui`, `serve`, `stdio`, `status`, `doctor`, `logs`, `restart`, `clients`, `import`, `auth`, `inspect`, `init`, `install-cli`). |
| Config & Client Sync | `src/config/config.blood` | `schema_version = 1` TOML/JSON parsing, validation, profiles, diffing, atomic `0600` persistence. |
| | `src/config/importer.blood` | JSONC/TOML discovery and parsing across 10 AI clients. |
| | `src/config/grok_policy.blood` | Collects Grok Build restrictions from user, project, managed, and compatibility configs so migration preserves them. |
| | `src/config/client_sync.blood` | Comment-preserving bidirectional patching, workspace-bound server detection, `0600` `.bak` backups, and restore. |
| Gateway Engine | `src/gateway/engine.blood` | `GatewayEngine` state, `catalog_revision` / `event_revision` / `ui_state_revision` counters, `profile_cache`, `http_resolved_configs`, `snapshot_meta()`, and hot reload. |
| | `src/gateway/router.blood` | Single `build_route_table_inner` path for both full `mcp.Catalog` builds and route-only projections: glob filters, collision disambiguation, SHA-256 rug-pull hashes, and token accounting. |
| | `src/gateway/profiles.blood` | `CachedProfileView`, `build_search_index` (pre-lowercased names, pre-encoded JSON fragments), and `execute_dynamic_search_indexed` reading live `tool_usage`. |
| | `src/gateway/tool_aliases.blood` | Client-specific tool-name aliases (Grok Build) carried as an internal bridge key through `CachedProfileView`; calls map back to canonical routes. |
| | `src/gateway/dispatch.blood` | Bounded per-server HTTP client pool (`HTTP_CLIENT_POOL_MAX_PER_SERVER = 4`), `connection`-guarded `http_in_flight` accounting, fail-closed `ResolvedHttpClientTemplate` scale-out, and OAuth 401 singleflight refresh. |
| | `src/gateway/oauth.blood` | OAuth 2.1 (RFC 9728, DCR, PKCE, CIMD, fixed callback port, singleflight refresh) and `SafePooledHttpClient` backed by `http.ClientReactorCore` + retryable cached `tls.TrustStore`. |
| | `src/gateway/oauth_worker.blood` | Background browser OAuth worker with generation guards. |
| | `src/gateway/http_server.blood` | Streamable HTTP (`/mcp`, `/mcp/<profile>`), `Host`/`Origin`/`Sec-Fetch-Site`/Bearer checks, `--web` SPA serving, and 24-worker dispatch pool. |
| | `src/gateway/streams.blood` | Async HTTP connection handling, SSE event streams, and `state_changed` vs `activity_appended` push gating. |
| | `src/gateway/control_api.blood` | In-process `WKWebView` and opt-in `--web` Control Plane RPC dispatcher. |
| | `src/gateway/stdio_server.blood` | Standalone and watched `stdio` MCP transport (`stderr`-only logging). |
| | `src/gateway/upstream.blood` | Pooled `stdio` actor threads, HTTP client config builder, and login-shell `PATH` fallback. |
| | `src/gateway/connect.blood` | Parallel upstream connect, retry backoff, crash draining, and `ResolvedHttpClientTemplate` population. |
| | `src/gateway/mutations.blood` | Config, server, filter, profile, and settings mutation helpers with disk-before-publish semantics. |
| | `src/gateway/catalog.blood` | Built-in setup options and provider groups in `catalog_*.blood`. The gateway returns them through `list_catalog`. |
| | `src/gateway/telemetry.blood` | Bounded redacted `TrafficRing`, zero-clone error/seq queries, `p50`/`p95` histograms, and Darwin/Linux RSS readers. |
| | `src/gateway/debug.blood` | Pure `@intrinsic` `DebugSpan` counters, redacted NDJSON trace ring, and `/api/debug/*` JSON builders. |
| | `src/gateway/watcher.blood` | `pkg/watch` hot reload with self-write suppression. |
| Native Shell & C23 | `native/macos_webview.{h,m}` | `WKWebView`, `linetap://app/` scheme, `WKScriptMessageHandlerWithReply`, and `NSPopover` menu bar. |
| | `native/macos_menu.m` | AppKit menus, login-item helpers, and URL opening. |
| | `native/macos_icon.m` | CoreGraphics vector renderer for `AppIcon.icns` and runtime icon. |
| | `native/macos_keychain.m` | Developer-ID-gated macOS Keychain storage. |
| | `native/daemon_ipc.{h,c}` | Single-instance `daemon.lock`, `0600` `AF_UNIX` `daemon.sock`, `stdio` bridge, and signal handling. |
| | `native/executable.c` | Self-executable path, login-shell `PATH` resolution, and `install-cli` symlink. |
| | `native/private_file.c` | Atomic `0600`/`0700` private file and directory writes. |
| Control UI | `web/src/` | Strict TypeScript + React 19 + Vite 8 + Tailwind CSS v4 frontend (Clients, Connections, Tools, Activity, Settings, `⌘K` Command Palette, `⌘N` Add Connection modal), runtime RPC decoders (`decoders.ts`), coalesced event store (`store.tsx`). |

The web mock reads a snapshot of `list_catalog` with an empty configuration. After changing a provider or the RPC output, regenerate it with `LINETAP_UPDATE_CATALOG=1 blood test -k 'catalog fixture'` and commit `web/src/lib/catalog.json`. The same test checks for drift during normal runs.

## Key Runtime Designs

### Derived Profile Caching & Revision Split

Linetap separates three monotonic counters on `GatewayState` so read-heavy paths never rebuild catalogs or trigger UI storms:

- **`catalog_revision`** — bumps only when config, tool inventories, filters, or approved schema hashes change (`publish_catalog`). Clears `st.profile_cache` so the next lookup rebuilds a `CachedProfileView` once per `(catalog_revision, profile_name)` with pre-lowercased search keys and pre-encoded JSON fragments.
- **`event_revision`** — bumps on every observable event including ordinary `.Ok` tool calls. Feeds incremental `activity_appended` SSE/WKWebView deltas to the Activity Inspector.
- **`ui_state_revision`** — bumps on errors, status transitions, OAuth changes, client session attach/detach, and catalog edits, while staying flat on ordinary `.Ok` tool calls. Combined with `refreshAll()` coalescing and a `150ms` debounce in `web/src/lib/store.tsx`, live traffic produces zero redundant UI reload storms.

`GatewayEngine.snapshot_meta()` powers metadata RPCs without cloning `routes.tool_list`, while preserving `routes.schema_changed_tools` so Rug-Pull Guard alerts still surface immediately.

### Outbound Pooling & SSRF Boundary

`SafePooledHttpClient` replaces per-request `http.ClientFetch` scopes with `http.ClientReactorCore` keep-alive sockets and a retryable cached `tls.TrustStore.system()`:

- Always blocks metadata and forbidden hosts first (`oauth_is_always_blocked_host`) on both `open` and `execute_all`.
- Remote HTTPS runs with `allow_http: false` and `allow_private_ips: false`, validating 3xx `Location` headers and closing linear body handles on rejection.
- Explicit local/LAN endpoints run through DNS-pinned `oauth_execute_local_pinned` without automatic redirects.
- `execute_all` enforces both `req.max_response_bytes` and `http.CLIENT_DEFAULT_BATCH_MAX_TOTAL_BYTES`, failing with `ResponseError.BodyTooLarge`.
- `disp_checkout_http_client` lazily opens up to 4 concurrent `mcp.http.Client` sessions per server using `ResolvedHttpClientTemplate` (never falling back to an empty env when `bearer_env` or `${VAR}` is required).

### Single-Daemon IPC & Control-Plane Isolation

- On macOS, `linetap` runs its control plane strictly in-process via `WKScriptMessageHandlerWithReply` against bundled `linetap://app/` assets — zero TCP control-plane mutation endpoints are opened.
- `linetap stdio` bridges stdin/stdout over the private `0600` `AF_UNIX` socket `daemon.sock` (auto-starting the daemon if needed) so all HTTP and `stdio` clients share pooled connections, OAuth tokens, and hot reloads.
- Closing the macOS window tears down the WebView while keeping the daemon live in the menu-bar `NSPopover`.
