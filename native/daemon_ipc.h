#ifndef LINETAP_DAEMON_IPC_H
#define LINETAP_DAEMON_IPC_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Installs SIGINT/SIGTERM stop handlers and ignores SIGPIPE.
void linetap_ipc_install_signal_handlers(void);

// Returns non-zero if SIGINT or SIGTERM was received since startup/reset.
int32_t linetap_ipc_stop_signal_received(void);

// Resets the signal stop flag (primarily for tests).
void linetap_ipc_reset_stop_signal(void);

// Acquires a non-blocking exclusive flock on `lock_path` (`0600`) and writes the current PID.
// Returns fd >= 0 on success, -2 if already locked by another instance, -1 on error.
int32_t linetap_ipc_try_acquire_lock(const uint8_t *lock_path, size_t lock_path_len);

// Inspects `lock_path`: returns holder PID (> 0) if locked by another running process,
// 0 if unlocked/missing, or -1 if locked but PID unreadable.
int32_t linetap_ipc_read_lock_pid(const uint8_t *lock_path, size_t lock_path_len);

// Releases and closes a lock fd returned by `linetap_ipc_try_acquire_lock`.
void linetap_ipc_release_lock(int32_t fd);

// Computes the AF_UNIX socket path for `config_dir`.
// Uses `<config_dir>/daemon.sock` when <= 100 bytes; otherwise hashes `config_dir` (SHA-256)
// into a private `0700` per-user directory under `$TMPDIR` (or `/tmp`) to stay under macOS's
// 104-byte `sun_path` limit.
uint64_t linetap_ipc_resolve_socket_path(
    const uint8_t *config_dir,
    size_t config_dir_len,
    uint8_t *out,
    uint64_t out_cap
);

// Creates, binds (`0600`), and listens on a non-blocking AF_UNIX stream socket.
// Returns listening fd >= 0 on success, -1 on failure.
int32_t linetap_ipc_listen(const uint8_t *sock_path, size_t sock_path_len);

// Polls `listen_fd` up to `timeout_ms` and accepts one peer connection, verifying peer euid == geteuid().
// Returns client fd >= 0, -2 on timeout/EINTR, -1 on error.
int32_t linetap_ipc_accept(int32_t listen_fd, int32_t timeout_ms);

// Connects to an AF_UNIX stream socket at `sock_path`.
// Returns connected fd >= 0 on success, -1 on failure.
int32_t linetap_ipc_connect(const uint8_t *sock_path, size_t sock_path_len);

// Reads one `\n`-terminated line (including `\n`) from `fd` with `timeout_ms` (-1 = infinite).
// Returns bytes read (> 0), 0 on EOF, -2 on timeout, -3 if line exceeds `cap`, -1 on error.
int64_t linetap_ipc_read_line(int32_t fd, uint8_t *buf, uint64_t cap, int32_t timeout_ms);

// Writes all `len` bytes to `fd`, suppressing SIGPIPE. Returns 0 on success, -1 on error.
int32_t linetap_ipc_write_all(int32_t fd, const uint8_t *data, size_t len);

// Half-closes write side (`SHUT_WR`) of `fd`.
void linetap_ipc_shutdown_write(int32_t fd);

// Closes `fd` if >= 0.
void linetap_ipc_close(int32_t fd);

// Unlinks `sock_path` only when it is an AF_UNIX socket (`S_ISSOCK`).
void linetap_ipc_unlink_socket(const uint8_t *sock_path, size_t sock_path_len);

// Spawns a detached background process (`setsid` + double-fork) running `exe` with NUL-separated `argv_nul`.
// Redirects stdin/stdout to `/dev/null` and stderr to `log_path` (if non-empty, `0600`) or `/dev/null`.
// Returns 0 if exec succeeded, -1 on error.
int32_t linetap_ipc_spawn_detached(
    const uint8_t *exe,
    size_t exe_len,
    const uint8_t *argv_nul,
    size_t argv_nul_len,
    const uint8_t *log_path,
    size_t log_path_len
);

// Bridges raw bytes bidirectionally between STDIN/STDOUT and `sock_fd` until EOF, EPIPE, or stop signal.
// Returns 0 on clean exit, 1 on fatal socket error.
int32_t linetap_ipc_bridge_stdio(int32_t sock_fd);

// Sends SIGTERM to `pid` (must be > 1). Returns 0 on success, -1 on error.
int32_t linetap_ipc_kill_term(int32_t pid);

// Returns 1 if `pid` (> 1) currently exists, 0 otherwise.
int32_t linetap_ipc_pid_alive(int32_t pid);

// Records/checks a recent self-write `(path, content_hash)` in-process so file watcher suppresses echoes.
void linetap_ipc_note_self_write(const uint8_t *path, size_t path_len, uint64_t content_hash);
int32_t linetap_ipc_consume_self_write(const uint8_t *path, size_t path_len, uint64_t content_hash, uint64_t max_age_ms);

#ifdef __cplusplus
}
#endif

#endif // LINETAP_DAEMON_IPC_H
