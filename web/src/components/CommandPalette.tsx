import { Dialog } from '@base-ui/react/dialog';
import { Command } from 'cmdk';
import {
  Activity,
  Copy,
  KeyRound,
  Layers,
  MonitorSmartphone,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  SunMoon,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { buildCommandPaletteItems, type CommandPaletteItem } from '../lib/selectors';
import { useAppStore } from '../lib/store';
import { KbdShortcut } from './ui/Kbd';

const GROUPS: readonly CommandPaletteItem['group'][] = [
  'Actions',
  'Navigation',
  'Clients',
  'Connections',
  'Profiles',
  'Tools',
];

function ItemIcon(props: { readonly item: CommandPaletteItem }) {
  const cls = 'shrink-0 text-ink-muted';
  switch (props.item.action.kind) {
    case 'open_add':
      return <Plus size={14} className={cls} aria-hidden="true" />;
    case 'copy_mcp_url':
      return <Copy size={14} className={cls} aria-hidden="true" />;
    case 'toggle_theme':
      return <SunMoon size={14} className={cls} aria-hidden="true" />;
    case 'open_diagnostics':
      return <Activity size={14} className={cls} aria-hidden="true" />;
    case 'reload_config':
    case 'restart_connection':
      return <RefreshCw size={14} className={cls} aria-hidden="true" />;
    case 'undo':
      return <RotateCcw size={14} className={cls} aria-hidden="true" />;
    case 'connect_client':
      return <MonitorSmartphone size={14} className={cls} aria-hidden="true" />;
    case 'sign_in_connection':
      return <KeyRound size={14} className={cls} aria-hidden="true" />;
    case 'switch_profile':
      return <Layers size={14} className={cls} aria-hidden="true" />;
    case 'disable_unused_tools':
      return <Sparkles size={14} className={cls} aria-hidden="true" />;
    case 'select_tool':
      return <Wrench size={14} className={cls} aria-hidden="true" />;
    case 'rename_connection':
      return <Pencil size={14} className={cls} aria-hidden="true" />;
    default:
      return <Search size={14} className={cls} aria-hidden="true" />;
  }
}

export function CommandPalette() {
  const {
    rpc,
    bootstrap,
    clients,
    connectionGroups,
    profiles,
    activeProfile,
    toolsData,
    commandPaletteOpen,
    setCommandPaletteOpen,
    setActiveTab,
    openAddModal,
    setDiagnosticsOpen,
    cycleTheme,
    copyWithToast,
    triggerUndo,
    openConnectClientModal,
    openConnection,
    openRenameConnection,
    setActiveProfile,
    openTool,
    refreshAll,
    showToast,
    reportError,
  } = useAppStore();

  const items = useMemo(
    () =>
      buildCommandPaletteItems({
        clients,
        groups: connectionGroups,
        profiles,
        activeProfile,
        tools: toolsData?.tools ?? [],
        mcpUrl: bootstrap?.gateway.mcp_url ?? 'http://127.0.0.1:7420/mcp',
        canUndo: bootstrap?.can_undo ?? false,
        undoLabel: bootstrap?.undo_label ?? null,
      }),
    [clients, connectionGroups, profiles, activeProfile, toolsData?.tools, bootstrap],
  );

  const suppressFinalFocusRef = useRef(false);

  useEffect(() => {
    if (commandPaletteOpen) {
      suppressFinalFocusRef.current = false;
    }
  }, [commandPaletteOpen]);

  const execute = async (item: CommandPaletteItem) => {
    const act = item.action;
    suppressFinalFocusRef.current =
      act.kind === 'open_add' ||
      act.kind === 'connect_client' ||
      act.kind === 'rename_connection' ||
      act.kind === 'open_diagnostics';
    setCommandPaletteOpen(false);
    try {
      switch (act.kind) {
        case 'navigate':
          setActiveTab(act.tab);
          break;
        case 'open_add':
          openAddModal('catalog');
          break;
        case 'open_diagnostics':
          setDiagnosticsOpen(true);
          break;
        case 'toggle_theme':
          await cycleTheme();
          break;
        case 'copy_mcp_url':
          await copyWithToast(bootstrap?.gateway.mcp_url ?? 'http://127.0.0.1:7420/mcp', 'MCP URL');
          break;
        case 'undo':
          await triggerUndo();
          break;
        case 'reload_config': {
          const res = await rpc.call('reload_config', {});
          await refreshAll();
          showToast(res.error ? res.error : 'Configuration reloaded', {
            tone: res.error ? 'error' : 'ok',
          });
          break;
        }
        case 'connect_client':
          setActiveTab('clients');
          openConnectClientModal(act.slug);
          break;
        case 'select_connection':
          openConnection(act.serverId);
          break;
        case 'rename_connection':
          openRenameConnection(act.serverId);
          break;
        case 'restart_connection':
          await rpc.call('restart_server', { id: act.serverId });
          await refreshAll();
          showToast(`Restarted ${item.label.replace(/^Restart\s+/, '')}`, { tone: 'ok' });
          break;
        case 'sign_in_connection': {
          await rpc.call('start_oauth', { server_id: act.serverId, open_browser: true });
          await refreshAll();
          showToast('Opened sign-in in your browser');
          break;
        }
        case 'switch_profile':
          setActiveProfile(act.profileName);
          setActiveTab('tools');
          break;
        case 'disable_unused_tools': {
          const unused = (toolsData?.tools ?? []).filter(
            (t) => t.enabled && !t.locked_by_config && t.call_count === 0,
          );
          for (const tool of unused) {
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
          showToast(`Disabled ${unused.length} unused ${unused.length === 1 ? 'tool' : 'tools'}`, {
            tone: 'ok',
          });
          break;
        }
        case 'select_tool':
          openTool(act.publicName);
          break;
      }
    } catch (err) {
      reportError(err, 'Command failed.');
    }
  };

  return (
    <Dialog.Root open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="linetap-backdrop fixed inset-0 z-50 bg-black/50" />
        <Dialog.Viewport className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[14vh]">
          <Dialog.Popup
            finalFocus={() => !suppressFinalFocusRef.current}
            className="linetap-palette w-full max-w-[560px] overflow-hidden rounded-[12px] border border-line bg-elevated text-ink outline-none"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <Dialog.Title className="sr-only">Command palette</Dialog.Title>
            <Command label="Command palette" loop>
              <div className="flex items-center gap-2.5 border-b border-line-subtle px-4 py-3">
                <Search size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
                <Command.Input
                  autoFocus
                  placeholder="Type a command, connection, or tool…"
                  className="w-full bg-transparent type-body text-ink outline-none placeholder:text-[var(--text-placeholder)]"
                />
                <KbdShortcut shortcut="Esc" variant="surface" />
              </div>
              <Command.List className="max-h-[380px] overflow-y-auto overscroll-contain p-2">
                <Command.Empty className="py-10 text-center type-label text-ink-muted">
                  No matching commands or tools.
                </Command.Empty>
                {GROUPS.map((groupName) => {
                  const groupItems = items.filter((item) => item.group === groupName);
                  if (groupItems.length === 0) return null;
                  return (
                    <Command.Group
                      key={groupName}
                      heading={groupName}
                      className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:type-caption [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-muted"
                    >
                      {groupItems.map((item) => (
                        <Command.Item
                          key={item.id}
                          value={`${item.label} ${item.detail} ${item.keywords.join(' ')}`}
                          onSelect={() => void execute(item)}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-[7px] px-2.5 py-2 type-label text-ink-secondary aria-selected:bg-active aria-selected:text-ink"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ItemIcon item={item} />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-ink">{item.label}</div>
                              <div className="truncate type-caption text-ink-muted">
                                {item.detail}
                              </div>
                            </div>
                          </div>
                          {item.shortcut && (
                            <KbdShortcut shortcut={item.shortcut} variant="surface" />
                          )}
                        </Command.Item>
                      ))}
                    </Command.Group>
                  );
                })}
              </Command.List>
            </Command>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
