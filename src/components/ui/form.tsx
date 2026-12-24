'use client';
import { useFormStatus } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button, type ButtonProps } from './button';

export type FormState = { ok?: boolean; message?: string; error?: string; fields?: Record<string, string>; values?: Record<string, string> } | undefined;

const inputClass = 'block w-full rounded-lg border-0 bg-white px-3 h-11 text-stone-900 ring-1 ring-inset ring-stone-300 placeholder:text-stone-400 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700';

export function Field({ label, name, state, hint, className, defaultValue, ...props }: { label: string; name: string; state?: FormState; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const error = state?.fields?.[name];
  const id = `f-${name}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={id} name={name} defaultValue={state?.values?.[name] ?? defaultValue} aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={cn(inputClass, error && 'ring-red-500')} {...props} />
      {error ? <p id={`${id}-err`} className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>
        : hint ? <p id={`${id}-hint`} className="mt-1 text-sm text-stone-500 dark:text-stone-300">{hint}</p> : null}
    </div>
  );
}

export function SelectField({ label, name, state, options, defaultValue, ...props }: { label: string; name: string; state?: FormState; options: readonly string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const error = state?.fields?.[name];
  return (
    <div>
      <label htmlFor={`f-${name}`} className="mb-1.5 block text-sm font-medium">{label}</label>
      <select id={`f-${name}`} name={name} defaultValue={state?.values?.[name] ?? defaultValue ?? ''} aria-invalid={!!error}
        className={cn(inputClass, error && 'ring-red-500')} {...props}>
        <option value="" disabled>Selecione</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      {error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

export function SubmitButton({ children, pendingText, ...props }: ButtonProps & { children: React.ReactNode; pendingText?: string; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} {...props}>
      {pending && <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden />}
      {pending ? pendingText ?? 'Enviando…' : children}
    </Button>
  );
}

export function FormMessage({ state }: { state?: FormState }) {
  if (state?.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{state.error}</p>;
  if (state?.message) return <p role="status" className="feedback-in rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{state.message}</p>;
  return null;
}
