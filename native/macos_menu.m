#import <AppKit/AppKit.h>
#import <ServiceManagement/ServiceManagement.h>

// Draws the monochrome horned blood-droplet mark from docs/assets/logo.svg as a crisp
// 18x18pt template image for the macOS menu bar (with optional small alert dot).
static NSImage *hemo_menu_create_template_icon(BOOL alertDot) {
    NSImage *image = [NSImage imageWithSize:NSMakeSize(18.0, 18.0) flipped:YES drawingHandler:^BOOL(NSRect dstRect) {
        (void)dstRect;
        NSGraphicsContext *gc = [NSGraphicsContext currentContext];
        if (!gc) return NO;
        CGContextRef ctx = gc.CGContext;
        CGContextSaveGState(ctx);
        CGContextSetAllowsAntialiasing(ctx, true);
        CGContextSetShouldAntialias(ctx, true);

        // Map 0..64 SVG space cleanly into 18x18pt canvas with 1pt optical breathing room.
        CGFloat scale = 16.0 / 64.0;
        CGContextTranslateCTM(ctx, 1.0, 1.0);
        CGContextScaleCTM(ctx, scale, scale);

        [[NSColor blackColor] setStroke];
        [[NSColor blackColor] setFill];

        // 1. Left & right goblin horns (docs/assets/logo.svg).
        CGContextSetLineWidth(ctx, 4.2);
        CGContextSetLineJoin(ctx, kCGLineJoinMiter);
        CGContextSetMiterLimit(ctx, 5.0);
        CGContextSetLineCap(ctx, kCGLineCapRound);

        CGContextBeginPath(ctx);
        CGContextMoveToPoint(ctx, 23.8, 20.6);
        CGContextAddLineToPoint(ctx, 18.0, 16.5);
        CGContextAddLineToPoint(ctx, 15.5, 8.2);
        CGContextAddLineToPoint(ctx, 12.6, 16.4);
        CGContextAddLineToPoint(ctx, 14.8, 23.5);
        CGContextAddLineToPoint(ctx, 19.0, 28.8);

        CGContextMoveToPoint(ctx, 40.2, 20.6);
        CGContextAddLineToPoint(ctx, 46.0, 16.5);
        CGContextAddLineToPoint(ctx, 48.5, 8.2);
        CGContextAddLineToPoint(ctx, 51.4, 16.4);
        CGContextAddLineToPoint(ctx, 49.2, 23.5);
        CGContextAddLineToPoint(ctx, 45.0, 28.8);
        CGContextStrokePath(ctx);

        // 2. Outer blood-drop outline.
        CGMutablePathRef outerDrop = CGPathCreateMutable();
        CGPathMoveToPoint(outerDrop, NULL, 32.0, 6.8);
        CGPathAddLineToPoint(outerDrop, NULL, 47.07, 32.30);
        CGPathAddCurveToPoint(outerDrop, NULL, 48.65, 34.97, 49.5, 38.01, 49.5, 41.2);
        CGPathAddCurveToPoint(outerDrop, NULL, 49.5, 50.865, 41.665, 58.7, 32.0, 58.7);
        CGPathAddCurveToPoint(outerDrop, NULL, 22.335, 58.7, 14.5, 50.865, 14.5, 41.2);
        CGPathAddCurveToPoint(outerDrop, NULL, 14.5, 38.01, 15.35, 34.97, 16.93, 32.30);
        CGPathCloseSubpath(outerDrop);

        CGContextAddPath(ctx, outerDrop);
        CGContextSetLineWidth(ctx, 4.4);
        CGContextStrokePath(ctx);
        CGPathRelease(outerDrop);

        // 3. Subtle inner droplet specular fill for silhouette legibility at 18pt.
        CGMutablePathRef innerDrop = CGPathCreateMutable();
        CGPathMoveToPoint(innerDrop, NULL, 32.0, 20.0);
        CGPathAddLineToPoint(innerDrop, NULL, 40.5, 35.5);
        CGPathAddCurveToPoint(innerDrop, NULL, 41.6, 37.5, 42.2, 39.4, 42.2, 41.4);
        CGPathAddCurveToPoint(innerDrop, NULL, 42.2, 47.1, 37.6, 51.6, 32.0, 51.6);
        CGPathAddCurveToPoint(innerDrop, NULL, 26.4, 51.6, 21.8, 47.1, 21.8, 41.4);
        CGPathAddCurveToPoint(innerDrop, NULL, 21.8, 39.4, 22.4, 37.5, 23.5, 35.5);
        CGPathCloseSubpath(innerDrop);
        CGContextAddPath(ctx, innerDrop);
        CGContextFillPath(ctx);
        CGPathRelease(innerDrop);

        if (alertDot) {
            CGContextAddEllipseInRect(ctx, CGRectMake(47.0, 44.0, 14.0, 14.0));
            CGContextFillPath(ctx);
        }

        CGContextRestoreGState(ctx);
        return YES;
    }];
    image.template = YES;
    image.accessibilityDescription = alertDot ? @"Hemogoblin needs attention" : @"Hemogoblin";
    return image;
}

// AppKit and the Blood runner both use the main thread. The runner owns
// visibility, so reopening never creates a second window or gateway.
@interface HemoMenu : NSObject <NSMenuDelegate>
@property(nonatomic, strong) NSStatusItem *item;
@property(nonatomic, strong) NSImage *normalIcon, *offlineIcon;
@property(nonatomic, strong) NSMenuItem *info, *login, *urlItem, *retry, *review;
@property(nonatomic, copy) NSString *endpoint;
@property(nonatomic) BOOL installed, showRequested, loginFailed, reviewRequested, retryRequested, quitRequested;
@property(nonatomic, copy) NSString *savedFrame;
@end

static HemoMenu *gatewayMenu;
static BOOL loginLaunch;

static BOOL isLoginLaunch(NSAppleEventDescriptor *event) {
    return event.eventID == kAEOpenApplication &&
        [event paramDescriptorForKeyword:keyAEPropData].enumCodeValue == keyAELaunchedAsLogInItem;
}

void hemo_macos_observe_launch(void) {
    @autoreleasepool {
        [NSNotificationCenter.defaultCenter
            addObserverForName:NSApplicationDidFinishLaunchingNotification object:nil queue:nil
            usingBlock:^(NSNotification *note) {
                if (note.object == NSApp)
                    loginLaunch = isLoginLaunch(NSAppleEventManager.sharedAppleEventManager.currentAppleEvent);
            }];
    }
}

// A command copied from a mounted installer or a translocated app can
// disappear on eject or relaunch. Writable developer builds remain usable.
static BOOL temporaryBundle(NSURL *bundleURL) {
    if (![bundleURL.pathExtension isEqualToString:@"app"]) return NO;
    if ([bundleURL.pathComponents containsObject:@"AppTranslocation"]) return YES;
    NSNumber *readOnly = nil;
    return [bundleURL getResourceValue:&readOnly forKey:NSURLVolumeIsReadOnlyKey error:nil] && readOnly.boolValue;
}

static BOOL installedApplication(void) {
    NSBundle *bundle = NSBundle.mainBundle;
    if (![bundle.bundleIdentifier isEqualToString:@"io.hemogoblin.app"]) return NO;
    NSString *parent = bundle.bundlePath.stringByResolvingSymlinksInPath.stringByDeletingLastPathComponent;
    NSString *userApps = [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"];
    return [parent isEqualToString:@"/Applications"] ||
        [parent hasPrefix:@"/Applications/"] ||
        [parent isEqualToString:userApps] ||
        [parent hasPrefix:[userApps stringByAppendingString:@"/"]];
}

@implementation HemoMenu

- (void)show:(id)sender {
    (void)sender;
    self.showRequested = YES;
    [NSApp unhide:nil];
    [NSApp activate];
    for (NSWindow *window in NSApp.windows) {
        if (![window.title hasPrefix:@"Hemogoblin"]) continue;
        if (window.miniaturized) [window deminiaturize:nil];
        if (window.visible) [window makeKeyAndOrderFront:nil];
    }
}

- (void)reopen:(NSAppleEventDescriptor *)event reply:(NSAppleEventDescriptor *)reply {
    (void)event;
    (void)reply;
    [self show:nil];
}

- (void)copyAddress:(id)sender {
    (void)sender;
    if (!self.endpoint.length) return;
    NSPasteboard *board = NSPasteboard.generalPasteboard;
    [board clearContents];
    [board setString:self.endpoint forType:NSPasteboardTypeString];
}

- (void)reviewIssue:(id)sender {
    self.reviewRequested = YES;
    [self show:sender];
}

- (void)retryGateway:(id)sender {
    (void)sender;
    self.retryRequested = YES;
}

- (void)quit:(id)sender {
    (void)sender;
    // With no window, there is no Blood event inbox. Let the desktop loop
    // shut down its workers before exiting in both states.
    self.quitRequested = YES;
}

- (void)quitEvent:(NSAppleEventDescriptor *)event reply:(NSAppleEventDescriptor *)reply {
    (void)event;
    (void)reply;
    [self quit:nil];
}

- (void)rememberFrame:(NSNotification *)note {
    NSWindow *window = note.object;
    if ([window.title hasPrefix:@"Hemogoblin"] && !(window.styleMask & NSWindowStyleMaskFullScreen))
        self.savedFrame = window.stringWithSavedFrame;
}

- (void)restoreFrame:(NSNotification *)note {
    NSWindow *window = note.object;
    if (!self.savedFrame || ![window.title hasPrefix:@"Hemogoblin"]) return;
    NSString *frame = self.savedFrame;
    self.savedFrame = nil;
    [window setFrameFromString:frame];
}

- (void)setLoginEnabled:(BOOL)enabled {
    SMAppService *service = SMAppService.mainAppService;
    NSError *error = nil;
    BOOL ok = enabled ? [service registerAndReturnError:&error] : [service unregisterAndReturnError:&error];
    self.loginFailed = !ok;
    if (!ok) NSLog(@"Open at Login failed (%@ %ld)", error.domain, (long)error.code);
}

- (void)toggleLogin:(id)sender {
    (void)sender;
    if (!self.installed) return;
    SMAppServiceStatus status = SMAppService.mainAppService.status;
    if (status == SMAppServiceStatusRequiresApproval || status == SMAppServiceStatusNotFound) {
        [SMAppService openSystemSettingsLoginItems];
        return;
    }
    [self setLoginEnabled:status != SMAppServiceStatusEnabled];
    if (self.loginFailed || SMAppService.mainAppService.status == SMAppServiceStatusRequiresApproval)
        [SMAppService openSystemSettingsLoginItems];
}

- (void)menuNeedsUpdate:(NSMenu *)menu {
    (void)menu;
    self.login.enabled = self.installed;
    if (!self.installed) {
        self.login.title = @"Move to Applications to Open at Login";
        return;
    }
    SMAppServiceStatus status = SMAppService.mainAppService.status;
    self.login.state = status == SMAppServiceStatusEnabled ? NSControlStateValueOn : NSControlStateValueOff;
    if (status == SMAppServiceStatusRequiresApproval)
        self.login.title = @"Allow in Login Items…";
    else if (status == SMAppServiceStatusNotFound)
        self.login.title = @"Check Login Items…";
    else if (self.loginFailed)
        self.login.title = @"Retry Open at Login";
    else
        self.login.title = @"Open at Login";
}

- (NSMenuItem *)add:(NSString *)title action:(SEL)action {
    NSMenuItem *entry = [self.item.menu addItemWithTitle:title action:action keyEquivalent:@""];
    entry.target = self;
    entry.enabled = action != NULL;
    return entry;
}

- (void)install {
    self.item = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    NSImage *icon = hemo_menu_create_template_icon(NO);
    self.normalIcon = icon;
    self.offlineIcon = hemo_menu_create_template_icon(YES) ?: icon;
    self.item.button.image = icon;
    [self.item.button setAccessibilityLabel:@"Hemogoblin"];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Hemogoblin"];
    menu.autoenablesItems = NO;
    menu.delegate = self;
    self.item.menu = menu;
    self.info = [self add:@"Starting gateway…" action:NULL];
    [menu addItem:NSMenuItem.separatorItem];
    [self add:@"Open Hemogoblin" action:@selector(show:)];
    self.urlItem = [self add:@"Copy MCP URL" action:@selector(copyAddress:)];
    self.urlItem.enabled = NO;
    self.review = [self add:@"Review Server Issue…" action:@selector(reviewIssue:)];
    self.review.hidden = YES;
    self.retry = [self add:@"Retry Gateway" action:@selector(retryGateway:)];
    self.retry.hidden = YES;
    [menu addItem:NSMenuItem.separatorItem];
    self.login = [self add:@"Open at Login" action:@selector(toggleLogin:)];
    [menu addItem:NSMenuItem.separatorItem];
    [self add:@"Quit Hemogoblin" action:@selector(quit:)];
    // Blood emits a raw Dock reopen event that Runner doesn't expose to the reducer.
    [NSAppleEventManager.sharedAppleEventManager setEventHandler:self
        andSelector:@selector(reopen:reply:) forEventClass:kCoreEventClass andEventID:kAEReopenApplication];
    [NSAppleEventManager.sharedAppleEventManager setEventHandler:self
        andSelector:@selector(quitEvent:reply:) forEventClass:kCoreEventClass andEventID:kAEQuitApplication];
    if (NSApp.mainMenu != nil && NSApp.mainMenu.numberOfItems > 0) {
        NSMenu *appMenu = [NSApp.mainMenu itemAtIndex:0].submenu;
        for (NSMenuItem *item in appMenu.itemArray) {
            if ([item.keyEquivalent isEqualToString:@"q"] && item.keyEquivalentModifierMask == NSEventModifierFlagCommand) {
                item.target = self;
                item.action = @selector(quit:);
            }
        }
    }
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(rememberFrame:)
        name:NSWindowWillCloseNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(restoreFrame:)
        name:NSWindowDidBecomeKeyNotification object:nil];
    self.installed = installedApplication();
}

- (BOOL)applyLoginDefault {
    if (!self.installed) return NO;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSString *key = @"HemoLoginDefaultApplied";
    if (![defaults boolForKey:key] && ![NSProcessInfo.processInfo.arguments containsObject:@"--config"]) {
        // A later removal in System Settings must survive every subsequent launch.
        [defaults setBool:YES forKey:key];
        if (SMAppService.mainAppService.status == SMAppServiceStatusNotRegistered) {
            [self setLoginEnabled:YES];
            return YES;
        }
    }
    return NO;
}
@end

int32_t hemo_macos_start_menu(void) {
    @autoreleasepool {
        gatewayMenu = [HemoMenu new];
        [gatewayMenu install];
        // Ask explicit user consent in Settings / menu bar instead of silently registering SMAppService on launch.
        if (loginLaunch && gatewayMenu.item.button) return 0;
        if (!gatewayMenu.installed && temporaryBundle(NSBundle.mainBundle.bundleURL)) return 4;
        return 1;
    }
}

int32_t hemo_macos_take_menu_command(void) {
    if (gatewayMenu.quitRequested) return 3;
    if (gatewayMenu.retryRequested) {
        gatewayMenu.retryRequested = NO;
        return 2;
    }
    BOOL show = gatewayMenu.showRequested;
    gatewayMenu.showRequested = NO;
    if (gatewayMenu.reviewRequested) {
        gatewayMenu.reviewRequested = NO;
        return 4;
    }
    return show ? 1 : 0;
}

void hemo_macos_menu_status(const uint8_t *url, size_t len, int32_t state, uint64_t tools) {
    @autoreleasepool {
        NSString *endpoint = len ? [[NSString alloc] initWithBytes:url length:len encoding:NSUTF8StringEncoding] : nil;
        NSString *status = state == -2 ? @"Port in use · Retrying…" : state < 0 ? @"Gateway offline" : state == 0 ? @"Starting gateway…" :
            state == 1 ? @"Connecting servers…" :
            [NSString stringWithFormat:@"Gateway online · %llu %@", (unsigned long long)tools, tools == 1 ? @"tool" : @"tools"];
        if (state == 3) status = [status stringByAppendingString:@" · Server needs attention"];
        gatewayMenu.review.hidden = state != 3;
        gatewayMenu.info.title = status;
        gatewayMenu.retry.hidden = state != -1;
        gatewayMenu.urlItem.hidden = state == -1;
        gatewayMenu.item.button.image = (state < 0 || state == 3) ? gatewayMenu.offlineIcon : gatewayMenu.normalIcon;
        [gatewayMenu.item.button setAccessibilityValue:status];
        gatewayMenu.item.button.toolTip = [@"Hemogoblin · " stringByAppendingString:status];
        gatewayMenu.endpoint = endpoint;
        gatewayMenu.urlItem.enabled = endpoint.length > 0;
        gatewayMenu.urlItem.toolTip = endpoint;
    }
}
