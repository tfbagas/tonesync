import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE_CLASSES =
  'group inline-flex shrink-0 items-center justify-center gap-2 rounded-[9px] font-display font-medium tracking-[-0.01em] transition-[background-color,border-color,color,transform,opacity,box-shadow] duration-[130ms] ease-[var(--ease-press)] active:scale-[0.98] disabled:bg-[#14171D] disabled:border-white/[0.05] disabled:text-[#5B6372] disabled:cursor-not-allowed disabled:pointer-events-none';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border border-white/10 bg-[#F4F6FA] text-[#050608] shadow-[0_1px_2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.65)] hover:bg-white',
  accent:
    'border border-[#62A8FF]/40 bg-[#62A8FF]/18 text-[#EBF4FF] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:border-[#62A8FF]/65 hover:bg-[#62A8FF]/26 hover:text-white',
  secondary:
    'border border-white/[0.10] bg-[#181B21] text-[#F4F6FA] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/[0.18] hover:bg-[#22262E]',
  ghost:
    'border border-transparent bg-transparent text-[#A1A8B5] hover:bg-white/[0.06] hover:text-[#F4F6FA]',
  destructive:
    'border border-[#F87171]/22 bg-[#F87171]/10 text-[#FCA5A5] hover:border-[#F87171]/38 hover:bg-[#F87171]/16 hover:text-[#FECACA]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[12.5px]',
  md: 'h-9 px-3.5 text-[13px]',
  lg: 'h-11 px-5 text-[14px]',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 w-8 p-0',
  md: 'h-9 w-9 p-0',
  lg: 'h-11 w-11 p-0',
};

export function buttonVariants({
  variant = 'secondary',
  size = 'md',
  iconOnly = false,
  className = '',
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  className?: string;
} = {}): string {
  const sizeClass = iconOnly ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size];
  return `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${sizeClass}${className ? ` ${className}` : ''}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  iconOnly = false,
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonVariants({ variant, size, iconOnly, className })}
      {...props}
    />
  );
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
}

export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  iconOnly = false,
  className = '',
  ...props
}: ButtonLinkProps) {
  return <a className={buttonVariants({ variant, size, iconOnly, className })} {...props} />;
}
