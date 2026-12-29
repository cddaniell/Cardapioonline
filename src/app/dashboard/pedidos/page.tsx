import type { Metadata } from 'next';
import Link from 'next/link';
import { Bike, ChevronRight, ShoppingBag } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import * as orders from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { formatTime } from '@/lib/hours';
import { isStale, nextStatuses, ORDER_STATUS, PAYMENT_LABEL, STALE_MINUTES, statusTone } from '@/lib/order-status';
import { cn } from '@/lib/cn';
import { PrintOnAccept, StatusButton, TestOrderButton } from './ui';
import { vapidKeys } from '@/server/push/service';
import { PushToggle } from '@/components/push/push-toggle';

export const metadata: Metadata = { title: 'Pedidos' };
export const dynamic = 'force-dynamic';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ ver?: string; modo?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) {
    return <><PageHeader title="Pedidos" /><EmptyState title="Seu papel não permite ver pedidos.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const params = await searchParams;
  const board = params.modo === 'quadro' && params.ver !== 'finalizados';
  const view = params.ver === 'finalizados' ? 'finalizados' : 'abertos';
  const now = new Date();
  const { store, list, summary, open } = await withTenant(access.tenantId, async tx => {
    const store = await orders.storeForOrders(tx);
    const list = await orders.listOrders(tx, store.id, view, store.timezone, now);
    const open = view === 'abertos' ? list.length : (await orders.listOrders(tx, store.id, 'abertos', store.timezone, now)).length;
    return { store, list, open, summary: await orders.daySummary(tx, store.id, store.timezone, now) };
  });
  const canMove = can(access, 'pedidos.atualizar_status');
  const tab = 'inline-flex h-11 items-center rounded-lg px-4 font-medium';

  const groups = [
    { title: 'Recebidos', orders: list.filter(o => o.status === 'novo') },
    { title: 'Confirmados', orders: list.filter(o => o.status === 'confirmado') },
    { title: 'Em preparo', orders: list.filter(o => o.status === 'em_preparo') },
    { title: 'Prontos e em entrega', orders: list.filter(o => o.status === 'pronto' || o.status === 'saiu_entrega' || o.status === 'pronto_retirada') },
  ];
  const remaining = list.filter(o => !groups.some(g => g.orders.some(p => p.id === o.id)));
  if (remaining.length) groups.push({ title: 'Outros pedidos', orders: remaining });
  const push = vapidKeys();
  return (
    <>
      <PageHeader title="Pedidos" description="Os pedidos novos aparecem aqui sozinhos, com aviso de som." />
      {canMove && <div className="-mt-3 mb-4"><PrintOnAccept /></div>}
      {push && <Card className="mb-6"><PushToggle publicKey={push.publicKey} /></Card>}
      {canMove && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl text-sm">
            <p className="font-semibold">Quer ver como chega um pedido?</p>
            <p className="text-stone-600 dark:text-stone-400">Faça um pedido de teste: ele toca o aviso, aparece aqui e pode ser impresso. Não entra nas vendas e não gera taxa.</p>
          </div>
          <TestOrderButton />
        </Card>
      )}

      <section aria-label="Resumo de hoje" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pedidos hoje" value={summary.orders} />
        <Stat label="Vendido hoje" value={formatCents(summary.totalCents)} hint="Sem contar cancelados" />
        <Stat label="Ticket médio" value={summary.orders ? formatCents(summary.averageCents) : '—'} />
        <Stat label="Cancelados hoje" value={summary.canceled} />
      </section>
      {summary.top.length > 0 && (
        <Card className="mb-6">
          <h2 className="font-semibold">Mais vendidos hoje</h2>
          <ol className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm" data-testid="mais-vendidos">
            {summary.top.map((t, i) => <li key={t.name}><span className="text-stone-500 dark:text-stone-300">{i + 1}.</span> {t.name} <strong>({t.qty})</strong></li>)}
          </ol>
        </Card>
      )}

      <nav aria-label="Filtro" className="mb-4 flex flex-wrap gap-2">
        <Link href={board ? "/dashboard/pedidos?modo=quadro" : "/dashboard/pedidos"} aria-current={view === 'abertos' ? 'page' : undefined}
          className={cn(tab, view === 'abertos' ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700')}>Em andamento ({open})</Link>
        <Link href="/dashboard/pedidos?ver=finalizados" aria-current={view === 'finalizados' ? 'page' : undefined}
          className={cn(tab, view === 'finalizados' ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700')}>Finalizados hoje</Link>
      </nav>

      {view === 'abertos' && <nav aria-label="Visualização dos pedidos" className="mb-4 flex flex-wrap gap-2">
        <Link href="/dashboard/pedidos" aria-current={!board ? "page" : undefined} className={cn(tab, !board ? "bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100" : "ring-1 ring-stone-300 dark:ring-stone-700")}>Lista</Link>
        <Link href="/dashboard/pedidos?modo=quadro" aria-current={board ? "page" : undefined} className={cn(tab, board ? "bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100" : "ring-1 ring-stone-300 dark:ring-stone-700")}>Quadro por situação</Link>
      </nav>}
      {list.length === 0 ? (
        <EmptyState title={view === 'abertos' ? 'Nenhum pedido em andamento.' : 'Nenhum pedido finalizado hoje.'}>
          {view === 'abertos' && 'Quando um cliente pedir pelo cardápio, ele aparece aqui na hora.'}
        </EmptyState>
      ) : (
        <div className={board ? "grid gap-4 md:grid-cols-2 2xl:grid-cols-4" : ""} data-testid="lista-pedidos">
          {(board ? groups : [{ title: "", orders: list }]).map(group => <section key={group.title} aria-label={group.title || "Pedidos"} className={board ? "min-w-0 rounded-xl border border-stone-200 bg-stone-100/60 p-3 dark:border-stone-800 dark:bg-[#17181c]" : ""}>
          {board && <h2 className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold">{group.title}<span className="rounded-full bg-stone-200 px-2 py-1 dark:bg-stone-800">{group.orders.length}</span></h2>}
          {board && !group.orders.length && <p className="py-4 text-center text-sm text-stone-500 dark:text-stone-300">Nenhum pedido</p>}
          <ul className={board ? "grid gap-3" : "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"}>
          {group.orders.map(o => {
            const stale = isStale(o.status, o.createdAt, now);
            const next = canMove ? nextStatuses(o.status, o.fulfillment)[0] : undefined;
            return (
              <li key={o.id}>
                <Card className={cn('flex h-full flex-col gap-3 p-4', o.status === 'novo' && 'ring-2 ring-amber-400', stale && 'bg-amber-50 dark:bg-amber-950/40')} data-testid={`pedido-${o.number}`}>
                  <Link href={`/dashboard/pedidos/${o.id}`} className="group block space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xl font-bold">#{o.number} <span className="font-medium">{o.customerName}</span></p>
                      <ChevronRight className="mt-1 size-5 shrink-0 text-stone-400 group-hover:text-stone-700" aria-hidden />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={statusTone(o.status)}>{ORDER_STATUS[o.status]}</Badge>
                      {o.isTest && <Badge tone="brand">Teste</Badge>}
                      {o.channel !== 'online' && <Badge>{o.channel === 'balcao' ? 'Balcão' : 'Mesa'}</Badge>}
                      {o.viaWhatsapp && <Badge tone="success">Pelo WhatsApp</Badge>}
                      <span className="inline-flex items-center gap-1">{o.fulfillment === 'entrega' ? <><Bike className="size-4" aria-hidden />Entrega · {o.areaName}</> : <><ShoppingBag className="size-4" aria-hidden />Retirada</>}</span>
                    </div>
                    <p className="text-sm text-stone-600 dark:text-stone-400">
                      {o.itemCount} {o.itemCount === 1 ? 'item' : 'itens'} · <strong className="text-stone-900 dark:text-stone-100">{formatCents(o.totalCents)}</strong> · {o.pixPaid ? <strong className="text-emerald-700 dark:text-emerald-300">Pix pago</strong> : PAYMENT_LABEL[o.paymentMethod]}
                    </p>
                    <p className={cn('text-sm', stale ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-stone-500')}>
                      Feito às {formatTime(o.createdAt, store.timezone)} ({orders.waitingLabel(o.createdAt, now)}){stale && ` · esperando há mais de ${STALE_MINUTES} min`}
                    </p>
                  </Link>
                  {next && <StatusButton id={o.id} seen={o.status} to={next} className="mt-auto" />}
                </Card>
              </li>
            );
          })}
          </ul></section>)}
        </div>
      )}
    </>
  );
}
