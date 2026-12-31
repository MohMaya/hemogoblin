#import "macos_webview.h"

#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#include <errno.h>
#include <mach/mach_time.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

// ============================================================================
// Monotonic clock & atomic diagnostics
// ============================================================================

static double hemo_now_ms(void) {
    static mach_timebase_info_data_t info;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        mach_timebase_info(&info);
    });
    uint64_t t = mach_absolute_time();
    return ((double)t * (double)info.numer / (double)info.denom) / 1e6;
}

static _Atomic uint64_t g_windows_created = 0;
static _Atomic uint64_t g_windows_deallocated = 0;
static _Atomic uint64_t g_webviews_created = 0;
static _Atomic uint64_t g_webviews_deallocated = 0;
static _Atomic uint64_t g_scheme_requests_served = 0;
static _Atomic uint64_t g_rpcs_received = 0;
static _Atomic uint64_t g_rpcs_replied = 0;
static _Atomic uint64_t g_rpcs_aborted = 0;
static _Atomic uint64_t g_events_emitted = 0;
static _Atomic uint64_t g_events_js_errors = 0;
static _Atomic int32_t g_window_open = 0;
static _Atomic int32_t g_quit_requested = 0;

// ============================================================================
// Embedded asset store (protected by mutex; read by WKURLSchemeHandler)
// ============================================================================

typedef struct HemoAssetEntry {
    char *path; // normalized with leading '/'
    char *mime;
    uint8_t *body;
    size_t body_len;
    struct HemoAssetEntry *next;
} HemoAssetEntry;

static pthread_mutex_t g_asset_mutex = PTHREAD_MUTEX_INITIALIZER;
static HemoAssetEntry *g_assets_head = NULL;
static char *g_dev_url_override = NULL;

static char *hemo_normalize_asset_path(const uint8_t *path, size_t len) {
    if (path == NULL || len == 0) {
        return strdup("/index.html");
    }
    // Strip query/fragment if present.
    size_t clean_len = len;
    for (size_t i = 0; i < len; i++) {
        if (path[i] == '?' || path[i] == '#') {
            clean_len = i;
            break;
        }
    }
    while (clean_len > 0 && path[clean_len - 1] == '/') {
        clean_len--;
    }
    if (clean_len == 0) {
        return strdup("/index.html");
    }
    bool need_slash = (path[0] != '/');
    size_t total = clean_len + (need_slash ? 1 : 0);
    char *out = (char *)malloc(total + 1);
    if (!out) return NULL;
    size_t pos = 0;
    if (need_slash) out[pos++] = '/';
    memcpy(out + pos, path, clean_len);
    out[total] = '\0';
    // Reject path traversal segments.
    if (strstr(out, "..") != NULL) {
        free(out);
        return NULL;
    }
    return out;
}

static bool hemo_is_valid_loopback_dev_url(NSString *urlStr) {
    if (urlStr.length == 0) return NO;
    NSURLComponents *comps = [NSURLComponents componentsWithString:urlStr];
    if (!comps) return NO;
    NSString *scheme = comps.scheme.lowercaseString;
    if (![scheme isEqualToString:@"http"] && ![scheme isEqualToString:@"https"]) {
        return NO;
    }
    NSString *host = comps.host.lowercaseString;
    return [host isEqualToString:@"localhost"] ||
           [host isEqualToString:@"127.0.0.1"] ||
           [host isEqualToString:@"::1"];
}

static NSString *hemo_resolve_dev_url(void) {
    NSString *candidate = nil;
    pthread_mutex_lock(&g_asset_mutex);
    if (g_dev_url_override != NULL) {
        candidate = [NSString stringWithUTF8String:g_dev_url_override];
    }
    pthread_mutex_unlock(&g_asset_mutex);
    if (candidate.length == 0) {
        const char *env = getenv("HEMOGOBLIN_DEV_UI");
        if (env != NULL && env[0] != '\0') {
            candidate = [NSString stringWithUTF8String:env];
        }
    }
    if (candidate.length == 0) return nil;
    if (!hemo_is_valid_loopback_dev_url(candidate)) {
        fprintf(stderr, "[hemo-webview] ignoring non-loopback HEMOGOBLIN_DEV_UI: %s\n",
                candidate.UTF8String);
        return nil;
    }
    return candidate;
}

int32_t hemo_webview_register_asset(
    const uint8_t *path,
    size_t path_len,
    const uint8_t *mime,
    size_t mime_len,
    const uint8_t *body,
    size_t body_len
) {
    if (mime == NULL || mime_len == 0 || (body == NULL && body_len > 0)) {
        return -1;
    }
    char *norm = hemo_normalize_asset_path(path, path_len);
    if (!norm) return -1;

    char *mime_copy = (char *)malloc(mime_len + 1);
    uint8_t *body_copy = body_len > 0 ? (uint8_t *)malloc(body_len) : NULL;
    if (!mime_copy || (body_len > 0 && !body_copy)) {
        free(norm);
        free(mime_copy);
        free(body_copy);
        return -1;
    }
    memcpy(mime_copy, mime, mime_len);
    mime_copy[mime_len] = '\0';
    if (body_len > 0) {
        memcpy(body_copy, body, body_len);
    }

    pthread_mutex_lock(&g_asset_mutex);
    HemoAssetEntry *cur = g_assets_head;
    while (cur != NULL) {
        if (strcmp(cur->path, norm) == 0) {
            free(cur->mime);
            free(cur->body);
            cur->mime = mime_copy;
            cur->body = body_copy;
            cur->body_len = body_len;
            free(norm);
            pthread_mutex_unlock(&g_asset_mutex);
            return 0;
        }
        cur = cur->next;
    }
    HemoAssetEntry *entry = (HemoAssetEntry *)calloc(1, sizeof(HemoAssetEntry));
    if (!entry) {
        pthread_mutex_unlock(&g_asset_mutex);
        free(norm);
        free(mime_copy);
        free(body_copy);
        return -1;
    }
    entry->path = norm;
    entry->mime = mime_copy;
    entry->body = body_copy;
    entry->body_len = body_len;
    entry->next = g_assets_head;
    g_assets_head = entry;
    pthread_mutex_unlock(&g_asset_mutex);
    return 0;
}

void hemo_webview_clear_assets(void) {
    pthread_mutex_lock(&g_asset_mutex);
    HemoAssetEntry *cur = g_assets_head;
    g_assets_head = NULL;
    pthread_mutex_unlock(&g_asset_mutex);
    while (cur != NULL) {
        HemoAssetEntry *next = cur->next;
        free(cur->path);
        free(cur->mime);
        free(cur->body);
        free(cur);
        cur = next;
    }
}

int32_t hemo_webview_set_dev_url(const uint8_t *url, size_t url_len) {
    @autoreleasepool {
        if (url == NULL || url_len == 0) {
            pthread_mutex_lock(&g_asset_mutex);
            free(g_dev_url_override);
            g_dev_url_override = NULL;
            pthread_mutex_unlock(&g_asset_mutex);
            return 0;
        }
        NSString *s = [[NSString alloc] initWithBytes:url length:url_len encoding:NSUTF8StringEncoding];
        if (!hemo_is_valid_loopback_dev_url(s)) {
            return -1;
        }
        char *copy = strdup(s.UTF8String);
        if (!copy) return -1;
        pthread_mutex_lock(&g_asset_mutex);
        free(g_dev_url_override);
        g_dev_url_override = copy;
        pthread_mutex_unlock(&g_asset_mutex);
        return 0;
    }
}

// ============================================================================
// Thread-safe C RPC queue (WKScriptMessageHandlerWithReply -> worker thread)
// ============================================================================

#define HEMO_RPC_QUEUE_MAX 4096

typedef struct HemoRpcNode {
    uint64_t req_id;
    uint8_t *payload;
    size_t len;
    struct HemoRpcNode *next;
} HemoRpcNode;

static pthread_mutex_t g_rpc_mutex = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t g_rpc_cond = PTHREAD_COND_INITIALIZER;
static HemoRpcNode *g_rpc_head = NULL;
static HemoRpcNode *g_rpc_tail = NULL;
static size_t g_rpc_count = 0;
static bool g_rpc_shutdown = false;
static uint64_t g_next_req_id = 1;

static uint64_t hemo_rpc_enqueue(const uint8_t *bytes, size_t len) {
    uint8_t *copy = NULL;
    if (len > 0) {
        copy = (uint8_t *)malloc(len);
        if (!copy) return 0;
        memcpy(copy, bytes, len);
    }
    HemoRpcNode *node = (HemoRpcNode *)calloc(1, sizeof(HemoRpcNode));
    if (!node) {
        free(copy);
        return 0;
    }

    pthread_mutex_lock(&g_rpc_mutex);
    if (g_rpc_shutdown || g_rpc_count >= HEMO_RPC_QUEUE_MAX) {
        pthread_mutex_unlock(&g_rpc_mutex);
        free(copy);
        free(node);
        return 0;
    }
    uint64_t req_id = g_next_req_id++;
    node->req_id = req_id;
    node->payload = copy;
    node->len = len;
    if (g_rpc_tail) {
        g_rpc_tail->next = node;
    } else {
        g_rpc_head = node;
    }
    g_rpc_tail = node;
    g_rpc_count++;
    pthread_cond_signal(&g_rpc_cond);
    pthread_mutex_unlock(&g_rpc_mutex);
    atomic_fetch_add(&g_rpcs_received, 1);
    return req_id;
}

static void hemo_rpc_signal_shutdown(void) {
    pthread_mutex_lock(&g_rpc_mutex);
    g_rpc_shutdown = true;
    pthread_cond_broadcast(&g_rpc_cond);
    pthread_mutex_unlock(&g_rpc_mutex);
}

static void hemo_rpc_reset_queue(void) {
    pthread_mutex_lock(&g_rpc_mutex);
    HemoRpcNode *cur = g_rpc_head;
    g_rpc_head = NULL;
    g_rpc_tail = NULL;
    g_rpc_count = 0;
    g_rpc_shutdown = false;
    pthread_mutex_unlock(&g_rpc_mutex);
    while (cur != NULL) {
        HemoRpcNode *next = cur->next;
        free(cur->payload);
        free(cur);
        cur = next;
    }
}

int32_t hemo_webview_recv_rpc(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    size_t *out_len,
    int32_t timeout_ms
) {
    if (!out_req_id || !out_len) return HEMO_RPC_SHUTDOWN;
    *out_req_id = 0;
    *out_len = 0;

    pthread_mutex_lock(&g_rpc_mutex);
    if (g_rpc_head == NULL && !g_rpc_shutdown && timeout_ms != 0) {
        if (timeout_ms < 0) {
            while (g_rpc_head == NULL && !g_rpc_shutdown) {
                pthread_cond_wait(&g_rpc_cond, &g_rpc_mutex);
            }
        } else {
            struct timespec ts;
            clock_gettime(CLOCK_REALTIME, &ts);
            int64_t add_ns = (int64_t)timeout_ms * 1000000LL;
            ts.tv_sec += add_ns / 1000000000LL;
            ts.tv_nsec += add_ns % 1000000000LL;
            if (ts.tv_nsec >= 1000000000L) {
                ts.tv_sec += 1;
                ts.tv_nsec -= 1000000000L;
            }
            while (g_rpc_head == NULL && !g_rpc_shutdown) {
                int rc = pthread_cond_timedwait(&g_rpc_cond, &g_rpc_mutex, &ts);
                if (rc == ETIMEDOUT) break;
            }
        }
    }

    if (g_rpc_head == NULL) {
        bool shut = g_rpc_shutdown;
        pthread_mutex_unlock(&g_rpc_mutex);
        return shut ? HEMO_RPC_SHUTDOWN : HEMO_RPC_TIMEOUT;
    }

    HemoRpcNode *node = g_rpc_head;
    if (node->len > out_cap || (node->len > 0 && out_buf == NULL)) {
        *out_req_id = node->req_id;
        *out_len = node->len;
        pthread_mutex_unlock(&g_rpc_mutex);
        return HEMO_RPC_BUF_TOO_SMALL;
    }

    g_rpc_head = node->next;
    if (g_rpc_head == NULL) g_rpc_tail = NULL;
    g_rpc_count--;
    pthread_mutex_unlock(&g_rpc_mutex);

    *out_req_id = node->req_id;
    *out_len = node->len;
    if (node->len > 0) {
        memcpy(out_buf, node->payload, node->len);
    }
    free(node->payload);
    free(node);
    return HEMO_RPC_OK;
}

// ============================================================================
// Tracked subclasses (verify 100% deterministic -dealloc, zero retain cycles)
// ============================================================================

@interface HemoTrackedWindow : NSWindow
@end

@implementation HemoTrackedWindow
- (void)dealloc {
    atomic_fetch_add(&g_windows_deallocated, 1);
}
@end

@interface HemoTrackedWebView : WKWebView
@end

@implementation HemoTrackedWebView
- (void)dealloc {
    atomic_fetch_add(&g_webviews_deallocated, 1);
}
@end

// Weak proxy breaks WKUserContentController's strong retain on its script handler.
@interface HemoWeakScriptMessageHandler : NSObject <WKScriptMessageHandlerWithReply>
@property(nonatomic, weak) id<WKScriptMessageHandlerWithReply> target;
@end

@implementation HemoWeakScriptMessageHandler
- (instancetype)initWithTarget:(id<WKScriptMessageHandlerWithReply>)target {
    self = [super init];
    if (self) _target = target;
    return self;
}

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id _Nullable, NSString * _Nullable))replyHandler {
    id<WKScriptMessageHandlerWithReply> strongTarget = self.target;
    if (strongTarget) {
        [strongTarget userContentController:userContentController
                    didReceiveScriptMessage:message
                               replyHandler:replyHandler];
    } else {
        replyHandler(nil, @"webview_closed");
    }
}
@end

// ============================================================================
// WKURLSchemeHandler serving hemo://app/<path> from in-memory asset store
// ============================================================================

@interface HemoSchemeHandler : NSObject <WKURLSchemeHandler>
@end

@implementation HemoSchemeHandler

- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)urlSchemeTask {
    (void)webView;
    NSURL *url = urlSchemeTask.request.URL;
    NSString *host = url.host.lowercaseString;
    if (![host isEqualToString:@"app"]) {
        NSError *err = [NSError errorWithDomain:NSURLErrorDomain
                                           code:NSURLErrorUnsupportedURL
                                       userInfo:@{NSLocalizedDescriptionKey: @"Unsupported hemo:// host"}];
        [urlSchemeTask didFailWithError:err];
        return;
    }

    NSString *rawPath = url.path.length > 0 ? url.path : @"/index.html";
    const char *utf8Path = rawPath.UTF8String;
    char *norm = hemo_normalize_asset_path((const uint8_t *)utf8Path, strlen(utf8Path));
    if (!norm) {
        NSError *err = [NSError errorWithDomain:NSURLErrorDomain
                                           code:NSURLErrorNoPermissionsToReadFile
                                       userInfo:@{NSLocalizedDescriptionKey: @"Invalid asset path"}];
        [urlSchemeTask didFailWithError:err];
        return;
    }

    NSData *bodyData = nil;
    NSString *mimeStr = nil;
    pthread_mutex_lock(&g_asset_mutex);
    HemoAssetEntry *cur = g_assets_head;
    while (cur != NULL) {
        if (strcmp(cur->path, norm) == 0) {
            mimeStr = [NSString stringWithUTF8String:cur->mime];
            bodyData = cur->body_len > 0
                ? [NSData dataWithBytes:cur->body length:cur->body_len]
                : [NSData data];
            break;
        }
        cur = cur->next;
    }
    pthread_mutex_unlock(&g_asset_mutex);
    free(norm);

    if (!bodyData) {
        NSData *notFound = [@"Not Found" dataUsingEncoding:NSUTF8StringEncoding];
        NSDictionary<NSString *, NSString *> *headers = @{
            @"Content-Type": @"text/plain; charset=utf-8",
            @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)notFound.length],
            @"Cache-Control": @"no-store",
        };
        NSHTTPURLResponse *resp = [[NSHTTPURLResponse alloc] initWithURL:url
                                                              statusCode:404
                                                             HTTPVersion:@"HTTP/1.1"
                                                            headerFields:headers];
        [urlSchemeTask didReceiveResponse:resp];
        [urlSchemeTask didReceiveData:notFound];
        [urlSchemeTask didFinish];
        return;
    }

    NSDictionary<NSString *, NSString *> *headers = @{
        @"Content-Type": mimeStr ?: @"application/octet-stream",
        @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)bodyData.length],
        @"Cache-Control": @"no-store",
    };
    NSHTTPURLResponse *resp = [[NSHTTPURLResponse alloc] initWithURL:url
                                                          statusCode:200
                                                         HTTPVersion:@"HTTP/1.1"
                                                        headerFields:headers];
    [urlSchemeTask didReceiveResponse:resp];
    [urlSchemeTask didReceiveData:bodyData];
    [urlSchemeTask didFinish];
    atomic_fetch_add(&g_scheme_requests_served, 1);
}

- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)urlSchemeTask {
    (void)webView;
    (void)urlSchemeTask;
}

@end

// ============================================================================
// Main controller owning window, WKWebView, pending replies, and menus
// ============================================================================

typedef void (^HemoReplyBlock)(id _Nullable result, NSString * _Nullable errorMessage);

@interface HemoWebViewController : NSObject
    <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply>

@property(nonatomic, strong, nullable) HemoTrackedWindow *window;
@property(nonatomic, strong, nullable) NSVisualEffectView *visualEffectView;
@property(nonatomic, strong, nullable) HemoTrackedWebView *webView;
@property(nonatomic, strong) NSMutableDictionary<NSNumber *, HemoReplyBlock> *pendingReplies;
@property(nonatomic, strong) NSMutableArray<NSString *> *earlyEvents;
@property(nonatomic, copy, nullable) NSString *allowedDevOrigin;
@property(nonatomic) uint64_t generation;
@property(nonatomic) BOOL pageFinished;
@property(nonatomic) BOOL isClosing;
@property(nonatomic) BOOL loadBlankOnClose;
@property(nonatomic) double openStartMs;
@property(nonatomic) double lastOpenToCommitMs;
@property(nonatomic) double lastOpenToFinishMs;
@property(nonatomic) BOOL drawsBgKvcAttempted;
@property(nonatomic) BOOL drawsBgKvcSucceeded;
@property(nonatomic) BOOL drawsBgReadbackFalse;
@property(nonatomic) BOOL vibrancyAttached;
@property(nonatomic) BOOL titlebarTransparent;
@property(nonatomic) BOOL fullSizeContentView;
@property(nonatomic) BOOL menusInstalled;

- (void)installMainMenu;
- (void)openWithConfig:(HemoWebViewConfig)cfg;
- (void)closeWindowAndTeardown;
- (void)deliverReply:(uint64_t)reqId ok:(BOOL)ok payloadData:(nullable NSData *)data;
- (void)emitEventString:(NSString *)rawPayload;
- (void)evalRawJavaScript:(NSString *)script;
- (void)quitApp:(nullable id)sender;
@end

static HemoWebViewController *g_controller = nil;

static NSColor *hemo_color_from_rgba(uint32_t rgba) {
    if (rgba == 0) rgba = 0x141416FFu;
    CGFloat r = (CGFloat)((rgba >> 24) & 0xFFu) / 255.0;
    CGFloat g = (CGFloat)((rgba >> 16) & 0xFFu) / 255.0;
    CGFloat b = (CGFloat)((rgba >> 8) & 0xFFu) / 255.0;
    CGFloat a = (CGFloat)(rgba & 0xFFu) / 255.0;
    return [NSColor colorWithSRGBRed:r green:g blue:b alpha:a];
}

static NSString *hemo_origin_of_url(NSURL *url) {
    if (!url || !url.scheme || !url.host) return nil;
    NSString *scheme = url.scheme.lowercaseString;
    NSString *host = url.host.lowercaseString;
    if (url.port) {
        return [NSString stringWithFormat:@"%@://%@:%@", scheme, host, url.port];
    }
    return [NSString stringWithFormat:@"%@://%@", scheme, host];
}

static NSString *hemo_json_string_literal(NSString *raw) {
    NSError *err = nil;
    NSData *encoded = [NSJSONSerialization dataWithJSONObject:@[raw ?: @""] options:0 error:&err];
    if (!encoded || encoded.length < 2) {
        return @"\"\"";
    }
    NSString *arr = [[NSString alloc] initWithData:encoded encoding:NSUTF8StringEncoding];
    if (!arr || arr.length < 2) return @"\"\"";
    NSString *inner = [arr substringWithRange:NSMakeRange(1, arr.length - 2)];
    // Escape U+2028 / U+2029 for maximum JS parser compatibility.
    inner = [inner stringByReplacingOccurrencesOfString:@"\u2028" withString:@"\\u2028"];
    inner = [inner stringByReplacingOccurrencesOfString:@"\u2029" withString:@"\\u2029"];
    return inner;
}

@implementation HemoWebViewController

- (instancetype)init {
    self = [super init];
    if (self) {
        _pendingReplies = [NSMutableDictionary new];
        _earlyEvents = [NSMutableArray new];
    }
    return self;
}

- (void)installMainMenu {
    if (self.menusInstalled) return;
    NSMenu *mainMenu = [[NSMenu alloc] initWithTitle:@""];

    // 1. Application menu (Cmd+Q)
    NSMenuItem *appMenuItem = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:@"Hemogoblin"];
    NSMenuItem *hideItem = [[NSMenuItem alloc] initWithTitle:@"Hide Hemogoblin"
                                                      action:@selector(hide:)
                                               keyEquivalent:@"h"];
    hideItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [appMenu addItem:hideItem];

    NSMenuItem *hideOthers = [[NSMenuItem alloc] initWithTitle:@"Hide Others"
                                                        action:@selector(hideOtherApplications:)
                                                 keyEquivalent:@"h"];
    hideOthers.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    [appMenu addItem:hideOthers];
    [appMenu addItem:[NSMenuItem separatorItem]];

    NSMenuItem *quitItem = [[NSMenuItem alloc] initWithTitle:@"Quit Hemogoblin"
                                                      action:@selector(quitApp:)
                                               keyEquivalent:@"q"];
    quitItem.target = self;
    quitItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [appMenu addItem:quitItem];
    appMenuItem.submenu = appMenu;
    [mainMenu addItem:appMenuItem];

    // 2. File menu (Cmd+W -> FirstResponder performClose:)
    NSMenuItem *fileMenuItem = [[NSMenuItem alloc] initWithTitle:@"File" action:nil keyEquivalent:@""];
    NSMenu *fileMenu = [[NSMenu alloc] initWithTitle:@"File"];
    NSMenuItem *closeItem = [[NSMenuItem alloc] initWithTitle:@"Close Window"
                                                       action:@selector(performClose:)
                                                keyEquivalent:@"w"];
    closeItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [fileMenu addItem:closeItem];
    fileMenuItem.submenu = fileMenu;
    [mainMenu addItem:fileMenuItem];

    // 3. Edit menu (all target nil -> FirstResponder chain -> WKWebView)
    NSMenuItem *editMenuItem = [[NSMenuItem alloc] initWithTitle:@"Edit" action:nil keyEquivalent:@""];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"Edit"];

    NSMenuItem *undoItem = [[NSMenuItem alloc] initWithTitle:@"Undo"
                                                      action:@selector(undo:)
                                               keyEquivalent:@"z"];
    undoItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [editMenu addItem:undoItem];

    NSMenuItem *redoItem = [[NSMenuItem alloc] initWithTitle:@"Redo"
                                                      action:@selector(redo:)
                                               keyEquivalent:@"Z"];
    redoItem.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
    [editMenu addItem:redoItem];
    [editMenu addItem:[NSMenuItem separatorItem]];

    NSMenuItem *cutItem = [[NSMenuItem alloc] initWithTitle:@"Cut"
                                                     action:@selector(cut:)
                                              keyEquivalent:@"x"];
    cutItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [editMenu addItem:cutItem];

    NSMenuItem *copyItem = [[NSMenuItem alloc] initWithTitle:@"Copy"
                                                      action:@selector(copy:)
                                               keyEquivalent:@"c"];
    copyItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [editMenu addItem:copyItem];

    NSMenuItem *pasteItem = [[NSMenuItem alloc] initWithTitle:@"Paste"
                                                       action:@selector(paste:)
                                                keyEquivalent:@"v"];
    pasteItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [editMenu addItem:pasteItem];

    NSMenuItem *pasteMatchItem = [[NSMenuItem alloc] initWithTitle:@"Paste and Match Style"
                                                            action:@selector(pasteAsPlainText:)
                                                     keyEquivalent:@"V"];
    pasteMatchItem.keyEquivalentModifierMask =
        NSEventModifierFlagCommand | NSEventModifierFlagOption | NSEventModifierFlagShift;
    [editMenu addItem:pasteMatchItem];

    NSMenuItem *deleteItem = [[NSMenuItem alloc] initWithTitle:@"Delete"
                                                        action:@selector(delete:)
                                                 keyEquivalent:@""];
    [editMenu addItem:deleteItem];

    NSMenuItem *selectAllItem = [[NSMenuItem alloc] initWithTitle:@"Select All"
                                                           action:@selector(selectAll:)
                                                    keyEquivalent:@"a"];
    selectAllItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [editMenu addItem:selectAllItem];

    editMenuItem.submenu = editMenu;
    [mainMenu addItem:editMenuItem];

    // 4. Window menu
    NSMenuItem *winMenuItem = [[NSMenuItem alloc] initWithTitle:@"Window" action:nil keyEquivalent:@""];
    NSMenu *winMenu = [[NSMenu alloc] initWithTitle:@"Window"];
    NSMenuItem *minItem = [[NSMenuItem alloc] initWithTitle:@"Minimize"
                                                     action:@selector(performMiniaturize:)
                                              keyEquivalent:@"m"];
    minItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [winMenu addItem:minItem];
    [winMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Zoom"
                                                action:@selector(performZoom:)
                                         keyEquivalent:@""]];
    winMenuItem.submenu = winMenu;
    [mainMenu addItem:winMenuItem];

    NSApp.mainMenu = mainMenu;
    NSApp.windowsMenu = winMenu;
    self.menusInstalled = YES;
}

- (void)openWithConfig:(HemoWebViewConfig)cfg {
    [self installMainMenu];

    if (self.window != nil) {
        if (self.window.miniaturized) [self.window deminiaturize:nil];
        [self.window makeKeyAndOrderFront:nil];
        if (cfg.activate_on_open) [NSApp activate];
        return;
    }

    self.generation++;
    uint64_t currentGen = self.generation;
    self.pageFinished = NO;
    self.loadBlankOnClose = cfg.load_blank_on_close;
    [self.earlyEvents removeAllObjects];
    self.openStartMs = hemo_now_ms();
    self.lastOpenToCommitMs = 0.0;
    self.lastOpenToFinishMs = 0.0;

    double w = cfg.width > 0 ? cfg.width : 1080.0;
    double h = cfg.height > 0 ? cfg.height : 720.0;
    double minW = cfg.min_width > 0 ? cfg.min_width : 720.0;
    double minH = cfg.min_height > 0 ? cfg.min_height : 480.0;

    NSWindowStyleMask style =
        NSWindowStyleMaskTitled |
        NSWindowStyleMaskClosable |
        NSWindowStyleMaskMiniaturizable |
        NSWindowStyleMaskResizable |
        NSWindowStyleMaskFullSizeContentView;

    NSRect frame = NSMakeRect(0.0, 0.0, w, h);
    HemoTrackedWindow *window = [[HemoTrackedWindow alloc] initWithContentRect:frame
                                                                     styleMask:style
                                                                       backing:NSBackingStoreBuffered
                                                                         defer:NO];
    atomic_fetch_add(&g_windows_created, 1);

    NSColor *bgColor = hemo_color_from_rgba(cfg.bg_rgba);
    window.title = cfg.title ? [NSString stringWithUTF8String:cfg.title] : @"Hemogoblin";
    window.titleVisibility = NSWindowTitleHidden;
    window.titlebarAppearsTransparent = YES;
    window.movableByWindowBackground = NO;
    window.releasedWhenClosed = NO;
    window.minSize = NSMakeSize(minW, minH);
    window.backgroundColor = bgColor;
    window.delegate = self;

    if (!cfg.follow_system_appearance) {
        window.appearance = [NSAppearance appearanceNamed:
            cfg.dark_appearance ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
    }

    self.titlebarTransparent = window.titlebarAppearsTransparent;
    self.fullSizeContentView = (window.styleMask & NSWindowStyleMaskFullSizeContentView) != 0;

    // Fresh non-persistent configuration on every open so teardown releases all WebKit state.
    WKWebViewConfiguration *wvConfig = [[WKWebViewConfiguration alloc] init];
    wvConfig.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];

    WKUserContentController *ucc = [[WKUserContentController alloc] init];
    HemoWeakScriptMessageHandler *weakHandler = [[HemoWeakScriptMessageHandler alloc] initWithTarget:self];
    [ucc addScriptMessageHandlerWithReply:weakHandler
                             contentWorld:WKContentWorld.pageWorld
                                     name:@"hemo"];
    wvConfig.userContentController = ucc;

    HemoSchemeHandler *schemeHandler = [[HemoSchemeHandler alloc] init];
    [wvConfig setURLSchemeHandler:schemeHandler forURLScheme:@"hemo"];

    NSRect contentBounds = window.contentView.bounds;
    HemoTrackedWebView *webView = [[HemoTrackedWebView alloc] initWithFrame:contentBounds
                                                             configuration:wvConfig];
    atomic_fetch_add(&g_webviews_created, 1);

    webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    webView.navigationDelegate = self;
    webView.UIDelegate = self;
    webView.underPageBackgroundColor = bgColor;

    NSString *devURLStr = hemo_resolve_dev_url();
    const char *dbgEnv = getenv("HEMOGOBLIN_DEBUG");
    BOOL debugOn = (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0);
    if (@available(macOS 13.3, *)) {
        webView.inspectable = (cfg.inspectable || devURLStr != nil || debugOn);
    }

    self.drawsBgKvcAttempted = NO;
    self.drawsBgKvcSucceeded = NO;
    self.drawsBgReadbackFalse = NO;
    if (cfg.use_draws_background_kvc) {
        self.drawsBgKvcAttempted = YES;
        @try {
            [webView setValue:@NO forKey:@"drawsBackground"];
            self.drawsBgKvcSucceeded = YES;
            id val = [webView valueForKey:@"drawsBackground"];
            self.drawsBgReadbackFalse = ([val isKindOfClass:[NSNumber class]] && ![val boolValue]);
        } @catch (NSException *ex) {
            fprintf(stderr, "[hemo-webview] KVC drawsBackground exception: %s: %s\n",
                    ex.name.UTF8String, ex.reason.UTF8String);
        }
    }

    // Hide WebView until didFinishNavigation: so initial WebContent paint never flashes white.
    webView.alphaValue = 0.0;

    self.vibrancyAttached = NO;
    if (cfg.use_vibrancy) {
        NSVisualEffectView *vev = [[NSVisualEffectView alloc] initWithFrame:contentBounds];
        vev.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        vev.material = NSVisualEffectMaterialSidebar;
        vev.blendingMode = NSVisualEffectBlendingModeBehindWindow;
        vev.state = NSVisualEffectStateFollowsWindowActiveState;
        [window.contentView addSubview:vev];
        [vev addSubview:webView];
        self.visualEffectView = vev;
        self.vibrancyAttached = YES;
    } else {
        [window.contentView addSubview:webView];
        self.visualEffectView = nil;
    }

    self.window = window;
    self.webView = webView;
    atomic_store(&g_window_open, 1);

    [window center];
    [window makeKeyAndOrderFront:nil];
    [window makeFirstResponder:webView];
    if (cfg.activate_on_open) {
        [NSApp activate];
    }

    if (devURLStr != nil) {
        NSURL *devURL = [NSURL URLWithString:devURLStr];
        self.allowedDevOrigin = hemo_origin_of_url(devURL);
        [webView loadRequest:[NSURLRequest requestWithURL:devURL]];
    } else {
        self.allowedDevOrigin = nil;
        NSURL *appURL = [NSURL URLWithString:@"hemo://app/index.html"];
        [webView loadRequest:[NSURLRequest requestWithURL:appURL]];
    }

    // Safety fallback reveal if navigation stalls (e.g. unreachable dev server).
    __weak HemoWebViewController *weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(300 * NSEC_PER_MSEC)),
                   dispatch_get_main_queue(), ^{
        HemoWebViewController *strongSelf = weakSelf;
        if (!strongSelf || strongSelf.generation != currentGen || !strongSelf.webView) return;
        if (strongSelf.webView.alphaValue < 1.0) {
            strongSelf.webView.alphaValue = 1.0;
        }
    });
}

- (void)failAllPendingReplies:(NSString *)reason {
    if (self.pendingReplies.count == 0) return;
    NSArray<HemoReplyBlock> *blocks = [self.pendingReplies.allValues copy];
    [self.pendingReplies removeAllObjects];
    for (HemoReplyBlock block in blocks) {
        atomic_fetch_add(&g_rpcs_aborted, 1);
        block(nil, reason);
    }
}

- (void)teardownWebViewOnly {
    HemoTrackedWebView *wv = self.webView;
    self.webView = nil;
    self.pageFinished = NO;
    self.allowedDevOrigin = nil;
    [self.earlyEvents removeAllObjects];

    [self failAllPendingReplies:@"window_closed"];

    if (!wv) return;

    @autoreleasepool {
        [wv stopLoading];
        if (self.loadBlankOnClose) {
            [wv loadHTMLString:@"" baseURL:nil];
        }
        WKUserContentController *ucc = wv.configuration.userContentController;
        [ucc removeScriptMessageHandlerForName:@"hemo" contentWorld:WKContentWorld.pageWorld];
        [ucc removeAllScriptMessageHandlers];
        [ucc removeAllUserScripts];
        wv.navigationDelegate = nil;
        wv.UIDelegate = nil;
        [wv removeFromSuperview];
        wv = nil;
    }
}

- (void)closeWindowAndTeardown {
    if (self.isClosing || (!self.window && !self.webView)) {
        atomic_store(&g_window_open, 0);
        return;
    }
    self.isClosing = YES;
    self.generation++;
    atomic_store(&g_window_open, 0);

    @autoreleasepool {
        [self teardownWebViewOnly];

        NSVisualEffectView *vev = self.visualEffectView;
        self.visualEffectView = nil;
        [vev removeFromSuperview];
        vev = nil;

        HemoTrackedWindow *win = self.window;
        self.window = nil;
        if (win) {
            win.delegate = nil;
            [win makeFirstResponder:nil];
            win.contentView = [[NSView alloc] initWithFrame:NSZeroRect];
            [win orderOut:nil];
            [win close];
            win = nil;
        }
    }
    self.isClosing = NO;
}

// ============================================================================
// NSWindowDelegate
// ============================================================================

- (BOOL)windowShouldClose:(NSWindow *)sender {
    (void)sender;
    return YES;
}

- (void)windowWillClose:(NSNotification *)notification {
    (void)notification;
    if (self.isClosing) return;
    self.isClosing = YES;
    self.generation++;
    atomic_store(&g_window_open, 0);

    @autoreleasepool {
        [self teardownWebViewOnly];

        NSVisualEffectView *vev = self.visualEffectView;
        self.visualEffectView = nil;
        [vev removeFromSuperview];
        vev = nil;

        HemoTrackedWindow *win = self.window;
        self.window = nil;
        if (win) {
            win.delegate = nil;
            [win makeFirstResponder:nil];
            win.contentView = [[NSView alloc] initWithFrame:NSZeroRect];
            // Let AppKit finish its own close/performClose unwind before releasing win.
            dispatch_async(dispatch_get_main_queue(), ^{
                (void)win;
            });
        }
    }
    self.isClosing = NO;
}

// ============================================================================
// WKNavigationDelegate & WKUIDelegate
// ============================================================================

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
                    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    (void)webView;
    NSURL *url = navigationAction.request.URL;
    if (!url) {
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    NSString *scheme = url.scheme.lowercaseString;
    if ([scheme isEqualToString:@"hemo"] && [url.host.lowercaseString isEqualToString:@"app"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if ([scheme isEqualToString:@"about"] && [url.absoluteString isEqualToString:@"about:blank"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if (self.allowedDevOrigin != nil) {
        NSString *origin = hemo_origin_of_url(url);
        if (origin != nil && [origin isEqualToString:self.allowedDevOrigin]) {
            decisionHandler(WKNavigationActionPolicyAllow);
            return;
        }
    }
    if (navigationAction.navigationType == WKNavigationTypeLinkActivated &&
        ([scheme isEqualToString:@"https"] || [scheme isEqualToString:@"http"])) {
        [[NSWorkspace sharedWorkspace] openURL:url];
    }
    decisionHandler(WKNavigationActionPolicyCancel);
}

- (void)webView:(WKWebView *)webView didCommitNavigation:(WKNavigation *)navigation {
    (void)navigation;
    if (webView != self.webView) return;
    self.lastOpenToCommitMs = hemo_now_ms() - self.openStartMs;
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    (void)navigation;
    if (webView != self.webView) return;
    self.lastOpenToFinishMs = hemo_now_ms() - self.openStartMs;
    self.pageFinished = YES;
    webView.alphaValue = 1.0;

    if (self.earlyEvents.count > 0) {
        NSArray<NSString *> *queued = [self.earlyEvents copy];
        [self.earlyEvents removeAllObjects];
        for (NSString *ev in queued) {
            [self emitEventString:ev];
        }
    }
}

- (void)webView:(WKWebView *)webView
    didFailProvisionalNavigation:(WKNavigation *)navigation
                       withError:(NSError *)error {
    (void)navigation;
    if (webView != self.webView) return;
    if (error.code != NSURLErrorCancelled) {
        fprintf(stderr, "[hemo-webview] provisional navigation failed: %s\n",
                error.localizedDescription.UTF8String);
    }
    webView.alphaValue = 1.0;
}

- (nullable WKWebView *)webView:(WKWebView *)webView
    createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
               forNavigationAction:(WKNavigationAction *)navigationAction
                    windowFeatures:(WKWindowFeatures *)windowFeatures {
    (void)webView;
    (void)configuration;
    (void)windowFeatures;
    NSURL *url = navigationAction.request.URL;
    NSString *scheme = url.scheme.lowercaseString;
    if ([scheme isEqualToString:@"https"] || [scheme isEqualToString:@"http"]) {
        [[NSWorkspace sharedWorkspace] openURL:url];
    }
    return nil;
}

// ============================================================================
// WKScriptMessageHandlerWithReply (JS -> C pthread queue -> worker -> reply)
// ============================================================================

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id _Nullable, NSString * _Nullable))replyHandler {
    (void)userContentController;
    if (!self.webView) {
        replyHandler(nil, @"window_closed");
        return;
    }

    NSData *payloadData = nil;
    id body = message.body;
    if ([body isKindOfClass:[NSString class]]) {
        payloadData = [(NSString *)body dataUsingEncoding:NSUTF8StringEncoding];
    } else if (body != nil && [NSJSONSerialization isValidJSONObject:body]) {
        NSError *err = nil;
        payloadData = [NSJSONSerialization dataWithJSONObject:body options:0 error:&err];
    } else if (body != nil) {
        NSError *err = nil;
        payloadData = [NSJSONSerialization dataWithJSONObject:@[body] options:0 error:&err];
        if (payloadData && payloadData.length >= 2) {
            payloadData = [payloadData subdataWithRange:NSMakeRange(1, payloadData.length - 2)];
        }
    }
    if (!payloadData) {
        payloadData = [@"null" dataUsingEncoding:NSUTF8StringEncoding];
    }

    uint64_t reqId = hemo_rpc_enqueue((const uint8_t *)payloadData.bytes, payloadData.length);
    if (reqId == 0) {
        replyHandler(nil, @"rpc_queue_full_or_shutdown");
        return;
    }

    self.pendingReplies[@(reqId)] = [replyHandler copy];
}

- (void)deliverReply:(uint64_t)reqId ok:(BOOL)ok payloadData:(nullable NSData *)data {
    NSNumber *key = @(reqId);
    HemoReplyBlock block = self.pendingReplies[key];
    if (!block) return; // Already aborted on window close.
    [self.pendingReplies removeObjectForKey:key];
    atomic_fetch_add(&g_rpcs_replied, 1);

    if (!ok) {
        NSString *errMsg = data.length > 0
            ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]
            : @"rpc_error";
        block(nil, errMsg ?: @"rpc_error");
        return;
    }

    if (!data || data.length == 0) {
        block([NSNull null], nil);
        return;
    }

    NSError *jsonErr = nil;
    id parsed = [NSJSONSerialization JSONObjectWithData:data
                                                options:NSJSONReadingFragmentsAllowed
                                                  error:&jsonErr];
    if (parsed != nil && jsonErr == nil) {
        block(parsed, nil);
    } else {
        NSString *str = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        block(str ?: @"", nil);
    }
}

- (void)emitEventString:(NSString *)rawPayload {
    if (!self.webView) return;
    if (!self.pageFinished) {
        if (self.earlyEvents.count < 512) {
            [self.earlyEvents addObject:rawPayload];
        }
        return;
    }
    NSString *literal = hemo_json_string_literal(rawPayload);
    NSString *js = [NSString stringWithFormat:
        @"(function(r){if(typeof window.__hemoEmit==='function'){try{window.__hemoEmit(JSON.parse(r));}catch(_){window.__hemoEmit(r);}}})(%@);",
        literal];
    atomic_fetch_add(&g_events_emitted, 1);
    [self.webView evaluateJavaScript:js completionHandler:^(id _Nullable result, NSError * _Nullable error) {
        (void)result;
        if (error != nil) {
            atomic_fetch_add(&g_events_js_errors, 1);
        }
    }];
}

- (void)evalRawJavaScript:(NSString *)script {
    if (!self.webView) return;
    [self.webView evaluateJavaScript:script completionHandler:^(id _Nullable result, NSError * _Nullable error) {
        (void)result;
        (void)error;
    }];
}

// ============================================================================
// Quit handling
// ============================================================================

- (void)quitApp:(nullable id)sender {
    (void)sender;
    atomic_store(&g_quit_requested, 1);
    [self closeWindowAndTeardown];
    hemo_rpc_signal_shutdown();
    [NSApp stop:nil];
    NSEvent *wake = [NSEvent otherEventWithType:NSEventTypeApplicationDefined
                                       location:NSZeroPoint
                                  modifierFlags:0
                                      timestamp:0
                                   windowNumber:0
                                        context:nil
                                        subtype:0
                                          data1:0
                                          data2:0];
    [NSApp postEvent:wake atStart:YES];
}

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    (void)sender;
    [self quitApp:nil];
    return NSTerminateCancel;
}

@end

// ============================================================================
// Public C ABI
// ============================================================================

static void hemo_on_main_sync(dispatch_block_t block) {
    if ([NSThread isMainThread]) {
        block();
    } else {
        dispatch_sync(dispatch_get_main_queue(), block);
    }
}

HemoWebViewConfig hemo_webview_default_config(void) {
    HemoWebViewConfig cfg = {
        .title = "Hemogoblin",
        .width = 1080.0,
        .height = 720.0,
        .min_width = 720.0,
        .min_height = 480.0,
        .bg_rgba = 0x141416FFu,
        .dark_appearance = true,
        .follow_system_appearance = false,
        .use_vibrancy = true,
        .use_draws_background_kvc = true,
        .load_blank_on_close = true,
        .inspectable = false,
        .activate_on_open = true,
    };
    return cfg;
}

int32_t hemo_webview_abi_version(void) {
    return HEMO_WEBVIEW_ABI_VERSION;
}

int32_t hemo_webview_init(void) {
    @autoreleasepool {
        hemo_on_main_sync(^{
            [NSApplication sharedApplication];
            [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
            if (!g_controller) {
                g_controller = [[HemoWebViewController alloc] init];
            }
            NSApp.delegate = g_controller;
            [g_controller installMainMenu];
            hemo_rpc_reset_queue();
            atomic_store(&g_quit_requested, 0);
        });
        return 0;
    }
}

int32_t hemo_webview_open_with_config(const HemoWebViewConfig *cfg) {
    HemoWebViewConfig copy = cfg ? *cfg : hemo_webview_default_config();
    char *titleCopy = copy.title ? strdup(copy.title) : NULL;
    copy.title = titleCopy;

    @autoreleasepool {
        hemo_on_main_sync(^{
            if (!g_controller) {
                [NSApplication sharedApplication];
                [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
                g_controller = [[HemoWebViewController alloc] init];
                NSApp.delegate = g_controller;
            }
            [g_controller openWithConfig:copy];
        });
    }
    free(titleCopy);
    return 0;
}

int32_t hemo_webview_open(void) {
    HemoWebViewConfig cfg = hemo_webview_default_config();
    return hemo_webview_open_with_config(&cfg);
}

int32_t hemo_webview_close(void) {
    @autoreleasepool {
        hemo_on_main_sync(^{
            [g_controller closeWindowAndTeardown];
        });
        return 0;
    }
}

int32_t hemo_webview_is_open(void) {
    return atomic_load(&g_window_open);
}

int32_t hemo_webview_quit_requested(void) {
    return atomic_load(&g_quit_requested);
}

void hemo_webview_run(void) {
    @autoreleasepool {
        if (!g_controller) {
            hemo_webview_init();
        }
        [NSApp run];
    }
}

void hemo_webview_stop(void) {
    atomic_store(&g_quit_requested, 1);
    hemo_rpc_signal_shutdown();
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            [g_controller quitApp:nil];
        }
    });
}

int32_t hemo_webview_reply_rpc(
    uint64_t req_id,
    int32_t ok,
    const uint8_t *payload,
    size_t payload_len
) {
    if (req_id == 0) return -1;
    @autoreleasepool {
        NSData *copy = (payload != NULL && payload_len > 0)
            ? [NSData dataWithBytes:payload length:payload_len]
            : nil;
        BOOL isOk = (ok != 0);
        dispatch_async(dispatch_get_main_queue(), ^{
            @autoreleasepool {
                [g_controller deliverReply:req_id ok:isOk payloadData:copy];
            }
        });
        return 0;
    }
}

int32_t hemo_webview_emit_event(const uint8_t *json, size_t len) {
    if (json == NULL || len == 0) return -1;
    if (!atomic_load(&g_window_open)) return -1;
    @autoreleasepool {
        NSString *str = [[NSString alloc] initWithBytes:json
                                                 length:len
                                               encoding:NSUTF8StringEncoding];
        if (!str) return -1;
        dispatch_async(dispatch_get_main_queue(), ^{
            @autoreleasepool {
                [g_controller emitEventString:str];
            }
        });
        return 0;
    }
}

int32_t hemo_webview_eval_js(const uint8_t *js, size_t len) {
    if (js == NULL || len == 0) return -1;
    if (!atomic_load(&g_window_open)) return -1;
    @autoreleasepool {
        NSString *str = [[NSString alloc] initWithBytes:js
                                                 length:len
                                               encoding:NSUTF8StringEncoding];
        if (!str) return -1;
        dispatch_async(dispatch_get_main_queue(), ^{
            @autoreleasepool {
                [g_controller evalRawJavaScript:str];
            }
        });
        return 0;
    }
}

void hemo_webview_get_diagnostics(HemoWebViewDiagnostics *out_diag) {
    if (!out_diag) return;
    memset(out_diag, 0, sizeof(*out_diag));
    out_diag->windows_created = atomic_load(&g_windows_created);
    out_diag->windows_deallocated = atomic_load(&g_windows_deallocated);
    out_diag->webviews_created = atomic_load(&g_webviews_created);
    out_diag->webviews_deallocated = atomic_load(&g_webviews_deallocated);
    out_diag->scheme_requests_served = atomic_load(&g_scheme_requests_served);
    out_diag->rpcs_received = atomic_load(&g_rpcs_received);
    out_diag->rpcs_replied = atomic_load(&g_rpcs_replied);
    out_diag->rpcs_aborted_on_close = atomic_load(&g_rpcs_aborted);
    out_diag->events_emitted = atomic_load(&g_events_emitted);
    out_diag->events_js_errors = atomic_load(&g_events_js_errors);

    hemo_on_main_sync(^{
        if (!g_controller) return;
        out_diag->draws_background_kvc_attempted = g_controller.drawsBgKvcAttempted;
        out_diag->draws_background_kvc_succeeded = g_controller.drawsBgKvcSucceeded;
        out_diag->draws_background_readback_false = g_controller.drawsBgReadbackFalse;
        out_diag->vibrancy_attached = g_controller.vibrancyAttached;
        out_diag->titlebar_transparent = g_controller.titlebarTransparent;
        out_diag->full_size_content_view = g_controller.fullSizeContentView;
        out_diag->last_open_to_commit_ms = g_controller.lastOpenToCommitMs;
        out_diag->last_open_to_finish_ms = g_controller.lastOpenToFinishMs;
    });
}

static bool hemo_menu_has_action(NSMenu *menu, SEL action) {
    if (!menu) return NO;
    for (NSMenuItem *item in menu.itemArray) {
        if (item.action == action) return YES;
        if (item.submenu && hemo_menu_has_action(item.submenu, action)) return YES;
    }
    return NO;
}

int32_t hemo_webview_verify_menus(uint32_t *out_menu_mask, uint32_t *out_target_mask) {
    __block uint32_t menuMask = 0;
    __block uint32_t targetMask = 0;
    hemo_on_main_sync(^{
        @autoreleasepool {
            NSMenu *mainMenu = NSApp.mainMenu;
            if (!mainMenu) return;

            struct {
                SEL sel;
                uint32_t bit;
                BOOL checkFirstResponder;
            } checks[] = {
                {@selector(undo:),         HEMO_MENU_UNDO,       YES},
                {@selector(redo:),         HEMO_MENU_REDO,       YES},
                {@selector(cut:),          HEMO_MENU_CUT,        YES},
                {@selector(copy:),         HEMO_MENU_COPY,       YES},
                {@selector(paste:),        HEMO_MENU_PASTE,      YES},
                {@selector(selectAll:),    HEMO_MENU_SELECT_ALL, YES},
                {@selector(performClose:), HEMO_MENU_CLOSE_WIN,  YES},
                {@selector(quitApp:),      HEMO_MENU_QUIT_APP,   NO},
            };

            for (size_t i = 0; i < sizeof(checks) / sizeof(checks[0]); i++) {
                if (hemo_menu_has_action(mainMenu, checks[i].sel)) {
                    menuMask |= checks[i].bit;
                }
                if (checks[i].checkFirstResponder) {
                    id target = [NSApp targetForAction:checks[i].sel to:nil from:nil];
                    if (target == nil && g_controller.window != nil) {
                        // When launched headlessly behind another active app, NSApp.keyWindow may be nil;
                        // check the window's own firstResponder chain too so we can distinguish app focus vs menu wiring.
                        NSResponder *r = g_controller.window.firstResponder ?: (NSResponder *)g_controller.window;
                        while (r != nil) {
                            if ([r respondsToSelector:checks[i].sel]) {
                                target = r;
                                break;
                            }
                            r = r.nextResponder;
                        }
                    }
                    if (target != nil) {
                        targetMask |= checks[i].bit;
                    }
                } else if (g_controller != nil && [g_controller respondsToSelector:checks[i].sel]) {
                    targetMask |= checks[i].bit;
                }
            }
        }
    });
    if (out_menu_mask) *out_menu_mask = menuMask;
    if (out_target_mask) *out_target_mask = targetMask;
    return 0;
}

static NSMenuItem *hemo_find_menu_item_for_key(NSMenu *menu, NSString *chars, NSEventModifierFlags flags) {
    if (!menu) return nil;
    NSEventModifierFlags mask = NSEventModifierFlagCommand | NSEventModifierFlagShift |
                                NSEventModifierFlagOption | NSEventModifierFlagControl;
    NSEventModifierFlags want = flags & mask;
    for (NSMenuItem *item in menu.itemArray) {
        if (item.submenu) {
            NSMenuItem *sub = hemo_find_menu_item_for_key(item.submenu, chars, flags);
            if (sub) return sub;
        }
        if (item.keyEquivalent.length > 0 &&
            [item.keyEquivalent.lowercaseString isEqualToString:chars.lowercaseString] &&
            (item.keyEquivalentModifierMask & mask) == want) {
            return item;
        }
    }
    return nil;
}

int32_t hemo_webview_send_key_equivalent(const char *chars, uint32_t modifiers) {
    if (!chars || chars[0] == '\0') return -1;
    __block int32_t result = -1;
    NSString *str = [NSString stringWithUTF8String:chars];
    if (!str) return -1;

    hemo_on_main_sync(^{
        @autoreleasepool {
            HemoTrackedWindow *win = g_controller.window;
            if (!win) {
                result = -1;
                return;
            }
            NSEventModifierFlags flags = 0;
            if (modifiers & HEMO_MOD_SHIFT)   flags |= NSEventModifierFlagShift;
            if (modifiers & HEMO_MOD_CONTROL) flags |= NSEventModifierFlagControl;
            if (modifiers & HEMO_MOD_OPTION)  flags |= NSEventModifierFlagOption;
            if (modifiers & HEMO_MOD_COMMAND) flags |= NSEventModifierFlagCommand;

            NSString *charsNoMods = str.lowercaseString;
            NSEvent *ev = [NSEvent keyEventWithType:NSEventTypeKeyDown
                                           location:NSZeroPoint
                                      modifierFlags:flags
                                          timestamp:NSProcessInfo.processInfo.systemUptime
                                       windowNumber:win.windowNumber
                                            context:nil
                                         characters:str
                        charactersIgnoringModifiers:charsNoMods
                                          isARepeat:NO
                                            keyCode:0];
            if (!ev) {
                result = -1;
                return;
            }
            if (NSApp.isActive && win.isKeyWindow) {
                if ([NSApp.mainMenu performKeyEquivalent:ev]) {
                    result = 1;
                    return;
                }
            } else {
                // In headless/background test runs, NSApp.keyWindow is nil, so mainMenu's
                // FirstResponder (nil target) dispatch would drop the action. Resolve the
                // matching menu item and dispatch its exact selector to win.firstResponder.
                NSMenuItem *mi = hemo_find_menu_item_for_key(NSApp.mainMenu, charsNoMods, flags);
                if (mi && mi.action != NULL) {
                    id target = mi.target;
                    if (!target) {
                        NSResponder *r = win.firstResponder ?: (NSResponder *)win;
                        while (r != nil) {
                            if ([r respondsToSelector:mi.action]) {
                                target = r;
                                break;
                            }
                            r = r.nextResponder;
                        }
                        if (!target && [NSApp respondsToSelector:mi.action]) {
                            target = NSApp;
                        }
                    }
                    if (target && [NSApp sendAction:mi.action to:target from:mi]) {
                        result = 1;
                        return;
                    }
                }
            }
            [win sendEvent:ev];
            result = 2;
        }
    });
    return result;
}
