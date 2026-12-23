import { MonthlyPayments } from '@/components/billing/monthly-payments';
import { currentMonthly, listMonthlyPayments, platformMonthlyReady } from '@/server/billing/monthly-asaas';
import { asaasEnv } from '@/server/payments/asaas';
import { monthlyPlan } from '@/lib/monthly-pricing';
import { MonthlySubscriptionForm } from '../monthly-form';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArrowLeft, ExternalLink, MessageCircle } from 'lucide-react';
import { Badge, Card, EmptyState, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { auditDataView, listAllOrders, listCustomers, storeMenu, tenantDetail } from '@/server/admin/data';
import { listTenantInvoices } from '@/server/billing/invoices';
import { loadSubscription, monthUsage } from '@/server/billing/subscription';
import { InvoiceTable } from '@/components/billing/statement';
import { MarkPaidForm } from '../../faturas/forms';
import { formatCents } from '@/lib/money';
import { formatPhone, whatsappLink } from '@/lib/text';
import { formatDocument } from '@/lib/cpf';
import { subscriptionLabel } from '@/lib/monthly-pricing';
import { StoreDemoForm, TenantStatusForm } from '../status-form';
import { CourtesyForm } from '../billing-form';
import { SupportForm } from '../support-form';
import { OrdersList } from '@/components/admin/orders-list';

export const metadata: Metadata = { title: 'Ficha do estabelecimento' };
export const dynamic = 'force-dynamic';

const TABS = { resumo: 'Resumo', cardapio: 'Cardápio', pedidos: 'Pedidos', clientes: 'Clientes', faturas: 'Faturas', historico: 'Histórico' } as const;
type Tab = keyof typeof TABS;
const day = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const when = (d: Date | string | null) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');

export default async function TenantFile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const tab: Tab = ((await searchParams).aba ?? 'resumo') in TABS ? ((await searchParams).aba ?? 'resumo') as Tab : 'resumo';
  const d = await withPlatform(tx => tenantDetail(tx, id.data));
  if (!d) notFound();
  const { tenant: t, members, stores } = d;
  const isSuper = admin.platformRole === 'superadmin';
  const ip = await clientIp();

  const extra = await withPlatform(async tx => {
    if (tab === 'cardapio') return { menus: await Promise.all(stores.map(async s => ({ slug: s.slug as string, cats: await storeMenu(tx, s.id) }))) };
    if (tab === 'pedidos') { await auditDataView(tx, { userId: admin.userId, ip }, 'pedidos', t.id); return { orders: await listAllOrders(tx, { tenantId: t.id, limit: 200 }) }; }
    if (tab === 'clientes') { await auditDataView(tx, { userId: admin.userId, ip }, 'clientes', t.id); return { customers: await listCustomers(tx, { tenantId: t.id, limit: 500 }) }; }
    if (tab === 'historico') return { log: await tx<{ action: string; created_at: Date; actor: string | null; metadata: Record<string, unknown> }[]>`
      SELECT a.action, a.created_at, u.full_name AS actor, a.metadata FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.tenant_id = ${t.id} ORDER BY a.created_at DESC LIMIT 200` };
    if (tab === 'faturas') return { invoices: await listTenantInvoices(tx, t.id) };
    if (tab === 'resumo') {
      const sub = await loadSubscription(tx, t.id);
      const monthly = isSuper ? await currentMonthly(tx, t.id) : null;
      return {
        usage: await monthUsage(tx, t.id, sub),
        monthly, monthlyPayments: monthly ? await listMonthlyPayments(tx, monthly.id) : [],
      };
    }
    return {};
  });

  const vendas = stores.reduce((n, s) => n + Number(s.vendas), 0);
  const vendasMes = stores.reduce((n, s) => n + Number(s.vendas_mes), 0);
  const pedidos = stores.reduce((n, s) => n + Number(s.pedidos), 0);
  const ownerWa = t.owner_whatsapp || t.owner_phone;

  return (
    <>
      <Link href="/admin/estabelecimentos" className="mb-3 inline-flex h-10 items-center gap-1 text-sm font-medium text-brand-700 underline dark:text-brand-300"><ArrowLeft className="size-4" aria-hidden />Estabelecimentos</Link>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t.name}</h1>
        <Badge tone={t.status === 'ativo' ? 'success' : 'danger'}>{t.status}</Badge>
        <Badge tone={t.sub_status === 'cortesia' ? 'brand' : 'neutral'}>{subscriptionLabel(t as unknown as Parameters<typeof subscriptionLabel>[0])}</Badge>
      </div>

      <nav aria-label="Seções" className="-mx-4 mb-6 flex gap-1 overflow-x-auto px-4">
        {(Object.keys(TABS) as Tab[]).map(k => (
          <Link key={k} href={`?aba=${k}`} aria-current={k === tab ? 'page' : undefined}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium leading-10 ${k === tab ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700'}`}>{TABS[k]}</Link>
        ))}
      </nav>

      {tab === 'resumo' && (
        <div className="space-y-6" data-testid="ficha-resumo">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Vendas no mês" value={formatCents(vendasMes)} />
            <Stat label="Vendas no total" value={formatCents(vendas)} />
            <Stat label="Pedidos (total)" value={pedidos} />
            <Stat label="Equipe" value={members.length} />
          </div>
          {isSuper && <Card><h2 className="mb-3 text-lg font-semibold">Configurar pela loja</h2><SupportForm tenantId={t.id} /></Card>}
          <Card className="space-y-2 text-sm" data-testid="ficha-plano">
            <h2 className="text-lg font-semibold">Plano</h2>
            <p><strong>{subscriptionLabel(t as unknown as Parameters<typeof subscriptionLabel>[0])}</strong></p>
            {extra.usage && <p>Pedidos online concluídos neste mês: <strong>{extra.usage.orders}</strong>{extra.usage.current?.maxOrders ? ` de ${extra.usage.current.maxOrders}` : ''} · a fatura do mês sairia no plano {extra.usage.plan.short} ({formatCents(extra.usage.plan.cents)})</p>}
            {t.subscribed_at && <p>Assinou em {day(t.subscribed_at)}{t.billing_name ? ` · faturas em nome de ${t.billing_name}` : ''}{t.billing_document ? ` (${formatDocument(t.billing_document)})` : ''}</p>}
            {isSuper && <CourtesyForm tenantId={t.id} courtesy={t.sub_status === 'cortesia'} />}
          </Card>
          {isSuper && <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Cobrança automática (Asaas)</h2>
            <p className="text-sm">Ambiente {asaasEnv() === 'sandbox' ? 'de testes' : 'de produção'}.</p>
            {extra.monthly && <p className="text-sm">{monthlyPlan(extra.monthly.plan_code)?.name} · {formatCents(extra.monthly.price_cents)} / mês · {extra.monthly.status}</p>}
            {extra.monthly && <MonthlyPayments payments={extra.monthlyPayments} />}
            {platformMonthlyReady() ? <MonthlySubscriptionForm tenantId={t.id} hasRequest={!!extra.monthly} />
              : <p className="text-sm text-stone-600 dark:text-stone-400">Configure a conta de cobrança da plataforma para operar mensalidades.</p>}
          </Card>}
          <Card className="space-y-1 text-sm">
            <h2 className="mb-2 text-lg font-semibold">Proprietário</h2>
            <p><strong>{t.owner_name}</strong> · {t.owner_email} {t.email_verified_at ? <Badge tone="success">e-mail confirmado</Badge> : <Badge>e-mail não confirmado</Badge>}</p>
            {t.owner_phone && <p>Telefone: {formatPhone(t.owner_phone)}</p>}
            <p>Último acesso: {when(t.owner_last_login)} · Cadastro: {day(t.created_at)}</p>
            {t.legal_name && <p>Razão social: {t.legal_name}</p>}
            {t.document && <p>CPF/CNPJ: {t.document}</p>}
            {t.suspended_reason && <p className="text-red-700">Motivo da suspensão: {t.suspended_reason}</p>}
            {ownerWa && <a href={whatsappLink(ownerWa, `Olá, ${t.owner_name}! Aqui é do suporte da NextMenu.`)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex h-10 items-center gap-2 rounded-lg px-3 font-medium ring-1 ring-stone-300 dark:ring-stone-700"><MessageCircle className="size-4" aria-hidden />Chamar no WhatsApp</a>}
          </Card>
          {stores.map(s => (
            <Card key={s.id} className="space-y-1 text-sm" data-testid={`ficha-loja-${s.slug}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{s.name}</h2>
                {s.is_published ? <Badge tone="success">publicada</Badge> : <Badge>não publicada</Badge>}
                {s.is_demo && <Badge tone="brand">demonstração</Badge>}
                {s.orders_paused && <Badge tone="warning">pedidos pausados</Badge>}
              </div>
              <p><a href={`/loja/${s.slug}`} target="_blank" className="inline-flex items-center gap-1 underline">/loja/{s.slug}<ExternalLink className="size-3" aria-hidden /></a> · {s.segment}</p>
              <p>{[s.street && `${s.street}, ${s.number ?? 's/n'}`, s.district, s.city && `${s.city}/${s.state}`].filter(Boolean).join(' – ') || 'Endereço não informado'}</p>
              <p>WhatsApp: {s.whatsapp ? formatPhone(s.whatsapp) : '—'}{s.instagram ? ` · Instagram: ${s.instagram}` : ''}</p>
              <p>Cardápio: {s.categorias} categoria(s), {s.produtos} produto(s) · Entrega: {s.accepts_delivery ? `sim (${s.bairros} bairro(s))` : 'não'} · Retirada: {s.accepts_pickup ? 'sim' : 'não'}</p>
              <p>Pagamentos: {[s.pay_pix && 'Pix', s.pay_cash && 'dinheiro', s.pay_card && 'cartão'].filter(Boolean).join(', ') || '—'} · Pix online: {s.pix ? `${s.pix.ligado ? 'ligado' : 'desligado'} (${s.pix.ambiente})` : 'não conectado'}</p>
              <p>Vendas: {formatCents(Number(s.vendas_mes))} no mês · {formatCents(Number(s.vendas))} no total · último pedido {when(s.ultimo_pedido)}</p>
              {isSuper && <StoreDemoForm storeId={s.id} slug={s.slug} demo={s.is_demo} />}
            </Card>
          ))}
          <Card className="text-sm">
            <h2 className="mb-2 text-lg font-semibold">Equipe</h2>
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {members.map((m, i) => <li key={i} className="py-2"><strong>{m.full_name}</strong> · {m.email} · {m.role}{m.status !== 'ativo' ? ` (${m.status})` : ''}<span className="block text-xs text-stone-500">Último acesso: {when(m.last_login)}</span><span className="block text-xs text-stone-500" data-testid="aceite-termos">{m.terms_at ? `Aceitou os termos (versão ${m.terms_version}) em ${when(m.terms_at)}${m.terms_ip ? ` · IP ${m.terms_ip}` : ''}` : 'Ainda não aceitou os termos com registro de IP'}</span></li>)}
            </ul>
          </Card>
          {isSuper && (
            <Card className="space-y-4 text-sm">
              <h2 className="text-lg font-semibold">Situação do estabelecimento</h2>
              <TenantStatusForm tenantId={t.id} status={t.status} />
            </Card>
          )}
        </div>
      )}

      {tab === 'cardapio' && extra.menus?.map(m => (
        <Card key={m.slug} className="mb-4 text-sm">
          <h2 className="mb-2 text-lg font-semibold">/loja/{m.slug}</h2>
          {m.cats.length === 0 ? <p>Nenhuma categoria ainda.</p> : m.cats.map(c => (
            <div key={c.category} className="mb-3">
              <p className="font-semibold">{c.category}{!c.visible && <span className="ml-2 text-xs text-stone-500">(oculta)</span>}</p>
              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {c.products.map((p, i) => <li key={i} className="flex justify-between gap-3 py-1"><span>{p.name}{!p.available && <span className="ml-2 text-xs text-amber-700">esgotado</span>}</span><span className="tabular-nums">{formatCents(p.price)}</span></li>)}
              </ul>
            </div>
          ))}
        </Card>
      ))}

      {tab === 'pedidos' && <OrdersList orders={extra.orders ?? []} />}

      {tab === 'clientes' && (extra.customers?.length ? (
        <ul className="space-y-2" data-testid="ficha-clientes">
          {extra.customers.map((c, i) => (
            <li key={i}><Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div><p className="font-semibold">{c.name}</p><p>{formatPhone(c.phone)} · {c.pedidos} pedido(s) · {formatCents(Number(c.total))} · último {day(c.ultimo)}</p></div>
              <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg px-3 ring-1 ring-stone-300 dark:ring-stone-700"><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
            </Card></li>
          ))}
        </ul>
      ) : <EmptyState title="Nenhum cliente ainda." />)}

      {tab === 'faturas' && (!extra.invoices?.length ? <EmptyState title="Nenhuma fatura fechada ainda." /> : (
        <Card><InvoiceTable invoices={extra.invoices} action={isSuper ? i => i.status === 'a_pagar' ? <MarkPaidForm invoiceId={i.id} /> : null : undefined} /></Card>
      ))}

      {tab === 'historico' && (
        <Card className="text-sm">
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {extra.log?.map((l, i) => <li key={i} className="py-2"><span className="tabular-nums text-stone-500">{when(l.created_at)}</span> · <strong>{l.action}</strong> · {l.actor ?? 'sistema'}{typeof l.metadata?.motivo === 'string' && <span className="block text-stone-600 dark:text-stone-400">Motivo: {l.metadata.motivo}</span>}</li>)}
          </ul>
        </Card>
      )}
    </>
  );
}
