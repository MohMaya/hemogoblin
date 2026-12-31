#import <AppKit/AppKit.h>
#import <ServiceManagement/ServiceManagement.h>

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
    return [parent isEqualToString:@"/Applications"] ||
        [parent isEqualToString:[NSHomeDirectory() stringByAppendingPathComponent:@"Applications"]];
}

@implementation HemoMenu

- (void)show:(id)sender {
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
    [self show:nil];
}

- (void)copyAddress:(id)sender {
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
    self.retryRequested = YES;
}

- (void)quit:(id)sender {
    // With no window, there is no Blood event inbox. Let the desktop loop
    // shut down its workers before exiting in both states.
    self.quitRequested = YES;
}

- (void)quitEvent:(NSAppleEventDescriptor *)event reply:(NSAppleEventDescriptor *)reply {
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
    NSImage *icon = [NSImage imageWithSystemSymbolName:@"point.3.connected.trianglepath.dotted"
                             accessibilityDescription:@"Hemogoblin"];
    if (!icon) icon = [NSImage imageWithSystemSymbolName:@"network" accessibilityDescription:@"Hemogoblin"];
    icon.template = YES;
    self.normalIcon = icon;
    self.offlineIcon = [NSImage imageWithSystemSymbolName:@"exclamationmark.triangle"
                                  accessibilityDescription:@"Hemogoblin needs attention"] ?: icon;
    self.offlineIcon.template = YES;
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
    NSMenu *appMenu = [NSApp.mainMenu itemAtIndex:0].submenu;
    for (NSMenuItem *item in appMenu.itemArray) {
        if ([item.keyEquivalent isEqualToString:@"q"] && item.keyEquivalentModifierMask == NSEventModifierFlagCommand) {
            item.target = self;
            item.action = @selector(quit:);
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
        BOOL attempted = [gatewayMenu applyLoginDefault];
        if (loginLaunch && gatewayMenu.item.button) return 0;
        if (!gatewayMenu.installed && temporaryBundle(NSBundle.mainBundle.bundleURL)) return 4;
        if (!attempted) return 1;
        return SMAppService.mainAppService.status == SMAppServiceStatusEnabled ? 2 : 3;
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
    return show;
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
