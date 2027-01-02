import { Menu } from '@base-ui/react/menu';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  Layers,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClientIcon } from '../components/ui/BrandMark';
import { Button } from '../components/ui/Button';
import { JsonView } from '../components/ui/JsonView';
import { KbdShortcut } from '../components/ui/Kbd';
import { CollapsiblePanel } from '../components/ui/MotionPrimitives';
import { AppTooltip } from '../components/ui/Tooltip';
import {
  formatStandaloneSummary,
  pluralize,
  shortenHomePath,
} from '../lib/format';
import {
  hasBlockingOverlay,
  isInteractiveEventTarget,
  stepLinearIndex,
} from '../lib/keyboardNav';
import { SPRING_PILL } from '../lib/motion';
import { groupClients, isEditableEventTarget } from '../lib/selectors';
import { useAppStore } from '../lib/store';
import type { AttentionItem, ClientInfo, ClientSlug } from '../types/protocol';

function attentionActionLabel(item: AttentionItem): string {
  switch (item.action) {
    case 'sign_in':
      return 'Sign in';
    case 'fix_path':
      return 'Fix path';
    case 'review_schema':
      return 'Review change';
    case 'restart':
      return 'Restart';
    case 'reload_config':
      return 'Reload config';
  }
}

function AttentionIcon(props: { readonly kind: AttentionItem['kind'] }) {
  switch (props.kind) {
    case 'auth_expired':
      return <KeyRound size={14} className="shrink-0 text-warn" aria-hidden="true" />;
    case 'schema_changed':
      return <ShieldAlert size={14} className="shrink-0 text-warn" aria-hidden="true" />;
    case 'missing_command':
      return <Wrench size={14} className="shrink-0 text-err" aria-hidden="true" />;
    default:
      return <AlertTriangle size={14} className="shrink-0 text-err" aria-hidden="true" />;
  }
}

function ClientIconTile(props: { readonly slug: ClientSlug; readonly compact?: boolean }) {
  const box = props.compact ? 'h-7 w-7 rounded-[7px]' : 'h-8 w-8 rounded-[8px]';
  const iconSize = props.compact ? 14 : 16;
  return (
    <div
      className={`flex shrink-0 items-center justify-center border border-line-subtle bg-elevated ${box}`}
    >
      <ClientIcon slug={props.slug} size={iconSize} />
    </div>
  );
}

export function ClientsView() {
  const {
    rpc,
    bootstrap,
    clients,
    profiles,
    setActiveTab,
    openConnectClientModal,
    openConnection,
    openTool,
    anyOverlayOpen,
    refreshAll,
    showToast,
    reportError,
    copyWithToast,
  } = useAppStore();

  const [manualOpen, setManualOpen] = useState(false);
  const [otherOpenOverride, setOtherOpenOverride] = useState<boolean | null>(null);
  const [manualSlug, setManualSlug] = useState<ClientSlug>('cursor');
  const [activeClientSlug, setActiveClientSlug] = useState<ClientSlug | null>(null);
  const [busyAttentionId, setBusyAttentionId] = useState<string | null>(null);
  const [busyClientSlug, setBusyClientSlug] = useState<ClientSlug | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const rowRefs = useRef<Map<ClientSlug, HTMLDivElement>>(new Map());
  const profileTriggerRefs = useRef<Map<ClientSlug, HTMLElement>>(new Map());

  const homeDir = useMemo(() => {
    const link = bootstrap?.cli_symlink_path ?? '';
    const suffix = '/.local/bin/linetap';
    return link.endsWith(suffix) ? link.slice(0, -suffix.length) : undefined;
  }, [bootstrap?.cli_symlink_path]);

  const attentionItems = bootstrap?.attention_items ?? [];
  const grouped = useMemo(() => groupClients(clients), [clients]);
  const otherOpen =
    otherOpenOverride ?? (grouped.connected.length + grouped.available.length === 0);

  const navigableClients = useMemo(
    () => [
      ...grouped.connected,
      ...grouped.available,
      ...(otherOpen ? grouped.other : []),
    ],
    [grouped.connected, grouped.available, grouped.other, otherOpen],
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (hasBlockingOverlay(anyOverlayOpen)) return;
      if (isEditableEventTarget(ev.target)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      if (ev.key === 'ArrowDown' || ev.key === 'j' || ev.key === 'J') {
        if (navigableClients.length === 0) return;
        ev.preventDefault();
        const curIdx = activeClientSlug
          ? navigableClients.findIndex((c) => c.slug === activeClientSlug)
          : -1;
        const next = navigableClients[stepLinearIndex(curIdx, 1, navigableClients.length)];
        if (next) {
          setActiveClientSlug(next.slug);
          rowRefs.current.get(next.slug)?.scrollIntoView({ block: 'nearest' });
        }
        return;
      }
      if (ev.key === 'ArrowUp' || ev.key === 'k' || ev.key === 'K') {
        if (navigableClients.length === 0) return;
        ev.preventDefault();
        const curIdx = activeClientSlug
          ? navigableClients.findIndex((c) => c.slug === activeClientSlug)
          : -1;
        const prev = navigableClients[stepLinearIndex(curIdx, -1, navigableClients.length)];
        if (prev) {
          setActiveClientSlug(prev.slug);
          rowRefs.current.get(prev.slug)?.scrollIntoView({ block: 'nearest' });
        }
        return;
      }
      if (
        ev.key === 'Enter' &&
        activeClientSlug !== null &&
        !isInteractiveEventTarget(ev.target)
      ) {
        ev.preventDefault();
        openConnectClientModal(activeClientSlug);
        return;
      }
      if (ev.key === 'ArrowRight' && activeClientSlug !== null) {
        ev.preventDefault();
        const profileBtn = profileTriggerRefs.current.get(activeClientSlug);
        if (profileBtn) {
          profileBtn.focus();
          return;
        }
        const firstBtn = rowRefs.current.get(activeClientSlug)?.querySelector('button');
        if (firstBtn instanceof HTMLButtonElement) {
          firstBtn.focus();
        }
        return;
      }
      if (ev.key === 'Escape' && activeClientSlug !== null) {
        setActiveClientSlug(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyOverlayOpen, navigableClients, activeClientSlug, openConnectClientModal]);

  const headerSummary = useMemo(() => {
    const parts: string[] = [];
    if (grouped.connectedCount > 0) {
      parts.push(`${grouped.connectedCount} connected`);
      if (grouped.liveCount > 0) {
        parts.push(`${grouped.liveCount} active`);
      }
      if (grouped.availableCount > 0) {
        parts.push(`${grouped.availableCount} available`);
      }
      return parts.join(' · ');
    }
    if (grouped.availableCount > 0) {
      return `No apps connected yet · ${grouped.availableCount} available`;
    }
    return `${clients.length} supported apps`;
  }, [grouped, clients.length]);

  const activeManualClient =
    clients.find((c) => c.slug === manualSlug) ?? clients[0] ?? null;

  const handleRescan = async () => {
    if (rescanning) return;
    setRescanning(true);
    try {
      await refreshAll();
    } catch (err) {
      reportError(err, 'Could not rescan installed apps.');
    } finally {
      setRescanning(false);
    }
  };

  const handleAttentionAction = async (item: AttentionItem) => {
    setBusyAttentionId(item.id);
    try {
      switch (item.action) {
        case 'sign_in':
          if (item.server_id) {
            await rpc.call('start_oauth', { server_id: item.server_id, open_browser: true });
            await refreshAll();
            showToast('Opened browser sign-in flow', { tone: 'ok' });
          }
          break;
        case 'fix_path':
          if (item.server_id) {
            openConnection(item.server_id, 'accounts');
          }
          break;
        case 'review_schema':
          if (item.tool_name) {
            openTool(item.tool_name);
          }
          break;
        case 'restart':
          if (item.server_id) {
            await rpc.call('restart_server', { id: item.server_id });
            await refreshAll();
            showToast('Connection restarted', { tone: 'ok' });
          }
          break;
        case 'reload_config': {
          const res = await rpc.call('reload_config', {});
          await refreshAll();
          showToast(res.error ?? 'Configuration reloaded', { tone: res.error ? 'error' : 'ok' });
          break;
        }
      }
    } catch (err) {
      reportError(err, 'Action could not be completed.');
    } finally {
      setBusyAttentionId(null);
    }
  };

  const handleProfileChange = async (client: ClientInfo, nextProfile: string) => {
    setBusyClientSlug(client.slug);
    try {
      await rpc.call('connect_client', {
        client_slug: client.slug,
        mode: 'connect_only',
        profile: nextProfile,
        file_path: client.primary_path,
      });
      await refreshAll();
      const matched = profiles.find((p) => p.name === nextProfile);
      showToast(`Assigned ${matched?.display_name ?? nextProfile} to ${client.label}`, {
        tone: 'ok',
      });
    } catch (err) {
      reportError(err, `Could not update profile for ${client.label}.`);
    } finally {
      setBusyClientSlug(null);
    }
  };

  const resolveProfileLabel = (client: ClientInfo): string => {
    const key = client.assigned_profile ?? bootstrap?.default_profile ?? 'default';
    return profiles.find((p) => p.name === key)?.display_name ?? key;
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      {/* Top titlebar header */}
      <header
        data-linetap-drag="true"
        className="linetap-drag-region flex h-[52px] shrink-0 items-center justify-between border-b border-line-subtle px-6"
      >
        <div className="linetap-no-drag flex items-baseline gap-2.5">
          <h1 className="type-section text-ink">Clients</h1>
          <span className="type-meta text-ink-muted tabular-nums">{headerSummary}</span>
        </div>
        <div className="linetap-no-drag flex items-center gap-1.5">
          {bootstrap?.gateway.mcp_url && (
            <AppTooltip label={bootstrap.gateway.mcp_url} side="bottom">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void copyWithToast(bootstrap.gateway.mcp_url, 'MCP URL')}
              >
                <Copy size={13} aria-hidden="true" />
                <span>Copy MCP URL</span>
              </Button>
            </AppTooltip>
          )}
          <AppTooltip label="Rescan installed apps" side="bottom">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Rescan installed apps"
              disabled={rescanning}
              onClick={() => void handleRescan()}
              className="w-[30px] px-0"
            >
              <RefreshCw
                size={13}
                className={rescanning ? 'animate-spin' : ''}
                aria-hidden="true"
              />
            </Button>
          </AppTooltip>
        </div>
      </header>

      <div className="linetap-dot-canvas flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[880px] space-y-6">
          {/* Conditional Needs attention bar — rendered ONLY when issues exist */}
          {attentionItems.length > 0 && (
            <section
              aria-label="Needs attention"
              className="overflow-hidden rounded-[10px] border border-line bg-surface"
            >
              <div className="flex items-center justify-between border-b border-line-subtle px-4 py-2.5">
                <h2 className="type-meta font-medium text-ink">
                  Needs attention{' '}
                  <span className="ml-1 font-normal text-ink-muted tabular-nums">
                    {attentionItems.length}
                  </span>
                </h2>
              </div>
              <div className="divide-y divide-line-subtle">
                {attentionItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-0.5">
                        <AttentionIcon kind={item.kind} />
                      </div>
                      <div className="min-w-0">
                        <div className="type-label font-medium text-ink">{item.title}</div>
                        <div className="mt-0.5 type-meta text-ink-muted">{item.detail}</div>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={busyAttentionId === item.id}
                      onClick={() => void handleAttentionAction(item)}
                      className="shrink-0"
                    >
                      {busyAttentionId === item.id ? (
                        <RefreshCw size={12} className="animate-spin" aria-hidden="true" />
                      ) : null}
                      <span>{attentionActionLabel(item)}</span>
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 1: Connected */}
          {grouped.connected.length > 0 && (
            <section aria-label="Connected apps">
              <div className="mb-2 flex items-baseline gap-2">
                <h2 className="type-meta font-medium text-ink-secondary">Connected</h2>
                <span className="type-meta text-ink-muted tabular-nums">
                  {grouped.connected.length}
                </span>
              </div>

              <div className="divide-y divide-line-subtle overflow-hidden rounded-[10px] border border-line bg-surface">
                {grouped.connected.map((client) => {
                  const isLive = client.live_sessions.length > 0;
                  const liveCalls = client.live_sessions.reduce(
                    (sum, s) => sum + s.call_count,
                    0,
                  );
                  const activeProfileKey =
                    client.assigned_profile ?? bootstrap?.default_profile ?? 'default';
                  const shortPath = shortenHomePath(client.primary_path, homeDir);
                  const standaloneSummary =
                    client.status === 'mixed'
                      ? formatStandaloneSummary(client.importable_servers)
                      : '';
                  const isActive = activeClientSlug === client.slug;
                  const isMixed = client.status === 'mixed';

                  return (
                    <div
                      key={client.slug}
                      ref={(el) => {
                        if (el) rowRefs.current.set(client.slug, el);
                        else rowRefs.current.delete(client.slug);
                      }}
                      data-active={isActive ? 'true' : undefined}
                      onClick={() => setActiveClientSlug(client.slug)}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                        isActive
                          ? 'bg-active/60 ring-1 ring-inset ring-accent/35'
                          : 'hover:bg-hover/60'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <ClientIconTile slug={client.slug} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate type-body font-medium text-ink">
                              {client.label}
                            </span>
                            {isLive ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ok-bg px-2 py-0.5 type-caption font-medium text-ok tabular-nums">
                                <span
                                  aria-hidden="true"
                                  className="h-[5px] w-[5px] rounded-full bg-ok-dot"
                                />
                                Live · {pluralize(liveCalls, 'call')}
                              </span>
                            ) : client.status === 'mixed' ? (
                              <span className="inline-flex shrink-0 items-center gap-1.5 type-meta text-warn">
                                <span
                                  aria-hidden="true"
                                  className="h-[6px] w-[6px] rounded-full bg-warn-dot"
                                />
                                Needs cleanup
                              </span>
                            ) : (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="h-[6px] w-[6px] shrink-0 rounded-full bg-ok-dot"
                                />
                                <span className="sr-only">Connected</span>
                              </>
                            )}
                          </div>

                          <AppTooltip label={client.primary_path} side="bottom">
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 type-meta text-ink-muted">
                              {standaloneSummary ? (
                                <>
                                  <span className="truncate text-ink-secondary">
                                    {standaloneSummary}
                                  </span>
                                  <span aria-hidden="true" className="shrink-0">
                                    ·
                                  </span>
                                </>
                              ) : null}
                              <span className="truncate font-mono type-caption">{shortPath}</span>
                              {client.primary_scope === 'workspace' && (
                                <span className="shrink-0 type-caption text-warn">
                                  · Workspace config
                                </span>
                              )}
                            </div>
                          </AppTooltip>

                          {client.warnings.length > 0 && (
                            <div className="mt-1 type-caption text-warn">
                              {client.warnings[0]}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Menu.Root>
                          <Menu.Trigger
                            ref={(el: HTMLElement | null) => {
                              if (el) profileTriggerRefs.current.set(client.slug, el);
                              else profileTriggerRefs.current.delete(client.slug);
                            }}
                            aria-label={`Profile for ${client.label}`}
                            disabled={busyClientSlug === client.slug}
                            className="inline-flex h-[30px] min-w-[120px] items-center justify-between gap-1.5 rounded-[7px] border border-line-subtle bg-elevated/80 px-2.5 type-meta text-ink-secondary transition-colors hover:border-line hover:bg-hover hover:text-ink disabled:opacity-50"
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <Layers size={12} className="shrink-0 text-ink-muted" aria-hidden="true" />
                              <span className="truncate">{resolveProfileLabel(client)}</span>
                            </span>
                            <ChevronDown size={12} className="shrink-0 text-ink-muted" aria-hidden="true" />
                          </Menu.Trigger>
                          <Menu.Portal>
                            <Menu.Positioner sideOffset={6} align="end" className="z-50">
                              <Menu.Popup
                                className="linetap-menu min-w-[200px] rounded-[8px] border border-line bg-elevated p-1 type-meta text-ink"
                                style={{ boxShadow: 'var(--shadow-popover)' }}
                              >
                                {profiles.map((prof) => {
                                  const selected = prof.name === activeProfileKey;
                                  return (
                                    <Menu.Item
                                      key={prof.name}
                                      onClick={() => void handleProfileChange(client, prof.name)}
                                      className="flex cursor-pointer items-center justify-between gap-3 rounded-[5px] px-2.5 py-1.5 text-ink-secondary outline-none hover:bg-hover hover:text-ink data-[highlighted]:bg-hover data-[highlighted]:text-ink"
                                    >
                                      <div className="min-w-0">
                                        <div className="truncate font-medium text-ink">
                                          {prof.display_name}
                                        </div>
                                        <div className="type-caption text-ink-muted tabular-nums">
                                          {prof.mode === 'dynamic'
                                            ? 'Dynamic'
                                            : pluralize(prof.active_tools, 'tool')}
                                        </div>
                                      </div>
                                      {selected ? (
                                        <Check size={13} className="shrink-0 text-ink" aria-hidden="true" />
                                      ) : null}
                                    </Menu.Item>
                                  );
                                })}
                                <div className="my-1 border-t border-line-subtle" />
                                <Menu.Item
                                  onClick={() => setActiveTab('tools')}
                                  className="flex cursor-pointer items-center rounded-[5px] px-2.5 py-1.5 type-meta text-ink-muted outline-none hover:bg-hover hover:text-ink data-[highlighted]:bg-hover data-[highlighted]:text-ink"
                                >
                                  Manage profiles…
                                </Menu.Item>
                              </Menu.Popup>
                            </Menu.Positioner>
                          </Menu.Portal>
                        </Menu.Root>

                        <Button
                          variant={isMixed ? 'primary' : 'secondary'}
                          size="sm"
                          className="min-w-[82px]"
                          onClick={() => openConnectClientModal(client.slug)}
                        >
                          <span>{isMixed ? 'Migrate' : 'Manage'}</span>
                          {isActive && (
                            <KbdShortcut
                              shortcut="↵"
                              variant={isMixed ? 'ghost' : 'compact'}
                              className={isMixed ? 'text-btn-primary-ink' : undefined}
                            />
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 2: Available on this Mac */}
          {grouped.available.length > 0 && (
            <section aria-label="Available on this Mac">
              <div className="mb-2 flex items-baseline gap-2">
                <h2 className="type-meta font-medium text-ink-secondary">
                  Available on this Mac
                </h2>
                <span className="type-meta text-ink-muted tabular-nums">
                  {grouped.available.length}
                </span>
              </div>

              <div className="divide-y divide-line-subtle overflow-hidden rounded-[10px] border border-line bg-surface">
                {grouped.available.map((client) => {
                  const shortPath = shortenHomePath(client.primary_path, homeDir);
                  const standaloneSummary =
                    client.status === 'standalone'
                      ? formatStandaloneSummary(client.importable_servers)
                      : '';
                  const isActive = activeClientSlug === client.slug;
                  const isStandalone = client.status === 'standalone';
                  return (
                    <div
                      key={client.slug}
                      ref={(el) => {
                        if (el) rowRefs.current.set(client.slug, el);
                        else rowRefs.current.delete(client.slug);
                      }}
                      data-active={isActive ? 'true' : undefined}
                      onClick={() => setActiveClientSlug(client.slug)}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                        isActive
                          ? 'bg-active/60 ring-1 ring-inset ring-accent/35'
                          : 'hover:bg-hover/60'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <ClientIconTile slug={client.slug} />
                        <div className="min-w-0">
                          <div className="truncate type-body font-medium text-ink">
                            {client.label}
                          </div>
                          <AppTooltip label={client.primary_path} side="bottom">
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 type-meta text-ink-muted">
                              <span className="shrink-0 text-ink-secondary">
                                {standaloneSummary || 'Installed'}
                              </span>
                              <span aria-hidden="true" className="shrink-0">
                                ·
                              </span>
                              <span className="truncate font-mono type-caption">{shortPath}</span>
                            </div>
                          </AppTooltip>
                          {client.warnings.length > 0 && (
                            <div className="mt-1 type-caption text-warn">
                              {client.warnings[0]}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <Button
                          variant={isStandalone ? 'primary' : 'secondary'}
                          size="sm"
                          className={isStandalone ? undefined : 'min-w-[82px]'}
                          onClick={() => openConnectClientModal(client.slug)}
                        >
                          <span>{isStandalone ? 'Connect & migrate' : 'Connect'}</span>
                          {isActive && (
                            <KbdShortcut
                              shortcut="↵"
                              variant={isStandalone ? 'ghost' : 'compact'}
                              className={isStandalone ? 'text-btn-primary-ink' : undefined}
                            />
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 3: Other supported apps (collapsed by default when others exist) */}
          {grouped.other.length > 0 && (
            <section
              aria-label="Other supported apps"
              className="overflow-hidden rounded-[10px] border border-line-subtle bg-surface"
            >
              <button
                type="button"
                onClick={() => setOtherOpenOverride(!otherOpen)}
                aria-expanded={otherOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-hover/50"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ChevronRight
                    size={14}
                    className={`shrink-0 text-ink-muted transition-transform duration-150 ${otherOpen ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="shrink-0 type-meta font-medium text-ink">
                    Other supported apps
                  </span>
                  <span className="shrink-0 type-meta text-ink-muted tabular-nums">
                    {grouped.other.length}
                  </span>
                  {!otherOpen && (
                    <span className="truncate type-meta text-ink-muted">
                      {grouped.other.map((c) => c.label).join(', ')}
                    </span>
                  )}
                </div>
              </button>

              <CollapsiblePanel open={otherOpen}>
                <div className="grid grid-cols-1 gap-2 border-t border-line-subtle p-3 sm:grid-cols-2">
                  {grouped.other.map((client) => {
                    const isActive = activeClientSlug === client.slug;
                    return (
                    <div
                      key={client.slug}
                      ref={(el) => {
                        if (el) rowRefs.current.set(client.slug, el);
                        else rowRefs.current.delete(client.slug);
                      }}
                      data-active={isActive ? 'true' : undefined}
                      onClick={() => setActiveClientSlug(client.slug)}
                      className={`flex items-center justify-between gap-3 rounded-[8px] border px-3 py-2.5 transition-colors ${
                        isActive
                          ? 'border-accent/60 bg-active/60 ring-1 ring-accent/20'
                          : 'border-line-subtle bg-elevated/70 hover:bg-hover/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ClientIconTile slug={client.slug} compact />
                        <div className="min-w-0">
                          <div className="truncate type-label font-medium text-ink">
                            {client.label}
                          </div>
                          <div className="type-caption text-ink-muted">Not installed</div>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => openConnectClientModal(client.slug)}
                        className="shrink-0"
                      >
                        <span>Set up</span>
                        {isActive && <KbdShortcut shortcut="↵" variant="compact" />}
                      </Button>
                    </div>
                    );
                  })}
                </div>
              </CollapsiblePanel>
            </section>
          )}

          {/* Section 4: Manual setup disclosure */}
          <section
            aria-label="Manual setup"
            className="overflow-hidden rounded-[10px] border border-line-subtle bg-surface"
          >
            <button
              type="button"
              onClick={() => setManualOpen((prev) => !prev)}
              aria-expanded={manualOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-hover/50"
            >
              <div className="flex min-w-0 items-center gap-2">
                <ChevronRight
                  size={14}
                  className={`shrink-0 text-ink-muted transition-transform duration-150 ${manualOpen ? 'rotate-90' : ''}`}
                  aria-hidden="true"
                />
                <span className="shrink-0 type-meta font-medium text-ink">Manual setup</span>
                <span className="truncate type-meta text-ink-muted">
                  Copy a JSON or TOML snippet for custom setups
                </span>
              </div>
            </button>

            <CollapsiblePanel open={manualOpen && activeManualClient !== null}>
              {activeManualClient && (
                <div className="space-y-3 border-t border-line-subtle px-4 py-3.5">
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="tablist"
                    aria-label="Client snippet"
                  >
                    {clients.map((c) => {
                      const selected = c.slug === activeManualClient.slug;
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setManualSlug(c.slug)}
                          className={`relative rounded-[6px] px-2.5 py-1 type-meta font-medium transition-colors ${
                            selected ? 'text-ink' : 'text-ink-muted hover:bg-hover hover:text-ink'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="clients-manual-pill"
                              aria-hidden="true"
                              transition={SPRING_PILL}
                              className="absolute inset-0 rounded-[6px] bg-active"
                            />
                          )}
                          <span className="relative z-10">{c.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <JsonView
                    raw={activeManualClient.manual_snippet}
                    label={`${activeManualClient.label} (${shortenHomePath(activeManualClient.primary_path, homeDir)})`}
                    formatAsJson={activeManualClient.config_format === 'jsonc'}
                    onCopied={() =>
                      showToast(`Copied ${activeManualClient.label} config`, { tone: 'ok' })
                    }
                  />
                </div>
              )}
            </CollapsiblePanel>
          </section>
        </div>
      </div>
    </div>
  );
}
