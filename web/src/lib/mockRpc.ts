import type {
  ActivityEntry,
  AttentionItem,
  BootstrapResult,
  CatalogConnector,
  ClientInfo,
  ClientSession,
  ClientSlug,
  ConnectionAccount,
  ConnectionGroup,
  DiagnosticsResult,
  GatewaySettings,
  ListToolsResult,
  Profile,
  PromptItem,
  PushEvent,
  ResourceItem,
  RpcMethod,
  RpcResponseEnvelope,
  SecretEntry,
  ServerTransport,
  ServerTransportInput,
  ToolItem,
} from '../types/protocol';
import {
  formatLatencyUs,
  prettyJson,
  slugifyIdentifier,
  titleCaseWord,
  validateGatewayHost,
  validateToolSeparator,
} from './format';

export interface MockRpcHandle {
  readonly kind: 'mock';
  sendRaw(method: RpcMethod, params: unknown): Promise<unknown>;
  subscribe(listener: (event: PushEvent) => void): () => void;
}

interface MockServerRecord {
  id: string;
  name: string;
  groupKey: string;
  iconSlug: string;
  accountLabel: string | null;
  customPrefix: string | null;
  enabled: boolean;
  autoRestart: boolean;
  lazyStart: boolean;
  transport: ServerTransport;
  status: ConnectionAccount['status'];
  statusMessage: string | null;
  missingCommand: boolean;
  authKind: ConnectionAccount['auth_kind'];
  authStatus: ConnectionAccount['auth_status'];
  authUrl: string | null;
  authScope: string | null;
  authIssuer: string | null;
  authExpiresAtSecs: number | null;
  authHasRefreshToken: boolean;
  authLastError: string | null;
  diagnosticCause: ConnectionAccount['diagnostic_cause'];
  diagnosticLabel: string | null;
  diagnosticMessage: string | null;
  suggestedFix: string | null;
  stderrTail: string | null;
  protocolVersion: string | null;
  pid: number | null;
  rssKb: number | null;
  totalCalls: number;
  errorCalls: number;
  p50Us: number;
  p95Us: number;
  restarts: number;
  allowTools: string[];
  denyTools: string[];
  disabledTools: string[];
}

interface UndoEntry {
  readonly label: string;
  readonly restore: () => void;
}

const OFFICIAL_CATALOG: readonly Omit<CatalogConnector, 'already_configured'>[] = [
  {
    slug: 'linear',
    name: 'Linear',
    category: 'issue-tracking',
    description: 'Search issues, update cycles, triage bugs, and manage projects directly.',
    icon_slug: 'linear',
    official: true,
    verified_url: 'https://mcp.linear.app/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.linear.app/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://linear.app/docs/mcp',
  },
  {
    slug: 'github',
    name: 'GitHub',
    category: 'developer',
    description: 'Inspect pull requests, search code, review diffs, and manage issues.',
    icon_slug: 'github',
    official: true,
    verified_url: 'https://api.githubcopilot.com/mcp/',
    transport_kind: 'http',
    default_url: 'https://api.githubcopilot.com/mcp/',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/github/github-mcp-server',
  },
  {
    slug: 'notion',
    name: 'Notion',
    category: 'docs',
    description: 'Search workspace pages, read specs, and append structured updates.',
    icon_slug: 'notion',
    official: true,
    verified_url: 'https://mcp.notion.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.notion.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://developers.notion.com/docs/mcp',
  },
  {
    slug: 'slack',
    name: 'Slack',
    category: 'communication',
    description: 'Read channels, search threads, and summarize team discussions.',
    icon_slug: 'slack',
    official: true,
    verified_url: 'https://mcp.slack.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.slack.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://api.slack.com/mcp',
  },
  {
    slug: 'figma',
    name: 'Figma',
    category: 'design',
    description: 'Inspect frames, design tokens, component hierarchy, and variables.',
    icon_slug: 'figma',
    official: true,
    verified_url: 'https://mcp.figma.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.figma.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://help.figma.com',
  },
  {
    slug: 'sentry',
    name: 'Sentry',
    category: 'observability',
    description: 'Inspect production stack traces, release health, and issue regressions.',
    icon_slug: 'sentry',
    official: true,
    verified_url: 'https://mcp.sentry.dev/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.sentry.dev/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://docs.sentry.io/product/sentry-mcp/',
  },
  {
    slug: 'stripe',
    name: 'Stripe',
    category: 'payments',
    description: 'Query customers, invoices, subscriptions, and payment intents safely.',
    icon_slug: 'stripe',
    official: true,
    verified_url: 'https://mcp.stripe.com',
    transport_kind: 'http',
    default_url: 'https://mcp.stripe.com',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://docs.stripe.com/mcp',
  },
  {
    slug: 'supabase',
    name: 'Supabase',
    category: 'database',
    description: 'Inspect schemas, run read queries, check migrations, and review logs.',
    icon_slug: 'supabase',
    official: true,
    verified_url: 'https://mcp.supabase.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.supabase.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://supabase.com/docs/guides/getting-started/mcp',
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare',
    category: 'cloud',
    description: 'Inspect Workers, KV namespaces, D1 databases, and deployment logs.',
    icon_slug: 'cloudflare',
    official: true,
    verified_url: 'https://docs.mcp.cloudflare.com/mcp',
    transport_kind: 'http',
    default_url: 'https://docs.mcp.cloudflare.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://developers.cloudflare.com/agents/model-context-protocol/',
  },
  {
    slug: 'context7',
    name: 'Context7',
    category: 'docs',
    description: 'Fetch up-to-date library documentation and version-accurate API references.',
    icon_slug: 'context7',
    official: true,
    verified_url: 'https://mcp.context7.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.context7.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://context7.com',
  },
  {
    slug: 'filesystem',
    name: 'Filesystem',
    category: 'local',
    description: 'Scoped local file reading, search, and edits inside folders you choose.',
    icon_slug: 'filesystem',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@modelcontextprotocol/server-filesystem', '<folder>'],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: true,
    folder_arg_placeholder: '<folder>',
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'postgres',
    name: 'Postgres',
    category: 'database',
    description: 'Inspect tables and run read-only SQL queries against a Postgres database.',
    icon_slug: 'postgres',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@modelcontextprotocol/server-postgres'],
    auth_hint: 'api_key',
    auth_env_hint: 'POSTGRES_URL',
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'sqlite',
    name: 'SQLite',
    category: 'database',
    description: 'Query and inspect local SQLite databases without leaving your editor.',
    icon_slug: 'sqlite',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'uvx',
    default_args: ['mcp-server-sqlite', '--db-path', '<folder>'],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: true,
    folder_arg_placeholder: '<folder>',
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'playwright',
    name: 'Playwright',
    category: 'browser',
    description: 'Automate headless or visible browsers, capture snapshots, and verify UI.',
    icon_slug: 'playwright',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@playwright/mcp@latest'],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/microsoft/playwright-mcp',
  },
  {
    slug: 'fetch',
    name: 'Fetch',
    category: 'browser',
    description: 'Fetch web pages and convert HTML documentation into clean Markdown.',
    icon_slug: 'fetch',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'uvx',
    default_args: ['mcp-server-fetch'],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'memory',
    name: 'Memory',
    category: 'local',
    description: 'Lightweight local knowledge graph for persistent facts across sessions.',
    icon_slug: 'memory',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@modelcontextprotocol/server-memory'],
    auth_hint: 'none',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'brave-search',
    name: 'Brave Search',
    category: 'search',
    description: 'Private web and local search powered by the Brave Search API.',
    icon_slug: 'brave-search',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@modelcontextprotocol/server-brave-search'],
    auth_hint: 'api_key',
    auth_env_hint: 'BRAVE_API_KEY',
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'atlassian',
    name: 'Atlassian / Jira',
    category: 'issue-tracking',
    description: 'Search Jira issues, sprint boards, and Confluence docs with OAuth.',
    icon_slug: 'atlassian',
    official: true,
    verified_url: 'https://mcp.atlassian.com/v1/sse',
    transport_kind: 'http',
    default_url: 'https://mcp.atlassian.com/v1/sse',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://support.atlassian.com/mcp',
  },
  {
    slug: 'google-drive',
    name: 'Google Drive',
    category: 'docs',
    description: 'Search documents, spreadsheets, and shared folders in Google Drive.',
    icon_slug: 'google-drive',
    official: true,
    verified_url: null,
    transport_kind: 'stdio',
    default_url: null,
    default_command: 'npx',
    default_args: ['-y', '@modelcontextprotocol/server-gdrive'],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://github.com/modelcontextprotocol/servers',
  },
  {
    slug: 'datadog',
    name: 'Datadog',
    category: 'observability',
    description: 'Query metrics, monitors, APM traces, and incident timelines.',
    icon_slug: 'datadog',
    official: true,
    verified_url: 'https://mcp.datadoghq.com/mcp',
    transport_kind: 'http',
    default_url: 'https://mcp.datadoghq.com/mcp',
    default_command: null,
    default_args: [],
    auth_hint: 'oauth',
    auth_env_hint: null,
    needs_folder_picker: false,
    folder_arg_placeholder: null,
    docs_url: 'https://docs.datadoghq.com',
  },
];

function toSecretEntries(inputs: readonly { readonly key: string; readonly value: string; readonly masked?: boolean }[] | undefined, existing: readonly SecretEntry[]): SecretEntry[] {
  if (!inputs) return [...existing];
  const existingMap = new Map<string, SecretEntry>();
  for (const item of existing) {
    existingMap.set(item.key, item);
  }
  return inputs
    .filter((entry) => entry.key.trim().length > 0)
    .map((entry) => {
      const prev = existingMap.get(entry.key);
      if (entry.masked && prev) {
        return prev;
      }
      const isSecret = /token|key|secret|auth|pass/i.test(entry.key);
      return {
        key: entry.key.trim(),
        value: isSecret ? '••••••••' : entry.value,
        is_secret: isSecret,
        masked: isSecret,
      };
    });
}

function transportFromInput(input: ServerTransportInput, prev?: ServerTransport): ServerTransport {
  if (input.kind === 'http') {
    const prevHeaders = prev && prev.kind === 'http' ? prev.headers : [];
    return {
      kind: 'http',
      url: input.url,
      headers: toSecretEntries(input.headers, prevHeaders),
      bearer_env: input.bearer_env ?? null,
      oauth_client_id: input.oauth_client_id ?? null,
      oauth_client_secret_env: input.oauth_client_secret_env ?? null,
      oauth_scopes: input.oauth_scopes ? [...input.oauth_scopes] : [],
      oauth_client_metadata_url: null,
      oauth_redirect_port: null,
    };
  }
  const prevEnv = prev && prev.kind === 'stdio' ? prev.env : [];
  return {
    kind: 'stdio',
    command: input.command,
    args: input.args ? [...input.args] : [],
    cwd: input.cwd ?? null,
    env: toSecretEntries(input.env, prevEnv),
  };
}

function buildManualSnippet(slug: ClientSlug, mcpUrl: string, profile: string | null): string {
  const url = profile && profile !== 'default' ? `${mcpUrl}/${profile}` : mcpUrl;
  if (slug === 'claude-desktop') {
    return prettyJson(
      JSON.stringify({
        mcpServers: {
          hemogoblin: {
            command: '~/.local/bin/hemogoblin',
            args: profile && profile !== 'default' ? ['stdio', '--profile', profile] : ['stdio'],
          },
        },
      }),
    );
  }
  if (slug === 'codex') {
    return `[mcp_servers.hemogoblin]\nurl = "${url}"\n`;
  }
  if (slug === 'opencode') {
    return prettyJson(
      JSON.stringify({
        mcp: {
          hemogoblin: {
            type: 'remote',
            url,
          },
        },
      }),
    );
  }
  return prettyJson(
    JSON.stringify({
      mcpServers: {
        hemogoblin: {
          url,
        },
      },
    }),
  );
}

export function createMockRpcTransport(): MockRpcHandle {
  const now = Date.now();
  const startedAtMs = now - 42 * 60 * 1000;
  let revision = 12;
  let catalogRevision = 4;
  let eventRevision = 18;
  let nextActivitySeq = 45;
  const listeners = new Set<(event: PushEvent) => void>();

  let settings: GatewaySettings = {
    theme: 'dark',
    separator: '__',
    hot_reload: true,
    host: '127.0.0.1',
    port: 7420,
    endpoint: '/mcp',
    debug: false,
    debug_log: null,
    open_at_login: true,
    open_at_login_supported: true,
    hide_dock_when_closed: false,
    default_profile: 'default',
    auth_token_required: false,
  };

  let cliInstalled = true;
  let isInApplications = true;
  const undoStack: UndoEntry[] = [];

  const liveSessions: ClientSession[] = [
    {
      session_id: 'sess-cursor-1',
      client_name: 'Cursor',
      client_version: '0.48.2',
      transport: 'http',
      connected_at_ms: now - 25 * 60 * 1000,
      last_seen_ms: now - 8_000,
      call_count: 19,
    },
    {
      session_id: 'sess-opencode-1',
      client_name: 'OpenCode',
      client_version: '1.2.0',
      transport: 'http',
      connected_at_ms: now - 11 * 60 * 1000,
      last_seen_ms: now - 41_000,
      call_count: 7,
    },
  ];

  let servers: MockServerRecord[] = [
    {
      id: 'linear_personal',
      name: 'Linear',
      groupKey: 'linear',
      iconSlug: 'linear',
      accountLabel: 'Personal',
      customPrefix: 'linear',
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'http',
        url: 'https://mcp.linear.app/mcp',
        headers: [],
        bearer_env: null,
        oauth_client_id: null,
        oauth_client_secret_env: null,
        oauth_scopes: ['read', 'write'],
        oauth_client_metadata_url: null,
        oauth_redirect_port: null,
      },
      status: 'connected',
      statusMessage: null,
      missingCommand: false,
      authKind: 'oauth',
      authStatus: 'authenticated',
      authUrl: null,
      authScope: 'read write',
      authIssuer: 'https://linear.app',
      authExpiresAtSecs: Math.floor(now / 1000) + 86400,
      authHasRefreshToken: true,
      authLastError: null,
      diagnosticCause: 'none',
      diagnosticLabel: null,
      diagnosticMessage: null,
      suggestedFix: null,
      stderrTail: null,
      protocolVersion: '2025-03-26',
      pid: null,
      rssKb: null,
      totalCalls: 42,
      errorCalls: 0,
      p50Us: 18_400,
      p95Us: 41_200,
      restarts: 0,
      allowTools: [],
      denyTools: [],
      disabledTools: ['delete_issue'],
    },
    {
      id: 'linear_work',
      name: 'Linear',
      groupKey: 'linear',
      iconSlug: 'linear',
      accountLabel: 'Work',
      customPrefix: 'linear_work',
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'http',
        url: 'https://mcp.linear.app/mcp',
        headers: [],
        bearer_env: null,
        oauth_client_id: null,
        oauth_client_secret_env: null,
        oauth_scopes: ['read', 'write'],
        oauth_client_metadata_url: null,
        oauth_redirect_port: null,
      },
      status: 'needs_auth',
      statusMessage: 'OAuth session expired for Work workspace.',
      missingCommand: false,
      authKind: 'oauth',
      authStatus: 'expired',
      authUrl: 'https://linear.app/oauth/authorize?client_id=hemogoblin&state=mock_work',
      authScope: 'read write',
      authIssuer: 'https://linear.app',
      authExpiresAtSecs: Math.floor(now / 1000) - 900,
      authHasRefreshToken: false,
      authLastError: 'Refresh token was revoked in workspace settings.',
      diagnosticCause: 'auth_expired',
      diagnosticLabel: 'Authentication expired',
      diagnosticMessage: 'Refresh token was revoked in workspace settings.',
      suggestedFix: 'Sign in again with your Work Linear account.',
      stderrTail: null,
      protocolVersion: '2025-03-26',
      pid: null,
      rssKb: null,
      totalCalls: 14,
      errorCalls: 2,
      p50Us: 22_100,
      p95Us: 48_900,
      restarts: 0,
      allowTools: [],
      denyTools: [],
      disabledTools: [],
    },
    {
      id: 'github',
      name: 'GitHub',
      groupKey: 'github',
      iconSlug: 'github',
      accountLabel: null,
      customPrefix: null,
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'http',
        url: 'https://api.githubcopilot.com/mcp/',
        headers: [{ key: 'Authorization', value: '••••••••', is_secret: true, masked: true }],
        bearer_env: null,
        oauth_client_id: null,
        oauth_client_secret_env: null,
        oauth_scopes: ['repo', 'read:org'],
        oauth_client_metadata_url: null,
        oauth_redirect_port: null,
      },
      status: 'connected',
      statusMessage: null,
      missingCommand: false,
      authKind: 'oauth',
      authStatus: 'authenticated',
      authUrl: null,
      authScope: 'repo read:org',
      authIssuer: 'https://github.com',
      authExpiresAtSecs: Math.floor(now / 1000) + 43200,
      authHasRefreshToken: true,
      authLastError: null,
      diagnosticCause: 'none',
      diagnosticLabel: null,
      diagnosticMessage: null,
      suggestedFix: null,
      stderrTail: null,
      protocolVersion: '2025-03-26',
      pid: null,
      rssKb: null,
      totalCalls: 67,
      errorCalls: 1,
      p50Us: 14_200,
      p95Us: 36_800,
      restarts: 0,
      allowTools: [],
      denyTools: ['delete_repository'],
      disabledTools: ['merge_pull_request'],
    },
    {
      id: 'filesystem',
      name: 'Filesystem',
      groupKey: 'filesystem',
      iconSlug: 'filesystem',
      accountLabel: null,
      customPrefix: 'fs',
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'stdio',
        command: '/opt/homebrew/bin/npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '/Users/demo/Projects'],
        cwd: '/Users/demo/Projects',
        env: [{ key: 'NODE_ENV', value: 'production', is_secret: false, masked: false }],
      },
      status: 'connected',
      statusMessage: null,
      missingCommand: false,
      authKind: 'none',
      authStatus: 'not_required',
      authUrl: null,
      authScope: null,
      authIssuer: null,
      authExpiresAtSecs: null,
      authHasRefreshToken: false,
      authLastError: null,
      diagnosticCause: 'none',
      diagnosticLabel: null,
      diagnosticMessage: null,
      suggestedFix: null,
      stderrTail: 'Secure MCP Filesystem Server running on stdio\nAllowed directories: /Users/demo/Projects',
      protocolVersion: '2025-03-26',
      pid: 48219,
      rssKb: 38_400,
      totalCalls: 112,
      errorCalls: 0,
      p50Us: 480,
      p95Us: 1_940,
      restarts: 0,
      allowTools: [],
      denyTools: [],
      disabledTools: ['move_file'],
    },
    {
      id: 'context7',
      name: 'Context7',
      groupKey: 'context7',
      iconSlug: 'context7',
      accountLabel: null,
      customPrefix: null,
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'http',
        url: 'https://mcp.context7.com/mcp',
        headers: [],
        bearer_env: null,
        oauth_client_id: null,
        oauth_client_secret_env: null,
        oauth_scopes: [],
        oauth_client_metadata_url: null,
        oauth_redirect_port: null,
      },
      status: 'connected',
      statusMessage: null,
      missingCommand: false,
      authKind: 'none',
      authStatus: 'not_required',
      authUrl: null,
      authScope: null,
      authIssuer: null,
      authExpiresAtSecs: null,
      authHasRefreshToken: false,
      authLastError: null,
      diagnosticCause: 'none',
      diagnosticLabel: null,
      diagnosticMessage: null,
      suggestedFix: null,
      stderrTail: null,
      protocolVersion: '2025-03-26',
      pid: null,
      rssKb: null,
      totalCalls: 29,
      errorCalls: 0,
      p50Us: 38_600,
      p95Us: 84_000,
      restarts: 0,
      allowTools: [],
      denyTools: [],
      disabledTools: [],
    },
    {
      id: 'sqlite_local',
      name: 'SQLite',
      groupKey: 'sqlite',
      iconSlug: 'sqlite',
      accountLabel: 'Analytics',
      customPrefix: 'sqlite',
      enabled: true,
      autoRestart: true,
      lazyStart: false,
      transport: {
        kind: 'stdio',
        command: 'uvx',
        args: ['mcp-server-sqlite', '--db-path', '/Users/demo/data/analytics.db'],
        cwd: '/Users/demo/data',
        env: [],
      },
      status: 'error',
      statusMessage: 'Command “uvx” was not found on PATH.',
      missingCommand: true,
      authKind: 'none',
      authStatus: 'not_required',
      authUrl: null,
      authScope: null,
      authIssuer: null,
      authExpiresAtSecs: null,
      authHasRefreshToken: false,
      authLastError: null,
      diagnosticCause: 'missing_command',
      diagnosticLabel: 'Command not found',
      diagnosticMessage: 'Could not locate executable “uvx” in login shell PATH.',
      suggestedFix: 'Install uv (`brew install uv`) or replace the command with its full path.',
      stderrTail: 'spawn uvx: ENOENT (no such file or directory)',
      protocolVersion: null,
      pid: null,
      rssKb: null,
      totalCalls: 0,
      errorCalls: 3,
      p50Us: 0,
      p95Us: 0,
      restarts: 2,
      allowTools: [],
      denyTools: [],
      disabledTools: [],
    },
  ];

  interface MockToolDef {
    readonly serverId: string;
    readonly upstreamName: string;
    readonly title: string;
    readonly description: string;
    readonly estTokens: number;
    readonly schemaJson: string;
    readonly readOnly: boolean;
    readonly destructive: boolean;
    readonly idempotent: boolean;
    callCount: number;
    lastCalledMs: number | null;
    schemaChanged: boolean;
    schemaDiff: string | null;
  }

  let toolDefs: MockToolDef[] = [
    {
      serverId: 'github',
      upstreamName: 'search_issues',
      title: 'Search issues',
      description: 'Search issues and pull requests across repositories with GitHub query syntax.',
      estTokens: 1420,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          query: { type: 'string', description: 'GitHub search query, for example is:open label:bug' },
          per_page: { type: 'integer', default: 20 },
        },
        required: ['query'],
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 28,
      lastCalledMs: now - 14_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'github',
      upstreamName: 'create_pull_request',
      title: 'Create pull request',
      description: 'Open a new pull request from a head branch into a target base branch.',
      estTokens: 1180,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          owner: { type: 'string' },
          repo: { type: 'string' },
          title: { type: 'string' },
          head: { type: 'string' },
          base: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['owner', 'repo', 'title', 'head', 'base'],
      }),
      readOnly: false,
      destructive: false,
      idempotent: false,
      callCount: 9,
      lastCalledMs: now - 180_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'github',
      upstreamName: 'merge_pull_request',
      title: 'Merge pull request',
      description: 'Merge an open pull request into its target branch immediately.',
      estTokens: 960,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          owner: { type: 'string' },
          repo: { type: 'string' },
          pull_number: { type: 'integer' },
          merge_method: { type: 'string', enum: ['merge', 'squash', 'rebase'] },
        },
        required: ['owner', 'repo', 'pull_number'],
      }),
      readOnly: false,
      destructive: true,
      idempotent: false,
      callCount: 0,
      lastCalledMs: null,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'github',
      upstreamName: 'delete_repository',
      title: 'Delete repository',
      description: 'Permanently delete a GitHub repository and all associated data.',
      estTokens: 540,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: { owner: { type: 'string' }, repo: { type: 'string' } },
        required: ['owner', 'repo'],
      }),
      readOnly: false,
      destructive: true,
      idempotent: false,
      callCount: 0,
      lastCalledMs: null,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'linear_personal',
      upstreamName: 'list_issues',
      title: 'List issues',
      description: 'List Linear issues filtered by team, assignee, cycle, or workflow state.',
      estTokens: 1310,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          team: { type: 'string' },
          state: { type: 'string' },
          limit: { type: 'integer', default: 25 },
        },
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 24,
      lastCalledMs: now - 52_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'linear_personal',
      upstreamName: 'create_issue',
      title: 'Create issue',
      description: 'Create a new issue in a Linear team with title, description, priority, and labels.',
      estTokens: 1090,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          teamId: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'integer' },
        },
        required: ['teamId', 'title'],
      }),
      readOnly: false,
      destructive: false,
      idempotent: false,
      callCount: 11,
      lastCalledMs: now - 420_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'linear_personal',
      upstreamName: 'delete_issue',
      title: 'Delete issue',
      description: 'Archive or permanently delete a Linear issue by identifier.',
      estTokens: 480,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: { issueId: { type: 'string' } },
        required: ['issueId'],
      }),
      readOnly: false,
      destructive: true,
      idempotent: false,
      callCount: 0,
      lastCalledMs: null,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'filesystem',
      upstreamName: 'read_file',
      title: 'Read file',
      description: 'Read UTF-8 contents of a file within allowed project directories.',
      estTokens: 640,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 74,
      lastCalledMs: now - 6_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'filesystem',
      upstreamName: 'write_file',
      title: 'Write file',
      description: 'Create or overwrite a file inside an allowed project directory.',
      estTokens: 780,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      }),
      readOnly: false,
      destructive: true,
      idempotent: true,
      callCount: 19,
      lastCalledMs: now - 95_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'filesystem',
      upstreamName: 'search_files',
      title: 'Search files',
      description: 'Recursively search for file paths matching a glob pattern.',
      estTokens: 590,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          path: { type: 'string' },
          pattern: { type: 'string' },
        },
        required: ['path', 'pattern'],
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 19,
      lastCalledMs: now - 120_000,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'filesystem',
      upstreamName: 'move_file',
      title: 'Move file',
      description: 'Move or rename a file or directory within allowed roots.',
      estTokens: 520,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          source: { type: 'string' },
          destination: { type: 'string' },
        },
        required: ['source', 'destination'],
      }),
      readOnly: false,
      destructive: true,
      idempotent: false,
      callCount: 0,
      lastCalledMs: null,
      schemaChanged: false,
      schemaDiff: null,
    },
    {
      serverId: 'context7',
      upstreamName: 'query_docs',
      title: 'Query docs',
      description: 'Retrieve version-accurate documentation snippets for an installed package.',
      estTokens: 1240,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: {
          libraryId: { type: 'string' },
          query: { type: 'string' },
        },
        required: ['libraryId', 'query'],
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 29,
      lastCalledMs: now - 33_000,
      schemaChanged: true,
      schemaDiff: 'description changed; input_schema changed (212B -> 268B)',
    },
    {
      serverId: 'context7',
      upstreamName: 'resolve_library_id',
      title: 'Resolve library ID',
      description: 'Resolve a package name to its canonical Context7 library identifier.',
      estTokens: 610,
      schemaJson: JSON.stringify({
        type: 'object',
        properties: { libraryName: { type: 'string' } },
        required: ['libraryName'],
      }),
      readOnly: true,
      destructive: false,
      idempotent: true,
      callCount: 0,
      lastCalledMs: null,
      schemaChanged: false,
      schemaDiff: null,
    },
  ];

  interface MockProfileDef {
    name: string;
    displayName: string;
    mode: 'explicit' | 'dynamic';
    servers: string[];
    disabledTools: string[];
    allowTools: string[];
    denyTools: string[];
    isImplicit: boolean;
  }

  let profiles: MockProfileDef[] = [
    {
      name: 'default',
      displayName: 'Default',
      mode: 'explicit',
      servers: [],
      disabledTools: [],
      allowTools: [],
      denyTools: [],
      isImplicit: true,
    },
    {
      name: 'coding',
      displayName: 'Coding (Fast)',
      mode: 'explicit',
      servers: ['github', 'filesystem', 'context7'],
      disabledTools: [],
      allowTools: [],
      denyTools: [],
      isImplicit: false,
    },
    {
      name: 'dynamic_all',
      displayName: 'All tools (Dynamic)',
      mode: 'dynamic',
      servers: [],
      disabledTools: [],
      allowTools: [],
      denyTools: [],
      isImplicit: false,
    },
  ];

  let clients: ClientInfo[] = [
    {
      slug: 'cursor',
      label: 'Cursor',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'connected',
      primary_path: '~/.cursor/mcp.json',
      primary_scope: 'global',
      assigned_profile: 'default',
      live_sessions: [liveSessions[0]!],
      files: [
        {
          path: '~/.cursor/mcp.json',
          scope: 'global',
          has_hemogoblin: true,
          hemogoblin_ids: ['hemogoblin'],
          server_count: 1,
          server_ids: ['hemogoblin'],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('cursor', 'http://127.0.0.1:7420/mcp', 'default'),
      backups: [
        {
          backup_path: '~/.config/hemogoblin/backups/cursor-2026-04-12T10-14-00Z.json.bak',
          file_name: 'cursor-2026-04-12T10-14-00Z.json.bak',
          timestamp: '2026-04-12 10:14:00',
          target_path: '~/.cursor/mcp.json',
          size_bytes: 412,
        },
      ],
    },
    {
      slug: 'opencode',
      label: 'OpenCode',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'connected',
      primary_path: '~/.config/opencode/opencode.json',
      primary_scope: 'global',
      assigned_profile: 'coding',
      live_sessions: [liveSessions[1]!],
      files: [
        {
          path: '~/.config/opencode/opencode.json',
          scope: 'global',
          has_hemogoblin: true,
          hemogoblin_ids: ['hemogoblin'],
          server_count: 1,
          server_ids: ['hemogoblin'],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('opencode', 'http://127.0.0.1:7420/mcp', 'coding'),
      backups: [],
    },
    {
      slug: 'claude-desktop',
      label: 'Claude Desktop',
      config_format: 'jsonc',
      supports_http: false,
      default_stdio: true,
      found: true,
      status: 'standalone',
      primary_path: '~/Library/Application Support/Claude/claude_desktop_config.json',
      primary_scope: 'global',
      assigned_profile: null,
      live_sessions: [],
      files: [
        {
          path: '~/Library/Application Support/Claude/claude_desktop_config.json',
          scope: 'global',
          has_hemogoblin: false,
          hemogoblin_ids: [],
          server_count: 2,
          server_ids: ['github', 'notion'],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [
        {
          id: 'github',
          name: 'GitHub',
          transport_kind: 'http',
          target: 'https://api.githubcopilot.com/mcp/',
          already_imported: true,
          workspace_bound: false,
          source_path: '~/Library/Application Support/Claude/claude_desktop_config.json',
          scope: 'global',
        },
        {
          id: 'notion',
          name: 'Notion',
          transport_kind: 'http',
          target: 'https://mcp.notion.com/mcp',
          already_imported: false,
          workspace_bound: false,
          source_path: '~/Library/Application Support/Claude/claude_desktop_config.json',
          scope: 'global',
        },
      ],
      warnings: [],
      manual_snippet: buildManualSnippet('claude-desktop', 'http://127.0.0.1:7420/mcp', null),
      backups: [],
    },
    {
      slug: 'claude-code',
      label: 'Claude Code',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'mixed',
      primary_path: '~/.claude.json',
      primary_scope: 'global',
      assigned_profile: 'default',
      live_sessions: [],
      files: [
        {
          path: '~/.claude.json',
          scope: 'global',
          has_hemogoblin: true,
          hemogoblin_ids: ['hemogoblin'],
          server_count: 2,
          server_ids: ['hemogoblin', 'sentry'],
          workspace_scoped_server_ids: [],
          warnings: ['1 standalone MCP server still runs directly outside Hemogoblin.'],
        },
      ],
      importable_servers: [
        {
          id: 'sentry',
          name: 'Sentry',
          transport_kind: 'http',
          target: 'https://mcp.sentry.dev/mcp',
          already_imported: false,
          workspace_bound: false,
          source_path: '~/.claude.json',
          scope: 'global',
        },
      ],
      warnings: ['1 standalone MCP server still runs directly outside Hemogoblin.'],
      manual_snippet: buildManualSnippet('claude-code', 'http://127.0.0.1:7420/mcp', 'default'),
      backups: [],
    },
    {
      slug: 'vscode',
      label: 'VS Code',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'standalone',
      primary_path: './.vscode/mcp.json',
      primary_scope: 'workspace',
      assigned_profile: null,
      live_sessions: [],
      files: [
        {
          path: './.vscode/mcp.json',
          scope: 'workspace',
          has_hemogoblin: false,
          hemogoblin_ids: [],
          server_count: 2,
          server_ids: ['repo_docs', 'stripe'],
          workspace_scoped_server_ids: ['repo_docs'],
          warnings: ['“repo_docs” uses ${workspaceFolder} and stays scoped to this workspace by default.'],
        },
      ],
      importable_servers: [
        {
          id: 'repo_docs',
          name: 'Repo Docs',
          transport_kind: 'stdio',
          target: 'node ${workspaceFolder}/scripts/docs-mcp.js',
          already_imported: false,
          workspace_bound: true,
          source_path: './.vscode/mcp.json',
          scope: 'workspace',
        },
        {
          id: 'stripe',
          name: 'Stripe',
          transport_kind: 'http',
          target: 'https://mcp.stripe.com',
          already_imported: false,
          workspace_bound: false,
          source_path: './.vscode/mcp.json',
          scope: 'workspace',
        },
      ],
      warnings: ['“repo_docs” uses ${workspaceFolder} and stays scoped to this workspace by default.'],
      manual_snippet: buildManualSnippet('vscode', 'http://127.0.0.1:7420/mcp', null),
      backups: [],
    },
    {
      slug: 'codex',
      label: 'Codex',
      config_format: 'toml',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'empty',
      primary_path: '~/.codex/config.toml',
      primary_scope: 'global',
      assigned_profile: null,
      live_sessions: [],
      files: [
        {
          path: '~/.codex/config.toml',
          scope: 'global',
          has_hemogoblin: false,
          hemogoblin_ids: [],
          server_count: 0,
          server_ids: [],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('codex', 'http://127.0.0.1:7420/mcp', null),
      backups: [],
    },
    {
      slug: 'windsurf',
      label: 'Windsurf',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: false,
      status: 'not_found',
      primary_path: '~/.codeium/windsurf/mcp_config.json',
      primary_scope: 'global',
      assigned_profile: null,
      live_sessions: [],
      files: [],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('windsurf', 'http://127.0.0.1:7420/mcp', null),
      backups: [],
    },
    {
      slug: 'zed',
      label: 'Zed',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'empty',
      primary_path: '~/.config/zed/settings.json',
      primary_scope: 'global',
      assigned_profile: null,
      live_sessions: [],
      files: [
        {
          path: '~/.config/zed/settings.json',
          scope: 'global',
          has_hemogoblin: false,
          hemogoblin_ids: [],
          server_count: 0,
          server_ids: [],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('zed', 'http://127.0.0.1:7420/mcp', null),
      backups: [],
    },
    {
      slug: 'antigravity',
      label: 'Antigravity',
      config_format: 'jsonc',
      supports_http: true,
      default_stdio: false,
      found: true,
      status: 'connected',
      primary_path: '~/.gemini/antigravity/mcp_config.json',
      primary_scope: 'global',
      assigned_profile: 'default',
      live_sessions: [],
      files: [
        {
          path: '~/.gemini/antigravity/mcp_config.json',
          scope: 'global',
          has_hemogoblin: true,
          hemogoblin_ids: ['hemogoblin'],
          server_count: 1,
          server_ids: ['hemogoblin'],
          workspace_scoped_server_ids: [],
          warnings: [],
        },
      ],
      importable_servers: [],
      warnings: [],
      manual_snippet: buildManualSnippet('antigravity', 'http://127.0.0.1:7420/mcp', 'default'),
      backups: [],
    },
  ];

  let activity: ActivityEntry[] = [
    {
      seq: 44,
      timestamp_ms: now - 6_000,
      transport: 'http',
      server_id: 'filesystem',
      server_name: 'Filesystem',
      account_label: null,
      client_name: 'Cursor',
      method: 'tools/call',
      target: 'fs__read_file',
      status: 'ok',
      latency_us: 480,
      req_bytes: 162,
      res_bytes: 1840,
      est_tokens: 460,
      request_preview: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'fs__read_file', arguments: { path: '/Users/demo/Projects/hemogoblin/README.md' } },
        id: 44,
      }),
      response_preview: JSON.stringify({
        content: [{ type: 'text', text: '# Hemogoblin\nLocal MCP gateway for macOS and Linux.' }],
        isError: false,
      }),
      error_message: null,
    },
    {
      seq: 43,
      timestamp_ms: now - 14_000,
      transport: 'http',
      server_id: 'github',
      server_name: 'GitHub',
      account_label: null,
      client_name: 'Cursor',
      method: 'tools/call',
      target: 'github__search_issues',
      status: 'ok',
      latency_us: 14_200,
      req_bytes: 218,
      res_bytes: 1410,
      est_tokens: 352,
      request_preview: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'github__search_issues',
          arguments: { query: 'is:open label:bug', token: '••••••••' },
        },
        id: 43,
      }),
      response_preview: JSON.stringify({
        issues: [{ number: 194, title: 'Fix reconnect backoff under offline resume', state: 'open' }],
        count: 1,
      }),
      error_message: null,
    },
    {
      seq: 42,
      timestamp_ms: now - 26_000,
      transport: 'http',
      server_id: 'linear_work',
      server_name: 'Linear',
      account_label: 'Work',
      client_name: 'OpenCode',
      method: 'tools/call',
      target: 'linear_work__list_issues',
      status: 'error',
      latency_us: 19_600,
      req_bytes: 190,
      res_bytes: 244,
      est_tokens: 61,
      request_preview: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'linear_work__list_issues', arguments: { team: 'ENG', state: 'In Progress' } },
        id: 42,
      }),
      response_preview: JSON.stringify({
        error: { code: -32001, message: 'HTTP 401 Unauthorized: Bearer •••••••• expired' },
      }),
      error_message: 'Linear · Work returned 401 Unauthorized (OAuth token expired). Sign in again to restore access.',
    },
    {
      seq: 41,
      timestamp_ms: now - 52_000,
      transport: 'http',
      server_id: 'linear_personal',
      server_name: 'Linear',
      account_label: 'Personal',
      client_name: 'Cursor',
      method: 'tools/call',
      target: 'linear__list_issues',
      status: 'ok',
      latency_us: 21_400,
      req_bytes: 174,
      res_bytes: 980,
      est_tokens: 245,
      request_preview: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: { name: 'linear__list_issues', arguments: { limit: 10 } },
        id: 41,
      }),
      response_preview: JSON.stringify({
        issues: [{ id: 'PER-41', title: 'Polish keyboard navigation in Tools view', state: 'In Progress' }],
      }),
      error_message: null,
    },
    {
      seq: 40,
      timestamp_ms: now - 115_000,
      transport: 'http',
      server_id: 'context7',
      server_name: 'Context7',
      account_label: null,
      client_name: 'OpenCode',
      method: 'tools/call',
      target: 'context7__query_docs',
      status: 'ok',
      latency_us: 38_600,
      req_bytes: 205,
      res_bytes: 2012,
      est_tokens: 503,
      request_preview: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'context7__query_docs',
          arguments: { libraryId: '/tanstack/virtual', query: 'dynamic row height' },
        },
        id: 40,
      }),
      response_preview: JSON.stringify({
        snippets: [{ title: 'useVirtualizer measureElement', lines: 24 }],
      }),
      error_message: null,
    },
  ];

  function emit(ev: PushEvent): void {
    for (const listener of listeners) {
      listener(ev);
    }
  }

  function effectivePrefix(srv: MockServerRecord): string {
    return srv.customPrefix !== null ? srv.customPrefix : srv.id;
  }

  function publicToolName(srv: MockServerRecord, upstreamName: string): string {
    const pref = effectivePrefix(srv);
    return pref.length > 0 ? `${pref}${settings.separator}${upstreamName}` : upstreamName;
  }

  function computeToolsForProfile(profileName?: string | null): ListToolsResult {
    const targetName = profileName ?? settings.default_profile;
    const prof = profiles.find((p) => p.name === targetName) ?? profiles[0]!;
    const allowedServerSet = prof.servers.length > 0 ? new Set(prof.servers) : null;
    const perServerMap = new Map<
      string,
      {
        server_id: string;
        server_name: string;
        account_label: string | null;
        active_tokens: number;
        suppressed_tokens: number;
        active_tool_count: number;
        total_tool_count: number;
      }
    >();

    const tools: ToolItem[] = [];
    let totalActiveTokens = 0;
    let totalSavedTokens = 0;
    let activeTools = 0;
    let suppressedTools = 0;

    for (const srv of servers) {
      if (allowedServerSet && !allowedServerSet.has(srv.id)) continue;
      const srvTools = toolDefs.filter((t) => t.serverId === srv.id);
      const breakdown = {
        server_id: srv.id,
        server_name: srv.name,
        account_label: srv.accountLabel,
        active_tokens: 0,
        suppressed_tokens: 0,
        active_tool_count: 0,
        total_tool_count: srvTools.length,
      };

      for (const td of srvTools) {
        const pub = publicToolName(srv, td.upstreamName);
        const deniedByConfig =
          srv.denyTools.includes(td.upstreamName) ||
          (srv.allowTools.length > 0 && !srv.allowTools.includes(td.upstreamName));
        const disabledBySwitch =
          srv.disabledTools.includes(td.upstreamName) || prof.disabledTools.includes(pub);
        const lockedByConfig = deniedByConfig || !srv.enabled;
        const enabled = !lockedByConfig && !disabledBySwitch;

        if (enabled) {
          activeTools += 1;
          totalActiveTokens += td.estTokens;
          breakdown.active_tool_count += 1;
          breakdown.active_tokens += td.estTokens;
        } else {
          suppressedTools += 1;
          totalSavedTokens += td.estTokens;
          breakdown.suppressed_tokens += td.estTokens;
        }

        tools.push({
          public_name: pub,
          server_id: srv.id,
          server_name: srv.name,
          account_label: srv.accountLabel,
          upstream_name: td.upstreamName,
          title: td.title,
          description: td.description,
          enabled,
          locked_by_config: lockedByConfig,
          connection_id: 1,
          schema_bytes: td.schemaJson.length,
          est_tokens: td.estTokens,
          input_schema_json: td.schemaJson,
          output_schema_json: null,
          annotations: {
            title: td.title,
            read_only: td.readOnly,
            destructive: td.destructive,
            idempotent: td.idempotent,
            open_world: srv.transport.kind === 'http',
          },
          call_count: td.callCount,
          last_called_ms: td.lastCalledMs,
          schema_hash: `sha256:${pub}:${td.schemaChanged ? 'v2' : 'v1'}`,
          schema_changed: td.schemaChanged,
          schema_diff: td.schemaDiff,
          llm_name_valid: pub.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(pub),
          llm_name_warning:
            pub.length > 64 ? 'Tool name exceeds 64 characters; some clients may reject it.' : null,
        });
      }
      if (srvTools.length > 0) {
        perServerMap.set(srv.id, breakdown);
      }
    }

    tools.sort((a, b) => b.est_tokens - a.est_tokens);

    const resources: ResourceItem[] = [
      {
        public_uri: 'file:///Users/demo/Projects/hemogoblin/README.md',
        server_id: 'filesystem',
        server_name: 'Filesystem',
        upstream_uri: 'file:///Users/demo/Projects/hemogoblin/README.md',
        name: 'README.md',
      },
      {
        public_uri: 'linear://workspace/cycles/current',
        server_id: 'linear_personal',
        server_name: 'Linear',
        upstream_uri: 'linear://workspace/cycles/current',
        name: 'Current Linear Cycle',
      },
    ];

    const prompts: PromptItem[] = [
      {
        public_name: 'github__review_pr',
        server_id: 'github',
        server_name: 'GitHub',
        upstream_name: 'review_pr',
        description: 'Structured code review checklist for an open pull request.',
      },
      {
        public_name: 'linear__triage_inbox',
        server_id: 'linear_personal',
        server_name: 'Linear',
        upstream_name: 'triage_inbox',
        description: 'Summarize untriaged issues and suggest priorities and labels.',
      },
    ];

    const cursorSeverity: 'healthy' | 'warning' | 'exceeded' =
      activeTools > 40 ? 'exceeded' : activeTools >= 32 ? 'warning' : 'healthy';

    const effectiveActive = prof.mode === 'dynamic' ? 2 : activeTools;

    return {
      profile: prof.name,
      profile_mode: prof.mode,
      context: {
        total_active_tokens: totalActiveTokens,
        total_saved_tokens: totalSavedTokens,
        active_tools: activeTools,
        suppressed_tools: suppressedTools,
        dynamic_meta_tokens: 620,
        per_server: Array.from(perServerMap.values()).sort((a, b) => b.active_tokens - a.active_tokens),
      },
      client_cap_warnings: [
        {
          client_slug: 'cursor',
          client_label: 'Cursor',
          limit: 40,
          current_active: effectiveActive,
          severity: prof.mode === 'dynamic' ? 'healthy' : cursorSeverity,
          message:
            prof.mode === 'dynamic'
              ? 'Dynamic discovery exposes 2 meta-tools — healthy for Cursor'
              : cursorSeverity === 'exceeded'
                ? `${activeTools} / 40 tools — exceeds Cursor's 40-tool cap`
                : `${activeTools} / 40 tools · Healthy for Cursor`,
        },
      ],
      tools,
      resources,
      prompts,
    };
  }

  function buildAttentionItems(): AttentionItem[] {
    const items: AttentionItem[] = [];
    for (const srv of servers) {
      if (!srv.enabled) continue;
      if (srv.status === 'needs_auth' || srv.authStatus === 'expired') {
        items.push({
          id: `auth:${srv.id}`,
          kind: 'auth_expired',
          server_id: srv.id,
          tool_name: null,
          title: `${srv.name}${srv.accountLabel ? ` · ${srv.accountLabel}` : ''} · Needs sign-in`,
          detail: srv.authLastError ?? 'OAuth session expired.',
          suggested_fix: srv.suggestedFix,
          action: 'sign_in',
        });
      } else if (srv.missingCommand) {
        items.push({
          id: `cmd:${srv.id}`,
          kind: 'missing_command',
          server_id: srv.id,
          tool_name: null,
          title: `${srv.name}${srv.accountLabel ? ` · ${srv.accountLabel}` : ''} · Command not found`,
          detail: srv.diagnosticMessage ?? srv.statusMessage ?? 'Executable not found on PATH.',
          suggested_fix: srv.suggestedFix,
          action: 'fix_path',
        });
      } else if (srv.status === 'error') {
        items.push({
          id: `err:${srv.id}`,
          kind: 'server_error',
          server_id: srv.id,
          tool_name: null,
          title: `${srv.name}${srv.accountLabel ? ` · ${srv.accountLabel}` : ''} · Connection issue`,
          detail: srv.statusMessage ?? 'Server exited unexpectedly.',
          suggested_fix: srv.suggestedFix,
          action: 'restart',
        });
      }
    }
    const toolsSnapshot = computeToolsForProfile(settings.default_profile);
    for (const t of toolsSnapshot.tools) {
      if (t.schema_changed) {
        items.push({
          id: `schema:${t.public_name}`,
          kind: 'schema_changed',
          server_id: t.server_id,
          tool_name: t.public_name,
          title: `${t.public_name} schema changed`,
          detail: t.schema_diff ?? 'Tool definition changed since last approval.',
          suggested_fix: 'Review the updated description and schema before approving.',
          action: 'review_schema',
        });
      }
    }
    return items;
  }

  function buildProfiles(): Profile[] {
    const baseUrl = `http://${settings.host}:${settings.port}${settings.endpoint}`;
    return profiles.map((p) => {
      const t = computeToolsForProfile(p.name);
      return {
        name: p.name,
        display_name: p.displayName,
        mode: p.mode,
        servers: [...p.servers],
        disabled_tools: [...p.disabledTools],
        allow_tools: [...p.allowTools],
        deny_tools: [...p.denyTools],
        is_default: p.name === settings.default_profile,
        is_implicit: p.isImplicit,
        active_tools: t.context.active_tools,
        active_tokens: t.context.total_active_tokens,
        dynamic_meta_tokens: t.context.dynamic_meta_tokens,
        endpoint_url: p.name === 'default' ? baseUrl : `${baseUrl}/${p.name}`,
      };
    });
  }

  function buildBootstrap(): BootstrapResult {
    const tools = computeToolsForProfile(settings.default_profile);
    const attention = buildAttentionItems();
    const lastUndo = undoStack[undoStack.length - 1];
    const mcpUrl = `http://${settings.host}:${settings.port}${settings.endpoint}`;
    return {
      version: '0.3.0',
      config_path: '~/.config/hemogoblin/hemogoblin.toml',
      platform: 'macos',
      is_in_applications: isInApplications,
      cli_installed: cliInstalled,
      cli_symlink_path: cliInstalled ? '~/.local/bin/hemogoblin' : null,
      settings: { ...settings },
      gateway: {
        listening: true,
        host: settings.host,
        port: settings.port,
        bound_port: settings.port,
        endpoint: settings.endpoint,
        mcp_url: mcpUrl,
        restart_required: false,
        listener_error: null,
        retrying_port: null,
        connecting: false,
        started_at_ms: startedAtMs,
        revision,
        catalog_revision: catalogRevision,
        event_revision: eventRevision,
      },
      default_profile: settings.default_profile,
      profiles: buildProfiles(),
      active_sessions: [...liveSessions],
      counts: {
        servers_total: servers.length,
        servers_connected: servers.filter((s) => s.status === 'connected').length,
        servers_error: servers.filter((s) => s.status === 'error').length,
        servers_needs_auth: servers.filter((s) => s.status === 'needs_auth').length,
        tools_active: tools.context.active_tools,
        tools_total: tools.tools.length,
        tools_suppressed: tools.context.suppressed_tools,
        active_tokens: tools.context.total_active_tokens,
        saved_tokens: tools.context.total_saved_tokens,
        clients_connected: clients.filter((c) => c.status === 'connected').length,
        clients_detected: clients.filter((c) => c.found).length,
        activity_count: activity.length,
        activity_errors: activity.filter((a) => a.status !== 'ok').length,
      },
      reload_error: null,
      needs_attention_count: attention.length,
      attention_items: attention,
      can_undo: undoStack.length > 0,
      undo_label: lastUndo ? lastUndo.label : null,
    };
  }

  function buildConnections(): readonly ConnectionGroup[] {
    const toolsData = computeToolsForProfile(settings.default_profile);
    const groupMap = new Map<string, ConnectionGroup & { accounts: ConnectionAccount[] }>();

    for (const srv of servers) {
      const srvTools = toolsData.tools.filter((t) => t.server_id === srv.id);
      const activeTools = srvTools.filter((t) => t.enabled);
      const activeTokens = activeTools.reduce((sum, t) => sum + t.est_tokens, 0);
      const suppressedTokens = srvTools.filter((t) => !t.enabled).reduce((sum, t) => sum + t.est_tokens, 0);

      const acct: ConnectionAccount = {
        id: srv.id,
        name: srv.name,
        account_label: srv.accountLabel,
        prefix: effectivePrefix(srv),
        custom_prefix: srv.customPrefix,
        enabled: srv.enabled,
        auto_restart: srv.autoRestart,
        lazy_start: srv.lazyStart,
        transport_kind: srv.transport.kind,
        transport: srv.transport,
        status: srv.status,
        status_label:
          srv.status === 'connected'
            ? 'Connected'
            : srv.status === 'needs_auth'
              ? 'Sign in required'
              : srv.status === 'error'
                ? 'Needs attention'
                : srv.status === 'stopped'
                  ? srv.enabled
                    ? 'Stopped'
                    : 'Paused'
                  : 'Starting',
        status_message: srv.statusMessage,
        missing_command: srv.missingCommand,
        auth_kind: srv.authKind,
        auth_status: srv.authStatus,
        auth_status_label:
          srv.authStatus === 'authenticated'
            ? 'Signed in'
            : srv.authStatus === 'expired'
              ? 'Expired'
              : srv.authStatus === 'needs_auth'
                ? 'Sign in required'
                : srv.authStatus === 'configured'
                  ? 'Configured'
                  : 'No auth',
        auth_url: srv.authUrl,
        auth_scope: srv.authScope,
        auth_issuer: srv.authIssuer,
        auth_expires_at_secs: srv.authExpiresAtSecs,
        auth_has_refresh_token: srv.authHasRefreshToken,
        auth_permission_denied: false,
        auth_last_error: srv.authLastError,
        diagnostic_cause: srv.diagnosticCause,
        diagnostic_label: srv.diagnosticLabel,
        diagnostic_message: srv.diagnosticMessage,
        suggested_fix: srv.suggestedFix,
        tool_count: srvTools.length,
        active_tool_count: activeTools.length,
        active_tokens: activeTokens,
        suppressed_tokens: suppressedTokens,
        stderr_tail: srv.stderrTail,
        protocol_version: srv.protocolVersion,
        pid: srv.pid,
        rss_kb: srv.rssKb,
        total_calls: srv.totalCalls,
        error_calls: srv.errorCalls,
        p50_us: srv.p50Us,
        p95_us: srv.p95Us,
        restarts: srv.restarts,
        filters: {
          allow_tools: [...srv.allowTools],
          deny_tools: [...srv.denyTools],
          disabled_tools: [...srv.disabledTools],
          allow_resources: [],
          deny_resources: [],
          allow_prompts: [],
          deny_prompts: [],
        },
      };

      const existing = groupMap.get(srv.groupKey);
      const needsAttn = srv.enabled && (srv.status === 'error' || srv.status === 'needs_auth');
      if (existing) {
        existing.accounts.push(acct);
        groupMap.set(srv.groupKey, {
          ...existing,
          connected_count: existing.connected_count + (srv.status === 'connected' ? 1 : 0),
          attention_count: existing.attention_count + (needsAttn ? 1 : 0),
          total_tools: existing.total_tools + acct.tool_count,
          active_tools: existing.active_tools + acct.active_tool_count,
          active_tokens: existing.active_tokens + acct.active_tokens,
        });
      } else {
        groupMap.set(srv.groupKey, {
          group_key: srv.groupKey,
          display_name: srv.name,
          icon_slug: srv.iconSlug,
          endpoint_key: srv.transport.kind === 'http' ? srv.transport.url : null,
          transport_kind: srv.transport.kind,
          connected_count: srv.status === 'connected' ? 1 : 0,
          attention_count: needsAttn ? 1 : 0,
          total_tools: acct.tool_count,
          active_tools: acct.active_tool_count,
          active_tokens: acct.active_tokens,
          accounts: [acct],
        });
      }
    }

    return Array.from(groupMap.values());
  }

  function pushStateChanged(bumpCatalog = false): void {
    revision += 1;
    eventRevision += 1;
    if (bumpCatalog) catalogRevision += 1;
    const boot = buildBootstrap();
    emit({
      event: 'state_changed',
      payload: {
        revision,
        catalog_revision: catalogRevision,
        event_revision: eventRevision,
        needs_attention_count: boot.needs_attention_count,
        active_tools: boot.counts.tools_active,
        listening: boot.gateway.listening,
      },
    });
  }

  function pushUndo(label: string): void {
    const snapshotServers = servers.map((s) => ({
      ...s,
      allowTools: [...s.allowTools],
      denyTools: [...s.denyTools],
      disabledTools: [...s.disabledTools],
    }));
    const snapshotProfiles = profiles.map((p) => ({
      ...p,
      servers: [...p.servers],
      disabledTools: [...p.disabledTools],
      allowTools: [...p.allowTools],
      denyTools: [...p.denyTools],
    }));
    undoStack.push({
      label,
      restore: () => {
        servers = snapshotServers;
        profiles = snapshotProfiles;
      },
    });
  }

  function ok<T>(result: T): RpcResponseEnvelope<T> {
    return { ok: true, result };
  }

  function err<T>(
    code: 'invalid_params' | 'not_found' | 'validation_error' | 'conflict',
    message: string,
    field: string | null = null,
  ): RpcResponseEnvelope<T> {
    return { ok: false, error: { code, message, field } };
  }

  function handleTyped(
    method: RpcMethod,
    rawParams: unknown,
  ): RpcResponseEnvelope<unknown> {
    const paramsObj: Record<string, unknown> =
      typeof rawParams === 'object' && rawParams !== null && !Array.isArray(rawParams)
        ? Object.fromEntries(Object.entries(rawParams))
        : {};

    switch (method) {
      case 'get_bootstrap':
        return ok(buildBootstrap());

      case 'get_diagnostics': {
        const diag: DiagnosticsResult = {
          gateway_rss_kb: 12_640,
          physical_footprint_kb: 9_820,
          peak_rss_kb: 14_120,
          total_server_rss_kb: servers.reduce((acc, s) => acc + (s.rssKb ?? 0), 0),
          uptime_ms: Date.now() - startedAtMs,
          debug_enabled: settings.debug,
          debug_log_path: settings.debug_log,
          active_sessions: [...liveSessions],
          servers: servers.map((s) => ({
            id: s.id,
            name: s.accountLabel ? `${s.name} · ${s.accountLabel}` : s.name,
            status: s.status,
            pid: s.pid,
            rss_kb: s.rssKb,
            total_calls: s.totalCalls,
            error_calls: s.errorCalls,
            p50_us: s.p50Us,
            p95_us: s.p95Us,
            bytes_in: s.totalCalls * 184,
            bytes_out: s.totalCalls * 940,
            restarts: s.restarts,
            last_error: s.statusMessage,
          })),
          debug_profile: [
            {
              op: 'tools/call',
              category: 'mcp',
              count: 264,
              errors: 3,
              total_us: 3_484_800,
              avg_us: 13_200,
              p50_us: 14_200,
              p95_us: 39_100,
              max_us: 92_400,
              total_allocs: 3_168,
              avg_allocs: 12,
              total_alloc_bytes: 582_400,
              total_buf_copies: 412,
            },
            {
              op: 'tools/list',
              category: 'mcp',
              count: 18,
              errors: 0,
              total_us: 2_340,
              avg_us: 130,
              p50_us: 112,
              p95_us: 245,
              max_us: 310,
              total_allocs: 216,
              avg_allocs: 12,
              total_alloc_bytes: 28_600,
              total_buf_copies: 18,
            },
          ],
          debug_events: [
            {
              seq: 109,
              uptime_us: 2_510_400_000,
              category: 'mcp',
              op: 'tools/call',
              target: 'fs__read_file',
              status: 'ok',
              dur_us: 480,
              allocs: 11,
              alloc_bytes: 2_120,
              buf_copies: 1,
              detail: 'routed to stdio slot 0',
            },
            {
              seq: 108,
              uptime_us: 2_498_100_000,
              category: 'oauth',
              op: 'refresh',
              target: 'linear_work',
              status: 'error',
              dur_us: 19_600,
              allocs: 24,
              alloc_bytes: 4_810,
              buf_copies: 2,
              detail: 'HTTP 401 refresh token revoked',
            },
          ],
        };
        return ok(diag);
      }

      case 'list_clients':
        return ok({ clients: clients.map((c) => ({ ...c })) });

      case 'preview_client_sync': {
        const slug = String(paramsObj.client_slug ?? '');
        const mode = String(paramsObj.mode ?? 'connect_and_migrate');
        const profile = typeof paramsObj.profile === 'string' ? paramsObj.profile : null;
        const policy = String(paramsObj.workspace_policy ?? 'skip_repo_local');
        const client = clients.find((c) => c.slug === slug);
        if (!client) return err('not_found', `Unknown client "${slug}".`);

        const mcpUrl = `http://${settings.host}:${settings.port}${settings.endpoint}`;
        const url = profile && profile !== 'default' ? `${mcpUrl}/${profile}` : mcpUrl;
        const migrated =
          mode === 'connect_and_migrate'
            ? client.importable_servers
                .filter((s) => !(s.workspace_bound && policy === 'skip_repo_local'))
                .map((s) => s.id)
            : [];
        const skipped =
          mode === 'connect_and_migrate'
            ? client.importable_servers
                .filter((s) => s.workspace_bound && policy === 'skip_repo_local')
                .map((s) => s.id)
            : [];

        const diffLines: string[] = [
          `--- ${client.primary_path}`,
          `+++ ${client.primary_path}`,
          '@@ -1,6 +1,8 @@',
          ' {',
          '   "mcpServers": {',
        ];
        if (mode === 'disconnect') {
          diffLines.push(`-    "hemogoblin": { "url": "${url}" }`);
        } else {
          for (const id of migrated) {
            diffLines.push(`-    "${id}": { ... }`);
          }
          if (client.default_stdio) {
            diffLines.push(
              `+    "hemogoblin": { "command": "~/.local/bin/hemogoblin", "args": ["stdio"] }`,
            );
          } else {
            diffLines.push(`+    "hemogoblin": { "url": "${url}" }`);
          }
        }
        diffLines.push('   }', ' }');

        const warnings =
          skipped.length > 0
            ? [`Kept ${skipped.join(', ')} in ${client.primary_path} because it depends on workspace-relative paths.`]
            : [];

        return ok({
          client_slug: client.slug,
          target_path: client.primary_path,
          scope: client.primary_scope,
          status: client.status,
          file_existed: client.found,
          changed: true,
          diff: diffLines.join('\n'),
          migrated_server_ids: migrated,
          skipped_server_ids: skipped,
          warnings,
          suggested_profile: client.primary_scope === 'workspace' ? 'workspace_project' : null,
          contains_secret: settings.auth_token_required,
        });
      }

      case 'connect_client': {
        const slug = String(paramsObj.client_slug ?? '');
        const mode = String(paramsObj.mode ?? 'connect_and_migrate');
        const profile = typeof paramsObj.profile === 'string' ? paramsObj.profile : 'default';
        const idx = clients.findIndex((c) => c.slug === slug);
        const client = clients[idx];
        if (!client) return err('not_found', `Unknown client "${slug}".`);

        const migrated =
          mode === 'connect_and_migrate'
            ? client.importable_servers.filter((s) => !s.workspace_bound).map((s) => s.id)
            : [];
        const skipped =
          mode === 'connect_and_migrate'
            ? client.importable_servers.filter((s) => s.workspace_bound).map((s) => s.id)
            : [];
        const backupPath = `~/.config/hemogoblin/backups/${client.slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
        const mcpUrl = `http://${settings.host}:${settings.port}${settings.endpoint}`;
        clients = clients.map((c, i) =>
          i !== idx
            ? c
            : {
                ...c,
                found: true,
                status: skipped.length > 0 ? 'mixed' : 'connected',
                assigned_profile: profile,
                manual_snippet: buildManualSnippet(c.slug, mcpUrl, profile),
                importable_servers: c.importable_servers.filter((s) => skipped.includes(s.id)),
                backups: [
                  {
                    backup_path: backupPath,
                    file_name: backupPath.split('/').pop() ?? 'backup.bak',
                    timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
                    target_path: c.primary_path,
                    size_bytes: 512,
                  },
                  ...c.backups,
                ],
              },
        );
        pushStateChanged(false);
        return ok({
          client_slug: client.slug,
          target_path: client.primary_path,
          scope: client.primary_scope,
          changed: true,
          backup_path: backupPath,
          created_new_file: !client.found,
          migrated_server_ids: migrated,
          skipped_server_ids: skipped,
          warnings: [],
          staged_added: migrated,
          staged_skipped: [],
        });
      }

      case 'disconnect_client': {
        const slug = String(paramsObj.client_slug ?? '');
        const idx = clients.findIndex((c) => c.slug === slug);
        const client = clients[idx];
        if (!client) return err('not_found', `Unknown client "${slug}".`);
        clients = clients.map((c, i) =>
          i !== idx ? c : { ...c, status: 'empty', assigned_profile: null },
        );
        pushStateChanged(false);
        return ok({
          client_slug: client.slug,
          target_path: client.primary_path,
          changed: true,
          backup_path: `~/.config/hemogoblin/backups/${client.slug}-disconnect.bak`,
          warnings: [],
        });
      }

      case 'restore_client_backup': {
        const backupPath = String(paramsObj.backup_path ?? '');
        const owner = clients.find((c) => c.backups.some((b) => b.backup_path === backupPath)) ?? clients[0]!;
        pushStateChanged(false);
        return ok({
          client_slug: owner.slug,
          backup_path: backupPath,
          target_path: owner.primary_path,
          restored_bytes: 412,
        });
      }

      case 'import_client_servers': {
        const slug = String(paramsObj.client_slug ?? '');
        const client = clients.find((c) => c.slug === slug);
        if (!client) return err('not_found', `Unknown client "${slug}".`);
        const requested = Array.isArray(paramsObj.server_ids)
          ? paramsObj.server_ids.filter((v): v is string => typeof v === 'string')
          : null;
        const candidates = client.importable_servers.filter(
          (s) => !s.already_imported && (requested === null || requested.includes(s.id)),
        );
        if (candidates.length === 0) {
          return ok({ added: [], skipped: client.importable_servers.map((s) => s.id), warnings: [], undo_label: null });
        }
        pushUndo(`Import from ${client.label}`);
        const added: string[] = [];
        for (const item of candidates) {
          const transport: ServerTransport =
            item.transport_kind === 'http'
              ? {
                  kind: 'http',
                  url: item.target,
                  headers: [],
                  bearer_env: null,
                  oauth_client_id: null,
                  oauth_client_secret_env: null,
                  oauth_scopes: [],
                  oauth_client_metadata_url: null,
                  oauth_redirect_port: null,
                }
              : {
                  kind: 'stdio',
                  command: item.target.split(' ')[0] ?? item.target,
                  args: item.target.split(' ').slice(1),
                  cwd: null,
                  env: [],
                };
          servers.push({
            id: item.id,
            name: item.name,
            groupKey: item.id,
            iconSlug: item.id,
            accountLabel: null,
            customPrefix: null,
            enabled: Boolean(paramsObj.enable),
            autoRestart: true,
            lazyStart: false,
            transport,
            status: paramsObj.enable ? 'connected' : 'stopped',
            statusMessage: null,
            missingCommand: false,
            authKind: item.transport_kind === 'http' ? 'oauth' : 'none',
            authStatus: item.transport_kind === 'http' ? 'needs_auth' : 'not_required',
            authUrl: null,
            authScope: null,
            authIssuer: null,
            authExpiresAtSecs: null,
            authHasRefreshToken: false,
            authLastError: null,
            diagnosticCause: 'none',
            diagnosticLabel: null,
            diagnosticMessage: null,
            suggestedFix: null,
            stderrTail: null,
            protocolVersion: null,
            pid: null,
            rssKb: null,
            totalCalls: 0,
            errorCalls: 0,
            p50Us: 0,
            p95Us: 0,
            restarts: 0,
            allowTools: [],
            denyTools: [],
            disabledTools: [],
          });
          added.push(item.id);
        }
        clients = clients.map((c) =>
          c.slug !== client.slug
            ? c
            : {
                ...c,
                importable_servers: c.importable_servers.map((s) =>
                  added.includes(s.id) ? { ...s, already_imported: true } : s,
                ),
              },
        );
        pushStateChanged(true);
        return ok({
          added,
          skipped: [],
          warnings: [],
          undo_label: `Import from ${client.label}`,
        });
      }

      case 'list_connections':
        return ok({ groups: buildConnections() });

      case 'probe_url': {
        const url = String(paramsObj.url ?? '').trim();
        let hostLabel = 'server';
        try {
          const u = new URL(url);
          const parts = u.hostname.split('.').filter((part) => part !== 'mcp' && part !== 'api' && part !== 'www');
          hostLabel = parts[0] ?? u.hostname;
        } catch {
          return err('validation_error', 'Enter a valid http:// or https:// URL.', 'url');
        }
        const catalogMatch = OFFICIAL_CATALOG.find(
          (c) => c.default_url !== null && url.toLowerCase().startsWith(c.default_url.toLowerCase().replace(/\/$/, '')),
        );
        const requiresOauth = catalogMatch ? catalogMatch.auth_hint === 'oauth' : !url.includes('context7');
        const derivedId = catalogMatch ? catalogMatch.slug : slugifyIdentifier(hostLabel);
        return ok({
          url,
          reachable: true,
          http_status: requiresOauth ? 401 : 200,
          requires_oauth: requiresOauth,
          auth_hint: catalogMatch ? catalogMatch.auth_hint : requiresOauth ? 'oauth' : 'none',
          www_authenticate: requiresOauth ? 'Bearer realm="mcp"' : null,
          derived_name: catalogMatch ? catalogMatch.name : titleCaseWord(hostLabel),
          derived_id: derivedId,
          derived_prefix: derivedId,
          catalog_slug: catalogMatch ? catalogMatch.slug : null,
          message: requiresOauth
            ? 'OAuth sign-in detected — ready to add and sign in.'
            : 'MCP endpoint responded with HTTP 200.',
        });
      }

      case 'test_server_connection': {
        const tr = paramsObj.transport;
        const isHttp = typeof tr === 'object' && tr !== null && 'kind' in tr && tr.kind === 'http';
        const cmd =
          typeof tr === 'object' && tr !== null && 'command' in tr && typeof tr.command === 'string'
            ? tr.command
            : '';
        if (!isHttp && cmd.includes('missing')) {
          return ok({
            ok: false,
            status: 'error',
            tool_count: 0,
            resource_count: 0,
            prompt_count: 0,
            latency_us: 1_200,
            protocol_version: null,
            diagnostic_cause: 'missing_command',
            message: `Command "${cmd}" was not found on PATH.`,
            suggested_fix: 'Provide the full path to the executable or install it first.',
            www_authenticate: null,
          });
        }
        return ok({
          ok: true,
          status: isHttp ? 'needs_auth' : 'connected',
          tool_count: isHttp ? 0 : 8,
          resource_count: isHttp ? 0 : 2,
          prompt_count: 0,
          latency_us: isHttp ? 42_500 : 8_400,
          protocol_version: '2025-03-26',
          diagnostic_cause: isHttp ? 'auth_expired' : 'none',
          message: isHttp
            ? 'Server reachable. Sign in with OAuth after adding to discover tools.'
            : 'Connected cleanly and discovered 8 tools in 8.4 ms.',
          suggested_fix: isHttp ? 'Click Add & sign in to complete OAuth in your browser.' : null,
          www_authenticate: isHttp ? 'Bearer realm="mcp"' : null,
        });
      }

      case 'add_server': {
        const name = String(paramsObj.name ?? '').trim();
        if (!name) return err('validation_error', 'Enter a connection name.', 'name');
        const id =
          typeof paramsObj.id === 'string' && paramsObj.id.trim().length > 0
            ? slugifyIdentifier(paramsObj.id)
            : slugifyIdentifier(name);
        if (servers.some((s) => s.id === id)) {
          return err('conflict', `A connection with ID "${id}" already exists.`, 'id');
        }
        const rawTransport = paramsObj.transport;
        if (typeof rawTransport !== 'object' || rawTransport === null || !('kind' in rawTransport)) {
          return err('invalid_params', 'Missing transport configuration.');
        }
        const trObj: Record<string, unknown> = Object.fromEntries(Object.entries(rawTransport));
        const input: ServerTransportInput =
          trObj.kind === 'http'
            ? { kind: 'http', url: String(trObj.url ?? '') }
            : {
                kind: 'stdio',
                command: String(trObj.command ?? ''),
                args: Array.isArray(trObj.args)
                  ? trObj.args.filter((v): v is string => typeof v === 'string')
                  : [],
                cwd: typeof trObj.cwd === 'string' ? trObj.cwd : null,
              };
        const undoLabel = `Add ${name}`;
        pushUndo(undoLabel);
        const startOauth = Boolean(paramsObj.start_oauth);
        const isHttp = input.kind === 'http';
        servers.push({
          id,
          name,
          groupKey: slugifyIdentifier(name),
          iconSlug: slugifyIdentifier(name),
          accountLabel: typeof paramsObj.account === 'string' && paramsObj.account.trim() ? paramsObj.account.trim() : null,
          customPrefix: typeof paramsObj.prefix === 'string' ? paramsObj.prefix : null,
          enabled: paramsObj.enabled !== false,
          autoRestart: paramsObj.auto_restart !== false,
          lazyStart: Boolean(paramsObj.lazy_start),
          transport: transportFromInput(input),
          status: startOauth ? 'authorizing' : 'connected',
          statusMessage: null,
          missingCommand: false,
          authKind: isHttp ? 'oauth' : 'none',
          authStatus: startOauth ? 'authorizing' : isHttp ? 'authenticated' : 'not_required',
          authUrl: startOauth ? `https://auth.example.test/authorize?server=${id}` : null,
          authScope: null,
          authIssuer: null,
          authExpiresAtSecs: null,
          authHasRefreshToken: false,
          authLastError: null,
          diagnosticCause: 'none',
          diagnosticLabel: null,
          diagnosticMessage: null,
          suggestedFix: null,
          stderrTail: null,
          protocolVersion: '2025-03-26',
          pid: isHttp ? null : 51022,
          rssKb: isHttp ? null : 24_200,
          totalCalls: 0,
          errorCalls: 0,
          p50Us: 0,
          p95Us: 0,
          restarts: 0,
          allowTools: [],
          denyTools: [],
          disabledTools: [],
        });
        pushStateChanged(true);
        return ok({ server_id: id, undo_label: undoLabel });
      }

      case 'add_server_account': {
        const baseId = String(paramsObj.base_server_id ?? '');
        const label = String(paramsObj.account_label ?? '').trim();
        const base = servers.find((s) => s.id === baseId);
        if (!base) return err('not_found', `Connection "${baseId}" not found.`);
        if (!label) return err('validation_error', 'Enter an account label (e.g. Work or Studio).', 'account_label');
        const newId = `${base.groupKey}_${slugifyIdentifier(label)}`;
        const undoLabel = `Add ${base.name} · ${label}`;
        pushUndo(undoLabel);
        servers.push({
          ...base,
          id: newId,
          accountLabel: label,
          customPrefix:
            typeof paramsObj.custom_prefix === 'string' && paramsObj.custom_prefix.trim()
              ? paramsObj.custom_prefix.trim()
              : newId,
          status: 'needs_auth',
          authStatus: 'needs_auth',
          authUrl: `https://linear.app/oauth/authorize?client_id=hemogoblin&account=${encodeURIComponent(label)}`,
          statusMessage: 'Finish signing in via your browser.',
          allowTools: [...base.allowTools],
          denyTools: [...base.denyTools],
          disabledTools: [],
        });
        pushStateChanged(true);
        return ok({ server_id: newId, undo_label: undoLabel });
      }

      case 'update_server': {
        const id = String(paramsObj.id ?? '');
        const srv = servers.find((s) => s.id === id);
        if (!srv) return err('not_found', `Connection "${id}" not found.`);
        const undoLabel = `Update ${srv.name}`;
        pushUndo(undoLabel);
        if (typeof paramsObj.name === 'string' && paramsObj.name.trim()) srv.name = paramsObj.name.trim();
        if (typeof paramsObj.enabled === 'boolean') srv.enabled = paramsObj.enabled;
        if (paramsObj.account !== undefined) {
          srv.accountLabel = typeof paramsObj.account === 'string' && paramsObj.account.trim() ? paramsObj.account.trim() : null;
        }
        if (paramsObj.prefix !== undefined) {
          srv.customPrefix = typeof paramsObj.prefix === 'string' ? paramsObj.prefix : null;
        }
        if (typeof paramsObj.auto_restart === 'boolean') srv.autoRestart = paramsObj.auto_restart;
        if (typeof paramsObj.lazy_start === 'boolean') srv.lazyStart = paramsObj.lazy_start;
        if (typeof paramsObj.transport === 'object' && paramsObj.transport !== null) {
          const tObj: Record<string, unknown> = Object.fromEntries(Object.entries(paramsObj.transport));
          if (tObj.kind === 'http') {
            srv.transport = transportFromInput(
              {
                kind: 'http',
                url: String(tObj.url ?? ''),
                headers: Array.isArray(tObj.headers)
                  ? tObj.headers
                      .filter((h): h is Record<string, unknown> => typeof h === 'object' && h !== null)
                      .map((h) => ({
                        key: String(h.key ?? ''),
                        value: String(h.value ?? ''),
                        masked: Boolean(h.masked),
                      }))
                  : undefined,
              },
              srv.transport,
            );
          } else if (tObj.kind === 'stdio') {
            srv.transport = transportFromInput(
              {
                kind: 'stdio',
                command: String(tObj.command ?? ''),
                args: Array.isArray(tObj.args)
                  ? tObj.args.filter((v): v is string => typeof v === 'string')
                  : [],
                cwd: typeof tObj.cwd === 'string' ? tObj.cwd : null,
                env: Array.isArray(tObj.env)
                  ? tObj.env
                      .filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null)
                      .map((e) => ({
                        key: String(e.key ?? ''),
                        value: String(e.value ?? ''),
                        masked: Boolean(e.masked),
                      }))
                  : undefined,
              },
              srv.transport,
            );
          }
        }
        if (typeof paramsObj.filters === 'object' && paramsObj.filters !== null) {
          const fObj: Record<string, unknown> = Object.fromEntries(Object.entries(paramsObj.filters));
          if (Array.isArray(fObj.allow_tools)) {
            srv.allowTools = fObj.allow_tools.filter((v): v is string => typeof v === 'string');
          }
          if (Array.isArray(fObj.deny_tools)) {
            srv.denyTools = fObj.deny_tools.filter((v): v is string => typeof v === 'string');
          }
        }
        pushStateChanged(true);
        return ok({ server_id: srv.id, undo_label: undoLabel });
      }

      case 'delete_server': {
        const id = String(paramsObj.id ?? '');
        const srv = servers.find((s) => s.id === id);
        if (!srv) return err('not_found', `Connection "${id}" not found.`);
        const undoLabel = `Removed ${srv.name}${srv.accountLabel ? ` · ${srv.accountLabel}` : ''}`;
        pushUndo(undoLabel);
        servers = servers.filter((s) => s.id !== id);
        pushStateChanged(true);
        return ok({ server_id: id, undo_label: undoLabel });
      }

      case 'undo_last_config_change': {
        const entry = undoStack.pop();
        if (!entry) {
          return ok({ undone: false, label: null, can_undo: false, next_undo_label: null });
        }
        entry.restore();
        pushStateChanged(true);
        const next = undoStack[undoStack.length - 1];
        return ok({
          undone: true,
          label: entry.label,
          can_undo: undoStack.length > 0,
          next_undo_label: next ? next.label : null,
        });
      }

      case 'toggle_server': {
        const id = String(paramsObj.id ?? '');
        const enabled = Boolean(paramsObj.enabled);
        const srv = servers.find((s) => s.id === id);
        if (!srv) return err('not_found', `Connection "${id}" not found.`);
        srv.enabled = enabled;
        srv.status = enabled ? (srv.missingCommand ? 'error' : srv.authStatus === 'expired' ? 'needs_auth' : 'connected') : 'stopped';
        pushStateChanged(true);
        return ok({ id: srv.id, enabled: srv.enabled });
      }

      case 'restart_server': {
        const id = String(paramsObj.id ?? '');
        const srv = servers.find((s) => s.id === id);
        if (!srv) return err('not_found', `Connection "${id}" not found.`);
        srv.restarts += 1;
        srv.status = srv.missingCommand ? 'error' : srv.authStatus === 'expired' ? 'needs_auth' : 'connected';
        pushStateChanged(false);
        return ok({ id: srv.id, status: srv.status });
      }

      case 'repair_server_command': {
        const id = String(paramsObj.id ?? '');
        const cmd = String(paramsObj.replacement_command ?? '').trim();
        const srv = servers.find((s) => s.id === id);
        if (!srv) return err('not_found', `Connection "${id}" not found.`);
        if (!cmd) return err('validation_error', 'Enter the command or full executable path.', 'replacement_command');
        if (srv.transport.kind === 'stdio') {
          srv.transport = { ...srv.transport, command: cmd };
        }
        srv.missingCommand = false;
        srv.status = 'connected';
        srv.statusMessage = null;
        srv.diagnosticCause = 'none';
        srv.diagnosticLabel = null;
        srv.diagnosticMessage = null;
        srv.suggestedFix = null;
        pushStateChanged(true);
        return ok({ id: srv.id, command: cmd });
      }

      case 'start_oauth': {
        const serverId = String(paramsObj.server_id ?? '');
        const srv = servers.find((s) => s.id === serverId);
        if (!srv) return err('not_found', `Connection "${serverId}" not found.`);
        const authUrl = `https://linear.app/oauth/authorize?client_id=hemogoblin&state=${encodeURIComponent(serverId)}`;
        srv.status = 'connected';
        srv.authStatus = 'authenticated';
        srv.authUrl = authUrl;
        srv.authLastError = null;
        srv.statusMessage = null;
        srv.diagnosticCause = 'none';
        srv.diagnosticLabel = null;
        srv.diagnosticMessage = null;
        srv.suggestedFix = null;
        emit({
          event: 'oauth_update',
          payload: {
            server_id: srv.id,
            status: srv.status,
            auth_status: srv.authStatus,
            auth_url: authUrl,
            message: 'Signed in.',
          },
        });
        pushStateChanged(true);
        return ok({ server_id: srv.id, status: srv.status, auth_url: authUrl });
      }

      case 'get_oauth_link': {
        const serverId = String(paramsObj.server_id ?? '');
        const srv = servers.find((s) => s.id === serverId);
        if (!srv) return err('not_found', `Connection "${serverId}" not found.`);
        return ok({
          server_id: srv.id,
          auth_url:
            srv.authUrl ??
            `https://linear.app/oauth/authorize?client_id=hemogoblin&state=${encodeURIComponent(serverId)}`,
          status: srv.authStatus,
        });
      }

      case 'sign_out_oauth': {
        const serverId = String(paramsObj.server_id ?? '');
        const srv = servers.find((s) => s.id === serverId);
        if (!srv) return err('not_found', `Connection "${serverId}" not found.`);
        srv.status = 'needs_auth';
        srv.authStatus = 'needs_auth';
        srv.authHasRefreshToken = false;
        srv.statusMessage = 'Signed out. Sign in again to reconnect.';
        pushStateChanged(true);
        return ok({ server_id: srv.id, signed_out: true });
      }

      case 'list_tools': {
        const prof = typeof paramsObj.profile === 'string' ? paramsObj.profile : null;
        return ok(computeToolsForProfile(prof));
      }

      case 'toggle_tool': {
        const serverId = String(paramsObj.server_id ?? '');
        const upstream = String(paramsObj.upstream_name ?? '');
        const publicName = String(paramsObj.public_name ?? '');
        const enabled = Boolean(paramsObj.enabled);
        const srv = servers.find((s) => s.id === serverId);
        if (!srv) return err('not_found', `Connection "${serverId}" not found.`);
        if (enabled) {
          srv.disabledTools = srv.disabledTools.filter((name) => name !== upstream);
        } else if (!srv.disabledTools.includes(upstream)) {
          srv.disabledTools = [...srv.disabledTools, upstream];
        }
        pushStateChanged(true);
        return ok({ public_name: publicName, enabled });
      }

      case 'set_server_tools_bulk': {
        const serverId = String(paramsObj.server_id ?? '');
        const preset = String(paramsObj.preset ?? 'all_on');
        const srv = servers.find((s) => s.id === serverId);
        if (!srv) return err('not_found', `Connection "${serverId}" not found.`);
        const srvTools = toolDefs.filter((t) => t.serverId === serverId);
        const undoLabel = `Updated ${srv.name} tools`;
        pushUndo(undoLabel);
        let enabledCount = 0;
        let disabledCount = 0;
        const nextDisabled: string[] = [];
        for (const t of srvTools) {
          const shouldEnable =
            preset === 'all_on' ? true : preset === 'read_only' ? t.readOnly : false;
          if (shouldEnable) {
            enabledCount += 1;
          } else {
            disabledCount += 1;
            nextDisabled.push(t.upstreamName);
          }
        }
        srv.disabledTools = nextDisabled;
        pushStateChanged(true);
        return ok({
          server_id: serverId,
          preset: preset === 'read_only' || preset === 'all_off' ? preset : 'all_on',
          enabled_count: enabledCount,
          disabled_count: disabledCount,
          undo_label: undoLabel,
        });
      }

      case 'approve_tool_schema': {
        const pub = String(paramsObj.public_name ?? '');
        for (const td of toolDefs) {
          const srv = servers.find((s) => s.id === td.serverId);
          if (srv && publicToolName(srv, td.upstreamName) === pub) {
            td.schemaChanged = false;
            td.schemaDiff = null;
          }
        }
        pushStateChanged(false);
        return ok({ public_name: pub, schema_hash: `sha256:${pub}:approved`, approved: true });
      }

      case 'invoke_tool_playground': {
        const pub = String(paramsObj.public_name ?? '');
        const argsRaw = String(paramsObj.arguments_json ?? '{}');
        let parsedArgs: unknown = {};
        try {
          parsedArgs = argsRaw.trim() ? JSON.parse(argsRaw) : {};
        } catch {
          return err('validation_error', 'Arguments must be valid JSON.', 'arguments_json');
        }
        const latencyUs = 12_400;
        const resultObj = {
          tool: pub,
          ok: true,
          arguments: parsedArgs,
          content: [{ type: 'text', text: `Executed ${pub} cleanly in ${formatLatencyUs(latencyUs)}.` }],
        };
        const resultJson = JSON.stringify(resultObj, null, 2);
        const srv = servers.find((s) => pub.startsWith(effectivePrefix(s))) ?? servers[0]!;
        const entry: ActivityEntry = {
          seq: nextActivitySeq++,
          timestamp_ms: Date.now(),
          transport: 'http',
          server_id: srv.id,
          server_name: srv.name,
          account_label: srv.accountLabel,
          client_name: 'Playground',
          method: 'tools/call',
          target: pub,
          status: 'ok',
          latency_us: latencyUs,
          req_bytes: argsRaw.length,
          res_bytes: resultJson.length,
          est_tokens: Math.ceil(resultJson.length / 4),
          request_preview: JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: pub, arguments: parsedArgs } }),
          response_preview: resultJson,
          error_message: null,
        };
        activity = [entry, ...activity];
        emit({ event: 'activity_appended', payload: { latest_seq: entry.seq, entries: [entry] } });
        return ok({
          public_name: pub,
          is_error: false,
          latency_us: latencyUs,
          result_json: resultJson,
          text_preview: `Executed ${pub} cleanly in ${formatLatencyUs(latencyUs)}.`,
        });
      }

      case 'list_profiles':
        return ok({ default_profile: settings.default_profile, profiles: buildProfiles() });

      case 'upsert_profile': {
        const name = slugifyIdentifier(String(paramsObj.name ?? ''));
        const mode: 'explicit' | 'dynamic' = paramsObj.mode === 'dynamic' ? 'dynamic' : 'explicit';
        const displayName =
          typeof paramsObj.display_name === 'string' && paramsObj.display_name.trim()
            ? paramsObj.display_name.trim()
            : titleCaseWord(name);
        const serverList = Array.isArray(paramsObj.servers)
          ? paramsObj.servers.filter((v): v is string => typeof v === 'string')
          : [];
        const undoLabel = `Updated profile ${displayName}`;
        pushUndo(undoLabel);
        const existing = profiles.find((p) => p.name === name);
        if (existing) {
          existing.displayName = displayName;
          existing.mode = mode;
          existing.servers = serverList;
        } else {
          profiles.push({
            name,
            displayName,
            mode,
            servers: serverList,
            disabledTools: [],
            allowTools: [],
            denyTools: [],
            isImplicit: false,
          });
        }
        if (paramsObj.set_default) {
          settings = { ...settings, default_profile: name };
        }
        pushStateChanged(true);
        const updated = buildProfiles().find((p) => p.name === name) ?? buildProfiles()[0]!;
        return ok({ profile: updated, undo_label: undoLabel });
      }

      case 'delete_profile': {
        const name = String(paramsObj.name ?? '');
        if (name === 'default') return err('validation_error', 'The default profile cannot be deleted.');
        const undoLabel = `Deleted profile ${name}`;
        pushUndo(undoLabel);
        profiles = profiles.filter((p) => p.name !== name);
        if (settings.default_profile === name) {
          settings = { ...settings, default_profile: 'default' };
        }
        pushStateChanged(true);
        return ok({ name, undo_label: undoLabel });
      }

      case 'list_activity': {
        const filter = paramsObj.filter === 'errors' ? 'errors' : 'all';
        const search = typeof paramsObj.search === 'string' ? paramsObj.search.trim().toLowerCase() : '';
        const filtered = activity.filter((entry) => {
          if (filter === 'errors' && entry.status === 'ok') return false;
          if (!search) return true;
          const haystack = [
            entry.target,
            entry.server_name,
            entry.account_label ?? '',
            entry.client_name ?? '',
            entry.request_preview,
            entry.response_preview,
            entry.error_message ?? '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(search);
        });
        return ok({
          latest_seq: activity[0]?.seq ?? 0,
          total_count: activity.length,
          error_count: activity.filter((a) => a.status !== 'ok').length,
          entries: filtered,
        });
      }

      case 'replay_activity': {
        const seq = Number(paramsObj.seq ?? 0);
        const orig = activity.find((a) => a.seq === seq);
        if (!orig) return err('not_found', `Activity entry #${seq} not found.`);
        const newSeq = nextActivitySeq++;
        const replayed: ActivityEntry = {
          ...orig,
          seq: newSeq,
          timestamp_ms: Date.now(),
          status: 'ok',
          error_message: null,
          latency_us: Math.max(320, Math.round(orig.latency_us * 0.85)),
        };
        activity = [replayed, ...activity];
        emit({ event: 'activity_appended', payload: { latest_seq: newSeq, entries: [replayed] } });
        return ok({
          original_seq: seq,
          new_seq: newSeq,
          is_error: false,
          latency_us: replayed.latency_us,
          result_json: replayed.response_preview,
        });
      }

      case 'clear_activity': {
        activity = [];
        pushStateChanged(false);
        return ok({ cleared: true });
      }

      case 'update_settings': {
        if (typeof paramsObj.host === 'string') {
          const hostErr = validateGatewayHost(paramsObj.host);
          if (hostErr) return err('validation_error', hostErr, 'host');
        }
        if (typeof paramsObj.separator === 'string') {
          const sepErr = validateToolSeparator(paramsObj.separator);
          if (sepErr) return err('validation_error', sepErr, 'separator');
        }
        if (typeof paramsObj.port === 'number' && (paramsObj.port < 1 || paramsObj.port > 65535)) {
          return err('validation_error', 'Port must be between 1 and 65535.', 'port');
        }
        const prevHost = settings.host;
        const prevPort = settings.port;
        settings = {
          ...settings,
          theme:
            paramsObj.theme === 'dark' || paramsObj.theme === 'light' || paramsObj.theme === 'system'
              ? paramsObj.theme
              : settings.theme,
          separator: typeof paramsObj.separator === 'string' ? paramsObj.separator : settings.separator,
          hot_reload: typeof paramsObj.hot_reload === 'boolean' ? paramsObj.hot_reload : settings.hot_reload,
          host: typeof paramsObj.host === 'string' ? paramsObj.host.trim() : settings.host,
          port: typeof paramsObj.port === 'number' ? paramsObj.port : settings.port,
          debug: typeof paramsObj.debug === 'boolean' ? paramsObj.debug : settings.debug,
          open_at_login:
            typeof paramsObj.open_at_login === 'boolean' ? paramsObj.open_at_login : settings.open_at_login,
          hide_dock_when_closed:
            typeof paramsObj.hide_dock_when_closed === 'boolean'
              ? paramsObj.hide_dock_when_closed
              : settings.hide_dock_when_closed,
          default_profile:
            typeof paramsObj.default_profile === 'string' && paramsObj.default_profile
              ? paramsObj.default_profile
              : settings.default_profile,
          auth_token_required:
            typeof paramsObj.auth_token_required === 'boolean'
              ? paramsObj.auth_token_required
              : settings.auth_token_required,
        };
        pushStateChanged(false);
        return ok({
          settings: { ...settings },
          restart_required: settings.host !== prevHost || settings.port !== prevPort,
        });
      }

      case 'list_catalog': {
        const configuredSlugs = new Set(servers.map((s) => s.groupKey));
        return ok({
          connectors: OFFICIAL_CATALOG.map((c) => ({
            ...c,
            already_configured: configuredSlugs.has(c.slug) || configuredSlugs.has(c.icon_slug),
          })),
        });
      }

      case 'pick_folder':
        return ok({ cancelled: false, path: '/Users/demo/Projects/workspace' });

      case 'open_external':
        return ok({ opened: true });

      case 'reveal_in_finder':
        return ok({ revealed: true, path: '~/.config/hemogoblin/hemogoblin.toml' });

      case 'install_cli_symlink': {
        cliInstalled = true;
        pushStateChanged(false);
        return ok({ installed: true, path: '~/.local/bin/hemogoblin' });
      }

      case 'move_to_applications': {
        isInApplications = true;
        pushStateChanged(false);
        return ok({
          moved: true,
          destination: '/Applications/Hemogoblin.app',
          message: 'Moved Hemogoblin to /Applications.',
        });
      }

      case 'check_for_updates':
        return ok({
          current_version: '0.3.0',
          latest_version: '0.3.0',
          update_available: false,
          release_url: 'https://github.com/mohmaya/hemogoblin/releases',
          message: 'You are running the latest version (0.3.0).',
        });

      case 'reload_config': {
        pushStateChanged(true);
        return ok({ reloaded: true, error: null });
      }
    }
  }

  return {
    kind: 'mock',
    async sendRaw(method: RpcMethod, params: unknown): Promise<unknown> {
      return handleTyped(method, params);
    },
    subscribe(listener: (event: PushEvent) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
