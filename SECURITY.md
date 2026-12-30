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

We will acknowledge receipt as promptly as possible, coordinate a fix, and credit reporters who wish to be acknowledged.

## Security Design Notes

- **TLS 1.3 & Cryptography:** Hemogoblin wires `crypto.awslc` and `tls.awslc` (AWS-LC) explicitly — there is no fallback to unaudited crypto or plaintext.
- **Loopback Default:** The HTTP gateway binds to `127.0.0.1:7420` by default. Bind to `0.0.0.0` only behind trusted network controls or a reverse proxy.
- **Environment Variable Secrets:** Prefer `bearer_env` and `${ENV_VAR}` placeholders in `hemogoblin.toml` instead of hardcoding credentials in config files.
- **Automatic Redaction:** The traffic inspector and UI previews redact bearer tokens and sensitive headers and truncate payloads to 2 KiB.
- **Bounded Limits:** `max_message_bytes` (default 16 MiB) and `traffic_capacity` (default 500 entries) bound per-message and inspector memory usage.
- **Subprocess Execution:** Local `stdio` MCP servers configured in `hemogoblin.toml` execute with the current user's permissions. Only import or enable configs from sources you trust.
