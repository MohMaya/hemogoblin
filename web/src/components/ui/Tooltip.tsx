import { Tooltip } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';
import { KbdShortcut } from './Kbd';

export function TooltipProvider(props: { readonly children: ReactNode }) {
  return (
    <Tooltip.Provider delay={260} closeDelay={60} timeout={400}>
      {props.children}
    </Tooltip.Provider>
  );
}

export interface AppTooltipProps {
  readonly label: string;
  readonly shortcut?: string;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly sideOffset?: number;
  readonly children: ReactElement;
}

export function AppTooltip(props: AppTooltipProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={props.children} />
      <Tooltip.Portal>
        <Tooltip.Positioner
          side={props.side ?? 'bottom'}
          sideOffset={props.sideOffset ?? 6}
          className="z-[60]"
        >
          <Tooltip.Popup
            style={{
              backgroundColor: 'var(--tooltip-bg)',
              color: 'var(--tooltip-text)',
              borderColor: 'var(--tooltip-border)',
              boxShadow: 'var(--shadow-popover)',
            }}
            className="linetap-tooltip inline-flex items-center gap-1.5 rounded-[7px] border px-2 py-1 type-meta font-medium select-none"
          >
            <span>{props.label}</span>
            {props.shortcut && <KbdShortcut shortcut={props.shortcut} variant="tooltip" />}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
