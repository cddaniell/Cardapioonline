import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders, waitingLabel } from '@/server/orders/admin';
import { listTables, tablesEnabled } from '@/server/pos/service';
import { formatCents } from '@/lib/money';
import { OpenTabForm, TablesEditor, ToggleTables } from './ui';

export const metadata: Metadata = { title: 'Mesas e comandas' };
export const dynamic = 'force-dynamic';

export default async function TablesPage({ searchParams }: { searchParams: Promise<{ fechada?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'mesas.operar')) return <><PageHeader title="Mesas e comandas" /><EmptyState title="Seu papel não permite usar as mesas." /></>;
  const { on, tables } = await withTenant(access.tenantId, async tx => {
    const s = await storeForOrders(tx);
    return { on: await tablesEnabled(tx, s.id), tables: await listTables(tx, s.id) };
  });
  const canConfig = can(access, 'loja.configurar');
  const now = new Date();
  const open = tables.filter(t => t.tab);

  return (
    <>
      <PageHeader title="Mesas e comandas" description="Abra uma comanda por mesa, lance os pedidos e feche a conta. Venda na mesa não conta no limite do plano." />
      {(await searchParams).fechada && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 font-medium text-emerald-800">Comanda fechada e registrada nas vendas.</p>}

      <Card className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 font-semibold">Mesas e comandas {on ? <Badge tone="success">Ligado</Badge> : <Badge>Desligado</Badge>}</p>
          <p className="text-sm text-stone-600 dark:text-stone-400">{on ? `${tables.length} mesas · ${open.length} com comanda aberta.` : 'As mesas já estão configuradas. Ligue quando a loja atender no salão.'}</p>
        </div>
        {canConfig ? <ToggleTables on={on} /> : !on && <p className="text-sm text-stone-600">Peça ao responsável para ligar.</p>}
      </Card>

      {on && (
        tables.length === 0 ? <EmptyState title="Nenhuma mesa cadastrada.">{canConfig ? 'Cadastre as mesas logo abaixo.' : 'Peça ao responsável para cadastrar.'}</EmptyState> : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="mesas">
            {tables.map(t => (
              <li key={t.id}>
                <Card className={t.tab ? 'space-y-1 ring-2 ring-amber-400' : 'space-y-2'}>
                  <p className="flex items-center justify-between font-bold">{t.name}{t.tab ? <Badge tone="warning">Ocupada</Badge> : <Badge tone="success">Livre</Badge>}</p>
                  {t.tab ? (
                    <Link href={`/dashboard/mesas/${t.tab.orderId}`} className="block space-y-0.5">
                      <span className="block text-sm text-stone-600">{t.tab.label} · {waitingLabel(t.tab.openedAt, now)}</span>
                      <span className="block text-lg font-semibold">{formatCents(t.tab.totalCents)}</span>
                      <span className="block text-sm font-medium text-brand-700 underline">Ver comanda ({t.tab.items} itens)</span>
                    </Link>
                  ) : <OpenTabForm tableId={t.id} tableName={t.name} />}
                </Card>
              </li>
            ))}
          </ul>
        )
      )}

      {canConfig && (
        <Card className="mt-10 space-y-3 border-dashed shadow-none">
          <h2 className="text-lg font-semibold">Configurar mesas</h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">Mude os nomes, acrescente ou retire mesas. Mesa com comanda aberta não pode ser retirada.</p>
          <TablesEditor initial={tables.map(t => ({ id: t.id, name: t.name }))} />
        </Card>
      )}
    </>
  );
}
