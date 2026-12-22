import Link from 'next/link';
import { cn } from '@/lib/cn';

const variants = {
  primary: 'action-primary bg-brand-600 text-white hover:bg-brand-700 shadow-sm dark:bg-neon dark:text-ink dark:hover:bg-neon',
  secondary: 'bg-white text-stone-900 ring-1 ring-stone-300 hover:bg-stone-100 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800',
  ghost: 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};
const sizes = { sm: 'h-9 px-3 text-sm', md: 'h-11 px-4 text-sm', lg: 'h-12 px-6 text-base' };

export type ButtonProps = { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function buttonClass({ variant = 'primary', size = 'md' }: ButtonProps = {}, extra?: string) {
  return cn('action-motion inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold disabled:pointer-events-none disabled:opacity-50', variants[variant], sizes[size], extra);
}

export function Button({ variant, size, className, ...props }: ButtonProps & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={buttonClass({ variant, size }, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ButtonProps & React.ComponentProps<typeof Link>) {
  return <Link className={buttonClass({ variant, size }, className)} {...props} />;
}
