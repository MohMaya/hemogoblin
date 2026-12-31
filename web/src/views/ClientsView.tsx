import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatClientStatus, pluralize } from '../lib/format';
import { useAppStore } from '../lib/store';
import type { AttentionItem, ClientInfo, ClientSlug } from '../types/protocol';
import { Button } from '../components/ui/Button';
import { ClientIcon } from '../components/ui/BrandMark';
import { JsonView } from '../components/ui/JsonView';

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

export function ClientsView() {
  const {
    rpc,
    bootstrap,
    clients,
    profiles,
    openAddModal,
    openConnectClientModal,
    openConnection,
    openTool,
    refreshAll,
    showToast,
    reportError,
    copyWithToast,
  } = useAppStore();

  const [manualOpen, setManualOpen] = useState(false);
  const [manualSlug, setManualSlug] = useState<ClientSlug>('cursor');
  const [busyAttentionId, setBusyAttentionId] = useState<string | null>(null);
  const [busyClientSlug, setBusyClientSlug] = useState<ClientSlug | null>(null);

  const attentionItems = bootstrap?.attention_items ?? [];
  const connectedCount = clients.filter((c) => c.status === 'connected').length;
  const detectedCount = clients.filter((c) => c.found).length;

  const sortedClients = useMemo(() => {
    const rank = (c: ClientInfo): number => {
      if (c.live_sessions.length > 0) return 0;
      if (c.status === 'mixed') return 1;
      if (c.status === 'standalone') return 2;
      if (c.status === 'connected') return 3;
      if (c.status === 'empty') return 4;
      return 5;
    };
    return [...clients].sort((a, b) => rank(a) - rank(b));
  }, [clients]);

  const activeManualClient =
    clients.find((c) => c.slug === manualSlug) ?? clients[0] ?? null;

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
      showToast(`Assigned ${nextProfile} profile to ${client.label}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, `Could not update profile for ${client.label}.`);
    } finally {
      setBusyClientSlug(null);
    }
  };

  const handleQuickRestore = async (client: ClientInfo) => {
    const latest = client.backups[0];
    if (!latest) return;
    setBusyClientSlug(client.slug);
    try {
      await rpc.call('restore_client_backup', {
        backup_path: latest.backup_path,
        target_path: client.primary_path,
      });
      await refreshAll();
      showToast(`Restored backup for ${client.label}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, `Could not restore backup for ${client.label}.`);
    } finally {
      setBusyClientSlug(null);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      {/* Top titlebar header */}
      <header
        data-hemo-drag="true"
        className="hemo-drag-region flex h-[52px] shrink-0 items-center justify-between border-b border-line-subtle px-6"
      >
        <div className="hemo-no-drag flex items-baseline gap-2.5">
          <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Clients</h1>
          <span className="text-[12.5px] text-ink-muted tabular-nums">
            {connectedCount} connected · {detectedCount} detected
          </span>
        </div>
        <div className="hemo-no-drag flex items-center gap-2">
          {bootstrap?.gateway.mcp_url && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void copyWithToast(bootstrap.gateway.mcp_url, 'MCP URL')}
            >
              <Copy size={13} aria-hidden="true" />
              <span>Copy MCP URL</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => openAddModal('catalog')}>
            <Plus size={14} aria-hidden="true" />
            <span>Add connection</span>
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[920px] space-y-6">
          {/* Conditional Needs attention bar — rendered ONLY when issues exist */}
          {attentionItems.length > 0 && (
            <section
              aria-label="Needs attention"
              className="overflow-hidden rounded-[10px] border border-line bg-surface"
            >
              <div className="flex items-center justify-between border-b border-line-subtle px-4 py-2.5">
                <span className="text-[12.5px] font-medium text-ink">
                  Needs attention ({attentionItems.length})
                </span>
                <span className="text-[12px] text-ink-muted">
                  Resolve inline without leaving this screen
                </span>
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
                        <div className="text-[13px] font-medium text-ink">{item.title}</div>
                        <div className="mt-0.5 text-[12px] text-ink-muted">{item.detail}</div>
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

          {/* 9 Supported AI Apps */}
          <section aria-label="AI apps">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[13px] font-medium text-ink-secondary">AI apps</h2>
              <span className="text-[12px] text-ink-muted">
                Route all apps through one shared gateway &amp; curated tool profile
              </span>
            </div>

            <div className="divide-y divide-line-subtle overflow-hidden rounded-[10px] border border-line bg-surface">
              {sortedClients.map((client) => {
                const liveCalls = client.live_sessions.reduce((sum, s) => sum + s.call_count, 0);
                const isLive = client.live_sessions.length > 0;
                const statusDot =
                  client.status === 'connected'
                    ? 'bg-ok-dot'
                    : client.status === 'mixed'
                      ? 'bg-warn-dot'
                      : client.status === 'standalone'
                        ? 'bg-accent'
                        : 'bg-ink-disabled';

                return (
                  <div
                    key={client.slug}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-hover/60"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border border-line-subtle bg-elevated">
                        <ClientIcon slug={client.slug} size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium text-ink">{client.label}</span>
                          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
                            <span
                              aria-hidden="true"
                              className={`h-[6px] w-[6px] rounded-full ${statusDot}`}
                            />
                            <span>{formatClientStatus(client.status)}</span>
                          </span>
                          {isLive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-ok-bg px-2 py-0.5 text-[11px] font-medium text-ok tabular-nums">
                              Live · {pluralize(liveCalls, 'call')}
                            </span>
                          )}
                          {client.importable_servers.length > 0 && (
                            <span className="rounded-full bg-elevated px-2 py-0.5 text-[11px] text-ink-secondary tabular-nums border border-line-subtle">
                              {pluralize(client.importable_servers.length, 'server')} to migrate
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-muted">
                          <span className="truncate font-mono text-[11.5px]">
                            {client.primary_path}
                          </span>
                          {client.primary_scope === 'workspace' && (
                            <span className="shrink-0 text-[11px] text-warn">Workspace file</span>
                          )}
                        </div>
                        {client.warnings.length > 0 && (
                          <div className="mt-1 text-[11.5px] text-warn">{client.warnings[0]}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {(client.status === 'connected' || client.status === 'mixed') && (
                        <select
                          aria-label={`Profile for ${client.label}`}
                          value={client.assigned_profile ?? bootstrap?.default_profile ?? 'default'}
                          disabled={busyClientSlug === client.slug}
                          onChange={(ev) => void handleProfileChange(client, ev.target.value)}
                          className="h-7 w-[144px] rounded-[6px] border border-line bg-elevated px-2 text-[12px] text-ink focus:border-line-strong focus:outline-none"
                        >
                          {profiles.map((p) => (
                            <option key={p.name} value={p.name}>
                              {p.display_name}
                            </option>
                          ))}
                        </select>
                      )}

                      {client.backups.length > 0 && (
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={busyClientSlug === client.slug}
                          onClick={() => void handleQuickRestore(client)}
                          title={`Restore ${client.backups[0]?.file_name ?? 'backup'}`}
                        >
                          <RotateCcw size={12} aria-hidden="true" />
                          <span>Restore</span>
                        </Button>
                      )}

                      <Button
                        variant={
                          client.status === 'standalone' || client.status === 'mixed'
                            ? 'primary'
                            : 'secondary'
                        }
                        size="sm"
                        onClick={() => openConnectClientModal(client.slug)}
                      >
                        {client.status === 'connected'
                          ? 'Manage'
                          : client.status === 'standalone' || client.status === 'mixed'
                            ? 'Connect & migrate'
                            : 'Connect'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Secondary collapsible Manual config drawer — NO Day-1 JSON wall */}
          <section
            aria-label="Manual configuration"
            className="overflow-hidden rounded-[10px] border border-line-subtle bg-surface"
          >
            <button
              type="button"
              onClick={() => setManualOpen((prev) => !prev)}
              aria-expanded={manualOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-hover/50"
            >
              <div className="flex items-center gap-2">
                {manualOpen ? (
                  <ChevronDown size={15} className="text-ink-muted" aria-hidden="true" />
                ) : (
                  <ChevronRight size={15} className="text-ink-muted" aria-hidden="true" />
                )}
                <span className="text-[13px] font-medium text-ink">Manual config</span>
                <span className="text-[12px] text-ink-muted">
                  Copy snippet for custom or air-gapped client setups
                </span>
              </div>
            </button>

            {manualOpen && activeManualClient && (
              <div className="space-y-3 border-t border-line-subtle px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Client snippet">
                  {clients.map((c) => {
                    const selected = c.slug === activeManualClient.slug;
                    return (
                      <button
                        key={c.slug}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setManualSlug(c.slug)}
                        className={`rounded-[6px] px-2.5 py-1 text-[12px] transition-colors ${
                          selected
                            ? 'bg-active font-medium text-ink'
                            : 'text-ink-muted hover:bg-hover hover:text-ink'
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                <JsonView
                  raw={activeManualClient.manual_snippet}
                  label={`${activeManualClient.label} (${activeManualClient.primary_path})`}
                  formatAsJson={activeManualClient.config_format === 'jsonc'}
                  onCopied={() => showToast(`Copied ${activeManualClient.label} config`, { tone: 'ok' })}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
