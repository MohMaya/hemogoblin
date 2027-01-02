import { describe, expect, test } from 'bun:test';
import catalog from '../lib/catalog.json';
import client from '../../../docs/oauth-client.json';
import { buildCatalogSetup, catalogAuthSummary, catalogHeaders, searchCatalog, googleServiceEndpoint } from '../lib/catalogSetup';
import { decodeListCatalogResult } from '../lib/decoders';

const { connectors } = decodeListCatalogResult(catalog);

function connector(slug: string) {
  const item = connectors.find((c) => c.slug === slug);
  if (!item) throw new Error(`Missing connector ${slug}`);
  return item;
}

const google = {
  clientId: '123-test.apps.googleusercontent.com',
  secretEnv: 'GOOGLE_DESKTOP_SECRET',
  project: 'demo-test',
};

const remote = connector('context7');
const context7Url = 'https://mcp.context7.com/mcp';

describe('catalog setup', () => {
  test('every advertised choice produces a complete request with the correct sign-in flow', () => {
    for (const c of connectors) {
      const path = '/tmp/Database folder/sample.db';
      const request = buildCatalogSetup(c, path, 'example', '', '', { google });
      if (!request) throw new Error(`Cannot configure ${c.name}`);
      expect(request.start_oauth).toBe(c.auth_hint === 'oauth');
      expect(buildCatalogSetup(c, path, '', '', '', { google }) === null).toBe(c.credential_required);
      if (request.transport.kind === 'http') {
        expect(request.transport.url).toBe(c.default_url ?? '');
        expect(request.transport.headers?.some(({ key }) => key === c.auth_header) ?? false).toBe(c.auth_hint === 'api_key');
        for (const { url } of c.endpoints) {
          expect(buildCatalogSetup(c, path, 'example', '', url, { google })?.transport).toMatchObject({ url });
        }
      } else {
        expect(request.transport.args).not.toContain('<file>');
        expect(request.transport.args).not.toContain('<folder>');
        expect(request.transport.args).not.toContain('example');
      }
    }
  });

  test('an exact name wins over description matches, even for an existing account', () => {
    const github = { ...connector('github'), already_configured: true };
    expect(searchCatalog([connector('deepwiki'), github], ' GitHub ')).toEqual([github, connector('deepwiki')]);
    const matches = searchCatalog(connectors, 'git').map((c) => c.slug);
    expect(matches[0]).toBe('git');
    for (const slug of ['github', 'gitlab', 'gitbook']) expect(matches).toContain(slug);
    expect(searchCatalog(connectors, 'Jira')).toContain(connector('atlassian'));
  });

  test('omits empty optional headers and formats Context7 and Exa credentials', () => {
    expect(buildCatalogSetup(remote, '', ' ', '')?.transport).toEqual({
      kind: 'http',
      url: context7Url,
    });
    expect(buildCatalogSetup(remote, '', 'example', '')?.transport).toMatchObject({
      headers: [{ key: 'Authorization', value: 'Bearer example' }],
    });
    const exa = connector('exa');
    expect(buildCatalogSetup(exa, '', '  example  ', '')?.transport).toMatchObject({
      headers: [{ key: 'x-api-key', value: 'example' }],
    });
  });

  test('defaults to the first region, uses the chosen one, and rejects unknown URLs', () => {
    const regional = connector('intercom');
    expect(buildCatalogSetup(regional, '', '', '')?.transport).toMatchObject({
      url: 'https://mcp.intercom.com/mcp',
    });
    expect(buildCatalogSetup(regional, '', '', '', 'https://mcp.eu.intercom.com/mcp')).toMatchObject({
      start_oauth: true,
      transport: { url: 'https://mcp.eu.intercom.com/mcp' },
    });
    expect(buildCatalogSetup(regional, '', '', '', 'https://unknown.example.com')).toBeNull();
  });

  test('keeps OAuth, bearer and local credentials separate for Resend', () => {
    const resend = connector('resend');
    expect(buildCatalogSetup(resend, '', 'stale', '')).toMatchObject({
      start_oauth: true, transport: { headers: undefined },
    });
    expect(buildCatalogSetup(resend, '', ' ', '', '', { useToken: true })).toBeNull();
    expect(buildCatalogSetup(resend, '', 'key', '', '', { useToken: true })).toMatchObject({
      start_oauth: false, transport: { headers: [{ key: 'Authorization', value: 'Bearer key' }] },
    });
    expect(buildCatalogSetup(connector('resend-local'), '', 'key', '')?.transport).toMatchObject({
      command: 'npx', args: ['-y', 'resend-mcp'], env: [{ key: 'RESEND_API_KEY', value: 'key' }],
    });
  });

  test('distinguishes remote Paper from local Paper Desktop', () => {
    const matches = searchCatalog(connectors, 'paper').map((c) => c.slug);
    expect(matches[0]).toBe('paper');
    expect(matches).toContain('paper-local');
    const paperLocal = connector('paper-local');
    expect(catalogAuthSummary(paperLocal)).toBe('Local');
    expect(buildCatalogSetup(paperLocal, '', '', '')).toMatchObject({
      name: 'Paper (local)',
      start_oauth: false,
      transport: {
        kind: 'stdio',
        command: '~/.paper/bin/paper',
        args: ['mcp'],
        cwd: null,
        env: undefined,
      },
    });
  });

  test('uses the published native identity and its exact callback for metadata clients', () => {
    expect(client.redirect_uris).toEqual(['http://127.0.0.1:43123/callback']);
    expect(client.token_endpoint_auth_method).toBe('none');
    for (const slug of ['vercel', 'tldraw', 'excalidraw-plus']) {
      expect(buildCatalogSetup(connector(slug), '', '', '')).toMatchObject({
        start_oauth: true,
        oauth_client_metadata_url: 'https://cdn.jsdelivr.net/gh/MohMaya/hemogoblin@main/docs/oauth-client.json',
        oauth_redirect_port: 43123,
      });
    }
    expect(buildCatalogSetup(connector('vercel'), '', '', '')?.transport)
      .toEqual({ kind: 'http', url: 'https://mcp.vercel.com' });
    const key = buildCatalogSetup(connector('excalidraw-plus'), '', 'test', '', '', { useToken: true });
    expect(key?.oauth_client_metadata_url).toBeUndefined();
    expect(key?.oauth_redirect_port).toBeUndefined();
    expect(buildCatalogSetup(connector('linear'), '', '', '')?.oauth_client_metadata_url).toBeUndefined();
  });

  test('GCP requires a desktop OAuth client and sends its quota project separately', () => {
    const cloud = connector('gcp');
    expect(buildCatalogSetup(cloud, '', '', 'Work', googleServiceEndpoint(cloud, 'BigQuery'), { google }))
      .toMatchObject({
        name: 'BigQuery', prefix: 'bigquery_work',
        transport: { url: 'https://bigquery.googleapis.com/mcp', oauth_scopes: ['https://www.googleapis.com/auth/bigquery'] },
      });
    expect(buildCatalogSetup(cloud, '', '', '')).toBeNull();
    for (const bad of [{ secretEnv: 'a-secret-value' }, { project: 'bad project' }, { clientId: 'invalid' }]) {
      expect(buildCatalogSetup(cloud, '', '', '', '', { google: { ...google, ...bad } })).toBeNull();
    }
    expect(buildCatalogSetup(cloud, '', 'stale', '', '', { google })).toMatchObject({
      start_oauth: true,
      transport: {
        url: 'https://cloudcli.googleapis.com/mcp',
        headers: [{ key: 'x-goog-user-project', value: google.project }],
        oauth_client_id: google.clientId,
        oauth_client_secret_env: google.secretEnv,
        oauth_scopes: ['https://www.googleapis.com/auth/cloud-platform'],
      },
    });
  });

  test('distinguishes AWS account access, the signed proxy and public knowledge', () => {
    expect(searchCatalog(connectors, 'AWS')[0]?.slug).toBe('aws');
    expect(buildCatalogSetup(connector('aws'), '', '', '')).toMatchObject({
      start_oauth: true,
      transport: { url: 'https://aws-mcp.us-east-1.api.aws/mcp?oauth=initialize' },
    });
    const proxy = connector('aws-local');
    const args = ['mcp-proxy-for-aws-cli@latest', 'https://aws-mcp.us-east-1.api.aws/mcp', '--read-only', '--profile'];
    expect(buildCatalogSetup(proxy, '', '', 'Work')?.transport).toMatchObject({
      command: 'uvx', args: [...args, 'default'],
    });
    expect(buildCatalogSetup(proxy, '', '', 'Personal', '', { awsProfile: 'team-readonly' })?.transport)
      .toMatchObject({ command: 'uvx', args: [...args, 'team-readonly'], env: undefined });
    for (const awsProfile of ['', '  ', '--skip-auth', 'one two', '${AWS_PROFILE}']) {
      expect(buildCatalogSetup(proxy, '', '', '', '', { awsProfile })).toBeNull();
    }
    expect(buildCatalogSetup(connector('aws-knowledge'), '', '', '')?.start_oauth).toBe(false);
  });

  test('keeps anonymous Parallel, API key and sign-in requests separate', () => {
    const parallel = connector('parallel');
    expect(buildCatalogSetup(parallel, '', '', '')).toMatchObject({
      start_oauth: false, transport: { url: 'https://mcp.parallel.ai/mcp', headers: undefined },
    });
    expect(buildCatalogSetup(parallel, '', 'key', '')?.transport).toMatchObject({
      headers: [{ key: 'Authorization', value: 'Bearer key' }],
    });
    expect(buildCatalogSetup(parallel, '', 'stale', '', 'https://mcp.parallel.ai/mcp?login')).toMatchObject({
      start_oauth: true, transport: { url: 'https://mcp.parallel.ai/mcp?login', headers: undefined },
    });
  });

  test('Knock uses the EU endpoint for both sign-in and service tokens', () => {
    const knock = connector('knock');
    const eu = 'https://mcp.eu.knock.app/mcp';
    expect(buildCatalogSetup(knock, '', 'stale', '', eu)).toMatchObject({
      start_oauth: true, transport: { url: eu, headers: undefined },
    });
    expect(buildCatalogSetup(knock, '', 'token', '', eu, { useToken: true })).toMatchObject({
      start_oauth: false, transport: { url: eu, headers: [{ key: 'Authorization', value: 'Bearer token' }] },
    });
    expect(buildCatalogSetup(knock, '', '', '', eu, { useToken: true })).toBeNull();
    expect(buildCatalogSetup(knock, '', '', '')?.transport).toMatchObject({ url: 'https://mcp.knock.app/mcp' });
  });

  test('Workspace grants access only to the service selected in search or setup', () => {
    const workspace = connector('google-workspace');
    const services = [
      ['Gmail', 'gmailmcp', 'gmail.readonly'],
      ['Google Drive', 'drivemcp', 'drive.readonly'],
      ['Google Docs', 'docsmcp', 'documents.readonly'],
      ['Google Sheets', 'sheetsmcp', 'spreadsheets.readonly'],
      ['Google Slides', 'slidesmcp', 'presentations.readonly'],
      ['Google Calendar', 'calendarmcp', 'calendar.calendarlist.readonly', 'calendar.events.readonly'],
      ['Google Chat', 'chatmcp', 'chat.spaces.readonly', 'chat.memberships.readonly', 'chat.messages.readonly'],
      ['Google Tasks', 'tasksmcp', 'tasks.readonly'],
      ['Google People', 'people', 'contacts.readonly', 'userinfo.profile'],
    ];
    expect(workspace.endpoints).toHaveLength(services.length);
    expect(buildCatalogSetup(workspace, '', '', '')).toBeNull();
    for (const [name, host, ...scopes] of services) {
      const url = `https://${host}.googleapis.com/mcp/v1`;
      if (!name) throw new Error('Missing service name');
      expect(searchCatalog(connectors, name)).toContain(workspace);
      expect(googleServiceEndpoint(workspace, name.replace('Google ', ''))).toBe(url);
      const setup = buildCatalogSetup(workspace, '', 'ignored', 'Work', url, { google: { ...google, project: '' } });
      expect(setup).toMatchObject({
        name, start_oauth: true, prefix: name.toLowerCase().replace(' ', '_') + '_work',
        transport: { url, oauth_scopes: scopes.map((scope) => `https://www.googleapis.com/auth/${scope}`) },
      });
      expect(setup?.transport).not.toHaveProperty('headers');
    }
    const drafts = { google: { ...google, createDrafts: true } };
    expect(buildCatalogSetup(workspace, '', '', '', '', drafts)?.transport).toMatchObject({
      oauth_scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.drafts.create'],
    });
    expect(buildCatalogSetup(workspace, '', '', '', googleServiceEndpoint(workspace, 'Drive'), drafts)?.transport)
      .toMatchObject({ oauth_scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
    expect(buildCatalogSetup(workspace, '', '', '', 'https://example.com', drafts)).toBeNull();
  });

  test('requires a GitHub token, adds Bearer, and preserves the account label', () => {
    const github = connector('github');
    expect(buildCatalogSetup(github, '', ' ', ' Work ')).toBeNull();
    expect(buildCatalogSetup(github, '', 'example', ' Work ')).toMatchObject({
      account: 'Work',
      prefix: 'github_work',
      transport: { headers: [{ key: 'Authorization', value: 'Bearer example' }] },
    });
  });

  test('passes the Postgres URI only through the environment', () => {
    const local = connector('postgres');
    expect(buildCatalogSetup(local, '', '', '')).toBeNull();
    expect(buildCatalogSetup(local, '', 'postgresql://example.invalid/db', '')?.transport).toEqual({
      kind: 'stdio',
      command: 'uvx',
      args: ['postgres-mcp', '--access-mode=restricted'],
      cwd: null,
      env: [{ key: 'DATABASE_URI', value: 'postgresql://example.invalid/db' }],
    });
  });

  test('replaces the folder placeholder with one argument', () => {
    const local = connector('filesystem');
    expect(buildCatalogSetup(local, '', '', '')).toBeNull();
    expect(buildCatalogSetup(local, '/Users/Example/My Projects', '', '')?.transport).toEqual({
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '--read-only', '--confine-roots', '/Users/Example/My Projects'],
      cwd: null,
    });
  });

  test('preserves the SQLite file in one argument without setting a working directory', () => {
    const sqlite = connector('sqlite');
    expect(buildCatalogSetup(sqlite, '', '', '')).toBeNull();
    expect(buildCatalogSetup(sqlite, 'data.sqlite', '', '')).toBeNull();
    const file = '/Users/Example/My Data/test.sqlite';
    expect(buildCatalogSetup(sqlite, file, '', '')?.transport).toEqual({
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-sqlite-fm@0.2.1', '--read-only', '--db', file],
      cwd: null,
    });
    expect(buildCatalogSetup({ ...sqlite, default_args: [] }, file, '', '')).toBeNull();
  });

  test('summarizes optional keys, database URIs, and tokens using their credential labels', () => {
    expect(catalogAuthSummary(remote)).toBe('Context7 API key (optional)');
    expect(catalogAuthSummary(connector('postgres'))).toBe('Local · PostgreSQL connection URI');
    expect(catalogAuthSummary(connector('github'))).toBe('GitHub personal access token');
  });

  test('distinguishes completed sign-ins from OAuth discovery', () => {
    expect(catalogAuthSummary(connector('linear'))).toBe('OAuth');
    expect(catalogAuthSummary(connector('notion'))).toBe('OAuth');
    expect(catalogAuthSummary(connector('cloudflare'))).toBe('OAuth · Preview');
  });

  test('defaults to PayPal sandbox and uses the live endpoint when selected', () => {
    const sandbox = 'https://mcp.sandbox.paypal.com/mcp';
    const live = 'https://mcp.paypal.com/mcp';
    const paypal = connector('paypal');
    expect(buildCatalogSetup(paypal, '', '', '')?.transport).toMatchObject({ url: sandbox });
    expect(buildCatalogSetup(paypal, '', '', '', live)?.transport).toMatchObject({ url: live });
  });

  test('persists Memory in the selected folder without changing its arguments', () => {
    const memory = connector('memory');
    expect(buildCatalogSetup(memory, '~/Memory', '', '')).toBeNull();
    expect(buildCatalogSetup(memory, '/Users/Example/My Memory/', '', '')?.transport).toEqual({
      kind: 'stdio',
      command: 'npx',
      args: memory.default_args,
      cwd: null,
      env: [{ key: 'MEMORY_FILE_PATH', value: '/Users/Example/My Memory/memory.jsonl' }],
    });
  });

  test('replacing a catalog token uses the same header format and preserves unrelated values', () => {
    const region = 'https://mcp.datadoghq.eu/v1/mcp';
    const raw = { key: 'Authorization', value: 'replacement' };
    const formatted = { ...raw, value: 'Bearer replacement' };
    const masked = { ...raw, value: '••••••••', masked: true };
    expect(catalogHeaders(connectors, region, [raw])).toEqual([formatted]);
    expect(catalogHeaders(connectors, region, [formatted])).toEqual([formatted]);
    expect(catalogHeaders(connectors, region, [masked])).toEqual([masked]);
    expect(catalogHeaders(connectors, region + '/custom', [raw])).toEqual([raw]);
    expect(catalogHeaders(connectors, context7Url, [{ ...raw, value: 'Basic example' }]))
      .toEqual([{ ...raw, value: 'Basic example' }]);
    const apiKey = { key: 'x-api-key', value: 'replacement' };
    expect(catalogHeaders(connectors, 'https://mcp.exa.ai/mcp', [apiKey])).toEqual([apiKey]);
  });

  test('editing a different header keeps the complete Authorization value supplied by the environment', () => {
    const region = 'https://mcp.datadoghq.eu/v1/mcp';
    const auth = { key: 'Authorization', value: '${DUMMY_TOKEN}', masked: false };
    const previous = [auth, { key: 'X-Team', value: 'dev' }];
    const edited = [auth, { key: 'X-Team', value: 'ops' }];
    expect(catalogHeaders(connectors, region, edited, previous)).toEqual(edited);
    const replacement = { ...auth, value: '${OTHER_AUTH_HEADER}' };
    expect(catalogHeaders(connectors, region, [replacement], previous)).toEqual([replacement]);
    const plain = { ...auth, value: 'replacement' };
    expect(catalogHeaders(connectors, region, [plain], previous)).toEqual([{ ...plain, value: 'Bearer replacement' }]);
    expect(catalogHeaders(connectors, region, [plain], [plain])).toEqual([plain]);
  });

  test('uses the selected Datadog region with a required bearer token', () => {
    const datadog = connector('datadog');
    expect(buildCatalogSetup(datadog, '', '', '', 'https://mcp.datadoghq.eu/v1/mcp')).toBeNull();
    expect(buildCatalogSetup(datadog, '', 'example', '', 'https://mcp.datadoghq.eu/v1/mcp')?.transport).toMatchObject({
      url: 'https://mcp.datadoghq.eu/v1/mcp',
      headers: [{ key: 'Authorization', value: 'Bearer example' }],
    });
  });

  test('requests OAuth only for OAuth connectors and ignores stale input for anonymous HTTP', () => {
    expect(buildCatalogSetup(connector('linear'), '', '', '')?.start_oauth).toBe(true);
    expect(buildCatalogSetup(connector('deepwiki'), '', 'example', '')).toMatchObject({
      start_oauth: false,
      transport: { headers: undefined },
    });
  });
});
