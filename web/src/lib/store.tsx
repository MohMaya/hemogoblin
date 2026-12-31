import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createRpcClient, type RpcClient } from './rpc';
import { copyToClipboard } from './format';
import { isEditableEventTarget, type ConnectionSelection } from './selectors';
import type {
  ActivityEntry,
  BootstrapResult,
  CatalogConnector,
  ClientInfo,
  ClientSlug,
  ConnectionGroup,
  DiagnosticsResult,
  ListToolsResult,
  NavTab,
  Profile,
  ResolvedTheme,
  ThemeMode,
} from '../types/protocol';
import { RpcClientError } from '../types/protocol';

const THEME_STORAGE_KEY = 'hemo.theme';

export interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: 'neutral' | 'ok' | 'error';
  readonly undoAvailable: boolean;
}

export type AddModalTab = 'catalog' | 'import' | 'custom';

export interface AppStoreValue {
  readonly rpc: RpcClient;
  readonly loading: boolean;
  readonly initialError: string | null;
  readonly bootstrap: BootstrapResult | null;
  readonly clients: readonly ClientInfo[];
  readonly connectionGroups: readonly ConnectionGroup[];
  readonly toolsData: ListToolsResult | null;
  readonly profiles: readonly Profile[];
  readonly activeProfile: string;
  readonly activityEntries: readonly ActivityEntry[];
  readonly activityErrorCount: number;
  readonly catalog: readonly CatalogConnector[];
  readonly diagnostics: DiagnosticsResult | null;

  readonly activeTab: NavTab;
  readonly connectionSelection: ConnectionSelection | null;
  readonly selectedConnectionSubtab: 'accounts' | 'tools' | 'settings';
  readonly expandedToolName: string | null;
  readonly themeMode: ThemeMode;
  readonly resolvedTheme: ResolvedTheme;

  readonly addModalOpen: boolean;
  readonly addModalTab: AddModalTab;
  readonly renameConnectionId: string | null;
  readonly commandPaletteOpen: boolean;
  readonly diagnosticsOpen: boolean;
  readonly connectClientSlug: ClientSlug | null;
  readonly anyOverlayOpen: boolean;
  readonly toasts: readonly ToastItem[];

  readonly setActiveTab: (tab: NavTab) => void;
  readonly openConnection: (
    serverId: string,
    subtab?: 'accounts' | 'tools' | 'settings',
  ) => void;
  readonly setSelectedConnectionSubtab: (subtab: 'accounts' | 'tools' | 'settings') => void;
  readonly openTool: (publicName: string) => void;
  readonly setExpandedToolName: (publicName: string | null) => void;
  readonly setActiveProfile: (profileName: string) => void;

  readonly openAddModal: (tab?: AddModalTab) => void;
  readonly closeAddModal: () => void;
  readonly openRenameConnection: (serverId: string) => void;
  readonly closeRenameConnection: () => void;
  readonly setCommandPaletteOpen: (open: boolean) => void;
  readonly setDiagnosticsOpen: (open: boolean) => void;
  readonly openConnectClientModal: (slug: ClientSlug | null) => void;

  readonly setThemeMode: (mode: ThemeMode) => Promise<void>;
  readonly cycleTheme: () => Promise<void>;
  readonly refreshAll: () => Promise<void>;
  readonly refreshTools: (profile?: string) => Promise<void>;
  readonly refreshDiagnostics: () => Promise<void>;
  readonly refreshActivity: () => Promise<void>;
  readonly triggerUndo: () => Promise<void>;
  readonly showToast: (
    message: string,
    opts?: { readonly tone?: 'neutral' | 'ok' | 'error'; readonly undoAvailable?: boolean },
  ) => void;
  readonly dismissToast: (id: number) => void;
  readonly reportError: (err: unknown, fallback: string) => void;
  readonly copyWithToast: (text: string, label: string) => Promise<void>;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

function applyThemeToDocument(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore restricted storage environments.
  }
  return resolved;
}

function readInitialThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    // Ignore storage read failure.
  }
  return 'system';
}

export function AppStoreProvider(props: { readonly children: ReactNode; readonly client?: RpcClient }) {
  const rpcRef = useRef<RpcClient | null>(null);
  if (rpcRef.current === null) {
    rpcRef.current = props.client ?? createRpcClient();
  }
  const rpc = rpcRef.current;

  const [loading, setLoading] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapResult | null>(null);
  const [clients, setClients] = useState<readonly ClientInfo[]>([]);
  const [connectionGroups, setConnectionGroups] = useState<readonly ConnectionGroup[]>([]);
  const [toolsData, setToolsData] = useState<ListToolsResult | null>(null);
  const [profiles, setProfiles] = useState<readonly Profile[]>([]);
  const [activeProfile, setActiveProfileState] = useState<string>('default');
  const [activityEntries, setActivityEntries] = useState<readonly ActivityEntry[]>([]);
  const [activityErrorCount, setActivityErrorCount] = useState(0);
  const [catalog, setCatalog] = useState<readonly CatalogConnector[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsResult | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('clients');
  const [connectionSelection, setConnectionSelection] = useState<ConnectionSelection | null>(null);
  const [selectedConnectionSubtab, setSelectedConnectionSubtab] = useState<
    'accounts' | 'tools' | 'settings'
  >('accounts');
  const [expandedToolName, setExpandedToolName] = useState<string | null>(null);

  const [themeMode, setThemeModeState] = useState<ThemeMode>(readInitialThemeMode);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme(readInitialThemeMode()),
  );

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalTab, setAddModalTab] = useState<AddModalTab>('catalog');
  const [renameConnectionId, setRenameConnectionId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [connectClientSlug, setConnectClientSlug] = useState<ClientSlug | null>(null);
  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);

  const toastSeqRef = useRef(1);
  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;
  const diagnosticsOpenRef = useRef(diagnosticsOpen);
  diagnosticsOpenRef.current = diagnosticsOpen;
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      opts?: { readonly tone?: 'neutral' | 'ok' | 'error'; readonly undoAvailable?: boolean },
    ) => {
      const id = toastSeqRef.current++;
      const tone = opts?.tone ?? 'neutral';
      const undoAvailable = opts?.undoAvailable ?? false;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone, undoAvailable }]);
      const durationMs = undoAvailable ? 7000 : tone === 'error' ? 6000 : 3400;
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
    },
    [],
  );

  const reportError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof RpcClientError) {
        showToast(err.message, { tone: 'error' });
        return;
      }
      if (err instanceof Error && err.message.trim().length > 0) {
        showToast(err.message, { tone: 'error' });
        return;
      }
      showToast(fallback, { tone: 'error' });
    },
    [showToast],
  );

  const copyWithToast = useCallback(
    async (text: string, label: string) => {
      const ok = await copyToClipboard(text);
      if (ok) {
        showToast(`Copied ${label}`, { tone: 'ok' });
      } else {
        showToast(`Could not copy ${label}. Select and press ⌘C instead.`, { tone: 'error' });
      }
    },
    [showToast],
  );

  const refreshTools = useCallback(
    async (profileOverride?: string) => {
      const targetProfile = profileOverride ?? activeProfileRef.current;
      const result = await rpc.call('list_tools', { profile: targetProfile });
      setToolsData(result);
    },
    [rpc],
  );

  const refreshDiagnostics = useCallback(async () => {
    const result = await rpc.call('get_diagnostics', {});
    setDiagnostics(result);
  }, [rpc]);

  const refreshActivity = useCallback(async () => {
    const result = await rpc.call('list_activity', { filter: 'all', limit: 250 });
    setActivityEntries(result.entries);
    setActivityErrorCount(result.error_count);
  }, [rpc]);

  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const [boot, clientsRes, connRes, profRes, actRes, catRes] = await Promise.all([
        rpc.call('get_bootstrap', {}),
        rpc.call('list_clients', {}),
        rpc.call('list_connections', {}),
        rpc.call('list_profiles', {}),
        rpc.call('list_activity', { filter: 'all', limit: 250 }),
        rpc.call('list_catalog', {}),
      ]);
      setBootstrap(boot);
      setClients(clientsRes.clients);
      setConnectionGroups(connRes.groups);
      setProfiles(profRes.profiles);
      setActivityEntries(actRes.entries);
      setActivityErrorCount(actRes.error_count);
      setCatalog(catRes.connectors);
      setInitialError(null);

      setThemeModeState(boot.settings.theme);
      setResolvedTheme(applyThemeToDocument(boot.settings.theme));

      const desiredProfile = profRes.profiles.some((p) => p.name === activeProfileRef.current)
        ? activeProfileRef.current
        : boot.default_profile;
      setActiveProfileState(desiredProfile);
      activeProfileRef.current = desiredProfile;

      const toolsRes = await rpc.call('list_tools', { profile: desiredProfile });
      setToolsData(toolsRes);

      setConnectionSelection((prev) => {
        if (prev !== null) {
          const exists = connRes.groups.some((g) => g.accounts.some((a) => a.id === prev.id));
          if (exists) return prev;
        }
        const first = connRes.groups[0]?.accounts[0];
        return first ? { id: first.id } : null;
      });

      if (diagnosticsOpenRef.current) {
        const diag = await rpc.call('get_diagnostics', {});
        setDiagnostics(diag);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach Hemogoblin gateway control plane.';
      setInitialError(message);
    } finally {
      refreshInFlightRef.current = false;
      setLoading(false);
      if (refreshQueuedRef.current) {
        refreshQueuedRef.current = false;
        void refreshAll();
      }
    }
  }, [rpc]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (diagnosticsOpen) {
      void refreshDiagnostics().catch((err) => reportError(err, 'Could not load diagnostics.'));
    }
  }, [diagnosticsOpen, refreshDiagnostics, reportError]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      if (themeMode === 'system') {
        setResolvedTheme(applyThemeToDocument('system'));
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  useEffect(() => {
    const unsub = rpc.subscribe((ev) => {
      switch (ev.event) {
        case 'state_changed': {
          if (refreshTimerRef.current !== null) clearTimeout(refreshTimerRef.current);
          refreshTimerRef.current = setTimeout(() => {
            refreshTimerRef.current = null;
            void refreshAll();
          }, 150);
          break;
        }
        case 'activity_appended': {
          setActivityEntries((prev) => {
            const seen = new Set(ev.payload.entries.map((e) => e.seq));
            const merged = [...ev.payload.entries, ...prev.filter((e) => !seen.has(e.seq))];
            const trimmed = merged.slice(0, 500);
            setActivityErrorCount(trimmed.filter((e) => e.status !== 'ok').length);
            return trimmed;
          });
          break;
        }
        case 'oauth_update': {
          if (ev.payload.message) {
            showToast(ev.payload.message, {
              tone: ev.payload.status === 'connected' ? 'ok' : 'neutral',
            });
          }
          void refreshAll();
          break;
        }
        case 'navigate': {
          setActiveTab(ev.payload.tab);
          if (ev.payload.action === 'add_connection') {
            setAddModalTab('catalog');
            setAddModalOpen(true);
          } else if (ev.payload.action === 'command_palette') {
            setCommandPaletteOpen(true);
          } else if (ev.payload.action === 'diagnostics') {
            setDiagnosticsOpen(true);
          }
          break;
        }
        case 'appearance_changed': {
          setThemeModeState(ev.payload.theme);
          setResolvedTheme(applyThemeToDocument(ev.payload.theme));
          break;
        }
      }
    });
    return () => {
      unsub();
      if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [rpc, refreshAll, showToast]);

  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      setThemeModeState(mode);
      setResolvedTheme(applyThemeToDocument(mode));
      try {
        const res = await rpc.call('update_settings', { theme: mode });
        setBootstrap((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      } catch (err) {
        reportError(err, 'Could not save theme preference.');
      }
    },
    [rpc, reportError],
  );

  const cycleTheme = useCallback(async () => {
    const order: readonly ThemeMode[] = ['system', 'dark', 'light'];
    const idx = order.indexOf(themeMode);
    const next = order[(idx + 1) % order.length] ?? 'system';
    await setThemeMode(next);
    showToast(`Theme set to ${next === 'system' ? 'System' : next === 'dark' ? 'Dark' : 'Light'}`);
  }, [themeMode, setThemeMode, showToast]);

  const triggerUndo = useCallback(async () => {
    try {
      const res = await rpc.call('undo_last_config_change', {});
      if (res.undone) {
        showToast(res.label ? `Undid: ${res.label}` : 'Reverted last change', { tone: 'ok' });
        await refreshAll();
      } else {
        showToast('Nothing to undo.');
      }
    } catch (err) {
      reportError(err, 'Could not undo last change.');
    }
  }, [rpc, showToast, refreshAll, reportError]);

  const setActiveProfile = useCallback(
    (profileName: string) => {
      setActiveProfileState(profileName);
      activeProfileRef.current = profileName;
      void refreshTools(profileName).catch((err) => reportError(err, 'Could not load profile tools.'));
    },
    [refreshTools, reportError],
  );

  const openConnection = useCallback(
    (serverId: string, subtab: 'accounts' | 'tools' | 'settings' = 'accounts') => {
      setConnectionSelection({ id: serverId });
      setSelectedConnectionSubtab(subtab);
      setActiveTab('connections');
    },
    [],
  );

  const openTool = useCallback((publicName: string) => {
    setExpandedToolName(publicName);
    setActiveTab('tools');
  }, []);

  const openAddModal = useCallback((tab: AddModalTab = 'catalog') => {
    setAddModalTab(tab);
    setAddModalOpen(true);
  }, []);

  const openRenameConnection = useCallback((serverId: string) => {
    setConnectionSelection({ id: serverId });
    setActiveTab('connections');
    setRenameConnectionId(serverId);
  }, []);

  const closeRenameConnection = useCallback(() => {
    setRenameConnectionId(null);
  }, []);

  const closeAddModal = useCallback(() => {
    setAddModalOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const mod = ev.metaKey || ev.ctrlKey;
      if (mod && !ev.shiftKey && !ev.altKey) {
        const lower = ev.key.toLowerCase();
        if (lower === 'k') {
          ev.preventDefault();
          setCommandPaletteOpen((prev) => !prev);
          return;
        }
        if (lower === 'n') {
          ev.preventDefault();
          setAddModalTab('catalog');
          setAddModalOpen(true);
          return;
        }
        if (ev.key === ',') {
          ev.preventDefault();
          setActiveTab('settings');
          return;
        }
        if (ev.key === '1') {
          ev.preventDefault();
          setActiveTab('clients');
          return;
        }
        if (ev.key === '2') {
          ev.preventDefault();
          setActiveTab('connections');
          return;
        }
        if (ev.key === '3') {
          ev.preventDefault();
          setActiveTab('tools');
          return;
        }
        if (ev.key === '4') {
          ev.preventDefault();
          setActiveTab('activity');
          return;
        }
        if (lower === 'z' && !isEditableEventTarget(ev.target)) {
          if (bootstrap?.can_undo) {
            ev.preventDefault();
            void triggerUndo();
          }
          return;
        }
      }

      if (ev.key === 'Escape' && !ev.defaultPrevented) {
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
        } else if (connectClientSlug !== null) {
          setConnectClientSlug(null);
        } else if (diagnosticsOpen) {
          setDiagnosticsOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bootstrap?.can_undo,
    triggerUndo,
    commandPaletteOpen,
    connectClientSlug,
    diagnosticsOpen,
  ]);

  const value = useMemo<AppStoreValue>(
    () => ({
      rpc,
      loading,
      initialError,
      bootstrap,
      clients,
      connectionGroups,
      toolsData,
      profiles,
      activeProfile,
      activityEntries,
      activityErrorCount,
      catalog,
      diagnostics,
      activeTab,
      connectionSelection,
      selectedConnectionSubtab,
      expandedToolName,
      themeMode,
      resolvedTheme,
      addModalOpen,
      addModalTab,
      renameConnectionId,
      commandPaletteOpen,
      diagnosticsOpen,
      connectClientSlug,
      anyOverlayOpen:
        commandPaletteOpen ||
        addModalOpen ||
        connectClientSlug !== null ||
        diagnosticsOpen,
      toasts,
      setActiveTab,
      openConnection,
      setSelectedConnectionSubtab,
      openTool,
      setExpandedToolName,
      setActiveProfile,
      openAddModal,
      closeAddModal,
      openRenameConnection,
      closeRenameConnection,
      setCommandPaletteOpen,
      setDiagnosticsOpen,
      openConnectClientModal: setConnectClientSlug,
      setThemeMode,
      cycleTheme,
      refreshAll,
      refreshTools,
      refreshDiagnostics,
      refreshActivity,
      triggerUndo,
      showToast,
      dismissToast,
      reportError,
      copyWithToast,
    }),
    [
      rpc,
      loading,
      initialError,
      bootstrap,
      clients,
      connectionGroups,
      toolsData,
      profiles,
      activeProfile,
      activityEntries,
      activityErrorCount,
      catalog,
      diagnostics,
      activeTab,
      connectionSelection,
      selectedConnectionSubtab,
      expandedToolName,
      themeMode,
      resolvedTheme,
      addModalOpen,
      addModalTab,
      renameConnectionId,
      commandPaletteOpen,
      diagnosticsOpen,
      connectClientSlug,
      toasts,
      openConnection,
      openTool,
      setActiveProfile,
      openAddModal,
      closeAddModal,
      openRenameConnection,
      closeRenameConnection,
      setThemeMode,
      cycleTheme,
      refreshAll,
      refreshTools,
      refreshDiagnostics,
      refreshActivity,
      triggerUndo,
      showToast,
      dismissToast,
      reportError,
      copyWithToast,
    ],
  );

  return <AppStoreContext.Provider value={value}>{props.children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (ctx === null) {
    throw new Error('useAppStore must be used inside AppStoreProvider.');
  }
  return ctx;
}
