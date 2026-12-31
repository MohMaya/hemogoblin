import { Switch } from '@base-ui/react/switch';

export interface ToggleSwitchProps {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly ariaLabel: string;
  readonly disabled?: boolean;
  readonly id?: string;
}

export function ToggleSwitch(props: ToggleSwitchProps) {
  return (
    <Switch.Root
      id={props.id}
      checked={props.checked}
      disabled={props.disabled}
      onCheckedChange={props.onCheckedChange}
      aria-label={props.ariaLabel}
      className="group relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border border-line bg-active p-[2px] transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-45 disabled:cursor-not-allowed data-[checked]:border-transparent data-[checked]:bg-accent-solid"
    >
      <Switch.Thumb className="block h-[12px] w-[12px] rounded-full bg-white shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] translate-x-0 data-[checked]:translate-x-[14px] group-active:scale-95" />
    </Switch.Root>
  );
}
