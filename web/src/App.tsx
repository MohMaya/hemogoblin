import { LucideProvider, RefreshCw } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { AddConnectionModal } from './components/AddConnectionModal';
import { CommandPalette } from './components/CommandPalette';
import { ConnectClientModal } from './components/ConnectClientModal';
import { DiagnosticsDrawer } from './components/DiagnosticsDrawer';
import { Sidebar } from './components/Sidebar';
import { ToastStack } from './components/ToastStack';
import { BrandMark } from './components/ui/BrandMark';
import { Button } from './components/ui/Button';
import { TooltipProvider } from './components/ui/Tooltip';
import { AppStoreProvider, useAppStore } from './lib/store';
import { installNativeWindowDrag } from './lib/windowDrag';
import { ActivityView } from './views/ActivityView';
import { ClientsView } from './views/ClientsView';
import { ConnectionsView } from './views/ConnectionsView';
import { SettingsView } from './views/SettingsView';
import { ToolsView } from './views/ToolsView';

function Shell() {
  const { loading, initialError, activeTab, refreshAll } = useAppStore();

  if (loading) {
    return (
      <div
        data-linetap-drag="true"
        className="flex h-full w-full items-center justify-center bg-app text-ink-muted"
      >
        <div className="type-label flex items-center gap-2.5 font-normal">
          <BrandMark size={20} />
          <span>Connecting to Linetap…</span>
        </div>
      </div>
    );
  }

  if (initialError !== null) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-app p-6 text-ink">
        <div className="max-w-[420px] space-y-3 rounded-[10px] border border-line bg-surface p-5">
          <div className="flex items-center gap-2">
            <BrandMark size={20} />
            <h1 className="type-section text-ink">Cannot reach gateway</h1>
          </div>
          <p className="type-label font-normal text-ink-secondary">{initialError}</p>
          <p className="type-meta text-ink-muted">
            Your configuration file is unchanged. Retry once the local gateway is running.
          </p>
          <Button variant="primary" size="sm" onClick={() => void refreshAll()}>
            <RefreshCw size={13} aria-hidden="true" />
            <span>Retry connection</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden">
      <Sidebar />
      <main className="min-w-0 flex-1 overflow-hidden bg-app">
        <div className="h-full">
          {activeTab === 'clients' && <ClientsView />}
          {activeTab === 'connections' && <ConnectionsView />}
          {activeTab === 'tools' && <ToolsView />}
          {activeTab === 'activity' && <ActivityView />}
          {activeTab === 'settings' && <SettingsView />}
        </div>
      </main>

      <AddConnectionModal />
      <ConnectClientModal />
      <CommandPalette />
      <DiagnosticsDrawer />
      <ToastStack />
    </div>
  );
}

export function App() {
  useEffect(() => installNativeWindowDrag(), []);

  return (
    <MotionConfig reducedMotion="user">
      <LucideProvider strokeWidth={1.75}>
        <TooltipProvider>
          <AppStoreProvider>
            <Shell />
          </AppStoreProvider>
        </TooltipProvider>
      </LucideProvider>
    </MotionConfig>
  );
}
