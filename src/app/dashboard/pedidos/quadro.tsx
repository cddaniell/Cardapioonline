'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Bike, ChefHat, CircleCheck, Inbox } from 'lucide-react';
import { RollingNumber } from '@/components/rolling-number';

const icons = [Inbox, ChefHat, Bike, CircleCheck];

export function Quadro({ titles, counts, initial, children }: {
  titles: string[]; counts: number[]; initial: number; children: React.ReactNode;
}) {
  const [selected, select] = useState(initial);
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef<{ id: string; rect: DOMRect; status: string } | null>(null);

  // A troca de coluna só acontece após o retorno do servidor.
  useLayoutEffect(() => {
    const previous = moving.current;
    if (!previous || !root.current) return;
    const card = document.getElementById(previous.id);
    if (!card || !root.current.contains(card)) { moving.current = null; return; }
    if (card.dataset.status === previous.status) {
      if (card.querySelector('[role="alert"]')) moving.current = null;
      return;
    }
    const column = Number(card.closest('section')?.dataset.column);
    if (!card.offsetWidth && selected !== column) { select(column); return; }
    moving.current = null;
    if (document.activeElement === document.body) card.querySelector('a')?.focus({ preventScroll: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const next = card.getBoundingClientRect();
    const dx = previous.rect.left - next.left;
    const dy = previous.rect.top - next.top;
    if (dx || dy) card.animate([
      { transform: `translate(${dx}px,${dy}px)`, opacity: .65 },
      { transform: 'none', opacity: 1 },
    ], { duration: 280, easing: 'cubic-bezier(.2,.75,.25,1)' });
  }, [children, selected]);

  return (
    <div ref={root} data-testid="lista-pedidos" className="quadro" data-selected={selected}
      onSubmitCapture={event => {
        const card = (event.target as HTMLElement).closest<HTMLElement>('[data-status]');
        if (card) moving.current = { id: card.id, rect: card.getBoundingClientRect(), status: card.dataset.status! };
      }}>
      <nav aria-label="Etapas do pedido" className="etapas grid grid-cols-2 gap-2">
        {titles.map((title, i) => {
          const Icon = icons[i];
          return <button key={title} type="button" aria-pressed={selected === i}
            onClick={() => { moving.current = null; select(i); }}
            className="action-motion flex min-h-12 items-center justify-center gap-1 rounded-xl border border-stone-300 px-1 text-sm font-semibold aria-pressed:border-brand-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:border-stone-700 dark:aria-pressed:border-neon dark:aria-pressed:bg-brand-700/20 dark:aria-pressed:text-brand-100">
            <Icon aria-hidden className="hidden size-4 sm:block" />{title} · <RollingNumber value={String(counts[i])} />
          </button>;
        })}
      </nav>
      {children}
    </div>
  );
}
