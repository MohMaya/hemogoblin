import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Globe,
  KeyRound,
  Plus,
  Terminal,
} from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { buildCatalogSetup, isAwsProfile, catalogAuthSummary, catalogCredentialLabel, catalogConnectionName, catalogEndpointLabel, catalogUsesOAuth, searchCatalog, googleServiceEndpoint } from '../lib/catalogSetup';
import {
  CATALOG_FILTER_GROUPS,
  catalogCategoryToGroup,
  deriveAccountToolPrefix,
  formatLatencyUs,
  joinShellArguments,
  pluralize,
  shortenHomePath,
  smartParseServerInput,
  splitShellArguments,
  type CatalogFilterGroup,
} from '../lib/format';
import {
  isInteractiveEventTarget,
  stepCatalogIndex,
  stepLinearIndex,
} from '../lib/keyboardNav';
import { EASE_CONTENT, SPRING_PILL } from '../lib/motion';
import { isEditableEventTarget } from '../lib/selectors';
import { useAppStore, type AddModalTab } from '../lib/store';
import type {
  CatalogConnector,
  ProbeUrlResult,
  ServerTransportInput,
  TestServerConnectionResult,
} from '../types/protocol';
import { emptyGoogleSetup, gmailEndpoint, needsGoogleClient } from '../lib/googleSetup';
import { GoogleOAuthFields } from './GoogleOAuthFields';
import { Button } from './ui/Button';
import { ClientIcon, IntegrationIcon } from './ui/BrandMark';
import { DialogShell } from './ui/DialogShell';
import { KbdShortcut } from './ui/Kbd';
import { SearchField, TextField } from './ui/TextField';
import { AppTooltip } from './ui/Tooltip';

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
  const catSearchRef = useRef<HTMLInputElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const catalogAccountRef = useRef<HTMLInputElement | null>(null);
  const catalogPathRef = useRef<HTMLInputElement | null>(null);
  const catalogApiKeyRef = useRef<HTMLInputElement | null>(null);
  const catalogItemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const catalogNavSourceRef = useRef<'keyboard' | 'pointer'>('keyboard');
  const importItemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const importNavSourceRef = useRef<'keyboard' | 'pointer'>('keyboard');

  // Catalog tab state
  const [catSearch, setCatSearch] = useState('');
  const [catGroup, setCatGroup] = useState<CatalogFilterGroup>('all');
  const [activeCatalogIndex, setActiveCatalogIndex] = useState(0);
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogConnector | null>(null);
  const [catalogAccountLabel, setCatalogAccountLabel] = useState('');
  const [catalogPath, setCatalogPath] = useState('');
  const [catalogEndpoint, setCatalogEndpoint] = useState('');
  const [catalogApiKey, setCatalogApiKey] = useState('');
  const [google, setGoogle] = useState(emptyGoogleSetup);
  const [useToken, setUseToken] = useState(false);
  const [awsProfile, setAwsProfile] = useState('default');
  const catalogOAuth = selectedCatalog && catalogUsesOAuth(selectedCatalog, catalogEndpoint) && !useToken;
  const [catalogBusy, setCatalogBusy] = useState(false);
  const catalogRequestRef = useRef(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const catalogChoosesFile = Boolean(selectedCatalog?.file_arg_placeholder);
  const catalogSetup = selectedCatalog
    ? buildCatalogSetup(selectedCatalog, catalogPath, catalogApiKey, catalogAccountLabel, catalogEndpoint, { useToken, google, awsProfile })
    : null;

  const previewArgs = catalogSetup?.transport.kind === 'stdio'
    ? catalogSetup.transport.args
    : selectedCatalog?.default_args;

  // Import tab state
  const [importingSlug, setImportingSlug] = useState<string | null>(null);
  const [activeImportIndex, setActiveImportIndex] = useState(0);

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
      setCatSearch('');
      setCatGroup('all');
      setActiveCatalogIndex(0);
      setActiveImportIndex(0);
      setSelectedCatalog(null);
      setCatalogAccountLabel('');
      setCatalogPath('');
      setCatalogEndpoint('');
      setCatalogApiKey('');
      setCatalogError(null);
      setCustomError(null);
      setTestResult(null);
    }
  }, [addModalOpen, addModalTab]);

  useEffect(() => {
    if (!addModalOpen) return;
    if (tab === 'catalog' && selectedCatalog === null) {
      const raf = requestAnimationFrame(() => catSearchRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    if (tab === 'catalog' && selectedCatalog !== null) {
      const raf = requestAnimationFrame(() => {
        if (selectedCatalog.already_configured) {
          catalogAccountRef.current?.focus();
        } else if (catalogChoosesFile || selectedCatalog.needs_folder_picker) {
          catalogPathRef.current?.focus();
        } else if (selectedCatalog.auth_hint === 'api_key') {
          catalogApiKeyRef.current?.focus();
        } else {
          catalogAccountRef.current?.focus();
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    if (tab === 'custom') {
      const raf = requestAnimationFrame(() => customInputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [addModalOpen, tab, selectedCatalog, catalogChoosesFile]);

  useEffect(() => {
    setActiveCatalogIndex(0);
    catalogNavSourceRef.current = 'keyboard';
  }, [addModalOpen, catSearch, catGroup]);

  useEffect(() => {
    if (addModalOpen && tab === 'import') {
      setActiveImportIndex(0);
      importNavSourceRef.current = 'keyboard';
    }
  }, [addModalOpen, tab]);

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

  const filteredCatalog = useMemo(() => {
    const group = catalog.filter((c) => catGroup === 'all' || catalogCategoryToGroup(c.category) === catGroup);
    return searchCatalog(group, catSearch);
  }, [catalog, catSearch, catGroup]);

  // Keep search results in relevance order, including already configured services.
  const searching = catSearch.trim().length > 0;
  const availableConnectors = useMemo(
    () => searching ? filteredCatalog : filteredCatalog.filter((c) => !c.already_configured),
    [filteredCatalog, searching],
  );

  const connectedConnectors = useMemo(
    () => searching ? [] : filteredCatalog.filter((c) => c.already_configured),
    [filteredCatalog, searching],
  );

  const allCatalogItems = useMemo(
    () => [...availableConnectors, ...connectedConnectors],
    [availableConnectors, connectedConnectors],
  );

  const safeCatalogIndex =
    allCatalogItems.length === 0
      ? -1
      : Math.min(activeCatalogIndex, allCatalogItems.length - 1);

  useEffect(() => {
    if (!addModalOpen || tab !== 'catalog' || selectedCatalog !== null) return;
    if (catalogNavSourceRef.current !== 'keyboard' || safeCatalogIndex < 0) return;
    const item = allCatalogItems[safeCatalogIndex];
    if (!item) return;
    catalogItemRefs.current.get(item.slug)?.scrollIntoView({ block: 'nearest' });
  }, [addModalOpen, tab, selectedCatalog, safeCatalogIndex, allCatalogItems]);

  const clientsWithImportable = useMemo(
    () => clients.filter((c) => c.found || c.importable_servers.length > 0),
    [clients],
  );

  const pendingImportRows = useMemo(
    () =>
      clientsWithImportable.flatMap((c) =>
        c.importable_servers
          .filter((s) => !s.already_imported)
          .map((s) => ({
            key: `${c.slug}:${s.source_path}:${s.id}`,
            clientSlug: c.slug,
            serverId: s.id,
          })),
      ),
    [clientsWithImportable],
  );

  const safeImportIndex =
    pendingImportRows.length === 0
      ? -1
      : Math.min(activeImportIndex, pendingImportRows.length - 1);

  useEffect(() => {
    if (!addModalOpen || tab !== 'import') return;
    if (importNavSourceRef.current !== 'keyboard' || safeImportIndex < 0) return;
    const row = pendingImportRows[safeImportIndex];
    if (!row) return;
    importItemRefs.current.get(row.key)?.scrollIntoView({ block: 'nearest' });
  }, [addModalOpen, tab, safeImportIndex, pendingImportRows]);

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
      setArgsText(joinShellArguments(parsed.args));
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

  const handlePickPathFor = async (target: 'catalog' | 'custom') => {
    const chooseFile = target === 'catalog' && catalogChoosesFile;
    const title = target === 'custom' ? 'Choose working directory'
      : chooseFile ? 'Choose database file' : 'Choose allowed folder';
    try {
      const res = await rpc.call('pick_folder', chooseFile ? { title, choose_file: true } : { title });
      if (!res.cancelled && res.path) {
        if (target === 'catalog') setCatalogPath(res.path);
        else setCwdValue(res.path);
      }
    } catch (err) {
      if (target === 'catalog') {
        const item = chooseFile ? 'file' : 'folder';
        setCatalogError(`Could not open the ${item} picker. Enter the full ${item} path or try again.`);
      } else {
        reportError(err, 'Could not open folder picker.');
      }
    }
  };

  const handleCatalogSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!catalogSetup || catalogRequestRef.current) return;
    catalogRequestRef.current = true;
    setCatalogBusy(true);
    setCatalogError(null);

    try {
      const res = await rpc.call('add_server', catalogSetup);
      await refreshAll();
      const title = catalogSetup.account
        ? `${catalogSetup.name} · ${catalogSetup.account}`
        : catalogSetup.name;
      showToast(`Added ${title}`, { tone: 'ok', undoAvailable: Boolean(res.undo_label) });
      setCatalogApiKey('');
      closeAddModal();
      openConnection(res.server_id, 'accounts');
    } catch {
      setCatalogError(`Could not add ${catalogSetup.name}. Try again or check the setup guide.`);
    } finally {
      catalogRequestRef.current = false;
      setCatalogBusy(false);
    }
  };

  const openCatalogDocs = async (connector: CatalogConnector) => {
    setCatalogError(null);
    try {
      const result = await rpc.call('open_external', { url: connector.docs_url });
      if (result.opened) return;
    } catch {
      // The guide URL is available in the error so it can be copied.
    }
    setCatalogError(`Could not open the setup guide. Open ${connector.docs_url} in your browser.`);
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

  const activateCatalogConnector = (connector: CatalogConnector) => {
    if (catalogRequestRef.current) return;
    setSelectedCatalog(connector);
    setUseToken(false);
    setAwsProfile('default');
    setGoogle(emptyGoogleSetup);
    setCatalogAccountLabel('');
    setCatalogPath('');
    setCatalogEndpoint(googleServiceEndpoint(connector, catSearch));
    setCatalogApiKey('');
    setCatalogError(null);
  };

  const leaveCatalogSetup = () => {
    if (catalogRequestRef.current) return;
    setSelectedCatalog(null);
    setCatalogApiKey('');
    setCatalogError(null);
  };

  const handleCatalogKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (tab !== 'catalog' || ev.nativeEvent.isComposing) return;
    if (selectedCatalog !== null) {
      if (ev.key === 'Enter' && ev.repeat) ev.preventDefault();
      return;
    }
    const inSearchInput = ev.target === catSearchRef.current;

    if (
      ev.key === 'ArrowDown' ||
      ev.key === 'ArrowUp' ||
      ev.key === 'ArrowLeft' ||
      ev.key === 'ArrowRight'
    ) {
      if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && inSearchInput && catSearch.length > 0) {
        return;
      }
      if (allCatalogItems.length === 0) return;
      const columns = typeof window !== 'undefined' && window.innerWidth < 640 ? 1 : 2;
      const linearOnly = catSearch.trim().length > 0;
      const next = stepCatalogIndex({
        currentIndex: safeCatalogIndex,
        key: ev.key,
        availableCount: availableConnectors.length,
        connectedCount: connectedConnectors.length,
        columns,
        linearOnly,
      });
      if (
        next !== safeCatalogIndex ||
        ev.key === 'ArrowDown' ||
        ev.key === 'ArrowUp' ||
        (!linearOnly && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight'))
      ) {
        ev.preventDefault();
        catalogNavSourceRef.current = 'keyboard';
        setActiveCatalogIndex(next);
      }
      return;
    }

    if (ev.key === 'Enter' && !ev.repeat && safeCatalogIndex >= 0) {
      if (inSearchInput || !isInteractiveEventTarget(ev.target)) {
        ev.preventDefault();
        const target = allCatalogItems[safeCatalogIndex];
        if (target) activateCatalogConnector(target);
      }
    }
  };

  useEffect(() => {
    if (!addModalOpen || tab !== 'import') return;
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (isEditableEventTarget(ev.target)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (pendingImportRows.length === 0) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        importNavSourceRef.current = 'keyboard';
        setActiveImportIndex((cur) =>
          stepLinearIndex(
            Math.min(cur, pendingImportRows.length - 1),
            ev.key === 'ArrowDown' ? 1 : -1,
            pendingImportRows.length,
          ),
        );
        return;
      }
      if (
        ev.key === 'Enter' &&
        safeImportIndex >= 0 &&
        importingSlug === null &&
        !isInteractiveEventTarget(ev.target)
      ) {
        const target = pendingImportRows[safeImportIndex];
        if (target) {
          ev.preventDefault();
          void handleImportClient(target.clientSlug, [target.serverId]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addModalOpen, tab, pendingImportRows, safeImportIndex, importingSlug]);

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
        if (!open && !catalogRequestRef.current) closeAddModal();
      }}
      onEscapeKey={() => {
        if (tab === 'catalog' && selectedCatalog !== null) {
          leaveCatalogSetup();
          return true;
        }
        if (tab === 'catalog' && catSearch.length > 0) {
          setCatSearch('');
          catSearchRef.current?.focus();
          return true;
        }
        if (tab === 'catalog' && catGroup !== 'all') {
          setCatGroup('all');
          catSearchRef.current?.focus();
          return true;
        }
        return false;
      }}
      title="Add connection"
      description="Browse connectors, import from an AI app, or configure a custom server."
      widthClass="max-w-[720px]"
      heightClass="h-[min(640px,84vh)]"
      initialFocus={tab === 'catalog' ? catSearchRef : tab === 'custom' ? customInputRef : undefined}
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-4"
      footerClassName="flex items-center justify-between gap-3 border-t border-line-subtle bg-surface/60 px-5 py-2 type-caption text-ink-muted"
      footer={
        tab === 'catalog' && selectedCatalog ? (
          <>
            {catalogSetup && !catalogBusy && (
              <span className="inline-flex items-center gap-1.5">
                <KbdShortcut shortcut="↵" variant="compact" />
                <span>
                  {catalogOAuth ? 'Add & sign in' : `Add ${selectedCatalog.name}`}
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <KbdShortcut shortcut="Esc" variant="compact" />
              <span>Back</span>
            </span>
          </>
        ) : tab === 'catalog' ? (
          <>
            <span className="inline-flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <KbdShortcut shortcut="↑↓" variant="compact" />
                {catSearch.length === 0 && <KbdShortcut shortcut="←→" variant="compact" />}
                <span>Navigate</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <KbdShortcut shortcut="↵" variant="compact" />
                <span>Select</span>
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <KbdShortcut shortcut="Esc" variant="compact" />
              <span>
                {catSearch.length > 0 ? 'Clear' : catGroup !== 'all' ? 'Reset filter' : 'Close'}
              </span>
            </span>
          </>
        ) : tab === 'import' ? (
          <>
            <span className="inline-flex items-center gap-3">
              {pendingImportRows.length > 0 && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <KbdShortcut shortcut="↑↓" variant="compact" />
                    <span>Navigate</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <KbdShortcut shortcut="↵" variant="compact" />
                    <span>Import</span>
                  </span>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <KbdShortcut shortcut="Esc" variant="compact" />
              <span>Close</span>
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <KbdShortcut shortcut="↵" variant="compact" />
              <span>Add connection</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <KbdShortcut shortcut="Esc" variant="compact" />
              <span>Close</span>
            </span>
          </>
        )
      }
    >
      <LayoutGroup id="add-connection-modal">
        <div className="flex min-h-0 flex-1 flex-col space-y-4">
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
                className="inline-flex shrink-0 self-start rounded-[8px] border border-line bg-surface p-0.5"
              >
                {modalTabs.map((item) => {
                  const selected = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={catalogBusy}
                      onClick={() => setTab(item.id)}
                      className={`relative rounded-[6px] px-3 py-1.5 type-meta font-medium transition-colors ${
                        selected ? 'text-ink' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="add-modal-tab"
                          aria-hidden="true"
                          transition={SPRING_PILL}
                          className="absolute inset-0 rounded-[6px] bg-elevated shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          <div className="flex min-h-0 flex-1 flex-col">
            {/* TAB 1: CONNECTOR CATALOG */}
            {tab === 'catalog' && (
              <div
                onKeyDown={handleCatalogKeyDown}
                className="flex min-h-0 flex-1 flex-col space-y-3.5"
              >
                {selectedCatalog ? (
                  <motion.div
                    key={`setup:${selectedCatalog.slug}`}
                    initial={{ opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={EASE_CONTENT}
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] pr-1"
                  >
                    <form onSubmit={(event) => void handleCatalogSubmit(event)} className="space-y-3 rounded-[9px] border border-line bg-surface p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-line bg-elevated">
                            <IntegrationIcon
                              slug={selectedCatalog.icon_slug}
                              transportKind={selectedCatalog.transport_kind}
                              size={18}
                            />
                          </div>
                          <div>
                            <div className="type-body font-semibold text-ink">
                              {selectedCatalog.already_configured
                                ? `Add another ${selectedCatalog.name} account`
                                : `Set up ${selectedCatalog.name}`}
                            </div>
                            <div className="type-meta text-ink-muted">{selectedCatalog.description}</div>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={catalogBusy}
                          onClick={leaveCatalogSetup}
                        >
                          Back
                        </Button>
                      </div>

                      <div id="catalog-setup-guidance" className="space-y-1 type-meta text-ink-secondary">
                        {!selectedCatalog.official && <p>Third-party server.</p>}
                        {selectedCatalog.setup_hint && <p>{selectedCatalog.setup_hint}</p>}
                        {selectedCatalog.transport_kind === 'stdio' && previewArgs && (selectedCatalog.slug !== 'aws-local' || catalogSetup) && (
                          <p>
                            Adding this connector can run{' '}
                            <code className="break-words font-mono">
                              {[selectedCatalog.default_command, ...previewArgs].join(' ')}
                            </code>{' '}
                            on your computer.
                          </p>
                        )}
                        {catalogOAuth && !selectedCatalog.sign_in_verified && (
                          <p>Sign-in is in preview. {needsGoogleClient(selectedCatalog.slug)
                            ? 'Use a Google OAuth client you control.'
                            : selectedCatalog.name + ' may decline Hemogoblin’s registration.'}</p>
                        )}
                        {catalogOAuth && (
                          <p>
                            {rpc.transportKind === 'native'
                              ? 'Finish sign-in in your browser. To try again, choose Sign in on the Overview tab.'
                              : 'After adding, choose Copy sign-in link on the Overview tab and open the link in your browser.'}
                          </p>
                        )}
                        {/^https?:\/\//i.test(selectedCatalog.docs_url) && (
                          rpc.transportKind === 'native' ? (
                            <Button variant="ghost" size="xs" onClick={() => void openCatalogDocs(selectedCatalog)}>
                              Open setup guide
                            </Button>
                          ) : (
                            <a
                              href={selectedCatalog.docs_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium underline"
                            >
                              Open setup guide
                            </a>
                          )
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="catalog-account-input"
                          className="mb-1 block type-meta font-medium text-ink-secondary"
                        >
                          Account label {selectedCatalog.already_configured ? '(recommended)' : '(optional)'}
                        </label>
                        <TextField
                          ref={catalogAccountRef}
                          id="catalog-account-input"
                          aria-describedby="catalog-setup-guidance"
                          size="md"
                          autoFocus={selectedCatalog.already_configured}
                          value={catalogAccountLabel}
                          onChange={(ev) => setCatalogAccountLabel(ev.target.value)}
                          placeholder="Personal or Work"
                        />
                        {catalogAccountLabel.trim().length > 0 && (
                          <div className="mt-1 type-caption text-ink-muted">
                            Tools will appear as{' '}
                            <span className="font-mono text-ink-secondary">
                              {deriveAccountToolPrefix(
                                catalogConnectionName(selectedCatalog, catalogEndpoint),
                                catalogAccountLabel,
                                selectedCatalog.slug,
                              )}
                              __*
                            </span>
                          </div>
                        )}
                      </div>

                      {selectedCatalog.slug === 'aws-local' && (
                        <div>
                          <label htmlFor="aws-profile" className="mb-1 block type-meta font-medium text-ink-secondary">
                            AWS CLI profile (required)
                          </label>
                          <TextField
                            id="aws-profile"
                            size="md"
                            mono
                            required
                            autoComplete="off"
                            value={awsProfile}
                            onChange={(event) => setAwsProfile(event.target.value)}
                            aria-invalid={!isAwsProfile(awsProfile.trim())}
                            aria-describedby="aws-profile-help"
                          />
                          <p id="aws-profile-help" className="mt-1 type-caption text-ink-muted">
                            {isAwsProfile(awsProfile.trim())
                              ? 'Run aws configure list-profiles to find a profile. Hemogoblin ignores the shell’s AWS_PROFILE.'
                              : 'Enter one profile name, for example team-readonly.'}
                          </p>
                        </div>
                      )}

                      {(selectedCatalog.endpoints?.length ?? 0) > 0 && (
                        <div>
                          <label htmlFor="catalog-endpoint" className="mb-1 block type-meta font-medium text-ink-secondary">
                            {catalogEndpointLabel(selectedCatalog.slug)}
                          </label>
                          <select
                            id="catalog-endpoint"
                            value={catalogEndpoint || selectedCatalog.endpoints[0]?.url}
                            onChange={(event) => {
                              setCatalogEndpoint(event.target.value);
                              if (selectedCatalog.slug === 'parallel') setCatalogApiKey('');
                              if (google.createDrafts) setGoogle({ ...google, createDrafts: false });
                            }}
                            className="h-8 w-full rounded-[7px] border border-line bg-elevated px-2 type-meta text-ink"
                          >
                            {selectedCatalog.endpoints.map((endpoint) => (
                              <option key={endpoint.url} value={endpoint.url}>{endpoint.label}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      {(catalogChoosesFile || selectedCatalog.needs_folder_picker) && (
                        <div>
                          <label
                            htmlFor="catalog-path-input"
                            className="mb-1 block type-meta font-medium text-ink-secondary"
                          >
                            {catalogChoosesFile ? 'Database file' : selectedCatalog.folder_env ? 'Storage folder' : 'Folder'} (required)
                          </label>
                          <div className="flex gap-2">
                            <TextField
                              ref={catalogPathRef}
                              id="catalog-path-input"
                              aria-describedby="catalog-setup-guidance"
                              size="md"
                              mono
                              containerClassName="flex-1"
                              value={catalogPath}
                              onChange={(ev) => setCatalogPath(ev.target.value)}
                              placeholder={catalogChoosesFile ? '/Users/you/data.sqlite' : '/Users/you/Projects'}
                            />
                            {rpc.transportKind !== 'http' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void handlePickPathFor('catalog')}
                              >
                                <FolderOpen size={13} aria-hidden="true" />
                                <span>{catalogChoosesFile ? 'Choose file…' : 'Choose folder…'}</span>
                              </Button>
                            )}
                          </div>
                          {catalogPath.length > 0 && !catalogPath.startsWith('/') && (
                            <p className="mt-1 type-caption text-err">Enter an absolute path starting with /.</p>
                          )}
                        </div>
                      )}

                      {(catalogEndpoint || selectedCatalog.default_url) === gmailEndpoint && (
                        <div>
                          <label htmlFor="gmail-access" className="mb-1 block type-meta font-medium text-ink-secondary">
                            Gmail access
                          </label>
                          <select
                            id="gmail-access"
                            value={google.createDrafts ? 'drafts' : 'read'}
                            onChange={(event) => setGoogle({ ...google, createDrafts: event.target.value === 'drafts' })}
                            className="h-8 w-full rounded-[7px] border border-line bg-elevated px-2 type-meta text-ink"
                          >
                            <option value="read">Read only</option>
                            <option value="drafts">Read and create drafts</option>
                          </select>
                        </div>
                      )}
                      {needsGoogleClient(selectedCatalog.slug) && (
                        <GoogleOAuthFields setup={google} onChange={setGoogle} quotaProject={selectedCatalog.slug === 'gcp'} />
                      )}

                      {selectedCatalog.auth_hint === 'oauth' && selectedCatalog.auth_header && (
                        <div>
                          <label htmlFor="catalog-auth" className="mb-1 block type-meta font-medium text-ink-secondary">
                            Authentication
                          </label>
                          <select
                            id="catalog-auth"
                            value={useToken ? 'token' : 'oauth'}
                            onChange={(event) => {
                              setUseToken(event.target.value === 'token');
                              setCatalogApiKey('');
                            }}
                            className="h-8 w-full rounded-[7px] border border-line bg-elevated px-2 type-meta text-ink"
                          >
                            <option value="oauth">Sign in with {selectedCatalog.name}</option>
                            <option value="token">{catalogCredentialLabel(selectedCatalog)}</option>
                          </select>
                        </div>
                      )}

                      {!catalogOAuth && (selectedCatalog.auth_hint === 'api_key' || useToken) && (
                        <div>
                          <label
                            htmlFor="catalog-apikey-input"
                            className="mb-1 block type-meta font-medium text-ink-secondary"
                          >
                            {catalogCredentialLabel(selectedCatalog)}
                            {selectedCatalog.credential_required || useToken ? ' (required)' : ' (optional)'}
                          </label>
                          <TextField
                            ref={catalogApiKeyRef}
                            id="catalog-apikey-input"
                            aria-describedby="catalog-credential-storage"
                            type="password"
                            size="md"
                            mono
                            value={catalogApiKey}
                            onChange={(ev) => setCatalogApiKey(ev.target.value)}
                            autoComplete="off"
                          />
                          <p id="catalog-credential-storage" className="mt-1 type-caption text-ink-muted">
                            Stored in plain text in your private local config file.
                          </p>
                        </div>
                      )}

                      {catalogError && (
                        <p role="alert" className="break-words rounded-[7px] bg-err-bg px-3 py-2 type-meta text-err">
                          {catalogError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button variant="secondary" size="sm" disabled={catalogBusy} onClick={leaveCatalogSetup}>
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          type="submit"
                          disabled={catalogBusy || !catalogSetup}
                        >
                          <span>
                            {catalogBusy
                              ? 'Adding…'
                              : catalogOAuth
                                ? 'Add & sign in'
                                : `Add ${selectedCatalog.name}`}
                          </span>
                          {!catalogBusy && catalogSetup && (
                            <KbdShortcut shortcut="↵" variant="ghost" className="text-btn-primary-ink" />
                          )}
                        </Button>
                      </div>
                    </form>
                  </motion.div>
            ) : (
              <>
                <SearchField
                  ref={catSearchRef}
                  autoFocus
                  escapeBehavior="managed"
                  containerClassName="shrink-0"
                  size="md"
                  value={catSearch}
                  onChange={(ev) => setCatSearch(ev.target.value)}
                  onClear={() => setCatSearch('')}
                  placeholder="Search connectors…"
                  aria-label="Search connector catalog"
                />

                <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5">
                  {CATALOG_FILTER_GROUPS.map((grp) => {
                    const selected = catGroup === grp.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setCatGroup(grp.id)}
                        className={`relative shrink-0 rounded-full px-2.5 py-1 type-meta font-medium transition-colors ${
                          selected ? 'text-ink' : 'text-ink-muted hover:bg-hover hover:text-ink'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="add-catalog-filter"
                            aria-hidden="true"
                            transition={SPRING_PILL}
                            className="absolute inset-0 rounded-full bg-active"
                          />
                        )}
                        <span className="relative z-10">
                          {grp.id === 'all' ? `${grp.label} (${catalog.length})` : grp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] pr-1">
                  <div className="space-y-5">
                  {filteredCatalog.length === 0 && (
                    <div className="rounded-[9px] border border-line-subtle bg-surface px-4 py-8 text-center type-meta text-ink-muted">
                      No connectors match this filter.
                    </div>
                  )}

                  {availableConnectors.length > 0 && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {availableConnectors.map((connector, idx) => {
                        const isActive = safeCatalogIndex === idx;
                        return (
                          <div
                            key={connector.slug}
                            ref={(el) => {
                              if (el) catalogItemRefs.current.set(connector.slug, el);
                              else catalogItemRefs.current.delete(connector.slug);
                            }}
                            data-active={isActive ? 'true' : undefined}
                            onMouseEnter={() => {
                              catalogNavSourceRef.current = 'pointer';
                              setActiveCatalogIndex(idx);
                            }}
                            className={`flex flex-col justify-between gap-3 rounded-[10px] border p-3.5 transition-colors ${
                              isActive
                                ? 'border-accent/60 bg-active/45 ring-1 ring-accent/20'
                                : 'border-line bg-elevated hover:border-line-strong'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-line-subtle bg-surface">
                                <IntegrationIcon
                                  slug={connector.icon_slug}
                                  transportKind={connector.transport_kind}
                                  size={17}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate type-label font-medium text-ink">
                                  {connector.name}
                                </div>
                                <p className="mt-0.5 line-clamp-2 type-meta text-ink-muted">
                                  {connector.description}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="type-caption text-ink-muted">
                                {connector.already_configured ? 'Already configured' : catalogAuthSummary(connector)}
                              </span>
                              <Button
                                variant="primary"
                                size="xs"
                                disabled={catalogBusy}
                                onClick={() => activateCatalogConnector(connector)}
                              >
                                <span>{connector.already_configured ? 'Add account' : 'Set up'}</span>
                                {isActive && !catalogBusy && (
                                  <KbdShortcut
                                    shortcut="↵"
                                    variant="ghost"
                                    className="text-btn-primary-ink"
                                  />
                                )}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {connectedConnectors.length > 0 && (
                    <section aria-label="Already configured" className="space-y-2">
                      <div className="flex items-baseline gap-2">
                        <h3 className="type-meta font-medium text-ink-secondary">
                          Already configured
                        </h3>
                      </div>
                      <div className="space-y-1.5">
                        {connectedConnectors.map((connector, idx) => {
                          const globalIdx = availableConnectors.length + idx;
                          const isActive = safeCatalogIndex === globalIdx;
                          return (
                            <div
                              key={connector.slug}
                              ref={(el) => {
                                if (el) catalogItemRefs.current.set(connector.slug, el);
                                else catalogItemRefs.current.delete(connector.slug);
                              }}
                              data-active={isActive ? 'true' : undefined}
                              onMouseEnter={() => {
                                catalogNavSourceRef.current = 'pointer';
                                setActiveCatalogIndex(globalIdx);
                              }}
                              className={`flex items-center justify-between gap-3 rounded-[9px] border px-3.5 py-2.5 transition-colors ${
                                isActive
                                  ? 'border-accent/60 bg-active/55 ring-1 ring-accent/20'
                                  : 'border-line-subtle bg-surface/70 hover:border-line'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-line-subtle bg-elevated">
                                  <IntegrationIcon
                                    slug={connector.icon_slug}
                                    transportKind={connector.transport_kind}
                                    size={15}
                                  />
                                </div>
                                <span className="truncate type-label font-medium text-ink">
                                  {connector.name}
                                </span>
                              </div>
                              <Button
                                variant={isActive ? 'secondary' : 'ghost'}
                                size="xs"
                                disabled={catalogBusy}
                                onClick={() => activateCatalogConnector(connector)}
                                className="shrink-0 text-ink-secondary hover:text-ink"
                              >
                                <Plus size={12} aria-hidden="true" />
                                <span>Add account</span>
                                {isActive && !catalogBusy && (
                                  <KbdShortcut shortcut="↵" variant="compact" className="ml-0.5" />
                                )}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: IMPORT FROM AI APPS */}
        {tab === 'import' && (
          <div className="flex min-h-0 flex-1 flex-col space-y-3">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <p className="type-meta text-ink-muted">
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

            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] pr-1">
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
                        <span className="type-label font-medium text-ink">{client.label}</span>
                        <AppTooltip label={client.primary_path} side="top">
                          <span className="truncate font-mono type-caption text-ink-muted">
                            {shortenHomePath(client.primary_path)}
                          </span>
                        </AppTooltip>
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
                      <div className="space-y-1 rounded-[6px] bg-warn-bg/50 px-2.5 py-2 type-meta text-warn">
                        {client.warnings.map((w, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {client.importable_servers.length === 0 ? (
                      <div className="type-meta text-ink-muted">
                        No standalone MCP servers found in this config.
                      </div>
                    ) : (
                      <div className="overflow-hidden divide-y divide-line-subtle rounded-[6px] border border-line-subtle bg-elevated/60">
                        {client.importable_servers.map((srv) => {
                          const rowKey = `${client.slug}:${srv.source_path}:${srv.id}`;
                          const pendingIdx = srv.already_imported
                            ? -1
                            : pendingImportRows.findIndex((r) => r.key === rowKey);
                          const isActive = pendingIdx >= 0 && pendingIdx === safeImportIndex;
                          return (
                            <div
                              key={rowKey}
                              ref={(el) => {
                                if (el) importItemRefs.current.set(rowKey, el);
                                else importItemRefs.current.delete(rowKey);
                              }}
                              data-active={isActive ? 'true' : undefined}
                              onMouseEnter={() => {
                                if (pendingIdx >= 0) {
                                  importNavSourceRef.current = 'pointer';
                                  setActiveImportIndex(pendingIdx);
                                }
                              }}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 type-meta transition-colors ${
                                isActive ? 'bg-active/60' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-ink">{srv.name}</span>
                                  {srv.already_imported && (
                                    <span className="rounded-full bg-ok-bg px-1.5 py-0.5 type-caption font-medium text-ok">
                                      Already imported
                                    </span>
                                  )}
                                  {srv.workspace_bound && (
                                    <span className="rounded-full bg-warn-bg px-1.5 py-0.5 type-caption font-medium text-warn">
                                      Workspace-scoped
                                    </span>
                                  )}
                                </div>
                                <div className="truncate font-mono type-caption text-ink-muted">
                                  {srv.target}
                                </div>
                              </div>
                              <Button
                                variant={isActive ? 'secondary' : 'ghost'}
                                size="xs"
                                disabled={srv.already_imported || importingSlug !== null}
                                onClick={() => void handleImportClient(client.slug, [srv.id])}
                              >
                                <span>{srv.already_imported ? 'Imported' : 'Import'}</span>
                                {isActive && importingSlug === null && (
                                  <KbdShortcut shortcut="↵" variant="compact" className="ml-0.5" />
                                )}
                              </Button>
                            </div>
                          );
                        })}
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
          <form
            onSubmit={(ev) => void handleCustomSubmit(ev)}
            className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] pr-1"
          >
            <div>
              <label
                htmlFor="custom-smart-input"
                className="mb-1 block type-meta font-medium text-ink-secondary"
              >
                Server URL or shell command
              </label>
              <TextField
                ref={customInputRef}
                id="custom-smart-input"
                size="lg"
                mono
                autoFocus
                value={rawTarget}
                onChange={(ev) => handleSmartInputChange(ev.target.value)}
                placeholder="https://mcp.linear.app/mcp  or  npx -y @modelcontextprotocol/server-filesystem ~/Projects"
              />
              <div className="mt-1.5 flex items-center justify-between type-caption text-ink-muted">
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
              <div className="flex items-start gap-2 rounded-[7px] border border-line-subtle bg-surface px-3 py-2 type-meta">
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
                  className="mb-1 block type-meta font-medium text-ink-secondary"
                >
                  Display name
                </label>
                <TextField
                  id="custom-name-input"
                  size="md"
                  value={displayName}
                  onChange={(ev) => {
                    setDisplayName(ev.target.value);
                    setNameEdited(true);
                  }}
                  placeholder="Linear"
                />
              </div>

              {transportKind === 'stdio' ? (
                <div>
                  <label
                    htmlFor="custom-args-input"
                    className="mb-1 block type-meta font-medium text-ink-secondary"
                  >
                    Arguments
                  </label>
                  <TextField
                    id="custom-args-input"
                    size="md"
                    mono
                    value={argsText}
                    onChange={(ev) => setArgsText(ev.target.value)}
                    placeholder="-y @modelcontextprotocol/server-filesystem ~/Projects"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="custom-account-input"
                    className="mb-1 block type-meta font-medium text-ink-secondary"
                  >
                    Account label (optional)
                  </label>
                  <TextField
                    id="custom-account-input"
                    size="md"
                    value={accountLabel}
                    onChange={(ev) => setAccountLabel(ev.target.value)}
                    placeholder="Personal or Work"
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
                className="flex w-full items-center gap-1.5 px-3 py-2 type-meta font-medium text-ink-secondary hover:text-ink"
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
                      className="mb-1 block type-caption text-ink-muted"
                    >
                      Server ID
                    </label>
                    <TextField
                      id="custom-id-input"
                      size="md"
                      mono
                      value={serverId}
                      onChange={(ev) => setServerId(ev.target.value)}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-prefix-input"
                      className="mb-1 block type-caption text-ink-muted"
                    >
                      Tool prefix
                    </label>
                    <TextField
                      id="custom-prefix-input"
                      size="md"
                      mono
                      value={toolPrefix}
                      onChange={(ev) => setToolPrefix(ev.target.value)}
                    />
                  </div>
                  {transportKind === 'stdio' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="custom-cwd-input"
                        className="mb-1 block type-caption text-ink-muted"
                      >
                        Working folder
                      </label>
                      <div className="flex gap-2">
                        <TextField
                          id="custom-cwd-input"
                          size="md"
                          mono
                          containerClassName="flex-1"
                          value={cwdValue}
                          onChange={(ev) => setCwdValue(ev.target.value)}
                          placeholder="Optional directory"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handlePickPathFor('custom')}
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
                className={`rounded-[7px] border px-3 py-2 type-meta ${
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
              <div role="alert" className="rounded-[7px] bg-err-bg px-3 py-2 type-meta text-err">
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
        </div>
      </LayoutGroup>
    </DialogShell>
  );
}
