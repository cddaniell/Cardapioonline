import { RollingNumber } from '@/components/rolling-number';
import type { Metadata } from 'next';
import { Info, Lightbulb, TriangleAlert } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { listStock, recentMovements } from '@/server/stock/service';
import { StockControls } from './ui';

export const metadata: Metadata = { title: 'Estoque' };
export const dynamic = 'force-dynamic';

const KIND = { entrada: 'Entrada', ajuste: 'Contagem', perda: 'Perda', venda: 'Venda', estorno: 'Devolvido' } as const;

export default async function StockPage() {
  const { access } = await requireTenant();
  if (!can(access, 'estoque.visualizar')) {
    return <><PageHeader title="Estoque" /><EmptyState title="Seu papel não permite ver o estoque.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  if (!hasFeature(access.entitlements, 'estoque')) {
    return <><PageHeader title="Estoque" /><EmptyState title="O estoque não está liberado para o seu estabelecimento.">Fale com o suporte para liberar.</EmptyState></>;
  }
  const { rows, moves, tz } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [{ timezone }] = await tx`SELECT timezone FROM stores WHERE id = ${store.id}`;
    return { rows: await listStock(tx, store.id), moves: await recentMovements(tx, store.id), tz: timezone as string };
  });
  const manage = can(access, 'estoque.gerenciar');
  const tracked = rows.filter(r => r.stock_tracked);
  const out = tracked.filter(r => r.stock_qty === 0);
  const low = tracked.filter(r => r.stock_qty > 0 && r.stock_qty <= r.stock_min);
  const untracked = rows.filter(r => !r.stock_tracked);

  return (
    <>
      <PageHeader title="Estoque" description="Controle opcional por produto: cada venda baixa sozinha e o cancelamento devolve. Zerou, o produto esgota no cardápio; entrou, volta." />

      {(out.length > 0 || low.length > 0) && (
        <p role="alert" data-testid="aviso-estoque" className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{out.length > 0 && <><b>Esgotado:</b> {out.map(r => r.name).join(', ')}. </>}{low.length > 0 && <><b>Acabando:</b> {low.map(r => `${r.name} (${r.stock_qty})`).join(', ')}. </>}Registre a entrada quando chegar mercadoria.</span>
        </p>
      )}

      <section aria-label="Resumo do estoque" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Produtos controlados" value={tracked.length} hint={`de ${rows.length} produtos`} />
        <Stat label="Acabando" value={low.length} hint="no mínimo ou abaixo" />
        <Stat label="Esgotados pelo estoque" value={out.length} />
        <Stat label="Movimentações recentes" value={moves.length} hint="últimas 30" />
      </section>

      {tracked.length === 0 && (
        <p className="mb-4 flex gap-2 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-200 dark:ring-sky-900">
          <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Dica: comece pelos itens que você compra pronto e conta fácil (refrigerante, água, sobremesa). Informe quanto tem agora e com quanto quer ser avisado. Lanche feito na hora não precisa de controle.</span>
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {tracked.length > 0 && (
            <Card className="p-0">
              <h2 className="border-b border-stone-200 p-4 text-lg font-semibold dark:border-stone-800">Com controle</h2>
              <ul data-testid="estoque-controlado" className="divide-y divide-stone-200 dark:divide-stone-800">
                {tracked.map(r => (
                  <li key={r.id} className="space-y-2 p-4" aria-label={r.name}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">{r.name} <span className="text-sm font-normal text-stone-500">· {r.category}</span></p>
                      <p className="flex items-center gap-2">
                        <span data-testid={`qtd-${r.id}`} className="text-xl font-semibold tabular-nums"><RollingNumber value={String(r.stock_qty)} /></span>
                        {r.stock_qty === 0 ? <Badge tone="danger">Esgotado</Badge> : r.stock_qty <= r.stock_min ? <Badge tone="warning">Acabando</Badge> : <Badge tone="success">Ok</Badge>}
                      </p>
                    </div>
                    <p className="text-sm text-stone-600 dark:text-stone-400">Aviso com {r.stock_min} · vendeu {r.sold_7d} nos últimos 7 dias{r.sold_7d > 0 && r.stock_qty > 0 ? ` · dá para uns ${Math.max(1, Math.floor(r.stock_qty / (r.sold_7d / 7)))} dias` : ''}</p>
                    <StockControls id={r.id} name={r.name} tracked qty={r.stock_qty} min={r.stock_min} canManage={manage} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {untracked.length > 0 && (
            <Card className="p-0">
              <h2 className="border-b border-stone-200 p-4 text-lg font-semibold dark:border-stone-800">Sem controle</h2>
              <ul data-testid="estoque-sem-controle" className="divide-y divide-stone-200 dark:divide-stone-800">
                {untracked.map(r => (
                  <li key={r.id} className="flex flex-wrap items-end justify-between gap-3 p-4">
                    <p className="font-medium">{r.name} <span className="text-sm font-normal text-stone-500">· {r.category}</span></p>
                    <StockControls id={r.id} name={r.name} tracked={false} qty={0} min={5} canManage={manage} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {rows.length === 0 && <EmptyState title="Cadastre produtos no cardápio para controlar o estoque." />}
        </div>
        <Card>
          <h2 className="text-lg font-semibold">Últimas movimentações</h2>
          {moves.length === 0 ? <p className="mt-2 text-sm text-stone-600">Nada ainda.</p> : (
            <ul data-testid="movimentacoes" className="mt-2 divide-y divide-stone-200 text-sm dark:divide-stone-800">
              {moves.map(m => (
                <li key={m.id} className="py-2">
                  <p className="flex justify-between gap-2"><span className="font-medium">{m.product}</span><span className={m.quantity > 0 ? 'tabular-nums text-emerald-700' : 'tabular-nums text-stone-700 dark:text-stone-300'}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</span></p>
                  <p className="text-stone-500">{KIND[m.kind as keyof typeof KIND]}{m.order_number ? ` · pedido #${m.order_number}` : ''}{m.note ? ` · ${m.note}` : ''} · ficou {m.balance_after} · {m.created_at.toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 flex gap-2 text-xs text-stone-500"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />Combos baixam os produtos escolhidos em cada etapa. Na pizza meio a meio, baixa o sabor principal.</p>
        </Card>
      </div>
    </>
  );
}
