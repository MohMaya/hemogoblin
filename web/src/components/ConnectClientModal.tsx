import { AlertTriangle, CheckCircle2, History, RotateCcw, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes, pluralize } from '../lib/format';
import { useAppStore } from '../lib/store';
import type {
  ClientInfo,
  PreviewClientSyncResult,
  PreviewCodexRecoveryResult,
  SyncMode,
  WorkspacePolicy,
} from '../types/protocol';
import { Button } from './ui/Button';
import { SelectField } from './ui/SelectField';
import { ClientIcon } from './ui/BrandMark';
import { DialogShell } from './ui/DialogShell';

export function ConnectClientModal() {
  const {
    rpc,
    clients,
    profiles,
    bootstrap,
    connectClientSlug,
    openConnectClientModal,
    refreshAll,
    showToast,
    reportError,
  } = useAppStore();

  const client = clients.find((c) => c.slug === connectClientSlug) ?? null;

  const [cachedClient, setCachedClient] = useState<ClientInfo | null>(null);
  const [mode, setMode] = useState<SyncMode>('connect_and_migrate');
  const [profile, setProfile] = useState<string>('default');
  const [workspacePolicy, setWorkspacePolicy] = useState<WorkspacePolicy>('skip_repo_local');
  const [fileSelection, setFileSelection] = useState<{
    readonly slug: ClientInfo['slug'];
    readonly path: string | null;
  } | null>(null);
  const [preview, setPreview] = useState<PreviewClientSyncResult | null>(null);
  const [codexRecovery, setCodexRecovery] = useState<PreviewCodexRecoveryResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const filePath = client
    ? fileSelection?.slug === client.slug
      ? fileSelection.path
      : client.primary_path || null
    : null;

  useEffect(() => {
    if (!client) {
      setFileSelection(null);
      return;
    }
    setCachedClient(client);
    setMode(client.importable_servers.length > 0 ? 'connect_and_migrate' : 'connect_only');
    setProfile(client.assigned_profile ?? bootstrap?.default_profile ?? 'default');
    setWorkspacePolicy('skip_repo_local');
    setFileSelection({ slug: client.slug, path: client.primary_path || null });
  }, [client, bootstrap?.default_profile]);

  useEffect(() => {
    if (!client) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    void rpc
      .call('preview_client_sync', {
        client_slug: client.slug,
        mode,
        profile,
        workspace_policy: workspacePolicy,
        file_path: filePath,
      })
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) reportError(err, 'Could not generate configuration diff preview.');
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rpc, client, mode, profile, workspacePolicy, filePath, reportError]);

  useEffect(() => {
    if (!client || client.slug !== 'codex') {
      setCodexRecovery(null);
      return;
    }
    let cancelled = false;
    void rpc
      .call('preview_codex_recovery', {})
      .then((res) => {
        if (!cancelled) setCodexRecovery(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setCodexRecovery(null);
          reportError(err, 'Could not check Codex built-in MCP recovery status.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rpc, client, reportError]);

  const activeClient = client ?? cachedClient;
  if (!activeClient) return null;

  const hasWorkspaceWarning =
    activeClient.primary_scope === 'workspace' ||
    activeClient.files.some((f) => f.workspace_scoped_server_ids.length > 0) ||
    activeClient.importable_servers.some((s) => s.workspace_bound);

  const handleApply = async () => {
    if (!client) return;
    setSubmitting(true);
    try {
      const res = await rpc.call('connect_client', {
        client_slug: client.slug,
        mode,
        profile,
        workspace_policy: workspacePolicy,
        file_path: filePath,
        stage_migrated_servers: true,
      });
      await refreshAll();
      const migratedNote =
        res.migrated_server_ids.length > 0
          ? ` and migrated ${pluralize(res.migrated_server_ids.length, 'server')}`
          : '';
      showToast(`Connected ${client.label}${migratedNote}`, { tone: 'ok' });
      openConnectClientModal(null);
    } catch (err) {
      reportError(err, `Could not update ${client.label} configuration.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!client) return;
    setSubmitting(true);
    try {
      await rpc.call('disconnect_client', {
        client_slug: client.slug,
        file_path: filePath,
      });
      await refreshAll();
      showToast(`Disconnected ${client.label}. Original config backed up.`, { tone: 'ok' });
      openConnectClientModal(null);
    } catch (err) {
      reportError(err, `Could not disconnect ${client.label}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestore = async (backupPath: string) => {
    if (!client) return;
    setSubmitting(true);
    try {
      await rpc.call('restore_client_backup', {
        backup_path: backupPath,
        target_path: filePath,
      });
      await refreshAll();
      showToast(`Restored ${activeClient.label} backup byte-for-byte`, { tone: 'ok' });
      openConnectClientModal(null);
    } catch (err) {
      reportError(err, 'Could not restore backup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverCodex = async () => {
    if (!client || client.slug !== 'codex') return;
    setSubmitting(true);
    try {
      const res = await rpc.call('recover_codex_servers', {});
      await refreshAll();
      setCodexRecovery(null);
      const restoredCount = res.restored_server_ids.length;
      const prunedCount = res.removed_gateway_server_ids.length;
      const summary = [
        restoredCount > 0 ? `restored ${pluralize(restoredCount, 'server')}` : '',
        prunedCount > 0 ? `removed ${pluralize(prunedCount, 'stale entry', 'stale entries')}` : '',
      ]
        .filter((part) => part.length > 0)
        .join(' and ');
      const warningNote = res.warnings.length > 0 ? ` — ${res.warnings[0]}` : '';
      showToast(
        summary.length > 0
          ? `Codex built-ins recovered (${summary})${warningNote}`
          : res.warnings.length > 0
            ? res.warnings[0] ?? 'Codex built-ins are already intact'
            : 'Codex built-ins are already intact',
        { tone: res.warnings.length > 0 ? 'neutral' : 'ok' },
      );
      openConnectClientModal(null);
    } catch (err) {
      reportError(err, 'Could not recover Codex built-in MCP servers.');
    } finally {
      setSubmitting(false);
    }
  };

  const diffLines = (preview?.diff ?? '').split('\n');

  return (
    <DialogShell
      open={client !== null}
      onOpenChange={(open) => {
        if (!open) openConnectClientModal(null);
      }}
      title={`${activeClient.status === 'connected' ? 'Manage' : 'Connect'} ${activeClient.label}`}
      description={preview?.target_path ?? activeClient.primary_path}
      widthClass="max-w-[660px]"
      headerExtra={<ClientIcon slug={activeClient.slug} size={16} />}
      footer={
        <>
          <div className="flex items-center gap-2">
            {(activeClient.status === 'connected' || activeClient.status === 'mixed') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleDisconnect()}
                disabled={submitting}
                className="text-err hover:text-err"
              >
                Disconnect
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openConnectClientModal(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleApply()}
              disabled={submitting || loadingPreview}
            >
              {submitting
                ? 'Applying…'
                : mode === 'connect_and_migrate' && (preview?.migrated_server_ids.length ?? 0) > 0
                  ? 'Connect & migrate'
                  : activeClient.status === 'connected'
                    ? 'Update connection'
                    : 'Connect'}
            </Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        {/* Controls row: Mode & Profile */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="sync-mode-select"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Sync mode
            </label>
            <SelectField
              id="sync-mode-select"
              value={mode}
              onChange={(ev) => {
                const v = ev.target.value;
                if (v === 'connect_and_migrate' || v === 'connect_only') setMode(v);
              }}
            >
              <option value="connect_and_migrate">Connect &amp; migrate existing servers</option>
              <option value="connect_only">Connect only (keep standalone servers)</option>
            </SelectField>
          </div>

          <div>
            <label
              htmlFor="sync-profile-select"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Tool profile
            </label>
            <SelectField
              id="sync-profile-select"
              value={profile}
              onChange={(ev) => setProfile(ev.target.value)}
            >
              {profiles.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.display_name} ({p.mode === 'dynamic' ? 'Dynamic' : pluralize(p.active_tools, 'tool')})
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        {/* File selector when multiple config files exist */}
        {activeClient.files.length > 1 && (
          <div>
            <label
              htmlFor="sync-file-select"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Target config file
            </label>
            <SelectField
              mono
              id="sync-file-select"
              value={filePath ?? ''}
              onChange={(ev) =>
                setFileSelection({ slug: activeClient.slug, path: ev.target.value })
              }
            >
              {activeClient.files.map((f) => (
                <option key={f.path} value={f.path}>
                  [{f.scope}] {f.path}
                </option>
              ))}
            </SelectField>
          </div>
        )}

        {/* Workspace-scope guard */}
        {hasWorkspaceWarning && (
          <div className="rounded-[8px] border border-line bg-warn-bg/60 p-3 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
              <div className="min-w-0 type-meta">
                <div className="font-medium text-warn">Workspace-scoped servers detected</div>
                <p className="mt-0.5 text-ink-secondary">
                  Repo-local servers using relative paths or workspace variables stay in this file by
                  default so they do not break in other repositories.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 pl-6">
              <button
                type="button"
                onClick={() => setWorkspacePolicy('skip_repo_local')}
                className={`rounded-[5px] border px-2.5 py-1 type-meta transition-colors ${
                  workspacePolicy === 'skip_repo_local'
                    ? 'border-line-strong bg-elevated font-medium text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                Keep repo-local in workspace (recommended)
              </button>
              <button
                type="button"
                onClick={() => setWorkspacePolicy('pin_absolute_paths')}
                className={`rounded-[5px] border px-2.5 py-1 type-meta transition-colors ${
                  workspacePolicy === 'pin_absolute_paths'
                    ? 'border-line-strong bg-elevated font-medium text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                Pin absolute paths &amp; migrate
              </button>
            </div>
          </div>
        )}

        {/* Codex built-in recovery banner */}
        {activeClient.slug === 'codex' && codexRecovery && codexRecovery.needs_recovery && (
          <div className="rounded-[8px] border border-line bg-warn-bg/60 p-3 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
                <div className="min-w-0 type-meta">
                  <div className="font-medium text-warn">Codex built-in MCP servers need recovery</div>
                  {codexRecovery.restorable_server_ids.length > 0 && (
                    <p className="mt-0.5 text-ink-secondary">
                      Restore to Codex config: {codexRecovery.restorable_server_ids.join(', ')}
                    </p>
                  )}
                  {codexRecovery.stale_gateway_server_ids.length > 0 && (
                    <p className="mt-0.5 text-ink-secondary">
                      Remove from Hemogoblin: {codexRecovery.stale_gateway_server_ids.join(', ')}
                    </p>
                  )}
                </div>
              </div>
              <Button
                variant="primary"
                size="xs"
                className="shrink-0"
                disabled={submitting}
                onClick={() => void handleRecoverCodex()}
              >
                Restore Codex built-ins
              </Button>
            </div>
            {codexRecovery.warnings.length > 0 && (
              <div className="pl-6 space-y-0.5 type-caption text-ink-secondary">
                {codexRecovery.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Warnings from preview */}
        {preview && preview.warnings.length > 0 && (
          <div className="space-y-1 rounded-[8px] border border-line bg-surface p-3 type-meta text-warn">
            {preview.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Unified diff preview */}
        <div>
          <div className="mb-1.5 flex items-center justify-between type-meta">
            <span className="font-medium text-ink-secondary">Diff preview</span>
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <ShieldCheck size={13} className="text-ok" aria-hidden="true" />
              <span>Timestamped .bak created automatically before editing</span>
            </span>
          </div>
          <div className="max-h-[240px] min-h-[160px] overflow-auto rounded-[8px] border border-line bg-[var(--bg-code)] p-3 font-mono type-meta leading-[18px] select-text">
            {loadingPreview ? (
              <span className="text-ink-muted">Computing configuration diff…</span>
            ) : preview && preview.diff.trim().length > 0 ? (
              diffLines.map((line, idx) => {
                const lineCls = line.startsWith('+') && !line.startsWith('+++')
                  ? 'bg-ok-bg/60 text-ok'
                  : line.startsWith('-') && !line.startsWith('---')
                    ? 'bg-err-bg/60 text-err'
                    : line.startsWith('@@')
                      ? 'text-accent'
                      : 'text-ink-secondary';
                return (
                  <div key={idx} className={`whitespace-pre-wrap break-all px-1 ${lineCls}`}>
                    {line || ' '}
                  </div>
                );
              })
            ) : (
              <div className="flex items-center gap-2 text-ink-muted">
                <CheckCircle2 size={14} className="text-ok" aria-hidden="true" />
                <span>Configuration is already up to date.</span>
              </div>
            )}
          </div>
        </div>

        {/* Timestamped Backups */}
        {activeClient.backups.length > 0 && (
          <div className="rounded-[8px] border border-line-subtle bg-surface p-3">
            <div className="mb-2 flex items-center gap-1.5 type-meta font-medium text-ink-secondary">
              <History size={13} aria-hidden="true" />
              <span>Saved backups ({activeClient.backups.length})</span>
            </div>
            <div className="divide-y divide-line-subtle">
              {activeClient.backups.slice(0, 4).map((b) => (
                <div
                  key={b.backup_path}
                  className="flex items-center justify-between gap-2 py-1.5 type-meta"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-ink">{b.file_name}</div>
                    <div className="type-caption text-ink-muted tabular-nums">
                      {b.timestamp} · {formatBytes(b.size_bytes)}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => void handleRestore(b.backup_path)}
                    disabled={submitting}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>Restore</span>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </DialogShell>
  );
}
