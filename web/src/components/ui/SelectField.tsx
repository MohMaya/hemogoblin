import { ChevronDown } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';

interface SelectFieldProps extends Omit<ComponentPropsWithRef<'select'>, 'multiple' | 'size' | 'className'> {
  readonly inline?: boolean;
  readonly mono?: boolean;
  readonly size?: 'sm' | 'md';
}

export function SelectField({ inline = false, mono = false, size = 'md', ...props }: SelectFieldProps) {
  const type = mono ? 'font-mono type-meta' : inline ? 'type-meta' : 'type-label font-normal';
  return (
    <span className={`relative min-w-0 items-center ${inline ? 'inline-flex max-w-full' : 'flex w-full'}`}>
      <select
        {...props}
        className={`peer min-w-0 w-full cursor-pointer appearance-none truncate rounded-[7px] border border-line bg-[var(--input-bg)] shadow-[var(--input-shadow)] pl-3 pr-10 text-ink transition-colors hover:border-line-strong focus:border-accent/70 focus:outline-none focus:ring-[3px] focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:appearance-auto ${size === 'sm' ? 'h-[30px]' : 'h-8'} ${type}`}
      />
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 text-ink-muted peer-focus:text-ink-secondary peer-disabled:opacity-50 forced-colors:hidden"
      />
    </span>
  );
}
