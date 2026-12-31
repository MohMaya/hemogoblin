#ifndef HEMO_MACOS_WEBVIEW_H
#define HEMO_MACOS_WEBVIEW_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define HEMO_WEBVIEW_ABI_VERSION 1

// Modifier bitmask for synthetic key-equivalent testing.
enum {
    HEMO_MOD_SHIFT   = 1u << 0,
    HEMO_MOD_CONTROL = 1u << 1,
    HEMO_MOD_OPTION  = 1u << 2,
    HEMO_MOD_COMMAND = 1u << 3,
};

// Bitmask returned by hemo_webview_check_edit_menu().
enum {
    HEMO_MENU_UNDO       = 1u << 0,
    HEMO_MENU_REDO       = 1u << 1,
    HEMO_MENU_CUT        = 1u << 2,
    HEMO_MENU_COPY       = 1u << 3,
    HEMO_MENU_PASTE      = 1u << 4,
    HEMO_MENU_SELECT_ALL = 1u << 5,
    HEMO_MENU_CLOSE_WIN  = 1u << 6,
    HEMO_MENU_QUIT_APP   = 1u << 7,
};

// Return codes for hemo_webview_recv_rpc().
enum {
    HEMO_RPC_BUF_TOO_SMALL = -2,
    HEMO_RPC_SHUTDOWN      = -1,
    HEMO_RPC_TIMEOUT       = 0,
    HEMO_RPC_OK            = 1,
};

typedef struct HemoWebViewConfig {
    const char *title;              // NULL -> "Hemogoblin"
    double width;                   // <= 0 -> 1080
    double height;                  // <= 0 -> 720
    double min_width;               // <= 0 -> 720
    double min_height;              // <= 0 -> 480
    uint32_t bg_rgba;               // 0xRRGGBBAA; 0 -> 0x141416FF
    bool dark_appearance;           // true -> NSAppearanceNameDarkAqua
    bool follow_system_appearance;  // if true, ignores dark_appearance
    bool use_vibrancy;              // NSVisualEffectView (.sidebar, behindWindow)
    bool use_draws_background_kvc;  // [webView setValue:@NO forKey:@"drawsBackground"]
    bool load_blank_on_close;       // call loadHTMLString:@"" baseURL:nil before teardown
    bool inspectable;               // allow Web Inspector (also auto-on in dev mode)
    bool activate_on_open;          // bring app/window to front on open
} HemoWebViewConfig;

typedef struct HemoWebViewDiagnostics {
    uint64_t windows_created;
    uint64_t windows_deallocated;
    uint64_t webviews_created;
    uint64_t webviews_deallocated;
    uint64_t scheme_requests_served;
    uint64_t rpcs_received;
    uint64_t rpcs_replied;
    uint64_t rpcs_aborted_on_close;
    uint64_t events_emitted;
    uint64_t events_js_errors;
    bool draws_background_kvc_attempted;
    bool draws_background_kvc_succeeded;
    bool draws_background_readback_false;
    bool vibrancy_attached;
    bool titlebar_transparent;
    bool full_size_content_view;
    double last_open_to_commit_ms;
    double last_open_to_finish_ms;
} HemoWebViewDiagnostics;

// Default configuration tuned for zero white flash and vibrancy.
HemoWebViewConfig hemo_webview_default_config(void);

// Returns HEMO_WEBVIEW_ABI_VERSION (useful for link & FFI smoke checks).
int32_t hemo_webview_abi_version(void);

// Initializes NSApplication, native Edit/File/App menus, and RPC queue.
// Safe to call multiple times; must be called on the main thread before run().
int32_t hemo_webview_init(void);

// Registers an embedded asset served under hemo://app/<path>.
// Leading '/' is optional ("index.html" and "/index.html" map identically).
// Copies all input bytes so callers may free buffers immediately.
int32_t hemo_webview_register_asset(
    const uint8_t *path,
    size_t path_len,
    const uint8_t *mime,
    size_t mime_len,
    const uint8_t *body,
    size_t body_len
);

// Removes all registered embedded assets.
void hemo_webview_clear_assets(void);

// Sets an explicit localhost dev UI URL (e.g. "http://localhost:5173").
// Passing NULL or len == 0 clears the override (falls back to HEMOGOBLIN_DEV_UI env var, then hemo://app/).
// Rejects non-loopback origins for security and returns -1.
int32_t hemo_webview_set_dev_url(const uint8_t *url, size_t url_len);

// Opens (or focuses if already open) the desktop window using default config.
// Thread-safe: dispatches to the main queue if called from a worker thread.
int32_t hemo_webview_open(void);

// Opens (or focuses if already open) the desktop window with custom config.
// Thread-safe: dispatches to the main queue if called from a worker thread.
int32_t hemo_webview_open_with_config(const HemoWebViewConfig *cfg);

// Closes the window and tears down WKWebView (breaks retain cycles, cancels pending RPCs).
// Thread-safe: dispatches to the main queue if called from a worker thread.
int32_t hemo_webview_close(void);

// Returns 1 if a window is currently open, 0 otherwise.
int32_t hemo_webview_is_open(void);

// Returns 1 if the user requested Quit (Cmd+Q / Quit menu / stop), 0 otherwise.
int32_t hemo_webview_quit_requested(void);

// Runs the AppKit main event loop until hemo_webview_stop() or Cmd+Q.
void hemo_webview_run(void);

// Requests clean shutdown: closes any open window, wakes RPC workers, stops AppKit loop.
// Thread-safe.
void hemo_webview_stop(void);

// Worker-thread blocking pop from the in-process WKScriptMessageHandlerWithReply RPC queue.
// timeout_ms < 0 waits indefinitely; timeout_ms == 0 polls non-blocking.
// On HEMO_RPC_OK (1): writes request id to *out_req_id, copies payload to out_buf, writes len to *out_len.
// On HEMO_RPC_BUF_TOO_SMALL (-2): writes required length to *out_len and keeps item at queue head.
int32_t hemo_webview_recv_rpc(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    size_t *out_len,
    int32_t timeout_ms
);

// Worker-thread reply to a pending JS postMessage() Promise.
// Dispatches to the main queue via dispatch_async and invokes WebKit's replyHandler.
// ok != 0 resolves the JS Promise (parsed JSON if valid JSON, else UTF-8 string);
// ok == 0 rejects the JS Promise with the UTF-8 error string.
int32_t hemo_webview_reply_rpc(
    uint64_t req_id,
    int32_t ok,
    const uint8_t *payload,
    size_t payload_len
);

// Worker-thread push event into JS via evaluateJavaScript: -> window.__hemoEmit(parsedOrRaw).
// Thread-safe; queues early events until initial navigation finishes.
int32_t hemo_webview_emit_event(const uint8_t *json, size_t len);

// Evaluates arbitrary JavaScript in the active WKWebView (intended for diagnostics/tests).
// Thread-safe; returns 0 if dispatched, -1 if no active window.
int32_t hemo_webview_eval_js(const uint8_t *js, size_t len);

// Copies current lifecycle and performance diagnostics into *out_diag.
void hemo_webview_get_diagnostics(HemoWebViewDiagnostics *out_diag);

// Verifies native AppKit Edit/File/App menu items exist and checks responder-chain
// target resolution ([NSApp targetForAction:to:from:]) for each Edit selector.
// Writes HEMO_MENU_* bitmasks into *out_menu_mask (menu items wired) and *out_target_mask (targets resolved).
int32_t hemo_webview_verify_menus(uint32_t *out_menu_mask, uint32_t *out_target_mask);

// Dispatches a synthetic key equivalent through NSApp.mainMenu / key window (for automated tests).
// Returns 1 if handled by mainMenu, 2 if dispatched to key window, -1 if no open window.
int32_t hemo_webview_send_key_equivalent(const char *chars, uint32_t modifiers);

#ifdef __cplusplus
}
#endif

#endif // HEMO_MACOS_WEBVIEW_H
