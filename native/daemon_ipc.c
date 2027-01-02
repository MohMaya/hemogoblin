#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif
#ifdef __APPLE__
#ifndef _DARWIN_C_SOURCE
#define _DARWIN_C_SOURCE 1
#endif
#endif
#ifdef __linux__
#ifndef _GNU_SOURCE
#define _GNU_SOURCE 1
#endif
#endif

#include "daemon_ipc.h"

#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

// ============================================================================
// Signal handling
// ============================================================================

static volatile sig_atomic_t g_linetap_stop_signal = 0;

static void linetap_on_stop_signal(int sig) {
    g_linetap_stop_signal = (sig_atomic_t)(sig != 0 ? sig : 1);
}

void linetap_ipc_install_signal_handlers(void) {
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = linetap_on_stop_signal;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = 0; // Do not set SA_RESTART so blocking polls wake immediately.
    (void)sigaction(SIGINT, &sa, NULL);
    (void)sigaction(SIGTERM, &sa, NULL);

    struct sigaction sp;
    memset(&sp, 0, sizeof(sp));
    sp.sa_handler = SIG_IGN;
    sigemptyset(&sp.sa_mask);
    (void)sigaction(SIGPIPE, &sp, NULL);
}

int32_t linetap_ipc_stop_signal_received(void) {
    return (int32_t)g_linetap_stop_signal;
}

void linetap_ipc_reset_stop_signal(void) {
    g_linetap_stop_signal = 0;
}

// ============================================================================
// Self-contained SHA-256 (for long config_dir socket-path hashing)
// ============================================================================

static const uint32_t LINETAP_SHA256_K[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffaU, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

static inline uint32_t linetap_rotr32(uint32_t x, uint32_t n) {
    return (x >> n) | (x << (32u - n));
}

static void linetap_sha256_compress(uint32_t state[8], const uint8_t block[64]) {
    uint32_t w[64];
    for (int i = 0; i < 16; i++) {
        w[i] = ((uint32_t)block[i * 4] << 24)
             | ((uint32_t)block[i * 4 + 1] << 16)
             | ((uint32_t)block[i * 4 + 2] << 8)
             | (uint32_t)block[i * 4 + 3];
    }
    for (int i = 16; i < 64; i++) {
        uint32_t s0 = linetap_rotr32(w[i - 15], 7) ^ linetap_rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
        uint32_t s1 = linetap_rotr32(w[i - 2], 17) ^ linetap_rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    uint32_t a = state[0], b = state[1], c = state[2], d = state[3];
    uint32_t e = state[4], f = state[5], g = state[6], h = state[7];
    for (int i = 0; i < 64; i++) {
        uint32_t S1 = linetap_rotr32(e, 6) ^ linetap_rotr32(e, 11) ^ linetap_rotr32(e, 25);
        uint32_t ch = (e & f) ^ ((~e) & g);
        uint32_t temp1 = h + S1 + ch + LINETAP_SHA256_K[i] + w[i];
        uint32_t S0 = linetap_rotr32(a, 2) ^ linetap_rotr32(a, 13) ^ linetap_rotr32(a, 22);
        uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
        uint32_t temp2 = S0 + maj;
        h = g; g = f; f = e; e = d + temp1;
        d = c; c = b; b = a; a = temp1 + temp2;
    }
    state[0] += a; state[1] += b; state[2] += c; state[3] += d;
    state[4] += e; state[5] += f; state[6] += g; state[7] += h;
}

static void linetap_sha256(const uint8_t *data, size_t len, uint8_t out[32]) {
    uint32_t state[8] = {
        0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
        0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u
    };
    size_t pos = 0;
    while (pos + 64 <= len) {
        linetap_sha256_compress(state, data + pos);
        pos += 64;
    }
    uint8_t tail[128];
    memset(tail, 0, sizeof(tail));
    size_t rem = len - pos;
    if (rem > 0) {
        memcpy(tail, data + pos, rem);
    }
    tail[rem] = 0x80u;
    size_t total_blocks = (rem + 1 + 8 <= 64) ? 1 : 2;
    uint64_t bit_len = (uint64_t)len * 8u;
    size_t len_off = total_blocks * 64 - 8;
    for (int i = 0; i < 8; i++) {
        tail[len_off + (size_t)i] = (uint8_t)((bit_len >> (56 - i * 8)) & 0xffu);
    }
    linetap_sha256_compress(state, tail);
    if (total_blocks == 2) {
        linetap_sha256_compress(state, tail + 64);
    }
    for (int i = 0; i < 8; i++) {
        out[i * 4]     = (uint8_t)((state[i] >> 24) & 0xffu);
        out[i * 4 + 1] = (uint8_t)((state[i] >> 16) & 0xffu);
        out[i * 4 + 2] = (uint8_t)((state[i] >> 8) & 0xffu);
        out[i * 4 + 3] = (uint8_t)(state[i] & 0xffu);
    }
}

// ============================================================================
// Internal filesystem helpers
// ============================================================================

static int linetap_mkdir_parents_private(const char *path) {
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
            if (mkdir(buf, (mode_t)0700) != 0 && errno != EEXIST) return -1;
            buf[i] = '/';
        }
    }
    if (mkdir(buf, (mode_t)0700) != 0 && errno != EEXIST) return -1;
    return 0;
}

static int linetap_ensure_owned_dir_0700(const char *dir_path) {
    if (mkdir(dir_path, (mode_t)0700) != 0 && errno != EEXIST) {
        return -1;
    }
    struct stat st;
    if (lstat(dir_path, &st) != 0 || !S_ISDIR(st.st_mode)) {
        return -1;
    }
    if (st.st_uid != geteuid()) {
        return -1;
    }
    if ((st.st_mode & 0777) != 0700) {
        if (chmod(dir_path, (mode_t)0700) != 0) {
            return -1;
        }
    }
    return 0;
}

static void linetap_set_cloexec_nosigpipe(int fd) {
    (void)fcntl(fd, F_SETFD, FD_CLOEXEC);
#ifdef SO_NOSIGPIPE
    int one = 1;
    (void)setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof(one));
#endif
}

// ============================================================================
// Single-instance lock (`<config_dir>/daemon.lock`)
// ============================================================================

int32_t linetap_ipc_try_acquire_lock(const uint8_t *lock_path, size_t lock_path_len) {
    if (!lock_path || lock_path_len == 0 || lock_path_len >= PATH_MAX || memchr(lock_path, '\0', lock_path_len)) {
        return -1;
    }
    char path[PATH_MAX];
    memcpy(path, lock_path, lock_path_len);
    path[lock_path_len] = '\0';

    if (linetap_mkdir_parents_private(path) != 0) {
        return -1;
    }

    int flags = O_CREAT | O_RDWR;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
#ifdef O_NOFOLLOW
    flags |= O_NOFOLLOW;
#endif
    int fd = open(path, flags, (mode_t)0600);
    if (fd < 0) {
        return -1;
    }
    (void)fchmod(fd, (mode_t)0600);

    if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
        int err = errno;
        close(fd);
        if (err == EWOULDBLOCK || err == EAGAIN) {
            return -2;
        }
        return -1;
    }

    // Write current PID into the locked file for diagnostics (`status`/`doctor`/`restart`).
    if (ftruncate(fd, 0) == 0) {
        (void)lseek(fd, 0, SEEK_SET);
        char pid_buf[32];
        int n = snprintf(pid_buf, sizeof(pid_buf), "%ld\n", (long)getpid());
        if (n > 0) {
            (void)write(fd, pid_buf, (size_t)n);
        }
    }
    return fd;
}

int32_t linetap_ipc_read_lock_pid(const uint8_t *lock_path, size_t lock_path_len) {
    if (!lock_path || lock_path_len == 0 || lock_path_len >= PATH_MAX || memchr(lock_path, '\0', lock_path_len)) {
        return 0;
    }
    char path[PATH_MAX];
    memcpy(path, lock_path, lock_path_len);
    path[lock_path_len] = '\0';

    int flags = O_RDONLY;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
#ifdef O_NOFOLLOW
    flags |= O_NOFOLLOW;
#endif
    int fd = open(path, flags);
    if (fd < 0) {
        return 0;
    }
    if (flock(fd, LOCK_EX | LOCK_NB) == 0) {
        // Unlocked -> no live daemon holds this lock.
        (void)flock(fd, LOCK_UN);
        close(fd);
        return 0;
    }
    if (errno != EWOULDBLOCK && errno != EAGAIN) {
        close(fd);
        return 0;
    }

    char buf[64];
    ssize_t n = read(fd, buf, sizeof(buf) - 1);
    close(fd);
    if (n <= 0) {
        return -1;
    }
    buf[n] = '\0';
    char *end = NULL;
    long pid = strtol(buf, &end, 10);
    if (end == buf || pid <= 1 || pid > INT32_MAX) {
        return -1;
    }
    return (int32_t)pid;
}

void linetap_ipc_release_lock(int32_t fd) {
    if (fd >= 0) {
        (void)flock(fd, LOCK_UN);
        close(fd);
    }
}

// ============================================================================
// AF_UNIX Socket Path Resolution & Server/Client
// ============================================================================

uint64_t linetap_ipc_resolve_socket_path(
    const uint8_t *config_dir,
    size_t config_dir_len,
    uint8_t *out,
    uint64_t out_cap
) {
    if (!config_dir || config_dir_len == 0 || !out || out_cap < 16 || memchr(config_dir, '\0', config_dir_len)) {
        return 0;
    }

    // Trim trailing slashes from config_dir copy.
    size_t dlen = config_dir_len;
    while (dlen > 1 && config_dir[dlen - 1] == '/') {
        dlen--;
    }

    // Direct path `<config_dir>/daemon.sock` if <= 100 bytes (macOS sun_path max is 104).
    const char *leaf = "/daemon.sock";
    size_t leaf_len = strlen(leaf);
    if (dlen + leaf_len <= 100 && dlen + leaf_len <= out_cap) {
        memcpy(out, config_dir, dlen);
        memcpy(out + dlen, leaf, leaf_len);
        return (uint64_t)(dlen + leaf_len);
    }

    // Fallback for long config_dir paths: hash canonical config_dir into `$TMPDIR/linetap-<uid>/linetap-<sha256_16>.sock`.
    char canon_buf[PATH_MAX];
    const uint8_t *hash_input = config_dir;
    size_t hash_len = dlen;
    if (dlen < sizeof(canon_buf)) {
        char raw_dir[PATH_MAX];
        memcpy(raw_dir, config_dir, dlen);
        raw_dir[dlen] = '\0';
        if (realpath(raw_dir, canon_buf) != NULL) {
            hash_input = (const uint8_t *)canon_buf;
            hash_len = strlen(canon_buf);
        }
    }

    uint8_t digest[32];
    linetap_sha256(hash_input, hash_len, digest);
    static const char HEX[] = "0123456789abcdef";
    char hex16[17];
    for (int i = 0; i < 8; i++) {
        hex16[i * 2] = HEX[(digest[i] >> 4) & 0x0fu];
        hex16[i * 2 + 1] = HEX[digest[i] & 0x0fu];
    }
    hex16[16] = '\0';

    const char *tmp = getenv("TMPDIR");
    char base_dir[128];
    char sock_buf[160];
    bool ok = false;

    if (tmp && tmp[0] == '/') {
        size_t tlen = strlen(tmp);
        while (tlen > 1 && tmp[tlen - 1] == '/') {
            tlen--;
        }
        int bn = snprintf(base_dir, sizeof(base_dir), "%.*s/linetap-%lu", (int)tlen, tmp, (unsigned long)geteuid());
        if (bn > 0 && (size_t)bn < sizeof(base_dir)) {
            int sn = snprintf(sock_buf, sizeof(sock_buf), "%s/linetap-%s.sock", base_dir, hex16);
            if (sn > 0 && (size_t)sn <= 100 && (uint64_t)sn <= out_cap) {
                if (linetap_ensure_owned_dir_0700(base_dir) == 0) {
                    memcpy(out, sock_buf, (size_t)sn);
                    return (uint64_t)sn;
                }
                ok = false;
            }
        }
    }

    if (!ok) {
        int bn = snprintf(base_dir, sizeof(base_dir), "/tmp/linetap-%lu", (unsigned long)geteuid());
        if (bn <= 0 || (size_t)bn >= sizeof(base_dir)) return 0;
        if (linetap_ensure_owned_dir_0700(base_dir) != 0) return 0;
        int sn = snprintf(sock_buf, sizeof(sock_buf), "%s/linetap-%s.sock", base_dir, hex16);
        if (sn <= 0 || (size_t)sn > 100 || (uint64_t)sn > out_cap) return 0;
        memcpy(out, sock_buf, (size_t)sn);
        return (uint64_t)sn;
    }
    return 0;
}

static pthread_mutex_t g_linetap_umask_mu = PTHREAD_MUTEX_INITIALIZER;

static bool linetap_is_private_socket_parent(const char *parent_dir) {
    if (!parent_dir || parent_dir[0] == '\0') {
        return false;
    }
    const char *home = getenv("HOME");
    if (home && home[0] != '\0' && strcmp(parent_dir, home) == 0) {
        return false;
    }
    const char *base = strrchr(parent_dir, '/');
    base = (base != NULL) ? base + 1 : parent_dir;
    return strcmp(base, "linetap") == 0
        || strcmp(base, "Linetap") == 0
        || strncmp(base, "linetap-", 5) == 0;
}

int32_t linetap_ipc_listen(const uint8_t *sock_path, size_t sock_path_len) {
    struct sockaddr_un addr;
    if (!sock_path || sock_path_len == 0 || sock_path_len >= sizeof(addr.sun_path) || memchr(sock_path, '\0', sock_path_len)) {
        return -1;
    }

    char path[sizeof(addr.sun_path)];
    memcpy(path, sock_path, sock_path_len);
    path[sock_path_len] = '\0';

    if (linetap_mkdir_parents_private(path) != 0) {
        return -1;
    }

    // Enforce 0700 only on dedicated Linetap/temp socket directories owned by geteuid()
    // so `--config ~/linetap.toml` or project dirs never get silently tightened.
    const char *slash = strrchr(path, '/');
    if (slash && slash > path) {
        char parent_dir[sizeof(addr.sun_path)];
        size_t plen = (size_t)(slash - path);
        memcpy(parent_dir, path, plen);
        parent_dir[plen] = '\0';
        if (linetap_is_private_socket_parent(parent_dir)) {
            struct stat pst;
            if (lstat(parent_dir, &pst) == 0 && S_ISDIR(pst.st_mode) && pst.st_uid == geteuid()) {
                if ((pst.st_mode & 0777) != 0700) {
                    if (chmod(parent_dir, (mode_t)0700) != 0) {
                        return -1;
                    }
                }
            }
        }
    }

    struct stat st;
    if (lstat(path, &st) == 0) {
        if (!S_ISSOCK(st.st_mode)) {
            return -1;
        }
        if (unlink(path) != 0) {
            return -1;
        }
    }

    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (fd < 0) {
        return -1;
    }
    linetap_set_cloexec_nosigpipe(fd);

    memset(&addr, 0, sizeof(addr));
    addr.sun_family = AF_UNIX;
    memcpy(addr.sun_path, path, sock_path_len + 1);

    // Tighten umask(0077) around bind() so daemon.sock is never exposed with looser permissions.
    pthread_mutex_lock(&g_linetap_umask_mu);
    mode_t prev_umask = umask((mode_t)0077);
    int bind_rc = bind(fd, (struct sockaddr *)&addr, (socklen_t)sizeof(addr));
    int bind_errno = errno;
    (void)umask(prev_umask);
    pthread_mutex_unlock(&g_linetap_umask_mu);

    if (bind_rc != 0) {
        errno = bind_errno;
        close(fd);
        return -1;
    }
    if (chmod(path, (mode_t)0600) != 0) {
        close(fd);
        (void)unlink(path);
        return -1;
    }
    if (listen(fd, 32) != 0) {
        close(fd);
        (void)unlink(path);
        return -1;
    }

    int fl = fcntl(fd, F_GETFL, 0);
    if (fl >= 0) {
        (void)fcntl(fd, F_SETFL, fl | O_NONBLOCK);
    }
    return fd;
}

static bool linetap_verify_peer_euid(int client_fd) {
    uid_t my_uid = geteuid();
#ifdef __APPLE__
    uid_t peer_uid = (uid_t)-1;
    gid_t peer_gid = (gid_t)-1;
    if (getpeereid(client_fd, &peer_uid, &peer_gid) != 0) {
        return false;
    }
    return peer_uid == my_uid;
#elif defined(__linux__)
    struct ucred cred;
    socklen_t len = sizeof(cred);
    if (getsockopt(client_fd, SOL_SOCKET, SO_PEERCRED, &cred, &len) != 0) {
        return false;
    }
    return cred.uid == my_uid;
#else
    (void)client_fd;
    (void)my_uid;
    return true;
#endif
}

int32_t linetap_ipc_accept(int32_t listen_fd, int32_t timeout_ms) {
    if (listen_fd < 0) return -1;
    struct pollfd pfd;
    pfd.fd = listen_fd;
    pfd.events = POLLIN;
    pfd.revents = 0;

    int pr = poll(&pfd, 1, timeout_ms);
    if (pr == 0) return -2;
    if (pr < 0) {
        if (errno == EINTR) return -2;
        return -1;
    }
    if (!(pfd.revents & POLLIN)) {
        if (pfd.revents & (POLLERR | POLLNVAL)) return -1;
        return -2;
    }

    int cfd = accept(listen_fd, NULL, NULL);
    if (cfd < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR) {
            return -2;
        }
        return -1;
    }
    linetap_set_cloexec_nosigpipe(cfd);
    if (!linetap_verify_peer_euid(cfd)) {
        close(cfd);
        return -2;
    }
    return cfd;
}

int32_t linetap_ipc_connect(const uint8_t *sock_path, size_t sock_path_len) {
    struct sockaddr_un addr;
    if (!sock_path || sock_path_len == 0 || sock_path_len >= sizeof(addr.sun_path) || memchr(sock_path, '\0', sock_path_len)) {
        return -1;
    }

    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (fd < 0) {
        return -1;
    }
    linetap_set_cloexec_nosigpipe(fd);

    memset(&addr, 0, sizeof(addr));
    addr.sun_family = AF_UNIX;
    memcpy(addr.sun_path, sock_path, sock_path_len);
    addr.sun_path[sock_path_len] = '\0';

    if (connect(fd, (struct sockaddr *)&addr, (socklen_t)sizeof(addr)) != 0) {
        close(fd);
        return -1;
    }
    return fd;
}

int64_t linetap_ipc_read_line(int32_t fd, uint8_t *buf, uint64_t cap, int32_t timeout_ms) {
    if (fd < 0 || !buf || cap == 0) return -1;
    size_t total = 0;

    while (total < (size_t)cap) {
        if (timeout_ms >= 0) {
            struct pollfd pfd;
            pfd.fd = fd;
            pfd.events = POLLIN;
            pfd.revents = 0;
            int pr = poll(&pfd, 1, timeout_ms);
            if (pr == 0) {
                if (total == 0) return -2;
                // Partial line already started; keep waiting briefly unless EOF.
                return -2;
            }
            if (pr < 0) {
                if (errno == EINTR) return -2;
                return -1;
            }
        }

        size_t avail = (size_t)cap - total;
        ssize_t peeked = recv(fd, buf + total, avail, MSG_PEEK);
        if (peeked < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN || errno == EWOULDBLOCK) return -2;
            return -1;
        }
        if (peeked == 0) {
            return (int64_t)total;
        }

        uint8_t *nl = (uint8_t *)memchr(buf + total, '\n', (size_t)peeked);
        size_t to_consume = nl ? (size_t)(nl - (buf + total)) + 1 : (size_t)peeked;
        size_t consumed = 0;
        while (consumed < to_consume) {
            ssize_t r = recv(fd, buf + total + consumed, to_consume - consumed, 0);
            if (r < 0) {
                if (errno == EINTR) continue;
                return -1;
            }
            if (r == 0) break;
            consumed += (size_t)r;
        }
        total += consumed;
        if (nl != NULL) {
            return (int64_t)total;
        }
    }
    return -3; // Line exceeded buffer capacity.
}

static int32_t linetap_write_fd_all(int fd, const uint8_t *data, size_t len, bool is_socket) {
    size_t sent = 0;
    while (sent < len) {
        ssize_t w;
        if (is_socket) {
#ifdef MSG_NOSIGNAL
            w = send(fd, data + sent, len - sent, MSG_NOSIGNAL);
#else
            w = write(fd, data + sent, len - sent);
#endif
        } else {
            w = write(fd, data + sent, len - sent);
        }
        if (w < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                struct pollfd pfd;
                pfd.fd = fd;
                pfd.events = POLLOUT;
                pfd.revents = 0;
                (void)poll(&pfd, 1, 50);
                continue;
            }
            return -1;
        }
        if (w == 0) return -1;
        sent += (size_t)w;
    }
    return 0;
}

int32_t linetap_ipc_write_all(int32_t fd, const uint8_t *data, size_t len) {
    if (fd < 0) return -1;
    if (len > 0 && !data) return -1;
    return linetap_write_fd_all(fd, data, len, true);
}

void linetap_ipc_shutdown_write(int32_t fd) {
    if (fd >= 0) {
        (void)shutdown(fd, SHUT_WR);
    }
}

void linetap_ipc_close(int32_t fd) {
    if (fd >= 0) {
        close(fd);
    }
}

void linetap_ipc_unlink_socket(const uint8_t *sock_path, size_t sock_path_len) {
    if (!sock_path || sock_path_len == 0 || sock_path_len >= PATH_MAX || memchr(sock_path, '\0', sock_path_len)) {
        return;
    }
    char path[PATH_MAX];
    memcpy(path, sock_path, sock_path_len);
    path[sock_path_len] = '\0';
    struct stat st;
    if (lstat(path, &st) == 0 && S_ISSOCK(st.st_mode)) {
        (void)unlink(path);
    }
}

// ============================================================================
// Detached daemon spawner (`setsid` + double-fork + exec-status pipe)
// ============================================================================

int32_t linetap_ipc_spawn_detached(
    const uint8_t *exe,
    size_t exe_len,
    const uint8_t *argv_nul,
    size_t argv_nul_len,
    const uint8_t *log_path,
    size_t log_path_len
) {
    if (!exe || exe_len == 0 || exe_len >= PATH_MAX || memchr(exe, '\0', exe_len)) {
        return -1;
    }
    if (log_path_len >= PATH_MAX || (log_path_len > 0 && (!log_path || memchr(log_path, '\0', log_path_len)))) {
        return -1;
    }

    char exe_buf[PATH_MAX];
    memcpy(exe_buf, exe, exe_len);
    exe_buf[exe_len] = '\0';

    char log_buf[PATH_MAX];
    bool has_log = log_path_len > 0;
    if (has_log) {
        memcpy(log_buf, log_path, log_path_len);
        log_buf[log_path_len] = '\0';
    }

    // Parse NUL-separated arguments into argv[] (argv[0] = exe_buf).
    size_t arg_count = 1;
    for (size_t i = 0; i < argv_nul_len; i++) {
        if (argv_nul[i] == '\0') arg_count++;
    }
    if (argv_nul_len > 0 && argv_nul[argv_nul_len - 1] != '\0') {
        arg_count++;
    }
    if (arg_count > 128) return -1;

    char *arg_copy = NULL;
    char *argv_ptrs[130];
    size_t argc = 0;
    argv_ptrs[argc++] = exe_buf;

    if (argv_nul_len > 0 && argv_nul != NULL) {
        arg_copy = (char *)malloc(argv_nul_len + 1);
        if (!arg_copy) return -1;
        memcpy(arg_copy, argv_nul, argv_nul_len);
        arg_copy[argv_nul_len] = '\0';
        size_t pos = 0;
        while (pos < argv_nul_len && argc < 128) {
            argv_ptrs[argc++] = arg_copy + pos;
            size_t slen = strlen(arg_copy + pos);
            pos += slen + 1;
        }
    }
    argv_ptrs[argc] = NULL;

    int err_pipe[2];
    if (pipe(err_pipe) != 0) {
        free(arg_copy);
        return -1;
    }
    (void)fcntl(err_pipe[0], F_SETFD, FD_CLOEXEC);
    (void)fcntl(err_pipe[1], F_SETFD, FD_CLOEXEC);

    pid_t p1 = fork();
    if (p1 < 0) {
        close(err_pipe[0]);
        close(err_pipe[1]);
        free(arg_copy);
        return -1;
    }
    if (p1 == 0) {
        close(err_pipe[0]);
        (void)setsid();
        pid_t p2 = fork();
        if (p2 < 0) {
            int e = errno;
            (void)write(err_pipe[1], &e, sizeof(e));
            _exit(126);
        }
        if (p2 > 0) {
            // Intermediate child exits immediately so grandchild is re-parented to init/launchd.
            _exit(0);
        }

        // Grandchild: detach stdio.
        int devnull = open("/dev/null", O_RDWR);
        if (devnull >= 0) {
            (void)dup2(devnull, STDIN_FILENO);
            (void)dup2(devnull, STDOUT_FILENO);
            if (!has_log) {
                (void)dup2(devnull, STDERR_FILENO);
            }
            if (devnull > STDERR_FILENO) close(devnull);
        }
        if (has_log) {
            (void)linetap_mkdir_parents_private(log_buf);
            int lfd = open(log_buf, O_CREAT | O_APPEND | O_WRONLY, (mode_t)0600);
            if (lfd >= 0) {
                (void)fchmod(lfd, (mode_t)0600);
                (void)dup2(lfd, STDERR_FILENO);
                if (lfd > STDERR_FILENO) close(lfd);
            }
        }

        execv(exe_buf, argv_ptrs);
        int e = errno;
        (void)write(err_pipe[1], &e, sizeof(e));
        _exit(127);
    }

    close(err_pipe[1]);
    int st = 0;
    while (waitpid(p1, &st, 0) < 0 && errno == EINTR) {}

    int child_err = 0;
    ssize_t r = read(err_pipe[0], &child_err, sizeof(child_err));
    close(err_pipe[0]);
    free(arg_copy);

    if (r > 0) {
        return -1;
    }
    return 0;
}

// ============================================================================
// Raw bidirectional STDIN/STDOUT <-> daemon.sock bridge
// ============================================================================

int32_t linetap_ipc_bridge_stdio(int32_t sock_fd) {
    if (sock_fd < 0) return 1;
    linetap_ipc_install_signal_handlers();

    uint8_t buf[65536];
    bool stdin_open = true;
    bool stdout_broken = false;

    while (!linetap_ipc_stop_signal_received()) {
        struct pollfd pfds[2];
        nfds_t nfds = 0;

        int sock_idx = (int)nfds;
        pfds[nfds].fd = sock_fd;
        pfds[nfds].events = POLLIN;
        pfds[nfds].revents = 0;
        nfds++;

        int stdin_idx = -1;
        if (stdin_open && !stdout_broken) {
            stdin_idx = (int)nfds;
            pfds[nfds].fd = STDIN_FILENO;
            pfds[nfds].events = POLLIN;
            pfds[nfds].revents = 0;
            nfds++;
        }

        int pr = poll(pfds, nfds, 100);
        if (pr < 0) {
            if (errno == EINTR) continue;
            return 1;
        }
        if (pr == 0) continue;

        if (pfds[sock_idx].revents & (POLLIN | POLLHUP | POLLERR)) {
            ssize_t n = read(sock_fd, buf, sizeof(buf));
            if (n < 0) {
                if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) {
                    // continue
                } else {
                    return 1;
                }
            } else if (n == 0) {
                // Daemon closed socket cleanly.
                return 0;
            } else if (!stdout_broken) {
                if (linetap_write_fd_all(STDOUT_FILENO, buf, (size_t)n, false) != 0) {
                    // Downstream stdout pipe closed (e.g. client exited while holding stdin).
                    stdout_broken = true;
                    stdin_open = false;
                    linetap_ipc_shutdown_write(sock_fd);
                }
            }
        }

        if (stdin_idx >= 0 && (pfds[stdin_idx].revents & (POLLIN | POLLHUP | POLLERR))) {
            ssize_t n = read(STDIN_FILENO, buf, sizeof(buf));
            if (n < 0) {
                if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) {
                    // continue
                } else {
                    stdin_open = false;
                    linetap_ipc_shutdown_write(sock_fd);
                }
            } else if (n == 0) {
                // Clean stdin EOF: half-close socket write side and drain remaining responses + clean daemon EOF.
                stdin_open = false;
                linetap_ipc_shutdown_write(sock_fd);
            } else {
                if (linetap_write_fd_all(sock_fd, buf, (size_t)n, true) != 0) {
                    return 0;
                }
            }
        }
    }

    linetap_ipc_shutdown_write(sock_fd);
    return 0;
}

// ============================================================================
// Process signaling helpers (`linetap restart`)
// ============================================================================

int32_t linetap_ipc_kill_term(int32_t pid) {
    if (pid <= 1) return -1;
    return kill((pid_t)pid, SIGTERM) == 0 ? 0 : -1;
}

int32_t linetap_ipc_pid_alive(int32_t pid) {
    if (pid <= 1) return 0;
    if (kill((pid_t)pid, 0) == 0) return 1;
    return (errno == EPERM) ? 1 : 0;
}

// ============================================================================
// In-process self-write suppression ring (watcher.blood)
// ============================================================================

#define LINETAP_SELF_WRITE_SLOTS 16

typedef struct {
    char path[PATH_MAX];
    uint64_t hash;
    uint64_t ts_ms;
    bool used;
} LinetapSelfWriteEntry;

static pthread_mutex_t g_self_write_mu = PTHREAD_MUTEX_INITIALIZER;
static LinetapSelfWriteEntry g_self_writes[LINETAP_SELF_WRITE_SLOTS];
static size_t g_self_write_next = 0;

static uint64_t linetap_ipc_now_ms(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_MONOTONIC, &ts) != 0) return 0;
    return (uint64_t)ts.tv_sec * 1000u + (uint64_t)(ts.tv_nsec / 1000000u);
}

void linetap_ipc_note_self_write(const uint8_t *path, size_t path_len, uint64_t content_hash) {
    if (!path || path_len == 0 || path_len >= PATH_MAX || memchr(path, '\0', path_len)) {
        return;
    }
    uint64_t now = linetap_ipc_now_ms();
    pthread_mutex_lock(&g_self_write_mu);
    LinetapSelfWriteEntry *slot = &g_self_writes[g_self_write_next % LINETAP_SELF_WRITE_SLOTS];
    g_self_write_next = (g_self_write_next + 1) % LINETAP_SELF_WRITE_SLOTS;
    memcpy(slot->path, path, path_len);
    slot->path[path_len] = '\0';
    slot->hash = content_hash;
    slot->ts_ms = now;
    slot->used = true;
    pthread_mutex_unlock(&g_self_write_mu);
}

int32_t linetap_ipc_consume_self_write(
    const uint8_t *path,
    size_t path_len,
    uint64_t content_hash,
    uint64_t max_age_ms
) {
    if (!path || path_len == 0 || path_len >= PATH_MAX || memchr(path, '\0', path_len)) {
        return 0;
    }
    char target[PATH_MAX];
    memcpy(target, path, path_len);
    target[path_len] = '\0';

    uint64_t now = linetap_ipc_now_ms();
    int32_t matched = 0;
    pthread_mutex_lock(&g_self_write_mu);
    for (size_t i = 0; i < LINETAP_SELF_WRITE_SLOTS; i++) {
        LinetapSelfWriteEntry *slot = &g_self_writes[i];
        if (!slot->used) continue;
        if (now >= slot->ts_ms && (now - slot->ts_ms) > max_age_ms) {
            slot->used = false;
            continue;
        }
        if (slot->hash == content_hash && strcmp(slot->path, target) == 0) {
            slot->used = false;
            matched = 1;
            break;
        }
    }
    pthread_mutex_unlock(&g_self_write_mu);
    return matched;
}
