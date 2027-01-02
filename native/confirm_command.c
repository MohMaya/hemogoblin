#define _GNU_SOURCE
#include <stdint.h>
#include <stdatomic.h>
#include <string.h>

#ifdef __APPLE__
#include <CoreFoundation/CFUserNotification.h>
#include <CoreFoundation/CFString.h>

static int32_t confirm(const uint8_t *text, size_t length) {
    CFStringRef detail = CFStringCreateWithBytes(NULL, text, length, kCFStringEncodingUTF8, false);
    if (!detail) return 0;
    CFOptionFlags response = kCFUserNotificationCancelResponse;
    SInt32 error = CFUserNotificationDisplayAlert(30, kCFUserNotificationCautionAlertLevel,
        NULL, NULL, NULL, CFSTR("Run this Google Cloud command?"), detail,
        CFSTR("Cancel"), CFSTR("Run once"), NULL, &response);
    CFRelease(detail);
    return error == 0 && response == kCFUserNotificationAlternateResponse;
}
#elif defined(__linux__)
#include <errno.h>
#include <fcntl.h>
#include <spawn.h>
#include <sys/wait.h>
#include <unistd.h>

// Keep command arguments off the process list. The entire bounded message
// fits in an empty pipe before spawn. No shell, markup or editable input.
static int32_t confirm(const uint8_t *text, size_t length) {
    int fds[2];
    if (pipe2(fds, O_CLOEXEC) != 0) return 0;
    int written = write(fds[1], text, length) == (ssize_t)length;
    close(fds[1]);
    posix_spawn_file_actions_t actions;
    if (!written || posix_spawn_file_actions_init(&actions) != 0) {
        close(fds[0]);
        return 0;
    }
    char *args[] = {"/usr/bin/zenity", "--text-info", "--timeout=30", "--width=600",
        "--title=Review Google Cloud command", "--checkbox=Run this command once",
        "--ok-label=Run once", NULL};
    pid_t pid;
    int error = posix_spawn_file_actions_adddup2(&actions, fds[0], STDIN_FILENO);
    if (!error) error = posix_spawn(&pid, args[0], &actions, NULL, args, environ);
    posix_spawn_file_actions_destroy(&actions);
    close(fds[0]);
    if (error) return 0;
    int status;
    pid_t child;
    do { child = waitpid(pid, &status, 0); } while (child < 0 && errno == EINTR);
    return child == pid && WIFEXITED(status) && WEXITSTATUS(status) == 0;
}
#else
static int32_t confirm(const uint8_t *text, size_t length) { return 0; }
#endif

// Fail closed when there is no local dialog, another prompt is open, or
// the command cannot fit in the review surface. Never approve a truncated preview.
int32_t linetap_confirm_cloud_command(const uint8_t *text, uint64_t length) {
    static atomic_flag showing = ATOMIC_FLAG_INIT;
    if (!text || !length || length > 1024 || memchr(text, 0, length)) return 0;
    if (atomic_flag_test_and_set(&showing)) return 0;
    int32_t allowed = confirm(text, (size_t)length);
    atomic_flag_clear(&showing);
    return allowed;
}
