'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { startTransition, useActionState, useEffect, useId, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ButtonProps } from '@/components/ui/button';
import { Button } from '@/components/ui/button';
import { FormMessage, SubmitButton, type FormState } from '@/components/ui/form';
import * as actions from './actions';

export const inputClass = 'block w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-stone-900 ring-1 ring-inset ring-stone-300 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700';

const TABS = [['', 'Equipe'], ['/conversas', 'Conversas'], ['/calendario', 'Calendário'], ['/comercial', 'Comercial'], ['/memoria', 'Memória'], ['/resultados', 'Resultados']];
export function Tabs({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Central de IA" className="mb-6 flex gap-1 overflow-x-auto border-b border-stone-200 dark:border-stone-800">
      {TABS.map(([p, l]) => {
        const href = `/admin/central-ia${p}`;
        const on = p ? path.startsWith(href) : path === href || path.startsWith(`${href}/tarefas`);
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined} className={cn('flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium', on ? 'border-brand-600 text-brand-700 dark:border-neon dark:text-neon' : 'border-transparent text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white')}>
          {l}{!p && pending > 0 && <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 text-xs text-white dark:bg-neon dark:text-ink">{pending}<span className="sr-only"> esperando aprovação</span></span>}
        </Link>;
      })}
    </nav>
  );
}

type ActionName = keyof typeof actions;
/**
 * Formulário de uma ação com mensagem de retorno. Os campos vêm da página.
 * O envio é feito à mão para o que a pessoa digitou não sumir quando há erro; `clear` limpa só depois de dar certo.
 */
export function ActForm({ action, hidden, submit, pending, variant, size, children, className, inline, clear }: {
  action: ActionName; hidden?: Record<string, string>; submit: string; pending?: string; children?: React.ReactNode; className?: string; inline?: boolean; clear?: boolean;
} & ButtonProps) {
  const [state, run, busy] = useActionState(actions[action], undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (clear && state?.ok) ref.current?.reset(); }, [clear, state]);
  return (
    <form ref={ref} onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => run(data)); }} className={cn(inline ? 'flex flex-wrap items-center gap-2' : 'space-y-3', className)}>
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <FieldErrors state={state} />
      <Button type="submit" variant={variant} size={size} disabled={busy} aria-busy={busy}>{busy && <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden />}{busy ? pending ?? 'Enviando…' : submit}</Button>
      <FormMessage state={state} />
    </form>
  );
}
function FieldErrors({ state }: { state: FormState }) {
  const list = Object.values(state?.fields ?? {});
  return list.length ? <ul className="text-sm text-red-600 dark:text-red-400">{list.map(t => <li key={t}>{t}</li>)}</ul> : null;
}

export function In({ label, name, ...p }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label><input id={id} name={name} className={inputClass} {...p} /></div>;
}
export function Area({ label, name, ...p }: { label: string; name: string } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label><textarea id={id} name={name} rows={5} className={inputClass} {...p} /></div>;
}
export function Pick({ label, name, options, ...p }: { label: string; name: string; options: readonly (readonly [string, string])[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label><select id={id} name={name} className={inputClass} {...p}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>;
}
export function Check({ label, name, ...p }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="flex min-h-9 items-start gap-2 text-sm"><input type="checkbox" name={name} className="mt-0.5 size-4 shrink-0 accent-brand-600" {...p} /><span>{label}</span></label>;
}

/** Aprovar e rejeitar no mesmo formulário: o botão tocado decide. */
export function DecisionForm({ id, text, alerts, simulated }: { id: string; text: string; alerts: string[]; simulated: boolean }) {
  const [state, run] = useActionState(actions.decideAction, undefined);
  const [body, setBody] = useState(text);
  const [note, setNote] = useState('');
  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Area label="Texto final (você pode editar)" name="text" rows={12} value={body} onChange={e => setBody(e.target.value)} readOnly={simulated} />
      <Area label="Observação (obrigatória para rejeitar)" name="note" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      {!simulated && <Check name="remember" label="Guardar esta observação na memória, para a equipe seguir nas próximas" />}
      {alerts.length > 0 && <Check name="checked" label="Conferi os alertas e assumo a responsabilidade por eles" />}
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="aprovar" pendingText="Salvando…">Aprovar</SubmitButton>
        <SubmitButton name="decision" value="rejeitar" variant="secondary" pendingText="Salvando…">Rejeitar</SubmitButton>
      </div>
    </form>
  );
}

export function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <Button type="button" size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => setDone(false))}>{done ? 'Copiado' : label}</Button>;
}
