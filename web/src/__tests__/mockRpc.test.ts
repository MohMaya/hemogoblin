import { describe, expect, test } from 'bun:test';
import { createMockRawTransport, createRpcClient } from '../lib/rpc';
import type { PushEvent } from '../types/protocol';
import { RpcClientError } from '../types/protocol';

describe('Mock RPC round-trips across all control-plane workflows', () => {
  test('all 9 AI clients, diff preview, connect, disconnect, and backup restore', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { clients } = await rpc.call('list_clients', {});
    expect(clients.length).toBe(9);
    const slugs = clients.map((c) => c.slug);
    expect(slugs).toContain('opencode');
    expect(slugs).toContain('claude-desktop');
    expect(slugs).toContain('claude-code');
    expect(slugs).toContain('cursor');
    expect(slugs).toContain('vscode');
    expect(slugs).toContain('codex');
    expect(slugs).toContain('windsurf');
    expect(slugs).toContain('zed');
    expect(slugs).toContain('antigravity');

    const preview = await rpc.call('preview_client_sync', {
      client_slug: 'vscode',
      mode: 'connect_and_migrate',
      workspace_policy: 'skip_repo_local',
    });
    expect(preview.changed).toBe(true);
    expect(preview.skipped_server_ids).toContain('repo_docs');
    expect(preview.migrated_server_ids).toContain('stripe');
    expect(preview.diff).toContain('+');

    const connected = await rpc.call('connect_client', {
      client_slug: 'codex',
      mode: 'connect_only',
      profile: 'coding',
    });
    expect(connected.changed).toBe(true);
    expect(connected.backup_path).not.toBeNull();

    if (connected.backup_path) {
      const restored = await rpc.call('restore_client_backup', {
        backup_path: connected.backup_path,
      });
      expect(restored.restored_bytes).toBeGreaterThan(0);
    }

    const disc = await rpc.call('disconnect_client', { client_slug: 'codex' });
    expect(disc.changed).toBe(true);
  });

  test('server add, delete, undo, missing-command repair, and OAuth round-trip', async () => {
    const rpc = createRpcClient(createMockRawTransport());

    const probe = await rpc.call('probe_url', { url: 'https://mcp.notion.com/mcp' });
    expect(probe.requires_oauth).toBe(true);
    expect(probe.derived_name).toBe('Notion');

    const dryRun = await rpc.call('test_server_connection', {
      transport: { kind: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] },
    });
    expect(dryRun.ok).toBe(true);
    expect(dryRun.tool_count).toBeGreaterThan(0);

    const added = await rpc.call('add_server', {
      name: 'Notion',
      transport: { kind: 'http', url: 'https://mcp.notion.com/mcp' },
      start_oauth: true,
    });
    expect(added.server_id).toBe('notion');

    const deleted = await rpc.call('delete_server', { id: 'notion' });
    expect(deleted.server_id).toBe('notion');

    const undone = await rpc.call('undo_last_config_change', {});
    expect(undone.undone).toBe(true);

    const repaired = await rpc.call('repair_server_command', {
      id: 'sqlite_local',
      replacement_command: '/opt/homebrew/bin/uvx',
    });
    expect(repaired.command).toBe('/opt/homebrew/bin/uvx');

    const oauth = await rpc.call('start_oauth', { server_id: 'linear_work', open_browser: true });
    expect(oauth.status).toBe('connected');
    const link = await rpc.call('get_oauth_link', { server_id: 'linear_work' });
    expect(link.auth_url).toContain('https://');
    const signedOut = await rpc.call('sign_out_oauth', { server_id: 'linear_work' });
    expect(signedOut.signed_out).toBe(true);
  });

  test('tools bulk presets, rug-pull approval, playground push event, and dynamic profiles', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const received: PushEvent[] = [];
    const unsub = rpc.subscribe((ev) => received.push(ev));

    const bulk = await rpc.call('set_server_tools_bulk', {
      server_id: 'github',
      preset: 'read_only',
    });
    expect(bulk.enabled_count).toBe(1);

    const approved = await rpc.call('approve_tool_schema', {
      public_name: 'context7__query_docs',
    });
    expect(approved.approved).toBe(true);

    const play = await rpc.call('invoke_tool_playground', {
      public_name: 'fs__read_file',
      arguments_json: '{"path":"/Users/demo/Projects/README.md"}',
    });
    expect(play.is_error).toBe(false);
    expect(received.some((e) => e.event === 'activity_appended')).toBe(true);

    const created = await rpc.call('upsert_profile', {
      name: 'research',
      display_name: 'Research',
      mode: 'dynamic',
      servers: ['context7'],
    });
    expect(created.profile.mode).toBe('dynamic');

    const dynTools = await rpc.call('list_tools', { profile: 'research' });
    expect(dynTools.profile_mode).toBe('dynamic');

    await rpc.call('delete_profile', { name: 'research' });
    unsub();
  });

  test('settings validation rejects invalid separator and catalog returns 20 connectors', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { connectors } = await rpc.call('list_catalog', {});
    expect(connectors.length).toBe(20);
    expect(connectors.find((c) => c.slug === 'filesystem')?.needs_folder_picker).toBe(true);
    expect(connectors.find((c) => c.slug === 'sqlite')?.needs_folder_picker).toBe(true);

    let failed: unknown = null;
    try {
      await rpc.call('update_settings', { separator: 'bad sep' });
    } catch (err) {
      failed = err;
    }
    expect(failed).toBeInstanceOf(RpcClientError);

    const updated = await rpc.call('update_settings', { theme: 'light', debug: true });
    expect(updated.settings.theme).toBe('light');
    expect(updated.settings.debug).toBe(true);

    const diag = await rpc.call('get_diagnostics', {});
    expect(diag.debug_enabled).toBe(true);
    expect(diag.gateway_rss_kb).toBeGreaterThan(0);

    const cleared = await rpc.call('clear_activity', {});
    expect(cleared.cleared).toBe(true);
    const afterClear = await rpc.call('list_activity', { filter: 'all' });
    expect(afterClear.entries.length).toBe(0);
  });
});
