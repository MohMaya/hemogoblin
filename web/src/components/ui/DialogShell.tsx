import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export interface DialogShellProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly widthClass?: string;
  readonly headerExtra?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

export function DialogShell(props: DialogShellProps) {
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="hemo-backdrop fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Popup
          className={`hemo-dialog fixed top-1/2 left-1/2 z-50 flex max-h-[86vh] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[12px] border border-line bg-elevated text-ink ${props.widthClass ?? 'max-w-[620px]'}`}
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
            <div className="min-w-0">
              <Dialog.Title className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
                {props.title}
              </Dialog.Title>
              {props.description && (
                <Dialog.Description className="mt-0.5 text-[12.5px] text-ink-muted">
                  {props.description}
                </Dialog.Description>
              )}
            </div>
            <div className="flex items-center gap-2">
              {props.headerExtra}
              <Dialog.Close
                aria-label="Close dialog"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
              >
                <X size={15} aria-hidden="true" />
              </Dialog.Close>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{props.children}</div>
          {props.footer && (
            <div className="flex items-center justify-between gap-2 border-t border-line-subtle bg-surface/60 px-5 py-3">
              {props.footer}
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
