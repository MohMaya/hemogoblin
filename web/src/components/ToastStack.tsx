import { AlertCircle, CheckCircle2, RotateCcw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING_TOAST } from '../lib/motion';
import { useAppStore } from '../lib/store';
import { KbdShortcut } from './ui/Kbd';

export function ToastStack() {
  const { toasts, dismissToast, triggerUndo } = useAppStore();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            layout
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={SPRING_TOAST}
            className="pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-[9px] border border-line bg-elevated px-3.5 py-2.5 type-label font-normal text-ink"
            style={{ boxShadow: 'var(--shadow-popover)' }}
          >
            {toast.tone === 'ok' && (
              <CheckCircle2 size={15} className="shrink-0 text-ok" aria-hidden="true" />
            )}
            {toast.tone === 'error' && (
              <AlertCircle size={15} className="shrink-0 text-err" aria-hidden="true" />
            )}
            <span className="leading-[18px]">{toast.message}</span>
            {toast.undoAvailable && (
              <button
                type="button"
                onClick={() => {
                  dismissToast(toast.id);
                  void triggerUndo();
                }}
                className="ml-1 inline-flex shrink-0 items-center gap-1.5 rounded-[5px] border border-line bg-surface px-2 py-0.5 type-meta font-medium text-ink transition-[color,background-color,transform] duration-150 hover:bg-hover active:scale-[0.97]"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Undo</span>
                <KbdShortcut shortcut="⌘Z" variant="ghost" className="text-ink-muted" />
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="ml-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-muted transition-[color,background-color,transform] duration-150 hover:bg-hover hover:text-ink active:scale-[0.95]"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
