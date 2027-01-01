export interface GoogleSetup {
  readonly clientId: string;
  readonly secretEnv: string;
  readonly project: string;
  readonly createDrafts?: boolean;
}

export const emptyGoogleSetup: GoogleSetup = {
  clientId: '',
  secretEnv: 'HEMOGOBLIN_GOOGLE_CLIENT_SECRET',
  project: '',
};

export function needsGoogleClient(slug: string) {
  return slug === 'gcp' || slug === 'google-workspace';
}

export const gmailEndpoint = 'https://gmailmcp.googleapis.com/mcp/v1';

// One grant per service. Never request the full set of scopes advertised by Google.
const workspaceScopes = new Map([
  [gmailEndpoint, ['gmail.readonly']],
  ['https://drivemcp.googleapis.com/mcp/v1', ['drive.readonly']],
  ['https://docsmcp.googleapis.com/mcp/v1', ['documents.readonly']],
  ['https://sheetsmcp.googleapis.com/mcp/v1', ['spreadsheets.readonly']],
  ['https://slidesmcp.googleapis.com/mcp/v1', ['presentations.readonly']],
  ['https://calendarmcp.googleapis.com/mcp/v1', ['calendar.calendarlist.readonly', 'calendar.events.readonly']],
  ['https://chatmcp.googleapis.com/mcp/v1', ['chat.spaces.readonly', 'chat.memberships.readonly', 'chat.messages.readonly']],
  ['https://tasksmcp.googleapis.com/mcp/v1', ['tasks.readonly']],
  ['https://people.googleapis.com/mcp/v1', ['contacts.readonly', 'userinfo.profile']],
]);

const cloudScopes = new Map([
  ['https://cloudcli.googleapis.com/mcp', 'cloud-platform'],
  ['https://bigquery.googleapis.com/mcp', 'bigquery'],
  ['https://monitoring.googleapis.com/mcp', 'monitoring'],
  ['https://run.googleapis.com/mcp', 'run'],
  ['https://storage.googleapis.com/storage/mcp', 'devstorage.read_write'],
  ['https://firestore.googleapis.com/mcp', 'cloud-platform'],
]);

export function googleConfig(slug: string, url: string, setup: GoogleSetup) {
  const clientId = setup.clientId.trim();
  const secretEnv = setup.secretEnv.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return null;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(secretEnv)) return null;
  const client = { oauth_client_id: clientId, oauth_client_secret_env: secretEnv };
  if (slug === 'google-workspace') {
    const scopes = workspaceScopes.get(url);
    if (!scopes) return null;
    const access = url === gmailEndpoint && setup.createDrafts ? [...scopes, 'gmail.drafts.create'] : scopes;
    return { ...client, oauth_scopes: access.map((scope) => `https://www.googleapis.com/auth/${scope}`) };
  }
  const project = setup.project.trim();
  const scope = cloudScopes.get(url);
  if (slug !== 'gcp' || !scope || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) return null;
  return {
    ...client,
    oauth_scopes: [`https://www.googleapis.com/auth/${scope}`],
    headers: [{ key: 'x-goog-user-project', value: project }],
  };
}
