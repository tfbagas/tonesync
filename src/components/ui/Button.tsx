import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE_CLASSES =
  'group inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-display font-medium tracking-[-0.01em] transition-[background-color,border-color,color,transform,opacity] duration-[140ms] ease-[var(--ease-press)] active:scale-[0.98] disabled:bg-[#141519] disabled:border-white/[0.05] disabled:text-[#525663] disabled:cursor-not-allowed disabled:pointer-events-none';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'border border-transparent bg-[#E8E8EC] text-[#111215] hover:bg-white',
  secondary:
    'border border-white/[0.09] bg-[#1A1B20] text-[#F3F4F6] hover:border-white/[0.16] hover:bg-[#23252C]',
  ghost:
    'border border-transparent bg-transparent text-[#8E929F] hover:bg-white/[0.06] hover:text-[#F3F4F6]',
  destructive:
    'border border-red-400/[0.14] bg-[#361D1E] text-[#F27474] hover:border-red-400/[0.24] hover:bg-[#442325]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-3.5 text-[13px]',
  lg: 'h-10 px-4 text-sm',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 w-8 p-0',
  md: 'h-9 w-9 p-0',
  lg: 'h-10 w-10 p-0',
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
