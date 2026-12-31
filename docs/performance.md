# Performance & Profiling

All numbers below are measured on **Apple Silicon (`arm64`, macOS 15)** using Blood `v0.0.28` release builds.

## Bundle & Runtime Footprint

| Metric | Measurement |
| --- | --- |
| Release binary (`target/hemogoblin`) | **7.8 MiB** (`arm64` Mach-O) |
| Packaged macOS app (`target/Hemogoblin.app`) | **9.9 MiB** *(includes native shell + offline fonts + UI)* |
| Web UI bundle (`web/dist/`) | **1.4 MiB** raw *(JS **278.2 KiB** gz, CSS **11.1 KiB** gz)* |
| Headless daemon RSS (`smoke.py 200 400`, 398 tools) | **12.5 MiB** (`12,832 KiB`) |
| Desktop app physical footprint *(incl. WebKit helpers)* | **~95 MiB** open → **~52.5 MiB** closed |
| `stdio` bridge round-trip (`smoke.py 200 400`) | **87 µs** median / **150 µs** p95 |
| `serve` Streamable HTTP round-trip (`smoke.py 200 400`) | **144 µs** median / **270 µs** p95 |

## Live Multi-Account Stress Results (516 Active Tools)

Measured on branch `sc/heavy-perf-pass` against the rebuilt `target/Hemogoblin.app` release binary with **190/190 read-only calls OK and 0 errors** across 3 remote HTTPS MCP accounts (all payloads synthetic/redacted; zero private data recorded):

| Metric | Before (`9d9a034`) | After (`sc/heavy-perf-pass`) | Change |
| --- | ---: | ---: | --- |
| `hemo_search_tools` (300 @ c=10) | `390.2 req/s` (`p50 24.19ms`, `p95 34.41ms`) | **`3,319.8 req/s` (`p50 2.90ms`, `p95 3.57ms`)** | **8.5× throughput, 8.3× faster p50** |
| Unknown-tool error path (300 @ c=20) | `603.6 req/s` (`p50 31.65ms`, `p95 39.29ms`) | **`13,888 req/s` (`p50 1.30ms`, `p95 1.97ms`)** | **23× throughput, 24.3× faster p50** |
| Stage 1 `http.request` allocs / churn | `6,353/op` (`9,082.1 MB`) | **`25/op` (`140.0 MB`)** | **254× fewer allocs, -98.5% churn** |
| Stage 2 `http.request` allocs / churn | `11,012/op` (`14.79 MB/op`) | **`580/op` (`0.87 MB/op`)** | **19× fewer allocs, -94.1% churn** |
| Stage 2 `control.rpc` UI storm | `312 calls` (`3,879.2 MB`) | **`1 call` (`8.8 MB`)** | **-99.8% churn** |
| Wave A (18 @ c=6) wall / `p50` / `p95` | `4,004ms` / `464.9ms` / `3,539ms` | **`2,180ms` / `197.1ms` / `1,784ms`** | **1.8× wall, 2.4× p50** |
| Wave B (36 @ c=12) wall / `p50` / `p95` | `11,413ms` / `1,411.3ms` / `7,250ms` | **`2,393ms` / `206.1ms` / `1,976ms`** | **4.8× wall, 6.8× p50** |
| Wave C (36 @ c=24) wall / `p50` / `p95` | `9,800ms` / `3,309.4ms` / `8,182ms` | **`4,874ms` / `314.7ms` / `3,000ms`** | **2.0× wall, 10.5× p50** |
| Stage 4 mixed `tools/list` `p50` / `p95` | `3.40ms` / `27.35ms` | **`1.53ms` / `5.12ms`** | **2.2× p50, 5.3× p95** |
| Stage 4 mixed `search` `p50` / `p95` | `36.11ms` / `302.15ms` | **`1.62ms` / `6.21ms`** | **22.3× p50, 48.7× p95** |
| Stage 4 mixed `live_call` `p50` / `p95` | `884.52ms` / `5,599.73ms` | **`214.99ms` / `1,621.60ms`** | **4.1× p50, 3.5× p95** |
| Stage 4 `http.request` churn / `control.rpc` | `694.4 MB` / `80 calls (969.8 MB)` | **`21.1 MB` / `0 calls (0 MB)`** | **-97.0% churn, -100% UI storm** |
| RSS (baseline → end of Stage 4) | `215.7 MB` → `229.1 MB` (peak `233.3 MB`) | **`145.1 MB` → `219.0 MB` (peak `219.1 MB`)** | `-33%` startup RSS, lower peak |

*Trade-off:* `physical_footprint_kb` at the end of Stage 4 rose from `103 MB` → `150 MB` due to warm `SafePooledHttpClient` TLS reactors and trust stores across the 24 dispatch workers, while peak RSS dropped (`233.3 MB` → `219.1 MB`).

## Blood Microbenchmarks (`blood bench -O3`)

| Benchmark | Median (`ns/iter`) | `p95` (`ns/iter`) | Peak RSS |
| --- | ---: | ---: | ---: |
| `hemogoblin.bench_glob_match` | `11.78` | `12.19` | `1.8 MiB` |
| `hemogoblin.bench_redact_preview` | `163.7` | `169.0` | `1.9 MiB` |
| `hemogoblin.bench_strip_jsonc` | `214.2` | `217.0` | `1.8 MiB` |
| `hemogoblin.bench_route_table_build` (16 tools) | `4,490.6` | `4,647.4` | `2.2 MiB` |
| `hemogoblin.bench_dynamic_search_tools` (64 tools, unindexed) | `5,608.6` | `6,247.1` | `2.5 MiB` |
| `hemogoblin.bench_dynamic_search_tools_500_indexed` (500 tools, cached index) | **`15,758`** | `16,583` | `3.6 MiB` |
| `hemogoblin.bench_route_table_build_500` (500 tools) | **`231,531`** | `238,292` | `4.0 MiB` |

The 500-tool benchmarks make the caching payoff explicit: skipping per-request route builds avoids `~232 µs` of CPU and `~14 MB` of real-world schema cloning/SHA-256 hashing on every call.

## Profiling & Debug Workflow

Pass `--debug` (or `HEMOGOBLIN_DEBUG=1`, or `debug = true` under `[gateway]`) to enable `DebugSpan` counters (microsecond timings, heap alloc counts, allocated bytes, buffer copies) and macOS `physical_footprint_kb`. Add `--debug-log PATH` to append redacted NDJSON trace events to disk.

```bash
make debug          # launch native macOS app with --debug + target/debug-trace.jsonl
make debug-serve    # launch headless gateway with --debug + target/debug-trace.jsonl
make debug-profile  # pretty-print GET /api/debug/profile
make debug-events   # pretty-print GET /api/debug/events
make bench          # run all 7 Blood hot-path benchmarks (-O3)
make profile        # run Blood allocation/line profiler on --help
```

Reset counters between experiments with `curl -X POST http://127.0.0.1:7420/api/debug/reset`.

Reproduce the isolated smoke suites locally on macOS:

```bash
make app
python3 scripts/smoke.py target/Hemogoblin.app/Contents/MacOS/hemogoblin 200 400
python3 scripts/smoke_oauth.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
python3 scripts/smoke_reconnect.py target/Hemogoblin.app/Contents/MacOS/hemogoblin
```
