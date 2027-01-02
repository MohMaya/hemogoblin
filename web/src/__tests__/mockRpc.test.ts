import { describe, expect, test } from 'bun:test';
import { buildCatalogSetup } from '../lib/catalogSetup';
import { createMockRawTransport, createRpcClient } from '../lib/rpc';
import type { PushEvent, ServerTransportInput } from '../types/protocol';
import { RpcClientError } from '../types/protocol';

describe('Mock RPC round-trips across all control-plane workflows', () => {
  test('all 10 AI clients, diff preview, connect, disconnect, and backup restore', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { clients } = await rpc.call('list_clients', {});
    expect(clients.length).toBe(10);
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
    expect(slugs).toContain('grok-build');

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

    const recPreview = await rpc.call('preview_codex_recovery', {});
    expect(recPreview.needs_recovery).toBe(false);
    expect(recPreview.restorable_server_ids).toEqual([]);

    const recApplied = await rpc.call('recover_codex_servers', {});
    expect(recApplied.changed).toBe(false);
    expect(recApplied.removed_gateway_server_ids).toEqual([]);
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

  test('a second catalog account gets its own ID and sign-in link', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const transport: ServerTransportInput = { kind: 'http', url: 'https://mcp.notion.com/mcp' };
    const request = { name: 'Notion', transport, start_oauth: true };
    const first = await rpc.call('add_server', { ...request, account: 'Personal' });
    const second = await rpc.call('add_server', { ...request, account: 'Work' });
    expect(second.server_id).toBe('notion_2');
    expect(first.server_id).not.toBe(second.server_id);
    expect((await rpc.call('get_oauth_link', { server_id: second.server_id })).auth_url)
      .toBe('https://auth.example.test/authorize?server=notion_2');
  });

  test('catalog setup preserves folder and masked header settings after reload', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { connectors } = await rpc.call('list_catalog', {});
    const github = connectors.find((connector) => connector.slug === 'github');
    const context7 = connectors.find((connector) => connector.slug === 'context7');
    const exa = connectors.find((connector) => connector.slug === 'exa');
    const filesystem = connectors.find((connector) => connector.slug === 'filesystem');
    expect(github).toMatchObject({ auth_hint: 'api_key', auth_header: 'Authorization', credential_required: true });
    expect(context7).toMatchObject({ auth_hint: 'api_key', auth_header: 'Authorization', credential_required: false });
    expect(exa).toMatchObject({ auth_hint: 'api_key', auth_header: 'x-api-key', credential_required: false });
    expect(filesystem).toMatchObject({ transport_kind: 'stdio', needs_folder_picker: true });
    const slugs = connectors.map((connector) => connector.slug);
    for (const excluded of ['slack', 'figma']) expect(slugs).not.toContain(excluded);
    expect(connectors.find((connector) => connector.slug === 'memory'))
      .toMatchObject({ needs_folder_picker: true, folder_env: 'MEMORY_FILE_PATH' });
    expect(connectors.find((connector) => connector.slug === 'git'))
      .toMatchObject({ needs_folder_picker: true, folder_env: null });
    expect(connectors.find((connector) => connector.slug === 'postgres'))
      .toMatchObject({ auth_env_hint: 'DATABASE_URI' });

    const { path: folder } = await rpc.call('pick_folder', {});
    if (!folder || !github?.default_url || !context7?.default_url || !exa?.default_url ||
        !filesystem?.default_command || !filesystem.folder_arg_placeholder) {
      throw new Error('Missing catalog setup defaults');
    }
    const sample = 'test fixture';
    await rpc.call('add_server', {
      id: 'github_demo',
      name: github.name,
      transport: { kind: 'http', url: github.default_url, headers: [{ key: 'Authorization', value: `Bearer ${sample}` }] },
    });
    await rpc.call('add_server', {
      id: 'context7_anonymous',
      name: context7.name,
      transport: { kind: 'http', url: context7.default_url },
    });
    expect(exa.already_configured).toBe(false);
    const exaTransport: ServerTransportInput = {
      kind: 'http',
      url: exa.default_url,
      headers: [{ key: 'x-api-key', value: sample }],
    };
    expect(await rpc.call('test_server_connection', { transport: exaTransport }))
      .toMatchObject({ status: 'connected', www_authenticate: null });
    await rpc.call('add_server', {
      id: 'research',
      name: 'Research',
      transport: exaTransport,
    });
    await rpc.call('add_server', {
      id: 'filesystem_demo',
      name: filesystem.name,
      transport: {
        kind: 'stdio',
        command: filesystem.default_command,
        args: filesystem.default_args.map((arg) => arg === filesystem.folder_arg_placeholder ? folder : arg),
      },
    });
    expect((await rpc.call('reload_config', {})).reloaded).toBe(true);
    expect((await rpc.call('list_catalog', {})).connectors.find((connector) => connector.slug === 'exa'))
      .toMatchObject({ already_configured: true });

    const { groups } = await rpc.call('list_connections', {});
    const accounts = groups.flatMap((group) => group.accounts);
    expect(accounts.find((account) => account.id === 'github_demo')).toMatchObject({
      auth_kind: 'header_key',
      auth_status: 'configured',
      auth_url: null,
      transport: { headers: [{ key: 'Authorization', value: '••••••••', is_secret: true, masked: true }] },
    });
    expect(accounts.find((account) => account.id === 'context7_anonymous')).toMatchObject({
      auth_kind: 'none', auth_status: 'not_required', auth_url: null,
    });
    expect(accounts.find((account) => account.id === 'research')).toMatchObject({
      auth_kind: 'header_key',
      auth_status: 'configured',
      auth_url: null,
      transport: { headers: [{ key: 'x-api-key', value: '••••••••', is_secret: true, masked: true }] },
    });
    expect(accounts.find((account) => account.id === 'filesystem_demo')).toMatchObject({
      transport: { args: expect.arrayContaining([folder]) },
    });
  });

  test('catalog recognizes alternate regional endpoints and masks database configuration', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { connectors } = await rpc.call('list_catalog', {});
    const datadog = connectors.find((connector) => connector.slug === 'datadog');
    const [primary, alternate] = datadog?.endpoints ?? [];
    if (!primary || !alternate) throw new Error('Missing connector defaults');
    expect(datadog).toMatchObject({
      default_url: primary.url,
      auth_hint: 'api_key',
      auth_header: 'Authorization',
      credential_required: true,
    });
    expect(await rpc.call('probe_url', { url: alternate.url })).toMatchObject({
      catalog_slug: 'datadog', requires_oauth: false,
    });
    const local = connectors.filter((c) => c.transport_kind === 'stdio' && c.auth_hint === 'api_key');
    expect(local.map((c) => c.slug)).toEqual(expect.arrayContaining(['postgres', 'mongodb']));
    for (const connector of local) {
      const request = buildCatalogSetup(connector, '', 'test fixture', '');
      if (!request) throw new Error(`Missing setup for ${connector.name}`);
      const { server_id: id } = await rpc.call('add_server', request);
      const { groups } = await rpc.call('list_connections', {});
      expect(groups.flatMap((group) => group.accounts).find((account) => account.id === id)).toMatchObject({
        transport: { env: [{ key: connector.auth_env_hint, value: '••••••••', is_secret: true, masked: true }] },
      });
    }
  });

  test('Workspace services keep independent credentials, names and sign-in state', async () => {
    const rpc = createRpcClient(createMockRawTransport());
    const { connectors } = await rpc.call('list_catalog', {});
    const workspace = connectors.find(({ slug }) => slug === 'google-workspace');
    if (!workspace) throw new Error('Missing Google Workspace');
    const google = { clientId: '123-test.apps.googleusercontent.com', secretEnv: 'GOOGLE_SECRET', project: '' };
    for (const { url, label } of workspace.endpoints.slice(0, 2)) {
      const request = buildCatalogSetup(workspace, '', '', 'Work', url, { google });
      if (!request) throw new Error('Missing Workspace setup');
      const { server_id: id } = await rpc.call('add_server', request);
      const { groups } = await rpc.call('list_connections', {});
      const group = groups.find((group) => group.accounts.some((account) => account.id === id));
      expect(group?.accounts).toHaveLength(1);
      expect(request.name).toBe(label);
      expect(group?.accounts[0]).toMatchObject({
        auth_kind: 'oauth',
        transport: { url, oauth_client_id: google.clientId, oauth_client_secret_env: google.secretEnv },
      });
    }
  });

  test('settings validation rejects invalid separator', async () => {
    const rpc = createRpcClient(createMockRawTransport());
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
