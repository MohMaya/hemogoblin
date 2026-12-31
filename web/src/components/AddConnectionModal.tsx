import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Globe,
  KeyRound,
  Search,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  deriveAccountToolPrefix,
  formatAuthHint,
  formatCategoryLabel,
  formatLatencyUs,
  pluralize,
  smartParseServerInput,
  splitShellArguments,
} from '../lib/format';
import { useAppStore, type AddModalTab } from '../lib/store';
import type {
  CatalogCategory,
  CatalogConnector,
  ProbeUrlResult,
  ServerTransportInput,
  TestServerConnectionResult,
} from '../types/protocol';
import { Button } from './ui/Button';
import { ClientIcon, IntegrationIcon } from './ui/BrandMark';
import { DialogShell } from './ui/DialogShell';

export function AddConnectionModal() {
  const {
    rpc,
    catalog,
    clients,
    addModalOpen,
    addModalTab,
    closeAddModal,
    refreshAll,
    openConnection,
    showToast,
    reportError,
  } = useAppStore();

  const [tab, setTab] = useState<AddModalTab>(addModalTab);

  // Catalog tab state
  const [catSearch, setCatSearch] = useState('');
  const [catCategory, setCatCategory] = useState<'all' | CatalogCategory>('all');
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogConnector | null>(null);
  const [catalogAccountLabel, setCatalogAccountLabel] = useState('');
  const [catalogFolder, setCatalogFolder] = useState('');
  const [catalogApiKey, setCatalogApiKey] = useState('');
  const [catalogBusy, setCatalogBusy] = useState<string | null>(null);

  // Import tab state
  const [importingSlug, setImportingSlug] = useState<string | null>(null);

  // Custom tab state
  const [rawTarget, setRawTarget] = useState('');
  const [transportKind, setTransportKind] = useState<'http' | 'stdio'>('http');
  const [displayName, setDisplayName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [urlValue, setUrlValue] = useState('');
  const [commandValue, setCommandValue] = useState('');
  const [argsText, setArgsText] = useState('');
  const [cwdValue, setCwdValue] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [serverId, setServerId] = useState('');
  const [toolPrefix, setToolPrefix] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [probeResult, setProbeResult] = useState<ProbeUrlResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [testResult, setTestResult] = useState<TestServerConnectionResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  useEffect(() => {
    if (addModalOpen) {
      setTab(addModalTab);
      setSelectedCatalog(null);
      setCatalogAccountLabel('');
      setCatalogFolder('');
      setCatalogApiKey('');
      setCustomError(null);
      setTestResult(null);
    }
  }, [addModalOpen, addModalTab]);

  // Live probe_url when user pastes an HTTP(S) URL
  useEffect(() => {
    if (!addModalOpen || tab !== 'custom' || transportKind !== 'http') {
      setProbeResult(null);
      return;
    }
    const trimmed = urlValue.trim();
    if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) {
      setProbeResult(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setProbing(true);
      void rpc
        .call('probe_url', { url: trimmed })
        .then((res) => {
          if (cancelled) return;
          setProbeResult(res);
          if (!nameEdited && res.derived_name) {
            setDisplayName(res.derived_name);
          }
          if (!serverId) {
            setServerId(res.derived_id);
          }
          if (!toolPrefix) {
            setToolPrefix(res.derived_prefix);
          }
        })
        .catch(() => {
          if (!cancelled) setProbeResult(null);
        })
        .finally(() => {
          if (!cancelled) setProbing(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addModalOpen, tab, transportKind, urlValue, nameEdited, serverId, toolPrefix, rpc]);

  const categories = useMemo(() => {
    const set = new Set<CatalogCategory>();
    for (const c of catalog) set.add(c.category);
    return Array.from(set);
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return catalog.filter((c) => {
      if (catCategory !== 'all' && c.category !== catCategory) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [catalog, catSearch, catCategory]);

  const clientsWithImportable = useMemo(
    () => clients.filter((c) => c.found || c.importable_servers.length > 0),
    [clients],
  );

  const totalPendingImportCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      for (const s of c.importable_servers) {
        if (!s.already_imported) count += 1;
      }
    }
    return count;
  }, [clients]);

  const handleSmartInputChange = (nextRaw: string) => {
    setRawTarget(nextRaw);
    setCustomError(null);
    setTestResult(null);
    const parsed = smartParseServerInput(nextRaw);
    setTransportKind(parsed.transportKind);
    if (parsed.transportKind === 'http') {
      setUrlValue(parsed.url);
    } else {
      setCommandValue(parsed.command);
      setArgsText(parsed.args.join(' '));
    }
    if (!nameEdited) {
      setDisplayName(parsed.derivedName);
    }
    setServerId(parsed.derivedId);
    setToolPrefix(parsed.derivedPrefix);
  };

  const buildCustomTransport = (): ServerTransportInput => {
    if (transportKind === 'http') {
      return { kind: 'http', url: urlValue.trim() };
    }
    return {
      kind: 'stdio',
      command: commandValue.trim(),
      args: splitShellArguments(argsText),
      cwd: cwdValue.trim() ? cwdValue.trim() : null,
    };
  };

  const handlePickFolderFor = async (target: 'catalog' | 'custom') => {
    try {
      const res = await rpc.call('pick_folder', {
        title: target === 'catalog' ? 'Choose allowed folder' : 'Choose working directory',
      });
      if (!res.cancelled && res.path) {
        if (target === 'catalog') setCatalogFolder(res.path);
        else setCwdValue(res.path);
      }
    } catch (err) {
      reportError(err, 'Could not open folder picker.');
    }
  };

  const handleCatalogAdd = async (
    connector: CatalogConnector,
    chosenFolder?: string,
    apiKey?: string,
    acctLabel?: string,
  ) => {
    setCatalogBusy(connector.slug);
    try {
      const cleanLabel = acctLabel?.trim() || '';
      const derivedPrefix = cleanLabel
        ? deriveAccountToolPrefix(connector.name, cleanLabel, connector.slug)
        : null;
      let transport: ServerTransportInput;
      if (connector.transport_kind === 'http') {
        transport = {
          kind: 'http',
          url: connector.default_url ?? connector.verified_url ?? '',
          headers:
            connector.auth_hint === 'api_key' && apiKey && apiKey.trim()
              ? [{ key: 'Authorization', value: `Bearer ${apiKey.trim()}` }]
              : undefined,
        };
      } else {
        const args = connector.default_args.map((arg) => {
          if (
            connector.folder_arg_placeholder &&
            arg === connector.folder_arg_placeholder &&
            chosenFolder
          ) {
            return chosenFolder;
          }
          return arg;
        });
        transport = {
          kind: 'stdio',
          command: connector.default_command ?? 'npx',
          args,
          cwd: chosenFolder || null,
          env:
            connector.auth_env_hint && apiKey && apiKey.trim()
              ? [{ key: connector.auth_env_hint, value: apiKey.trim() }]
              : undefined,
        };
      }
      const res = await rpc.call('add_server', {
        name: connector.name,
        account: cleanLabel || null,
        prefix: derivedPrefix,
        transport,
        start_oauth: connector.auth_hint === 'oauth',
      });
      await refreshAll();
      const addedTitle = cleanLabel ? `${connector.name} · ${cleanLabel}` : connector.name;
      showToast(
        connector.auth_hint === 'oauth'
          ? `Added ${addedTitle} — finish sign-in in your browser`
          : `Added ${addedTitle}`,
        { tone: 'ok', undoAvailable: true },
      );
      closeAddModal();
      openConnection(res.server_id, 'accounts');
    } catch (err) {
      reportError(err, `Could not add ${connector.name}.`);
    } finally {
      setCatalogBusy(null);
    }
  };

  const handleImportClient = async (slug: (typeof clients)[number]['slug'], serverIds?: readonly string[]) => {
    setImportingSlug(slug);
    try {
      const res = await rpc.call('import_client_servers', {
        client_slug: slug,
        server_ids: serverIds ?? null,
        enable: false,
      });
      await refreshAll();
      if (res.added.length > 0) {
        showToast(
          `Imported ${pluralize(res.added.length, 'server')} (paused until you turn them on)`,
          { tone: 'ok', undoAvailable: res.undo_label !== null },
        );
      } else {
        showToast('All discovered servers are already imported.');
      }
    } catch (err) {
      reportError(err, 'Could not import servers from this app.');
    } finally {
      setImportingSlug(null);
    }
  };

  const handleImportAll = async () => {
    setImportingSlug('__all__');
    let totalAdded = 0;
    try {
      for (const c of clients) {
        const pending = c.importable_servers.filter((s) => !s.already_imported);
        if (pending.length === 0) continue;
        const res = await rpc.call('import_client_servers', {
          client_slug: c.slug,
          server_ids: pending.map((s) => s.id),
          enable: false,
        });
        totalAdded += res.added.length;
      }
      await refreshAll();
      showToast(
        totalAdded > 0
          ? `Imported ${pluralize(totalAdded, 'server')} across your AI apps`
          : 'No new servers left to import.',
        { tone: totalAdded > 0 ? 'ok' : 'neutral', undoAvailable: totalAdded > 0 },
      );
    } catch (err) {
      reportError(err, 'Import stopped partway due to an error.');
    } finally {
      setImportingSlug(null);
    }
  };

  const handleTestCustom = async () => {
    setCustomError(null);
    const transport = buildCustomTransport();
    if (transport.kind === 'http' && !transport.url) {
      setCustomError('Enter an MCP server URL first.');
      return;
    }
    if (transport.kind === 'stdio' && !transport.command) {
      setCustomError('Enter a command to run first.');
      return;
    }
    setTesting(true);
    try {
      const res = await rpc.call('test_server_connection', { transport });
      setTestResult(res);
    } catch (err) {
      reportError(err, 'Connection dry-run failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleCustomSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setCustomError(null);
    const transport = buildCustomTransport();
    const finalName = displayName.trim();
    if (!finalName) {
      setCustomError('Enter a name for this connection.');
      return;
    }
    if (transport.kind === 'http' && !transport.url) {
      setCustomError('Enter an MCP server URL.');
      return;
    }
    if (transport.kind === 'stdio' && !transport.command) {
      setCustomError('Enter a local command.');
      return;
    }
    setSubmitting(true);
    try {
      const shouldStartOauth =
        transport.kind === 'http' &&
        (probeResult?.requires_oauth === true || testResult?.status === 'needs_auth');
      const res = await rpc.call('add_server', {
        id: serverId.trim() || null,
        name: finalName,
        account: accountLabel.trim() || null,
        prefix: toolPrefix.trim() || null,
        transport,
        start_oauth: shouldStartOauth,
      });
      await refreshAll();
      showToast(
        shouldStartOauth ? `Added ${finalName} — sign in via browser` : `Added ${finalName}`,
        { tone: 'ok', undoAvailable: true },
      );
      closeAddModal();
      openConnection(res.server_id, 'accounts');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add connection.';
      setCustomError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogShell
      open={addModalOpen}
      onOpenChange={(open) => {
        if (!open) closeAddModal();
      }}
      title="Add connection"
      description="Pick an official connector, import from an AI app, or paste a URL or command."
      widthClass="max-w-[700px]"
    >
      <div className="space-y-4">
        {/* 3-tab segmented switcher */}
        {(() => {
          const modalTabs: readonly { readonly id: AddModalTab; readonly label: string }[] = [
            { id: 'catalog', label: 'Catalog' },
            {
              id: 'import',
              label:
                totalPendingImportCount > 0
                  ? `Import from AI apps (${totalPendingImportCount})`
                  : 'Import from AI apps',
            },
            { id: 'custom', label: 'Custom' },
          ];
          return (
            <div
              role="tablist"
              aria-label="Add connection method"
              className="inline-flex rounded-[8px] border border-line bg-surface p-0.5"
            >
              {modalTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`rounded-[6px] px-3 py-1.5 text-[12.5px] transition-colors ${
                    tab === item.id
                      ? 'bg-elevated font-medium text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          );
        })()}

        {/* TAB 1: OFFICIAL CATALOG */}
        {tab === 'catalog' && (
          <div className="space-y-3.5">
            {selectedCatalog ? (
              <div className="space-y-3 rounded-[9px] border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-[7px] border border-line bg-elevated">
                      <IntegrationIcon
                        slug={selectedCatalog.icon_slug}
                        transportKind={selectedCatalog.transport_kind}
                        size={16}
                      />
                    </div>
                    <div>
                      <div className="text-[13.5px] font-semibold text-ink">
                        Configure {selectedCatalog.name}
                      </div>
                      <div className="text-[12px] text-ink-muted">{selectedCatalog.description}</div>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setSelectedCatalog(null)}
                  >
                    Back
                  </Button>
                </div>

                <div>
                  <label
                    htmlFor="catalog-account-input"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Account label {selectedCatalog.already_configured ? '(recommended)' : '(optional)'}
                  </label>
                  <input
                    id="catalog-account-input"
                    type="text"
                    autoFocus={selectedCatalog.already_configured}
                    value={catalogAccountLabel}
                    onChange={(ev) => setCatalogAccountLabel(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (
                        ev.key === 'Enter' &&
                        catalogBusy === null &&
                        !selectedCatalog.needs_folder_picker
                      ) {
                        ev.preventDefault();
                        void handleCatalogAdd(
                          selectedCatalog,
                          catalogFolder.trim(),
                          catalogApiKey,
                          catalogAccountLabel,
                        );
                      }
                    }}
                    placeholder="Personal, Work (SmartAC), etc."
                    className="h-8 w-full rounded-[6px] border border-line bg-elevated px-2.5 text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
                  />
                  {catalogAccountLabel.trim().length > 0 && (
                    <div className="mt-1 text-[11.5px] text-ink-muted">
                      Tools will appear as{' '}
                      <span className="font-mono text-ink-secondary">
                        {deriveAccountToolPrefix(
                          selectedCatalog.name,
                          catalogAccountLabel,
                          selectedCatalog.slug,
                        )}
                        __*
                      </span>
                    </div>
                  )}
                </div>

                {selectedCatalog.needs_folder_picker && (
                  <div>
                    <label
                      htmlFor="catalog-folder-input"
                      className="mb-1 block text-[12px] font-medium text-ink-secondary"
                    >
                      Allowed folder
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="catalog-folder-input"
                        type="text"
                        value={catalogFolder}
                        onChange={(ev) => setCatalogFolder(ev.target.value)}
                        placeholder="/Users/you/Projects"
                        className="h-8 flex-1 rounded-[6px] border border-line bg-elevated px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handlePickFolderFor('catalog')}
                      >
                        <FolderOpen size={13} aria-hidden="true" />
                        <span>Choose folder…</span>
                      </Button>
                    </div>
                  </div>
                )}

                {selectedCatalog.auth_hint === 'api_key' && (
                  <div>
                    <label
                      htmlFor="catalog-apikey-input"
                      className="mb-1 block text-[12px] font-medium text-ink-secondary"
                    >
                      {selectedCatalog.auth_env_hint ?? 'API key'} (optional now)
                    </label>
                    <input
                      id="catalog-apikey-input"
                      type="password"
                      value={catalogApiKey}
                      onChange={(ev) => setCatalogApiKey(ev.target.value)}
                      placeholder="Paste credential or add later in Settings"
                      className="h-8 w-full rounded-[6px] border border-line bg-elevated px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button variant="secondary" size="sm" onClick={() => setSelectedCatalog(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={
                      catalogBusy !== null ||
                      (selectedCatalog.needs_folder_picker && catalogFolder.trim().length === 0)
                    }
                    onClick={() =>
                      void handleCatalogAdd(
                        selectedCatalog,
                        catalogFolder.trim(),
                        catalogApiKey,
                        catalogAccountLabel,
                      )
                    }
                  >
                    {catalogBusy === selectedCatalog.slug
                      ? 'Adding…'
                      : selectedCatalog.auth_hint === 'oauth'
                        ? 'Add & sign in'
                        : `Add ${selectedCatalog.name}`}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    type="search"
                    value={catSearch}
                    onChange={(ev) => setCatSearch(ev.target.value)}
                    placeholder="Search 20 official connectors…"
                    aria-label="Search connector catalog"
                    className="h-8 w-full rounded-[7px] border border-line bg-surface pl-8 pr-3 text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCatCategory('all')}
                    className={`rounded-full px-2.5 py-0.5 text-[12px] transition-colors ${
                      catCategory === 'all'
                        ? 'bg-active font-medium text-ink'
                        : 'text-ink-muted hover:bg-hover hover:text-ink'
                    }`}
                  >
                    All ({catalog.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatCategory(cat)}
                      className={`rounded-full px-2.5 py-0.5 text-[12px] transition-colors ${
                        catCategory === cat
                          ? 'bg-active font-medium text-ink'
                          : 'text-ink-muted hover:bg-hover hover:text-ink'
                      }`}
                    >
                      {formatCategoryLabel(cat)}
                    </button>
                  ))}
                </div>

                <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                  {filteredCatalog.map((connector) => {
                    const needsSetup =
                      connector.needs_folder_picker ||
                      connector.auth_hint === 'api_key' ||
                      connector.already_configured;
                    return (
                      <div
                        key={connector.slug}
                        className="flex flex-col justify-between gap-2.5 rounded-[8px] border border-line-subtle bg-surface p-3 transition-colors hover:border-line"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-line-subtle bg-elevated">
                            <IntegrationIcon
                              slug={connector.icon_slug}
                              transportKind={connector.transport_kind}
                              size={14}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-medium text-ink">
                                {connector.name}
                              </span>
                              {connector.already_configured && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-ok-bg px-1.5 py-0.5 text-[10.5px] font-medium text-ok">
                                  <Check size={10} aria-hidden="true" />
                                  Added
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-muted">
                              {connector.description}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11.5px] text-ink-muted">
                            {formatAuthHint(connector.auth_hint)} ·{' '}
                            {connector.transport_kind === 'http' ? 'Remote' : 'Local'}
                          </span>
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={catalogBusy === connector.slug}
                            onClick={() => {
                              if (needsSetup) {
                                setSelectedCatalog(connector);
                                setCatalogAccountLabel('');
                                setCatalogFolder('');
                                setCatalogApiKey('');
                              } else {
                                void handleCatalogAdd(connector);
                              }
                            }}
                          >
                            {catalogBusy === connector.slug
                              ? 'Adding…'
                              : connector.already_configured
                                ? 'Add account…'
                                : connector.auth_hint === 'oauth'
                                  ? 'Add & sign in'
                                  : needsSetup
                                    ? 'Configure…'
                                    : 'Add'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: IMPORT FROM AI APPS */}
        {tab === 'import' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] text-ink-muted">
                Imported servers start paused until you enable them. Original app files stay untouched.
              </p>
              {totalPendingImportCount > 0 && (
                <Button
                  variant="primary"
                  size="xs"
                  disabled={importingSlug !== null}
                  onClick={() => void handleImportAll()}
                >
                  <Download size={12} aria-hidden="true" />
                  <span>Import all ({totalPendingImportCount})</span>
                </Button>
              )}
            </div>

            <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-0.5">
              {clientsWithImportable.map((client) => {
                const pending = client.importable_servers.filter((s) => !s.already_imported);
                return (
                  <div
                    key={client.slug}
                    className="rounded-[8px] border border-line-subtle bg-surface p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ClientIcon slug={client.slug} size={15} />
                        <span className="text-[13px] font-medium text-ink">{client.label}</span>
                        <span className="truncate font-mono text-[11.5px] text-ink-muted">
                          {client.primary_path}
                        </span>
                      </div>
                      {pending.length > 0 && (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={importingSlug !== null}
                          onClick={() =>
                            void handleImportClient(
                              client.slug,
                              pending.map((s) => s.id),
                            )
                          }
                        >
                          Import ({pending.length})
                        </Button>
                      )}
                    </div>

                    {/* Show ALL warnings verbatim */}
                    {client.warnings.length > 0 && (
                      <div className="space-y-1 rounded-[6px] bg-warn-bg/50 px-2.5 py-2 text-[12px] text-warn">
                        {client.warnings.map((w, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {client.importable_servers.length === 0 ? (
                      <div className="text-[12px] text-ink-muted">
                        No standalone MCP servers found in this config.
                      </div>
                    ) : (
                      <div className="divide-y divide-line-subtle rounded-[6px] border border-line-subtle bg-elevated/60">
                        {client.importable_servers.map((srv) => (
                          <div
                            key={`${srv.source_path}:${srv.id}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 text-[12px]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-ink">{srv.name}</span>
                                {srv.already_imported && (
                                  <span className="rounded-full bg-ok-bg px-1.5 py-0.5 text-[10.5px] font-medium text-ok">
                                    Already imported
                                  </span>
                                )}
                                {srv.workspace_bound && (
                                  <span className="rounded-full bg-warn-bg px-1.5 py-0.5 text-[10.5px] font-medium text-warn">
                                    Workspace-scoped
                                  </span>
                                )}
                              </div>
                              <div className="truncate font-mono text-[11.5px] text-ink-muted">
                                {srv.target}
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="xs"
                              disabled={srv.already_imported || importingSlug !== null}
                              onClick={() => void handleImportClient(client.slug, [srv.id])}
                            >
                              {srv.already_imported ? 'Imported' : 'Import'}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: CUSTOM URL OR COMMAND */}
        {tab === 'custom' && (
          <form onSubmit={(ev) => void handleCustomSubmit(ev)} className="space-y-3.5">
            <div>
              <label
                htmlFor="custom-smart-input"
                className="mb-1 block text-[12px] font-medium text-ink-secondary"
              >
                Server URL or shell command
              </label>
              <input
                id="custom-smart-input"
                type="text"
                autoFocus
                value={rawTarget}
                onChange={(ev) => handleSmartInputChange(ev.target.value)}
                placeholder="https://mcp.linear.app/mcp  or  npx -y @modelcontextprotocol/server-filesystem ~/Projects"
                className="h-9 w-full rounded-[7px] border border-line bg-surface px-3 font-mono text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  {transportKind === 'http' ? (
                    <>
                      <Globe size={12} aria-hidden="true" />
                      <span>Remote HTTP server</span>
                    </>
                  ) : (
                    <>
                      <Terminal size={12} aria-hidden="true" />
                      <span>Local stdio command (auto-split into command + arguments)</span>
                    </>
                  )}
                </span>
                {probing && <span>Checking endpoint…</span>}
              </div>
            </div>

            {probeResult && (
              <div className="flex items-start gap-2 rounded-[7px] border border-line-subtle bg-surface px-3 py-2 text-[12px]">
                {probeResult.requires_oauth ? (
                  <KeyRound size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                )}
                <div className="text-ink-secondary">
                  <span className="font-medium text-ink">
                    {probeResult.requires_oauth ? 'OAuth detected' : 'Endpoint reachable'}
                  </span>
                  {probeResult.message ? ` — ${probeResult.message}` : ''}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="custom-name-input"
                  className="mb-1 block text-[12px] font-medium text-ink-secondary"
                >
                  Display name
                </label>
                <input
                  id="custom-name-input"
                  type="text"
                  value={displayName}
                  onChange={(ev) => {
                    setDisplayName(ev.target.value);
                    setNameEdited(true);
                  }}
                  placeholder="Linear"
                  className="h-8 w-full rounded-[6px] border border-line bg-surface px-2.5 text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
                />
              </div>

              {transportKind === 'stdio' ? (
                <div>
                  <label
                    htmlFor="custom-args-input"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Arguments
                  </label>
                  <input
                    id="custom-args-input"
                    type="text"
                    value={argsText}
                    onChange={(ev) => setArgsText(ev.target.value)}
                    placeholder="-y @modelcontextprotocol/server-filesystem ~/Projects"
                    className="h-8 w-full rounded-[6px] border border-line bg-surface px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="custom-account-input"
                    className="mb-1 block text-[12px] font-medium text-ink-secondary"
                  >
                    Account label (optional)
                  </label>
                  <input
                    id="custom-account-input"
                    type="text"
                    value={accountLabel}
                    onChange={(ev) => setAccountLabel(ev.target.value)}
                    placeholder="Personal or Work"
                    className="h-8 w-full rounded-[6px] border border-line bg-surface px-2.5 text-[12.5px] text-ink focus:border-line-strong focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Advanced disclosure hiding Server ID and Tool prefix */}
            <div className="rounded-[7px] border border-line-subtle bg-surface/60">
              <button
                type="button"
                onClick={() => setAdvancedOpen((prev) => !prev)}
                aria-expanded={advancedOpen}
                className="flex w-full items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-ink-secondary hover:text-ink"
              >
                {advancedOpen ? (
                  <ChevronDown size={13} aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} aria-hidden="true" />
                )}
                <span>Advanced (Server ID, tool prefix{transportKind === 'stdio' ? ', working folder' : ''})</span>
              </button>
              {advancedOpen && (
                <div className="grid grid-cols-1 gap-3 border-t border-line-subtle p-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="custom-id-input"
                      className="mb-1 block text-[11.5px] text-ink-muted"
                    >
                      Server ID
                    </label>
                    <input
                      id="custom-id-input"
                      type="text"
                      value={serverId}
                      onChange={(ev) => setServerId(ev.target.value)}
                      className="h-8 w-full rounded-[6px] border border-line bg-elevated px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-prefix-input"
                      className="mb-1 block text-[11.5px] text-ink-muted"
                    >
                      Tool prefix
                    </label>
                    <input
                      id="custom-prefix-input"
                      type="text"
                      value={toolPrefix}
                      onChange={(ev) => setToolPrefix(ev.target.value)}
                      className="h-8 w-full rounded-[6px] border border-line bg-elevated px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                    />
                  </div>
                  {transportKind === 'stdio' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="custom-cwd-input"
                        className="mb-1 block text-[11.5px] text-ink-muted"
                      >
                        Working folder
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="custom-cwd-input"
                          type="text"
                          value={cwdValue}
                          onChange={(ev) => setCwdValue(ev.target.value)}
                          placeholder="Optional directory"
                          className="h-8 flex-1 rounded-[6px] border border-line bg-elevated px-2.5 font-mono text-[12px] text-ink focus:border-line-strong focus:outline-none"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handlePickFolderFor('custom')}
                        >
                          <FolderOpen size={13} aria-hidden="true" />
                          <span>Browse…</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {testResult && (
              <div
                className={`rounded-[7px] border px-3 py-2 text-[12px] ${
                  testResult.ok
                    ? 'border-line bg-ok-bg/40 text-ink'
                    : 'border-line bg-err-bg/40 text-err'
                }`}
              >
                <div className="font-medium">
                  {testResult.message}{' '}
                  <span className="font-normal text-ink-muted tabular-nums">
                    ({formatLatencyUs(testResult.latency_us)})
                  </span>
                </div>
                {testResult.suggested_fix && (
                  <div className="mt-0.5 text-ink-secondary">{testResult.suggested_fix}</div>
                )}
              </div>
            )}

            {customError && (
              <div role="alert" className="rounded-[7px] bg-err-bg px-3 py-2 text-[12px] text-err">
                {customError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                disabled={testing || submitting || rawTarget.trim().length === 0}
                onClick={() => void handleTestCustom()}
              >
                {testing ? 'Testing…' : 'Test connection'}
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={closeAddModal}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submitting || rawTarget.trim().length === 0}
                >
                  {submitting
                    ? 'Adding…'
                    : probeResult?.requires_oauth || testResult?.status === 'needs_auth'
                      ? 'Add & sign in'
                      : 'Add connection'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </DialogShell>
  );
}
