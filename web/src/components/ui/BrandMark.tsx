import {
  Activity,
  Bot,
  Cloud,
  Code2,
  CreditCard,
  Database,
  FileCode2,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  Layers,
  MessageSquare,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { ClientSlug } from '../../types/protocol';

export function BrandMark(props: { readonly size?: number; readonly className?: string }) {
  const size = props.size ?? 20;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={props.className}
    >
      <path
        d="M23.8 20.6L18.0 16.5L15.5 8.2L12.6 16.4L14.8 23.5L19.0 28.8"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
        strokeLinecap="butt"
      />
      <path
        d="M40.2 20.6L46.0 16.5L48.5 8.2L51.4 16.4L49.2 23.5L45.0 28.8"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
        strokeLinecap="butt"
      />
      <path
        d="M32.0 6.8L47.07 32.30C48.65 34.97 49.5 38.01 49.5 41.2C49.5 50.865 41.665 58.7 32.0 58.7C22.335 58.7 14.5 50.865 14.5 41.2C14.5 38.01 15.35 34.97 16.93 32.30Z"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />
      <path
        d="M32.0 16.4L42.74 35.0C43.82 36.87 44.4 39.0 44.4 41.2C44.4 48.05 38.85 53.6 32.0 53.6C25.15 53.6 19.6 48.05 19.6 41.2C19.6 39.0 20.18 36.87 21.26 35.0Z"
        fill="var(--brand-drop)"
        fillOpacity="0.22"
      />
      <path
        d="M40.1 38.2C41.5 43.2 38.5 48.4 32.4 49.4C36.6 47.4 39.2 43.1 40.1 38.2Z"
        fill="var(--brand-drop)"
      />
    </svg>
  );
}

export function IntegrationIcon(props: {
  readonly slug: string;
  readonly transportKind?: 'http' | 'stdio';
  readonly size?: number;
}) {
  const size = props.size ?? 15;
  const s = props.slug.toLowerCase();
  const cls = 'shrink-0 text-ink-secondary';

  if (s.includes('linear')) return <Layers size={size} className={cls} aria-hidden="true" />;
  if (s.includes('github') || s.includes('gitlab')) return <GitBranch size={size} className={cls} aria-hidden="true" />;
  if (s.includes('notion') || s.includes('context7') || s.includes('drive'))
    return <FileText size={size} className={cls} aria-hidden="true" />;
  if (s.includes('slack')) return <MessageSquare size={size} className={cls} aria-hidden="true" />;
  if (s.includes('figma')) return <Sparkles size={size} className={cls} aria-hidden="true" />;
  if (s.includes('sentry') || s.includes('datadog'))
    return <ShieldAlert size={size} className={cls} aria-hidden="true" />;
  if (s.includes('stripe')) return <CreditCard size={size} className={cls} aria-hidden="true" />;
  if (s.includes('supabase') || s.includes('postgres') || s.includes('sqlite'))
    return <Database size={size} className={cls} aria-hidden="true" />;
  if (s.includes('cloudflare')) return <Cloud size={size} className={cls} aria-hidden="true" />;
  if (s.includes('filesystem') || s === 'fs')
    return <FolderOpen size={size} className={cls} aria-hidden="true" />;
  if (s.includes('playwright') || s.includes('fetch'))
    return <Globe size={size} className={cls} aria-hidden="true" />;
  if (s.includes('memory')) return <HardDrive size={size} className={cls} aria-hidden="true" />;
  if (s.includes('brave') || s.includes('search'))
    return <Search size={size} className={cls} aria-hidden="true" />;
  if (s.includes('atlassian') || s.includes('jira'))
    return <Activity size={size} className={cls} aria-hidden="true" />;
  if (props.transportKind === 'stdio') return <Terminal size={size} className={cls} aria-hidden="true" />;
  if (props.transportKind === 'http') return <Globe size={size} className={cls} aria-hidden="true" />;
  return <Server size={size} className={cls} aria-hidden="true" />;
}

export function ClientIcon(props: { readonly slug: ClientSlug; readonly size?: number }) {
  const size = props.size ?? 15;
  const cls = 'shrink-0 text-ink-secondary';
  switch (props.slug) {
    case 'opencode':
    case 'claude-code':
    case 'codex':
      return <Terminal size={size} className={cls} aria-hidden="true" />;
    case 'claude-desktop':
      return <Bot size={size} className={cls} aria-hidden="true" />;
    case 'cursor':
    case 'windsurf':
      return <Code2 size={size} className={cls} aria-hidden="true" />;
    case 'vscode':
    case 'zed':
      return <FileCode2 size={size} className={cls} aria-hidden="true" />;
    case 'antigravity':
      return <Wrench size={size} className={cls} aria-hidden="true" />;
  }
}
