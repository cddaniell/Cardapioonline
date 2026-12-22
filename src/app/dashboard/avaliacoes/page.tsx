import type { Metadata } from 'next';
import { Star } from 'lucide-react';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { listReviews, MIN_PUBLIC_REVIEWS } from '@/server/reviews/service';
import { PLATFORM_TZ } from '@/lib/billing';

export const metadata: Metadata = { title: 'Avaliações' };

const stars = (n: number) => (
  <span className="inline-flex" aria-label={`${n} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map(i => <Star key={i} className={`size-4 ${i <= n ? 'fill-amber-400 text-amber-400' : 'text-stone-300 dark:text-stone-600'}`} aria-hidden />)}
  </span>
);

/** Notas e comentários que os clientes deixam no acompanhamento do pedido concluído. */
export default async function ReviewsPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="Avaliações" description="O que os clientes acharam dos pedidos concluídos. Os comentários só aparecem aqui." />;
  if (!can(access, 'clientes.visualizar')) return <>{title}<EmptyState title="Avaliações indisponíveis para seu acesso." /></>;

  const data = await withTenant(access.tenantId, async tx => listReviews(tx, (await currentStore(tx)).id));
  const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: PLATFORM_TZ });

  return <>
    {title}
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      <Stat label="Nota média" value={data.count ? data.average.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'} />
      <Stat label="Avaliações" value={data.count} />
      <Stat label="No cardápio" value={data.count >= MIN_PUBLIC_REVIEWS ? 'Aparece' : 'Ainda não'} hint={`A nota aparece no cardápio a partir de ${MIN_PUBLIC_REVIEWS} avaliações.`} />
    </div>
    {data.count === 0 ? (
      <EmptyState title="Nenhuma avaliação ainda.">
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Quando um pedido é concluído, o cliente pode dar de 1 a 5 estrelas pelo link de acompanhamento.</p>
      </EmptyState>
    ) : (
      <>
        <Card className="mb-5 max-w-md">
          <h2 className="font-semibold">Notas</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {[5, 4, 3, 2, 1].map(s => {
              const n = data.byStar[s - 1];
              return <li key={s} className="flex items-center gap-2">
                <span className="w-16">{s} {s === 1 ? 'estrela' : 'estrelas'}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(n / data.count) * 100}%` }} /></span>
                <span className="w-8 text-right tabular-nums">{n}</span>
              </li>;
            })}
          </ul>
        </Card>
        <ul data-testid="lista-avaliacoes" className="space-y-3">
          {data.rows.map(r => (
            <li key={`${r.orderNumber}-${r.createdAt.toISOString()}`}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {stars(r.rating)}
                  <span className="text-sm text-stone-500">Pedido #{r.orderNumber} · {fmt.format(r.createdAt)}</span>
                </div>
                {r.comment && <p className="mt-2 whitespace-pre-line">{r.comment}</p>}
              </Card>
            </li>
          ))}
        </ul>
      </>
    )}
  </>;
}
