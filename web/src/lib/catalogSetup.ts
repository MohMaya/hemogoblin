import clientMetadata from '../../../docs/oauth-client.json';
import { emptyGoogleSetup, googleConfig, needsGoogleClient, type GoogleSetup } from './googleSetup';
import { deriveAccountToolPrefix, formatAuthHint } from './format';
import type { CatalogConnector, RpcMethodMap, SecretEntryInput } from '../types/protocol';

export function searchCatalog(connectors: readonly CatalogConnector[], search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return connectors;
  // Enter should open GitHub even when it is configured and DeepWiki mentions GitHub.
  const exact = connectors.find((c) => c.slug === query || c.name.toLowerCase() === query);
  const matches = connectors.filter((c) =>
    [c.slug, c.name, c.description, c.category, ...c.endpoints.map(({ label }) => label)].some((field) => field.toLowerCase().includes(query)),
  );
  return exact ? [exact, ...matches.filter((c) => c !== exact)] : matches;
}

const endpointLabels = new Map([
  ['paypal', 'Environment'],
  ['launchdarkly', 'Tools'],
  ['aws', 'Connection'],
  ['parallel', 'Access'],
  ['google-workspace', 'Service'],
  ['gcp', 'Service'],
]);

export function catalogEndpointLabel(slug: string) {
  return endpointLabels.get(slug) ?? 'Region';
}

export function googleServiceEndpoint(connector: CatalogConnector, search: string) {
  const query = search.trim().toLowerCase();
  if (!needsGoogleClient(connector.slug) || !query) return '';
  return connector.endpoints.find(({ label }) =>
    label.toLowerCase().replace(/^google /, '').startsWith(query.replace(/^google /, '')),
  )?.url ?? '';
}

export function catalogConnectionName(connector: CatalogConnector, url: string) {
  if (!needsGoogleClient(connector.slug)) return connector.name;
  if (connector.slug === 'gcp' && (!url || url === connector.default_url)) return connector.name;
  return connector.endpoints.find((option) => option.url === (url || connector.default_url))?.label ?? connector.name;
}

export function catalogCredentialLabel(connector: CatalogConnector): string {
  return connector.credential_label ?? connector.auth_env_hint ?? 'API key';
}

export function catalogUsesOAuth(connector: CatalogConnector, url: string): boolean {
  return connector.auth_hint === 'oauth' ||
    (connector.slug === 'parallel' && url === connector.endpoints[1]?.url);
}

export function catalogAuthSummary(connector: CatalogConnector): string {
  if (connector.slug === 'parallel') return 'Anonymous · API key · OAuth preview';
  const local = connector.transport_kind === 'stdio';
  if (connector.auth_hint === 'api_key') {
    const label = catalogCredentialLabel(connector);
    const optional = connector.credential_required ? '' : ' (optional)';
    return `${local ? 'Local · ' : ''}${label}${optional}`;
  }
  if (connector.auth_hint === 'oauth' && !connector.sign_in_verified) return 'OAuth · Preview';
  return local ? 'Local' : formatAuthHint(connector.auth_hint);
}

export function catalogForUrl(catalog: readonly CatalogConnector[], url: string) {
  const endpoint = url.trim().replace(/\/+$/, '');
  return catalog.find(
    (connector) => connector.default_url?.replace(/\/+$/, '') === endpoint ||
      connector.endpoints.some((option) => option.url.replace(/\/+$/, '') === endpoint),
  );
}

function catalogHeaderValue(header: string, input: string): string {
  const value = input.trim();
  if (header.toLowerCase() !== 'authorization' || !value || /\s/.test(value)) return value;
  return `Bearer ${value}`;
}

export function catalogHeaders(
  connectors: readonly CatalogConnector[],
  url: string,
  headers: readonly SecretEntryInput[],
  previous: readonly SecretEntryInput[] = [],
): readonly SecretEntryInput[] {
  const key = catalogForUrl(connectors, url)?.auth_header?.toLowerCase();
  if (!key) return headers;
  const original = previous.find((entry) => entry.key.toLowerCase() === key);
  return headers.map((entry) => {
    if (entry.masked || entry.key.toLowerCase() !== key) return entry;
    if (original && !original.masked && original.value === entry.value) return entry;
    // In Settings a variable can supply the entire header, including its scheme.
    if (entry.value.includes('${')) return entry;
    return { ...entry, value: catalogHeaderValue(key, entry.value) };
  });
}

// These services accept a published native client identity. Keep the listener
// and the client ID tied to the same document the provider fetches.
const metadataClients = new Set(['tldraw', 'excalidraw-plus', 'vercel']);
const redirectPort = Number(new URL(clientMetadata.redirect_uris[0] ?? '').port);

export function signInPreviewHint(connector: CatalogConnector) {
  if (needsGoogleClient(connector.slug)) return 'Use a Google OAuth client you control.';
  if (metadataClients.has(connector.slug)) return 'Finish other sign-ins first. This connection needs a dedicated local callback port.';
  return `${connector.name} may decline Hemogoblin’s registration.`;
}

export interface CatalogSetupOptions {
  readonly useToken?: boolean;
  readonly awsProfile?: string;
  readonly google?: GoogleSetup;
}

export function isAwsProfile(value: string) {
  return /^[a-zA-Z0-9_@.][a-zA-Z0-9_@.+=-]*$/.test(value);
}

export function buildCatalogSetup(
  connector: CatalogConnector,
  path: string,
  credentialInput: string,
  accountInput: string,
  selectedUrl = '',
  options: CatalogSetupOptions = {},
): RpcMethodMap['add_server']['params'] | null {
  const useToken = connector.auth_hint === 'oauth' && !!connector.auth_header && options.useToken;
  const startOAuth = catalogUsesOAuth(connector, selectedUrl) && !useToken;
  const credential = !startOAuth && (connector.auth_hint === 'api_key' || useToken) ? credentialInput.trim() : '';
  if ((connector.credential_required || useToken) && !credential) return null;

  const account = accountInput.trim();
  const name = catalogConnectionName(connector, selectedUrl);
  const params = {
    name,
    account: account || null,
    prefix: account ? deriveAccountToolPrefix(name, account, connector.slug) : null,
    start_oauth: startOAuth,
  };

  if (connector.transport_kind === 'http') {
    const endpoints = connector.endpoints ?? [];
    const url = endpoints.length > 0
      ? selectedUrl
        ? endpoints.find((endpoint) => endpoint.url === selectedUrl)?.url
        : endpoints[0]?.url
      : connector.default_url ?? connector.verified_url;
    const header = connector.auth_header;
    if (!url || (credential && !header)) return null;
    if (needsGoogleClient(connector.slug)) {
      const google = googleConfig(connector.slug, url, options.google ?? emptyGoogleSetup);
      if (!google) return null;
      return { ...params, transport: { kind: 'http', url, ...google } };
    }
    return {
      ...params,
      ...(params.start_oauth && metadataClients.has(connector.slug)
        ? { oauth_client_metadata_url: clientMetadata.client_id, oauth_redirect_port: redirectPort }
        : {}),
      transport: {
        kind: 'http',
        url,
        headers: credential && header
          ? [{ key: header, value: catalogHeaderValue(header, credential) }]
          : undefined,
      },
    };
  }

  const command = connector.default_command;
  const envKey = connector.auth_env_hint;
  const placeholder = connector.folder_arg_placeholder;
  const filePlaceholder = connector.file_arg_placeholder;
  const folderEnv = connector.folder_env;
  if (!command || (credential && !envKey)) return null;
  if ((connector.needs_folder_picker || filePlaceholder) && !path.startsWith('/')) return null;

  const env = [];
  if (credential && envKey) env.push({ key: envKey, value: credential });
  let args = connector.default_args;
  if (connector.slug === 'aws-local') {
    const flag = args.indexOf('--profile');
    const profile = (options.awsProfile ?? args[flag + 1] ?? '').trim();
    // The proxy accepts multiple profiles. Pass exactly one literal argument.
    if (flag < 0 || !args[flag + 1] || !isAwsProfile(profile)) return null;
    args = args.map((arg, index) => index === flag + 1 ? profile : arg);
  }
  if (filePlaceholder) {
    if (!args.includes(filePlaceholder)) return null;
    args = args.map((arg) => arg === filePlaceholder ? path : arg);
  } else if (connector.needs_folder_picker) {
    if (folderEnv) {
      env.push({ key: folderEnv, value: `${path.replace(/\/+$/, '')}/memory.jsonl` });
    } else {
      if (!placeholder || !args.includes(placeholder)) return null;
      args = args.map((arg) => arg === placeholder ? path : arg);
    }
  }

  return {
    ...params,
    transport: {
      kind: 'stdio',
      command,
      args,
      cwd: null,
      env: env.length > 0 ? env : undefined,
    },
  };
}
