import {
  ArrowUpRight,
  Check,
  FolderOpen,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Terminal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  validateGatewayHost,
  validateGatewayPort,
  validateToolSeparator,
} from '../lib/format';
import { useAppStore } from '../lib/store';
import type { ThemeMode } from '../types/protocol';
import { Button } from '../components/ui/Button';
import { ToggleSwitch } from '../components/ui/Switch';

export function SettingsView() {
  const {
    rpc,
    bootstrap,
    profiles,
    themeMode,
    setThemeMode,
    refreshAll,
    showToast,
    reportError,
  } = useAppStore();

  const settings = bootstrap?.settings;

  const [hostDraft, setHostDraft] = useState(settings?.host ?? '127.0.0.1');
  const [portDraft, setPortDraft] = useState(String(settings?.port ?? 7420));
  const [sepDraft, setSepDraft] = useState(settings?.separator ?? '__');
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setHostDraft(settings.host);
    setPortDraft(String(settings.port));
    setSepDraft(settings.separator);
  }, [settings]);

  const hostError = validateGatewayHost(hostDraft);
  const portCheck = validateGatewayPort(portDraft);
  const sepError = validateToolSeparator(sepDraft);

  const flashSaved = () => {
    setSavedLabel('Saved');
    setTimeout(() => setSavedLabel(null), 1600);
  };

  const patchSettings = async (
    patch: Parameters<typeof rpc.call<'update_settings'>>[1],
  ) => {
    try {
      await rpc.call('update_settings', patch);
      await refreshAll();
      flashSaved();
    } catch (err) {
      reportError(err, 'Could not update setting.');
    }
  };

  const commitHost = () => {
    if (hostError !== null || !settings) return;
    const trimmed = hostDraft.trim();
    if (trimmed === settings.host) return;
    void patchSettings({ host: trimmed });
  };

  const commitPort = () => {
    if (portCheck.error !== null || portCheck.port === null || !settings) return;
    if (portCheck.port === settings.port) return;
    void patchSettings({ port: portCheck.port });
  };

  const commitSeparator = () => {
    if (sepError !== null || !settings) return;
    if (sepDraft === settings.separator) return;
    void patchSettings({ separator: sepDraft });
  };

  const handleRevealConfig = async () => {
    setBusyAction('reveal');
    try {
      const res = await rpc.call('reveal_in_finder', { path: bootstrap?.config_path ?? null });
      showToast(`Opened ${res.path}`);
    } catch (err) {
      reportError(err, 'Could not reveal config file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallCli = async () => {
    setBusyAction('cli');
    try {
      const res = await rpc.call('install_cli_symlink', { force: false });
      await refreshAll();
      showToast(`Installed CLI command at ${res.path}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, 'Could not install CLI command.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMoveToApps = async () => {
    setBusyAction('move');
    try {
      const res = await rpc.call('move_to_applications', {});
      await refreshAll();
      showToast(res.message, { tone: res.moved ? 'ok' : 'neutral' });
    } catch (err) {
      reportError(err, 'Could not move Hemogoblin to Applications.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckUpdates = async () => {
    setBusyAction('updates');
    try {
      const res = await rpc.call('check_for_updates', {});
      setUpdateNote(res.message);
      if (res.update_available) {
        showToast(res.message, { tone: 'ok' });
      }
    } catch (err) {
      reportError(err, 'Could not check for updates.');
    } finally {
      setBusyAction(null);
    }
  };

  const themeOptions: readonly { readonly id: ThemeMode; readonly label: string }[] = [
    { id: 'system', label: 'System' },
    { id: 'dark', label: 'Dark' },
    { id: 'light', label: 'Light' },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      <header
        data-hemo-drag="true"
        className="hemo-drag-region flex h-[52px] shrink-0 items-center justify-between border-b border-line-subtle px-6"
      >
        <div className="hemo-no-drag flex items-baseline gap-2.5">
          <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Settings</h1>
          <span className="text-[12px] text-ink-muted">
            {savedLabel ? (
              <span className="inline-flex items-center gap-1 text-ok">
                <Check size={12} aria-hidden="true" />
                {savedLabel}
              </span>
            ) : (
              'Changes save automatically'
            )}
          </span>
        </div>
        {bootstrap?.version && (
          <span className="hemo-no-drag text-[12px] text-ink-muted tabular-nums">
            v{bootstrap.version}
          </span>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[680px] space-y-6">
          {/* Appearance */}
          <section aria-label="Appearance" className="space-y-2.5">
            <h2 className="text-[13px] font-medium text-ink-secondary">Appearance</h2>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-4 py-3">
              <div>
                <div className="text-[13px] font-medium text-ink">Theme</div>
                <div className="text-[12px] text-ink-muted">
                  Syncs with native macOS window vibrancy and menu bar popover.
                </div>
              </div>
              <div
                role="radiogroup"
                aria-label="Theme preference"
                className="inline-flex rounded-[7px] border border-line bg-elevated p-0.5"
              >
                {themeOptions.map((opt) => {
                  const selected = themeMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void setThemeMode(opt.id)}
                      className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-[12px] transition-colors ${
                        selected
                          ? 'bg-active font-medium text-ink'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {opt.id === 'system' ? (
                        <Monitor size={12} aria-hidden="true" />
                      ) : opt.id === 'dark' ? (
                        <Moon size={12} aria-hidden="true" />
                      ) : (
                        <Sun size={12} aria-hidden="true" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Desktop & System */}
          <section aria-label="App and macOS integration" className="space-y-2.5">
            <h2 className="text-[13px] font-medium text-ink-secondary">Desktop &amp; CLI</h2>
            <div className="divide-y divide-line-subtle rounded-[10px] border border-line bg-surface">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">Open at login</div>
                  <div className="text-[12px] text-ink-muted">
                    {settings?.open_at_login_supported
                      ? 'Start Hemogoblin quietly in the menu bar when you sign in.'
                      : 'Install Hemogoblin in Applications to enable Open at Login.'}
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings?.open_at_login ?? false}
                  disabled={!settings?.open_at_login_supported}
                  ariaLabel="Open Hemogoblin at login"
                  onCheckedChange={(v) => void patchSettings({ open_at_login: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">
                    Hide Dock icon when window is closed
                  </div>
                  <div className="text-[12px] text-ink-muted">
                    Keep running in the menu bar without occupying Dock space.
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings?.hide_dock_when_closed ?? false}
                  ariaLabel="Hide Dock icon when window is closed"
                  onCheckedChange={(v) => void patchSettings({ hide_dock_when_closed: v })}
                />
              </div>

              {bootstrap && !bootstrap.is_in_applications && bootstrap.platform === 'macos' && (
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-[13px] font-medium text-ink">Move to Applications</div>
                    <div className="text-[12px] text-ink-muted">
                      Running outside /Applications. Move it so CLI symlinks and updates stay stable.
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyAction === 'move'}
                    onClick={() => void handleMoveToApps()}
                  >
                    {busyAction === 'move' ? 'Moving…' : 'Move to Applications'}
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink">CLI command</div>
                  <div className="truncate font-mono text-[11.5px] text-ink-muted">
                    {bootstrap?.cli_installed
                      ? bootstrap.cli_symlink_path ?? '~/.local/bin/hemogoblin'
                      : 'Install hemogoblin into ~/.local/bin for stdio clients and terminal use'}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyAction === 'cli'}
                  onClick={() => void handleInstallCli()}
                >
                  <Terminal size={13} aria-hidden="true" />
                  <span>{bootstrap?.cli_installed ? 'Reinstall CLI' : 'Install CLI'}</span>
                </Button>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink">Configuration file</div>
                  <div className="truncate font-mono text-[11.5px] text-ink-muted">
                    {bootstrap?.config_path ?? '~/.config/hemogoblin/hemogoblin.toml'}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyAction === 'reveal'}
                  onClick={() => void handleRevealConfig()}
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  <span>Open in Finder</span>
                </Button>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">Software updates</div>
                  <div className="text-[12px] text-ink-muted">
                    {updateNote ?? `Installed version v${bootstrap?.version ?? '0.3.0'}.`}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyAction === 'updates'}
                  onClick={() => void handleCheckUpdates()}
                >
                  <RefreshCw
                    size={13}
                    className={busyAction === 'updates' ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />
                  <span>Check for updates</span>
                </Button>
              </div>
            </div>
          </section>

          {/* Gateway & Routing */}
          <section aria-label="Gateway and routing" className="space-y-2.5">
            <h2 className="text-[13px] font-medium text-ink-secondary">Gateway &amp; routing</h2>
            <div className="divide-y divide-line-subtle rounded-[10px] border border-line bg-surface">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <label
                    htmlFor="settings-default-profile"
                    className="text-[13px] font-medium text-ink"
                  >
                    Default profile
                  </label>
                  <div className="text-[12px] text-ink-muted">
                    Used by clients connecting to {settings?.endpoint ?? '/mcp'} without a profile
                    path.
                  </div>
                </div>
                <select
                  id="settings-default-profile"
                  value={settings?.default_profile ?? 'default'}
                  onChange={(ev) => void patchSettings({ default_profile: ev.target.value })}
                  className="h-8 rounded-[6px] border border-line bg-elevated px-2.5 text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
                >
                  {profiles.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 px-4 py-3.5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="settings-host"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Gateway host
                  </label>
                  <input
                    id="settings-host"
                    type="text"
                    value={hostDraft}
                    aria-invalid={hostError !== null}
                    aria-describedby={hostError ? 'settings-host-err' : undefined}
                    onChange={(ev) => setHostDraft(ev.target.value)}
                    onBlur={commitHost}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') {
                        ev.preventDefault();
                        commitHost();
                      }
                    }}
                    className={`h-8 w-full rounded-[6px] border bg-elevated px-2.5 font-mono text-[12px] text-ink focus:outline-none ${
                      hostError ? 'border-err-dot' : 'border-line focus:border-line-strong'
                    }`}
                  />
                  {hostError && (
                    <p id="settings-host-err" className="mt-1 text-[11.5px] text-err">
                      {hostError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="settings-port"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Port
                  </label>
                  <input
                    id="settings-port"
                    type="text"
                    inputMode="numeric"
                    value={portDraft}
                    aria-invalid={portCheck.error !== null}
                    aria-describedby={portCheck.error ? 'settings-port-err' : undefined}
                    onChange={(ev) => setPortDraft(ev.target.value)}
                    onBlur={commitPort}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') {
                        ev.preventDefault();
                        commitPort();
                      }
                    }}
                    className={`h-8 w-full rounded-[6px] border bg-elevated px-2.5 font-mono text-[12px] tabular-nums text-ink focus:outline-none ${
                      portCheck.error ? 'border-err-dot' : 'border-line focus:border-line-strong'
                    }`}
                  />
                  {portCheck.error && (
                    <p id="settings-port-err" className="mt-1 text-[11.5px] text-err">
                      {portCheck.error}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="settings-separator"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Tool separator
                  </label>
                  <input
                    id="settings-separator"
                    type="text"
                    value={sepDraft}
                    aria-invalid={sepError !== null}
                    aria-describedby={sepError ? 'settings-sep-err' : undefined}
                    onChange={(ev) => setSepDraft(ev.target.value)}
                    onBlur={commitSeparator}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') {
                        ev.preventDefault();
                        commitSeparator();
                      }
                    }}
                    className={`h-8 w-full rounded-[6px] border bg-elevated px-2.5 font-mono text-[12px] text-ink focus:outline-none ${
                      sepError ? 'border-err-dot' : 'border-line focus:border-line-strong'
                    }`}
                  />
                  {sepError && (
                    <p id="settings-sep-err" className="mt-1 text-[11.5px] text-err">
                      {sepError}
                    </p>
                  )}
                </div>
              </div>

              {bootstrap?.gateway.restart_required && (
                <div className="bg-warn-bg/60 px-4 py-2.5 text-[12px] text-warn">
                  Restart Hemogoblin to bind the updated host or port. Existing sessions stay active
                  until restart.
                </div>
              )}

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">Hot-reload configuration</div>
                  <div className="text-[12px] text-ink-muted">
                    Watch hemogoblin.toml for external edits and sync changes automatically.
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings?.hot_reload ?? true}
                  ariaLabel="Hot-reload configuration"
                  onCheckedChange={(v) => void patchSettings({ hot_reload: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">
                    Require bearer token on loopback
                  </div>
                  <div className="text-[12px] text-ink-muted">
                    Enforce Authorization Bearer authentication even for local 127.0.0.1 MCP clients.
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings?.auth_token_required ?? false}
                  ariaLabel="Require bearer token on loopback"
                  onCheckedChange={(v) => void patchSettings({ auth_token_required: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium text-ink">Debug tracing</div>
                  <div className="text-[12px] text-ink-muted">
                    Record per-operation latency histograms and redacted events in Diagnostics.
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings?.debug ?? false}
                  ariaLabel="Enable debug tracing"
                  onCheckedChange={(v) => void patchSettings({ debug: v })}
                />
              </div>
            </div>
          </section>

          <footer className="flex items-center justify-between pt-1 pb-6 text-[12px] text-ink-muted">
            <span>Hemogoblin MCP Gateway</span>
            <button
              type="button"
              onClick={() =>
                void rpc.call('open_external', {
                  url: 'https://github.com/mohmaya/hemogoblin',
                })
              }
              className="inline-flex items-center gap-1 hover:text-ink"
            >
              <span>Documentation</span>
              <ArrowUpRight size={12} aria-hidden="true" />
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
