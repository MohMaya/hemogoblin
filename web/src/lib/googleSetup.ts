export interface GoogleSetup {
  readonly clientId: string;
  readonly secretEnv: string;
  readonly project: string;
}

export const emptyGoogleSetup: GoogleSetup = {
  clientId: '',
  secretEnv: 'HEMOGOBLIN_GOOGLE_CLIENT_SECRET',
  project: '',
};

export function needsGoogleClient(slug: string) {
  return slug === 'gcp';
}

export function googleConfig(slug: string, setup: GoogleSetup) {
  const clientId = setup.clientId.trim();
  const secretEnv = setup.secretEnv.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return null;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(secretEnv)) return null;
  const project = setup.project.trim();
  if (slug !== 'gcp' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) return null;
  return {
    oauth_client_id: clientId,
    oauth_client_secret_env: secretEnv,
    oauth_scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    headers: [{ key: 'x-goog-user-project', value: project }],
  };
}
