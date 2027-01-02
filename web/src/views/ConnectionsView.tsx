import { Menu } from '@base-ui/react/menu';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Copy,
  FolderOpen,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { catalogForUrl, catalogHeaders } from '../lib/catalogSetup';
import { SPRING_PILL } from '../lib/motion';
import {
  buildConnectionsSidebarItems,
  hasBlockingOverlay,
  isInteractiveEventTarget,
  isMultiAccountGroup,
  stepLinearIndex,
} from '../lib/keyboardNav';
import {
  deriveAccountToolPrefix,
  displayConnectionTitle,
  formatAuthKind,
  formatLatencyUs,
  joinShellArguments,
  formatServerStatus,
  formatTokens,
  pluralize,
  splitShellArguments,
} from '../lib/format';
import { isEditableEventTarget, resolveConnectionView } from '../lib/selectors';
import { useAppStore } from '../lib/store';
import type {
  ConnectionAccount,
  ConnectionGroup,
  SecretEntryInput,
  ToolBulkPreset,
} from '../types/protocol';
import { Button } from '../components/ui/Button';
import { IntegrationIcon } from '../components/ui/BrandMark';
import { DialogShell } from '../components/ui/DialogShell';
import { KeyValueEditor } from '../components/ui/KeyValueEditor';
import { CollapsiblePanel } from '../components/ui/MotionPrimitives';
import { ToggleSwitch } from '../components/ui/Switch';
import { SearchField, TextField } from '../components/ui/TextField';
import { AppTooltip } from '../components/ui/Tooltip';

function statusDotClass(status: ConnectionAccount['status']): string {
  switch (status) {
    case 'connected':
      return 'bg-ok-dot';
    case 'needs_auth':
    case 'starting':
    case 'authorizing':
      return 'bg-warn-dot';
    case 'error':
      return 'bg-err-dot';
    case 'stopped':
      return 'bg-ink-disabled';
  }
}

function summarizeGroup(group: ConnectionGroup): {
  readonly dotClass: string;
  readonly subtitle: string;
  readonly subtitleTone: string;
  readonly activeTools: number;
  readonly totalTools: number;
} {
  let activeTools = 0;
  let totalTools = 0;
  let errorCount = 0;
  let needsAuthCount = 0;
  let connectedCount = 0;
  for (const acct of group.accounts) {
    activeTools += acct.active_tool_count;
    totalTools += acct.tool_count;
    if (acct.status === 'error') errorCount += 1;
    else if (
      acct.status === 'needs_auth' ||
      acct.status === 'authorizing' ||
      acct.status === 'starting'
    ) {
      needsAuthCount += 1;
    } else if (acct.status === 'connected') {
      connectedCount += 1;
    }
  }
  const acctSummary = pluralize(group.accounts.length, 'account');
  if (errorCount > 0) {
    return {
      dotClass: 'bg-err-dot',
      subtitle: `${acctSummary} · ${errorCount} error`,
      subtitleTone: 'text-err',
      activeTools,
      totalTools,
    };
  }
  if (needsAuthCount > 0) {
    return {
      dotClass: 'bg-warn-dot',
      subtitle: `${acctSummary} · ${needsAuthCount} needs sign-in`,
      subtitleTone: 'text-warn',
      activeTools,
      totalTools,
    };
  }
  if (connectedCount > 0) {
    return {
      dotClass: 'bg-ok-dot',
      subtitle: acctSummary,
      subtitleTone: 'text-ink-muted',
      activeTools,
      totalTools,
    };
  }
  return {
    dotClass: 'bg-ink-disabled',
    subtitle: `${acctSummary} · Paused`,
    subtitleTone: 'text-ink-muted',
    activeTools,
    totalTools,
  };
}

function formatIssuerHost(issuer: string): string {
  try {
    return new URL(issuer).host;
  } catch {
    return issuer;
  }
}

export function ConnectionsView() {
  const {
    rpc,
    connectionGroups,
    catalog,
    toolsData,
    connectionSelection,
    selectedConnectionSubtab,
    openConnection,
    setSelectedConnectionSubtab,
    openAddModal,
    renameConnectionId,
    closeRenameConnection,
    anyOverlayOpen,
    refreshAll,
    showToast,
    reportError,
    copyWithToast,
  } = useAppStore();

  const [query, setSearch] = useState('');
  const [previousSelection, setPreviousSelection] = useState(connectionSelection);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const sidebarItemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [stderrOpen, setStderrOpen] = useState(false);
  const [authDetailsOpen, setAuthDetailsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const prevSelectedGroupKeyRef = useRef<string | null>(null);
  const [repairCmd, setRepairCmd] = useState('');
  const [repairing, setRepairing] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Explicit confirmation dialog ONLY for permanent OAuth sign-out / credential purge
  const [signOutTarget, setSignOutTarget] = useState<ConnectionAccount | null>(null);

  // Add another account modal state
  const [addAccountBase, setAddAccountBase] = useState<ConnectionAccount | null>(null);
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newAccountPrefix, setNewAccountPrefix] = useState('');
  const [addingAccount, setAddingAccount] = useState(false);

  // 1-click Rename connection / account dialog state
  const [renameTarget, setRenameTarget] = useState<ConnectionAccount | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameAccountLabel, setRenameAccountLabel] = useState('');
  const [renamePrefix, setRenamePrefix] = useState('');
  const [renamePrefixDirty, setRenamePrefixDirty] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const { search, filtered, selectedAccount } = useMemo(
    () => resolveConnectionView(connectionGroups, query, connectionSelection, previousSelection),
    [connectionGroups, query, connectionSelection, previousSelection],
  );

  if (previousSelection !== connectionSelection) {
    setPreviousSelection(connectionSelection);
    if (search !== query) setSearch(search);
  }

  const hasMultiGroup = useMemo(
    () =>
      filtered.groups.some(
        (g) =>
          g.accounts.length > 1 ||
          g.accounts.some((a) => a.account_label !== null && a.account_label.trim().length > 0),
      ),
    [filtered.groups],
  );

  const selectedGroup: ConnectionGroup | null = useMemo(() => {
    if (!selectedAccount) return null;
    return connectionGroups.find((g) => g.accounts.some((a) => a.id === selectedAccount.id)) ?? null;
  }, [connectionGroups, selectedAccount]);

  useEffect(() => {
    const nextKey = selectedGroup?.group_key ?? null;
    const prevKey = prevSelectedGroupKeyRef.current;
    if (prevKey !== null && nextKey !== null && prevKey !== nextKey) {
      setExpandedGroups((prev) =>
        prev[nextKey] === false ? prev : { ...prev, [nextKey]: true },
      );
    }
    prevSelectedGroupKeyRef.current = nextKey;
  }, [selectedGroup?.group_key]);

  const isGroupExpanded = (group: ConnectionGroup): boolean => {
    if (search.trim().length > 0) return true;
    const explicit = expandedGroups[group.group_key];
    if (explicit !== undefined) return explicit;
    return connectionGroups.length <= 4 && selectedGroup?.group_key === group.group_key;
  };

  const visibleSidebarItems = useMemo(
    () =>
      buildConnectionsSidebarItems(
        filtered.groups,
        isGroupExpanded,
        selectedAccount?.id ?? null,
      ),
    [filtered.groups, expandedGroups, search, connectionGroups.length, selectedGroup?.group_key, selectedAccount?.id],
  );

  const scopedTools = useMemo(() => {
    if (!selectedAccount || !toolsData) return [];
    return toolsData.tools
      .filter((t) => t.server_id === selectedAccount.id)
      .sort((a, b) => b.est_tokens - a.est_tokens);
  }, [selectedAccount, toolsData]);

  // Inline Settings draft fields synced from selectedAccount
  const [draftName, setDraftName] = useState('');
  const [draftAccountLabel, setDraftAccountLabel] = useState('');
  const [draftPrefix, setDraftPrefix] = useState('');
  const [draftPrefixDirty, setDraftPrefixDirty] = useState(false);
  const [draftUrl, setDraftUrl] = useState('');
  const [draftCommand, setDraftCommand] = useState('');
  const [draftArgs, setDraftArgs] = useState('');
  const [draftCwd, setDraftCwd] = useState('');
  const [draftAllowTools, setDraftAllowTools] = useState('');
  const [draftDenyTools, setDraftDenyTools] = useState('');

  useEffect(() => {
    if (!selectedAccount) return;
    setDraftName(selectedAccount.name);
    setDraftAccountLabel(selectedAccount.account_label ?? '');
    setDraftPrefix(selectedAccount.custom_prefix ?? selectedAccount.prefix);
    setDraftPrefixDirty(false);
    setDraftAllowTools(selectedAccount.filters.allow_tools.join(', '));
    setDraftDenyTools(selectedAccount.filters.deny_tools.join(', '));
    setStderrOpen(false);
    setAuthDetailsOpen(false);
    if (selectedAccount.transport.kind === 'http') {
      setDraftUrl(selectedAccount.transport.url);
      setDraftCommand('');
      setDraftArgs('');
      setDraftCwd('');
      setRepairCmd('');
    } else {
      setDraftUrl('');
      setDraftCommand(selectedAccount.transport.command);
      setDraftArgs(joinShellArguments(selectedAccount.transport.args));
      setDraftCwd(selectedAccount.transport.cwd ?? '');
      setRepairCmd(selectedAccount.transport.command);
    }
  }, [selectedAccount]);

  const flashSaved = (label = 'Saved') => {
    setSavedNotice(label);
    setTimeout(() => {
      setSavedNotice((cur) => (cur === label ? null : cur));
    }, 1800);
  };

  const handleToggleEnabled = async (acct: ConnectionAccount, enabled: boolean) => {
    try {
      await rpc.call('toggle_server', { id: acct.id, enabled });
      await refreshAll();
      showToast(
        `${displayConnectionTitle(acct.name, acct.account_label)} ${enabled ? 'enabled' : 'paused'}`,
      );
    } catch (err) {
      reportError(err, 'Could not change connection state.');
    }
  };

  const stepSidebarSelection = (delta: -1 | 1) => {
    if (visibleSidebarItems.length === 0) return;
    const curIdx = visibleSidebarItems.findIndex(
      (item) =>
        item.account.id === selectedAccount?.id ||
        (item.kind === 'collapsed-group' && item.groupKey === selectedGroup?.group_key),
    );
    const next = visibleSidebarItems[stepLinearIndex(curIdx, delta, visibleSidebarItems.length)];
    if (!next) return;
    openConnection(next.account.id, selectedConnectionSubtab);
    sidebarItemRefs.current.get(next.key)?.scrollIntoView({ block: 'nearest' });
  };

  // Keyboard navigation: /, ↑/↓/J/K, ←/→ collapse/expand groups, Space toggle
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (hasBlockingOverlay(anyOverlayOpen)) return;
      if (isEditableEventTarget(ev.target)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      if (ev.key === '/') {
        ev.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (ev.key === 'ArrowDown' || ev.key === 'j' || ev.key === 'J') {
        if (visibleSidebarItems.length === 0) return;
        ev.preventDefault();
        stepSidebarSelection(1);
        return;
      }
      if (ev.key === 'ArrowUp' || ev.key === 'k' || ev.key === 'K') {
        if (visibleSidebarItems.length === 0) return;
        ev.preventDefault();
        stepSidebarSelection(-1);
        return;
      }
      if (ev.key === 'ArrowRight' && selectedGroup && isMultiAccountGroup(selectedGroup)) {
        if (!isGroupExpanded(selectedGroup)) {
          ev.preventDefault();
          setExpandedGroups((prev) => ({ ...prev, [selectedGroup.group_key]: true }));
        }
        return;
      }
      if (ev.key === 'ArrowLeft' && selectedGroup && isMultiAccountGroup(selectedGroup)) {
        if (isGroupExpanded(selectedGroup) && search.trim().length === 0) {
          ev.preventDefault();
          setExpandedGroups((prev) => ({ ...prev, [selectedGroup.group_key]: false }));
        }
        return;
      }
      if (
        ev.key === ' ' &&
        selectedAccount &&
        !isInteractiveEventTarget(ev.target)
      ) {
        ev.preventDefault();
        void handleToggleEnabled(selectedAccount, !selectedAccount.enabled);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyOverlayOpen,
    visibleSidebarItems,
    selectedAccount,
    selectedGroup,
    selectedConnectionSubtab,
    expandedGroups,
    search,
    openConnection,
  ]);

  const handleRestart = async (acct: ConnectionAccount) => {
    setRestarting(true);
    try {
      await rpc.call('restart_server', { id: acct.id });
      await refreshAll();
      showToast(`Restarted ${displayConnectionTitle(acct.name, acct.account_label)}`, {
        tone: 'ok',
      });
    } catch (err) {
      reportError(err, 'Could not restart connection.');
    } finally {
      setRestarting(false);
    }
  };

  const handleDelete = async (acct: ConnectionAccount) => {
    try {
      const res = await rpc.call('delete_server', { id: acct.id });
      await refreshAll();
      showToast(res.undo_label || `Removed ${displayConnectionTitle(acct.name, acct.account_label)}`, {
        tone: 'neutral',
        undoAvailable: true,
      });
    } catch (err) {
      reportError(err, 'Could not remove connection.');
    }
  };

  const handleStartOauth = async (acct: ConnectionAccount) => {
    try {
      await rpc.call('start_oauth', { server_id: acct.id, open_browser: true });
      await refreshAll();
      showToast(`Opened sign-in for ${displayConnectionTitle(acct.name, acct.account_label)}`, {
        tone: 'ok',
      });
    } catch (err) {
      reportError(err, 'Could not start OAuth sign-in.');
    }
  };

  const handleCopyOauthLink = async (acct: ConnectionAccount) => {
    try {
      const res = await rpc.call('get_oauth_link', { server_id: acct.id });
      const link = res.auth_url ?? acct.auth_url;
      if (link) {
        await copyWithToast(link, 'sign-in link');
      } else {
        const started = await rpc.call('start_oauth', { server_id: acct.id, open_browser: false });
        if (started.auth_url) {
          await copyWithToast(started.auth_url, 'sign-in link');
        } else {
          showToast('No sign-in link available yet. Try Sign in first.');
        }
      }
    } catch (err) {
      reportError(err, 'Could not get sign-in link.');
    }
  };

  const handleConfirmSignOut = async () => {
    if (!signOutTarget) return;
    try {
      await rpc.call('sign_out_oauth', { server_id: signOutTarget.id });
      await refreshAll();
      showToast(
        `Signed out of ${displayConnectionTitle(signOutTarget.name, signOutTarget.account_label)}`,
        { tone: 'ok' },
      );
      setSignOutTarget(null);
    } catch (err) {
      reportError(err, 'Could not sign out.');
    }
  };

  const handleRepairCommand = async (acct: ConnectionAccount) => {
    const trimmed = repairCmd.trim();
    if (!trimmed) return;
    setRepairing(true);
    try {
      await rpc.call('repair_server_command', { id: acct.id, replacement_command: trimmed });
      await refreshAll();
      showToast('Updated command path and reconnecting', { tone: 'ok' });
    } catch (err) {
      reportError(err, 'Could not update command path.');
    } finally {
      setRepairing(false);
    }
  };

  const handleCreateAccount = async () => {
    if (addingAccount || !addAccountBase || !newAccountLabel.trim()) return;
    setAddingAccount(true);
    try {
      const res = await rpc.call('add_server_account', {
        base_server_id: addAccountBase.id,
        account_label: newAccountLabel.trim(),
        custom_prefix: newAccountPrefix.trim() || null,
        open_browser: true,
      });
      await refreshAll();
      showToast(`Added ${addAccountBase.name} · ${newAccountLabel.trim()}`, {
        tone: 'ok',
        undoAvailable: true,
      });
      setAddAccountBase(null);
      setNewAccountLabel('');
      setNewAccountPrefix('');
      openConnection(res.server_id, 'accounts');
    } catch (err) {
      reportError(err, 'Could not add account.');
    } finally {
      setAddingAccount(false);
    }
  };

  const handleBulkPreset = async (acct: ConnectionAccount, preset: ToolBulkPreset) => {
    try {
      const res = await rpc.call('set_server_tools_bulk', {
        server_id: acct.id,
        preset,
      });
      await refreshAll();
      showToast(`${res.undo_label} (${pluralize(res.enabled_count, 'tool')} active)`, {
        tone: 'ok',
        undoAvailable: true,
      });
    } catch (err) {
      reportError(err, 'Could not apply tool preset.');
    }
  };

  const handleApproveSchema = async (publicName: string) => {
    try {
      await rpc.call('approve_tool_schema', { public_name: publicName });
      await refreshAll();
      showToast(`Approved updated schema for ${publicName}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, 'Could not approve schema change.');
    }
  };

  const commitServerPatch = async (
    acct: ConnectionAccount,
    patch: Parameters<typeof rpc.call<'update_server'>>[1],
  ) => {
    try {
      await rpc.call('update_server', patch);
      await refreshAll();
      flashSaved();
    } catch (err) {
      reportError(err, `Could not save changes to ${acct.name}.`);
    }
  };

  const openRenameDialog = (acct: ConnectionAccount) => {
    setRenameTarget(acct);
    setRenameName(acct.name);
    setRenameAccountLabel(acct.account_label ?? '');
    setRenamePrefix(acct.custom_prefix ?? acct.prefix);
    setRenamePrefixDirty(acct.custom_prefix !== null);
  };

  useEffect(() => {
    if (!renameConnectionId) return;
    for (const g of connectionGroups) {
      const found = g.accounts.find((a) => a.id === renameConnectionId);
      if (found) {
        openRenameDialog(found);
        closeRenameConnection();
        return;
      }
    }
    closeRenameConnection();
  }, [renameConnectionId, connectionGroups, closeRenameConnection]);

  const renameTargetGroup = useMemo(() => {
    if (!renameTarget) return null;
    return connectionGroups.find((g) => g.accounts.some((a) => a.id === renameTarget.id)) ?? null;
  }, [renameTarget, connectionGroups]);

  const renameEffectivePrefix = useMemo(() => {
    if (!renameTarget) return '';
    if (renamePrefixDirty) {
      return renamePrefix.trim() || renameTarget.id;
    }
    const cleanAccount = renameAccountLabel.trim() || null;
    if (renameTarget.custom_prefix === null && cleanAccount !== null && cleanAccount !== renameTarget.account_label) {
      return deriveAccountToolPrefix(
        renameName.trim() || renameTarget.name,
        cleanAccount,
        renameTarget.id,
      );
    }
    return renameTarget.custom_prefix ?? renameTarget.prefix;
  }, [renameTarget, renameName, renameAccountLabel, renamePrefix, renamePrefixDirty]);

  const handleSaveRename = async () => {
    if (!renameTarget || renaming) return;
    const cleanName = renameName.trim();
    if (!cleanName) return;
    const cleanAccount = renameAccountLabel.trim() || null;
    const currentPrefix = renameTarget.custom_prefix ?? renameTarget.prefix;
    const nextPrefix = renameEffectivePrefix.trim() || renameTarget.id;
    const nameChanged = cleanName !== renameTarget.name;
    const accountChanged = cleanAccount !== renameTarget.account_label;
    const shouldSendPrefix = renamePrefixDirty
      ? nextPrefix !== currentPrefix
      : renameTarget.custom_prefix === null && cleanAccount !== null && accountChanged;
    if (!nameChanged && !accountChanged && !shouldSendPrefix) {
      setRenameTarget(null);
      return;
    }
    setRenaming(true);
    try {
      const patch: Parameters<typeof rpc.call<'update_server'>>[1] = shouldSendPrefix
        ? { id: renameTarget.id, name: cleanName, account: cleanAccount, prefix: nextPrefix }
        : { id: renameTarget.id, name: cleanName, account: cleanAccount };
      const res = await rpc.call('update_server', patch);
      await refreshAll();
      showToast(
        res.undo_label || `Renamed to ${displayConnectionTitle(cleanName, cleanAccount)}`,
        { tone: 'ok', undoAvailable: true },
      );
      setRenameTarget(null);
    } catch (err) {
      reportError(err, 'Could not rename connection.');
    } finally {
      setRenaming(false);
    }
  };

  const commitBasicSettings = (acct: ConnectionAccount) => {
    const cleanName = draftName.trim();
    if (!cleanName) return;
    const cleanAccount = draftAccountLabel.trim() || null;
    const currentPrefix = acct.custom_prefix ?? acct.prefix;
    const accountChanged = cleanAccount !== acct.account_label;
    const autoPrefix =
      !draftPrefixDirty && acct.custom_prefix === null && cleanAccount !== null && accountChanged
        ? deriveAccountToolPrefix(cleanName, cleanAccount, acct.id)
        : draftPrefix.trim();
    const shouldSendPrefix = draftPrefixDirty
      ? autoPrefix !== currentPrefix
      : acct.custom_prefix === null && cleanAccount !== null && accountChanged;
    const changed =
      cleanName !== acct.name || accountChanged || shouldSendPrefix;
    if (!changed) return;
    const patch: Parameters<typeof rpc.call<'update_server'>>[1] = shouldSendPrefix
      ? { id: acct.id, name: cleanName, account: cleanAccount, prefix: autoPrefix }
      : { id: acct.id, name: cleanName, account: cleanAccount };
    void commitServerPatch(acct, patch);
  };

  const commitTransportSettings = (
    acct: ConnectionAccount,
    overrideHeaders?: readonly SecretEntryInput[],
    overrideEnv?: readonly SecretEntryInput[],
    overrideCwd?: string,
  ) => {
    if (acct.transport.kind === 'http') {
      const nextUrl = draftUrl.trim();
      if (!nextUrl) return;
      if (!overrideHeaders && nextUrl === acct.transport.url) return;
      const headersInput = overrideHeaders
        ? catalogHeaders(catalog, nextUrl, overrideHeaders, acct.transport.headers)
        : acct.transport.headers.map(({ key, value, masked }) => ({ key, value, masked }));
      void commitServerPatch(acct, {
        id: acct.id,
        transport: {
          kind: 'http',
          url: nextUrl,
          headers: headersInput,
          bearer_env: acct.transport.bearer_env,
          oauth_client_id: acct.transport.oauth_client_id,
          oauth_client_secret_env: acct.transport.oauth_client_secret_env,
          oauth_scopes: acct.transport.oauth_scopes,
        },
      });
    } else {
      const nextCmd = draftCommand.trim();
      if (!nextCmd) return;
      const unchangedArgs = draftArgs === joinShellArguments(acct.transport.args);
      const nextArgs = unchangedArgs ? acct.transport.args : splitShellArguments(draftArgs);
      const nextCwd = (overrideCwd ?? draftCwd).trim() || null;
      if (!overrideEnv && unchangedArgs && nextCmd === acct.transport.command && nextCwd === acct.transport.cwd) return;
      const envInput: readonly SecretEntryInput[] =
        overrideEnv ??
        acct.transport.env.map((e) => ({
          key: e.key,
          value: e.value,
          masked: e.masked,
        }));
      void commitServerPatch(acct, {
        id: acct.id,
        transport: {
          kind: 'stdio',
          command: nextCmd,
          args: nextArgs,
          cwd: nextCwd,
          env: envInput,
        },
      });
    }
  };

  const commitFilters = (acct: ConnectionAccount) => {
    const parseList = (raw: string): string[] =>
      raw
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    const allow = parseList(draftAllowTools);
    const deny = parseList(draftDenyTools);
    if (
      allow.join(',') === acct.filters.allow_tools.join(',') &&
      deny.join(',') === acct.filters.deny_tools.join(',')
    ) {
      return;
    }
    void commitServerPatch(acct, {
      id: acct.id,
      filters: {
        allow_tools: allow,
        deny_tools: deny,
      },
    });
  };

  const handlePickCwd = async (acct: ConnectionAccount) => {
    try {
      const res = await rpc.call('pick_folder', {
        title: `Choose working folder for ${acct.name}`,
        default_path: draftCwd || null,
      });
      if (!res.cancelled && res.path) {
        setDraftCwd(res.path);
        commitTransportSettings(acct, undefined, undefined, res.path);
      }
    } catch (err) {
      reportError(err, 'Could not open folder picker.');
    }
  };

  const subtabs: readonly { readonly id: 'accounts' | 'tools' | 'settings'; readonly label: string }[] = [
    { id: 'accounts', label: 'Overview' },
    { id: 'tools', label: `Tools (${scopedTools.length})` },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      <header
        data-linetap-drag="true"
        className="linetap-drag-region flex h-[52px] shrink-0 items-center justify-between border-b border-line-subtle px-6"
      >
        <div className="linetap-no-drag flex items-baseline gap-2.5">
          <h1 className="type-section text-ink">Connections</h1>
          <span className="type-meta text-ink-muted tabular-nums">
            {pluralize(filtered.flatAccounts.length, 'connection')}
          </span>
        </div>
        <div className="linetap-no-drag">
          <Button variant="primary" size="sm" onClick={() => openAddModal('catalog')}>
            <Plus size={14} aria-hidden="true" />
            <span>Add connection</span>
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT MASTER LIST — grouped by Integration */}
        <div className="flex w-[264px] shrink-0 flex-col border-r border-line-subtle bg-surface/50">
          <div className="border-b border-line-subtle p-2.5">
            <SearchField
              ref={searchRef}
              size="md"
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
              onClear={() => setSearch('')}
              onKeyDown={(ev) => {
                if (ev.key === 'ArrowDown') {
                  ev.preventDefault();
                  stepSidebarSelection(1);
                } else if (ev.key === 'ArrowUp') {
                  ev.preventDefault();
                  stepSidebarSelection(-1);
                } else if (ev.key === 'Enter') {
                  ev.preventDefault();
                  if (selectedAccount) {
                    openConnection(selectedAccount.id, selectedConnectionSubtab);
                  }
                  ev.currentTarget.blur();
                }
              }}
              placeholder="Filter connections…"
              shortcut="/"
              aria-label="Filter connections"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1" role="listbox" aria-label="Connections">
            {filtered.groups.length === 0 ? (
              <div className="px-3 py-8 text-center type-meta text-ink-muted">
                {search ? 'No matching connections.' : 'No connections yet.'}
              </div>
            ) : (
              filtered.groups.map((group) => {
                const isMulti =
                  group.accounts.length > 1 ||
                  group.accounts.some((a) => a.account_label !== null && a.account_label.trim().length > 0);
                if (!isMulti && group.accounts[0]) {
                  const acct = group.accounts[0];
                  const selected = selectedAccount?.id === acct.id;
                  return (
                    <button
                      key={acct.id}
                      ref={(el) => {
                        if (el) sidebarItemRefs.current.set(acct.id, el);
                        else sidebarItemRefs.current.delete(acct.id);
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => openConnection(acct.id, selectedConnectionSubtab)}
                      className={`relative flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-2 text-left transition-colors ${
                        selected
                          ? 'text-ink'
                          : 'text-ink-secondary hover:bg-hover hover:text-ink'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="conn-sidebar-active"
                          aria-hidden="true"
                          transition={SPRING_PILL}
                          className="absolute inset-0 rounded-[7px] bg-active"
                        />
                      )}
                      <div
                        className={`relative z-10 flex min-w-0 items-center ${
                          hasMultiGroup ? 'gap-1.5' : 'gap-2.5'
                        }`}
                      >
                        {hasMultiGroup && (
                          <span aria-hidden="true" className="w-[13px] shrink-0" />
                        )}
                        <IntegrationIcon
                          slug={group.icon_slug}
                          transportKind={group.transport_kind}
                          size={15}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate type-meta font-medium text-ink">
                              {acct.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 type-caption text-ink-muted">
                            <span
                              aria-hidden="true"
                              className={`h-[6px] w-[6px] shrink-0 rounded-full ${statusDotClass(acct.status)}`}
                            />
                            <span className="truncate">
                              {formatServerStatus(acct.status, acct.enabled)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <AppTooltip
                        label={`${acct.active_tool_count} of ${acct.tool_count} tools active`}
                        side="right"
                      >
                        <span className="relative z-10 shrink-0 type-caption text-ink-muted tabular-nums">
                          {acct.active_tool_count}/{acct.tool_count}
                        </span>
                      </AppTooltip>
                    </button>
                  );
                }

                const expanded = isGroupExpanded(group);
                const containsSelected = selectedGroup?.group_key === group.group_key;
                const summary = summarizeGroup(group);

                return (
                  <div key={group.group_key} className="space-y-0.5">
                    <button
                      ref={(el) => {
                        const groupNavKey = `group:${group.group_key}`;
                        if (el) sidebarItemRefs.current.set(groupNavKey, el);
                        else sidebarItemRefs.current.delete(groupNavKey);
                      }}
                      type="button"
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedGroups((prev) => ({
                          ...prev,
                          [group.group_key]: !expanded,
                        }))
                      }
                      className={`relative flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-2 text-left transition-colors ${
                        !expanded && containsSelected
                          ? 'text-ink'
                          : 'text-ink-secondary hover:bg-hover hover:text-ink'
                      }`}
                    >
                      {!expanded && containsSelected && (
                        <motion.span
                          layoutId="conn-sidebar-active"
                          aria-hidden="true"
                          transition={SPRING_PILL}
                          className="absolute inset-0 rounded-[7px] bg-active"
                        />
                      )}
                      <div className="relative z-10 flex min-w-0 items-center gap-1.5">
                        <ChevronRight
                          size={13}
                          aria-hidden="true"
                          className={`shrink-0 text-ink-muted transition-transform duration-150 ${
                            expanded ? 'rotate-90' : ''
                          }`}
                        />
                        <IntegrationIcon
                          slug={group.icon_slug}
                          transportKind={group.transport_kind}
                          size={15}
                        />
                        <div className="min-w-0">
                          <div className="truncate type-meta font-medium text-ink">
                            {group.display_name}
                          </div>
                          <div className={`flex items-center gap-1.5 type-caption ${summary.subtitleTone}`}>
                            <span
                              aria-hidden="true"
                              className={`h-[6px] w-[6px] shrink-0 rounded-full ${summary.dotClass}`}
                            />
                            <span className="truncate">{summary.subtitle}</span>
                          </div>
                        </div>
                      </div>
                      <AppTooltip
                        label={`${summary.activeTools} of ${summary.totalTools} tools active across ${pluralize(group.accounts.length, 'account')}`}
                        side="right"
                      >
                        <span className="relative z-10 shrink-0 type-caption text-ink-muted tabular-nums">
                          {summary.activeTools}/{summary.totalTools}
                        </span>
                      </AppTooltip>
                    </button>

                    <CollapsiblePanel open={expanded}>
                      <div className="ml-[19px] mt-0.5 space-y-0.5 border-l border-line-subtle pl-2.5 py-0.5">
                        {group.accounts.map((acct) => {
                          const selected = selectedAccount?.id === acct.id;
                          const rowLabel = acct.account_label || acct.prefix || acct.id;
                          return (
                            <button
                              key={acct.id}
                              ref={(el) => {
                                if (el) sidebarItemRefs.current.set(acct.id, el);
                                else sidebarItemRefs.current.delete(acct.id);
                              }}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => openConnection(acct.id, selectedConnectionSubtab)}
                              className={`relative flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left transition-colors ${
                                selected
                                  ? 'text-ink'
                                  : 'text-ink-secondary hover:bg-hover hover:text-ink'
                              }`}
                            >
                              {expanded && selected && (
                                <motion.span
                                  layoutId="conn-sidebar-active"
                                  aria-hidden="true"
                                  transition={SPRING_PILL}
                                  className="absolute inset-0 rounded-[7px] bg-active"
                                />
                              )}
                              <div className="relative z-10 flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className={`h-[6px] w-[6px] shrink-0 rounded-full ${statusDotClass(acct.status)}`}
                                />
                                <div className="min-w-0">
                                  <div className="truncate type-meta font-medium text-ink">
                                    {rowLabel}
                                  </div>
                                  <div className="truncate type-caption text-ink-muted">
                                    {formatServerStatus(acct.status, acct.enabled)}
                                  </div>
                                </div>
                              </div>
                              <span className="relative z-10 shrink-0 type-caption text-ink-muted tabular-nums">
                                {acct.active_tool_count}/{acct.tool_count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </CollapsiblePanel>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT DETAIL PANE */}
        {selectedAccount ? (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Detail Header */}
            <div className="border-b border-line-subtle px-6 pt-4 pb-0">
              <div className="mx-auto w-full max-w-[820px]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-line bg-surface">
                    <IntegrationIcon
                      slug={selectedGroup?.icon_slug ?? selectedAccount.id}
                      transportKind={selectedAccount.transport_kind}
                      size={17}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="type-section text-ink truncate">
                        {displayConnectionTitle(
                          selectedAccount.name,
                          selectedAccount.account_label,
                          selectedGroup && selectedGroup.accounts.length > 1
                            ? selectedAccount.id
                            : null,
                        )}
                      </h2>
                      <AppTooltip label="Rename connection" side="bottom">
                        <button
                          type="button"
                          onClick={() => openRenameDialog(selectedAccount)}
                          aria-label="Rename connection"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </button>
                      </AppTooltip>
                      {selectedGroup &&
                        selectedGroup.accounts.length > 1 &&
                        !selectedAccount.account_label && (
                          <button
                            type="button"
                            onClick={() => openRenameDialog(selectedAccount)}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 type-caption font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-hover hover:text-ink"
                          >
                            Name account
                          </button>
                        )}
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-surface px-2 py-0.5 type-caption text-ink-secondary">
                        <span
                          aria-hidden="true"
                          className={`h-[6px] w-[6px] rounded-full ${statusDotClass(selectedAccount.status)}`}
                        />
                        <span>{formatServerStatus(selectedAccount.status, selectedAccount.enabled)}</span>
                      </span>
                      {savedNotice && (
                        <span className="inline-flex items-center gap-1 type-caption text-ok">
                          <Check size={12} aria-hidden="true" />
                          <span>{savedNotice}</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 type-meta text-ink-muted tabular-nums">
                      <span>
                        {selectedAccount.active_tool_count} / {selectedAccount.tool_count} tools
                      </span>
                      <span>·</span>
                      <span>{formatTokens(selectedAccount.active_tokens)}</span>
                      <span>·</span>
                      <span>{formatAuthKind(selectedAccount.auth_kind)}</span>
                      {selectedAccount.p50_us > 0 && (
                        <>
                          <span>·</span>
                          <span>p50 {formatLatencyUs(selectedAccount.p50_us)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact switch (NO literal On/Off text), Restart, Overflow menu */}
                <div className="flex items-center gap-2">
                  <ToggleSwitch
                    checked={selectedAccount.enabled}
                    onCheckedChange={(checked) => void handleToggleEnabled(selectedAccount, checked)}
                    ariaLabel={`Enable ${displayConnectionTitle(selectedAccount.name, selectedAccount.account_label)}`}
                  />

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={restarting || !selectedAccount.enabled}
                    onClick={() => void handleRestart(selectedAccount)}
                  >
                    <RefreshCw
                      size={13}
                      className={restarting ? 'animate-spin' : ''}
                      aria-hidden="true"
                    />
                    <span>Restart</span>
                  </Button>

                  <Menu.Root>
                    <Menu.Trigger
                      aria-label="More connection actions"
                      className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-line bg-elevated text-ink-secondary transition-colors hover:bg-hover hover:text-ink"
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Positioner sideOffset={6} align="end" className="z-50">
                        <Menu.Popup
                          className="linetap-menu min-w-[180px] rounded-[8px] border border-line bg-elevated p-1 type-meta text-ink"
                          style={{ boxShadow: 'var(--shadow-popover)' }}
                        >
                          <Menu.Item
                            onClick={() => openRenameDialog(selectedAccount)}
                            className="flex cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-ink-secondary outline-none hover:bg-hover hover:text-ink data-[highlighted]:bg-hover data-[highlighted]:text-ink"
                          >
                            <Pencil size={13} aria-hidden="true" />
                            <span>Rename…</span>
                          </Menu.Item>
                          {selectedAccount.transport_kind === 'http' &&
                            selectedAccount.auth_kind === 'oauth' && (
                            <Menu.Item
                              onClick={() => {
                                setAddAccountBase(selectedAccount);
                                setNewAccountLabel('');
                                setNewAccountPrefix('');
                              }}
                              className="flex cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-ink-secondary outline-none hover:bg-hover hover:text-ink data-[highlighted]:bg-hover data-[highlighted]:text-ink"
                            >
                              <UserPlus size={13} aria-hidden="true" />
                              <span>Add another {selectedAccount.name} account…</span>
                            </Menu.Item>
                          )}
                          <Menu.Separator className="my-1 h-px bg-line-subtle" />
                          {selectedAccount.auth_kind === 'oauth' &&
                            selectedAccount.auth_status === 'authenticated' && (
                              <Menu.Item
                                onClick={() => setSignOutTarget(selectedAccount)}
                                className="flex cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-err outline-none hover:bg-err-bg/60 data-[highlighted]:bg-err-bg/60"
                              >
                                <LogOut size={13} aria-hidden="true" />
                                <span>Sign out</span>
                              </Menu.Item>
                            )}
                          <Menu.Item
                            onClick={() => void handleDelete(selectedAccount)}
                            className="flex cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-err outline-none hover:bg-err-bg/60 data-[highlighted]:bg-err-bg/60"
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>Remove connection</span>
                          </Menu.Item>
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                </div>
              </div>

              {/* Three inline tabs */}
              <div className="flex items-center gap-5" role="tablist" aria-label="Connection details">
                {subtabs.map((st) => {
                  const active = selectedConnectionSubtab === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedConnectionSubtab(st.id)}
                      className={`relative pb-2.5 type-meta font-medium transition-colors ${
                        active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {st.label}
                      {active && (
                        <motion.span
                          layoutId="conn-subtab-underline"
                          aria-hidden="true"
                          transition={SPRING_PILL}
                          className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-ink"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              </div>
            </div>

            {/* Tab Content */}
            <div className="linetap-dot-canvas flex-1 overflow-y-auto px-6 py-5">
              <div className="mx-auto w-full max-w-[820px] space-y-5">
                {/* SUBTAB 1: OVERVIEW */}
                {selectedConnectionSubtab === 'accounts' && (() => {
                  const authNeedsAttention =
                    selectedAccount.auth_status !== 'authenticated' ||
                    Boolean(selectedAccount.auth_last_error) ||
                    selectedAccount.status === 'authorizing' ||
                    selectedAccount.status === 'needs_auth';
                  const endpointDisplay =
                    selectedAccount.transport.kind === 'http'
                      ? selectedAccount.transport.url
                      : `${selectedAccount.transport.command}${
                          selectedAccount.transport.args.length > 0
                            ? ` ${joinShellArguments(selectedAccount.transport.args)}`
                            : ''
                        }`;
                  const endpointLabel =
                    selectedAccount.transport.kind === 'http' ? 'Endpoint' : 'Command';
                  const authKindLabel = formatAuthKind(selectedAccount.auth_kind);
                  return (
                  <>
                    {/* Diagnostic / Missing-Command Inline Repair */}
                    {(selectedAccount.diagnostic_cause !== 'none' ||
                      selectedAccount.missing_command ||
                      selectedAccount.status === 'error') && (
                      <section
                        aria-label="Connection diagnostics"
                        className="rounded-[10px] border border-line bg-err-bg/45 p-4 space-y-3"
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle
                            size={16}
                            className="mt-0.5 shrink-0 text-err"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="type-label font-semibold text-ink">
                              {selectedAccount.diagnostic_label ?? 'Connection issue'}
                            </div>
                            <p className="mt-0.5 type-meta text-ink-secondary">
                              {selectedAccount.diagnostic_message ??
                                selectedAccount.status_message ??
                                'This server could not connect cleanly.'}
                            </p>
                            {selectedAccount.suggested_fix && (
                              <p className="mt-1 type-meta text-ink-muted">
                                {selectedAccount.suggested_fix}
                              </p>
                            )}
                          </div>
                        </div>

                        {selectedAccount.missing_command && (
                          <div className="flex flex-wrap items-center gap-2 pl-6">
                            <TextField
                              size="md"
                              mono
                              containerClassName="min-w-[240px] flex-1"
                              value={repairCmd}
                              onChange={(ev) => setRepairCmd(ev.target.value)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') {
                                  ev.preventDefault();
                                  void handleRepairCommand(selectedAccount);
                                }
                              }}
                              aria-label="Replacement command path"
                              placeholder="/opt/homebrew/bin/uvx"
                            />
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={repairing || !repairCmd.trim()}
                              onClick={() => void handleRepairCommand(selectedAccount)}
                            >
                              {repairing ? 'Saving…' : 'Fix path & reconnect'}
                            </Button>
                          </div>
                        )}
                      </section>
                    )}

                    {/* Progressive Disclosure OAuth Authentication Card */}
                    {selectedAccount.auth_kind === 'oauth' &&
                      (authNeedsAttention ? (
                        <section
                          aria-label="Account authentication"
                          className="rounded-[10px] border border-line bg-surface p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <KeyRound size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                                <h3 className="type-label font-medium text-ink">Authentication</h3>
                                <span
                                  className={`rounded-full px-2 py-0.5 type-caption font-medium ${
                                    selectedAccount.auth_status === 'expired' ||
                                    selectedAccount.auth_status === 'needs_auth'
                                      ? 'bg-warn-bg text-warn'
                                      : 'bg-elevated text-ink-muted'
                                  }`}
                                >
                                  {selectedAccount.auth_status_label}
                                </span>
                              </div>
                              {selectedAccount.auth_issuer && (
                                <div className="type-meta text-ink-muted break-all">
                                  Issuer: {selectedAccount.auth_issuer}
                                </div>
                              )}
                              {selectedAccount.auth_scope && (
                                <div className="type-caption text-ink-muted">
                                  Scopes: <span className="font-mono">{selectedAccount.auth_scope}</span>
                                </div>
                              )}
                              {selectedAccount.auth_last_error && (
                                <div className="pt-0.5 type-meta text-err">
                                  {selectedAccount.auth_last_error}
                                </div>
                              )}
                              {selectedAccount.status === 'authorizing' && (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5 type-meta text-accent">
                                  <span>Waiting for browser sign-in to complete…</span>
                                  {selectedAccount.auth_url && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void rpc.call('open_external', {
                                          url: selectedAccount.auth_url ?? '',
                                        })
                                      }
                                      className="font-medium underline"
                                    >
                                      Re-open browser
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => void handleStartOauth(selectedAccount)}
                              >
                                {selectedAccount.auth_status === 'expired' ? 'Reconnect' : 'Sign in'}
                              </Button>
                              <AppTooltip label="Open in another browser profile" side="bottom">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void handleCopyOauthLink(selectedAccount)}
                                >
                                  <Copy size={12} aria-hidden="true" />
                                  <span>Copy sign-in link</span>
                                </Button>
                              </AppTooltip>
                            </div>
                          </div>
                        </section>
                      ) : (
                        <section
                          aria-label="Account authentication"
                          className="overflow-hidden rounded-[10px] border border-line bg-surface"
                        >
                          <button
                            type="button"
                            aria-expanded={authDetailsOpen}
                            onClick={() => setAuthDetailsOpen((prev) => !prev)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-hover/50"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <KeyRound size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                              <span className="type-label font-medium text-ink">Authentication</span>
                              <span className="rounded-full bg-ok-bg px-2 py-0.5 type-caption font-medium text-ok">
                                {selectedAccount.auth_status_label}
                              </span>
                              {selectedAccount.auth_issuer && (
                                <span className="truncate type-meta text-ink-muted">
                                  {formatIssuerHost(selectedAccount.auth_issuer)}
                                </span>
                              )}
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 type-meta text-ink-muted">
                              <span>Details</span>
                              <ChevronRight
                                size={14}
                                className={`transition-transform duration-150 ${authDetailsOpen ? 'rotate-90' : ''}`}
                                aria-hidden="true"
                              />
                            </span>
                          </button>
                          <CollapsiblePanel open={authDetailsOpen}>
                            <div className="space-y-3 border-t border-line-subtle bg-app/35 px-4 py-3.5">
                              {(selectedAccount.auth_issuer || selectedAccount.auth_scope) && (
                                <div className="space-y-1.5 type-meta">
                                  {selectedAccount.auth_issuer && (
                                    <div className="flex flex-wrap items-baseline gap-2">
                                      <span className="w-16 shrink-0 text-ink-muted">Issuer</span>
                                      <span className="break-all font-mono type-caption text-ink-secondary select-text">
                                        {selectedAccount.auth_issuer}
                                      </span>
                                    </div>
                                  )}
                                  {selectedAccount.auth_scope && (
                                    <div className="flex flex-wrap items-baseline gap-2">
                                      <span className="w-16 shrink-0 text-ink-muted">Scopes</span>
                                      <span className="font-mono type-caption text-ink-secondary select-text">
                                        {selectedAccount.auth_scope}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void handleStartOauth(selectedAccount)}
                                >
                                  Re-authenticate
                                </Button>
                                <AppTooltip label="Open in another browser profile" side="bottom">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void handleCopyOauthLink(selectedAccount)}
                                  >
                                    <Copy size={12} aria-hidden="true" />
                                    <span>Copy sign-in link</span>
                                  </Button>
                                </AppTooltip>
                              </div>
                            </div>
                          </CollapsiblePanel>
                        </section>
                      ))}

                    {/* Calm Connection Details Summary */}
                    <section
                      aria-label="Connection details"
                      className="overflow-hidden divide-y divide-line-subtle rounded-[10px] border border-line bg-surface"
                    >
                      <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <span className="shrink-0 type-meta text-ink-muted">Tool prefix</span>
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-mono type-meta text-ink-secondary select-text">
                            {selectedAccount.prefix}__*
                          </span>
                          <AppTooltip label="Copy tool prefix" side="top">
                            <button
                              type="button"
                              aria-label="Copy tool prefix"
                              onClick={() =>
                                void copyWithToast(`${selectedAccount.prefix}__*`, 'tool prefix')
                              }
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                            >
                              <Copy size={12} aria-hidden="true" />
                            </button>
                          </AppTooltip>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <span className="shrink-0 type-meta text-ink-muted">{endpointLabel}</span>
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-mono type-meta text-ink-muted select-text">
                            {endpointDisplay}
                          </span>
                          <AppTooltip label={`Copy ${endpointLabel.toLowerCase()}`} side="top">
                            <button
                              type="button"
                              aria-label={`Copy ${endpointLabel.toLowerCase()}`}
                              onClick={() =>
                                void copyWithToast(endpointDisplay, endpointLabel.toLowerCase())
                              }
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
                            >
                              <Copy size={12} aria-hidden="true" />
                            </button>
                          </AppTooltip>
                        </div>
                      </div>
                      {selectedAccount.auth_kind !== 'oauth' && (
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <span className="shrink-0 type-meta text-ink-muted">Authentication</span>
                          <span className="type-meta text-ink-secondary">
                            {selectedAccount.auth_kind === 'none'
                              ? 'No auth required'
                              : selectedAccount.auth_status_label &&
                                  !selectedAccount.auth_status_label
                                    .toLowerCase()
                                    .startsWith(authKindLabel.toLowerCase())
                                ? `${authKindLabel} · ${selectedAccount.auth_status_label}`
                                : authKindLabel}
                          </span>
                        </div>
                      )}
                    </section>

                    {/* Bounded Redacted Stderr Disclosure */}
                    {selectedAccount.stderr_tail && (
                      <section className="overflow-hidden rounded-[10px] border border-line-subtle bg-surface">
                        <button
                          type="button"
                          onClick={() => setStderrOpen((prev) => !prev)}
                          aria-expanded={stderrOpen}
                          className="flex w-full items-center justify-between px-3.5 py-2.5 type-meta font-medium text-ink-secondary hover:bg-hover/60 hover:text-ink"
                        >
                          <span className="inline-flex items-center gap-2">
                            <ChevronRight
                              size={14}
                              className={`transition-transform duration-150 ${stderrOpen ? 'rotate-90' : ''}`}
                              aria-hidden="true"
                            />
                            <Terminal size={13} aria-hidden="true" />
                            <span>Recent stderr output (redacted)</span>
                          </span>
                        </button>
                        <CollapsiblePanel open={stderrOpen}>
                          <pre className="m-0 max-h-[220px] overflow-auto border-t border-line-subtle bg-[var(--bg-code)] p-3 font-mono type-caption leading-relaxed text-ink-secondary select-text whitespace-pre-wrap">
                            {selectedAccount.stderr_tail}
                          </pre>
                        </CollapsiblePanel>
                      </section>
                    )}
                  </>
                  );
                })()}

                {/* SUBTAB 2: SCOPED TOOLS */}
                {selectedConnectionSubtab === 'tools' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="type-meta text-ink-muted tabular-nums">
                        {selectedAccount.active_tool_count} of {scopedTools.length} tools active ·{' '}
                        {formatTokens(selectedAccount.active_tokens)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleBulkPreset(selectedAccount, 'all_on')}
                        >
                          All on
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleBulkPreset(selectedAccount, 'read_only')}
                        >
                          Read-only
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleBulkPreset(selectedAccount, 'all_off')}
                        >
                          All off
                        </Button>
                      </div>
                    </div>

                    {scopedTools.some((t) => t.schema_changed) && (
                      <div className="rounded-[8px] border border-line bg-warn-bg/60 p-3 type-meta">
                        <div className="flex items-center gap-2 font-medium text-warn">
                          <ShieldAlert size={14} aria-hidden="true" />
                          <span>Tool schema changed upstream</span>
                        </div>
                        <p className="mt-1 text-ink-secondary">
                          Review changed definitions below before approving them for AI clients.
                        </p>
                      </div>
                    )}

                    {scopedTools.length === 0 ? (
                      <p className="rounded-[8px] border border-line-subtle bg-surface p-4 type-meta text-ink-muted">
                        No tools discovered for this connection yet.
                      </p>
                    ) : (
                      <div className="overflow-hidden divide-y divide-line-subtle rounded-[10px] border border-line bg-surface">
                        {scopedTools.map((tool) => (
                          <div
                            key={tool.public_name}
                            className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono type-meta font-medium text-ink">
                                  {tool.upstream_name}
                                </span>
                                {tool.annotations?.read_only && (
                                  <span className="rounded bg-elevated px-1.5 py-0.5 type-caption text-ink-muted border border-line-subtle">
                                    Read-only
                                  </span>
                                )}
                                {tool.annotations?.destructive && (
                                  <span className="rounded bg-err-bg px-1.5 py-0.5 type-caption text-err">
                                    Destructive
                                  </span>
                                )}
                                {tool.locked_by_config && (
                                  <span className="rounded bg-elevated px-1.5 py-0.5 type-caption text-ink-muted">
                                    Locked by filter rule
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 type-meta text-ink-muted">{tool.description}</p>
                              {tool.schema_changed && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 type-caption text-warn">
                                  <span>{tool.schema_diff ?? 'Schema changed'}</span>
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={() => void handleApproveSchema(tool.public_name)}
                                  >
                                    Approve change
                                  </Button>
                                </div>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-3 pt-0.5">
                              <span className="type-caption text-ink-muted tabular-nums">
                                {formatTokens(tool.est_tokens)}
                              </span>
                              <ToggleSwitch
                                checked={tool.enabled}
                                disabled={tool.locked_by_config}
                                ariaLabel={`Toggle ${tool.upstream_name}`}
                                onCheckedChange={(next) => {
                                  void rpc
                                    .call('toggle_tool', {
                                      public_name: tool.public_name,
                                      server_id: tool.server_id,
                                      upstream_name: tool.upstream_name,
                                      connection_id: tool.connection_id,
                                      enabled: next,
                                    })
                                    .then(() => refreshAll())
                                    .catch((err) =>
                                      reportError(err, `Could not update ${tool.upstream_name}.`),
                                    );
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* SUBTAB 3: INSTANT AUTO-SAVE SETTINGS */}
                {selectedConnectionSubtab === 'settings' && (
                  <div className="space-y-5">
                    <p className="type-meta text-ink-muted">
                      Changes save automatically when you leave a field or toggle a switch.
                    </p>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="conn-name-input"
                          className="mb-1 block type-meta font-medium text-ink-secondary"
                        >
                          Display name
                        </label>
                        <TextField
                          id="conn-name-input"
                          size="md"
                          value={draftName}
                          onChange={(ev) => setDraftName(ev.target.value)}
                          onBlur={() => commitBasicSettings(selectedAccount)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') {
                              ev.preventDefault();
                              commitBasicSettings(selectedAccount);
                            }
                          }}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="conn-account-input"
                          className="mb-1 block type-meta font-medium text-ink-secondary"
                        >
                          Account label
                        </label>
                        <TextField
                          id="conn-account-input"
                          size="md"
                          value={draftAccountLabel}
                          onChange={(ev) => setDraftAccountLabel(ev.target.value)}
                          onBlur={() => commitBasicSettings(selectedAccount)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') {
                              ev.preventDefault();
                              commitBasicSettings(selectedAccount);
                            }
                          }}
                          placeholder="Personal, Work, etc."
                        />
                      </div>
                    </div>

                    {/* Transport-specific fields */}
                    {selectedAccount.transport.kind === 'http' ? (
                      <div className="space-y-4">
                        <div>
                          <label
                            htmlFor="conn-url-input"
                            className="mb-1 block type-meta font-medium text-ink-secondary"
                          >
                            Endpoint URL
                          </label>
                          <TextField
                            id="conn-url-input"
                            type="url"
                            size="md"
                            mono
                            value={draftUrl}
                            onChange={(ev) => setDraftUrl(ev.target.value)}
                            onBlur={() => commitTransportSettings(selectedAccount)}
                            onKeyDown={(ev) => {
                              if (ev.key === 'Enter') {
                                ev.preventDefault();
                                commitTransportSettings(selectedAccount);
                              }
                            }}
                          />
                        </div>

                        <div>
                          <div className="mb-1.5 type-meta font-medium text-ink-secondary">
                            HTTP headers &amp; secrets
                          </div>
                          {catalogForUrl(catalog, selectedAccount.transport.url)?.auth_header === 'Authorization' && (
                            <p className="mb-2 type-meta text-ink-muted">
                              To replace a token, paste the new value. Linetap adds the Bearer prefix.
                            </p>
                          )}
                          <KeyValueEditor
                            entries={selectedAccount.transport.headers}
                            keyPlaceholder="Header name"
                            valuePlaceholder="Value"
                            addLabel="Add header"
                            emptyText="No custom headers configured."
                            onCommit={(headers) => commitTransportSettings(selectedAccount, headers)}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="conn-cmd-input"
                              className="mb-1 block type-meta font-medium text-ink-secondary"
                            >
                              Command
                            </label>
                            <TextField
                              id="conn-cmd-input"
                              size="md"
                              mono
                              value={draftCommand}
                              onChange={(ev) => setDraftCommand(ev.target.value)}
                              onBlur={() => commitTransportSettings(selectedAccount)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') {
                                  ev.preventDefault();
                                  commitTransportSettings(selectedAccount);
                                }
                              }}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="conn-args-input"
                              className="mb-1 block type-meta font-medium text-ink-secondary"
                            >
                              Arguments
                            </label>
                            <TextField
                              id="conn-args-input"
                              size="md"
                              mono
                              value={draftArgs}
                              onChange={(ev) => setDraftArgs(ev.target.value)}
                              onBlur={() => commitTransportSettings(selectedAccount)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') {
                                  ev.preventDefault();
                                  commitTransportSettings(selectedAccount);
                                }
                              }}
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="conn-cwd-input"
                            className="mb-1 block type-meta font-medium text-ink-secondary"
                          >
                            Working folder
                          </label>
                          <div className="flex gap-2">
                            <TextField
                              id="conn-cwd-input"
                              size="md"
                              mono
                              containerClassName="flex-1"
                              value={draftCwd}
                              onChange={(ev) => setDraftCwd(ev.target.value)}
                              onBlur={() => commitTransportSettings(selectedAccount)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') {
                                  ev.preventDefault();
                                  commitTransportSettings(selectedAccount);
                                }
                              }}
                              placeholder="Optional working directory"
                            />
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handlePickCwd(selectedAccount)}
                            >
                              <FolderOpen size={13} aria-hidden="true" />
                              <span>Choose…</span>
                            </Button>
                          </div>
                        </div>

                        <div>
                          <div className="mb-1.5 type-meta font-medium text-ink-secondary">
                            Environment variables &amp; secrets
                          </div>
                          <KeyValueEditor
                            entries={selectedAccount.transport.env}
                            keyPlaceholder="ENV_VAR"
                            valuePlaceholder="Value"
                            addLabel="Add variable"
                            emptyText="No environment variables configured."
                            onCommit={(env) =>
                              commitTransportSettings(selectedAccount, undefined, env)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {/* Allow / Deny Tool Filters */}
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 border-t border-line-subtle pt-4">
                      <div>
                        <label
                          htmlFor="conn-allow-input"
                          className="mb-1 block type-meta font-medium text-ink-secondary"
                        >
                          Allow tool patterns
                        </label>
                        <TextField
                          id="conn-allow-input"
                          size="md"
                          mono
                          value={draftAllowTools}
                          onChange={(ev) => setDraftAllowTools(ev.target.value)}
                          onBlur={() => commitFilters(selectedAccount)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') {
                              ev.preventDefault();
                              commitFilters(selectedAccount);
                            }
                          }}
                          placeholder="Leave empty for all (e.g. list_*, read_*)"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="conn-deny-input"
                          className="mb-1 block type-meta font-medium text-ink-secondary"
                        >
                          Deny tool patterns
                        </label>
                        <TextField
                          id="conn-deny-input"
                          size="md"
                          mono
                          value={draftDenyTools}
                          onChange={(ev) => setDraftDenyTools(ev.target.value)}
                          onBlur={() => commitFilters(selectedAccount)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') {
                              ev.preventDefault();
                              commitFilters(selectedAccount);
                            }
                          }}
                          placeholder="e.g. delete_*, drop_*"
                        />
                      </div>
                    </div>

                    {/* Lifecycle Toggles */}
                    <div className="overflow-hidden divide-y divide-line-subtle rounded-[10px] border border-line-subtle bg-surface">
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <div>
                          <div className="type-meta font-medium text-ink">Auto-restart</div>
                          <div className="type-caption text-ink-muted">
                            Restart automatically with backoff if the server process exits.
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={selectedAccount.auto_restart}
                          ariaLabel="Auto-restart on exit"
                          onCheckedChange={(v) =>
                            void commitServerPatch(selectedAccount, {
                              id: selectedAccount.id,
                              auto_restart: v,
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5">
                        <div>
                          <div className="type-meta font-medium text-ink">Start on demand</div>
                          <div className="type-caption text-ink-muted">
                            Wait to launch until an AI client requests a tool from this server.
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={selectedAccount.lazy_start}
                          ariaLabel="Start on demand"
                          onCheckedChange={(v) =>
                            void commitServerPatch(selectedAccount, {
                              id: selectedAccount.id,
                              lazy_start: v,
                            })
                          }
                        />
                      </div>
                    </div>

                    {/* Advanced disclosure: Server ID & Tool prefix */}
                    <div className="overflow-hidden rounded-[10px] border border-line-subtle bg-surface">
                      <button
                        type="button"
                        onClick={() => setAdvancedOpen((prev) => !prev)}
                        aria-expanded={advancedOpen}
                        className="flex w-full items-center gap-1.5 px-3.5 py-2.5 type-meta font-medium text-ink-secondary hover:text-ink"
                      >
                        <ChevronRight
                          size={13}
                          className={`transition-transform duration-150 ${advancedOpen ? 'rotate-90' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Advanced (Server ID &amp; tool prefix)</span>
                      </button>
                      <CollapsiblePanel open={advancedOpen}>
                        <div className="grid grid-cols-1 gap-3.5 border-t border-line-subtle p-3.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="conn-id-ro"
                              className="mb-1 block type-caption text-ink-muted"
                            >
                              Server ID
                            </label>
                            <TextField
                              id="conn-id-ro"
                              size="md"
                              mono
                              readOnly
                              value={selectedAccount.id}
                              className="text-ink-muted"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="conn-prefix-input"
                              className="mb-1 block type-caption text-ink-muted"
                            >
                              Tool prefix
                            </label>
                            <TextField
                              id="conn-prefix-input"
                              size="md"
                              mono
                              value={draftPrefix}
                              onChange={(ev) => {
                                setDraftPrefix(ev.target.value);
                                setDraftPrefixDirty(true);
                              }}
                              onBlur={() => commitBasicSettings(selectedAccount)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') {
                                  ev.preventDefault();
                                  commitBasicSettings(selectedAccount);
                                }
                              }}
                            />
                          </div>
                        </div>
                      </CollapsiblePanel>
                    </div>

                    {/* Danger Zone */}
                    <section aria-label="Danger zone" className="space-y-2 pt-2">
                      <h3 className="type-meta font-medium text-err">Danger zone</h3>
                      <div className="overflow-hidden divide-y divide-line-subtle rounded-[10px] border border-err/25 bg-surface">
                        {selectedAccount.auth_kind === 'oauth' &&
                          selectedAccount.auth_status === 'authenticated' && (
                            <div className="flex items-center justify-between gap-4 px-4 py-3">
                              <div className="min-w-0">
                                <div className="type-meta font-medium text-ink">Sign out</div>
                                <div className="type-caption text-ink-muted">
                                  Remove stored OAuth tokens for this account. You will need to sign
                                  in again.
                                </div>
                              </div>
                              <Button
                                variant="ghost-danger"
                                size="sm"
                                className="shrink-0"
                                onClick={() => setSignOutTarget(selectedAccount)}
                              >
                                <LogOut size={13} aria-hidden="true" />
                                <span>Sign out</span>
                              </Button>
                            </div>
                          )}
                        <div className="flex items-center justify-between gap-4 px-4 py-3">
                          <div className="min-w-0">
                            <div className="type-meta font-medium text-ink">
                              Remove connection
                            </div>
                            <div className="type-caption text-ink-muted">
                              Disconnect this server from Linetap. Can be undone immediately.
                            </div>
                          </div>
                          <Button
                            variant="ghost-danger"
                            size="sm"
                            className="shrink-0"
                            onClick={() => void handleDelete(selectedAccount)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>Remove</span>
                          </Button>
                        </div>
                      </div>
                    </section>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="linetap-dot-canvas flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            {search.trim() ? (
              <>
                <p className="type-body text-ink-secondary">No matching connections.</p>
                <Button variant="secondary" size="sm" onClick={() => setSearch('')}>Clear filter</Button>
              </>
            ) : connectionGroups.length > 0 ? (
              <p className="type-body text-ink-secondary">Select a connection to see its details.</p>
            ) : (
              <>
                <p className="type-body text-ink-secondary">No connections configured yet.</p>
                <Button variant="primary" size="sm" onClick={() => openAddModal('catalog')}>
                  <Plus size={14} aria-hidden="true" />
                  <span>Add your first connection</span>
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 1-Click Rename Connection / Account Dialog */}
      <DialogShell
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
        title={
          renameTarget
            ? `Rename ${displayConnectionTitle(
                renameTarget.name,
                renameTarget.account_label,
                renameTargetGroup && renameTargetGroup.accounts.length > 1
                  ? renameTarget.id
                  : null,
              )}`
            : 'Rename connection'
        }
        description="Updates apply immediately without re-authenticating or interrupting your connection."
        widthClass="max-w-[460px]"
        footer={
          <>
            <span />
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={renaming || !renameName.trim()}
                onClick={() => void handleSaveRename()}
              >
                {renaming ? 'Saving…' : 'Save name'}
              </Button>
            </div>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="rename-acct-label"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Account label
            </label>
            <TextField
              id="rename-acct-label"
              size="md"
              autoFocus={Boolean(renameTargetGroup && renameTargetGroup.accounts.length > 1)}
              value={renameAccountLabel}
              onChange={(ev) => setRenameAccountLabel(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') {
                  ev.preventDefault();
                  void handleSaveRename();
                }
              }}
              placeholder="Personal, Work (SmartAC), etc."
            />
          </div>
          <div>
            <label
              htmlFor="rename-display-name"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Display name
            </label>
            <TextField
              id="rename-display-name"
              size="md"
              autoFocus={!renameTargetGroup || renameTargetGroup.accounts.length <= 1}
              value={renameName}
              onChange={(ev) => setRenameName(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') {
                  ev.preventDefault();
                  void handleSaveRename();
                }
              }}
            />
          </div>
          <div>
            <label
              htmlFor="rename-prefix-input"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Tool prefix
            </label>
            <TextField
              id="rename-prefix-input"
              size="md"
              mono
              value={renamePrefixDirty ? renamePrefix : renameEffectivePrefix}
              onChange={(ev) => {
                setRenamePrefix(ev.target.value);
                setRenamePrefixDirty(true);
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') {
                  ev.preventDefault();
                  void handleSaveRename();
                }
              }}
            />
            <div className="mt-1.5 type-caption text-ink-muted">
              Your AI apps will see{' '}
              <span className="font-mono text-ink-secondary">{renameEffectivePrefix}__*</span>
            </div>
          </div>
        </div>
      </DialogShell>

      {/* Add Another Account Dialog */}
      <DialogShell
        open={addAccountBase !== null}
        onOpenChange={(open) => {
          if (!open) setAddAccountBase(null);
        }}
        title={addAccountBase ? `Add account to ${addAccountBase.name}` : 'Add account'}
        description="Use a short label like Work or Studio so you always know which account an AI client hits."
        widthClass="max-w-[440px]"
        footer={
          <>
            <span />
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setAddAccountBase(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={addingAccount || !newAccountLabel.trim()}
                onClick={() => void handleCreateAccount()}
              >
                {addingAccount ? 'Adding…' : 'Continue in browser'}
              </Button>
            </div>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="new-acct-label"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Account label
            </label>
            <TextField
              id="new-acct-label"
              size="md"
              autoFocus
              value={newAccountLabel}
              onChange={(ev) => setNewAccountLabel(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') {
                  ev.preventDefault();
                  void handleCreateAccount();
                }
              }}
              placeholder="Work"
            />
          </div>
          <div>
            <label
              htmlFor="new-acct-prefix"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Tool prefix (optional)
            </label>
            <TextField
              id="new-acct-prefix"
              size="md"
              mono
              value={newAccountPrefix}
              onChange={(ev) => setNewAccountPrefix(ev.target.value)}
              placeholder={
                addAccountBase && newAccountLabel.trim()
                  ? deriveAccountToolPrefix(
                      addAccountBase.name,
                      newAccountLabel,
                      addAccountBase.id,
                    )
                  : 'Derived automatically'
              }
            />
          </div>
        </div>
      </DialogShell>

      {/* Explicit Confirmation ONLY for permanent OAuth credential purge */}
      <DialogShell
        open={signOutTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSignOutTarget(null);
        }}
        title={
          signOutTarget
            ? `Sign out of ${displayConnectionTitle(signOutTarget.name, signOutTarget.account_label)}?`
            : 'Sign out?'
        }
        description="Stored OAuth tokens will be permanently removed from this Mac. You will need to sign in again in your browser to reconnect."
        widthClass="max-w-[440px]"
        footer={
          <>
            <span />
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setSignOutTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleConfirmSignOut()}>
                Sign out &amp; remove token
              </Button>
            </div>
          </>
        }
      >
        <p className="type-meta text-ink-secondary">
          Your server configuration and tool preferences stay intact.
        </p>
      </DialogShell>
    </div>
  );
}
