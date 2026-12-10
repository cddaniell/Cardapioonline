import type { Metadata } from 'next';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { platformMetrics } from '@/server/admin/service';
import { openErrorCount } from '@/server/monitoring';
import { emailDeliveryActive } from '@/server/mailer';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Admin' };

export default async function AdminHome() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const [m, errors] = await Promise.all([withPlatform(platformMetrics), openErrorCount(24)]);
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
      <Card className="mt-6 text-sm text-stone-600 dark:text-stone-400">
        Receita de taxas, volume de pedidos e valor em atraso entram quando os pedidos e as faturas de taxas (fase 2) estiverem gravando transações reais.
      </Card>
    </>
  );
}
