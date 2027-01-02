#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif

#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static void linetap_fsync_parent_dir(const char *dest_path) {
    const char *slash = strrchr(dest_path, '/');
    char dir_buf[PATH_MAX];
    const char *dir_path = ".";
    if (slash != NULL) {
        size_t len = (size_t)(slash - dest_path);
        if (len == 0) {
            dir_path = "/";
        } else if (len < sizeof(dir_buf)) {
            memcpy(dir_buf, dest_path, len);
            dir_buf[len] = '\0';
            dir_path = dir_buf;
        } else {
            return;
        }
    }
    int flags = O_RDONLY;
#ifdef O_DIRECTORY
    flags |= O_DIRECTORY;
#endif
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
    int dfd = open(dir_path, flags);
    if (dfd >= 0) {
        (void)fsync(dfd);
        close(dfd);
    }
}

// Atomically writes `data` to `path` with owner-only 0600 permissions on POSIX (macOS & Linux).
// Uses `mkstemp` (O_CREAT | O_EXCL, mode 0600) plus `fchmod` before writing any secret bytes,
// `fsync` on the file, atomic `rename`, and best-effort `fsync` on the parent directory.
// Returns 0 on success, -1 on failure.
int32_t linetap_write_private_file_0600(
    const uint8_t *path,
    size_t path_len,
    const uint8_t *data,
    size_t data_len
) {
    if (path == NULL || path_len == 0 || path_len > 4000) {
        return -1;
    }
    if (data_len > 0 && data == NULL) {
        return -1;
    }
    if (memchr(path, '\0', path_len) != NULL) {
        return -1;
    }

    char *dest = (char *)malloc(path_len + 1);
    if (dest == NULL) {
        return -1;
    }
    memcpy(dest, path, path_len);
    dest[path_len] = '\0';

    size_t tmp_cap = path_len + 16;
    char *tmp = (char *)malloc(tmp_cap);
    if (tmp == NULL) {
        free(dest);
        return -1;
    }
    int n = snprintf(tmp, tmp_cap, "%s.tmp.XXXXXX", dest);
    if (n < 0 || (size_t)n >= tmp_cap) {
        free(tmp);
        free(dest);
        return -1;
    }

    int fd = mkstemp(tmp);
    if (fd < 0) {
        free(tmp);
        free(dest);
        return -1;
    }
    if (fchmod(fd, (mode_t)0600) != 0) {
        close(fd);
        unlink(tmp);
        free(tmp);
        free(dest);
        return -1;
    }

    size_t written = 0;
    while (written < data_len) {
        ssize_t w = write(fd, data + written, data_len - written);
        if (w < 0) {
            if (errno == EINTR) {
                continue;
            }
            close(fd);
            unlink(tmp);
            free(tmp);
            free(dest);
            return -1;
        }
        written += (size_t)w;
    }

    if (fsync(fd) != 0) {
        close(fd);
        unlink(tmp);
        free(tmp);
        free(dest);
        return -1;
    }
    if (close(fd) != 0) {
        unlink(tmp);
        free(tmp);
        free(dest);
        return -1;
    }
    if (rename(tmp, dest) != 0) {
        unlink(tmp);
        free(tmp);
        free(dest);
        return -1;
    }

    linetap_fsync_parent_dir(dest);

    free(tmp);
    free(dest);
    return 0;
}

// Ensures `path` exists as a directory and enforces `0700` on the leaf directory (when owned by
// the current user and not a symlink). Creates missing intermediate directories as needed.
// Returns 0 on success, -1 on failure.
int32_t linetap_ensure_dir_0700(const uint8_t *path, size_t path_len) {
    if (path == NULL || path_len == 0 || path_len >= PATH_MAX) {
        return -1;
    }
    if (memchr(path, '\0', path_len) != NULL) {
        return -1;
    }

    char buf[PATH_MAX];
    memcpy(buf, path, path_len);
    buf[path_len] = '\0';

    // Strip trailing slashes except root "/".
    while (path_len > 1 && buf[path_len - 1] == '/') {
        buf[--path_len] = '\0';
    }

    for (size_t i = 1; i < path_len; i++) {
        if (buf[i] == '/') {
            buf[i] = '\0';
            if (mkdir(buf, (mode_t)0700) != 0 && errno != EEXIST) {
                return -1;
            }
            buf[i] = '/';
        }
    }

    if (mkdir(buf, (mode_t)0700) != 0 && errno != EEXIST) {
        return -1;
    }

    struct stat st;
    if (lstat(buf, &st) != 0) {
        return -1;
    }
    if (!S_ISDIR(st.st_mode)) {
        return -1;
    }
    if (st.st_uid == geteuid()) {
        if (chmod(buf, (mode_t)0700) != 0) {
            return -1;
        }
    }
    return 0;
}

// Ensures `path` exists as a regular file (never following symlinks) with owner-only `0600` mode.
// Useful for lockfiles such as `oauth-tokens.json.lock` and `daemon.lock`.
// Returns 0 on success, -1 on failure.
int32_t linetap_ensure_file_0600(const uint8_t *path, size_t path_len) {
    if (path == NULL || path_len == 0 || path_len >= PATH_MAX) {
        return -1;
    }
    if (memchr(path, '\0', path_len) != NULL) {
        return -1;
    }

    char buf[PATH_MAX];
    memcpy(buf, path, path_len);
    buf[path_len] = '\0';

    int flags = O_CREAT | O_RDWR;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
#ifdef O_NOFOLLOW
    flags |= O_NOFOLLOW;
#endif
    int fd = open(buf, flags, (mode_t)0600);
    if (fd < 0) {
        return -1;
    }
    struct stat st;
    if (fstat(fd, &st) != 0 || !S_ISREG(st.st_mode)) {
        close(fd);
        return -1;
    }
    if (fchmod(fd, (mode_t)0600) != 0) {
        close(fd);
        return -1;
    }
    close(fd);
    return 0;
}
