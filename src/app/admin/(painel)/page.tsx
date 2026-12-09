import type { Metadata } from 'next';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { platformMetrics } from '@/server/admin/service';

export const metadata: Metadata = { title: 'Admin' };

export default async function AdminHome() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const m = await withPlatform(platformMetrics);
  return (
    <>
      <PageHeader title="Visão geral da plataforma" description="Indicadores calculados agora, direto do banco de dados." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Estabelecimentos" value={m.tenants.total} hint={`${m.tenants.novos_30d} novos em 30 dias`} />
        <Stat label="Ativos" value={m.tenants.ativos} />
        <Stat label="Suspensos" value={m.tenants.suspensos} />
        <Stat label="Usuários" value={m.users} />
        <Stat label="Pagando taxa" value={m.billing.pagantes} />
        <Stat label="Isentos (cortesia)" value={m.billing.cortesia} />
        <Stat label="Com taxas em atraso" value={m.billing.inadimplentes} />
        <Stat label="Com taxa personalizada" value={m.billing.taxa_personalizada} />
      </div>
      <Card className="mt-6 text-sm text-stone-600 dark:text-stone-400">
        Receita de taxas, volume de pedidos e valor em atraso entram quando os pedidos e as faturas de taxas (fase 2) estiverem gravando transações reais.
      </Card>
    </>
  );
}
