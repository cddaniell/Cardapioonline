import Link from 'next/link';
import type { Metadata } from 'next';
import { publicOrigin } from '@/server/origin';
import { ExternalLink, ClipboardList, BookOpen, MonitorSmartphone, Boxes, ChefHat, Wallet } from 'lucide-react';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { withTenant } from '@/server/db';
import { listStores } from '@/server/tenants/service';
import { qrSvg } from '@/server/qrcode';
import { hasFeature } from '@/server/authz/entitlements';
import { can } from '@/server/authz/access';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile } from '@/server/billing/commission';
import { ShareTools } from './share';
import { emailConfirmationRequired } from '@/server/mailer';
import { PublishToggle } from './publish';
import { activeDeliveryAreas, currentState } from '@/server/stores/settings';
import { lowStock } from '@/server/stock/service';
import { waitingHuman } from '@/server/whatsapp/service';
import { stateLabel } from '@/lib/hours';
import { PauseControl } from './configuracoes/ui';
import { daySummary, pulse } from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { STALE_MINUTES } from '@/lib/order-status';
import { storeSetup } from '@/server/activation/service';
import { countPendingPrivacy } from '@/server/privacy/requests';

export const metadata: Metadata = { title: 'Visão geral' };

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ 'boas-vindas'?: string }> }) {
  const { user, access } = await requireTenant();
  const welcome = (await searchParams)['boas-vindas'] === '1';
  const now = new Date();
  const [stores, billing, setup, sales] = await withTenant(access.tenantId, async tx => {
    const list = await listStores(tx);
    const first = list[0];
    const setup = first ? {
      ...(await currentState(tx, first.id, now)),
      areas: (await activeDeliveryAreas(tx, first.id)).filter(a => a.is_active).length,
      checklist: await storeSetup(tx, first.id),
      privacy: can(access, 'loja.configurar') ? await countPendingPrivacy(tx, first.id) : 0,
      lowStock: can(access, 'estoque.visualizar') ? await lowStock(tx, first.id) : [],
      waitingHuman: can(access, 'clientes.visualizar') ? await waitingHuman(tx, first.id) : 0,
    } : null;
    const sales = first && can(access, 'pedidos.visualizar') && setup
      ? { ...(await daySummary(tx, first.id, setup.ops.timezone, now)), ...(await pulse(tx, first.id, now)) } : null;
    return [list, await tenantBilling(tx, access.tenantId), setup, sales] as const;
  });
  const label = setup ? stateLabel(setup.state, now, setup.ops.timezone) : null;
  const origin = await publicOrigin();

  return (
    <>
      <PageHeader title={welcome ? 'Estabelecimento criado' : 'Visão geral'} description={access.tenantName} />

      {setup && setup.waitingHuman > 0 && (
        <Link href="/dashboard/whatsapp" data-testid="aviso-whatsapp-inicio" className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950 ring-1 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-200 dark:ring-emerald-900">
          {setup.waitingHuman === 1 ? '1 cliente pediu' : `${setup.waitingHuman} clientes pediram`} atendente no WhatsApp. Toque para ver.
        </Link>
      )}
      {setup && setup.lowStock.length > 0 && (
        <Link href="/dashboard/estoque" data-testid="aviso-estoque-inicio" className="mb-6 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
          Estoque baixo: {setup.lowStock.slice(0, 4).map(p => `${p.name} (${p.stock_qty})`).join(', ')}{setup.lowStock.length > 4 ? ` e mais ${setup.lowStock.length - 4}` : ''}. Toque para registrar a entrada.
        </Link>
      )}

      <section aria-label="Atalhos de trabalho" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Pedidos', href: '/dashboard/pedidos', icon: ClipboardList, enabled: can(access, 'pedidos.visualizar') },
          { label: 'Cardápio', href: '/dashboard/cardapio', icon: BookOpen, enabled: can(access, 'cardapio.visualizar') },
          { label: 'PDV', href: '/dashboard/pdv', icon: MonitorSmartphone, enabled: can(access, 'pedidos.criar') && hasFeature(access.entitlements, 'pdv') },
          { label: 'Cozinha', href: '/dashboard/cozinha', icon: ChefHat, enabled: can(access, 'cozinha.operar') && hasFeature(access.entitlements, 'cozinha') },
          { label: 'Estoque', href: '/dashboard/estoque', icon: Boxes, enabled: can(access, 'estoque.visualizar') && hasFeature(access.entitlements, 'estoque') },
          { label: 'Financeiro', href: '/dashboard/financeiro', icon: Wallet, enabled: can(access, 'financeiro.visualizar') && hasFeature(access.entitlements, 'financeiro') },
        ].filter(item => item.enabled).map(({ label, href, icon: Icon }) => (
          <Link key={href} href={href} className="premium-button flex min-h-20 items-center gap-3 rounded-2xl border border-stone-200 bg-white px-3 py-4 text-sm font-semibold shadow-sm hover:border-brand-500 dark:border-stone-800 dark:bg-stone-900">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-brand-100"><Icon className="size-5" aria-hidden /></span>
            <span>{label}</span>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {sales && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Vendas de hoje</h2>
                <a href="/dashboard/pedidos" className="text-sm font-medium text-brand-700 underline dark:text-brand-100">Abrir pedidos</a>
              </div>
              {sales.parados > 0 && <p role="alert" className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">{sales.parados} {sales.parados === 1 ? 'pedido esperando' : 'pedidos esperando'} confirmação há mais de {STALE_MINUTES} minutos.</p>}
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4" data-testid="vendas-hoje">
                <div><dt className="text-sm text-stone-600 dark:text-stone-400">Pedidos</dt><dd className="text-2xl font-semibold tabular-nums">{sales.orders}</dd></div>
                <div><dt className="text-sm text-stone-600 dark:text-stone-400">Vendido</dt><dd className="text-2xl font-semibold tabular-nums">{formatCents(sales.totalCents)}</dd></div>
                <div><dt className="text-sm text-stone-600 dark:text-stone-400">Ticket médio</dt><dd className="text-2xl font-semibold tabular-nums">{sales.orders ? formatCents(sales.averageCents) : '—'}</dd></div>
                <div><dt className="text-sm text-stone-600 dark:text-stone-400">Novos agora</dt><dd className="text-2xl font-semibold tabular-nums">{sales.novos}</dd></div>
              </dl>
              {sales.ultimo === 0 && <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Ainda não chegou nenhum pedido. Compartilhe o link do cardápio com seus clientes.</p>}
            </Card>
          )}

          {await Promise.all(stores.map(async s => {
            const url = `${origin}/loja/${s.slug}`;
            return (
              <Card key={s.id} className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{s.name}</h2>
                    <p className="text-sm text-stone-600 dark:text-stone-400">{s.segment}</p>
                  </div>
                  {s.is_published ? <Badge tone="success">Publicado</Badge> : <Badge tone="warning">Não publicado</Badge>}
                </div>
                <ShareTools url={url} name={s.name} svg={await qrSvg(url)} />
                <div className="flex flex-wrap items-start gap-3 border-t border-stone-200 pt-4 dark:border-stone-800">
                  {can(access, 'loja.publicar') && <PublishToggle storeId={s.id} published={s.is_published} />}
                  <a href={`/loja/${s.slug}?previa=1`} target="_blank" className="inline-flex h-9 items-center gap-1 text-sm text-brand-700 underline dark:text-brand-100">
                    Ver prévia <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </div>
              </Card>
            );
          }))}


        </div>

        <div className="space-y-6">
          {setup && label && (
            <Card>
              <h2 className="font-semibold">Situação da loja</h2>
              {setup.weekly.length === 0 && setup.state.state !== 'pausada' ? (
                <p className="mt-1 text-sm">Cadastre os horários para o cliente saber quando a loja abre. <a href="/dashboard/configuracoes/horarios" className="font-medium text-brand-700 underline dark:text-brand-100">Cadastrar horários</a></p>
              ) : (
                <>
                  <p className="mt-1 text-lg font-semibold" data-testid="situacao">{label.title}</p>
                  <p className="text-sm text-stone-600 dark:text-stone-400">{label.detail}</p>
                </>
              )}
              {can(access, 'pedidos.atualizar_status') && <div className="mt-4"><PauseControl paused={setup.state.state === 'pausada'} label="Cozinha cheia? Pause os pedidos por um tempo." /></div>}
            </Card>
          )}
          {setup && setup.privacy > 0 && (
            <Card className="ring-2 ring-amber-400">
              <h2 className="font-semibold">Pedidos de privacidade</h2>
              <p className="mt-1 text-sm">{setup.privacy} {setup.privacy === 1 ? 'cliente pediu' : 'clientes pediram'} para ver ou apagar os dados. Responda em até 15 dias.</p>
              <a href="/dashboard/privacidade" className="mt-2 inline-block text-sm font-medium text-brand-700 underline dark:text-brand-100">Ver solicitações</a>
            </Card>
          )}
          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Primeiros passos</h2>
              {setup && <span className="text-sm font-semibold tabular-nums" data-testid="progresso">{setup.checklist.percent}%</span>}
            </div>
            {setup && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="progressbar" aria-label="Loja pronta para vender" aria-valuemin={0} aria-valuemax={100} aria-valuenow={setup.checklist.percent}>
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${setup.checklist.percent}%` }} />
              </div>
            )}
            <ol className="mt-3 space-y-2 text-sm" data-testid="primeiros-passos">
              {emailConfirmationRequired() && !access.support && <Step done={user.emailVerified} label="E-mail confirmado" />}
              {setup?.checklist.steps.map(st => <Step key={st.key} done={st.done} label={st.label} href={st.href} />)}
            </ol>
            <p className="mt-4 border-t border-stone-200 pt-3 text-sm dark:border-stone-800">
              <a href="/imprimir/cartaz" target="_blank" className="font-medium text-brand-700 underline dark:text-brand-100">Imprimir cartaz com QR Code</a>
              <span className="block text-stone-600 dark:text-stone-400">Cole no balcão, na vitrine ou nas mesas.</span>
            </p>
          </Card>
          <Card>
            <h2 className="font-semibold">Taxa da plataforma</h2>
            <p className="mt-1 text-sm">{billing.profile ? describeProfile(billing.profile) : 'Ainda não definida.'}</p>
            {billing.status === 'cortesia' && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">Seu estabelecimento está isento (cortesia).</p>}
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Seu papel: {access.roleName}</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Step({ done, label, href }: { done: boolean; label: string; href?: string }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className={`grid size-5 place-items-center rounded-full text-xs ${done ? 'bg-emerald-600 text-white' : 'ring-1 ring-stone-300 dark:ring-stone-700'}`}>{done ? '✓' : ''}</span>
      {href && !done ? <a href={href} className="text-brand-700 underline dark:text-brand-100">{label}</a> : <span className={done ? 'text-stone-500 line-through' : ''}>{label}</span>}
      <span className="sr-only">{done ? '(concluído)' : '(pendente)'}</span>
    </li>
  );
}
