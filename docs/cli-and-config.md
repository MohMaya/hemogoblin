# CLI, Endpoints & Configuration

## Quickstart

```bash
# 1. Launch the native macOS desktop UI + shared daemon (default)
linetap
# (Pass --web on macOS or run `linetap` on Linux for the tokenized browser UI)

# 2. Discover installed AI clients and preview a comment-preserving migration diff
linetap clients list
linetap clients connect cursor           # dry-run diff preview
linetap clients connect cursor --write   # writes 0600 .bak backup, migrates servers, connects Cursor
linetap clients backups                  # list timestamped backups
linetap clients restore <backup-path>    # 1-click restore

# 3. Check live daemon health, run diagnostics, inspect logs, or restart cleanly
linetap status
linetap doctor
linetap logs --lines 50
linetap restart

# 4. Run headless or bridge a stdio client to a specific profile
linetap serve --config linetap.toml --port 7420
linetap stdio --profile compact

# 5. Manage OAuth 2.1 sessions from the terminal
linetap auth status
linetap auth login linear_work --no-browser
linetap auth refresh linear_work
linetap auth logout linear_work

# 6. Install ~/.local/bin/linetap symlink pointing to the current binary
linetap install-cli
```

## Add a connector

Press **⌘N**, type the provider’s name and press **Enter**. Open the setup guide to check prerequisites. A label like **Work** distinguishes a second account and previews its tool prefix.

- **Browser sign-in** — Choose the region or environment first. For PayPal, start in Sandbox. Select **Add & sign in** and review the access request. In web mode, open **Overview → Copy sign-in link**.
- **Tokens and keys** — Paste only the credential. Linetap adds the header or environment variable and saves the value in plain text in the private config file. For GitHub, limit a personal access token to the repositories you need. For Datadog, match the site to your account. Replace rejected credentials under **Settings**.
- **Local commands** — Review the command and install its prerequisites. Select a folder for Filesystem, Git or Memory and an existing file for SQLite. Use a restricted database role for Postgres or MongoDB.

Check **Tools** after connecting. [OAuth · Preview](connector-compatibility.md) marks providers where Linetap has yet to complete a live sign-in. Access still depends on your plan, account permissions and organization policies.

![Selecting a Datadog region before adding a token](assets/ui-connector-setup.png)

For a region-specific server such as Knock, choose the region before you sign in or enter a token. The same region applies to both methods. See the setup in [light mode](assets/ui-knock-light.png) or [dark mode](assets/ui-knock-dark.png).

### AWS account access

For the [local AWS proxy](https://github.com/aws/mcp-proxy-for-aws), choose an AWS CLI profile with a read-only role. Check the account first with `aws sts get-caller-identity --profile team-readonly`, replacing `team-readonly` with your profile name. Linetap passes that name explicitly with `--profile` and starts the proxy with `--read-only`. Changing the account label or your shell’s `AWS_PROFILE` leaves the selected profile unchanged. AWS Knowledge provides public documentation without account access.

### Google Cloud

Create a **Desktop app** OAuth client and enable the [Cloud CLI Execution API](https://docs.cloud.google.com/sdk/use-gcloud-mcp) on a billing-enabled project. Grant MCP Tool User and only the IAM roles needed for the commands you intend to run. Start Linetap from an environment that supplies the client secret. For example, with `LINETAP_GOOGLE_CLIENT_SECRET` already exported, run `/Applications/Linetap.app/Contents/MacOS/linetap ui` after quitting the existing app. Enter the variable name, client ID and quota project ID in setup. The private config stores the variable name. The OAuth store retains client credentials for refresh.

The service menu also offers BigQuery, Cloud Monitoring, Cloud Run, Cloud Storage and Firestore. Enable the [corresponding API and MCP service](https://docs.cloud.google.com/mcp/supported-products) for each one you add. Choose a limited IAM role. Linetap asks on the gateway computer before each call, including reads. Check the connection, project and command. Cancel, timeout, a second simultaneous prompt or a missing desktop dialog prevents execution. Linux requires Zenity at `/usr/bin/zenity`. Shorten requests that exceed the 1,024-byte prompt limit.

### Google Workspace

Follow [Google’s setup guide](https://developers.google.com/workspace/guides/configure-mcp-servers) to enable each service’s MCP API. Create a Desktop app client with **Use this client for an AI-powered agent** selected. For your own account, use personal mode. Supply the secret to Linetap through the environment as described above. Use separate connections for each service and account.

The catalog requests read access only for the selected service. Gmail can also [create new drafts](https://developers.google.com/workspace/gmail/api/reference/mcp/tools_list/create_draft) if you choose that option. Sending is excluded. Gmail access uses [restricted scopes](https://developers.google.com/workspace/gmail/api/auth/scopes). Public apps can require verification and a security assessment.

Google can list tools outside your grant. Calls that require [Google approval forms](https://developers.google.com/workspace/guides/mcp-elicitation) cannot complete in Linetap. For a smaller tool list you can change the endpoint from `/mcp/v1` to `/mcp/v1self` and sign in again, except for People.

### Providers that require extra registration

The catalog omits [Figma](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/) and [Slack](https://docs.slack.dev/ai/slack-mcp-server/). They require an approved client or a registered app. Removing a catalog entry leaves saved connections and custom configuration unchanged.

## Commands & Flags

```text
COMMANDS:
  ui           Launch the native macOS WKWebView UI + daemon (default; uses --web on Linux)
  serve        Run the headless Streamable HTTP MCP gateway + 0600 Unix IPC daemon
  stdio        Bridge stdin/stdout MCP JSON-RPC to the running daemon (auto-starts daemon)
  status       Show live daemon status, PID, RSS, endpoint, and server health
  doctor       Diagnose config, 0600 permissions, OAuth store, PATH, CLI symlink, and AI clients
  logs         Show recent structured daemon/debug log lines (--lines N, default 50)
  restart      Restart the running daemon cleanly for this config directory
  clients      Inspect, connect/migrate, disconnect, list backups, or restore AI client configs (10 clients)
  import       Import MCP servers from OpenCode, Claude, Cursor, VS Code, Codex, Windsurf, Zed, Antigravity
  auth         Manage OAuth 2.1 authentication (status | login <id> | logout <id> | refresh <id>)
  inspect      Show configured servers and RSS offline (add --connect to probe live upstreams)
  init         Write a starter linetap.toml configuration file
  install-cli  Install ~/.local/bin/linetap symlink pointing to this executable

OPTIONS (accepted before or after subcommand; --flag=value supported):
  --config PATH     Config file path (.toml or .json)
  --host HOST       Override bind host (127.0.0.1, ::1, or 0.0.0.0 with bearer token)
  --port PORT       Override bind port (default: 7420)
  --profile NAME    Select a named client profile for `stdio` or `clients connect`
  --client SLUG     With `stdio`, adapt tool names for a client (e.g. `grok-build`)
  --web             Opt-in browser Control UI (prints tokenized http://127.0.0.1:<port>/?token=... URL)
  --require-auth    Require Authorization: Bearer <token> even on loopback HTTP
  --standalone      Run `stdio` as an isolated in-process gateway instead of bridging to the daemon
  --json            Emit machine-readable JSON output
  --debug           Enable detailed structured logging & profiling (or LINETAP_DEBUG=1)
  --debug-log PATH  Append NDJSON debug events to PATH (or LINETAP_DEBUG_LOG=PATH)
  --no-browser      With `auth login`, print a private link to open in your preferred browser profile
  --connect         With `inspect`, start enabled servers and report tools, tokens, and errors
  --from SOURCE     Import source: auto | opencode | claude | cursor | vscode | codex | windsurf | zed | antigravity
  --file PATH       Specific client config JSON/TOML file to import or patch
  --out PATH        Output path for `init`, `import`, or `install-cli`
  --write           Apply changes in `import` or `clients connect`/`disconnect`
  --overwrite       Overwrite existing file/server IDs in `init` or `import`
  --lines N         Number of log lines to display in `logs` (default: 50)
  --force           Replace an existing regular file in `install-cli`
  -v, --version     Print version and exit
  -h, --help        Print help text and exit
```

## HTTP Endpoints

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/mcp` | `POST` | Streamable HTTP MCP endpoint for the default profile |
| `/mcp/<profile>` | `POST` | Streamable HTTP MCP endpoint scoped to a named `[profiles.<profile>]` |
| `/health` | `GET` | Lightweight health probe (status, port, RSS, debug flag, server/tool counts, revision) |
| `/api/status` | `GET` | Full gateway status, self/peak/server RSS, context token savings, and traffic count |
| `/api/debug/profile` | `GET` | Per-op latency (`avg`/`p50`/`p95`/`max`), heap allocs, buffer copies, RSS, and server stats *(requires `--debug`)* |
| `/api/debug/events` | `GET` | Bounded newest-first redacted structured debug trace events *(requires `--debug`)* |
| `/api/debug/reset` | `POST` | Clears buffered debug events and aggregated profiling histograms *(requires `--debug`)* |
| `/api/control/rpc` | `POST` | Control-plane JSON RPC *(opt-in `--web` mode only; requires per-launch 256-bit bearer token)* |
| `/api/control/events` | `GET` | Live control-plane SSE stream *(opt-in `--web` mode only; requires per-launch 256-bit bearer token)* |

## Manual Client Setup

In most cases use **Clients → Connect & migrate** in the desktop app or `linetap clients connect <slug> --write` (supported slugs: `opencode`, `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex`, `windsurf`, `zed`, `antigravity`, `grok-build`).

For manual edits, point HTTP clients at `http://127.0.0.1:7420/mcp` (append `/<profile>` for a named profile) and `stdio` clients at `linetap stdio` (add `"--profile", "<name>"` to bind a profile):

```json
// HTTP clients (OpenCode, Cursor, VS Code, Windsurf, Zed, Claude Code, Antigravity)
{
  "mcpServers": {
    "linetap": {
      "url": "http://127.0.0.1:7420/mcp"
    }
  }
}
```

```json
// stdio clients (Claude Desktop — bridges into the running daemon over daemon.sock)
{
  "mcpServers": {
    "linetap": {
      "command": "/Users/you/.local/bin/linetap",
      "args": ["stdio"]
    }
  }
}
```

### Grok Build

Linetap edits `$GROK_HOME/config.toml` (default `~/.grok/config.toml`) and also discovers `<repo>/.grok/config.toml`.

```toml
[mcp_servers.linetap]
url = "http://127.0.0.1:7420/mcp?client=grok-build"
enabled = true
```

Grok Build drops tools whose names contain `__`, so keep the `?client=grok-build` query (or pass `--client grok-build` to `linetap stdio`). With it, Linetap advertises compatible names such as `fs_read_file` for `fs__read_file` and routes calls back to the original tool. Other clients keep their usual names.

Migration honors `enabled = false`, `disabled_mcp_servers`, and `disabled_mcp_tools` (including user-level settings that apply to project servers), and carries over OAuth settings. Linetap leaves other names in `disabled_mcp_servers`, because Grok Build also applies that list to same-named servers from Claude, Cursor, and plugin configs.

Grok Build matches permission rules against `<server>__<tool>`, so a server covered by a `deny` or `ask` rule (an MCP rule, or a rule with no tool name) in Grok, Claude, or Cursor settings stays in `config.toml`. The same goes for a server with a remembered "never allow" answer, for a server that an administrator's `managed_config.toml` or `requirements.toml` configures, for every server while an MCP allow or deny list is in effect, and for a server whose ID Linetap already uses without the same restrictions.

For the user config, Linetap checks project rules in the current directory and in every project Grok Build has a record of: trusted folders, active sessions, and session history under `$GROK_HOME`. It reads the rules from each of those folders up to the repository root, plus the main checkout of a linked git worktree.

Linetap cannot see every restriction. It does not inspect hooks, rules passed on the command line, device-management (MDM) policy, `GROK_CONFIG` overlays, settings sent by Grok's servers, or project rules in folders Grok Build has no record of, such as a project you have not opened yet or a subdirectory below the one it recorded. Before migrating a server that depends on one of these, add a matching `deny` or `ask` rule to `~/.grok/config.toml` to keep that server in place.

Servers that rely on Grok-only features (`bearer_token_file`, `headers_helper`, setup templates, custom OAuth redirect hosts, or `${VAR:-default}` expansion) stay in `config.toml`.

## Configuration (`linetap.toml`)

Linetap reads `.toml` or `.json` files, checking `./linetap.toml` first, then `~/Library/Application Support/Linetap/linetap.toml` on macOS or `~/.config/linetap/linetap.toml` on Linux. See [`examples/linetap.example.toml`](../examples/linetap.example.toml) for a full annotated sample. `${VAR}` placeholders expand from the process environment; unset variables remain literal.

```toml
schema_version = 1
default_profile = "default"

[gateway]
host = "127.0.0.1"
port = 7420
endpoint = "/mcp"
separator = "__"
theme = "system"             # "system" | "dark" | "light"
hot_reload = true
auth_token_required = false  # true enforces Bearer auth even on 127.0.0.1
hide_dock_when_closed = false

[servers.filesystem]
name = "Filesystem"
enabled = true
prefix = "fs"
transport = "stdio"
command = "npx"
args = ["-y", "@modelcontextprotocol/server-filesystem", "."]

[servers.filesystem.filters]
allow_tools = ["read_*", "list_*", "search_*"]
deny_tools = ["delete_*", "write_*"]

[servers.linear_work]
name = "Linear"
account = "Work"
prefix = "linear_work"
transport = "http"
url = "https://mcp.linear.app/mcp"
# oauth_client_metadata_url = "https://example.com/oauth-client.json"
# oauth_redirect_port = 43123

[profiles.coding]
display_name = "Coding"
mode = "explicit"
servers = ["filesystem", "linear_work"]
deny_tools = ["*_delete_*"]

[profiles.compact]
display_name = "Compact (Dynamic)"
mode = "dynamic"             # exposes only linetap_search_tools + linetap_call_tool (~357 tok)
```

**Filter precedence:** `disabled_tools` and `deny_*` patterns always override `allow_*` patterns (`*` and `?` globs).
