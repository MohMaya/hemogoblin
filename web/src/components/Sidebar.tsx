import {
  Activity,
  MonitorSmartphone,
  Plug,
  Plus,
  Search,
  Settings,
  Wrench,
} from 'lucide-react';
import { pluralize } from '../lib/format';
import { useAppStore } from '../lib/store';
import type { NavTab } from '../types/protocol';
import { BrandMark } from './ui/BrandMark';

interface NavItemDef {
  readonly id: NavTab;
  readonly label: string;
  readonly shortcut: string;
}

const PRIMARY_NAV: readonly NavItemDef[] = [
  { id: 'clients', label: 'Clients', shortcut: '⌘1' },
  { id: 'connections', label: 'Connections', shortcut: '⌘2' },
  { id: 'tools', label: 'Tools', shortcut: '⌘3' },
  { id: 'activity', label: 'Activity', shortcut: '⌘4' },
];

function NavIcon(props: { readonly tab: NavTab }) {
  switch (props.tab) {
    case 'clients':
      return <MonitorSmartphone size={15} aria-hidden="true" className="shrink-0" />;
    case 'connections':
      return <Plug size={15} aria-hidden="true" className="shrink-0" />;
    case 'tools':
      return <Wrench size={15} aria-hidden="true" className="shrink-0" />;
    case 'activity':
      return <Activity size={15} aria-hidden="true" className="shrink-0" />;
    case 'settings':
      return <Settings size={15} aria-hidden="true" className="shrink-0" />;
  }
}

export function Sidebar() {
  const {
    bootstrap,
    activeTab,
    setActiveTab,
    openAddModal,
    setCommandPaletteOpen,
    setDiagnosticsOpen,
    activityErrorCount,
  } = useAppStore();

  const listening = bootstrap?.gateway.listening ?? false;
  const activeTools = bootstrap?.counts.tools_active ?? 0;
  const attentionCount = bootstrap?.needs_attention_count ?? 0;
  const connectedServers = bootstrap?.counts.servers_connected ?? 0;
  const totalServers = bootstrap?.counts.servers_total ?? 0;

  return (
    <aside
      aria-label="Primary navigation"
      className="hemo-sidebar flex h-full w-[224px] shrink-0 flex-col border-r border-line-subtle select-none"
    >
      {/* Native macOS titlebar drag strip clearing traffic lights */}
      <div
        data-hemo-drag="true"
        className="hemo-drag-region flex h-[38px] shrink-0 items-center justify-end px-3"
      />

      {/* Brand + quick Add */}
      <div className="hemo-no-drag flex items-center justify-between px-3 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark size={19} className="shrink-0" />
          <span className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-ink">
            Hemogoblin
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('catalog')}
          aria-label="Add connection"
          title="Add connection (⌘N)"
          className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] border border-line bg-elevated text-ink-secondary transition-colors hover:bg-hover hover:text-ink"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Command Palette trigger */}
      <div className="px-2.5 pb-2.5">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label="Open command palette"
          className="flex h-7 w-full items-center justify-between rounded-[6px] border border-line bg-elevated/70 px-2.5 text-[12.5px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <Search size={13} aria-hidden="true" className="shrink-0" />
            <span>Search…</span>
          </span>
          <kbd className="font-sans text-[11px] text-ink-muted">⌘K</kbd>
        </button>
      </div>

      {/* 4 Primary Surfaces */}
      <nav aria-label="Workspace views" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
        {PRIMARY_NAV.map((item) => {
          const active = activeTab === item.id;
          let badge: string | null = null;
          let badgeTone: 'neutral' | 'warn' | 'err' = 'neutral';

          if (item.id === 'clients' && attentionCount > 0) {
            badge = String(attentionCount);
            badgeTone = 'warn';
          } else if (item.id === 'connections' && totalServers > 0) {
            badge = `${connectedServers}/${totalServers}`;
          } else if (item.id === 'tools' && activeTools > 0) {
            badge = String(activeTools);
          } else if (item.id === 'activity' && activityErrorCount > 0) {
            badge = String(activityErrorCount);
            badgeTone = 'err';
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              title={`${item.label} (${item.shortcut})`}
              className={`group flex h-[30px] w-full items-center justify-between rounded-[6px] px-2.5 text-[13px] transition-colors duration-100 ${
                active
                  ? 'bg-active font-medium text-ink'
                  : 'text-ink-secondary hover:bg-hover hover:text-ink'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span className={active ? 'text-ink' : 'text-ink-muted group-hover:text-ink-secondary'}>
                  <NavIcon tab={item.id} />
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {badge !== null && (
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] leading-none font-medium ${
                    badgeTone === 'err'
                      ? 'bg-err-bg text-err'
                      : badgeTone === 'warn'
                        ? 'bg-warn-bg text-warn'
                        : 'text-ink-muted'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Pinned bottom Settings + single-line calm status footer */}
      <div className="mt-auto border-t border-line-subtle px-2 pt-2 pb-2.5 space-y-1">
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          title="Settings (⌘,)"
          className={`group flex h-[30px] w-full items-center justify-between rounded-[6px] px-2.5 text-[13px] transition-colors duration-100 ${
            activeTab === 'settings'
              ? 'bg-active font-medium text-ink'
              : 'text-ink-secondary hover:bg-hover hover:text-ink'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={
                activeTab === 'settings'
                  ? 'text-ink'
                  : 'text-ink-muted group-hover:text-ink-secondary'
              }
            >
              <NavIcon tab="settings" />
            </span>
            <span>Settings</span>
          </span>
          <span className="text-[11px] text-ink-muted">⌘,</span>
        </button>

        <button
          type="button"
          onClick={() => setDiagnosticsOpen(true)}
          aria-label="Open Diagnostics drawer"
          className="flex h-[28px] w-full items-center gap-2 rounded-[6px] px-2.5 text-[12px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <span
            aria-hidden="true"
            className={`h-[7px] w-[7px] shrink-0 rounded-full ${
              bootstrap?.gateway.listener_error
                ? 'bg-err-dot'
                : listening
                  ? 'bg-ok-dot'
                  : 'bg-warn-dot'
            }`}
          />
          <span className="truncate tabular-nums">
            {bootstrap?.gateway.listener_error
              ? 'Listener issue'
              : listening
                ? `Online · ${pluralize(activeTools, 'tool')}`
                : 'Starting…'}
          </span>
        </button>
      </div>
    </aside>
  );
}
