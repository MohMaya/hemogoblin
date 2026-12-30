#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif

#include <errno.h>
#include <fcntl.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

// Atomically writes `data` to `path` with owner-only 0600 permissions on POSIX (macOS & Linux).
// Uses `mkstemp` (O_CREAT | O_EXCL, mode 0600) plus `fchmod` before writing any secret bytes,
// so there is never a world-readable window, symlink follow, or concurrent temp-file collision.
// Returns 0 on success, -1 on failure.
int32_t hemo_write_private_file_0600(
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

    free(tmp);
    free(dest);
    return 0;
}
