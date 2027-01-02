export type ErrorCode =
  | 'invalid_params'
  | 'not_found'
  | 'validation_error'
  | 'conflict'
  | 'auth_required'
  | 'io_error'
  | 'internal_error'
  | 'unsupported'
  | 'cancelled'
  | 'timeout'
  | 'unavailable';

export interface RpcErrorPayload {
  readonly code: ErrorCode;
  readonly message: string;
  readonly field: string | null;
}

export type RpcResponseEnvelope<T> =
  | { readonly ok: true; readonly result: T }
  | { readonly ok: false; readonly error: RpcErrorPayload };

export class RpcClientError extends Error {
  readonly code: ErrorCode;
  readonly field: string | null;

  constructor(code: ErrorCode, message: string, field: string | null = null) {
    super(message);
    this.name = 'RpcClientError';
    this.code = code;
    this.field = field;
  }
}

export type ThemeMode = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';
export type NavTab = 'clients' | 'connections' | 'tools' | 'activity' | 'settings';

export type ServerStatusKind =
  | 'stopped'
  | 'starting'
  | 'authorizing'
  | 'needs_auth'
  | 'connected'
  | 'error';

export type AuthKind = 'none' | 'header_key' | 'bearer_env' | 'oauth';

export type AuthStatusKind =
  | 'not_required'
  | 'configured'
  | 'needs_auth'
  | 'authorizing'
  | 'authenticated'
  | 'expired';

export type DiagnosticCauseKind =
  | 'none'
  | 'missing_command'
  | 'stdout_not_jsonrpc'
  | 'process_exited'
  | 'auth_expired'
  | 'insufficient_scope'
  | 'connection_refused'
  | 'rate_limited'
  | 'timeout'
  | 'unknown';

export type ClientSlug =
  | 'opencode'
  | 'claude-desktop'
  | 'claude-code'
  | 'cursor'
  | 'vscode'
  | 'codex'
  | 'windsurf'
  | 'zed'
  | 'antigravity'
  | 'grok-build';

export type ClientStatus = 'not_found' | 'connected' | 'standalone' | 'mixed' | 'empty';
export type ProfileMode = 'explicit' | 'dynamic';
export type ConfigScope = 'global' | 'workspace';
export type SyncMode = 'connect_and_migrate' | 'connect_only' | 'disconnect';
export type WorkspacePolicy = 'skip_repo_local' | 'pin_absolute_paths';
export type ToolBulkPreset = 'all_on' | 'read_only' | 'all_off';
export type AuthHint = 'oauth' | 'api_key' | 'none';
export type PlatformKind = 'macos' | 'linux' | 'windows';

export type AttentionKind =
  | 'auth_expired'
  | 'missing_command'
  | 'crash_loop'
  | 'schema_changed'
  | 'config_error'
  | 'server_error';

export type AttentionAction =
  | 'sign_in'
  | 'fix_path'
  | 'review_schema'
  | 'restart'
  | 'reload_config';

export type CatalogCategory =
  | 'issue-tracking'
  | 'developer'
  | 'docs'
  | 'communication'
  | 'design'
  | 'observability'
  | 'payments'
  | 'database'
  | 'cloud'
  | 'local'
  | 'browser'
  | 'search';

export interface ClientSession {
  readonly session_id: string;
  readonly client_name: string;
  readonly client_version: string;
  readonly transport: 'http' | 'stdio';
  readonly connected_at_ms: number;
  readonly last_seen_ms: number;
  readonly call_count: number;
}

export interface GatewaySettings {
  readonly theme: ThemeMode;
  readonly separator: string;
  readonly hot_reload: boolean;
  readonly host: string;
  readonly port: number;
  readonly endpoint: string;
  readonly debug: boolean;
  readonly debug_log: string | null;
  readonly open_at_login: boolean;
  readonly open_at_login_supported: boolean;
  readonly hide_dock_when_closed: boolean;
  readonly default_profile: string;
  readonly auth_token_required: boolean;
}

export interface AttentionItem {
  readonly id: string;
  readonly kind: AttentionKind;
  readonly server_id: string | null;
  readonly tool_name: string | null;
  readonly title: string;
  readonly detail: string;
  readonly suggested_fix: string | null;
  readonly action: AttentionAction;
}

export interface Profile {
  readonly name: string;
  readonly display_name: string;
  readonly mode: ProfileMode;
  readonly servers: readonly string[];
  readonly disabled_tools: readonly string[];
  readonly allow_tools: readonly string[];
  readonly deny_tools: readonly string[];
  readonly is_default: boolean;
  readonly is_implicit: boolean;
  readonly active_tools: number;
  readonly active_tokens: number;
  readonly dynamic_meta_tokens: number;
  readonly endpoint_url: string;
}

export interface SecretEntry {
  readonly key: string;
  readonly value: string;
  readonly is_secret: boolean;
  readonly masked: boolean;
}

export interface SecretEntryInput {
  readonly key: string;
  readonly value: string;
  readonly masked?: boolean;
}

export type ServerTransport =
  | {
      readonly kind: 'http';
      readonly url: string;
      readonly headers: readonly SecretEntry[];
      readonly bearer_env: string | null;
      readonly oauth_client_id: string | null;
      readonly oauth_client_secret_env: string | null;
      readonly oauth_scopes: readonly string[];
      readonly oauth_client_metadata_url: string | null;
      readonly oauth_redirect_port: number | null;
    }
  | {
      readonly kind: 'stdio';
      readonly command: string;
      readonly args: readonly string[];
      readonly cwd: string | null;
      readonly env: readonly SecretEntry[];
    };

export type ServerTransportInput =
  | {
      readonly kind: 'http';
      readonly url: string;
      readonly headers?: readonly SecretEntryInput[];
      readonly bearer_env?: string | null;
      readonly oauth_client_id?: string | null;
      readonly oauth_client_secret_env?: string | null;
      readonly oauth_scopes?: readonly string[];
    }
  | {
      readonly kind: 'stdio';
      readonly command: string;
      readonly args?: readonly string[];
      readonly cwd?: string | null;
      readonly env?: readonly SecretEntryInput[];
    };

export interface ActivityEntry {
  readonly seq: number;
  readonly timestamp_ms: number;
  readonly transport: 'http' | 'stdio';
  readonly server_id: string;
  readonly server_name: string;
  readonly account_label: string | null;
  readonly client_name: string | null;
  readonly method: string;
  readonly target: string;
  readonly status: 'ok' | 'error' | 'timeout';
  readonly latency_us: number;
  readonly req_bytes: number;
  readonly res_bytes: number;
  readonly est_tokens: number;
  readonly request_preview: string;
  readonly response_preview: string;
  readonly error_message: string | null;
}

export interface GatewayRuntimeInfo {
  readonly listening: boolean;
  readonly host: string;
  readonly port: number;
  readonly bound_port: number;
  readonly endpoint: string;
  readonly mcp_url: string;
  readonly restart_required: boolean;
  readonly listener_error: string | null;
  readonly retrying_port: number | null;
  readonly connecting: boolean;
  readonly started_at_ms: number;
  readonly revision: number;
  readonly catalog_revision: number;
  readonly event_revision: number;
}

export interface BootstrapCounts {
  readonly servers_total: number;
  readonly servers_connected: number;
  readonly servers_error: number;
  readonly servers_needs_auth: number;
  readonly tools_active: number;
  readonly tools_total: number;
  readonly tools_suppressed: number;
  readonly active_tokens: number;
  readonly saved_tokens: number;
  readonly clients_connected: number;
  readonly clients_detected: number;
  readonly activity_count: number;
  readonly activity_errors: number;
}

export interface BootstrapResult {
  readonly version: string;
  readonly config_path: string | null;
  readonly platform: PlatformKind;
  readonly is_in_applications: boolean;
  readonly cli_installed: boolean;
  readonly cli_symlink_path: string | null;
  readonly settings: GatewaySettings;
  readonly gateway: GatewayRuntimeInfo;
  readonly default_profile: string;
  readonly profiles: readonly Profile[];
  readonly active_sessions: readonly ClientSession[];
  readonly counts: BootstrapCounts;
  readonly reload_error: string | null;
  readonly needs_attention_count: number;
  readonly attention_items: readonly AttentionItem[];
  readonly can_undo: boolean;
  readonly undo_label: string | null;
}

export interface DiagnosticsServerMetric {
  readonly id: string;
  readonly name: string;
  readonly status: ServerStatusKind;
  readonly pid: number | null;
  readonly rss_kb: number | null;
  readonly total_calls: number;
  readonly error_calls: number;
  readonly p50_us: number;
  readonly p95_us: number;
  readonly bytes_in: number;
  readonly bytes_out: number;
  readonly restarts: number;
  readonly last_error: string | null;
}

export interface DebugProfileOp {
  readonly op: string;
  readonly category: string;
  readonly count: number;
  readonly errors: number;
  readonly total_us: number;
  readonly avg_us: number;
  readonly p50_us: number;
  readonly p95_us: number;
  readonly max_us: number;
  readonly total_allocs: number;
  readonly avg_allocs: number;
  readonly total_alloc_bytes: number;
  readonly total_buf_copies: number;
}

export interface DebugEventEntry {
  readonly seq: number;
  readonly uptime_us: number;
  readonly category: string;
  readonly op: string;
  readonly target: string;
  readonly status: string;
  readonly dur_us: number;
  readonly allocs: number;
  readonly alloc_bytes: number;
  readonly buf_copies: number;
  readonly detail: string;
}

export interface DiagnosticsResult {
  readonly gateway_rss_kb: number | null;
  readonly physical_footprint_kb: number | null;
  readonly peak_rss_kb: number | null;
  readonly total_server_rss_kb: number;
  readonly uptime_ms: number;
  readonly debug_enabled: boolean;
  readonly debug_log_path: string | null;
  readonly active_sessions: readonly ClientSession[];
  readonly servers: readonly DiagnosticsServerMetric[];
  readonly debug_profile: readonly DebugProfileOp[];
  readonly debug_events: readonly DebugEventEntry[];
}

export interface ClientConfigFileInfo {
  readonly path: string;
  readonly scope: ConfigScope;
  readonly has_linetap: boolean;
  readonly linetap_ids: readonly string[];
  readonly server_count: number;
  readonly server_ids: readonly string[];
  readonly workspace_scoped_server_ids: readonly string[];
  readonly warnings: readonly string[];
}

export interface ImportableServerInfo {
  readonly id: string;
  readonly name: string;
  readonly transport_kind: 'stdio' | 'http';
  readonly target: string;
  readonly already_imported: boolean;
  readonly workspace_bound: boolean;
  readonly source_path: string;
  readonly scope: ConfigScope;
}

export interface ClientBackupInfo {
  readonly backup_path: string;
  readonly file_name: string;
  readonly timestamp: string;
  readonly target_path: string | null;
  readonly size_bytes: number;
}

export interface ClientInfo {
  readonly slug: ClientSlug;
  readonly label: string;
  readonly config_format: 'jsonc' | 'toml';
  readonly supports_http: boolean;
  readonly default_stdio: boolean;
  readonly found: boolean;
  readonly status: ClientStatus;
  readonly primary_path: string;
  readonly primary_scope: ConfigScope;
  readonly assigned_profile: string | null;
  readonly live_sessions: readonly ClientSession[];
  readonly files: readonly ClientConfigFileInfo[];
  readonly importable_servers: readonly ImportableServerInfo[];
  readonly warnings: readonly string[];
  readonly manual_snippet: string;
  readonly backups: readonly ClientBackupInfo[];
}

export interface ListClientsResult {
  readonly clients: readonly ClientInfo[];
}

export interface PreviewClientSyncParams {
  readonly client_slug: ClientSlug;
  readonly mode: SyncMode;
  readonly profile?: string | null;
  readonly workspace_policy?: WorkspacePolicy;
  readonly file_path?: string | null;
  readonly use_stdio?: boolean;
  readonly workspace_dir?: string | null;
  readonly migrate_server_ids?: readonly string[] | null;
}

export interface PreviewClientSyncResult {
  readonly client_slug: ClientSlug;
  readonly target_path: string;
  readonly scope: ConfigScope;
  readonly status: ClientStatus;
  readonly file_existed: boolean;
  readonly changed: boolean;
  readonly diff: string;
  readonly migrated_server_ids: readonly string[];
  readonly skipped_server_ids: readonly string[];
  readonly warnings: readonly string[];
  readonly suggested_profile: string | null;
  readonly contains_secret: boolean;
}

export interface ConnectClientParams extends PreviewClientSyncParams {
  readonly stage_migrated_servers?: boolean;
}

export interface ConnectClientResult {
  readonly client_slug: ClientSlug;
  readonly target_path: string;
  readonly scope: ConfigScope;
  readonly changed: boolean;
  readonly backup_path: string | null;
  readonly created_new_file: boolean;
  readonly migrated_server_ids: readonly string[];
  readonly skipped_server_ids: readonly string[];
  readonly warnings: readonly string[];
  readonly staged_added: readonly string[];
  readonly staged_skipped: readonly string[];
}

export interface DisconnectClientResult {
  readonly client_slug: ClientSlug;
  readonly target_path: string;
  readonly changed: boolean;
  readonly backup_path: string | null;
  readonly warnings: readonly string[];
}

export interface RestoreClientBackupResult {
  readonly client_slug: ClientSlug;
  readonly backup_path: string;
  readonly target_path: string;
  readonly restored_bytes: number;
}

export interface PreviewCodexRecoveryResult {
  readonly target_path: string;
  readonly file_existed: boolean;
  readonly needs_recovery: boolean;
  readonly changed: boolean;
  readonly diff: string;
  readonly restorable_server_ids: readonly string[];
  readonly stale_gateway_server_ids: readonly string[];
  readonly warnings: readonly string[];
}

export interface RecoverCodexServersResult {
  readonly target_path: string;
  readonly changed: boolean;
  readonly backup_path: string | null;
  readonly restored_server_ids: readonly string[];
  readonly removed_gateway_server_ids: readonly string[];
  readonly warnings: readonly string[];
}

export interface ImportClientServersResult {
  readonly added: readonly string[];
  readonly skipped: readonly string[];
  readonly warnings: readonly string[];
  readonly undo_label: string | null;
}

export interface ServerFilters {
  readonly allow_tools: readonly string[];
  readonly deny_tools: readonly string[];
  readonly disabled_tools: readonly string[];
  readonly allow_resources: readonly string[];
  readonly deny_resources: readonly string[];
  readonly allow_prompts: readonly string[];
  readonly deny_prompts: readonly string[];
}

export interface ConnectionAccount {
  readonly id: string;
  readonly name: string;
  readonly account_label: string | null;
  readonly prefix: string;
  readonly custom_prefix: string | null;
  readonly enabled: boolean;
  readonly auto_restart: boolean;
  readonly lazy_start: boolean;
  readonly transport_kind: 'http' | 'stdio';
  readonly transport: ServerTransport;
  readonly status: ServerStatusKind;
  readonly status_label: string;
  readonly status_message: string | null;
  readonly missing_command: boolean;
  readonly auth_kind: AuthKind;
  readonly auth_status: AuthStatusKind;
  readonly auth_status_label: string;
  readonly auth_url: string | null;
  readonly auth_scope: string | null;
  readonly auth_issuer: string | null;
  readonly auth_expires_at_secs: number | null;
  readonly auth_has_refresh_token: boolean;
  readonly auth_permission_denied: boolean;
  readonly auth_last_error: string | null;
  readonly diagnostic_cause: DiagnosticCauseKind;
  readonly diagnostic_label: string | null;
  readonly diagnostic_message: string | null;
  readonly suggested_fix: string | null;
  readonly tool_count: number;
  readonly active_tool_count: number;
  readonly active_tokens: number;
  readonly suppressed_tokens: number;
  readonly stderr_tail: string | null;
  readonly protocol_version: string | null;
  readonly pid: number | null;
  readonly rss_kb: number | null;
  readonly total_calls: number;
  readonly error_calls: number;
  readonly p50_us: number;
  readonly p95_us: number;
  readonly restarts: number;
  readonly filters: ServerFilters;
}

export interface ConnectionGroup {
  readonly group_key: string;
  readonly display_name: string;
  readonly icon_slug: string;
  readonly endpoint_key: string | null;
  readonly transport_kind: 'http' | 'stdio';
  readonly connected_count: number;
  readonly attention_count: number;
  readonly total_tools: number;
  readonly active_tools: number;
  readonly active_tokens: number;
  readonly accounts: readonly ConnectionAccount[];
}

export interface ListConnectionsResult {
  readonly groups: readonly ConnectionGroup[];
}

export interface ProbeUrlResult {
  readonly url: string;
  readonly reachable: boolean;
  readonly http_status: number | null;
  readonly requires_oauth: boolean;
  readonly auth_hint: AuthHint;
  readonly www_authenticate: string | null;
  readonly derived_name: string;
  readonly derived_id: string;
  readonly derived_prefix: string;
  readonly catalog_slug: string | null;
  readonly message: string | null;
}

export interface TestServerConnectionResult {
  readonly ok: boolean;
  readonly status: 'connected' | 'needs_auth' | 'error';
  readonly tool_count: number;
  readonly resource_count: number;
  readonly prompt_count: number;
  readonly latency_us: number;
  readonly protocol_version: string | null;
  readonly diagnostic_cause: DiagnosticCauseKind;
  readonly message: string;
  readonly suggested_fix: string | null;
  readonly www_authenticate: string | null;
}

export interface ServerMutationResult {
  readonly server_id: string;
  readonly undo_label: string;
}

export interface UndoResult {
  readonly undone: boolean;
  readonly label: string | null;
  readonly can_undo: boolean;
  readonly next_undo_label: string | null;
}

export interface ToolAnnotations {
  readonly title: string | null;
  readonly read_only: boolean | null;
  readonly destructive: boolean | null;
  readonly idempotent: boolean | null;
  readonly open_world: boolean | null;
}

export interface ToolItem {
  readonly public_name: string;
  readonly server_id: string;
  readonly server_name: string;
  readonly account_label: string | null;
  readonly upstream_name: string;
  readonly title: string | null;
  readonly description: string;
  readonly enabled: boolean;
  readonly locked_by_config: boolean;
  readonly connection_id: number;
  readonly schema_bytes: number;
  readonly est_tokens: number;
  readonly input_schema_json: string;
  readonly output_schema_json: string | null;
  readonly annotations: ToolAnnotations | null;
  readonly call_count: number;
  readonly last_called_ms: number | null;
  readonly schema_hash: string;
  readonly schema_changed: boolean;
  readonly schema_diff: string | null;
  readonly llm_name_valid: boolean;
  readonly llm_name_warning: string | null;
}

export interface ResourceItem {
  readonly public_uri: string;
  readonly server_id: string;
  readonly server_name: string;
  readonly upstream_uri: string;
  readonly name: string;
}

export interface PromptItem {
  readonly public_name: string;
  readonly server_id: string;
  readonly server_name: string;
  readonly upstream_name: string;
  readonly description: string;
}

export interface ServerContextBreakdown {
  readonly server_id: string;
  readonly server_name: string;
  readonly account_label: string | null;
  readonly active_tokens: number;
  readonly suppressed_tokens: number;
  readonly active_tool_count: number;
  readonly total_tool_count: number;
}

export interface ClientCapWarning {
  readonly client_slug: ClientSlug;
  readonly client_label: string;
  readonly limit: number;
  readonly current_active: number;
  readonly severity: 'healthy' | 'warning' | 'exceeded';
  readonly message: string;
}

export interface ListToolsResult {
  readonly profile: string;
  readonly profile_mode: ProfileMode;
  readonly context: {
    readonly total_active_tokens: number;
    readonly total_saved_tokens: number;
    readonly active_tools: number;
    readonly suppressed_tools: number;
    readonly dynamic_meta_tokens: number;
    readonly per_server: readonly ServerContextBreakdown[];
  };
  readonly client_cap_warnings: readonly ClientCapWarning[];
  readonly tools: readonly ToolItem[];
  readonly resources: readonly ResourceItem[];
  readonly prompts: readonly PromptItem[];
}

export interface SetServerToolsBulkResult {
  readonly server_id: string;
  readonly preset: ToolBulkPreset;
  readonly enabled_count: number;
  readonly disabled_count: number;
  readonly undo_label: string;
}

export interface ApproveToolSchemaResult {
  readonly public_name: string;
  readonly schema_hash: string;
  readonly approved: boolean;
}

export interface InvokeToolPlaygroundResult {
  readonly public_name: string;
  readonly is_error: boolean;
  readonly latency_us: number;
  readonly result_json: string;
  readonly text_preview: string;
}

export interface ListProfilesResult {
  readonly default_profile: string;
  readonly profiles: readonly Profile[];
}

export interface UpsertProfileResult {
  readonly profile: Profile;
  readonly undo_label: string;
}

export interface DeleteProfileResult {
  readonly name: string;
  readonly undo_label: string;
}

export interface ListActivityResult {
  readonly latest_seq: number;
  readonly total_count: number;
  readonly error_count: number;
  readonly entries: readonly ActivityEntry[];
}

export interface ReplayActivityResult {
  readonly original_seq: number;
  readonly new_seq: number | null;
  readonly is_error: boolean;
  readonly latency_us: number;
  readonly result_json: string;
}

export interface UpdateSettingsResult {
  readonly settings: GatewaySettings;
  readonly restart_required: boolean;
}

export interface CatalogConnector {
  readonly slug: string;
  readonly name: string;
  readonly category: CatalogCategory;
  readonly description: string;
  readonly icon_slug: string;
  readonly official: boolean;
  readonly verified_url: string | null;
  readonly transport_kind: 'http' | 'stdio';
  readonly default_url: string | null;
  readonly default_command: string | null;
  readonly default_args: readonly string[];
  readonly auth_hint: AuthHint;
  readonly sign_in_verified: boolean;
  readonly auth_env_hint: string | null;
  readonly setup_hint: string | null;
  readonly credential_label: string | null;
  readonly credential_required: boolean;
  readonly auth_header: string | null;
  readonly endpoints: readonly { readonly label: string; readonly url: string }[];
  readonly needs_folder_picker: boolean;
  readonly file_arg_placeholder: string | null;
  readonly folder_arg_placeholder: string | null;
  readonly folder_env: string | null;
  readonly docs_url: string;
  readonly already_configured: boolean;
}

export interface ListCatalogResult {
  readonly connectors: readonly CatalogConnector[];
}

export interface PickFolderResult {
  readonly cancelled: boolean;
  readonly path: string | null;
}

export interface MoveToApplicationsResult {
  readonly moved: boolean;
  readonly destination: string | null;
  readonly message: string;
}

export interface CheckForUpdatesResult {
  readonly current_version: string;
  readonly latest_version: string | null;
  readonly update_available: boolean;
  readonly release_url: string;
  readonly message: string;
}

export type PushEvent =
  | {
      readonly event: 'state_changed';
      readonly payload: {
        readonly revision: number;
        readonly catalog_revision: number;
        readonly event_revision: number;
        readonly needs_attention_count: number;
        readonly active_tools: number;
        readonly listening: boolean;
      };
    }
  | {
      readonly event: 'activity_appended';
      readonly payload: {
        readonly latest_seq: number;
        readonly entries: readonly ActivityEntry[];
      };
    }
  | {
      readonly event: 'oauth_update';
      readonly payload: {
        readonly server_id: string;
        readonly status: ServerStatusKind;
        readonly auth_status: AuthStatusKind;
        readonly auth_url: string | null;
        readonly message: string | null;
      };
    }
  | {
      readonly event: 'navigate';
      readonly payload: {
        readonly tab: NavTab;
        readonly action: string | null;
      };
    }
  | {
      readonly event: 'appearance_changed';
      readonly payload: {
        readonly theme: ThemeMode;
      };
    };

export interface RpcMethodMap {
  readonly get_bootstrap: {
    readonly params: Record<string, never>;
    readonly result: BootstrapResult;
  };
  readonly get_diagnostics: {
    readonly params: Record<string, never>;
    readonly result: DiagnosticsResult;
  };
  readonly list_clients: {
    readonly params: { readonly workspace_dir?: string | null };
    readonly result: ListClientsResult;
  };
  readonly preview_client_sync: {
    readonly params: PreviewClientSyncParams;
    readonly result: PreviewClientSyncResult;
  };
  readonly connect_client: {
    readonly params: ConnectClientParams;
    readonly result: ConnectClientResult;
  };
  readonly disconnect_client: {
    readonly params: {
      readonly client_slug: ClientSlug;
      readonly file_path?: string | null;
      readonly workspace_dir?: string | null;
    };
    readonly result: DisconnectClientResult;
  };
  readonly restore_client_backup: {
    readonly params: {
      readonly backup_path: string;
      readonly target_path?: string | null;
    };
    readonly result: RestoreClientBackupResult;
  };
  readonly preview_codex_recovery: {
    readonly params: {
      readonly file_path?: string | null;
      readonly workspace_dir?: string | null;
    };
    readonly result: PreviewCodexRecoveryResult;
  };
  readonly recover_codex_servers: {
    readonly params: {
      readonly file_path?: string | null;
      readonly workspace_dir?: string | null;
    };
    readonly result: RecoverCodexServersResult;
  };
  readonly import_client_servers: {
    readonly params: {
      readonly client_slug: ClientSlug;
      readonly server_ids?: readonly string[] | null;
      readonly workspace_dir?: string | null;
      readonly enable?: boolean;
    };
    readonly result: ImportClientServersResult;
  };
  readonly list_connections: {
    readonly params: Record<string, never>;
    readonly result: ListConnectionsResult;
  };
  readonly probe_url: {
    readonly params: { readonly url: string };
    readonly result: ProbeUrlResult;
  };
  readonly test_server_connection: {
    readonly params: {
      readonly transport: ServerTransportInput;
      readonly oauth_client_metadata_url?: string | null;
      readonly oauth_redirect_port?: number | null;
    };
    readonly result: TestServerConnectionResult;
  };
  readonly add_server: {
    readonly params: {
      readonly id?: string | null;
      readonly name: string;
      readonly enabled?: boolean;
      readonly account?: string | null;
      readonly prefix?: string | null;
      readonly auto_restart?: boolean;
      readonly lazy_start?: boolean;
      readonly transport: ServerTransportInput;
      readonly oauth_client_metadata_url?: string | null;
      readonly oauth_redirect_port?: number | null;
      readonly start_oauth?: boolean;
    };
    readonly result: ServerMutationResult;
  };
  readonly add_server_account: {
    readonly params: {
      readonly base_server_id: string;
      readonly account_label: string;
      readonly custom_prefix?: string | null;
      readonly open_browser?: boolean;
    };
    readonly result: ServerMutationResult;
  };
  readonly update_server: {
    readonly params: {
      readonly id: string;
      readonly name?: string;
      readonly enabled?: boolean;
      readonly account?: string | null;
      readonly prefix?: string | null;
      readonly auto_restart?: boolean;
      readonly lazy_start?: boolean;
      readonly transport?: ServerTransportInput;
      readonly filters?: {
        readonly allow_tools?: readonly string[];
        readonly deny_tools?: readonly string[];
        readonly disabled_tools?: readonly string[];
        readonly allow_resources?: readonly string[];
        readonly deny_resources?: readonly string[];
        readonly allow_prompts?: readonly string[];
        readonly deny_prompts?: readonly string[];
      };
      readonly oauth_client_metadata_url?: string | null;
      readonly oauth_redirect_port?: number | null;
    };
    readonly result: ServerMutationResult;
  };
  readonly delete_server: {
    readonly params: { readonly id: string };
    readonly result: ServerMutationResult;
  };
  readonly undo_last_config_change: {
    readonly params: Record<string, never>;
    readonly result: UndoResult;
  };
  readonly toggle_server: {
    readonly params: { readonly id: string; readonly enabled: boolean };
    readonly result: { readonly id: string; readonly enabled: boolean };
  };
  readonly restart_server: {
    readonly params: { readonly id: string };
    readonly result: { readonly id: string; readonly status: ServerStatusKind };
  };
  readonly repair_server_command: {
    readonly params: { readonly id: string; readonly replacement_command: string };
    readonly result: { readonly id: string; readonly command: string };
  };
  readonly start_oauth: {
    readonly params: { readonly server_id: string; readonly open_browser?: boolean };
    readonly result: {
      readonly server_id: string;
      readonly status: ServerStatusKind;
      readonly auth_url: string | null;
    };
  };
  readonly get_oauth_link: {
    readonly params: { readonly server_id: string };
    readonly result: {
      readonly server_id: string;
      readonly auth_url: string | null;
      readonly status: AuthStatusKind;
    };
  };
  readonly sign_out_oauth: {
    readonly params: { readonly server_id: string };
    readonly result: { readonly server_id: string; readonly signed_out: boolean };
  };
  readonly list_tools: {
    readonly params: { readonly profile?: string | null };
    readonly result: ListToolsResult;
  };
  readonly toggle_tool: {
    readonly params: {
      readonly public_name: string;
      readonly server_id: string;
      readonly upstream_name: string;
      readonly connection_id: number;
      readonly enabled: boolean;
      readonly profile?: string | null;
    };
    readonly result: { readonly public_name: string; readonly enabled: boolean };
  };
  readonly set_server_tools_bulk: {
    readonly params: {
      readonly server_id: string;
      readonly preset: ToolBulkPreset;
      readonly profile?: string | null;
    };
    readonly result: SetServerToolsBulkResult;
  };
  readonly approve_tool_schema: {
    readonly params: { readonly public_name: string };
    readonly result: ApproveToolSchemaResult;
  };
  readonly invoke_tool_playground: {
    readonly params: { readonly public_name: string; readonly arguments_json: string };
    readonly result: InvokeToolPlaygroundResult;
  };
  readonly list_profiles: {
    readonly params: Record<string, never>;
    readonly result: ListProfilesResult;
  };
  readonly upsert_profile: {
    readonly params: {
      readonly name: string;
      readonly display_name?: string;
      readonly mode: ProfileMode;
      readonly servers: readonly string[];
      readonly disabled_tools?: readonly string[];
      readonly allow_tools?: readonly string[];
      readonly deny_tools?: readonly string[];
      readonly set_default?: boolean;
    };
    readonly result: UpsertProfileResult;
  };
  readonly delete_profile: {
    readonly params: { readonly name: string };
    readonly result: DeleteProfileResult;
  };
  readonly list_activity: {
    readonly params: {
      readonly after_seq?: number | null;
      readonly filter?: 'all' | 'errors';
      readonly search?: string | null;
      readonly limit?: number | null;
    };
    readonly result: ListActivityResult;
  };
  readonly replay_activity: {
    readonly params: { readonly seq: number };
    readonly result: ReplayActivityResult;
  };
  readonly clear_activity: {
    readonly params: Record<string, never>;
    readonly result: { readonly cleared: boolean };
  };
  readonly update_settings: {
    readonly params: {
      readonly theme?: ThemeMode;
      readonly separator?: string;
      readonly hot_reload?: boolean;
      readonly host?: string;
      readonly port?: number;
      readonly debug?: boolean;
      readonly open_at_login?: boolean;
      readonly hide_dock_when_closed?: boolean;
      readonly default_profile?: string | null;
      readonly auth_token_required?: boolean;
    };
    readonly result: UpdateSettingsResult;
  };
  readonly list_catalog: {
    readonly params: Record<string, never>;
    readonly result: ListCatalogResult;
  };
  readonly pick_folder: {
    readonly params: {
      readonly title?: string | null;
      readonly default_path?: string | null;
      readonly choose_file?: boolean;
    };
    readonly result: PickFolderResult;
  };
  readonly open_external: {
    readonly params: { readonly url: string };
    readonly result: { readonly opened: boolean };
  };
  readonly reveal_in_finder: {
    readonly params: { readonly path?: string | null };
    readonly result: { readonly revealed: boolean; readonly path: string };
  };
  readonly install_cli_symlink: {
    readonly params: { readonly force?: boolean };
    readonly result: { readonly installed: boolean; readonly path: string };
  };
  readonly move_to_applications: {
    readonly params: Record<string, never>;
    readonly result: MoveToApplicationsResult;
  };
  readonly check_for_updates: {
    readonly params: Record<string, never>;
    readonly result: CheckForUpdatesResult;
  };
  readonly reload_config: {
    readonly params: Record<string, never>;
    readonly result: { readonly reloaded: boolean; readonly error: string | null };
  };
}

export type RpcMethod = keyof RpcMethodMap;
