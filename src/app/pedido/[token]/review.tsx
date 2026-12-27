'use client';

import { useActionState, useState } from 'react';
import { Star } from 'lucide-react';
import { FormMessage } from '@/components/ui/form';
import { reviewAction } from './actions';

const LABELS = ['', 'Ruim', 'Poderia ser melhor', 'Bom', 'Muito bom', 'Excelente'];

/** Avaliar o pedido concluído: estrelas grandes (fáceis de tocar) e comentário opcional. */
export function ReviewForm({ token, color, onColor }: { token: string; color: string; onColor: string }) {
  const [state, action, pending] = useActionState(reviewAction, undefined);
  const [rating, setRating] = useState(0);
  if (state?.ok) return <p data-testid="avaliacao-enviada" className="feedback-in rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{state.message}</p>;
  return (
    <form action={action} data-testid="avaliar-pedido" className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="nota" value={rating || ''} />
      <fieldset>
        <legend className="font-semibold">Como foi seu pedido?</legend>
        <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}: ${LABELS[n]}`}
              onClick={() => setRating(n)} className="grid size-12 place-items-center rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800">
              <Star className={`size-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300 dark:text-stone-600'}`} aria-hidden />
            </button>
          ))}
        </div>
        <p className="mt-1 h-5 text-sm text-stone-600 dark:text-stone-400" aria-live="polite">{LABELS[rating]}</p>
      </fieldset>
      <label className="block">
        <span className="text-sm font-medium">Quer contar mais? (opcional, só a loja vê)</span>
        <textarea name="comentario" maxLength={500} rows={3} className="mt-1 w-full rounded-xl border-0 p-3 ring-1 ring-stone-300 focus:ring-2 focus:ring-stone-500 dark:ring-stone-700" />
      </label>
      <button type="submit" disabled={pending || rating === 0} style={{ background: color, color: onColor }}
        className="h-12 w-full rounded-xl font-semibold shadow-sm disabled:opacity-50">{pending ? 'Enviando…' : 'Enviar avaliação'}</button>
      <FormMessage state={state} />
    </form>
  );
}
