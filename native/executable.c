#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif

#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif

// argv[0] can be a bare name, or an alias chosen by a launcher. Ask the OS
// which file is actually running before generating a command for another app.
uint64_t linetap_executable_path(uint8_t *out, uint64_t capacity) {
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
int32_t linetap_is_executable(const uint8_t *path, uint64_t len) {
    char file[PATH_MAX];
    if (!path || !len || len >= sizeof(file) || memchr(path, 0, len)) return 0;
    memcpy(file, path, len);
    file[len] = 0;
    struct stat status;
    return stat(file, &status) == 0 && S_ISREG(status.st_mode) && access(file, X_OK) == 0;
}

static bool linetap_path_contains_entry(const char *acc, size_t acc_len, const char *seg, size_t seg_len) {
    if (seg_len == 0) return true;
    size_t pos = 0;
    while (pos < acc_len) {
        size_t end = pos;
        while (end < acc_len && acc[end] != ':') {
            end++;
        }
        size_t cur_len = end - pos;
        if (cur_len == seg_len && memcmp(acc + pos, seg, seg_len) == 0) {
            return true;
        }
        pos = (end < acc_len) ? (end + 1) : acc_len;
    }
    return false;
}

static void linetap_path_append_unique(char *acc, size_t *acc_len, size_t cap, const char *seg, size_t seg_len) {
    while (seg_len > 1 && seg[seg_len - 1] == '/') {
        seg_len--;
    }
    if (seg_len == 0 || memchr(seg, '\n', seg_len) != NULL || memchr(seg, '\r', seg_len) != NULL) {
        return;
    }
    if (linetap_path_contains_entry(acc, *acc_len, seg, seg_len)) {
        return;
    }
    size_t need = (*acc_len > 0 ? 1 : 0) + seg_len;
    if (*acc_len + need >= cap) {
        return;
    }
    if (*acc_len > 0) {
        acc[(*acc_len)++] = ':';
    }
    memcpy(acc + *acc_len, seg, seg_len);
    *acc_len += seg_len;
    acc[*acc_len] = '\0';
}

static void linetap_path_merge_colon_list(char *acc, size_t *acc_len, size_t cap, const char *list, size_t list_len) {
    if (!list || list_len == 0) return;
    size_t pos = 0;
    while (pos < list_len) {
        size_t end = pos;
        while (end < list_len && list[end] != ':') {
            end++;
        }
        if (end > pos) {
            linetap_path_append_unique(acc, acc_len, cap, list + pos, end - pos);
        }
        pos = (end < list_len) ? (end + 1) : list_len;
    }
}

static int64_t linetap_monotonic_ms(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_MONOTONIC, &ts) != 0) {
        return 0;
    }
    return (int64_t)ts.tv_sec * 1000 + (int64_t)(ts.tv_nsec / 1000000);
}

static size_t linetap_probe_login_shell_path(char *dst, size_t dst_cap, uint32_t timeout_ms) {
    if (timeout_ms == 0 || dst_cap < 2) {
        return 0;
    }
    if (timeout_ms > 5000) {
        timeout_ms = 5000;
    }

    const char *shell = getenv("SHELL");
    struct stat sh_st;
    if (!shell || shell[0] != '/' || stat(shell, &sh_st) != 0 || !S_ISREG(sh_st.st_mode) || access(shell, X_OK) != 0) {
#ifdef __APPLE__
        shell = "/bin/zsh";
#else
        shell = "/bin/sh";
#endif
    }

    int pipefd[2];
    if (pipe(pipefd) != 0) {
        return 0;
    }
    (void)fcntl(pipefd[0], F_SETFD, FD_CLOEXEC);
    (void)fcntl(pipefd[1], F_SETFD, FD_CLOEXEC);

    pid_t pid = fork();
    if (pid < 0) {
        close(pipefd[0]);
        close(pipefd[1]);
        return 0;
    }
    if (pid == 0) {
        // Child: isolate session/process group so interactive shell cannot grab TTY.
        (void)setsid();
        int devnull = open("/dev/null", O_RDWR);
        if (devnull >= 0) {
            (void)dup2(devnull, STDIN_FILENO);
            (void)dup2(devnull, STDERR_FILENO);
            if (devnull > STDERR_FILENO) {
                close(devnull);
            }
        }
        (void)dup2(pipefd[1], STDOUT_FILENO);
        close(pipefd[0]);
        close(pipefd[1]);

        const char *cmd = "printf '__LINETAP_PATH_BEGIN__%s__LINETAP_PATH_END__' \"$PATH\"";
        char *const argv[] = { (char *)shell, "-ilc", (char *)cmd, NULL };
        execv(shell, argv);
        _exit(127);
    }

    close(pipefd[1]);
    int fl = fcntl(pipefd[0], F_GETFL, 0);
    if (fl >= 0) {
        (void)fcntl(pipefd[0], F_SETFL, fl | O_NONBLOCK);
    }

    char raw[16384];
    size_t raw_len = 0;
    int64_t deadline = linetap_monotonic_ms() + (int64_t)timeout_ms;
    bool timed_out = false;

    for (;;) {
        int64_t now = linetap_monotonic_ms();
        int64_t rem = deadline - now;
        if (rem <= 0) {
            timed_out = true;
            break;
        }
        struct pollfd pfd;
        pfd.fd = pipefd[0];
        pfd.events = POLLIN;
        pfd.revents = 0;
        int pr = poll(&pfd, 1, (int)rem);
        if (pr < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (pr == 0) {
            timed_out = true;
            break;
        }
        if (pfd.revents & (POLLIN | POLLHUP | POLLERR)) {
            while (raw_len + 1 < sizeof(raw)) {
                ssize_t r = read(pipefd[0], raw + raw_len, sizeof(raw) - 1 - raw_len);
                if (r > 0) {
                    raw_len += (size_t)r;
                } else if (r == 0) {
                    goto done_reading;
                } else {
                    if (errno == EINTR) continue;
                    if (errno == EAGAIN || errno == EWOULDBLOCK) break;
                    goto done_reading;
                }
            }
            if (raw_len + 1 >= sizeof(raw)) {
                break;
            }
        }
    }

done_reading:
    close(pipefd[0]);
    if (timed_out) {
        // Kill entire process group started by setsid() in child.
        (void)kill(-pid, SIGKILL);
        (void)kill(pid, SIGKILL);
    }
    int status = 0;
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}

    raw[raw_len] = '\0';
    const char *start_marker = "__LINETAP_PATH_BEGIN__";
    const char *end_marker = "__LINETAP_PATH_END__";
    const char *s = strstr(raw, start_marker);
    if (!s) return 0;
    s += strlen(start_marker);
    const char *e = strstr(s, end_marker);
    if (!e || e <= s) return 0;

    size_t len = (size_t)(e - s);
    if (len >= dst_cap) {
        len = dst_cap - 1;
    }
    memcpy(dst, s, len);
    dst[len] = '\0';
    return len;
}

static pthread_mutex_t g_linetap_login_path_mu = PTHREAD_MUTEX_INITIALIZER;
static bool g_linetap_login_path_cached = false;
static char g_linetap_login_path_buf[16384];
static size_t g_linetap_login_path_len = 0;

static size_t linetap_get_cached_login_shell_path(char *dst, size_t dst_cap, uint32_t timeout_ms) {
    if (timeout_ms == 0 || dst_cap < 2) {
        return 0;
    }
    pthread_mutex_lock(&g_linetap_login_path_mu);
    if (!g_linetap_login_path_cached) {
        g_linetap_login_path_len = linetap_probe_login_shell_path(
            g_linetap_login_path_buf,
            sizeof(g_linetap_login_path_buf),
            timeout_ms
        );
        g_linetap_login_path_cached = true;
    }
    size_t len = g_linetap_login_path_len;
    if (len >= dst_cap) {
        len = dst_cap - 1;
    }
    if (len > 0) {
        memcpy(dst, g_linetap_login_path_buf, len);
    }
    dst[len] = '\0';
    pthread_mutex_unlock(&g_linetap_login_path_mu);
    return len;
}

// Resolves the user's login-shell PATH (with `timeout_ms` timeout; pass 0 to skip shell probe)
// and merges standard macOS/Linux developer tool directories without duplicates.
// Returns the number of bytes written to `out` (0 on invalid buffer).
uint64_t linetap_resolve_login_shell_path(uint8_t *out, uint64_t capacity, uint32_t timeout_ms) {
    if (!out || capacity < 2) return 0;
    size_t cap = (capacity > 65536) ? 65536 : (size_t)capacity;
    char *acc = (char *)malloc(cap);
    if (!acc) return 0;
    size_t acc_len = 0;
    acc[0] = '\0';

    // 1. Login-shell PATH (cached once per process when timeout_ms > 0).
    if (timeout_ms > 0) {
        char shell_path[16384];
        size_t slen = linetap_get_cached_login_shell_path(shell_path, sizeof(shell_path), timeout_ms);
        if (slen > 0) {
            linetap_path_merge_colon_list(acc, &acc_len, cap, shell_path, slen);
        }
    }

    // 2. Current process PATH.
    const char *cur_path = getenv("PATH");
    if (cur_path) {
        linetap_path_merge_colon_list(acc, &acc_len, cap, cur_path, strlen(cur_path));
    }

    // 3. Standard user shims and package manager directories.
    const char *home = getenv("HOME");
    if (home && home[0] == '/') {
        const char *home_dirs[] = {
            ".local/bin",
            ".mise/shims",
            ".asdf/shims",
            ".volta/bin",
            ".bun/bin",
            ".cargo/bin",
            ".pyenv/shims",
        };
        for (size_t i = 0; i < sizeof(home_dirs) / sizeof(home_dirs[0]); i++) {
            char dir_buf[PATH_MAX];
            int n = snprintf(dir_buf, sizeof(dir_buf), "%s/%s", home, home_dirs[i]);
            if (n > 0 && (size_t)n < sizeof(dir_buf)) {
                linetap_path_append_unique(acc, &acc_len, cap, dir_buf, (size_t)n);
            }
        }
    }

    // 4. Standard Homebrew & POSIX system directories.
    const char *sys_dirs[] = {
        "/opt/homebrew/bin",
        "/opt/homebrew/sbin",
        "/usr/local/bin",
        "/usr/bin",
        "/bin",
        "/usr/sbin",
        "/sbin",
    };
    for (size_t i = 0; i < sizeof(sys_dirs) / sizeof(sys_dirs[0]); i++) {
        linetap_path_append_unique(acc, &acc_len, cap, sys_dirs[i], strlen(sys_dirs[i]));
    }

    memcpy(out, acc, acc_len);
    free(acc);
    return (uint64_t)acc_len;
}

static int linetap_mkdir_parents_0755(const char *path) {
    char buf[PATH_MAX];
    const char *slash = strrchr(path, '/');
    if (!slash || slash == path) return 0;
    size_t len = (size_t)(slash - path);
    if (len >= sizeof(buf)) return -1;
    memcpy(buf, path, len);
    buf[len] = '\0';

    for (size_t i = 1; i < len; i++) {
        if (buf[i] == '/') {
            buf[i] = '\0';
            if (mkdir(buf, (mode_t)0755) != 0 && errno != EEXIST) return -1;
            buf[i] = '/';
        }
    }
    if (mkdir(buf, (mode_t)0755) != 0 && errno != EEXIST) return -1;
    return 0;
}

// Atomically installs a symlink at `link_path` pointing to `target`.
// If `link_path` already exists as a non-symlink file and `force == 0`, returns -2.
// Returns 0 on success, -1 on IO error, -2 if blocked by existing regular file.
int32_t linetap_install_cli_symlink(
    const uint8_t *target,
    size_t target_len,
    const uint8_t *link_path,
    size_t link_path_len,
    int32_t force
) {
    if (!target || target_len == 0 || target_len >= PATH_MAX || memchr(target, '\0', target_len)) {
        return -1;
    }
    if (!link_path || link_path_len == 0 || link_path_len >= PATH_MAX - 32 || memchr(link_path, '\0', link_path_len)) {
        return -1;
    }

    char tgt[PATH_MAX];
    char dst[PATH_MAX];
    memcpy(tgt, target, target_len);
    tgt[target_len] = '\0';
    memcpy(dst, link_path, link_path_len);
    dst[link_path_len] = '\0';

    if (linetap_mkdir_parents_0755(dst) != 0) {
        return -1;
    }

    struct stat st;
    if (lstat(dst, &st) == 0) {
        if (!S_ISLNK(st.st_mode)) {
            if (S_ISDIR(st.st_mode)) return -1;
            if (!force) return -2;
        }
    }

    char tmp[PATH_MAX];
    int n = snprintf(tmp, sizeof(tmp), "%s.tmp.%ld", dst, (long)getpid());
    if (n < 0 || (size_t)n >= sizeof(tmp)) {
        return -1;
    }
    (void)unlink(tmp);
    if (symlink(tgt, tmp) != 0) {
        return -1;
    }
    if (rename(tmp, dst) != 0) {
        (void)unlink(tmp);
        return -1;
    }
    return 0;
}
