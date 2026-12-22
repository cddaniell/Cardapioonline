'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { changeSlugAction, checkStoreSlugAction } from './actions';

/** Link do cardápio: a loja escolhe o nome que vai divulgar. O antigo continua redirecionando. */
export function StoreLinkForm({ base, current, oldSlugs }: { base: string; current: string; oldSlugs: string[] }) {
  const [state, action] = useActionState(changeSlugAction, undefined);
  const [slug, setSlug] = useState(current);
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    if (slug === current || slug.length < 3) { setCheck(null); return; }
    timer.current = setTimeout(() => checkStoreSlugAction(slug).then(setCheck).catch(() => setCheck(null)), 400);
    return () => clearTimeout(timer.current);
  }, [slug, current]);

  return (
    <form action={action} className="space-y-3" noValidate data-testid="form-link">
      <div>
        <h2 className="font-semibold">Link do cardápio</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">É o endereço que você divulga no Instagram, no WhatsApp e no cartaz.</p>
      </div>
      <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm break-all dark:bg-stone-800">
        Link atual: <a href={`${base}/loja/${current}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline dark:text-brand-400" data-testid="link-atual">{base}/loja/{current}</a>
      </p>
      <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm break-all dark:bg-stone-800">
        Link curto (mais fácil de falar e digitar): <a href={`${base}/${current}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline dark:text-brand-400" data-testid="link-curto">{base}/{current}</a>
      </p>
      <div>
        <label htmlFor="f-novo-link" className="mb-1.5 block text-sm font-medium">Novo link</label>
        <div className="flex rounded-lg bg-white ring-1 ring-stone-300 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-stone-900 dark:ring-stone-700">
          <span className="flex items-center whitespace-nowrap pl-3 text-sm text-stone-500 dark:text-stone-300">…/loja/</span>
          <input id="f-novo-link" name="slug" value={slug} required aria-describedby="novo-link-status" autoComplete="off" spellCheck={false}
            onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 50))}
            className="h-11 min-w-0 flex-1 rounded-r-lg border-0 bg-transparent pr-3 focus:ring-0" />
        </div>
        <p id="novo-link-status" aria-live="polite" className={`mt-1 min-h-5 text-sm ${check?.ok === false ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
          {check?.message ?? ''}
        </p>
      </div>
      <p className="flex gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-200 dark:ring-sky-900">
        <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>Dica: use o nome que o cliente já conhece, curto e sem acento (ex.: <b>lanchonete-do-ze</b>). Só letras minúsculas, números e hífen. O link antigo, o QR Code e o cartaz já impressos continuam funcionando. Dá para trocar até 3 vezes em 30 dias.</span>
      </p>
      {oldSlugs.length > 0 && (
        <p className="text-sm text-stone-600 dark:text-stone-400">Links antigos que levam para o atual: {oldSlugs.map(s => `/loja/${s}`).join(', ')}</p>
      )}
      <FormMessage state={state} />
      <SubmitButton pendingText="Trocando…">Salvar link</SubmitButton>
    </form>
  );
}
