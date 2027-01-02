#import <AppKit/AppKit.h>
#import <ServiceManagement/ServiceManagement.h>

// Draws the monochrome Linetap geometric mark from docs/assets/logo.svg as a crisp
// 18x18pt template image for the macOS menu bar (with optional small alert dot).
static NSImage *linetap_menu_create_template_icon(BOOL alertDot) {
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

        // Main vertical trunk ("the Line").
        CGContextSetLineWidth(ctx, 6.2);
        CGContextSetLineCap(ctx, kCGLineCapRound);
        CGContextBeginPath(ctx);
        CGContextMoveToPoint(ctx, 18.0, 11.0);
        CGContextAddLineToPoint(ctx, 18.0, 53.0);
        CGContextStrokePath(ctx);

        // Three right-side tapped branches from (18, 32).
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

        // Central junction + branch terminal dots.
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

// AppKit and the Blood runner both use the main thread. The runner owns
// visibility, so reopening never creates a second window or gateway.
@interface LinetapMenu : NSObject <NSMenuDelegate>
@property(nonatomic, strong) NSStatusItem *item;
@property(nonatomic, strong) NSImage *normalIcon, *offlineIcon;
@property(nonatomic, strong) NSMenuItem *info, *login, *urlItem, *retry, *review;
@property(nonatomic, copy) NSString *endpoint;
@property(nonatomic) BOOL installed, showRequested, loginFailed, reviewRequested, retryRequested, quitRequested;
@property(nonatomic, copy) NSString *savedFrame;
@end

static LinetapMenu *gatewayMenu;
static BOOL loginLaunch;

static BOOL isLoginLaunch(NSAppleEventDescriptor *event) {
    return event.eventID == kAEOpenApplication &&
        [event paramDescriptorForKeyword:keyAEPropData].enumCodeValue == keyAELaunchedAsLogInItem;
}

void linetap_macos_observe_launch(void) {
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
    if (![bundle.bundleIdentifier isEqualToString:@"io.linetap.app"]) return NO;
    NSString *parent = bundle.bundlePath.stringByResolvingSymlinksInPath.stringByDeletingLastPathComponent;
    NSString *userApps = [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"];
    return [parent isEqualToString:@"/Applications"] ||
        [parent hasPrefix:@"/Applications/"] ||
        [parent isEqualToString:userApps] ||
        [parent hasPrefix:[userApps stringByAppendingString:@"/"]];
}

@implementation LinetapMenu

- (void)show:(id)sender {
    (void)sender;
    self.showRequested = YES;
    [NSApp unhide:nil];
    [NSApp activate];
    for (NSWindow *window in NSApp.windows) {
        if (![window.title hasPrefix:@"Linetap"]) continue;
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
    if ([window.title hasPrefix:@"Linetap"] && !(window.styleMask & NSWindowStyleMaskFullScreen))
        self.savedFrame = window.stringWithSavedFrame;
}

- (void)restoreFrame:(NSNotification *)note {
    NSWindow *window = note.object;
    if (!self.savedFrame || ![window.title hasPrefix:@"Linetap"]) return;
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
    NSImage *icon = linetap_menu_create_template_icon(NO);
    self.normalIcon = icon;
    self.offlineIcon = linetap_menu_create_template_icon(YES) ?: icon;
    self.item.button.image = icon;
    [self.item.button setAccessibilityLabel:@"Linetap"];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Linetap"];
    menu.autoenablesItems = NO;
    menu.delegate = self;
    self.item.menu = menu;
    self.info = [self add:@"Starting gateway…" action:NULL];
    [menu addItem:NSMenuItem.separatorItem];
    [self add:@"Open Linetap" action:@selector(show:)];
    self.urlItem = [self add:@"Copy MCP URL" action:@selector(copyAddress:)];
    self.urlItem.enabled = NO;
    self.review = [self add:@"Review Server Issue…" action:@selector(reviewIssue:)];
    self.review.hidden = YES;
    self.retry = [self add:@"Retry Gateway" action:@selector(retryGateway:)];
    self.retry.hidden = YES;
    [menu addItem:NSMenuItem.separatorItem];
    self.login = [self add:@"Open at Login" action:@selector(toggleLogin:)];
    [menu addItem:NSMenuItem.separatorItem];
    [self add:@"Quit Linetap" action:@selector(quit:)];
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
    NSString *key = @"LinetapLoginDefaultApplied";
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

int32_t linetap_macos_start_menu(void) {
    @autoreleasepool {
        gatewayMenu = [LinetapMenu new];
        [gatewayMenu install];
        // Ask explicit user consent in Settings / menu bar instead of silently registering SMAppService on launch.
        if (loginLaunch && gatewayMenu.item.button) return 0;
        if (!gatewayMenu.installed && temporaryBundle(NSBundle.mainBundle.bundleURL)) return 4;
        return 1;
    }
}

int32_t linetap_macos_take_menu_command(void) {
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

void linetap_macos_menu_status(const uint8_t *url, size_t len, int32_t state, uint64_t tools) {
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
        gatewayMenu.item.button.toolTip = [@"Linetap · " stringByAppendingString:status];
        gatewayMenu.endpoint = endpoint;
        gatewayMenu.urlItem.enabled = endpoint.length > 0;
        gatewayMenu.urlItem.toolTip = endpoint;
    }
}
