import type { Metadata } from 'next';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { platformMetrics } from '@/server/admin/service';
import { formatCents } from '@/lib/money';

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
        <Stat label="Assinaturas ativas" value={m.subscriptions.ativas} />
        <Stat label="Em teste" value={m.subscriptions.em_teste} />
        <Stat label="Inadimplentes" value={m.subscriptions.inadimplentes} />
        <Stat label="MRR contratado" value={formatCents(m.subscriptions.mrr_cents)} hint="Soma dos preços mensais das assinaturas ativas. Não é receita recebida." />
      </div>
      <Card className="mt-6 text-sm text-stone-600 dark:text-stone-400">
        Receita recebida, inadimplência em valor, churn, ARR e volume de pedidos entram quando a cobrança (fase 2) e os pedidos (fase 2) estiverem gravando transações reais.
      </Card>
    </>
  );
}
