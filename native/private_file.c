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
// The temp file is created directly with mode 0600 and O_NOFOLLOW before any secret bytes are written,
// so there is never a world-readable window. Returns 0 on success, -1 on failure.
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

    size_t tmp_cap = path_len + 48;
    char *tmp = (char *)malloc(tmp_cap);
    if (tmp == NULL) {
        free(dest);
        return -1;
    }
    int n = snprintf(tmp, tmp_cap, "%s.tmp.%ld", dest, (long)getpid());
    if (n < 0 || (size_t)n >= tmp_cap) {
        free(tmp);
        free(dest);
        return -1;
    }

    int fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, (mode_t)0600);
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
