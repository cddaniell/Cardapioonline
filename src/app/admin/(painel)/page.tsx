import type { Metadata } from 'next';
import { Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { platformMetrics } from '@/server/admin/service';
import { openErrorCount } from '@/server/monitoring';
import { emailConfirmationRequired, emailDeliveryActive } from '@/server/mailer';
import Link from 'next/link';
import { Store, ClipboardList, Users, Wallet, Receipt, Percent, Rocket, ScrollText, TriangleAlert, Settings } from 'lucide-react';
import { billingMetrics, feeAlerts } from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { activationFunnel } from '@/server/activation/service';
import { privacyOverview } from '@/server/privacy/requests';
import { salesOverview, topStores } from '@/server/admin/data';

export const metadata: Metadata = { title: 'Admin' };

export default async function AdminHome() {
  await requirePlatformAdmin(['superadmin', 'suporte']);
  const [sales, top, m, errors, b, alerts, f, pv] = await Promise.all([withPlatform(tx => salesOverview(tx)), withPlatform(tx => topStores(tx, 5)), withPlatform(platformMetrics), openErrorCount(24), withPlatform(tx => billingMetrics(tx)), withPlatform(async tx => (await feeAlerts(tx)).length), withPlatform(activationFunnel), withPlatform(privacyOverview)]);
  const mailOn = emailDeliveryActive();
  return (
    <>
      <PageHeader title="Visão geral da plataforma" description="Indicadores calculados agora, direto do banco de dados." />
      <section aria-label="Central de comandos" className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Central de comandos</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            { href: '/admin/estabelecimentos', title: 'Lojas', desc: 'Editar, acessar e gerenciar', icon: Store },
            { href: '/admin/pedidos', title: 'Pedidos', desc: 'Consultar operações', icon: ClipboardList },
            { href: '/admin/clientes', title: 'Clientes', desc: 'Consultar cadastros', icon: Users },
            { href: '/admin/financeiro', title: 'Financeiro', desc: 'Receitas e indicadores', icon: Wallet },
            { href: '/admin/faturas', title: 'Faturas', desc: 'Cobranças e alertas', icon: Receipt },
            { href: '/admin/comissoes', title: 'Comissões', desc: 'Perfis e taxas', icon: Percent },
            { href: '/admin/ativacao', title: 'Ativação', desc: 'Acompanhar as lojas', icon: Rocket },
            { href: '/admin/auditoria', title: 'Auditoria', desc: 'Histórico de ações', icon: ScrollText },
            { href: '/admin/erros', title: 'Erros do sistema', desc: 'Diagnóstico operacional', icon: TriangleAlert },
            { href: '/admin/configuracoes', title: 'Configurações', desc: 'Identidade e integrações', icon: Settings },
          ].map(({ href, title, desc, icon: Icon }) => <Link key={href} href={href} className="premium-button flex min-h-24 items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 hover:border-brand-500 dark:border-stone-800 dark:bg-stone-900"><Icon className="size-6 shrink-0 text-brand-600 dark:text-brand-500" aria-hidden /><span className="min-w-0"><strong className="block text-sm">{title}</strong><span className="block text-xs text-stone-600 dark:text-stone-400">{desc}</span></span></Link>)}
        </div>
      </section>
      <h2 className="mb-3 text-lg font-semibold">Vendas das lojas</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="vendas-plataforma">
        <Stat label="Vendas hoje" value={formatCents(sales.vendasHojeCents)} hint={`${sales.pedidosHoje} pedido(s)`} />
        <Stat label="Vendas no mês" value={formatCents(sales.vendasMesCents)} hint={`${sales.pedidosMes} pedido(s)`} />
        <Stat label="Clientes (30 dias)" value={sales.clientes30d} hint="telefones diferentes por loja" />
        <Stat label="Lojas publicadas" value={`${sales.publicadas} de ${sales.lojas}`} />
      </div>
      {top.length > 0 && (
        <Card className="mt-4 text-sm">
          <h3 className="mb-2 font-semibold">Quem mais vendeu no mês</h3>
          <ol className="divide-y divide-stone-100 dark:divide-stone-800">
            {top.map((t, i) => <li key={t.slug} className="flex justify-between gap-3 py-2"><Link href={`/admin/estabelecimentos/${t.tenant_id}`} className="underline">{i + 1}. {t.name}</Link><span className="tabular-nums">{formatCents(Number(t.vendas))} · {t.pedidos} pedido(s)</span></li>)}
          </ol>
        </Card>
      )}
      <h2 className="mb-3 mt-8 text-lg font-semibold">Estabelecimentos</h2>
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
          <p className="text-stone-600 dark:text-stone-400">{emailConfirmationRequired() ? 'Confirmação de e-mail exigida para publicar a loja.' : 'Confirmação de e-mail desligada: as lojas publicam sem confirmar.'}{!mailOn && ' Para enviar e-mails, configure o Resend (ver docs/PRODUCAO.md).'}</p>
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
