import type { Metadata } from 'next';
import Link from 'next/link';
import { Quadro } from './quadro';
import { RollingNumber } from '@/components/rolling-number';
import { CircleCheck, Inbox, Clock3, ChefHat, CircleX, Bike, ChevronRight, ShoppingBag } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import * as orders from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { formatTime } from '@/lib/hours';
import { isStale, nextStatuses, ORDER_STATUS, PAYMENT_LABEL, STALE_MINUTES, statusTone } from '@/lib/order-status';
import { cn } from '@/lib/cn';
import { PrintOnAccept, StatusButton, TestOrderButton, WhatsappOnChange } from './ui';
import { noticeLink } from '@/server/orders/notice-link';
import { publicOrigin } from '@/server/origin';
import { vapidKeys } from '@/server/push/service';
import { PushToggle } from '@/components/push/push-toggle';

export const metadata: Metadata = { title: 'Pedidos' };
export const dynamic = 'force-dynamic';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ ver?: string; modo?: string; fila?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) {
    return <><PageHeader title="Pedidos" /><EmptyState title="Seu papel não permite ver pedidos.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const params = await searchParams;
  const board = params.modo !== 'lista' && params.ver !== 'finalizados';
  const view = params.ver === 'finalizados' ? 'finalizados' : 'abertos';
  const now = new Date();
  const { store, list, summary, open, finished, items } = await withTenant(access.tenantId, async tx => {
    const store = await orders.storeForOrders(tx);
    const list = await orders.listOrders(tx, store.id, view, store.timezone, now);
    const open = view === 'abertos' ? list.length : (await orders.listOrders(tx, store.id, 'abertos', store.timezone, now)).length;
    const finished = board ? await orders.listOrders(tx, store.id, 'finalizados', store.timezone, now) : [];
    // Uma só leitura dos nomes exibidos nos cartões ativos. Detalhes continuam na página do pedido.
    const items = new Map<string, string[]>();
    if (view === 'abertos' && list.length) {
      const rows = await tx<{ order_id: string; quantity: number; name: string }[]>`
        SELECT order_id, quantity, name FROM order_items
        WHERE store_id = ${store.id} AND order_id IN ${tx(list.map(o => o.id))}
        ORDER BY order_id, position`;
      for (const row of rows) {
        const lines = items.get(row.order_id) ?? [];
        lines.push(`${row.quantity}× ${row.name}`);
        items.set(row.order_id, lines);
      }
    }
    return { store, list, open, finished, items, summary: await orders.daySummary(tx, store.id, store.timezone, now) };
  });
  const canMove = can(access, 'pedidos.atualizar_status');
  const tab = 'inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium sm:px-4';

  const groups = [
    { title: 'Novos', icon: Inbox, orders: list.filter(o => o.status === 'novo') },
    { title: 'Em preparo', icon: ChefHat, orders: list.filter(o => o.status === 'confirmado' || o.status === 'em_preparo') },
    { title: 'Pronto / Saiu', icon: Bike, orders: list.filter(o => ['pronto', 'saiu_entrega', 'pronto_retirada'].includes(o.status)) },
    { title: 'Concluído', icon: CircleCheck, orders: finished.filter(o => o.status === 'concluido') },
  ];
  const initial = params.fila === 'preparo' ? 1 : params.fila === 'saida' ? 2 : Math.max(0, groups.findIndex(g => g.orders.length));
  const push = vapidKeys();
  const origin = await publicOrigin();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Pedidos</h1>
        <nav aria-label="Filtro" className="flex flex-wrap gap-2">
          <Link href={board ? "/dashboard/pedidos?modo=quadro" : "/dashboard/pedidos?modo=lista"} aria-current={view === 'abertos' ? 'page' : undefined}
            className={cn(tab, view === 'abertos' ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700')}>Em andamento ({open}{open >= 200 ? "+" : ""})</Link>
          <Link href="/dashboard/pedidos?ver=finalizados" aria-current={view === 'finalizados' ? 'page' : undefined}
            className={cn(tab, view === 'finalizados' ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700')}>Finalizados hoje</Link>
        </nav>
      </div>
      {canMove && (
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <PrintOnAccept />
    <WhatsappOnChange />
          {push && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2.5 font-medium">Avisos de pedido no celular</summary><div className="mt-2 max-w-md"><PushToggle publicKey={push.publicKey} /></div></details>}
        </div>
      )}
      {(list.length >= 200 || finished.length >= 200) && <p className="mb-4 text-sm">Lista parcial · até 200 pedidos por consulta.</p>}
      {list.length === 0 && !groups[3].orders.length ? (
        <EmptyState title={view === 'abertos' ? 'Nenhum pedido em andamento.' : 'Nenhum pedido finalizado hoje.'}>
          {view === 'abertos' && 'Quando um cliente pedir pelo cardápio, ele aparece aqui na hora.'}
        </EmptyState>
      ) : board ? (
        <Quadro key={params.fila ?? 'todos'} initial={initial} titles={groups.map(g => g.title)} counts={groups.map(g => g.orders.length)}>
          {groups.map(renderGroup)}
        </Quadro>
      ) : (
        <div data-testid="lista-pedidos">{renderGroup({ title: '', orders: list, icon: Inbox }, 0)}</div>
      )}
      {view === 'abertos' && <nav aria-label="Visualização dos pedidos" className="mt-5 flex flex-wrap gap-2">
        <Link href="/dashboard/pedidos?modo=lista" aria-current={!board ? "page" : undefined} className={cn(tab, !board ? "bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100" : "ring-1 ring-stone-300 dark:ring-stone-700")}>Lista</Link>
        <Link href="/dashboard/pedidos?modo=quadro" aria-current={board ? "page" : undefined} className={cn(tab, board ? "bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100" : "ring-1 ring-stone-300 dark:ring-stone-700")}>Quadro por situação</Link>
      </nav>}
      <div className="mt-8 border-t border-stone-200 pt-6 dark:border-stone-800">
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

      </div>
    </>
  );

  function renderGroup(group: typeof groups[number], column: number) {
    return (
      <section key={group.title} data-column={column} aria-label={group.title || 'Pedidos'} className="min-w-0">
        {board && <h2 className="titulo-etapa mb-4 flex items-center gap-2 font-semibold">
          <group.icon aria-hidden className="size-5" />{group.title}
          <Badge className="ml-auto"><RollingNumber value={String(group.orders.length)} /></Badge>
        </h2>}
        {board && !group.orders.length && <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-600 dark:border-stone-700 dark:text-stone-300">Nenhum pedido</p>}
        <ul className={board ? "grid gap-3" : "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"}>
          {group.orders.map(o => {
            const stale = isStale(o.status, o.createdAt, now);
            const lines = items.get(o.id) ?? [];
            const StatusIcon = o.status === 'cancelado' ? CircleX : o.status === 'novo' ? Inbox : o.status === 'em_preparo' ? ChefHat : o.status === 'saiu_entrega' ? Bike : CircleCheck;
            const next = canMove ? nextStatuses(o.status, o.fulfillment)[0] : undefined;
            return (
              <li key={o.id} id={`fila-${o.id}`} data-status={o.status} className="pedido-turno min-w-0">
                <Card className={cn('flex h-full flex-col gap-3 p-4', o.status === 'novo' && (stale ? 'ring-2 ring-red-500' : 'ring-2 ring-amber-400'))} data-testid={`pedido-${o.number}`}>
                  <Link href={`/dashboard/pedidos/${o.id}`} className="group block space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xl font-bold">#{o.number} <span className="font-medium">{o.customerName}</span></p>
                      <ChevronRight className="mt-1 size-5 shrink-0 text-stone-400 group-hover:text-stone-700" aria-hidden />
                    </div>
                    <p className={cn('mt-2 flex items-center gap-1 text-sm font-medium', stale ? 'text-red-700 dark:text-red-300' : 'text-stone-600 dark:text-stone-300')}>
                      <Clock3 className="size-4 shrink-0" aria-hidden />
                      {view === 'finalizados' || o.status === 'concluido' ? `Feito às ${formatTime(o.createdAt, store.timezone)}` : <span>{stale && 'Atrasado · '}{orders.waitingLabel(o.createdAt, now)}</span>}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={statusTone(o.status)}><StatusIcon key={o.status} className="status-icon size-4" aria-hidden />{ORDER_STATUS[o.status]}</Badge>
                      {o.isTest && <Badge tone="brand">Teste</Badge>}
                      {o.channel !== 'online' && <Badge>{o.channel === 'balcao' ? 'Balcão' : 'Mesa'}</Badge>}
                      {o.viaWhatsapp && <Badge tone="success">Pelo WhatsApp</Badge>}
                      <span className="inline-flex items-center gap-1">{o.fulfillment === 'entrega' ? <><Bike className="size-4" aria-hidden />Entrega · {o.areaName}</> : <><ShoppingBag className="size-4" aria-hidden />Retirada</>}</span>
                    </div>
                    <p className="text-sm text-stone-600 dark:text-stone-400">
                      {o.itemCount} {o.itemCount === 1 ? 'item' : 'itens'} · <strong className="text-stone-900 dark:text-stone-100">{formatCents(o.totalCents)}</strong> · {o.pixPaid ? <strong className="text-emerald-700 dark:text-emerald-300">Pix pago</strong> : PAYMENT_LABEL[o.paymentMethod]}
                    </p>
                    {lines.length > 0 && <div className="mt-3 border-t border-stone-200 pt-2 text-sm dark:border-stone-700">
                      {lines.slice(0, 3).map((line, i) => <p key={i}>{line}</p>)}
                      {lines.length > 3 && <p>Mais {lines.length - 3} no detalhe</p>}
                    </div>}
                  </Link>
                  {next && <StatusButton id={o.id} seen={o.status} to={next} className="mt-auto" notify={noticeLink(origin, store.name, o, next)} />}
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
}
