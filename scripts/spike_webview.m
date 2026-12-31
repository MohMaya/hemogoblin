// Standalone macOS WKWebView Phase 0 spike driver & benchmark harness.
//
// Compile:
//   clang -O2 -std=c23 -fobjc-arc -Wall -Wextra -Werror \
//     native/macos_webview.m scripts/spike_webview.m \
//     -framework AppKit -framework WebKit -framework ServiceManagement -o target/spike-webview
//
// Modes:
//   ./target/spike-webview                         # Interactive window (hemo://app/ or HEMOGOBLIN_DEV_UI)
//   ./target/spike-webview --bench                 # Automated 10-cycle open/close + keyboard/IPC verification
//   ./target/spike-webview --bench --handshake     # Synchronized stdin/stdout protocol for external footprint sampling

#import "../native/macos_webview.h"
#import <AppKit/AppKit.h>
#include <mach/mach_time.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static double now_ms(void) {
    static mach_timebase_info_data_t info;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        mach_timebase_info(&info);
    });
    uint64_t t = mach_absolute_time();
    return ((double)t * (double)info.numer / (double)info.denom) / 1e6;
}

// ============================================================================
// Embedded Spike Web UI (served from hemo://app/ via WKURLSchemeHandler)
// ============================================================================

static const char *kSpikeIndexHtml =
"<!doctype html>\n"
"<html lang=\"en\">\n"
"<head>\n"
"<meta charset=\"utf-8\" />\n"
"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n"
"<title>Hemogoblin WebView Spike</title>\n"
"<link rel=\"stylesheet\" href=\"hemo://app/styles.css\" />\n"
"</head>\n"
"<body>\n"
"  <div class=\"shell\">\n"
"    <aside class=\"sidebar\">\n"
"      <div class=\"traffic-pad\"></div>\n"
"      <div class=\"brand\">Hemogoblin</div>\n"
"      <nav class=\"nav\">\n"
"        <div class=\"nav-item active\">Tools <span id=\"nav-count\" class=\"pill\">0</span></div>\n"
"        <div class=\"nav-item\">Clients</div>\n"
"        <div class=\"nav-item\">Connections</div>\n"
"        <div class=\"nav-item\">Activity</div>\n"
"      </nav>\n"
"      <div class=\"sidebar-foot\">\n"
"        <div id=\"push-badge\" class=\"badge\">Waiting for push…</div>\n"
"        <div id=\"cmdk-badge\" class=\"badge muted\">Cmd+K: 0</div>\n"
"      </div>\n"
"    </aside>\n"
"    <main class=\"main\">\n"
"      <header class=\"toolbar\">\n"
"        <input id=\"search-input\" class=\"input\" type=\"text\" value=\"hemogoblin-spike\" placeholder=\"Filter 2,000 tools or test Cmd+C/V/A/Z…\" />\n"
"        <button id=\"rpc-btn\" class=\"btn\" type=\"button\">Ping RPC</button>\n"
"        <span id=\"rpc-status\" class=\"status\">RPC idle</span>\n"
"      </header>\n"
"      <div id=\"tool-list\" class=\"tool-list\" role=\"list\"></div>\n"
"    </main>\n"
"  </div>\n"
"  <script src=\"hemo://app/app.js\"></script>\n"
"</body>\n"
"</html>\n";

static const char *kSpikeStylesCss =
":root { color-scheme: dark; }\n"
"* { box-sizing: border-box; }\n"
"html, body {\n"
"  margin: 0; padding: 0; width: 100%; height: 100%;\n"
"  background: transparent;\n"
"  color: #ededef;\n"
"  font: 13px/1.4 -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;\n"
"  overflow: hidden;\n"
"  -webkit-font-smoothing: antialiased;\n"
"}\n"
".shell { display: flex; width: 100%; height: 100%; }\n"
".sidebar {\n"
"  width: 224px; flex: 0 0 224px; display: flex; flex-direction: column;\n"
"  background: transparent;\n"
"  border-right: 1px solid rgba(255,255,255,0.08);\n"
"  padding: 0 12px 12px 12px;\n"
"}\n"
".traffic-pad { height: 38px; }\n"
".brand { font-weight: 600; font-size: 13px; padding: 6px 8px 12px; letter-spacing: -0.01em; }\n"
".nav { display: flex; flex-direction: column; gap: 2px; flex: 1; }\n"
".nav-item {\n"
"  display: flex; justify-content: space-between; align-items: center;\n"
"  padding: 6px 8px; border-radius: 6px; color: #a1a1aa;\n"
"}\n"
".nav-item.active { background: rgba(255,255,255,0.09); color: #ffffff; }\n"
".pill { font-variant-numeric: tabular-nums; font-size: 11px; color: #a1a1aa; }\n"
".sidebar-foot { display: flex; flex-direction: column; gap: 6px; }\n"
".badge {\n"
"  font-size: 11px; padding: 5px 8px; border-radius: 6px;\n"
"  background: rgba(34,197,94,0.14); color: #86efac;\n"
"  font-variant-numeric: tabular-nums;\n"
"}\n"
".badge.muted { background: rgba(255,255,255,0.06); color: #a1a1aa; }\n"
".main {\n"
"  flex: 1; display: flex; flex-direction: column; min-width: 0;\n"
"  background: rgba(20, 20, 22, 0.92);\n"
"}\n"
".toolbar {\n"
"  display: flex; align-items: center; gap: 8px;\n"
"  padding: 10px 14px; border-bottom: 1px solid rgba(255,255,255,0.08);\n"
"}\n"
".input {\n"
"  flex: 1; background: rgba(255,255,255,0.06); color: #f4f4f5;\n"
"  border: 1px solid rgba(255,255,255,0.12); border-radius: 6px;\n"
"  padding: 6px 10px; font-size: 13px; outline: none;\n"
"}\n"
".input:focus { border-color: rgba(229, 97, 91, 0.8); }\n"
".btn {\n"
"  background: #e5615b; color: #fff; border: 0; border-radius: 6px;\n"
"  padding: 6px 12px; font-size: 12px; font-weight: 500; cursor: pointer;\n"
"}\n"
".status { font-size: 12px; color: #a1a1aa; font-variant-numeric: tabular-nums; }\n"
".tool-list { flex: 1; overflow-y: auto; padding: 6px 10px; }\n"
".row {\n"
"  display: flex; align-items: center; justify-content: space-between; gap: 12px;\n"
"  height: 32px; padding: 0 8px; border-radius: 5px;\n"
"  border-bottom: 1px solid rgba(255,255,255,0.04);\n"
"  content-visibility: auto; contain-intrinsic-size: 0 32px;\n"
"}\n"
".row:hover { background: rgba(255,255,255,0.04); }\n"
".row-name { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #e4e4e7; }\n"
".row-meta { font-size: 11px; color: #a1a1aa; font-variant-numeric: tabular-nums; }\n";

static const char *kSpikeAppJs =
"(function() {\n"
"  const TOTAL_ROWS = 2000;\n"
"  const ROW_H = 32;\n"
"  const VIRTUALIZED = __HEMO_VIRTUALIZED__;\n"
"  const SERVERS = ['linear', 'github', 'notion', 'slack', 'postgres', 'sentry', 'figma', 'stripe'];\n"
"  const listEl = document.getElementById('tool-list');\n"
"  const countEl = document.getElementById('nav-count');\n"
"  const rpcBtn = document.getElementById('rpc-btn');\n"
"  const rpcStatus = document.getElementById('rpc-status');\n"
"  const pushBadge = document.getElementById('push-badge');\n"
"  const cmdkBadge = document.getElementById('cmdk-badge');\n"
"  const searchInput = document.getElementById('search-input');\n"
"\n"
"  window.__hemoState = {\n"
"    totalRows: TOTAL_ROWS,\n"
"    domRows: 0,\n"
"    rpcReplies: 0,\n"
"    pushEvents: 0,\n"
"    lastPush: null,\n"
"    cmdKCount: 0,\n"
"    inputValue: searchInput.value,\n"
"    selStart: 0,\n"
"    selEnd: 0,\n"
"  };\n"
"\n"
"  // Build 2,000 realistic MCP tool rows.\n"
"  const tools = new Array(TOTAL_ROWS);\n"
"  for (let i = 0; i < TOTAL_ROWS; i++) {\n"
"    const srv = SERVERS[i % SERVERS.length];\n"
"    const tok = 120 + ((i * 37) % 640);\n"
"    const name = srv + '.tool_' + String(i).padStart(4, '0');\n"
"    tools[i] = { id: i, server: srv, name, tokens: tok, enabled: (i % 5) !== 0 };\n"
"  }\n"
"  window.__hemoTools = tools;\n"
"\n"
"  function makeRow(t) {\n"
"    const row = document.createElement('div');\n"
"    row.className = 'row';\n"
"    row.setAttribute('role', 'listitem');\n"
"    const left = document.createElement('span');\n"
"    left.className = 'row-name';\n"
"    left.textContent = t.name;\n"
"    const right = document.createElement('span');\n"
"    right.className = 'row-meta';\n"
"    right.textContent = t.server + ' · ' + t.tokens + ' tok';\n"
"    row.appendChild(left);\n"
"    row.appendChild(right);\n"
"    return row;\n"
"  }\n"
"\n"
"  if (VIRTUALIZED) {\n"
"    const spacer = document.createElement('div');\n"
"    spacer.style.position = 'relative';\n"
"    spacer.style.height = (TOTAL_ROWS * ROW_H) + 'px';\n"
"    const viewport = document.createElement('div');\n"
"    viewport.style.position = 'absolute';\n"
"    viewport.style.left = '0';\n"
"    viewport.style.right = '0';\n"
"    spacer.appendChild(viewport);\n"
"    listEl.appendChild(spacer);\n"
"    const renderWindow = () => {\n"
"      const top = listEl.scrollTop || 0;\n"
"      const h = listEl.clientHeight || 640;\n"
"      const start = Math.max(0, Math.floor(top / ROW_H) - 4);\n"
"      const end = Math.min(TOTAL_ROWS, Math.ceil((top + h) / ROW_H) + 6);\n"
"      viewport.style.transform = 'translateY(' + (start * ROW_H) + 'px)';\n"
"      const frag = document.createDocumentFragment();\n"
"      for (let i = start; i < end; i++) frag.appendChild(makeRow(tools[i]));\n"
"      viewport.replaceChildren(frag);\n"
"      window.__hemoState.domRows = viewport.children.length;\n"
"    };\n"
"    listEl.addEventListener('scroll', renderWindow, { passive: true });\n"
"    renderWindow();\n"
"  } else {\n"
"    const frag = document.createDocumentFragment();\n"
"    for (let i = 0; i < TOTAL_ROWS; i++) frag.appendChild(makeRow(tools[i]));\n"
"    listEl.appendChild(frag);\n"
"    window.__hemoState.domRows = listEl.children.length;\n"
"  }\n"
"  countEl.textContent = String(TOTAL_ROWS);\n"
"\n"
"  async function callRpc(payload) {\n"
"    const t0 = performance.now();\n"
"    const res = await window.webkit.messageHandlers.hemo.postMessage(payload);\n"
"    const rtt = performance.now() - t0;\n"
"    window.__hemoState.rpcReplies++;\n"
"    rpcStatus.textContent = 'RPC ok (' + rtt.toFixed(2) + ' ms)';\n"
"    return { res, rtt };\n"
"  }\n"
"\n"
"  window.__hemoEmit = function(evt) {\n"
"    window.__hemoState.pushEvents++;\n"
"    window.__hemoState.lastPush = evt;\n"
"    pushBadge.textContent = 'Push #' + window.__hemoState.pushEvents + ': ' + (evt && evt.type ? evt.type : 'raw');\n"
"    if (evt && evt.type === 'bench_push') {\n"
"      window.webkit.messageHandlers.hemo.postMessage({\n"
"        method: 'push_ack',\n"
"        seq: evt.seq,\n"
"        pushEvents: window.__hemoState.pushEvents,\n"
"        domRows: window.__hemoState.domRows,\n"
"        totalRows: window.__hemoState.totalRows\n"
"      }).catch(() => {});\n"
"    }\n"
"  };\n"
"\n"
"  window.__hemoReportInput = function(tag) {\n"
"    window.webkit.messageHandlers.hemo.postMessage({\n"
"      method: 'input_probe',\n"
"      tag: tag,\n"
"      value: searchInput.value,\n"
"      selStart: searchInput.selectionStart,\n"
"      selEnd: searchInput.selectionEnd,\n"
"      cmdKCount: window.__hemoState.cmdKCount,\n"
"      activeId: document.activeElement ? document.activeElement.id : ''\n"
"    }).catch(() => {});\n"
"  };\n"
"\n"
"  document.addEventListener('keydown', function(e) {\n"
"    if (e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'k') {\n"
"      e.preventDefault();\n"
"      window.__hemoState.cmdKCount++;\n"
"      cmdkBadge.textContent = 'Cmd+K: ' + window.__hemoState.cmdKCount;\n"
"    }\n"
"  });\n"
"\n"
"  rpcBtn.addEventListener('click', function() {\n"
"    callRpc({ method: 'ping', ts: Date.now() }).catch(err => {\n"
"      rpcStatus.textContent = 'RPC err: ' + String(err);\n"
"    });\n"
"  });\n"
"\n"
"  // Notify host once DOM + 2,000-row dataset is rendered.\n"
"  callRpc({\n"
"    method: 'bench_ready',\n"
"    domRows: window.__hemoState.domRows,\n"
"    totalRows: TOTAL_ROWS,\n"
"    perfNowMs: performance.now()\n"
"  }).catch(() => {});\n"
"})();\n";

// ============================================================================
// Worker thread & benchmark synchronization state
// ============================================================================

typedef struct BenchState {
    pthread_mutex_t mu;
    pthread_cond_t cv;

    int current_cycle;
    double cycle_open_start_ms;
    bool got_ready;
    double open_to_first_rpc_ms;
    double rpc_reply_latency_ms;
    int dom_rows;

    bool got_push_ack;
    double open_to_push_ack_ms;

    bool got_probe;
    char probe_tag[64];
    char probe_value[256];
    int probe_sel_start;
    int probe_sel_end;
    int probe_cmdk;
    char probe_active_id[64];

    bool worker_stop;
} BenchState;

static BenchState g_bench = {
    .mu = PTHREAD_MUTEX_INITIALIZER,
    .cv = PTHREAD_COND_INITIALIZER,
};

static bool wait_flag(bool *flag, int timeout_ms) {
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    int64_t add_ns = (int64_t)timeout_ms * 1000000LL;
    ts.tv_sec += add_ns / 1000000000LL;
    ts.tv_nsec += add_ns % 1000000000LL;
    if (ts.tv_nsec >= 1000000000L) {
        ts.tv_sec += 1;
        ts.tv_nsec -= 1000000000L;
    }
    pthread_mutex_lock(&g_bench.mu);
    while (!(*flag)) {
        int rc = pthread_cond_timedwait(&g_bench.cv, &g_bench.mu, &ts);
        if (rc != 0) break;
    }
    bool ok = *flag;
    pthread_mutex_unlock(&g_bench.mu);
    return ok;
}

static void *rpc_worker_thread(void *arg) {
    (void)arg;
    size_t cap = 65536;
    uint8_t *buf = (uint8_t *)malloc(cap);
    if (!buf) return NULL;

    for (;;) {
        uint64_t req_id = 0;
        size_t len = 0;
        int32_t rc = hemo_webview_recv_rpc(&req_id, buf, cap, &len, 250);
        if (rc == HEMO_RPC_SHUTDOWN) break;
        if (rc == HEMO_RPC_TIMEOUT) {
            pthread_mutex_lock(&g_bench.mu);
            bool stop = g_bench.worker_stop;
            pthread_mutex_unlock(&g_bench.mu);
            if (stop) break;
            continue;
        }
        if (rc == HEMO_RPC_BUF_TOO_SMALL) {
            uint8_t *bigger = (uint8_t *)realloc(buf, len + 1);
            if (!bigger) break;
            buf = bigger;
            cap = len + 1;
            continue;
        }
        if (rc != HEMO_RPC_OK) continue;

        @autoreleasepool {
            NSData *data = [NSData dataWithBytes:buf length:len];
            NSDictionary *msg = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
            NSString *method = [msg isKindOfClass:[NSDictionary class]] ? msg[@"method"] : nil;

            if ([method isEqualToString:@"bench_ready"]) {
                double t_recv = now_ms();
                int rows = [msg[@"domRows"] intValue];
                int cycle = 0;
                pthread_mutex_lock(&g_bench.mu);
                cycle = g_bench.current_cycle;
                g_bench.dom_rows = rows;
                g_bench.open_to_first_rpc_ms = t_recv - g_bench.cycle_open_start_ms;
                pthread_mutex_unlock(&g_bench.mu);

                char reply[256];
                int n = snprintf(reply, sizeof(reply),
                                 "{\"ok\":true,\"cycle\":%d,\"tools\":2000,\"status\":\"online\"}",
                                 cycle);
                hemo_webview_reply_rpc(req_id, 1, (const uint8_t *)reply, (size_t)n);

                double t_replied = now_ms();
                pthread_mutex_lock(&g_bench.mu);
                g_bench.rpc_reply_latency_ms = t_replied - t_recv;
                g_bench.got_ready = true;
                pthread_cond_broadcast(&g_bench.cv);
                pthread_mutex_unlock(&g_bench.mu);

                // Push live event via evaluateJavaScript:
                char evt[256];
                int en = snprintf(evt, sizeof(evt),
                                  "{\"type\":\"bench_push\",\"seq\":%d,\"tools\":2000,\"healthy\":true}",
                                  cycle);
                hemo_webview_emit_event((const uint8_t *)evt, (size_t)en);
            } else if ([method isEqualToString:@"push_ack"]) {
                double t_ack = now_ms();
                const char *ok_json = "{\"acked\":true}";
                hemo_webview_reply_rpc(req_id, 1, (const uint8_t *)ok_json, strlen(ok_json));
                pthread_mutex_lock(&g_bench.mu);
                g_bench.open_to_push_ack_ms = t_ack - g_bench.cycle_open_start_ms;
                g_bench.got_push_ack = true;
                pthread_cond_broadcast(&g_bench.cv);
                pthread_mutex_unlock(&g_bench.mu);
            } else if ([method isEqualToString:@"input_probe"]) {
                const char *ok_json = "{\"probed\":true}";
                hemo_webview_reply_rpc(req_id, 1, (const uint8_t *)ok_json, strlen(ok_json));
                NSString *tag = [msg[@"tag"] isKindOfClass:[NSString class]] ? msg[@"tag"] : @"";
                NSString *val = [msg[@"value"] isKindOfClass:[NSString class]] ? msg[@"value"] : @"";
                NSString *act = [msg[@"activeId"] isKindOfClass:[NSString class]] ? msg[@"activeId"] : @"";
                pthread_mutex_lock(&g_bench.mu);
                snprintf(g_bench.probe_tag, sizeof(g_bench.probe_tag), "%s", tag.UTF8String);
                snprintf(g_bench.probe_value, sizeof(g_bench.probe_value), "%s", val.UTF8String);
                snprintf(g_bench.probe_active_id, sizeof(g_bench.probe_active_id), "%s", act.UTF8String);
                g_bench.probe_sel_start = [msg[@"selStart"] intValue];
                g_bench.probe_sel_end = [msg[@"selEnd"] intValue];
                g_bench.probe_cmdk = [msg[@"cmdKCount"] intValue];
                g_bench.got_probe = true;
                pthread_cond_broadcast(&g_bench.cv);
                pthread_mutex_unlock(&g_bench.mu);
            } else if ([method isEqualToString:@"ping"]) {
                char reply[160];
                int n = snprintf(reply, sizeof(reply),
                                 "{\"pong\":true,\"req_id\":%llu}",
                                 (unsigned long long)req_id);
                hemo_webview_reply_rpc(req_id, 1, (const uint8_t *)reply, (size_t)n);
            } else if ([method isEqualToString:@"hang_for_close"]) {
                // Intentionally leave unreplied to verify closeWindowAndTeardown cleanly
                // invokes pending WKScriptMessageHandlerWithReply completion blocks.
                (void)req_id;
            } else {
                const char *ok_json = "{\"ok\":true}";
                hemo_webview_reply_rpc(req_id, 1, (const uint8_t *)ok_json, strlen(ok_json));
            }
        }
    }

    free(buf);
    return NULL;
}

static bool run_js_probe(const char *tag, char *out_val, size_t out_val_sz,
                         int *out_s0, int *out_s1, int *out_cmdk, char *out_act, size_t out_act_sz) {
    pthread_mutex_lock(&g_bench.mu);
    g_bench.got_probe = false;
    pthread_mutex_unlock(&g_bench.mu);

    char js[256];
    int n = snprintf(js, sizeof(js), "window.__hemoReportInput('%s');", tag);
    hemo_webview_eval_js((const uint8_t *)js, (size_t)n);

    if (!wait_flag(&g_bench.got_probe, 5000)) return false;
    pthread_mutex_lock(&g_bench.mu);
    if (out_val) snprintf(out_val, out_val_sz, "%s", g_bench.probe_value);
    if (out_act) snprintf(out_act, out_act_sz, "%s", g_bench.probe_active_id);
    if (out_s0) *out_s0 = g_bench.probe_sel_start;
    if (out_s1) *out_s1 = g_bench.probe_sel_end;
    if (out_cmdk) *out_cmdk = g_bench.probe_cmdk;
    pthread_mutex_unlock(&g_bench.mu);
    return true;
}

typedef struct BenchOptions {
    int cycles;
    int close_wait_ms;
    bool handshake;
    bool load_blank_on_close;
    bool use_kvc;
} BenchOptions;

static void wait_stdin_line(const char *expected_prefix) {
    char line[256];
    while (fgets(line, sizeof(line), stdin) != NULL) {
        if (strncmp(line, expected_prefix, strlen(expected_prefix)) == 0) {
            return;
        }
    }
}

static void run_keyboard_and_edit_checks(void) {
    // Save user's real pasteboard string so we never clobber their clipboard.
    __block NSString *savedClipboard = nil;
    dispatch_sync(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            savedClipboard = [[NSPasteboard generalPasteboard] stringForType:NSPasteboardTypeString];
        }
    });

    // Check responder-chain target AND NSMenuItem validation directly on WKWebView.
    __block BOOL appActive = NO, winKey = NO;
    __block NSString *frClass = @"nil";
    __block uint32_t validMask = 0;
    dispatch_sync(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            appActive = NSApp.isActive;
            NSWindow *w = NSApp.windows.firstObject;
            winKey = w.isKeyWindow;
            NSResponder *fr = w.firstResponder;
            if (fr) frClass = NSStringFromClass([fr class]);

            NSMenu *editMenu = [NSApp.mainMenu itemWithTitle:@"Edit"].submenu;
            struct { SEL sel; uint32_t bit; } items[] = {
                {@selector(undo:), HEMO_MENU_UNDO},
                {@selector(redo:), HEMO_MENU_REDO},
                {@selector(cut:), HEMO_MENU_CUT},
                {@selector(copy:), HEMO_MENU_COPY},
                {@selector(paste:), HEMO_MENU_PASTE},
                {@selector(selectAll:), HEMO_MENU_SELECT_ALL},
            };
            for (size_t i = 0; i < sizeof(items) / sizeof(items[0]); i++) {
                for (NSMenuItem *mi in editMenu.itemArray) {
                    if (mi.action == items[i].sel) {
                        if ([fr conformsToProtocol:@protocol(NSUserInterfaceValidations)] &&
                            [(id<NSUserInterfaceValidations>)fr validateUserInterfaceItem:mi]) {
                            validMask |= items[i].bit;
                        }
                    }
                }
            }
        }
    });
    const char *focus_js =
        "(function(){"
        "  const el = document.getElementById('search-input');"
        "  el.focus();"
        "  el.value = 'hemogoblin-spike';"
        "  el.setSelectionRange(0, 0);"
        "})();";
    hemo_webview_eval_js((const uint8_t *)focus_js, strlen(focus_js));
    usleep(150 * 1000);

    uint32_t menu_mask = 0, target_mask = 0;
    hemo_webview_verify_menus(&menu_mask, &target_mask);

    char val[256] = {0}, act[64] = {0};
    int s0 = -1, s1 = -1, cmdk = 0;

    // 1. Cmd+A -> Select All
    int rcA = hemo_webview_send_key_equivalent("a", HEMO_MOD_COMMAND);
    usleep(120 * 1000);
    run_js_probe("cmd_a", val, sizeof(val), &s0, &s1, &cmdk, act, sizeof(act));
    bool okA = (strcmp(act, "search-input") == 0 && s0 == 0 && s1 == (int)strlen("hemogoblin-spike"));

    // 2. Cmd+C -> Copy
    int rcC = hemo_webview_send_key_equivalent("c", HEMO_MOD_COMMAND);
    usleep(150 * 1000);
    __block NSString *copiedStr = nil;
    dispatch_sync(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            copiedStr = [[NSPasteboard generalPasteboard] stringForType:NSPasteboardTypeString];
        }
    });
    bool okC = (copiedStr != nil && [copiedStr isEqualToString:@"hemogoblin-spike"]);

    // 3. Cmd+X -> Cut (val becomes "")
    int rcX = hemo_webview_send_key_equivalent("x", HEMO_MOD_COMMAND);
    usleep(150 * 1000);
    run_js_probe("cmd_x", val, sizeof(val), &s0, &s1, &cmdk, act, sizeof(act));
    bool okX = (strcmp(val, "") == 0);

    // 4. Cmd+Z -> Undo (reverts Cut back to "hemogoblin-spike")
    __block BOOL canUndoBeforeZ = NO;
    dispatch_sync(dispatch_get_main_queue(), ^{
        NSWindow *w = NSApp.windows.firstObject;
        canUndoBeforeZ = w.undoManager.canUndo;
    });
    int rcZ = hemo_webview_send_key_equivalent("z", HEMO_MOD_COMMAND);
    usleep(150 * 1000);
    run_js_probe("cmd_z", val, sizeof(val), &s0, &s1, &cmdk, act, sizeof(act));
    bool okZ = (canUndoBeforeZ && strcmp(val, "hemogoblin-spike") == 0);

    // 5. Cmd+A, Cmd+X, then Cmd+V -> Paste restores "hemogoblin-spike" from clipboard
    hemo_webview_send_key_equivalent("a", HEMO_MOD_COMMAND);
    usleep(100 * 1000);
    hemo_webview_send_key_equivalent("x", HEMO_MOD_COMMAND);
    usleep(150 * 1000);
    int rcV = hemo_webview_send_key_equivalent("v", HEMO_MOD_COMMAND);
    usleep(150 * 1000);
    run_js_probe("cmd_v", val, sizeof(val), &s0, &s1, &cmdk, act, sizeof(act));
    bool okV = (strcmp(val, "hemogoblin-spike") == 0);

    // 6. Cmd+K -> Custom app shortcut reaches DOM keydown (not swallowed by AppKit)
    int rcK = hemo_webview_send_key_equivalent("k", HEMO_MOD_COMMAND);
    usleep(120 * 1000);
    run_js_probe("cmd_k", val, sizeof(val), &s0, &s1, &cmdk, act, sizeof(act));
    bool okK = (cmdk >= 1);

    // Restore user's clipboard cleanly.
    dispatch_sync(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            NSPasteboard *pb = [NSPasteboard generalPasteboard];
            [pb clearContents];
            if (savedClipboard) {
                [pb setString:savedClipboard forType:NSPasteboardTypeString];
            }
        }
    });

    // Verify dev-URL origin validation rejects external origins and accepts localhost.
    const char *good_dev = "http://localhost:5173";
    const char *bad_dev = "https://example.com";
    bool okDevGood = (hemo_webview_set_dev_url((const uint8_t *)good_dev, strlen(good_dev)) == 0);
    bool okDevBad = (hemo_webview_set_dev_url((const uint8_t *)bad_dev, strlen(bad_dev)) == -1);
    hemo_webview_set_dev_url(NULL, 0);

    printf("VERIFY_CHECKS app_active=%d win_key=%d fr=%s menu_mask=0x%02x target_mask=0x%02x valid_mask=0x%02x "
           "cmdA=%d(rc=%d) cmdC=%d(rc=%d) cmdX=%d(rc=%d) cmdV=%d(rc=%d) cmdZ=%d(rc=%d) "
           "cmdK=%d(rc=%d,cnt=%d) dev_url_guard=%d\n",
           appActive ? 1 : 0, winKey ? 1 : 0, frClass.UTF8String,
           menu_mask, target_mask, validMask,
           okA, rcA, okC, rcC, okX, rcX, okV, rcV, okZ, rcZ,
           okK, rcK, cmdk, (okDevGood && okDevBad) ? 1 : 0);
    fflush(stdout);
}

static void *bench_driver_thread(void *arg) {
    BenchOptions *opts = (BenchOptions *)arg;

    // Small settle before idle baseline.
    usleep(300 * 1000);
    printf("READY_IDLE pid=%d\n", (int)getpid());
    fflush(stdout);
    if (opts->handshake) {
        wait_stdin_line("GO");
    }

    for (int cycle = 1; cycle <= opts->cycles; cycle++) {
        pthread_mutex_lock(&g_bench.mu);
        g_bench.current_cycle = cycle;
        g_bench.got_ready = false;
        g_bench.got_push_ack = false;
        g_bench.dom_rows = 0;
        g_bench.open_to_first_rpc_ms = -1.0;
        g_bench.open_to_push_ack_ms = -1.0;
        g_bench.rpc_reply_latency_ms = -1.0;
        g_bench.cycle_open_start_ms = now_ms();
        pthread_mutex_unlock(&g_bench.mu);

        HemoWebViewConfig cfg = hemo_webview_default_config();
        cfg.load_blank_on_close = opts->load_blank_on_close;
        cfg.use_draws_background_kvc = opts->use_kvc;
        cfg.activate_on_open = (cycle == 1); // Activate on cycle 1 for Edit/key verification.
        hemo_webview_open_with_config(&cfg);

        bool ready_ok = wait_flag(&g_bench.got_ready, 15000);
        bool push_ok = wait_flag(&g_bench.got_push_ack, 15000);

        // Give WebKit 250ms to finish layout & initial paint before measuring open memory.
        usleep(250 * 1000);

        if (cycle == 1 && ready_ok) {
            run_keyboard_and_edit_checks();
        }

        HemoWebViewDiagnostics diag;
        hemo_webview_get_diagnostics(&diag);

        pthread_mutex_lock(&g_bench.mu);
        double open_rpc_ms = g_bench.open_to_first_rpc_ms;
        double open_push_ms = g_bench.open_to_push_ack_ms;
        double rpc_rtt_ms = g_bench.rpc_reply_latency_ms;
        int dom_rows = g_bench.dom_rows;
        pthread_mutex_unlock(&g_bench.mu);

        printf("CYCLE_OPEN cycle=%d ready=%d push=%d dom_rows=%d "
               "commit_ms=%.2f finish_ms=%.2f first_rpc_ms=%.2f push_ack_ms=%.2f rpc_worker_ms=%.3f "
               "kvc_ok=%d kvc_false=%d vibrancy=%d titlebar_trans=%d full_size=%d "
               "scheme_reqs=%llu rpcs_rx=%llu rpcs_tx=%llu events=%llu js_err=%llu\n",
               cycle, ready_ok ? 1 : 0, push_ok ? 1 : 0, dom_rows,
               diag.last_open_to_commit_ms, diag.last_open_to_finish_ms,
               open_rpc_ms, open_push_ms, rpc_rtt_ms,
               diag.draws_background_kvc_succeeded ? 1 : 0,
               diag.draws_background_readback_false ? 1 : 0,
               diag.vibrancy_attached ? 1 : 0,
               diag.titlebar_transparent ? 1 : 0,
               diag.full_size_content_view ? 1 : 0,
               (unsigned long long)diag.scheme_requests_served,
               (unsigned long long)diag.rpcs_received,
               (unsigned long long)diag.rpcs_replied,
               (unsigned long long)diag.events_emitted,
               (unsigned long long)diag.events_js_errors);
        fflush(stdout);

        if (opts->handshake) {
            wait_stdin_line("CLOSE");
        }

        // On cycle 1, also fire an intentionally-unreplied RPC right before Cmd+W close
        // to prove teardown fails in-flight WKScriptMessageHandlerWithReply handlers cleanly.
        int cmdW_rc = 0;
        if (cycle == 1) {
            const char *hang_js =
                "window.webkit.messageHandlers.hemo.postMessage({method:'hang_for_close'}).catch(()=>{});";
            hemo_webview_eval_js((const uint8_t *)hang_js, strlen(hang_js));
            usleep(60 * 1000);
            cmdW_rc = hemo_webview_send_key_equivalent("w", HEMO_MOD_COMMAND);
            // Wait briefly for windowWillClose to complete.
            for (int i = 0; i < 40 && hemo_webview_is_open(); i++) {
                usleep(25 * 1000);
            }
            if (hemo_webview_is_open()) {
                hemo_webview_close();
            }
        } else {
            hemo_webview_close();
        }

        usleep((useconds_t)opts->close_wait_ms * 1000u);

        hemo_webview_get_diagnostics(&diag);
        printf("CYCLE_CLOSED cycle=%d is_open=%d cmdW_rc=%d "
               "win_created=%llu win_dealloc=%llu wv_created=%llu wv_dealloc=%llu "
               "rpcs_aborted=%llu\n",
               cycle, hemo_webview_is_open(), cmdW_rc,
               (unsigned long long)diag.windows_created,
               (unsigned long long)diag.windows_deallocated,
               (unsigned long long)diag.webviews_created,
               (unsigned long long)diag.webviews_deallocated,
               (unsigned long long)diag.rpcs_aborted_on_close);
        fflush(stdout);

        if (opts->handshake) {
            wait_stdin_line("NEXT");
        }
    }

    // Test clean Cmd+Q / stop shutdown.
    pthread_mutex_lock(&g_bench.mu);
    g_bench.worker_stop = true;
    pthread_mutex_unlock(&g_bench.mu);

    printf("BENCH_DONE\n");
    fflush(stdout);
    hemo_webview_stop();
    return NULL;
}

static void register_spike_assets(bool virtualized) {
    hemo_webview_register_asset(
        (const uint8_t *)"/index.html", strlen("/index.html"),
        (const uint8_t *)"text/html; charset=utf-8", strlen("text/html; charset=utf-8"),
        (const uint8_t *)kSpikeIndexHtml, strlen(kSpikeIndexHtml));
    hemo_webview_register_asset(
        (const uint8_t *)"/styles.css", strlen("/styles.css"),
        (const uint8_t *)"text/css; charset=utf-8", strlen("text/css; charset=utf-8"),
        (const uint8_t *)kSpikeStylesCss, strlen(kSpikeStylesCss));
    @autoreleasepool {
        NSString *tpl = [NSString stringWithUTF8String:kSpikeAppJs];
        NSString *rendered = [tpl stringByReplacingOccurrencesOfString:@"__HEMO_VIRTUALIZED__"
                                                            withString:virtualized ? @"true" : @"false"];
        const char *utf8 = rendered.UTF8String;
        hemo_webview_register_asset(
            (const uint8_t *)"/app.js", strlen("/app.js"),
            (const uint8_t *)"application/javascript; charset=utf-8",
            strlen("application/javascript; charset=utf-8"),
            (const uint8_t *)utf8, strlen(utf8));
    }
}

int main(int argc, char **argv) {
    bool bench_mode = false;
    bool virtualized = false;
    BenchOptions opts = {
        .cycles = 10,
        .close_wait_ms = 5000,
        .handshake = false,
        .load_blank_on_close = true,
        .use_kvc = true,
    };

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--bench") == 0) {
            bench_mode = true;
        } else if (strcmp(argv[i], "--handshake") == 0) {
            opts.handshake = true;
        } else if (strcmp(argv[i], "--no-blank-on-close") == 0) {
            opts.load_blank_on_close = false;
        } else if (strcmp(argv[i], "--no-kvc") == 0) {
            opts.use_kvc = false;
        } else if (strcmp(argv[i], "--virtualized") == 0) {
            virtualized = true;
        } else if (strcmp(argv[i], "--cycles") == 0 && i + 1 < argc) {
            opts.cycles = atoi(argv[++i]);
            if (opts.cycles < 1) opts.cycles = 1;
        } else if (strcmp(argv[i], "--close-wait-ms") == 0 && i + 1 < argc) {
            opts.close_wait_ms = atoi(argv[++i]);
            if (opts.close_wait_ms < 0) opts.close_wait_ms = 0;
        } else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            printf("Usage: spike-webview [--bench] [--handshake] [--virtualized] [--cycles N] "
                   "[--close-wait-ms MS] [--no-blank-on-close] [--no-kvc]\n");
            return 0;
        }
    }

    hemo_webview_init();
    register_spike_assets(virtualized);

    pthread_t worker;
    if (pthread_create(&worker, NULL, rpc_worker_thread, NULL) != 0) {
        fprintf(stderr, "error: failed to start RPC worker thread\n");
        return 1;
    }

    pthread_t driver;
    bool has_driver = false;
    if (bench_mode) {
        if (pthread_create(&driver, NULL, bench_driver_thread, &opts) != 0) {
            fprintf(stderr, "error: failed to start bench driver thread\n");
            return 1;
        }
        has_driver = true;
    } else {
        HemoWebViewConfig cfg = hemo_webview_default_config();
        cfg.load_blank_on_close = opts.load_blank_on_close;
        cfg.use_draws_background_kvc = opts.use_kvc;
        hemo_webview_open_with_config(&cfg);
    }

    hemo_webview_run();

    pthread_mutex_lock(&g_bench.mu);
    g_bench.worker_stop = true;
    pthread_mutex_unlock(&g_bench.mu);
    hemo_webview_stop();

    if (has_driver) pthread_join(driver, NULL);
    pthread_join(worker, NULL);
    hemo_webview_clear_assets();
    return 0;
}
