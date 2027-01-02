import {
  Activity,
  MonitorSmartphone,
  Plug,
  Plus,
  Search,
  Settings,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { pluralize } from '../lib/format';
import { SPRING_PILL } from '../lib/motion';
import { useAppStore } from '../lib/store';
import type { NavTab } from '../types/protocol';
import { BrandMark } from './ui/BrandMark';
import { KbdShortcut } from './ui/Kbd';
import { AppTooltip } from './ui/Tooltip';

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
      className="linetap-sidebar flex h-full w-[228px] shrink-0 flex-col border-r border-line-subtle select-none"
    >
      {/* Dedicated macOS traffic-light clearance band (draggable empty space) */}
      <div
        data-linetap-drag="true"
        className="linetap-drag-region linetap-sidebar-traffic-spacer shrink-0"
      />

      {/* Identity + compact quick-actions row matching Linear's macOS sidebar rhythm */}
      <div
        data-linetap-drag="true"
        className="linetap-drag-region mb-2 flex h-[34px] shrink-0 items-center justify-between gap-2 px-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark size={18} className="shrink-0" />
          <span className="type-body truncate font-semibold tracking-[-0.02em] text-ink">
            Linetap
          </span>
        </div>
        <div className="linetap-no-drag flex shrink-0 items-center gap-1">
          <AppTooltip label="Command palette" shortcut="⌘K" side="bottom">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open command palette"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted transition-[color,background-color,transform] duration-150 hover:bg-hover hover:text-ink active:scale-[0.96]"
            >
              <Search size={14} aria-hidden="true" />
            </button>
          </AppTooltip>
          <AppTooltip label="Add connection" shortcut="⌘N" side="bottom">
            <button
              type="button"
              onClick={() => openAddModal('catalog')}
              aria-label="Add connection"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-line bg-elevated text-ink-secondary shadow-2xs transition-[color,background-color,border-color,transform] duration-150 hover:border-line-strong hover:bg-hover hover:text-ink active:scale-[0.96]"
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </AppTooltip>
        </div>
      </div>

      {/* 4 Primary Surfaces */}
      <nav aria-label="Workspace views" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-0.5">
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
            <AppTooltip key={item.id} label={item.label} shortcut={item.shortcut} side="right">
              <button
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex h-[30px] w-full items-center justify-between rounded-[7px] px-2.5 type-label transition-colors duration-150 ${
                  active ? 'text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-nav-pill"
                    aria-hidden="true"
                    transition={SPRING_PILL}
                    className="absolute inset-0 rounded-[7px] bg-active"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2 truncate">
                  <span
                    className={
                      active ? 'text-ink' : 'text-ink-muted group-hover:text-ink-secondary'
                    }
                  >
                    <NavIcon tab={item.id} />
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {badge !== null && (
                  <span
                    className={`relative z-10 tabular-nums rounded-full px-1.5 py-0.5 type-caption font-medium leading-none ${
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
            </AppTooltip>
          );
        })}
      </nav>

      {/* Pinned bottom Settings + single-line calm status footer */}
      <div className="mt-auto space-y-1 border-t border-line-subtle px-2 pt-2 pb-2.5">
        <AppTooltip label="Settings" shortcut="⌘," side="right">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            className={`group relative flex h-[30px] w-full items-center justify-between rounded-[7px] px-2.5 type-label transition-colors duration-150 ${
              activeTab === 'settings'
                ? 'text-ink'
                : 'text-ink-secondary hover:bg-hover hover:text-ink'
            }`}
          >
            {activeTab === 'settings' && (
              <motion.span
                layoutId="sidebar-nav-pill"
                aria-hidden="true"
                transition={SPRING_PILL}
                className="absolute inset-0 rounded-[7px] bg-active"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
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
            <KbdShortcut shortcut="⌘," variant="ghost" className="relative z-10 text-ink-muted" />
          </button>
        </AppTooltip>

        <AppTooltip label="Open gateway diagnostics" side="right">
          <button
            type="button"
            onClick={() => setDiagnosticsOpen(true)}
            aria-label="Open Diagnostics drawer"
            className="flex h-[28px] w-full items-center gap-2 rounded-[7px] px-2.5 type-meta text-ink-muted transition-colors hover:bg-hover hover:text-ink"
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
        </AppTooltip>
      </div>
    </aside>
  );
}
