import { Clock3 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import { kitchenBoard, stations, type KitchenOrder } from '@/server/kitchen/service';
import { formatTime } from '@/lib/hours';
import { cn } from '@/lib/cn';
import { AutoRefresh, StepButton } from './ui';

export const metadata: Metadata = { title: 'Cozinha' };
export const dynamic = 'force-dynamic';

const LATE_MIN = 20, WARN_MIN = 10;

export default async function KitchenPage({ searchParams }: { searchParams: Promise<{ estacao?: string | string[] }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'cozinha.operar') && !can(access, 'pedidos.atualizar_status')) {
    return <><PageHeader title="Cozinha" /><EmptyState title="Seu papel não permite usar a tela da cozinha." /></>;
  }
  if (!hasFeature(access.entitlements, 'cozinha')) {
    return <><PageHeader title="Cozinha" /><EmptyState title="A tela da cozinha não está liberada para o seu estabelecimento.">Fale com o suporte para liberar.</EmptyState></>;
  }
  const raw = (await searchParams).estacao;
  const picked = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(v => /^[0-9a-f-]{36}$/.test(v));
  const now = new Date();
  const { tz, board, cats } = await withTenant(access.tenantId, async tx => {
    const s = await storeForOrders(tx);
    return { tz: s.timezone, board: await kitchenBoard(tx, s.id, picked), cats: await stations(tx, s.id) };
  });
  const todo = board.filter(o => o.status === 'confirmado');
  const doing = board.filter(o => o.status === 'em_preparo');
  const chip = (active: boolean) => cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ring-1', active ? 'bg-stone-900 text-white ring-stone-900 dark:bg-white dark:text-stone-900' : 'ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800');

  return (
    <>
      <AutoRefresh />
      <PageHeader title="Cozinha" description="Pedidos confirmados para preparar. A tela se atualiza sozinha. Toque em “Pronto” quando terminar." />
      <nav aria-label="Estação" className="mb-6 flex flex-wrap gap-2" data-testid="estacoes">
        <Link href="/dashboard/cozinha" className={chip(picked.length === 0)} aria-current={picked.length === 0 ? 'page' : undefined}>Tudo</Link>
        {cats.map(c => <Link key={c.id} href={`/dashboard/cozinha?estacao=${c.id}`} className={chip(picked.includes(c.id))} aria-current={picked.includes(c.id) ? 'page' : undefined}>{c.name}</Link>)}
      </nav>
      {board.length === 0 ? <EmptyState title="Nada para preparar agora.">Os pedidos aparecem aqui assim que forem confirmados.</EmptyState> : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Column title={`A preparar (${todo.length})`} list={todo} tz={tz} now={now} testId="coluna-a-preparar" />
          <Column title={`Em preparo (${doing.length})`} list={doing} tz={tz} now={now} testId="coluna-em-preparo" />
        </div>
      )}
    </>
  );
}

function Column({ title, list, tz, now, testId }: { title: string; list: KitchenOrder[]; tz: string; now: Date; testId: string }) {
  return (
    <section aria-label={title} data-testid={testId} className="space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {list.map(o => <Ticket key={o.id} o={o} tz={tz} now={now} />)}
    </section>
  );
}

function Ticket({ o, tz, now }: { o: KitchenOrder; tz: string; now: Date }) {
  const min = Math.max(0, Math.floor((now.getTime() - o.since.getTime()) / 60_000));
  const tone = min >= LATE_MIN ? 'ring-red-500 bg-red-50 dark:bg-red-950/40' : min >= WARN_MIN ? 'ring-amber-400 bg-amber-50 dark:bg-amber-950/40' : 'ring-stone-200 bg-white dark:bg-stone-900 dark:ring-stone-800';
  const where = o.channel === 'balcao' ? 'Balcão' : o.channel === 'mesa' ? 'Mesa' : o.fulfillment === 'entrega' ? 'Entrega' : 'Retirada';
  return (
    <article className={cn('space-y-3 rounded-2xl p-4 ring-2', tone)} data-testid="ticket-cozinha">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-2xl font-bold">#{o.number}</h3>
        <Badge tone="neutral">{where}</Badge>
        <span className="text-sm font-medium">{o.customerName.split(/\s+/)[0]}</span>
        <span className={cn('ml-auto inline-flex items-center gap-1 text-sm font-semibold tabular-nums', min >= LATE_MIN ? 'text-red-700 dark:text-red-300' : min >= WARN_MIN ? 'text-amber-800 dark:text-amber-300' : 'text-stone-600 dark:text-stone-300')}><Clock3 aria-hidden className="size-4" />{min >= LATE_MIN ? 'Atrasado · ' : min >= WARN_MIN ? 'Atenção · ' : ''}{min} min</span>
      </header>
      {o.editedAt && o.changes.length > 0 && (
        <div role="alert" className="rounded-lg bg-amber-200 px-3 py-2 text-sm font-semibold text-amber-950" data-testid="alterado-cozinha">
          ALTERADO às {formatTime(o.editedAt, tz)}: {o.changes.slice(-3).join(' ')}
        </div>
      )}
      <ul className="space-y-2">
        {o.items.map((i, k) => (
          <li key={k} className="text-lg leading-snug">
            <strong>{i.quantity}x</strong> {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}
            {i.options.length > 0 && <span className="block pl-6 text-base text-stone-700 dark:text-stone-300">+ {i.options.join(', ')}</span>}
            {i.notes && <span className="block pl-6 text-base font-bold text-red-800 dark:text-red-300">OBS: {i.notes}</span>}
          </li>
        ))}
      </ul>
      {o.otherItems > 0 && <p className="text-sm text-stone-600">+ {o.otherItems} item(ns) de outra estação</p>}
      {o.notes && <p className="rounded-lg bg-stone-100 px-3 py-2 font-medium dark:bg-stone-800">Pedido: {o.notes}</p>}
      <StepButton id={o.id} seen={o.status as 'confirmado' | 'em_preparo'} label={o.status === 'confirmado' ? 'Começar preparo' : 'Pronto'} />
    </article>
  );
}
