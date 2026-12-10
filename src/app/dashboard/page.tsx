import type { Metadata } from 'next';
import { publicOrigin } from '@/server/origin';
import { ExternalLink } from 'lucide-react';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { withTenant } from '@/server/db';
import { listStores } from '@/server/tenants/service';
import { qrSvg } from '@/server/qrcode';
import { can } from '@/server/authz/access';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile } from '@/server/billing/commission';
import { ShareTools } from './share';
import { emailDeliveryActive } from '@/server/mailer';
import { PublishToggle } from './publish';
import { currentState, listAreas } from '@/server/stores/settings';
import { stateLabel } from '@/lib/hours';
import { PauseControl } from './configuracoes/ui';
import { daySummary, pulse } from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { STALE_MINUTES } from '@/lib/order-status';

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
      areas: (await listAreas(tx, first.id)).filter(a => a.is_active).length,
      products: (await tx`SELECT count(*)::int AS n FROM products WHERE store_id = ${first.id} AND archived_at IS NULL`)[0].n as number,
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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
                  <a href={`/loja/${s.slug}?previa=1`} target="_blank" className="inline-flex h-9 items-center gap-1 text-sm text-brand-700 hover:underline dark:text-brand-100">
                    Ver prévia <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </div>
              </Card>
            );
          }))}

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
          <Card>
            <h2 className="font-semibold">Primeiros passos</h2>
            <ol className="mt-3 space-y-2 text-sm">
              <Step done label="Conta criada" />
              <Step done label="Estabelecimento cadastrado" />
              {(user.emailVerified || emailDeliveryActive()) && <Step done={user.emailVerified} label="E-mail confirmado" />}
              {setup && <Step done={setup.products > 0} label="Produtos cadastrados" href="/dashboard/cardapio" />}
              {setup && <Step done={setup.weekly.length > 0} label="Horários cadastrados" href="/dashboard/configuracoes/horarios" />}
              {setup && setup.ops.accepts_delivery && <Step done={setup.areas > 0} label="Bairros de entrega" href="/dashboard/configuracoes/entrega" />}
              <Step done={stores.some(s => s.is_published)} label="Cardápio publicado" />
            </ol>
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
