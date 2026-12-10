import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { FeeExamples } from '@/components/fee-examples';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile, feeApplies } from '@/server/billing/commission';

export const metadata: Metadata = { title: 'Taxas e cobrança' };

export default async function BillingPage() {
  const { access } = await requireTenant();
  if (!can(access, 'assinatura.gerenciar')) redirect('/dashboard');
  const billing = await withTenant(access.tenantId, tx => tenantBilling(tx, access.tenantId));
  const charging = feeApplies(billing.status, billing.trialEndsAt);
  return (
    <>
      <PageHeader title="Taxas e cobrança" description="A plataforma cobra um percentual sobre os pedidos. Não há mensalidade." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Sua taxa</h2>
            {access.entitlements.restricted ? <Badge tone="danger">Taxas em atraso</Badge>
              : !charging ? <Badge tone="success">{billing.status === 'cortesia' ? 'Isento (cortesia)' : 'Período de teste sem taxa'}</Badge>
              : <Badge tone="success">Em dia</Badge>}
          </div>
          {billing.profile ? (
            <>
              <p className="mt-2 text-lg">{describeProfile(billing.profile)}.</p>
              {billing.status === 'teste' && billing.trialEndsAt && charging === false && (
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">A cobrança começa em {billing.trialEndsAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p>
              )}
            </>
          ) : <p className="mt-2 text-sm text-stone-600">A plataforma ainda não definiu a taxa. Nenhum valor será cobrado até lá.</p>}
          <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">
            A taxa é calculada em cada pedido concluído. Pedidos cancelados não pagam taxa. O extrato por pedido e a fatura mensal aparecem aqui quando a central de pedidos entrar em operação (fase 2).
          </p>
        </Card>
        {billing.profile && (
          <Card>
            <h2 className="mb-2 font-semibold">Exemplos</h2>
            <FeeExamples profile={billing.profile} />
            {billing.profile.mode === 'faixas' && <p className="mt-2 text-xs text-stone-500">Exemplos considerando o início do mês. A taxa muda conforme o faturamento acumulado.</p>}
          </Card>
        )}
      </div>
    </>
  );
}
