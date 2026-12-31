import type {
  AuthHint,
  AuthKind,
  CatalogCategory,
  ClientStatus,
  ImportableServerInfo,
  ServerStatusKind,
} from '../types/protocol';

export function pluralize(count: number, singular: string, plural?: string): string {
  const form = count === 1 ? singular : (plural ?? `${singular}s`);
  return `${count.toLocaleString('en-US')} ${form}`;
}

export function formatLatencyUs(latencyUs: number): string {
  if (!Number.isFinite(latencyUs) || latencyUs < 0) return '0 µs';
  if (latencyUs < 1000) {
    return `${Math.round(latencyUs)} µs`;
  }
  if (latencyUs < 1_000_000) {
    const ms = latencyUs / 1000;
    return ms < 100 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
  }
  return `${(latencyUs / 1_000_000).toFixed(2)} s`;
}

export function formatTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0 tok';
  if (tokens < 1000) return `${Math.round(tokens)} tok`;
  if (tokens < 100_000) return `${(tokens / 1000).toFixed(1)}k tok`;
  return `${Math.round(tokens / 1000)}k tok`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatKb(kb: number | null): string {
  if (kb === null || !Number.isFinite(kb) || kb < 0) return '—';
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

export function formatRelativeTime(timestampMs: number, nowMs: number = Date.now()): string {
  const diff = Math.max(0, nowMs - timestampMs);
  if (diff < 2000) return 'just now';
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

export function formatAuthHint(hint: AuthHint): string {
  switch (hint) {
    case 'oauth':
      return 'OAuth';
    case 'api_key':
      return 'API key';
    case 'none':
      return 'No auth';
  }
}

export function formatAuthKind(kind: AuthKind): string {
  switch (kind) {
    case 'oauth':
      return 'OAuth';
    case 'header_key':
    case 'bearer_env':
      return 'API key';
    case 'none':
      return 'No auth';
  }
}

export function formatClientStatus(status: ClientStatus): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'mixed':
      return 'Needs cleanup';
    case 'standalone':
      return 'Ready to migrate';
    case 'empty':
      return 'Ready to connect';
    case 'not_found':
      return 'Not installed';
  }
}

export function shortenHomePath(path: string, homeDir?: string): string {
  if (homeDir) {
    const trimmed = homeDir.replace(/\/+$/, '');
    if (trimmed.length > 0 && path.startsWith(`${trimmed}/`)) {
      return `~/${path.slice(trimmed.length + 1)}`;
    }
  }
  return path
    .replace(/^\/Users\/[^/]+\//, '~/')
    .replace(/^\/home\/[^/]+\//, '~/')
    .replace(/^[A-Za-z]:\\Users\\[^\\]+\\/, '~/');
}

export function formatStandaloneSummary(servers: readonly ImportableServerInfo[]): string {
  if (servers.length === 0) return '';
  const label = (s: ImportableServerInfo): string => (s.id.trim().length > 0 ? s.id.trim() : s.name);
  if (servers.length === 1) {
    return `1 standalone server (${label(servers[0]!)})`;
  }
  if (servers.length === 2) {
    return `2 standalone servers (${label(servers[0]!)}, ${label(servers[1]!)})`;
  }
  return `${servers.length} standalone servers (${label(servers[0]!)}, ${label(servers[1]!)}, +${servers.length - 2} more)`;
}

export function formatServerStatus(status: ServerStatusKind, enabled: boolean = true): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'starting':
      return 'Starting';
    case 'authorizing':
      return 'Signing in…';
    case 'needs_auth':
      return 'Sign in required';
    case 'error':
      return 'Needs attention';
    case 'stopped':
      return enabled ? 'Stopped' : 'Paused';
  }
}

export type CatalogFilterGroup = 'all' | 'work' | 'developer' | 'data' | 'local';

export const CATALOG_FILTER_GROUPS: readonly {
  readonly id: CatalogFilterGroup;
  readonly label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'work', label: 'Work & Docs' },
  { id: 'developer', label: 'Developer' },
  { id: 'data', label: 'Data & Cloud' },
  { id: 'local', label: 'Local & Web' },
];

export function catalogCategoryToGroup(
  category: CatalogCategory,
): Exclude<CatalogFilterGroup, 'all'> {
  switch (category) {
    case 'issue-tracking':
    case 'docs':
    case 'communication':
    case 'design':
      return 'work';
    case 'developer':
    case 'observability':
    case 'payments':
      return 'developer';
    case 'database':
    case 'cloud':
      return 'data';
    case 'local':
    case 'browser':
    case 'search':
      return 'local';
  }
}

export function formatCategoryLabel(category: CatalogCategory): string {
  switch (category) {
    case 'issue-tracking':
      return 'Issue tracking';
    case 'developer':
      return 'Developer';
    case 'docs':
      return 'Docs';
    case 'communication':
      return 'Communication';
    case 'design':
      return 'Design';
    case 'observability':
      return 'Observability';
    case 'payments':
      return 'Payments';
    case 'database':
      return 'Database';
    case 'cloud':
      return 'Cloud';
    case 'local':
      return 'Local';
    case 'browser':
      return 'Browser';
    case 'search':
      return 'Search';
  }
}

export function slugifyIdentifier(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : 'server';
}

export function titleCaseWord(word: string): string {
  if (word.length === 0) return '';
  const known: Record<string, string> = {
    github: 'GitHub',
    gitlab: 'GitLab',
    linear: 'Linear',
    notion: 'Notion',
    figma: 'Figma',
    slack: 'Slack',
    sentry: 'Sentry',
    stripe: 'Stripe',
    supabase: 'Supabase',
    cloudflare: 'Cloudflare',
    context7: 'Context7',
    sqlite: 'SQLite',
    postgres: 'Postgres',
    postgresql: 'PostgreSQL',
    playwright: 'Playwright',
    datadog: 'Datadog',
    atlassian: 'Atlassian',
    jira: 'Jira',
    filesystem: 'Filesystem',
    mcp: 'MCP',
  };
  const lower = word.toLowerCase();
  const mapped = known[lower];
  if (mapped !== undefined) return mapped;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function joinShellArguments(args: readonly string[]): string {
  return args.map((arg) =>
    /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`,
  ).join(' ');
}

export function splitShellArguments(raw: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let hasToken = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charAt(i);
    if (escaped) {
      current += ch;
      escaped = false;
      hasToken = true;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      hasToken = true;
      continue;
    }
    if (quote !== null) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        out.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }
    current += ch;
    hasToken = true;
  }
  if (hasToken) {
    out.push(current);
  }
  return out;
}

export interface ParsedServerInput {
  readonly transportKind: 'http' | 'stdio';
  readonly url: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly derivedName: string;
  readonly derivedId: string;
  readonly derivedPrefix: string;
}

export function smartParseServerInput(rawInput: string): ParsedServerInput {
  const trimmed = rawInput.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    let derivedName = 'Remote server';
    let derivedId = 'remote_server';
    try {
      const parsed = new URL(trimmed);
      const hostParts = parsed.hostname
        .toLowerCase()
        .split('.')
        .filter((part) => part !== 'www' && part !== 'mcp' && part !== 'api' && part !== 'app');
      const primary = hostParts[0] ?? parsed.hostname;
      derivedName = titleCaseWord(primary);
      derivedId = slugifyIdentifier(primary);
    } catch {
      derivedName = 'Remote server';
      derivedId = 'remote_server';
    }
    return {
      transportKind: 'http',
      url: trimmed,
      command: '',
      args: [],
      derivedName,
      derivedId,
      derivedPrefix: derivedId,
    };
  }

  const tokens = splitShellArguments(trimmed);
  const command = tokens[0] ?? '';
  const args = tokens.slice(1);

  let candidate = '';
  const runners = new Set(['npx', 'uvx', 'bunx', 'pnpx', 'node', 'python', 'python3', 'deno', 'bun', 'docker']);
  const cmdBase = command.split('/').pop() ?? command;
  if (runners.has(cmdBase.toLowerCase())) {
    for (const arg of args) {
      if (arg.startsWith('-')) continue;
      if (arg === 'run' || arg === 'exec') continue;
      const cleanedPkg = arg
        .replace(/^@[^/]+\//, '')
        .replace(/^server-/, '')
        .replace(/^mcp-server-/, '')
        .replace(/^mcp-/, '')
        .replace(/@[\w.-]+$/, '')
        .replace(/\.(js|ts|py|mjs|cjs)$/, '');
      if (cleanedPkg.length > 0 && !cleanedPkg.startsWith('/') && !cleanedPkg.startsWith('.')) {
        candidate = cleanedPkg;
        break;
      }
    }
  }
  if (candidate.length === 0 && cmdBase.length > 0) {
    candidate = cmdBase.replace(/^mcp-server-/, '').replace(/^mcp-/, '');
  }

  const derivedId = slugifyIdentifier(candidate || 'local_server');
  const derivedName = candidate
    ? candidate
        .split(/[-_]+/)
        .filter((part) => part.length > 0)
        .map(titleCaseWord)
        .join(' ')
    : 'Local server';

  return {
    transportKind: 'stdio',
    url: '',
    command,
    args,
    derivedName,
    derivedId,
    derivedPrefix: derivedId,
  };
}

export function prettyJson(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return '';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return raw;
  }
}

export type JsonTokenKind = 'key' | 'string' | 'number' | 'bool' | 'null' | 'punct' | 'plain';

export interface JsonToken {
  readonly kind: JsonTokenKind;
  readonly text: string;
}

const JSON_TOKEN_REGEX =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\],:])/g;

export function tokenizeJson(text: string): readonly JsonToken[] {
  const tokens: JsonToken[] = [];
  let lastIndex = 0;
  JSON_TOKEN_REGEX.lastIndex = 0;
  let match = JSON_TOKEN_REGEX.exec(text);
  while (match !== null) {
    const start = match.index;
    if (start > lastIndex) {
      tokens.push({ kind: 'plain', text: text.slice(lastIndex, start) });
    }
    const matchedText = match[0];
    if (matchedText.startsWith('"')) {
      if (matchedText.endsWith(':')) {
        const colonIdx = matchedText.lastIndexOf(':');
        tokens.push({ kind: 'key', text: matchedText.slice(0, colonIdx) });
        tokens.push({ kind: 'punct', text: matchedText.slice(colonIdx) });
      } else {
        tokens.push({ kind: 'string', text: matchedText });
      }
    } else if (matchedText === 'true' || matchedText === 'false') {
      tokens.push({ kind: 'bool', text: matchedText });
    } else if (matchedText === 'null') {
      tokens.push({ kind: 'null', text: matchedText });
    } else if (/^[{}\[\],:]$/.test(matchedText)) {
      tokens.push({ kind: 'punct', text: matchedText });
    } else {
      tokens.push({ kind: 'number', text: matchedText });
    }
    lastIndex = start + matchedText.length;
    match = JSON_TOKEN_REGEX.exec(text);
  }
  if (lastIndex < text.length) {
    tokens.push({ kind: 'plain', text: text.slice(lastIndex) });
  }
  return tokens;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below handles WKWebView custom URL schemes without secure-context clipboard API.
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function validateGatewayHost(host: string): string | null {
  const trimmed = host.trim();
  if (trimmed.length === 0) return 'Enter a host such as 127.0.0.1 or localhost.';
  if (/\s/.test(trimmed)) return 'Host cannot contain spaces.';
  if (trimmed === 'localhost' || trimmed === '::1' || trimmed === '::') return null;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
  if (ipv4) {
    const octets = [ipv4[1], ipv4[2], ipv4[3], ipv4[4]];
    if (octets.every((o) => o !== undefined && Number(o) >= 0 && Number(o) <= 255)) {
      return null;
    }
    return 'IPv4 octets must be between 0 and 255.';
  }
  if (/^[0-9a-fA-F:]+$/.test(trimmed) && trimmed.includes(':')) {
    return null;
  }
  return 'Use localhost, an IPv4 address (e.g. 127.0.0.1), or an IPv6 address.';
}

export function validateGatewayPort(portText: string): { readonly port: number | null; readonly error: string | null } {
  const trimmed = portText.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { port: null, error: 'Port must be a number between 1 and 65535.' };
  }
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 65535) {
    return { port: null, error: 'Port must be between 1 and 65535.' };
  }
  return { port: num, error: null };
}

export function validateToolSeparator(sep: string): string | null {
  if (sep.length === 0) return 'Separator cannot be empty.';
  if (sep.length > 8) return 'Keep separator to 8 characters or fewer.';
  if (!/^[a-zA-Z0-9_-]+$/.test(sep)) {
    return 'Use letters, numbers, underscores, or hyphens (e.g. __ or --) for LLM compatibility.';
  }
  return null;
}

function slugifySegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function deriveAccountToolPrefix(
  baseName: string,
  accountLabel: string | null,
  fallbackId: string,
): string {
  const labelSlug = accountLabel ? slugifySegment(accountLabel) : '';
  if (labelSlug.length === 0) {
    return fallbackId;
  }
  const baseSlug = slugifySegment(baseName) || slugifySegment(fallbackId) || 'server';
  if (labelSlug === baseSlug || labelSlug.startsWith(`${baseSlug}_`)) {
    return labelSlug;
  }
  return `${baseSlug}_${labelSlug}`;
}

export function displayConnectionTitle(
  name: string,
  accountLabel: string | null,
  fallbackSubtitle?: string | null,
): string {
  if (accountLabel && accountLabel.trim().length > 0) {
    return `${name} · ${accountLabel.trim()}`;
  }
  if (fallbackSubtitle && fallbackSubtitle.trim().length > 0) {
    return `${name} · ${fallbackSubtitle.trim()}`;
  }
  return name;
}

export function stripToolPrefix(target: string, separator: string = '__'): string {
  if (separator.length === 0) return target;
  const idx = target.indexOf(separator);
  if (idx <= 0 || idx + separator.length >= target.length) {
    return target;
  }
  return target.slice(idx + separator.length);
}
