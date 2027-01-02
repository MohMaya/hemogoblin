import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SPRING_PILL } from '../lib/motion';
import { hasBlockingOverlay, stepLinearIndex } from '../lib/keyboardNav';
import {
  displayConnectionTitle,
  formatBytes,
  formatLatencyUs,
  formatRelativeTime,
  formatTokens,
  pluralize,
  stripToolPrefix,
} from '../lib/format';
import {
  filterActivityEntries,
  isEditableEventTarget,
  resolveSelectedActivityEntry,
} from '../lib/selectors';
import { useAppStore } from '../lib/store';
import type { ActivityEntry } from '../types/protocol';
import { Button } from '../components/ui/Button';
import { JsonView } from '../components/ui/JsonView';
import { SearchField } from '../components/ui/TextField';

function statusBadge(status: ActivityEntry['status']): {
  readonly label: string;
  readonly dotClass: string;
  readonly pillClass: string;
} {
  switch (status) {
    case 'ok':
      return {
        label: 'Succeeded',
        dotClass: 'bg-ok-dot',
        pillClass: 'bg-ok-bg text-ok',
      };
    case 'timeout':
      return {
        label: 'Timed out',
        dotClass: 'bg-warn-dot',
        pillClass: 'bg-warn-bg text-warn',
      };
    case 'error':
      return {
        label: 'Failed',
        dotClass: 'bg-err-dot',
        pillClass: 'bg-err-bg text-err',
      };
  }
}

export function ActivityView() {
  const {
    rpc,
    bootstrap,
    activityEntries,
    activityErrorCount,
    toolsData,
    openConnection,
    anyOverlayOpen,
    refreshAll,
    refreshActivity,
    showToast,
    reportError,
  } = useAppStore();

  const [filter, setFilter] = useState<'all' | 'errors'>('all');
  const [search, setSearch] = useState('');
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [clearing, setClearing] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const filteredEntries = useMemo(
    () => filterActivityEntries(activityEntries, filter, search),
    [activityEntries, filter, search],
  );

  // Detail pane strictly tracks the filtered list — never displays a filtered-out call
  const selectedEntry = useMemo(
    () => resolveSelectedActivityEntry(filteredEntries, selectedSeq),
    [filteredEntries, selectedSeq],
  );

  const stepActivitySelection = (delta: -1 | 1) => {
    if (filteredEntries.length === 0) return;
    const curIdx = selectedEntry
      ? filteredEntries.findIndex((e) => e.seq === selectedEntry.seq)
      : -1;
    const next = filteredEntries[stepLinearIndex(curIdx, delta, filteredEntries.length)];
    if (next) {
      setSelectedSeq(next.seq);
      itemRefs.current.get(next.seq)?.scrollIntoView({ block: 'nearest' });
    }
  };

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
      if (filteredEntries.length === 0) return;
      if (ev.key === 'ArrowDown' || ev.key === 'j' || ev.key === 'J') {
        ev.preventDefault();
        stepActivitySelection(1);
      } else if (ev.key === 'ArrowUp' || ev.key === 'k' || ev.key === 'K') {
        ev.preventDefault();
        stepActivitySelection(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyOverlayOpen, filteredEntries, selectedEntry]);

  const handleClear = async () => {
    setClearing(true);
    try {
      await rpc.call('clear_activity', {});
      setSelectedSeq(null);
      await refreshActivity();
      showToast('Cleared activity history');
    } catch (err) {
      reportError(err, 'Could not clear activity.');
    } finally {
      setClearing(false);
    }
  };

  const handleReplay = async (entry: ActivityEntry) => {
    setReplaying(true);
    try {
      const res = await rpc.call('replay_activity', { seq: entry.seq });
      await refreshActivity();
      if (res.new_seq !== null) {
        setSelectedSeq(res.new_seq);
      }
      showToast(
        res.is_error
          ? `Replayed call returned an error (${formatLatencyUs(res.latency_us)})`
          : `Replayed call succeeded in ${formatLatencyUs(res.latency_us)}`,
        { tone: res.is_error ? 'error' : 'ok' },
      );
    } catch (err) {
      reportError(err, 'Could not replay call.');
    } finally {
      setReplaying(false);
    }
  };

  const handleDisableTool = async (entry: ActivityEntry) => {
    const tool = (toolsData?.tools ?? []).find(
      (t) => t.public_name === entry.target || (t.server_id === entry.server_id && t.upstream_name === entry.target),
    );
    if (!tool) {
      openConnection(entry.server_id, 'tools');
      return;
    }
    try {
      await rpc.call('toggle_tool', {
        public_name: tool.public_name,
        server_id: tool.server_id,
        upstream_name: tool.upstream_name,
        connection_id: tool.connection_id,
        enabled: false,
      });
      await refreshAll();
      showToast(`Disabled ${tool.public_name}`, { tone: 'ok' });
    } catch (err) {
      reportError(err, `Could not disable ${tool.public_name}.`);
    }
  };

  const matchingTool = selectedEntry
    ? (toolsData?.tools ?? []).find(
        (t) =>
          t.public_name === selectedEntry.target ||
          (t.server_id === selectedEntry.server_id && t.upstream_name === selectedEntry.target),
      ) ?? null
    : null;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      <header
        data-linetap-drag="true"
        className="linetap-drag-region flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-line-subtle px-6"
      >
        <div className="linetap-no-drag flex items-baseline gap-2.5">
          <h1 className="type-section text-ink">Activity</h1>
          <span className="type-meta text-ink-muted tabular-nums">
            {pluralize(activityEntries.length, 'call')}
            {activityErrorCount > 0 ? ` · ${pluralize(activityErrorCount, 'error')}` : ''}
          </span>
        </div>

        <div className="linetap-no-drag flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter activity by status"
            className="inline-flex rounded-[7px] border border-line bg-surface p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`relative rounded-[5px] px-2.5 py-1 type-meta font-medium transition-colors ${
                filter === 'all' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {filter === 'all' && (
                <motion.span
                  layoutId="activity-filter-pill"
                  aria-hidden="true"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-[5px] bg-elevated shadow-xs"
                />
              )}
              <span className="relative z-10">All</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'errors'}
              onClick={() => setFilter('errors')}
              className={`relative rounded-[5px] px-2.5 py-1 type-meta font-medium tabular-nums transition-colors ${
                filter === 'errors' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {filter === 'errors' && (
                <motion.span
                  layoutId="activity-filter-pill"
                  aria-hidden="true"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-[5px] bg-elevated shadow-xs"
                />
              )}
              <span className="relative z-10">
                Errors{activityErrorCount > 0 ? ` (${activityErrorCount})` : ''}
              </span>
            </button>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={activityEntries.length === 0 || clearing}
            onClick={() => void handleClear()}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Clear</span>
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT FEED */}
        <div className="flex w-[340px] shrink-0 flex-col border-r border-line-subtle bg-surface/40">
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
                  stepActivitySelection(1);
                } else if (ev.key === 'ArrowUp') {
                  ev.preventDefault();
                  stepActivitySelection(-1);
                } else if (ev.key === 'Enter') {
                  ev.preventDefault();
                  ev.currentTarget.blur();
                }
              }}
              placeholder="Search target, client, payload…"
              shortcut="/"
              aria-label="Search activity feed"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5" role="listbox" aria-label="Activity entries">
            {filteredEntries.length === 0 ? (
              <div className="px-4 py-12 text-center type-meta text-ink-muted">
                {activityEntries.length === 0
                  ? 'Tool calls from your AI apps will appear here in real time.'
                  : 'No calls match the current filter.'}
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const selected = selectedEntry?.seq === entry.seq;
                const badge = statusBadge(entry.status);
                const connTitle = displayConnectionTitle(entry.server_name, entry.account_label);
                const shortTarget = stripToolPrefix(
                  entry.target,
                  bootstrap?.settings.separator ?? '__',
                );
                return (
                  <button
                    key={entry.seq}
                    ref={(el) => {
                      if (el) itemRefs.current.set(entry.seq, el);
                      else itemRefs.current.delete(entry.seq);
                    }}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => setSelectedSeq(entry.seq)}
                    className={`w-full rounded-[7px] px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-active text-ink'
                        : 'text-ink-secondary hover:bg-hover hover:text-ink'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-[7px] w-[7px] shrink-0 rounded-full ${badge.dotClass}`}
                        />
                        <span className="truncate type-meta font-medium text-ink">
                          {connTitle} — {shortTarget}
                        </span>
                      </div>
                      <span className="shrink-0 type-caption text-ink-muted tabular-nums">
                        {formatLatencyUs(entry.latency_us)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 pl-3.5 type-caption text-ink-muted tabular-nums">
                      <span className="truncate">
                        {entry.client_name ?? entry.transport.toUpperCase()} · {entry.method}
                      </span>
                      <span className="shrink-0">{formatRelativeTime(entry.timestamp_ms)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT DETAIL PANE */}
        {selectedEntry ? (
          <div className="linetap-dot-canvas flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-[780px] space-y-4">
              {/* Top call summary + actions */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 type-caption font-medium ${statusBadge(selectedEntry.status).pillClass}`}
                    >
                      {selectedEntry.status === 'ok' ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : selectedEntry.status === 'timeout' ? (
                        <Clock size={12} aria-hidden="true" />
                      ) : (
                        <AlertCircle size={12} aria-hidden="true" />
                      )}
                      <span>{statusBadge(selectedEntry.status).label}</span>
                    </span>
                    <h2 className="font-mono type-section text-ink">
                      {selectedEntry.target}
                    </h2>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 type-meta text-ink-muted tabular-nums">
                    <span>
                      {displayConnectionTitle(selectedEntry.server_name, selectedEntry.account_label)}
                    </span>
                    <span>·</span>
                    <span>{selectedEntry.client_name ?? selectedEntry.transport.toUpperCase()}</span>
                    <span>·</span>
                    <span>{formatLatencyUs(selectedEntry.latency_us)}</span>
                    <span>·</span>
                    <span>
                      {formatBytes(selectedEntry.req_bytes + selectedEntry.res_bytes)} (~
                      {formatTokens(selectedEntry.est_tokens)})
                    </span>
                    <span>·</span>
                    <span>#{selectedEntry.seq}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={replaying}
                    onClick={() => void handleReplay(selectedEntry)}
                  >
                    <RotateCw
                      size={12}
                      className={replaying ? 'animate-spin' : ''}
                      aria-hidden="true"
                    />
                    <span>Replay</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => openConnection(selectedEntry.server_id, 'accounts')}
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                    <span>Open connection</span>
                  </Button>
                  {matchingTool && matchingTool.enabled && !matchingTool.locked_by_config && (
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-err hover:text-err"
                      onClick={() => void handleDisableTool(selectedEntry)}
                    >
                      <Ban size={12} aria-hidden="true" />
                      <span>Disable tool</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Prominent redacted error_message callout */}
              {selectedEntry.error_message && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[8px] border border-line bg-err-bg/65 px-4 py-3 type-meta text-err"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 leading-relaxed">{selectedEntry.error_message}</div>
                </div>
              )}

              {/* Selectable syntax-highlighted pretty JSON Request & Response */}
              <div className="space-y-3.5">
                <JsonView
                  raw={selectedEntry.request_preview}
                  label="Request"
                  maxHeightClass="max-h-[260px]"
                  onCopied={() => showToast('Copied request JSON', { tone: 'ok' })}
                />
                <JsonView
                  raw={selectedEntry.response_preview}
                  label="Response"
                  maxHeightClass="max-h-[340px]"
                  onCopied={() => showToast('Copied response JSON', { tone: 'ok' })}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 type-label text-ink-muted">
            {activityEntries.length === 0
              ? 'No activity recorded yet.'
              : 'Select a call to inspect its request and response.'}
          </div>
        )}
      </div>
    </div>
  );
}
