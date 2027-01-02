// Exercise the production policy without registering a real login item.
#import <AppKit/AppKit.h>
#import <ServiceManagement/ServiceManagement.h>
#include <assert.h>

static BOOL applied, settingsOpened, failRegistration;
static int registrations;

@interface FakeLogin : NSObject
@property(nonatomic) SMAppServiceStatus status;
@end
@implementation FakeLogin
+ (instancetype)mainAppService {
    static FakeLogin *service;
    if (!service) service = [FakeLogin new];
    return service;
}
+ (void)openSystemSettingsLoginItems { settingsOpened = YES; }
- (BOOL)registerAndReturnError:(NSError **)error {
    registrations++;
    if (failRegistration) return NO;
    self.status = SMAppServiceStatusEnabled;
    return YES;
}
- (BOOL)unregisterAndReturnError:(NSError **)error {
    self.status = SMAppServiceStatusNotRegistered;
    return YES;
}
@end

@interface FakeDefaults : NSObject
@end
@implementation FakeDefaults
+ (instancetype)standardUserDefaults { return [FakeDefaults new]; }
- (BOOL)boolForKey:(NSString *)key { return applied; }
- (void)setBool:(BOOL)value forKey:(NSString *)key { applied = value; }
@end

#define SMAppService FakeLogin
#define NSUserDefaults FakeDefaults
#import "../native/macos_menu.m"

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        assert(temporaryBundle([NSURL fileURLWithPath:@"/private/tmp/AppTranslocation/123/d/Linetap.app"]));
        assert(!temporaryBundle([NSURL fileURLWithPath:@"/usr/bin/true"]));
        if (argc == 3) {
            assert(temporaryBundle([NSURL fileURLWithPath:@(argv[1])]));
            assert(!temporaryBundle([NSURL fileURLWithPath:@(argv[2])]));
            puts("Mounted installer and writable copy distinguished");
        }
        NSAppleEventDescriptor *launch = [NSAppleEventDescriptor
            appleEventWithEventClass:kCoreEventClass eventID:kAEOpenApplication
            targetDescriptor:NSAppleEventDescriptor.currentProcessDescriptor
            returnID:kAutoGenerateReturnID transactionID:kAnyTransactionID];
        assert(!isLoginLaunch(nil) && !isLoginLaunch(launch));
        [launch setParamDescriptor:[NSAppleEventDescriptor descriptorWithEnumCode:keyAELaunchedAsLogInItem]
                       forKeyword:keyAEPropData];
        assert(isLoginLaunch(launch));
        LinetapMenu *menu = [LinetapMenu new];
        FakeLogin *service = FakeLogin.mainAppService;
        assert(![menu applyLoginDefault] && !applied);
        menu.installed = YES;
        assert([menu applyLoginDefault] && applied && registrations == 1);
        assert(service.status == SMAppServiceStatusEnabled);
        [menu toggleLogin:nil];
        assert(service.status == SMAppServiceStatusNotRegistered);
        assert(![menu applyLoginDefault] && registrations == 1);
        [menu toggleLogin:nil];
        assert(service.status == SMAppServiceStatusEnabled && registrations == 2);
        service.status = SMAppServiceStatusNotRegistered; // Removed in System Settings.
        assert(![menu applyLoginDefault] && registrations == 2);
        applied = NO;
        service.status = SMAppServiceStatusRequiresApproval;
        assert(![menu applyLoginDefault] && applied && !settingsOpened);
        [menu toggleLogin:nil];
        assert(settingsOpened && registrations == 2);
        service.status = SMAppServiceStatusNotRegistered;
        applied = settingsOpened = NO;
        failRegistration = YES;
        assert([menu applyLoginDefault] && menu.loginFailed && !settingsOpened);
        assert(![menu applyLoginDefault] && registrations == 3);
        puts("Login default, opt-out, approval and failed registration passed");
    }
}
