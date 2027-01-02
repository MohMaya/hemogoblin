import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';

export interface DialogShellProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onEscapeKey?: () => boolean;
  readonly title: string;
  readonly description?: string;
  readonly widthClass?: string;
  readonly heightClass?: string;
  readonly bodyClassName?: string;
  readonly footerClassName?: string;
  readonly initialFocus?: RefObject<HTMLElement | null>;
  readonly headerExtra?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

export function DialogShell(props: DialogShellProps) {
  return (
    <Dialog.Root
      open={props.open}
      onOpenChange={(nextOpen, details) => {
        if (!nextOpen && details.reason === 'escape-key' && props.onEscapeKey?.()) {
          details.cancel();
          details.event.preventDefault();
          return;
        }
        props.onOpenChange(nextOpen);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="linetap-backdrop fixed inset-0 z-50 bg-black/50" />
        <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Popup
            initialFocus={props.initialFocus}
            className={`linetap-dialog flex max-h-[86vh] w-full flex-col overflow-hidden rounded-[12px] border border-line bg-elevated text-ink outline-none ${props.widthClass ?? 'max-w-[620px]'} ${props.heightClass ?? ''}`}
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
              <div className="min-w-0">
                <Dialog.Title className="type-section text-ink">
                  {props.title}
                </Dialog.Title>
                {props.description && (
                  <Dialog.Description className="mt-0.5 type-meta text-ink-muted">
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
            <div
              className={
                props.bodyClassName ?? 'flex-1 overflow-y-auto overscroll-contain px-5 py-4'
              }
            >
              {props.children}
            </div>
            {props.footer && (
              <div
                className={
                  props.footerClassName ??
                  'flex items-center justify-between gap-2 border-t border-line-subtle bg-surface/60 px-5 py-3'
                }
              >
                {props.footer}
              </div>
            )}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
