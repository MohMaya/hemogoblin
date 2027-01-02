#import "macos_webview.h"

#import <AppKit/AppKit.h>
#import <ServiceManagement/ServiceManagement.h>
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

static double linetap_now_ms(void) {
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
static _Atomic int32_t g_login_launch = 0;
static _Atomic int32_t g_hide_dock_when_closed = 0;

// Appearance mode: 0 = system, 1 = dark, 2 = light.
static _Atomic int32_t g_appearance_mode = 1;

// ============================================================================
// Monochrome vector Linetap menu-bar template icon (docs/assets/logo.svg)
// ============================================================================

static NSImage *linetap_create_menubar_template_icon(BOOL alertDot) {
    NSImage *image = [NSImage imageWithSize:NSMakeSize(18.0, 18.0) flipped:YES drawingHandler:^BOOL(NSRect dstRect) {
        (void)dstRect;
        NSGraphicsContext *gc = [NSGraphicsContext currentContext];
        if (!gc) return NO;
        CGContextRef ctx = gc.CGContext;
        CGContextSaveGState(ctx);
        CGContextSetAllowsAntialiasing(ctx, true);
        CGContextSetShouldAntialias(ctx, true);

        CGFloat scale = 16.0 / 64.0;
        CGContextTranslateCTM(ctx, 1.0, 1.0);
        CGContextScaleCTM(ctx, scale, scale);

        [[NSColor blackColor] setStroke];
        [[NSColor blackColor] setFill];

        // Main vertical trunk ("the Line")
        CGContextSetLineWidth(ctx, 6.2);
        CGContextSetLineCap(ctx, kCGLineCapRound);
        CGContextBeginPath(ctx);
        CGContextMoveToPoint(ctx, 18.0, 11.0);
        CGContextAddLineToPoint(ctx, 18.0, 53.0);
        CGContextStrokePath(ctx);

        // Three right-side tapped branches from (18, 32)
        CGContextSetLineWidth(ctx, 4.6);
        CGContextSetLineJoin(ctx, kCGLineJoinRound);
        CGContextBeginPath(ctx);
        CGContextMoveToPoint(ctx, 18.0, 32.0);
        CGContextAddLineToPoint(ctx, 30.0, 32.0);
        CGContextAddQuadCurveToPoint(ctx, 35.0, 32.0, 35.0, 27.0);
        CGContextAddLineToPoint(ctx, 35.0, 20.0);
        CGContextAddQuadCurveToPoint(ctx, 35.0, 16.0, 39.0, 16.0);
        CGContextAddLineToPoint(ctx, 49.0, 16.0);
        CGContextMoveToPoint(ctx, 18.0, 32.0);
        CGContextAddLineToPoint(ctx, 49.0, 32.0);
        CGContextMoveToPoint(ctx, 18.0, 32.0);
        CGContextAddLineToPoint(ctx, 30.0, 32.0);
        CGContextAddQuadCurveToPoint(ctx, 35.0, 32.0, 35.0, 37.0);
        CGContextAddLineToPoint(ctx, 35.0, 44.0);
        CGContextAddQuadCurveToPoint(ctx, 35.0, 48.0, 39.0, 48.0);
        CGContextAddLineToPoint(ctx, 49.0, 48.0);
        CGContextStrokePath(ctx);

        // Central junction + branch terminal dots
        CGContextFillEllipseInRect(ctx, CGRectMake(18.0 - 6.8, 32.0 - 6.8, 13.6, 13.6));
        CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 4.8, 16.0 - 4.8, 9.6, 9.6));
        CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 4.8, 32.0 - 4.8, 9.6, 9.6));
        CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 4.8, 48.0 - 4.8, 9.6, 9.6));

        if (alertDot) {
            CGContextSetBlendMode(ctx, kCGBlendModeClear);
            CGContextFillEllipseInRect(ctx, CGRectMake(46.0, 44.0, 17.0, 17.0));
            CGContextSetBlendMode(ctx, kCGBlendModeNormal);
            CGContextFillEllipseInRect(ctx, CGRectMake(48.5, 46.5, 12.0, 12.0));
        }

        CGContextRestoreGState(ctx);
        return YES;
    }];
    image.template = YES;
    image.accessibilityDescription = alertDot ? @"Linetap needs attention" : @"Linetap";
    return image;
}

// ============================================================================
// Embedded + Bundle/Dev Disk Asset Store (WKURLSchemeHandler)
// ============================================================================

typedef struct LinetapAssetEntry {
    char *path; // normalized with leading '/'
    char *mime;
    uint8_t *body;
    size_t body_len;
    struct LinetapAssetEntry *next;
} LinetapAssetEntry;

static pthread_mutex_t g_asset_mutex = PTHREAD_MUTEX_INITIALIZER;
static LinetapAssetEntry *g_assets_head = NULL;
static char *g_dev_url_override = NULL;
static char *g_asset_root_override = NULL;

static char *linetap_normalize_asset_path(const uint8_t *path, size_t len) {
    if (path == NULL || len == 0) {
        return strdup("/index.html");
    }
    if (memchr(path, '\0', len) != NULL) {
        return NULL;
    }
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
    if (strchr(out, '\\') != NULL) {
        free(out);
        return NULL;
    }
    // Segment-wise traversal check: reject "." or ".." path segments without
    // false-positiving on legitimate filenames containing ".." (e.g. "foo..bar.js").
    const char *p = out;
    while (*p != '\0') {
        while (*p == '/') p++;
        if (*p == '\0') break;
        const char *seg_start = p;
        while (*p != '\0' && *p != '/') p++;
        size_t seg_len = (size_t)(p - seg_start);
        if ((seg_len == 1 && seg_start[0] == '.') ||
            (seg_len == 2 && seg_start[0] == '.' && seg_start[1] == '.')) {
            free(out);
            return NULL;
        }
    }
    return out;
}

static NSString *linetap_mime_for_path(NSString *path) {
    NSString *ext = path.pathExtension.lowercaseString;
    if ([ext isEqualToString:@"html"] || [ext isEqualToString:@"htm"]) return @"text/html; charset=utf-8";
    if ([ext isEqualToString:@"js"] || [ext isEqualToString:@"mjs"])   return @"application/javascript; charset=utf-8";
    if ([ext isEqualToString:@"css"])                                  return @"text/css; charset=utf-8";
    if ([ext isEqualToString:@"svg"])                                  return @"image/svg+xml";
    if ([ext isEqualToString:@"json"] || [ext isEqualToString:@"map"]) return @"application/json; charset=utf-8";
    if ([ext isEqualToString:@"png"])                                  return @"image/png";
    if ([ext isEqualToString:@"jpg"] || [ext isEqualToString:@"jpeg"]) return @"image/jpeg";
    if ([ext isEqualToString:@"webp"])                                 return @"image/webp";
    if ([ext isEqualToString:@"ico"])                                  return @"image/x-icon";
    if ([ext isEqualToString:@"woff2"])                                return @"font/woff2";
    if ([ext isEqualToString:@"woff"])                                 return @"font/woff";
    if ([ext isEqualToString:@"ttf"])                                  return @"font/ttf";
    if ([ext isEqualToString:@"txt"])                                  return @"text/plain; charset=utf-8";
    return @"application/octet-stream";
}

static NSString *linetap_resolve_asset_root(void) {
    NSString *overrideRoot = nil;
    pthread_mutex_lock(&g_asset_mutex);
    if (g_asset_root_override != NULL) {
        overrideRoot = [NSString stringWithUTF8String:g_asset_root_override];
    }
    pthread_mutex_unlock(&g_asset_mutex);

    NSFileManager *fm = [NSFileManager defaultManager];
    if (overrideRoot.length > 0) {
        BOOL isDir = NO;
        if ([fm fileExistsAtPath:overrideRoot isDirectory:&isDir] && isDir) {
            return overrideRoot.stringByStandardizingPath;
        }
    }

    // 1. Inside macOS .app bundle: Contents/Resources/web
    NSString *resPath = NSBundle.mainBundle.resourcePath;
    if (resPath.length > 0) {
        NSString *bundleWeb = [resPath stringByAppendingPathComponent:@"web"];
        if ([fm fileExistsAtPath:[bundleWeb stringByAppendingPathComponent:@"index.html"]]) {
            return bundleWeb.stringByStandardizingPath;
        }
    }

    // 2. Sibling ../Resources/web next to executable (e.g. direct Mach-O launch from Contents/MacOS)
    NSString *exePath = NSBundle.mainBundle.executablePath;
    if (exePath.length > 0) {
        NSString *siblingWeb = [[[exePath stringByDeletingLastPathComponent]
            stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"Resources/web"];
        if ([fm fileExistsAtPath:[siblingWeb stringByAppendingPathComponent:@"index.html"]]) {
            return siblingWeb.stringByStandardizingPath;
        }
    }

    // 3. Development checkout fallback: ./web/dist
    NSString *cwd = fm.currentDirectoryPath;
    if (cwd.length > 0) {
        NSString *devWeb = [cwd stringByAppendingPathComponent:@"web/dist"];
        if ([fm fileExistsAtPath:[devWeb stringByAppendingPathComponent:@"index.html"]]) {
            return devWeb.stringByStandardizingPath;
        }
    }
    return nil;
}

static bool linetap_is_valid_loopback_dev_url(NSString *urlStr) {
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

static NSString *linetap_resolve_dev_url(void) {
    NSString *candidate = nil;
    pthread_mutex_lock(&g_asset_mutex);
    if (g_dev_url_override != NULL) {
        candidate = [NSString stringWithUTF8String:g_dev_url_override];
    }
    pthread_mutex_unlock(&g_asset_mutex);
    if (candidate.length == 0) {
        const char *env = getenv("LINETAP_DEV_UI");
        if (env != NULL && env[0] != '\0') {
            candidate = [NSString stringWithUTF8String:env];
        }
    }
    if (candidate.length == 0) return nil;
    if (!linetap_is_valid_loopback_dev_url(candidate)) {
        fprintf(stderr, "[linetap-webview] ignoring non-loopback LINETAP_DEV_UI: %s\n",
                candidate.UTF8String);
        return nil;
    }
    return candidate;
}

int32_t linetap_webview_set_asset_root(const uint8_t *dir, size_t dir_len) {
    @autoreleasepool {
        if (dir == NULL || dir_len == 0) {
            pthread_mutex_lock(&g_asset_mutex);
            free(g_asset_root_override);
            g_asset_root_override = NULL;
            pthread_mutex_unlock(&g_asset_mutex);
            return 0;
        }
        NSString *s = [[NSString alloc] initWithBytes:dir length:dir_len encoding:NSUTF8StringEncoding];
        if (!s || s.length == 0) return -1;
        char *copy = strdup(s.UTF8String);
        if (!copy) return -1;
        pthread_mutex_lock(&g_asset_mutex);
        free(g_asset_root_override);
        g_asset_root_override = copy;
        pthread_mutex_unlock(&g_asset_mutex);
        return 0;
    }
}

int32_t linetap_webview_register_asset(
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
    char *norm = linetap_normalize_asset_path(path, path_len);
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
    LinetapAssetEntry *cur = g_assets_head;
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
    LinetapAssetEntry *entry = (LinetapAssetEntry *)calloc(1, sizeof(LinetapAssetEntry));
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

void linetap_webview_clear_assets(void) {
    pthread_mutex_lock(&g_asset_mutex);
    LinetapAssetEntry *cur = g_assets_head;
    g_assets_head = NULL;
    pthread_mutex_unlock(&g_asset_mutex);
    while (cur != NULL) {
        LinetapAssetEntry *next = cur->next;
        free(cur->path);
        free(cur->mime);
        free(cur->body);
        free(cur);
        cur = next;
    }
}

int32_t linetap_webview_set_dev_url(const uint8_t *url, size_t url_len) {
    @autoreleasepool {
        if (url == NULL || url_len == 0) {
            pthread_mutex_lock(&g_asset_mutex);
            free(g_dev_url_override);
            g_dev_url_override = NULL;
            pthread_mutex_unlock(&g_asset_mutex);
            return 0;
        }
        NSString *s = [[NSString alloc] initWithBytes:url length:url_len encoding:NSUTF8StringEncoding];
        if (!linetap_is_valid_loopback_dev_url(s)) {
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
// Thread-safe C RPC queue (WKScriptMessageHandlerWithReply & Popover -> worker)
// ============================================================================

#define LINETAP_RPC_QUEUE_MAX 4096

typedef struct LinetapRpcNode {
    uint64_t req_id;
    uint8_t *payload;
    size_t len;
    struct LinetapRpcNode *next;
} LinetapRpcNode;

static pthread_mutex_t g_rpc_mutex = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t g_rpc_cond = PTHREAD_COND_INITIALIZER;
static LinetapRpcNode *g_rpc_head = NULL;
static LinetapRpcNode *g_rpc_tail = NULL;
static size_t g_rpc_count = 0;
static bool g_rpc_shutdown = false;
static uint64_t g_next_req_id = 1;

static uint64_t linetap_rpc_enqueue(const uint8_t *bytes, size_t len) {
    uint8_t *copy = NULL;
    if (len > 0) {
        copy = (uint8_t *)malloc(len);
        if (!copy) return 0;
        memcpy(copy, bytes, len);
    }
    LinetapRpcNode *node = (LinetapRpcNode *)calloc(1, sizeof(LinetapRpcNode));
    if (!node) {
        free(copy);
        return 0;
    }

    pthread_mutex_lock(&g_rpc_mutex);
    if (g_rpc_shutdown || g_rpc_count >= LINETAP_RPC_QUEUE_MAX) {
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

static void linetap_rpc_enqueue_json_object(NSDictionary *obj) {
    NSError *err = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:obj options:0 error:&err];
    if (!data || err != nil) return;
    (void)linetap_rpc_enqueue((const uint8_t *)data.bytes, data.length);
}

static void linetap_rpc_signal_shutdown(void) {
    pthread_mutex_lock(&g_rpc_mutex);
    g_rpc_shutdown = true;
    pthread_cond_broadcast(&g_rpc_cond);
    pthread_mutex_unlock(&g_rpc_mutex);
}

static void linetap_rpc_reset_queue(void) {
    pthread_mutex_lock(&g_rpc_mutex);
    LinetapRpcNode *cur = g_rpc_head;
    g_rpc_head = NULL;
    g_rpc_tail = NULL;
    g_rpc_count = 0;
    g_rpc_shutdown = false;
    pthread_mutex_unlock(&g_rpc_mutex);
    while (cur != NULL) {
        LinetapRpcNode *next = cur->next;
        free(cur->payload);
        free(cur);
        cur = next;
    }
}

int32_t linetap_webview_recv_rpc(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    size_t *out_len,
    int32_t timeout_ms
) {
    if (!out_req_id || !out_len) return LINETAP_RPC_SHUTDOWN;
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
        return shut ? LINETAP_RPC_SHUTDOWN : LINETAP_RPC_TIMEOUT;
    }

    LinetapRpcNode *node = g_rpc_head;
    if (node->len > out_cap || (node->len > 0 && out_buf == NULL)) {
        *out_req_id = node->req_id;
        *out_len = node->len;
        pthread_mutex_unlock(&g_rpc_mutex);
        return LINETAP_RPC_BUF_TOO_SMALL;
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
    return LINETAP_RPC_OK;
}

int32_t linetap_webview_recv_rpc_u64(
    uint64_t *out_req_id,
    uint8_t *out_buf,
    size_t out_cap,
    uint64_t *out_len,
    int32_t timeout_ms
) {
    size_t sz = 0;
    int32_t rc = linetap_webview_recv_rpc(out_req_id, out_buf, out_cap, &sz, timeout_ms);
    if (out_len) *out_len = (uint64_t)sz;
    return rc;
}

// ============================================================================
// Tracked subclasses (verify 100% deterministic -dealloc, zero retain cycles)
// ============================================================================

@interface LinetapTrackedWindow : NSWindow
@property(nonatomic, strong, nullable) NSEvent *lastLeftMouseDownEvent;
@end

@implementation LinetapTrackedWindow
- (void)sendEvent:(NSEvent *)event {
    if (event.type == NSEventTypeLeftMouseDown) {
        self.lastLeftMouseDownEvent = event;
    } else if (event.type == NSEventTypeLeftMouseUp) {
        self.lastLeftMouseDownEvent = nil;
    }
    [super sendEvent:event];
}

- (void)dealloc {
    atomic_fetch_add(&g_windows_deallocated, 1);
}
@end

@interface LinetapTrackedWebView : WKWebView
@end

@implementation LinetapTrackedWebView
- (void)dealloc {
    atomic_fetch_add(&g_webviews_deallocated, 1);
}
@end

// Weak proxy breaks WKUserContentController's strong retain on its script handler.
@interface LinetapWeakScriptMessageHandler : NSObject <WKScriptMessageHandlerWithReply>
@property(nonatomic, weak) id<WKScriptMessageHandlerWithReply> target;
@end

@implementation LinetapWeakScriptMessageHandler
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
// WKURLSchemeHandler serving linetap://app/<path> from memory OR bundle/dev disk
// ============================================================================

@interface LinetapSchemeHandler : NSObject <WKURLSchemeHandler>
@end

@implementation LinetapSchemeHandler

- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)urlSchemeTask {
    (void)webView;
    NSURL *url = urlSchemeTask.request.URL;
    NSString *host = url.host.lowercaseString;
    if (![host isEqualToString:@"app"]) {
        NSError *err = [NSError errorWithDomain:NSURLErrorDomain
                                           code:NSURLErrorUnsupportedURL
                                       userInfo:@{NSLocalizedDescriptionKey: @"Unsupported linetap:// host"}];
        [urlSchemeTask didFailWithError:err];
        return;
    }

    NSString *rawPath = url.path.length > 0 ? url.path : @"/index.html";
    const char *utf8Path = rawPath.UTF8String;
    char *norm = linetap_normalize_asset_path((const uint8_t *)utf8Path, strlen(utf8Path));
    if (!norm) {
        NSError *err = [NSError errorWithDomain:NSURLErrorDomain
                                           code:NSURLErrorNoPermissionsToReadFile
                                       userInfo:@{NSLocalizedDescriptionKey: @"Invalid asset path"}];
        [urlSchemeTask didFailWithError:err];
        return;
    }

    NSData *bodyData = nil;
    NSString *mimeStr = nil;

    // 1. Check in-memory registered assets first.
    pthread_mutex_lock(&g_asset_mutex);
    LinetapAssetEntry *cur = g_assets_head;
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

    NSString *normStr = [NSString stringWithUTF8String:norm];
    free(norm);

    // 2. Fall back to Contents/Resources/web/ or ./web/dist/ with strict symlink-resolved root containment.
    if (!bodyData && normStr.length > 0) {
        NSString *root = linetap_resolve_asset_root();
        if (root.length > 0) {
            NSString *resolvedRoot = root.stringByResolvingSymlinksInPath;
            NSString *rootPrefix = [resolvedRoot hasSuffix:@"/"]
                ? resolvedRoot
                : [resolvedRoot stringByAppendingString:@"/"];
            NSString *rel = [normStr hasPrefix:@"/"] ? [normStr substringFromIndex:1] : normStr;
            if (rel.length == 0) rel = @"index.html";
            NSString *rawCand = [resolvedRoot stringByAppendingPathComponent:rel];
            NSString *cand = rawCand.stringByResolvingSymlinksInPath;
            NSFileManager *fm = [NSFileManager defaultManager];
            BOOL isDir = NO;
            if (([cand isEqualToString:resolvedRoot] || [cand hasPrefix:rootPrefix]) &&
                [fm fileExistsAtPath:cand isDirectory:&isDir] && !isDir) {
                bodyData = [NSData dataWithContentsOfFile:cand];
                mimeStr = linetap_mime_for_path(cand);
            } else if (rel.pathExtension.length == 0 &&
                       [fm attributesOfItemAtPath:rawCand error:nil] == nil) {
                // SPA fallback for extensionless client-side routes (never for escaping symlinks).
                NSString *idx = [[resolvedRoot stringByAppendingPathComponent:@"index.html"]
                    stringByResolvingSymlinksInPath];
                if ([idx hasPrefix:rootPrefix] && [fm fileExistsAtPath:idx isDirectory:&isDir] && !isDir) {
                    bodyData = [NSData dataWithContentsOfFile:idx];
                    mimeStr = @"text/html; charset=utf-8";
                }
            }
        }
    }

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
// Forward declarations for Main Controller + Native Menu-Bar NSPopover
// ============================================================================

@class LinetapWebViewController;
@class LinetapStatusPopoverController;

static LinetapWebViewController *g_controller = nil;

static BOOL linetap_is_installed_in_applications(void) {
    NSBundle *bundle = NSBundle.mainBundle;
    if (![bundle.bundleIdentifier isEqualToString:@"io.linetap.app"]) return NO;
    NSString *parent = bundle.bundlePath.stringByResolvingSymlinksInPath.stringByDeletingLastPathComponent;
    NSString *userApps = [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"];
    return [parent isEqualToString:@"/Applications"] ||
           [parent hasPrefix:@"/Applications/"] ||
           [parent isEqualToString:userApps] ||
           [parent hasPrefix:[userApps stringByAppendingString:@"/"]];
}

// ============================================================================
// Fast Native Menu-Bar NSPopover (~15 MiB while WKWebView is closed)
// ============================================================================

@interface LinetapPopoverContentController : NSViewController
@property(nonatomic, weak) LinetapStatusPopoverController *owner;
@property(nonatomic, strong) NSDictionary *stateDict;
@property(nonatomic, strong) NSStackView *rootStack;
@property(nonatomic, strong) NSView *statusDot;
@property(nonatomic, strong) NSTextField *statusLabel;
@property(nonatomic, strong) NSPopUpButton *profilePopup;
@property(nonatomic, strong) NSStackView *attentionStack;
@property(nonatomic, strong) NSStackView *serversStack;
@property(nonatomic, strong) NSTextField *errorSummaryLabel;
@property(nonatomic, strong) NSButton *urlCopyButton;
@property(nonatomic, strong) NSSwitch *loginSwitch;
@property(nonatomic, strong) NSTextField *loginLabel;
@property(nonatomic, copy) NSString *mcpUrl;
@property(nonatomic, strong) NSMutableArray<NSString *> *profileNames;
@property(nonatomic, strong) NSMutableArray<NSString *> *serverIds;
@property(nonatomic, strong) NSMutableArray<NSDictionary *> *attentionItems;
- (void)applyState:(NSDictionary *)dict;
@end

@interface LinetapStatusPopoverController : NSObject <NSPopoverDelegate>
@property(nonatomic, strong) NSStatusItem *statusItem;
@property(nonatomic, strong) NSImage *normalIcon;
@property(nonatomic, strong) NSImage *alertIcon;
@property(nonatomic, strong) NSPopover *popover;
@property(nonatomic, strong) LinetapPopoverContentController *contentVC;
@property(nonatomic, strong) NSDictionary *latestState;
- (void)install;
- (void)updateFromJsonString:(NSString *)jsonStr;
- (void)closePopover;
@end

@implementation LinetapPopoverContentController

- (void)loadView {
    NSVisualEffectView *bg = [[NSVisualEffectView alloc] initWithFrame:NSMakeRect(0, 0, 320, 360)];
    bg.material = NSVisualEffectMaterialPopover;
    bg.blendingMode = NSVisualEffectBlendingModeBehindWindow;
    bg.state = NSVisualEffectStateActive;
    self.view = bg;

    self.profileNames = [NSMutableArray new];
    self.serverIds = [NSMutableArray new];
    self.attentionItems = [NSMutableArray new];

    NSStackView *stack = [NSStackView stackViewWithViews:@[]];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeLeading;
    stack.spacing = 10.0;
    stack.edgeInsets = NSEdgeInsetsMake(12.0, 14.0, 12.0, 14.0);
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [bg addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:bg.topAnchor],
        [stack.bottomAnchor constraintEqualToAnchor:bg.bottomAnchor],
        [stack.leadingAnchor constraintEqualToAnchor:bg.leadingAnchor],
        [stack.trailingAnchor constraintEqualToAnchor:bg.trailingAnchor],
        [stack.widthAnchor constraintEqualToConstant:320.0],
    ]];
    self.rootStack = stack;

    // 1. Header row: status dot + title + profile popup
    NSStackView *header = [NSStackView stackViewWithViews:@[]];
    header.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    header.alignment = NSLayoutAttributeCenterY;
    header.spacing = 8.0;
    header.translatesAutoresizingMaskIntoConstraints = NO;

    NSView *dot = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 8, 8)];
    dot.wantsLayer = YES;
    dot.layer.cornerRadius = 4.0;
    dot.layer.backgroundColor = [NSColor systemGreenColor].CGColor;
    dot.translatesAutoresizingMaskIntoConstraints = NO;
    [NSLayoutConstraint activateConstraints:@[
        [dot.widthAnchor constraintEqualToConstant:8.0],
        [dot.heightAnchor constraintEqualToConstant:8.0],
    ]];
    self.statusDot = dot;

    NSTextField *lbl = [NSTextField labelWithString:@"Starting gateway…"];
    lbl.font = [NSFont systemFontOfSize:12.5 weight:NSFontWeightMedium];
    lbl.lineBreakMode = NSLineBreakByTruncatingTail;
    [lbl setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    self.statusLabel = lbl;

    NSPopUpButton *popup = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
    popup.controlSize = NSControlSizeSmall;
    popup.font = [NSFont systemFontOfSize:11.5 weight:NSFontWeightRegular];
    popup.target = self;
    popup.action = @selector(onProfileChanged:);
    [popup addItemWithTitle:@"Default"];
    self.profilePopup = popup;

    [header addArrangedSubview:dot];
    [header addArrangedSubview:lbl];
    [header addArrangedSubview:popup];
    [stack addArrangedSubview:header];
    [header.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 2. Needs Attention section (hidden when empty)
    NSStackView *attStack = [NSStackView stackViewWithViews:@[]];
    attStack.orientation = NSUserInterfaceLayoutOrientationVertical;
    attStack.alignment = NSLayoutAttributeLeading;
    attStack.spacing = 6.0;
    attStack.hidden = YES;
    self.attentionStack = attStack;
    [stack addArrangedSubview:attStack];
    [attStack.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 3. Divider
    NSBox *sep1 = [[NSBox alloc] initWithFrame:NSZeroRect];
    sep1.boxType = NSBoxSeparator;
    [stack addArrangedSubview:sep1];
    [sep1.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 4. Quick server / account switches
    NSStackView *srvStack = [NSStackView stackViewWithViews:@[]];
    srvStack.orientation = NSUserInterfaceLayoutOrientationVertical;
    srvStack.alignment = NSLayoutAttributeLeading;
    srvStack.spacing = 6.0;
    self.serversStack = srvStack;
    [stack addArrangedSubview:srvStack];
    [srvStack.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 5. Recent error summary (hidden when nil)
    NSTextField *errLbl = [NSTextField wrappingLabelWithString:@""];
    errLbl.font = [NSFont systemFontOfSize:11.0];
    errLbl.textColor = [NSColor systemRedColor];
    errLbl.maximumNumberOfLines = 2;
    errLbl.hidden = YES;
    self.errorSummaryLabel = errLbl;
    [stack addArrangedSubview:errLbl];
    [errLbl.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 6. Divider
    NSBox *sep2 = [[NSBox alloc] initWithFrame:NSZeroRect];
    sep2.boxType = NSBoxSeparator;
    [stack addArrangedSubview:sep2];
    [sep2.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 7. Quick action row: Copy MCP URL + Open Linetap
    NSStackView *actionsRow = [NSStackView stackViewWithViews:@[]];
    actionsRow.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    actionsRow.distribution = NSStackViewDistributionFillEqually;
    actionsRow.spacing = 8.0;

    NSButton *copyBtn = [NSButton buttonWithTitle:@"Copy MCP URL" target:self action:@selector(onCopyUrl:)];
    copyBtn.bezelStyle = NSBezelStyleRounded;
    copyBtn.controlSize = NSControlSizeRegular;
    self.urlCopyButton = copyBtn;

    NSButton *openBtn = [NSButton buttonWithTitle:@"Open Linetap" target:self action:@selector(onOpenWindow:)];
    openBtn.bezelStyle = NSBezelStyleRounded;
    openBtn.keyEquivalent = @"\r";
    openBtn.controlSize = NSControlSizeRegular;

    [actionsRow addArrangedSubview:copyBtn];
    [actionsRow addArrangedSubview:openBtn];
    [stack addArrangedSubview:actionsRow];
    [actionsRow.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    // 8. Footer row: Open at Login switch + Quit
    NSStackView *footer = [NSStackView stackViewWithViews:@[]];
    footer.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    footer.alignment = NSLayoutAttributeCenterY;
    footer.spacing = 8.0;

    NSSwitch *loginSw = [[NSSwitch alloc] initWithFrame:NSZeroRect];
    loginSw.controlSize = NSControlSizeMini;
    loginSw.target = self;
    loginSw.action = @selector(onToggleLogin:);
    self.loginSwitch = loginSw;

    NSTextField *loginLbl = [NSTextField labelWithString:@"Open at Login"];
    loginLbl.font = [NSFont systemFontOfSize:12.0];
    [loginLbl setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    self.loginLabel = loginLbl;

    NSButton *quitBtn = [NSButton buttonWithTitle:@"Quit ⌘Q" target:self action:@selector(onQuit:)];
    quitBtn.bezelStyle = NSBezelStyleInline;
    quitBtn.bordered = NO;
    quitBtn.font = [NSFont systemFontOfSize:12.0 weight:NSFontWeightMedium];
    quitBtn.contentTintColor = [NSColor secondaryLabelColor];

    [footer addArrangedSubview:loginSw];
    [footer addArrangedSubview:loginLbl];
    [footer addArrangedSubview:quitBtn];
    [stack addArrangedSubview:footer];
    [footer.widthAnchor constraintEqualToAnchor:stack.widthAnchor constant:-28.0].active = YES;

    if (self.stateDict) {
        [self applyState:self.stateDict];
    }
}

- (void)applyState:(NSDictionary *)dict {
    self.stateDict = dict;
    if (!self.isViewLoaded) return;

    BOOL listening = [dict[@"listening"] boolValue];
    NSInteger activeTools = [dict[@"active_tools"] integerValue];
    NSInteger attentionCount = [dict[@"needs_attention_count"] integerValue];
    NSString *url = [dict[@"mcp_url"] isKindOfClass:[NSString class]] ? dict[@"mcp_url"] : @"";
    self.mcpUrl = url;
    self.urlCopyButton.enabled = (url.length > 0);

    if (!listening) {
        self.statusDot.layer.backgroundColor = [NSColor systemRedColor].CGColor;
        self.statusLabel.stringValue = @"Gateway offline";
    } else if (attentionCount > 0) {
        self.statusDot.layer.backgroundColor = [NSColor systemOrangeColor].CGColor;
        self.statusLabel.stringValue = [NSString stringWithFormat:@"Online · %ld %@ · %ld alert%@",
            (long)activeTools, activeTools == 1 ? @"tool" : @"tools",
            (long)attentionCount, attentionCount == 1 ? @"" : @"s"];
    } else {
        self.statusDot.layer.backgroundColor = [NSColor systemGreenColor].CGColor;
        self.statusLabel.stringValue = [NSString stringWithFormat:@"Online · %ld %@",
            (long)activeTools, activeTools == 1 ? @"tool" : @"tools"];
    }

    // Profiles popup
    [self.profilePopup removeAllItems];
    [self.profileNames removeAllObjects];
    NSArray *profiles = [dict[@"profiles"] isKindOfClass:[NSArray class]] ? dict[@"profiles"] : @[];
    NSString *activeProf = [dict[@"default_profile"] isKindOfClass:[NSString class]] ? dict[@"default_profile"] : @"default";
    NSInteger selectedIdx = 0;
    if (profiles.count == 0) {
        [self.profilePopup addItemWithTitle:@"Default"];
        [self.profileNames addObject:@"default"];
    } else {
        for (NSUInteger i = 0; i < profiles.count; i++) {
            NSDictionary *p = profiles[i];
            if (![p isKindOfClass:[NSDictionary class]]) continue;
            NSString *pname = [p[@"name"] isKindOfClass:[NSString class]] ? p[@"name"] : @"default";
            NSString *disp = [p[@"display_name"] isKindOfClass:[NSString class]] && [p[@"display_name"] length] > 0
                ? p[@"display_name"] : pname;
            [self.profilePopup addItemWithTitle:disp];
            [self.profileNames addObject:pname];
            if ([pname isEqualToString:activeProf]) {
                selectedIdx = (NSInteger)(self.profileNames.count - 1);
            }
        }
    }
    if (selectedIdx >= 0 && selectedIdx < (NSInteger)self.profilePopup.numberOfItems) {
        [self.profilePopup selectItemAtIndex:selectedIdx];
    }

    // Needs Attention banners (up to 3)
    for (NSView *v in [self.attentionStack.arrangedSubviews copy]) {
        [self.attentionStack removeArrangedSubview:v];
        [v removeFromSuperview];
    }
    [self.attentionItems removeAllObjects];
    NSArray *att = [dict[@"attention"] isKindOfClass:[NSArray class]] ? dict[@"attention"] : @[];
    NSUInteger shownAtt = 0;
    for (NSDictionary *item in att) {
        if (![item isKindOfClass:[NSDictionary class]] || shownAtt >= 3) break;
        [self.attentionItems addObject:item];
        NSString *title = [item[@"title"] isKindOfClass:[NSString class]] ? item[@"title"] : @"Action needed";
        NSString *action = [item[@"action"] isKindOfClass:[NSString class]] ? item[@"action"] : @"restart";
        NSString *btnTitle = [action isEqualToString:@"sign_in"] ? @"Sign in"
            : [action isEqualToString:@"fix_path"] ? @"Fix"
            : [action isEqualToString:@"review_schema"] ? @"Review"
            : @"Restart";

        NSStackView *row = [NSStackView stackViewWithViews:@[]];
        row.orientation = NSUserInterfaceLayoutOrientationHorizontal;
        row.alignment = NSLayoutAttributeCenterY;
        row.spacing = 6.0;

        NSTextField *tLbl = [NSTextField labelWithString:title];
        tLbl.font = [NSFont systemFontOfSize:11.5 weight:NSFontWeightMedium];
        tLbl.textColor = [NSColor systemOrangeColor];
        tLbl.lineBreakMode = NSLineBreakByTruncatingTail;
        [tLbl setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];

        NSButton *actBtn = [NSButton buttonWithTitle:btnTitle target:self action:@selector(onAttentionAction:)];
        actBtn.bezelStyle = NSBezelStyleRounded;
        actBtn.controlSize = NSControlSizeSmall;
        actBtn.tag = (NSInteger)shownAtt;

        [row addArrangedSubview:tLbl];
        [row addArrangedSubview:actBtn];
        [self.attentionStack addArrangedSubview:row];
        [row.widthAnchor constraintEqualToAnchor:self.attentionStack.widthAnchor].active = YES;
        shownAtt++;
    }
    self.attentionStack.hidden = (shownAtt == 0);

    // Quick server switches (up to 8)
    for (NSView *v in [self.serversStack.arrangedSubviews copy]) {
        [self.serversStack removeArrangedSubview:v];
        [v removeFromSuperview];
    }
    [self.serverIds removeAllObjects];
    NSArray *servers = [dict[@"servers"] isKindOfClass:[NSArray class]] ? dict[@"servers"] : @[];
    if (servers.count == 0) {
        NSTextField *empty = [NSTextField labelWithString:@"No connections configured yet."];
        empty.font = [NSFont systemFontOfSize:11.5];
        empty.textColor = [NSColor secondaryLabelColor];
        [self.serversStack addArrangedSubview:empty];
    } else {
        NSUInteger maxRows = servers.count > 8 ? 8 : servers.count;
        for (NSUInteger i = 0; i < maxRows; i++) {
            NSDictionary *srv = servers[i];
            if (![srv isKindOfClass:[NSDictionary class]]) continue;
            NSString *sid = [srv[@"id"] isKindOfClass:[NSString class]] ? srv[@"id"] : @"";
            NSString *sname = [srv[@"name"] isKindOfClass:[NSString class]] ? srv[@"name"] : sid;
            NSString *acct = [srv[@"account"] isKindOfClass:[NSString class]] ? srv[@"account"] : nil;
            NSString *st = [srv[@"status"] isKindOfClass:[NSString class]] ? srv[@"status"] : @"stopped";
            BOOL enabled = [srv[@"enabled"] boolValue];
            [self.serverIds addObject:sid];

            NSStackView *row = [NSStackView stackViewWithViews:@[]];
            row.orientation = NSUserInterfaceLayoutOrientationHorizontal;
            row.alignment = NSLayoutAttributeCenterY;
            row.spacing = 8.0;

            NSView *sdot = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 7, 7)];
            sdot.wantsLayer = YES;
            sdot.layer.cornerRadius = 3.5;
            sdot.translatesAutoresizingMaskIntoConstraints = NO;
            [NSLayoutConstraint activateConstraints:@[
                [sdot.widthAnchor constraintEqualToConstant:7.0],
                [sdot.heightAnchor constraintEqualToConstant:7.0],
            ]];
            if ([st isEqualToString:@"connected"]) {
                sdot.layer.backgroundColor = [NSColor systemGreenColor].CGColor;
            } else if ([st isEqualToString:@"error"] || [st isEqualToString:@"needs_auth"]) {
                sdot.layer.backgroundColor = [NSColor systemOrangeColor].CGColor;
            } else if ([st isEqualToString:@"starting"] || [st isEqualToString:@"authorizing"]) {
                sdot.layer.backgroundColor = [NSColor systemBlueColor].CGColor;
            } else {
                sdot.layer.backgroundColor = [NSColor tertiaryLabelColor].CGColor;
            }

            NSString *display = (acct.length > 0)
                ? [NSString stringWithFormat:@"%@ · %@", sname, acct]
                : sname;
            NSTextField *nameLbl = [NSTextField labelWithString:display];
            nameLbl.font = [NSFont systemFontOfSize:12.0];
            nameLbl.lineBreakMode = NSLineBreakByTruncatingTail;
            [nameLbl setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];

            NSSwitch *sw = [[NSSwitch alloc] initWithFrame:NSZeroRect];
            sw.controlSize = NSControlSizeMini;
            sw.state = enabled ? NSControlStateValueOn : NSControlStateValueOff;
            sw.tag = (NSInteger)(self.serverIds.count - 1);
            sw.target = self;
            sw.action = @selector(onToggleServer:);

            [row addArrangedSubview:sdot];
            [row addArrangedSubview:nameLbl];
            [row addArrangedSubview:sw];
            [self.serversStack addArrangedSubview:row];
            [row.widthAnchor constraintEqualToAnchor:self.serversStack.widthAnchor].active = YES;
        }
    }

    // Recent error summary
    NSString *recentErr = [dict[@"recent_error"] isKindOfClass:[NSString class]] ? dict[@"recent_error"] : nil;
    if (recentErr.length > 0) {
        self.errorSummaryLabel.stringValue = recentErr;
        self.errorSummaryLabel.hidden = NO;
    } else {
        self.errorSummaryLabel.hidden = YES;
    }

    // Open at Login status synced with SMAppService
    int32_t loginSt = linetap_macos_open_at_login_status();
    if (loginSt < 0) {
        self.loginSwitch.enabled = NO;
        self.loginSwitch.state = NSControlStateValueOff;
        self.loginLabel.stringValue = @"Move to Applications for Login";
        self.loginLabel.textColor = [NSColor secondaryLabelColor];
    } else {
        self.loginSwitch.enabled = YES;
        self.loginSwitch.state = (loginSt == 1) ? NSControlStateValueOn : NSControlStateValueOff;
        self.loginLabel.stringValue = (loginSt == 2) ? @"Allow Open at Login…" : @"Open at Login";
        self.loginLabel.textColor = [NSColor labelColor];
    }
}

- (void)onProfileChanged:(NSPopUpButton *)sender {
    NSInteger idx = sender.indexOfSelectedItem;
    if (idx < 0 || idx >= (NSInteger)self.profileNames.count) return;
    NSString *pname = self.profileNames[(NSUInteger)idx];
    linetap_rpc_enqueue_json_object(@{
        @"method": @"update_settings",
        @"params": @{@"default_profile": pname},
    });
}

- (void)onToggleServer:(NSSwitch *)sender {
    NSInteger idx = sender.tag;
    if (idx < 0 || idx >= (NSInteger)self.serverIds.count) return;
    NSString *sid = self.serverIds[(NSUInteger)idx];
    BOOL enabled = (sender.state == NSControlStateValueOn);
    linetap_rpc_enqueue_json_object(@{
        @"method": @"toggle_server",
        @"params": @{@"id": sid, @"enabled": @(enabled)},
    });
}

- (void)onAttentionAction:(NSButton *)sender {
    NSInteger idx = sender.tag;
    if (idx < 0 || idx >= (NSInteger)self.attentionItems.count) return;
    NSDictionary *item = self.attentionItems[(NSUInteger)idx];
    NSString *action = [item[@"action"] isKindOfClass:[NSString class]] ? item[@"action"] : @"";
    NSString *sid = [item[@"server_id"] isKindOfClass:[NSString class]] ? item[@"server_id"] : @"";
    [self.owner closePopover];
    if ([action isEqualToString:@"sign_in"] && sid.length > 0) {
        linetap_rpc_enqueue_json_object(@{
            @"method": @"start_oauth",
            @"params": @{@"server_id": sid, @"open_browser": @YES},
        });
    } else if ([action isEqualToString:@"restart"] && sid.length > 0) {
        linetap_rpc_enqueue_json_object(@{
            @"method": @"restart_server",
            @"params": @{@"id": sid},
        });
    } else {
        linetap_webview_open();
        NSString *tab = [action isEqualToString:@"review_schema"] ? @"tools" : @"connections";
        NSString *navJson = [NSString stringWithFormat:@"{\"event\":\"navigate\",\"payload\":{\"tab\":\"%@\",\"action\":null}}", tab];
        NSData *d = [navJson dataUsingEncoding:NSUTF8StringEncoding];
        if (d) linetap_webview_emit_event((const uint8_t *)d.bytes, d.length);
    }
}

- (void)onCopyUrl:(id)sender {
    (void)sender;
    if (self.mcpUrl.length == 0) return;
    NSPasteboard *pb = NSPasteboard.generalPasteboard;
    [pb clearContents];
    [pb setString:self.mcpUrl forType:NSPasteboardTypeString];
    self.urlCopyButton.title = @"Copied ✓";
    __weak LinetapPopoverContentController *weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1500 * NSEC_PER_MSEC)),
                   dispatch_get_main_queue(), ^{
        if (weakSelf) weakSelf.urlCopyButton.title = @"Copy MCP URL";
    });
}

- (void)onOpenWindow:(id)sender {
    (void)sender;
    [self.owner closePopover];
    linetap_webview_open();
}

- (void)onToggleLogin:(NSSwitch *)sender {
    BOOL enable = (sender.state == NSControlStateValueOn);
    int32_t rc = linetap_macos_set_open_at_login(enable ? 1 : 0);
    if (self.stateDict) [self applyState:self.stateDict];
    if (rc < 0) {
        int32_t cur = linetap_macos_open_at_login_status();
        sender.state = (cur == 1 || cur == 2) ? NSControlStateValueOn : NSControlStateValueOff;
        return;
    }
    // Notify WebView Settings to stay in sync.
    linetap_rpc_enqueue_json_object(@{
        @"method": @"update_settings",
        @"params": @{@"open_at_login": @(enable)},
    });
}

- (void)onQuit:(id)sender {
    (void)sender;
    [self.owner closePopover];
    linetap_webview_stop();
}

@end

@implementation LinetapStatusPopoverController

- (void)install {
    if (self.statusItem) return;
    self.statusItem = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    self.normalIcon = linetap_create_menubar_template_icon(NO);
    self.alertIcon = linetap_create_menubar_template_icon(YES) ?: self.normalIcon;
    self.statusItem.button.image = self.normalIcon;
    [self.statusItem.button setAccessibilityLabel:@"Linetap"];
    self.statusItem.button.target = self;
    self.statusItem.button.action = @selector(togglePopover:);
    [self.statusItem.button sendActionOn:NSEventMaskLeftMouseUp | NSEventMaskRightMouseUp];

    self.contentVC = [[LinetapPopoverContentController alloc] init];
    self.contentVC.owner = self;

    self.popover = [[NSPopover alloc] init];
    self.popover.behavior = NSPopoverBehaviorTransient;
    self.popover.animates = YES;
    self.popover.contentViewController = self.contentVC;
    self.popover.delegate = self;
}

- (void)togglePopover:(id)sender {
    (void)sender;
    if (self.popover.isShown) {
        [self.popover performClose:nil];
        return;
    }
    NSStatusBarButton *btn = self.statusItem.button;
    if (!btn) return;
    if (self.latestState) {
        [self.contentVC applyState:self.latestState];
    }
    [self.popover showRelativeToRect:btn.bounds ofView:btn preferredEdge:NSRectEdgeMinY];
    [self.popover.contentViewController.view.window makeKeyWindow];
}

- (void)closePopover {
    if (self.popover.isShown) {
        [self.popover performClose:nil];
    }
}

- (void)updateFromJsonString:(NSString *)jsonStr {
    NSData *data = [jsonStr dataUsingEncoding:NSUTF8StringEncoding];
    if (!data) return;
    NSError *err = nil;
    id parsed = [NSJSONSerialization JSONObjectWithData:data options:0 error:&err];
    if (![parsed isKindOfClass:[NSDictionary class]] || err != nil) return;
    NSDictionary *dict = (NSDictionary *)parsed;
    self.latestState = dict;

    BOOL listening = [dict[@"listening"] boolValue];
    NSInteger attention = [dict[@"needs_attention_count"] integerValue];
    NSInteger activeTools = [dict[@"active_tools"] integerValue];
    self.statusItem.button.image = (!listening || attention > 0) ? self.alertIcon : self.normalIcon;
    NSString *tip = !listening
        ? @"Linetap · Offline"
        : (attention > 0
            ? [NSString stringWithFormat:@"Linetap · Online · %ld %@ · %ld alert%@",
                (long)activeTools, activeTools == 1 ? @"tool" : @"tools",
                (long)attention, attention == 1 ? @"" : @"s"]
            : [NSString stringWithFormat:@"Linetap · Online · %ld %@",
                (long)activeTools, activeTools == 1 ? @"tool" : @"tools"]);
    self.statusItem.button.toolTip = tip;
    [self.statusItem.button setAccessibilityValue:tip];

    if (self.contentVC.isViewLoaded) {
        [self.contentVC applyState:dict];
    }
}

@end

// ============================================================================
// Main controller owning window, WKWebView, pending replies, menus & popover
// ============================================================================

typedef void (^LinetapReplyBlock)(id _Nullable result, NSString * _Nullable errorMessage);

@interface LinetapWebViewController : NSObject
    <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply>

@property(nonatomic, strong, nullable) LinetapTrackedWindow *window;
@property(nonatomic, strong, nullable) NSVisualEffectView *visualEffectView;
@property(nonatomic, strong, nullable) LinetapTrackedWebView *webView;
@property(nonatomic, strong, nullable) LinetapStatusPopoverController *statusPopover;
@property(nonatomic, strong) NSMutableDictionary<NSNumber *, LinetapReplyBlock> *pendingReplies;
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
- (void)applyCurrentAppearance;
- (void)applyDockPolicy;
- (void)openWithConfig:(LinetapWebViewConfig)cfg;
- (void)closeWindowAndTeardown;
- (void)deliverReply:(uint64_t)reqId ok:(BOOL)ok payloadData:(nullable NSData *)data;
- (void)emitEventString:(NSString *)rawPayload;
- (void)evalRawJavaScript:(NSString *)script;
- (void)openSettings:(nullable id)sender;
- (void)quitApp:(nullable id)sender;
@end

static NSColor *linetap_color_from_rgba(uint32_t rgba) {
    if (rgba == 0) rgba = 0x0C0D0FFFu;
    CGFloat r = (CGFloat)((rgba >> 24) & 0xFFu) / 255.0;
    CGFloat g = (CGFloat)((rgba >> 16) & 0xFFu) / 255.0;
    CGFloat b = (CGFloat)((rgba >> 8) & 0xFFu) / 255.0;
    CGFloat a = (CGFloat)(rgba & 0xFFu) / 255.0;
    return [NSColor colorWithSRGBRed:r green:g blue:b alpha:a];
}

static NSString *linetap_origin_of_url(NSURL *url) {
    if (!url || !url.scheme || !url.host) return nil;
    NSString *scheme = url.scheme.lowercaseString;
    NSString *host = url.host.lowercaseString;
    if (url.port) {
        return [NSString stringWithFormat:@"%@://%@:%@", scheme, host, url.port];
    }
    return [NSString stringWithFormat:@"%@://%@", scheme, host];
}

static NSString *linetap_json_string_literal(NSString *raw) {
    NSError *err = nil;
    NSData *encoded = [NSJSONSerialization dataWithJSONObject:@[raw ?: @""] options:0 error:&err];
    if (!encoded || encoded.length < 2) {
        return @"\"\"";
    }
    NSString *arr = [[NSString alloc] initWithData:encoded encoding:NSUTF8StringEncoding];
    if (!arr || arr.length < 2) return @"\"\"";
    NSString *inner = [arr substringWithRange:NSMakeRange(1, arr.length - 2)];
    inner = [inner stringByReplacingOccurrencesOfString:@"\u2028" withString:@"\\u2028"];
    inner = [inner stringByReplacingOccurrencesOfString:@"\u2029" withString:@"\\u2029"];
    return inner;
}

@implementation LinetapWebViewController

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

    // 1. Application menu (About, Settings Cmd+,, Hide, Quit Cmd+Q)
    NSMenuItem *appMenuItem = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:@"Linetap"];

    NSMenuItem *aboutItem = [[NSMenuItem alloc] initWithTitle:@"About Linetap"
                                                       action:@selector(orderFrontStandardAboutPanel:)
                                                keyEquivalent:@""];
    [appMenu addItem:aboutItem];
    [appMenu addItem:[NSMenuItem separatorItem]];

    NSMenuItem *settingsItem = [[NSMenuItem alloc] initWithTitle:@"Settings…"
                                                          action:@selector(openSettings:)
                                                   keyEquivalent:@","];
    settingsItem.target = self;
    settingsItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [appMenu addItem:settingsItem];
    [appMenu addItem:[NSMenuItem separatorItem]];

    NSMenuItem *hideItem = [[NSMenuItem alloc] initWithTitle:@"Hide Linetap"
                                                      action:@selector(hide:)
                                               keyEquivalent:@"h"];
    hideItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [appMenu addItem:hideItem];

    NSMenuItem *hideOthers = [[NSMenuItem alloc] initWithTitle:@"Hide Others"
                                                        action:@selector(hideOtherApplications:)
                                                 keyEquivalent:@"h"];
    hideOthers.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    [appMenu addItem:hideOthers];

    [appMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Show All"
                                                action:@selector(unhideAllApplications:)
                                         keyEquivalent:@""]];
    [appMenu addItem:[NSMenuItem separatorItem]];

    NSMenuItem *quitItem = [[NSMenuItem alloc] initWithTitle:@"Quit Linetap"
                                                      action:@selector(quitApp:)
                                               keyEquivalent:@"q"];
    quitItem.target = self;
    quitItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [appMenu addItem:quitItem];
    appMenuItem.submenu = appMenu;
    [mainMenu addItem:appMenuItem];

    // 2. File menu (Close Window Cmd+W)
    NSMenuItem *fileMenuItem = [[NSMenuItem alloc] initWithTitle:@"File" action:nil keyEquivalent:@""];
    NSMenu *fileMenu = [[NSMenu alloc] initWithTitle:@"File"];
    NSMenuItem *closeItem = [[NSMenuItem alloc] initWithTitle:@"Close Window"
                                                       action:@selector(performClose:)
                                                keyEquivalent:@"w"];
    closeItem.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    [fileMenu addItem:closeItem];
    fileMenuItem.submenu = fileMenu;
    [mainMenu addItem:fileMenuItem];

    // 3. Edit menu (nil target -> First Responder chain -> WKWebView/NSWindow)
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
    [winMenu addItem:[NSMenuItem separatorItem]];
    [winMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Bring All to Front"
                                                action:@selector(arrangeInFront:)
                                         keyEquivalent:@""]];
    winMenuItem.submenu = winMenu;
    [mainMenu addItem:winMenuItem];

    NSApp.mainMenu = mainMenu;
    NSApp.windowsMenu = winMenu;
    self.menusInstalled = YES;
}

- (void)applyCurrentAppearance {
    int32_t mode = atomic_load(&g_appearance_mode);
    NSAppearance *app = nil;
    NSColor *bg = nil;
    if (mode == 1) {
        app = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
        bg = linetap_color_from_rgba(0x0C0D0FFFu);
    } else if (mode == 2) {
        app = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
        bg = linetap_color_from_rgba(0xFFFFFFFEu);
    } else {
        app = nil; // Follow macOS System appearance
        NSAppearanceName best = [NSApp.effectiveAppearance bestMatchFromAppearancesWithNames:@[
            NSAppearanceNameDarkAqua, NSAppearanceNameAqua
        ]];
        bg = [best isEqualToString:NSAppearanceNameAqua]
            ? linetap_color_from_rgba(0xFFFFFFFEu)
            : linetap_color_from_rgba(0x0C0D0FFFu);
    }
    NSApp.appearance = app;
    if (self.window) {
        self.window.appearance = app;
        self.window.backgroundColor = bg;
    }
    if (self.webView) {
        self.webView.underPageBackgroundColor = bg;
    }
}

- (void)applyDockPolicy {
    BOOL isOpen = (atomic_load(&g_window_open) != 0);
    BOOL hideDock = (atomic_load(&g_hide_dock_when_closed) != 0);
    NSApplicationActivationPolicy want = (!isOpen && hideDock)
        ? NSApplicationActivationPolicyAccessory
        : NSApplicationActivationPolicyRegular;
    if (NSApp.activationPolicy != want) {
        [NSApp setActivationPolicy:want];
    }
}

- (void)openSettings:(nullable id)sender {
    (void)sender;
    if (!self.window) {
        LinetapWebViewConfig cfg = linetap_webview_default_config();
        [self openWithConfig:cfg];
    } else {
        [self.window makeKeyAndOrderFront:nil];
        [NSApp activate];
    }
    [self emitEventString:@"{\"event\":\"navigate\",\"payload\":{\"tab\":\"settings\",\"action\":null}}"];
}

- (void)handleReopenEvent:(NSAppleEventDescriptor *)event reply:(NSAppleEventDescriptor *)reply {
    (void)event;
    (void)reply;
    if (!self.window) {
        LinetapWebViewConfig cfg = linetap_webview_default_config();
        [self openWithConfig:cfg];
    } else {
        if (self.window.miniaturized) [self.window deminiaturize:nil];
        [self.window makeKeyAndOrderFront:nil];
        [NSApp activate];
    }
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
    (void)sender;
    if (!flag || !self.window) {
        LinetapWebViewConfig cfg = linetap_webview_default_config();
        [self openWithConfig:cfg];
    } else {
        [self.window makeKeyAndOrderFront:nil];
        [NSApp activate];
    }
    return YES;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    (void)notification;
    NSAppleEventDescriptor *ev = NSAppleEventManager.sharedAppleEventManager.currentAppleEvent;
    if (ev != nil &&
        ev.eventID == kAEOpenApplication &&
        [ev paramDescriptorForKeyword:keyAEPropData].enumCodeValue == keyAELaunchedAsLogInItem) {
        atomic_store(&g_login_launch, 1);
    }
}

- (void)openWithConfig:(LinetapWebViewConfig)cfg {
    [self installMainMenu];

    // Ensure Dock icon is visible when main window is open.
    if (NSApp.activationPolicy != NSApplicationActivationPolicyRegular) {
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    }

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
    self.openStartMs = linetap_now_ms();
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
    LinetapTrackedWindow *window = [[LinetapTrackedWindow alloc] initWithContentRect:frame
                                                                     styleMask:style
                                                                       backing:NSBackingStoreBuffered
                                                                         defer:NO];
    atomic_fetch_add(&g_windows_created, 1);

    NSColor *bgColor = linetap_color_from_rgba(cfg.bg_rgba);
    window.title = cfg.title ? [NSString stringWithUTF8String:cfg.title] : @"Linetap";
    window.titleVisibility = NSWindowTitleHidden;
    window.titlebarAppearsTransparent = YES;
    window.movableByWindowBackground = NO;
    window.releasedWhenClosed = NO;
    window.minSize = NSMakeSize(minW, minH);
    window.backgroundColor = bgColor;
    window.delegate = self;

    // Remember user's last window geometry across closes and launches.
    BOOL restoredFrame = [window setFrameUsingName:@"LinetapMainWindow"];
    [window setFrameAutosaveName:@"LinetapMainWindow"];

    int32_t appMode = atomic_load(&g_appearance_mode);
    if (appMode == 1) {
        window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    } else if (appMode == 2) {
        window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
        bgColor = linetap_color_from_rgba(0xFFFFFFFEu);
        window.backgroundColor = bgColor;
    } else if (!cfg.follow_system_appearance) {
        window.appearance = [NSAppearance appearanceNamed:
            cfg.dark_appearance ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
    }

    self.titlebarTransparent = window.titlebarAppearsTransparent;
    self.fullSizeContentView = (window.styleMask & NSWindowStyleMaskFullSizeContentView) != 0;

    // Fresh non-persistent configuration on every open so teardown releases all WebKit state.
    WKWebViewConfiguration *wvConfig = [[WKWebViewConfiguration alloc] init];
    wvConfig.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];

    NSString *devURLStr = linetap_resolve_dev_url();
    const char *dbgEnv = getenv("LINETAP_DEBUG");
    BOOL debugOn = (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0);

    WKUserContentController *ucc = [[WKUserContentController alloc] init];
    LinetapWeakScriptMessageHandler *weakHandler = [[LinetapWeakScriptMessageHandler alloc] initWithTarget:self];
    [ucc addScriptMessageHandlerWithReply:weakHandler
                             contentWorld:WKContentWorld.pageWorld
                                     name:@"linetap"];
    [ucc addScriptMessageHandlerWithReply:weakHandler
                             contentWorld:WKContentWorld.pageWorld
                                     name:@"linetapWindow"];
    if (debugOn) {
        [ucc addScriptMessageHandlerWithReply:weakHandler
                                 contentWorld:WKContentWorld.pageWorld
                                         name:@"linetapLog"];
        NSString *logScriptSrc = @"(function(){"
            "if(window.__linetapLogInstalled)return;window.__linetapLogInstalled=true;"
            "function fmt(a){var o=[];for(var i=0;i<a.length;i++){var v=a[i];"
            "if(typeof v==='string'){o.push(v);}else if(v instanceof Error){o.push(v.stack||v.message||String(v));}"
            "else{try{o.push(JSON.stringify(v));}catch(_){o.push(String(v));}}}"
            "return o.join(' ').replace(/\\r?\\n/g,'\\\\n').slice(0,1000);}"
            "function send(lvl,msg){try{window.webkit.messageHandlers.linetapLog.postMessage(lvl+': '+msg).catch(function(){});}catch(_){}}"
            "['log','info','warn','error'].forEach(function(lvl){"
            "var orig=console[lvl];console[lvl]=function(){send(lvl,fmt(arguments));if(orig)return orig.apply(console,arguments);};});"
            "window.addEventListener('error',function(e){send('uncaught',(e.message||'')+' @'+(e.filename||'')+':'+(e.lineno||0));});"
            "window.addEventListener('unhandledrejection',function(e){send('rejection',fmt([e.reason]));});"
            "})();";
        WKUserScript *logScript = [[WKUserScript alloc] initWithSource:logScriptSrc
                                                         injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                                      forMainFrameOnly:YES];
        [ucc addUserScript:logScript];
    }
    wvConfig.userContentController = ucc;

    LinetapSchemeHandler *schemeHandler = [[LinetapSchemeHandler alloc] init];
    [wvConfig setURLSchemeHandler:schemeHandler forURLScheme:@"linetap"];

    NSRect contentBounds = window.contentView.bounds;
    LinetapTrackedWebView *webView = [[LinetapTrackedWebView alloc] initWithFrame:contentBounds
                                                             configuration:wvConfig];
    atomic_fetch_add(&g_webviews_created, 1);

    webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    webView.navigationDelegate = self;
    webView.UIDelegate = self;
    webView.underPageBackgroundColor = bgColor;

    if (@available(macOS 13.3, *)) {
        webView.inspectable = (cfg.inspectable || devURLStr != nil || debugOn);
    }
    if (debugOn) {
        fprintf(stderr, "[linetap-webview] createWindowAndWebView inspectable=%d\n",
                (cfg.inspectable || devURLStr != nil || debugOn) ? 1 : 0);
        fflush(stderr);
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
            fprintf(stderr, "[linetap-webview] KVC drawsBackground exception: %s: %s\n",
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

    if (!restoredFrame) {
        [window center];
    }
    [window makeKeyAndOrderFront:nil];
    [window makeFirstResponder:webView];
    if (cfg.activate_on_open) {
        [NSApp activate];
    }

    if (devURLStr != nil) {
        NSURL *devURL = [NSURL URLWithString:devURLStr];
        self.allowedDevOrigin = linetap_origin_of_url(devURL);
        [webView loadRequest:[NSURLRequest requestWithURL:devURL]];
    } else {
        self.allowedDevOrigin = nil;
        NSURL *appURL = [NSURL URLWithString:@"linetap://app/index.html"];
        [webView loadRequest:[NSURLRequest requestWithURL:appURL]];
    }

    __weak LinetapWebViewController *weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(300 * NSEC_PER_MSEC)),
                   dispatch_get_main_queue(), ^{
        LinetapWebViewController *strongSelf = weakSelf;
        if (!strongSelf || strongSelf.generation != currentGen || !strongSelf.webView) return;
        if (strongSelf.webView.alphaValue < 1.0) {
            strongSelf.webView.alphaValue = 1.0;
        }
    });
}

- (void)failAllPendingReplies:(NSString *)reason {
    if (self.pendingReplies.count == 0) return;
    NSArray<LinetapReplyBlock> *blocks = [self.pendingReplies.allValues copy];
    [self.pendingReplies removeAllObjects];
    for (LinetapReplyBlock block in blocks) {
        atomic_fetch_add(&g_rpcs_aborted, 1);
        block(nil, reason);
    }
}

- (void)teardownWebViewOnly {
    LinetapTrackedWebView *wv = self.webView;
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
        [ucc removeScriptMessageHandlerForName:@"linetap" contentWorld:WKContentWorld.pageWorld];
        [ucc removeScriptMessageHandlerForName:@"linetapWindow" contentWorld:WKContentWorld.pageWorld];
        [ucc removeScriptMessageHandlerForName:@"linetapLog" contentWorld:WKContentWorld.pageWorld];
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
        [self applyDockPolicy];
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

        LinetapTrackedWindow *win = self.window;
        self.window = nil;
        if (win) {
            win.lastLeftMouseDownEvent = nil;
            win.delegate = nil;
            [win makeFirstResponder:nil];
            win.contentView = [[NSView alloc] initWithFrame:NSZeroRect];
            [win orderOut:nil];
            [win close];
            win = nil;
        }
    }
    self.isClosing = NO;
    [self applyDockPolicy];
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

        LinetapTrackedWindow *win = self.window;
        self.window = nil;
        if (win) {
            win.lastLeftMouseDownEvent = nil;
            win.delegate = nil;
            [win makeFirstResponder:nil];
            win.contentView = [[NSView alloc] initWithFrame:NSZeroRect];
            dispatch_async(dispatch_get_main_queue(), ^{
                (void)win;
                [g_controller applyDockPolicy];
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
    if ([scheme isEqualToString:@"linetap"] && [url.host.lowercaseString isEqualToString:@"app"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if ([scheme isEqualToString:@"about"] && [url.absoluteString isEqualToString:@"about:blank"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if (self.allowedDevOrigin != nil) {
        NSString *origin = linetap_origin_of_url(url);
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
    self.lastOpenToCommitMs = linetap_now_ms() - self.openStartMs;
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    (void)navigation;
    if (webView != self.webView) return;
    self.lastOpenToFinishMs = linetap_now_ms() - self.openStartMs;
    self.pageFinished = YES;
    webView.alphaValue = 1.0;

    const char *dbgEnv = getenv("LINETAP_DEBUG");
    if (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0) {
        fprintf(stderr, "[linetap-webview] didFinishNavigation %.1fms\n", self.lastOpenToFinishMs);
        fflush(stderr);
    }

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
        fprintf(stderr, "[linetap-webview] provisional navigation failed: %s\n",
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
    if (!message.frameInfo.isMainFrame) {
        replyHandler(nil, @"forbidden_non_main_frame");
        return;
    }

    if ([message.name isEqualToString:@"linetapWindow"]) {
        NSString *action = [message.body isKindOfClass:[NSString class]]
            ? (NSString *)message.body
            : @"";
        // Resolve the WebKit reply immediately before AppKit enters a modal drag loop.
        replyHandler(@YES, nil);

        const char *dbgEnv = getenv("LINETAP_DEBUG");
        BOOL debugOn = (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0);
        LinetapTrackedWindow *win = self.window;
        if (!win) return;

        if ([action isEqualToString:@"drag"]) {
            NSEvent *downEv = win.lastLeftMouseDownEvent;
            win.lastLeftMouseDownEvent = nil;
            if (downEv != nil &&
                downEv.type == NSEventTypeLeftMouseDown &&
                downEv.clickCount == 1 &&
                ([NSEvent pressedMouseButtons] & 1) != 0) {
                if (debugOn) {
                    fprintf(stderr, "[linetap-webview] window drag\n");
                    fflush(stderr);
                }
                [win performWindowDragWithEvent:downEv];
            }
        } else if ([action isEqualToString:@"dblclick"]) {
            win.lastLeftMouseDownEvent = nil;
            NSString *dblAction = [[NSUserDefaults standardUserDefaults] stringForKey:@"AppleActionOnDoubleClick"];
            if (debugOn) {
                fprintf(stderr, "[linetap-webview] window dblclick action=%s\n",
                        (dblAction ?: @"Maximize").UTF8String);
                fflush(stderr);
            }
            if ([dblAction isEqualToString:@"Minimize"]) {
                [win performMiniaturize:nil];
            } else if (![dblAction isEqualToString:@"None"]) {
                [win performZoom:nil];
            }
        }
        return;
    }

    if ([message.name isEqualToString:@"linetapLog"]) {
        NSString *line = [message.body isKindOfClass:[NSString class]]
            ? (NSString *)message.body
            : [NSString stringWithFormat:@"%@", message.body ?: @""];
        fprintf(stderr, "[linetap-js] %s\n", line.UTF8String);
        fflush(stderr);
        replyHandler(@YES, nil);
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

    uint64_t reqId = linetap_rpc_enqueue((const uint8_t *)payloadData.bytes, payloadData.length);
    if (reqId == 0) {
        replyHandler(nil, @"rpc_queue_full_or_shutdown");
        return;
    }

    self.pendingReplies[@(reqId)] = [replyHandler copy];
}

- (void)deliverReply:(uint64_t)reqId ok:(BOOL)ok payloadData:(nullable NSData *)data {
    NSNumber *key = @(reqId);
    LinetapReplyBlock block = self.pendingReplies[key];
    if (!block) return; // Internal popover RPC or already aborted on window close.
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
    NSString *literal = linetap_json_string_literal(rawPayload);
    NSString *js = [NSString stringWithFormat:
        @"(function(r){if(typeof window.__linetapEmit==='function'){try{window.__linetapEmit(JSON.parse(r));}catch(_){window.__linetapEmit(r);}}})(%@);",
        literal];
    atomic_fetch_add(&g_events_emitted, 1);
    [self.webView evaluateJavaScript:js completionHandler:^(id _Nullable result, NSError * _Nullable error) {
        (void)result;
        if (error != nil) {
            atomic_fetch_add(&g_events_js_errors, 1);
            const char *dbgEnv = getenv("LINETAP_DEBUG");
            if (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0) {
                fprintf(stderr, "[linetap-webview] evaluateJavaScript error: %s\n",
                        error.localizedDescription.UTF8String);
                fflush(stderr);
            }
        }
    }];
}

- (void)evalRawJavaScript:(NSString *)script {
    if (!self.webView) return;
    [self.webView evaluateJavaScript:script completionHandler:^(id _Nullable result, NSError * _Nullable error) {
        (void)result;
        if (error != nil) {
            const char *dbgEnv = getenv("LINETAP_DEBUG");
            if (dbgEnv != NULL && strcmp(dbgEnv, "1") == 0) {
                fprintf(stderr, "[linetap-webview] evaluateJavaScript error: %s\n",
                        error.localizedDescription.UTF8String);
                fflush(stderr);
            }
        }
    }];
}

// ============================================================================
// Quit handling
// ============================================================================

- (void)quitApp:(nullable id)sender {
    (void)sender;
    atomic_store(&g_quit_requested, 1);
    [self.statusPopover closePopover];
    [self closeWindowAndTeardown];
    linetap_rpc_signal_shutdown();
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

static void linetap_on_main_sync(dispatch_block_t block) {
    if ([NSThread isMainThread]) {
        block();
    } else {
        dispatch_sync(dispatch_get_main_queue(), block);
    }
}

LinetapWebViewConfig linetap_webview_default_config(void) {
    int32_t mode = atomic_load(&g_appearance_mode);
    LinetapWebViewConfig cfg = {
        .title = "Linetap",
        .width = 1120.0,
        .height = 740.0,
        .min_width = 760.0,
        .min_height = 500.0,
        .bg_rgba = (mode == 2) ? 0xFFFFFFFEu : 0x0C0D0FFFu,
        .dark_appearance = (mode != 2),
        .follow_system_appearance = (mode == 0),
        .use_vibrancy = true,
        .use_draws_background_kvc = true,
        .load_blank_on_close = true,
        .inspectable = false,
        .activate_on_open = true,
    };
    return cfg;
}

int32_t linetap_webview_abi_version(void) {
    return LINETAP_WEBVIEW_ABI_VERSION;
}

int32_t linetap_webview_init(void) {
    @autoreleasepool {
        linetap_on_main_sync(^{
            [NSApplication sharedApplication];
            [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
            if (!g_controller) {
                g_controller = [[LinetapWebViewController alloc] init];
            }
            NSApp.delegate = g_controller;
            [g_controller installMainMenu];
            [NSAppleEventManager.sharedAppleEventManager
                setEventHandler:g_controller
                    andSelector:@selector(handleReopenEvent:reply:)
                  forEventClass:kCoreEventClass
                     andEventID:kAEReopenApplication];
            linetap_rpc_reset_queue();
            atomic_store(&g_quit_requested, 0);
        });
        return 0;
    }
}

int32_t linetap_webview_set_appearance(const uint8_t *mode, size_t mode_len) {
    if (mode == NULL || mode_len == 0) return -1;
    @autoreleasepool {
        NSString *s = [[[NSString alloc] initWithBytes:mode length:mode_len encoding:NSUTF8StringEncoding]
            stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].lowercaseString;
        int32_t next = 1;
        if ([s isEqualToString:@"system"]) {
            next = 0;
        } else if ([s isEqualToString:@"light"]) {
            next = 2;
        } else if ([s isEqualToString:@"dark"]) {
            next = 1;
        } else {
            return -1;
        }
        atomic_store(&g_appearance_mode, next);
        dispatch_async(dispatch_get_main_queue(), ^{
            @autoreleasepool {
                [g_controller applyCurrentAppearance];
            }
        });
        return 0;
    }
}

int32_t linetap_webview_set_hide_dock_when_closed(int32_t enabled) {
    atomic_store(&g_hide_dock_when_closed, enabled != 0 ? 1 : 0);
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            [g_controller applyDockPolicy];
        }
    });
    return 0;
}

int32_t linetap_webview_install_status_popover(void) {
    @autoreleasepool {
        linetap_on_main_sync(^{
            if (!g_controller) {
                [NSApplication sharedApplication];
                g_controller = [[LinetapWebViewController alloc] init];
                NSApp.delegate = g_controller;
                [g_controller installMainMenu];
            }
            if (!g_controller.statusPopover) {
                g_controller.statusPopover = [[LinetapStatusPopoverController alloc] init];
            }
            [g_controller.statusPopover install];
        });
        return 0;
    }
}

int32_t linetap_webview_update_popover(const uint8_t *json, size_t len) {
    if (json == NULL || len == 0) return -1;
    @autoreleasepool {
        NSString *str = [[NSString alloc] initWithBytes:json length:len encoding:NSUTF8StringEncoding];
        if (!str) return -1;
        dispatch_async(dispatch_get_main_queue(), ^{
            @autoreleasepool {
                [g_controller.statusPopover updateFromJsonString:str];
            }
        });
        return 0;
    }
}

int32_t linetap_webview_was_login_launch(void) {
    return atomic_load(&g_login_launch);
}

int32_t linetap_webview_open_with_config(const LinetapWebViewConfig *cfg) {
    LinetapWebViewConfig copy = cfg ? *cfg : linetap_webview_default_config();
    char *titleCopy = copy.title ? strdup(copy.title) : NULL;
    copy.title = titleCopy;

    @autoreleasepool {
        linetap_on_main_sync(^{
            if (!g_controller) {
                [NSApplication sharedApplication];
                [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
                g_controller = [[LinetapWebViewController alloc] init];
                NSApp.delegate = g_controller;
            }
            [g_controller openWithConfig:copy];
        });
    }
    free(titleCopy);
    return 0;
}

int32_t linetap_webview_open(void) {
    LinetapWebViewConfig cfg = linetap_webview_default_config();
    return linetap_webview_open_with_config(&cfg);
}

int32_t linetap_webview_close(void) {
    @autoreleasepool {
        linetap_on_main_sync(^{
            [g_controller closeWindowAndTeardown];
        });
        return 0;
    }
}

int32_t linetap_webview_is_open(void) {
    return atomic_load(&g_window_open);
}

int32_t linetap_webview_quit_requested(void) {
    return atomic_load(&g_quit_requested);
}

void linetap_webview_run(void) {
    @autoreleasepool {
        if (!g_controller) {
            linetap_webview_init();
        }
        [NSApp run];
    }
}

void linetap_webview_stop(void) {
    atomic_store(&g_quit_requested, 1);
    linetap_rpc_signal_shutdown();
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            [g_controller quitApp:nil];
        }
    });
}

int32_t linetap_webview_reply_rpc(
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

int32_t linetap_webview_emit_event(const uint8_t *json, size_t len) {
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

int32_t linetap_webview_eval_js(const uint8_t *js, size_t len) {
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

void linetap_webview_get_diagnostics(LinetapWebViewDiagnostics *out_diag) {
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

    linetap_on_main_sync(^{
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

static bool linetap_menu_has_action(NSMenu *menu, SEL action) {
    if (!menu) return NO;
    for (NSMenuItem *item in menu.itemArray) {
        if (item.action == action) return YES;
        if (item.submenu && linetap_menu_has_action(item.submenu, action)) return YES;
    }
    return NO;
}

int32_t linetap_webview_verify_menus(uint32_t *out_menu_mask, uint32_t *out_target_mask) {
    __block uint32_t menuMask = 0;
    __block uint32_t targetMask = 0;
    linetap_on_main_sync(^{
        @autoreleasepool {
            NSMenu *mainMenu = NSApp.mainMenu;
            if (!mainMenu) return;

            struct {
                SEL sel;
                uint32_t bit;
                BOOL checkFirstResponder;
            } checks[] = {
                {@selector(undo:),         LINETAP_MENU_UNDO,       YES},
                {@selector(redo:),         LINETAP_MENU_REDO,       YES},
                {@selector(cut:),          LINETAP_MENU_CUT,        YES},
                {@selector(copy:),         LINETAP_MENU_COPY,       YES},
                {@selector(paste:),        LINETAP_MENU_PASTE,      YES},
                {@selector(selectAll:),    LINETAP_MENU_SELECT_ALL, YES},
                {@selector(performClose:), LINETAP_MENU_CLOSE_WIN,  YES},
                {@selector(quitApp:),      LINETAP_MENU_QUIT_APP,   NO},
            };

            for (size_t i = 0; i < sizeof(checks) / sizeof(checks[0]); i++) {
                if (linetap_menu_has_action(mainMenu, checks[i].sel)) {
                    menuMask |= checks[i].bit;
                }
                if (checks[i].checkFirstResponder) {
                    id target = [NSApp targetForAction:checks[i].sel to:nil from:nil];
                    if (target == nil && g_controller.window != nil) {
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

static NSMenuItem *linetap_find_menu_item_for_key(NSMenu *menu, NSString *chars, NSEventModifierFlags flags) {
    if (!menu) return nil;
    NSEventModifierFlags mask = NSEventModifierFlagCommand | NSEventModifierFlagShift |
                                NSEventModifierFlagOption | NSEventModifierFlagControl;
    NSEventModifierFlags want = flags & mask;
    for (NSMenuItem *item in menu.itemArray) {
        if (item.submenu) {
            NSMenuItem *sub = linetap_find_menu_item_for_key(item.submenu, chars, flags);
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

int32_t linetap_webview_send_key_equivalent(const char *chars, uint32_t modifiers) {
    if (!chars || chars[0] == '\0') return -1;
    __block int32_t result = -1;
    NSString *str = [NSString stringWithUTF8String:chars];
    if (!str) return -1;

    linetap_on_main_sync(^{
        @autoreleasepool {
            LinetapTrackedWindow *win = g_controller.window;
            if (!win) {
                result = -1;
                return;
            }
            NSEventModifierFlags flags = 0;
            if (modifiers & LINETAP_MOD_SHIFT)   flags |= NSEventModifierFlagShift;
            if (modifiers & LINETAP_MOD_CONTROL) flags |= NSEventModifierFlagControl;
            if (modifiers & LINETAP_MOD_OPTION)  flags |= NSEventModifierFlagOption;
            if (modifiers & LINETAP_MOD_COMMAND) flags |= NSEventModifierFlagCommand;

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
                NSMenuItem *mi = linetap_find_menu_item_for_key(NSApp.mainMenu, charsNoMods, flags);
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

// ============================================================================
// Native macOS Desktop Helpers (NSOpenPanel, Finder, Applications, SMAppService)
// ============================================================================

int64_t linetap_macos_pick_folder(
    const uint8_t *title,
    size_t title_len,
    const uint8_t *default_path,
    size_t default_len,
    int32_t choose_file,
    uint8_t *out_buf,
    size_t out_cap
) {
    if (!out_buf || out_cap == 0) return -2;
    @autoreleasepool {
        BOOL chooseFile = choose_file != 0;
        NSString *defaultTitle = chooseFile ? @"Choose file" : @"Choose folder";
        NSString *titleStr = (title && title_len > 0)
            ? [[NSString alloc] initWithBytes:title length:title_len encoding:NSUTF8StringEncoding]
            : defaultTitle;
        NSString *defStr = (default_path && default_len > 0)
            ? [[NSString alloc] initWithBytes:default_path length:default_len encoding:NSUTF8StringEncoding]
            : nil;
        __block int64_t written = -1;
        linetap_on_main_sync(^{
            @autoreleasepool {
                NSOpenPanel *panel = [NSOpenPanel openPanel];
                panel.title = titleStr ?: defaultTitle;
                panel.prompt = @"Select";
                panel.canChooseFiles = chooseFile;
                panel.canChooseDirectories = !chooseFile;
                panel.treatsFilePackagesAsDirectories = chooseFile;
                panel.allowsMultipleSelection = NO;
                panel.canCreateDirectories = !chooseFile;
                if (defStr.length > 0) {
                    panel.directoryURL = [NSURL fileURLWithPath:defStr];
                }
                NSModalResponse resp = [panel runModal];
                if (resp != NSModalResponseOK || panel.URL == nil) {
                    written = -1;
                    return;
                }
                NSData *utf8 = [panel.URL.path dataUsingEncoding:NSUTF8StringEncoding];
                if (!utf8 || utf8.length > out_cap) {
                    written = -2;
                    return;
                }
                if (utf8.length > 0) {
                    memcpy(out_buf, utf8.bytes, utf8.length);
                }
                written = (int64_t)utf8.length;
            }
        });
        return written;
    }
}

int32_t linetap_macos_reveal_in_finder(const uint8_t *path, size_t path_len) {
    if (!path || path_len == 0) return -1;
    @autoreleasepool {
        NSString *p = [[NSString alloc] initWithBytes:path length:path_len encoding:NSUTF8StringEncoding];
        if (!p || p.length == 0) return -1;
        NSFileManager *fm = [NSFileManager defaultManager];
        NSString *target = p;
        if (![fm fileExistsAtPath:target]) {
            target = [target stringByDeletingLastPathComponent];
        }
        if (![fm fileExistsAtPath:target]) return -1;
        NSURL *url = [NSURL fileURLWithPath:target];
        dispatch_async(dispatch_get_main_queue(), ^{
            [[NSWorkspace sharedWorkspace] activateFileViewerSelectingURLs:@[url]];
        });
        return 0;
    }
}

int32_t linetap_macos_is_in_applications(void) {
    @autoreleasepool {
        return linetap_is_installed_in_applications() ? 1 : 0;
    }
}

int64_t linetap_macos_move_to_applications(uint8_t *out_buf, size_t out_cap) {
    @autoreleasepool {
        if (linetap_is_installed_in_applications()) {
            return 0;
        }
        if (!out_buf || out_cap == 0) {
            return -1;
        }
        NSBundle *bundle = NSBundle.mainBundle;
        NSString *srcPath = bundle.bundlePath;
        if (!srcPath || ![srcPath.lowercaseString hasSuffix:@".app"]) {
            return -1;
        }
        NSFileManager *fm = [NSFileManager defaultManager];
        NSString *appName = srcPath.lastPathComponent;
        NSString *destDir = [fm isWritableFileAtPath:@"/Applications"]
            ? @"/Applications"
            : [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"];
        NSString *destPath = [destDir stringByAppendingPathComponent:appName];
        NSData *utf8 = [destPath dataUsingEncoding:NSUTF8StringEncoding];
        if (!utf8 || utf8.length > out_cap) {
            return -1;
        }
        NSError *err = nil;
        if (![fm createDirectoryAtPath:destDir withIntermediateDirectories:YES attributes:nil error:&err]) {
            return -1;
        }
        // Stage into a unique sibling path first so any copy failure leaves an existing install intact.
        NSString *stagingPath = nil;
        for (uint64_t attempt = 0; attempt < 64; attempt++) {
            NSString *candName = [NSString stringWithFormat:@".%@.tmp.%d.%llu.%llu",
                appName, (int)getpid(), (unsigned long long)linetap_now_ms(), (unsigned long long)attempt];
            NSString *cand = [destDir stringByAppendingPathComponent:candName];
            if (![fm fileExistsAtPath:cand]) {
                stagingPath = cand;
                break;
            }
        }
        if (!stagingPath) {
            return -1;
        }
        if (![fm copyItemAtPath:srcPath toPath:stagingPath error:&err]) {
            (void)[fm removeItemAtPath:stagingPath error:nil];
            return -1;
        }
        if ([fm fileExistsAtPath:destPath]) {
            NSURL *destURL = [NSURL fileURLWithPath:destPath];
            NSURL *stagingURL = [NSURL fileURLWithPath:stagingPath];
            NSURL *resultingURL = nil;
            if (![fm replaceItemAtURL:destURL
                        withItemAtURL:stagingURL
                       backupItemName:nil
                              options:NSFileManagerItemReplacementUsingNewMetadataOnly
                     resultingItemURL:&resultingURL
                                error:&err]) {
                (void)[fm removeItemAtPath:stagingPath error:nil];
                return -1;
            }
        } else {
            if (![fm moveItemAtPath:stagingPath toPath:destPath error:&err]) {
                (void)[fm removeItemAtPath:stagingPath error:nil];
                return -1;
            }
        }
        if (utf8.length > 0) {
            memcpy(out_buf, utf8.bytes, utf8.length);
        }
        return (int64_t)utf8.length;
    }
}

int32_t linetap_macos_open_at_login_status(void) {
    @autoreleasepool {
        if (!linetap_is_installed_in_applications()) {
            return -1;
        }
        SMAppServiceStatus st = SMAppService.mainAppService.status;
        if (st == SMAppServiceStatusEnabled) return 1;
        if (st == SMAppServiceStatusRequiresApproval) return 2;
        return 0;
    }
}

int32_t linetap_macos_set_open_at_login(int32_t enabled) {
    @autoreleasepool {
        if (!linetap_is_installed_in_applications()) {
            return -1;
        }
        SMAppService *svc = SMAppService.mainAppService;
        NSError *err = nil;
        BOOL ok = enabled != 0
            ? [svc registerAndReturnError:&err]
            : [svc unregisterAndReturnError:&err];
        if (!ok) {
            if (svc.status == SMAppServiceStatusRequiresApproval) {
                [SMAppService openSystemSettingsLoginItems];
                return 2;
            }
            return -1;
        }
        if (enabled != 0 && svc.status == SMAppServiceStatusRequiresApproval) {
            [SMAppService openSystemSettingsLoginItems];
            return 2;
        }
        return 0;
    }
}
