import type { ComponentPropsWithRef, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'ghost-danger' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-btn-primary text-btn-primary-ink hover:bg-btn-primary-hover active:opacity-90 border border-transparent shadow-xs',
  secondary:
    'bg-elevated text-ink hover:bg-hover active:bg-active border border-line',
  ghost:
    'bg-transparent text-ink-secondary hover:text-ink hover:bg-hover active:bg-active border border-transparent',
  'ghost-danger':
    'bg-transparent text-err hover:bg-err-bg/60 active:bg-err-bg border border-transparent',
  danger:
    'bg-danger-solid text-white hover:opacity-95 active:opacity-90 border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-[26px] px-2.5 type-meta font-medium rounded-[7px] gap-1.5',
  sm: 'h-[30px] px-3 type-label rounded-[7px] gap-1.5',
  md: 'h-8 px-3.5 type-label rounded-[7px] gap-1.5',
};

export function Button({
  variant = 'secondary',
  size = 'sm',
  type = 'button',
  className = '',
  children,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center whitespace-nowrap select-none transition-[color,background-color,border-color,transform,opacity] duration-150 ease-out active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
