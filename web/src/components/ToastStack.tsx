import { AlertCircle, CheckCircle2, RotateCcw, X } from 'lucide-react';
import { useAppStore } from '../lib/store';

export function ToastStack() {
  const { toasts, dismissToast, triggerUndo } = useAppStore();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="hemo-toast pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-[9px] border border-line bg-elevated px-3.5 py-2.5 text-[12.5px] text-ink"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          {toast.tone === 'ok' && (
            <CheckCircle2 size={15} className="shrink-0 text-ok" aria-hidden="true" />
          )}
          {toast.tone === 'error' && (
            <AlertCircle size={15} className="shrink-0 text-err" aria-hidden="true" />
          )}
          <span className="leading-snug">{toast.message}</span>
          {toast.undoAvailable && (
            <button
              type="button"
              onClick={() => {
                dismissToast(toast.id);
                void triggerUndo();
              }}
              className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-line bg-surface px-2 py-0.5 text-[12px] font-medium text-ink hover:bg-hover"
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>Undo</span>
              <span className="text-[11px] text-ink-muted">⌘Z</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="ml-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-hover hover:text-ink"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
