import { expect, test } from 'bun:test';
import { queueRefresh } from '../lib/refresh';
import { createMockRawTransport, createRpcClient } from '../lib/rpc';

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test('an add during list_tools waits for the next snapshot before opening the new account', async () => {
  const rpc = createRpcClient(createMockRawTransport());
  const started = deferred();
  const pendingTools = deferred();
  let calls = 0;
  let selected = '';
  let ids: string[] = [];
  const refresh = queueRefresh(async () => {
    calls++;
    const { groups } = await rpc.call('list_connections', {});
    if (calls === 1) {
      started.resolve();
      await pendingTools.promise;
    }
    await rpc.call('list_tools', { profile: 'default' });
    ids = groups.flatMap((group) => group.accounts.map((account) => account.id));
    if (!ids.includes(selected)) selected = ids[0] ?? '';
  });

  const stale = refresh();
  await started.promise;
  const added = await rpc.call('add_server', {
    name: 'Notion',
    account: 'Work',
    transport: { kind: 'http', url: 'https://mcp.notion.com/mcp' },
    start_oauth: true,
  });
  const open = refresh().then(() => {
    expect(ids).toContain(added.server_id);
    selected = added.server_id;
  });
  const pushed = refresh();
  await Promise.resolve();
  expect(selected).toBe('');
  pendingTools.resolve();
  await Promise.all([stale, open, pushed]);
  expect(calls).toBe(2);
  expect(selected).toBe(added.server_id);
  const link = await rpc.call('get_oauth_link', { server_id: selected });
  expect(link.auth_url).toBe('https://auth.example.test/authorize?server=notion');
});
