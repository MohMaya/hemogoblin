import type {
  ActivityEntry,
  ClientCapWarning,
  ClientInfo,
  ConnectionAccount,
  ConnectionGroup,
  NavTab,
  Profile,
  ToolItem,
} from '../types/protocol';

export type ToolFilterChip =
  | 'all'
  | 'enabled'
  | 'disabled'
  | 'read_only'
  | 'destructive'
  | 'schema_changed';

// Explicit navigation creates a new selection, even when reopening the same account.
// Background refreshes retain the current selection and the user's filter.
export interface ConnectionSelection {
  readonly id: string;
}

export interface FilteredConnectionGroups {
  readonly groups: readonly ConnectionGroup[];
  readonly flatAccounts: readonly ConnectionAccount[];
}

export function filterConnectionGroups(
  groups: readonly ConnectionGroup[],
  query: string,
): FilteredConnectionGroups {
  const q = query.trim().toLowerCase();
  if (q.length === 0) {
    const flat: ConnectionAccount[] = [];
    for (const g of groups) {
      for (const a of g.accounts) flat.push(a);
    }
    return { groups, flatAccounts: flat };
  }

  const matchedGroups: ConnectionGroup[] = [];
  const flatAccounts: ConnectionAccount[] = [];
  for (const g of groups) {
    const groupMatch = g.display_name.toLowerCase().includes(q) || g.group_key.toLowerCase().includes(q);
    const matchedAccounts = g.accounts.filter((a) => {
      if (groupMatch) return true;
      const fields = [
        a.name,
        a.id,
        a.account_label ?? '',
        a.prefix,
        a.status_label,
        a.transport.kind === 'http' ? a.transport.url : a.transport.command,
      ];
      return fields.some((f) => f.toLowerCase().includes(q));
    });
    if (matchedAccounts.length > 0) {
      matchedGroups.push({ ...g, accounts: matchedAccounts });
      for (const a of matchedAccounts) flatAccounts.push(a);
    }
  }
  return { groups: matchedGroups, flatAccounts };
}

export function resolveConnectionView(
  groups: readonly ConnectionGroup[],
  query: string,
  selection: ConnectionSelection | null,
  previousSelection: ConnectionSelection | null,
) {
  const matches = filterConnectionGroups(groups, query);
  const selected = matches.flatAccounts.find((account) => account.id === selection?.id);
  if (selection && previousSelection !== selection && !selected && query) {
    const all = filterConnectionGroups(groups, '');
    return {
      search: '',
      filtered: all,
      selectedAccount: all.flatAccounts.find((account) => account.id === selection.id) ?? null,
    };
  }
  const fallback = query.trim() || !selection ? matches.flatAccounts[0] : null;
  return { search: query, filtered: matches, selectedAccount: selected ?? fallback ?? null };
}

export function filterAndSortTools(
  tools: readonly ToolItem[],
  opts: {
    readonly search: string;
    readonly chip: ToolFilterChip;
    readonly serverId: string | null;
  },
): readonly ToolItem[] {
  const q = opts.search.trim().toLowerCase();
  const filtered = tools.filter((tool) => {
    if (opts.serverId !== null && tool.server_id !== opts.serverId) {
      return false;
    }
    switch (opts.chip) {
      case 'enabled':
        if (!tool.enabled) return false;
        break;
      case 'disabled':
        if (tool.enabled) return false;
        break;
      case 'read_only':
        if (tool.annotations?.read_only !== true) return false;
        break;
      case 'destructive':
        if (tool.annotations?.destructive !== true) return false;
        break;
      case 'schema_changed':
        if (!tool.schema_changed) return false;
        break;
      case 'all':
        break;
    }
    if (q.length === 0) return true;
    const haystack = [
      tool.public_name,
      tool.upstream_name,
      tool.title ?? '',
      tool.description,
      tool.server_name,
      tool.account_label ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (b.est_tokens !== a.est_tokens) return b.est_tokens - a.est_tokens;
    return a.public_name.localeCompare(b.public_name);
  });
}

export function evaluatePrimaryCapWarning(
  warnings: readonly ClientCapWarning[],
  activeTools: number,
  profileMode: 'explicit' | 'dynamic',
): ClientCapWarning {
  if (warnings.length > 0) {
    const worst = [...warnings].sort((a, b) => {
      const rank = (s: ClientCapWarning['severity']): number =>
        s === 'exceeded' ? 2 : s === 'warning' ? 1 : 0;
      return rank(b.severity) - rank(a.severity);
    })[0];
    if (worst) return worst;
  }
  const effective = profileMode === 'dynamic' ? 2 : activeTools;
  const severity: ClientCapWarning['severity'] =
    effective > 40 ? 'exceeded' : effective >= 32 ? 'warning' : 'healthy';
  return {
    client_slug: 'cursor',
    client_label: 'Cursor',
    limit: 40,
    current_active: effective,
    severity,
    message:
      profileMode === 'dynamic'
        ? '2 meta-tools exposed · Dynamic discovery active'
        : severity === 'exceeded'
          ? `${effective} / 40 tools · Exceeds Cursor cap`
          : severity === 'warning'
            ? `${effective} / 40 tools · Approaching Cursor cap`
            : `${effective} / 40 tools · Healthy for Cursor`,
  };
}

export function filterActivityEntries(
  entries: readonly ActivityEntry[],
  filter: 'all' | 'errors',
  search: string,
): readonly ActivityEntry[] {
  const q = search.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter === 'errors' && entry.status === 'ok') return false;
    if (q.length === 0) return true;
    const haystack = [
      entry.target,
      entry.method,
      entry.server_name,
      entry.server_id,
      entry.account_label ?? '',
      entry.client_name ?? '',
      entry.request_preview,
      entry.response_preview,
      entry.error_message ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function resolveSelectedActivityEntry(
  filtered: readonly ActivityEntry[],
  selectedSeq: number | null,
): ActivityEntry | null {
  if (filtered.length === 0) return null;
  if (selectedSeq !== null) {
    const exact = filtered.find((entry) => entry.seq === selectedSeq);
    if (exact) return exact;
  }
  return filtered[0] ?? null;
}

export type CommandItemAction =
  | { readonly kind: 'navigate'; readonly tab: NavTab }
  | { readonly kind: 'open_add' }
  | { readonly kind: 'open_diagnostics' }
  | { readonly kind: 'toggle_theme' }
  | { readonly kind: 'copy_mcp_url' }
  | { readonly kind: 'undo' }
  | { readonly kind: 'reload_config' }
  | { readonly kind: 'connect_client'; readonly slug: ClientInfo['slug'] }
  | { readonly kind: 'select_connection'; readonly serverId: string }
  | { readonly kind: 'rename_connection'; readonly serverId: string }
  | { readonly kind: 'restart_connection'; readonly serverId: string }
  | { readonly kind: 'sign_in_connection'; readonly serverId: string }
  | { readonly kind: 'switch_profile'; readonly profileName: string }
  | { readonly kind: 'disable_unused_tools' }
  | { readonly kind: 'select_tool'; readonly publicName: string };

export interface CommandPaletteItem {
  readonly id: string;
  readonly group: 'Actions' | 'Navigation' | 'Clients' | 'Connections' | 'Profiles' | 'Tools';
  readonly label: string;
  readonly detail: string;
  readonly shortcut?: string;
  readonly keywords: readonly string[];
  readonly action: CommandItemAction;
}

export function buildCommandPaletteItems(input: {
  readonly clients: readonly ClientInfo[];
  readonly groups: readonly ConnectionGroup[];
  readonly profiles: readonly Profile[];
  readonly activeProfile: string;
  readonly tools: readonly ToolItem[];
  readonly mcpUrl: string;
  readonly canUndo: boolean;
  readonly undoLabel: string | null;
}): readonly CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];

  items.push(
    {
      id: 'act:add',
      group: 'Actions',
      label: 'Add connection…',
      detail: 'Catalog, import from AI apps, or custom URL / command',
      shortcut: '⌘N',
      keywords: ['new', 'server', 'connector', 'catalog', 'import'],
      action: { kind: 'open_add' },
    },
    {
      id: 'act:copy-url',
      group: 'Actions',
      label: 'Copy MCP gateway URL',
      detail: input.mcpUrl,
      keywords: ['clipboard', 'endpoint', 'http'],
      action: { kind: 'copy_mcp_url' },
    },
    {
      id: 'act:theme',
      group: 'Actions',
      label: 'Cycle theme (System / Dark / Light)',
      detail: 'Match macOS window appearance',
      keywords: ['appearance', 'dark', 'light', 'system'],
      action: { kind: 'toggle_theme' },
    },
    {
      id: 'act:diagnostics',
      group: 'Actions',
      label: 'Open Diagnostics drawer',
      detail: 'Gateway RAM, server memory, p50/p95 latency, debug trace',
      keywords: ['ram', 'memory', 'perf', 'latency', 'debug', 'sessions'],
      action: { kind: 'open_diagnostics' },
    },
    {
      id: 'act:reload',
      group: 'Actions',
      label: 'Reload configuration from disk',
      detail: 'Re-read hemogoblin.toml immediately',
      keywords: ['toml', 'refresh', 'sync'],
      action: { kind: 'reload_config' },
    },
  );

  const unusedEnabledCount = input.tools.filter(
    (t) => t.enabled && !t.locked_by_config && t.call_count === 0,
  ).length;
  if (unusedEnabledCount > 0) {
    items.push({
      id: 'act:prune-unused',
      group: 'Actions',
      label: `Disable ${unusedEnabledCount} unused ${unusedEnabledCount === 1 ? 'tool' : 'tools'}`,
      detail: 'Turn off enabled tools with 0 recorded calls to save context tokens',
      keywords: ['prune', 'tokens', 'context', 'budget', 'clean'],
      action: { kind: 'disable_unused_tools' },
    });
  }

  if (input.canUndo) {
    items.push({
      id: 'act:undo',
      group: 'Actions',
      label: input.undoLabel ? `Undo: ${input.undoLabel}` : 'Undo last configuration change',
      detail: 'Restore previous configuration snapshot',
      shortcut: '⌘Z',
      keywords: ['revert', 'rollback'],
      action: { kind: 'undo' },
    });
  }

  items.push(
    {
      id: 'nav:clients',
      group: 'Navigation',
      label: 'Go to Clients',
      detail: 'Connect and manage AI apps',
      shortcut: '⌘1',
      keywords: ['home', 'apps', 'cursor', 'claude', 'opencode'],
      action: { kind: 'navigate', tab: 'clients' },
    },
    {
      id: 'nav:connections',
      group: 'Navigation',
      label: 'Go to Connections',
      detail: 'Manage MCP servers, accounts, and OAuth',
      shortcut: '⌘2',
      keywords: ['servers', 'accounts', 'oauth'],
      action: { kind: 'navigate', tab: 'connections' },
    },
    {
      id: 'nav:tools',
      group: 'Navigation',
      label: 'Go to Tools',
      detail: 'Context budget, profiles, playground, resources, prompts',
      shortcut: '⌘3',
      keywords: ['context', 'tokens', 'playground', 'resources', 'prompts'],
      action: { kind: 'navigate', tab: 'tools' },
    },
    {
      id: 'nav:activity',
      group: 'Navigation',
      label: 'Go to Activity',
      detail: 'Live JSON-RPC feed and replay',
      shortcut: '⌘4',
      keywords: ['inspector', 'traffic', 'logs', 'errors'],
      action: { kind: 'navigate', tab: 'activity' },
    },
    {
      id: 'nav:settings',
      group: 'Navigation',
      label: 'Open Settings',
      detail: 'Appearance, launch at login, gateway host and port',
      shortcut: '⌘,',
      keywords: ['preferences', 'theme', 'port', 'cli'],
      action: { kind: 'navigate', tab: 'settings' },
    },
  );

  for (const client of input.clients) {
    items.push({
      id: `client:${client.slug}`,
      group: 'Clients',
      label: client.status === 'connected' ? `Manage ${client.label}` : `Connect ${client.label}`,
      detail: client.primary_path,
      keywords: [client.slug, client.label, 'connect', 'migrate'],
      action: { kind: 'connect_client', slug: client.slug },
    });
  }

  for (const group of input.groups) {
    const isMulti = group.accounts.length > 1;
    for (const acct of group.accounts) {
      const display = acct.account_label
        ? `${acct.name} · ${acct.account_label}`
        : isMulti
          ? `${acct.name} · ${acct.id}`
          : acct.name;
      items.push({
        id: `conn:open:${acct.id}`,
        group: 'Connections',
        label: display,
        detail: `${acct.status_label} · ${acct.active_tool_count}/${acct.tool_count} tools`,
        keywords: [acct.id, acct.name, acct.account_label ?? '', acct.prefix],
        action: { kind: 'select_connection', serverId: acct.id },
      });
      items.push({
        id: `conn:rename:${acct.id}`,
        group: 'Connections',
        label: `Rename ${display}`,
        detail: 'Change label, display name, or tool prefix',
        keywords: ['rename', 'label', 'account', 'prefix', acct.id, acct.name, acct.account_label ?? ''],
        action: { kind: 'rename_connection', serverId: acct.id },
      });
      items.push({
        id: `conn:restart:${acct.id}`,
        group: 'Connections',
        label: `Restart ${display}`,
        detail: 'Reconnect upstream MCP server',
        keywords: ['reconnect', 'restart', acct.name, acct.account_label ?? ''],
        action: { kind: 'restart_connection', serverId: acct.id },
      });
      if (acct.auth_kind === 'oauth') {
        items.push({
          id: `conn:signin:${acct.id}`,
          group: 'Connections',
          label: `Sign in to ${display}`,
          detail: acct.auth_status === 'authenticated' ? 'Re-authenticate OAuth session' : 'Complete OAuth sign-in',
          keywords: ['oauth', 'auth', 'login', acct.name, acct.account_label ?? ''],
          action: { kind: 'sign_in_connection', serverId: acct.id },
        });
      }
    }
  }

  for (const prof of input.profiles) {
    items.push({
      id: `prof:${prof.name}`,
      group: 'Profiles',
      label: `Switch profile to ${prof.display_name}`,
      detail:
        prof.name === input.activeProfile
          ? 'Currently viewing'
          : prof.mode === 'dynamic'
            ? 'Dynamic discovery mode'
            : `${prof.active_tools} active tools`,
      keywords: ['profile', prof.name, prof.display_name, prof.mode],
      action: { kind: 'switch_profile', profileName: prof.name },
    });
  }

  for (const tool of input.tools.slice(0, 60)) {
    items.push({
      id: `tool:${tool.public_name}`,
      group: 'Tools',
      label: tool.public_name,
      detail: `${tool.server_name}${tool.account_label ? ` · ${tool.account_label}` : ''} · ${tool.est_tokens} tok`,
      keywords: [tool.upstream_name, tool.server_name, tool.description],
      action: { kind: 'select_tool', publicName: tool.public_name },
    });
  }

  return items;
}

export interface GroupedClients {
  readonly connected: readonly ClientInfo[];
  readonly available: readonly ClientInfo[];
  readonly other: readonly ClientInfo[];
  readonly connectedCount: number;
  readonly mixedCount: number;
  readonly liveCount: number;
  readonly availableCount: number;
}

export function groupClients(clients: readonly ClientInfo[]): GroupedClients {
  const connected: ClientInfo[] = [];
  const available: ClientInfo[] = [];
  const other: ClientInfo[] = [];
  let mixedCount = 0;
  let liveCount = 0;

  for (const c of clients) {
    if (c.status === 'connected' || c.status === 'mixed') {
      connected.push(c);
      if (c.status === 'mixed') mixedCount += 1;
      if (c.live_sessions.length > 0) liveCount += 1;
    } else if (c.status === 'standalone' || c.status === 'empty') {
      available.push(c);
    } else {
      other.push(c);
    }
  }

  connected.sort((a, b) => {
    const aLive = a.live_sessions.length > 0 ? 0 : 1;
    const bLive = b.live_sessions.length > 0 ? 0 : 1;
    if (aLive !== bLive) return aLive - bLive;
    const aMixed = a.status === 'mixed' ? 0 : 1;
    const bMixed = b.status === 'mixed' ? 0 : 1;
    if (aMixed !== bMixed) return aMixed - bMixed;
    return a.label.localeCompare(b.label);
  });

  available.sort((a, b) => {
    const aRank = a.status === 'standalone' ? 0 : 1;
    const bRank = b.status === 'standalone' ? 0 : 1;
    if (aRank !== bRank) return aRank - bRank;
    return a.label.localeCompare(b.label);
  });

  other.sort((a, b) => a.label.localeCompare(b.label));

  return {
    connected,
    available,
    other,
    connectedCount: connected.length,
    mixedCount,
    liveCount,
    availableCount: available.length,
  };
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}
