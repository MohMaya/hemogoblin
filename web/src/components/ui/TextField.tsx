import { Search, X } from 'lucide-react';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { KbdShortcut } from './Kbd';

export type TextFieldSize = 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<TextFieldSize, string> = {
  sm: 'h-[30px] px-2.5 type-label font-normal',
  md: 'h-8 px-2.5 type-label font-normal',
  lg: 'h-9 px-3 type-body',
};

export interface TextFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'size'> {
  readonly size?: TextFieldSize;
  readonly mono?: boolean;
  readonly leadingIcon?: ReactNode;
  readonly trailing?: ReactNode;
  readonly containerClassName?: string;
}

export function TextField({
  size = 'md',
  mono = false,
  leadingIcon,
  trailing,
  containerClassName = '',
  className = '',
  ref,
  ...rest
}: TextFieldProps) {
  return (
    <div
      style={{ boxShadow: 'var(--input-shadow)' }}
      className={`flex items-center gap-2 rounded-[7px] border border-line bg-[var(--input-bg)] text-ink transition-[border-color,box-shadow,background-color] duration-150 hover:border-line-strong focus-within:border-accent/70 focus-within:ring-[3px] focus-within:ring-accent/15 ${SIZE_CLASSES[size]} ${containerClassName}`}
    >
      {leadingIcon}
      <input
        ref={ref}
        className={`min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-[var(--text-placeholder)] disabled:cursor-not-allowed disabled:opacity-50 ${
          mono ? 'font-mono type-meta' : ''
        } ${className}`}
        {...rest}
      />
      {trailing}
    </div>
  );
}

export interface SearchFieldProps extends Omit<TextFieldProps, 'leadingIcon' | 'trailing' | 'type'> {
  readonly shortcut?: string;
  readonly onClear?: () => void;
  readonly escapeBehavior?: 'clear-and-blur' | 'managed';
}

export function SearchField({
  shortcut,
  onClear,
  escapeBehavior = 'clear-and-blur',
  value,
  onKeyDown,
  ...rest
}: SearchFieldProps) {
  const hasText = typeof value === 'string' && value.length > 0;
  const trailing =
    hasText && onClear ? (
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(ev) => ev.preventDefault()}
        onClick={onClear}
        aria-label="Clear search"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
      >
        <X size={12} aria-hidden="true" />
      </button>
    ) : shortcut ? (
      <KbdShortcut shortcut={shortcut} variant="compact" />
    ) : undefined;

  return (
    <TextField
      type="search"
      value={value}
      onKeyDown={(ev) => {
        onKeyDown?.(ev);
        if (ev.defaultPrevented) return;
        if (ev.key === 'Escape' && escapeBehavior === 'clear-and-blur') {
          ev.preventDefault();
          ev.stopPropagation();
          if (hasText && onClear) {
            onClear();
          } else {
            ev.currentTarget.blur();
          }
        }
      }}
      leadingIcon={<Search size={14} aria-hidden="true" className="shrink-0 text-ink-muted" />}
      trailing={trailing}
      {...rest}
    />
  );
}
