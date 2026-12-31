import { describe, expect, test } from 'bun:test';
import { createMockRawTransport, createRpcClient } from '../lib/rpc';
import {
  buildCommandPaletteItems,
  evaluatePrimaryCapWarning,
  filterActivityEntries,
  filterAndSortTools,
  filterConnectionGroups,
  groupClients,
  resolveConnectionView,
  resolveSelectedActivityEntry,
} from '../lib/selectors';

describe('Selectors: Connections grouping, Tools, Activity fallback, and Command Palette', () => {
  test('Connections grouping keeps Linear Personal and Work under Linear and filters accurately', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { groups } = await rpc.call('list_connections', {});

    const linear = groups.find((g) => g.group_key === 'linear');
    expect(linear).toBeDefined();
    expect(linear?.accounts.map((a) => a.account_label)).toEqual(['Personal', 'Work']);

    const filteredWork = filterConnectionGroups(groups, 'work');
    expect(filteredWork.groups.length).toBe(1);
    expect(filteredWork.flatAccounts.map((a) => a.id)).toEqual(['linear_work']);

    const filteredLinear = filterConnectionGroups(groups, 'linear');
    expect(filteredLinear.flatAccounts.map((a) => a.id)).toEqual([
      'linear_personal',
      'linear_work',
    ]);
  });

  test('reopening the stored account overrides a filter without redirecting sign-in', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { groups } = await rpc.call('list_connections', {});
    const original = { id: 'linear_work' };
    const filtered = resolveConnectionView(groups, 'GitHub', original, original);
    expect(filtered.selectedAccount?.id).toBe('github');
    const reopened = resolveConnectionView(groups, 'GitHub', { id: 'linear_work' }, original);
    expect(reopened.search).toBe('');
    const account = reopened.selectedAccount;
    if (!account) throw new Error('Missing reopened account');
    expect(account.account_label).toBe('Work');
    const { auth_url } = await rpc.call('get_oauth_link', { server_id: account.id });
    expect(auth_url).toContain('state=mock_work');

    expect(resolveConnectionView(groups, 'no matches', original, original).selectedAccount).toBeNull();
    expect(resolveConnectionView(groups, '', { id: 'new_account' }, original).selectedAccount).toBeNull();
    const personal = resolveConnectionView(groups, 'Linear', { id: 'linear_personal' }, original);
    expect(personal.search).toBe('Linear');
    expect(personal.selectedAccount?.account_label).toBe('Personal');
  });

  test('Tools filtering, descending token sort, and client cap warnings', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const toolsRes = await rpc.call('list_tools', { profile: 'default' });

    const allSorted = filterAndSortTools(toolsRes.tools, {
      search: '',
      chip: 'all',
      serverId: null,
    });
    for (let i = 1; i < allSorted.length; i += 1) {
      const prev = allSorted[i - 1]!;
      const cur = allSorted[i]!;
      expect(prev.est_tokens >= cur.est_tokens).toBe(true);
    }

    const destructive = filterAndSortTools(toolsRes.tools, {
      search: '',
      chip: 'destructive',
      serverId: null,
    });
    expect(destructive.length).toBeGreaterThan(0);
    expect(destructive.every((t) => t.annotations?.destructive === true)).toBe(true);

    const schemaChanged = filterAndSortTools(toolsRes.tools, {
      search: '',
      chip: 'schema_changed',
      serverId: null,
    });
    expect(schemaChanged.map((t) => t.public_name)).toContain('context7__query_docs');

    const healthy = evaluatePrimaryCapWarning([], 18, 'explicit');
    expect(healthy.severity).toBe('healthy');
    expect(healthy.message).toContain('18 / 40');

    const warn = evaluatePrimaryCapWarning([], 36, 'explicit');
    expect(warn.severity).toBe('warning');

    const exceeded = evaluatePrimaryCapWarning([], 48, 'explicit');
    expect(exceeded.severity).toBe('exceeded');

    const dynamicOverride = evaluatePrimaryCapWarning([], 120, 'dynamic');
    expect(dynamicOverride.severity).toBe('healthy');
    expect(dynamicOverride.current_active).toBe(2);
  });

  test('Activity filtering and selection fallback never displays a filtered-out entry', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const act = await rpc.call('list_activity', { filter: 'all' });

    const okEntry = act.entries.find((e) => e.status === 'ok');
    expect(okEntry).toBeDefined();

    const errorsOnly = filterActivityEntries(act.entries, 'errors', '');
    expect(errorsOnly.length).toBeGreaterThan(0);
    expect(errorsOnly.every((e) => e.status !== 'ok')).toBe(true);

    // Selecting an OK seq while viewing Errors must fall back to the first matching error entry.
    const resolved = resolveSelectedActivityEntry(errorsOnly, okEntry?.seq ?? null);
    expect(resolved).not.toBeNull();
    expect(resolved?.status).not.toBe('ok');
    expect(resolved?.seq).toBe(errorsOnly[0]?.seq);

    // Searching for nonexistent string yields null selection.
    const none = filterActivityEntries(act.entries, 'all', 'definitely-no-match-xyz');
    expect(resolveSelectedActivityEntry(none, okEntry?.seq ?? null)).toBeNull();
  });

  test('Command palette exposes real executable actions, shortcuts, and undo', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const [boot, clientsRes, connRes, profRes, toolsRes] = await Promise.all([
      rpc.call('get_bootstrap', {}),
      rpc.call('list_clients', {}),
      rpc.call('list_connections', {}),
      rpc.call('list_profiles', {}),
      rpc.call('list_tools', { profile: 'default' }),
    ]);

    const items = buildCommandPaletteItems({
      clients: clientsRes.clients,
      groups: connRes.groups,
      profiles: profRes.profiles,
      activeProfile: 'default',
      tools: toolsRes.tools,
      mcpUrl: boot.gateway.mcp_url,
      canUndo: true,
      undoLabel: 'Removed GitHub',
    });

    expect(items.some((i) => i.action.kind === 'open_add' && i.shortcut === '⌘N')).toBe(true);
    expect(items.some((i) => i.action.kind === 'undo' && i.shortcut === '⌘Z')).toBe(true);
    expect(items.some((i) => i.action.kind === 'connect_client' && i.action.slug === 'cursor')).toBe(
      true,
    );
    expect(items.some((i) => i.action.kind === 'restart_connection')).toBe(true);
    expect(items.some((i) => i.action.kind === 'sign_in_connection')).toBe(true);
    expect(items.some((i) => i.action.kind === 'switch_profile')).toBe(true);
    expect(items.some((i) => i.action.kind === 'disable_unused_tools')).toBe(true);
    expect(items.some((i) => i.action.kind === 'open_diagnostics')).toBe(true);
    expect(items.some((i) => i.action.kind === 'rename_connection')).toBe(true);
  });

  test('groupClients partitions connected, available, and other apps with stable ordering', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { clients } = await rpc.call('list_clients', {});
    const grouped = groupClients(clients);

    expect(grouped.connectedCount).toBe(grouped.connected.length);
    expect(grouped.availableCount).toBe(grouped.available.length);
    expect(grouped.connected.length + grouped.available.length + grouped.other.length).toBe(
      clients.length,
    );
    expect(grouped.connected.every((c) => c.status === 'connected' || c.status === 'mixed')).toBe(
      true,
    );
    expect(grouped.available.every((c) => c.status === 'standalone' || c.status === 'empty')).toBe(
      true,
    );
    expect(grouped.other.every((c) => c.status === 'not_found')).toBe(true);
    expect(grouped.mixedCount).toBe(
      grouped.connected.filter((c) => c.status === 'mixed').length,
    );
    expect(grouped.liveCount).toBe(
      grouped.connected.filter((c) => c.live_sessions.length > 0).length,
    );
    // Live sessions sort ahead of idle connected apps.
    if (grouped.liveCount > 0) {
      expect(grouped.connected[0]!.live_sessions.length).toBeGreaterThan(0);
    }
  });
});
