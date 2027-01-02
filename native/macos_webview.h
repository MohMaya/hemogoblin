#ifndef LINETAP_MACOS_WEBVIEW_H
#define LINETAP_MACOS_WEBVIEW_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LINETAP_WEBVIEW_ABI_VERSION 2

// Modifier bitmask for synthetic key-equivalent testing.
enum {
    LINETAP_MOD_SHIFT   = 1u << 0,
    LINETAP_MOD_CONTROL = 1u << 1,
    LINETAP_MOD_OPTION  = 1u << 2,
    LINETAP_MOD_COMMAND = 1u << 3,
};

// Bitmask returned by linetap_webview_verify_menus().
enum {
    LINETAP_MENU_UNDO       = 1u << 0,
    LINETAP_MENU_REDO       = 1u << 1,
    LINETAP_MENU_CUT        = 1u << 2,
    LINETAP_MENU_COPY       = 1u << 3,
    LINETAP_MENU_PASTE      = 1u << 4,
    LINETAP_MENU_SELECT_ALL = 1u << 5,
    LINETAP_MENU_CLOSE_WIN  = 1u << 6,
    LINETAP_MENU_QUIT_APP   = 1u << 7,
};

// Return codes for linetap_webview_recv_rpc().
enum {
    LINETAP_RPC_BUF_TOO_SMALL = -2,
    LINETAP_RPC_SHUTDOWN      = -1,
    LINETAP_RPC_TIMEOUT       = 0,
    LINETAP_RPC_OK            = 1,
};

typedef struct LinetapWebViewConfig {
    const char *title;              // NULL -> "Linetap"
    double width;                   // <= 0 -> 1080
    double height;                  // <= 0 -> 720
    double min_width;               // <= 0 -> 720
    double min_height;              // <= 0 -> 480
    uint32_t bg_rgba;               // 0xRRGGBBAA; 0 -> 0x0C0D0FFF
    bool dark_appearance;           // true -> NSAppearanceNameDarkAqua
    bool follow_system_appearance;  // if true, ignores dark_appearance
    bool use_vibrancy;              // NSVisualEffectView (.sidebar, behindWindow)
    bool use_draws_background_kvc;  // [webView setValue:@NO forKey:@"drawsBackground"]
    bool load_blank_on_close;       // call loadHTMLString:@"" baseURL:nil before teardown
    bool inspectable;               // allow Web Inspector (also auto-on in dev mode)
    bool activate_on_open;          // bring app/window to front on open
} LinetapWebViewConfig;

typedef struct LinetapWebViewDiagnostics {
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
} LinetapWebViewDiagnostics;

// Default configuration tuned for zero white flash and vibrancy.
LinetapWebViewConfig linetap_webview_default_config(void);

// Returns LINETAP_WEBVIEW_ABI_VERSION (useful for link & FFI smoke checks).
int32_t linetap_webview_abi_version(void);

// Initializes NSApplication, native App/File/Edit/Window menus, AppleEvents, and RPC queue.
// Safe to call multiple times; must be called on the main thread before run().
int32_t linetap_webview_init(void);

// Sets the filesystem asset directory served by linetap://app/ when no in-memory asset matches.
// Defaults automatically to Contents/Resources/web (inside .app) or ./web/dist in dev.
int32_t linetap_webview_set_asset_root(const uint8_t *dir, size_t dir_len);

// Registers an embedded asset served under linetap://app/<path>.
// Leading '/' is optional ("index.html" and "/index.html" map identically).
int32_t linetap_webview_register_asset(
    const uint8_t *path,
    size_t path_len,
    const uint8_t *mime,
    size_t mime_len,
    const uint8_t *body,
    size_t body_len
);

// Removes all registered embedded assets.
void linetap_webview_clear_assets(void);

// Sets an explicit localhost dev UI URL (e.g. "http://localhost:5173").
// Rejects non-loopback origins for security and returns -1.
int32_t linetap_webview_set_dev_url(const uint8_t *url, size_t url_len);

// Updates live macOS window & app appearance ("system", "dark", or "light").
// Thread-safe: dispatches to the main queue.
int32_t linetap_webview_set_appearance(const uint8_t *mode, size_t mode_len);

// Controls NSApplicationActivationPolicyAccessory when the main window is closed.
// Thread-safe: dispatches to the main queue.
int32_t linetap_webview_set_hide_dock_when_closed(int32_t enabled);

// Installs the fast native menu-bar icon (horned-droplet template) + NSPopover.
// Must be called after linetap_webview_init() on the main thread (or thread-safely dispatches).
int32_t linetap_webview_install_status_popover(void);

// Pushes a JSON state snapshot into the native menu-bar NSPopover & icon status.
// Thread-safe.
int32_t linetap_webview_update_popover(const uint8_t *json, size_t len);

// Returns 1 if the app was launched as a macOS Login Item, 0 otherwise.
int32_t linetap_webview_was_login_launch(void);

// Opens (or focuses if already open) the desktop window using current appearance/default config.
// Thread-safe: dispatches to the main queue if called from a worker thread.
int32_t linetap_webview_open(void);

// Opens (or focuses if already open) the desktop window with custom config.
// Thread-safe: dispatches to the main queue if called from a worker thread.
int32_t linetap_webview_open_with_config(const LinetapWebViewConfig *cfg);

// Closes the window and tears down WKWebView (breaks retain cycles, cancels pending RPCs).
// Thread-safe.
int32_t linetap_webview_close(void);

// Returns 1 if a window is currently open, 0 otherwise.
int32_t linetap_webview_is_open(void);

// Returns 1 if the user requested Quit (Cmd+Q / Quit menu / stop), 0 otherwise.
int32_t linetap_webview_quit_requested(void);

// Runs the AppKit main event loop until linetap_webview_stop() or Cmd+Q.
void linetap_webview_run(void);

// Requests clean shutdown: closes any open window, wakes RPC workers, stops AppKit loop.
// Thread-safe.
void linetap_webview_stop(void);

// Worker-thread blocking pop from the in-process WKScriptMessageHandlerWithReply RPC queue.
int32_t linetap_webview_recv_rpc(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    size_t *out_len,
    int32_t timeout_ms
);

// Blood FFI wrapper with explicit uint64_t *out_len.
int32_t linetap_webview_recv_rpc_u64(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    uint64_t *out_len,
    int32_t timeout_ms
);

// Worker-thread reply to a pending JS postMessage() Promise.
int32_t linetap_webview_reply_rpc(
    uint64_t req_id,
    int32_t ok,
    const uint8_t *payload,
    size_t payload_len
);

// Worker-thread push event into JS via evaluateJavaScript: -> window.__linetapEmit(parsedOrRaw).
int32_t linetap_webview_emit_event(const uint8_t *json, size_t len);

// Evaluates arbitrary JavaScript in the active WKWebView (intended for diagnostics/tests).
int32_t linetap_webview_eval_js(const uint8_t *js, size_t len);

// Copies current lifecycle and performance diagnostics into *out_diag.
void linetap_webview_get_diagnostics(LinetapWebViewDiagnostics *out_diag);

// Verifies native AppKit Edit/File/App menu items exist and checks responder-chain targets.
int32_t linetap_webview_verify_menus(uint32_t *out_menu_mask, uint32_t *out_target_mask);

// Dispatches a synthetic key equivalent through NSApp.mainMenu / key window (for automated tests).
int32_t linetap_webview_send_key_equivalent(const char *chars, uint32_t modifiers);

// Native macOS path picker (NSOpenPanel). Nonzero choose_file selects a file. Thread-safe.
// Returns >= 0 byte length written into out_buf on selection, -1 on cancel, -2 on error.
int64_t linetap_macos_pick_folder(
    const uint8_t *title,
    size_t title_len,
    const uint8_t *default_path,
    size_t default_len,
    int32_t choose_file,
    uint8_t *out_buf,
    size_t out_cap
);

// Reveals a file or directory in Finder. Thread-safe. Returns 0 on success, -1 on error.
int32_t linetap_macos_reveal_in_finder(const uint8_t *path, size_t path_len);

// Returns 1 if running as io.linetap.app inside /Applications (or subfolder) or ~/Applications (or subfolder).
int32_t linetap_macos_is_in_applications(void);

// Copies the running .app bundle into /Applications (falling back to ~/Applications).
// Writes destination path into out_buf and returns > 0 byte length on success, 0 if already installed, -1 on error.
int64_t linetap_macos_move_to_applications(uint8_t *out_buf, size_t out_cap);

// Returns Open at Login SMAppService status: 1=enabled, 0=off, 2=requires approval, -1=unsupported/not installed.
int32_t linetap_macos_open_at_login_status(void);

// Explicitly enables or disables SMAppService Open at Login (only on user action!).
// Returns 0=ok, 2=requires approval (System Settings opened), -1=unsupported/error.
int32_t linetap_macos_set_open_at_login(int32_t enabled);

#ifdef __cplusplus
}
#endif

#endif // LINETAP_MACOS_WEBVIEW_H
