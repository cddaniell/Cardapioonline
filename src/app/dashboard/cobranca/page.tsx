import { MonthlyPayments } from '@/components/billing/monthly-payments';
import { currentMonthly, listMonthlyPayments } from '@/server/billing/monthly-asaas';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { InvoiceTable } from '@/components/billing/statement';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { loadSubscription, monthUsage, phaseOf } from '@/server/billing/subscription';
import { listTenantInvoices } from '@/server/billing/invoices';
import { formatCents } from '@/lib/money';
import { DUE_DAYS, monthLabel, monthOf, PLATFORM_TZ } from '@/lib/billing';
import { formatDocument } from '@/lib/cpf';
import { aiDailyLabel, formatDateBr, monthlyPlan, nextPlan, planRange, trialDaysLeft, MONTHLY_PLANS } from '@/lib/monthly-pricing';
import { CancelForm } from './cancel-form';

export const metadata: Metadata = { title: 'Plano e cobrança' };
export const dynamic = 'force-dynamic';

const next = (month: string) => { const [y, m] = month.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
const maskDoc = (d: string) => formatDocument(d).replace(/\d(?=[\d.\-/]{4,}$)/g, '•');

export default async function BillingPage() {
  const { access } = await requireTenant();
  if (!can(access, 'assinatura.gerenciar')) redirect('/dashboard');
  const now = new Date();
  const { sub, usage, invoices, monthly, payments } = await withTenant(access.tenantId, async tx => {
    const sub = await loadSubscription(tx, access.tenantId);
    const monthly = await currentMonthly(tx, access.tenantId);
    return {
      sub, usage: await monthUsage(tx, access.tenantId, sub, now), invoices: await listTenantInvoices(tx, access.tenantId),
      monthly, payments: monthly ? await listMonthlyPayments(tx, monthly.id) : [],
    };
  });
  const phase = phaseOf(sub, now);
  const current = usage.current ?? MONTHLY_PLANS[0];
  const upgrade = nextPlan(current);
  const limit = current.maxOrders;
  const pctUsed = limit ? Math.min(100, Math.round((usage.orders / limit) * 100)) : 0;
  const trialEnd = sub?.trialEndsAt;
  const firstInvoiceMonth = next(trialEnd ? monthOf(trialEnd, PLATFORM_TZ) : usage.month);

  return (
    <>
      <PageHeader title="Plano e cobrança" description="Mensalidade fixa pelo plano, sem taxa por pedido. Todos os planos têm todos os recursos." />
      {access.entitlements.restricted && <p role="alert" className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">A mensalidade está em atraso. Fale com o suporte para regularizar e liberar os recursos.</p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card data-testid="meu-plano">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Seu plano</h2>
            {phase === 'teste' ? <Badge tone="brand">Teste grátis</Badge> : phase === 'cortesia' ? <Badge tone="success">Cortesia</Badge>
              : phase === 'inadimplente' ? <Badge tone="danger">Em atraso</Badge> : <Badge tone="success">Ativo</Badge>}
          </div>
          {phase === 'cortesia' ? <p className="mt-2 text-sm">Seu estabelecimento está isento da mensalidade (cortesia).</p> : <>
            <p className="mt-2 text-2xl font-semibold">{current.short} <span className="text-base font-normal tabular-nums">{formatCents(current.cents)}/mês</span></p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{planRange(current)}</p>
            {phase === 'teste' && trialEnd && <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 dark:bg-brand-700/20 dark:text-brand-100" data-testid="dias-teste">
              Faltam {trialDaysLeft(trialEnd, now)} dia(s) de teste grátis (até {formatDateBr(trialEnd)}). Cancele até lá e não paga nada.</p>}
          </>}
        </Card>

        <Card data-testid="uso-plano">
          <h2 className="font-semibold">Pedidos online de {monthLabel(usage.month).toLowerCase()}</h2>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{usage.orders}{limit ? <span className="text-base font-normal text-stone-600 dark:text-stone-400"> de {limit}</span> : ''}</p>
          {limit !== null && <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700" role="progressbar" aria-valuenow={pctUsed} aria-valuemin={0} aria-valuemax={100} aria-label="Uso do limite do plano">
            <div className={`h-full rounded-full ${usage.level === 'passou' ? 'bg-red-600' : usage.level === 'perto' ? 'bg-amber-500' : 'bg-emerald-600'}`} style={{ width: `${pctUsed}%` }} />
          </div>}
          {usage.level === 'perto' && upgrade && <p className="mt-3 text-sm text-amber-800 dark:text-amber-300" data-testid="aviso-limite">Você está perto do limite do plano {current.short}. Se passar de {limit} pedidos, a fatura deste mês sai no plano {upgrade.short} ({formatCents(upgrade.cents)}). Nada é bloqueado.</p>}
          {usage.level === 'passou' && <p className="mt-3 text-sm text-red-700 dark:text-red-300" data-testid="aviso-limite">Você passou do limite do plano {current.short}. A fatura deste mês sai no plano {usage.plan.short} ({formatCents(usage.plan.cents)}). Nada é bloqueado.</p>}
          <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">Contam os pedidos do cardápio online e do WhatsApp concluídos. Balcão, mesa e cancelados não contam.</p>
        </Card>

        <Card data-testid="proxima-cobranca">
          <h2 className="font-semibold">Próxima cobrança</h2>
          {phase === 'cortesia' ? <p className="mt-2 text-sm">Nenhuma.</p>
            : phase === 'teste' ? <p className="mt-2 text-sm">A primeira fatura fecha no início de <strong>{monthLabel(firstInvoiceMonth).toLowerCase()}</strong>, só com os dias depois do teste, e vence {DUE_DAYS} dias depois.</p>
            : <p className="mt-2 text-sm">A fatura de {monthLabel(usage.month).toLowerCase()} fecha no início de <strong>{monthLabel(next(usage.month)).toLowerCase()}</strong>. Pelos pedidos até agora: plano {usage.plan.short}, {formatCents(usage.plan.cents)} (proporcional se você começou no meio do mês). Vence {DUE_DAYS} dias depois.</p>}
          {sub?.billingName && <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">Faturas em nome de {sub.billingName}{sub.billingDocument ? ` · ${maskDoc(sub.billingDocument)}` : ''}.</p>}
        </Card>
      </div>

      <Card className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Faturas</h2>
        {invoices.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-400">Nenhuma fatura ainda.</p> : <InvoiceTable invoices={invoices} />}
        <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">O pagamento é por Pix ou boleto, combinado com o suporte, até a cobrança automática ficar pronta.</p>
      </Card>

      {monthly && <Card className="mt-6">
        <h2 className="font-semibold">Cobrança automática</h2>
        <p className="mt-2 text-sm">{monthlyPlan(monthly.plan_code)?.name} · {formatCents(monthly.price_cents)} / mês · {monthly.status}</p>
        <MonthlyPayments payments={payments} />
      </Card>}

      <Card className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Os planos</h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {MONTHLY_PLANS.map(p => <li key={p.code} className={`rounded-xl border p-4 ${p.code === current.code ? 'border-brand-600' : 'border-stone-200 dark:border-stone-800'}`}>
            <p className="font-semibold">{p.short}</p>
            <p className="tabular-nums">{formatCents(p.cents)}/mês</p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{planRange(p)} · IA do WhatsApp: {aiDailyLabel(p.aiDaily)}</p>
          </li>)}
        </ul>
        {phase !== 'cortesia' && <CancelForm note={phase === 'teste' ? 'Você está no teste grátis: cancelando agora, não paga nada.' : 'A fatura deste mês sai proporcional aos dias até hoje.'} />}
      </Card>
    </>
  );
}
