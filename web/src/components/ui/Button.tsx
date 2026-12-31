import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-btn-primary text-btn-primary-ink hover:bg-btn-primary-hover active:opacity-90 border border-transparent font-medium shadow-xs',
  secondary:
    'bg-elevated text-ink hover:bg-hover active:bg-active border border-line font-medium',
  ghost:
    'bg-transparent text-ink-secondary hover:text-ink hover:bg-hover active:bg-active border border-transparent',
  danger:
    'bg-danger-solid text-white hover:opacity-95 active:opacity-90 border border-transparent font-medium',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-[12px] rounded-[5px] gap-1',
  sm: 'h-7 px-2.5 text-[12.5px] rounded-[6px] gap-1.5',
  md: 'h-8 px-3 text-[13px] rounded-[6px] gap-1.5',
};

export function Button({
  variant = 'secondary',
  size = 'sm',
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center whitespace-nowrap select-none transition-colors duration-100 disabled:opacity-45 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
