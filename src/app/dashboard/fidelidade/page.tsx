import type { Metadata } from 'next';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { centsToInput } from '@/lib/money';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { loyaltySettings, loyaltySummary } from '@/server/loyalty/service';
import { currentStore } from '@/server/menu/service';
import { LoyaltyForm } from './form';

export const metadata: Metadata = { title: 'Fidelidade' };

export default async function LoyaltyPage() {
  const { access } = await requireTenant();
  const title = <PageHeader title="Fidelidade" description="Pontuação para compras elegíveis no cardápio." />;
  if (!can(access, 'marketing.gerenciar') || !hasFeature(access.entitlements, 'fidelidade'))
    return <>{title}<EmptyState title="Fidelidade indisponível para seu acesso." /></>;

  const { program, summary } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return { program: await loyaltySettings(tx, store.id), summary: await loyaltySummary(tx, store.id) };
  });

  return <>
    {title}
    <div className="mb-5 grid gap-3 sm:grid-cols-2">
      <Stat label="Pontos registrados" value={summary.earned} />
      <Stat label="Pontos estornados" value={summary.reversed} />
    </div>
    <Card className="max-w-2xl">
      <h2 className="text-lg font-semibold">Regra de pontuação</h2>
      <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">A adesão é opcional em cada pedido. A regra só vale para compras futuras. Frete fica fora da base. Resgate e cashback ainda estão em preparação.</p>
      <LoyaltyForm enabled={program.enabled} unit={centsToInput(program.unit_cents)} />
    </Card>
  </>;
}
