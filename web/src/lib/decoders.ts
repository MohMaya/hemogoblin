import type {
  ActivityEntry,
  ApproveToolSchemaResult,
  AttentionAction,
  AttentionItem,
  AttentionKind,
  AuthHint,
  AuthKind,
  AuthStatusKind,
  BootstrapCounts,
  BootstrapResult,
  CatalogCategory,
  CatalogConnector,
  CheckForUpdatesResult,
  ClientBackupInfo,
  ClientCapWarning,
  ClientConfigFileInfo,
  ClientInfo,
  ClientSession,
  ClientSlug,
  ClientStatus,
  ConfigScope,
  ConnectClientResult,
  ConnectionAccount,
  ConnectionGroup,
  DebugEventEntry,
  DebugProfileOp,
  DeleteProfileResult,
  DiagnosticCauseKind,
  DiagnosticsResult,
  DiagnosticsServerMetric,
  DisconnectClientResult,
  ErrorCode,
  GatewayRuntimeInfo,
  GatewaySettings,
  ImportClientServersResult,
  ImportableServerInfo,
  InvokeToolPlaygroundResult,
  ListActivityResult,
  ListCatalogResult,
  ListClientsResult,
  ListConnectionsResult,
  ListProfilesResult,
  ListToolsResult,
  MoveToApplicationsResult,
  NavTab,
  PickFolderResult,
  PlatformKind,
  PreviewClientSyncResult,
  PreviewCodexRecoveryResult,
  ProbeUrlResult,
  Profile,
  ProfileMode,
  PromptItem,
  PushEvent,
  RecoverCodexServersResult,
  ReplayActivityResult,
  ResourceItem,
  RestoreClientBackupResult,
  RpcErrorPayload,
  RpcMethod,
  RpcMethodMap,
  RpcResponseEnvelope,
  SecretEntry,
  ServerContextBreakdown,
  ServerFilters,
  ServerMutationResult,
  ServerStatusKind,
  ServerTransport,
  SetServerToolsBulkResult,
  TestServerConnectionResult,
  ThemeMode,
  ToolAnnotations,
  ToolBulkPreset,
  ToolItem,
  UndoResult,
  UpdateSettingsResult,
  UpsertProfileResult,
} from '../types/protocol';

export class DecodeError extends Error {
  readonly path: string;

  constructor(path: string, reason: string) {
    super(`Malformed payload at ${path}: ${reason}`);
    this.name = 'DecodeError';
    this.path = path;
  }
}

export type Decoder<T> = (value: unknown, path: string) => T;

type JsonRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function decodeObject(value: unknown, path: string): JsonRecord {
  if (!isRecord(value)) {
    throw new DecodeError(path, 'expected object');
  }
  return value;
}

export function decodeString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new DecodeError(path, 'expected string');
  }
  return value;
}

export function decodeNullableString(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  return decodeString(value, path);
}

export function decodeNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new DecodeError(path, 'expected finite number');
  }
  return value;
}

export function decodeNullableNumber(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  return decodeNumber(value, path);
}

export function decodeBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new DecodeError(path, 'expected boolean');
  }
  return value;
}

export function decodeNullableBoolean(value: unknown, path: string): boolean | null {
  if (value === null || value === undefined) return null;
  return decodeBoolean(value, path);
}

export function decodeArray<T>(decoder: Decoder<T>): Decoder<readonly T[]> {
  return (value: unknown, path: string): readonly T[] => {
    if (!Array.isArray(value)) {
      throw new DecodeError(path, 'expected array');
    }
    const out: T[] = [];
    for (let i = 0; i < value.length; i += 1) {
      out.push(decoder(value[i], `${path}[${i}]`));
    }
    return out;
  };
}

export function decodeNullable<T>(decoder: Decoder<T>): Decoder<T | null> {
  return (value: unknown, path: string): T | null => {
    if (value === null || value === undefined) return null;
    return decoder(value, path);
  };
}

export function makeUnionDecoder<T extends string>(allowed: readonly T[], label: string): Decoder<T> {
  return (value: unknown, path: string): T => {
    if (typeof value === 'string') {
      for (const candidate of allowed) {
        if (candidate === value) return candidate;
      }
    }
    throw new DecodeError(path, `expected ${label}`);
  };
}

const decodeStringArray = decodeArray(decodeString);

const ERROR_CODES: readonly ErrorCode[] = [
  'invalid_params',
  'not_found',
  'validation_error',
  'conflict',
  'auth_required',
  'io_error',
  'internal_error',
  'unsupported',
  'cancelled',
  'timeout',
  'unavailable',
];

const THEME_MODES: readonly ThemeMode[] = ['system', 'dark', 'light'];
const NAV_TABS: readonly NavTab[] = ['clients', 'connections', 'tools', 'activity', 'settings'];
const PLATFORM_KINDS: readonly PlatformKind[] = ['macos', 'linux', 'windows'];
const SERVER_STATUS_KINDS: readonly ServerStatusKind[] = [
  'stopped',
  'starting',
  'authorizing',
  'needs_auth',
  'connected',
  'error',
];
const AUTH_KINDS: readonly AuthKind[] = ['none', 'header_key', 'bearer_env', 'oauth'];
const AUTH_STATUS_KINDS: readonly AuthStatusKind[] = [
  'not_required',
  'configured',
  'needs_auth',
  'authorizing',
  'authenticated',
  'expired',
];
const DIAGNOSTIC_CAUSES: readonly DiagnosticCauseKind[] = [
  'none',
  'missing_command',
  'stdout_not_jsonrpc',
  'process_exited',
  'auth_expired',
  'insufficient_scope',
  'connection_refused',
  'rate_limited',
  'timeout',
  'unknown',
];
const CLIENT_SLUGS: readonly ClientSlug[] = [
  'opencode',
  'claude-desktop',
  'claude-code',
  'cursor',
  'vscode',
  'codex',
  'windsurf',
  'zed',
  'antigravity',
];
const CLIENT_STATUSES: readonly ClientStatus[] = ['not_found', 'connected', 'standalone', 'mixed', 'empty'];
const PROFILE_MODES: readonly ProfileMode[] = ['explicit', 'dynamic'];
const CONFIG_SCOPES: readonly ConfigScope[] = ['global', 'workspace'];
const TRANSPORT_KINDS: readonly ('http' | 'stdio')[] = ['http', 'stdio'];
const ACTIVITY_STATUSES: readonly ('ok' | 'error' | 'timeout')[] = ['ok', 'error', 'timeout'];
const CONFIG_FORMATS: readonly ('jsonc' | 'toml')[] = ['jsonc', 'toml'];
const AUTH_HINTS: readonly AuthHint[] = ['oauth', 'api_key', 'none'];
const ATTENTION_KINDS: readonly AttentionKind[] = [
  'auth_expired',
  'missing_command',
  'crash_loop',
  'schema_changed',
  'config_error',
  'server_error',
];
const ATTENTION_ACTIONS: readonly AttentionAction[] = [
  'sign_in',
  'fix_path',
  'review_schema',
  'restart',
  'reload_config',
];
const TOOL_BULK_PRESETS: readonly ToolBulkPreset[] = ['all_on', 'read_only', 'all_off'];
const CAP_SEVERITIES: readonly ('healthy' | 'warning' | 'exceeded')[] = ['healthy', 'warning', 'exceeded'];
const TEST_CONN_STATUSES: readonly ('connected' | 'needs_auth' | 'error')[] = [
  'connected',
  'needs_auth',
  'error',
];
const CATALOG_CATEGORIES: readonly CatalogCategory[] = [
  'issue-tracking',
  'developer',
  'docs',
  'communication',
  'design',
  'observability',
  'payments',
  'database',
  'cloud',
  'local',
  'browser',
  'search',
];

const decodeErrorCode = makeUnionDecoder(ERROR_CODES, 'ErrorCode');
const decodeThemeMode = makeUnionDecoder(THEME_MODES, 'ThemeMode');
const decodeNavTab = makeUnionDecoder(NAV_TABS, 'NavTab');
const decodePlatformKind = makeUnionDecoder(PLATFORM_KINDS, 'PlatformKind');
const decodeServerStatusKind = makeUnionDecoder(SERVER_STATUS_KINDS, 'ServerStatusKind');
const decodeAuthKind = makeUnionDecoder(AUTH_KINDS, 'AuthKind');
const decodeAuthStatusKind = makeUnionDecoder(AUTH_STATUS_KINDS, 'AuthStatusKind');
const decodeDiagnosticCauseKind = makeUnionDecoder(DIAGNOSTIC_CAUSES, 'DiagnosticCauseKind');
const decodeClientSlug = makeUnionDecoder(CLIENT_SLUGS, 'ClientSlug');
const decodeClientStatus = makeUnionDecoder(CLIENT_STATUSES, 'ClientStatus');
const decodeProfileMode = makeUnionDecoder(PROFILE_MODES, 'ProfileMode');
const decodeConfigScope = makeUnionDecoder(CONFIG_SCOPES, 'ConfigScope');
const decodeTransportKind = makeUnionDecoder(TRANSPORT_KINDS, 'TransportKind');
const decodeActivityStatus = makeUnionDecoder(ACTIVITY_STATUSES, 'ActivityStatus');
const decodeConfigFormat = makeUnionDecoder(CONFIG_FORMATS, 'ConfigFormat');
const decodeAuthHint = makeUnionDecoder(AUTH_HINTS, 'AuthHint');
const decodeAttentionKind = makeUnionDecoder(ATTENTION_KINDS, 'AttentionKind');
const decodeAttentionAction = makeUnionDecoder(ATTENTION_ACTIONS, 'AttentionAction');
const decodeToolBulkPreset = makeUnionDecoder(TOOL_BULK_PRESETS, 'ToolBulkPreset');
const decodeCapSeverity = makeUnionDecoder(CAP_SEVERITIES, 'CapSeverity');
const decodeTestConnStatus = makeUnionDecoder(TEST_CONN_STATUSES, 'TestConnStatus');
const decodeCatalogCategory = makeUnionDecoder(CATALOG_CATEGORIES, 'CatalogCategory');

function decodeRpcErrorPayload(value: unknown, path: string): RpcErrorPayload {
  const obj = decodeObject(value, path);
  return {
    code: decodeErrorCode(obj.code, `${path}.code`),
    message: decodeString(obj.message, `${path}.message`),
    field: decodeNullableString(obj.field, `${path}.field`),
  };
}

export function decodeRpcEnvelope<T>(
  value: unknown,
  resultDecoder: Decoder<T>,
  path = 'envelope',
): RpcResponseEnvelope<T> {
  const obj = decodeObject(value, path);
  const ok = decodeBoolean(obj.ok, `${path}.ok`);
  if (ok) {
    return {
      ok: true,
      result: resultDecoder(obj.result, `${path}.result`),
    };
  }
  return {
    ok: false,
    error: decodeRpcErrorPayload(obj.error, `${path}.error`),
  };
}

function decodeClientSession(value: unknown, path: string): ClientSession {
  const obj = decodeObject(value, path);
  return {
    session_id: decodeString(obj.session_id, `${path}.session_id`),
    client_name: decodeString(obj.client_name, `${path}.client_name`),
    client_version: decodeString(obj.client_version, `${path}.client_version`),
    transport: decodeTransportKind(obj.transport, `${path}.transport`),
    connected_at_ms: decodeNumber(obj.connected_at_ms, `${path}.connected_at_ms`),
    last_seen_ms: decodeNumber(obj.last_seen_ms, `${path}.last_seen_ms`),
    call_count: decodeNumber(obj.call_count, `${path}.call_count`),
  };
}

function decodeGatewaySettings(value: unknown, path: string): GatewaySettings {
  const obj = decodeObject(value, path);
  return {
    theme: decodeThemeMode(obj.theme, `${path}.theme`),
    separator: decodeString(obj.separator, `${path}.separator`),
    hot_reload: decodeBoolean(obj.hot_reload, `${path}.hot_reload`),
    host: decodeString(obj.host, `${path}.host`),
    port: decodeNumber(obj.port, `${path}.port`),
    endpoint: decodeString(obj.endpoint, `${path}.endpoint`),
    debug: decodeBoolean(obj.debug, `${path}.debug`),
    debug_log: decodeNullableString(obj.debug_log, `${path}.debug_log`),
    open_at_login: decodeBoolean(obj.open_at_login, `${path}.open_at_login`),
    open_at_login_supported: decodeBoolean(obj.open_at_login_supported, `${path}.open_at_login_supported`),
    hide_dock_when_closed: decodeBoolean(obj.hide_dock_when_closed, `${path}.hide_dock_when_closed`),
    default_profile: decodeString(obj.default_profile, `${path}.default_profile`),
    auth_token_required: decodeBoolean(obj.auth_token_required, `${path}.auth_token_required`),
  };
}

function decodeAttentionItem(value: unknown, path: string): AttentionItem {
  const obj = decodeObject(value, path);
  return {
    id: decodeString(obj.id, `${path}.id`),
    kind: decodeAttentionKind(obj.kind, `${path}.kind`),
    server_id: decodeNullableString(obj.server_id, `${path}.server_id`),
    tool_name: decodeNullableString(obj.tool_name, `${path}.tool_name`),
    title: decodeString(obj.title, `${path}.title`),
    detail: decodeString(obj.detail, `${path}.detail`),
    suggested_fix: decodeNullableString(obj.suggested_fix, `${path}.suggested_fix`),
    action: decodeAttentionAction(obj.action, `${path}.action`),
  };
}

function decodeProfile(value: unknown, path: string): Profile {
  const obj = decodeObject(value, path);
  return {
    name: decodeString(obj.name, `${path}.name`),
    display_name: decodeString(obj.display_name, `${path}.display_name`),
    mode: decodeProfileMode(obj.mode, `${path}.mode`),
    servers: decodeStringArray(obj.servers, `${path}.servers`),
    disabled_tools: decodeStringArray(obj.disabled_tools, `${path}.disabled_tools`),
    allow_tools: decodeStringArray(obj.allow_tools, `${path}.allow_tools`),
    deny_tools: decodeStringArray(obj.deny_tools, `${path}.deny_tools`),
    is_default: decodeBoolean(obj.is_default, `${path}.is_default`),
    is_implicit: decodeBoolean(obj.is_implicit, `${path}.is_implicit`),
    active_tools: decodeNumber(obj.active_tools, `${path}.active_tools`),
    active_tokens: decodeNumber(obj.active_tokens, `${path}.active_tokens`),
    dynamic_meta_tokens: decodeNumber(obj.dynamic_meta_tokens, `${path}.dynamic_meta_tokens`),
    endpoint_url: decodeString(obj.endpoint_url, `${path}.endpoint_url`),
  };
}

function decodeSecretEntry(value: unknown, path: string): SecretEntry {
  const obj = decodeObject(value, path);
  return {
    key: decodeString(obj.key, `${path}.key`),
    value: decodeString(obj.value, `${path}.value`),
    is_secret: decodeBoolean(obj.is_secret, `${path}.is_secret`),
    masked: decodeBoolean(obj.masked, `${path}.masked`),
  };
}

function decodeServerTransport(value: unknown, path: string): ServerTransport {
  const obj = decodeObject(value, path);
  const kind = decodeTransportKind(obj.kind, `${path}.kind`);
  if (kind === 'http') {
    return {
      kind: 'http',
      url: decodeString(obj.url, `${path}.url`),
      headers: decodeArray(decodeSecretEntry)(obj.headers, `${path}.headers`),
      bearer_env: decodeNullableString(obj.bearer_env, `${path}.bearer_env`),
      oauth_client_id: decodeNullableString(obj.oauth_client_id, `${path}.oauth_client_id`),
      oauth_client_secret_env: decodeNullableString(obj.oauth_client_secret_env, `${path}.oauth_client_secret_env`),
      oauth_scopes: decodeStringArray(obj.oauth_scopes, `${path}.oauth_scopes`),
      oauth_client_metadata_url: decodeNullableString(
        obj.oauth_client_metadata_url,
        `${path}.oauth_client_metadata_url`,
      ),
      oauth_redirect_port: decodeNullableNumber(obj.oauth_redirect_port, `${path}.oauth_redirect_port`),
    };
  }
  return {
    kind: 'stdio',
    command: decodeString(obj.command, `${path}.command`),
    args: decodeStringArray(obj.args, `${path}.args`),
    cwd: decodeNullableString(obj.cwd, `${path}.cwd`),
    env: decodeArray(decodeSecretEntry)(obj.env, `${path}.env`),
  };
}

export function decodeActivityEntry(value: unknown, path: string): ActivityEntry {
  const obj = decodeObject(value, path);
  return {
    seq: decodeNumber(obj.seq, `${path}.seq`),
    timestamp_ms: decodeNumber(obj.timestamp_ms, `${path}.timestamp_ms`),
    transport: decodeTransportKind(obj.transport, `${path}.transport`),
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    server_name: decodeString(obj.server_name, `${path}.server_name`),
    account_label: decodeNullableString(obj.account_label, `${path}.account_label`),
    client_name: decodeNullableString(obj.client_name, `${path}.client_name`),
    method: decodeString(obj.method, `${path}.method`),
    target: decodeString(obj.target, `${path}.target`),
    status: decodeActivityStatus(obj.status, `${path}.status`),
    latency_us: decodeNumber(obj.latency_us, `${path}.latency_us`),
    req_bytes: decodeNumber(obj.req_bytes, `${path}.req_bytes`),
    res_bytes: decodeNumber(obj.res_bytes, `${path}.res_bytes`),
    est_tokens: decodeNumber(obj.est_tokens, `${path}.est_tokens`),
    request_preview: decodeString(obj.request_preview, `${path}.request_preview`),
    response_preview: decodeString(obj.response_preview, `${path}.response_preview`),
    error_message: decodeNullableString(obj.error_message, `${path}.error_message`),
  };
}

function decodeGatewayRuntimeInfo(value: unknown, path: string): GatewayRuntimeInfo {
  const obj = decodeObject(value, path);
  return {
    listening: decodeBoolean(obj.listening, `${path}.listening`),
    host: decodeString(obj.host, `${path}.host`),
    port: decodeNumber(obj.port, `${path}.port`),
    bound_port: decodeNumber(obj.bound_port, `${path}.bound_port`),
    endpoint: decodeString(obj.endpoint, `${path}.endpoint`),
    mcp_url: decodeString(obj.mcp_url, `${path}.mcp_url`),
    restart_required: decodeBoolean(obj.restart_required, `${path}.restart_required`),
    listener_error: decodeNullableString(obj.listener_error, `${path}.listener_error`),
    retrying_port: decodeNullableNumber(obj.retrying_port, `${path}.retrying_port`),
    connecting: decodeBoolean(obj.connecting, `${path}.connecting`),
    started_at_ms: decodeNumber(obj.started_at_ms, `${path}.started_at_ms`),
    revision: decodeNumber(obj.revision, `${path}.revision`),
    catalog_revision: decodeNumber(obj.catalog_revision, `${path}.catalog_revision`),
    event_revision: decodeNumber(obj.event_revision, `${path}.event_revision`),
  };
}

function decodeBootstrapCounts(value: unknown, path: string): BootstrapCounts {
  const obj = decodeObject(value, path);
  return {
    servers_total: decodeNumber(obj.servers_total, `${path}.servers_total`),
    servers_connected: decodeNumber(obj.servers_connected, `${path}.servers_connected`),
    servers_error: decodeNumber(obj.servers_error, `${path}.servers_error`),
    servers_needs_auth: decodeNumber(obj.servers_needs_auth, `${path}.servers_needs_auth`),
    tools_active: decodeNumber(obj.tools_active, `${path}.tools_active`),
    tools_total: decodeNumber(obj.tools_total, `${path}.tools_total`),
    tools_suppressed: decodeNumber(obj.tools_suppressed, `${path}.tools_suppressed`),
    active_tokens: decodeNumber(obj.active_tokens, `${path}.active_tokens`),
    saved_tokens: decodeNumber(obj.saved_tokens, `${path}.saved_tokens`),
    clients_connected: decodeNumber(obj.clients_connected, `${path}.clients_connected`),
    clients_detected: decodeNumber(obj.clients_detected, `${path}.clients_detected`),
    activity_count: decodeNumber(obj.activity_count, `${path}.activity_count`),
    activity_errors: decodeNumber(obj.activity_errors, `${path}.activity_errors`),
  };
}

export function decodeBootstrapResult(value: unknown, path = 'get_bootstrap'): BootstrapResult {
  const obj = decodeObject(value, path);
  return {
    version: decodeString(obj.version, `${path}.version`),
    config_path: decodeNullableString(obj.config_path, `${path}.config_path`),
    platform: decodePlatformKind(obj.platform, `${path}.platform`),
    is_in_applications: decodeBoolean(obj.is_in_applications, `${path}.is_in_applications`),
    cli_installed: decodeBoolean(obj.cli_installed, `${path}.cli_installed`),
    cli_symlink_path: decodeNullableString(obj.cli_symlink_path, `${path}.cli_symlink_path`),
    settings: decodeGatewaySettings(obj.settings, `${path}.settings`),
    gateway: decodeGatewayRuntimeInfo(obj.gateway, `${path}.gateway`),
    default_profile: decodeString(obj.default_profile, `${path}.default_profile`),
    profiles: decodeArray(decodeProfile)(obj.profiles, `${path}.profiles`),
    active_sessions: decodeArray(decodeClientSession)(obj.active_sessions, `${path}.active_sessions`),
    counts: decodeBootstrapCounts(obj.counts, `${path}.counts`),
    reload_error: decodeNullableString(obj.reload_error, `${path}.reload_error`),
    needs_attention_count: decodeNumber(obj.needs_attention_count, `${path}.needs_attention_count`),
    attention_items: decodeArray(decodeAttentionItem)(obj.attention_items, `${path}.attention_items`),
    can_undo: decodeBoolean(obj.can_undo, `${path}.can_undo`),
    undo_label: decodeNullableString(obj.undo_label, `${path}.undo_label`),
  };
}

function decodeDiagnosticsServerMetric(value: unknown, path: string): DiagnosticsServerMetric {
  const obj = decodeObject(value, path);
  return {
    id: decodeString(obj.id, `${path}.id`),
    name: decodeString(obj.name, `${path}.name`),
    status: decodeServerStatusKind(obj.status, `${path}.status`),
    pid: decodeNullableNumber(obj.pid, `${path}.pid`),
    rss_kb: decodeNullableNumber(obj.rss_kb, `${path}.rss_kb`),
    total_calls: decodeNumber(obj.total_calls, `${path}.total_calls`),
    error_calls: decodeNumber(obj.error_calls, `${path}.error_calls`),
    p50_us: decodeNumber(obj.p50_us, `${path}.p50_us`),
    p95_us: decodeNumber(obj.p95_us, `${path}.p95_us`),
    bytes_in: decodeNumber(obj.bytes_in, `${path}.bytes_in`),
    bytes_out: decodeNumber(obj.bytes_out, `${path}.bytes_out`),
    restarts: decodeNumber(obj.restarts, `${path}.restarts`),
    last_error: decodeNullableString(obj.last_error, `${path}.last_error`),
  };
}

function decodeDebugProfileOp(value: unknown, path: string): DebugProfileOp {
  const obj = decodeObject(value, path);
  return {
    op: decodeString(obj.op, `${path}.op`),
    category: decodeString(obj.category, `${path}.category`),
    count: decodeNumber(obj.count, `${path}.count`),
    errors: decodeNumber(obj.errors, `${path}.errors`),
    total_us: decodeNumber(obj.total_us, `${path}.total_us`),
    avg_us: decodeNumber(obj.avg_us, `${path}.avg_us`),
    p50_us: decodeNumber(obj.p50_us, `${path}.p50_us`),
    p95_us: decodeNumber(obj.p95_us, `${path}.p95_us`),
    max_us: decodeNumber(obj.max_us, `${path}.max_us`),
    total_allocs: decodeNumber(obj.total_allocs, `${path}.total_allocs`),
    avg_allocs: decodeNumber(obj.avg_allocs, `${path}.avg_allocs`),
    total_alloc_bytes: decodeNumber(obj.total_alloc_bytes, `${path}.total_alloc_bytes`),
    total_buf_copies: decodeNumber(obj.total_buf_copies, `${path}.total_buf_copies`),
  };
}

function decodeDebugEventEntry(value: unknown, path: string): DebugEventEntry {
  const obj = decodeObject(value, path);
  return {
    seq: decodeNumber(obj.seq, `${path}.seq`),
    uptime_us: decodeNumber(obj.uptime_us, `${path}.uptime_us`),
    category: decodeString(obj.category, `${path}.category`),
    op: decodeString(obj.op, `${path}.op`),
    target: decodeString(obj.target, `${path}.target`),
    status: decodeString(obj.status, `${path}.status`),
    dur_us: decodeNumber(obj.dur_us, `${path}.dur_us`),
    allocs: decodeNumber(obj.allocs, `${path}.allocs`),
    alloc_bytes: decodeNumber(obj.alloc_bytes, `${path}.alloc_bytes`),
    buf_copies: decodeNumber(obj.buf_copies, `${path}.buf_copies`),
    detail: decodeString(obj.detail, `${path}.detail`),
  };
}

export function decodeDiagnosticsResult(value: unknown, path = 'get_diagnostics'): DiagnosticsResult {
  const obj = decodeObject(value, path);
  return {
    gateway_rss_kb: decodeNullableNumber(obj.gateway_rss_kb, `${path}.gateway_rss_kb`),
    physical_footprint_kb: decodeNullableNumber(obj.physical_footprint_kb, `${path}.physical_footprint_kb`),
    peak_rss_kb: decodeNullableNumber(obj.peak_rss_kb, `${path}.peak_rss_kb`),
    total_server_rss_kb: decodeNumber(obj.total_server_rss_kb, `${path}.total_server_rss_kb`),
    uptime_ms: decodeNumber(obj.uptime_ms, `${path}.uptime_ms`),
    debug_enabled: decodeBoolean(obj.debug_enabled, `${path}.debug_enabled`),
    debug_log_path: decodeNullableString(obj.debug_log_path, `${path}.debug_log_path`),
    active_sessions: decodeArray(decodeClientSession)(obj.active_sessions, `${path}.active_sessions`),
    servers: decodeArray(decodeDiagnosticsServerMetric)(obj.servers, `${path}.servers`),
    debug_profile: decodeArray(decodeDebugProfileOp)(obj.debug_profile, `${path}.debug_profile`),
    debug_events: decodeArray(decodeDebugEventEntry)(obj.debug_events, `${path}.debug_events`),
  };
}

function decodeClientConfigFileInfo(value: unknown, path: string): ClientConfigFileInfo {
  const obj = decodeObject(value, path);
  return {
    path: decodeString(obj.path, `${path}.path`),
    scope: decodeConfigScope(obj.scope, `${path}.scope`),
    has_hemogoblin: decodeBoolean(obj.has_hemogoblin, `${path}.has_hemogoblin`),
    hemogoblin_ids: decodeStringArray(obj.hemogoblin_ids, `${path}.hemogoblin_ids`),
    server_count: decodeNumber(obj.server_count, `${path}.server_count`),
    server_ids: decodeStringArray(obj.server_ids, `${path}.server_ids`),
    workspace_scoped_server_ids: decodeStringArray(
      obj.workspace_scoped_server_ids,
      `${path}.workspace_scoped_server_ids`,
    ),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
  };
}

function decodeImportableServerInfo(value: unknown, path: string): ImportableServerInfo {
  const obj = decodeObject(value, path);
  return {
    id: decodeString(obj.id, `${path}.id`),
    name: decodeString(obj.name, `${path}.name`),
    transport_kind: decodeTransportKind(obj.transport_kind, `${path}.transport_kind`),
    target: decodeString(obj.target, `${path}.target`),
    already_imported: decodeBoolean(obj.already_imported, `${path}.already_imported`),
    workspace_bound: decodeBoolean(obj.workspace_bound, `${path}.workspace_bound`),
    source_path: decodeString(obj.source_path, `${path}.source_path`),
    scope: decodeConfigScope(obj.scope, `${path}.scope`),
  };
}

function decodeClientBackupInfo(value: unknown, path: string): ClientBackupInfo {
  const obj = decodeObject(value, path);
  return {
    backup_path: decodeString(obj.backup_path, `${path}.backup_path`),
    file_name: decodeString(obj.file_name, `${path}.file_name`),
    timestamp: decodeString(obj.timestamp, `${path}.timestamp`),
    target_path: decodeNullableString(obj.target_path, `${path}.target_path`),
    size_bytes: decodeNumber(obj.size_bytes, `${path}.size_bytes`),
  };
}

function decodeClientInfo(value: unknown, path: string): ClientInfo {
  const obj = decodeObject(value, path);
  return {
    slug: decodeClientSlug(obj.slug, `${path}.slug`),
    label: decodeString(obj.label, `${path}.label`),
    config_format: decodeConfigFormat(obj.config_format, `${path}.config_format`),
    supports_http: decodeBoolean(obj.supports_http, `${path}.supports_http`),
    default_stdio: decodeBoolean(obj.default_stdio, `${path}.default_stdio`),
    found: decodeBoolean(obj.found, `${path}.found`),
    status: decodeClientStatus(obj.status, `${path}.status`),
    primary_path: decodeString(obj.primary_path, `${path}.primary_path`),
    primary_scope: decodeConfigScope(obj.primary_scope, `${path}.primary_scope`),
    assigned_profile: decodeNullableString(obj.assigned_profile, `${path}.assigned_profile`),
    live_sessions: decodeArray(decodeClientSession)(obj.live_sessions, `${path}.live_sessions`),
    files: decodeArray(decodeClientConfigFileInfo)(obj.files, `${path}.files`),
    importable_servers: decodeArray(decodeImportableServerInfo)(
      obj.importable_servers,
      `${path}.importable_servers`,
    ),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
    manual_snippet: decodeString(obj.manual_snippet, `${path}.manual_snippet`),
    backups: decodeArray(decodeClientBackupInfo)(obj.backups, `${path}.backups`),
  };
}

export function decodeListClientsResult(value: unknown, path = 'list_clients'): ListClientsResult {
  const obj = decodeObject(value, path);
  return {
    clients: decodeArray(decodeClientInfo)(obj.clients, `${path}.clients`),
  };
}

export function decodePreviewClientSyncResult(
  value: unknown,
  path = 'preview_client_sync',
): PreviewClientSyncResult {
  const obj = decodeObject(value, path);
  return {
    client_slug: decodeClientSlug(obj.client_slug, `${path}.client_slug`),
    target_path: decodeString(obj.target_path, `${path}.target_path`),
    scope: decodeConfigScope(obj.scope, `${path}.scope`),
    status: decodeClientStatus(obj.status, `${path}.status`),
    file_existed: decodeBoolean(obj.file_existed, `${path}.file_existed`),
    changed: decodeBoolean(obj.changed, `${path}.changed`),
    diff: decodeString(obj.diff, `${path}.diff`),
    migrated_server_ids: decodeStringArray(obj.migrated_server_ids, `${path}.migrated_server_ids`),
    skipped_server_ids: decodeStringArray(obj.skipped_server_ids, `${path}.skipped_server_ids`),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
    suggested_profile: decodeNullableString(obj.suggested_profile, `${path}.suggested_profile`),
    contains_secret: decodeBoolean(obj.contains_secret, `${path}.contains_secret`),
  };
}

export function decodeConnectClientResult(value: unknown, path = 'connect_client'): ConnectClientResult {
  const obj = decodeObject(value, path);
  return {
    client_slug: decodeClientSlug(obj.client_slug, `${path}.client_slug`),
    target_path: decodeString(obj.target_path, `${path}.target_path`),
    scope: decodeConfigScope(obj.scope, `${path}.scope`),
    changed: decodeBoolean(obj.changed, `${path}.changed`),
    backup_path: decodeNullableString(obj.backup_path, `${path}.backup_path`),
    created_new_file: decodeBoolean(obj.created_new_file, `${path}.created_new_file`),
    migrated_server_ids: decodeStringArray(obj.migrated_server_ids, `${path}.migrated_server_ids`),
    skipped_server_ids: decodeStringArray(obj.skipped_server_ids, `${path}.skipped_server_ids`),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
    staged_added: decodeStringArray(obj.staged_added, `${path}.staged_added`),
    staged_skipped: decodeStringArray(obj.staged_skipped, `${path}.staged_skipped`),
  };
}

export function decodeDisconnectClientResult(
  value: unknown,
  path = 'disconnect_client',
): DisconnectClientResult {
  const obj = decodeObject(value, path);
  return {
    client_slug: decodeClientSlug(obj.client_slug, `${path}.client_slug`),
    target_path: decodeString(obj.target_path, `${path}.target_path`),
    changed: decodeBoolean(obj.changed, `${path}.changed`),
    backup_path: decodeNullableString(obj.backup_path, `${path}.backup_path`),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
  };
}

export function decodeRestoreClientBackupResult(
  value: unknown,
  path = 'restore_client_backup',
): RestoreClientBackupResult {
  const obj = decodeObject(value, path);
  return {
    client_slug: decodeClientSlug(obj.client_slug, `${path}.client_slug`),
    backup_path: decodeString(obj.backup_path, `${path}.backup_path`),
    target_path: decodeString(obj.target_path, `${path}.target_path`),
    restored_bytes: decodeNumber(obj.restored_bytes, `${path}.restored_bytes`),
  };
}

export function decodePreviewCodexRecoveryResult(
  value: unknown,
  path = 'preview_codex_recovery',
): PreviewCodexRecoveryResult {
  const payload = decodeObject(value, path);
  return {
    target_path: decodeString(payload.target_path, `${path}.target_path`),
    file_existed: decodeBoolean(payload.file_existed, `${path}.file_existed`),
    needs_recovery: decodeBoolean(payload.needs_recovery, `${path}.needs_recovery`),
    changed: decodeBoolean(payload.changed, `${path}.changed`),
    diff: decodeString(payload.diff, `${path}.diff`),
    restorable_server_ids: decodeStringArray(
      payload.restorable_server_ids,
      `${path}.restorable_server_ids`,
    ),
    stale_gateway_server_ids: decodeStringArray(
      payload.stale_gateway_server_ids,
      `${path}.stale_gateway_server_ids`,
    ),
    warnings: decodeStringArray(payload.warnings, `${path}.warnings`),
  };
}

export function decodeRecoverCodexServersResult(
  value: unknown,
  path = 'recover_codex_servers',
): RecoverCodexServersResult {
  const payload = decodeObject(value, path);
  return {
    target_path: decodeString(payload.target_path, `${path}.target_path`),
    changed: decodeBoolean(payload.changed, `${path}.changed`),
    backup_path: decodeNullableString(payload.backup_path, `${path}.backup_path`),
    restored_server_ids: decodeStringArray(
      payload.restored_server_ids,
      `${path}.restored_server_ids`,
    ),
    removed_gateway_server_ids: decodeStringArray(
      payload.removed_gateway_server_ids,
      `${path}.removed_gateway_server_ids`,
    ),
    warnings: decodeStringArray(payload.warnings, `${path}.warnings`),
  };
}

export function decodeImportClientServersResult(
  value: unknown,
  path = 'import_client_servers',
): ImportClientServersResult {
  const obj = decodeObject(value, path);
  return {
    added: decodeStringArray(obj.added, `${path}.added`),
    skipped: decodeStringArray(obj.skipped, `${path}.skipped`),
    warnings: decodeStringArray(obj.warnings, `${path}.warnings`),
    undo_label: decodeNullableString(obj.undo_label, `${path}.undo_label`),
  };
}

function decodeServerFilters(value: unknown, path: string): ServerFilters {
  const obj = decodeObject(value, path);
  return {
    allow_tools: decodeStringArray(obj.allow_tools, `${path}.allow_tools`),
    deny_tools: decodeStringArray(obj.deny_tools, `${path}.deny_tools`),
    disabled_tools: decodeStringArray(obj.disabled_tools, `${path}.disabled_tools`),
    allow_resources: decodeStringArray(obj.allow_resources, `${path}.allow_resources`),
    deny_resources: decodeStringArray(obj.deny_resources, `${path}.deny_resources`),
    allow_prompts: decodeStringArray(obj.allow_prompts, `${path}.allow_prompts`),
    deny_prompts: decodeStringArray(obj.deny_prompts, `${path}.deny_prompts`),
  };
}

function decodeConnectionAccount(value: unknown, path: string): ConnectionAccount {
  const obj = decodeObject(value, path);
  return {
    id: decodeString(obj.id, `${path}.id`),
    name: decodeString(obj.name, `${path}.name`),
    account_label: decodeNullableString(obj.account_label, `${path}.account_label`),
    prefix: decodeString(obj.prefix, `${path}.prefix`),
    custom_prefix: decodeNullableString(obj.custom_prefix, `${path}.custom_prefix`),
    enabled: decodeBoolean(obj.enabled, `${path}.enabled`),
    auto_restart: decodeBoolean(obj.auto_restart, `${path}.auto_restart`),
    lazy_start: decodeBoolean(obj.lazy_start, `${path}.lazy_start`),
    transport_kind: decodeTransportKind(obj.transport_kind, `${path}.transport_kind`),
    transport: decodeServerTransport(obj.transport, `${path}.transport`),
    status: decodeServerStatusKind(obj.status, `${path}.status`),
    status_label: decodeString(obj.status_label, `${path}.status_label`),
    status_message: decodeNullableString(obj.status_message, `${path}.status_message`),
    missing_command: decodeBoolean(obj.missing_command, `${path}.missing_command`),
    auth_kind: decodeAuthKind(obj.auth_kind, `${path}.auth_kind`),
    auth_status: decodeAuthStatusKind(obj.auth_status, `${path}.auth_status`),
    auth_status_label: decodeString(obj.auth_status_label, `${path}.auth_status_label`),
    auth_url: decodeNullableString(obj.auth_url, `${path}.auth_url`),
    auth_scope: decodeNullableString(obj.auth_scope, `${path}.auth_scope`),
    auth_issuer: decodeNullableString(obj.auth_issuer, `${path}.auth_issuer`),
    auth_expires_at_secs: decodeNullableNumber(obj.auth_expires_at_secs, `${path}.auth_expires_at_secs`),
    auth_has_refresh_token: decodeBoolean(obj.auth_has_refresh_token, `${path}.auth_has_refresh_token`),
    auth_permission_denied: decodeBoolean(obj.auth_permission_denied, `${path}.auth_permission_denied`),
    auth_last_error: decodeNullableString(obj.auth_last_error, `${path}.auth_last_error`),
    diagnostic_cause: decodeDiagnosticCauseKind(obj.diagnostic_cause, `${path}.diagnostic_cause`),
    diagnostic_label: decodeNullableString(obj.diagnostic_label, `${path}.diagnostic_label`),
    diagnostic_message: decodeNullableString(obj.diagnostic_message, `${path}.diagnostic_message`),
    suggested_fix: decodeNullableString(obj.suggested_fix, `${path}.suggested_fix`),
    tool_count: decodeNumber(obj.tool_count, `${path}.tool_count`),
    active_tool_count: decodeNumber(obj.active_tool_count, `${path}.active_tool_count`),
    active_tokens: decodeNumber(obj.active_tokens, `${path}.active_tokens`),
    suppressed_tokens: decodeNumber(obj.suppressed_tokens, `${path}.suppressed_tokens`),
    stderr_tail: decodeNullableString(obj.stderr_tail, `${path}.stderr_tail`),
    protocol_version: decodeNullableString(obj.protocol_version, `${path}.protocol_version`),
    pid: decodeNullableNumber(obj.pid, `${path}.pid`),
    rss_kb: decodeNullableNumber(obj.rss_kb, `${path}.rss_kb`),
    total_calls: decodeNumber(obj.total_calls, `${path}.total_calls`),
    error_calls: decodeNumber(obj.error_calls, `${path}.error_calls`),
    p50_us: decodeNumber(obj.p50_us, `${path}.p50_us`),
    p95_us: decodeNumber(obj.p95_us, `${path}.p95_us`),
    restarts: decodeNumber(obj.restarts, `${path}.restarts`),
    filters: decodeServerFilters(obj.filters, `${path}.filters`),
  };
}

function decodeConnectionGroup(value: unknown, path: string): ConnectionGroup {
  const obj = decodeObject(value, path);
  return {
    group_key: decodeString(obj.group_key, `${path}.group_key`),
    display_name: decodeString(obj.display_name, `${path}.display_name`),
    icon_slug: decodeString(obj.icon_slug, `${path}.icon_slug`),
    endpoint_key: decodeNullableString(obj.endpoint_key, `${path}.endpoint_key`),
    transport_kind: decodeTransportKind(obj.transport_kind, `${path}.transport_kind`),
    connected_count: decodeNumber(obj.connected_count, `${path}.connected_count`),
    attention_count: decodeNumber(obj.attention_count, `${path}.attention_count`),
    total_tools: decodeNumber(obj.total_tools, `${path}.total_tools`),
    active_tools: decodeNumber(obj.active_tools, `${path}.active_tools`),
    active_tokens: decodeNumber(obj.active_tokens, `${path}.active_tokens`),
    accounts: decodeArray(decodeConnectionAccount)(obj.accounts, `${path}.accounts`),
  };
}

export function decodeListConnectionsResult(
  value: unknown,
  path = 'list_connections',
): ListConnectionsResult {
  const obj = decodeObject(value, path);
  return {
    groups: decodeArray(decodeConnectionGroup)(obj.groups, `${path}.groups`),
  };
}

export function decodeProbeUrlResult(value: unknown, path = 'probe_url'): ProbeUrlResult {
  const obj = decodeObject(value, path);
  return {
    url: decodeString(obj.url, `${path}.url`),
    reachable: decodeBoolean(obj.reachable, `${path}.reachable`),
    http_status: decodeNullableNumber(obj.http_status, `${path}.http_status`),
    requires_oauth: decodeBoolean(obj.requires_oauth, `${path}.requires_oauth`),
    auth_hint: decodeAuthHint(obj.auth_hint, `${path}.auth_hint`),
    www_authenticate: decodeNullableString(obj.www_authenticate, `${path}.www_authenticate`),
    derived_name: decodeString(obj.derived_name, `${path}.derived_name`),
    derived_id: decodeString(obj.derived_id, `${path}.derived_id`),
    derived_prefix: decodeString(obj.derived_prefix, `${path}.derived_prefix`),
    catalog_slug: decodeNullableString(obj.catalog_slug, `${path}.catalog_slug`),
    message: decodeNullableString(obj.message, `${path}.message`),
  };
}

export function decodeTestServerConnectionResult(
  value: unknown,
  path = 'test_server_connection',
): TestServerConnectionResult {
  const obj = decodeObject(value, path);
  return {
    ok: decodeBoolean(obj.ok, `${path}.ok`),
    status: decodeTestConnStatus(obj.status, `${path}.status`),
    tool_count: decodeNumber(obj.tool_count, `${path}.tool_count`),
    resource_count: decodeNumber(obj.resource_count, `${path}.resource_count`),
    prompt_count: decodeNumber(obj.prompt_count, `${path}.prompt_count`),
    latency_us: decodeNumber(obj.latency_us, `${path}.latency_us`),
    protocol_version: decodeNullableString(obj.protocol_version, `${path}.protocol_version`),
    diagnostic_cause: decodeDiagnosticCauseKind(obj.diagnostic_cause, `${path}.diagnostic_cause`),
    message: decodeString(obj.message, `${path}.message`),
    suggested_fix: decodeNullableString(obj.suggested_fix, `${path}.suggested_fix`),
    www_authenticate: decodeNullableString(obj.www_authenticate, `${path}.www_authenticate`),
  };
}

function decodeServerMutationResult(value: unknown, path: string): ServerMutationResult {
  const obj = decodeObject(value, path);
  return {
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    undo_label: decodeString(obj.undo_label, `${path}.undo_label`),
  };
}

function decodeUndoResult(value: unknown, path: string): UndoResult {
  const obj = decodeObject(value, path);
  return {
    undone: decodeBoolean(obj.undone, `${path}.undone`),
    label: decodeNullableString(obj.label, `${path}.label`),
    can_undo: decodeBoolean(obj.can_undo, `${path}.can_undo`),
    next_undo_label: decodeNullableString(obj.next_undo_label, `${path}.next_undo_label`),
  };
}

function decodeToolAnnotations(value: unknown, path: string): ToolAnnotations {
  const obj = decodeObject(value, path);
  return {
    title: decodeNullableString(obj.title, `${path}.title`),
    read_only: decodeNullableBoolean(obj.read_only, `${path}.read_only`),
    destructive: decodeNullableBoolean(obj.destructive, `${path}.destructive`),
    idempotent: decodeNullableBoolean(obj.idempotent, `${path}.idempotent`),
    open_world: decodeNullableBoolean(obj.open_world, `${path}.open_world`),
  };
}

function decodeToolItem(value: unknown, path: string): ToolItem {
  const obj = decodeObject(value, path);
  return {
    public_name: decodeString(obj.public_name, `${path}.public_name`),
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    server_name: decodeString(obj.server_name, `${path}.server_name`),
    account_label: decodeNullableString(obj.account_label, `${path}.account_label`),
    upstream_name: decodeString(obj.upstream_name, `${path}.upstream_name`),
    title: decodeNullableString(obj.title, `${path}.title`),
    description: decodeString(obj.description, `${path}.description`),
    enabled: decodeBoolean(obj.enabled, `${path}.enabled`),
    locked_by_config: decodeBoolean(obj.locked_by_config, `${path}.locked_by_config`),
    connection_id: decodeNumber(obj.connection_id, `${path}.connection_id`),
    schema_bytes: decodeNumber(obj.schema_bytes, `${path}.schema_bytes`),
    est_tokens: decodeNumber(obj.est_tokens, `${path}.est_tokens`),
    input_schema_json: decodeString(obj.input_schema_json, `${path}.input_schema_json`),
    output_schema_json: decodeNullableString(obj.output_schema_json, `${path}.output_schema_json`),
    annotations: decodeNullable(decodeToolAnnotations)(obj.annotations, `${path}.annotations`),
    call_count: decodeNumber(obj.call_count, `${path}.call_count`),
    last_called_ms: decodeNullableNumber(obj.last_called_ms, `${path}.last_called_ms`),
    schema_hash: decodeString(obj.schema_hash, `${path}.schema_hash`),
    schema_changed: decodeBoolean(obj.schema_changed, `${path}.schema_changed`),
    schema_diff: decodeNullableString(obj.schema_diff, `${path}.schema_diff`),
    llm_name_valid: decodeBoolean(obj.llm_name_valid, `${path}.llm_name_valid`),
    llm_name_warning: decodeNullableString(obj.llm_name_warning, `${path}.llm_name_warning`),
  };
}

function decodeResourceItem(value: unknown, path: string): ResourceItem {
  const obj = decodeObject(value, path);
  return {
    public_uri: decodeString(obj.public_uri, `${path}.public_uri`),
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    server_name: decodeString(obj.server_name, `${path}.server_name`),
    upstream_uri: decodeString(obj.upstream_uri, `${path}.upstream_uri`),
    name: decodeString(obj.name, `${path}.name`),
  };
}

function decodePromptItem(value: unknown, path: string): PromptItem {
  const obj = decodeObject(value, path);
  return {
    public_name: decodeString(obj.public_name, `${path}.public_name`),
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    server_name: decodeString(obj.server_name, `${path}.server_name`),
    upstream_name: decodeString(obj.upstream_name, `${path}.upstream_name`),
    description: decodeString(obj.description, `${path}.description`),
  };
}

function decodeServerContextBreakdown(value: unknown, path: string): ServerContextBreakdown {
  const obj = decodeObject(value, path);
  return {
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    server_name: decodeString(obj.server_name, `${path}.server_name`),
    account_label: decodeNullableString(obj.account_label, `${path}.account_label`),
    active_tokens: decodeNumber(obj.active_tokens, `${path}.active_tokens`),
    suppressed_tokens: decodeNumber(obj.suppressed_tokens, `${path}.suppressed_tokens`),
    active_tool_count: decodeNumber(obj.active_tool_count, `${path}.active_tool_count`),
    total_tool_count: decodeNumber(obj.total_tool_count, `${path}.total_tool_count`),
  };
}

function decodeClientCapWarning(value: unknown, path: string): ClientCapWarning {
  const obj = decodeObject(value, path);
  return {
    client_slug: decodeClientSlug(obj.client_slug, `${path}.client_slug`),
    client_label: decodeString(obj.client_label, `${path}.client_label`),
    limit: decodeNumber(obj.limit, `${path}.limit`),
    current_active: decodeNumber(obj.current_active, `${path}.current_active`),
    severity: decodeCapSeverity(obj.severity, `${path}.severity`),
    message: decodeString(obj.message, `${path}.message`),
  };
}

export function decodeListToolsResult(value: unknown, path = 'list_tools'): ListToolsResult {
  const obj = decodeObject(value, path);
  const profile = decodeString(obj.profile, `${path}.profile`);
  const profileMode = decodeProfileMode(obj.profile_mode, `${path}.profile_mode`);
  const ctx = decodeObject(obj.context, `${path}.context`);
  return {
    profile,
    profile_mode: profileMode,
    context: {
      total_active_tokens: decodeNumber(ctx.total_active_tokens, `${path}.context.total_active_tokens`),
      total_saved_tokens: decodeNumber(ctx.total_saved_tokens, `${path}.context.total_saved_tokens`),
      active_tools: decodeNumber(ctx.active_tools, `${path}.context.active_tools`),
      suppressed_tools: decodeNumber(ctx.suppressed_tools, `${path}.context.suppressed_tools`),
      dynamic_meta_tokens: decodeNumber(ctx.dynamic_meta_tokens, `${path}.context.dynamic_meta_tokens`),
      per_server: decodeArray(decodeServerContextBreakdown)(ctx.per_server, `${path}.context.per_server`),
    },
    client_cap_warnings: decodeArray(decodeClientCapWarning)(
      obj.client_cap_warnings,
      `${path}.client_cap_warnings`,
    ),
    tools: decodeArray(decodeToolItem)(obj.tools, `${path}.tools`),
    resources: decodeArray(decodeResourceItem)(obj.resources, `${path}.resources`),
    prompts: decodeArray(decodePromptItem)(obj.prompts, `${path}.prompts`),
  };
}

function decodeSetServerToolsBulkResult(value: unknown, path: string): SetServerToolsBulkResult {
  const obj = decodeObject(value, path);
  return {
    server_id: decodeString(obj.server_id, `${path}.server_id`),
    preset: decodeToolBulkPreset(obj.preset, `${path}.preset`),
    enabled_count: decodeNumber(obj.enabled_count, `${path}.enabled_count`),
    disabled_count: decodeNumber(obj.disabled_count, `${path}.disabled_count`),
    undo_label: decodeString(obj.undo_label, `${path}.undo_label`),
  };
}

function decodeApproveToolSchemaResult(value: unknown, path: string): ApproveToolSchemaResult {
  const obj = decodeObject(value, path);
  return {
    public_name: decodeString(obj.public_name, `${path}.public_name`),
    schema_hash: decodeString(obj.schema_hash, `${path}.schema_hash`),
    approved: decodeBoolean(obj.approved, `${path}.approved`),
  };
}

function decodeInvokeToolPlaygroundResult(value: unknown, path: string): InvokeToolPlaygroundResult {
  const obj = decodeObject(value, path);
  return {
    public_name: decodeString(obj.public_name, `${path}.public_name`),
    is_error: decodeBoolean(obj.is_error, `${path}.is_error`),
    latency_us: decodeNumber(obj.latency_us, `${path}.latency_us`),
    result_json: decodeString(obj.result_json, `${path}.result_json`),
    text_preview: decodeString(obj.text_preview, `${path}.text_preview`),
  };
}

function decodeListProfilesResult(value: unknown, path: string): ListProfilesResult {
  const obj = decodeObject(value, path);
  return {
    default_profile: decodeString(obj.default_profile, `${path}.default_profile`),
    profiles: decodeArray(decodeProfile)(obj.profiles, `${path}.profiles`),
  };
}

function decodeUpsertProfileResult(value: unknown, path: string): UpsertProfileResult {
  const obj = decodeObject(value, path);
  return {
    profile: decodeProfile(obj.profile, `${path}.profile`),
    undo_label: decodeString(obj.undo_label, `${path}.undo_label`),
  };
}

function decodeDeleteProfileResult(value: unknown, path: string): DeleteProfileResult {
  const obj = decodeObject(value, path);
  return {
    name: decodeString(obj.name, `${path}.name`),
    undo_label: decodeString(obj.undo_label, `${path}.undo_label`),
  };
}

export function decodeListActivityResult(value: unknown, path = 'list_activity'): ListActivityResult {
  const obj = decodeObject(value, path);
  return {
    latest_seq: decodeNumber(obj.latest_seq, `${path}.latest_seq`),
    total_count: decodeNumber(obj.total_count, `${path}.total_count`),
    error_count: decodeNumber(obj.error_count, `${path}.error_count`),
    entries: decodeArray(decodeActivityEntry)(obj.entries, `${path}.entries`),
  };
}

function decodeReplayActivityResult(value: unknown, path: string): ReplayActivityResult {
  const obj = decodeObject(value, path);
  return {
    original_seq: decodeNumber(obj.original_seq, `${path}.original_seq`),
    new_seq: decodeNullableNumber(obj.new_seq, `${path}.new_seq`),
    is_error: decodeBoolean(obj.is_error, `${path}.is_error`),
    latency_us: decodeNumber(obj.latency_us, `${path}.latency_us`),
    result_json: decodeString(obj.result_json, `${path}.result_json`),
  };
}

function decodeUpdateSettingsResult(value: unknown, path: string): UpdateSettingsResult {
  const obj = decodeObject(value, path);
  return {
    settings: decodeGatewaySettings(obj.settings, `${path}.settings`),
    restart_required: decodeBoolean(obj.restart_required, `${path}.restart_required`),
  };
}

function decodeCatalogConnector(value: unknown, path: string): CatalogConnector {
  const obj = decodeObject(value, path);
  return {
    slug: decodeString(obj.slug, `${path}.slug`),
    name: decodeString(obj.name, `${path}.name`),
    category: decodeCatalogCategory(obj.category, `${path}.category`),
    description: decodeString(obj.description, `${path}.description`),
    icon_slug: decodeString(obj.icon_slug, `${path}.icon_slug`),
    official: decodeBoolean(obj.official, `${path}.official`),
    verified_url: decodeNullableString(obj.verified_url, `${path}.verified_url`),
    transport_kind: decodeTransportKind(obj.transport_kind, `${path}.transport_kind`),
    default_url: decodeNullableString(obj.default_url, `${path}.default_url`),
    default_command: decodeNullableString(obj.default_command, `${path}.default_command`),
    default_args: decodeStringArray(obj.default_args, `${path}.default_args`),
    auth_hint: decodeAuthHint(obj.auth_hint, `${path}.auth_hint`),
    sign_in_verified: decodeBoolean(obj.sign_in_verified, `${path}.sign_in_verified`),
    auth_env_hint: decodeNullableString(obj.auth_env_hint, `${path}.auth_env_hint`),
    setup_hint: decodeNullableString(obj.setup_hint, `${path}.setup_hint`),
    credential_label: decodeNullableString(obj.credential_label, `${path}.credential_label`),
    credential_required: decodeBoolean(obj.credential_required, `${path}.credential_required`),
    auth_header: decodeNullableString(obj.auth_header, `${path}.auth_header`),
    endpoints: decodeArray((value, endpointPath) => {
      const endpoint = decodeObject(value, endpointPath);
      return {
        label: decodeString(endpoint.label, `${endpointPath}.label`),
        url: decodeString(endpoint.url, `${endpointPath}.url`),
      };
    })(obj.endpoints, `${path}.endpoints`),
    needs_folder_picker: decodeBoolean(obj.needs_folder_picker, `${path}.needs_folder_picker`),
    file_arg_placeholder: decodeNullableString(obj.file_arg_placeholder, `${path}.file_arg_placeholder`),
    folder_arg_placeholder: decodeNullableString(obj.folder_arg_placeholder, `${path}.folder_arg_placeholder`),
    folder_env: decodeNullableString(obj.folder_env, `${path}.folder_env`),
    docs_url: decodeString(obj.docs_url, `${path}.docs_url`),
    already_configured: decodeBoolean(obj.already_configured, `${path}.already_configured`),
  };
}

export function decodeListCatalogResult(value: unknown, path = 'list_catalog'): ListCatalogResult {
  const obj = decodeObject(value, path);
  return {
    connectors: decodeArray(decodeCatalogConnector)(obj.connectors, `${path}.connectors`),
  };
}

function decodePickFolderResult(value: unknown, path: string): PickFolderResult {
  const obj = decodeObject(value, path);
  return {
    cancelled: decodeBoolean(obj.cancelled, `${path}.cancelled`),
    path: decodeNullableString(obj.path, `${path}.path`),
  };
}

function decodeMoveToApplicationsResult(value: unknown, path: string): MoveToApplicationsResult {
  const obj = decodeObject(value, path);
  return {
    moved: decodeBoolean(obj.moved, `${path}.moved`),
    destination: decodeNullableString(obj.destination, `${path}.destination`),
    message: decodeString(obj.message, `${path}.message`),
  };
}

function decodeCheckForUpdatesResult(value: unknown, path: string): CheckForUpdatesResult {
  const obj = decodeObject(value, path);
  return {
    current_version: decodeString(obj.current_version, `${path}.current_version`),
    latest_version: decodeNullableString(obj.latest_version, `${path}.latest_version`),
    update_available: decodeBoolean(obj.update_available, `${path}.update_available`),
    release_url: decodeString(obj.release_url, `${path}.release_url`),
    message: decodeString(obj.message, `${path}.message`),
  };
}

export function decodePushEvent(value: unknown, path = 'event'): PushEvent | null {
  const obj = decodeObject(value, path);
  const eventName = decodeString(obj.event, `${path}.event`);
  const payload = decodeObject(obj.payload, `${path}.payload`);

  switch (eventName) {
    case 'state_changed':
      return {
        event: 'state_changed',
        payload: {
          revision: decodeNumber(payload.revision, `${path}.payload.revision`),
          catalog_revision: decodeNumber(payload.catalog_revision, `${path}.payload.catalog_revision`),
          event_revision: decodeNumber(payload.event_revision, `${path}.payload.event_revision`),
          needs_attention_count: decodeNumber(
            payload.needs_attention_count,
            `${path}.payload.needs_attention_count`,
          ),
          active_tools: decodeNumber(payload.active_tools, `${path}.payload.active_tools`),
          listening: decodeBoolean(payload.listening, `${path}.payload.listening`),
        },
      };
    case 'activity_appended':
      return {
        event: 'activity_appended',
        payload: {
          latest_seq: decodeNumber(payload.latest_seq, `${path}.payload.latest_seq`),
          entries: decodeArray(decodeActivityEntry)(payload.entries, `${path}.payload.entries`),
        },
      };
    case 'oauth_update':
      return {
        event: 'oauth_update',
        payload: {
          server_id: decodeString(payload.server_id, `${path}.payload.server_id`),
          status: decodeServerStatusKind(payload.status, `${path}.payload.status`),
          auth_status: decodeAuthStatusKind(payload.auth_status, `${path}.payload.auth_status`),
          auth_url: decodeNullableString(payload.auth_url, `${path}.payload.auth_url`),
          message: decodeNullableString(payload.message, `${path}.payload.message`),
        },
      };
    case 'navigate':
      return {
        event: 'navigate',
        payload: {
          tab: decodeNavTab(payload.tab, `${path}.payload.tab`),
          action: decodeNullableString(payload.action, `${path}.payload.action`),
        },
      };
    case 'appearance_changed':
      return {
        event: 'appearance_changed',
        payload: {
          theme: decodeThemeMode(payload.theme, `${path}.payload.theme`),
        },
      };
    default:
      return null;
  }
}

export const RPC_RESULT_DECODERS: { readonly [K in RpcMethod]: Decoder<RpcMethodMap[K]['result']> } = {
  get_bootstrap: decodeBootstrapResult,
  get_diagnostics: decodeDiagnosticsResult,
  list_clients: decodeListClientsResult,
  preview_client_sync: decodePreviewClientSyncResult,
  connect_client: decodeConnectClientResult,
  disconnect_client: decodeDisconnectClientResult,
  restore_client_backup: decodeRestoreClientBackupResult,
  preview_codex_recovery: decodePreviewCodexRecoveryResult,
  recover_codex_servers: decodeRecoverCodexServersResult,
  import_client_servers: decodeImportClientServersResult,
  list_connections: decodeListConnectionsResult,
  probe_url: decodeProbeUrlResult,
  test_server_connection: decodeTestServerConnectionResult,
  add_server: decodeServerMutationResult,
  add_server_account: decodeServerMutationResult,
  update_server: decodeServerMutationResult,
  delete_server: decodeServerMutationResult,
  undo_last_config_change: decodeUndoResult,
  toggle_server: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      id: decodeString(obj.id, `${path}.id`),
      enabled: decodeBoolean(obj.enabled, `${path}.enabled`),
    };
  },
  restart_server: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      id: decodeString(obj.id, `${path}.id`),
      status: decodeServerStatusKind(obj.status, `${path}.status`),
    };
  },
  repair_server_command: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      id: decodeString(obj.id, `${path}.id`),
      command: decodeString(obj.command, `${path}.command`),
    };
  },
  start_oauth: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      server_id: decodeString(obj.server_id, `${path}.server_id`),
      status: decodeServerStatusKind(obj.status, `${path}.status`),
      auth_url: decodeNullableString(obj.auth_url, `${path}.auth_url`),
    };
  },
  get_oauth_link: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      server_id: decodeString(obj.server_id, `${path}.server_id`),
      auth_url: decodeNullableString(obj.auth_url, `${path}.auth_url`),
      status: decodeAuthStatusKind(obj.status, `${path}.status`),
    };
  },
  sign_out_oauth: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      server_id: decodeString(obj.server_id, `${path}.server_id`),
      signed_out: decodeBoolean(obj.signed_out, `${path}.signed_out`),
    };
  },
  list_tools: decodeListToolsResult,
  toggle_tool: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      public_name: decodeString(obj.public_name, `${path}.public_name`),
      enabled: decodeBoolean(obj.enabled, `${path}.enabled`),
    };
  },
  set_server_tools_bulk: decodeSetServerToolsBulkResult,
  approve_tool_schema: decodeApproveToolSchemaResult,
  invoke_tool_playground: decodeInvokeToolPlaygroundResult,
  list_profiles: decodeListProfilesResult,
  upsert_profile: decodeUpsertProfileResult,
  delete_profile: decodeDeleteProfileResult,
  list_activity: decodeListActivityResult,
  replay_activity: decodeReplayActivityResult,
  clear_activity: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      cleared: decodeBoolean(obj.cleared, `${path}.cleared`),
    };
  },
  update_settings: decodeUpdateSettingsResult,
  list_catalog: decodeListCatalogResult,
  pick_folder: decodePickFolderResult,
  open_external: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      opened: decodeBoolean(obj.opened, `${path}.opened`),
    };
  },
  reveal_in_finder: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      revealed: decodeBoolean(obj.revealed, `${path}.revealed`),
      path: decodeString(obj.path, `${path}.path`),
    };
  },
  install_cli_symlink: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      installed: decodeBoolean(obj.installed, `${path}.installed`),
      path: decodeString(obj.path, `${path}.path`),
    };
  },
  move_to_applications: decodeMoveToApplicationsResult,
  check_for_updates: decodeCheckForUpdatesResult,
  reload_config: (value, path) => {
    const obj = decodeObject(value, path);
    return {
      reloaded: decodeBoolean(obj.reloaded, `${path}.reloaded`),
      error: decodeNullableString(obj.error, `${path}.error`),
    };
  },
};
