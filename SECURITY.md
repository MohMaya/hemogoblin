# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately via **[GitHub Security Advisories](https://github.com/MohMaya/hemogoblin/security/advisories/new)**. Include:

- A description of the issue and its potential impact
- Minimal reproduction steps or configuration snippet (with any real secrets removed)
- Your OS, architecture, and Hemogoblin / Blood version

We will acknowledge receipt promptly, coordinate a fix, and credit reporters who wish to be acknowledged.

## Security Design

- **In-process macOS control plane:** On macOS, the desktop UI communicates strictly over `WKScriptMessageHandlerWithReply` against bundled `hemo://app/` assets — zero TCP control-plane mutation endpoints are exposed by default.
- **Token-gated `--web` mode:** Opt-in `--web` mode (and default `ui` on Linux) protects `POST /api/control/rpc` and `GET /api/control/events` with a per-launch 256-bit constant-time-verified bearer token.
- **HTTP DNS-rebinding & CSRF protection:** Every HTTP route validates `Host` (rejecting missing, duplicate, non-loopback, or mismatched-port headers), `Origin`, and `Sec-Fetch-Site` (`cross-site`/`same-site` blocked), and sets `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **Fail-closed non-loopback binding:** Hemogoblin binds to `127.0.0.1:7420` by default and refuses non-loopback binds (`0.0.0.0`, `::`, LAN IPs) without a configured bearer token. Pass `--require-auth` (or `auth_token_required = true`) to enforce bearer auth on loopback too.
- **SSRF, DNS-pinning & redirect guards:** `SafePooledHttpClient` and `SafeHttpClientFetch*` block metadata and forbidden hosts first, enforce `allow_http: false` and `allow_private_ips: false` on remote HTTPS, pin explicit local/LAN lookups without auto-redirects, validate 3xx `Location` headers (closing linear body handles on rejection), and bound `execute_all` response and batch sizes (`BodyTooLarge`).
- **TLS 1.3 & Cryptography:** Wires `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly with no fallback to unaudited crypto.
- **Tool Rug-Pull Guard:** Persists approved SHA-256 hashes of `(name, description, input_schema)` in `tool-hashes.json` (`0600`) and flags unexpected upstream schema mutations as **Schema changed** alerts.
- **Private storage & secrets:** Config files, `.bak` backups, `tool-hashes.json`, `oauth-tokens.json`, `daemon.lock`, and `daemon.sock` enforce atomic `0600`/`0700` permissions (`native/private_file.c`). Signed macOS releases store OAuth tokens in the macOS Keychain (`native/macos_keychain.m`); dev builds fall back to the `0600` file store. Prefer `bearer_env` and `${ENV_VAR}` placeholders over hardcoded credentials.
- **Automatic redaction & bounded memory:** `TrafficRing` and `--debug` traces strip bearer tokens and sensitive headers and truncate payloads to 2 KiB. `max_message_bytes` (default 16 MiB) and `traffic_capacity` (default 500 entries) bound per-message and inspector memory usage.
- **Subprocess execution:** Local `stdio` MCP servers run with the current user's permissions. Only import or enable configs from sources you trust.
