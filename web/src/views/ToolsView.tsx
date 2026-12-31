import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  MessageSquareCode,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SPRING_PILL } from '../lib/motion';
import {
  hasBlockingOverlay,
  isInteractiveEventTarget,
  stepLinearIndex,
} from '../lib/keyboardNav';
import {
  displayConnectionTitle,
  formatLatencyUs,
  formatTokens,
  pluralize,
} from '../lib/format';
import {
  evaluatePrimaryCapWarning,
  filterAndSortTools,
  isEditableEventTarget,
  type ToolFilterChip,
} from '../lib/selectors';
import { useAppStore } from '../lib/store';
import type {
  InvokeToolPlaygroundResult,
  ToolBulkPreset,
  ToolItem,
} from '../types/protocol';
import { Button } from '../components/ui/Button';
import { DialogShell } from '../components/ui/DialogShell';
import { JsonView } from '../components/ui/JsonView';
import { KbdShortcut } from '../components/ui/Kbd';
import { ToggleSwitch } from '../components/ui/Switch';
import { SearchField, TextField } from '../components/ui/TextField';
import { AppTooltip } from '../components/ui/Tooltip';

type ToolsSubtab = 'tools' | 'resources' | 'prompts';

const BAR_PALETTE: readonly string[] = [
  '#5e6ad2',
  '#30a46c',
  '#e09f3e',
  '#3b82f6',
  '#ec4899',
  '#14b8a6',
];

function buildSampleArguments(schemaJson: string): string {
  try {
    const parsed: unknown = JSON.parse(schemaJson);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return '{}';
    }
    const obj: Record<string, unknown> = Object.fromEntries(Object.entries(parsed));
    const props = obj.properties;
    if (typeof props !== 'object' || props === null || Array.isArray(props)) {
      return '{}';
    }
    const reqSet = new Set(
      Array.isArray(obj.required)
        ? obj.required.filter((v): v is string => typeof v === 'string')
        : [],
    );
    const out: Record<string, unknown> = {};
    for (const [key, spec] of Object.entries(props)) {
      if (reqSet.size > 0 && !reqSet.has(key)) continue;
      const specObj: Record<string, unknown> =
        typeof spec === 'object' && spec !== null && !Array.isArray(spec)
          ? Object.fromEntries(Object.entries(spec))
          : {};
      if (specObj.default !== undefined) {
        out[key] = specObj.default;
      } else if (specObj.type === 'integer' || specObj.type === 'number') {
        out[key] = 10;
      } else if (specObj.type === 'boolean') {
        out[key] = false;
      } else if (specObj.type === 'array') {
        out[key] = [];
      } else {
        out[key] = '';
      }
    }
    return JSON.stringify(out, null, 2);
  } catch {
    return '{}';
  }
}

export function ToolsView() {
  const {
    rpc,
    toolsData,
    profiles,
    activeProfile,
    setActiveProfile,
    connectionGroups,
    expandedToolName,
    setExpandedToolName,
    openConnection,
    anyOverlayOpen,
    refreshAll,
    showToast,
    reportError,
  } = useAppStore();

  const [subtab, setSubtab] = useState<ToolsSubtab>('tools');
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState<ToolFilterChip>('all');
  const [serverFilter, setServerFilter] = useState<string | null>(null);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  // Inline Playground state per expanded tool
  const [playgroundArgs, setPlaygroundArgs] = useState('{}');
  const [playgroundBusy, setPlaygroundBusy] = useState(false);
  const [playgroundRes, setPlaygroundRes] = useState<InvokeToolPlaygroundResult | null>(null);
  const [playgroundErr, setPlaygroundErr] = useState<string | null>(null);

  // Create profile modal
  const [newProfileOpen, setNewProfileOpen] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileMode, setNewProfileMode] = useState<'explicit' | 'dynamic'>('explicit');
  const [newProfileServers, setNewProfileServers] = useState<readonly string[]>([]);

  const currentProfileObj = useMemo(
    () => profiles.find((p) => p.name === activeProfile) ?? profiles[0] ?? null,
    [profiles, activeProfile],
  );

  const filteredTools = useMemo(
    () =>
      filterAndSortTools(toolsData?.tools ?? [], {
        search,
        chip,
        serverId: serverFilter,
      }),
    [toolsData?.tools, search, chip, serverFilter],
  );

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (toolsData?.resources ?? []).filter((r) => {
      if (serverFilter !== null && r.server_id !== serverFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.public_uri.toLowerCase().includes(q) ||
        r.server_name.toLowerCase().includes(q)
      );
    });
  }, [toolsData?.resources, search, serverFilter]);

  const filteredPrompts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (toolsData?.prompts ?? []).filter((p) => {
      if (serverFilter !== null && p.server_id !== serverFilter) return false;
      if (!q) return true;
      return (
        p.public_name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.server_name.toLowerCase().includes(q)
      );
    });
  }, [toolsData?.prompts, search, serverFilter]);

  const unusedEnabledTools = useMemo(
    () =>
      (toolsData?.tools ?? []).filter(
        (t) =>
          t.enabled &&
          !t.locked_by_config &&
          t.call_count === 0 &&
          (serverFilter === null || t.server_id === serverFilter),
      ),
    [toolsData?.tools, serverFilter],
  );

  const capStatus = useMemo(
    () =>
      evaluatePrimaryCapWarning(
        toolsData?.client_cap_warnings ?? [],
        toolsData?.context.active_tools ?? 0,
        toolsData?.profile_mode ?? 'explicit',
      ),
    [toolsData],
  );

  // Sync playground sample JSON when expanding a different tool
  useEffect(() => {
    if (!expandedToolName) {
      setPlaygroundRes(null);
      setPlaygroundErr(null);
      return;
    }
    const found = (toolsData?.tools ?? []).find((t) => t.public_name === expandedToolName);
    if (found) {
      setPlaygroundArgs(buildSampleArguments(found.input_schema_json));
      setPlaygroundRes(null);
      setPlaygroundErr(null);
    }
  }, [expandedToolName, toolsData?.tools]);

  const resolvedActiveToolIndex = useMemo(() => {
    if (subtab !== 'tools' || filteredTools.length === 0) return -1;
    if (activeToolName !== null) {
      const idx = filteredTools.findIndex((t) => t.public_name === activeToolName);
      if (idx >= 0) return idx;
    }
    if (search.trim().length > 0) return 0;
    if (expandedToolName !== null) {
      const idx = filteredTools.findIndex((t) => t.public_name === expandedToolName);
      if (idx >= 0) return idx;
    }
    return -1;
  }, [subtab, filteredTools, activeToolName, search, expandedToolName]);

  const rowVirtualizer = useVirtualizer({
    count: filteredTools.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: (index) => {
      const item = filteredTools[index];
      return item && item.public_name === expandedToolName ? 380 : 56;
    },
    overscan: 8,
  });

  const stepToolSelection = (delta: -1 | 1) => {
    const nextIdx = stepLinearIndex(resolvedActiveToolIndex, delta, filteredTools.length);
    const nextTool = filteredTools[nextIdx];
    if (nextTool) {
      setActiveToolName(nextTool.public_name);
      rowVirtualizer.scrollToIndex(nextIdx, { align: 'auto' });
    }
  };

  // Keyboard navigation: /, ↑/↓/J/K, Enter, Space, Esc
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

      if (subtab !== 'tools' || filteredTools.length === 0) return;

      if (ev.key === 'ArrowDown' || ev.key === 'j' || ev.key === 'J') {
        ev.preventDefault();
        stepToolSelection(1);
        return;
      }
      if (ev.key === 'ArrowUp' || ev.key === 'k' || ev.key === 'K') {
        ev.preventDefault();
        stepToolSelection(-1);
        return;
      }
      if (
        ev.key === 'Enter' &&
        resolvedActiveToolIndex >= 0 &&
        !isInteractiveEventTarget(ev.target)
      ) {
        const tool = filteredTools[resolvedActiveToolIndex];
        if (tool) {
          ev.preventDefault();
          setActiveToolName(tool.public_name);
          setExpandedToolName(
            expandedToolName === tool.public_name ? null : tool.public_name,
          );
        }
        return;
      }
      if (
        ev.key === ' ' &&
        resolvedActiveToolIndex >= 0 &&
        !isInteractiveEventTarget(ev.target)
      ) {
        const tool = filteredTools[resolvedActiveToolIndex];
        if (tool && !tool.locked_by_config) {
          ev.preventDefault();
          void handleToggleTool(tool, !tool.enabled);
        }
        return;
      }
      if (ev.key === 'Escape' && expandedToolName !== null) {
        ev.preventDefault();
        setExpandedToolName(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyOverlayOpen, subtab, filteredTools, resolvedActiveToolIndex, expandedToolName]);

  const handleToggleDynamic = async (nextDynamic: boolean) => {
    if (!currentProfileObj) return;
    try {
      await rpc.call('upsert_profile', {
        name: currentProfileObj.name,
        display_name: currentProfileObj.display_name,
        mode: nextDynamic ? 'dynamic' : 'explicit',
        servers: currentProfileObj.servers,
        disabled_tools: currentProfileObj.disabled_tools,
        allow_tools: currentProfileObj.allow_tools,
        deny_tools: currentProfileObj.deny_tools,
      });
      await refreshAll();
      showToast(
        nextDynamic
          ? `Dynamic discovery enabled for ${currentProfileObj.display_name}`
          : `Explicit tool list restored for ${currentProfileObj.display_name}`,
        { tone: 'ok', undoAvailable: true },
      );
    } catch (err) {
      reportError(err, 'Could not change discovery mode.');
    }
  };

  const handleToggleTool = async (tool: ToolItem, next: boolean) => {
    try {
      await rpc.call('toggle_tool', {
        public_name: tool.public_name,
        server_id: tool.server_id,
        upstream_name: tool.upstream_name,
        connection_id: tool.connection_id,
        enabled: next,
        profile: activeProfile,
      });
      await refreshAll();
    } catch (err) {
      reportError(err, `Could not update ${tool.public_name}.`);
    }
  };

  const handleBulkPreset = async (preset: ToolBulkPreset) => {
    const targetServers =
      serverFilter !== null
        ? [serverFilter]
        : (toolsData?.context.per_server ?? []).map((s) => s.server_id);
    if (targetServers.length === 0) return;
    try {
      for (const sid of targetServers) {
        await rpc.call('set_server_tools_bulk', {
          server_id: sid,
          preset,
          profile: activeProfile,
        });
      }
      await refreshAll();
      const label =
        preset === 'all_on' ? 'Enabled all tools' : preset === 'read_only' ? 'Enabled read-only tools' : 'Disabled all tools';
      showToast(label, { tone: 'ok', undoAvailable: true });
    } catch (err) {
      reportError(err, 'Could not apply bulk tool preset.');
    }
  };

  const handlePruneUnused = async () => {
    if (unusedEnabledTools.length === 0) return;
    try {
      for (const tool of unusedEnabledTools) {
        await rpc.call('toggle_tool', {
          public_name: tool.public_name,
          server_id: tool.server_id,
          upstream_name: tool.upstream_name,
          connection_id: tool.connection_id,
          enabled: false,
          profile: activeProfile,
        });
      }
      await refreshAll();
      showToast(`Disabled ${pluralize(unusedEnabledTools.length, 'unused tool')}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, 'Could not disable unused tools.');
    }
  };

  const handleApproveSchema = async (publicName: string) => {
    try {
      await rpc.call('approve_tool_schema', { public_name: publicName });
      await refreshAll();
      showToast(`Approved schema update for ${publicName}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, 'Could not approve tool schema.');
    }
  };

  const handleRunPlayground = async (tool: ToolItem) => {
    setPlaygroundBusy(true);
    setPlaygroundErr(null);
    try {
      const res = await rpc.call('invoke_tool_playground', {
        public_name: tool.public_name,
        arguments_json: playgroundArgs,
      });
      setPlaygroundRes(res);
    } catch (err) {
      setPlaygroundErr(err instanceof Error ? err.message : 'Tool invocation failed.');
    } finally {
      setPlaygroundBusy(false);
    }
  };

  const handleCreateProfile = async () => {
    const clean = newProfileName.trim();
    if (!clean) return;
    try {
      const res = await rpc.call('upsert_profile', {
        name: clean.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        display_name: clean,
        mode: newProfileMode,
        servers: newProfileServers,
      });
      await refreshAll();
      setActiveProfile(res.profile.name);
      setNewProfileOpen(false);
      setNewProfileName('');
      setNewProfileServers([]);
      showToast(`Created profile ${res.profile.display_name}`, { tone: 'ok', undoAvailable: true });
    } catch (err) {
      reportError(err, 'Could not create profile.');
    }
  };

  const handleDeleteProfile = async (name: string) => {
    try {
      const res = await rpc.call('delete_profile', { name });
      await refreshAll();
      setActiveProfile('default');
      showToast(res.undo_label || `Deleted profile ${name}`, {
        tone: 'neutral',
        undoAvailable: true,
      });
    } catch (err) {
      reportError(err, 'Could not delete profile.');
    }
  };

  const filterChips: readonly { readonly id: ToolFilterChip; readonly label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'enabled', label: 'Enabled' },
    { id: 'disabled', label: 'Disabled' },
    { id: 'read_only', label: 'Read-only' },
    { id: 'destructive', label: 'Destructive' },
    { id: 'schema_changed', label: 'Schema changed' },
  ];

  const perServer = toolsData?.context.per_server ?? [];
  const totalActiveTokens = toolsData?.context.total_active_tokens ?? 0;
  const dynamicMetaTokens = toolsData?.context.dynamic_meta_tokens ?? 620;
  const isDynamic = toolsData?.profile_mode === 'dynamic';
  const allAccounts = connectionGroups.flatMap((g) => g.accounts);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      {/* Header with Profile Switcher & Dynamic Discovery toggle */}
      <header
        data-hemo-drag="true"
        className="hemo-drag-region flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-line-subtle px-6"
      >
        <div className="hemo-no-drag flex items-center gap-3">
          <h1 className="type-section text-ink">Tools</h1>
          <div className="flex items-center gap-1.5">
            <Layers size={13} className="text-ink-muted" aria-hidden="true" />
            <select
              aria-label="Active profile"
              value={activeProfile}
              onChange={(ev) => setActiveProfile(ev.target.value)}
              className="h-[30px] rounded-[7px] border border-line bg-[var(--input-bg)] px-2.5 type-meta text-ink transition-colors hover:border-line-strong focus:border-accent/70 focus:ring-[3px] focus:ring-accent/15 focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.display_name}
                </option>
              ))}
            </select>
            <AppTooltip label="Create a client profile" side="bottom">
              <Button variant="ghost" size="xs" onClick={() => setNewProfileOpen(true)}>
                <Plus size={12} aria-hidden="true" />
                <span>Profile</span>
              </Button>
            </AppTooltip>
            {currentProfileObj && !currentProfileObj.is_implicit && !currentProfileObj.is_default && (
              <AppTooltip label="Delete this custom profile" side="bottom">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void handleDeleteProfile(currentProfileObj.name)}
                  aria-label={`Delete profile ${currentProfileObj.display_name}`}
                  className="text-ink-muted hover:text-err"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </Button>
              </AppTooltip>
            )}
          </div>
        </div>

        <div className="hemo-no-drag flex items-center gap-3">
          <div
            data-hemo-no-drag="true"
            className="flex items-center gap-2 rounded-[7px] border border-line-subtle bg-surface px-2.5 py-1"
          >
            <div className="text-right">
              <div className="type-meta font-medium text-ink leading-tight">
                Dynamic discovery
              </div>
              <div className="type-caption text-ink-muted tabular-nums leading-tight">
                {isDynamic
                  ? `~${dynamicMetaTokens} tok (saving ${formatTokens(Math.max(0, totalActiveTokens - dynamicMetaTokens))})`
                  : `hemo_search_tools + hemo_call_tool (~${dynamicMetaTokens} tok)`}
              </div>
            </div>
            <ToggleSwitch
              checked={isDynamic}
              ariaLabel="Toggle dynamic tool discovery"
              onCheckedChange={(v) => void handleToggleDynamic(v)}
            />
          </div>
        </div>
      </header>

      {/* Context Budget Bar + Client Cap + Sub-tabs + Controls */}
      <div className="shrink-0 border-b border-line-subtle px-6 py-3.5">
        <div className="mx-auto w-full max-w-[960px] space-y-3">
        {/* Context Budget & Client Cap */}
        <div className="rounded-[9px] border border-line-subtle bg-surface px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 type-meta">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium text-ink tabular-nums">
                {isDynamic ? formatTokens(dynamicMetaTokens) : formatTokens(totalActiveTokens)} active context
              </span>
              <span className="type-meta text-ink-muted tabular-nums">
                {pluralize(toolsData?.context.active_tools ?? 0, 'active tool')} ·{' '}
                {formatTokens(toolsData?.context.total_saved_tokens ?? 0)} saved
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 type-caption font-medium tabular-nums ${
                capStatus.severity === 'exceeded'
                  ? 'bg-err-bg text-err'
                  : capStatus.severity === 'warning'
                    ? 'bg-warn-bg text-warn'
                    : 'bg-ok-bg text-ok'
              }`}
            >
              {capStatus.severity !== 'healthy' && (
                <AlertTriangle size={12} aria-hidden="true" />
              )}
              <span>{capStatus.message.replace(/\.$/, '')}</span>
            </span>
          </div>

          {/* Segmented proportional bar */}
          <div
            aria-label="Context token distribution by server"
            className="flex h-[7px] w-full overflow-hidden rounded-full bg-active"
          >
            {perServer.map((srv, idx) => {
              const pct =
                totalActiveTokens > 0 ? (srv.active_tokens / totalActiveTokens) * 100 : 0;
              if (pct <= 0) return null;
              const selected = serverFilter === null || serverFilter === srv.server_id;
              return (
                <AppTooltip
                  key={srv.server_id}
                  label={`${displayConnectionTitle(srv.server_name, srv.account_label)}: ${formatTokens(srv.active_tokens)}`}
                  side="top"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setServerFilter((cur) => (cur === srv.server_id ? null : srv.server_id))
                    }
                    aria-label={`Filter by ${displayConnectionTitle(srv.server_name, srv.account_label)}`}
                    style={{
                      width: `${Math.max(pct, 1.5)}%`,
                      backgroundColor: BAR_PALETTE[idx % BAR_PALETTE.length],
                      opacity: selected ? 1 : 0.25,
                    }}
                    className="h-full transition-opacity"
                  />
                </AppTooltip>
              );
            })}
          </div>

          {/* Clickable server filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setServerFilter(null)}
              className={`relative rounded-full px-2.5 py-0.5 type-caption font-medium transition-colors ${
                serverFilter === null
                  ? 'text-ink'
                  : 'text-ink-muted hover:bg-hover hover:text-ink'
              }`}
            >
              {serverFilter === null && (
                <motion.span
                  layoutId="tools-server-filter"
                  aria-hidden="true"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-full bg-active"
                />
              )}
              <span className="relative z-10">All servers</span>
            </button>
            {perServer.map((srv, idx) => {
              const active = serverFilter === srv.server_id;
              return (
                <button
                  key={srv.server_id}
                  type="button"
                  onClick={() => setServerFilter((cur) => (cur === srv.server_id ? null : srv.server_id))}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 type-caption font-medium tabular-nums transition-colors ${
                    active ? 'text-ink' : 'text-ink-muted hover:bg-hover hover:text-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="tools-server-filter"
                      aria-hidden="true"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-full bg-active"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-[6px] w-[6px] rounded-full"
                      style={{ backgroundColor: BAR_PALETTE[idx % BAR_PALETTE.length] }}
                    />
                    <span>{displayConnectionTitle(srv.server_name, srv.account_label)}</span>
                    <span className="text-ink-muted">{formatTokens(srv.active_tokens)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sub-tabs (Tools / Resources / Prompts) + Search + Bulk Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {(() => {
            const capTabs: readonly { readonly id: ToolsSubtab; readonly label: string }[] = [
              { id: 'tools', label: `Tools (${filteredTools.length})` },
              { id: 'resources', label: `Resources (${filteredResources.length})` },
              { id: 'prompts', label: `Prompts (${filteredPrompts.length})` },
            ];
            return (
              <div className="flex items-center gap-4" role="tablist" aria-label="Capability type">
                {capTabs.map((st) => {
                  const active = subtab === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSubtab(st.id)}
                      className={`relative pb-1.5 type-meta font-medium tabular-nums transition-colors ${
                        active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {st.label}
                      {active && (
                        <motion.span
                          layoutId="tools-subtab-underline"
                          aria-hidden="true"
                          transition={SPRING_PILL}
                          className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-ink"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              ref={searchRef}
              size="sm"
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
              onClear={() => setSearch('')}
              onKeyDown={(ev) => {
                if (subtab !== 'tools') return;
                if (ev.key === 'ArrowDown') {
                  ev.preventDefault();
                  stepToolSelection(1);
                } else if (ev.key === 'ArrowUp') {
                  ev.preventDefault();
                  stepToolSelection(-1);
                } else if (ev.key === 'Enter' && resolvedActiveToolIndex >= 0) {
                  ev.preventDefault();
                  const tool = filteredTools[resolvedActiveToolIndex];
                  if (tool) {
                    setActiveToolName(tool.public_name);
                    setExpandedToolName(
                      expandedToolName === tool.public_name ? null : tool.public_name,
                    );
                  }
                  ev.currentTarget.blur();
                }
              }}
              placeholder="Search tools…"
              shortcut="/"
              aria-label="Search tools, resources, or prompts"
              containerClassName="w-[230px]"
            />

            {subtab === 'tools' && (
              <div className="flex items-center gap-1">
                <Button variant="secondary" size="xs" onClick={() => void handleBulkPreset('all_on')}>
                  All on
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void handleBulkPreset('read_only')}
                >
                  Read-only
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void handleBulkPreset('all_off')}
                >
                  All off
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Filter chips + usage-aware pruning nudge */}
        {subtab === 'tools' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {filterChips.map((fc) => {
                const active = chip === fc.id;
                return (
                  <button
                    key={fc.id}
                    type="button"
                    onClick={() => setChip(fc.id)}
                    className={`relative rounded-full px-2.5 py-0.5 type-meta font-medium transition-colors ${
                      active ? 'text-ink' : 'text-ink-muted hover:bg-hover hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="tools-chip-filter"
                        aria-hidden="true"
                        transition={SPRING_PILL}
                        className="absolute inset-0 rounded-full bg-active"
                      />
                    )}
                    <span className="relative z-10">{fc.label}</span>
                  </button>
                );
              })}
            </div>

            {unusedEnabledTools.length > 0 && (
              <button
                type="button"
                onClick={() => void handlePruneUnused()}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 type-caption text-ink-secondary transition-colors hover:bg-hover hover:text-ink tabular-nums"
              >
                <Sparkles size={12} className="text-accent" aria-hidden="true" />
                <span>
                  {pluralize(unusedEnabledTools.length, 'unused tool')} · Disable to save{' '}
                  {formatTokens(unusedEnabledTools.reduce((s, t) => s + t.est_tokens, 0))}
                </span>
              </button>
            )}
          </div>
        )}
        </div>
      </div>

      {/* MAIN SCROLL AREA */}
      {subtab === 'tools' && (
        <div ref={scrollParentRef} className="flex-1 overflow-y-auto px-6 py-3">
          <div className="mx-auto w-full max-w-[960px]">
          {filteredTools.length === 0 ? (
            <div className="py-12 text-center type-label text-ink-muted">
              No tools match the current filters.
            </div>
          ) : (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const tool = filteredTools[vRow.index];
                if (!tool) return null;
                const expanded = expandedToolName === tool.public_name;
                const isActive = vRow.index === resolvedActiveToolIndex;

                return (
                  <div
                    key={tool.public_name}
                    data-index={vRow.index}
                    data-active={isActive ? 'true' : undefined}
                    ref={rowVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="pb-1.5"
                  >
                    <div
                      className={`overflow-hidden rounded-[8px] border transition-colors ${
                        isActive && expanded
                          ? 'border-accent/60 bg-surface ring-1 ring-accent/20'
                          : isActive
                            ? 'border-accent/60 bg-active/40 ring-1 ring-accent/20'
                            : expanded
                              ? 'border-line-strong bg-surface'
                              : 'border-line-subtle bg-surface/70 hover:border-line'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveToolName(tool.public_name);
                            setExpandedToolName(expanded ? null : tool.public_name);
                          }}
                          aria-expanded={expanded}
                          className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        >
                          <span className="mt-0.5 text-ink-muted">
                            {expanded ? (
                              <ChevronDown size={14} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={14} aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono type-meta font-medium text-ink">
                                {tool.public_name}
                              </span>
                              {tool.annotations?.read_only && (
                                <span className="rounded border border-line-subtle bg-elevated px-1.5 py-0.5 type-caption text-ink-muted">
                                  Read-only
                                </span>
                              )}
                              {tool.annotations?.destructive && (
                                <span className="rounded bg-err-bg px-1.5 py-0.5 type-caption font-medium text-err">
                                  Destructive
                                </span>
                              )}
                              {tool.schema_changed && (
                                <span className="inline-flex items-center gap-1 rounded bg-warn-bg px-1.5 py-0.5 type-caption font-medium text-warn">
                                  <ShieldAlert size={10} aria-hidden="true" />
                                  Schema changed
                                </span>
                              )}
                              {tool.call_count === 0 && (
                                <span className="type-caption text-ink-muted tabular-nums">
                                  0 calls
                                </span>
                              )}
                              {isActive && !expanded && (
                                <KbdShortcut shortcut="↵" variant="compact" />
                              )}
                            </div>
                            <div className="mt-0.5 truncate type-meta text-ink-muted">
                              {displayConnectionTitle(tool.server_name, tool.account_label)} —{' '}
                              {tool.description}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-3">
                          {tool.locked_by_config && (
                            <AppTooltip
                              label="Controlled by connection allow/deny filter rule"
                              side="top"
                            >
                              <button
                                type="button"
                                onClick={() => openConnection(tool.server_id, 'settings')}
                                className="inline-flex items-center gap-1 rounded-[5px] border border-line-subtle bg-elevated px-2 py-0.5 type-caption text-ink-muted hover:text-ink"
                              >
                                <Lock size={10} aria-hidden="true" />
                                <span>Filter rule</span>
                                <ExternalLink size={10} aria-hidden="true" />
                              </button>
                            </AppTooltip>
                          )}
                          <span className="w-[62px] text-right type-meta text-ink-secondary tabular-nums">
                            {formatTokens(tool.est_tokens)}
                          </span>
                          <ToggleSwitch
                            checked={tool.enabled}
                            disabled={tool.locked_by_config}
                            ariaLabel={`Enable ${tool.public_name}`}
                            onCheckedChange={(v) => void handleToggleTool(tool, v)}
                          />
                        </div>
                      </div>

                      {expanded && (
                        <div className="space-y-3.5 border-t border-line-subtle bg-elevated/50 px-4 py-3.5">
                          <p className="max-w-[65ch] type-meta leading-relaxed text-ink-secondary">
                            {tool.description}
                          </p>

                          {tool.schema_changed && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-line bg-warn-bg/60 px-3 py-2 type-meta">
                              <div className="text-warn">
                                <span className="font-medium">Rug-pull guard:</span>{' '}
                                {tool.schema_diff ?? 'Tool schema changed since last approval.'}
                              </div>
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => void handleApproveSchema(tool.public_name)}
                              >
                                Approve change
                              </Button>
                            </div>
                          )}

                          {tool.llm_name_warning && (
                            <div className="rounded-[7px] bg-warn-bg/50 px-3 py-1.5 type-meta text-warn">
                              {tool.llm_name_warning}
                            </div>
                          )}

                          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                            <JsonView
                              raw={tool.input_schema_json}
                              label="Parameter schema"
                              maxHeightClass="max-h-[210px]"
                              onCopied={() => showToast('Copied schema', { tone: 'ok' })}
                            />

                            {/* Inline Tool Playground */}
                            <div className="space-y-2 rounded-[8px] border border-line bg-surface p-3">
                              <div className="flex items-center justify-between">
                                <span className="type-meta font-medium text-ink">
                                  Tool playground
                                </span>
                                <Button
                                  variant="primary"
                                  size="xs"
                                  disabled={playgroundBusy}
                                  onClick={() => void handleRunPlayground(tool)}
                                >
                                  <Play size={11} aria-hidden="true" />
                                  <span>{playgroundBusy ? 'Running…' : 'Run tool'}</span>
                                  {!playgroundBusy && (
                                    <KbdShortcut shortcut="⌘↵" variant="ghost" className="text-btn-primary-ink" />
                                  )}
                                </Button>
                              </div>

                              <textarea
                                value={playgroundArgs}
                                onChange={(ev) => setPlaygroundArgs(ev.target.value)}
                                onKeyDown={(ev) => {
                                  if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
                                    ev.preventDefault();
                                    void handleRunPlayground(tool);
                                  }
                                }}
                                aria-label={`JSON arguments for ${tool.public_name}`}
                                rows={4}
                                className="w-full rounded-[6px] border border-line bg-[var(--bg-code)] p-2 font-mono type-meta text-ink focus:border-line-strong focus:outline-none"
                              />

                              {playgroundErr && (
                                <div role="alert" className="rounded bg-err-bg px-2.5 py-1.5 type-meta text-err">
                                  {playgroundErr}
                                </div>
                              )}

                              {playgroundRes && (
                                <JsonView
                                  raw={playgroundRes.result_json}
                                  label={`${playgroundRes.is_error ? 'Error result' : 'Result'} · ${formatLatencyUs(playgroundRes.latency_us)}`}
                                  maxHeightClass="max-h-[160px]"
                                  onCopied={() => showToast('Copied tool result', { tone: 'ok' })}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}

      {subtab === 'resources' && (
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {filteredResources.length === 0 ? (
            <div className="py-12 text-center type-label text-ink-muted">
              No resources exposed in this profile.
            </div>
          ) : (
            <div className="mx-auto max-w-[960px] overflow-hidden divide-y divide-line-subtle rounded-[9px] border border-line bg-surface">
              {filteredResources.map((res) => (
                <div
                  key={res.public_uri}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="type-label font-medium text-ink">{res.name}</div>
                      <div className="truncate font-mono type-caption text-ink-muted">
                        {res.public_uri}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 type-meta text-ink-muted">{res.server_name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subtab === 'prompts' && (
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {filteredPrompts.length === 0 ? (
            <div className="py-12 text-center type-label text-ink-muted">
              No prompts exposed in this profile.
            </div>
          ) : (
            <div className="mx-auto max-w-[960px] overflow-hidden divide-y divide-line-subtle rounded-[9px] border border-line bg-surface">
              {filteredPrompts.map((prompt) => (
                <div
                  key={prompt.public_name}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <MessageSquareCode
                      size={14}
                      className="mt-0.5 shrink-0 text-ink-muted"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-mono type-meta font-medium text-ink">
                        {prompt.public_name}
                      </div>
                      <div className="mt-0.5 type-meta text-ink-muted">{prompt.description}</div>
                    </div>
                  </div>
                  <span className="shrink-0 type-meta text-ink-muted">{prompt.server_name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Profile Modal */}
      <DialogShell
        open={newProfileOpen}
        onOpenChange={setNewProfileOpen}
        title="New tool profile"
        description="Assign tailored subsets of connections or dynamic discovery per AI client."
        widthClass="max-w-[460px]"
        footer={
          <>
            <span />
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setNewProfileOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!newProfileName.trim()}
                onClick={() => void handleCreateProfile()}
              >
                Create profile
              </Button>
            </div>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="profile-name-input"
              className="mb-1 block type-meta font-medium text-ink-secondary"
            >
              Profile name
            </label>
            <TextField
              id="profile-name-input"
              size="md"
              autoFocus
              value={newProfileName}
              onChange={(ev) => setNewProfileName(ev.target.value)}
              placeholder="Coding, Design, Support…"
            />
          </div>

          <div>
            <div className="mb-1 type-meta font-medium text-ink-secondary">Discovery mode</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewProfileMode('explicit')}
                className={`rounded-[7px] border p-2.5 text-left type-meta transition-colors ${
                  newProfileMode === 'explicit'
                    ? 'border-line-strong bg-active text-ink'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <div className="font-medium text-ink">Explicit tools</div>
                <div className="mt-0.5 type-caption text-ink-muted">
                  Expose selected tools directly
                </div>
              </button>
              <button
                type="button"
                onClick={() => setNewProfileMode('dynamic')}
                className={`rounded-[7px] border p-2.5 text-left type-meta transition-colors ${
                  newProfileMode === 'dynamic'
                    ? 'border-line-strong bg-active text-ink'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <div className="font-medium text-ink">Dynamic discovery</div>
                <div className="mt-0.5 type-caption text-ink-muted">
                  2 meta-tools (~620 tok total)
                </div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 type-meta font-medium text-ink-secondary">
              Included connections (leave empty for all)
            </div>
            <div className="max-h-[160px] space-y-1 overflow-y-auto rounded-[7px] border border-line bg-surface p-2">
              {allAccounts.map((acct) => {
                const checked = newProfileServers.includes(acct.id);
                return (
                  <label
                    key={acct.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 type-meta hover:bg-hover"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(ev) => {
                        if (ev.target.checked) {
                          setNewProfileServers((prev) => [...prev, acct.id]);
                        } else {
                          setNewProfileServers((prev) => prev.filter((id) => id !== acct.id));
                        }
                      }}
                    />
                    <span className="text-ink">
                      {displayConnectionTitle(acct.name, acct.account_label)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </DialogShell>
    </div>
  );
}
