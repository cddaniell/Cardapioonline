import type { Metadata } from 'next';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { platformMetrics } from '@/server/admin/service';
import { openErrorCount } from '@/server/monitoring';
import { emailDeliveryActive } from '@/server/mailer';
import Link from 'next/link';
import { billingMetrics, feeAlerts } from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { activationFunnel } from '@/server/activation/service';
import { privacyOverview } from '@/server/privacy/requests';

export const metadata: Metadata = { title: 'Admin' };

export default async function AdminHome() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const [m, errors, b, alerts, f, pv] = await Promise.all([withPlatform(platformMetrics), openErrorCount(24), withPlatform(tx => billingMetrics(tx)), withPlatform(async tx => (await feeAlerts(tx)).length), withPlatform(activationFunnel), withPlatform(privacyOverview)]);
  const mailOn = emailDeliveryActive();
  return (
    <>
      <PageHeader title="Visão geral da plataforma" description="Indicadores calculados agora, direto do banco de dados." />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Estabelecimentos" value={m.tenants.total} hint={`${m.tenants.novos_30d} novos em 30 dias`} />
        <Stat label="Ativos" value={m.tenants.ativos} />
        <Stat label="Suspensos" value={m.tenants.suspensos} />
        <Stat label="Usuários" value={m.users} />
        <Stat label="Pagando taxa" value={m.billing.pagantes} />
        <Stat label="Isentos (cortesia)" value={m.billing.cortesia} />
        <Stat label="Com taxas em atraso" value={m.billing.inadimplentes} />
        <Stat label="Com taxa personalizada" value={m.billing.taxa_personalizada} />
      </div>
      <Card className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="font-medium">Envio de e-mails: {mailOn ? <span className="text-green-700 dark:text-green-400">ativo</span> : <span className="text-amber-700 dark:text-amber-400">desligado</span>}</p>
          <p className="text-stone-600 dark:text-stone-400">{mailOn ? 'Confirmação de e-mail exigida para publicar a loja.' : 'Lojas publicam sem confirmar o e-mail. Para ligar, configure o Resend (ver docs/PRODUCAO.md).'}</p>
        </div>
        <div>
          <p className="font-medium">Erros nas últimas 24 h: {errors}</p>
          <Link href="/admin/erros" className="text-brand-700 underline dark:text-brand-300">Ver erros do sistema</Link>
        </div>
      </Card>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Ativação</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5" data-testid="funil-admin">
        <Stat label="Lojas cadastradas" value={f.registered} />
        <Stat label="Com produto" value={f.withProducts} />
        <Stat label="Publicadas" value={f.published} />
        <Stat label="Com pedido real" value={f.firstOrder} />
        <Stat label="Vendendo (7 dias)" value={f.selling7d} />
      </div>
      <p className="mt-3 text-sm"><Link href="/admin/ativacao" className="text-brand-700 underline dark:text-brand-300">Ver lojas paradas</Link>
        {pv.pending > 0 && <span className="ml-3 text-amber-800 dark:text-amber-300">{pv.pending} pedido(s) de privacidade pendente(s){pv.late > 0 && `, ${pv.late} com prazo vencido`}</span>}</p>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Taxas</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Taxas do mês corrente" value={formatCents(b.monthFeesCents)} hint={`${b.monthOrders} pedidos com taxa`} />
        <Stat label="Faturas em aberto" value={formatCents(b.openCents)} />
        <Stat label="Faturas vencidas" value={formatCents(b.overdueCents)} hint={`${b.overdueCount} fatura(s)`} />
        <Stat label="Alertas de taxa" value={alerts} />
      </div>
      <p className="mt-3 text-sm"><Link href="/admin/faturas" className="text-brand-700 underline dark:text-brand-300">Abrir faturas e alertas</Link></p>
    </>
  );
}
