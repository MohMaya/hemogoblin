# Repository Standards

Every standard below is enforced by automated checks or review gates before merge. Prefer fixing drift at the source rather than adding suppressions or exceptions.

## 1. Blood Backend (`src/`, `tests/`)

- **Cryptography & TLS:** Wire `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly. Never fall back to unaudited crypto or cleartext remote HTTP.
- **Pure `stdio` framing:** `hemogoblin stdio` keeps `stdout` strictly pure JSON-RPC. Logs, warnings, and `--debug` traces go exclusively to `stderr` or `--debug-log`.
- **Fail-closed network & storage:**
  - All outbound HTTP flows use `SafePooledHttpClient` or `SafeHttpClientFetch*` with host blocking, DNS-pinning for local/LAN, and 3xx redirect validation.
  - Sensitive files, backups, locks, and `daemon.sock` use atomic `0600`/`0700` permissions (`native/private_file.c`).
  - Redact bearer tokens, cookies, and secret headers before logging, storing in `TrafficRing`, or returning from `/api/debug/*`.
- **Pool & linear resource safety:**
  - Consume linear Blood values (`PreparedOpen`, `OpenedResponse`, `BodyHandle`, `ReactorEvent`) on every exit path.
  - Guard `http_in_flight` pool slots by `connection` generation so retired connections never decrement replacement slots.
  - Never call `std.perf.rss_bytes()` or `std.perf.peak_rss_bytes()` inside a `layer` (`GatewayHttpApp`, `GatewayWebHttpApp`); store refreshed RSS in `GatewayState` from ordinary functions.
- **Pool scale-out auth:** Never dial concurrent HTTP sessions with an empty environment map when `bearer_env` or `${VAR}` expansion is configured. Use `ResolvedHttpClientTemplate` and fail closed if unavailable.
- **Verification gate:** `blood check && blood test` must pass with zero failures, skipped tests, or refused definitions.

## 2. Frontend TypeScript & Design System (`web/`)

Run `cd web && bun run lint && bun test && bun run build` (enforced in CI and via `make web-lint`).

- **Strict TypeScript:** Zero `any` and zero `as ` type assertions across `web/src/` (enforced in `.github/workflows/ci.yml`). Validate every RPC payload through runtime decoders in `web/src/lib/decoders.ts`.
- **Typography (`typographyAndIcons.test.ts`):**
  - Offline bundled **Inter Variable** (`@fontsource-variable/inter`) + **Geist Mono** (`@fontsource-variable/geist-mono`).
  - Stick strictly to the 7-token scale in `tokens.css`: Caption (`11/16`), Metadata (`12/16`), UI label (`13/20`), Body (`14/22`), Section heading (`16/24`), Page heading (`24/32`), Display heading (`40/48`). Zero rogue font sizes, weights, or families.
- **Iconography (`typographyAndIcons.test.ts`):**
  - **Lucide** (`strokeWidth={1.75}` configured globally in `App.tsx`) for all UI icons; zero per-icon stroke overrides.
  - **Simple Icons** for official brand marks; only `BrandMark` renders custom raw SVG.
- **Controls, Radii & Tooltips (`designSystem.test.ts`):**
  - Unified `32px` md control height and `7px` radius across buttons, text fields, and search fields.
  - Use `@base-ui/react/tooltip` (`AppTooltip`) with crisp grouping — **zero native HTML `title=` tooltips**.
- **Surfaces & Contrast (`surfaceCraft.test.ts`, `contrast.test.ts`):**
  - Every rounded `divide-y` card clips child row fills (`overflow-hidden`).
  - Primary detail/content canvases apply `.hemo-dot-canvas` with theme-calibrated `--dot-grid`.
  - Every Dark and Light token pair meets **WCAG AA >= 4.5:1** contrast.
- **Motion & Layout Stability (`motionCraft.test.ts`):**
  - Wrap the workspace in `MotionConfig reducedMotion="user"`.
  - Pin overlay heights and reserve scrollbar gutter so dialogs and tabs never jump.
  - Use gliding `layoutId` indicators and smooth disclosures; peer tabs, filters, and selection switches must not bounce vertically.

## 3. Keyboard-First UX (`keyboardNav.test.ts`)

- Global shortcuts: `⌘K` opens the Command Palette, `⌘N` opens Add Connection with the search input immediately focused, `⌘,` opens Settings, and `Escape` unwinds one layer at a time (clear query → close popover/menu → close modal).
- Filtering any searchable list automatically highlights the first matching result.
- Arrow keys navigate lists and 2D catalog grids; horizontal arrows move focus cleanly without interfering while filtering linear search results.
- Global key handlers guard interactive targets (including Base UI `<span role="switch">` and tabs) via `isInteractiveEventTarget`.
- Render macOS modifier combos as discrete keycaps (`KbdShortcut`: `⌘` `K`, `⌘` `N`).

## 4. Performance Engineering

- **No per-request catalog rebuilds:** Derive route tables, search indexes, and UI projections from `CachedProfileView` keyed by `catalog_revision`.
- **No UI reload storms:** Routine `.Ok` tool calls bump `event_revision` only (pushing `activity_appended` deltas) — never `ui_state_revision`.
- **Constant-time hot paths:** Keep `record_tool_usage` `O(1)` inside `st.tool_usage`; read live usage counts lazily when ranking or rendering DTOs.
- **Realistic benchmarks:** Maintain 500-tool benchmarks in `tests/bench_hotpaths.blood` (`blood bench`) alongside microbenchmarks so scaling regressions cannot hide behind small fixtures. See [`docs/performance.md`](performance.md).

## 5. Pull Request & Review Discipline

- Work on feature branches (`sc/<description>`); never push directly to `main`.
- Keep PRs focused and verify every claim against live command output or screenshots.
- Every PR requires an independent `cold-reader` review of the final commit SHA (plus fresh re-review after fixes).
- Never commit `target/`, `.blood/`, `web/dist/`, `hemogoblin.toml`, `oauth-tokens.json`, `docs/work/`, or real credentials/private payloads.
