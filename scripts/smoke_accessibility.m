// Compiled only into the disposable test build by smoke_accessibility.py.
// These are the actual AppKit elements exported by the running window.
static id control(id node, NSString *role, NSString *name, int depth) {
    if (!node || depth > 24) return nil;
    if ([[node accessibilityRole] isEqual:role] &&
        ([[node accessibilityTitle] isEqual:name] || [[node accessibilityLabel] isEqual:name])) {
        return node;
    }
    for (id child in [node accessibilityChildren]) {
        id hit = control(child, role, name, depth + 1);
        if (hit) return hit;
    }
    return nil;
}

static NSView *gatewayWindow(void) {
    for (NSWindow *w in NSApp.windows) {
        if ([w.title hasPrefix:@"Hemogoblin"]) return w.contentView;
    }
    return nil;
}

// The client signals when it has read the original tool list. Activate the
// work switch once, then let the client verify the change on the same session.
static void check_tool_switch(void) {
    __block BOOL pressed = NO;
    __block BOOL verified = NO;
    __block int stage = 0;
    __block NSRect expected;
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        NSView *root = gatewayWindow();
        NSWindow *window = root.window;
        NSMenu *menu = gatewayMenu.item.menu;
        NSInteger open = [menu indexOfItemWithTitle:@"Open Hemogoblin"];
        if (open < 0 || !gatewayMenu.item.button.image || !gatewayMenu.item.visible) exit(10);
        if (stage == 0) {
            if (window.visible || gatewayMenu.installed) exit(11);
            if (root || ![gatewayMenu.info.title containsString:@"2 tools"]) return;
            if (!gatewayMenu.urlItem.enabled || ![gatewayMenu.endpoint hasSuffix:@"/mcp"]) exit(12);
            [NSFileManager.defaultManager createFileAtPath:@"login-hidden" contents:nil attributes:nil];
            [menu performActionForItemAtIndex:open];
            stage = 1;
            return;
        }
        if (stage == 2) {
            if (root) return;
            [NSFileManager.defaultManager createFileAtPath:@"window-hidden" contents:nil attributes:nil];
            stage = 3;
        }
        if (stage == 3) {
            if (window.visible) exit(13);
            if (![NSFileManager.defaultManager fileExistsAtPath:@"background-done"]) return;
            [menu performActionForItemAtIndex:open];
            stage = 4;
            return;
        }
        if (stage == 5) {
            if (root) return;
            NSAppleEventDescriptor *event = [NSAppleEventDescriptor
                appleEventWithEventClass:kCoreEventClass eventID:kAEReopenApplication
                targetDescriptor:NSAppleEventDescriptor.currentProcessDescriptor
                returnID:kAutoGenerateReturnID transactionID:kAnyTransactionID];
            NSError *error = nil;
            [event sendEventWithOptions:NSAppleEventSendNoReply timeout:2 error:&error];
            if (error) exit(14);
            stage = 6;
            return;
        }
        if (!window.visible) return;
        id work = control(root, @"AXCheckBox", @"Enable work__lookup_0", 0);
        id personal = control(root, @"AXCheckBox", @"Enable personal__lookup_0", 0);
        if (!work || !personal) {
            [control(root, @"AXButton", @"Tools & Context 2", 0) accessibilityPerformPress];
            return;
        }
        if (![[personal accessibilityValue] isEqual:@1] ||
            control(root, @"AXCheckBox", @"Enable work__lookup_1", 0)) exit(2);
        if (!pressed) {
            if (![[work accessibilityValue] isEqual:@1]) exit(3);
            if ([NSFileManager.defaultManager fileExistsAtPath:@"client-ready"]) {
                pressed = [work accessibilityPerformPress];
            }
        } else if (!verified && [[work accessibilityValue] isEqual:@0]) {
            verified = [NSFileManager.defaultManager createFileAtPath:@"switch-off" contents:nil attributes:nil];
        } else if (verified && [NSFileManager.defaultManager fileExistsAtPath:@"client-done"]) {
            if (stage == 1) {
                if (![gatewayMenu.info.title containsString:@"1 tool"]) return;
                NSRect frame = window.frame;
                frame.origin.x += 12;
                frame.size.width -= 24;
                [window setFrame:frame display:YES];
                expected = window.frame;
                [window performClose:nil];
                stage = 2;
            } else if (stage == 4) {
                // Two calls before close and two while hidden. The rejected
                // filtered tool never reached the upstream.
                if (!control(root, @"AXButton", @"Inspector 4", 0)) return;
                if (!NSEqualRects(expected, window.frame)) {
                    NSLog(@"Frame mismatch %@ vs %@", NSStringFromRect(expected), NSStringFromRect(window.frame));
                    exit(15);
                }
                [window performClose:nil];
                stage = 5;
            } else if (stage == 6) {
                [timer invalidate];
                [menu performActionForItemAtIndex:[menu indexOfItemWithTitle:@"Quit Hemogoblin"]];
            }
        }
    }];
}

static void check_port_recovery(void) {
    NSString *mode = [NSString stringWithUTF8String:getenv("HEMO_TEST_PORT")];
    BOOL background = [mode isEqual:@"menu"];
    __block BOOL requested = NO;
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        NSFileManager *files = NSFileManager.defaultManager;
        NSView *root = gatewayWindow();
        if (!root && !background) return;
        if (background && root.window.visible) exit(30);
        if ([gatewayMenu.info.title containsString:@"Retrying"] && [mode isEqual:@"auto"]) {
            if (gatewayMenu.urlItem.enabled || !gatewayMenu.retry.hidden) exit(31);
            [files createFileAtPath:@"release" contents:nil attributes:nil];
        }
        if (!gatewayMenu.retry.hidden && !requested) {
            if (gatewayMenu.urlItem.enabled || [mode isEqual:@"auto"]) exit(32);
            id button = control(root, @"AXButton", @"Retry gateway", 0);
            if (!background && !button) return;
            [files createFileAtPath:@"release" contents:nil attributes:nil];
            if (![files fileExistsAtPath:@"released"]) return;
            if (background) {
                NSMenu *menu = gatewayMenu.item.menu;
                [menu performActionForItemAtIndex:[menu indexOfItemWithTitle:@"Retry Gateway"]];
            } else if (![button accessibilityPerformPress]) {
                exit(33);
            }
            requested = YES;
        }
        if ([files fileExistsAtPath:@"called"] && gatewayMenu.urlItem.enabled) {
            if (!gatewayMenu.retry.hidden || gatewayMenu.urlItem.hidden) exit(34);
            if (![mode isEqual:@"auto"] && !requested) exit(35);
            [timer invalidate];
            if (background) {
                NSAppleEventDescriptor *event = [NSAppleEventDescriptor
                    appleEventWithEventClass:kCoreEventClass eventID:kAEQuitApplication
                    targetDescriptor:NSAppleEventDescriptor.currentProcessDescriptor
                    returnID:kAutoGenerateReturnID transactionID:kAnyTransactionID];
                NSError *error = nil;
                [event sendEventWithOptions:NSAppleEventSendNoReply timeout:2 error:&error];
                if (error) exit(36);
            } else {
                NSMenu *appMenu = [NSApp.mainMenu itemAtIndex:0].submenu;
                for (NSMenuItem *item in appMenu.itemArray) {
                    if ([item.keyEquivalent isEqualToString:@"q"]) {
                        [appMenu performActionForItemAtIndex:[appMenu indexOfItem:item]];
                        return;
                    }
                }
                exit(37);
            }
        }
    }];
}

static void check_server_issue(void) {
    __block int stage = 0;
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        NSView *root = gatewayWindow();
        NSMenu *menu = gatewayMenu.item.menu;
        NSInteger review = [menu indexOfItemWithTitle:@"Review Server Issue…"];
        if (stage == 0) {
            if (review < 0 || [menu itemAtIndex:review].hidden || root) return;
            if (!gatewayMenu.urlItem.enabled || !gatewayMenu.retry.hidden ||
                ![gatewayMenu.info.title containsString:@"1 tool"] ||
                gatewayMenu.item.button.image != gatewayMenu.offlineIcon) exit(40);
            [menu performActionForItemAtIndex:review];
            stage++;
        } else if (stage == 1) {
            id retry = control(root, @"AXButton", @"Retry", 0);
            if (!retry || !control(root, @"AXCheckBox", @"Enable work", 0)) return;
            if (![NSFileManager.defaultManager createSymbolicLinkAtPath:@"restored"
                withDestinationPath:@(getenv("HEMO_TEST_ISSUE")) error:nil]) exit(41);
            if (![retry accessibilityPerformPress]) exit(42);
            stage++;
        } else if ([gatewayMenu.info.title containsString:@"2 tools"]) {
            if (![menu itemAtIndex:review].hidden || gatewayMenu.item.button.image != gatewayMenu.normalIcon) exit(43);
            [timer invalidate];
            [menu performActionForItemAtIndex:[menu indexOfItemWithTitle:@"Quit Hemogoblin"]];
        }
    }];
}

static void check_account(void) {
    __block int stage = 0, ticks = 0;
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        NSView *root = gatewayWindow();
        if (++ticks > 140) {
            fprintf(stderr, "Account timeout at stage %d\n", stage);
            exit(51);
        }
        if (stage == 2) {
            id field = control(root, @"AXTextField", @"Account label", 0);
            if (![field isAccessibilityFocused]) return;
            id responder = root.window.firstResponder;
            if (![responder conformsToProtocol:@protocol(NSTextInputClient)]) return;
            [(id<NSTextInputClient>)responder insertText:@"Work" replacementRange:NSMakeRange(NSNotFound, 0)];
        } else if (stage == 4) {
            if (!control(root, @"AXButton", @"Copy sign-in link", 0)) return;
            if (![control(root, @"AXButton", @"Cancel sign-in", 0) accessibilityPerformPress]) return;
        } else if (stage == 7) {
            if (![NSFileManager.defaultManager fileExistsAtPath:@"copied"]) return;
            [root.window performClose:nil];
        } else if (stage == 8) {
            if (root) return;
            [NSFileManager.defaultManager createFileAtPath:@"closed" contents:nil attributes:nil];
        } else if (stage == 9) {
            if (![NSFileManager.defaultManager fileExistsAtPath:@"verified"]) return;
            if (root || ![gatewayMenu.info.title containsString:@"2 tools"]) return;
            [timer invalidate];
            [gatewayMenu quit:nil];
        } else {
            NSArray *names = @[@"Servers 1/1", @"+ Add account", @"", @"Get sign-in link",
                               @"", @"Get sign-in link", @"Copy sign-in link"];
            if (![control(root, @"AXButton", names[stage], 0) accessibilityPerformPress]) return;
        }
        stage++;
    }];
}

static void check_dialogs(void) {
    if (getenv("HEMO_TEST_ACCOUNT")) {
        check_account();
        return;
    }
    if (getenv("HEMO_TEST_OPENCODE")) {
        loginLaunch = YES;
        [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
            if (gatewayWindow().window.visible || gatewayMenu.installed) exit(53);
            if (gatewayWindow() || !gatewayMenu.item.visible || !gatewayMenu.urlItem.enabled) return;
            [NSFileManager.defaultManager createFileAtPath:@"login-ready" contents:nil attributes:nil];
            [timer invalidate];
        }];
        return;
    }
    if (getenv("HEMO_TEST_WIFI")) return;
    if (getenv("HEMO_TEST_ISSUE")) {
        check_server_issue();
        return;
    }
    if (getenv("HEMO_TEST_PORT")) {
        check_port_recovery();
        return;
    }
    if (getenv("HEMO_TEST_SWITCH")) {
        check_tool_switch();
        return;
    }
    // Expected focus after the preceding action, then the next button to press.
    NSArray *steps = @[
        @[@"", @"", @"Copy configuration"],
        @[@"", @"", @"stdio"],
        @[@"", @"", @"Copy configuration"],
        @[@"", @"", @"Claude"],
        @[@"", @"", @"Copy configuration"],
        @[@"", @"", @"Servers 0/2"],
        @[@"", @"", @"+ Add account"],
        @[@"AXTextField", @"Account label", @"Continue in browser"],
        @[@"AXTextField", @"Account label. Enter a label like Work or Personal.", @"Cancel"],
        @[@"AXButton", @"+ Add account", @"Add Server"],
        @[@"AXTextField", @"Server ID", @"Add Server"],
        @[@"AXTextField", @"Server ID. Server ID is required.", @"Cancel"],
        @[@"AXButton", @"Add Server", @"Search… ⌘K"],
        @[@"AXTextField", @"Search accounts, servers, tools or pages", @"Close Quick Find"],
        @[@"AXButton", @"Search… ⌘K", @""],
    ];
    __block NSUInteger index = 0;
    __block NSUInteger attempts = 0;
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer) {
        NSArray *step = steps[index];
        if (++attempts > 50) {
            fprintf(stderr, "Accessibility timeout at step %lu: %s\n", (unsigned long)index, step.description.UTF8String);
            exit(1);
        }
        NSView *root = gatewayWindow();
        if (!root) return;
        if ([step[0] length]) {
            id focused = control(root, step[0], step[1], 0);
            if (![focused isAccessibilityFocused]) return;
            if ([step[0] isEqual:@"AXTextField"] && control(root, @"AXButton", @"Servers 0/2", 0)) {
                fprintf(stderr, "The background is still reachable from a dialog.\n");
                exit(1);
            }
        }
        if (![step[2] length]) {
            [timer invalidate];
            puts("Native dialog accessibility passed");
            exit(0);
        }
        id button = control(root, @"AXButton", step[2], 0);
        if (![button accessibilityPerformPress]) return;
        index++;
        attempts = 0;
    }];
}
