#import <Foundation/Foundation.h>
#import <Security/Security.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

static pthread_mutex_t g_linetap_kc_lock = PTHREAD_MUTEX_INITIALIZER;

typedef struct {
    int locked;
    Boolean was_allowed;
} LinetapKeychainGuard;

static void linetap_kc_leave_noninteractive(LinetapKeychainGuard *guard) {
    if (!guard || !guard->locked) {
        return;
    }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    if (guard->was_allowed) {
        (void)SecKeychainSetUserInteractionAllowed(true);
    }
#pragma clang diagnostic pop
    guard->locked = 0;
    guard->was_allowed = false;
    pthread_mutex_unlock(&g_linetap_kc_lock);
}

// Disables process-wide file-based Keychain UI under a mutex and confirms an
// unlocked default keychain exists so fake-HOME, CI, and headless processes
// never pop up macOS "Keychain Not Found" or "Unlock Keychain" dialogs.
// Returns 1 when entered (caller must call linetap_kc_leave_noninteractive), 0 to fall back.
static int linetap_kc_enter_noninteractive(LinetapKeychainGuard *guard) {
    guard->locked = 0;
    guard->was_allowed = false;
    if (pthread_mutex_lock(&g_linetap_kc_lock) != 0) {
        return 0;
    }
    guard->locked = 1;

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    Boolean allowed = false;
    if (SecKeychainGetUserInteractionAllowed(&allowed) != errSecSuccess) {
        linetap_kc_leave_noninteractive(guard);
        return 0;
    }
    guard->was_allowed = allowed;
    if (allowed && SecKeychainSetUserInteractionAllowed(false) != errSecSuccess) {
        guard->was_allowed = false;
        linetap_kc_leave_noninteractive(guard);
        return 0;
    }

    SecKeychainRef defaultKc = NULL;
    OSStatus defStatus = SecKeychainCopyDefault(&defaultKc);
    if (defStatus != errSecSuccess || defaultKc == NULL) {
        if (defaultKc != NULL) {
            CFRelease(defaultKc);
        }
        linetap_kc_leave_noninteractive(guard);
        return 0;
    }
    SecKeychainStatus kcStatus = 0;
    OSStatus st = SecKeychainGetStatus(defaultKc, &kcStatus);
    CFRelease(defaultKc);
    if (st != errSecSuccess || (kcStatus & kSecUnlockStateStatus) == 0) {
        linetap_kc_leave_noninteractive(guard);
        return 0;
    }
#pragma clang diagnostic pop
    return 1;
}

// Returns 1 ONLY when the running binary has a genuine non-ad-hoc Apple/Developer ID
// code signature with a Team Identifier and signing certificate chain.
// Returns 0 on unsigned, ad-hoc signed, or local dev builds so macOS never triggers
// interactive Keychain password dialogs during development or automated tests.
int32_t linetap_keychain_is_signed_release(void) {
    @autoreleasepool {
        SecCodeRef selfCode = NULL;
        if (SecCodeCopySelf(kSecCSDefaultFlags, &selfCode) != errSecSuccess || selfCode == NULL) {
            return 0;
        }
        CFDictionaryRef infoRef = NULL;
        OSStatus status = SecCodeCopySigningInformation(
            (SecStaticCodeRef)selfCode,
            kSecCSSigningInformation,
            &infoRef
        );
        CFRelease(selfCode);
        if (status != errSecSuccess || infoRef == NULL) {
            return 0;
        }

        NSDictionary *info = (__bridge_transfer NSDictionary *)infoRef;
        NSNumber *flagsNum = info[(__bridge NSString *)kSecCodeInfoFlags];
        uint32_t flags = flagsNum ? [flagsNum unsignedIntValue] : 0u;
        if ((flags & kSecCodeSignatureAdhoc) != 0u) {
            return 0;
        }

        NSString *teamId = info[(__bridge NSString *)kSecCodeInfoTeamIdentifier];
        NSString *ident = info[(__bridge NSString *)kSecCodeInfoIdentifier];
        NSArray *certs = info[(__bridge NSString *)kSecCodeInfoCertificates];
        if (![teamId isKindOfClass:[NSString class]] || teamId.length == 0) {
            return 0;
        }
        if (![ident isKindOfClass:[NSString class]] || ident.length == 0) {
            return 0;
        }
        if (![certs isKindOfClass:[NSArray class]] || certs.count == 0) {
            return 0;
        }
        return 1;
    }
}

static NSString *linetap_kc_utf8_string(const uint8_t *bytes, size_t len) {
    if (!bytes || len == 0) return nil;
    return [[NSString alloc] initWithBytes:bytes length:len encoding:NSUTF8StringEncoding];
}

// Stores or updates a secret in the macOS Keychain when running as a signed release.
// Returns 0 on success, -2 when Keychain is disabled (caller should fall back to 0600 file), -1 on error.
int32_t linetap_keychain_set(
    const uint8_t *service,
    size_t service_len,
    const uint8_t *account,
    size_t account_len,
    const uint8_t *secret,
    size_t secret_len
) {
    if (!linetap_keychain_is_signed_release()) {
        return -2;
    }
    @autoreleasepool {
        NSString *svc = linetap_kc_utf8_string(service, service_len);
        NSString *acc = linetap_kc_utf8_string(account, account_len);
        if (!svc || !acc || (secret_len > 0 && !secret)) {
            return -1;
        }
        NSData *val = secret_len > 0
            ? [NSData dataWithBytes:secret length:secret_len]
            : [NSData data];

        LinetapKeychainGuard guard;
        if (!linetap_kc_enter_noninteractive(&guard)) {
            return -2;
        }

        NSDictionary *query = @{
            (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
            (__bridge id)kSecAttrService: svc,
            (__bridge id)kSecAttrAccount: acc,
        };
        NSDictionary *attrs = @{
            (__bridge id)kSecValueData: val,
            (__bridge id)kSecAttrAccessible: (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        };

        OSStatus st = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)attrs);
        if (st == errSecItemNotFound) {
            NSMutableDictionary *addQuery = [query mutableCopy];
            [addQuery addEntriesFromDictionary:attrs];
            st = SecItemAdd((__bridge CFDictionaryRef)addQuery, NULL);
        }
        linetap_kc_leave_noninteractive(&guard);
        return (st == errSecSuccess) ? 0 : -1;
    }
}

// Reads a secret from the macOS Keychain when running as a signed release.
// Returns bytes written (>= 0), -2 when Keychain is disabled, -3 if not found, -1 on error.
int64_t linetap_keychain_get(
    const uint8_t *service,
    size_t service_len,
    const uint8_t *account,
    size_t account_len,
    uint8_t *out,
    uint64_t out_cap
) {
    if (!linetap_keychain_is_signed_release()) {
        return -2;
    }
    @autoreleasepool {
        NSString *svc = linetap_kc_utf8_string(service, service_len);
        NSString *acc = linetap_kc_utf8_string(account, account_len);
        if (!svc || !acc || !out || out_cap == 0) {
            return -1;
        }

        LinetapKeychainGuard guard;
        if (!linetap_kc_enter_noninteractive(&guard)) {
            return -2;
        }

        NSDictionary *query = @{
            (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
            (__bridge id)kSecAttrService: svc,
            (__bridge id)kSecAttrAccount: acc,
            (__bridge id)kSecReturnData: @YES,
            (__bridge id)kSecMatchLimit: (__bridge id)kSecMatchLimitOne,
            (__bridge id)kSecUseAuthenticationUI: (__bridge id)kSecUseAuthenticationUIFail,
        };
        CFTypeRef resultRef = NULL;
        OSStatus st = SecItemCopyMatching((__bridge CFDictionaryRef)query, &resultRef);
        linetap_kc_leave_noninteractive(&guard);
        if (st == errSecItemNotFound) {
            return -3;
        }
        if (st != errSecSuccess || resultRef == NULL) {
            return -1;
        }
        NSData *data = (__bridge_transfer NSData *)resultRef;
        if (![data isKindOfClass:[NSData class]]) {
            return -1;
        }
        if ((uint64_t)data.length > out_cap) {
            return -1;
        }
        if (data.length > 0) {
            memcpy(out, data.bytes, data.length);
        }
        return (int64_t)data.length;
    }
}

// Deletes a secret from the macOS Keychain when running as a signed release.
// Returns 0 on success (including not found), -2 when Keychain is disabled, -1 on error.
int32_t linetap_keychain_delete(
    const uint8_t *service,
    size_t service_len,
    const uint8_t *account,
    size_t account_len
) {
    if (!linetap_keychain_is_signed_release()) {
        return -2;
    }
    @autoreleasepool {
        NSString *svc = linetap_kc_utf8_string(service, service_len);
        NSString *acc = linetap_kc_utf8_string(account, account_len);
        if (!svc || !acc) {
            return -1;
        }

        LinetapKeychainGuard guard;
        if (!linetap_kc_enter_noninteractive(&guard)) {
            return -2;
        }

        NSDictionary *query = @{
            (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
            (__bridge id)kSecAttrService: svc,
            (__bridge id)kSecAttrAccount: acc,
        };
        OSStatus st = SecItemDelete((__bridge CFDictionaryRef)query);
        linetap_kc_leave_noninteractive(&guard);
        return (st == errSecSuccess || st == errSecItemNotFound) ? 0 : -1;
    }
}
