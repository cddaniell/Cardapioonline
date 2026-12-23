'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Field, FormMessage, SelectField, SubmitButton } from '@/components/ui/form';
import { SEGMENTS } from '@/lib/validation';
import { slugify } from '@/lib/slug';
import { checkSlugAction, createStoreAction } from './actions';

export function StoreForm({ host }: { host: string }) {
  const [state, action] = useActionState(createStoreAction, undefined);
  const [slug, setSlug] = useState(state?.values?.slug ?? '');
  const [edited, setEdited] = useState(false);
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    if (slug.length < 3) { setCheck(null); return; }
    timer.current = setTimeout(() => checkSlugAction(slug).then(setCheck).catch(() => setCheck(null)), 400);
    return () => clearTimeout(timer.current);
  }, [slug]);

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="Nome fantasia" name="name" required state={state}
        onChange={e => { if (!edited) setSlug(slugify(e.target.value)); }} />
      <div>
        <label htmlFor="f-slug" className="mb-1.5 block text-sm font-medium">Endereço do cardápio</label>
        <div className="flex rounded-lg ring-1 ring-stone-300 focus-within:ring-2 focus-within:ring-brand-500 dark:ring-stone-700">
          <span className="flex items-center whitespace-nowrap pl-3 text-sm text-stone-500">{host}/loja/</span>
          <input id="f-slug" name="slug" value={slug} required aria-describedby="slug-status"
            onChange={e => { setEdited(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }}
            className="h-11 min-w-0 flex-1 rounded-r-lg border-0 bg-transparent pr-3 focus:ring-0" />
        </div>
        <p id="slug-status" aria-live="polite" className={`mt-1 text-sm ${state?.fields?.slug || check?.ok === false ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
          {state?.fields?.slug ?? check?.message ?? ''}
        </p>
      </div>
      <SelectField label="Segmento" name="segment" options={SEGMENTS} state={state} required />
      <p className="text-sm text-stone-600 dark:text-stone-300">O segmento define a imagem que o cliente vê ao receber a confirmação do pedido.</p>
      <Field label="WhatsApp de atendimento" name="whatsapp" type="tel" inputMode="tel" placeholder="(11) 99999-0000" required state={state}
        hint="Os pedidos do cardápio serão enviados para este número." />
      <SubmitButton className="w-full" pendingText="Criando estabelecimento…">Criar estabelecimento</SubmitButton>
    </form>
  );
}
