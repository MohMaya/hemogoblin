#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <string.h>
#include <limits.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif

// argv[0] can be a bare name, or an alias chosen by a launcher. Ask the OS
// which file is actually running before generating a command for another app.
uint64_t hemo_executable_path(uint8_t *out, uint64_t capacity) {
    if (!out || capacity < 2 || capacity > UINT32_MAX) return 0;
#ifdef __APPLE__
    uint32_t size = (uint32_t)capacity;
    if (_NSGetExecutablePath((char *)out, &size) != 0) return 0;
    return strlen((char *)out);
#elif defined(__linux__)
    ssize_t size = readlink("/proc/self/exe", (char *)out, capacity);
    return size > 0 && (uint64_t)size < capacity ? (uint64_t)size : 0;
#else
    return 0;
#endif
}

// Follow symlinks (Homebrew shims), skipping directories and non-executable
// files just as a process PATH search does. No login shell is run.
int32_t hemo_is_executable(const uint8_t *path, uint64_t len) {
    char file[PATH_MAX];
    if (!path || !len || len >= sizeof(file) || memchr(path, 0, len)) return 0;
    memcpy(file, path, len);
    file[len] = 0;
    struct stat status;
    return stat(file, &status) == 0 && S_ISREG(status.st_mode) && access(file, X_OK) == 0;
}
