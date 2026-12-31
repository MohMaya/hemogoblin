import { Dialog } from '@base-ui/react/dialog';
import { RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import {
  formatDurationMs,
  formatKb,
  formatLatencyUs,
  formatRelativeTime,
  pluralize,
} from '../lib/format';
import { useAppStore } from '../lib/store';
import { Button } from './ui/Button';
import { ToggleSwitch } from './ui/Switch';

export function DiagnosticsDrawer() {
  const {
    rpc,
    bootstrap,
    diagnostics,
    diagnosticsOpen,
    setDiagnosticsOpen,
    refreshDiagnostics,
    refreshAll,
    reportError,
    showToast,
  } = useAppStore();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshDiagnostics();
    } catch (err) {
      reportError(err, 'Could not refresh diagnostics.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleDebug = async (enabled: boolean) => {
    try {
      await rpc.call('update_settings', { debug: enabled });
      await Promise.all([refreshAll(), refreshDiagnostics()]);
      showToast(enabled ? 'Debug tracing enabled' : 'Debug tracing disabled');
    } catch (err) {
      reportError(err, 'Could not update debug mode.');
    }
  };

  return (
    <Dialog.Root open={diagnosticsOpen} onOpenChange={setDiagnosticsOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="hemo-backdrop fixed inset-0 z-50 bg-black/45" />
        <Dialog.Popup
          className="hemo-drawer fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-[460px] flex-col border-l border-line bg-elevated text-ink"
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          <div className="flex items-center justify-between border-b border-line-subtle px-5 py-3.5">
            <div>
              <Dialog.Title className="text-[14.5px] font-semibold text-ink">
                Diagnostics
              </Dialog.Title>
              <Dialog.Description className="text-[12px] text-ink-muted tabular-nums">
                {bootstrap?.gateway.mcp_url ?? 'http://127.0.0.1:7420/mcp'}
                {diagnostics ? ` · Up ${formatDurationMs(diagnostics.uptime_ms)}` : ''}
              </Dialog.Description>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                aria-label="Refresh diagnostics"
              >
                <RefreshCw
                  size={13}
                  className={refreshing ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
              <Dialog.Close
                aria-label="Close diagnostics"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-muted hover:bg-hover hover:text-ink"
              >
                <X size={15} aria-hidden="true" />
              </Dialog.Close>
            </div>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {/* Memory & Runtime Summary */}
            <section aria-label="Gateway memory">
              <h3 className="mb-2 text-[12px] font-medium text-ink-secondary">Memory</h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[8px] border border-line-subtle bg-surface px-3 py-2.5">
                  <div className="text-[11.5px] text-ink-muted">Gateway RAM</div>
                  <div className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums">
                    {formatKb(diagnostics?.gateway_rss_kb ?? null)}
                  </div>
                </div>
                <div className="rounded-[8px] border border-line-subtle bg-surface px-3 py-2.5">
                  <div className="text-[11.5px] text-ink-muted">Peak RSS</div>
                  <div className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums">
                    {formatKb(diagnostics?.peak_rss_kb ?? null)}
                  </div>
                </div>
                <div className="rounded-[8px] border border-line-subtle bg-surface px-3 py-2.5">
                  <div className="text-[11.5px] text-ink-muted">Child servers</div>
                  <div className="mt-0.5 text-[15px] font-semibold text-ink tabular-nums">
                    {formatKb(diagnostics?.total_server_rss_kb ?? 0)}
                  </div>
                </div>
              </div>
            </section>

            {/* Connected MCP Client Sessions */}
            <section aria-label="Connected client sessions">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[12px] font-medium text-ink-secondary">Connected clients</h3>
                <span className="text-[12px] text-ink-muted tabular-nums">
                  {pluralize(diagnostics?.active_sessions.length ?? 0, 'session')}
                </span>
              </div>
              {diagnostics && diagnostics.active_sessions.length > 0 ? (
                <div className="divide-y divide-line-subtle rounded-[8px] border border-line-subtle bg-surface">
                  {diagnostics.active_sessions.map((sess) => (
                    <div
                      key={sess.session_id}
                      className="flex items-center justify-between px-3 py-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-ink truncate">
                          {sess.client_name}
                          {sess.client_version ? (
                            <span className="ml-1.5 font-normal text-ink-muted">
                              {sess.client_version}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11.5px] text-ink-muted tabular-nums">
                          {sess.transport.toUpperCase()} · Last seen{' '}
                          {formatRelativeTime(sess.last_seen_ms)}
                        </div>
                      </div>
                      <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                        {pluralize(sess.call_count, 'call')}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-[8px] border border-line-subtle bg-surface px-3 py-2.5 text-[12.5px] text-ink-muted">
                  No active AI client sessions right now.
                </p>
              )}
            </section>

            {/* Per-Server Latency & RAM */}
            <section aria-label="Server metrics">
              <h3 className="mb-2 text-[12px] font-medium text-ink-secondary">
                Servers ({diagnostics?.servers.length ?? 0})
              </h3>
              <div className="overflow-hidden rounded-[8px] border border-line-subtle bg-surface">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-line-subtle text-ink-muted">
                      <th className="px-3 py-1.5 font-medium">Server</th>
                      <th className="px-2 py-1.5 text-right font-medium">RAM</th>
                      <th className="px-2 py-1.5 text-right font-medium">p50</th>
                      <th className="px-3 py-1.5 text-right font-medium">p95</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {(diagnostics?.servers ?? []).map((srv) => (
                      <tr key={srv.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-ink">{srv.name}</div>
                          <div className="text-[11.5px] text-ink-muted tabular-nums">
                            {pluralize(srv.total_calls, 'call')}
                            {srv.error_calls > 0
                              ? ` · ${pluralize(srv.error_calls, 'error')}`
                              : ''}
                            {srv.pid !== null ? ` · PID ${srv.pid}` : ''}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right text-ink-secondary tabular-nums">
                          {formatKb(srv.rss_kb)}
                        </td>
                        <td className="px-2 py-2 text-right text-ink-secondary tabular-nums">
                          {srv.p50_us > 0 ? formatLatencyUs(srv.p50_us) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-ink-secondary tabular-nums">
                          {srv.p95_us > 0 ? formatLatencyUs(srv.p95_us) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Debug Profiler & Trace */}
            <section aria-label="Debug profiling">
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h3 className="text-[12px] font-medium text-ink-secondary">Debug tracing</h3>
                  <p className="text-[11.5px] text-ink-muted">
                    Capture per-operation latency histograms and redacted trace events.
                  </p>
                </div>
                <ToggleSwitch
                  checked={diagnostics?.debug_enabled ?? bootstrap?.settings.debug ?? false}
                  onCheckedChange={(v) => void handleToggleDebug(v)}
                  ariaLabel="Enable debug tracing"
                />
              </div>

              {diagnostics && diagnostics.debug_profile.length > 0 && (
                <div className="mt-2 overflow-hidden rounded-[8px] border border-line-subtle bg-surface">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-line-subtle text-ink-muted">
                        <th className="px-3 py-1.5 font-medium">Operation</th>
                        <th className="px-2 py-1.5 text-right font-medium">Count</th>
                        <th className="px-2 py-1.5 text-right font-medium">p50</th>
                        <th className="px-3 py-1.5 text-right font-medium">p95</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-subtle">
                      {diagnostics.debug_profile.map((op) => (
                        <tr key={`${op.category}:${op.op}`}>
                          <td className="px-3 py-1.5 font-mono text-[11.5px] text-ink">
                            {op.op}
                          </td>
                          <td className="px-2 py-1.5 text-right text-ink-secondary tabular-nums">
                            {op.count}
                          </td>
                          <td className="px-2 py-1.5 text-right text-ink-secondary tabular-nums">
                            {formatLatencyUs(op.p50_us)}
                          </td>
                          <td className="px-3 py-1.5 text-right text-ink-secondary tabular-nums">
                            {formatLatencyUs(op.p95_us)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {diagnostics && diagnostics.debug_events.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  <div className="text-[11.5px] font-medium text-ink-muted">Recent trace events</div>
                  <div className="max-h-[180px] divide-y divide-line-subtle overflow-y-auto rounded-[8px] border border-line-subtle bg-surface">
                    {diagnostics.debug_events.slice(0, 20).map((ev) => (
                      <div key={ev.seq} className="px-3 py-1.5 text-[11.5px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-ink truncate">
                            {ev.op} · {ev.target}
                          </span>
                          <span className="shrink-0 text-ink-muted tabular-nums">
                            {formatLatencyUs(ev.dur_us)}
                          </span>
                        </div>
                        {ev.detail && (
                          <div className="mt-0.5 text-ink-muted truncate">{ev.detail}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
